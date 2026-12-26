'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { empty, restore, save, openSession } = require('../public/battle');
const exampleBattle = require('../tools/battles');
const { simulate, opening } = require('../public/engine');

function storage(legacy = null) {
  const items = new Map([['sw-ticks.battle.v1', legacy]]);
  return {
    getItem: key => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, value),
  };
}

// v0.9 populated the artifact input even when the example omitted it.
function oldStart() {
  const battle = exampleBattle('atb');
  for (const team of battle.teams) for (const unit of team.units) unit.artifact = 0;
  return battle;
}

test('guide battle matches the tick table and only speeding up Lushen solves the exercise', () => {
  const b = openSession('?practice=megan').load();
  const [megan, lushen] = b.teams[0].units;
  const run = simulate(b);
  assert.deepEqual(run.units.map(u => u.monsterId), [15911, 13413, 13912]);
  assert.deepEqual(run.units.map(u => u.speed), [300, 232, 280]);
  assert.deepEqual(run.frames[5].bars, [105000, 81200, 98000]);
  assert.deepEqual(run.frames[6].bars.slice(1), [117440, 117600]);
  assert.equal(run.frames[6].actor, 2);
  assert.equal(opening(b, run).increase, 1);
  megan.plus++;
  assert.equal(simulate(b).frames[6].actor, 2);
  megan.plus--;
  lushen.plus++;
  const solved = simulate(b);
  assert.deepEqual(solved.frames[6].bars.slice(1), [117860, 117600]);
  assert.equal(solved.frames[6].actor, 1);
  assert.equal(opening(b, solved).status, 'clear');
});

test('practice edits, clearing, restarting and reloading leave the personal battle intact', () => {
  const store = storage();
  const personal = exampleBattle('konamiya');
  personal.mode = 'rta';
  openSession('', store).save(personal);
  const practice = openSession('?practice=megan', store);
  const source = practice.load();
  source.teams[0].units[1].plus++;
  practice.save(source);
  practice.save(empty());
  assert.equal(practice.load().teams[0].units[1].plus, 113);
  assert.deepEqual(openSession('?practice=megan', store).load(), practice.load());
  assert.deepEqual(openSession('', store).load(), personal);
  assert.deepEqual(openSession('?practice=unknown', store).load(), personal);
});

test('practice does not touch battle storage even on the first visit', () => {
  const calls = [];
  const trial = openSession('?practice=megan', {
    getItem(key) { calls.push(key); }, setItem(key) { calls.push(key); },
  });
  trial.save(trial.load());
  assert.deepEqual(calls, []);
});

test('first visit starts in arena mode with two independent empty teams', () => {
  const battle = restore(storage());
  assert.equal(battle.mode, 'normal');
  assert.deepEqual(battle.teams, [
    { lead: 0, tower: 15, units: [] }, { lead: 0, tower: 15, units: [] },
  ]);
  assert.notEqual(battle.teams[0].units, battle.teams[1].units);
});

test('missing, inaccessible or invalid storage never loads a demo', () => {
  const blocked = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); },
  };
  assert.deepEqual(restore(blocked), empty());
  assert.doesNotThrow(() => save(empty(), blocked));
  for (const raw of ['{', '{}', '{"mode":"normal","teams":[]}']) {
    assert.deepEqual(restore(storage(raw)), empty());
  }
});

test('only the unchanged old Tiana start is skipped, including its initial render', () => {
  for (const battle of [exampleBattle('atb'), oldStart()]) {
    assert.deepEqual(restore(storage(JSON.stringify(battle))), empty());
  }
  for (const change of [
    b => b.teams[0].units[2].plus++,
    b => b.teams[1].units[0].artifact++,
    b => { b.teams[0].lead = 24; },
    b => { b.mode = 'raid'; },
  ]) {
    const battle = oldStart();
    change(battle);
    assert.deepEqual(restore(storage(JSON.stringify(battle))), battle);
  }
  const other = exampleBattle('spd');
  assert.deepEqual(restore(storage(JSON.stringify(other))), other);
});

test('explicit Tiana selection and clearing in RTA survive reloads after migration', () => {
  const store = storage(JSON.stringify(oldStart()));
  save(restore(store), store);
  assert.deepEqual(restore(store), empty());
  save(oldStart(), store);
  assert.deepEqual(restore(store), oldStart());
  save(empty('rta'), store);
  assert.deepEqual(restore(store), empty('rta'));
});

test('older teams keep their hidden forms, rune settings, recipients and turn order', () => {
  const battle = empty();
  battle.teams[0].units.push(
    { monsterId:11503, name:'Griffon · Ветер', base:110, plus:190, swift:true,
      boost:30, boostTarget:{ side:0, slot:1 }, buffTurns:2 },
    { monsterId:11533, name:'Bernard 2A', base:111, plus:120, swift:false, artifact:24 }
  );
  battle.teams[1].units.push({ monsterId:12201, name:'Slime · Вода', base:102, plus:140, swift:true });
  const store = storage(JSON.stringify(battle));
  const migrated = restore(store);
  assert.deepEqual(migrated, battle);
  save(migrated, store);
  assert.deepEqual(restore(store), battle);
  assert.deepEqual(simulate(restore(store)), simulate(battle));
});

test('name-only saves resolve against the original catalog without guessing the element', () => {
  const battle = empty();
  battle.teams[0].units.push({ name:'Fairy', base:100, plus:80 }, { name:'Griffon', base:110, plus:80 });
  const restored = restore(storage(JSON.stringify(battle)));
  assert.deepEqual(restored.teams[0].units.map(m => m.monsterId), [10104, null]);
});

const { opponentCopy } = require('../public/battle');
test('opponent copy preserves unit settings and mirrors self and enemy targets independently', () => {
  const b = openSession('?practice=megan').load();
  const original = b.teams[0].units[0];
  Object.assign(original, { leadOverride: 24, artifact: 15, extraTurn: 1, will: true, buffTurns: 2,
    buffTarget: { side: 0, slot: 0 }, slowTurns: 2, slowTarget: { side: 1, slot: 0 } });
  const copy = opponentCopy(b, 0, 0);
  assert.deepEqual(copy, { ...original, buffTarget: { side: 1, slot: 1 }, slowTarget: { side: 0, slot: 0 } });
  b.teams[1].units.push(copy);
  simulate(b);
  copy.buffTarget.slot = 0;
  copy.plus = 0;
  assert.equal(original.buffTarget.slot, 0);
  assert.notEqual(copy.buffTarget, original.buffTarget);
  assert.equal(original.plus, 189);
});

test('opponent copy refuses a missing target, a second speed buff and a full roster', () => {
  const b = openSession('?practice=megan').load();
  const src = b.teams[0].units[0], dest = b.teams[1].units;
  src.boostTarget = { side: 0, slot: 1 };
  assert.throws(() => opponentCopy(b, 0, 0), /позиции/);
  dest.push(structuredClone(dest[0]));
  assert.deepEqual(opponentCopy(b, 0, 0).boostTarget, { side: 1, slot: 1 });
  src.buffTurns = dest[0].buffTurns = 2;
  assert.throws(() => opponentCopy(b, 0, 0), /бафа SPD/);
  while (dest.length < 6) dest.push(structuredClone(dest[1]));
  assert.throws(() => opponentCopy(b, 0, 0), /свободных мест/);
  assert.equal(dest.length, 6);
  assert.deepEqual(opponentCopy(b, 1, 1), dest[1]);
});
