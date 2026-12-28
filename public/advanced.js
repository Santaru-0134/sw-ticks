// Optional view. Only the battle and explicit assignments belong to history.
// All columns, explanations and generated reactions come from the scenario run.
const SwAdvanced = (() => {
  'use strict';
  const num = n => Number(Number(n).toFixed(7)).toString().replace('.',',');
  const pct = bar => num(bar / 1000) + '%';
  const delta = bar => (bar > 0 ? '+' : '') + num(bar / 1000) + ' п. п.';
  const signed = n => (n > 0 ? '+' : '') + num(n);
  const statusText = {applied:'Применено',disabled:'Отключено',unmet:'Условие не выполнено',
    skipped:'Пропущено',future:'За горизонтом',invalid:'Нужна настройка'};
  const titles = {up:'SPD ↑',down:'SPD ↓',attack:'Атака',defense:'Защита',shield:'Щит',will:'Will',
    immunity:'Иммунитет',runeShield:'Щит рун',skillShield:'Щит навыка',crit:'Крит. шанс',speed:'Замена SPD',block:'Блокировка',
    antiCrit:'Защита от крита',invincible:'Неуязвимость',recovery:'Восстановление',vampire:'Вампиризм',
    percent:'От боевой SPD, %',flat:'К боевой SPD',base:'К базе',cap:'Предел SPD',multiply:'Множитель SPD',perStack:'SPD за ручной стак'};
  const symbols = {attack:'sword',defense:'shield',immunity:'check',runeShield:'shield',
    skillShield:'shield',down:'spd-down',crit:'sword',invincible:'shield',recovery:'plus'};
  const clockNames = {start:'Старт боя',tick:'Тик',turn:'Личный ход',reaction:'Реакция',before:'До события',after:'После события'};
  const zooms = [
    {label:'Компактно',w:82,h:44}, {label:'Шкалы',w:110,h:55}, {label:'Подробно',w:143,h:76}
  ];
  const clamp = (n,low,high) => Math.max(low,Math.min(n,high));
  const teamName = side => side ? 'Соперник' : 'Моя команда';
  function mount(root, api) {
    const {escape:esc, icon, emblem, notify} = api;
    const find = s => root.querySelector(s);
    let battle, sc, run, view, draft, columns, selected, chosen, changed, previous, fingerprint;
    let generation = 0, rendered = '', saveTimer, failed = false;
    const name = i => esc(run?.units[i]?.name || 'Внешний эффект');
    const who = i => run.units[i] ? `<span class="av-name side-${run.units[i].side}">${name(i)} <small>${run.units[i].side?'В':'С'}${run.units[i].slot+1}</small></span>` : name(i);
    const unitIndex = uid => run.units.findIndex(u => u.uid === uid);
    const quantity=(n,one,few,many)=>n+' '+(n%100>=11&&n%100<=14?many:n%10===1?one:n%10>=2&&n%10<=4?few:many);
    const button = (cmd,label,title='',attrs='') => `<button type="button" data-av="${cmd}" ${title ? `title="${esc(title)}" aria-label="${esc(title)}"` : ''} ${attrs}>${label}</button>`;

    root.innerHTML = `<div class="av-toolbar">
      ${button('teams',icon('team')+'Состав '+icon('chevron'))}
      <div class="av-leads"></div>
      <div class="av-spacer"></div>
      <div class="av-horizon"><label for="av-limit">Ходов</label>${button('limit20','20')}${button('limit40','40')}
        <input id="av-limit" type="number" min="1" max="100" step="1" title="От 1 до 100 ходов" required></div>
      ${button('events',icon('sliders')+'События <span></span>')}
      ${button('log',icon('book')+'Журнал')}
    </div>
    <div class="av-rosters"></div>
    <div class="av-notice" role="status" hidden></div>
    <div class="av-empty" hidden><h2>Собери команду для расчёта</h2><p>Для начала достаточно одного монстра.</p>
      ${button('add',icon('plus')+'Добавить монстра','','data-side="0" class="av-main"')}</div>
    <section class="av-time">
      <div class="av-timeline-tools">
        <h2>Лента <small></small></h2>
        <form class="av-jump"><select aria-label="Куда перейти"><option value="turn">Ход</option><option value="tick">Тик</option></select>
          <input required type="number" min="0" aria-label="Номер хода или тика" value="1"><button title="Перейти" aria-label="Перейти">${icon('right')}</button></form>
        ${button('personal',icon('play')+'Личный ход','Следующий ход выбранного монстра')}
        ${button('nextEvent',icon('chain')+'Событие','Следующее событие на ленте')}
        <div class="av-spacer"></div>
        <label class="av-empty-ticks"><input type="checkbox">Скрыть пустые</label>
        <div class="av-zoom" role="group" aria-label="Детализация ленты">${zooms.map(({label},i)=>button('zoom',label,'',`data-index="${i}"`)).join('')}</div>
      </div>
      <div class="av-scroll" role="region" aria-label="Тики и шкалы участников">
        <div class="av-canvas"></div>
      </div>
      <div class="av-legend"><span>▶ Ход</span><span>◇ Готов</span><span>＝ Приоритет</span><span>↻ Допход</span><span>◆ Событие</span><span class="av-change"></span></div>
    </section>
    <section class="av-panel"></section>`;
    const scroll = find('.av-scroll'), canvas = find('.av-canvas'), panel = find('.av-panel');
    const limit = find('#av-limit'), message = find('.av-notice');
    const broken = () => !run || failed;
    function rememberView() {
      if (!view || root.hidden || battle?.draftId !== draft) return;
      view.left = scroll.scrollLeft;
      view.top = scroll.scrollTop;
      api.view(view);
    }
    function pause() {
      rememberView();
      generation++;
      clearTimeout(saveTimer);
    }
    function unitFields(dialog,unit) {
      const current = sc.units?.[unit.uid] || {};
      const extra = document.createElement('details');
      extra.className = 'av-equipment';
      extra.innerHTML = `<summary>Advanced · Nemesis, HP и стаки</summary>
        <p>Потерю HP задавай в событии. Уровень HP сам по себе урон не рассчитывает.</p>
        <label>Комплектов Nemesis<select data-key="nemesis">${[0,1,2,3].map(n=>`<option ${current.nemesis===n?'selected':''}>${n}</option>`).join('')}</select></label>
        ${[['maxHp','Макс. HP',1,1000000000],['hp','HP на старте',0,1000000000],['stacks','Стартовые стаки',0,10000]].map(([key,title,min,max])=>
          `<label>${title}<input type="number" min="${min}" max="${max}" step="${key==='stacks'?1:'any'}" data-key="${key}" value="${esc(current[key] ?? (key==='stacks'?0:100))}" required></label>`).join('')}
        <small>Один комплект даёт 4 п. п. ATB за 7% потерянного HP. Для неоднозначных случаев можно задать точный результат.</small>`;
      dialog.querySelector('.commit-line').before(extra);
      // The base editor listens to delegated input on its own fields.
      extra.addEventListener('input',e=>e.stopPropagation());
      return (uid=unit.uid) => {
        const settings = {};
        for (const field of extra.querySelectorAll('[data-key]')) {
          if (!field.checkValidity()) { extra.open=true; field.reportValidity(); return false; }
          settings[field.dataset.key]=Number(field.value);
        }
        if (settings.hp > settings.maxHp) {
          extra.open=true;
          const hp=extra.querySelector('[data-key=hp]');
          hp.setCustomValidity('HP не может превышать максимум');
          hp.reportValidity(); hp.setCustomValidity(''); return false;
        }
        if (!settings.nemesis && !settings.stacks && settings.maxHp===100 && settings.hp===100) delete sc.units[uid];
        else sc.units[uid]=settings;
        return true;
      };
    }
    function focusUnit(side,slot) {
      const input=find(`[data-plus="${side}-${slot}"]`);
      if (input && !view.folded) input.focus({preventScroll:true});
    }
    function startPanel() {
      const focused=document.activeElement;
      const keep = focused?.dataset?.plus ?? focused?.dataset?.teamField;
      const values = battle.teams.map((team,side)=> {
        const field=(title,key,max)=> `<label>${title}<input data-team-field="${side}-${key}" inputmode="decimal" aria-label="${title} · ${teamName(side)}" value="${num(team[key])}" data-max="${max}">%</label>`;
        return `<div class="av-side side-${side}"><span title="${teamName(side)}">${icon(side?'shield':'team')}</span>${field('Лидер','lead',100)}${field('Тотем','tower',15)}</div>`;
      });
      const html=battle.teams.map((team,side)=>`<section class="side-${side}"><div class="av-roster-title"><b>${teamName(side)} · ${team.units.length}/6</b>
        ${team.units.length<6 ? button('add',icon('plus')+'Добавить','',`data-side="${side}"`):''}</div>
        <div class="av-units">${team.units.map((unit,slot)=>{
          const id=side+'-'+slot, min=unit.swift?Math.ceil(unit.base/4):0;
          const preset=SwTicks.startingRunes(unit);
          const chilling=unit.monsterId===SwTicks.CHILLING && SwPassives.definition(unit);
          const enabled=SwPassives.enabled(unit);
          const passive=chilling ? button('passive',
            `<img src="skill-icons/${chilling.id}.png" width="24" height="24" alt="">Пассивка ${enabled?'вкл.':'выкл.'}`,
            'Пассивка Chilling · '+chilling.summary,
            `class="av-passive" data-unit="${id}" aria-pressed="${enabled}"`) : '';
          const flags=[unit.swift && 'Swift',preset.will&&'Will',preset.shield&&'Shield',
            unit.artifact&&'Арт. +'+unit.artifact+'%',sc.units?.[unit.uid]?.nemesis && 'Nemesis ×'+sc.units[unit.uid].nemesis,
            !chilling && enabled && 'Пассивка'].filter(Boolean).join(' · ');
          return `<div class="av-card">
            ${button('edit',emblem({...unit,side,slot})+`<span><b>${esc(unit.name)}</b><small>Старт <strong data-base="${id}"></strong> SPD</small></span>`,'Руны и эффекты · '+unit.name,`class="av-person" data-unit="${id}"`)}
            <div class="av-step">${button('minus',icon('minus'),'−1 SPD',`data-unit="${id}"`)}
              <input inputmode="numeric" value="${unit.plus}" maxlength="3" data-plus="${id}" data-min="${min}" aria-label="+SPD · ${esc(unit.name)}">
              ${button('plus',icon('plus'),'+1 SPD',`data-unit="${id}"`)}</div>
            ${passive}
            ${flags || !passive ? `<small class="av-flags" title="${esc(flags)}">${esc(flags || 'База '+unit.base)}</small>` : ''}</div>`;
        }).join('') || '<p>Можно считать без этой стороны</p>'}</div></section>`).join('');
      // Keep the live input node during rapid typing.
      const box=find('.av-rosters'), leads=find('.av-leads');
      if (!focused?.matches('[data-plus]') || !keep) box.innerHTML=html;
      if (!focused?.matches('[data-team-field]') || !keep) leads.innerHTML=values.join('');
      box.hidden=!!view.folded;
      find('[data-av=teams]').setAttribute('aria-expanded',!box.hidden);
      find('[data-av=events] span').textContent=sc.events.length;
      if (focused!==limit) limit.value=sc.horizon;
      for(const b of root.querySelectorAll('.av-horizon button')) b.setAttribute('aria-pressed', Number(b.textContent)===sc.horizon);
    }


    function notice(text,actions='') {
      message.hidden=!text;
      message.innerHTML=esc(text)+actions;
    }
    function stop(text) {
      failed=true;
      root.classList.add('av-stale');
      notice(text+(run ? ' На ленте остался предыдущий результат.' : ''),button('retry','Пересчитать'));
    }
    function update(config) {
      const current = ++generation;
      const fresh = config.draftId !== draft;
      battle = config;
      sc = battle.scenario;
      if (fresh) {
        draft=battle.draftId;
        const saved=api.view() || {};
        view={ zoom:1, left:0, top:0, mode:'detail', folded:false, hidden:false, gaps:[], ...saved };
        if (!zooms[view.zoom]) view.zoom=1;
        if (!Array.isArray(view.gaps)) view.gaps=[];
        run=null; changed=null; previous=null; fingerprint=null;
        panel.innerHTML=canvas.innerHTML='';
        rendered='';
      }
      startPanel();
      find('.av-empty-ticks input').checked=!!view.hidden;
      const empty = !battle.teams.some(t=>t.units.length);
      find('.av-empty').hidden=!empty;
      find('.av-time').hidden=empty;
      failed=false;
      notice('');
      root.classList.remove('av-stale');
      const key = JSON.stringify([battle.teams,battle.mode,sc.events,sc.units]);
      const calc=SwScenario.iterate(battle,sc);
      let waiting=false;
      function step() {
        if (generation!==current) return;
        try {
          const until=performance.now()+32;
          let next;
          do { next=calc.next(); } while(!next.done && performance.now()<until);
          if (!next.done) {
            if (!waiting) {
              waiting=true;
              failed=true;
              root.classList.add('av-stale');
              notice('Идёт расчёт. Предыдущий результат устарел.', button('cancel','Остановить'));
            }
            setTimeout(step,0);
            return;
          }
          const result=next.value;
          if (!result || !Array.isArray(result.frames)) throw new Error('Нет результата расчёта');
          if (run && key!==fingerprint) {
            previous=run;
            changed=firstChange(previous,result);
          } else if (run && sc.horizon!==run.horizon) changed=null;
          fingerprint=key;
          run=result;
          run.horizon=sc.horizon;
          root.classList.remove('av-stale');
          failed=false;
          notice(run.error?.message || run.error || '');
          run.units.forEach((unit,i)=>{
            const base=find(`[data-base="${unit.side}-${unit.slot}"]`);
            if(base) base.textContent=num(run.frames[0]?.speeds?.[i] ?? unit.speed);
          });
          layout(!view.selection ? 'nearest' : fresh ? 'restore' : 'track');
        } catch (e) { stop(e.message); }
      }
      step();
    }
    function firstChange(before,after) {
      const a=before.turns,b=after.turns;
      for(let i=0;i<Math.max(a.length,b.length);i++) {
        if (!a[i] || !b[i] || before.units[a[i].actor].uid!==after.units[b[i].actor].uid ||
          a[i].tick!==b[i].tick || !!a[i].skipped!==!!b[i].skipped || !!a[i].extra!==!!b[i].extra) return i;
      }
      return -1;
    }
    function changeSummary() {
      const target=find('.av-change');
      const order=(result,i)=>{
        const f=result.turns[i];
        return f ? `${esc(result.units[f.actor].name)} · т. ${f.tick}${f.skipped?' (пропуск)':f.extra?' ↻':''}` : '—';
      };
      target.innerHTML=changed==null?'':changed===-1?'Порядок ходов сохранился':
        button('change',`Ход ${changed+1} · ${order(previous,changed)} → ${order(run,changed)}`,'Перейти к первому изменению');
    }
    function resolve() {
      const s=view.selection;
      if (!s) return run.turns[0] || run.frames[0];
      if (s.event) {
        const row=run.log.find(r=>r.id===s.event && r.occurrence===s.occurrence &&
          !!r.automatic===s.automatic && r.status==='applied');
        if (row) return run.turns[row.turn-1] || run.frames[row.tick];
        if (sc.events.some(e=>e.id===s.event)) return;
      }
      if (s.owner) return run.turns.find(f=>run.units[f.actor].uid===s.owner && f.personal===s.personal);
      return run.frames[s.tick];
    }
    function marked(frame) {
      return (frame.log || []).some(row=>row.id!=='reset' && !['disabled','unmet'].includes(row.status));
    }
    function layout(strategy) {
      if (!run) return;
      if (!run.units.length || !run.frames.length) {
        selected=null;chosen=-1;columns=[];
        rendered='';
        canvas.innerHTML='';
        find('.av-time').hidden=true;
        drawPanel();return;
      }
      find('.av-time').hidden=false;
      const requested=resolve();
      selected=requested || run.frames.at(-1);
      const idx=unitIndex(view.selection?.uid);
      chosen=idx<0 ? (selected.actor<0?0:selected.actor) : idx;
      if (!view.selection) view.selection=anchor(selected,chosen);
      const extras=new Map();
      for(const f of run.turns) if (f!==run.frames[f.tick]) {
        if(!extras.has(f.tick)) extras.set(f.tick,[]);
        extras.get(f.tick).push(f);
      }
      columns=[];
      let gap=null;
      for(const f of run.frames) {
        if(view.hidden && f.tick && f.actor<0 && !marked(f) && f!==selected &&
          !view.gaps.some(range=>f.tick>=range[0]&&f.tick<=range[1])) {
          if(!gap) {gap={start:f.tick};columns.push(gap);}
          gap.end=f.tick;
          continue;
        }
        gap=null;
        const more=extras.get(f.tick) || [];
        columns.push({frame:f,count:1+more.length,offset:0});
        more.forEach((x,i)=>columns.push({frame:x,count:1+more.length,offset:i+1}));
      }
      const z=zooms[view.zoom];
      root.dataset.zoom=view.zoom;
      const col=columns.findIndex(item=>item.frame===selected);
      const x=col*z.w;
      canvas.style.cssText=`--cw:${z.w}px;--rh:${z.h}px;--length:${columns.length*z.w}px;--rows:${run.units.length}`;
      const base=leftWidth();
      const available=scroll.clientWidth-base;
      let left=Number(view.left)||0;
      if (strategy==='center' || (strategy==='track' && view.wasVisible!==false && (x<left || x+z.w>left+available))) {
        left=x-Math.floor((available-z.w)/2);
      }
      if (strategy==='nearest') left=x<left ? x : x+z.w>left+available ? x+z.w-available : left;
      scroll.scrollLeft=Math.max(0,left);
      scroll.scrollTop=Number(view.top)||0;
      find('.av-time h2 small').textContent=quantity(run.turns.length,'ход','хода','ходов')+' · '+quantity(run.frames.at(-1).tick,'тик','тика','тиков');
      for(const item of root.querySelectorAll('.av-zoom button')) item.setAttribute('aria-pressed', Number(item.dataset.index)===view.zoom);
      const jump=find('.av-jump');
      if(!jump.contains(document.activeElement)) {
        const byTick=selected.actor<0 || view.mode==='all' && !selected.extra;
        jump.querySelector('select').value=byTick?'tick':'turn';
        jump.querySelector('input').value=byTick?selected.tick:selected.turn;
      }
      changeSummary();
      rendered='';
      paint();
      drawPanel();
      if (!requested) panel.insertAdjacentHTML('afterbegin','<p class="av-warn">Выбранный момент пока недоступен. Показан последний тик, привязка сохранена.</p>');
      rememberView();
    }
    const leftWidth=()=>parseFloat(getComputedStyle(canvas).getPropertyValue('--pin'))||184;
    function anchor(f,i) {
      const uid=run.units[i]?.uid;
      return f.actor>=0 && (i===f.actor || f.extra) ? {uid,owner:run.units[f.actor].uid,personal:f.personal,tick:f.tick} : {uid,tick:f.tick};
    }
    function select(f,i,mode='detail',strategy='nearest',keyboard=false,row=null) {
      if(!f || broken())return;
      if (i<0 || !run.units[i]) i=f.actor>=0?f.actor:0;
      const fixed={uid:run.units[i].uid,tick:f.tick};
      if (row?.status==='applied') {
        view.selection={...fixed,event:row.id,occurrence:row.occurrence,automatic:!!row.automatic};
      } else {
        view.selection=mode==='all' && f===run.frames[f.tick] ? fixed : anchor(f,i);
      }
      view.mode=mode;
      view.wasVisible=true;
      layout(strategy);
      if (keyboard) focusCell();
    }
    function focusCell() {
      const cell=find('[data-active]');
      if(!cell)return;
      const r=cell.getBoundingClientRect(), box=scroll.getBoundingClientRect();
      if (r.top<box.top+58) scroll.scrollTop-=box.top+58-r.top;
      if (r.bottom>box.bottom-12) scroll.scrollTop+=r.bottom-box.bottom+12;
      cell.focus({preventScroll:true});
    }
    function suppressed(s,frame,i) {
      return s.icon && (s.status==='up' && !frame.remaining[i] || s.status==='down' && !frame.slowed[i]);
    }
    function statusName(s) {
      const label=Object.hasOwn(titles,s.status) ? titles[s.status] : s.status || s.op;
      return s.op==='block' ? 'Блокировка · '+(s.status==='all'?'все эффекты':label) : label;
    }
    function tags(frame,i) {
      const status=frame.statuses[i].filter(s=>!suppressed(s,frame,i));
      const size=[2,3,4][view.zoom];
      return status.slice(0,size).map(s=>{
        const title=esc(statusName(s)+' · '+lifetime(s));
        const glyph=s.op==='block'?'⊘':s.status==='up'?'<img src="spd-up.png" alt="Ускорение">':
          Object.hasOwn(symbols,s.status)?icon(symbols[s.status]):esc(statusName(s)[0]);
        return `<i title="${title}" class="${s.debuff?'av-bad':''}">${glyph}${s.deadlines?'…':s.count==null?'':esc(s.count)}</i>`;
      }).join('')+(status.length>size?'+'+(status.length-size):'');
    }
    function lifetime(s) {
      if (s.deadlines) return 'До последнего из сроков ('+s.deadlines.map(lifetime).join(', ')+')';
      return s.duration==='turn'?s.count+' х.':s.duration==='tick'?s.count+' тик.':
        s.duration==='event'?'до события':s.duration==='permanent'?'постоянно':'до снятия';
    }
    function cell(f,i,col) {
      const bar=f.bars[i],actor=f.actor===i,active=selected===f && chosen===i;
      const marker=actor ? (f.skipped?'⊘':f.extra?'↻':f.forced?'⇥':'▶') : bar>=SwTicks.FULL?'◇':'';
      const hasEvent=f.log?.some(r=>r.id!=='reset' && r.status==='applied' && (r.source===i || r.targets?.includes(i)));
      const inactive=f.active?.[i]===false;
      const progress=Math.min(100,bar/1000);
      const ticklabel=`Тик ${f.tick}${f.turn?' · ход '+f.turn:''} · ${name(i)} · ${pct(bar)}${actor?' · '+(f.skipped?'пропуск':'ходит'):''}`;
      return `<button type="button" class="av-cell${actor?' actor':''}${inactive?' out':''}${f===selected?' selected':''}" data-col="${col}" data-row="${i}" tabindex="${active?0:-1}" ${active?'data-active aria-current="true"':''}
        aria-label="${ticklabel}" title="${ticklabel}" style="--pct:${progress}%">
        <span class="av-v"><em>${marker}${actor&&f.tie?'=':''}</em>${inactive?'Вне боя':pct(bar)}</span>
        <span class="av-meter"></span>
        <span class="av-icons">${hasEvent?'<b>◆</b>':''}${tags(f,i)}</span>
        ${view.zoom===2?`<span class="av-add">+${pct(f.gains[i])} · ${num(f.speeds[i])} SPD</span>`:''}</button>`;
    }
    // Render only the visible tick range. The header, rows and pinned labels
    // are in one scroll container, with the same column boundaries.
    function paint() {
      if(!columns?.length || !run || root.hidden)return;
      const {w}=zooms[view.zoom], pin=leftWidth();
      const start=Math.max(0,Math.floor(scroll.scrollLeft/w)-3);
      const end=Math.min(columns.length,Math.ceil((scroll.scrollLeft+scroll.clientWidth-pin)/w)+3);
      const key=start+'-'+end;
      if(rendered===key)return;
      rendered=key;
      const focus=document.activeElement?.hasAttribute('data-active');
      const part=columns.slice(start,end);
      const cells=fn=>`<div class="av-slice" style="left:calc(var(--pin) + ${start*w}px)">${part.map((c,k)=>c.frame?fn(c.frame,start+k,c):button('gap',`+${c.end-c.start+1}`,`Раскрыть тики ${c.start}–${c.end}`,`class="av-gap" data-index="${start+k}" tabindex="-1"`)).join('')}</div>`;
      const head=cells((f,col,c)=>{
        const actor=run.units[f.actor];
        const move=actor ? `<span>${emblem(actor)} ${f.extra?'↻ ':''}№ ${f.turn}</span>` : '<span>·</span>';
        return `<button data-col="${col}" data-av="head" class="av-head ${f===selected?'selected':''} ${c.offset?'av-extra':''} ${changed>=0&&changed!=null&&f.turn===changed+1?'av-first':''}" aria-label="Тик ${f.tick}${f.turn?', ход '+f.turn:''}">
          <small>${c.offset?'↳ ':''}Тик ${f.tick}${c.count>1?' · '+(c.offset+1)+'/'+c.count:''}</small>${move}</button>`;
      });
      const lines=run.units.map((unit,i)=>{
        const title=esc(unit.name);
        return `<div class="av-row side-${unit.side} ${i===chosen?'av-chosen':''}">
          <div class="av-pin">${button('edit',emblem(unit),'Руны и эффекты · '+unit.name,`data-unit="${unit.side}-${unit.slot}"`)}
            <button type="button" data-av="row" data-index="${i}" title="${title} · следующий ход"><b>${title}</b><small>${unit.side?'В':'С'}${unit.slot+1} · ${num(selected.speeds[i])} SPD</small></button>
          </div>${cells((f,col)=>cell(f,i,col))}</div>`;
      });
      canvas.innerHTML=`<div class="av-row av-header"><div class="av-pin">Участник <small>SPD · тик ${selected.tick}</small></div>${head}</div>`+lines.join('');
      if(focus)find('[data-active]')?.focus({preventScroll:true});
    }


    function line(label,value,cls='') {
      return `<div class="av-line ${cls}"><span>${label}</span><b>${value}</b></div>`;
    }
    function sourceLink(row,label) {
      const rowIndex=run.log.indexOf(row);
      return rowIndex<0 ? label : button('locate',label,'Перейти к применению',`data-index="${rowIndex}"`);
    }
    function breakdown(f,i) {
      const changes=f.log.flatMap(row=>row.changes.filter(x=>x.i===i).map(x=>({...x,row}))).sort((a,b)=>a.order-b.order);
      const change=c=>line(sourceLink(c.row,esc(c.op==='reset'?'Сброс шкалы':c.row.name)),delta(c.after-c.before),c.after<c.before?'down':'up');
      const group=stage=>changes.filter(c=>c.stage===stage).map(change).join('');
      return `<div><h3>Шкала хода</h3>${line('Было',pct(f.prev[i]))}
        ${group('before')}
        ${f.tick===0?'':line(f.extra || f.forced&&!f.growthSpeeds?'Без нового тика':`Прирост · ${num(f.growthSpeeds?.[i]??f.speeds[i])} SPD`,delta(f.gains[i]),'up')}
        ${group('ready')}${line('Перед ходом',pct(f.bars[i]),'total')}
        ${group('action')}${line('После',pct(f.after[i]),'total')}
        ${(f.pending || []).filter(p=>p.i===i).map(p=>line('На следующий тик · '+name(p.source),delta(p.value))).join('')}</div>`;
    }
    function why(f,i) {
      if(!f.tick)return 'Старт боя. Прироста от скорости ещё нет.';
      if(f.actor<0) return 'Нет участника с полной шкалой. Ход не назначен.';
      const actor=who(f.actor),gap=f.bars[f.actor]-f.bars[i];
      const result=f.extra||f.forced ? `${f.extra?'Дополнительный':'Переданный'} ход · ${actor}. ${esc(f.grantedBy || '')}` :
        `${actor} · ${pct(f.bars[f.actor])}. ${f.tie?'При равных шкалах решает приоритет стороны и позиции.':'Наибольшая готовая шкала.'}
          ${i!==f.actor&&gap>0?' Разница '+delta(gap)+'.':''}`;
      return result+(f.skipped?' Ход пропущен, навык не применяется.':'');
    }
    function effects(f,i) {
      const u=run.units[i];
      const state=f.statuses[i].map(s=>{
        const row=run.log.find(r=>r.id===s.id && r.tick===s.tick && r.status==='applied');
        const text=esc(statusName(s)) + (s.value!=null&&s.value!==0?' '+signed(s.value):'')+' · '+name(s.source)
          +(suppressed(s,f,i)?' · временно не действует':'');
        return line(row?sourceLink(row,text):text,esc(lifetime(s)),s.debuff?'down':'');
      }).join('');
      const cooldowns=Object.entries(f.cooldowns[i]).filter(([,n])=>n>0).map(([skill,n])=>{
        const data=SwAdvancedSkills.get(f.forms[i],Number(skill));
        return line('Откат · '+(data?'S'+data.slot+' '+esc(data.name):esc(skill)),n+' х.');
      }).join('');
      const parts=f.speedSources[i],team=battle.teams[u.side];
      const sources=`<details class="av-source"><summary>Из чего сложилась SPD</summary>
        ${line('База и руны',num(parts.base)+' + '+num(u.plus)+(u.swift?' Swift':''))}
        ${line('Лидер и тотем',num(SwTicks.leaderBonus(u,team))+'% · '+num(team.tower)+'%')}
        ${line('После округления',num(parts.runeSpeed))}
        ${parts.passiveSpeed!==parts.runeSpeed?line('С пассивкой',num(parts.passiveSpeed)):''}
        ${parts.flat?line('Плоская прибавка',signed(parts.flat)):''}
        ${parts.effect?line('Модификатор'+(parts.miriam?' с Мириам':'')+(f.remaining[i]&&u.artifact?' и артефактом':''),signed(parts.effect)+'%'):''}
        ${parts.multiple!==1?line('Множитель','× '+num(parts.multiple)):''}
        ${parts.set!=null?line('Замена SPD',num(parts.set)):''}
        ${Number.isFinite(parts.cap)?line('Ограничение',num(parts.cap)):''}</details>`;
      return `<div><h3>Скорость и состояния</h3>
        ${line('На старте',num(run.frames[0].speeds[i])+' SPD')}
        ${line('До множителей',num(f.baseSpeeds[i])+' SPD')}
        ${line('На тике '+f.tick,num(f.speeds[i])+' SPD','total')}
        ${sources}
        ${state}${f.passiveOn[i] && [SwPassives.ELSHARION,SwTicks.CHILLING].includes(f.forms[i])?line('Пассивка · бафов',f.stacks[i]):''}
        ${f.manualStacks[i]?line('Ручные стаки',f.manualStacks[i]):''}
        ${line('HP',num(f.hp[i])+' / '+num(f.maxHp[i]))}${cooldowns}
        ${f.forms[i]!==u.monsterId ? line('Текущая форма',esc(SwCatalog.savedForm(f.forms[i])?.name || f.forms[i])):''}
        ${button('edit','Настроить монстра →','',`data-unit="${u.side}-${u.slot}"`)}</div>`;
    }
    function eventActions(index,occurrence) {
      const event=sc.events[index];
      const control=(cmd,body,title,attrs='')=>button(cmd,body,title,`data-index="${index}" ${attrs}`);
      if(occurrence!=null)return control('modify',icon('edit'),'Изменить применение',`data-occurrence="${occurrence}"`);
      return `<div class="av-event-buttons">${control('modify',icon('edit'),'Изменить')}
        ${control('toggle',event.enabled===false?'Включить':'Откл.','Переключить событие')}
        ${control('clone',icon('copy'),'Копировать')}${control('earlier',icon('up'),'Раньше',index===0?'disabled':'')}
        ${control('later',icon('down'),'Позже',index===sc.events.length-1?'disabled':'')}
        ${control('delete',icon('remove'),'Удалить назначение')}</div>`;
    }
    function rowInfo(row,tiny=false) {
      const index=sc.events.findIndex(e=>e.id===row.id);
      const affected=row.targets.length ? ' → '+row.targets.map(i=>who(i)).join(', '):'';
      const target=run.log.indexOf(row);
      const parent=row.parent && run.log.findLast((other,j)=>j<target&&other.id===row.parent);
      const notes=row.coverage?.length ? `<small class="av-warn">Вручную · ${esc(row.coverage.join(' · '))}</small>`:'';
      return `<div class="av-log-row">
        <div>${sourceLink(row,`${row.tick!=null && !['future','invalid','unmet','disabled'].includes(row.status)?'Тик '+row.tick+' · ':''}${esc(row.name)}`)}
        <small>${who(row.source)}${affected}${index>=0 && row.application ? ' · применение №'+row.application : ''}</small>
        <span class="av-log-status ${row.status}">${statusText[row.status] || '—'}</span>
        ${esc((row.reason||'').replace(/^Применено( · )?/,''))}${parent?' ← '+sourceLink(parent,esc(parent.name)):''}
        ${tiny?'':row.changes.map(c=>`<small>${name(c.i)} · ${pct(c.before)} → ${pct(c.after)} (${delta(c.after-c.before)})</small>`).join('')}${notes}</div>
        ${index>=0 ? eventActions(index,row.occurrence??0) : ''}</div>`;
    }
    function assignments() {
      const rows=sc.events.map((e,index)=>{
        const logs=run.log.filter(r=>r.id===e.id);
        const first=logs.find(r=>r.status==='invalid')||logs.find(r=>r.status==='applied')||logs[0];
        const src=e.source?unitIndex(e.source):-1;
        const text=`${index+1}. ${esc(e.name||'Событие')}`;
        return `<div class="av-event"><div>${first?sourceLink(first,text):text}
          <small>${src>=0?who(src):e.source?'Нет источника':'Извне'} · ${clockNames[e.when]||'—'} ${['tick','turn'].includes(e.when)?esc(e.at):''}${e.every?(['reaction','before','after'].includes(e.when)?' · каждое '+esc(e.every)+'-е совпадение':' · повтор через '+esc(e.every)):''}
          ${e.rotation?.length?' · ротация':''}${e.replace?' · замена':''}</small></div>
          <div class="av-log-status ${first?.status}">${statusText[first?.status] || (e.enabled===false?'Отключено':'Нужна настройка')}
          <small>${esc(first?.reason||'')}</small></div>${eventActions(index)}</div>`;
      });
      return rows.join('')||'<p>Пока нет отдельных назначений. Навыки первого хода наследуются из состава.</p>';
    }
    let logLimit=80;
    function drawPanel() {
      const f=selected,i=chosen;
      const mode=view.mode;
      const full=mode==='log'||mode==='events';
      if(mode==='closed' || !f&&!full&&!sc.events.length){panel.hidden=true;return;}
      panel.hidden=false;
      const action=f && f.actor===i;
      const title=mode==='log'?'Журнал событий':mode==='events'||!f?'Назначения':mode==='all'?'Все участники':who(i);
      const add=f?button('create',icon('plus')+(action?'Действие':'Эффект'),'','class="av-main"'):'';
      const header=`<div class="av-panel-top"><h2>${title}</h2>
        ${!full&&f ? `<span>Тик ${f.tick}${f.turn?' · ход № '+f.turn:''}${action?' · личный № '+f.personal:''}</span>`:''}
        <div class="av-spacer"></div>
        ${full&&f?button('detail','К ячейке'):''}${add}${button('close',icon('x'),'Закрыть панель')}</div>`;
      if(mode==='log'){
        panel.innerHTML=header+`<div class="av-records">${run.log.slice(0,logLimit).map(r=>rowInfo(r)).join('')||'<p>В этом бою нет назначенных событий.</p>'}${run.log.length>logLimit?button('morelog','Показать ещё'):''}</div>`;
      } else if(mode==='events'||!f) {
        panel.innerHTML=header+`<div class="av-records">${assignments()}</div>`;
      } else if(mode==='all') {
        panel.innerHTML=header+`<div class="av-summary">${run.units.map((u,j)=>button('inspect',`${who(j)} <b>${pct(f.bars[j])} → ${pct(f.after[j])}</b> ${num(f.speeds[j])} SPD`,'',`data-index="${j}"`)).join('')}</div>`;
      } else {
        const relevant=f.log.filter(r=>r.id!=='reset' && (r.targets.includes(i)||r.source===i));
        const inherited=action&&f.personal===1&&SwAdvancedSkills.inherited(run.units[i],run.units);
        const replaced=action && sc.events.find(e=>e.id===f.actionId && (e.replace ?? !!e.rotation));
        panel.innerHTML=header+`<div class="av-detail">${breakdown(f,i)}${effects(f,i)}
          <div><h3>Порядок ходов</h3><p>${why(f,i)}</p>
          ${inherited?`<small>${replaced?'Локальная замена вместо':'Из состава ·'} ${esc(inherited.name)}</small>`:''}
          ${replaced&&inherited?button('relink','Вернуть связь с первым навыком'):''}
          ${relevant.map(r=>rowInfo(r,true)).join('')}
          ${!relevant.length?'<p>Выбери ячейку, чтобы задать действие или внешний эффект.</p>':''}</div></div>`;
      }
    }
    function editEvent(event,occurrence,copy=false) {
      if(broken())return;
      const f=selected, uid=run.units[chosen]?.uid;
      const turn=f && chosen===f.actor && chosen>=0?f.personal:undefined;
      const origin=event && run.log.find(r=>r.id===event.id && (!occurrence || r.occurrence===Number(occurrence)));
      const frame=origin && (run.turns[origin.turn-1] || run.frames[origin.tick]) || f;
      SwEventEditor.open({battle,scenario:sc,units:run.units,run,frame,uid,
        source:event?.source ?? (turn?uid:''), target:uid, tick:frame?.tick||0, turn:event?undefined:turn,
        event,eventId:event?.id,occurrence,copy,
        onSave(events) {
          sc.events=events;
          api.change();
        }});
    }
    function changeEvent(cmd,index) {
      const events=sc.events.slice(),e=events[index];
      if (!e)return;
      if(cmd==='delete')events.splice(index,1);
      else if(cmd==='toggle') events[index]={...e,enabled:e.enabled===false};
      else {
        const j=index+(cmd==='earlier'?-1:1);
        if(!events[j])return;
        [events[index],events[j]]=[events[j],events[index]];
      }
      const issue=SwScenario.validate(events);
      if(issue&&cmd!=='delete')return notify(issue);
      sc.events=events;
      api.change();
    }


    function goLog(row) {
      if (!row)return;
      if(['invalid','future','disabled','unmet'].includes(row.status)) {
        const original=sc.events.find(e=>e.id===row.id);
        if(original)return editEvent(original);
      }
      const frame=run.turns[row.turn-1] || run.frames[row.tick];
      if(frame)select(frame,row.source>=0?row.source:(row.targets[0]??chosen),'detail','center',false,row);
    }
    function nextPersonal(i) {
      if(!selected)return;
      const list=run.turns.filter(f=>f.actor===i);
      const next=list.find(f=>f.tick>selected.tick||f.tick===selected.tick&&f.turn>selected.turn) || list[0];
      if (!next)return notify('У этого участника пока нет ходов в расчёте.');
      select(next,i,'detail','center');
    }
    function setHorizon(n){
      if(!Number.isInteger(n) || n<1 || n>100) {
        limit.value=sc.horizon;
        return notify('Укажи от 1 до 100 ходов.');
      }
      if(sc.horizon===n)return;
      sc.horizon=n;
      limit.value=n;
      api.change();
    }
    function goTo(e) {
      const n=Number(e.querySelector('input').value);
      const turn=e.querySelector('select').value==='turn';
      const f=turn?run.turns[n-1]:run.frames[n];
      if(!f)return notify(turn?'Увеличь число ходов для перехода.':'Такого тика нет в расчёте.');
      select(f,f.actor<0?chosen:f.actor,turn?'detail':'all','center');
    }
    find('.av-jump').onsubmit=e=>{e.preventDefault();goTo(e.target);};
    limit.onchange=()=>setHorizon(Number(limit.value));
    limit.onkeydown=e=>{if(e.key==='Enter') limit.blur();};
    function command(btn) {
      const {av,unit}=btn.dataset;
      const idx=+btn.dataset.index;
      const [side,slot]=unit ? unit.split('-').map(Number) : [];
      if (av==='cancel') {generation++;stop('Расчёт отменён.');return;}
      if (av==='retry')return update(battle);
      if (av==='add') {const s=+btn.dataset.side;return api.pick(s,battle.teams[s].units.length);}
      if (av==='edit')return api.editUnit(side,slot);
      if (av==='passive') {
        api.togglePassive(battle.teams[side].units[slot]);
        api.change();
        find(`[data-av="passive"][data-unit="${unit}"]`)?.focus({preventScroll:true});
        return;
      }
      if (av==='teams') {
        view.folded=!view.folded;
        find('.av-rosters').hidden=view.folded;
        btn.setAttribute('aria-expanded',!view.folded);
        return rememberView();
      }
      if(av==='limit20' || av==='limit40')return setHorizon(+av.slice(-2));
      if(av==='plus' || av==='minus'){
        const u=battle.teams[side].units[slot];
        const n=clamp(u.plus+(av==='plus'?1:-1),u.swift?Math.ceil(u.base/4):0,SwTicks.MAX_PLUS);
        if(u.plus!==n){u.plus=n;api.change();}
        find(`[data-av="${av}"][data-unit="${unit}"]`)?.focus({preventScroll:true});
        return;
      }
      if(broken())return;
      switch(av) {
        case 'log':case 'events':case 'detail':
          logLimit=80;view.mode=av;drawPanel();rememberView();break;
        case 'morelog':logLimit+=80;drawPanel();break;
        case 'close':view.mode='closed';drawPanel();rememberView();focusCell();break;
        case 'zoom':view.zoom=idx;return layout('center');
        case 'gap': {
          const g=columns[idx];
          view.gaps.push([g.start,g.end]);layout('restore');break;
        }
        case 'head':return select(columns[+btn.dataset.col].frame,chosen,'all');
        case 'inspect':return select(selected,idx);
        case 'change': {
          const f=run.turns[changed]||run.frames.at(-1);
          select(f,f.actor,'detail','center');break;
        }
        case 'row':return nextPersonal(idx);
        case 'personal':return nextPersonal(chosen);
        case 'nextEvent': {
          const matches=run.log.filter(r=>r.status==='applied' && !r.automatic);
          const next=matches.find(r=>r.tick>selected.tick || r.tick===selected.tick&&r.turn>selected.turn) || matches[0];
          if (!next) return notify('В расчёте ещё нет событий.');
          return goLog(next);
        }
        case 'locate':return goLog(run.log[idx]);
        case 'create': {
          const action=selected?.actor===chosen && sc.events.find(e=>e.id===selected.actionId);
          return editEvent(action||undefined,action ? selected.actionOccurrence : undefined);
        }
        case 'relink': {
          const index=sc.events.findIndex(e=>e.id===selected.actionId);
          const event=sc.events[index];
          if(event?.every || event?.rotation?.length){
            sc.events[index]=SwEventEditor.changeSeries(event,null,selected.actionOccurrence,'omit');
            api.change();
          } else changeEvent('delete',index);
          break;
        }
        case 'clone':case 'modify':return editEvent(sc.events[idx],btn.dataset.occurrence,av==='clone');
        case 'delete':case 'earlier':case 'later':case 'toggle':return changeEvent(av,idx);
        default:if(btn.hasAttribute('data-row')) select(columns[Number(btn.dataset.col)].frame,+btn.dataset.row,'detail','nearest',true);
      }
    }
    root.addEventListener('click',event=>{
      const btn=event.target.closest('button');
      if(!btn||btn.form)return;
      event.stopPropagation();
      command(btn);
    });
    root.addEventListener('change',e=>{
      if(e.target.matches('.av-empty-ticks input')){
        view.hidden=e.target.checked;view.gaps=[];
        layout('center');
      }
    });
    const dataField = input=>input.matches('[data-plus],[data-team-field]');
    root.addEventListener('input',e=>{
      const input=e.target;
      if(!dataField(input))return;
      const plus=input.hasAttribute('data-plus');
      const [s,key]=(input.dataset.plus||input.dataset.teamField).split('-');
      const unit=plus?battle.teams[s].units[key]:battle.teams[s];
      const field=plus?'plus':key;
      const raw=input.value.trim().replace(',','.');
      const n=Number(raw);
      const min=Number(input.dataset.min||0),max=Number(input.dataset.max||SwTicks.MAX_PLUS);
      const valid=(plus?/^\d+$/:/^\d+(\.\d{0,2})?$/).test(raw)&&n>=min&&n<=max;
      input.setAttribute('aria-invalid',!valid);
      input.title=valid?'':`Допустимо от ${min} до ${max}`;
      if(valid && unit[field]!==n) {
        unit[field]=n;
        api.change(input);
      }
    });
    root.addEventListener('focusin',e=>{if(dataField(e.target))e.target.select();});
    root.addEventListener('focusout',e=>{
      const el=e.target;
      if(!dataField(el))return;
      const [s,key]=(el.dataset.plus||el.dataset.teamField).split('-');
      if(el.getAttribute('aria-invalid')==='true')notify(el.title);
      el.value=num(el.dataset.plus?battle.teams[s].units[key].plus:battle.teams[s][key]);
      el.removeAttribute('aria-invalid');
      api.finish();
    });
    root.addEventListener('keydown',e=>{
      if(e.key==='Escape' && !document.querySelector('dialog[open]')) {
        view.mode='closed';drawPanel();rememberView();focusCell();return;
      }
      if(e.target.hasAttribute('data-plus') && ['ArrowDown','ArrowUp'].includes(e.key)) {
        e.preventDefault();
        const field=e.target;
        field.value=clamp((Number(field.value)||0)+(e.key==='ArrowUp'?1:-1),+field.dataset.min,SwTicks.MAX_PLUS);
        return field.dispatchEvent(new Event('input',{bubbles:true}));
      }
      if(dataField(e.target)&&e.key==='Enter')return e.target.blur();
      const cell=e.target.closest('[data-row]');
      if(!cell||!e.key.startsWith('Arrow'))return;
      e.preventDefault();
      let col=+cell.dataset.col, row=+cell.dataset.row;
      const dir=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0;
      if(dir) {
        do { col+=dir; } while(columns[col]&&!columns[col].frame);
      } else row+=e.key==='ArrowUp'?-1:1;
      if(columns[col]?.frame && run.units[row])select(columns[col].frame,row,view.mode==='closed'?'closed':'detail','nearest',true);
    });
    scroll.addEventListener('scroll',()=>{
      if(root.hidden||!columns?.length)return;
      paint();
      view.left=scroll.scrollLeft;view.top=scroll.scrollTop;
      const x=columns.findIndex(c=>c.frame===selected)*zooms[view.zoom].w;
      view.wasVisible=x>=view.left-1&&x<view.left+scroll.clientWidth-leftWidth();
      clearTimeout(saveTimer);
      saveTimer=setTimeout(rememberView,100);
    },{passive:true});
    window.addEventListener('pagehide',rememberView);
    window.addEventListener('resize',()=>{
      if(!root.hidden && !broken() && selected) layout(view.wasVisible===false?'restore':'nearest');
    });
    return {update,pause,unitFields,focusUnit};
  }
  return {mount};
})();
