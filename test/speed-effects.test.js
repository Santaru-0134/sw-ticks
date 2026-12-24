'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { simulate, frameSpeed, opening, CHILLING } = require('../public/engine');
const { tune } = require('../public/tune');
const { editRoster, buffSource, setBuffTurns, restore, save } = require('../public/battle');
const exampleBattle = require('../tools/battles');

const unit = (speed, effects) => ({ base: 100, plus: speed - 100, ...effects });
const battle = (units, foes, mode = 'normal') => ({ mode, teams: [{ units }, { units: foes }] });

test('SPD DOWN starts next tick, keeps accumulated ATB and counts each enemy’s own turns', () => {
  for (const slowTurns of [1, 2, 3]) {
    const { frames, turns } = simulate(battle([unit(300, { slowTurns }), unit(200)],
      [unit(250), unit(110)]), 32);
    assert.deepEqual(turns.filter(f => f.slowCast).map(f => f.tick), [5]);
    assert.deepEqual(frames[5].slowed, [0, 0, 0, 0]);
    assert.deepEqual(frames[5].bars, [105000, 70000, 87500, 38500]);
    assert.equal(frames[6].actor, -1);
    assert.deepEqual(frames[6].bars, [21000, 84000, 99750, 43890]);
    assert.deepEqual(frames[8].slowed, [0, 0, slowTurns - 1, slowTurns]);
    for (const i of [2, 3]) {
      let left = slowTurns;
      for (const f of frames.slice(6)) {
        assert.equal(f.slowed[i], left);
        if (f.actor === i && left) left--;
      }
      assert.equal(left, 0);
      assert.equal(frames.at(-1).slowed[i], 0);
    }
  }
});

test('each side can slow one enemy by slot, including identical monsters', () => {
  for (const side of [0, 1]) {
    const config = battle([unit(300, { slowTurns: 1, slowTarget: { side, slot: 1 } })],
      [unit(250), unit(250)]);
    if (!side) config.teams.reverse();
    const { frames } = simulate(config);
    assert.deepEqual(frames[6].slowed, side ? [0, 0, 1] : [0, 1, 0]);
    assert.deepEqual(frames[6].bars, side ? [21000, 105000, 99750] : [105000, 99750, 21000]);
  }
});

test('speed effects and ATB pushback have independent targets and tick order', () => {
  const { frames } = simulate(battle([unit(300, { slowTurns: 2, buffTurns: 1, boost: -100,
    boostTarget: { side: 1, slot: 1 } })], [unit(250), unit(110)]));
  assert.deepEqual(frames[6].appliedATB.deltas, [0, 0, -38500]);
  assert.deepEqual(frames[6].bars, [27300, 99750, 5390]);
  assert.deepEqual(frames[6].remaining, [1, 0, 0]);
  assert.deepEqual(frames[6].slowed, [0, 2, 2]);
  assert.equal(frames[7].appliedATB, null);
  assert.deepEqual(frames[7].bars, [54600, 112000, 10780]);
});

test('repeated slows keep the longer duration and never stack or use SPD UP artifacts', () => {
  for (const [a, b] of [[3, 1], [1, 3]]) {
    const { units, frames } = simulate(battle([unit(300, { slowTurns: a }), unit(280, { slowTurns: b })],
      [unit(200, { artifact: 100 })]));
    assert.equal(frames[7].slowed[2], 3);
    assert.equal(frameSpeed(units[2], frames[7], 2), 140);
    assert.equal(frames[7].bars[2], 89600);
  }
});

test('a later slow overrides SPD UP for its own duration, both timers advance', () => {
  const { units, frames } = simulate(battle([unit(300, { buffTurns: 3 })], [unit(280, { slowTurns: 1 })]));
  assert.deepEqual([6, 7, 11, 12].map(t => {
    const f = frames[t];
    return [f.remaining[0], f.slowed[0], frameSpeed(units[0], f, 0), f.bars[0]];
  }), [[3, 0, 390, 27300], [0, 1, 210, 42000], [0, 1, 210, 100800], [2, 0, 390, 27300]]);
});

test('a later SPD UP overrides slow, then the remaining slow resumes without artifacts', () => {
  const { units, frames } = simulate(battle([unit(300, { slowTurns: 3 })],
    [unit(290, { buffTurns: 1, artifact: 24 })]));
  assert.deepEqual([6, 7, 10, 11].map(t => {
    const f = frames[t];
    return [f.remaining[1], f.slowed[1], frameSpeed(units[1], f, 1)];
  }), [[0, 3, 203], [1, 0, 397.3], [1, 0, 397.3], [0, 1, 203]]);
});

