// Standalone browser script, also used directly by the Node tests.
const SwTicks = (() => {
  'use strict';

  // Public ATB values use thousandths of a percentage point. Accumulate in
  // hundredths of that unit to retain fractional SPD exactly, even in RTA.
  const passives = typeof module !== 'undefined' ? require('./passives') : SwPassives;
  const FULL = 100_000;
  const SCALE = 100;
  const RATES = Object.freeze({ normal: 70, rta: 15, raid: 45 });
  const MAX_PLUS = 500;
  const MAX_UNITS = 6;
  const SPD_DOWN = 30;
  const CHILLING = 20711;
  // Will + Shield give an estimated 39.6 SPD before the combat-speed ceil.
  const CHILLING_SPD_PER_BUFF = 19.8;

  function rate(mode) {
    if (!Object.hasOwn(RATES, mode)) throw new RangeError('Неизвестный режим');
    return RATES[mode];
  }

  function integer(value, low, high, field) {
    if (!Number.isSafeInteger(value) || value < low || value > high) {
      throw new RangeError(`${field} — целое число от ${low} до ${high}`);
    }
    return value;
  }

  function hundredths(value, min, max, field) {
    const n = Math.round(value * 100);
    if (!Number.isFinite(value) || value < min || value > max || value !== n / 100) {
      throw new RangeError(`${field} — от ${min} до ${max}%, до двух знаков после запятой`);
    }
    return n;
  }

  // An explicit zero excludes this monster from the team's leader bonus.
  function leaderBonus(unit, team = {}) {
    return unit.leadOverride ?? team.lead ?? 0;
  }

  function scaledSpeed(base, flat, swift, leadBP, towerBP) {
    const scaled = base * (10_000 + leadBP + towerBP + (swift ? 2500 : 0));
    const raw = (scaled + flat * 10_000) / 10_000;
    return {raw,speed:Math.ceil(raw)};
  }
  // A temporary change to the base keeps the original flat rune SPD.
  function rescaleBase(unit,team,delta) {
    return scaledSpeed(unit.base + delta, unit.flat, unit.swift, Math.round(100*leaderBonus(unit,team)),
      Math.round(100*(team.tower ?? 0)));
  }

  // "plus" is the green stat as displayed, including the rounded Swift bonus.
  function speedParts(unit, team = {}) {
    const { base, plus, swift = false } = unit;
    const { tower = 0 } = team;
    integer(base, 1, 300, 'База');
    integer(plus, 0, MAX_PLUS, '+SPD');
    if (typeof swift !== 'boolean') throw new TypeError('Укажите, есть ли Swift');
    const leadBP = hundredths(leaderBonus(unit, team), 0, 100, 'Лидер');
    const towerBP = hundredths(tower, 0, 15, 'Тотем');
    const displayedSwift = swift ? Math.ceil(base / 4) : 0;
    const flat = plus - displayedSwift;
    if (flat < 0) throw new RangeError(`Для Swift при базе ${base} нужно хотя бы +${displayedSwift} SPD`);
    // Keep base scaling exact until the single final round-up.
    return { displayedSwift, flat, ...scaledSpeed(base,flat,swift,leadBP,towerBP) };
  }

  function minSpeed(mode, ticks) {
    integer(ticks, 1, 100_000, 'Число тиков');
    return Math.ceil(FULL / (rate(mode) * ticks));
  }

  function speedBuff(speed, artifact = 0, miriam = false) {
    integer(artifact, 0, 100, 'Усиление бафа SPD');
    // Apply the combined SPD UP effect to the buff, not to the total SPD.
    // SWCalc model in SW-Ticks-research, p. 4. Round the two parts separately.
    const buffPercent = Math.floor(30 * (100 + artifact) / 100) + (miriam ? 10 : 0);
    return { buffPercent, buffedSpeed: speed * (100 + buffPercent) / 100 };
  }

  // Merge the original Chilling presets with the individual rune checkboxes.
  function startingRunes(unit) {
    const preset = unit.monsterId === CHILLING && unit.chilling;
    return {
      will: !!unit.will || preset === 'will' || preset === 'both',
      shield: !!unit.runeShield || preset === 'shield' || preset === 'both',
    };
  }

  function chillingSpeed(raw, stacks) {
    return Math.ceil((Math.round(raw * 10000) + stacks * Math.round(CHILLING_SPD_PER_BUFF * 10000)) / 10000);
  }

  function chillingState(unit, parts, will, shield) {
    if (unit.monsterId !== CHILLING || !unit.chilling || unit.chilling === 'off') return null;
    if (!['none', 'will', 'shield', 'both'].includes(unit.chilling)) {
      throw new RangeError('Проверь параметры пассивки Chilling');
    }
    const speeds = Array.from({ length: 5 }, (_, n) => chillingSpeed(parts.raw, n));
    return { will, shield, initial: Number(will) + Number(shield), bonus: CHILLING_SPD_PER_BUFF, speeds };
  }

  // An omitted target means everyone on the side selected by the effect.
  // A specific recipient is a position, not a catalog ID (duplicates are legal).
  function targets(target, side, slot) {
    return target == null || (target.side === side && target.slot === slot);
  }

  function checkTarget(teams, side, target) {
    if (target == null) return;
    if (target.side !== side || !Number.isInteger(target.slot) || !teams[side].units[target.slot]) {
      throw new RangeError('Проверь цель навыка');
    }
  }

  function prepare({ mode, teams }) {
    const gain = rate(mode);
    if (!Array.isArray(teams) || teams.length !== 2) throw new RangeError('Нужно задать две стороны');
    const units = teams.flatMap((team, side) => {
      if (!Array.isArray(team.units) || team.units.length > MAX_UNITS) {
        throw new RangeError(`На каждой стороне может быть до ${MAX_UNITS} монстров`);
      }
      const miriam = passives.has(team,passives.MIRIAM);
      const runes = team.units.map(startingRunes);
      const teamShield = runes.some(r => r.shield);
      return team.units.map((unit, slot) => {
        for (const key of ['passiveOff','will','runeShield']) {
          if (unit[key] != null && typeof unit[key] !== 'boolean') throw new RangeError('Проверь пассивку и стартовые бафы');
        }
        if (unit.hammer != null && (unit.monsterId !== passives.MIRIAM || ![0,2,3].includes(unit.hammer))) {
          throw new RangeError('Проверь S2 Мириам');
        }
        const elsharion = unit.monsterId === passives.ELSHARION && passives.enabled(unit);
        const flatPassive = passives.enabled(unit) ? passives.definition(unit).speed || 0 : 0;
        const parts = speedParts(unit, team);
        const passive = chillingState(unit, parts, runes[slot].will, teamShield);
        const step = (parts.speed + flatPassive) * gain;
        const boostATB = hundredths(unit.boost ?? 0, -100, 100, 'Изменение шкалы хода') * 10;
        const buff = speedBuff(parts.speed + flatPassive, unit.artifact, miriam);
        const buffTurns = integer(unit.buffTurns ?? 0, 0, 3, 'Длительность бафа SPD');
        integer(unit.extraTurn ?? 0, 0, 1, 'Дополнительный ход');
        const slowTurns = integer(unit.slowTurns ?? 0, 0, 3, 'Длительность замедления SPD');
        const buffSelf = unit.buffSelf ?? false;
        if (typeof buffSelf !== 'boolean') throw new TypeError('Укажите цель бафа SPD');
        const buffTarget = buffSelf ? { side, slot } : unit.buffTarget;
        if (boostATB) checkTarget(teams, boostATB < 0 ? 1 - side : side, unit.boostTarget);
        if (buffTurns) checkTarget(teams, side, buffTarget);
        if (slowTurns) checkTarget(teams, 1 - side, unit.slowTarget);
        return { ...unit, ...parts, ...buff, buffTurns, buffSelf, buffTarget, slowTurns, side, slot, step, boostATB, passive,
          flatPassive, elsharion, miriam, soloTicks: Math.ceil(FULL / step), readyAt: null, actedAt: null };
      });
    });
    if (!units.length) throw new RangeError('Добавьте монстра');
    return units;
  }

  // Only one signed modifier can contribute to a unit's speed in a tick.
  function speedModifier(unit, up, down) {
    return down ? -SPD_DOWN : up ? unit.buffPercent : 0;
  }

  // The ATB accumulator and the UI always use the same pre-multiplier speed.
  function passiveBonus(unit, stacks) {
    return unit.elsharion ? Math.min(100, stacks * 5) : unit.flatPassive || 0;
  }
  function baseAtTick(unit, stacks) {
    if (unit.passive) return unit.passive.speeds[stacks] ?? chillingSpeed(unit.raw, stacks);
    return unit.speed + passiveBonus(unit,stacks);
  }
  function frameSpeed(unit, frame, i) {
    return baseAtTick(unit,frame.stacks[i]) * (SCALE + speedModifier(unit, frame.remaining[i], frame.slowed[i])) / SCALE;
  }

  // Both entry points accumulate in the same integer units and round only
  // at the public boundary. The Advanced clock may also have inactive actors.
  function naturalGain(base, gain, modifier) {
    return base * gain * (SCALE + modifier);
  }
  function changeBar(bars, i, amount) {
    const delta = Math.max(-bars[i], amount);
    bars[i] += delta;
    return delta;
  }

  function prepareUnits(config) {
    const units = prepare(config);
    const gain = rate(config.mode);
    const stacks = units.map(u => u.passive?.initial ?? 0);
    const tracker = passives.createTracker(units);
    tracker?.update(stacks,units.map(() => 0));
    units.forEach((unit,i) => {
      if (!unit.elsharion) return;
      const start = baseAtTick(unit,stacks[i]);
      unit.step = start * gain;
      unit.soloTicks = Math.ceil(FULL / unit.step);
      unit.buffedSpeed = start * (100 + unit.buffPercent) / 100;
    });
    return { units, stacks, tracker, gain };
  }

  // Input order is the fallback priority for equal ATB. Never sort in place.
  function chooseActor(bars) {
    let actor = -1;
    for (let i = 0; i < bars.length; i++) {
      if (bars[i] >= FULL * SCALE && (actor === -1 || bars[i] > bars[actor])) actor = i;
    }
    return actor;
  }

  // Only the immediately preceding tick can supply an ATB skill. A gain
  // already in the bar stays there until that unit acts or loses ATB.
  function applyATB(previous, units, bars) {
    if (!previous.boost) return null;
    const source = previous.actor;
    const side = previous.boost > 0 ? units[source].side : 1 - units[source].side;
    const target = units[source].boostTarget;
    const deltas = units.map((unit, i) => {
      if (unit.side !== side || !targets(target, side, unit.slot)) return 0;
      // Pushback cannot remove this tick's natural gain, even on an empty bar.
      return changeBar(bars, i, previous.boost * SCALE) / SCALE;
    });
    return { source, side, deltas };
  }

  function simulate(config, turnCount = 16) {
    integer(turnCount, 1, 32, 'Число ходов');
    const { units, stacks, tracker, gain } = prepareUnits(config);
    const bars = units.map(() => 0);
    // Both durations run on the recipient's turns. As in SWGT's modifier
    // grid, the last assignment wins only on the ticks it covers.
    const upLeft = units.map(() => 0);
    const downLeft = units.map(() => 0);
    const downLast = units.map(() => false);
    const remaining = units.map(() => 0);
    const slowed = units.map(() => 0);
    const turnsTaken = units.map(() => 0);
    const snapshot = (tick, actor, appliedATB = null) => ({
      tick, actor, bars: bars.map(value => value / SCALE), remaining: remaining.slice(),
      stacks: stacks.slice(), slowed: slowed.slice(),
      appliedATB, boost: 0, cast: 0, slowCast: 0, tie: false,
    });
    const frames = [snapshot(0, -1)];
    const turns = [];

    while (turns.length < turnCount) {
      const tick = frames.length;
      const appliedATB = applyATB(frames[tick - 1], units, bars);
      for (let i = 0; i < units.length; i++) {
        const modifier = speedModifier(units[i], remaining[i], slowed[i]);
        bars[i] += naturalGain(baseAtTick(units[i], stacks[i]), gain, modifier);
        if (bars[i] >= FULL * SCALE) units[i].readyAt ??= tick;
      }
      const actor = chooseActor(bars);
      const frame = snapshot(tick, actor, appliedATB);
      frames.push(frame);
      if (actor === -1) continue;

      frame.tie = bars.some((value, i) => i !== actor && value === bars[actor]);
      const unit = units[actor];
      if (unit.actedAt === null) {
        frame.boost = unit.boostATB;
        frame.cast = unit.buffTurns;
        frame.slowCast = unit.slowTurns;
        if (unit.hammer) frame.hammer = unit.hammer;
      }
      unit.actedAt ??= tick;
      turns.push(frame);
      finishTurn(frame);

      // An immediate action spends another turn of the caster's effects.
      // It neither advances the clock nor repeats the opening cast.
      if (unit.extraTurn && turnsTaken[actor] === 1 && turns.length < turnCount) {
        const extra = snapshot(tick, actor);
        extra.extra = true;
        turns.push(extra);
        finishTurn(extra);
      }
    }

    function finishTurn(frame) {
      const { actor } = frame;
      const unit = units[actor];
      // Spend the actor's old buff before resolving this turn's effects.
      // Newly applied SPD changes the next tick, never the current ATB.
      bars[actor] = 0;
      turnsTaken[actor]++;
      tracker?.finish(actor,turnsTaken[actor] === 1);
      if (upLeft[actor]) upLeft[actor]--;
      if (downLeft[actor]) downLeft[actor]--;
      for (let i = 0; i < units.length; i++) {
        const { side, slot } = units[i];
        if (frame.cast && side === unit.side && targets(unit.buffTarget, side, slot)) {
          upLeft[i] = Math.max(upLeft[i], frame.cast);
          downLast[i] = false;
        }
        if (frame.slowCast && side !== unit.side && targets(unit.slowTarget, side, slot)) {
          downLeft[i] = Math.max(downLeft[i], frame.slowCast);
          downLast[i] = true;
        }
        slowed[i] = downLast[i] || !upLeft[i] ? downLeft[i] : 0;
        remaining[i] = slowed[i] ? 0 : upLeft[i];
      }
      tracker?.update(stacks,remaining);
    }
    return { units, frames, turns };
  }

  // Can the closest unplayed ally beat the first opponent, without a tie
  // or a change to any previous move? A bigger increase could jump the opener.
  function opening(config, { units, frames, turns }) {
    const team = units.filter(u => u.side === 0);
    if (!team.length || team.length === units.length) return { status: 'solo' };
    const position = turns.findIndex(f => units[f.actor].side === 1);
    const enemy = turns[position];
    const prior = enemy ? turns.slice(0, position) : turns;
    const moved = new Set(prior.map(f => f.actor));
    const pending = units.map((_, i) => i).filter(i => units[i].side === 0 && !moved.has(i));
    if (!pending.length) {
      const lastAlly = Math.max(...team.map(u => u.actedAt));
      const reliesOnTie = prior.some(f => f.tick <= lastAlly && f.tie &&
        units.some((u, i) => u.side === 1 && f.bars[i] === f.bars[f.actor]));
      return { status: reliesOnTie ? 'tie' : 'clear' };
    }
    if (!enemy) return { status: 'unknown' };

    const ally = pending.reduce((a, b) => enemy.bars[b] > enemy.bars[a] ? b : a);
    const scaledGap = Math.round((enemy.bars[enemy.actor] - enemy.bars[ally]) * SCALE);
    const gap = scaledGap / SCALE;
    // The pending ally has never reset. Weight each extra rune SPD
    // by this recipient's actual speed modifier on each tick.
    const gain = rate(config.mode);
    let prevGain = 0;
    for (let t = 1; t < enemy.tick; t++) {
      prevGain += gain * (SCALE + speedModifier(units[ally], frames[t].remaining[ally], frames[t].slowed[ally]));
    }
    const gainPerSpeed = prevGain + gain * (SCALE + speedModifier(units[ally], enemy.remaining[ally], enemy.slowed[ally]));
    const sameTick = Math.floor(scaledGap / gainPerSpeed) + 1;
    let increase = sameTick;
    // A pushback may leave an empty tick before the enemy acts. Reaching
    // 100% there is enough. An unplayed ally has not lost any ATB before
    // the first enemy turn, so only the last empty tick needs checking.
    const prev = frames[enemy.tick - 1];
    if (prev.tick > 0 && prev.actor === -1) {
      const missing = Math.round((FULL - prev.bars[ally]) * SCALE);
      increase = Math.min(sameTick, Math.ceil(missing / prevGain));
    }
    const result = { status: 'cut', position, enemy, ally, gap, increase: null };
    if (units[ally].plus + increase > MAX_PLUS) return result;

    const trial = structuredClone(config);
    trial.teams[0].units[units[ally].slot].plus += increase;
    const check = simulate(trial, position + 1).turns;
    const unchanged = check.slice(0, position).every((f, i) =>
      f.tick === turns[i].tick && f.actor === turns[i].actor);
    if (unchanged && check[position].actor === ally && !check[position].tie) {
      result.increase = increase;
      if (check[position].tick < enemy.tick) result.earlierTick = check[position].tick;
      // Keep recommending a strict lead, but flag a verified, cheaper tie.
      if (increase === sameTick && increase > 1 && scaledGap % gainPerSpeed === 0) {
        trial.teams[0].units[units[ally].slot].plus--;
        const tied = simulate(trial, position + 1).turns;
        const last = tied[position];
        if (last.tick === enemy.tick && last.actor === ally && last.bars[ally] === last.bars[enemy.actor] &&
            tied.slice(0, position).every((f, i) => f.tick === turns[i].tick && f.actor === turns[i].actor)) {
          result.tieIncrease = increase - 1;
        }
      }
    }
    return result;
  }

  const clock = Object.freeze({ SCALE, prepareUnits, baseAtTick, speedModifier, naturalGain, chooseActor, changeBar, rescaleBase });
  return Object.freeze({ FULL, RATES, MAX_PLUS, MAX_UNITS, CHILLING, SPD_DOWN, clock,
    leaderBonus, speedParts, speedBuff, frameSpeed, passiveBonus, startingRunes, minSpeed, targets, simulate, opening });
})();

if (typeof module !== 'undefined') module.exports = SwTicks;
