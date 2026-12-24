'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { simulate, opening } = require('../public/engine');
const { tune, mirror, startSpeeds, teamPlusAtSpeed } = require('../public/tune');
const example = require('../tools/battles');

function arena() {
  const b = example('konamiya');
  const [ours, enemy] = b.teams;
  ours.units.splice(1,2,...['Aragorn','Odin'].map(name =>
    ({ name, base: 102, plus: 0, swift: false, boost: 0 })));
  enemy.units[0] = mirror(ours.units[0]);
  return b;
}

test('presets lower the opener and raise followers to the exact 5- and 6-tick thresholds', () => {
  const b = arena();
  const [ours, enemy] = b.teams;
  for (const u of ours.units) Object.assign(u, { swift:false, plus:u.base === 105 ? 210 : 130 });
  enemy.units[0] = mirror(ours.units[0]);
  const opponent = structuredClone(enemy);
  assert.deepEqual(startSpeeds(b), [356,272,272,356]);
  for (const [speed, expected, ticks] of [[286,[140,144,144],5],[239,[93,97,97],6]]) {
    const values = teamPlusAtSpeed(b, speed);
    assert.deepEqual(values, expected);
    ours.units.forEach((unit, i) => { unit.plus = values[i]; });
    assert.deepEqual(startSpeeds(b), [speed,speed,speed,356]);
    assert.ok(simulate(b).units.slice(0,3).every(u => u.soloTicks === ticks));
    assert.deepEqual(teamPlusAtSpeed(b, speed), expected);
    assert.deepEqual(enemy, opponent);
  }
});

test('presets respect individual leaders, Swift rounding, tower and Chilling before skills', () => {
  for (const mode of ['normal','rta','raid']) {
    const b = example('susano');
    b.mode = mode;
    b.teams[1].units = [];
    const team = b.teams[0];
    team.units[0].leadOverride = 0;
    team.units[2].leadOverride = 12.5;
    team.units[2].plus = 0; // Swift was just enabled without enough green SPD.
    for (const tower of [0,15]) {
      team.tower = tower;
      for (const target of [239,286]) {
        const before = structuredClone(b);
        const values = teamPlusAtSpeed(b, target);
        assert.deepEqual(b, before);
        team.units.forEach((u, i) => { u.plus = values[i]; });
        assert.deepEqual(startSpeeds(b), [target,target,target]);
      }
    }
  }
});

test('empty teams and unreachable exact targets never partially update the team', () => {
  const b = arena();
  b.teams[0].units[2].base = 200;
  const before = structuredClone(b);
  assert.throws(() => teamPlusAtSpeed(b, 239), /Odin.*278/);
  assert.deepEqual(b, before);
  b.teams[0].units = [];
  assert.deepEqual(teamPlusAtSpeed(b, 286), []);
});

function checkMinimum(b, strict = false) {
  const original = structuredClone(b);
  const plan = tune(b, strict);
  assert.deepEqual(b, original);
  assert.equal(plan.status, 'ok');
  const units = plan.battle.teams[0].units;
  assert.deepEqual(units[0], b.teams[0].units[0]);
  assert.deepEqual(plan.battle.teams[1], b.teams[1]);
  const run = simulate(plan.battle);
  assert.ok(['clear', 'tie'].includes(opening(plan.battle,run).status));
  const order = plan.rows.map((r,i) => [i, r.tick]);
  assert.deepEqual(run.turns.slice(0, units.length).map(f => [f.actor,f.tick]), order);
  for (let i=1; i<units.length; i++) {
    const unit = units[i];
    const floor = unit.swift ? Math.ceil(unit.base / 4) : 0;
    assert.ok(unit.plus >= floor);
    if (unit.plus === floor) continue;
    unit.plus--;
    const trial = simulate(plan.battle,units.length);
    assert.ok(trial.turns.some((f,j) => f.actor !== j || (strict && j > 0 && f.tie)),
      'One less green SPD must break the requested order or strict lead');
    unit.plus++;
  }
  return plan;
}

