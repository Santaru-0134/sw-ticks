'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const battle = require('../public/battle');
const { simulate } = require('../public/engine');
const { history, packs, PacksChanged } = require('../public/workspace');
const example = require('../tools/battles');

const draft = 'sw-ticks.battle.v2', library = 'sw-ticks.packs.v1';
function disk(data = {}) {
  const values = new Map(Object.entries(data));
  return {
    getItem: key => values.get(key) ?? null,
    setItem(key, value) {
      if (this.block) throw new Error('QuotaExceededError');
      if (!this.dropWrites) values.set(key, value);
    },
  };
}

function fixture() {
  const b = battle.prepare(example('megan'));
  const [a,c] = b.teams[0].units;
  b.scenario.units[a.uid] = { nemesis:1,hp:80,maxHp:100,stacks:2 };
  b.scenario.events = [
    { id:'late',when:'tick',at:80,phase:'before',effects:[{op:'add',value:2,target:[a.uid]}] },
    { id:'series',when:'turn',source:a.uid,at:2,
      rotation:[{effects:[{op:'up',count:2,target:[c.uid]}]},{effects:[]}],
      overrides:{5:{effects:[{op:'extra',target:'self'}]}},fallback:{effects:[]} },
    { id:'reply',when:'after',parent:'series',source:c.uid,outcome:'resist',
      effects:[{op:'down',count:2,target:'enemies'}] },
  ];
  return b;
}

test('A11 • assignments follow the instance on reorder, never a twin or a replacement', () => {
  const b = fixture();
  const units = b.teams[0].units;
  const source = units[0];
  const assigned = b.scenario.events[0].effects[0].target;
  const stack = history();
  battle.editRoster(b,0,list => list.push(structuredClone(source)));
  assert.notEqual(units[2].uid,source.uid);
  const twin = units[2];
  battle.editRoster(b,0,list => list.reverse());
  assert.equal(assigned[0], units[2].uid);
  stack.record(b);
  battle.editRoster(b,0,list => list.splice(2,1));
  assert.deepEqual(assigned, [source.uid]);
  assert.ok(!units.some(u => u.uid === assigned[0]));
  assert.ok(!b.scenario.units[source.uid]);
  assert.ok(!b.scenario.units[twin.uid]);
  stack.record(b);
  const restored = stack.undo();
  assert.equal(restored.teams[0].units[2].uid,source.uid);
  assert.equal(restored.scenario.units[source.uid].nemesis,1);
  assert.deepEqual(stack.redo(), b);
  battle.editRoster(restored,0,list => { list[2] = structuredClone(source); });
  assert.notEqual(restored.teams[0].units[2].uid,source.uid);
  assert.equal(restored.scenario.events[1].source,source.uid);
});

test('A11 • an opponent copy clones the unit settings but never takes ownership of a scheduled action', () => {
  const b = fixture();
  const first = b.teams[0].units[0];
  battle.addCopy(b,0,0);
  const copy = b.teams[1].units.at(-1);
  assert.notEqual(first.uid,copy.uid);
  assert.deepEqual(b.scenario.units[copy.uid],b.scenario.units[first.uid]);
  b.scenario.units[copy.uid].nemesis = 3;
  assert.equal(b.scenario.units[first.uid].nemesis,1);
  assert.ok(!JSON.stringify(b.scenario.events).includes(copy.uid));
});

test('A12 • 40 → 20 → 40 preserves late events, overrides, and both tower values after reopening', () => {
  const store = disk(), tab = battle.openSession('',store);
  const b = fixture();
  b.teams[0].tower = 0;
  b.teams[1].tower = 13.25;
  const expected = structuredClone(b.scenario);
  tab.save(b);
  tab.view(b, {selected:{turn:39},zoom:2,x:3700});
  b.scenario.horizon = 20;
  b.teams[0].units[1].plus++;
  assert.equal(tab.save(b),true);
  const tab2 = battle.openSession('',store);
  const loaded = tab2.load();
  assert.deepEqual(loaded, b);
  assert.deepEqual(tab2.view(loaded),{selected:{turn:39},zoom:2,x:3700});
  assert.ok(!store.getItem(draft).includes('selected'));
  loaded.scenario.horizon = 40;
  assert.deepEqual(loaded.scenario, expected);
  assert.deepEqual(simulate(loaded),simulate(b));
});

