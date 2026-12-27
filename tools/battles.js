// Regression inputs for the simulator and old local saves. Never loaded on the site.
function exampleBattle(kind = 'atb') {
  if (kind === 'megan') return require('../public/workspace').lessonBattle();
  if (kind === 'siege' || kind === 'elsharion') {
    const battle = require('../public/battle');
    const catalog = require('../public/catalog');
    const sample = battle.empty();
    const [us, them] = sample.teams;
    const member = (id, name, plus, swift) => ({
      ...catalog.select(catalog.byId.get(id)), name, plus, swift,
    });
    if (kind === 'elsharion') {
      us.units.push(member(26811, 'Адриана', 172, false), member(25812, 'Мириам', 171, false),
        member(19214, 'Эльцарион', 105, false));
      them.units.push(member(13912, 'Клара', 148, false));
      battle.applySkill(sample, { side:0, slot:0 }, 16611);
      battle.applySkill(sample, { side:0, slot:1 }, 15607);
      return sample;
    }
    us.lead = 28;
    them.lead = 24;
    us.units.push({ ...member(20711, 'Чиллинг', 216, true), chilling: 'both' },
      { ...member(29012, 'Ечжи', 195, true), artifact:24 },
      { ...member(18311, 'Михянг', 164, false), artifact:24 });
    them.units.push(member(19613, 'Циклид', 212, true));
    battle.applySkill(sample, { side:0, slot:0 }, 11506);
    battle.applySkill(sample, { side:0, slot:1 }, 18727, { side:0, slot:2 });
    return sample;
  }
  if (kind === 'konamiya') {
    return {
      mode: 'normal',
      teams: [
        { lead: 24, tower: 15, units: [
          { monsterId: 24912, name: 'Berenice', base: 105, plus: 217, swift: true, boost: 30, buffTurns: 2 },
          { monsterId: 10911, name: 'Konamiya', base: 91, plus: 142, swift: false, boost: 100, boostTarget: { side: 0, slot: 2 } },
          { monsterId: 13413, name: 'Lushen', base: 103, plus: 0, swift: false, boost: 0 },
        ] },
        { lead: 24, tower: 15, units: [
          { monsterId: 24912, name: 'Berenice', base: 105, plus: 216, swift: true, boost: 0 },
        ] },
      ],
    };
  }
  if (kind === 'cichlid') {
    return {
      mode: 'normal',
      teams: [
        { lead: 0, tower: 15, units: [
          { monsterId: 20711, name: 'Chilling', base: 101, plus: 204, swift: true, boost: 0, chilling: 'both' },
        ] },
        { lead: 0, tower: 15, units: [
          { monsterId: 19613, name: 'Cichlid', base: 113, plus: 230, swift: true, boost: 0 },
        ] },
      ],
    };
  }
  if (kind === 'susano') {
    const chilling = { monsterId: 20711, name: 'Chilling', base: 101, plus: 221,
      swift: true, boost: 0, chilling: 'both', buffTurns: 2 };
    return {
      mode: 'normal',
      teams: [
        { lead: 30, tower: 15, units: [
          { monsterId: 13511, name: 'Susano', base: 107, plus: 202, swift: true, boost: 0, artifact: 44 },
          { ...chilling },
          { monsterId: 11031, name: 'Icaru 2A', base: 108, plus: 217, swift: true, boost: 0, artifact: 44 },
        ] },
        { lead: 30, tower: 15, units: [{ ...chilling }] },
      ],
    };
  }
  if (kind === 'spd') {
    return {
      mode: 'normal',
      teams: [
        { lead: 0, tower: 15, units: [
          { monsterId: 26811, name: 'Adriana', base: 111, plus: 172, swift: true, boost: 0, buffTurns: 2 },
          { monsterId: 19411, name: 'Galleon', base: 108, plus: 155, swift: false, boost: 0, artifact: 24 },
        ] },
        { lead: 0, tower: 15, units: [
          { monsterId: 19713, name: 'Triton', base: 116, plus: 163, swift: true, boost: 0 },
        ] },
      ],
    };
  }
  return {
    mode: 'normal',
    teams: [
      { lead: 0, tower: 15, units: [
        { monsterId: 18913, name: 'Tiana',   base: 96,  plus: 189, swift: true,  boost: 30 },
        { monsterId: 19411, name: 'Galleon', base: 108, plus: 127, swift: false, boost: 0 },
        { monsterId: 14412, name: 'Zaiross', base: 98,  plus: 121, swift: false, boost: 0 },
      ] },
      { lead: 0, tower: 15, units: [
        { monsterId: 19713, name: 'Triton',  base: 116, plus: 164, swift: true,  boost: 0 },
      ] },
    ],
  };
}

module.exports = exampleBattle;
