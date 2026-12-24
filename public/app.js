(() => {
  'use strict';
  const { FULL, RATES, MAX_UNITS, MAX_PLUS, CHILLING, SPD_DOWN,
    leaderBonus, speedParts, speedBuff, frameSpeed, minSpeed, targets, simulate, opening } = SwTicks;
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
    lead: ['Лидерский бонус', 'Бонус скорости от лидерского навыка, действующий на монстра. Для исключений открой «Эффекты» → «Лидер».'],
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
  const pageSize = 4;
  const expanded = new WeakSet();
  const session = SwBattle.openSession(location.search);
  let config = session.load();
  $('#practice').hidden = !session.practice;
  if (session.practice) document.title = 'Учебный бой · SW Ticks';
  if (location.protocol === 'file:') {
    document.querySelectorAll('a[href="guide/"]').forEach(link => link.href = 'guide/index.html');
    $('#practice a').href = 'index.html';
  }
  let run, insight, selectedUnit;
  let page = 0, selectedTurn = null, selectedTick = null;
  const guide = createSpeedGuide({ battle: () => config, render, pick, expanded, setExpanded,
    escape, icon, emblem, memberLabel });

  function emblem(u) {
    const m = SwCatalog.savedForm(u.monsterId);
    if (m) return MonsterPicker.portrait(m);
    return `<span aria-hidden="true" class="emblem neutral">${escape(Array.from(label(u))[0].toUpperCase())}</span>`;
  }

  function pick(side, slot, onPicked) {
    const units = config.teams[side].units;
    if (slot >= MAX_UNITS) return;
    MonsterPicker.open(units[slot], chosen => {
      if (!chosen.name) chosen.name = (side ? 'Враг ' : 'Монстр ') + (slot + 1);
      const current = units[slot];
      const same = current && current.monsterId === chosen.monsterId &&
        (chosen.monsterId || current.name === chosen.name);
      if (same) {
        Object.assign(current, chosen);
      } else {
        const next = { ...chosen, boost: 0, artifact: current?.artifact ?? 0, buffTurns: 0 };
        if (expanded.has(current)) expanded.add(next);
        SwBattle.editRoster(config, side, list => { list[slot] = next; });
      }
      onPicked?.();
      render();
      if (guide.active()) return;
      $(`[data-side="${side}"] [data-slot="${slot}"] [data-field="plus"]`).focus({preventScroll:true});
    }, { remember: !session.practice });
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
    return `${info('lead')}<label>${label}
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

  function skillSummary(skill, choosing = false) {
    const labels = { all: 'Всей команде', self: 'Себе', ally: 'Союзнику' };
    const groups = new Map();
    for (const [field, { value, target }] of Object.entries(skill.effects)) {
      if (choosing && target !== 'ally') continue;
      if (!groups.has(target)) groups.set(target, []);
      groups.get(target).push(field === 'boost' ? `${signedPercent(value)} ATB` : `баф SPD на ${duration(value)}`);
    }
    return [...groups].map(([target, parts]) =>
      (choosing ? '' : labels[target] + ' — ') + parts.join(' и ')).join(' · ');
  }

  function skillButtons(u) {
    const skills = SwBattle.allySkillsFor(u.monsterId);
    if (!skills.length) return '';
    return `<div class="unit-skills" role="group" aria-label="Навыки ${escape(u.name)}">${skills.map(skill =>
      `<button type="button" class="skill-choice" data-action="skill" data-skill="${skill.skillId}"
        aria-label="${escape(u.name)} · S${skill.slot} · ${escape(skill.name)}">
        <img src="skill-icons/${skill.skillId}.png" width="32" height="32" alt="">
        <span aria-hidden="true">S${skill.slot}</span>
      </button>`).join('')}</div>`;
  }

  function updateSkills(row, unit, side, slot, lockHint) {
    const buttons = row.querySelectorAll('.skill-choice');
    if (!buttons.length) return;
    const skills = SwBattle.allySkillsFor(unit.monsterId);
    for (const button of buttons) {
      const skill = skills.find(s => s.skillId === +button.dataset.skill);
      const active = SwBattle.matchesSkill(unit, { side, slot }, skill);
      const locked = !!lockHint && !!skill.effects.buffTurns;
      const targeted = needsAlly(skill);
      const summary = skillSummary(skill);
      const action = locked ? lockHint : active ? 'Нажми, чтобы снять' :
        targeted ? 'Выбрать цель' : 'Применить на первом ходу';
      button.setAttribute('aria-pressed', active);
      button.setAttribute('aria-disabled', locked);
      if ((targeted && !active) || locked) button.setAttribute('aria-haspopup', 'dialog');
      else button.removeAttribute('aria-haspopup');
      button.setAttribute('aria-description', `${summary}. ${action}`);
      button.dataset.hint = `S${skill.slot} · ${skill.name}\n${summary}\n${action}`;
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
    row.querySelector('[data-field=boost]').value = unit.boost;
    row.querySelector('[data-field=slowTurns]').value = unit.slowTurns || 'off';
    calculate(true);
  }

  const chillingOptions = { off: 'Выкл.', none: 'Без бафов', will: 'Will', shield: 'Shield', both: 'Will + Shield' };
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
    if (u.leadOverride != null) extra.push(u.leadOverride === 0 ? 'Без лидерки' : `Лидер ${fmt(u.leadOverride)}%`);
    if (Number.isFinite(u.artifact) && u.artifact > 0) extra.push(`Арт. +${u.artifact}%`);
    if (u.monsterId === CHILLING && u.chilling && u.chilling !== 'off') {
      extra.push(u.chilling === 'none' ? 'Пассивка' : chillingOptions[u.chilling]);
    }
    const text = [...effects.map(e => e.hint), ...extra].join(' · ');
    const summary = row.querySelector('.effect-summary');
    const compact = effects.length + extra.length > 2;
    const badges = effects.map(e => effects.length > 2 ? e.mark : e.compact);
    const notes = compact && extra.length > 1 ? [`ещё ${extra.length}`] : extra;
    summary.innerHTML = [...badges,...notes.map(escape)].map(item => `<span>${item}</span>`).join(' ');
    summary.title = text;
    const settings = [...skills.map(e => e.hint), ...extra].join(' · ');
    row.querySelector('.effects-toggle').title = settings || 'Лидер, база, изменение шкалы хода, эффекты SPD и артефакты';
  }

  // Use the simulator's effective state for this recipient, including
  // ticks when nobody acts. Passive stacks alone never produce SPD UP.
  function activeSpeed(f, i, compact = false) {
    const left = f.remaining[i] || f.slowed[i];
    const stacks = f.stacks[i];
    if (!left && (compact || !stacks)) return '';
    const u = run.units[i];
    const down = f.slowed[i] > 0;
    const pct = signedPercent(down ? -SPD_DOWN : u.buffPercent);
    const hint = `${down ? 'Замедление' : 'Баф'} SPD ${pct} · ещё ${duration(left)}`;
    const mark = left ? effectIcon(down ? 'spd-down' : 'spd-up',hint) : '';
    if (compact) return `<small class="table-buff${down ? ' slowed' : ''}">${mark}${duration(left)}</small>`;
    const turns = left ? ` (${pct}) · ещё ${duration(left)}` : '';
    const passive = stacks ? ` · бафов ${stacks}` : '';
    return `<small class="active-buff${down ? ' slowed' : ''}">${mark}${fmt(frameSpeed(u,f,i))} SPD${turns}${passive}</small>`;
  }

  function setExpanded(row, unit, open) {
    if (open) expanded.add(unit);
    else expanded.delete(unit);
    row.querySelector('.effects-toggle').setAttribute('aria-expanded', String(open));
    row.querySelector('.unit-settings').hidden = !open;
  }

  function row(u, side, slot) {
    const context = `${side ? 'соперник' : 'команда'}, №${slot + 1}`;
    const localName = SwCatalog.savedForm(u.monsterId)?.nameRu;
    const fullName = escape(localName && localName !== u.name ? u.name + ' · ' + localName : u.name);
    const panelId = `effects-${side}-${slot}`;
    const open = expanded.has(u);
    return `<div class="unit columns" data-slot="${slot}">
      <div class="unit-identity">
        <button class="unit-name" data-action="pick" aria-haspopup="dialog"
          aria-label="Заменить монстра, ${fullName}, ${context}" title="${fullName} · Выбрать монстра">
          ${emblem({ ...u, side, slot })}
          <span class="identity"><span class="name-line"><span class="unit-title">${escape(u.name)}</span>${icon('chevron')}</span>
            <small class="effect-summary"></small></span>
        </button>
        ${skillButtons(u)}
      </div>
      ${speedControl(u, context)}
      <label class="switch"><input type="checkbox" data-field="swift" aria-label="Swift, ${context}" aria-description="${hints.swift[1]}" ${u.swift ? 'checked' : ''}>
        <span><img src="swift.png" width="23" height="23" alt=""></span><small>Swift</small></label>
      <button class="speed" data-action="details" aria-label="Расчёт SPD, ${context}">—</button>
      <button class="effects-toggle" data-action="effects" aria-controls="${panelId}" aria-expanded="${open}"
        aria-label="Эффекты, лидер и база, ${fullName}, ${context}">Эффекты ${icon('chevron')}</button>
      <button class="more" data-action="details" title="Расчёт, порядок и удаление" aria-label="Настроить, ${context}">${icon('more')}</button>
      <div class="unit-settings" id="${panelId}" ${open ? '' : 'hidden'}>
        ${buffControls(u,context)}
        <div class="unit-bonuses">
          ${unitLeaderSelect(u,context)}
          <label title="Снижает SPD соперника после первого хода этого монстра">
            Замедление −${SPD_DOWN}%
            <select data-field="slowTurns" aria-label="Замедление SPD, ${context}">${durationOptions(u.slowTurns)}</select>
          </label>
          ${chillingControls(u,context)}
        </div>
      </div>
    </div>`;
  }

  function renderTeams() {
    hideHint();
    document.querySelectorAll('[data-speed]').forEach(button => {
      button.disabled = !config.teams[0].units.length;
    });
    document.querySelectorAll('[data-mode]').forEach(btn =>
      btn.setAttribute('aria-pressed', btn.dataset.mode === config.mode));
    $('#teams').innerHTML = config.teams.map((team, side) => {
      const title = config.mode === 'rta' ? (side ? 'Второй пик' : 'Первый пик') :
        (side ? 'Соперник' : 'Моя команда');
      return `<section class="team card side-${side}" data-side="${side}">
        <div class="team-top">
          <h2>${icon(side ? 'shield' : 'sword')}${title}</h2>
          <div class="bonuses">${leaderSelect(team.lead, title)}</div>
        </div>
        ${team.units.length ? `<div class="column-titles columns">
          <span>Монстр</span><span class="green">+SPD${info('plus')}</span><span class="swift-label">Swift${info('swift')}</span>
          <span title="Скорость в бою">В бою</span>
        </div>` : ''}
        ${team.units.map((unit,slot) => row(unit,side,slot)).join('')}
        ${team.units.length < MAX_UNITS ? `<button data-action="add" class="add">${icon('plus')}Добавить монстра</button>` : ''}
      </section>`;
    }).join('');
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

  function calculate(resetView = false) {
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
          if (source && targets(source.buffTarget, side, slot)) {
            const buff = speedBuff(speed, u.artifact);
            preview.textContent = fmt(buff.buffedSpeed);
            preview.title = `${speed} SPD + ${buff.buffPercent}% при активном бафе`;
          } else {
            preview.title = 'В команде никто не даёт этому монстру баф SPD';
          }
          output.textContent = speed;
          output.title = `До округления ${fmt(raw)}. Открыть расчёт`;
        } catch (e) {
          row.querySelector('.plus input').setAttribute('aria-invalid', 'true');
          issue ||= e.message;
        }
      }
    }
    $('#error').hidden = !issue;
    $('#empty').hidden = !empty || !!issue;
    $('#output').hidden = empty || !!issue;
    if (issue || empty) {
      $('#summary').textContent = issue ? 'Проверь поля' : '';
      $('#error').textContent = issue;
      if (!issue) session.save(config);
      guide.update(issue);
      return;
    }
    run = simulate(config);
    renderChilling();
    insight = opening(config, run);
    session.save(config);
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

  function renderChilling() {
    run.units.forEach((unit, i) => {
      if (!unit.passive) return;
      const row = $(`[data-side="${unit.side}"] [data-slot="${unit.slot}"]`);
      const { initial, bonus } = unit.passive;
      const start = frameSpeed(unit, run.frames[0], i);
      row.querySelector('.speed').textContent = start;
      row.querySelector('.speed').title = 'Стартовая скорость с учётом пассивки Chilling';
      row.querySelector('.passive-start').textContent = `+${fmt(initial * bonus)} SPD`;
      const active = run.frames.find(f => f.remaining[i]);
      const preview = row.querySelector('.preview output');
      preview.textContent = active ? fmt(frameSpeed(unit, active, i)) : '—';
      preview.title = active ? `Скорость на тике ${active.tick} с учётом пассивки` : 'Баф SPD не сработал за 16 ходов';
    });
  }

  function renderAdvice() {
    const box = $('#advice');
    const { status, enemy, ally, increase, tieIncrease, position } = insight;
    box.className = status;
    const text = {
      clear: ['check', 'Команда ходит без перехвата', 'Все союзники успевают сходить до первого хода соперника.'],
      tie: ['warn', 'Без вклина благодаря приоритету', 'При равных шкалах в расчёте первой ходит верхняя команда.'],
      solo: ['info', 'Одна сторона', 'Добавь соперника, чтобы проверить, сможет ли он вклиниться.'],
      unknown: ['info', 'Соперник ещё не ходил', 'Показаны первые 16 ходов.'],
    };
    if (status !== 'cut') {
      $('#summary').textContent = status === 'clear' ? 'Без перехвата' : status === 'tie' ? 'По приоритету' : 'Тик ' + run.turns[0].tick;
      const [glyph, title, note] = text[status];
      box.innerHTML = `${icon(glyph)}<div><b>${title}</b><p>${note}</p></div>`;
      return;
    }
    const a = run.units[ally], b = run.units[enemy.actor];
    $('#summary').textContent = increase ? label(a) + ' +' + increase + ' SPD' : 'Тик ' + enemy.tick;
    const title = position ? `${actorName(b)} вклинивается на ${enemy.tick}-м тике`
      : `${actorName(b)} забирает первый ход`;
    const tieNote = tieIncrease ? ` При +${tieIncrease} SPD шкалы равны, ход решает приоритет.` : '';
    const reason = increase ? `${name(a)} нужно ещё <strong>${increase} SPD</strong> для обгона.${tieNote}`
      : 'Не удалось подобрать прибавку к SPD с сохранением предыдущих ходов.';
    box.innerHTML = `${icon('warn')}<div><b>${title}</b><p>${reason}</p></div>
      ${increase ? `<button data-action="apply" title="Изменить +SPD у ${name(a)} с ${a.plus} на ${a.plus + increase}">Добавить +${increase}</button>` : ''}`;
  }

  function renderOrder(tick) {
    page = Math.floor(run.turns.findIndex(f => f.tick >= tick) / pageSize);
    const start = page * pageSize;
    $('#page').textContent = `${start + 1}–${start + pageSize} из ${run.turns.length}`;
    $('[data-action="back"]').disabled = !page;
    $('[data-action="forward"]').disabled = start + pageSize >= run.turns.length;
    $('#turns').innerHTML = run.turns.slice(start,start + pageSize).map((f,i) => {
      const u = run.units[f.actor];
      const effects = skillEffects(u,f);
      const cast = effects.map(e => ' · ' + escape(e.hint)).join('');
      const hint = `${i + start + 1}. ${name(u)} · ${u.side ? 'соперник' : 'союзник'} · тик ${f.tick}${cast}`;
      return `<button class="turn side-${u.side}" title="${hint}" aria-label="${hint}" data-turn="${i+start}"
        aria-pressed="${tick === f.tick}">${emblem(u)}<b>${name(u)}</b>
        <span>Тик ${f.tick}<span class="turn-effects">${effects.map(e => e.mark).join('')}</span></span></button>`;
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
    const f = run.frames[tick];
    const last = run.frames.length - 1;
    const scale = Math.max(150_000, Math.ceil(Math.max(...f.bars) / 25000) * 25000);
    const scrub = $('#scrub');
    scrub.max = last;
    scrub.value = tick;
    scrub.style.setProperty('--pos', 100 * tick / last + '%');
    $('#tick').textContent = `Тик ${tick}`;
    $('[data-action="prev"]').disabled = !tick;
    $('[data-action="next"]').disabled = tick === last;
    renderOrder(tick);
    $('#bars').style.setProperty('--threshold', 100 * FULL / scale + '%');
    $('#bars').innerHTML = `<div class="axis"><span>100%</span></div>` +
      run.units.map((u,i) => `<div class="bar side-${u.side} ${i === f.actor ? 'moving' : ''}">
        <div class="bar-label" title="${name(u)} · ${fmt(frameSpeed(u, f, i))} SPD">
          ${i === f.actor ? icon('play') : '<i></i>'}<span>${name(u)}</span></div>
        <div class="track"><div style="width:${100*f.bars[i]/scale}%"></div></div>
        <strong>${percent(f.bars[i])}</strong>
        ${atbBreakdown(f, i)}
        ${activeSpeed(f,i)}
      </div>`).join('');

    let caption = tick === 0 ? 'Начало боя. Шкалы хода пусты.' : 'Пока никто не набрал 100% шкалы.';
    if (f.actor !== -1) {
      const u = run.units[f.actor];
      const effect = f.boost && tick < last ? ` На тике ${tick + 1} сработает ${f.boost > 0 ? 'залив' : 'снижение'} ATB от ${name(u)}.` : '';
      const reason = f.tie ? 'При равных шкалах решает приоритет.' : 'Шкалы показаны перед ходом.';
      const buff = f.cast ? ` Баф SPD → ${escape(targetLabel(u.buffTarget, u))} · ${duration(f.cast)}.` : '';
      const slow = f.slowCast ? ` Замедление −${SPD_DOWN}% → ${escape(targetLabel(u.slowTarget, u, 'Всем врагам'))} · ${duration(f.slowCast)}.` : '';
      caption = `<b>Ходит ${actorName(u)}.</b> ${reason}${effect}${buff}${slow}`;
    }
    if (f.appliedATB) {
      const source = run.units[f.appliedATB.source];
      caption = `<b>${atbLabel(source)}.</b> ${caption}`;
    }
    $('#caption').innerHTML = caption;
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
    $('#content').innerHTML = content;
    if (!dialog.open) dialog.showModal();
    $('#content').scrollTop = 0;
  }

  function details(side, slot) {
    selectedUnit = { side, slot };
    const team = config.teams[side], unit = team.units[slot];
    const u = run?.units.find(u => u.side === side && u.slot === slot);
    let summary = '<p>Заполни корректно параметры команд, чтобы увидеть расчёт.</p>';
    if (u) {
      const i = run.units.indexOf(u);
      const start = frameSpeed(u, run.frames[0], i);
      const active = run.frames.find(f => f.remaining[i]);
      const underBuff = active ? frameSpeed(u, active, i) : null;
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
          ${u.passive ? `<p>Старт с пассивкой Chilling. Оценка по ${fmt(u.passive.bonus)} SPD за баф.</p>
            <b>⌈${fmt(u.raw)} + ${u.passive.initial} × ${fmt(u.passive.bonus)}⌉ = ${u.passive.speeds[u.passive.initial]} SPD</b>
            ${active ? `<p>На тике ${active.tick} под бафом SPD учтено эффектов — ${active.stacks[i]}.</p>` : ''}` : ''}
        </div>
        <dl>
          <div><dt>Артефакты SPD UP</dt><dd>+${u.artifact ?? 0}%</dd></div>
          <div><dt>Эффект бафа SPD</dt><dd>+${u.buffPercent}%</dd></div>
          <div><dt>SPD под бафом</dt><dd>${underBuff === null ? '—' : fmt(underBuff)}</dd></div>
          ${slow ? `<div><dt>SPD под замедлением</dt><dd>${fmt(frameSpeed(u,slow,i))}</dd></div>
          <div><dt>ATB за тик под замедлением</dt><dd>${percent(frameSpeed(u,slow,i) * gain)}</dd></div>` : ''}
          <div><dt>ATB за тик на старте</dt><dd>${percent(start * gain)}</dd></div>
          <div><dt>ATB за тик под бафом</dt><dd>${underBuff === null ? '—' : percent(underBuff * gain)}</dd></div>
          <div><dt>Тиков до 100% без эффектов</dt><dd>${u.soloTicks}</dd></div>
          <div><dt>Первый тик с ATB ≥ 100%</dt><dd>${tick(u.readyAt)}</dd></div>
          <div><dt>Первый ход на тике</dt><dd>${tick(u.actedAt)}</dd></div>
        </dl>
        ${next ? `<p>Для заполнения шкалы на тик раньше без эффектов нужно ${next} SPD в бою, ещё <b>${next-u.speed} SPD</b>.</p>` : ''}
        ${u.actedAt === null ? '<p>Прочерк означает, что событие не произошло за 16 ходов.</p>' : ''}`;
    }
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
    const rows = batch.map(f => `<tr ${current === f.tick ? 'class="marked"' : ''}>
      <th><button data-frame="${f.tick}">${f.tick}</button></th>
      ${f.bars.map((value,i) => `<td class="${i === f.actor ? 'winner side-' + run.units[i].side : ''}">${percent(value)}
        ${activeSpeed(f,i,true)}</td>`).join('')}
      <td>${f.actor === -1 ? '—' : actorName(run.units[f.actor]) + (f.tie ? ' *' : '')}</td>
      <td>${f.appliedATB ? atbSource(f.appliedATB) : '—'}</td>
      <td class="speed-cast">${speedCast(f)}</td></tr>`).join('');
    const nav = run.frames.length > size ? `<div class="actions">
      <button data-batch="${start / size - 1}" ${start === 0 ? 'disabled' : ''}>Назад</button>
      <button data-batch="${start / size + 1}" ${start + size >= run.frames.length ? 'disabled' : ''}>Далее</button>
    </div>` : '';
    modal('Таблица по тикам', `<p>Шкалы показаны перед ходом. Бегущий человечек — ускорение, красные стрелки — замедление. Рядом указано, сколько ходов осталось. Эффекты в правом столбце начнут действовать со следующего тика. Звёздочка означает равенство ATB.</p>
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

  function render() {
    renderTeams();
    calculate(true);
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
      if (input.dataset.field === 'buffTurns') {
        SwBattle.setBuffTurns(config.teams[side],unit,input.value === 'off' ? 0 : Number(input.value));
      }
      if (input.dataset.field === 'slowTurns') {
        unit.slowTurns = input.value === 'off' ? 0 : Number(input.value);
        if (!unit.slowTurns) delete unit.slowTarget;
      }
    }
    calculate();
  });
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
    if (turn !== undefined) return followTurn(+turn);
    if (frame !== undefined) {
      dialog.close();
      return followTick(+frame);
    }
    if (batch !== undefined) return table(+batch);

    const team = button.closest('.team');
    const side = team ? +team.dataset.side : null;
    switch (action) {
      case 'effects': {
        const row = button.closest('.unit');
        const settings = row.querySelector('.unit-settings');
        const invalid = settings.querySelector('[aria-invalid]');
        if (invalid) invalid.focus();
        else setExpanded(row, config.teams[side].units[row.dataset.slot], settings.hidden);
        break;
      }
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
      case 'pick': pick(side, +button.closest('.unit').dataset.slot); break;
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
      case 'tune': guide.toggle(); break;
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
        config = SwBattle.empty(config.mode);
        dialog.close();
        render();
        break;
      }
    }
  });
  render();
})();
