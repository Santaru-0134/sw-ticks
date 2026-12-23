// Browser persistence is optional, including when opening index.html locally.
const SwBattle = (() => {
  'use strict';
  const { simulate, RATES } = typeof module !== 'undefined' ? require('./engine') : SwTicks;
  const catalog = typeof module !== 'undefined' ? require('./catalog') : SwCatalog;
  const example = typeof module !== 'undefined' ? require('./example') : exampleBattle;
  const key = 'sw-ticks.battle.v2';

  function empty(mode = 'normal') {
    return { mode, teams: [0, 1].map(() => ({ lead: 0, tower: 15, units: [] })) };
  }

  function legacyBattle(storage) {
    const raw = storage.getItem('sw-ticks.battle.v1');
    if (!raw) return null;
    // v0.9 saved Tiana even without user interaction. Match only the exact
    // demo, including the zero artifact fields added by the first render.
    const demo = example('atb');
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
      for (const team of saved.teams) {
        for (const u of team.units) {
          if ('monsterId' in u) continue;
          // Version 0.1 saved only a name and a manually entered base.
          const exact = catalog.search(u.name).filter(m =>
            m.name.toLowerCase() === u.name.trim().toLowerCase() && m.speed === u.base);
          u.monsterId = exact.length === 1 ? exact[0].id : null;
        }
      }
      return saved;
    } catch { return empty(); }
  }

  function save(config, storage) {
    try { (storage ?? localStorage).setItem(key, JSON.stringify(config)); }
    catch { /* The calculator still works without storage. */ }
  }

  return { empty, restore, save };
})();
if (typeof module !== 'undefined') module.exports = SwBattle;