test('A13 • opening v1, v2 and old packs does not migrate the library or attach the current assignments', () => {
  const original = example('megan');
  original.teams[0].tower = 7;
  const saved = JSON.stringify([{name:'Осада', config:original}]);
  for (const key of ['sw-ticks.battle.v1',draft]) {
    const store = disk({[key]:JSON.stringify(original), [library]:saved});
    const old = battle.openSession('',store).load();
    assert.equal(old.teams[0].tower,15);
    assert.ok(!old.scenario);
    const opened = battle.prepare(packs(store).get(0));
    assert.deepEqual(opened.scenario.events,[]);
    const different = fixture();
    battle.openSession('',store).save(different);
    const next = battle.prepare(packs(store).get(0));
    assert.notEqual(next.draftId,different.draftId);
    assert.deepEqual(next.scenario.events,[]);
    assert.equal(store.getItem(library),saved);
  }
});

test('A13 • two identically named packs have independent scenarios, positions and immutable IDs', () => {
  const store = disk(), b = fixture(), tab = battle.openSession('',store);
  tab.save(b);
  const first = packs(store).add('Копия',b,{tick:9});
  b.scenario.events[0].at++;
  const second = packs(store).add('Копия',b,{tick:11});
  assert.notEqual(first,second);
  assert.notEqual(second,b.draftId);
  const old = packs(store);
  const loaded = old.get(1);
  assert.equal(loaded.draftId,first);
  tab.view(loaded,old.view(1));
  tab.view(old.get(0),old.view(0));
  tab.save(loaded);
  old.remove(0);
  assert.equal(packs(store).get(0).scenario.events[0].at,80);
  assert.deepEqual(tab.view(packs(store).get(0)),{tick:9});
  assert.deepEqual(tab.load(),loaded);
  assert.throws(() => old.add('Копия',b), PacksChanged);
});

test('A13 • malformed and future scenarios leave the valid base accessible and the original bytes intact', () => {
  for (const breakIt of [
    b => { b.scenario.version = 2; },
    b => { b.scenario = null; },
    b => { b.scenario.events = 'bad'; },
    b => { b.scenario.events[0].effects[0].target = [null]; },
    b => { b.scenario.events[0].rotation = 'bad'; },
    b => { b.scenario.events[1].overrides = {5:null}; },
    b => { b.scenario.events[1].except = {}; },
    b => { b.scenario.units[b.teams[0].units[0].uid].nemesis = 'broken'; },
    b => { b.scenario.events.push(structuredClone(b.scenario.events[1])); },
    b => { b.teams[0].units[0].uid = b.teams[0].units[1].uid; },
  ]) {
    const b = fixture();
    breakIt(b);
    const raw = JSON.stringify(b);
    const store = disk({ [draft]:raw,[library]:JSON.stringify([{name:'Пример',config:b}]) });
    const tab = battle.openSession('',store), loaded = battle.prepare(tab.load());
    assert.equal(loaded.damagedScenario,true);
    assert.deepEqual(loaded.teams[0].units.map(u => u.name),b.teams[0].units.map(u => u.name));
    assert.deepEqual(loaded.scenario.events,[]);
    assert.match(tab.warning,/повреждён/);
    assert.equal(tab.save(loaded),false);
    assert.equal(tab.save(battle.empty()),false);
    assert.equal(store.getItem(draft),raw);
    const copy = battle.prepare(packs(store).get(0));
    assert.equal(copy.damagedScenario,true);
    packs(store).add('Восстановлено',copy);
    assert.equal(packs(store).get(0).damagedScenario,undefined);
    assert.equal(JSON.stringify(JSON.parse(store.getItem(library))[1].config),raw);
  }
});

