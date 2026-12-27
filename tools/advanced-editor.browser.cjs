// Run from the repository with Playwright available on NODE_PATH.
// This exercises the real lazy loader locally, then drives isolated draft cases.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

async function main() {
  const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'});
  try {
    console.log('Chrome',browser.version());
    const p = await browser.newPage({viewport:{width:1366,height:768}});
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on('pageerror',err=>errors.push(err.message));
    const dialog = p.locator('.ee-dialog[open]');
    const field = name => dialog.locator('[data-ee="'+name+'"]:visible').first();
    const choose = (name,value) => field(name).selectOption(value);
    const fill = (name,value) => field(name).fill(value);
    const press = name => dialog.getByRole('button',{name,exact:true}).first().click();
    const close = async () => {
      await p.keyboard.press('Escape');
      await dialog.waitFor({state:'detached'});
    };
    const save = async () => {
      await dialog.locator('.ee-save').click();
      if (await dialog.isVisible()) throw Error('Not saved. '+await dialog.locator('.ee-alert').innerText());
    };
    const create = async () => {
      await p.locator('[data-av=create]').click();
      await field('when').waitFor();
    };
    const left = () => p.locator('.av-scroll').evaluate(el=>el.scrollLeft);
    const url = pathToFileURL(path.resolve(__dirname,'../public/index.html'));
    url.search = '?practice=megan';
    await p.goto(url.href);
    await p.click('#view-switch [data-view=advanced]');
    await p.click('.av-cell[data-row="0"][data-col="1"]');
    await create();
    assert.equal(await field('when').inputValue(),'tick');
    assert.equal(await field('at').inputValue(),'1');
    await fill('value','2');
    await save();
    await p.locator('.av-cell[data-row="0"].actor').first().click();
    await create();
    assert.equal(await field('when').inputValue(),'turn');
    assert.match(await dialog.locator('.ee-presets').innerText(),/Spell of Strengthening/);
    await fill('value','35');
    await save();
    await p.click('[data-av=relink]');
    await p.locator('[data-av=relink]').waitFor({state:'detached'});

    await p.selectOption('.av-jump select','turn');
    await p.fill('.av-jump input','40');
    await p.press('.av-jump input','Enter');
    const before = await left();
    assert.ok(before>0);
    await p.locator('.av-cell[data-active]').hover();
    assert.equal(await left(),before);
    await create();
    await field('op').hover();
    assert.equal(await left(),before);
    await close();
    assert.equal(await left(),before);
    await create();
    await press('Создать заметку без влияния на расчёт');
    await fill('name','Ход 40');
    await save();
    await p.locator('.av-panel').getByText(/Ход 40/).first().waitFor();
    assert.equal(await left(),before);
    console.log('Empty tick, opening skill and relink passed. Scroll position before/after hover, cancel and apply:',before,await left());

    // Retain the same scripts, without modifying any personal team or library.
    await p.evaluate(()=>{
      window.testUnits = [
        {uid:'a',monsterId:11533,side:0,slot:0,name:'Bernard 2A',base:100,plus:85,boost:34.5,buffTurns:2},
        {uid:'b',monsterId:25812,side:0,slot:1,name:'Miriam',base:100,plus:85},
        {uid:'c',monsterId:14111,side:1,slot:0,name:'Luer',base:100,plus:85},
      ];
      window.testScenario = {version:1,events:[],horizon:40};
    });
    const open = (params={}) => p.evaluate(params=>SwEventEditor.open({
      units:window.testUnits,scenario:window.testScenario,tick:7,target:'a',
      onSave:events=>{window.testScenario.events=events;},...params,
    }),params);
    const events = () => p.evaluate(()=>window.testScenario.events);

    await open({source:'a',turn:1});
    await choose('level','1');
    await press('Ротация');
    await press('Добавить шаг');
    await fill('name','Третий шаг');
    await press('Эффект');
    await choose('op','loss');
    await fill('nemesis','0');
    await save();
    const series = (await events())[0];
    assert.equal(series.rotation.length,3);
    assert.equal(series.rotation[0].effects[0].value,31.5);
    assert.equal(series.rotation[2].effects[0].op,'loss');
    assert.equal(series.rotation[2].effects[0].nemesis,0);
    await open({eventId:series.id,occurrence:5});
    await press('Эффект');
    await fill('value','77');
    await save();
    const edited = (await events())[0];
    assert.equal(edited.overrides[5].effects[0].value,77);
    assert.equal(edited.rotation[1].effects.length,0);
    await open({eventId:series.id,occurrence:5});
    await press('Вернуть из серии');
    assert.deepEqual((await events())[0],series);

    await open({source:'b',target:'b',turn:1});
    await press('S2 · Beneficial Hammering');
    await choose('great','true');
    await save();
    assert.equal((await events())[1].effects.length,3);
    await open({source:'c',target:'c',turn:1});
    await press('S2 · Arrest');
    await choose('recipient','b');
    await save();
    assert.deepEqual((await events())[2].effects[0].target,['b']);

    await open();
    await choose('when','reaction');
    await choose('trigger','hit');
    await choose('target','many');
    await dialog.locator('.ee-many input').first().uncheck();
    await dialog.locator('.ee-many input').nth(1).check();
    await dialog.locator('.ee-many input').nth(2).check();
    await dialog.locator('[data-ee-details=conditions] summary').click();
    await dialog.locator('[data-ee-details=conditions] [data-ee=source]').selectOption('a');
    await dialog.locator('[data-ee-details=conditions] [data-ee=target]').selectOption('b');
    await fill('hpBelow','80');
    await dialog.locator('[data-ee-details=repeat] summary').click();
    await fill('every','2');
    await fill('end','9');
    await save();
    const reaction = (await events())[3];
    assert.deepEqual(reaction.effects[0].target,['b','c']);
    assert.equal(reaction.condition.source,'a');
    assert.equal(reaction.condition.hpBelow,80);
    assert.equal(reaction.every,2);

    await open();
    await choose('when','after');
    await choose('parent',series.id);
    await fill('parentAt','3');
    await save();
    assert.equal((await events())[4].parentAt,3);
    await open();
    await choose('op','form');
    await fill('monsterId','Bernard');
    await p.keyboard.press('Tab');
    await choose('form','11533');
    await save();
    assert.equal((await events())[5].effects[0].monsterId,11533);
    await open();
    await choose('op','apply');
    await choose('status','custom');
    await dialog.locator('[data-ee=status][type=text]').fill('Метка');
    await save();
    assert.equal((await events())[6].effects[0].status,'Метка');

    await open({source:'a',turn:2});
    await press('S3 · Tailwind');
    await dialog.locator('[data-ee-details=cast0cd] summary').click();
    await press('Каждый ход по готовности');
    await field('hasFallback').check();
    await dialog.locator('.ee-fallback .ee-add button').first().click();
    await save();
    assert.equal((await events())[7].fallback.effects.length,1);

    await open({source:'b'});
    const ops = await field('op').locator('option').evaluateAll(options=>options.map(v=>v.value));
    for (const op of ops) await choose('op',op);
    assert.ok(ops.length>=40);
    await close();
    await open({source:'c',target:'c',turn:4});
    await press('S3 · Crime Alert');
    await press('Допход');
    for (const width of [320,375,390,1366,1920]) {
      await p.setViewportSize({width,height:width>390?768:812});
      assert.ok(await dialog.locator('.ee-body').evaluate(el=>el.scrollWidth===el.clientWidth));
      assert.ok(await dialog.locator('.ee-save').isVisible());
    }
    await close();
    assert.equal((await events()).length,8);
    assert.deepEqual(errors,[]);
    console.log('Opening, rotations, exception, Nemesis, GREAT, reactions, targeting, form, cooldown,',
      ops.length,'operation selectors, responsive layout and cancel passed.');
  } finally { await browser.close(); }
}

main().catch(error=>{console.error(error);process.exitCode=1;});
