// Standalone editor regressions. Use an isolated profile, never a player's saves.
'use strict';
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

async function main() {
  const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'});
  try {
    const p = await browser.newPage({viewport:{width:1366,height:768}});
    p.setDefaultTimeout(4500);
    const errors = [];
    p.on('pageerror',err=>errors.push(err.message));
    const url = pathToFileURL(path.resolve(__dirname,'../public/index.html'));
    const config = {mode:'normal',draftId:'audit',teams:[
      {tower:15,lead:0,units:[{uid:'a',name:'A',base:100,plus:85,boost:30}]},
      {tower:15,lead:0,units:[]}
    ],scenario:{version:1,events:[],horizon:40,units:{}}};
    await p.goto(url.href);
    await p.evaluate(c=>localStorage.setItem('sw-ticks.battle.v2',JSON.stringify(c)),config);
    const enter = async () => {
      await p.reload();
      await p.click('#view-switch [data-view=advanced]');
      await p.locator('.av-cell').first().waitFor();
    };
    const tick = async n => {
      await p.selectOption('.av-jump select','tick');
      await p.fill('.av-jump input',String(n));
      await p.press('.av-jump input','Enter');
      await p.click('[data-active]');
      return p.locator('[data-active]').getAttribute('aria-label');
    };
    const dialog = p.locator('.ee-dialog[open]');
    const field = (name,i=0)=>dialog.locator('[data-ee='+name+']:visible').nth(i);
    const choose = (name,value,i)=>field(name,i).selectOption(value);
    const press = name=>dialog.getByRole('button',{name,exact:true}).first().click();
    const save = async () => {
      await dialog.locator('.ee-save').click();
      if (await dialog.isVisible()) throw Error('Not saved. '+await dialog.locator('.ee-alert').innerText());
    };
    await enter();
    assert.match(await tick(9),/44%/);
    await tick(8);
    await p.click('[data-av=create]');
    await choose('kind','add');
    await press('Допход');
    await save();
    assert.match(await tick(9),/44%/,'E06 · the inherited 30% boost must fire once');
    assert.match(await tick(8),/ход 1/);
    assert.ok(await p.locator('.av-head.av-extra').count());
    await enter();
    assert.match(await tick(9),/44%/);
    console.log('E06 passed · one inherited boost after adding an extra turn and reloading');

    const reset = (events=[],solo=false)=>p.evaluate(({events,solo})=>{
      const member = (uid,monsterId,slot,side=0)=>({uid,name:uid,monsterId,base:100,plus:85,slot,side});
      const teams = solo ? [[{...member('a',null,0),boost:30}],[]] : [
        [member('a',11533,0),member('b',25812,1),member('c',10911,2)],[member('d',14111,0,1)]
      ];
      window.fight = {mode:'normal',teams:teams.map(units=>({units,tower:15,lead:0}))};
      window.sc = {version:1,horizon:12,events};
      window.sim = ()=>SwScenario.simulate(fight,sc);
    },{events,solo});
    const open = (params={})=>p.evaluate(opts=>{
      const run=sim();
      SwEventEditor.open({battle:fight,scenario:sc,units:run.units,run,uid:'a',tick:1,
        onSave:events=>{sc.events=JSON.parse(JSON.stringify(events));},...opts});
    },params);
    const current = ()=>p.evaluate(()=>sc.events[0]);
    const opener = {source:'a',turn:1};
    await reset([],true);
    await open(opener);
    await press('Ротация');
    await choose('kind','add');
    await press('Обычная атака без влияния на очередь');
    await save();
    assert.equal((await current()).replace,false);
    assert.equal(await p.evaluate(()=>sim().frames[9].bars[0]),44000);
    console.log('E08 passed · additional rotation preserves the opening');

    await reset([],true);
    await open(opener);
    await press('Допход');
    await choose('kind','add');
    await choose('kind','cast');
    await choose('kind','add');
    await press('Ротация');
    assert.equal(await field('kind').inputValue(),'add');
    await save();
    assert.deepEqual((await current()).rotation[0].effects.map(f=>f.op),['extra']);
    assert.equal(await p.evaluate(()=>sim().frames[9].bars[0]),44000);

    await reset([],true);
    await open(opener);
    await choose('kind','add');
    await choose('source','a');
    await choose('kind','cast');
    await press('Допход');
    await save();
    assert.equal(await p.evaluate(()=>sim().frames[9].bars[0]),44000);

    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
}

main().catch(error=>{console.error(error);process.exitCode=1;});