test('Chilling counts only active buffs, and keeps Shield while slowed', () => {
  const { units, frames, turns } = simulate(battle([
    unit(260, { monsterId: CHILLING, chilling: 'shield', buffTurns: 2 })], [unit(260, { slowTurns: 1 })]));
  const t = turns[0].tick;
  assert.equal(frames[t].remaining[0], 0);
  assert.equal(frames[t].stacks[0], 1);
  assert.equal(frames[t + 1].stacks[0], 3);
  assert.equal(frames[t + 2].stacks[0], 2);
  assert.equal(frames[t + 2].remaining[0], 0);
  assert.equal(frameSpeed(units[0], frames[t + 2], 0), 210);
});

test('fractional SPD DOWN is preserved over multiple ticks in RTA and raid', () => {
  for (const [mode, step] of [['rta', 2110.5], ['raid', 6331.5]]) {
    const { frames, turns } = simulate(battle([unit(400, { slowTurns: 1 })], [unit(201)], mode));
    const t = turns[0].tick;
    assert.equal(frames[t + 3].bars[1] - frames[t].bars[1], step * 3);
  }
});

test('speed suggestions and overtake thresholds include slow on the threat', () => {
  const config = battle([unit(300), unit(265)], [unit(280)]);
  assert.equal(tune(config).rows[1].speed, 280);
  config.teams[0].units[0].slowTurns = 1;
  assert.equal(tune(config).rows[1].speed, 266);
  assert.equal(tune(config, true).rows[1].speed, 267);
  const hint = opening(config, simulate(config));
  assert.equal(hint.increase, 2);
  assert.equal(hint.tieIncrease, 1);
  config.teams[0].units[1].plus += hint.increase;
  assert.equal(opening(config, simulate(config)).status, 'clear');
});

test('reject invalid slow durations, friendly targets and missing enemy slots', () => {
  for (const slowTurns of [-1, 1.5, 4, '1']) {
    assert.throws(() => simulate(battle([unit(300, { slowTurns })], [])), /замедления/);
  }
  for (const slowTarget of [{ side: 0, slot: 0 }, { side: 1, slot: 1 }, { side: 1, slot: -1 }]) {
    assert.throws(() => simulate(battle([unit(300, { slowTurns: 2, slowTarget })], [unit(200)])), /цель/);
  }
});

test('reordering follows the slowed monster and removing it disables only that skill', () => {
  const caster = unit(300, { slowTurns: 2, slowTarget: { side: 1, slot: 0 }, buffTurns: 3 });
  const config = battle([caster], [unit(230), unit(220)]);
  editRoster(config, 1, list => list.reverse());
  assert.deepEqual(caster.slowTarget, { side: 1, slot: 1 });
  editRoster(config, 1, list => list.pop());
  assert.equal(caster.slowTarget, undefined);
  assert.equal(caster.slowTurns, 0);
  assert.equal(caster.buffTurns, 3);
});

test('one SPD UP source per side, released on clearing or removing the caster', () => {
  const config = battle([unit(300), unit(280)], [unit(230)]);
  const [ours, theirs] = config.teams;
  const [a, b] = ours.units;
  assert.ok(setBuffTurns(ours, a, 1));
  assert.ok(setBuffTurns(ours, a, 2));
  a.buffTarget = { side: 0, slot: 1 };
  assert.equal(setBuffTurns(ours, b, 3), false);
  assert.equal(b.buffTurns, undefined);
  assert.ok(setBuffTurns(theirs, theirs.units[0], 3));
  assert.ok(setBuffTurns(ours, a, 0));
  assert.equal(a.buffTarget, undefined);
  assert.ok(setBuffTurns(ours, b, 3));
  editRoster(config, 0, list => list.pop());
  assert.equal(buffSource(ours), undefined);
  assert.ok(setBuffTurns(ours, a, 2));
  assert.equal(buffSource(theirs), theirs.units[0]);
});

test('restoring legacy duplicate casters keeps the first per side and preserves other effects', () => {
  const config = exampleBattle('spd');
  Object.assign(config.teams[0].units[1], { buffTurns: 3, buffSelf: true, slowTurns: 2,
    slowTarget: { side: 1, slot: 0 }, boost: 30 });
  config.teams[1].units[0].buffTurns = 1;
  const data = new Map();
  const storage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
  save(config, storage);
  const [ours, theirs] = restore(storage).teams;
  const [a, b] = ours.units;
  assert.equal(buffSource(ours), a);
  assert.equal(a.buffTurns, 2);
  assert.equal(b.buffTurns, 0);
  assert.equal(b.buffTarget, undefined);
  assert.deepEqual(b.slowTarget, { side: 1, slot: 0 });
  assert.equal(b.slowTurns, 2);
  assert.equal(b.boost, 30);
  assert.equal(theirs.units[0].buffTurns, 1);
});
