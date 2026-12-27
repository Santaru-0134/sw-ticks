'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { FULL, RATES, speedParts, frameSpeed, minSpeed, simulate, opening } = require('../public/engine.js');
const exampleBattle = require('../tools/battles');

function battle(allies, enemies = [], mode = 'normal') {
  const team = speeds => ({ units: speeds.map(speed => ({
    base: 100, plus: speed - 100, swift: false, boost: 0,
  })) });
  return { mode, teams: [team(allies), team(enemies)] };
}

test('green SPD already includes Swift, fractional set bonus is restored', () => {
  const u = { base: 105, plus: 150, swift: true };
  const t = { lead: 33, tower: 15 };
  assert.deepEqual(speedParts(u, t), { displayedSwift: 27, flat: 123, raw: 304.65, speed: 305 });
  assert.equal(speedParts({ ...u, swift: false }, t).speed, 306);
  assert.equal(speedParts({ base: 100, plus: 25, swift: true }).speed, 125);
});

test('one final ceil, including exact integers and fractional tower levels', () => {
  assert.equal(speedParts({ base: 100, plus: 20 }, { lead: 24, tower: 15 }).speed, 159);
  assert.equal(speedParts({ base: 100, plus: 0 }, { tower: 0.75 }).speed, 101);
  assert.equal(speedParts({ base: 120, plus: 130 }, { tower: 15 }).speed, 268);
});

test('Icaru and Chilling follow the team leader while Shumar and the opponent keep their own rates', () => {
  const c = { mode: 'normal', teams: [
    { lead: 23, tower: 15, units: [
      { monsterId: 11031, name: 'Icaru 2A', base: 108, plus: 150 },
      { monsterId: 20711, name: 'Chilling', base: 101, plus: 180, chilling: 'both' },
      { monsterId: 10635, name: 'Shumar 2A', base: 115, plus: 170, leadOverride: 0 },
    ] },
    { lead: 33, tower: 15, units: [{ base: 100, plus: 155, leadOverride: 10 }] },
  ] };
  const start = () => {
    const { units, frames } = simulate(c, 1);
    return units.map((u, i) => frameSpeed(u, frames[0], i));
  };
  assert.deepEqual(start(), [300, 359, 328, 280]);
  assert.deepEqual(simulate(c, 1).frames[1].bars, [21000, 25130, 22960, 19600]);
  c.teams[0].units[2].passiveOff = true;
  assert.deepEqual(start(), [300, 359, 303, 280]);
  assert.deepEqual(simulate(c, 1).frames[1].bars, [21000, 25130, 21210, 19600]);
  c.teams[0].lead = 33;
  c.teams[1].lead = 0;
  assert.deepEqual(start(), [310, 370, 303, 280]);
  delete c.teams[0].units[2].leadOverride;
  assert.deepEqual(start(), [310, 370, 341, 280]);
});

test('an individual leader replaces the team rate and leaves Swift and tower intact', () => {
  const team = { lead: 33, tower: 15 };
  const u = { base: 105, plus: 150, swift: true, leadOverride: 0 };
  assert.equal(speedParts(u, team).raw, 270);
  u.leadOverride = 24;
  assert.equal(speedParts(u, team).raw, 295.2);
  for (const leadOverride of [-1, 101, 'team', NaN]) {
    assert.throws(() => speedParts({ ...u, leadOverride }, team), /Лидер/);
  }
});

test('an individual leader changes the first turn and the SPD needed to avoid a cut', () => {
  const c = battle([250], [260]);
  c.teams[0].lead = 23;
  const ally = c.teams[0].units[0];
  assert.equal(opening(c, simulate(c)).status, 'clear');
  ally.leadOverride = 0;
  const run = simulate(c);
  assert.equal(run.turns[0].actor, 1);
  assert.equal(opening(c, run).increase, 11);
  ally.leadOverride = 10;
  assert.equal(opening(c, simulate(c)).status, 'tie');
  ally.leadOverride = 15;
  assert.equal(opening(c, simulate(c)).status, 'clear');
});

