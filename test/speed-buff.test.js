'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { speedBuff, simulate, opening } = require('../public/engine.js');
const exampleBattle = require('../public/example.js');

test('only the SPD UP percentage is rounded down, after combining artifacts', () => {
  assert.deepEqual(speedBuff(280), { buffPercent: 30, buffedSpeed: 364 });
  assert.deepEqual(speedBuff(305, 13), { buffPercent: 33, buffedSpeed: 405.65 });
  assert.deepEqual(speedBuff(280, 24), { buffPercent: 37, buffedSpeed: 383.6 });
  assert.equal(speedBuff(280, 23).buffPercent, 36);
  assert.equal(speedBuff(280, 30).buffPercent, 39);
});

test('Adriana applies SPD UP after tick 5, Galleon beats Triton only at +24%', () => {
  const config = exampleBattle('spd');
  const { frames, units } = simulate(config);
  assert.deepEqual(units.map(u => u.speed), [300, 280, 297]);
  assert.deepEqual(frames[5].bars, [105000, 98000, 103950]);
  assert.deepEqual(frames[5].remaining, [0, 0, 0]);
  assert.equal(frames[5].boost, 0);
  assert.equal(frames[5].cast, 2);
  assert.deepEqual(frames[6].remaining, [2, 2, 0]);
  assert.deepEqual(frames[6].bars, [27300, 124852, 124740]);
  assert.equal(frames[6].actor, 1);
  config.teams[0].units[1].artifact = 23;
  const slower = simulate(config);
  assert.deepEqual(slower.frames[6].bars, [27300, 124656, 124740]);
  assert.equal(slower.frames[6].actor, 2);
  assert.equal(opening(config, slower).increase, 1);
});

test('artifacts alone do not change any tick or the order of turns', () => {
  const config = exampleBattle();
  const baseline = simulate(config).frames;
  for (const team of config.teams) for (const unit of team.units) unit.artifact = 30;
  assert.deepEqual(simulate(config).frames, baseline);
});

test('self buff and team ATB boost from the same action have independent targets', () => {
  const config = exampleBattle('spd');
  Object.assign(config.teams[0].units[0], { buffSelf: true, boost: 30 });
  const { frames, turns } = simulate(config);
  assert.deepEqual(frames[6].remaining, [2, 0, 0]);
  assert.deepEqual(frames[6].bars, [57300, 147600, 124740]);
  assert.equal(turns.filter(f => f.cast).length, 1);
  assert.equal(turns.filter(f => f.boost).length, 1);
});

test('each recipient consumes turns independently, starting after the cast', () => {
  const { frames, turns } = simulate(exampleBattle('spd'));
  assert.deepEqual(frames[7].remaining, [2, 1, 0]);
  assert.deepEqual(frames[10].remaining, [1, 1, 0]);
  assert.deepEqual(frames[11].remaining, [1, 0, 0]);
  assert.deepEqual(frames[11].bars.slice(0, 2), [54600, 19600]);
  assert.deepEqual(frames[14].remaining, [0, 0, 0]);
  assert.equal(frames[14].bars[0], 21000);
  assert.equal(turns.filter(f => f.cast).length, 1);
});

test('overlapping SPD buffs use the longer time left and never stack multipliers', () => {
  const config = exampleBattle('spd');
  const [a, b] = config.teams[0].units;
  a.buffTurns = 3;
  b.buffTurns = 1;
  let frame = simulate(config).frames[7];
  assert.deepEqual(frame.remaining, [3, 2, 0]);
  assert.deepEqual(frame.bars, [54600, 26852, 145530]);
  a.buffTurns = 1;
  b.buffTurns = 3;
  frame = simulate(config).frames[7];
  assert.deepEqual(frame.remaining, [3, 3, 0]);
  assert.deepEqual(frame.bars, [54600, 26852, 145530]);
});

test('an opposing caster only buffs its own side', () => {
  const config = exampleBattle('spd');
  config.teams.reverse();
  const { frames } = simulate(config);
  assert.deepEqual(frames[6].remaining, [0, 2, 2]);
  assert.deepEqual(frames[6].bars, [124740, 27300, 124852]);
});

test('fractional speed gains keep all five decimal places of ATB in RTA and raid', () => {
  for (const [mode, step] of [['rta', 6084.75], ['raid', 18254.25]]) {
    const unit = { base: 100, plus: 205, buffTurns: 1, artifact: 13 };
    const { frames, turns } = simulate({ mode, teams: [{ units: [unit] }, { units: [] }] }, 3);
    const first = turns[0].tick;
    assert.equal(frames[first + 1].bars[0], step);
    assert.equal(frames[first + 3].bars[0], 3 * step);
    assert.equal(frames[turns[1].tick + 1].remaining[0], 0);
  }
});

test('the strict overtake recommendation counts only the ticks under SPD UP', () => {
  const config = exampleBattle('spd');
  const galleon = config.teams[0].units[1];
  Object.assign(galleon, { artifact: 0, plus: 152 });
  const hint = opening(config, simulate(config));
  assert.equal(hint.increase, 6);
  galleon.plus += hint.increase - 1;
  assert.equal(simulate(config).frames[6].actor, 2);
  galleon.plus++;
  const faster = simulate(config);
  assert.equal(faster.frames[5].actor, 0);
  assert.equal(faster.frames[6].actor, 1);
  assert.equal(opening(config, faster).status, 'clear');
});

test('invalid durations, targets and artifact values are rejected', () => {
  for (const values of [{ buffTurns: -1 }, { buffTurns: 4 }, { buffTurns: 1.5 },
    { buffSelf: 1 }, { artifact: -1 }, { artifact: 101 }, { artifact: 12.5 }]) {
    const config = exampleBattle();
    Object.assign(config.teams[0].units[0], values);
    assert.throws(() => simulate(config), /баффа SPD/);
  }
});
