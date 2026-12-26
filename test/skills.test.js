'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { byId, select } = require('../public/catalog');
const skills = require('../public/skills');
const { empty, applySkill, skillsFor, allySkillsFor, matchesSkill, clearSkill,
  editRoster, save, restore, setBuffTurns } = require('../public/battle');
const { simulate, opening, RATES } = require('../public/engine');

const source = { side: 0, slot: 0 };
const ally = { side: 0, slot: 1 };
const enemy = { side: 1, slot: 1 };

function setup(monsterId, side = 0) {
  const b = empty();
  const make = (id, plus) => ({ ...select(byId.get(id)), plus, artifact: 23 });
  b.teams[side].lead = 24;
  b.teams[side].units.push(
    { ...make(monsterId, 215), swift: true, leadOverride: 19 },
    make(13413, 118), make(13413, 121)
  );
  b.teams[1 - side].units.push(make(13912, 150), make(19713, 98));
  return b;
}

test('bindings have unique form/skill keys and resolve against the catalog', () => {
  const seen = new Set();
  for (const skill of skills) {
    const { monsterId, skillId, swarfarmId, slot, effects } = skill;
    assert.ok(byId.has(monsterId));
    assert.ok([skillId, swarfarmId, slot].every(id => Number.isSafeInteger(id) && id > 0));
    const key = monsterId + '/' + skillId;
    assert.ok(!seen.has(key), key);
    seen.add(key);
    assert.ok(Object.keys(effects).length);
    const b = setup(monsterId);
    const target = Object.values(effects).some(e => e.target === 'enemy') ? enemy : ally;
    applySkill(b, source, skillId, target);
    simulate(b); // The engine validates all catalog magnitudes and durations.
  }
});

test('allied skill selection excludes cuts, slows, mixed skills and unsupported passives', () => {
  assert.deepEqual(allySkillsFor(32211).map(s => s.slot), [2, 4]);
  assert.deepEqual(allySkillsFor(14111), []);
  assert.equal(skillsFor(14111).length, 2);
  const selected = [...byId.keys()].flatMap(id => allySkillsFor(id));
  assert.ok(selected.length > 0);
  for (const { effects, swarfarmId } of selected) {
    assert.ok(![1015, 1096, 1067].includes(swarfarmId));
    assert.ok(!effects.slowTurns);
    assert.ok(!effects.boost || effects.boost.value > 0);
    assert.ok(Object.values(effects).every(e => ['all', 'self', 'ally'].includes(e.target)));
  }
});

test('switching Zenitsu S2 and S4 clears the previous self effect', () => {
  const b = setup(32211);
  const caster = b.teams[0].units[0];
  applySkill(b, source, 21606);
  applySkill(b, source, 21616);
  assert.equal(caster.buffTurns, 0);
  assert.equal(caster.buffTarget, undefined);
  assert.equal(caster.boost, 50);
  assert.deepEqual(caster.boostTarget, source);
  applySkill(b, source, 21606);
  assert.equal(caster.boost, 0);
  assert.equal(caster.boostTarget, undefined);
  assert.equal(caster.buffTurns, 2);
  assert.deepEqual(caster.buffTarget, source);
});

test('every selectable skill has a local icon and matches only its own settings', () => {
  const { readFileSync } = require('node:fs');
  for (const id of byId.keys()) {
    const options = allySkillsFor(id);
    for (const skill of options) {
      const png = readFileSync(require.resolve('../public/skill-icons/' + skill.skillId + '.png'));
      assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
      const b = setup(id);
      const caster = b.teams[0].units[0];
      const before = { ...caster };
      assert.ok(!matchesSkill(caster, source, skill));
      applySkill(b, source, skill.skillId, ally);
      assert.deepEqual(options.filter(s => matchesSkill(caster, source, s)), [skill]);
      clearSkill(caster);
      assert.deepEqual(caster, { ...before, boost: 0, buffTurns: 0, slowTurns: 0 });
      assert.ok(!matchesSkill(caster, source, skill));
    }
  }
});

test('skill highlight follows manual edits, saves, duplicate targets and reordering', () => {
  const b = setup(27214);
  const skill = allySkillsFor(27214).find(s => s.skillId === 17009);
  const caster = applySkill(b, source, skill.skillId, ally);
  caster.boostTarget = { side: 0, slot: 2 };
  assert.ok(!matchesSkill(caster, source, skill));
  caster.buffTarget = { ...caster.boostTarget };
  assert.ok(matchesSkill(caster, source, skill));
  caster.slowTurns = 1;
  assert.ok(!matchesSkill(caster, source, skill));
  caster.slowTurns = 0;
  editRoster(b, 0, units => units.reverse());
  const moved = { side: 0, slot: 2 };
  const saved = restore({ getItem: () => JSON.stringify(b) });
  assert.ok(matchesSkill(saved.teams[0].units[2], moved, skill));
  editRoster(saved, 0, units => units.shift());
  assert.ok(!matchesSkill(saved.teams[0].units[1], ally, skill));
});