test('A13 • interrupted write, silent failure, stale tab and blocked storage never report a successful save', () => {
  const b = fixture();
  const original = JSON.stringify(b);
  const store = disk({[draft]:original});
  const tab = battle.openSession('',store), stale = battle.openSession('',store);
  tab.load();
  stale.load();
  b.scenario.horizon = 20;
  for (const flag of ['block','dropWrites']) {
    store[flag] = true;
    assert.equal(tab.save(b),false);
    assert.ok(tab.warning);
    assert.throws(() => packs(store).add('X',b));
    assert.equal(store.getItem(draft),original);
    assert.equal(store.getItem(library),null);
    store[flag] = false;
  }
  assert.equal(tab.save(b),true);
  assert.equal(tab.warning,'');
  assert.equal(stale.save(battle.empty()),false);
  assert.match(stale.warning,/другой вкладке/);
  assert.deepEqual(JSON.parse(store.getItem(draft)),b);
  const truncated = disk({[draft]:original.slice(0,-8)});
  const interrupted = battle.openSession('',truncated);
  assert.equal(interrupted.save(interrupted.load()),false);
  assert.equal(truncated.getItem(draft),original.slice(0,-8));
  const blocked = battle.openSession('',{getItem(){ throw new Error('blocked'); }});
  assert.deepEqual(blocked.load(),battle.empty());
  assert.equal(blocked.save(b),false);
  assert.match(blocked.warning,/памяти/);
});

test('A13 • after clearing or loading a different pack, the previous draft can be restored across reload', () => {
  const store = disk(), old = fixture(), tab = battle.openSession('',store);
  tab.load();
  tab.save(old);
  const typed = structuredClone(old);
  typed.teams[0].units[0].plus = '';
  tab.keepPrevious(typed);
  const next = battle.prepare(battle.empty());
  tab.save(next);
  const again = battle.openSession('',store);
  assert.deepEqual(again.load(),next);
  assert.deepEqual(again.previous(),old);
  assert.notEqual(next.draftId,old.draftId);
});

test('A13 • practice edits, previous battle, navigation and restarting never access personal storage', () => {
  const calls = [];
  const tab = battle.openSession('?practice=megan',{ getItem(k){ calls.push(k); },setItem(k){ calls.push(k); } });
  const practice = battle.prepare(tab.load());
  practice.scenario.events.push(...fixture().scenario.events);
  tab.view(practice,{tick:8});
  assert.deepEqual(tab.view(practice),{tick:8});
  tab.save(practice);
  tab.keepPrevious(practice);
  assert.equal(tab.previous(),undefined);
  assert.deepEqual(battle.prepare(tab.load()).scenario.events,[]);
  assert.deepEqual(calls,[]);
});

test('A15 • a series is one undo step, navigation is separate, and a new grouped edit drops redo', () => {
  const stack = history(), b = fixture(), tab = battle.openSession('',disk());
  stack.record(b);
  const saved = structuredClone(b);
  b.scenario.events.reverse();
  b.scenario.events[2].at = 2;
  stack.record(b);
  tab.view(b,{tick:2});
  stack.record(b);
  assert.deepEqual(stack.undo(),saved);
  stack.record(saved);
  assert.equal(stack.redoAvailable,true);
  assert.deepEqual(stack.redo(),b);
  const current = stack.undo();
  const field = {};
  for (const plus of [1,11,114]) {
    current.teams[0].units[1].plus = plus;
    stack.record(current,field);
  }
  stack.finish();
  assert.equal(stack.redoAvailable,false);
  assert.deepEqual(stack.undo(),saved);
  assert.deepEqual(stack.redo(),current);
});