test('known tick breakpoints across modes', () => {
  assert.deepEqual([4,5,6,7,8,9,10].map(t => minSpeed('normal', t)), [358,286,239,205,179,159,143]);
  assert.equal(minSpeed('rta', 20), 334);
  assert.equal(minSpeed('raid', 8), 278);
  for (const [mode, step] of Object.entries(RATES)) {
    for (let t = 1; t <= 100; t++) {
      const speed = minSpeed(mode, t);
      assert.ok(step * t * speed >= FULL);
      assert.ok(step * t * (speed - 1) < FULL);
    }
  }
});

test('actual solo first turn on both sides of each 4–8 tick boundary', () => {
  for (const [speed, tick] of [[357,5],[358,4],[285,6],[286,5],[238,7],[239,6],[204,8],[205,7],[178,9],[179,8]]) {
    assert.equal(simulate(battle([speed]), 1).turns[0].tick, tick);
  }
  assert.equal(simulate(battle([300], [], 'rta'), 1).turns[0].tick, 23);
  assert.equal(simulate(battle([300], [], 'raid'), 1).turns[0].tick, 8);
});

test('only the highest bar moves, overflow persists, the actor resets', () => {
  const { frames, units } = simulate(battle([299,300]), 2);
  assert.equal(frames[4].actor, -1);
  assert.deepEqual(frames[5].bars, [104650,105000]);
  assert.equal(frames[5].actor, 1);
  assert.deepEqual(frames[6].bars, [125580,21000]);
  assert.equal(frames[6].actor, 0);
  assert.equal(units[0].readyAt, 5);
  assert.equal(units[0].actedAt, 6);
});

test('equal bars use side, then slot order, and report a tie', () => {
  const { turns } = simulate(battle([300,300],[300]), 3);
  assert.deepEqual(turns.map(t => t.actor), [0,1,2]);
  assert.deepEqual(turns.map(t => t.tie), [true,true,false]);
});

test('boost happens after reset on the first move only and applies to its own team', () => {
  const c = battle([300],[310,200]);
  c.teams[1].units[0].boost = 34.5;
  const { turns, frames } = simulate(c, 9);
  assert.deepEqual(frames[6].bars, [126000,56200,118500]);
  assert.equal(turns[0].boost, 34500);
  assert.deepEqual(frames[6].appliedATB, { source: 1, side: 1, deltas: [0,34500,34500] });
  assert.deepEqual(frames.filter(f => f.appliedATB).map(f => f.tick), [6]);
  assert.ok(turns.slice(1).some(f => f.actor === 1));
  assert.ok(turns.slice(1).every(f => f.boost === 0));
});

test('one Berenice boost affects tick 5 only while SPD UP keeps working', () => {
  const c = battle([363,269,241], [363]);
  const [berenice,,odin] = c.teams[0].units;
  Object.assign(berenice, { boost: 30, buffTurns: 2 });
  const run = simulate(c);
  const { frames, turns } = run;
  assert.deepEqual(turns.slice(0,4).map(f => f.actor), [0,1,3,2]);
  assert.deepEqual(frames.filter(f => f.appliedATB).map(f => f.tick), [5]);
  assert.deepEqual(frames[5].appliedATB, { source: 0, side: 0, deltas: [30000,30000,30000,0] });
  assert.deepEqual(frames[5].bars, [63033,129799,119411,127050]);
  assert.deepEqual(frames[6].bars, [96066,24479,141342,152460]);
  assert.equal(frames[7].bars[2] - frames[6].bars[2], 21931);
  assert.equal(opening(c, run).increase, 25);
  odin.plus += 24;
  assert.equal(simulate(c).frames[6].actor, 3);
  odin.plus++;
  assert.equal(simulate(c).frames[6].actor, 2);
});

test('consecutive boosts are attributed to separate casters, never to the next actor', () => {
  const c = battle([363,269,241], [363]);
  for (const u of c.teams[0].units) u.boost = 30;
  c.teams[0].units[0].buffTurns = 2;
  const { frames } = simulate(c);
  assert.deepEqual(frames.filter(f => f.appliedATB).map(f => [f.tick,f.appliedATB.source]),
    [[5,0],[6,1],[7,2]]);
  assert.deepEqual(frames[6].bars, [126066,54479,171342,152460]);
  assert.deepEqual(frames[7].bars, [189099,108958,51931,177870]);
});

