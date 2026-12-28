(() => {
  'use strict';
  const { FULL, RATES, MAX_UNITS, MAX_PLUS, CHILLING, SPD_DOWN,
    leaderBonus, speedParts, frameSpeed, passiveBonus, minSpeed, targets, simulate } = SwTicks;
  const $ = selector => document.querySelector(selector);
  const icon = id => `<svg class="icon" aria-hidden="true"><use href="#i-${id}"/></svg>`;
  const escape = s => String(s).replace(/[&<>"']/g, char =>
    ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[char]);
  const fmt = n => Number(n.toFixed(5)).toString().replace('.', ',');
  const percent = n => fmt(n / 1000) + '%';
  const signedPercent = n => (n < 0 ? '−' : '+') + fmt(Math.abs(n)) + '%';
  const atbTitle = 'Изменение шкалы хода';
  const hints = {
    plus: ['+SPD', 'Зелёное число скорости из характеристик монстра в игре. Бонус Swift уже включён в это число, если комплект надет.'],
    swift: ['Swift', 'Активируй, если на монстре надет комплект рун Swift.'],
    boost: ['ATB от навыка', 'Процент залива или снижения шкалы хода, который даёт навык этого монстра. Для снижения введи число со знаком минус.'],
    artifact: ['SPD UP от артефактов', 'Суммарный процент усиления бафа скорости с обоих артефактов этого монстра.'],
    buffTurns: ['Баф скорости', 'Длительность бафа скорости, который накладывает этот монстр.'],
    lead: ['Лидерский бонус', 'Бонус скорости от лидерского навыка, действующий на монстра. Для исключений открой «Руны и эффекты» → «Лидер».'],
    leadOverride: ['Лидер монстра', 'Выбери «Без лидерки», если бонус не подходит этому монстру. «Как у команды» вернёт общий бонус.'],
  };

  function info(key) {
    return `<button type="button" class="field-info" data-info="${key}" aria-label="Подсказка, ${hints[key][0]}"
      aria-expanded="false">${icon('info')}</button>`;
  }

  // Keep the explanation in the flow, below its controls even on narrow screens.
  const explanation = document.createElement('p');
  explanation.id = 'field-help';
  explanation.setAttribute('role','tooltip');
  let trigger = null, pinned = false, hoverTimer;
  function hideHint() {
    clearTimeout(hoverTimer);
    if (!trigger) return;
    trigger.setAttribute('aria-expanded','false');
    trigger.removeAttribute('aria-describedby');
    explanation.remove();
    trigger = null;
    pinned = false;
  }

  function showHint(button) {
    hideHint();
    trigger = button;
    const key = button.dataset.info;
    const group = button.closest('.team-top,.column-titles,.effects,.unit-bonuses');
    const locked = key === 'buffTurns' && group.querySelector('[data-field=buffTurns]:disabled');
    explanation.textContent = locked ? locked.getAttribute('aria-description') : hints[key][1];
    group.after(explanation);
    button.setAttribute('aria-expanded','true');
    button.setAttribute('aria-describedby',explanation.id);
  }

  document.addEventListener('pointerover', e => {
    const button = e.target.closest('[data-info]');
    // Keep a tapped hint in place until the next click. Moving it on
    // pointer entry can move another field under a click in progress.
    if (e.pointerType !== 'mouse' || pinned || !button || button === trigger) return;
    hoverTimer = setTimeout(() => {
      if (button.isConnected && button.matches(':hover')) showHint(button);
    }, 220);
  });
  document.addEventListener('pointerout', e => {
    if (e.pointerType === 'mouse' && !pinned && e.target.closest('[data-info]')) hideHint();
  });
  document.addEventListener('click', e => {
    const button = e.target.closest('[data-info]');
    if (button && (button !== trigger || !pinned)) {
      showHint(button);
      pinned = true;
      explanation.scrollIntoView({ block:'nearest' });
    } else if (!explanation.contains(e.target)) hideHint();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' || e.key === 'Tab') hideHint();
  });

  const duration = turns => turns === 1 ? '1 ход' : turns + ' хода';
  const label = u => u.name.trim() || `Монстр ${u.side + 1}.${u.slot + 1}`;
  const name = u => escape(memberLabel(u.side, u.slot));
  const dialog = $('#dialog');
  const history = SwWorkspace.history();
  const tuneButton = $('[data-action="tune"]');
  let tuneResult, toastTimer;
  function notify(message) {
    clearTimeout(toastTimer);
    $('#toast').textContent = message;
    toastTimer = setTimeout(() => { $('#toast').textContent = ''; }, 2500);
  }
  function remember(input) {
    session.save(config);
    const warning = $('#storage-warning');
    warning.hidden = !session.warning;
    warning.textContent = session.warning;
    history.record(config, input);
    document.querySelectorAll('[data-action="undo"]').forEach(button => { button.disabled = !history.available; });
    document.querySelectorAll('[data-action="redo"]').forEach(button => { button.disabled = !history.redoAvailable; });
  }
  function replaceBattle(next) {
    if (!next) return;
    guide.end();
    config = next;
    dialog.close();
    render();
  }
  document.addEventListener('keydown', event => {
    const key = event.key.toLowerCase();
    const redo = key === 'y' || key === 'z' && event.shiftKey;
    if ((!redo && key !== 'z') || (!event.ctrlKey && !event.metaKey) ||
        event.altKey || $('dialog[open]') || event.target.matches('input, textarea, [contenteditable]') ||
        !(redo ? history.redoAvailable : history.available)) return;
    event.preventDefault();
    replaceBattle(redo ? history.redo() : history.undo());
  });
  // A soft keyboard can cover the bottom action bar without changing the layout viewport.
  window.visualViewport?.addEventListener('resize', () => {
    document.body.classList.toggle('keyboard', visualViewport.height + 110 < innerHeight);
  });
  const expanded = new WeakSet();
  const session = SwBattle.openSession(location.search);
  let config = SwBattle.prepare(session.load());
  $('#practice').hidden = !session.practice;
  if (session.practice) document.title = 'Учебный бой · Santaru Ticks';
  if (location.protocol === 'file:') {
    document.querySelectorAll('a[href="guide/"]').forEach(link => link.href = 'guide/index.html');
    $('#practice a').href = 'index.html';
  }
  let run, insight, selectedUnit;
  let page = 0, pageSize = 3, selectedTurn = null, selectedTick = null;
  const guide = createSpeedGuide({ battle: () => config, render, pick, expanded, setExpanded,
    escape, icon, emblem, memberLabel, hammerNotes });

  // The normal calculator has no dependency on the optional timeline. Load
  // its code only on demand and leave the working view intact on failure.
  const views = $('#view-switch');
  const timeline = $('#advanced');
  const feature = document.body.dataset.advanced === 'on';
  let advanced, loading, advancedActive = false;
  views.hidden = !feature;
  function resource(file) {
    return new Promise((resolve,reject) => {
      const css = file.endsWith('.css');
      const url = file + '?v=1.2.0';
      const node = document.createElement(css ? 'link' : 'script');
      node.onload = resolve;
      node.onerror = () => reject(new Error('Не загружен ' + file));
      if (css) { node.rel = 'stylesheet'; node.href = url; }
      else node.src = url;
      document.head.append(node);
    });
  }
  async function loadTimeline() {
    await Promise.all(['advanced.css','event-editor.css'].map(resource));
    for (const file of ['advanced-skills.js','scenario.js','event-editor.js','advanced.js']) await resource(file);
    if (!SwEventEditor.open || !SwScenario.simulate || !SwAdvancedSkills.inherited) throw new Error('Модуль недоступен');
    return SwAdvanced.mount(timeline, {
      escape, icon, emblem, editUnit, pick, notify,
      view: state => session.view(config,state),
      change: field => { remember(field); advanced.update(config); },
      finish: () => history.finish(),
    });
  }
  function viewState(active) {
    advancedActive = active;
    document.body.classList.toggle('is-advanced',active);
    timeline.hidden = !active;
    for (const b of views.children) b.setAttribute('aria-pressed', (b.dataset.view === 'advanced') === active);
    const scenario = config.scenario;
    $('#scenario-notice').hidden = active || !(scenario?.events?.length || Object.keys(scenario?.units || {}).length);
    $('#scenario-notice button').hidden = !feature;
  }
  function fallback(error) {
    console.error('Advanced',error);
    viewState(false);
    render();
    notify('Advanced недоступен. Обычный расчёт работает, события остаются в сохранении.');
  }
  async function switchView(active) {
    if (active === advancedActive || !feature) return;
    if (!active) {
      advanced.pause();
      viewState(false);
      render();
      return;
    }
    if (!$('#error').hidden) return notify('Сначала исправь поля состава.');
    try {
      views.setAttribute('aria-busy','true');
      advanced ??= await (loading ??= loadTimeline());
      if (guide.active()) guide.end();
      viewState(true);
      advanced.update(config);
    } catch (error) {
      fallback(error);
    } finally { views.removeAttribute('aria-busy'); }
  }
  for (const parent of [views, $('#scenario-notice')]) parent.addEventListener('click', event => {
    const button = event.target.closest('[data-view]');
    if (button && !views.hasAttribute('aria-busy')) switchView(button.dataset.view === 'advanced');
  });

  function emblem(u) {
    const m = SwCatalog.savedForm(u.monsterId);
    if (m) return MonsterPicker.portrait(m);
    return `<span aria-hidden="true" class="emblem neutral">${escape(Array.from(label(u))[0].toUpperCase())}</span>`;
  }

  function pick(side, slot, onPicked, replace = false) {
    const units = config.teams[side].units;
    if (slot >= MAX_UNITS) return;
    MonsterPicker.open(units[slot], chosen => {
      if (!chosen.name) chosen.name = (side ? 'Враг ' : 'Монстр ') + (slot + 1);
      const current = units[slot];
      const same = current && current.monsterId === chosen.monsterId &&
        (chosen.monsterId || current.name === chosen.name);
      if (same && !replace) {
        Object.assign(current, chosen);
      } else {
        const next = { ...chosen, boost: 0, artifact: current?.artifact ?? 0, buffTurns: 0 };
        if (expanded.has(current)) expanded.add(next);
        SwBattle.editRoster(config, side, list => { list[slot] = next; });
      }
      onPicked?.();
      render();
      if (advancedActive) return advanced.focusUnit(side,slot);
      if (guide.active()) return;
      const speed = $(`[data-side="${side}"] [data-slot="${slot}"] [data-field="plus"]`);
      if (matchMedia('(max-width: 640px)').matches) {
        speed.closest('.unit').scrollIntoView({block:'nearest'});
      } else speed.focus({preventScroll:true});
    }, { remember: !session.practice, side });
  }

  const fields = {
    base: ['База', 1, 300], plus: ['+SPD', 0, MAX_PLUS],
    lead: ['Лидер', 0, 100, true], boost: [atbTitle, -100, 100, true],
    artifact: ['Артефакты SPD UP, %', 0, 100],
  };

  // SWGT speed calculator presets. The leader list also matches the
  // distinct Attack Speed leader skills in the SWARFARM catalog.
  const leaderChoices = [0, 10, 15, 16, 17, 19, 20, 21, 23, 24, 28, 30, 33];

  function leaderOptions(current, individual = false) {
    // Older versions accepted free-form percentages. Keep the saved value exact.
    const values = Number.isFinite(current) && !leaderChoices.includes(current)
      ? [...leaderChoices, current].sort((a, b) => a - b) : leaderChoices;
    return values.map(n => {
      const label = individual && n === 0 ? 'Без лидерки (0%)' : fmt(n) + '%';
      return `<option value="${n}"${n === current ? ' selected' : ''}>${label}</option>`;
    }).join('');
  }

  function leaderSelect(value, context) {
    const [label, min, max] = fields.lead;
    const current = Number.isFinite(value) && value >= min && value <= max ? value : 0;
    return `${info('lead')}<label>${icon('crown')}${label}
      <span class="bonus-select">
        <select data-field="lead" aria-label="${label}, ${context}" aria-description="${hints.lead[1]}">${leaderOptions(current)}</select>
        ${icon('chevron')}
      </span>
    </label>`;
  }

  function unitLeaderSelect(u, context) {
    return `<div class="unit-leader">Лидер${info('leadOverride')}
      <select data-field="leadOverride" aria-label="Лидер для ${escape(u.name)}, ${context}" aria-description="${hints.leadOverride[1]}">
        <option value="team">Как у команды</option>
        ${leaderOptions(u.leadOverride, true)}
      </select>
    </div>`;
  }

  function field(key, value, context) {
    const [title, min,,decimal] = fields[key];
    // Decimal keypads on some phones have no minus key.
    const inputMode = min < 0 ? 'text' : decimal ? 'decimal' : 'numeric';
    const suffix = ['boost','artifact'].includes(key) ? '<span>%</span>' : '';
    return `<label class="number ${key}">
      <input type="text" inputmode="${inputMode}" autocomplete="off"
      maxlength="${min < 0 ? 7 : 6}" data-field="${key}" aria-label="${title}, ${context}"
      ${hints[key] ? `aria-description="${hints[key][1]}"` : ''} value="${escape(String(value).replace('.', ','))}">${suffix}</label>`;
  }

  function speedControl(u, context) {
    return `<div class="spd-stepper" role="group" aria-label="Скорость с рун, ${context}">
      <button data-step="-1" aria-label="Уменьшить SPD на 1, ${context}" title="−1 SPD">${icon('minus')}</button>
      ${field('plus', u.plus, context)}
      <button data-step="1" aria-label="Увеличить SPD на 1, ${context}" title="+1 SPD">${icon('plus')}</button>
    </div>`;
  }

  function updateSpeedButtons(row, unit) {
    const min = unit.swift && Number.isInteger(unit.base) ? Math.ceil(unit.base / 4) : 0;
    const invalid = !Number.isInteger(unit.plus);
    row.querySelector('[data-step="-1"]').disabled = invalid || unit.plus <= min;
    row.querySelector('[data-step="1"]').disabled = invalid || unit.plus >= MAX_PLUS;
  }

  function stepSpeed(row, delta) {
    if (row.querySelector(`[data-step="${delta}"]`).disabled) return;
    const input = row.querySelector('[data-field="plus"]');
    guide.detach(input);
    input.value = Number(input.value) + delta;
    calculate();
    if (document.activeElement === input) input.select();
  }

  function setTeamSpeed(target) {
    const allies = config.teams[0].units;
    if (!allies.length) return;
    let values;
    try {
      values = SwTune.teamPlusAtSpeed(config, target);
    } catch (error) {
      modal(`Не удалось выставить ${target} SPD`, `<p>${escape(error.message)}</p><p>Скорости команды остались без изменений.</p>`);
      return;
    }
    // A guide-created opponent may still be mirroring the first ally.
    const opponent = $('.team[data-side="1"] [data-slot="0"] [data-field="plus"]');
    if (opponent && allies[0].plus !== values[0]) guide.detach(opponent);
    values.forEach((plus, i) => { allies[i].plus = plus; });
    render();
    $(`[data-speed="${target}"]`).focus({preventScroll:true});
  }

  function durationOptions(value) {
    return '<option value="off">Нет</option>' + [1,2,3].map(n =>
      `<option value="${n}" ${n === value ? 'selected' : ''}>${duration(n)}</option>`).join('');
  }

  function buffControls(u, context) {
    return `<div class="effects">
      <div>База ${field('base',u.base,context)}</div>
      <div><span>ATB от навыка${info('boost')}</span>${field('boost',u.boost ?? 0,context)}</div>
      <div class="buff-setting">
        <span>Баф SPD${info('buffTurns')}</span>
        <select data-field="buffTurns" aria-label="Даёт баф SPD на первом ходу, ${context}">
          ${durationOptions(u.buffTurns)}
        </select>
      </div>
      <div>
        <span>Артефакты${info('artifact')}</span>${field('artifact', u.artifact ?? 0, context)}
      </div>
      <div class="preview">С бафом <output>—</output></div>
    </div>
    <div class="effect-targets"></div>`;
  }

  function memberLabel(side, slot, showSide = false) {
    const list = config.teams[side].units;
    const text = list[slot].name.trim();
    if (!text) return 'Монстр №' + (slot + 1);
    const duplicate = list.some((v, i) => i !== slot && v.name.trim() === text);
    const both = showSide && config.teams[1 - side].units.some(v => v.name.trim() === text);
    return text + (duplicate ? ' №' + (slot + 1) : '') + (both ? (side ? ' (соперник)' : ' (союзник)') : '');
  }

  function targetLabel(target, source, all = 'Всем') {
    if (!target) return all;
    const { side, slot } = target;
    if (source === config.teams[side].units[slot] || (side === source.side && slot === source.slot)) return 'Себе';
    return memberLabel(side, slot, source.side != null);
  }

  function updateTargets(row, u) {
    const box = row.querySelector('.effect-targets');
    function control(field, label, all) {
      const target = u[field];
      const text = escape(targetLabel(target, u, all));
      const portrait = target ? emblem(config.teams[target.side].units[target.slot]) : '';
      return `<button data-action="target" data-target="${field}" aria-haspopup="dialog"
        aria-label="Цель ${label} для ${escape(u.name)} — ${text}">
        ${label} → ${portrait}<span>${text}</span>${icon('chevron')}</button>`;
    }
    const atb = Number.isFinite(u.boost) && u.boost !== 0;
    const html = (atb ? control('boostTarget', 'ATB', u.boost < 0 ? 'Всем врагам' : 'Всем') : '')
      + (u.buffTurns ? control('buffTarget', 'SPD', 'Всем') : '')
      + (u.slowTurns ? control('slowTarget', 'Замедление', 'Всем врагам') : '');
    if (box.rendered !== html) {
      box.innerHTML = html;
      box.rendered = html;
    }
  }

  function enemyTarget(u, field) {
    return field === 'slowTarget' || (field === 'boostTarget' && u.boost < 0);
  }

  function chooseTarget(side, slot, field, skill) {
    selectedUnit = { side, slot, field, skill };
    const source = config.teams[side].units[slot];
    const enemy = enemyTarget(source, field);
    const recipientSide = enemy ? 1 - side : side;
    const list = config.teams[recipientSide].units;
    const selected = skill ? null : source[field]?.slot ?? -1;
    function option(i, image, title) {
      return `<button data-action="set-target" data-recipient="${i}" aria-pressed="${selected === i}">
        ${image}<span>${escape(title)}</span>${selected === i ? icon('check') : ''}</button>`;
    }
    const all = skill ? '' : option(-1, icon('grid'), enemy ? 'Всем противникам' : 'Всей команде');
    const choices = list.map((u, i) =>
      option(i, emblem(u), u === source ? 'Себе' : memberLabel(recipientSide, i)));
    const title = skill ? `S${skill.slot} · ${skill.name}` : field === 'slowTarget' ? 'Кого замедлить?' :
      field === 'buffTarget' ? 'Кому дать баф SPD?' : enemy ? 'Кому снизить ATB?' : 'Кому залить ATB?';
    const prompt = skill ? `<p>Кому дать ${escape(skillSummary(skill, true))}?</p>` : '';
    modal(title, `${prompt}<div class="target-options side-${recipientSide}">${all}${choices.join('')}</div>`);
  }

  function needsAlly(skill) {
    return Object.values(skill.effects).some(e => e.target === 'ally');
  }

  function skillSummary(skill, choosing = false, boost = skill.effects.boost?.value, hammer) {
    if (skill.effects.hammer) return hammer === 3 ? 'GREAT · ATK, DEF и щит всей команде на 3 хода' :
      'ATK и DEF всей команде на 2 хода. Вариант GREAT выбирается в окне монстра';
    const labels = { all: 'Всей команде', self: 'Себе', ally: 'Союзнику' };
    const groups = new Map();
    for (const [field, { value, target }] of Object.entries(skill.effects)) {
      if (choosing && target !== 'ally') continue;
      if (!groups.has(target)) groups.set(target, []);
      groups.get(target).push(field === 'extraTurn' ? 'дополнительный ход' :
        field === 'boost' ? `${signedPercent(boost)} ATB` : `баф SPD на ${duration(value)}`);
    }
    return [...groups].map(([target, parts]) =>
      (choosing ? '' : labels[target] + ' — ') + parts.join(' и ')).join(' · ');
  }

  function skillButtons(u) {
    const skills = SwBattle.allySkillsFor(u.monsterId);
    const passive = SwPassives.definition(u);
    if (!skills.length && !passive) return '';
    const badge = passive ? `<button type="button" class="skill-choice passive-choice" data-action="passive"
      aria-label="Пассивка · ${escape(u.name)}" aria-description="${passive.hint}" aria-pressed="${!u.passiveOff}"
      data-hint="${passive.hint}&#10;Нажми для переключения">
      <img src="skill-icons/${passive.id}.png" width="32" height="32" alt=""><span aria-hidden="true">П</span>
    </button>` : '';
    return `<div class="unit-skills" role="group" aria-label="Навыки ${escape(u.name)}">${skills.map(skill =>
      `<button type="button" class="skill-choice" data-action="skill" data-skill="${skill.skillId}"
        aria-label="${escape(u.name)} · S${skill.slot} · ${escape(skill.name)}">
        <img src="skill-icons/${skill.skillId}.png" width="32" height="32" alt="">
        <span aria-hidden="true">S${skill.slot}</span>
      </button>`).join('')}${badge}</div>`;
  }

  function updateSkills(row, unit, side, slot, lockHint) {
    const passive = row.querySelector('.passive-choice');
    passive?.setAttribute('aria-pressed',String(!unit.passiveOff));
    const buttons = row.querySelectorAll('[data-skill]');
    if (!buttons.length) return;
    const skills = SwBattle.allySkillsFor(unit.monsterId);
    for (const button of buttons) {
      const skill = skills.find(s => s.skillId === +button.dataset.skill);
      const active = SwBattle.matchesSkill(unit, { side, slot }, skill);
      const locked = !!lockHint && !!skill.effects.buffTurns;
      const targeted = needsAlly(skill);
      const summary = skillSummary(skill, false, active ? unit.boost : undefined, unit.hammer);
      if (skill.boostLevels) {
        const select = row.querySelector(`[data-boost-level="${skill.skillId}"]`);
        select.parentElement.hidden = !active;
        if (active) select.value = String(unit.boost);
      }
      const action = locked ? lockHint : active ? 'Нажми, чтобы снять' :
        targeted ? 'Выбрать цель' : 'Применить на первом ходу';
      button.setAttribute('aria-pressed', active);
      button.setAttribute('aria-disabled', locked);
      if ((targeted && !active) || locked) button.setAttribute('aria-haspopup', 'dialog');
      else button.removeAttribute('aria-haspopup');
      button.setAttribute('aria-description', `${summary}. ${action}`);
      const levels = skill.boostLevels ? '\nПрокачка навыка — в окне «Руны и эффекты»' : '';
      button.dataset.hint = `S${skill.slot} · ${skill.name}\n${summary}${levels}\n${action}`;
    }
  }

  function selectSkill(side, slot, skill, target) {
    const source = { side, slot };
    const unit = config.teams[side].units[slot];
    if (SwBattle.matchesSkill(unit, source, skill)) SwBattle.clearSkill(unit);
    else if (!target && needsAlly(skill)) {
      return chooseTarget(side, slot, null, skill);
    } else SwBattle.applySkill(config, source, skill.skillId, target);
    const row = $(`.team[data-side="${side}"] .unit[data-slot="${slot}"]`);
    row.querySelector('[data-field=boost]').value = fmt(unit.boost);
    row.querySelector('[data-field=slowTurns]').value = unit.slowTurns || 'off';
    calculate(true);
  }

  const chillingOptions = { off: 'Выкл.', none: 'Вкл.', will: 'Will', shield: 'Shield', both: 'Will + Shield' };
  function chillingControls(u, context) {
    if (u.monsterId !== CHILLING) return '';
    return `<div class="chilling">
      <label>Пассивка
        <select data-field="chilling" aria-label="Стартовые бафы для пассивки Chilling, ${context}">
          ${Object.entries(chillingOptions).map(([v, title]) =>
            `<option value="${v}" ${u.chilling === v ? 'selected' : ''}>${title}</option>`).join('')}
        </select>
      </label>
      <span class="passive-start"></span>
    </div>`;
  }

  function effectIcon(type, hint) {
    const graphic = type === 'spd-up' ? '<img src="spd-up.png" alt="">' : icon(type);
    return `<span class="effect-icon ${type}" role="img" aria-label="${escape(hint)}" title="${escape(hint)}">${graphic}</span>`;
  }

  // In the editor these describe the skill. In the turn strip, show it
  // only on the action that actually casts it.
  function skillEffects(u, frame) {
    const effects = [];
    const amount = frame ? frame.boost / 1000 : u.boost;
    const up = frame ? frame.cast : u.buffTurns;
    const down = frame ? frame.slowCast : u.slowTurns;
    function add(type, text, target, all, compact) {
      const who = targetLabel(target, u, all);
      const hint = text + ' → ' + who;
      const mark = effectIcon(type,hint);
      const suffix = target ? ' → ' + escape(who) : '';
      effects.push({ type, hint, mark, who, compact:mark + escape(compact) + suffix });
    }
    if (Number.isFinite(amount) && amount) {
      add(amount > 0 ? 'atb-up' : 'down', (amount > 0 ? 'Залив ATB ' : 'Снижение ATB ') + signedPercent(amount),
        u.boostTarget, amount > 0 ? 'Всем' : 'Всем врагам', signedPercent(amount));
    }
    if (up) add('spd-up','Баф SPD на ' + duration(up),u.buffTarget,'Всем',up + ' х.');
    if (down) add('spd-down',`Замедление SPD −${SPD_DOWN}% на ${duration(down)}`,u.slowTarget,'Всем врагам',down + ' х.');
    return effects;
  }

  // Show incoming allied effects once per recipient, even on the caster.
  // Multiple ATB skills land on separate ticks, so keep their amounts separate.
  function receivedEffects(team, side, slot) {
    const effects = [];
    function badge(type, hint, value) {
      const mark = effectIcon(type,hint);
      effects.push({ hint, mark, compact:mark + escape(value) });
    }
    const boosts = [];
    for (const [index, caster] of team.units.entries()) {
      if (Number.isFinite(caster.boost) && caster.boost > 0 && targets(caster.boostTarget,side,slot)) {
        boosts.push({ from:memberLabel(side,index), amount:signedPercent(caster.boost) });
      }
    }
    if (boosts.length) {
      const hint = boosts.map(b => `Залив ATB ${b.amount} от ${b.from}`).join(' · ');
      badge('atb-up',hint,boosts.length === 1 ? boosts[0].amount : `×${boosts.length}`);
    }
    const source = SwBattle.buffSource(team);
    if (source && targets(source.buffTarget,side,slot)) {
      const from = memberLabel(side,team.units.indexOf(source));
      badge('spd-up',`Баф SPD на ${duration(source.buffTurns)} от ${from}`,source.buffTurns + ' х.');
    }
    return effects;
  }

  function updateEffectSummary(row, u, side, slot) {
    const skills = skillEffects(u);
    const effects = receivedEffects(config.teams[side],side,slot)
      .concat(skills.filter(e => e.type === 'down' || e.type === 'spd-down'));
    const extra = [];
    if (u.extraTurn) extra.push('Доп. ход');
    if (u.hammer === 3) extra.push('GREAT');
    if (u.hammer === 2) extra.push('ATK + DEF');
    const passive = SwPassives.definition(u);
    if (passive && (!u.hammer || u.passiveOff)) extra.push(u.passiveOff ? 'Пассивка выкл.' : passive.speed ? `+${passive.speed} SPD` :
      u.monsterId === SwPassives.MIRIAM ? 'Баф SPD +10 п. п.' : '+5 SPD за баф');
    const runes = SwTicks.startingRunes(u);
    if (runes.will) extra.push('Will');
    if (runes.shield) extra.push('Shield');
    if (u.leadOverride != null) extra.push(u.leadOverride === 0 ? 'Без лидерки' : `Лидер ${fmt(u.leadOverride)}%`);
    if (Number.isFinite(u.artifact) && u.artifact > 0) extra.push(`Арт. +${u.artifact}%`);
    if (u.monsterId === CHILLING && u.chilling === 'none') extra.push('Пассивка');
    const text = [...effects.map(e => e.hint), ...extra].join(' · ');
    const summary = row.querySelector('.effect-summary');
    const compact = effects.length + extra.length > 2;
    const active = row.querySelector('[data-skill][aria-pressed=true] span');
    const badges = effects.map(e => effects.length > 2 ? e.mark : e.compact);
    if (active) badges.unshift(active.textContent);
    const notes = compact && extra.length > 1 ? [`ещё ${extra.length}`] : extra;
    summary.innerHTML = [...badges,...notes.map(escape)].map(item => `<span>${item}</span>`).join(' ');
    if (!summary.innerHTML) summary.innerHTML = `<span class="base-note">База ${escape(u.base)}</span>`;
    summary.title = text;
    const settings = [...skills.map(e => e.hint), ...extra].join(' · ');
    row.querySelector('.effects-toggle').title = settings || 'Лидер, база, изменение шкалы хода, эффекты SPD и артефакты';
  }

  // Use the simulator's effective state for this recipient, including
  // ticks when nobody acts. Passive stacks alone never produce SPD UP.
  function activeSpeed(f, i, compact = false) {
    const left = f.remaining[i] || f.slowed[i];
    const stacks = f.stacks[i];
    const u = run.units[i];
    const bonus = passiveBonus(u,stacks);
    const detail = u.elsharion && bonus ? `Бафов команды — ${stacks} · +${bonus} SPD` :
      u.flatPassive ? `Шумар при полном HP · +${bonus} SPD` : '';
    const note = detail ? `<small class="passive-stat" title="${detail}">+${bonus} SPD</small>` : '';
    if (!left && (compact || (!stacks && !bonus))) return note;
    const down = f.slowed[i] > 0;
    const pct = signedPercent(down ? -SPD_DOWN : u.buffPercent);
    const aura = u.miriam && f.remaining[i] ? ' · Мириам' : '';
    const hint = `${down ? 'Замедление' : 'Баф'} SPD ${pct} · ещё ${duration(left)}${aura}`;
    const mark = left ? effectIcon(down ? 'spd-down' : 'spd-up',hint) : '';
    if (compact) return `<small class="table-buff${down ? ' slowed' : ''}">${mark}${duration(left)}</small>${note}`;
    const turns = left ? ` (${pct}) · ещё ${duration(left)}` : '';
    const passive = detail ? ' · ' + detail : stacks ? ` · бафов ${stacks}` : '';
    return `<small class="active-buff${down ? ' slowed' : ''}">${mark}${fmt(frameSpeed(u,f,i))} SPD${turns}${aura}${passive}</small>`;
  }

  function togglePassive(unit) {
    if (unit.passiveOff) delete unit.passiveOff;
    else unit.passiveOff = true;
  }

  function hammerPreview(draft, result, side, slot) {
    if (!result) return '';
    const preview = SwTune.hammerPreview(draft, result, side, slot);
    if (!preview) return '';
    if (preview.tick === null) return 'В первых 16 ходах нет тика после S2 Мириам.';
    if (!preview.targets.length) return 'В этой команде GREAT не меняет SPD. Щит влияет на скорость через пассивки Эльцариона и Чиллинга.';
    const great = draft.teams[side].units[slot].hammer === 3;
    const value = (n,chosen) => chosen ? `<b class="green">${fmt(n)}</b>` : fmt(n);
    const rows = preview.targets.map(t => {
      const speed = t.normal === t.great ? `оба варианта — ${fmt(t.normal)}` :
        `S2 — ${value(t.normal,!great)}, GREAT — ${value(t.great,great)}`;
      return `<div>${escape(memberLabel(side,t.slot))} · ${speed} SPD${t.alreadyMoved ? ' (первый ход уже был)' : ''}</div>`;
    });
    return `<b>После S2 Мириам · тик ${preview.tick}</b>${rows.join('')}`;
  }

  function passiveControls(unit,team) {
    const passive = SwPassives.definition(unit);
    const hammer = unit.monsterId === SwPassives.MIRIAM ? `<label>S2 Мириам
      <select data-field="hammer">
        <option value="0">Не применять</option>
        <option value="2">Обычный · 2 хода</option>
        <option value="3">GREAT · 3 хода</option>
      </select></label><div class="hammer-preview" aria-live="polite"></div>` : '';
    const check = (key,title) => `<label><input type="checkbox" data-field="${key}" ${unit[key] ? 'checked' : ''}>${title}</label>`;
    const hasElsharion = team.units.some(u => u.monsterId === SwPassives.ELSHARION);
    const runes = hasElsharion || team.units.some(u => u.monsterId === CHILLING) ? `<fieldset>
      <legend>Стартовые бафы от рун</legend>
      ${hasElsharion || unit.monsterId === CHILLING ? check('will','Will · себе на 1 ход') : ''}
      ${check('runeShield','Shield · команде на 3 хода')}
      <small>Один щит от рун на каждого. Повторные комплекты не добавляют бафов.${unit.monsterId === CHILLING ? ' Если выбрал Will или Shield в пассивке, повторно отмечать их не нужно.' : ''}</small>
    </fieldset>` : '';
    if (!passive && !runes) return '';
    return `<div class="passive-controls">
      ${passive ? '<p class="passive-hint"></p>' : ''}
      ${hammer}${runes}</div>`;
  }

  function setExpanded(row, unit, open) {
    if (open) expanded.add(unit);
    else expanded.delete(unit);
    row.querySelector('.unit-settings').hidden = !open;
  }

  function row(u, side, slot) {
    const context = `${side ? 'соперник' : 'команда'}, №${slot + 1}`;
    const localName = SwCatalog.savedForm(u.monsterId)?.nameRu;
    const fullName = escape(localName && localName !== u.name ? u.name + ' · ' + localName : u.name);
    const open = expanded.has(u);
    return `<div class="unit columns" data-slot="${slot}">
      <div class="unit-identity">
        <span class="rank">${slot+1}</span>
        <button class="unit-name" data-action="edit" aria-haspopup="dialog"
          aria-label="Руны и эффекты, ${fullName}, ${context}" title="${fullName} · Руны и эффекты">
          ${emblem({ ...u, side, slot })}
          <span class="identity"><span class="name-line"><span class="unit-title">${escape(u.name)}</span></span>
            <small class="mobile-speed"></small>
            <small class="effect-summary"></small></span>
        </button>
        ${skillButtons(u)}
      </div>
      ${speedControl(u, context)}
      <label class="switch"><input type="checkbox" data-field="swift" aria-label="Swift, ${context}" aria-description="${hints.swift[1]}" ${u.swift ? 'checked' : ''}>
        <span><img src="swift.png" width="23" height="23" alt=""></span><small>Swift</small></label>
      <button class="speed" data-action="details" aria-label="Расчёт SPD, ${context}">—</button>
      <button class="effects-toggle more" data-action="edit" aria-haspopup="dialog"
        aria-label="Настроить, ${fullName}, ${context}">${icon('sliders')}${icon('right')}</button>
      <div class="unit-settings" ${open ? '' : 'hidden'}>
        ${buffControls(u,context)}
        <div class="unit-bonuses">
          ${SwBattle.allySkillsFor(u.monsterId).filter(s => s.boostLevels).map(s =>
            `<label hidden>Прокачка S${s.slot}
              <select data-boost-level="${s.skillId}" aria-label="Прокачка S${s.slot}, ${context}">
                ${s.boostLevels.map((value, i, levels) =>
                  `<option value="${value}">${i === 0 ? 'Без прокачки' : i === levels.length - 1 ? 'Макс.' : 'Улучшение ' + i} · ${signedPercent(value)}</option>`).join('')}
              </select>
            </label>`).join('')}
          ${unitLeaderSelect(u,context)}
          <label title="Снижает SPD соперника после первого хода этого монстра">
            Замедление −${SPD_DOWN}%
            <select data-field="slowTurns" aria-label="Замедление SPD, ${context}">${durationOptions(u.slowTurns)}</select>
          </label>
          ${chillingControls(u,context)}
          ${u.extraTurn || SwBattle.allySkillsFor(u.monsterId).some(s => s.effects.extraTurn)
            ? `<label><input type="checkbox" data-field="extraTurn" ${u.extraTurn ? 'checked' : ''}>Доп. ход на том же тике</label>` : ''}
        </div>
      </div>
    </div>`;
  }

  function speedPresets(team) {
    return `<div class="speed-presets" role="group" aria-label="Боевая скорость всех союзников">
      <span>SPD в бою</span>
      ${[239,286].map(speed => {
        const tick = Math.ceil(FULL / (speed * RATES[config.mode]));
        const hint = `Выставить всей команде ${speed} SPD в бою. Без эффектов шкала заполнится на ${tick}-м тике.`;
        return `<button data-speed="${speed}" title="${hint}" aria-label="${hint}" ${team.units.length ? '' : 'disabled'}>
          <b>${speed} <small>SPD</small></b><span>${tick}-й тик</span>
        </button>`;
      }).join('')}
    </div>`;
  }

  function renderTeams() {
    hideHint();
    $('.team-actions [data-action="clear"]').disabled = !config.teams.some(team => team.units.length);
    document.querySelectorAll('[data-mode]').forEach(btn =>
      btn.setAttribute('aria-pressed', btn.dataset.mode === config.mode));
    $('#teams').innerHTML = config.teams.map((team, side) => {
      const title = config.mode === 'rta' ? (side ? 'Второй пик' : 'Первый пик') :
        (side ? 'Соперник' : 'Моя команда');
      return `<section class="team card side-${side}" data-side="${side}">
        <div class="team-top">
          <h2>${icon(side ? 'shield' : 'team')}${title}</h2>
          ${side ? '' : speedPresets(team)}
          <div class="bonuses">${leaderSelect(team.lead, title)}</div>
        </div>
        ${team.units.length ? `<div class="column-titles columns">
          <span>Монстр</span><span class="rune-label">+SPD с рун${info('plus')}</span><span class="swift-label">Swift${info('swift')}</span>
          <span title="Скорость в бою">В бою</span>
        </div>` : ''}
        ${team.units.map((unit,slot) => row(unit,side,slot)).join('')}
        <div class="team-foot">
          ${team.units.length < MAX_UNITS ? `<button data-action="add" class="add">${icon('plus')}Добавить<span> монстра</span></button>` : ''}
          ${side && team.units.length < MAX_UNITS ? `<button data-action="threat">${icon('speed')}<span>Враг по скорости</span></button>` : ''}
        </div>
      </section>`;
    }).join('');
    $('.side-0 .team-foot').append(tuneButton);
  }

  function readNumber(key, text) {
    const v = text.trim().replace(',', '.').replace(/^−/, '-');
    const [title, min, max, decimal] = fields[key];
    const digits = min < 0 ? v.replace(/^[+-]/, '') : v;
    const valid = decimal ? /^\d+(\.\d{0,2})?$/.test(digits) : /^\d+$/.test(digits);
    if (!valid || Number(v) < min || Number(v) > max) {
      throw new RangeError(`${title} — ${decimal ? 'число' : 'целое число'} от ${min} до ${max}${decimal ? '% с точностью до сотых' : ''}.`);
    }
    return Number(v);
  }

  function calculate(resetView = false, inputField = null) {
    run = null;
    const empty = !config.teams.some(team => team.units.length);
    let issue = '';
    for (const section of document.querySelectorAll('.team')) {
      const side = +section.dataset.side;
      const team = config.teams[side];
      if (side === 1) guide.sync();
      for (const input of section.querySelectorAll('.bonuses select, .number input')) {
        const key = input.dataset.field;
        const unit = input.closest('.unit');
        const target = unit ? team.units[unit.dataset.slot] : team;
        input.removeAttribute('aria-invalid');
        try {
          target[key] = readNumber(key, input.value);
          if (key === 'boost' && target.boostTarget &&
              (!target.boost || target.boostTarget.side !== (target.boost < 0 ? 1 - side : side))) {
            delete target.boostTarget;
          }
        } catch (e) {
          input.setAttribute('aria-invalid', 'true');
          target[key] = input.value;
          issue ||= e.message;
        }
      }
      const source = SwBattle.buffSource(team);
      for (const row of section.querySelectorAll('.unit')) {
        const slot = +row.dataset.slot;
        const u = team.units[slot];
        const extra = row.querySelector('[data-field=extraTurn]');
        if (extra) extra.checked = !!u.extraTurn;
        row.querySelector('.switch').title = `Swift · ${u.swift ? 'включён' : 'выключен'} · +25% базовой SPD. Нажми, чтобы ${u.swift ? 'отключить' : 'включить'}.`;
        const buffSelect = row.querySelector('[data-field=buffTurns]');
        buffSelect.disabled = !!source && u !== source;
        buffSelect.value = u.buffTurns || 'off';
        const hint = buffSelect.disabled
          ? `Баф SPD уже даёт ${memberLabel(side,team.units.indexOf(source))}. Сначала отключи его у этого монстра.`
          : hints.buffTurns[1];
        buffSelect.title = buffSelect.disabled ? hint : '';
        buffSelect.setAttribute('aria-description', hint);
        updateSkills(row, u, side, slot, buffSelect.disabled ? hint : '');
        row.querySelector('[data-field="leadOverride"] option[value="team"]').textContent = `Как у команды (${fmt(team.lead)}%)`;
        updateSpeedButtons(row, u);
        updateTargets(row, u);
        updateEffectSummary(row, u, side, slot);
        if (row.querySelector('.unit-settings [aria-invalid]')) setExpanded(row, u, true);
        const output = row.querySelector('.speed');
        row.querySelector('.mobile-speed').textContent = '';
        const preview = row.querySelector('.preview output');
        const passive = row.querySelector('.passive-start');
        if (passive) passive.textContent = '';
        output.textContent = '—';
        preview.textContent = '—';
        preview.removeAttribute('title');
        output.removeAttribute('title');
        if (section.querySelector('.bonuses [aria-invalid]') || row.querySelector('[aria-invalid]')) continue;
        try {
          const { speed, raw } = speedParts(u,team);
          output.textContent = speed;
          output.title = `До округления ${fmt(raw)}. Открыть расчёт`;
        } catch (e) {
          row.querySelector('.plus input').setAttribute('aria-invalid', 'true');
          issue ||= e.message;
        }
      }
    }
    $('#error').hidden = !issue;
    $('#dock').hidden = !!issue || empty;
    $('.team-actions [data-action="save"]').disabled = !!issue || empty || session.practice;
    document.querySelectorAll('.conflict').forEach(el => el.classList.remove('conflict'));
    $('#empty').hidden = !empty || !!issue;
    $('#output').hidden = empty || !!issue;
    if (issue || empty) {
      $('#error').textContent = issue;
      if (!issue) remember(inputField);
      guide.update(issue);
      return;
    }
    run = simulate(config);
    renderSpeeds();
    for (const row of document.querySelectorAll('#teams .unit')) {
      const swift = row.querySelector('[data-field=swift]').checked;
      row.querySelector('.mobile-speed').textContent = row.querySelector('.speed').textContent + ' SPD' + (swift ? ' · Swift' : '');
    }
    insight = SwWorkspace.inspect(config, run);
    remember(inputField);
    if (resetView) selectedTurn = selectedTick = null;
    if (selectedTick !== null) selectedTick = Math.min(selectedTick, run.frames.length - 1);
    // A skill can land on a tick where nobody gets a turn.
    const firstCast = run.turns.find(f => f.boost && run.units[f.actor].boostTarget)
      ?? run.turns.find(f => f.cast || f.boost || f.slowCast);
    const focus = run.turns[selectedTurn ?? insight.position];
    display(selectedTick ?? focus?.tick ?? (firstCast && run.frames[firstCast.tick + 1]?.tick) ?? run.turns[0].tick);
    renderAdvice();
    guide.update();
  }

  function renderSpeeds() {
    run.units.forEach((unit, i) => {
      const row = $(`.team[data-side="${unit.side}"] [data-slot="${unit.slot}"]`);
      const start = frameSpeed(unit,run.frames[0],i);
      const speed = row.querySelector('.speed');
      if (unit.passive || unit.elsharion || unit.flatPassive) {
        speed.textContent = start;
        speed.title = `Стартовая скорость с пассивкой · ${start} SPD. Открыть расчёт`;
        if (unit.passive) row.querySelector('.passive-start').textContent = `+${fmt(unit.passive.initial * unit.passive.bonus)} SPD`;
      }
      const active = run.frames.find(f => f.remaining[i]);
      const preview = row.querySelector('.preview output');
      preview.textContent = active ? fmt(frameSpeed(unit, active, i)) : '—';
      preview.title = active ? `На тике ${active.tick} с бафом +${unit.buffPercent}%${unit.miriam ? ' с учётом Мириам' : ''}` : 'Нет активного бафа SPD';
    });
  }

  const recipientNames = new Map([['Лушен','Лушену'],['Ечжи','Ечжи'],['Эльцарион','Эльцариону']]);
  function renderAdvice() {
    const { status, enemy, ally, increase, tieIncrease, position, gap } = insight;
    const soloSide = config.teams[0].units.length ? 1 : 0;
    const text = {
      clear: ['check', 'Порядок сохранён', 'Все союзники успевают до соперника.'],
      allyTie: ['warn', 'Порядок зависит от приоритета', 'Шкалы союзников равны. Первым ходит тот, кто выше в списке.'],
      tie: ['warn', 'Без вклина благодаря приоритету', 'При равных шкалах в расчёте первой ходит верхняя команда.'],
      solo: ['info', 'Одна сторона', soloSide ? 'Добавь соперника для проверки вклина.' : 'Добавь монстра в свою команду.'],
      unknown: ['info', 'Соперник ещё не ходил', 'Показаны первые 16 ходов.'],
    };
    let [glyph,title,note] = text[status] || ['warn'];
    let action = 'save', cta = icon('save') + 'Сохранить пачку';
    if (status === 'solo') {
      action = 'add-other';
      cta = icon('plus') + (soloSide ? 'Добавить соперника' : 'Добавить союзника');
    }
    if (status === 'cut' || status === 'order') {
      const a = run.units[ally], b = run.units[enemy.actor];
      title = status === 'order' ? `${actorName(b)} ходит раньше плана` :
        `${actorName(b)} ${position ? 'вклинивается' : 'забирает первый ход'}`;
      const diff = Number((gap/1000).toFixed(2));
      note = `Тик ${enemy.tick} · ${name(a)} отстаёт на ${diff ? fmt(diff) : 'менее 0,01'} п. п.`;
      if (insight.earlierTick) note += ` С прибавкой успеет походить на тике ${insight.earlierTick}.`;
      if (tieIncrease) note += ` При +${tieIncrease} SPD решает приоритет.`;
      const row = $(`.team[data-side="0"] [data-slot="${a.slot}"]`);
      row.classList.add('conflict');
      action = increase ? 'apply' : 'tune';
      const recipient = recipientNames.get(memberLabel(a.side,a.slot));
      cta = increase ? icon('plus') + (recipient ? `Добавить ${recipient} ${increase} SPD` :
        `${name(a)} · добавить ${increase} SPD`) : icon('speed') + 'Подобрать SPD';
      if (!increase) note += ' Проверь порядок строк и скорость первого монстра.';
    }
    if (action === 'save' && session.practice) {
      action = 'retry';
      cta = icon('reset') + 'Начать заново';
    }
    const report = `<div class="report ${status}">${icon(glyph)}<div><b>${title}</b><p>${note}</p></div></div>`;
    const button = `<button class="btn ${action === 'apply' ? 'primary' : ''}" data-action="${action}">${cta}</button>`;
    $('#advice').innerHTML = report + button;
    $('#dock').innerHTML = `<div>${report}<a href="#results">Ходы ${icon('right')}</a></div>${button}`;
  }

  // The results panel changes width when it moves below the teams.
  // Repaginate the current frame without repeating the simulation or losing extra turns.
  const turns = $('#turns');
  new ResizeObserver(([entry]) => {
    const width = entry.contentRect.width;
    if (!width || !run) return;
    const size = Math.max(3, Math.min(8, Math.floor(width / 112)));
    if (size === pageSize) return;
    pageSize = size;
    const focused = turns.contains(document.activeElement);
    renderOrder(run.turns[selectedTurn] ?? run.frames[+$('#scrub').value]);
    if (focused) turns.querySelector('[aria-pressed=true]')?.focus({ preventScroll:true });
  }).observe(turns);

  function renderOrder(current) {
    const index = current.actor === -1 ? run.turns.findIndex(f => f.tick >= current.tick) : run.turns.indexOf(current);
    page = Math.floor(Math.max(0,index) / pageSize);
    const start = page * pageSize;
    const end = Math.min(start + pageSize, run.turns.length);
    const range = start + 1 === end ? end : `${start + 1}–${end}`;
    $('#page').textContent = `${range} из ${run.turns.length}`;
    $('[data-action="back"]').disabled = !page;
    $('[data-action="forward"]').disabled = end === run.turns.length;
    turns.style.setProperty('--count', end - start);
    turns.innerHTML = run.turns.slice(start,end).map((f,i) => {
      const u = run.units[f.actor];
      const effects = skillEffects(u,f);
      const cast = effects.map(e => ' · ' + escape(e.hint)).join('');
      const hint = `${i + start + 1}. ${name(u)} · ${u.side ? 'соперник' : 'союзник'} · тик ${f.tick}${f.extra ? ' · дополнительный ход' : ''}${cast}`;
      return `<button class="turn side-${u.side}" title="${hint}" aria-label="${hint}" data-turn="${i+start}"
        aria-pressed="${current === f}">${emblem(u)}<b>${name(u)}</b>
        <span>${f.extra ? '↻ ' : ''}Тик ${f.tick}<span class="turn-effects">${effects.map(e => e.mark).join('')}</span></span></button>`;
    }).join('');
  }

  function actorName(u) {
    return escape(memberLabel(u.side, u.slot, true));
  }

  function atbBreakdown(f, i) {
    const u = run.units[i];
    if (f.appliedATB?.side !== u.side) return '';
    const source = run.units[f.appliedATB.source];
    if (!targets(source.boostTarget, u.side, u.slot)) return '';
    const change = f.appliedATB.deltas[i];
    const natural = frameSpeed(u, f, i) * RATES[config.mode];
    return `<small class="atb-change">${signedPercent(change / 1000)} от навыка · +${percent(natural)} от SPD</small>`;
  }

  function display(tick) {
    const f = run.turns[selectedTurn] ?? run.frames[tick];
    const last = run.frames.length - 1;
    const scale = Math.max(120_000, Math.ceil(Math.max(...f.bars) / 10000) * 10000);
    const scrub = $('#scrub');
    scrub.max = last;
    scrub.value = tick;
    scrub.style.setProperty('--pos', 100 * tick / last + '%');
    $('#tick').textContent = `${f.extra ? '↻ ' : ''}Тик ${tick}`;
    $('[data-action="prev"]').disabled = !tick;
    $('[data-action="next"]').disabled = tick === last;
    renderOrder(f);
    $('#bars').style.setProperty('--threshold', 100 * FULL / scale + '%');
    $('#bars').innerHTML = `<div class="axis"><span>100%</span></div>` +
      run.units.map((u,i) => `<div class="bar side-${u.side} ${i === f.actor ? 'moving' : ''}">
        <div class="bar-label" title="${name(u)} · ${fmt(frameSpeed(u, f, i))} SPD">
          ${emblem(u)}<span>${name(u)}</span>${i === f.actor ? '<small>Ходит</small>' : ''}</div>
        <div class="track"><div style="width:${100*f.bars[i]/scale}%"></div></div>
        <strong>${percent(f.bars[i])}</strong>

        ${activeSpeed(f,i)}
      </div>`).join('');

    let caption = tick === 0 ? 'Начало боя. Шкалы хода пусты.' : 'Пока никто не набрал 100% шкалы.';
    if (f.actor !== -1) {
      const u = run.units[f.actor];
      const effect = f.boost && tick < last ? ` На тике ${tick + 1} сработает ${f.boost > 0 ? 'залив' : 'снижение'} ATB от ${name(u)}.` : '';
      const reason = f.tie ? 'При равных шкалах решает приоритет.' : 'Шкалы показаны перед ходом.';
      const buff = f.cast ? ` Баф SPD → ${escape(targetLabel(u.buffTarget, u))} · ${duration(f.cast)}.` : '';
      const slow = f.slowCast ? ` Замедление −${SPD_DOWN}% → ${escape(targetLabel(u.slowTarget, u, 'Всем врагам'))} · ${duration(f.slowCast)}.` : '';
      caption = f.extra
        ? `<b>Дополнительный ход ${actorName(u)}.</b> Тот же тик, без прироста ATB и повторного применения навыка.`
        : `<b>Ходит ${actorName(u)}.</b> ${reason}${effect}${buff}${slow}`;
    }
    if (f.hammer) caption += f.hammer === 3 ? ' S2 Мириам · GREAT, ATK, DEF и щит на 3 хода.' : ' S2 Мириам · ATK и DEF на 2 хода.';
    if (f.appliedATB) {
      const source = run.units[f.appliedATB.source];
      caption = `<b>${atbLabel(source)}.</b> ${caption}`;
    }
    $('#caption').innerHTML = caption + run.units.map((unit,i) => {
      const detail = atbBreakdown(f,i);
      return detail ? `<br>${name(unit)} · ${detail}` : '';
    }).join('');
  }

  function followTick(tick) {
    selectedTurn = null;
    selectedTick = tick;
    display(tick);
  }
  function followTurn(index) {
    selectedTurn = index;
    selectedTick = null;
    display(run.turns[index].tick);
  }

  function modal(title, content, wide = false) {
    dialog.classList.toggle('wide', wide);
    $('#dialog-title').textContent = title;
    hideHint();
    $('#content').innerHTML = content;
    if (!dialog.open) dialog.showModal();
    $('#content').scrollTop = 0;
  }

  // The dialog edits a private copy. Esc and the close button never
  // mutate the live battle, its undo stack, or the user's saved packs.
  function editUnit(side, slot) {
    selectedUnit = { side, slot };
    const draft = structuredClone(config);
    const team = draft.teams[side], unit = team.units[slot];
    const original = config.teams[side].units[slot];
    const source = SwBattle.buffSource(team);
    const locked = source && source !== unit;
    const hint = locked ? `Баф SPD уже даёт ${source.name}.` : '';
    const template = document.createElement('template');
    template.innerHTML = row(unit, side, slot);
    const part = selector => template.content.querySelector(selector).outerHTML;
    modal('Руны и эффекты', `<div id="draft" class="side-${side}">
      <div class="person">${emblem(unit)}<b>${escape(unit.name)}</b><button data-action="replace">Заменить</button></div>
      <p>Введи зелёную прибавку из игры вместе со Swift.</p>
      ${advancedActive ? `<div class="edit-line">Базовая SPD ${fieldBase(unit)}</div>` : ''}
      <div class="edit-line">+SPD с рун ${part('.spd-stepper')}</div>
      <div class="edit-line">Swift ${part('.switch')}</div>
      ${skillButtons(unit)}
      <div class="skill-hint"></div>
      ${passiveControls(unit,team)}
      ${part('.unit-settings')}
      <p role="alert"></p>
      <div class="commit-line"><button class="btn primary" data-commit>Применить</button></div>
      <button class="btn" data-copy>${icon('copy')}${side ? 'Копировать в мою команду' : 'Копировать сопернику'}</button>
      <p class="copy-note"></p>
      <h3>Порядок в команде</h3>
      <div class="actions">
        <button data-action="up" ${slot ? '' : 'disabled'}>${icon('up')}Выше</button>
        <button data-action="down" ${slot===team.units.length-1 ? 'disabled' : ''}>${icon('down')}Ниже</button>
        <button class="remove" data-action="remove">${icon('remove')}Удалить</button>
      </div>
      <details><summary class="btn">${icon('calc')}Расчёт боевой SPD</summary>
        <div data-draft-formula></div></details>
    </div>`);
    const root = $('#draft');
    const scenarioFields = advancedActive ? advanced.unitFields(root, unit) : null;
    const field = key => root.querySelector(`[data-field="${key}"]`);
    function fieldBase(u) {
      return `<label class="number base"><input type="text" inputmode="numeric" maxlength="3"
        data-field="base" aria-label="Базовая SPD" value="${escape(u.base)}"></label>`;
    }
    const disclosure = root.querySelector('details');
    disclosure.addEventListener('toggle', () => {
      if (disclosure.open) disclosure.scrollIntoView({ block:'start' });
    });
    root.querySelector('.unit-settings').hidden = false;
    field('buffTurns').disabled = !!locked;
    field('buffTurns').setAttribute('aria-description', hint || hints.buffTurns[1]);
    let pending = null, copy;
    function refresh() {
      updateSpeedButtons(root,unit);
      updateSkills(root,unit,side,slot,hint);
      if (field('hammer')) field('hammer').value = String(unit.hammer || 0);
      const passiveHint = root.querySelector('.passive-hint');
      if (passiveHint) {
        passiveHint.textContent = (unit.passiveOff ? 'Пассивка выключена. ' : 'Пассивка включена. ') + SwPassives.definition(unit).hint;
      }
      const active = root.querySelector('[data-skill][aria-pressed=true]');
      root.querySelector('.skill-hint').textContent = pending ? 'Выбери цель навыка' :
        (active?.getAttribute('aria-description').split('. Нажми')[0] || hint);
      const targetsBox = root.querySelector('.effect-targets');
      function target(key, title, single = false) {
        const foe = !single && enemyTarget(unit,key);
        const recipients = foe ? 1 - side : side;
        const options = draft.teams[recipients].units.map((u,i) =>
          `<option value="${i}" ${!single && unit[key]?.slot === i ? 'selected' : ''}>${u===unit ? 'Себе' : escape(memberLabel(recipients,i))}</option>`);
        const first = single ? 'Выбери цель' : foe ? 'Все враги' : 'Вся команда';
        return `<label>${title}<select data-recipient-field="${key}"><option value="-1">${first}</option>${options.join('')}</select></label>`;
      }
      const html = pending ? target('skill','Цель навыка',true) :
        (unit.boost ? target('boostTarget',unit.boost < 0 ? 'Цель среза' : 'Цель залива') : '') +
        (unit.buffTurns ? target('buffTarget','Цель бафа') : '') +
        (unit.slowTurns ? target('slowTarget','Цель замедления') : '');
      if (targetsBox.rendered !== html) {
        targetsBox.innerHTML = html;
        targetsBox.rendered = html;
      }
      let warning = '';
      const preview = root.querySelector('.preview output');
      preview.textContent = '—';
      let result;
      try {
        result = simulate(draft);
        const index = result.units.findIndex(u => u.side === side && u.slot === slot);
        const frame = result.frames.find(f => f.remaining[index]);
        if (frame) preview.textContent = fmt(frameSpeed(result.units[index],frame,index));
      } catch (error) { warning = error.message; }
      const hammer = root.querySelector('.hammer-preview');
      if (hammer) hammer.innerHTML = hammerPreview(draft, result, side, slot);
      root.querySelector('[data-draft-formula]').innerHTML = speedSummary(side, slot, draft, result);
      preview.closest('.preview').hidden = preview.textContent === '—';
      root.querySelector('[role=alert]').textContent = warning;
      root.querySelector('[data-commit]').disabled = !!warning || !!pending;
      const note = root.querySelector('.copy-note');
      note.textContent = '';
      copy = null;
      if (!warning && !pending) {
        try {
          copy = SwBattle.opponentCopy(draft,side,slot);
          if (Object.values(SwPassives.targetFields).some(key => unit[key])) {
            note.textContent = 'Цель «Себе» перейдёт на копию. Остальные цели сохранят номер позиции на другой стороне.';
          }
        } catch (error) { note.textContent = error.message; }
      }
      root.querySelector('[data-copy]').disabled = !copy;
      note.hidden = !note.textContent;
    }
    function syncSkill() {
      field('boost').value = fmt(unit.boost);
      field('buffTurns').value = unit.buffTurns || 'off';
      field('slowTurns').value = unit.slowTurns || 'off';
      if (field('extraTurn')) field('extraTurn').checked = !!unit.extraTurn;
      pending = null;
      refresh();
    }
    root.addEventListener('input', event => {
      const input = event.target;
      const key = input.dataset.field, dest = input.dataset.recipientField;
      if (key === 'hammer') {
        if (+input.value) {
          SwBattle.applySkill(draft,{side,slot},15607);
          unit.hammer = +input.value;
        } else delete unit.hammer;
        return syncSkill();
      }
      if (key === 'will' || key === 'runeShield') {
        if (input.checked) unit[key] = true;
        else delete unit[key];
        return refresh();
      }
      if (['boost','slowTurns','buffTurns'].includes(key) && Number(input.value.replace(',','.'))) delete unit.hammer;
      if (dest === 'skill') {
        if (+input.value < 0) return;
        SwBattle.applySkill(draft, { side,slot }, pending.skillId, { side,slot:+input.value });
        return syncSkill();
      }
      if (dest) {
        if (+input.value < 0) delete unit[dest];
        else unit[dest] = { side:enemyTarget(unit,dest) ? 1-side : side, slot:+input.value };
      } else if (input.dataset.boostLevel) {
        field('boost').value = fmt(+input.value);
        unit.boost = +input.value;
      } else if (key === 'swift') unit.swift = input.checked;
      else if (key === 'extraTurn') {
        if (input.checked) unit.extraTurn = 1;
        else delete unit.extraTurn;
      } else if (key === 'leadOverride') {
        if (input.value === 'team') delete unit[key];
        else unit[key] = +input.value;
      } else if (key === 'chilling') unit[key] = input.value;
      else if (key === 'buffTurns') SwBattle.setBuffTurns(team,unit,+input.value || 0);
      else if (key === 'slowTurns') {
        unit[key] = +input.value || 0;
        if (!unit[key]) delete unit.slowTarget;
      } else if (key) {
        try {
          unit[key] = readNumber(key,input.value);
          input.removeAttribute('aria-invalid');
        } catch { unit[key] = input.value; input.setAttribute('aria-invalid','true'); }
        if (key === 'boost' && (!unit.boost || unit.boostTarget?.side !== (unit.boost < 0 ? 1-side : side))) delete unit.boostTarget;
      }
      refresh();
    });
    root.addEventListener('click', event => {
      const btn = event.target.closest('button');
      if (!btn) return;
      if (['up','down','replace'].includes(btn.dataset.action) &&
          (pending || JSON.stringify(unit) !== JSON.stringify(original))) {
        event.stopPropagation();
        const alert = root.querySelector('[role=alert]');
        alert.textContent = alert.textContent || (pending ? 'Сначала выбери цель или отмени выбор навыка.' :
          'Сначала примени изменения или закрой окно без сохранения.');
        alert.scrollIntoView({block:'center'});
        return;
      }
      if (btn.dataset.action === 'passive') {
        event.stopPropagation();
        togglePassive(unit);
        return refresh();
      }
      if (btn.dataset.step) {
        event.stopPropagation();
        field('plus').value = unit.plus + Number(btn.dataset.step);
        field('plus').dispatchEvent(new Event('input',{bubbles:true}));
      } else if (btn.dataset.skill) {
        event.stopPropagation();
        if (btn.getAttribute('aria-disabled') === 'true') return;
        const skill = SwBattle.allySkillsFor(unit.monsterId).find(s => s.skillId === +btn.dataset.skill);
        if (skill === pending) { pending = null; return refresh(); }
        if (SwBattle.matchesSkill(unit,{side,slot},skill)) SwBattle.clearSkill(unit);
        else if (needsAlly(skill)) {
          pending = skill;
          refresh();
          root.querySelector('[data-recipient-field]').focus();
          return;
        } else SwBattle.applySkill(draft,{side,slot},skill.skillId);
        syncSkill();
      } else if (btn.hasAttribute('data-copy') && copy) {
        event.stopPropagation();
        if (scenarioFields) {
          if (!scenarioFields(copy.uid)) return;
          config.teams[1-side].units.push(copy);
        } else SwBattle.addCopy(config, side, slot, copy);
        dialog.close();
        render();
        notify(`${unit.name} · копия добавлена в другую команду`);
      } else if (btn.hasAttribute('data-commit')) {
        if (scenarioFields && !scenarioFields()) return;
        const live = $(`.team[data-side="${side}"] [data-slot="${slot}"]`);
        if (unit.plus !== original.plus || unit.swift !== original.swift) guide.detach(live.querySelector('[data-field=plus]'));
        for (const key of Object.keys(original)) if (!(key in unit)) delete original[key];
        Object.assign(original,unit);
        dialog.close();
        render();
        if (advancedActive) return advanced.focusUnit(side, slot);
        $(`.team[data-side="${side}"] [data-slot="${slot}"] .unit-name`).focus({preventScroll:true});
      }
    });
    refresh();
  }

  function speedSummary(side, slot, config, run) {
    const team = config.teams[side];
    const u = run?.units.find(u => u.side === side && u.slot === slot);
    let summary = '<p>Заполни корректно параметры команд, чтобы увидеть расчёт.</p>';
    if (u) {
      const i = run.units.indexOf(u);
      const start = frameSpeed(u, run.frames[0], i);
      const active = run.frames.find(f => f.remaining[i]);
      const underBuff = active ? frameSpeed(u, active, i) : null;
      const afterHammer = u.elsharion || u.passive ? run.turns
        .filter(f => f.hammer && run.units[f.actor].side === side && run.frames[f.tick+1])
        .map(f => `<div><dt>После ${f.hammer === 3 ? 'GREAT' : 'S2'} Мириам · тик ${f.tick+1}</dt>
          <dd>${fmt(frameSpeed(u,run.frames[f.tick+1],i))} SPD</dd></div>`).join('') : '';
      const slow = run.frames.find(f => f.slowed[i]);
      const gain = RATES[config.mode];
      const lead = leaderBonus(u, team);
      const bonuses = fmt(team.tower + lead + (u.swift ? 25 : 0));
      const next = u.soloTicks > 1 ? minSpeed(config.mode, u.soloTicks - 1) : null;
      const tick = n => n ?? '—';
      summary = `<div class="formula">
          ${u.swift ? `<p>Swift в +SPD даёт ${u.displayedSwift}. Без сета остаётся ${u.plus} − ${u.displayedSwift} = ${u.flat}.</p>` : ''}
          <p>Бонус к базе — ${fmt(lead)}% от лидера, ${fmt(team.tower)}% от тотема${u.swift ? ', 25% от Swift' : ''}.</p>
          <b>${u.base} × (1 + ${bonuses}%) + ${u.flat} = ${fmt(u.raw)} → ${u.speed} SPD</b>
          ${u.elsharion ? `<p>Эльцарион · стартовых бафов команды — ${run.frames[0].stacks[i]}. Бонус пересчитывается перед каждым тиком, максимум +100 SPD.</p>` : ''}
          ${u.flatPassive || u.elsharion ? `<b>${u.speed} + ${start-u.speed} от пассивки = ${start} SPD на старте</b>` : ''}
          ${u.miriam ? `<p>Мириам даёт +10 п. п. к бафу скорости после учёта артефактов. Без бафа скорость не меняется.</p>` : ''}
          ${u.passive ? `<p>Старт с пассивкой Chilling. Оценка по ${fmt(u.passive.bonus)} SPD за баф.</p>
            <b>⌈${fmt(u.raw)} + ${u.passive.initial} × ${fmt(u.passive.bonus)}⌉ = ${u.passive.speeds[u.passive.initial]} SPD</b>
            ${active ? `<p>На тике ${active.tick} под бафом SPD учтено эффектов — ${active.stacks[i]}.</p>` : ''}` : ''}
        </div>
        <dl>
          <div><dt>Артефакты SPD UP</dt><dd>+${u.artifact ?? 0}%</dd></div>
          <div><dt>Эффект бафа SPD</dt><dd>+${u.buffPercent}%</dd></div>
          <div><dt>SPD под бафом${active ? ' · тик ' + active.tick : ''}</dt><dd>${underBuff === null ? '—' : fmt(underBuff)}</dd></div>
          ${afterHammer}
          ${slow ? `<div><dt>SPD под замедлением</dt><dd>${fmt(frameSpeed(u,slow,i))}</dd></div>
          <div><dt>ATB за тик под замедлением</dt><dd>${percent(frameSpeed(u,slow,i) * gain)}</dd></div>` : ''}
          <div><dt>ATB за тик на старте</dt><dd>${percent(start * gain)}</dd></div>
          <div><dt>ATB за тик под бафом</dt><dd>${underBuff === null ? '—' : percent(underBuff * gain)}</dd></div>
          <div><dt>Тиков до 100% без эффектов</dt><dd>${u.soloTicks}</dd></div>
          <div><dt>Первый тик с ATB ≥ 100%</dt><dd>${tick(u.readyAt)}</dd></div>
          <div><dt>Первый ход на тике</dt><dd>${tick(u.actedAt)}</dd></div>
        </dl>
        ${next ? `<p>Для заполнения шкалы на тик раньше без эффектов нужно ${next} SPD в бою, ещё <b>${next-(u.passive ? u.speed : start)} SPD</b>.</p>` : ''}
        ${u.actedAt === null ? '<p>Прочерк означает, что событие не произошло за 16 ходов.</p>' : ''}`;
    }
    return summary;
  }

  function details(side, slot) {
    selectedUnit = { side, slot };
    const team = config.teams[side], unit = team.units[slot];
    const summary = speedSummary(side, slot, config, run);
    modal(unit.name.trim() || 'Монстр', summary + `
      <h3>Приоритет при равной шкале</h3>
      <div class="actions">
        <button data-action="up" ${slot === 0 ? 'disabled' : ''}>${icon('up')}Выше</button>
        <button data-action="down" ${slot === team.units.length-1 ? 'disabled' : ''}>${icon('down')}Ниже</button>
        <button class="remove" data-action="remove">${icon('remove')}Удалить</button>
      </div>`);
  }

  function thresholds() {
    const mode = config.mode;
    const gain = RATES[mode];
    const low = Math.ceil(FULL / (gain * 500));
    const high = Math.ceil(FULL / (gain * 80));
    let rows = '';
    for (let t = low; t <= high; t++) {
      const min = minSpeed(mode, t);
      const max = minSpeed(mode, t - 1) - 1;
      const units = run?.units.filter(u => u.soloTicks === t) || [];
      rows += `<tr ${units.length ? 'class="marked"' : ''}>
        <th>${t}</th><td>${min}–${max}</td>
        <td>${units.map(u => `<span class="side-${u.side} stat">${name(u)}</span>`).join(', ')}</td></tr>`;
    }
    modal('Пороги SPD', `<p>${percent(gain)} от боевой скорости за тик. Тики до 100% без бафов, изменения шкалы хода навыками и конкуренции за ход. Показаны пороги для диапазона 80–500 SPD.</p>
      <div class="scroll"><table class="breakpoints">
        <thead><tr><th>Тики</th><th>SPD в бою</th><th>Монстры</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>`);
  }

  function table(pageNumber) {
    const size = 100;
    const current = Number($('#scrub').value);
    const start = (pageNumber ?? Math.floor(current / size)) * size;
    const batch = run.frames.slice(start, start + size);
    const heads = run.units.map(u => `<th class="side-${u.side} stat">${name(u)}</th>`).join('');
    function speedCast(f) {
      if (!f.cast && !f.slowCast) return '—';
      return skillEffects(run.units[f.actor],f).filter(e => e.type.startsWith('spd-')).map(e => {
        const turns = e.type === 'spd-up' ? f.cast : f.slowCast;
        return `${e.mark}${escape(e.who)} · <span>${duration(turns)}</span>`;
      }).join('<br>');
    }
    const extras = new Map(run.turns.filter(t => t.extra).map(t => [t.tick, t]));
    const selected = run.turns[selectedTurn] ?? run.frames[current];
    const rows = batch.flatMap(f => extras.has(f.tick) ? [f, extras.get(f.tick)] : [f]).map(f => `<tr ${selected === f ? 'class="marked"' : ''}>
      <th><button data-frame="${f.tick}" ${f.extra ? `data-extra="${run.turns.indexOf(f)}"` : ''}>${f.tick}${f.extra ? ' ↻' : ''}</button></th>
      ${f.bars.map((value,i) => `<td class="${i === f.actor ? 'winner side-' + run.units[i].side : ''}">${percent(value)}
        ${activeSpeed(f,i,true)}</td>`).join('')}
      <td>${f.actor === -1 ? '—' : actorName(run.units[f.actor]) + (f.extra ? ' · доп. ход' : f.tie ? ' *' : '')}</td>
      <td>${f.appliedATB ? atbSource(f.appliedATB) : '—'}</td>
      <td class="speed-cast">${speedCast(f)}</td></tr>`).join('');
    const nav = run.frames.length > size ? `<div class="actions">
      <button data-batch="${start / size - 1}" ${start === 0 ? 'disabled' : ''}>Назад</button>
      <button data-batch="${start / size + 1}" ${start + size >= run.frames.length ? 'disabled' : ''}>Далее</button>
    </div>` : '';
    modal('Таблица по тикам', `<p>Шкалы показаны перед ходом. Бегущий человечек — ускорение, красные стрелки — замедление. Рядом указано, сколько ходов осталось. Значение +SPD под шкалой показывает бонус пассивки до множителя скорости. Звёздочка означает равенство ATB.${extras.size ? ' ↻ — дополнительный ход на том же тике без прироста ATB.' : ''}</p>
      <div class="scroll"><table class="ticks">
      <thead><tr><th>Тик</th>${heads}<th>Ход</th><th>ATB от навыка</th>
      <th>${effectIcon('spd-up','Навык SPD · действует со следующего тика')}</th></tr></thead>
      <tbody>${rows}</tbody></table></div>${nav}`, true);
    $('.ticks .marked')?.scrollIntoView({ block: 'center' });
  }

  function atbLabel(u) {
    const to = targetLabel(u.boostTarget, u, u.boostATB > 0 ? 'Всем' : 'Всем врагам');
    const amount = u.boostATB > 0 ? signedPercent(u.boostATB / 1000) : 'снятие до ' + percent(-u.boostATB);
    return `${actorName(u)} → ${escape(to)} · ${amount} ATB`;
  }

  function atbSource({ source }) {
    const u = run.units[source];
    return `<span class="side-${u.side} stat atb-source">${atbLabel(u)}</span>`;
  }

  function options() {
    modal('Действия с командами', `<div class="menu">
      <button data-action="save" ${!run || session.practice ? 'disabled' : ''}>${icon('save')}Сохранить пачку</button>
      <button data-action="guided">${icon('speed')}Пошаговый подбор SPD</button>
      <button data-action="thresholds">${icon('grid')}Пороги SPD</button>
      <button data-action="help">${icon('help')}Справка</button>
    </div>`);
  }

  function hammerNotes(result,strict = false) {
    const spd = n => n == null ? 'нет подбора' : n + ' SPD';
    return SwTune.hammerVariants(config,result,strict).map(({slot,great,targets}) =>
      `<div class="hammer-note"><b>${escape(memberLabel(0,slot))} · ${great ? 'выбран GREAT' : 'выбран обычный S2'}</b>
      ${targets.map(t => `<p>${escape(memberLabel(0,t.index))} · нужно на старте · ${t.normal === t.great ?
        'оба варианта — ' + spd(t.normal) : 'обычный S2 — ' + spd(t.normal) + ', GREAT — ' + spd(t.great)}.</p>`).join('')}
      <small>GREAT срабатывает с вероятностью 30%. Вариант меняется в настройках Мириам.</small></div>`
    ).join('');
  }

  function tune() {
    if (guide.active()) return guide.end();
    if (config.teams[0].units.length < 2 || !config.teams[1].units.length) return guide.toggle();
    if (!run) return modal('Проверь параметры', `<p>${escape($('#error').textContent)}</p>`);
    tuneResult = SwTune.tune(config);
    const { status,rows,slot,ties } = tuneResult;
    const intro = '<p>Первый монстр остаётся на своей скорости. Для остальных учитывается порядок строк.</p>';
    const help = `<button class="btn" data-action="guided">Пошаговый подбор SPD</button>`;
    if (status !== 'ok') {
      const note = status === 'slower' ?
        `Первый ход забирает соперник. Для обгона нужно +${tuneResult.plus} SPD с рун у ${escape(memberLabel(0,0))}.` :
        `Не удаётся поставить ${escape(memberLabel(0,slot))} на нужную позицию. Проверь цели эффектов и порядок команды.`;
      return modal('Подобрать SPD',`<p>${note}</p>${hammerNotes(tuneResult)}${help}`);
    }
    const lines = rows.map((r,i) => `<tr><th>${escape(memberLabel(0,i))}</th>
      <td>+${config.teams[0].units[i].plus}</td><td class="green">+${r.plus}</td></tr>`).join('');
    modal('Подобрать SPD',`${intro}<table class="comparison"><thead><tr><th>Монстр</th><th>Сейчас</th><th>Нужно</th></tr></thead><tbody>${lines}</tbody></table>
      ${hammerNotes(tuneResult)}
      ${ties.length ? '<p>При равных шкалах порядок зависит от приоритета. В пошаговом подборе можно проверить строгий порядок.</p>' : ''}
      <button class="btn primary" data-action="confirm-tune">${icon('check')}Применить подбор</button>${help}`);
  }

  // Indices belong to the exact list that the player saw.
  let visiblePacks;
  function library() {
    if (session.practice) {
      return modal('Учебный бой', '<p>Здесь личные пачки недоступны. Вернись к своему расчёту, чтобы открыть библиотеку.</p>');
    }
    try { visiblePacks = SwWorkspace.packs(); } catch { visiblePacks = null; }
    const names = visiblePacks?.names;
    const rows = names?.map((name,i) => `<div class="saved">
      <button data-action="load-pack" data-index="${i}">${icon('folder')}${escape(name)}</button>
      <button data-action="forget" data-index="${i}" aria-label="Удалить пачку ${escape(name)}">${icon('remove')}</button>
      </div>`).join('');
    const empty = names ? 'Здесь появятся пачки, которые ты сохранишь в этом браузере.' :
      'Локальные сохранения недоступны.';
    const recovery = session.previous() ?
      `<button data-action="previous-battle">${icon('undo')}Восстановить предыдущий бой</button>` : '';
    modal('Мои пачки', `<div class="menu">${recovery}${rows || `<p>${empty}</p>`}</div>`);
  }

  function savePack() {
    if (!run || session.practice) return;
    let targetPacks;
    try { targetPacks = SwWorkspace.packs(); }
    catch { return modal('Не удалось сохранить','<p>Проверь доступ к локальному хранилищу браузера.</p>'); }
    modal('Сохранить пачку',`<form id="save-form"><label>Название пачки<input required maxlength="70"></label>
      <p>Пачка сохранится в этом браузере на этом устройстве.</p>
      ${config.damagedScenario ? '<p>Копия сохранит только доступные данные. Исходная запись останется без изменений.</p>' : ''}
      <button class="btn primary">Сохранить</button></form>`);
    const input = $('#save-form input');
    input.value = run.units.filter(u => u.side === run.units[0].side).map(label).join(' · ').slice(0,70);
    input.focus();
    input.select();
    $('#save-form').onsubmit = event => {
      event.preventDefault();
      if (!input.value.trim()) return input.focus();
      try {
        targetPacks.add(input.value,config,session.view(config));
        dialog.close();
        notify('Пачка сохранена');
      } catch (error) {
        modal('Не удалось сохранить', error instanceof SwWorkspace.PacksChanged
          ? '<p>Список пачек изменился в другой вкладке. Открой сохранение ещё раз.</p>'
          : '<p>Проверь доступ к хранилищу и свободное место в браузере. Текущий бой остаётся в памяти.</p>');
      }
    };
  }

  function render() {
    SwBattle.prepare(config);
    renderTeams();
    calculate(true);
    viewState(advancedActive);
    if (advancedActive) {
      try { advanced.update(config); } catch (error) { fallback(error); }
    }
  }

  $('#teams').addEventListener('input', event => {
    const input = event.target;
    if (input.closest('.guide')) return;
    guide.detach(input);
    const row = input.closest('.unit');
    if (row) {
      const side = +input.closest('.team').dataset.side;
      const slot = +row.dataset.slot;
      const unit = config.teams[side].units[slot];
      if (['boost','slowTurns','buffTurns'].includes(input.dataset.field) && Number(input.value.replace(',','.'))) delete unit.hammer;
      if (input.dataset.boostLevel) {
        row.querySelector('[data-field=boost]').value = fmt(Number(input.value));
      }
      if (input.dataset.field === 'leadOverride') {
        if (input.value === 'team') delete unit.leadOverride;
        else unit.leadOverride = Number(input.value);
      }
      if (input.dataset.field === 'swift') {
        unit.swift = input.checked;
        // A newly added follower has no runes entered yet. Use the Swift
        // set's own green SPD until the guide supplies the tuned value.
        if (guide.active() && side === 0 && slot > 0 && unit.swift && unit.plus === 0 && Number.isInteger(unit.base)) {
          row.querySelector('[data-field=plus]').value = Math.ceil(unit.base / 4);
        }
      }
      if (input.dataset.field === 'chilling') unit.chilling = input.value;
      if (input.dataset.field === 'extraTurn') {
        if (input.checked) unit.extraTurn = 1;
        else delete unit.extraTurn;
      }
      if (input.dataset.field === 'buffTurns') {
        SwBattle.setBuffTurns(config.teams[side],unit,input.value === 'off' ? 0 : Number(input.value));
      }
      if (input.dataset.field === 'slowTurns') {
        unit.slowTurns = input.value === 'off' ? 0 : Number(input.value);
        if (!unit.slowTurns) delete unit.slowTarget;
      }
    }
    calculate(false, input.type === 'text' ? input : null);
  });
  $('#teams').addEventListener('focusout', () => history.finish());
  $('#teams').addEventListener('focusin', e => {
    if (e.target.matches('input[type="text"]')) e.target.select();
  });
  $('#teams').addEventListener('keydown', e => {
    if (e.target.dataset.field !== 'plus' || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    stepSpeed(e.target.closest('.unit'), e.key === 'ArrowUp' ? 1 : -1);
  });
  $('#scrub').addEventListener('input', event => followTick(+event.target.value));

  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const { action, mode, turn, frame, batch } = button.dataset;
    if (button.dataset.speed) return setTeamSpeed(Number(button.dataset.speed));
    if (button.dataset.step) return stepSpeed(button.closest('.unit'), Number(button.dataset.step));
    if (mode) {
      config.mode = mode;
      render();
      return;
    }
    if (turn !== undefined) {
      followTurn(+turn);
      $(`[data-turn="${turn}"]`).focus({preventScroll:true});
      return;
    }
    if (frame !== undefined) {
      dialog.close();
      if (button.dataset.extra !== undefined) return followTurn(+button.dataset.extra);
      return followTick(+frame);
    }
    if (batch !== undefined) return table(+batch);

    const team = button.closest('.team');
    const side = team ? +team.dataset.side : null;
    switch (action) {
      case 'undo': return replaceBattle(history.undo());
      case 'redo': return replaceBattle(history.redo());
      case 'previous-battle': {
        const previous = session.previous();
        if (previous) {
          session.keepPrevious(config);
          replaceBattle(previous);
        }
        break;
      }
      case 'options': return options();
      case 'save': return savePack();
      case 'packs': return library();
      case 'forget': {
        const index = Number(button.dataset.index);
        modal('Удалить сохранённую пачку?', `<p>«${escape(visiblePacks.names[index])}». Текущий расчёт останется без изменений.</p>
          <div class="actions"><button data-action="packs">Отмена</button>
          <button class="remove" data-action="delete-pack" data-index="${index}">Удалить</button></div>`);
        break;
      }
      case 'load-pack':
      case 'delete-pack': {
        try {
          if (action === 'load-pack') {
            const index = +button.dataset.index;
            const next = SwBattle.prepare(visiblePacks.get(index));
            const state = visiblePacks.view(index);
            session.keepPrevious(config);
            if (state && !Object.keys(session.view(next)).length) session.view(next, state);
            return replaceBattle(next);
          }
          visiblePacks.remove(+button.dataset.index);
          library();
        } catch (error) {
          if (error instanceof SwWorkspace.PacksChanged) {
            return modal(error.message, `<p>Действие отменено. Открой обновлённый список и выбери пачку ещё раз.</p>
              <button class="btn" data-action="packs">Мои пачки</button>`);
          }
          modal('Пачка недоступна','<p>Не удалось прочитать или изменить сохранение.</p>');
        }
        break;
      }
      case 'add-other': {
        const other = config.teams[0].units.length ? 1 : 0;
        return pick(other,0);
      }
      case 'threat': {
        const first = config.teams[0].units[0];
        modal('Враг по скорости', `<p>Добавь соперника с той же базой, +SPD и Swift. Лидерка соперника задаётся отдельно.</p>
          ${first && run ? `<button class="btn primary" data-action="mirror">Скопировать ${escape(first.name)}</button>` : ''}
          <button class="btn" data-action="another">Выбрать другого соперника</button>`);
        break;
      }
      case 'mirror':
        config.teams[1].units.push(SwTune.mirror(config.teams[0].units[0]));
        dialog.close();
        return render();
      case 'another': dialog.close(); return pick(1,config.teams[1].units.length);
      case 'edit': return editUnit(side,+button.closest('.unit').dataset.slot);
      case 'replace': dialog.close(); return pick(selectedUnit.side,selectedUnit.slot,null,true);
      case 'guided':
        dialog.close();
        if (advancedActive) switchView(false);
        if (guide.active()) guide.end();
        return guide.toggle();
      case 'confirm-tune':
        tuneResult.rows.forEach(({plus},i) => { config.teams[0].units[i].plus = plus; });
        dialog.close();
        return render();
      case 'prev': followTick(+$('#scrub').value - 1); break;
      case 'next': followTick(+$('#scrub').value + 1); break;
      case 'back': followTurn((page-1) * pageSize); break;
      case 'forward': followTurn((page+1) * pageSize); break;
      case 'details': details(side, +button.closest('.unit').dataset.slot); break;
      case 'table': table(); break;
      case 'thresholds': thresholds(); break;
      case 'close': dialog.close(); break;
      case 'help': modal('Как пользоваться калькулятором', $('#help').innerHTML); break;
      case 'add': pick(side, config.teams[side].units.length); break;
      case 'passive':
        togglePassive(config.teams[side].units[+button.closest('.unit').dataset.slot]);
        return calculate(true);
      case 'skill': {
        const slot = +button.closest('.unit').dataset.slot;
        if (button.getAttribute('aria-disabled') === 'true') {
          modal('Баф SPD уже выбран', `<p>${escape(button.getAttribute('aria-description'))}</p>`);
          break;
        }
        const unit = config.teams[side].units[slot];
        const skill = SwBattle.allySkillsFor(unit.monsterId).find(s => s.skillId === +button.dataset.skill);
        selectSkill(side, slot, skill);
        break;
      }
      case 'target': chooseTarget(side, +button.closest('.unit').dataset.slot, button.dataset.target); break;
      case 'set-target': {
        const { side, slot, field, skill } = selectedUnit;
        const u = config.teams[side].units[slot];
        const target = +button.dataset.recipient;
        if (skill) {
          dialog.close();
          selectSkill(side, slot, skill, { side, slot: target });
          break;
        }
        if (target === -1) delete u[field];
        else u[field] = { side: enemyTarget(u,field) ? 1 - side : side, slot: target };
        dialog.close();
        calculate();
        $(`[data-side="${side}"] [data-slot="${slot}"] [data-target="${field}"]`).focus({preventScroll:true});
        break;
      }
      case 'apply': {
        const u = run.units[insight.ally];
        const target = config.teams[0].units[u.slot];
        const position = insight.position;
        if (!u.slot && guide.active()) {
          const linked = $('.team[data-side="1"] [data-field=plus]');
          if (linked) guide.detach(linked);
        }
        target.plus += insight.increase;
        render();
        followTurn(position);
        break;
      }
      case 'up':
      case 'down':
      case 'remove': {
        const { side, slot } = selectedUnit;
        SwBattle.editRoster(config, side, list => {
          const [unit] = list.splice(slot, 1);
          if (action !== 'remove') list.splice(slot + (action === 'up' ? -1 : 1), 0, unit);
        });
        dialog.close();
        render();
        break;
      }
      case 'tune': tune(); break;
      case 'retry':
        if (session.practice) {
          guide.end();
          config = session.load();
          render();
        }
        break;
      case 'clear': {
        modal('Очистить команды?', `<p>Все монстры будут удалены, а бонусы команд сброшены.</p>
          <div class="actions"><button data-action="close">Отмена</button>
          <button class="primary" data-action="confirm-clear">Очистить</button></div>`);
        break;
      }
      case 'confirm-clear': {
        guide.end();
        session.keepPrevious(config);
        config = SwBattle.empty(config.mode);
        dialog.close();
        render();
        break;
      }
    }
  });
  render();
  if (location.hash === '#packs') {
    window.history.replaceState(null, '', location.pathname + location.search);
    library();
  }
})();
