// Browser persistence is optional, including when opening index.html locally.
const SwBattle = (() => {
  'use strict';
  const { simulate, RATES } = typeof module !== 'undefined' ? require('./engine') : SwTicks;
  const catalog = typeof module !== 'undefined' ? require('./catalog') : SwCatalog;
  const key = 'sw-ticks.battle.v2';

  function empty(mode = 'normal') {
    return { mode, teams: [0, 1].map(() => ({ lead: 0, tower: 15, units: [] })) };
  }

  function buffSource(team) {
    return team.units.find(u => u.buffTurns > 0);
  }

  // Both the editor and guided shortcuts use the same per-team lock.
  function setBuffTurns(team, unit, turns) {
    const source = buffSource(team);
    if (turns && source && source !== unit) return false;
    unit.buffTurns = turns;
    if (!turns) delete unit.buffTarget;
    return true;
  }

  // Follow the actual recipient across reordering. Losing a target must
  // never turn a single-target skill into a team-wide one.
  function editRoster(battle, side, edit) {
    const units = battle.teams[side].units;
    const before = units.slice();
    edit(units);
    for (const team of battle.teams) {
      for (const u of team.units) {
        for (const [field, effect] of [['boostTarget', 'boost'], ['buffTarget', 'buffTurns'], ['slowTarget', 'slowTurns']]) {
          const target = u[field];
          if (target?.side !== side) continue;
          const slot = units.indexOf(before[target.slot]);
          if (slot < 0) {
            delete u[field];
            u[effect] = 0;
          } else {
            u[field] = { side, slot };
          }
        }
      }
    }
  }

  function legacyBattle(storage) {
    const raw = storage.getItem('sw-ticks.battle.v1');
    if (!raw) return null;
    // v0.9 saved Tiana even without user interaction. Match only the exact
    // demo, including the zero artifact fields added by the first render.
    const demo = {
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
    if (raw === JSON.stringify(demo)) return null;
    for (const team of demo.teams) for (const unit of team.units) unit.artifact = 0;
    return raw === JSON.stringify(demo) ? null : raw;
  }

  function restore(storage) {
    try {
      storage ??= localStorage;
      const saved = JSON.parse(storage.getItem(key) ?? legacyBattle(storage));
      if (!saved || !Object.hasOwn(RATES, saved.mode) || !Array.isArray(saved.teams)
          || saved.teams.length !== 2 || !saved.teams.every(t =>
            Array.isArray(t.units) && t.units.every(u => typeof u.name === 'string'))) return empty();
      delete saved.chillingRate; // v0.4–0.5 stored a selectable estimate.
      // Versions through 0.8 allowed a different totem bonus per team.
      for (const team of saved.teams) team.tower = 15;
      if (saved.teams.some(t => t.units.length)) simulate(saved, 1);
      for (const [side, team] of saved.teams.entries()) {
        const source = buffSource(team);
        for (const [slot, u] of team.units.entries()) {
          if (u.buffSelf) u.buffTarget = { side, slot };
          delete u.buffSelf;
          // Older saves could have multiple casters. Keep the top one.
          if (u.buffTurns && u !== source) setBuffTurns(team,u,0);
          if ('monsterId' in u) continue;
          // Version 0.1 saved only a name and a manually entered base.
          u.monsterId = catalog.legacyId(u.name, u.base);
        }
      }
      return saved;
    } catch { return empty(); }
  }

  function save(config, storage) {
    try { (storage ?? localStorage).setItem(key, JSON.stringify(config)); }
    catch { /* The calculator still works without storage. */ }
  }

  function practiceBattle() {
    const battle = empty();
    const unit = (id, plus, swift, boost = 0) => ({
      ...catalog.select(catalog.byId.get(id)), plus, swift, boost,
    });
    battle.teams[0].units.push(unit(15911, 189, true, 20), unit(13413, 113, false));
    battle.teams[1].units.push(unit(13912, 161, true));
    return battle;
  }

  // Keep the entire practice session, including edits and clearing, out of personal saves.
  function openSession(search, storage) {
    const practice = new URLSearchParams(search).get('practice') === 'megan';
    return {
      practice,
      load: () => practice ? practiceBattle() : restore(storage),
      save(config) { if (!practice) save(config, storage); },
    };
  }

  return { empty, restore, save, openSession, editRoster, buffSource, setBuffTurns };
})();
if (typeof module !== 'undefined') module.exports = SwBattle;