test('100.000% is enough and boosts are accurate to a hundredth', () => {
  const c = battle([300,200]);
  c.teams[0].units[0].boost = 16;
  assert.equal(simulate(c, 2).turns[1].tick, 6);
  c.teams[0].units[0].boost = 15.99;
  const { frames, turns } = simulate(c, 2);
  assert.equal(turns[1].tick, 7);
  assert.equal(frames[6].actor, -1);
  assert.equal(frames[6].appliedATB.deltas[1], 15990);
  assert.equal(frames[7].appliedATB, null);
  assert.equal(frames[7].bars[1], 113990);
});

test('enemy pushback reduces every opposing bar once, before the next tick and never below zero', () => {
  const c = battle([360, 111], [364, 115]);
  assert.equal(simulate(c).turns[1].tick, 5);
  c.teams[1].units[0].boost = -50;
  const { frames, turns } = simulate(c);
  assert.equal(turns[0].actor, 2);
  assert.equal(turns[0].boost, -50000);
  assert.deepEqual(frames[4].bars, [100800, 31080, 101920, 32200]);
  assert.deepEqual(frames[5].bars, [76000, 7770, 25480, 40250]);
  assert.deepEqual(frames[5].appliedATB, { source: 2, side: 0, deltas: [-50000,-31080,0,0] });
  assert.equal(frames[6].appliedATB, null);
  assert.equal(frames[5].actor, -1);
  assert.equal(turns[1].tick, 6);
  assert.ok(turns.slice(1).some(f => f.actor === 2));
  assert.ok(turns.slice(1).every(f => f.boost === 0));
});

test('pushback can prevent a cut and leaves any overflow above the amount removed', () => {
  const c = battle([300, 240], [298]);
  assert.equal(opening(c, simulate(c)).status, 'cut');
  c.teams[0].units[0].boost = -100;
  const run = simulate(c);
  assert.deepEqual(run.frames[6].bars, [21000, 100800, 25160]);
  assert.equal(run.turns[1].actor, 1);
  assert.equal(opening(c, run).status, 'clear');
});

test('after pushback +1 SPD can win an empty tick instead of chasing the opponent on the next one', () => {
  const c = battle([320, 204], [306]);
  c.teams[0].units[0].boost = -50;
  const run = simulate(c, 2);
  assert.deepEqual(run.frames[7].bars.slice(1), [99960, 99940]);
  assert.equal(run.frames[7].actor, -1);
  assert.equal(run.turns[1].tick, 8);
  const hint = opening(c, run);
  assert.equal(hint.increase, 1);
  assert.equal(hint.earlierTick, 7);
  assert.equal(hint.tieIncrease, undefined);
  c.teams[0].units[1].plus += hint.increase;
  const after = simulate(c, 2);
  assert.deepEqual(after.turns.map(f => [f.actor, f.tick]), [[0, 5], [1, 7]]);
  assert.deepEqual(after.frames[7].bars.slice(1), [100450, 99940]);
});

test('earlier tick advice weights only ticks under SPD UP in each mode', () => {
  for (const [mode, ally, opponent, tick] of [
    ['normal', 183, 301, 7], ['rta', 164, 285, 35], ['raid', 176, 299, 11],
  ]) {
    const c = battle([320, ally], [opponent], mode);
    const [opener, follower] = c.teams[0].units;
    Object.assign(opener, { boost: -50, buffTurns: 2 });
    follower.artifact = 23;
    const hint = opening(c, simulate(c, 2));
    assert.equal(hint.increase, 3, mode);
    follower.plus += 2;
    assert.equal(simulate(c, 2).turns[1].actor, 2);
    follower.plus++;
    const second = simulate(c, 2).turns[1];
    assert.deepEqual([second.tick, second.actor, second.tie], [tick, 1, false]);
  }
});

test('fractional pushback and a simultaneous speed buff go to opposite teams', () => {
  const c = battle([300, 240], [298]);
  Object.assign(c.teams[0].units[0], { boost: -17.25, buffTurns: 2 });
  const { frames } = simulate(c);
  assert.deepEqual(frames[6].remaining, [2, 2, 0]);
  assert.deepEqual(frames[6].bars, [27300, 105840, 107910]);
  assert.equal(frames[6].actor, 2);
});

