'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { simulate } = require('../public/engine');
const { editRoster, restore, save } = require('../public/battle');
const exampleBattle = require('../public/example');
const { byId } = require('../public/catalog');

const unit = (speed, effects) => ({ base: 100, plus: speed - 100, ...effects });
const battle = (allies, enemies) => ({ mode: 'normal', teams: [{ units: allies }, { units: enemies }] });

test('Berenice boosts her team once, then Konamiya boosts only Lushen with overflow', () => {
  const config = exampleBattle('konamiya');
  for (const team of config.teams) for (const u of team.units) {
    const monster = byId.get(u.monsterId);
    assert.equal(monster.name, u.name);
    assert.equal(monster.speed, u.base);
  }
  const { frames, turns } = simulate(config);
  assert.deepEqual(turns.slice(0, 4).map(f => [f.tick, f.actor]), [[4, 0], [5, 1], [6, 2], [7, 3]]);
  assert.deepEqual(frames.filter(f => f.appliedATB).map(f => f.tick), [5, 6]);
  assert.deepEqual(frames[5].appliedATB.deltas, [30000, 30000, 30000, 0]);
  assert.deepEqual(frames[6].appliedATB.deltas, [0, 0, 100000, 0]);
  assert.deepEqual(frames[6].bars, [96066, 24479, 196528, 152040]);
});

test('single enemy reduction floors at zero before SPD gain, independent of the allied buff', () => {
  const caster = unit(300, {
    boost: -50, boostTarget: { side: 1, slot: 1 },
    buffTurns: 2, buffTarget: { side: 0, slot: 1 },
  });
  const { frames } = simulate(battle([caster, unit(200)], [unit(250), unit(110)]));
  assert.deepEqual(frames[6].appliedATB.deltas, [0, 0, 0, -38500]);
  assert.deepEqual(frames[6].bars, [21000, 88200, 105000, 7700]);
  assert.deepEqual(frames[6].remaining, [0, 2, 0, 0]);
});

test('self boost on the second side applies after reset and does not guarantee a turn', () => {
  const caster = unit(300, { boost: 80, boostTarget: { side: 1, slot: 0 } });
  const { frames } = simulate(battle([unit(250)], [caster, unit(100)]));
  assert.deepEqual(frames[6].bars, [105000, 101000, 42000]);
  assert.equal(frames[6].actor, 0);
});

test('reordering duplicate monsters keeps the actual recipient for both teams', () => {
  const b = exampleBattle('konamiya');
  const [ours, theirs] = b.teams.map(t => t.units);
  const [, kona, lushen] = ours;
  ours.push({ ...lushen });
  Object.assign(theirs[0], { boost: -20, boostTarget: { side: 0, slot: 2 } });
  Object.assign(kona, { buffTurns: 1, buffTarget: { side: 0, slot: 1 } });
  editRoster(b, 0, list => list.reverse());
  assert.equal(ours[kona.boostTarget.slot], lushen);
  assert.equal(ours[theirs[0].boostTarget.slot], lushen);
  assert.equal(ours[kona.buffTarget.slot], kona);
  assert.deepEqual(simulate(b).frames[6].appliedATB.deltas, [0, 100000, 0, 0, 0]);
  editRoster(b, 0, list => list.splice(1, 1));
  assert.equal(kona.boost, 0);
  assert.equal(kona.boostTarget, undefined);
  assert.equal(theirs[0].boost, 0);
  assert.equal(kona.buffTurns, 1);
  assert.equal(ours[kona.buffTarget.slot], kona);
  assert.equal(ours[2].boost, 30);
});

test('replacing a recipient disables only its effect instead of retargeting the team', () => {
  const b = exampleBattle('konamiya');
  const [first, kona] = b.teams[0].units;
  first.buffTarget = { side: 0, slot: 2 };
  editRoster(b, 0, list => { list[2] = unit(160); });
  assert.equal(first.buffTurns, 0);
  assert.equal(first.buffTarget, undefined);
  assert.equal(first.boost, 30);
  assert.equal(kona.boost, 0);
  assert.equal(simulate(b).frames[6].appliedATB, null);
});

test('restoring local battles preserves selected targets and migrates legacy self buffs', () => {
  const b = exampleBattle('konamiya');
  const storage = { getItem() { return this.value; }, setItem(key, value) { this.value = value; } };
  b.teams[0].units[0].buffSelf = true;
  save(b, storage);
  const loaded = restore(storage);
  const [first, kona] = loaded.teams[0].units;
  assert.deepEqual(first.buffTarget, { side: 0, slot: 0 });
  assert.equal(first.buffSelf, undefined);
  assert.deepEqual(kona.boostTarget, { side: 0, slot: 2 });
  assert.deepEqual(simulate(loaded).frames[5].remaining, [2, 0, 0, 0]);
  save(loaded, storage);
  assert.deepEqual(restore(storage), loaded);
});

test('invalid recipients never fall back to a team-wide cast', () => {
  const enemy = { side: 1, slot: 0 };
  for (const effects of [
    { boost: 100, boostTarget: enemy },
    { boost: -50, boostTarget: { side: 0, slot: 0 } },
    { boost: 30, boostTarget: { side: 0, slot: 1 } },
    { buffTurns: 2, buffTarget: enemy },
  ]) {
    assert.throws(() => simulate(battle([unit(300, effects)], [unit(250)])), /цель/);
  }
});
