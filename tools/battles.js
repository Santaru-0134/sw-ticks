// Regression inputs for the simulator and old local saves. Never loaded on the site.
function exampleBattle(kind = 'atb') {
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