test('only ATB accepts negative percentages and precision is limited to hundredths', () => {
  const c = battle([300], [200]);
  for (const boost of [-100.01, 100.01, -0.001, NaN, '-50']) {
    c.teams[0].units[0].boost = boost;
    assert.throws(() => simulate(c), /Изменение шкалы хода/);
  }
  c.teams[0].units[0].boost = -0.01;
  assert.equal(simulate(c).frames[6].bars[1], 83990);
  c.teams[0].lead = -1;
  assert.throws(() => simulate(c), /Лидер/);
  c.teams[0].lead = 0;
  c.teams[0].tower = -1;
  assert.throws(() => simulate(c), /Тотем/);
});

test('example is reproducible and +3 is the smallest strict lead over Triton', () => {
  const c = exampleBattle();
  const original = structuredClone(c);
  const run = simulate(c);
  assert.deepEqual(run.units.map(u => u.speed), [300,252,234,298]);
  assert.deepEqual(run.turns.slice(0,4).map(f => [f.tick,f.actor]), [[5,0],[6,1],[7,3],[8,2]]);
  assert.deepEqual(run.frames[7].bars, [72000,17640,144660,146020]);
  const hint = opening(c, run);
  assert.equal(hint.increase, 3);
  assert.equal(hint.ally, 2);
  assert.equal(hint.gap, 1360);
  assert.deepEqual(c, original);
  c.teams[0].units[2].plus += 2;
  assert.equal(simulate(c).turns[2].actor, 3);
  c.teams[0].units[2].plus++;
  const fixed = simulate(c);
  assert.deepEqual(fixed.frames[7].bars.slice(2), [146130,146020]);
  assert.equal(opening(c, fixed).status, 'clear');
});

test('a change that steals the opener is not suggested', () => {
  const c = battle([300,250],[300]);
  assert.equal(opening(c, simulate(c)).increase, null);
  const solo = battle([200]);
  assert.equal(opening(solo, simulate(solo)).status, 'solo');
});

test('a tie with the opponent is differentiated from a clean opening', () => {
  const c = battle([300],[300]);
  assert.equal(opening(c, simulate(c)).status, 'tie');
  const clear = battle([300,300],[299]);
  assert.equal(opening(clear, simulate(clear)).status, 'clear');
  const short = battle([300,200],[250]);
  assert.equal(opening(short, simulate(short, 1)).status, 'unknown');
});

test('every suggestion beats the opponent and preserves all previous turns', () => {
  let checked = 0;
  for (const mode of Object.keys(RATES)) {
    for (const boost of [0, 17.25, 30, 34.5]) {
      for (const speed of [235, 260, 283, 298, 301, 333]) {
        const c = battle([300, 260, 230], [speed, 221], mode);
        c.teams[0].units[0].boost = boost;
        const { turns } = simulate(c);
        const hint = opening(c, simulate(c));
        if (!hint.increase) continue;
        checked++;
        const { ally, position, increase } = hint;
        c.teams[0].units[ally].plus += increase;
        const trial = simulate(c).turns;
        for (let i=0; i<position; i++) {
          assert.equal(trial[i].actor, turns[i].actor);
          assert.equal(trial[i].tick, turns[i].tick);
        }
        assert.equal(trial[position].actor, ally);
        assert.ok(trial[position].bars[ally] > trial[position].bars[hint.enemy.actor]);
        c.teams[0].units[ally].plus--;
        const smaller = simulate(c).turns[position];
        assert.ok(smaller.actor !== ally || smaller.tie);
      }
    }
  }
  assert.ok(checked > 20);
});

test('invalid inputs never start a runaway simulation', () => {
  assert.throws(() => speedParts({ base: 105, plus: 26, swift: true }), /Swift/);
  assert.throws(() => speedParts({ base: 0, plus: 1 }), /База/);
  assert.throws(() => simulate(battle([],[])), /монстра/);
  assert.throws(() => simulate(battle([200], [], 'x')), /режим/);
  assert.throws(() => simulate(battle([NaN])), /SPD/);
  assert.throws(() => simulate(battle([200]), 0), /ходов/);
});
