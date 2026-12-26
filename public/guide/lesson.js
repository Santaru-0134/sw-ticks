(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const icon = key => `<svg class="icon" aria-hidden="true"><use href="#i-${key}"/></svg>`;
  const portrait = unit => `<img src="../portraits/${unit.monsterId}.png" class="emblem" alt="">`;
  const percent = n => (n/1000).toFixed(2).replace('.',',') + '%';
  const lesson = SwWorkspace.example('megan');
  let run = SwTicks.simulate(lesson);
  const cut = SwWorkspace.inspect(lesson,run);
  const first = run.turns[0].tick, last = cut.enemy.tick;
  const base = run.units[cut.ally].plus;
  let step = 0, tick = first, done = false;
  const titles = ['Кто ходит первым','Что такое тик','Почему случился вклин','Как исправить вклин'];
  const story = [
    ['Кто сходит первым?', 'Меган и Лушен должны обойти Клару. Первым ходит тот, кто быстрее заполнит шкалу до 100%.'],
    ['Один тик за раз', 'Тик — короткий шаг времени. С каждым тиком шкалы растут. Чем выше SPD монстра, тем быстрее заполняется его шкала.'],
    ['Почему Клара вклинилась?', `Меган дала Лушену 20% шкалы. На тике ${last} и Лушен, и Клара перешли за 100%. Ход получает тот, у кого шкала заполнена сильнее.`],
    ['Всего одна единица SPD', `Лушен отстаёт всего на ${percent(cut.gap).slice(0,-1)} п. п. Добавь ему ${cut.increase} SPD и посмотри, как изменится очередь.`],
  ];
  const next = ['Что такое тик?', 'Откуда вклин?', 'Исправить вклин'];
  function drawTick() {
    const frame = run.frames[tick];
    $('#gauges').innerHTML = `<div class="axis"><span>100%</span></div>` + run.units.map((unit,i) =>
      `<div class="bar side-${unit.side} ${frame.actor === i ? 'moving' : ''}">
        <div class="bar-label">${portrait(unit)}${unit.name}${i === frame.actor ? '<small>Ходит</small>' : ''}</div>
        <strong>${percent(frame.bars[i])}</strong>
        <div class="track"><div style="width:${100*frame.bars[i]/(SwTicks.FULL*1.2)}%"></div></div>
      </div>`).join('');
    if (step !== 1) return;
    $('#current').textContent = 'Тик ' + tick;
    for (const button of document.querySelectorAll('[data-tick]')) {
      button.setAttribute('aria-pressed', Number(button.dataset.tick) === tick);
    }
    $('[data-shift="-1"]').disabled = tick === 1;
    $('[data-shift="1"]').disabled = tick === last;
    $('#explanation').textContent = tick === first ? 'Меган даёт союзникам +20% шкалы.' :
      tick === last ? 'Залив сработал один раз. Клара опережает Лушена.' : 'Пока никто не набрал 100% шкалы.';
  }

  function render() {
    tick = step < 2 ? first : last;
    const frame = run.frames[last];
    const advantage = percent(frame.bars[cut.ally] - frame.bars[cut.enemy.actor]).slice(0,-1);
    const [title, body] = done ? ['Лушен успел!', `С +${base+cut.increase} SPD Лушен ходит раньше Клары. Его преимущество — ${advantage} п. п. шкалы.`] : story[step];
    $('#story').innerHTML = `<b class="${done ? 'green' : ''}">${done ? 'Вклин устранён' : `Шаг ${step+1} из 4`}</b>
      <h2>${title}</h2><p>${body}</p>`;
    $('#steps').innerHTML = titles.map((label,i) => `<button data-go="${i}" aria-label="${i+1}. ${label}"
      ${i===step ? 'aria-current="step"' : ''} class="${i < step || done ? 'complete' : ''}">
      <span>${i < step || done ? icon('check') : i+1}</span>${label}</button>`).join('');
    if (step === 3) {
      $('#demo').innerHTML = `<div class="panel-top"><h2>Порядок ходов</h2><span>Тик ${last}</span></div>
        <div class="queue">${run.turns.slice(0,3).map(({actor}) => {
          const u = run.units[actor];
          return `<div class="turn side-${u.side}">${portrait(u)}<b>${u.name}</b></div>`;
        }).join('')}</div>
        <div class="compare">${[cut.ally,cut.enemy.actor].map(i =>
          `<div><b>${run.units[i].name}</b>${i===cut.ally ? `<small>+${run.units[i].plus} SPD</small>` : ''}
          <strong class="${run.units[i].side ? 'foe' : done ? 'green' : ''}">${percent(frame.bars[i])}</strong></div>`).join('')}</div>
        ${done ? `<a class="btn primary" href="../index.html">${icon('calc')}Вернуться к калькулятору</a>` :
          `<button class="btn primary" data-go="fix">${icon('plus')}Добавить Лушену ${cut.increase} SPD</button>`}`;
      $('#options').innerHTML = done ? `<button data-go="reset">${icon('reset')}Повторить урок</button>` :
        `<button data-go="2">${icon('book')}Вернуться к объяснению</button>`;
      return;
    }
    const picker = `<div class="stepper"><button data-shift="-1" aria-label="Предыдущий тик">${icon('left')}</button>
      <span id="current"></span><button data-shift="1" aria-label="Следующий тик">${icon('right')}</button></div>`;
    const ticks = Array.from({length:last},(_,i) =>
      `<button data-tick="${i+1}"><span>Тик </span>${i+1}</button>`).join('');
    $('#demo').innerHTML = `<div class="panel-top"><h2>Шкала хода</h2>${step === 1 ? picker : `<span>Тик ${tick}</span>`}</div>
      <div id="gauges" aria-live="polite"></div>
      ${step === 1 ? `<div class="choose">${ticks}</div><p id="explanation"></p>` :
        step === 0 ? `<div class="report">${icon('info')}Меган ходит первой.</div>` :
        `<div class="report cut">${icon('warn')}Клара опережает Лушена всего на ${percent(cut.gap).slice(0,-1)} п. п. шкалы.</div>`}`;
    drawTick();
    $('#options').innerHTML = (step === 0 ? '<a href="../index.html" class="btn">Выйти</a>' :
      `<button class="btn" data-go="${step-1}">Назад</button>`) +
      `<button class="btn primary" data-go="${step+1}">${next[step]}</button>`;
  }

  document.addEventListener('click', event => {
    const btn = event.target.closest('button');
    if (!btn) return;
    const {go,shift,tick:choice} = btn.dataset;
    if (choice || shift) {
      tick = choice ? +choice : tick + Number(shift);
      return drawTick();
    }
    done = go === 'fix';
    step = done ? 3 : go === 'reset' ? 0 : +go;
    lesson.teams[0].units[cut.ally].plus = base + (done ? cut.increase : 0);
    run = SwTicks.simulate(lesson);
    render();
    $('#steps [aria-current]').focus({preventScroll:true});
    window.scrollTo(0,0);
  });
  render();
})();
