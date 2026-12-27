'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { empty, restore, save } = require('../public/battle');
const { simulate, opening, frameSpeed } = require('../public/engine');
const { history, packs, inspect } = require('../public/workspace');

const example = require('../tools/battles');

const check = battle => inspect(battle, simulate(battle));
function storage() {
  const values = new Map();
  return { getItem:key => values.get(key) ?? null, setItem:(key, value) => values.set(key, value) };
}

test('lesson uses the real tick 6 and resolving the cut changes only Lushen', () => {
  const battle = example('megan');
  const before = simulate(battle);
  assert.deepEqual(before.frames[5].bars, [105000,81200,98000]);
  assert.deepEqual(before.frames[6].bars, [41000,117440,117600]);
  const result = inspect(battle,before);
  assert.equal(result.ally,1);
  assert.equal(result.increase,1);
  assert.equal(result.gap,160);
  battle.teams[0].units[result.ally].plus += result.increase;
  const after = simulate(battle);
  assert.equal(after.frames[6].bars[1],117860);
  assert.equal(inspect(battle,after).status,'clear');
  assert.equal(example('megan').teams[0].units[1].plus,113);
});

test('siege includes passive stacks, artifacts and a single-target skill', () => {
  const battle = example('siege');
  const run = simulate(battle);
  assert.deepEqual(run.units.map((unit,i)=>frameSpeed(unit,run.frames[0],i)),[400,343,309,369]);
  assert.deepEqual(run.units[1].boostTarget,{side:0,slot:2});
  const result = inspect(battle,run);
  assert.equal(result.enemy.tick,5);
  assert.equal(result.gap,216.3);
  assert.equal(result.increase,1);
  assert.equal(result.ally,1);
  battle.teams[0].units[1].plus++;
  assert.equal(check(battle).status,'clear');
});

test('unexpected ally turn is reported even with no enemy cut', () => {
  const battle = example('megan');
  battle.teams[0].units[1].plus = 190;
  assert.equal(opening(battle,simulate(battle)).status,'clear');
  const original = structuredClone(battle);
  const result = check(battle);
  assert.deepEqual(battle,original);
  assert.equal(result.status,'order');
  assert.equal(result.ally,0);
  assert.equal(result.enemy.actor,1);
  assert.ok(result.increase>0);
  battle.teams[0].units[0].plus += result.increase;
  assert.equal(check(battle).status,'clear');
});

test('when several allies are late the recommendation follows roster order', () => {
  const battle = example('megan');
  battle.teams[0].units[0].plus = 100;
  const result = check(battle);
  assert.equal(result.ally,0);
  assert.equal(result.status,'cut');
  battle.teams[0].units[0].plus += result.increase;
  assert.equal(simulate(battle).turns[0].actor,0);
});

test('bonus actions are not counted as another ally out of order', () => {
  const battle = example('megan');
  battle.teams[0].units[0].extraTurn = 1;
  battle.teams[0].units[1].plus++;
  assert.ok(simulate(battle).turns[1].extra);
  assert.equal(check(battle).status,'clear');
});

test('a tie with the opponent retains the engine priority warning', () => {
  const battle = example('megan');
  battle.teams[1].units[0].plus += 20;
  battle.teams[0].units[1].plus = 140;
  assert.equal(check(battle).status,'tie');
});

test('local packs preserve both teams and keep the original autosave separate', () => {
  const disk = storage();
  const original = example('siege');
  save(original,disk);
  packs(disk).add('  Арена ',example('megan'));
  packs(disk).add('Осада',original);
  assert.deepEqual(packs(disk).names,['Осада','Арена']);
  const loaded = packs(disk).get(0);
  assert.deepEqual(loaded,original);
  loaded.teams[0].units[0].plus++;
  assert.deepEqual(packs(disk).get(0),original);
  packs(disk).remove(0);
  assert.deepEqual(packs(disk).names,['Арена']);
  assert.deepEqual(restore(disk),original);
});

test('malformed saves cannot silently replace a team with an empty one', () => {
  const disk = storage();
  disk.setItem('sw-ticks.packs.v1', JSON.stringify([{ name:'Пачка', config:{} }]));
  assert.throws(()=>packs(disk).get(0));
  assert.throws(()=>packs(disk).add('Пусто',empty()));
  assert.throws(()=>packs(disk).add(' ',example('megan')));
});

test('a stale pack index cannot open or delete a different save, even with the same name', () => {
  const disk = storage();
  packs(disk).add('Арена', example('megan'));
  const firstTab = packs(disk);
  packs(disk).add('Арена', example('siege'));
  assert.throws(() => firstTab.get(0), /Список пачек изменился/);
  assert.throws(() => firstTab.remove(0), /Список пачек изменился/);
  assert.equal(packs(disk).names.length, 2);
  assert.deepEqual(packs(disk).get(0), example('siege'));
  assert.deepEqual(packs(disk).get(1), example('megan'));
  packs(disk).remove(1);
  assert.deepEqual(packs(disk).get(0), example('siege'));
});

test('undo groups typing and can reverse loading, editing and clearing a pack', () => {
  const stack = history();
  const battle = example('megan');
  const input = {};
  stack.record(empty());
  stack.record(battle);
  for (const plus of [1,11,114]) {
    battle.teams[0].units[1].plus = plus;
    stack.record(battle,input);
  }
  stack.finish();
  stack.record(empty());
  assert.deepEqual(stack.undo(),battle);
  assert.deepEqual(stack.undo(),example('megan'));
  assert.deepEqual(stack.undo(),empty());
  assert.equal(stack.available,false);
});

test('allied priority at equal ATB does not imply a strict lead', () => {
  const battle = example('megan');
  battle.teams[0].units[1].plus = 181;
  const result = check(battle);
  assert.equal(result.status,'allyTie');
  assert.equal(result.position,0);
});
