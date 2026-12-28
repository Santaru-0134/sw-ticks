// The edit session owns detached drafts. Navigation, previews and cancellation
// never mutate the scenario. Exactly one save replaces the assignments array.
const SwEventEditor = (() => {
  'use strict';
  const skills = typeof module !== 'undefined' ? require('./advanced-skills') : SwAdvancedSkills;
  const catalog = typeof module !== 'undefined' ? require('./catalog') : SwCatalog;
  const moments = {
    tick:'Фиксированный тик',turn:'Личный ход',start:'Начало боя',
    before:'До события',after:'После события',reaction:'Реакция',
  };
  const phases = { before:'До прироста',ready:'До выбора ходящего',end:'В конце тика' };
  const triggers = {
    turnStart:'Начало хода',turnEnd:'Конец хода',hit:'Попадание',loss:'Потеря HP',
    heal:'Лечение',apply:'Наложение статуса',remove:'Снятие статуса',stack:'Изменение стаков',form:'Смена формы',
  };
  const durations = {
    turn:'Ходы цели',tick:'Тики',event:'До события',untilRemoved:'До снятия',permanent:'Постоянно',
  };
  const groups = { self:'Себе',allies:'Своей стороне',enemies:'Другой стороне',all:'Всем' };
  const statuses = {
    up:'SPD ↑',down:'SPD ↓',attack:'Атака',defense:'Защита',crit:'Крит. шанс',
    antiCrit:'Защита от крита',immunity:'Иммунитет',invincible:'Неуязвимость',
    recovery:'Восстановление',vampire:'Вампиризм',skillShield:'Щит навыка',runeShield:'Щит рун',
  };
  const outcomes = {
    success:'Применить',crit:'Крит',resist:'Сопротивление',immune:'Иммунитет',miss:'Не сработало',
  };
  const ops = {
    'Шкала хода':{add:'Изменить ATB',set:'Установить ATB',fill:'Довести минимум до 100%',swap:'Обменять ATB',absorb:'Поглотить ATB'},
    'Скорость':{up:'Баф SPD ↑',down:'Замедление SPD ↓',base:'К базовой SPD',flat:'К SPD до множителя',
      percent:'Изменить боевую SPD, %',speed:'Заменить SPD',cap:'Предел SPD',multiply:'Умножить SPD',perStack:'SPD за ручной стак'},
    'Право хода':{extra:'Дополнительный ход',violent:'Violent · допход',force:'Передать ход',skip:'Пропустить ход',outside:'Вне очереди'},
    'Статусы':{apply:'Наложить статус',refresh:'Обновить статус',extend:'Продлить',shorten:'Сократить',
      remove:'Снять статус',clear:'Очистить статусы',steal:'Украсть статус',block:'Заблокировать'},
    'Состояние':{passive:'Пассивка',stack:'Изменить стаки',hit:'Попадание',loss:'Потеря HP',heal:'Лечение',maxHp:'Изменить макс. HP',
      form:'Сменить форму',leave:'Выход из боя',return:'Вернуть в бой'},
    'Откаты':{cdSet:'Установить откат',cdAdd:'Изменить откат',cdReset:'Сбросить откат'},
    'Прочее':{note:'Заметка'},
  };
  const opNames = Object.assign({},...Object.values(ops));
  const unitsOf = {
    add:'п. п.',set:'%',absorb:'п. п.',base:'SPD',flat:'SPD',percent:'%',speed:'SPD',
    cap:'SPD',multiply:'×',perStack:'SPD',stack:'стаков',loss:'HP за удар',heal:'HP',maxHp:'HP',form:'база SPD',skip:'ходов',refresh:'ед. срока',
    cdSet:'ходов',cdAdd:'ходов',extend:'ед. срока',shorten:'ед. срока',
  };
  const timed = new Set([...Object.keys(ops['Скорость']),'apply','block']);
  const named = new Set(['apply','refresh','extend','shorten','remove','steal','block']);
  const needsSource = fx => ['self','allies','enemies'].includes(fx.target) || ['swap','absorb','steal'].includes(fx.op);
  const esc = value => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const icon = id => '<svg class="icon" aria-hidden="true"><use href="#i-'+id+'"/></svg>';
  const position = u => u ? (u.side ? 'Соперник ' : 'Мои ')+(u.slot+1)+' · '+u.name : 'Нужна цель';
  const linked = e => e.when === 'before' || e.when === 'after';
  const personal = e => e.when === 'turn';
  const numbered = e => personal(e) || e.when === 'tick';
  const series = e => Boolean(e.every || e.rotation?.length || e.when === 'reaction' || (linked(e) && !e.parentAt));
  const clone = obj => structuredClone(obj);
  const id = () => 'ev-'+Array.from(crypto.getRandomValues(new Uint32Array(4)),x=>x.toString(36)).join('-');
  const defaultValue = {
    add:20,skip:1,refresh:2,set:100,absorb:20,passive:1,stack:1,base:10,flat:10,percent:10,speed:200,cap:200,
    multiply:1.5,perStack:5,loss:14,heal:10,maxHp:100,form:100,cdSet:1,cdAdd:-1,extend:1,shorten:1,
  };
  function effect(op,target) {
    const fx = { op,target };
    if (timed.has(op)) Object.assign(fx,{ duration:'turn',count:2 });
    if (named.has(op)) fx.status = 'attack';
    if (defaultValue[op] != null) fx.value = defaultValue[op];
    if (op === 'loss') fx.hits = 1;
    if (op === 'form') Object.assign(fx,{keepBars:true,keepBuffs:true,keepStacks:true});
    return fx;
  }
  const bindingFields = ['monsterId','skillId','cooldown','level','great','target','fallback','openingOf'];
  function manual(cast) {
    for (const k of bindingFields) delete cast[k];
    cast.effects = [];
    cast.name = '';
  }
  function useSkill(cast, s, units, source, requested) {
    const prev = cast.skillId === s.skillId && cast.monsterId === s.monsterId ? { ...cast } : {};
    manual(cast);
    const targetKind = Object.values(s.effects).find(e => ['ally','enemy'].includes(e.target))?.target;
    if (targetKind) {
      const side = targetKind === 'ally' ? source.side : 1-source.side;
      const candidates = units.filter(u => u.side === side);
      cast.target = candidates.find(u => u.uid === (requested || prev.target))?.uid ||
        candidates.find(u => u.uid !== source.uid)?.uid || candidates[0]?.uid || '';
    }
    if (s.boostLevels) cast.level = prev.level ?? 0;
    if (s.effects.hammer) cast.great = !!prev.great;
    Object.assign(cast,{monsterId:s.monsterId,skillId:s.skillId,name:skills.skillName(s)});
    cast.cooldown = skills.cooldown(s.monsterId,s.skillId);
    cast.effects = skills.create(cast);
  }
  // Catalogue effects have a unique operation/status pair within a skill.
  // User rows can have the same pair, so keep their provenance across saves.
  function adjustPreset(cast,field,value) {
    const before = skills.create(cast);
    cast[field] = value;
    const after = skills.create(cast);
    const same = (a,b) => a.op === b.op && a.status === b.status;
    const bound = [];
    for (const original of before) {
      const fx = cast.effects.find(f=>!f.custom && same(f,original) && !bound.includes(f));
      if (!fx) continue;
      const next = after.find(f=>same(f,original));
      if (!next) {
        cast.effects.splice(cast.effects.indexOf(fx),1);
        continue;
      }
      bound.push(fx);
      if (field==='target' && Array.isArray(original.target) && !fx.ownTarget) {
        fx.target = next.target;
      }
      if (field==='level' && original.op==='add') fx.value = next.value;
      if (field==='great' && original.count!==next.count) fx.count = next.count;
    }
    // GREAT adds a shield. Leave all manually added/reordered rows in place.
    const added = after.filter(f=>!before.some(old=>same(f,old)));
    if (added.length) {
      const last = cast.effects.findLastIndex(f=>bound.includes(f));
      cast.effects.splice(last+1,0,...added);
    }
  }
  function whenText(e) {
    if (personal(e)) return 'Личный ход №'+e.at;
    if (e.when === 'tick') return 'Тик '+e.at+' · '+phases[e.phase];
    if (e.when === 'reaction') return 'Реакция · '+triggers[e.trigger];
    return moments[e.when];
  }
  function describe(fx, units) {
    const title = fx.op==='percent' ? 'Изменить боевую SPD на' : opNames[fx.op] || fx.op;
    if (fx.op === 'note') return title;
    const dest = Array.isArray(fx.target)
      ? fx.target.map(uid => position(units.find(u => u.uid === uid))).join(', ') || 'Нужна цель'
      : groups[fx.target];
    const value = fx.value == null ? '' : ' '+String(fx.value).replace('.',',')+' '+(unitsOf[fx.op] || '');
    const time = (fx.duration === 'turn' || fx.duration === 'tick')
      ? ' · '+fx.count+(fx.duration === 'tick' ? ' тик.' : ' х.') : '';
    const outcome = fx.outcome && fx.outcome !== 'success' ? ' · '+outcomes[fx.outcome] : '';
    const status = fx.status ? ' '+(statuses[fx.status] || fx.status) : '';
    return title+status+value+' → '+dest+time+(fx.defer ? ' · со следующего тика' : '')+outcome;
  }

  // Every mutation of a series is persisted as one change, including the
  // per-occurrence exception. Stable event IDs keep dependent events attached.
  function changeSeries(original, replacement, occurrence, action) {
    const series = clone(original);
    const omit = new Set(series.except || []);
    omit.delete(occurrence);
    if (action === 'omit') omit.add(occurrence);
    const overrides = { ...series.overrides };
    if (action === 'edit') overrides[occurrence] = clone(replacement);
    else delete overrides[occurrence];
    if (omit.size) series.except = Array.from(omit);
    else delete series.except;
    if (Object.keys(overrides).length) series.overrides = overrides;
    else delete series.overrides;
    return series;
  }

  function open(options) {
    const { battle, scenario, frame, run, onSave } = options;
    const units = options.units || battle.teams.flatMap((t,side) => t.units.map((u,slot)=>({...u,side,slot})));
    const uid = options.uid || options.target || options.source || units[0]?.uid;
    const tick = options.tick ?? frame?.tick ?? 0;
    const turn = options.turn ?? (uid && run?.units?.[frame?.actor]?.uid === uid ? frame.personal : undefined);
    const byId = k => units.find(u => u.uid === k);
    const existing = scenario.events.find(x => x.id === (options.eventId || options.event?.id));
    const original = !options.copy && existing;
    const occurrence = Number(options.occurrence);
    const specific = original && Number.isInteger(occurrence) && occurrence > 0 && series(original);
    const applied = specific && run?.log?.find(r=>r.id===original.id && r.occurrence===occurrence && r.application);
    const label = applied ? 'Применение №'+applied.application :
      (original?.when==='tick' ? 'Тик ' : original?.when==='turn' ? 'Ход ' : 'Совпадение №')+occurrence;
    let one = !!specific;
    const first = source => source && skills.inherited(source,units);
    const firstUid = options.source || uid;
    const def = {
      id:id(),enabled:true,source:turn ? firstUid : options.source || '',name:'',
      when:turn ? 'turn' : tick ? 'tick' : 'start',at:turn || tick || 1,phase:'before',
      replace:!!turn,includeExtra:true,effects:[effect('add',uid ? [uid] : [])],
    };
    let e = clone(existing || def);
    // Keep provenance on saved casts too. Never infer it from the ATB value:
    // two identical manual boosts can be intentional.
    const openingDrafts = new WeakMap();
    function loadOpening(cast,opening) {
      manual(cast);
      Object.assign(cast,opening,{openingOf:e.source});
      if (cast.skillId) cast.cooldown = skills.cooldown(cast.monsterId,cast.skillId);
      openingDrafts.delete(cast);
    }
    if (!existing && turn===1) {
      const opening=first(byId(firstUid));
      if (opening) loadOpening(e,opening);
    }
    function setKind(kind) {
      e.replace = kind==='cast';
      const cast = e.rotation?.[0] || e;
      if (e.at!==1) return;
      if (!e.replace && cast.openingOf && cast.openingOf===e.source && first(byId(e.source))) {
        const added = cast.effects.filter(f=>f.custom);
        const saved = {name:cast.name,effects:cast.effects.filter(f=>!f.custom)};
        for (const key of bindingFields) if (Object.hasOwn(cast,key)) saved[key]=cast[key];
        openingDrafts.set(cast,saved);
        manual(cast);
        cast.effects=added;
      } else if (e.replace && openingDrafts.has(cast) && !cast.skillId) {
        const saved=openingDrafts.get(cast);
        if (saved.openingOf===e.source) Object.assign(cast,saved,{effects:saved.effects.concat(cast.effects)});
        openingDrafts.delete(cast);
      }
    }
    if (options.copy) { e.id = id(); e.name = (e.name || whenText(e)) + ' · копия'; }
    let place = original ? scenario.events.indexOf(original) : scenario.events.length;
    let active = 0;
    const multi = new WeakSet(), targetMode = new WeakMap();
    let part, draftSeries = e;
    if (one) {
      const steps = e.rotation || [];
      const cast = steps.length ? steps[Math.floor((occurrence-e.at)/(e.every || 1)) % steps.length] : e;
      part = clone(e.overrides?.[occurrence] || {
        name:cast.name || e.name,enabled:true,source:e.source,monsterId:cast.monsterId,
        skillId:cast.skillId,effects:cast.effects || [],level:cast.level,great:cast.great,
        cooldown:cast.cooldown,target:cast.target,replace:e.replace,fallback:cast.fallback,
      });
      part.source=draftSeries.source;
      e = part;
    }
    const originalPart=one ? JSON.stringify(part) : null;
    const dialog = document.createElement('dialog');
    dialog.className = 'ee-dialog';
    dialog.setAttribute('aria-labelledby','ee-title');
    dialog.innerHTML = '<div class="ee-head"><div><small>ADVANCED</small><h2 id="ee-title"></h2></div><button type="button" aria-label="Закрыть" class="ee-close">'+icon('x')+'</button></div>'+
      '<form novalidate><div class="ee-body"></div><div class="ee-bottom">'+
      '<p class="ee-preview"></p><p class="ee-alert" role="alert" hidden></p>'+
      '<div class="ee-actions"><div class="ee-secondary"></div><button type="button" class="ee-cancel">Отмена</button>'+
      '<button class="ee-save" type="submit">Применить</button></div></div></form>';
    const el = s => dialog.querySelector(s);
    const form = el('form'), body = el('.ee-body'), preview = el('.ee-preview'), error = el('.ee-alert');
    const actions = [], details = new Set();
    function hookup(fn) { actions.push(fn); return actions.length-1; }
    function button(content,fn,title='',cls='',disabled=false) {
      return '<button type="button" class="'+cls+'" data-ee-click="'+hookup(fn)+'"'+
        (title ? ' title="'+esc(title)+'" aria-label="'+esc(title)+'"' : '')+(disabled?' disabled':'')+'>'+content+'</button>';
    }
    function field(title,control,wide='') {
      return '<label class="ee-field '+wide+'"><span>'+esc(title)+'</span>'+control+'</label>';
    }
    function section(key,title,html,open=false) {
      return '<details data-ee-details="'+key+'"'+(open || details.has(key) ? ' open':'')+'><summary>'+title+'</summary>'+html+'</details>';
    }
    function line(html,cls='') { return '<div class="ee-grid '+cls+'">'+html+'</div>'; }
    function select(title,obj,key,choices,then,cls='') {
      const index = hookup(input => {
        obj[key] = input.value;
        then?.(input.value);
        render();
      });
      const entries = Array.isArray(choices) ? choices : Object.entries(choices);
      if (obj[key] != null && obj[key] !== '' && !entries.some(([v]) => String(v) === String(obj[key]))) {
        entries.unshift([obj[key],'Нужно выбрать заново']);
      }
      return field(title,'<select data-ee="'+key+'" data-ee-change="'+index+'">'+
        entries.map(([v,name]) => '<option value="'+esc(v)+'"'+(String(v)===String(obj[key] ?? '')?' selected':'')+'>'+esc(name)+'</option>').join('')+
        '</select>',cls);
    }
    function num(title,obj,key,min=-1000000,max=1000000,step='any',optional=false) {
      const index = hookup(input => {
        if (input.value === '') delete obj[key];
        else obj[key] = Number(input.value);
        updatePreview();
      });
      return field(title,'<input type="number" data-ee="'+key+'" data-ee-input="'+index+'" min="'+min+'" max="'+max+
        '" step="'+step+'" value="'+esc(obj[key])+'"'+(optional?' placeholder="Авто"':' required')+'>');
    }
    function text(title,obj,key,placeholder,max=90,cls='') {
      const index = hookup(input => { obj[key] = input.value; updatePreview(); });
      return field(title,'<input type="text" data-ee="'+key+'" data-ee-input="'+index+'" maxlength="'+max+
        '" placeholder="'+esc(placeholder)+'" value="'+esc(obj[key])+'">',cls);
    }
    function check(title,obj,key,then) {
      const index = hookup(input => {
        obj[key] = input.checked;
        then?.(input.checked);
        render();
      });
      return '<label class="ee-check"><input type="checkbox" data-ee="'+key+'" data-ee-change="'+index+'"'+
        (obj[key]?' checked':'')+'>'+esc(title)+'</label>';
    }
    const people = () => units.map(u => [u.uid,position(u)]);
    const parents = () => [
      ['','Выбери событие'],
      ...units.filter(u => first(u)).map(u => ['first:'+u.uid,'Первый ход · '+position(u)]),
      ...scenario.events.filter(x => x.id !== draftSeries.id).map(x => [x.id,(x.name || opNames[x.effects?.[0]?.op] || 'Событие')+' · '+whenText(x)]),
    ];
    function targetField(fx) {
      const explicit = Array.isArray(fx.target);
      const many = explicit && (fx.target.length > 1 || multi.has(fx));
      const key = explicit ? many ? 'many' : fx.target[0] || '' : fx.target;
      const options = [['','Выбери цель'],...Object.entries(groups),...people(),['many','Несколько целей…']];
      let html = select('Цель',{target:key},'target',options,v => {
        fx.ownTarget = true;
        multi.delete(fx);
        if (v === 'many') {
          multi.add(fx);
          fx.target = explicit ? fx.target : [];
        } else fx.target = Object.hasOwn(groups,v) ? v : v ? [v] : [];
      });
      if (many) {
        html += '<div class="ee-many ee-wide">'+units.map(u => check(position(u),{active:fx.target.includes(u.uid)},'active',enabled => {
          fx.target = fx.target.filter(k => k !== u.uid && byId(k));
          if (enabled) fx.target.push(u.uid);
        })).join('')+'</div>';
      }
      return html;
    }
    function statusField(obj,optional=false) {
      const custom = targetMode.has(obj) || (obj.status && !Object.hasOwn(statuses,obj.status));
      return select('Статус',{status:custom?'custom':obj.status},'status',[
        ...(optional?[['','Любой']]:[]),...Object.entries(statuses),['custom','Другой…'],
      ],v => {
        obj.status = v === 'custom' ? '' : v;
        if (v === 'custom') targetMode.set(obj,true);
        else targetMode.delete(obj);
      }) + (custom ? text('Название',obj,'status','Например, метка',32) : '');
    }
    function conditionFields() {
      const c = e.condition ??= {};
      const maybe = [['','Любой'],...people()];
      return select('Триггер',e,'trigger',triggers)+
        section('conditions','Ограничить срабатывание',line(
          select('Кто вызвал',c,'source',[...maybe])+select('Кто затронут',c,'target',[...maybe])+
          select('Сторона цели',c,'side',[['','Любая'],[0,'Моя команда'],[1,'Соперник']],v => {
            if (v === '') delete c.side; else c.side = Number(v);
          })+statusField(c,true)+
          num('HP до, %',c,'hpBelow',0,100,'any',true)+num('Ручных стаков от',c,'stacks',0,100000,1,true)));
    }
    function resetMode() {
      delete e.parent;
      delete e.parentAt;
      delete e.condition;
      delete e.trigger;
      delete e.every;
      delete e.end;
      if (!numbered(e)) delete e.at;
      if (e.when !== 'turn') {
        e.replace = false;
        if (e.rotation) {
          Object.assign(e,e.rotation[active]);
          delete e.rotation;
          active = 0;
        }
      }
      if (linked(e)) e.parent = '';
      if (e.when === 'reaction') e.trigger = 'turnStart';
      if (numbered(e)) {
        e.at = (personal(e) ? turn : tick) || 1;
        e.phase = 'before';
      }
      if (personal(e)) {
        e.source ||= uid;
        e.replace = true;
        e.includeExtra = true;
      }
    }
    function timing() {
      if (one) return '';
      const mode = select('Момент',e,'when',moments,resetMode);
      // Keep the original binding until the user chooses the new skill.
      // Stripping its ID alone would turn a foreign ability into manual effects.
      const source = select('Источник',{source:e.source},'source',[...(personal(e)?[['','Выбери участника']]:[['','Внешнее воздействие']]),...people()],value=>{
        if (value!==e.source) openingDrafts.delete(e.rotation?.[0] || e);
        e.source=value;
      });
      let html = line(source+mode);
      if (numbered(e)) html += line(
        num(personal(e)?'Личный ход №':'Тик №',e,'at',1,100000,1)+
        (personal(e) ? select('Как применить',{kind:e.replace?'cast':'add'},'kind',
          {cast:'Заменить действие',add:'Добавить эффект'},setKind) :
         select('Фаза',e,'phase',phases))
      );
      if (linked(e)) html += line(select('Связь',e,'parent',parents())+
        num('Только применение №',e,'parentAt',1,100000,1,true));
      if (e.when === 'reaction') html += conditionFields();
      if (linked(e) || e.when === 'reaction') {
        html += section('repeat','Частота срабатывания',line(
          num('Каждое N-е',e,'every',1,100000,1,true)+
          num('До совпадения №',e,'end',1,100000,1,true))+
          '<small>Считаются совпадения с условием. При N = 2 сработают второе, четвёртое и так далее.</small>');
      }
      if (numbered(e)) {
        const frequency = e.rotation ? '' : select('Повтор',{repeat:e.every?'repeat':'once'},'repeat',
          {once:'Один раз',repeat:'Каждый N-й'},v => {
            if (v === 'once') { delete e.every; delete e.end; }
            else e.every = 1;
          });
        const period = e.every || e.rotation ? num(personal(e)?'Шаг, ходов':'Шаг, тиков',e,'every',1,100000,1) +
          num(personal(e)?'До хода включительно':'До тика включительно',e,'end',e.at || 1,100000,1,true) : '';
        const extra = personal(e) ? check('Учитывать допходы',e,'includeExtra') : '';
        const actions = [
          button('Перенести выше',()=>{ place--; render(); },'Раньше в одной фазе','',place<=0),
          button('Ниже',()=>{ place++; render(); },'Позже в одной фазе','',place>=scenario.events.length-Number(!!original)),
        ].join('');
        html += section('repeat','Повторения и порядок'+(e.every?' · шаг '+esc(e.every):''),line(frequency+period+extra)+
          '<div class="ee-line">Место '+(place+1)+' · при совпадении фаз '+actions+'</div>');
      }
      return html;
    }
    function moveRow(list, i, delta) {
      const next = i + delta;
      [list[i],list[next]] = [list[next],list[i]];
      render();
    }
    function formField(fx) {
      const input = text('Форма или ID',fx,'monsterId','Имя или ID',60);
      const k = hookup(node => {
        const match = catalog.byId.get(Number(node.value));
        if (match) {
          fx.monsterId = match.id;
          fx.value = match.speed;
        }
        render();
      });
      const results = catalog.search(String(fx.monsterId || '')).slice(0,8);
      return input.replace('<input','<input data-ee-change="'+k+'"')+
        select('Выбрать форму',{form:catalog.byId.has(fx.monsterId)?fx.monsterId:''},'form',[['','Найти по имени…'],...results.map(m=>[m.id,m.title])],v=>{
          const m = catalog.byId.get(+v);
          if (m) { fx.monsterId = m.id; fx.value = m.speed; }
        }) + num('Новая база SPD',fx,'value',1,300,1)+
        '<div class="ee-line ee-wide">'+check('Оставить ATB',fx,'keepBars')+check('Бафы',fx,'keepBuffs')+
        check('Стаки',fx,'keepStacks')+'</div>';
    }
    function cooldownField(fx) {
      const target = byId(Array.isArray(fx.target) ? fx.target[0] : e.source);
      const choices = skills.list(target?.monsterId);
      return (choices.length ? select('Из каталога',{id:choices.some(s=>s.skillId === fx.skillId)?fx.skillId:''},'id',
        [['','Указать ID'],...choices.map(s=>[s.skillId,skills.skillName(s)])],v=>{
          if (v) fx.skillId = Number(v); else delete fx.skillId;
        }) : '')+num('ID навыка',fx,'skillId',1,1000000000,1);
    }
    function effectRow(cast,i) {
      const fx = cast.effects[i], op = fx.op;
      const pick = hookup(input => {
        cast.effects[i] = {...effect(input.value,fx.target),custom:true};
        render();
      });
      const chooseOp = field('Эффект '+(i+1),'<select data-ee="op" data-ee-change="'+pick+'">'+
        Object.entries(ops).map(([name,group])=>'<optgroup label="'+name+'">'+
          Object.entries(group).map(([key,title])=>'<option value="'+key+'"'+(key===op?' selected':'')+'>'+title+'</option>').join('')+'</optgroup>').join('')+'</select>');
      let fields = chooseOp + (op !== 'note' ? targetField(fx) : '');
      if (named.has(op)) fields += statusField(fx);
      if (op === 'apply' && !['up','down'].includes(fx.status)) fields += check('Отрицательный эффект',fx,'debuff');
      if (op === 'form') fields += formField(fx);
      if (op === 'passive') fields += select('Состояние',fx,'value',[[1,'Вкл.'],[0,'Выкл.']],v=>{fx.value=Number(v);});
      if (op.startsWith('cd')) fields += cooldownField(fx);
      if (op !== 'form' && unitsOf[op]) {
        const signed = ['add','base','flat','stack','percent','perStack','cdAdd'].includes(op);
        const integer = ['skip','refresh','stack','cdSet','cdAdd','extend','shorten'].includes(op);
        const low = signed ? -100000 : (['maxHp','skip'].includes(op) ? 1 : 0);
        fields += num((signed?'Изменение':'Значение')+', '+unitsOf[op],fx,'value',low,op==='skip'?100:10000000,integer?1:'any');
      }
      if (op === 'add') fields += check('Со следующего тика',fx,'defer');
      if (op === 'percent') fields += '<small class="ee-wide">Процент берётся от боевой SPD до бафа и замедления. При 200 SPD прибавка 20% даёт +40 SPD.</small>';
      if (op === 'fill' && draftSeries.when==='tick') fields += '<small class="ee-wide">В фазе «До прироста» к заполненной шкале добавится прирост тика. Для заполнения после прироста выбери «До выбора ходящего».</small>';
      if (op === 'loss') fields += num('Число ударов',fx,'hits',1,100,1)+
        num('Nemesis, п. п. за удар',fx,'nemesis',0,10000,'any',true)+
        '<small class="ee-wide">Пусто — расчёт по комплектам цели. Ноль отменяет реакцию только на этот урон. Укажи потерю HP после щита.</small>';
      if (timed.has(op)) {
        fields += select('Срок',fx,'duration',durations);
        if (['tick','turn'].includes(fx.duration)) fields += num('Длительность',fx,'count',1,100000,1);
        if (fx.duration === 'event') fields += select('До применения',fx,'until',parents());
      }
      if (op !== 'note') fields += select('Исход',fx,'outcome',outcomes);
      else fields += text('Текст',e,'name','Что отметить на ленте?',180);
      const order = cast.effects.length > 1 ?
        button(icon('up'),()=>moveRow(cast.effects,i,-1),'Эффект выше','',i===0)+
        button(icon('down'),()=>moveRow(cast.effects,i,1),'Эффект ниже','',i===cast.effects.length-1) : '';
      const tools = order+button(icon('x'),()=>{cast.effects.splice(i,1);render();},'Удалить эффект');
      return '<div class="ee-effect" data-effect-index="'+i+'">'+line(fields)+'<div class="ee-tools">'+tools+'</div></div>';
    }
    function rotate(on) {
      if (on) {
        const firstStep = {...e};
        if (openingDrafts.has(e)) openingDrafts.set(firstStep,openingDrafts.get(e));
        openingDrafts.delete(e);
        for (const k of ['id','source','when','at','phase','every','end','enabled','includeExtra','replace','except','overrides']) delete firstStep[k];
        e.rotation = [firstStep,{ name:'',effects:[] }];
        manual(e);
        e.every = 1;
        e.name = 'Ротация';
      } else {
        const step = e.rotation[active];
        if (openingDrafts.has(step)) openingDrafts.set(e,openingDrafts.get(step));
        delete e.rotation;
        Object.assign(e,step);
        delete e.every;
        delete e.end;
      }
      active = 0;
      render();
    }
    function stepSelector() {
      if (one || !personal(e)) return '';
      const mode = button('Одно действие',()=>rotate(false),'',!e.rotation?'chosen':'',!e.rotation)+
        button('Ротация',()=>rotate(true),'',e.rotation?'chosen':'',!!e.rotation);
      let html = '<div class="ee-tabs">'+mode+'</div>';
      if (!e.rotation) return html;
      const steps = e.rotation;
      html += '<div class="ee-line">'+steps.map((s,i)=>button(
        (i+1)+' · '+esc(s.name || opNames[s.effects[0]?.op] || 'Без эффекта'),
        ()=>{ active=i;render(); },'',active===i?'chosen':'')).join('')+
        button(icon('plus')+'Шаг',()=>{active=steps.push({name:'',effects:[]})-1;render();},'Добавить шаг')+'</div>';
      html += '<div class="ee-line">'+
        button('← Раньше',()=>moveRow(steps,active--,-1),'Сдвинуть шаг влево','',active===0)+
        button('Позже →',()=>moveRow(steps,active++,1),'Сдвинуть шаг вправо','',active===steps.length-1)+
        button('Убрать шаг',()=>{steps.splice(active,1);active=Math.min(active,steps.length-1);render();},'Удалить шаг','',steps.length<2)+
        '<small>Цикл с хода №'+esc(e.at)+' до конца серии</small></div>';
      return html;
    }
    function current() { return e.rotation?.[active] || e; }
    function chooseSkill(cast,skill,target) {
      // An empty tick is opened on the recipient, a personal turn on the caster.
      openingDrafts.delete(cast);
      useSkill(cast,skill,units,byId(e.source),target ?? cast.target ?? (turn ? undefined : uid));
      render();
    }
    function skillPanel(cast, backup) {
      const owner = byId(e.source);
      const available = skills.list(owner?.monsterId);
      const selectedSkill = owner && owner.monsterId===cast.monsterId && skills.get(cast.monsterId,cast.skillId);
      const inherited = !backup && !one && !e.rotation && personal(e) && e.at === 1 && first(owner);
      let html = '<div class="ee-line ee-presets">'+
        (inherited ? button('Как в обычном',()=>{e.replace=true;loadOpening(cast,inherited);render();},'Взять текущий первый навык') : '')+
        button('Вручную',()=>{
          openingDrafts.delete(cast);
          manual(cast);
          cast.effects = [effect('add',uid ? [uid] : [])];
          render();
        },'',!selectedSkill && cast.effects.length ? 'chosen':'')+
        available.map(s => button((s.effects.slowTurns || s.effects.boost?.value < 0 ? icon('down') :
          '<img width="23" height="23" alt="" src="skill-icons/'+s.skillId+'.png">')+
          esc(skills.skillName(s)),()=>chooseSkill(cast,s),skills.skillName(s),selectedSkill === s?'chosen':'')).join('')+
        button('Без эффекта',()=>{manual(cast);cast.name='Без эффекта';render();},'Обычная атака без влияния на очередь',!cast.effects.length?'chosen':'')+
        (!backup && !one && !e.rotation ? button('Заметка',()=>{
          manual(cast);
          delete e.fallback;
          e.replace=false;
          cast.effects=[effect('note',[])];
          render();
          el('.ee-effect input[data-ee=name]').focus();
        },'Создать заметку без влияния на расчёт',cast.effects[0]?.op==='note'?'chosen':''):'')+
        '</div>';
      if (!owner || !available.length) html += '<small>'+(owner ? 'Для этой формы нет автоматического навыка. Эффекты можно ввести вручную.' :
        'Для навыка выбери конкретного участника в поле «Источник».')+'</small>';
      if (!selectedSkill) {
        if (cast.skillId) html += '<div class="ee-caution">Этот навык недоступен новому источнику. Выбери другой навык или настрой действие вручную.</div>';
        return html;
      }
      let extra = '';
      const kind = Object.values(selectedSkill.effects).find(x => x.target === 'enemy' || x.target === 'ally')?.target;
      if (kind) {
        const inferred = cast.effects.find(f=>Array.isArray(f.target))?.target[0];
        const possible = units.filter(u=>u.side===(kind === 'enemy'?1-owner.side:owner.side)).map(u=>[u.uid,position(u)]);
        extra += select('Цель навыка',{recipient:cast.target || inferred || ''},'recipient',
          [['','Выбери цель'],...possible],value=>{
            adjustPreset(cast,'target',value);
          });
      }
      if (selectedSkill.boostLevels) {
        extra += select('Залив 2A с прокачкой',{level:cast.level},'level',selectedSkill.boostLevels.map((v,i)=>[i,'+'+String(v).replace('.',',')+'% ATB']),v=>{
          adjustPreset(cast,'level',Number(v));
        });
      }
      if (selectedSkill.effects.hammer) {
        extra += select('Результат',{great:cast.great},'great',[[false,'Обычный'],[true,'GREAT']],v=>{
          adjustPreset(cast,'great',v==='true');
        });
      }
      const issues = skills.coverage(owner?.monsterId,cast.skillId);
      html += (extra ? line(extra) : '')+
        '<div class="ee-line">'+button(icon('reset')+'Вернуть из каталога',()=>chooseSkill(cast,selectedSkill,cast.target),'Сбросить ручные правки навыка','ee-link')+
        '<small>ID '+esc(cast.monsterId)+' / '+esc(cast.skillId)+'</small></div>';
      if (issues.length) html += '<div class="ee-caution">Вручную · '+issues.map(esc).join(' ')+'</div>';
      return html;
    }
    function renderCast(cast, backup=false) {
      const key = (backup?'fallback':'cast')+active;
      const useReady = personal(draftSeries) && !backup && !one && !e.rotation;
      const cooldown = cast.skillId != null && e.source;
      const addEffect = op => {
        cast.effects.push({...effect(op,uid ? [uid] : []),custom:true});
        render();
        const container = backup ? el('.ee-fallback') : body;
        const rows = container.querySelectorAll(backup ? '.ee-effect' : '.ee-cast > .ee-effect');
        rows[rows.length-1]?.scrollIntoView({block:'nearest'});
      };
      return '<div class="'+(backup?'ee-fallback':'ee-cast')+'">'+
        skillPanel(cast,backup) + (e.rotation || backup ? text('Имя действия',cast,'name','По навыку или эффекту'):'')+
        cast.effects.map((fx,i)=>effectRow(cast,i)).join('')+
        '<div class="ee-line ee-add">'+button(icon('plus')+'Эффект',()=>addEffect('add'))+
        button('SPD ↑',()=>addEffect('up'))+button('SPD ↓',()=>addEffect('down'))+
        button('Допход',()=>addEffect('extra'))+button('Удар и HP',()=>addEffect('loss'))+'</div>'+
        (cooldown ? section(key+'cd','Готовность и откат'+(cast.cooldown!=null?' · '+esc(cast.cooldown)+' х.':''),
          line(num('Откат, личных ходов',cast,'cooldown',0,10000,1,true))+
          '<small>Пусто — без проверки отката. Каталог использует SWARFARM с полной прокачкой, для 2A — базовый откат. Если он отличается, укажи свой.</small>'+
          (useReady ? '<div class="ee-line">'+button('Каждый ход по готовности',()=>{
            e.every = 1; e.replace = true; details.add('repeat'); render();
          }) + '</div>' : '')+
          (!backup ? check('Запасное действие на откате',{hasFallback:!!cast.fallback},'hasFallback',on=>{
            if (on) cast.fallback = {name:'Запасное действие',effects:[]};
            else delete cast.fallback;
          })+(cast.fallback ? renderCast(cast.fallback,true):''):'')
        ):'')+
        '</div>';
    }
    function updatePreview() {
      const cast = current();
      const when = one ? label+(applied ? ' · тик '+applied.tick : '') : whenText(e);
      const deferred = cast.effects.some(f=>f.op==='add' && f.defer);
      const start = personal(draftSeries) || (draftSeries.when === 'tick' && draftSeries.phase === 'end');
      const trigger = draftSeries.when === 'reaction' || linked(draftSeries);
      let forecast = start ? 'Ближайший следующий выбор' : trigger ? 'Ближайший выбор после срабатывания' :
        draftSeries.when === 'start' ? 'Выбор с тика 1' : 'Выбор на тике '+e.at;
      if (deferred && cast.effects.every(f=>f.defer)) forecast = 'ATB повлияет на выбор со следующего тика';
      if (cast.effects.every(f=>f.op==='note')) forecast = 'Без влияния на очередь';
      if (personal(draftSeries)) forecast = (draftSeries.replace ? 'Замена действия' : 'Добавочно')+' · '+forecast;
      preview.textContent = when+' · '+forecast+'. '+cast.effects.map(f=>describe(f,units)).join(' · ');
    }
    function render() {
      const top = body.scrollTop;
      for (const d of body.querySelectorAll('details')) {
        if (d.open) details.add(d.dataset.eeDetails);
        else details.delete(d.dataset.eeDetails);
      }
      error.hidden = true;
      actions.length = 0;
      el('#ee-title').textContent = (original?'Изменить событие':options.copy?'Копия события':'Новое событие');
      const scope = specific ? '<div class="ee-tabs">'+button(label,()=>{
        one=true;e=part;active=0;render();
      },'',one?'chosen':'')+button('Вся серия',()=>{
        one=false;e=draftSeries;active=0;render();
      },'',!one?'chosen':'')+'</div>' : '';
      const type = one ? '' : select('Происхождение',e,'origin',
        {manual:'Вручную',skill:'Навык',rune:'Руна',passive:'Пассивка',external:'Внешнее'});
      const wholeSeries = original && !one && series(original);
      const revert = original && !one && personal(original) && (original.replace ?? !!original.rotation) &&
        original.at===1 && !original.except?.includes(1);
      body.innerHTML = scope+timing()+stepSelector()+renderCast(current())+
        section('details','Название и источник',line(text('Название',e,'name','По действию',180)+type)+
          check('Событие включено',e,'enabled'))+
        (revert ? '<small>«Вернуть связь» восстановит первый навык из состава.'+
          (wholeSeries?' Остальные применения сохранятся.':'')+'</small>':'');
      el('.ee-secondary').innerHTML = original ? (one ?
        button('Вернуть из серии',()=>save('restore'))+button('Пропустить',()=>save('omit')) :
        (revert ? button('Вернуть связь',()=>save(wholeSeries?'relink':'delete')) : '')+
        (wholeSeries || !revert ? button(wholeSeries?'Удалить серию':'Удалить',()=>save('delete'),'','ee-danger') : '')+
        button(icon('copy'),()=>{ dialog.close();open({...options,copy:true}); },'Создать копию')+
        button(e.enabled===false?'Включить':'Отключить',()=>{e.enabled=e.enabled===false;save('toggle');})
      ) : '';
      updatePreview();
      body.scrollTop = top;
    }
    function checkCast(cast) {
      if (cast.skillId && (cast.monsterId!==byId(e.source)?.monsterId || !skills.get(cast.monsterId,cast.skillId))) return 'Нужно заново выбрать навык для этой формы.';
      if (cast.cooldown && !cast.skillId) return 'Для отката выбери навык.';
      if (cast.fallback) {
        const problem = checkCast(cast.fallback);
        if (problem) return 'Запасное действие. '+problem;
      }
      for (const fx of cast.effects || []) {
        if (!Object.hasOwn(opNames,fx.op)) return 'Выбери эффект.';
        if (fx.op === 'note') {
          if (!e.name?.trim()) return 'Напиши текст заметки.';
          continue;
        }
        if (needsSource(fx) && !byId(e.source)) return 'Выбери источник или укажи конкретную цель.';
        if (Array.isArray(fx.target) ? !fx.target.length || fx.target.some(id=>!byId(id)) :
          !Object.hasOwn(groups,fx.target)) return 'Нужна цель. Выбери получателя заново.';
        if (fx.duration === 'event' && !parents().some(([id])=>id && fx.until===id)) return 'Выбери событие окончания эффекта.';
        if (named.has(fx.op) && !fx.status?.trim()) return 'Укажи название статуса.';
        if (fx.op === 'form' && !catalog.byId.has(fx.monsterId)) return 'Выбери форму из списка.';
        if (fx.op.startsWith('cd') && !Number.isInteger(fx.skillId)) return 'Укажи ID навыка для изменения отката.';
        if (unitsOf[fx.op] && !Number.isFinite(fx.value)) return 'Введи числовое значение эффекта.';
        if (timed.has(fx.op) && ['tick','turn'].includes(fx.duration) && !(fx.count>0)) return 'Проверь длительность эффекта.';
      }
      return '';
    }
    function warn(message) {
      error.textContent = message;
      error.hidden = false;
    }
    function save(action) {
      const events = scenario.events.filter(row => row !== original);
      let result = draftSeries;
      if (action === 'edit') {
        if (one && JSON.stringify(part)===originalPart) {
          dialog.close();
          return;
        }
        const invalid = form.querySelector(':invalid');
        if (invalid) {
          for (let p = invalid.parentElement; p; p=p.parentElement) if (p.matches('details')) p.open = true;
          invalid.reportValidity();
          return;
        }
        if ((e.source || personal(e)) && !byId(e.source)) return warn('Нет источника. Выбери участника.');
        if (linked(e) && !parents().some(([id]) => id && e.parent === id)) return warn('Укажи родительское событие.');
        if (e.when==='reaction' && !e.trigger) return warn('Выбери тип реакции.');
        for (const [i,cast] of (e.rotation || [e]).entries()) {
          const message = checkCast(cast);
          if (message) {
            if (e.rotation && active !== i) {active=i;render();}
            return warn((e.rotation ? 'Шаг '+(i+1)+'. ' : '')+message);
          }
        }
        if (!one && !e.rotation && e.effects?.length && e.effects.every(f=>f.op==='note')) {
          e.replace = false;
          for (const key of bindingFields) delete e[key];
        }
        if (!e.name?.trim()) e.name = opNames[e.effects?.[0]?.op] || 'Действие';
        if (e.condition) {
          for (const k of Object.keys(e.condition)) if (e.condition[k] === '') delete e.condition[k];
        }
        if (one) {
          const values = {skillId:null,monsterId:null,cooldown:null,fallback:null,...e};
          // Timing, owner and replacement mode belong to the series.
          delete values.source;
          delete values.replace;
          if (!values.skillId) values.skillId = values.monsterId = values.cooldown = null;
          result = changeSeries(original,values,occurrence,'edit');
        }
      }
      if (action === 'omit' || action === 'restore') result = changeSeries(original,null,occurrence,action);
      if (action === 'relink') result = changeSeries(original,null,1,'omit');
      if (action !== 'delete') events.splice(place,0,result);
      const message = SwScenario.validate(events);
      if (message) return warn(message);
      onSave(events);
      dialog.close();
    }
    dialog.addEventListener('click',ev=>{
      const btn=ev.target.closest('button[data-ee-click]');
      if (btn) actions[Number(btn.dataset.eeClick)]();
    });
    body.addEventListener('input',ev=>{
      const n = ev.target.dataset.eeInput;
      if (n != null) actions[Number(n)](ev.target);
    });
    body.addEventListener('change',ev=>{
      const n = ev.target.dataset.eeChange;
      if (n != null) actions[Number(n)](ev.target);
    });
    dialog.addEventListener('keydown',ev=>ev.stopPropagation());
    form.addEventListener('submit',ev=>{ev.preventDefault();save('edit');});
    el('.ee-cancel').onclick = el('.ee-close').onclick = () => dialog.close();
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    render();
    document.body.append(dialog);
    dialog.showModal();
    const valueField = body.querySelector('[data-ee=value]');
    if (!original && !turn && valueField && window.innerWidth>720) {
      valueField.focus({preventScroll:true});
      valueField.select();
    }
  }
  return { open,changeSeries,effect,useSkill,opNames,whenText,describe };
})();
if (typeof module !== 'undefined') module.exports = SwEventEditor;
