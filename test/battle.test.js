'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { empty, restore, save } = require('../public/battle');
const exampleBattle = require('../public/example');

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
