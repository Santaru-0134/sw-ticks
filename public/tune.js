// Select green rune speeds for a fixed opener and ordered follow-ups.
// Every candidate goes through the battle engine, including all active skills.
const SwTune = (() => {
  'use strict';
  const engine = typeof module !== 'undefined' ? require('./engine') : SwTicks;
  const { simulate, frameSpeed, MAX_PLUS } = engine;
  const { ELSHARION } = typeof module !== 'undefined' ? require('./passives') : SwPassives;

  function mirror(u) {
    const { monsterId, name, base, plus, swift, chilling } = u;
    return { monsterId, name, base, plus, swift, boost: 0, buffTurns: 0,
      ...(chilling ? { chilling } : {}), ...(u.passiveOff ? { passiveOff:true } : {}),
      ...(u.will ? { will:true } : {}), ...(u.runeShield ? { runeShield:true } : {}) };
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
    const units = team.units.map(({ name, base, swift, leadOverride, monsterId, chilling, passiveOff, will, runeShield }) => ({
      name, base, swift, leadOverride, monsterId, chilling, passiveOff, will, runeShield, plus: swift ? Math.ceil(base / 4) : 0,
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
    // Positions refer to normal turns. An immediate extra action consumes
    // durations in the simulator, but does not occupy another ally's slot.
    const extras = battle.teams.reduce((n, t) => n + t.units.filter(u => u.extraTurn).length, 0);
    function sequence(length) {
      const run = simulate(battle, length + extras);
      if (extras) run.turns = run.turns.filter(f => !f.extra).slice(0, length);
      return run;
    }
    const valid = run => run.turns.every(accepts);
    let run = sequence(count);
    while (!valid(run)) {
      const i = run.turns.findIndex((frame, slot) => !accepts(frame, slot));
      if (!i || allies[i].plus >= ceilings[i]) {
        return { status: 'blocked', slot: i || run.turns[0].actor || 1 };
      }
      let lo = allies[i].plus + 1, hi = ceilings[i];
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        allies[i].plus = mid;
        const turns = sequence(i + 1).turns;
        const early = turns.some((f, index) => index < i && f.actor === i);
        if (early || accepts(turns[i], i)) hi = mid;
        else lo = mid + 1;
      }
      allies[i].plus = lo;
      run = sequence(count);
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
          const lower = sequence(count);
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

  // The cast does not change SPD UP. Its icons can change passive speed
  // starting on the tick *after* Miriam's first action.
  function hammerPreview(input, selected, side, slot) {
    const caster = selected.units.find(u => u.side === side && u.slot === slot);
    if (!caster?.hammer) return null;
    const targets = selected.units.filter(u => u.side === side && (u.elsharion || u.passive));
    if (!targets.length) return { targets:[] };
    const tick = caster.actedAt == null ? null : caster.actedAt + 1;
    if (!tick || !selected.frames[tick]) return { tick:null };
    const other = structuredClone(input);
    const great = caster.hammer === 3;
    other.teams[side].units[slot].hammer = great ? 2 : 3;
    const alternate = simulate(other, selected.turns.length);
    function speed(run, index) {
      return frameSpeed(run.units[index], run.frames[tick], index);
    }
    return { tick, targets:targets.map(u => {
      const i = selected.units.indexOf(u);
      return { slot:u.slot, alreadyMoved:u.actedAt != null && u.actedAt < tick,
        normal:speed(great ? alternate : selected,i), great:speed(great ? selected : alternate,i) };
    }) };
  }

  // Compare one Miriam at a time. Only the user's chosen cast is applied.
  function hammerVariants(input, selected, strict = false) {
    const active = input.teams[0].units;
    const slots = active.flatMap((unit,i) => unit.hammer ? [i] : []);
    if (!slots.length) return [];
    const recipients = active.flatMap((unit,i) =>
      (unit.monsterId === ELSHARION && !unit.passiveOff) ||
      (unit.monsterId === engine.CHILLING && unit.chilling && unit.chilling !== 'off') ? [i] : []);
    if (!recipients.length) return [];
    return slots.map(slot => {
      const other = structuredClone(input);
      const great = active[slot].hammer === 3;
      other.teams[0].units[slot].hammer = great ? 2 : 3;
      const alternate = tune(other,strict);
      const normalPlan = great ? alternate : selected;
      const greatPlan = great ? selected : alternate;
      return { slot, great, targets:recipients.map(index => ({
        index, normal:normalPlan.rows?.[index].speed, great:greatPlan.rows?.[index].speed,
      })) };
    });
  }

  return { mirror, startSpeeds, teamPlusAtSpeed, tune, hammerPreview, hammerVariants };
})();
if (typeof module !== 'undefined') module.exports = SwTune;
