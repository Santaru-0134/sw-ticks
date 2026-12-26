// A single contextual tip attached to the live calculator. Nothing here owns
// a second battle or writes settings on start/exit. All changes go through render.
'use strict';
function createSpeedGuide({ battle, render, pick, expanded, setExpanded, escape, icon, emblem, memberLabel, hammerNotes }) {
  const $ = s => document.querySelector(s);
  const tip = document.createElement('aside');
  tip.className = 'guide';
  tip.setAttribute('aria-label', 'Подбор SPD');
  const launch = $('[data-action="tune"]');
  const steps = ['first','threat','leaders','speed','effects','team','targets','artifacts','result'];
  const numbers = [1,2,3,4,5,6,6,6,7];
  const temporary = new Set();
  let step = '', waiting = false, linked, result, problem = '', initialCount, strict = false;
  const team = side => $('.team[data-side="' + side + '"]');
  const row = (side,slot = 0) => team(side).querySelector('.unit[data-slot="' + slot + '"]');
  const button = (action, text, primary = false) =>
    `<button data-guide="${action}" class="${primary ? 'primary' : ''}">${text}</button>`;
  const allies = () => battle().teams[0].units;
  const foes = () => battle().teams[1].units;
  const active = () => !!step;

  function mark(...elements) {
    for (const el of elements) el?.classList.add('guide-focus');
  }

  function unmark() {
    document.querySelectorAll('.guide-focus').forEach(el => el.classList.remove('guide-focus'));
  }

  function expand(slot, enable) {
    const unit = allies()[slot];
    if (!unit || expanded.has(unit)) return;
    if (enable) {
      temporary.add(unit);
      setExpanded(row(0,slot),unit,true);
    }
  }

  function collapse() {
    for (const unit of temporary) {
      const i = allies().indexOf(unit);
      if (i !== -1 && !row(0,i)?.querySelector('[aria-invalid]')) setExpanded(row(0,i),unit,false);
    }
    temporary.clear();
  }

  function end() {
    step = '';
    strict = false;
    $('.order h2').textContent = 'Порядок ходов';
    linked = result = null;
    collapse();
    unmark();
    tip.remove();
    launch.innerHTML = icon('speed') + 'Подобрать SPD';
    document.body.classList.remove('guiding');
    launch.setAttribute('aria-expanded','false');
  }

  function recipients() {
    return allies().flatMap((u,i) =>
      allies().some(v => v.buffTurns && SwTicks.targets(v.buffTarget, 0, i)) ? [i] : []);
  }

  function relevant(next) {
    if (next === 'targets') return allies().length > 1 && initialCount < 2 &&
      (allies()[0].boost > 0 || allies()[0].buffTurns);
    if (next === 'artifacts') return recipients().length > 0;
    return true;
  }

  function go(next) {
    collapse();
    step = next;
    waiting = (step === 'first' && !allies().length) || (step === 'threat' && !foes().length);
    if (step === 'effects') initialCount = allies().length;
    update(problem, true);
  }

  function move(direction) {
    let i = steps.indexOf(step);
    do { i += direction; } while (steps[i] && !relevant(steps[i]));
    if (steps[i]) go(steps[i]);
  }

  function toggle() {
    if (active()) return end();
    document.body.classList.add('guiding');
    launch.innerHTML = icon('x') + 'Завершить подбор';
    launch.setAttribute('aria-expanded','true');
    go('first');
  }

  // Copy only the speed setup. Manual edits to the opponent detach the link.
  function sync() {
    if (!linked) return;
    if (linked.from !== allies()[0] || linked.to !== foes()[0]) {
      linked = null;
      return;
    }
    const {from,to} = linked;
    if (!Number.isInteger(from.plus)) return;
    to.plus = from.plus;
    to.swift = !!from.swift;
    const target = row(1);
    target.querySelector('[data-field=plus]').value = to.plus;
    target.querySelector('[data-field=swift]').checked = to.swift;
  }

  function detach(el) {
    if (linked && el.closest('.unit') === row(1) && ['plus','swift'].includes(el.dataset.field)) linked = null;
  }

  function advice(slower) {
    if (!allies().length || !foes().length) return '';
    const speeds = slower ? null : SwTune.startSpeeds(battle());
    const fastest = slower?.speed ?? Math.max(...speeds.slice(allies().length));
    if (speeds?.[0] === fastest) return 'При равных шкалах в расчёте первой ходит твоя команда.';
    if (speeds?.[0] > fastest) return '';
    const min = slower?.plus ?? allies()[0].plus + fastest - speeds[0] + 1;
    const i = slower?.threat ?? speeds.indexOf(fastest,allies().length)-allies().length;
    return `${escape(foes()[i].name)} у соперника быстрее (${fastest} SPD). ${linked && !i ? 'Проверь лидерки или измени скорость копии.' :
      min <= SwTicks.MAX_PLUS ? 'Для обгона нужно +' + min + ' SPD с рун.' : 'Проверь лидерки и скорость соперника.'}`;
  }

  function recommendation() {
    const minimum = SwTune.tune(battle());
    const alternative = minimum.ties?.some(t => t.ally || t.tick !== minimum.rows[0].tick)
      ? SwTune.tune(battle(),true) : null;
    if (alternative?.status !== 'ok') strict = false;
    result = strict ? alternative : minimum;
    const {status, ties, rows} = result;
    if (status === 'slower') return { title:'Соперник забирает первый ход', text:advice(result), extra:button('speed','К скорости') };
    if (status === 'blocked') {
      const who = escape(memberLabel(0, result.slot));
      return { title:'Не удалось сохранить порядок',
        text:`${who} не попадает на нужную позицию при заданной скорости первого монстра. Проверь цели эффектов или измени порядок команды.`,
        extra:button('effects','К эффектам') + button('team','К порядку') };
    }
    const rival = ties.filter(t => t.enemy).map(t => t.tick);
    const friendly = ties.filter(t => t.ally).map(t => t.tick);
    const when = ticks => (ticks.length === 1 ? 'на тике ' : 'на тиках ') + ticks.join(', ');
    const note = (rival.length ? 'Равенство с соперником ' + when(rival) + '. Приоритет у твоей команды. ' : '') +
      (friendly.length ? 'При равных шкалах союзников ' + when(friendly) + ' решает порядок строк.' : '');
    const lines = rows.map(({plus, speed, tick},i) => `<div class="guide-result">
      <span class="guide-person">${emblem(allies()[i])}<span>${escape(memberLabel(0,i))}</span></span>
      <b class="green">+${plus}</b><span>${speed}</span><span>${tick}</span></div>`).join('');
    return {
      title:strict ? 'Строгий порядок после первого хода' : 'Подобранные скорости без вклина',
      text:'Зелёные числа — +SPD из игры. Примени их, чтобы обновить порядок ходов ниже.',
      extra:`<div class="guide-result guide-label"><span>Порядок</span><span>+SPD</span><span>В бою</span><span>Тик</span></div>
        ${lines}${hammerNotes(result,strict)}${note ? `<p class="guide-warn">${note}</p>` : ''}
        ${alternative?.status === 'ok' ? button('strict',strict ? 'Вернуть минимум' : 'Развести равные шкалы после старта') : ''}
        <small>Проверено в симуляции. Случайные дополнительные ходы и неучтённые пассивки могут изменить результат.</small>`,
    };
  }

  function update(issue = '', scroll = false) {
    problem = issue;
    if (!active()) return;
    const ours = allies(), theirs = foes(), first = ours[0], count = ours.length;
    const number = numbers[steps.indexOf(step)];
    if (waiting && ((step === 'first' && first) || (step === 'threat' && theirs.length))) return move(1);
    if (number > 1 && !first) return go('first');
    if (number > 2 && !theirs.length) return go('threat');
    if (number > 5 && step !== 'team' && count < 2) return go('team');
    if (!relevant(step)) return move(1);
    unmark();
    result = null;
    let title, text, extra = '', optional = false, next = 'Далее', anchor = team(0).querySelector('.column-titles, .team-foot');
    const invalid = $('#teams [aria-invalid]');
    const onlyFollowerSwift = issue && [...document.querySelectorAll('#teams [aria-invalid]')].every(input => {
      const i = Number(input.closest('.unit')?.dataset.slot);
      const u = ours[i];
      return input.closest('.team') === team(0) && i > 0 && input.dataset.field === 'plus' &&
        u.swift && Number.isInteger(u.plus) && u.plus < Math.ceil(u.base / 4);
    });
    let warning = onlyFollowerSwift ? '' : escape(issue);
    if (step === 'first') {
      title = 'Кто ходит первым?';
      text = first ? `Первым стоит ${escape(first.name)}. Оставь его или выбери другого монстра.`
        : 'Нажми «Добавить монстра» и выбери того, кто заливает шкалу или даёт баф.';
      if (count > 1) extra = `<label class="guide-order">Первый ход <select data-first>${ours.map((u,i) =>
        `<option value="${i}">${i+1}. ${escape(u.name)}</option>`).join('')}</select></label>`;
      mark(first ? row(0).querySelector('.unit-name') : anchor);
      if (!first) next = '';
    } else if (step === 'threat') {
      anchor = team(1).querySelector('.column-titles, .team-foot');
      title = 'Кто может вклиниться?';
      text = 'Скорость соперника нужна, чтобы проверить, успеет ли он сходить между союзниками.';
      if (theirs.length) text += ' Копия заменит первого соперника.';
      extra = button('copy','Скопировать ' + escape(first.name), !theirs.length) + button('other','Другой соперник');
      mark(theirs.length ? row(1).querySelector('.unit-name') : anchor);
      next = theirs.length ? 'Оставить' : '';
    } else if (step === 'leaders') {
      anchor = team(0).querySelector('.team-top');
      title = 'Выставь лидерки скорости';
      text = 'Выбери бонус обеих команд. Без лидерки оставь 0%.';
      if (battle().teams.some(t => t.lead)) text += ' Для исключения открой «Руны и эффекты» монстра → «Лидер» → «Без лидерки».';
      mark(team(0).querySelector('.bonus-select'),team(1).querySelector('.bonus-select'));
      optional = true;
    } else if (step === 'speed') {
      title = 'Укажи +SPD из игры';
      text = (linked ? 'Введи зелёное число первого монстра. Копия повторяет +SPD и Swift до ручной правки.' :
        'Введи зелёное число первого монстра и соперника.') + ' Отметь Swift, если сет надет.';
      for (const side of [0,1]) mark(row(side).querySelector('.spd-stepper'),row(side).querySelector('.switch span'));
      if (!issue) warning = advice();
    } else if (step === 'effects') {
      expand(0,scroll);
      const area = row(0);
      const caster = SwBattle.buffSource(battle().teams[0]);
      const locked = caster && caster !== first;
      const available = SwBattle.allySkillsFor(first.monsterId).filter(s => !locked || !s.effects.buffTurns);
      const selected = available.find(s => SwBattle.matchesSkill(first, { side: 0, slot: 0 }, s));
      title = 'Что даёт первый монстр?';
      if (selected) {
        text = `Эффекты S${selected.slot} уже настроены. Можешь изменить их вручную или нажать «Далее».`;
      } else {
        text = available.length
          ? 'Нажми на нужный навык под портретом или настрой эффекты вручную.'
          : 'Выбери эффект и настрой его вручную в полях ниже.';
        if (count === 1 && available.some(s => Object.values(s.effects).some(e => e.target === 'ally'))) {
          text += ' Чтобы выбрать союзника целью, сначала добавь его в команду.';
        }
        if (first.slowTurns || (count > 1 && (first.boost || first.buffTurns))) text += ' Проверь цели под полями.';
      }
      if (locked) text += ` Баф SPD уже даёт ${escape(caster.name)}.`;
      extra = button('boost','Залив ATB') + (locked ? '' : button('buff','Баф SPD') + button('both','Оба эффекта'));
      mark(area.querySelector('.number.boost'),area.querySelector('[data-field=buffTurns]:enabled'),
        area.querySelector('[data-field=slowTurns]'),area.querySelector('.effect-targets:not(:empty)'));
      optional = true;
    } else if (step === 'team') {
      const add = team(0).querySelector('.add');
      anchor = add?.parentElement || row(0);
      title = 'Собери команду по порядку';
      text = 'Добавь союзников в порядке ходов. Их +SPD подберём дальше.';
      if (count > 1) text += ' Отметь Swift, если он надет. Меняй порядок через портрет → «Выше» или «Ниже».';
      if (battle().teams[0].lead) text += ' Исключения для лидерки — в окне «Руны и эффекты».';
      mark(add, ...team(0).querySelectorAll('.unit:not([data-slot="0"]) .more'));
      next = count > 1 ? 'Команда готова' : '';
    } else if (step === 'targets') {
      expand(0,scroll);
      title = 'Проверь цели';
      text = 'Под полями указано, кто получит каждый эффект. Чтобы сменить цель, нажми на неё и выбери получателя.';
      mark(row(0).querySelector('.effect-targets'));
      optional = true;
    } else if (step === 'artifacts') {
      title = 'Усиление SPD UP';
      text = 'У выделенных получателей бафа укажи сумму усилений SPD UP с обоих артефактов. Без усиления оставь 0.';
      const slots = recipients();
      anchor = slots[0] ? row(0,slots[0]) : team(0).querySelector('.column-titles');
      for (const i of slots) {
        expand(i,scroll);
        mark(row(0,i).querySelector('.number.artifact'));
      }
      optional = true;
      next = 'Рассчитать';
    } else {
      anchor = $('#results');
      if (warning) {
        title = 'Проверь введённые данные';
        text = 'Исправь выделенное поле, и расчёт обновится.';
        mark(invalid?.parentElement);
      } else {
        ({ title, text, extra } = recommendation());
      }
      next = result?.status === 'ok' ? 'Применить +SPD' : '';
    }

    $('.order h2').textContent = step === 'result' ? 'Текущий порядок ходов' : 'Порядок ходов';
    if (step === 'result') {
      if (anchor.firstElementChild !== tip) anchor.prepend(tip);
    } else if (anchor.previousElementSibling !== tip) anchor.before(tip);
    tip.classList.toggle('guide-final',step === 'result');
    tip.innerHTML = `<div class="guide-head"><span>Подбор SPD · ${number} из 7</span>
      <button data-guide="end" aria-label="Завершить помощник" title="Завершить помощник">${icon('x')}</button></div>
      <h3>${title}</h3><p>${text}</p>
      ${extra ? `<div class="guide-extra">${extra}</div>` : ''}
      ${warning ? `<p class="guide-warn">${warning}</p>` : ''}
      <div class="guide-actions">${step !== 'first' ? button('prev','Назад') : ''}
        ${optional ? button('skip','Пропустить') : ''}
        ${next ? button('next',next,true) : ''}</div>`;
    if (step === 'effects') {
      const current = first.buffTurns ? (first.boost > 0 ? 'both' : 'buff') : first.boost > 0 ? 'boost' : '';
      for (const b of tip.querySelectorAll('.guide-extra button')) b.setAttribute('aria-pressed', b.dataset.guide === current);
    }
    if (scroll) tip.scrollIntoView({block:'start'});
  }

  tip.addEventListener('change', event => {
    if (!event.target.hasAttribute('data-first')) return;
    const i = Number(event.target.value);
    SwBattle.editRoster(battle(),0,list => list.unshift(...list.splice(i,1)));
    render();
    move(1);
  });

  tip.addEventListener('click', event => {
    const action = event.target.closest('button')?.dataset.guide;
    if (!action) return;
    const first = allies()[0];
    if (action === 'end') return end();
    if (action === 'strict') {
      strict = !strict;
      return update(problem);
    }
    if (action === 'prev') return move(-1);
    if (action === 'skip') return move(1);
    if (action === 'next') {
      if (step !== 'result') return move(1);
      if (result?.status !== 'ok') return;
      result.rows.forEach(({plus},i) => { if (i) allies()[i].plus = plus; });
      end();
      render();
      $('#results').scrollIntoView({block:'start'});
      return;
    }
    if (action === 'other') {
      return pick(1,0,() => { waiting = true; });
    }
    if (action === 'copy') {
      const to = SwTune.mirror(first);
      SwBattle.editRoster(battle(),1,list => { list[0] = to; });
      linked = { from:first, to };
      waiting = true;
      return render();
    }
    if (['boost','buff','both'].includes(action)) {
      if (!SwBattle.setBuffTurns(battle().teams[0],first,action === 'boost' ? 0 : first.buffTurns || 2)) return;
      delete first.hammer;
      if (action === 'buff' || !(first.boost > 0)) delete first.boostTarget;
      first.boost = action === 'buff' ? 0 : first.boost > 0 ? first.boost : 30;
      expand(0,true);
      return render();
    }
    if (steps.includes(action)) go(action);
  });

  return { active, toggle, end, sync, detach, update };
}
