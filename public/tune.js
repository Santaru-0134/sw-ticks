// Select green rune speeds for a fixed opener and ordered follow-ups.
// Every candidate goes through the battle engine, including all active skills.
const SwTune = (() => {
  'use strict';
  const engine = typeof module !== 'undefined' ? require('./engine') : SwTicks;
  const { simulate, frameSpeed, MAX_PLUS } = engine;

  function mirror(u) {
    const { monsterId, name, base, plus, swift, chilling } = u;
    return { monsterId, name, base, plus, swift, boost: 0, buffTurns: 0,
      ...(chilling ? { chilling } : {}) };
  }

  function startSpeeds(battle) {
    const { units, frames } = simulate(battle, 1);
    return units.map((u, i) => frameSpeed(u, frames[0], i));
  }

  // Use the simulator's starting SPD at the lowest legal rune value.
  // Each additional integer +SPD moves the rounded speed by exactly one.
  function teamPlusAtSpeed(battle, target) {
    const team = battle.teams[0];
    if (!team.units.length) return [];
    const units = team.units.map(({ name, base, swift, leadOverride, monsterId, chilling }) => ({
      name, base, swift, leadOverride, monsterId, chilling, plus: swift ? Math.ceil(base / 4) : 0,
    }));
    const speeds = startSpeeds({ mode: battle.mode, teams: [{ ...team, units }, { units: [] }] });
    return units.map((unit, i) => {
      const plus = unit.plus + target - speeds[i];
      if (plus < unit.plus || plus > MAX_PLUS) {
        const limit = plus < unit.plus ? `минимум ${speeds[i]}` : `максимум ${speeds[i] + MAX_PLUS - unit.plus}`;
        throw new RangeError(`${unit.name} при текущих настройках может получить ${limit} SPD в бою.`);
      }
      return plus;
    });
  }

  function tune(input, strict = false) {
    const battle = structuredClone(input);
    const [team, enemy] = battle.teams;
    const allies = team.units;
    const count = allies.length;
    if (count < 2 || !enemy.units.length) throw new RangeError('Нужны два союзника и хотя бы один соперник');
    const floors = allies.map((u, i) => i === 0 ? u.plus : u.swift ? Math.ceil(u.base / 4) : 0);
    allies.forEach((u, i) => { u.plus = floors[i]; });
    const speeds = startSpeeds(battle);
    const fastest = Math.max(...speeds.slice(count));
    if (speeds[0] < fastest) {
      return { status: 'slower', threat: speeds.indexOf(fastest, count) - count,
        speed: fastest, plus: floors[0] + fastest - speeds[0] + 1 };
    }
    const ceilings = speeds.slice(0, count).map((spd, i) => Math.min(MAX_PLUS, floors[i] + speeds[0] - spd));

    // The usual minimum follows the same tie rules as the calculator.
    // A strict alternative can separate later turns, but the opener is fixed.
    function accepts(frame, i) {
      if (frame.actor !== i) return false;
      return !strict || !frame.tie || (i === 0 && !frame.bars.slice(1, count).includes(frame.bars[0]));
    }

    // Before its first turn a unit's SPD only changes its own bar.
    // Find the lowest speed that wins this position or moves even earlier,
    // then recheck the prefix: a later unit can force an earlier one up.
    const valid = run => run.turns.every(accepts);
    let run = simulate(battle, count);
    while (!valid(run)) {
      const i = run.turns.findIndex((frame, slot) => !accepts(frame, slot));
      if (!i || allies[i].plus >= ceilings[i]) {
        return { status: 'blocked', slot: i || run.turns[0].actor || 1 };
      }
      let lo = allies[i].plus + 1, hi = ceilings[i];
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        allies[i].plus = mid;
        const turns = simulate(battle, i + 1).turns;
        const early = turns.some((f, index) => index < i && f.actor === i);
        if (early || accepts(turns[i], i)) hi = mid;
        else lo = mid + 1;
      }
      allies[i].plus = lo;
      run = simulate(battle, count);
    }

    // Empty ticks between moves can change the time spent under buffs.
    // Check the lower boundary against the full final order, not a local duel.
    let changed;
    do {
      changed = false;
      for (let i = count - 1; i > 0; i--) {
        const u = allies[i];
        while (u.plus > floors[i]) {
          u.plus--;
          const lower = simulate(battle, count);
          if (!valid(lower)) { u.plus++; break; }
          run = lower;
          changed = true;
        }
      }
    } while (changed);
    const ties = run.turns.filter(f => f.tie).map(f => ({
      tick: f.tick, enemy: f.bars.slice(count).includes(f.bars[f.actor]),
      ally: f.bars.slice(0, count).some((bar, i) => i !== f.actor && bar === f.bars[f.actor]),
    }));
    return { status: 'ok', battle, ties, rows: allies.map((u, slot) => ({
      plus: u.plus, speed: frameSpeed(run.units[slot], run.frames[0], slot), tick: run.turns[slot].tick,
    })) };
  }

  return { mirror, startSpeeds, teamPlusAtSpeed, tune };
})();
if (typeof module !== 'undefined') module.exports = SwTune;