// Independent manual inputs, including the shared recipient of both S2 effects.
const cases = [
  [19513, 10313, { buffTurns: 3, buffTarget: source, extraTurn: 1 }],
  [21015, 11815, { buffTurns: 3, extraTurn: 1 }],
  [34712, 23907, { buffTurns: 2, buffTarget: source, extraTurn: 1 }],
  [21012, 11807, { boost: 100, boostTarget: ally, buffTurns: 2, buffTarget: ally }],
  [21014, 11809, { boost: 100, boostTarget: ally, buffTurns: 2, buffTarget: ally }],
  [10911, 1906, { boost: 100, boostTarget: ally }],
  [11533, 2563, { boost: 30, buffTurns: 2 }],
  [15931, 7361, { boost: 20 }],
  [11034, 2064, { boost: 30 }],
  [10131, 1156, { boost: 25, boostTarget: ally }],
  [11731, 2761, { boost: 50 }],
  [16214, 7414, { boost: 23 }],
  [18012, 8812, { boost: 30, buffTurns: 1 }],
  [18011, 8811, { boost: 30 }],
  [19615, 10410, { boost: 40, boostTarget: ally }],
  [20213, 11013, { boost: 50, boostTarget: source, buffTurns: 2, buffTarget: source }],
  [32211, 21606, { buffTurns: 2, buffTarget: source }],
  [32211, 21616, { boost: 50, boostTarget: source }],
  [18411, 9211, { boost: 20 }],
  [16114, 7214, { buffTurns: 1 }],
  [15911, 7311, { boost: 20 }],
  [29012, 18727, { boost: 15, boostTarget: ally }],
  [26811, 16611, { buffTurns: 2 }],
  [24912, 14812, { boost: 30, buffTurns: 2 }],
  [27214, 17009, { boost: 50, boostTarget: ally, buffTurns: 1, buffTarget: ally }],
  [27214, 17014, { boost: 20 }],
  [14111, 5706, { slowTurns: 2, slowTarget: enemy }],
  [14111, 5711, { boost: -70 }],
  [10815, 1710, { boost: 50, boostTarget: source }], // Camules
  [11513, 2513, { boost: 30, buffTurns: 2 }], // Bernard 1A
  [18913, 9713, { boost: 30 }], // Tiana
  [19713, 10513, { boost: -50 }], // Triton
  [22111, 12811, { boost: -70, boostTarget: enemy }], // Herne
  [14034, 5659, { boost: 15, buffTurns: 2 }], // Eshir 2A
  [27211, 17006, { boost: 50, boostTarget: ally, buffTurns: 1, buffTarget: ally }],
  [25414, 15319, { buffTurns: 1, buffTarget: source }], // ROBO-E65
  [20812, 11607, { boost: -30 }], // Bulldozer 1A
  [20832, 11657, { boost: -50 }], // Bulldozer 2A
];

for (const [monsterId, skillId, manual] of cases) {
  test(byId.get(monsterId).title + ' / ' + skillId + ' matches manual input on either side in every mode', () => {
    for (const side of [0, 1]) {
      const auto = setup(monsterId, side);
      const expected = structuredClone(auto);
      const fields = { ...manual };
      for (const key of ['boostTarget', 'buffTarget', 'slowTarget']) {
        const target = manual[key];
        if (target) fields[key] = { side: side === 0 ? target.side : 1 - target.side, slot: target.slot };
      }
      Object.assign(expected.teams[side].units[0], fields);
      const selected = fields.boostTarget ?? fields.buffTarget ?? fields.slowTarget;
      applySkill(auto, { side, slot: 0 }, skillId, structuredClone(selected));
      for (const mode of Object.keys(RATES)) {
        auto.mode = expected.mode = mode;
        const run = simulate(auto);
        const reference = simulate(expected);
        assert.deepEqual(run, reference);
        assert.deepEqual(opening(auto, run), opening(expected, reference));
      }
    }
  });
}

test('switching and repeating Kovarci skills replaces both effects without stacking', () => {
  const b = setup(27214);
  const caster = b.teams[0].units[0];
  Object.assign(caster, { slowTurns: 3, slowTarget: enemy, buffSelf: true });
  const target = { ...ally };
  applySkill(b, source, 17009, target);
  target.slot = 2;
  assert.deepEqual(caster.boostTarget, ally);
  assert.deepEqual(caster.buffTarget, ally);
  assert.equal(caster.buffSelf, undefined);
  assert.equal(caster.slowTarget, undefined);
  assert.equal(caster.slowTurns, 0);
  applySkill(b, source, 17014);
  assert.equal(caster.buffTurns, 0);
  assert.equal(caster.buffTarget, undefined);
  assert.equal(caster.boostTarget, undefined);
  assert.equal(caster.boost, 20);
  applySkill(b, source, 17009, target);
  applySkill(b, source, 17009, target);
  const { frames, turns } = simulate(b);
  assert.deepEqual(frames.filter(f => f.appliedATB).map(f => f.appliedATB.deltas), [[0, 0, 50000, 0, 0]]);
  assert.deepEqual(turns.filter(f => f.cast).map(f => f.cast), [1]);
});