test('copy keeps green SPD, Swift and starting passive but has independent skills and leadership', () => {
  const u = { ...example('susano').teams[0].units[1], boost: 30, leadOverride: 33, artifact: 20 };
  const copy = mirror(u);
  assert.equal(copy.plus,u.plus);
  assert.equal(copy.swift,true);
  assert.equal(copy.chilling,'both');
  assert.equal(copy.leadOverride,undefined);
  assert.equal(copy.boost,0);
  assert.equal(copy.buffTurns,0);
  copy.plus++;
  assert.notEqual(u.plus,copy.plus);
});

test('mirrored Berenice offers the green minimum and a verified strict follow-up', () => {
  const b = arena();
  assert.deepEqual(startSpeeds(b), [363,142,142,363]);
  const tied = checkMinimum(b);
  assert.deepEqual(tied.rows.map(r => r.plus), [217,124,124]);
  assert.deepEqual(tied.ties, [{ tick:4, enemy:true, ally:false },{ tick:5, enemy:false, ally:true }]);
  const strict = checkMinimum(b, true);
  assert.deepEqual(strict.rows.map(r => r.plus), [217,125,124]);
  assert.deepEqual(strict.rows.map(r => r.tick), [4,5,6]);
  assert.equal(strict.ties.length,1);
});

test('boost, speed buff and both give distinct recommendations, recipient artifacts matter', () => {
  const b = arena();
  const [first, second, third] = b.teams[0].units;
  first.buffTurns = 0;
  assert.deepEqual(checkMinimum(b).rows.map(r => r.speed), [363,292,292]);
  first.buffTurns = 2;
  first.boost = 0;
  assert.deepEqual(checkMinimum(b).rows.map(r => r.speed), [363,343,330]);
  first.boost = 30;
  third.artifact = 44;
  assert.deepEqual(checkMinimum(b).rows.map(r => r.speed), [363,263,256]);
  second.swift = true;
  second.leadOverride = 0;
  assert.deepEqual(checkMinimum(b).rows.map(r => r.speed), [363,263,256]);
  assert.equal(checkMinimum(b).rows[1].plus, 146);
});

test('a faster extra threat prevents applying a false result, including after leader changes', () => {
  const b = arena();
  b.teams[1].units.push({ ...b.teams[1].units[0], plus:218 });
  assert.deepEqual(tune(b), { status:'slower', threat:1, speed:364, plus:219 });
  b.teams[1].lead = 0;
  checkMinimum(b);
  b.teams[1].units[0].leadOverride = 33;
  assert.equal(tune(b).status, 'slower');
});

test('single-target boosts in a chain are respected, impossible positions are blocked', () => {
  const b = example('konamiya');
  assert.equal(checkMinimum(b).rows[2].plus,0);
  const first = b.teams[0].units[0];
  Object.assign(first,{ boost:100, boostTarget:{ side:0, slot:2 }, buffTurns:0 });
  assert.equal(tune(b).status,'blocked');
  assert.equal(tune(b).rows,undefined);
});

test('Swift lower bounds, individual speed buffs and two to six allies in all modes', () => {
  for (const mode of ['normal','rta','raid']) {
    for (let n=2; n<=6; n++) {
      const b = arena();
      b.mode = mode;
      const units = b.teams[0].units;
      units.splice(2,1,...Array.from({ length:n-2 },(_,i) => ({
        name:'Ally', base:100+i, plus:300, swift:true, artifact:24,
      })));
      units[0].buffTarget = { side:0, slot:1 };
      checkMinimum(b);
    }
  }
});

test('the full simulator validates empty ticks and passive stacks', () => {
  const b = example('susano');
  const [susano,chilling,icaru] = b.teams[0].units;
  b.teams[0].units = [chilling,icaru,susano];
  // Icaru gets one tick of +43% by tick 5, so it must beat 407 * 5 / 5.43.
  assert.deepEqual(checkMinimum(b,true).rows.map(r => r.speed), [407,375,356]);
  const c = arena();
  c.teams[1].units[0] = {base:100,plus:0};
  c.teams[0].units[0].boost = 0;
  checkMinimum(c);
});
