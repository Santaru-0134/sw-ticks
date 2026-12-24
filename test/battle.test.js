'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { empty, restore, save } = require('../public/battle');
const exampleBattle = require('../tools/battles');
const { simulate } = require('../public/engine');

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