test('different awakening levels cannot share a binding even for the same skill name', () => {
  const b = setup(20832);
  const before = structuredClone(b);
  assert.throws(() => applySkill(b, source, 11607), /недоступен/);
  assert.deepEqual(b, before);
  assert.equal(applySkill(b, source, 11657).boost, -50);
  const bernard = setup(11533);
  assert.throws(() => applySkill(bernard, source, 2513), /недоступен/);
  assert.equal(applySkill(bernard, source, 2563).boost, 30);
});

test('2A starts unskilled, recognizes each upgrade and keeps the saved amount', () => {
  for (const [id, levels] of [[11533,[30,31.5,34.5]], [15931,[20,22]], [11034,[30,33]],
                              [10131,[25,30]], [11731,[50,55]]]) {
    const b = setup(id);
    const skill = allySkillsFor(id)[0];
    assert.deepEqual(skill.boostLevels, levels);
    const caster = applySkill(b, source, skill.skillId, ally);
    assert.equal(caster.boost, levels[0]);
    for (const value of levels) {
      caster.boost = value;
      const saved = restore({ getItem: () => JSON.stringify(b) });
      assert.equal(saved.teams[0].units[0].boost, value);
      assert.ok(matchesSkill(saved.teams[0].units[0], source, skill));
      assert.equal(simulate(saved).turns[0].boost, value * 1000);
    }
    caster.boost = 12.35;
    assert.ok(!matchesSkill(caster, source, skill));
    assert.equal(applySkill(b, source, skill.skillId, ally).boost, levels[0]);
  }
});

test('Chilling S2 uses the existing speed and critical rate passive interaction', () => {
  const b = setup(20711);
  b.teams[0].units[0].chilling = 'none';
  const manual = structuredClone(b);
  manual.teams[0].units[0].buffTurns = 2;
  applySkill(b, source, 11506);
  const run = simulate(b);
  assert.deepEqual(run, simulate(manual));
  assert.equal(run.frames[run.units[0].actedAt + 1].stacks[0], 2);
});

test('Luer switches between one enemy and the entire opposing team', () => {
  const b = setup(14111);
  applySkill(b, source, 5706, enemy);
  const caster = applySkill(b, source, 5711);
  assert.equal(caster.slowTarget, undefined);
  assert.equal(caster.slowTurns, 0);
  assert.equal(caster.boost, -70);
  applySkill(b, source, 5706, enemy);
  assert.equal(caster.boost, 0);
  assert.deepEqual(caster.slowTarget, enemy);
});

test('missing targets, wrong IDs, wrong side and SPD conflicts leave the entire battle intact', () => {
  const b = setup(27214);
  const team = b.teams[0];
  applySkill(b, source, 17014);
  setBuffTurns(team, team.units[1], 2);
  const before = structuredClone(b);
  for (const target of [undefined, enemy, { side: 0, slot: 3 }, { side: 0, slot: '1' }]) {
    assert.throws(() => applySkill(b, source, 17009, target), /цель/);
  }
  assert.throws(() => applySkill(b, source, 17009, ally), /SPD/);
  assert.throws(() => applySkill(b, enemy, 17014), /недоступен/);
  assert.throws(() => applySkill(b, source, 3563, ally), /недоступен/); // SWARFARM ID
  assert.throws(() => applySkill(b, source, 2, ally), /недоступен/); // slot
  assert.throws(() => applySkill(b, { side: 2, slot: 0 }, 17014), /источник/);
  assert.deepEqual(b, before);
  assert.throws(() => applySkill(setup(15931), source, 7311), /недоступен/);
  assert.deepEqual(skillsFor(null), []);
  setBuffTurns(team, team.units[1], 0);
  applySkill(b, source, 17009, ally);
});

test('both effects follow the chosen duplicate, then clear when it leaves', () => {
  const b = setup(27214);
  const caster = applySkill(b, source, 17009, ally);
  editRoster(b, 0, units => units.push(...units.splice(1, 1)));
  assert.deepEqual(caster.boostTarget, { side: 0, slot: 2 });
  assert.deepEqual(caster.buffTarget, caster.boostTarget);
  editRoster(b, 0, units => units.pop());
  assert.equal(caster.boost, 0);
  assert.equal(caster.buffTurns, 0);
  assert.ok(simulate(b).frames.every(f => !f.appliedATB && !f.cast));
});

test('manual corrections survive saving and loading without reapplying a preset', () => {
  const b = setup(27214);
  const caster = applySkill(b, source, 17009, ally);
  caster.boost = 12.35;
  caster.boostTarget = { side: 0, slot: 2 };
  setBuffTurns(b.teams[0], caster, 0);
  const storage = { getItem() { return this.value; }, setItem(key, value) { this.value = value; } };
  save(b, storage);
  const restored = restore(storage);
  assert.deepEqual(restored, b);
  const frames = simulate(restored).frames;
  assert.deepEqual(frames.find(f => f.appliedATB).appliedATB.deltas, [0, 0, 12350, 0, 0]);
  assert.ok(frames.every(f => !f.cast));
});
