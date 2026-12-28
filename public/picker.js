const MonsterPicker = (() => {
  'use strict';
  const { byId, elements, search, select } = SwCatalog;
  const picker = document.querySelector('#picker');
  const $ = selector => picker.querySelector(selector);
  const input = $('#query');
  const list = $('#catalog-list');
  const scroll = $('.picker-scroll');
  const forms = $('#form-filter');
  const more = $('#more-results');
  const storageKey = 'sw-ticks.recent.v1';
  const practice = new URLSearchParams(location.search).get('practice') === 'megan';
  const batchSize = 36;
  let element, matches, position, previous, onChoose, rememberChoice;
  let recent = [];
  try {
    const ids = practice ? [] : JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(ids)) recent = ids.filter(id => byId.has(id)).slice(0,8);
  } catch { /* Use in-memory history if storage is unavailable. */ }

  function portrait(m) {
    return `<img class="emblem portrait ${m.element}" width="42" height="42" loading="lazy"
      src="portraits/${m.id}.png" alt="">`;
  }

  $('#elements').innerHTML = Object.entries({ '': 'Все', ...elements }).map(([id,text]) =>
    `<button data-element="${id}" class="${id}">${id ? '<i></i>' : ''}${text}</button>`).join('');

  function showNext() {
    const start = list.children.length;
    const items = matches.slice(start, start + batchSize);
    const russian = /[а-яё]/i.test(input.value);
    const fragment = document.createDocumentFragment();
    for (const [i,m] of items.entries()) {
      const row = document.createElement('button');
      row.type = 'button';
      row.setAttribute('role', 'option');
      row.tabIndex = -1;
      row.id = 'entry-' + m.id;
      row.dataset.index = start + i;
      row.className = 'entry ' + m.element;
      row.setAttribute('aria-selected', 'false');
      row.innerHTML = portrait(m) + '<span class="entry-text"><b></b><small></small></span>' +
        `<span class="entry-speed">${m.speed}<small>SPD</small></span>`;
      const title = row.querySelector('b');
      const localized = russian && m.nameRu;
      title.textContent = localized ? m.nameRu : m.name;
      if (m.badge) {
        const badge = document.createElement('em');
        badge.textContent = m.badge;
        title.append(badge);
      }
      if (m.nameRu && m.nameRu !== m.name) {
        const second = document.createElement('span');
        second.className = 'second-name';
        second.textContent = ' · ' + (localized ? m.name : m.nameRu);
        title.append(second);
      }
      const family = localized ? m.familyRu : m.family;
      const sub = [elements[m.element], m.form ? (m.family !== m.name ? family : '') : 'Без пробуждения'];
      const passive = SwPassives.definition({monsterId:m.id});
      if (passive) sub.push(passive.summary || (passive.speed ? `Пассивка +${passive.speed} SPD` :
        m.id === SwPassives.MIRIAM ? 'Усиление бафа SPD' : '+5 SPD за баф'));
      for (const { slot, effects } of SwBattle.allySkillsFor(m.id)) {
        const parts = [];
        if (effects.boost) parts.push('+' + effects.boost.value + '% ATB');
        if (effects.buffTurns) parts.push('баф SPD');
        if (effects.hammer) parts.push('ATK, DEF / GREAT');
        if (effects.extraTurn) parts.push('доп. ход');
        sub.push('S' + slot + ' · ' + parts.join(', '));
      }
      row.querySelector('.entry-text small').textContent = sub.filter(Boolean).join(' · ');
      row.title = [...new Set([m.name, m.nameRu, m.family, m.familyRu, m.badge,
        elements[m.element], m.stars + '★', m.speed + ' SPD'].filter(Boolean))].join(' · ');
      fragment.append(row);
    }
    list.append(fragment);
    more.hidden = list.children.length >= matches.length;
  }

  function highlight(index, move = true) {
    if (!matches.length) return;
    index = Math.min(matches.length-1, Math.max(0, index));
    while (index >= list.children.length) showNext();
    list.children[position]?.setAttribute('aria-selected','false');
    position = index;
    const active = list.children[index];
    active.setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', active.id);
    if (move) active.scrollIntoView({block:'nearest'});
  }

  function update() {
    $('#elements').querySelectorAll('button').forEach(b =>
      b.setAttribute('aria-pressed', b.dataset.element === element));
    matches = search(input.value, element, forms.value, recent);
    list.replaceChildren();
    scroll.scrollTop = 0;
    input.removeAttribute('aria-activedescendant');
    position = 0;
    const filtering = input.value.trim() || element || forms.value;
    $('#matches').textContent = (filtering ? 'Найдено ' : 'В каталоге ') +
      matches.length.toLocaleString('ru-RU');
    $('#no-matches').hidden = matches.length > 0;
    showNext();
    highlight(0, false);
  }

  function choose(index) {
    const m = matches[index];
    if (!m) return;
    if (rememberChoice) {
      recent = [m.id, ...recent.filter(id => id !== m.id)].slice(0,8);
      try { localStorage.setItem(storageKey, JSON.stringify(recent)); } catch {}
    }
    picker.close();
    onChoose(select(m, previous));
  }

  list.addEventListener('click', event => {
    const row = event.target.closest('.entry');
    if (row) choose(+row.dataset.index);
  });
  input.addEventListener('input', update);
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    const columns = getComputedStyle(list).gridTemplateColumns.split(' ').length;
    if (event.key === 'Enter') {
      event.preventDefault();
      choose(position);
    } else if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      const step = matches.length <= columns ? 1 : columns;
      highlight(position + (event.key === 'ArrowDown' ? step : -step));
    } else if (columns > 1 && ['ArrowRight','ArrowLeft'].includes(event.key) &&
       (!input.value || event.altKey || (event.key === 'ArrowRight' && input.selectionStart === input.value.length))) {
      event.preventDefault();
      highlight(position + (event.key === 'ArrowRight' ? 1 : -1));
    }
  });
  forms.addEventListener('change', update);
  $('#elements').addEventListener('click', event => {
    const filter = event.target.closest('button');
    if (!filter) return;
    element = filter.dataset.element === element ? '' : filter.dataset.element;
    update();
  });
  $('#cancel-pick').onclick = () => picker.close();
  more.onclick = showNext;
  scroll.addEventListener('scroll', () => {
    if (!more.hidden && scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop < 120) showNext();
  });
  const manual = $('#manual');
  $('#custom-unit').onclick = () => {
    picker.classList.add('manual');
    $('#picker-title').textContent = 'Свой монстр';
    $('#custom-name').value = input.value.trim() || (previous?.monsterId ? '' : previous?.name || '');
    $('#custom-base').value = previous?.base ?? 100;
    $('#custom-name').focus();
    $('#custom-name').select();
  };
  $('#back-to-list').onclick = () => {
    picker.classList.remove('manual');
    $('#picker-title').textContent = previous ? 'Заменить монстра' : addTitle;
    input.focus();
  };
  manual.onsubmit = event => {
    event.preventDefault();
    picker.close();
    onChoose({ monsterId: null, name: $('#custom-name').value.trim(), base: +$('#custom-base').value,
      plus: previous?.plus ?? 0, swift: previous?.swift ?? false, boost: previous?.monsterId ? 0 : previous?.boost ?? 0 });
  };

  let addTitle;
  function open(unit, callback, { remember = true, side = 0 } = {}) {
    addTitle = side ? 'Добавить соперника' : 'Добавить союзника';
    rememberChoice = remember && !practice;
    picker.classList.remove('manual');
    previous = unit;
    onChoose = callback;
    element = forms.value = input.value = '';
    $('#picker-title').textContent = previous ? 'Заменить монстра' : addTitle;
    $('#pick-note').textContent = previous
      ? 'Руны и артефакты сохранятся. Эффекты навыков и личная лидерка сбросятся.'
      : 'Базовая SPD подставится автоматически.';
    picker.showModal();
    update();
    input.focus();
  }

  return { open, portrait };
})();
