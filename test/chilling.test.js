'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { frameSpeed, opening, simulate } = require('../public/engine.js');
const passives = require('../public/passives.js');
const exampleBattle = require('../tools/battles');

function mirror(plus) {
  const battle = exampleBattle('susano');
  battle.teams[0].units[2].plus = plus;
  return battle;
}

test('default estimate matches Cichlid +230 beating the attacking Chilling +204', () => {
  const battle = exampleBattle('cichlid');
  const run = simulate(battle);
  const [chilling, cichlid] = run.units;
  assert.equal(chilling.raw, 319.4);
  assert.equal(chilling.passive.bonus, 19.8);
  assert.equal(frameSpeed(chilling, run.frames[0], 0), 359);
  assert.equal(cichlid.raw, 359.2);
  assert.equal(cichlid.speed, 360);
  assert.deepEqual(run.turns[0].bars, [100520, 100800]);
  assert.equal(run.turns[0].tick, 4);
  assert.equal(run.turns[0].tie, false);
  assert.equal(run.turns[0].actor, 1);
  const hint = opening(battle, run);
  assert.equal(hint.tieIncrease, 1);
  assert.equal(hint.increase, 2);
  battle.teams[0].units[0].plus = 205;
  assert.equal(opening(battle, simulate(battle)).status, 'tie');
  battle.teams[0].units[0].plus = 206;
  assert.equal(opening(battle, simulate(battle)).status, 'clear');
});

test('old saved comparison values cannot change the fixed passive on either team', () => {
  for (const kind of ['cichlid', 'susano']) {
    const battle = exampleBattle(kind);
    const expected = simulate(battle);
    for (const chillingRate of [19.5, 19.75, 19.8, 19.85, 20]) {
      assert.deepEqual(simulate({ ...battle, chillingRate }), expected);
    }
  }
});

test('round the combined passive once for all active stacks, including three after S2', () => {
  const battle = exampleBattle('susano');
  const { units, frames } = simulate(battle);
  assert.deepEqual(units[1].passive.speeds, [367, 387, 407, 427, 446]);
  assert.equal(frameSpeed(units[1], frames[5], 1), 555.1);
  assert.equal(frameSpeed(units[3], frames[5], 3), 407);
});

test('reverse priority with Cichlid +229 predicts equal ATB in the rounding model', () => {
  const battle = exampleBattle('cichlid');
  battle.teams.reverse();
  battle.teams[0].units[0].plus = 229;
  const run = simulate(battle);
  assert.deepEqual(run.turns[0].bars, [100520, 100520]);
  assert.equal(run.turns[0].actor, 0);
  assert.equal(run.turns[0].tie, true);
});

test('Will and Shield together give 39.6 SPD in all modes', () => {
  for (const mode of ['normal', 'rta', 'raid']) {
    const run = simulate({ ...mirror(217), mode });
    for (const i of [1, 3]) {
      const u = run.units[i];
      assert.equal(u.passive.bonus * run.frames[0].stacks[i], 39.6);
      assert.equal(frameSpeed(u, run.frames[0], i), 407);
    }
  }
});

test('the same default gives 407 SPD and mirrors the cut at +217 and overtake at +218', () => {
  const battle = exampleBattle('susano');
  const original = structuredClone(battle);
  const run = simulate(battle);
  assert.deepEqual(battle, original);
  assert.equal(run.frames[4].tie, true);
  assert.equal(run.frames[4].actor, 1);
  assert.deepEqual(run.frames[5].bars.slice(2), [142157.4, 142450]);
  assert.equal(run.frames[5].actor, 3);
  const hint = opening(battle, run);
  assert.equal(hint.ally, 2);
  assert.equal(hint.increase, 1);
  assert.equal(hint.gap, 292.6);
  battle.teams[0].units[2].plus += hint.increase;
  const faster = simulate(battle);
  assert.deepEqual(faster.frames[5].bars.slice(2), [142537.5, 142450]);
  assert.deepEqual(faster.frames[6].bars.filter((_, i) => i === 0 || i === 3), [171431.4, 170940]);
  assert.deepEqual(faster.turns.slice(0, 4).map(f => f.actor), [1, 2, 0, 3]);
  assert.equal(opening(battle, faster).status, 'tie'); // equal Chilling openers only
});

test('Susano at the screenshot speed of 355 can be cut after Icaru', () => {
  const battle = mirror(218);
  battle.teams[0].units[0].plus = 200;
  const run = simulate(battle);
  assert.equal(run.units[0].speed, 355);
  assert.equal(run.frames[5].bars[0], 134935.5);
  assert.equal(run.frames[5].actor, 2);
  assert.equal(run.frames[6].actor, 3);
  assert.equal(opening(battle, run).ally, 0);
});

