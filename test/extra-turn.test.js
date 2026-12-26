'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { simulate, opening, RATES } = require('../public/engine');
const { tune } = require('../public/tune');
const { applySkill, save, restore, clearSkill } = require('../public/battle');

const source = { side: 0, slot: 0 };
const ally = { side: 0, slot: 1 };
const unit = (speed, monsterId) => ({ name: String(speed), base: 100, plus: speed - 100, monsterId });
const setup = (id, mode = 'normal') => ({ mode, teams: [
  { units: [unit(300, id), unit(200)] }, { units: [unit(290)] },
] });

test('Kroa moves twice before a ready enemy, spending only its own buff duration', () => {
  const b = setup(21015);
  applySkill(b, source, 11815);
  const { turns, frames } = simulate(b);
  assert.equal(turns.length, 16);
  const [first, extra, enemy] = turns;
  assert.deepEqual(turns.slice(0, 3).map(t => [t.actor, t.tick]), [[0, 5], [0, 5], [2, 6]]);
  assert.equal(first, frames[5]);
  assert.equal(extra.extra, true);
  assert.equal(extra.tie, false);
  assert.deepEqual(first.bars, [105000, 70000, 101500]);
  assert.deepEqual(extra.bars, [0, 70000, 101500]);
  assert.deepEqual(extra.remaining, [3, 3, 0]);
  assert.deepEqual(enemy.remaining, [2, 3, 0]);
  assert.deepEqual(enemy.bars, [27300, 88200, 121800]);
  assert.equal(turns.filter(t => t.extra).length, 1);
  assert.equal(turns.filter(t => t.cast).length, 1);
  assert.equal(simulate(b, 1).turns.length, 1);
  assert.equal(simulate(b, 2).frames.length, 6);
});

test('a pending boost fires once on the next real tick even after an extra action', () => {
  const b = setup(34712);
  const u = applySkill(b, source, 23907);
  u.boost = 20;
  const { frames, turns } = simulate(b);
  assert.equal(turns[1].appliedATB, null);
  assert.deepEqual(turns[1].remaining, [2, 0, 0]);
  assert.deepEqual(frames[6].remaining, [1, 0, 0]);
  assert.deepEqual(frames.filter(f => f.appliedATB).map(f => f.tick), [6]);
  assert.deepEqual(frames[6].bars, [47300, 104000, 121800]);
});

test('full bar adds 100 percentage points and keeps overflow until the target acts', () => {
  const b = setup(21012);
  applySkill(b, source, 11807, ally);
  const { frames, turns } = simulate(b);
  assert.equal(frames[5].bars[1], 70000);
  assert.deepEqual(frames[6].appliedATB.deltas, [0, 100000, 0]);
  assert.equal(frames[6].bars[1], 188200);
  assert.equal(turns[1].actor, 1);
  assert.equal(turns[1].tick, 6);
  assert.equal(frames[7].bars[1], 18200);
  assert.equal(frames[7].appliedATB, null);
});

test('extra action persists, clearing it removes the action and preserves other fields', () => {
  const b = setup(19513);
  applySkill(b, source, 10313);
  const storage = { setItem(_, value) { this.data = value; }, getItem() { return this.data; } };
  save(b, storage);
  const copy = restore(storage);
  assert.equal(simulate(copy).turns[1].extra, true);
  const u = copy.teams[0].units[0];
  clearSkill(u);
  assert.equal(u.plus, 200);
  assert.equal(simulate(copy).turns.some(t => t.extra), false);
  u.extraTurn = 2;
  assert.throws(() => simulate(copy), /Дополнительный ход/);
});

for (const mode of Object.keys(RATES)) {
  test('tuning and cut advice account for extra actions in ' + mode, () => {
    const b = setup(21015, mode);
    applySkill(b, source, 11815);
    const advice = opening(b, simulate(b));
    assert.equal(advice.status, 'cut');
    assert.equal(advice.position, 2);
    assert.ok(advice.increase > 0);
    for (const strict of [false, true]) {
      const plan = tune(b, strict);
      assert.equal(plan.status, 'ok');
      const run = simulate(plan.battle);
      assert.deepEqual(run.turns.slice(0, 3).map(t => t.actor), [0, 0, 1]);
      assert.deepEqual(plan.rows.map(r => r.tick), [run.turns[0].tick, run.turns[2].tick]);
      assert.equal(opening(plan.battle, run).status, 'clear');
      if (strict) assert.equal(plan.rows[1].plus, 100 + advice.increase);
    }
  });
}
