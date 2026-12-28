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
    await p.click('[data-action=undo]:visible');
    assert.match(await tick(9),/44%/);
    assert.equal(await p.locator('.av-head.av-extra').count(),0);
    await p.click('[data-action=redo]:visible');
    assert.match(await tick(9),/44%/);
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

    await reset();
    await open({tick:1,uid:'b'});
    await choose('source','c');
    await press('S2 · Resurge');
    assert.equal(await field('recipient').inputValue(),'b','E01 · use the ally under the selected cell');
    await press('Эффект');
    await choose('target','d',2);
    await save();
    await open({eventId:(await current()).id});
    await choose('recipient','a');
    await save();
    assert.deepEqual((await current()).effects.map(f=>f.target),[['a'],['a'],['d']],'E02 · the manual target is independent');
    await open({eventId:(await current()).id});
    await choose('recipient','b');
    await choose('target','b',2);
    await dialog.locator('[aria-label="Эффект выше"]').last().click();
    await save();
    await open({eventId:(await current()).id});
    await choose('recipient','a');
    await save();
    assert.deepEqual((await current()).effects.map(f=>f.target),[['a'],['b'],['a']]);
    console.log('E01/E02 passed · move the skill without retargeting a custom row');

    await reset();
    await open({turn:1,source:'c',uid:'c'});
    await press('S2 · Resurge');
    await choose('source','b');
    await dialog.locator('.ee-save').click();
    assert.ok(await dialog.isVisible(),'E03 · no implicit conversion into a manual cast');
    assert.match(await dialog.locator('.ee-alert').innerText(),/навык/);
    assert.equal(await current(),undefined);
    await press('S2 · Beneficial Hammering');
    await press('Допход');
    await choose('great','true');
    await save();
    const hammer=await current();
    assert.equal(hammer.source,'b');
    assert.equal(hammer.skillId,15607);
    assert.deepEqual(hammer.effects.map(f=>f.status || f.op),['attack','defense','skillShield','extra'],'E07 · GREAT preserves manual effects');
    assert.deepEqual(hammer.effects.slice(0,3).map(f=>f.count),[3,3,3]);
    await open({eventId:hammer.id});
    await choose('great','false');
    await save();
    assert.deepEqual((await current()).effects.map(f=>f.count || f.op),[2,2,'extra']);
    console.log('E03/E07 passed · incompatible skill blocked and GREAT kept the extra turn');

    await reset();
    await open({source:'a',turn:1});
    await press('S3 · Tailwind');
    await press('Эффект');
    await dialog.locator('[aria-label="Эффект выше"]').last().click();
    await dialog.locator('[aria-label="Эффект выше"]').nth(1).click();
    await choose('level','2');
    await save();
    assert.deepEqual((await current()).effects.filter(f=>f.op==='add').map(f=>f.value),[20,34.5]);
    console.log('2A passed · independent manual boost survives a level change');

    const repeating={id:'R',when:'turn',at:1,source:'a',name:'Tailwind',replace:true,every:1,enabled:true,
      monsterId:11533,skillId:2563,cooldown:3,effects:[{op:'add',target:'allies',value:30,defer:true}],
      fallback:{name:'Reserve',effects:[{op:'add',target:'self',value:5}]}};
    await reset([repeating]);
    const second = ()=>p.evaluate(()=>sim().log.filter(r=>r.id==='R' && r.occurrence===2).map(r=>[r.name,r.status]));
    assert.deepEqual(await second(),[['Reserve','applied']]);
    await open({eventId:'R',occurrence:2,turn:2,source:'a'});
    await save();
    assert.deepEqual(await second(),[['Reserve','applied']],'E04 · reopen leaves the cooldown fallback intact');
    assert.deepEqual(await current(),repeating,'a no-op save must not create an override');
    await open({eventId:'R',occurrence:2,turn:2,source:'a'});
    await field('value').fill('32');
    await save();
    assert.deepEqual((await current()).overrides[2].fallback,repeating.fallback);
    assert.deepEqual(await second(),[['Reserve','applied']]);
    console.log('E04 passed · fallback kept on a no-op save and on individual edits');

    const rotation={id:'R',when:'turn',at:1,source:'a',name:'Rotation',enabled:true,includeExtra:true,
      replace:true,every:1,effects:[],rotation:[1,2].map(n=>({name:'S'+n,effects:[{op:'add',target:'self',value:n}]})),
      overrides:{3:{name:'Manual',effects:[]}}};
    await reset([rotation],true);
    await open({eventId:'R'});
    await dialog.locator('.ee-secondary button').filter({hasText:'Вернуть связь'}).click();
    assert.deepEqual(await current(),{...rotation,except:[1]},'E05 · preserve later steps and overrides');
    assert.deepEqual(await p.evaluate(()=>sim().turns.slice(0,4).map(t=>t.action)),['Первый ход','S2','Manual','S2']);
    await open({eventId:'R'});
    await press('Удалить серию');
    assert.equal(await current(),undefined);
    console.log('E05 passed · relink and delete series are separate actions');

    const series={id:'R',when:'tick',at:5,every:3,end:14,source:'a',phase:'before',name:'Series',
      effects:[{op:'add',target:'self',value:1}]};
    await reset([series],true);
    await open({eventId:'R',occurrence:8,tick:8});
    assert.equal(await dialog.locator('.ee-tabs button').first().innerText(),'Применение №2');
    await field('value').fill('12');
    await save();
    assert.equal((await current()).overrides[8].effects[0].value,12);
    assert.deepEqual(Object.keys((await current()).overrides),['8']);
    console.log('Series passed · application 2 keeps its edit on tick 8');

    await reset([],true);
    await open({tick:1});
    await choose('op','percent');
    assert.match(await dialog.locator('.ee-preview').innerText(),/боевую SPD/);
    await field('value').fill('20');
    await save();
    assert.equal(await p.evaluate(()=>sim().frames[1].speeds[0]),240);
    for (const [phase,bar] of [['before',114000],['ready',100000]]) {
      await reset([],true);
      await open({tick:1});
      await choose('phase',phase);
      await choose('op','fill');
      assert.match(await dialog.innerText(),/прирост/);
      await save();
      assert.equal(await p.evaluate(()=>sim().frames[1].bars[0]),bar);
    }
    await reset([],true);
    await open({tick:1});
    await choose('op','apply');
    await choose('status','down');
    assert.equal(await field('debuff').count(),0);
    await save();
    assert.equal(await p.evaluate(()=>sim().frames[1].speeds[0]),140);
    console.log('Manual effects passed · combat speed, fill timing and negative SPD status');

    await reset([],true);
    await open(opener);
    await press('Допход');
    await save();
    assert.equal(await p.evaluate(()=>sim().frames[9].bars[0]),44000);
    await open({eventId:(await current()).id});
    await choose('kind','add');
    await save();
    assert.equal(await p.evaluate(()=>sim().frames[9].bars[0]),44000,'E06 · switching a saved opening must keep only the extra turn');
    assert.deepEqual((await current()).effects.map(f=>f.op),['extra']);
    console.log('E06 passed · changing a previously saved replacement into an addition');

    await reset([],true);
    await open(opener);
    await choose('kind','add');
    await press('Допход');
    await press('Ротация');
    await choose('kind','cast');
    await save();
    assert.equal(await p.evaluate(()=>sim().frames[9].bars[0]),44000);
    await open({eventId:(await current()).id});
    await choose('kind','add');
    await save();
    assert.deepEqual((await current()).rotation[0].effects.map(f=>f.op),['extra']);
    assert.equal(await p.evaluate(()=>sim().frames[9].bars[0]),44000);
    const explicit={id:'manual',when:'turn',source:'a',at:1,replace:true,
      effects:[{op:'add',target:'allies',value:30,defer:true}]};
    await reset([explicit],true);
    await open({eventId:'manual'});
    await choose('kind','add');
    await save();
    assert.deepEqual((await current()).effects,explicit.effects);
    assert.equal(await p.evaluate(()=>sim().frames[9].bars[0]),74000,'do not silently remove an intentional manual boost');
    console.log('E06 passed · rotation switches and intentionally separate boosts');

    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
}

main().catch(error=>{console.error(error);process.exitCode=1;});