test('Chilling passive button and simulation agree on all legacy settings', () => {
  const b = mirror(217);
  const unit = b.teams[0].units[1];
  assert.equal(passives.definition(unit).id,11511);
  for (const [setting,active] of [[undefined,false],['off',false],['none',true],['will',true],['shield',true],['both',true]]) {
    unit.chilling = setting;
    assert.equal(passives.enabled(unit),active);
    assert.equal(!!simulate(b).units[1].passive,active);
  }
});

test('a missing legacy setting stays off and cannot leak into a different monster', () => {
  const battle = mirror(217);
  const units = battle.teams[0].units;
  units[0].chilling = 'both';
  delete units[1].chilling;
  battle.teams[1].units[0].chilling = 'off';
  const run = simulate(battle);
  assert.ok(run.units.every(u => !u.passive));
  assert.deepEqual(run.frames[1].stacks, [0, 0, 0, 0]);
  assert.deepEqual(run.frames[1].bars, [24990, 25690, 26180, 25690]);
});

test('Will expires on the first action, Shield on the third, S2 adds SPD and CR separately', () => {
  const battle = mirror(217);
  const unit = battle.teams[0].units[1];
  battle.teams = [{ ...battle.teams[0], units: [unit] }, { units: [] }];
  for (const [state, expected] of [['both', [2,3,3,0]], ['none', [0,2,2,0]],
    ['will', [1,2,2,0]], ['shield', [1,3,3,0]]]) {
    unit.chilling = state;
    const { frames, turns } = simulate(battle, 4);
    assert.deepEqual(turns.map(f => f.stacks[0]), expected);
    assert.equal(frames[turns[0].tick + 1].stacks[0], expected[1]);
    assert.equal(frames[turns[2].tick + 1].bars[0], 25690);
  }
});

test('a manual SPD buff counts once, does not remove Will and does not add a CR buff', () => {
  const battle = exampleBattle('spd');
  // Use an unnamed source here. Adriana's real S3 also gives ATK and immunity.
  delete battle.teams[0].units[0].monsterId;
  const unit = mirror(217).teams[0].units[1];
  Object.assign(unit, { plus: 100, buffTurns: 0 });
  battle.teams[0].units[1] = unit;
  const { frames, units } = simulate(battle);
  assert.equal(frames[5].stacks[1], 2);
  assert.equal(frames[6].stacks[1], 3);
  assert.equal(frameSpeed(units[1], frames[6], 1), 357.5);
  assert.equal(frames[units[1].actedAt + 1].stacks[1], 2);
});

test('Adriana S3 refreshes Will, adds ATK once and retains the rune shield', () => {
  const battle = exampleBattle('spd');
  battle.teams[0].units[1] = { ...mirror(217).teams[0].units[1], plus:100, buffTurns:0 };
  const { frames, units } = simulate(battle);
  assert.equal(frames[5].stacks[1], 2);
  assert.equal(frames[6].stacks[1], 4);
  assert.equal(frameSpeed(units[1], frames[6], 1), 383.5);
  assert.equal(frames[units[1].actedAt + 1].stacks[1], 4);
});

test('invalid starting effects are rejected', () => {
  const battle = mirror(217);
  battle.teams[0].units[1].chilling = 'unknown';
  assert.throws(() => simulate(battle), /Chilling/);
});

test('a teammate’s rune shield affects Chilling and Elsharion on the same side only', () => {
  const chilling = { monsterId:20711, base:101, plus:165, chilling:'none' };
  const ally = { monsterId:19214, base:100, plus:20, runeShield:true };
  const c = { mode:'normal', teams:[
    { tower:15, units:[chilling, ally] },
    { tower:15, units:[{ base:103, plus:171 }, { ...chilling }] },
  ] };
  const { units, turns, frames } = simulate(c);
  assert.deepEqual(frames[0].stacks, [1, 2, 0, 0]);
  assert.deepEqual(units.map((u,i) => frameSpeed(u,frames[0],i)), [301, 145, 290, 282]);
  assert.equal(turns[0].actor, 0);
  assert.deepEqual(turns.filter(f => f.actor === 0).slice(0,4).map(f => f.stacks[0]), [1,1,1,0]);
  chilling.chilling = 'off';
  assert.equal(simulate(c, 1).turns[0].actor, 2);
});

test('own Will and team Shield combine with legacy presets without duplicate stacks', () => {
  const u = { monsterId:20711, base:101, plus:165, chilling:'none', will:true };
  const other = { ...u, will:false, chilling:'shield' };
  const c = { mode:'normal', teams:[{ units:[u, other] }, { units:[] }] };
  assert.deepEqual(simulate(c, 1).frames[0].stacks, [2,1]);
  Object.assign(u, { chilling:'both', runeShield:true });
  assert.deepEqual(simulate(c, 1).frames[0].stacks, [2,1]);
  other.chilling = 'none';
  delete u.runeShield;
  assert.deepEqual(simulate(c, 1).frames[0].stacks, [2,1]);
});
