// Browser persistence is optional, including when opening index.html locally.
const SwBattle = (() => {
  'use strict';
  const { simulate, RATES, MAX_UNITS } = typeof module !== 'undefined' ? require('./engine') : SwTicks;
  const catalog = typeof module !== 'undefined' ? require('./catalog') : SwCatalog;
  const skills = typeof module !== 'undefined' ? require('./skills') : SwSkills;
  const { targetFields, matchesSkill } = typeof module !== 'undefined' ? require('./passives') : SwPassives;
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

  function skillsFor(monsterId) {
    return skills.filter(skill => skill.monsterId === monsterId);
  }

  // Keep the full registry available for previous bindings and manual calculations.
  function allySkillsFor(monsterId) {
    return skillsFor(monsterId).filter(({ effects }) => {
      const fields = Object.entries(effects);
      return fields.length > 0 && fields.every(([key, effect]) =>
        key === 'hammer' ? effect.value === 2 && effect.target === 'all' :
        key === 'extraTurn' ? effect.value === 1 && effect.target === 'self' :
        (key === 'boost' || key === 'buffTurns') && effect.value > 0 &&
        ['all', 'self', 'ally'].includes(effect.target));
    }).sort((a, b) => a.slot - b.slot);
  }

  function unitAt(battle, position) {
    if ((position?.side === 0 || position?.side === 1) && Number.isInteger(position.slot)) {
      return battle.teams[position.side].units[position.slot];
    }
  }

  // The new unit is appended. Self follows the copy, other targets mirror their slot.
  function opponentCopy(battle, side, slot) {
    const team = battle.teams[1 - side];
    if (team.units.length >= MAX_UNITS) throw new RangeError('В другой команде нет свободных мест.');
    const copy = structuredClone(battle.teams[side].units[slot]);
    if (copy.buffTurns && buffSource(team)) {
      throw new RangeError('В другой команде уже есть источник бафа SPD. Отключи один из бафов перед копированием.');
    }
    for (const field of Object.values(targetFields)) {
      const target = copy[field];
      if (!target) continue;
      const self = target.side === side && target.slot === slot;
      target.side = 1 - target.side;
      if (self) target.slot = team.units.length;
      else if (!unitAt(battle, target)) {
        throw new RangeError(`Для копирования нужна цель на позиции №${target.slot + 1} в противоположной команде. Добавь монстра или выбери другую цель.`);
      }
    }
    return copy;
  }

  function clearSkill(unit) {
    unit.boost = unit.buffTurns = unit.slowTurns = 0;
    delete unit.hammer;
    delete unit.extraTurn;
    delete unit.buffSelf;
    for (const field of Object.values(targetFields)) delete unit[field];
  }

  // Resolve the complete cast before changing the roster. A skill is a preset,
  // never a second source of effects during simulation or after loading a save.
  function applySkill(battle, source, skillId, target) {
    const unit = unitAt(battle, source);
    if (!unit) throw new RangeError('Проверь источник навыка');
    const skill = skillsFor(unit.monsterId).find(s => s.skillId === skillId);
    if (!skill) throw new RangeError('Навык недоступен для этой формы монстра');

    const next = { boost: 0, slowTurns: 0 };
    let buffTurns = 0;
    for (const [field, effect] of Object.entries(skill.effects)) {
      if (field === 'hammer' && effect.value === 2 && effect.target === 'all') {
        next.hammer = effect.value;
        continue;
      }
      if (field === 'extraTurn' && effect.value === 1 && effect.target === 'self') {
        next.extraTurn = 1;
        continue;
      }
      if (!Object.hasOwn(targetFields, field) || !Number.isFinite(effect.value) || !effect.value) {
        throw new RangeError('Проверь параметры навыка');
      }
      if (field === 'buffTurns') buffTurns = effect.value;
      else next[field] = effect.value;
      if (effect.target === 'all') continue;
      const enemy = field === 'slowTurns' || (field === 'boost' && effect.value < 0);
      if (effect.target === 'self' && !enemy) {
        next[targetFields[field]] = { side: source.side, slot: source.slot };
        continue;
      }
      if (effect.target !== (enemy ? 'enemy' : 'ally')) {
        throw new RangeError('Неизвестный тип цели навыка');
      }
      if (!unitAt(battle, target) || target.side !== (enemy ? 1 - source.side : source.side)) {
        throw new RangeError('Проверь цель навыка');
      }
      next[targetFields[field]] = { side: target.side, slot: target.slot };
    }

    if (!setBuffTurns(battle.teams[source.side], unit, buffTurns)) {
      throw new RangeError('В команде уже есть другой источник бафа SPD');
    }
    delete unit.hammer;
    delete unit.extraTurn;
    delete unit.buffSelf;
    for (const field of Object.values(targetFields)) delete unit[field];
    Object.assign(unit, next);
    return unit;
  }

  // Follow the actual recipient across reordering. Losing a target must
  // never turn a single-target skill into a team-wide one.
  function editRoster(battle, side, edit) {
    const units = battle.teams[side].units;
    const before = units.slice();
    edit(units);
    for (const team of battle.teams) {
      for (const u of team.units) {
        for (const [effect, field] of Object.entries(targetFields)) {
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
    const unit = (id, plus, swift) => ({
      ...catalog.select(catalog.byId.get(id)), plus, swift,
    });
    battle.teams[0].units.push(unit(15911, 189, true), unit(13413, 113, false));
    battle.teams[1].units.push(unit(13912, 161, true));
    applySkill(battle, { side: 0, slot: 0 }, 7311);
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

  return { empty, restore, save, openSession, editRoster, opponentCopy, buffSource, setBuffTurns,
    skillsFor, allySkillsFor, applySkill, matchesSkill, clearSkill };
})();
if (typeof module !== 'undefined') module.exports = SwBattle;
