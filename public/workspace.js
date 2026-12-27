// UI state is separate from the simulation and the existing auto-save.
const SwWorkspace = (() => {
  'use strict';
  const ticks = typeof module !== 'undefined' ? require('./engine') : SwTicks;
  const battle = typeof module !== 'undefined' ? require('./battle') : SwBattle;
  const catalog = typeof module !== 'undefined' ? require('./catalog') : SwCatalog;

  function example(id) {
    if (id === 'megan') {
      const sample = battle.openSession('?practice=megan').load();
      for (const team of sample.teams) {
        for (const unit of team.units) unit.name = catalog.byId.get(unit.monsterId).nameRu;
      }
      return sample;
    }
    const sample = battle.empty();
    const [us, them] = sample.teams;
    const member = (id, name, plus, swift) => ({
      ...catalog.select(catalog.byId.get(id)), name, plus, swift,
    });
    if (id === 'elsharion') {
      us.units.push(member(26811, 'Адриана', 172, false), member(25812, 'Мириам', 171, false),
        member(19214, 'Эльцарион', 105, false));
      them.units.push(member(13912, 'Клара', 148, false));
      battle.applySkill(sample, { side:0, slot:0 }, 16611);
      battle.applySkill(sample, { side:0, slot:1 }, 15607);
      return sample;
    }
    if (id !== 'siege') throw new RangeError('Неизвестный пример');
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

  function history() {
    const stack = [];
    let last, editing;
    return {
      get available() { return stack.length > 0; },
      finish() { editing = null; },
      record(config, field = null) {
        const current = JSON.stringify(config);
        if (last === current) return;
        if (last && (!field || field !== editing)) {
          stack.push(last);
          if (stack.length > 60) stack.shift();
        }
        last = current;
        editing = field;
      },
      undo() {
        if (!stack.length) return;
        editing = null;
        last = stack.pop();
        return JSON.parse(last);
      },
    };
  }

  const key = 'sw-ticks.packs.v1';
  class PacksChanged extends Error {}

  function packs(storage = localStorage) {
    const read = () => storage.getItem(key) ?? '[]';
    const snapshot = read();
    const items = JSON.parse(snapshot);
    if (!Array.isArray(items) || items.some(item => typeof item?.name !== 'string')) {
      throw new Error('Не удалось прочитать список пачек');
    }
    // Names need not be unique. Indices only identify saves in this snapshot.
    function checkSnapshot() {
      if (read() !== snapshot) throw new PacksChanged('Список пачек изменился');
    }
    return {
      names: items.map(item => item.name),
      get(index) {
        checkSnapshot();
        const config = battle.restore({ getItem: () => JSON.stringify(items[index].config) });
        if (!config.teams.some(team => team.units.length)) throw new Error('Не удалось открыть пачку');
        return config;
      },
      add(name, config) {
        if (!name.trim() || !config.teams.some(team => team.units.length)) throw new Error('Пустая пачка');
        checkSnapshot();
        const next = [{ name:name.trim(), config }, ...items];
        storage.setItem(key, JSON.stringify(next));
      },
      remove(index) {
        checkSnapshot();
        storage.setItem(key, JSON.stringify(items.filter((_,i) => i !== index)));
      },
    };
  }

  // Check each ally's first appearance against the requested order. A bonus
  // turn or a second lap of an already seen monster isn't a new ally.
  function inspect(config, run) {
    const opening = ticks.opening(config, run);
    const count = config.teams[0].units.length;
    if (count < 2) return opening;
    let expected = 0, priority = null;
    for (const [position, frame] of run.turns.entries()) {
      if (frame.actor < expected) continue;
      if (frame.actor === expected) {
        if (!priority && frame.tie && frame.bars.slice(expected+1,count).includes(frame.bars[expected])) {
          priority = frame;
        }
        if (++expected === count) {
          return opening.status === 'clear' && priority ? {status:'allyTie', position:run.turns.indexOf(priority)} : opening;
        }
        continue;
      }
      const enemy = run.units[frame.actor].side === 1;
      if (enemy && opening.ally === expected) return opening;
      // The usual cut advice assumes the nearest ally. For a different
      // requested order, verify any correction with the same simulator.
      const probe = structuredClone(config);
      const target = probe.teams[0].units[expected];
      const result = { status:enemy ? 'cut' : 'order', ally:expected, enemy:frame, position,
        gap:frame.bars[frame.actor] - frame.bars[expected], increase:null };
      const start = target.plus;
      let low = start + 1, high = ticks.MAX_PLUS;
      while (low <= high) {
        const mid = Math.floor((low + high) / 2);
        target.plus = mid;
        const trial = ticks.simulate(probe, position + 1).turns;
        const final = trial[position];
        const same = trial.slice(0,position).every((f,i) =>
          f.actor === run.turns[i].actor && f.tick === run.turns[i].tick);
        if (same && (final.actor !== expected || final.tie)) low = mid + 1;
        else {
          if (same) result.increase = mid - start;
          high = mid - 1;
        }
      }
      return result;
    }
    return opening;
  }

  return { history, packs, PacksChanged, example, inspect };
})();
if (typeof module !== 'undefined') module.exports = SwWorkspace;
