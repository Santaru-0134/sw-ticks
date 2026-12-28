// Advanced is intentionally independent of the regular UI and persistence.
// Public ATB arrays and log changes use the same units as SwTicks.simulate.
// User input ("add 10") and scripted effect values use percentage points.
const SwScenario = (() => {
  'use strict';
  const node = typeof module !== 'undefined';
  const engine = node ? require('./engine') : SwTicks;
  const passives = node ? require('./passives') : SwPassives;
  const catalogue = node ? require('./advanced-skills') : SwAdvancedSkills;
  const { SCALE, prepareUnits, baseAtTick, speedModifier, naturalGain, chooseActor, changeBar } = engine.clock;
  const POINT = engine.FULL * SCALE / 100;
  const MAX_HORIZON = 100;
  const MAX_CHAIN = 48;
  const MAX_LOG = 25000;
  const speeds = new Set(['base','flat','percent','speed','cap','multiply','perStack']);
  const operations = new Set(['note','add','set','fill','swap','absorb','up','down',...speeds,
    'extra','violent','force','skip','outside','apply','refresh','extend','shorten','remove',
    'clear','steal','block','passive','stack','loss','heal','hit','maxHp','form','leave',
    'return','cdSet','cdAdd','cdReset']);
  const moments = new Set(['start','tick','turn','before','after','reaction']);
  const finite = (n, fallback = 0) => Number.isFinite(n) ? n : fallback;
  const inRange = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  const blocked = new Set(['resist','immune','miss','failed','off']);
  const disabled = e => e.enabled === false;
  const inSeries = e => !!e.every || !!e.rotation?.length;
  const replacesAction = e => e.replace ?? Boolean(e.rotation?.length);
  const unitsOf = value => Math.round(value * POINT);
  const own = (obj, key) => obj && Object.hasOwn(obj,key) ? obj[key] : undefined;

  function validate(events) {
    if (!Array.isArray(events) || events.length > 2000) return 'Допустимо не более 2000 событий.';
    const ids = new Map(), actions = new Set();
    for (const e of events) {
      if (!e?.id || typeof e.id !== 'string' || ids.has(e.id)) return 'Проверь идентификаторы событий.';
      if (!moments.has(e.when)) return 'Неизвестный момент события.';
      if (e.when === 'tick' && !inRange(e.at,0,1000000)) return 'Выбери корректный номер тика.';
      if (e.when === 'turn' && !inRange(e.at,1,1000000)) return 'Выбери корректный номер личного хода.';
      if (e.every && !inRange(e.every,1,1000000)) return 'Повтор должен быть целым положительным числом.';
      if (e.end && e.end < e.at) return 'Конец повтора раньше начала.';
      if (e.when === 'turn' && e.replace && !inSeries(e) && !disabled(e)) {
        const key = JSON.stringify([e.source,e.at]);
        if (actions.has(key)) return 'Два активных навыка назначены на один личный ход. Выбери один или добавь эффект.';
        actions.add(key);
      }
      ids.set(e.id,e);
    }
    const visited = new Set();
    for (const e of events) {
      const path = new Set();
      let next = e;
      while (next && !visited.has(next.id)) {
        if (path.has(next.id)) return 'Циклическая связь событий. Измени родительское событие.';
        path.add(next.id);
        next = (next.when === 'before' || next.when === 'after') && ids.get(next.parent);
      }
      for (const id of path) visited.add(id);
    }
    return '';
  }

  // Events remain in user order within each phase, including sibling reactions.
  function schedule(events) {
    const groups = new Map();
    for (const e of events) {
      const group = e.when === 'tick' ? 'tick:' + (e.phase || 'before') :
        e.when === 'turn' ? 'turn:' + e.source :
        e.when === 'reaction' ? 'reaction:' + e.trigger :
        e.when === 'start' ? 'start' : e.when + ':' + e.parent;
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(e);
    }
    const empty = [];
    return key => groups.get(key) || empty;
  }

  function occurrence(event, n) {
    const start = event.at ?? 1;
    const every = event.every || (event.rotation?.length ? 1 : 0);
    if (n < start || (event.end && n > event.end)) return false;
    return every ? (n - start) % every === 0 : n === start;
  }

  function expand(e,n) {
    const step = Math.floor((n - (e.at ?? 1)) / (e.every || 1));
    const action = e.rotation?.length ? e.rotation[step % e.rotation.length] : null;
    const override = own(e.overrides, n);
    const manual = override?.effects ? {skillId:null,cooldown:null,monsterId:null,fallback:null} : null;
    return action || override ? { ...e, ...action, ...manual, ...override, id:e.id,source:e.source } : e;
  }

  function initialState(unit, settings = {}) {
    const maxHp = Math.max(1,finite(settings.maxHp,100));
    const hp = Math.max(0, Math.min(maxHp, finite(settings.hp, maxHp)));
    const state = {
      unit, active:settings.active !== false, hp, maxHp,
      nemesis:inRange(settings.nemesis,0,3) ? settings.nemesis : 0,
      manual:Math.max(0, finite(settings.stacks)), timers:[], cooldowns:{},
      taken:0, regular:0, skips:0,
      passiveOn:unit.monsterId===engine.CHILLING ? !!unit.passive : !unit.passiveOff,
    };
    return state;
  }

  // A modifier is separate from a buff icon. Identity is by effect type for
  // ordinary statuses and by source/slot for independent speed adjustments.
  function modifier(state) {
    return state.timers.findLast(t => t.icon && (t.status === 'up' || t.status === 'down'));
  }
  function statusCount(t) {
    return t ? t.count ?? 1 : 0;
  }
  // A buff has one icon. Different clocks can expire independently and
  // cannot be converted to one another (an extra turn takes zero ticks).
  function deadlines(t) {
    if (t.deadlines) return t.deadlines;
    const {duration,count,until,tick,beforeGrowth,source,id} = t;
    return [{duration,count,until,tick,beforeGrowth,source,id}];
  }
  function withDeadlines(t,list) {
    const next = {...t,...list[0]};
    if (list.length>1) next.deadlines = list;
    else delete next.deadlines;
    return next;
  }
  function recast(old,next) {
    const list = deadlines(next);
    for (const prior of deadlines(old)) {
      const same = list.find(d=>d.duration===prior.duration && (d.duration!=='event' || d.until===prior.until));
      if (!same) list.push(prior);
      else if (same.count!=null) same.count = Math.max(prior.count,same.count);
    }
    const open = list.find(d=>d.duration==='permanent' || d.duration==='untilRemoved');
    return withDeadlines(next,open ? [open] : list);
  }
  function visibleBuffs(state) {
    let count = 0;
    for (const effect of state.timers) {
      if (effect.icon && !effect.debuff &&
          (effect.status !== 'up' || modifier(state) === effect)) count++;
    }
    return count;
  }

  function speedState(states, teams, gain) {
    const counts = [0,0], miriam = [false,false];
    const buffs = states.map(s => {
      if (!s.active) return 0;
      const count = visibleBuffs(s);
      counts[s.unit.side] += count;
      if (s.passiveOn && s.unit.monsterId === passives.MIRIAM) miriam[s.unit.side] = true;
      return count;
    });
    const data = { remaining:[], slowed:[], stacks:[], baseSpeeds:[], speeds:[], steps:[], speedSources:[] };
    states.forEach((s,i) => {
      const u = s.unit;
      const active = s.active && s.passiveOn;
      const chilling = active && u.passive;
      const elsharion = active && u.monsterId === passives.ELSHARION;
      const flatPassive = active ? passives.definition(u)?.speed || 0 : 0;
      const stack = elsharion ? counts[u.side] : chilling ? buffs[i] : s.manual;
      const current = modifier(s);
      const up = current?.status === 'up' ? statusCount(current) : 0;
      const down = current?.status === 'down' ? statusCount(current) : 0;
      let baseBonus = 0, flat = 0, percent = 0, multiple = 1, set, cap = Infinity;
      for (const t of s.timers) {
        switch (t.op) {
          case 'base': baseBonus += t.value; break;
          case 'flat': flat += t.value; break;
          case 'perStack': flat += t.value * s.manual; break;
          case 'percent': percent += t.value; break;
          case 'multiply': multiple *= t.value; break;
          case 'speed': set = t.value; break;
          case 'cap': cap = Math.min(cap,t.value); break;
        }
      }
      let scaled = u;
      if (baseBonus) {
        // Keep the flat rune contribution when the pre-leader base changes.
        const parts = engine.clock.rescaleBase(u,teams[u.side],baseBonus);
        scaled = { ...u, ...parts, passive:chilling && {speeds:[]} };
      }
      const speedUnit = active && !baseBonus && u.flatPassive === flatPassive && u.elsharion === elsharion ?
        u : { ...scaled, passive:baseBonus ? scaled.passive : chilling, elsharion, flatPassive };
      const raw = Math.max(0,baseAtTick(speedUnit,stack) + flat);
      const buff = miriam[u.side] === u.miriam ? u : engine.speedBuff(u.speed,u.artifact,miriam[u.side]);
      const effect = speedModifier(buff,up,down) + percent;
      const speed = s.active ? Math.max(0, Math.min(cap, set ?? raw * (SCALE + effect) / SCALE * multiple)) : 0;
      const step = !s.active ? 0 : set != null || multiple !== 1 || cap !== Infinity ?
        naturalGain(speed,gain,0) : naturalGain(raw,gain,effect);
      if (!Number.isFinite(speed) || Math.abs(step) > 1e12) throw new RangeError('Проверь величину модификатора SPD.');
      data.stacks.push(stack);
      data.remaining.push(up);
      data.slowed.push(down);
      data.baseSpeeds.push(raw);
      data.speeds.push(speed);
      data.speedSources.push({
        base:u.base+baseBonus, runeSpeed:scaled.speed, passiveSpeed:baseAtTick(speedUnit,stack),
        flat, effect, multiple, cap, set, miriam:!!up && miriam[u.side],
      });
      data.steps.push(Math.max(0,Math.round(step)));
    });
    return data;
  }

  function* iterate(config, scenario = {}) {
    const events = scenario.events ?? [];
    const horizon = scenario.horizon ?? 40;
    const log = [], frames = [], turns = [];
    let error = validate(events);
    if (!inRange(horizon,1,MAX_HORIZON)) error = 'Горизонт — от 1 до ' + MAX_HORIZON + ' ходов.';
    if (!config.teams.some(team => team.units.length)) {
      for (const e of Array.isArray(events) ? events : []) {
        if (!e?.id) continue;
        log.push({id:e.id, name:e.name, source:-1, targets:[], changes:[], status:'invalid',
          occurrence:0, reason:e.source ? 'Нет источника' : 'Нужна цель'});
      }
      return {units:[], frames, turns, log, error};
    }
    const {units,gain} = prepareUnits(config);
    const byId = new Map();
    for (let i=0; i<units.length; i++) {
      const u = units[i];
      u.uid ??= 'unit:' + u.side + ':' + u.slot;
      if (byId.has(u.uid)) error = 'Участники должны иметь разные идентификаторы.';
      byId.set(u.uid,i);
    }
    const idx = id => byId.get(id) ?? -1;
    const states = units.map(u => initialState(u,own(scenario.units,u.uid)));
    const bars = units.map(() => 0);
    const readBars = () => bars.map(b => b / SCALE);
    if (error) return {units,frames,turns,log,error};
    const group = schedule(events);
    const position = new Map(events.map((e,i)=>[e,i]));
    const inherited = units.map(u => {
      const open = catalogue.inherited(u,units);
      return open && { ...open, id:'first:' + u.uid, when:'turn', at:1, source:u.uid, inherited:true,
        cooldown:open.skillId ? catalogue.cooldown(open.monsterId,open.skillId) : undefined };
    });
    const eventIds = new Set([...events,...inherited.filter(Boolean)].map(e=>e.id));
    const seen = new Set(), occurrences = new Map(), applications = new Map(), chain = [];
    const upcoming = [];
    let pending = [], current, tick = 0, dirty = true, computed, sequence = 0;
    // Slow, unscripted RTA battles can use the full per-participant memory budget.
    const frameBudget = Math.floor(85000 / units.length);
    const maxTicks = events.some(e=>!disabled(e)) ? Math.min(30000,frameBudget) : frameBudget;
    function speedsNow() {
      if (dirty) {
        computed = speedState(states,config.teams,gain);
        dirty = false;
      }
      return computed;
    }

    // Shared, immutable timer arrays keep long runs cheap to clone to the UI.
    function snapshot(actor = -1) {
      if (actor>=0) {
        for (const [id,n] of Object.entries(states[actor].cooldowns)) if (n>0) cooldown(actor,id,n-1);
      }
      const {steps, ...stats} = speedsNow();
      Object.assign(current, stats, {
        actor, bars:readBars(), statuses:states.map(s=>s.timers), active:states.map(s=>s.active),
        hp:states.map(s=>s.hp), maxHp:states.map(s=>s.maxHp), manualStacks:states.map(s=>s.manual),
        cooldowns:states.map(s=>s.cooldowns), forms:states.map(s=>s.unit.monsterId),
        passiveOn:states.map(s=>s.passiveOn),
      });
      current.stage = 'action';
    }
    function beginFrame() {
      current = {tick, stage:'before', actor:-1, prev:readBars(), gains:units.map(()=>0), log:[],
        appliedATB:null, boost:0, cast:0, slowCast:0, tie:false, turn:0, personal:0};
    }
    function closeFrame() {
      current.after = readBars();
      current.pending = pending.flatMap(p => p.targets.map(i => ({
        i, value:p.value / SCALE, source:p.row.source, id:p.row.id,
      })));
    }
    function entry(e,n,status,reason,targets=[],source=idx(e.source)) {
      if (log.length >= MAX_LOG) throw new RangeError('Слишком много событий. Сократи повторы или проверь реакции.');
      const row = {
        id:e.id, name:e.name || 'Событие', tick, turn:current?.turn ?? 0, personal:current?.personal ?? 0,
        occurrence:n, source, targets, status, reason, changes:[], parent:e.parent || chain.at(-1)?.id,
        skillId:e.skillId, inherited:!!e.inherited,
        coverage:e.skillId ? catalogue.coverage?.(e.monsterId,e.skillId) || [] : [],
      };
      seen.add(e.id);
      log.push(row);
      current?.log.push(row);
      return row;
    }
    function change(row,i,amount,op) {
      const before = bars[i];
      const delta = changeBar(bars,i,amount);
      if (!Number.isSafeInteger(bars[i])) throw new RangeError('Величина ATB выходит за пределы расчёта.');
      row.changes.push({i,before:before/SCALE, after:bars[i]/SCALE, op, stage:current.stage, order:sequence++});
      return delta;
    }
    function resolve(source,target) {
      if (Array.isArray(target)) return [...new Set(target.map(idx))];
      if (!target || target === 'self') return [source];
      if (target === 'all') return units.map((_,i)=>i);
      if (target === 'allies' || target === 'enemies') {
        if (source < 0) return [];
        const side = target === 'allies' ? units[source].side : 1 - units[source].side;
        return units.flatMap((u,i)=>u.side === side ? i : []);
      }
      return [idx(target)];
    }

    function referenceProblem(event) {
      if (event.source && idx(event.source) < 0 || !event.source && event.when === 'turn') return 'Нет источника';
      if (event.condition?.source && idx(event.condition.source)<0) return 'Нет источника условия';
      if (event.condition?.target && idx(event.condition.target)<0) return 'Нужна цель условия';
      if (['before','after'].includes(event.when) && !eventIds.has(event.parent)) return 'Нет родительского события';
      for (const fx of event.effects || []) {
        if (!operations.has(fx.op)) return 'Неизвестный эффект';
        if (fx.op === 'note') continue;
        if (Array.isArray(fx.target) && (!fx.target.length || fx.target.some(id=>!byId.has(id)))) return 'Нужна цель';
        if (fx.duration === 'event' && !eventIds.has(fx.until)) return 'Нужен конец срока действия';
        if (fx.value != null && (!Number.isFinite(fx.value) || Math.abs(fx.value) > 1e7)) return 'Проверь значение эффекта';
      }
      return '';
    }
    function matches(condition, source, target) {
      if (!condition) return true;
      if (condition.source && idx(condition.source)!==source) return false;
      if (condition.target && idx(condition.target)!==target) return false;
      const t = states[target];
      if (condition.side != null && condition.side !== '' && Number(condition.side)!==units[target]?.side) return false;
      if (condition.status && !t?.timers.some(x=>x.icon && x.status===condition.status)) return false;
      if (condition.hpBelow != null && (!t || 100*t.hp > condition.hpBelow*t.maxHp)) return false;
      if (condition.stacks != null && (!t || t.manual<condition.stacks)) return false;
      return true;
    }
    function follow(key,source,target,parent) {
      for (const event of group(key)) {
        if (event.parentAt && event.parentAt !== parent?.application) continue;
        if (!matches(event.condition,source,target)) continue;
        const n = (occurrences.get(event.id) || 0) + 1;
        occurrences.set(event.id,n);
        if (event.end && n > event.end || event.every && n%event.every) continue;
        perform(event,n,source,target);
      }
    }
    function emit(trigger,source,target) {
      follow('reaction:' + trigger,source,target);
    }
    function update(i,old,next,source) {
      const s = states[i];
      if (old && !s.timers.includes(old)) return;
      s.timers = old ? s.timers.filter(t=>t!==old) : s.timers.slice();
      if (next) s.timers.push(next);
      dirty = true;
      if (!next) emit('remove',source,i);
    }
    function retime(i,t,source,edit) {
      const list = deadlines(t).map(edit).filter(d=>d && (d.count==null || d.count>0));
      if (!list.length) return update(i,t,null,source);
      // Editing a deadline is not a cast. Preserve SPD UP / DOWN order and past frames.
      states[i].timers = states[i].timers.map(x=>x===t ? withDeadlines(t,list) : x);
      dirty = true;
    }
    function spend(i,unit,old) {
      const due = d => d.duration===unit && (unit!=='tick' || d.tick<tick || d.beforeGrowth);
      for (const t of old) {
        if (!(t.deadlines ? t.deadlines.some(due) : due(t)) || !states[i].timers.includes(t)) continue;
        retime(i,t,t.source,d=>due(d) ? {...d,count:d.count-1} : d);
      }
    }
    function grant(i,fx,row,slot,transferred) {
      const s = states[i], {op} = fx;
      const icon = ['up','down','apply'].includes(op);
      const status = (op === 'apply' || op === 'block') ? fx.status || 'buff' : op;
      const key = icon ? status : op === 'block' ? 'block:' + status : row.id + ':' + slot;
      if (op !== 'block' && s.timers.some(t => t.op==='block' && (t.status===status || t.status==='all'))) {
        row.reason += ' · заблокировано ' + status;
        return;
      }
      const old = s.timers.find(t=>t.key===key);
      const duration = fx.duration || (icon ? 'turn' : 'permanent');
      let count = ['turn','tick'].includes(duration) ? Math.max(1,finite(fx.count,2)) : null;
      if (old && old.duration===duration && count!=null) count = Math.max(old.count,count);
      const next = {
        op,status,icon,key,duration,count,until:fx.until,source:row.source,id:row.id,tick,
        beforeGrowth:tick>0 && !current.growthSpeeds && !current.bars,
        value:finite(fx.value),debuff:icon && ['up','down'].includes(status) ? status==='down' : !!fx.debuff,
      };
      // Stealing transfers the remaining clocks together, with one application.
      if (transferred) next.deadlines = transferred.map(d=>({...d,tick,beforeGrowth:next.beforeGrowth,source:row.source,id:row.id}));
      update(i,old,icon && old ? recast(old,next) : next,row.source);
      emit('apply',row.source,i);
    }
    function editStatus(i,fx,row) {
      const {op,status} = fx;
      const source = row.source;
      const affected = states[i].timers.filter(t => op==='clear' ? t.icon :
        (t.status===status && (op!=='steal' || t.icon && !t.debuff)));
      if (!affected.length) row.reason += ' · статус отсутствует';
      for (const t of affected) {
        if (op==='clear' || op==='remove' || op==='steal') {
          update(i,t,null,source);
          if (op==='steal') grant(source,t,row,0,t.deadlines);
        } else if (t.count!=null || t.deadlines) {
          const value = Math.max(0,finite(fx.value,fx.count ?? 1));
          retime(i,t,source,d=>d.count==null ? d :
            {...d,count:op==='refresh' ? value : d.count + (op==='extend' ? value : -value)});
        }
      }
    }
    function cooldown(i,id,n) {
      const s = states[i];
      s.cooldowns = {...s.cooldowns,[id]:Math.max(0,n)};
    }
    function hit(i,fx,row) {
      const s = states[i];
      const hits = inRange(fx.hits,1,100) ? fx.hits : 1;
      for (let h=0;h<hits && s.active;h++) {
        const previous = s.hp;
        const shield = s.timers.some(t=>t.status==='runeShield' || t.status==='skillShield');
        const loss = Math.min(previous, Math.max(0,finite(fx.value)));
        const maximum = s.maxHp;
        s.hp = previous - loss;
        row.reason += ' · HP ' + previous + ' → ' + s.hp;
        if (loss && s.passiveOn && passives.definition(s.unit)?.speed) {
          row.reason += ' · Шумар рассчитан при полном HP, уточни SPD вручную';
        }
        emit('hit',row.source,i);
        if (!loss) continue;
        emit('loss',row.source,i);
        if (s.nemesis) {
          const manual = Number.isFinite(fx.nemesis);
          const simple = s.nemesis===1 && hits===1 && !shield && !s.changed && loss===fx.value &&
            (loss*100) % (maximum*7) === 0;
          const amount = manual ? fx.nemesis : Math.floor(loss*100/(maximum*7))*4*s.nemesis;
          const hint = manual ? 'вручную' : simple ? 'один удар' :
            'допущение по фактической потере HP за удар, можно уточнить вручную';
          const reaction = entry({id:row.id,name:'Nemesis',parent:row.id},row.occurrence,'applied',
            '+' + amount + ' п. п. · ' + hint,[i],i);
          reaction.automatic = true;
          change(reaction,i,unitsOf(amount),'add');
        }
      }
    }
    function setStacks(i,value,source) {
      const next = Math.max(0,value);
      if (states[i].manual===next) return;
      states[i].manual = next;
      dirty = true;
      emit('stack',source,i);
    }
    function transform(i,fx,row) {
      const s = states[i];
      const candidate = {...s.unit, monsterId:fx.monsterId,base:fx.value || s.unit.base};
      const parts = engine.speedParts(candidate,config.teams[candidate.side]);
      const chilling = candidate.monsterId===engine.CHILLING;
      s.unit = {...candidate,...parts, flatPassive:passives.definition(candidate)?.speed || 0,
        elsharion:candidate.monsterId===passives.ELSHARION, passive:chilling ? {speeds:[]} : null};
      s.changed = dirty = true;
      if (fx.keepBars===false) change(row,i,-bars[i],'set');
      if (fx.keepBuffs===false) for (const t of s.timers) update(i,t,null,row.source);
      if (fx.keepStacks===false) setStacks(i,0,row.source);
      emit('form',row.source,i);
    }
    function effect(i,fx,row,slot) {
      const s = states[i], v = finite(fx.value), {source} = row;
      const op = fx.op;
      if (!s.active && op !== 'return') {
        row.reason += ' · цель вне боя';
        return;
      }
      switch (op) {
        case 'add': change(row,i,unitsOf(v),op); break;
        case 'set': change(row,i,unitsOf(v)-bars[i],op); break;
        case 'fill': change(row,i,Math.max(0,POINT*100-bars[i]),op); break;
        case 'absorb': {
          const taken = -change(row,i,-unitsOf(Math.max(v,0)),op);
          change(row,source,taken,op);
          break;
        }
        case 'swap': {
          const diff = bars[i]-bars[source];
          change(row,source,diff,op);
          change(row,i,-diff,op);
          break;
        }
        case 'extra': case 'violent': case 'force':
          upcoming.push({i,forced:op==='force',reason:row.id});
          break;
        case 'skip': s.skips += inRange(v,1,100) ? v : 1; break;
        case 'outside': emit('hit',source,i); break;
        case 'hit': case 'loss': hit(i,fx,row); break;
        case 'heal': {
          const old = s.hp;
          s.hp = Math.min(s.maxHp,s.hp+Math.max(0,v));
          row.reason += ' · HP ' + old + ' → ' + s.hp;
          if (s.hp!==old) emit('heal',source,i);
          break;
        }
        case 'maxHp':
          s.changed = true;
          s.maxHp = Math.max(1,v);
          s.hp = Math.min(s.hp,s.maxHp);
          break;
        case 'leave': case 'return':
          s.active = op==='return';
          dirty = true;
          break;
        case 'form': transform(i,fx,row); break;
        case 'passive':
          s.passiveOn = !!v;
          if (v && s.unit.monsterId===engine.CHILLING && !s.unit.passive) {
            s.unit = {...s.unit,passive:{speeds:[]}};
          }
          dirty = true;
          break;
        case 'stack': setStacks(i,s.manual+v,source); break;
        case 'cdSet': case 'cdAdd': case 'cdReset': {
          const before = own(s.cooldowns,fx.skillId) || 0;
          cooldown(i,fx.skillId,op==='cdReset' ? 0 : op==='cdSet' ? v : before+v);
          row.reason += ' · откат ' + fx.skillId + ' ' + before + ' → ' + s.cooldowns[fx.skillId];
          break;
        }
        case 'refresh': case 'extend': case 'shorten': case 'remove': case 'steal': case 'clear':
          editStatus(i,fx,row);
          break;
        case 'note': break;
        default: grant(i,fx,row,slot);
      }
    }

    function perform(event,n,triggerSource,triggerTarget) {
      let e = expand(event,n);
      const source = idx(e.source);
      if (disabled(event) || disabled(e) || e.except?.includes(n)) return entry(e,n,'disabled','Отключено');
      let issue = referenceProblem(e);
      if (issue) return entry(e,n,'invalid',issue);
      if (source>=0 && !states[source].active) {
        const first = e.effects?.[0];
        if (first?.op!=='return' || !resolve(source,first.target).includes(source)) {
          return entry(e,n,'skipped','Источник вне боя');
        }
      }
      if (source>=0 && e.origin==='passive' && !states[source].passiveOn) return entry(e,n,'skipped','Пассивка отключена');
      if (e.when !== 'reaction' && !matches(e.condition,triggerSource ?? source,triggerTarget ?? source)) {
        return entry(e,n,'unmet','Условие не выполнено');
      }
      let reason = 'Применено';
      if (e.skillId && source>=0 && states[source].cooldowns[e.skillId]>0) {
        const cd = states[source].cooldowns[e.skillId];
        if (!e.fallback || e.fallback.skillId && states[source].cooldowns[e.fallback.skillId]>0) {
          return entry(e,n,'skipped','Навык на перезарядке · ещё ' + cd + ' х.');
        }
        reason = 'Запасное действие · основной навык на перезарядке';
        e = { ...e,skillId:null,cooldown:0,monsterId:null,...e.fallback,id:event.id };
        issue = referenceProblem(e);
        if (issue) return entry(e,n,'invalid',issue);
      }
      if (e.skillId && (source<0 || e.monsterId !== states[source].unit.monsterId ||
          !catalogue.get(e.monsterId,e.skillId))) return entry(e,n,'invalid','Навык недоступен для этой формы');
      const effects = e.effects || [];
      const targets = effects.map(fx=>fx.op==='note' ? [] : resolve(source,fx.target));
      for (const [j,fx] of effects.entries()) {
        if (targets[j].includes(-1) || (source<0 && ['self','allies','enemies'].includes(fx.target))) {
          return entry(e,n,'invalid','Нужна цель');
        }
        if (source<0 && ['absorb','swap','steal'].includes(fx.op)) return entry(e,n,'invalid','Нет источника');
      }
      if (chain.length>=MAX_CHAIN) throw new RangeError('Цикл реакций возле «' + (e.name||e.id) + '». Уточни условие.');
      const row = entry(e,n,'applied',reason,[...new Set(targets.flat())]);
      // occurrence stays the editing key (tick, personal turn or match).
      // Links count only actions actually performed, excluding deferred log entries.
      row.application = (applications.get(e.id) || 0) + 1;
      applications.set(e.id,row.application);
      chain.push(row);
      try {
        follow('before:' + e.id,source,row.targets[0] ?? source,row);
        for (const [j,fx] of effects.entries()) {
          if (blocked.has(fx.outcome)) {
            row.reason += ' · ' + ({resist:'сопротивление',immune:'иммунитет',miss:'промах'}[fx.outcome] || 'нет срабатывания');
            continue;
          }
          if (fx.outcome==='crit') row.reason += ' · крит';
          if (fx.op==='add' && fx.defer) {
            const value = unitsOf(fx.value);
            pending.push({row, targets:targets[j].filter(i=>states[i].active), value});
            if (source===current.actor) current.boost = value / SCALE;
            row.reason += ' · ' + fx.value + ' п. п. на следующий тик';
            continue;
          }
          if (source===current.actor && source>=0) {
            if (fx.op==='up') current.cast = fx.count ?? 2;
            if (fx.op==='down') current.slowCast = fx.count ?? 2;
          }
          for (const i of targets[j]) effect(i,fx,row,j);
        }
        if (e.skillId && e.cooldown>0) cooldown(source,e.skillId,e.cooldown);
        if (source===current.actor && source>=0 && (e.inherited || replacesAction(event))) {
          current.actionId = e.id;
          current.actionOccurrence = n;
          current.action = e.name;
          if (e.skillId===15607) current.hammer = e.great ? 3 : 2;
          if (e.inherited && units[source].hammer) current.hammer = units[source].hammer;
        }
        for (const [i,s] of states.entries()) {
          for (const t of s.timers) {
            if (t.deadlines || t.duration==='event') {
              const ends = d=>d.duration==='event' && d.until===e.id;
              if (t.deadlines ? t.deadlines.some(ends) : ends(t)) retime(i,t,source,d=>ends(d) ? null : d);
            }
          }
        }
        follow('after:' + e.id,source,row.targets[0] ?? source,row);
        return row;
      } finally {
        chain.pop();
      }
    }

    function applyPending() {
      const queued = pending;
      pending = [];
      for (const p of queued) {
        const {id,source,name,occurrence} = p.row;
        const row = entry({id,name,parent:id},occurrence,'applied','Перед приростом следующего тика',p.targets,source);
        row.automatic = true;
        const deltas = units.map(()=>0);
        for (const i of p.targets) {
          if (states[i].active) deltas[i] = change(row,i,p.value,'add') / SCALE;
        }
        const side = source<0 ? null : p.value<0 ? 1-units[source].side : units[source].side;
        current.appliedATB ??= {source,side,deltas};
      }
    }
    function phase(key) {
      for (const e of group(key)) {
        if (key==='start' || occurrence(e,tick)) perform(e,tick);
      }
    }

    function assignments(i,extra) {
      const s = states[i];
      const choices = [], additions = [];
      for (const e of group('turn:' + units[i].uid)) {
        if (extra && e.includeExtra===false) continue;
        const n = e.includeExtra===false ? s.regular : s.taken;
        if (!occurrence(e,n)) continue;
        const candidate = expand(e,n);
        if (disabled(e) || disabled(candidate) || e.except?.includes(n)) {
          entry(candidate,n,'disabled','Отключено');
          continue;
        }
        if (replacesAction(e)) {
          const priority = own(e.overrides,n) || !inSeries(e) ? 2 : 1;
          choices.push({e,n,priority});
        } else additions.push({e,n,activeSkill:!!candidate.skillId || candidate.origin==='skill'});
      }
      if (s.taken===1 && inherited[i]) choices.push({e:inherited[i],n:1,priority:0});
      const best = Math.max(...choices.map(c=>c.priority));
      const conflict = choices.filter(c=>c.priority===best).length>1;
      const selected = choices.find(c=>c.priority===best);
      for (const c of choices) {
        if (c.priority!==best) entry(c.e,c.n,'skipped','Заменено другим назначением');
        else if (conflict) entry(c.e,c.n,'invalid','Конфликт навыков на одном ходу. Выбери один.');
      }
      return { selected:conflict ? null : selected, additions };
    }
    function act(i,request) {
      const s = states[i];
      s.taken++;
      if (!request || request.forced) s.regular++;
      current.turn = turns.length+1;
      current.personal = s.taken;
      if (request) {
        if (request.forced) current.forced = true;
        else current.extra = true;
        current.grantedBy = request.reason;
      }
      current.tie = !request && bars.some((value,j)=>j!==i && states[j].active && value===bars[i]);
      units[i].actedAt ??= tick;
      turns.push(current);
      const reset = { id:'reset',name:'Расход шкалы',tick,turn:turns.length,personal:s.taken,
        occurrence:s.taken,source:i,targets:[i],status:'applied',reason:'Ход',changes:[] };
      current.log.push(reset);
      change(reset,i,-bars[i],'reset');
      const old = s.timers;
      emit('turnStart',i,i);
      spend(i,'turn',old);
      const {selected,additions} = assignments(i,current.extra);
      // A skip assigned at this exact personal turn suppresses its active cast.
      const controls = additions.filter(({e,n,activeSkill})=>!activeSkill && expand(e,n).effects?.some(f=>f.op==='skip' &&
        resolve(idx(e.source),f.target).includes(i)));
      for (const {e,n} of controls) perform(e,n);
      if (selected && !s.skips && s.active) {
        const action = expand(selected.e,selected.n);
        const skip = action.effects?.find(f=>f.op==='skip' && !blocked.has(f.outcome) &&
          resolve(idx(action.source),f.target).includes(i));
        if (skip) s.skips += inRange(skip.value,1,100) ? skip.value : 1;
      }
      if (s.skips || !s.active) {
        if (s.skips) s.skips--;
        current.skipped = true;
        if (selected) entry(expand(selected.e,selected.n),selected.n,'skipped','Ход пропущен');
      } else if (selected) {
        // An inherited cast precedes additions. An explicit cast occupies the
        // user's position in the ordered list, including between two effects.
        const index = position.get(selected.e) ?? -1;
        const next = additions.findIndex(c=>position.get(c.e)>index);
        additions.splice(next<0 ? additions.length : next,0,selected);
      }
      for (const c of additions) {
        if (controls.includes(c)) continue;
        if (current.skipped && c.activeSkill) entry(expand(c.e,c.n),c.n,'skipped','Ход пропущен');
        else perform(c.e,c.n);
      }
      emit('turnEnd',i,i);
    }
    function nextRequest() {
      while (upcoming.length) {
        const r = upcoming.shift();
        if (states[r.i].active) return r;
      }
      return null;
    }
    function startRunes() {
      const teamShields = [0,1].map(side=>units.findIndex(u=>u.side===side && engine.startingRunes(u).shield));
      units.forEach((u,i)=>{
        if (engine.startingRunes(u).will) grant(i,{op:'apply',status:'immunity',count:1},{id:'will',source:i},0);
        const j = teamShields[u.side];
        if (j>=0) grant(i,{op:'apply',status:'runeShield',count:3},{id:'shield',source:j},0);
      });
    }
    function unresolved(e) {
      const problem = referenceProblem(e);
      if (problem) return entry(e,0,'invalid',problem);
      if (disabled(e)) return entry(e,0,'disabled','Отключено');
      if (e.when==='reaction') return entry(e,0,'unmet','Условие не выполнено');
      if (e.when==='before' || e.when==='after') return entry(e,0,'skipped','Родительское действие не выполнено');
      return entry(e,e.at,'future','За горизонтом расчёта');
    }
    let checkpoint = {turns:0,log:0,frames:0};
    try {
      beginFrame();
      startRunes();
      phase('start');
      phase('tick:before');
      current.stage = 'ready';
      phase('tick:ready');
      snapshot();
      frames.push(current);
      phase('tick:end');
      closeFrame();
      while (turns.length < horizon) {
        checkpoint = {turns:turns.length,log:log.length,frames:frames.length};
        if (tick >= maxTicks) throw new RangeError('Достигнут лимит в ' + tick +
          ' тиков. Рассчитано ' + turns.length + ' из ' + horizon + ' ходов. Проверь скорость и события.');
        if ((tick+1)%16===0) yield;
        tick++;
        beginFrame();
        applyPending();
        phase('tick:before');
        const growth = speedsNow();
        current.growthSpeeds = growth.speeds;
        for (let i=0;i<units.length;i++) {
          bars[i] += growth.steps[i];
          current.gains[i] = growth.steps[i] / SCALE;
        }
        current.stage = 'ready';
        phase('tick:ready');
        const eligible = bars.map((v,i)=>states[i].active ? v : 0);
        eligible.forEach((v,i)=>{ if (v>=100*POINT) units[i].readyAt ??= tick; });
        let request = nextRequest();
        const actor = request ? request.i : chooseActor(eligible);
        snapshot(actor);
        frames.push(current);
        if (actor>=0) act(actor,request);
        // A fixed end-of-tick event may itself grant a turn. Drain that
        // chain without new growth or another execution of the ending phase.
        let chainLength = Number(actor>=0);
        function drainTurns() {
          while (turns.length < horizon && (request=nextRequest())) {
            if (++chainLength>MAX_CHAIN) throw new RangeError('Слишком много допходов за один тик. Проверь цепочку.');
            closeFrame();
            beginFrame();
            snapshot(request.i);
            act(request.i,request);
          }
        }
        drainTurns();
        // A horizon cutting an immediate chain must leave the same prefix as
        // a longer run. End-of-tick events belong to the last action only.
        if (!upcoming.length) {
          phase('tick:end');
          drainTurns();
          if (!upcoming.length) {
            for (const [i,s] of states.entries()) {
              spend(i,'tick',s.timers);
            }
            // End-of-tick expiry can trigger a turn just like an explicit removal.
            drainTurns();
          }
        }
        closeFrame();
        if (turns.length<horizon && !states.some(s=>s.active) &&
            !events.some(e=>e.when==='tick' && !disabled(e) && (e.at>tick || e.every && (!e.end || e.end>tick)))) {
          error = 'Все участники вне боя. Назначь возврат на последующий тик.';
          break;
        }
      }
    } catch (failure) {
      error = failure.message || 'Ошибка расчёта';
      // Discard the unfinished tick as a unit, including its extra turns.
      frames.length = checkpoint.frames;
      turns.length = checkpoint.turns;
      log.length = checkpoint.log;
      for (const u of units) {
        if (u.readyAt>=frames.length) u.readyAt=null;
        if (u.actedAt>=frames.length) u.actedAt=null;
      }
      seen.clear();
      for (const row of log) seen.add(row.id);
    }
    current = null;
    for (const e of events) if (!seen.has(e.id) && log.length<MAX_LOG) unresolved(e);
    return { units,frames,turns,log,error };
  }

  function simulate(config,scenario) {
    const iterator = iterate(config,scenario);
    let next;
    do { next = iterator.next(); } while (!next.done);
    return next.value;
  }
  return Object.freeze({ simulate, iterate, validate, MAX_HORIZON });
})();
if (typeof module !== 'undefined') module.exports = SwScenario;
