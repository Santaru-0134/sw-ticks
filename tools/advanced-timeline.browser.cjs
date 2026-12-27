'use strict';
// A separate browser context, no real player saves or network calls.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const url=require('node:url').pathToFileURL(path.resolve(__dirname,'../public/index.html')).href;
const output=process.argv[2] && path.resolve(process.argv[2]);
async function test(){
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true});
try {
const p=await browser.newPage({viewport:{width:1366,height:768}});
const page=p;
const errors=[];
p.on('pageerror',e=>errors.push(String(e)));
p.on('console',m=>{ if(m.type()==='error')errors.push(m.text()); });
p.setDefaultTimeout(5000);
const l=s=>p.locator(s).first(),click=async s=>l(s).click(),act=async a=>click('[data-action="'+a+'"]:visible'),resize=async(width,height=844)=>p.setViewportSize({width,height});
async function snap(name) {
 if(!output)return;
 await fs.mkdir(output,{recursive:true});
 await p.evaluate(()=>document.fonts.ready);
 await p.screenshot({path:path.join(output,name+'.png')});
}
await p.goto(url);
  const unit=(name,plus,uid,bonus={})=>({base:100,plus,name,uid,boost:0,artifact:0,buffTurns:0,...bonus});
  const team=(units,lead=0)=>({units,tower:15,lead});
  const make=(allies,foes=[],events=[])=>({mode:'normal',draftId:'lab',teams:[team(allies),team(foes)],scenario:{version:1,events,horizon:40,units:{}}});
  const one=make([unit("Цель",85,"one")]);
  const roster=make([unit("Bernard 2A",205,"u1",{monsterId:11533,swift:true,base:111,buffTurns:2,boost:34.5}),unit("Miriam",158,"u2",{monsterId:25812,base:103,hammer:3}),unit("Elsharion",121,"u3",{monsterId:19214,will:true})],
  [unit("Clara",196,"f1",{monsterId:13912,base:103,swift:true}),unit("Chilling",121,"f2",{monsterId:20711,base:101,chilling:'will'}),unit("Megan",110,"f3",{monsterId:15911,base:97,boost:20})],
  [{id:'test1',when:'tick',name:'Ускорение',at:7,phase:'before',effects:[{op:'add',value:15,target:['u2']}]},{id:"test2",when:"turn",at:3,source:'u2',name:'Дополнительный ход',effects:[{op:'extra',target:'self'}]}]);
  const read=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('sw-ticks.battle.v2')));
  const av=s=>'[data-av="'+s+'"]';
  const ui=async b=>{await page.evaluate(x=>{localStorage.clear();localStorage.setItem('sw-ticks.battle.v2',JSON.stringify(x))},b);await page.reload();await click('#view-switch [data-view=advanced]');await l('.av-cell').waitFor();await p.mouse.move(0,0)};

  await resize(1366,768);
  await click('#view-switch [data-view=advanced]');
  await click('.av-empty [data-av=add]');
  await p.fill('#query','Bernard');
  await p.press('#query','Enter');
  await l('.av-cell').waitFor();
  await p.fill('[data-plus="0-0"]','123');
  await click('#view-switch [data-view=normal]');
  assert.equal(await l('#teams input[data-field=plus]').inputValue(),'123');
  await ui(one);
  const to=async (n,by='turn')=>{await p.selectOption('.av-jump select',by);await p.fill('.av-jump input',String(n));await p.press('.av-jump input','Enter')};
  const headings=()=>p.locator('.av-panel-top').innerText();
  const at=()=>p.locator('[data-active]').getAttribute('aria-label');
  const point=()=>p.locator('.av-scroll').evaluate(el=>el.scrollLeft);
  await to(40);
  assert.match(await at(),/Тик 320/);
  await click(av('limit20'));assert.match(await at(),/Тик 160/);await click(av('limit40'));assert.match(await at(),/Тик 320/);
  await p.check('.av-empty-ticks input');
  assert.match(await at(),/Тик 320/);
  await click('.av-gap:visible');
  await p.uncheck('.av-empty-ticks input');
  await to(7,'tick');
  await click('[data-active]');
  await click(av('create'));
  await l('.ee-dialog[open]').waitFor();await p.fill('[data-ee=value]','2');await click('.ee-save');
  assert.equal((await read()).scenario.events.length,1);
  console.log('After:',await at(), await p.locator('.av-change').innerText());
  await to(1);assert.match(await at(),/Тик 7 /);
  await act('undo');assert.match(await at(),/Тик 8 /);await act('redo');assert.match(await at(),/Тик 7 /);
  await to(40);console.log('40:',await at(),await point());
  await act('save');await p.fill('#save-form input','тест');await p.press('#save-form input','Enter');
  await click('#view-switch [data-view=normal]');assert.ok(await p.isVisible('#scenario-notice'));
  await p.fill('#teams input[data-field=plus]','90');
  await click('#view-switch [data-view=advanced]');console.log('return:',await at(),await point());
  await act('clear');await act('confirm-clear');await act('packs');await act('load-pack');console.log('restored:',await at(),await point());
  assert.match(await at(),/ход 40/);
  await click('[data-active]');await p.keyboard.press('ArrowLeft');console.log(await at());await p.keyboard.press('Escape');
  assert.ok(await l('[data-active]').evaluate(b=>b===document.activeElement));
  await p.keyboard.press('Enter');assert.ok(await p.locator('.av-panel').isVisible());
  await click('.av-card [data-av=edit]');await click('.av-equipment summary');await p.selectOption('.av-equipment select','1');await click('[data-commit]');console.log('run',JSON.stringify((await read()).scenario.units));assert.equal((await read()).scenario.units.one.nemesis,1);

  assert.ok(!errors.length,errors.join('\n'));
  console.log('A01, A02, A12, A15 · tick 320, add, undo, redo, pack, keyboard, Nemesis');
  await ui(make([unit("Цель",89,"one")],[],[
    {id:'personal',source:'one',when:'turn',at:1,name:'Личный',effects:[{op:'note',target:'self'}]},
    {id:'fixed',source:'one',when:'tick',at:8,phase:'before',name:'Фиксированный',effects:[{op:'note',target:'self'}]}
  ]));
  const speed=n=>p.fill('[data-plus="0-0"]',String(n));
  await to(8,'tick');
  await speed(90);
  assert.match(await at(),/Тик 8 /);
  await click(av('events'));
  await click('.av-event [data-av=locate]:has-text("Личный")');
  assert.match(await at(),/Тик 7 · ход 1/);
  await speed(89);
  assert.match(await at(),/Тик 8 · ход 1/);
  await click(av('events'));
  await click('.av-event [data-av=locate]:has-text("Фиксированный")');
  await speed(90);
  assert.match(await at(),/Тик 8 /);
  console.log('A03 · fixed tick and personal occurrence stay anchored after SPD changes');
  await ui(make([unit("Цель",85,"one")],[],[
    {id:'up',when:'start',effects:[{op:'up',target:['one'],count:3}]},
    {id:'down',when:'tick',at:1,phase:'before',effects:[{op:'down',target:['one'],count:1}]},
    {id:'block',when:'tick',at:1,phase:'before',effects:[{op:'block',target:['one'],status:'up',count:1}]}
  ]));
  await click('[data-col="1"][data-row="0"]');
  assert.match(await l('.av-detail').innerText(),/временно не действует/);
  assert.match(await l('.av-detail').innerText(),/Блокировка · SPD ↑/);
  assert.equal(await p.locator('[data-active] img[alt="Ускорение"]').count(),0);
  await ui(roster);
  await click('[data-col="7"][data-row="2"]');
  assert.ok((await l('.av-panel-top').innerText()).includes('Elsharion'));
  const labels=await l('.av-detail').innerText();
  assert.ok(!labels.includes('function '));
  assert.ok(!labels.includes('NaN'));
  await click('.av-source summary');
  await click('.av-rosters [data-av=edit]');
  await p.fill('#draft input[data-field=base]','110');
  await click('[data-commit]');
  assert.equal((await read()).teams[0].units[0].base,110);
  await act('undo');
  assert.equal((await read()).teams[0].units[0].base,111);
  await click(av('teams'));
  assert.ok(await p.evaluate(()=>{
   const box=document.querySelector('.av-scroll').getBoundingClientRect();
   const headers=[...document.querySelectorAll('.av-head')].filter(el=>el.getBoundingClientRect().right<=box.right);
   const rows=[...document.querySelectorAll('.av-row:not(.av-header)')];
   return rows.length===6 && rows.at(-1).getBoundingClientRect().bottom<=innerHeight && headers.length>=8 &&
   headers.every(header=>rows.every(row=>{
    const cell=row.querySelector('[data-col="'+header.dataset.col+'"]');
    return Math.abs(header.getBoundingClientRect().x-cell.getBoundingClientRect().x)<1;
   }));
  }),'A15 header and all 6 rows must fit');
  await to(40);
  await p.locator('.av-jump input').blur();
  await p.mouse.move(2,2);
  await p.waitForTimeout(300);
  await snap('Advanced-1366x768');
  await resize(1920,1080);
  await click(av('teams'));
  await to(3);
  await p.locator('.av-jump input').blur();
  await p.mouse.move(2,2);
  await p.waitForTimeout(300);
  await snap('Advanced-1920x1080');
  for(const w of [320,375,390]){
   await resize(w,844);
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),w);
   assert.ok(await p.isVisible('#settings [data-action=save]'));
   await click('[data-active]');
   await click(av('close'));
   assert.ok(!await p.isVisible('.av-panel'));
   await click('[data-active]');
   assert.ok(await p.isVisible('.av-panel'));
   await click('#view-switch [data-view=normal]');
   assert.ok(!await p.isVisible('#advanced'));
   await click('#view-switch [data-view=advanced]');
  }
  console.log('3×3 on 1366 and 1920, 320/375/390 navigation and panel checks passed');

  const large=make(...[0,1].map(side=>Array.from({length:6},(_,i)=>unit("Длинное имя — " + (i+1)+" / Проверка ширины",190-i*6-side,"x"+(i+6*side)))));
  const events=large.scenario.events;
  events.push({id:'loop',name:'Цикл',source:'x0',when:'turn',at:1,replace:true,every:1,rotation:[{name:'Ускорение',effects:[{op:'up',target:'allies',count:2,duration:'turn'}]},{name:'Залив',effects:[{op:'add',value:15,target:'self'}]},{name:'Урон',effects:[{op:'loss',target:['x7'],value:7}]}]},
   {id:'extra',when:'turn',at:1,source:'x1',name:'Допход',effects:[{op:'extra',target:'self'}]},
   {id:'react',when:'reaction',source:'x2',trigger:'turnEnd',name:'Реакция',effects:[{op:'add',value:0.1,target:'self'}]});
  for(let j=3;j<100;j++) events.push({id:'event'+j,name:'Эффект '+j,when:'tick',at:1+j%30,phase:'before',effects:[{op:'add',target:['x'+(j%12)],value:j%2?1:-1}]});
  await resize(1366,768);
  const perf=[];
  for(const mode of ['normal','rta','raid']){
   large.mode=mode;
   await ui(large);
   assert.equal(await l('.av-notice').innerText(),'');
   assert.equal(await p.locator('.av-row:not(.av-header)').count(),12);
   await p.evaluate(()=>document.fonts.ready);
   const timing=await p.evaluate(async()=>{
    const frame=()=>new Promise(r=>requestAnimationFrame(r)),field=document.querySelector('[data-plus="0-0"]');
    field.focus();
    let times=[];
    for(let i=0;i<36;i++){
     await frame();
     const t=performance.now(),speed=190+i;
     field.value=String(speed);field.dispatchEvent(new Event('input',{bubbles:true}));
     let tries=0;
     while (document.querySelector('[data-base="0-0"]').textContent!=String(speed+115) || !document.querySelector('.av-scroll [data-active]') || document.querySelector('.av-stale')){
      if(++tries>150) throw new Error('Видимая лента не обновилась');
      await frame();
     }
     await frame();
     if(document.activeElement!==field)throw new Error('Фокус потерян');
     if(i>=6)times.push(performance.now()-t);
    }
    for(let i=0;i<30;i++){
      field.value=String(220+i);field.dispatchEvent(new Event('input',{bubbles:true}));
    }
    return times;
   });
   await p.waitForFunction(()=>document.querySelector('[data-base="0-0"]').textContent==='364'&&!document.querySelector('.av-stale'));
   assert.equal((await read()).teams[0].units[0].plus,249);
   timing.sort((a,b)=>a-b);
   perf.push({mode,median:timing[14].toFixed(1),p95:timing[28].toFixed(1),max:timing[29].toFixed(1)});
  }
  console.log(browser.version(),require('os').cpus()[0]?.model,perf);
assert.deepEqual(errors,[]);
} finally { await browser.close(); }
}
test().catch(error=>{console.error(error);process.exitCode=1;});
