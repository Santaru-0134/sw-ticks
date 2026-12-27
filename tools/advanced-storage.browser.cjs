// Standalone UI regression. Run with Node.js 24 and Playwright installed outside
// the static site. All requests use an isolated virtual GitHub Pages subpath.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '../public');
const origin = 'https://test.invalid/sw-ticks/';
const draft = 'sw-ticks.battle.v2', library = 'sw-ticks.packs.v1';

async function main() {
  const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'});
  try {
    console.log('Chrome', browser.version());
    const page = await browser.newPage({ viewport:{width:1366,height:768} });
    page.setDefaultTimeout(5000);
    const errors = [];
    let mode = 'off', failures = 0;
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', async route => {
      const url = route.request().url();
      if (!url.startsWith(origin)) return route.abort();
      const entry = new URL(url).pathname.slice('/sw-ticks/'.length);
      const file = path.resolve(root,entry.endsWith('/') || !entry ? entry+'index.html' : entry);
      if (!file.startsWith(root+path.sep)) return route.abort();
      if (mode === 'off' && file === path.join(root,'index.html')) {
        const html = await fs.readFile(file,'utf8');
        assert.ok(html.includes('data-advanced="on"'));
        return route.fulfill({ contentType:'text/html; charset=utf-8', body:html.replace('data-advanced="on"','data-advanced="off"') });
      }
      if (mode === 'broken' && entry === 'scenario.js') {
        failures++;
        return route.abort();
      }
      try { await route.fulfill({path:file}); } catch { await route.abort(); }
    });
    const read = key => page.evaluate(k => JSON.parse(localStorage.getItem(k)),key);
    const action = (name,scope = '') => page.locator(scope+' [data-action="'+name+'"]:visible').first().click();
    const row = (team,index) => '[data-side="'+team+'"] [data-slot="'+index+'"]';
    const spd = (team,index) => page.locator(row(team,index)+' input[data-field="plus"]');
    const add = async(team,name,value) => {
      const slot = await page.locator('#teams .team[data-side="'+team+'"] .unit').count();
      await action('add','#teams .team[data-side="'+team+'"]');
      await page.fill('#query',name);
      await page.press('#query','Enter');
      await spd(team,slot).fill(String(value));
      await spd(team,slot).blur();
    };
    const clear = async() => {
      await action('clear','.team-actions');
      await action('confirm-clear','#dialog');
      assert.ok(await page.locator('#empty').isVisible());
    };
    const save = async() => {
      await action('save','.team-actions');
      await page.fill('#save-form input','Арена');
      await page.click('#save-form button');
    };
    const load = async(index=0) => {
      await action('packs','.mast');
      await page.click('#dialog [data-action="load-pack"][data-index="'+index+'"]');
    };
    async function classicRoundTrip() {
      if (await page.locator('#teams .unit').count()) await clear();
      await add(0,'15911',189); // Megan, before second awakening.
      await add(0,'Lushen',40);
      await add(1,'11513',145);
      await page.click('#teams [data-skill="7311"]');
      assert.equal((await read(draft)).teams[0].units[0].boost,20);
      assert.ok(await page.locator('#output').isVisible());
      await action('tune','#teams');
      await action('confirm-tune','#dialog');
      const tuned = await spd(0,1).inputValue();
      assert.ok(+tuned > 40);
      await action('undo','.team-actions');
      assert.equal(await spd(0,1).inputValue(),'40');
      await action('redo','.team-actions');
      assert.equal(await spd(0,1).inputValue(),tuned);
      await save();
      await clear();
      await load();
      assert.equal(await spd(0,1).inputValue(),tuned);
      assert.equal((await read(draft)).teams[0].units[0].boost,20);
    }
    async function mobile() {
      for (const width of [320,375,390]) {
        await page.setViewportSize({width,height:800});
        const data = await page.evaluate(() => {
          const actions = document.querySelector('.team-actions').getBoundingClientRect();
          const title = document.querySelector('#settings h1').getBoundingClientRect();
          return { width:document.documentElement.scrollWidth,
            actionsTop:Math.round(actions.top), titleBottom:Math.round(title.bottom),
            controlsVisible:[...document.querySelectorAll('.team-actions [data-action="undo"],.team-actions [data-action="redo"],.team-actions [data-action="clear"]')].every(button => {
              const box = button.getBoundingClientRect();
              return box.width > 0 && box.right <= innerWidth && box.left >= 0;
            }) };
        });
        console.log('Mobile', mode, width, data);
        assert.equal(data.width,width);
        assert.ok(data.controlsVisible);
      }
      await page.setViewportSize({width:1366,height:768});
    }

    await page.goto(origin);
    assert.ok(await page.locator('#view-switch').isHidden());
    await classicRoundTrip();
    await mobile();
    console.log('R04 • classic with disabled timeline passed');

    // Take a copy of the isolated context's save as the rollback fixture.
    const copy = await read(draft);
    const event = {id:'late',when:'turn',source:copy.teams[0].units[0].uid,at:9,
      effects:[{op:'add',target:'allies',value:15}]};
    copy.scenario.events.push(event);
    await page.evaluate(([k,value]) => localStorage.setItem(k,JSON.stringify(value)),[draft,copy]);
    await page.reload();
    assert.equal((await read(draft)).scenario.events.length,1);
    await save();
    await clear();
    await load();
    assert.deepEqual((await read(draft)).scenario,copy.scenario);
    const archived = await read(library);
    mode = 'broken';
    await page.reload();
    assert.ok(await page.locator('#scenario-notice').isVisible());
    await page.click('#view-switch [data-view="advanced"]');
    await page.waitForSelector('#view-switch:not([aria-busy])');
    assert.equal(failures,1);
    assert.ok(await page.locator('#advanced').isHidden());
    assert.deepEqual((await read(draft)).scenario,copy.scenario);
    assert.deepEqual(await read(library),archived);
    await classicRoundTrip();
    await mobile();
    await load(1);
    assert.deepEqual((await read(draft)).scenario,copy.scenario);
    console.log('R04 • classic survives failed scenario module, same-name pack restored');

    const before = await read(draft);
    const saved = await read(library);
    mode = 'on';
    await page.goto(origin+'?practice=megan#packs');
    await page.waitForSelector('#dialog[open]');
    assert.equal(await page.locator('#dialog [data-action="load-pack"]').count(),0);
    await page.keyboard.press('Escape');
    await spd(0,1).fill('140');
    await clear();
    await action('retry','#practice');
    assert.equal(await spd(0,1).inputValue(),'113');
    await page.click('#view-switch [data-view="advanced"]');
    await page.waitForSelector('#advanced:not([hidden]) #av-limit');
    await page.click('[data-av="limit20"]');
    assert.equal(await page.locator('#av-limit').inputValue(),'20');
    assert.deepEqual(await read(draft),before);
    assert.deepEqual(await read(library),saved);
    // Browser-level check for the lessons route and #packs with an active draft.
    await page.goto(origin+'guide/');
    assert.ok((await page.title()).length > 0);
    await page.goto(origin+'#packs');
    await page.waitForSelector('#dialog[open]');
    await page.click('[data-action="load-pack"][data-index="1"]');
    assert.deepEqual((await read(draft)).scenario,copy.scenario);
    {
      await page.click('#view-switch [data-view="advanced"]');
      await page.waitForSelector('#advanced:not([hidden]) #av-limit');
      assert.equal(await page.locator('#av-limit').inputValue(),'40');
      assert.deepEqual((await read(draft)).scenario,copy.scenario);
      assert.deepEqual(await read(library),saved);
      const position = async () => read('sw-ticks.view.v1.'+(await read(draft)).draftId);
      await page.selectOption('.av-jump select','turn');
      await page.fill('.av-jump input','40');
      await page.click('.av-jump button');
      await page.click('[data-av="zoom"][data-index="2"]');
      const anchor = (await position()).selection;
      assert.ok(anchor.owner && anchor.personal);
      await page.click('[data-av="limit20"]');
      assert.equal((await read(draft)).scenario.horizon,20);
      assert.deepEqual((await position()).selection,anchor);
      await page.click('#view-switch [data-view="normal"]');
      assert.ok(await page.locator('#scenario-notice').isVisible());
      await spd(0,0).fill('190');
      await page.click('#view-switch [data-view="advanced"]');
      assert.equal(await page.locator('#av-limit').inputValue(),'20');
      await page.click('[data-av="limit40"]');
      assert.equal((await read(draft)).scenario.horizon,40);
      assert.equal(await page.locator('[data-plus="0-0"]').inputValue(),'190');
      assert.equal((await position()).zoom,2);
      assert.deepEqual((await position()).selection,anchor);
      assert.deepEqual((await read(draft)).scenario.events,[event]);
      await save();
      await page.reload();
      await load();
      await page.click('#view-switch [data-view="advanced"]');
      await page.waitForSelector('#advanced:not([hidden]) #av-limit');
      assert.equal((await position()).zoom,2);
      assert.deepEqual((await position()).selection,anchor);
      assert.deepEqual((await read(draft)).scenario.events,[event]);
      console.log('A12 • personal turn 40, horizon and zoom survive both views, shared speed edit, save and reload');
    }
    console.log('A13 • isolated practice and #packs passed (both views, rollback restored)');

    // Unknown extension, interleaved writes and storage denial. Only touch
    // the disposable profile created by this script.
    const write = (key, value) => page.evaluate(([k,v]) => localStorage.setItem(k, JSON.stringify(v)),[key,value]);
    const snapshot = await read(library);
    const unknown = {...before,scenario:{...before.scenario,version:99}};
    await write(draft,unknown);
    await page.goto(origin);
    assert.ok(await page.locator('#storage-warning').isVisible());
    assert.ok(await page.locator('#output').isVisible());
    await spd(0,1).fill('140');
    assert.deepEqual(await read(draft),unknown);
    await write(draft,before);
    await page.reload();
    assert.ok(await page.locator('#storage-warning').isHidden());
    const elsewhere = {...before,mode:'raid'};
    await write(draft,elsewhere);
    await spd(0,1).fill('130');
    assert.deepEqual(await read(draft),elsewhere);
    assert.match(await page.locator('#storage-warning').innerText(),/другой вкладке/);
    await page.reload();
    await page.evaluate(() => {
      Storage.prototype.setItem = () => { throw new DOMException('Full','QuotaExceededError'); };
    });
    await spd(0,1).fill('120');
    assert.ok(await page.locator('#storage-warning').isVisible());
    await save();
    assert.match(await page.locator('#dialog').innerText(),/Не удалось сохранить/);
    assert.deepEqual(await read(library),snapshot);
    assert.deepEqual(await read(draft),elsewhere);
    await page.reload();
    const prior = await read(draft);
    await clear();
    await page.reload();
    await action('packs','.mast');
    await action('previous-battle','#dialog');
    assert.deepEqual(await read(draft),prior);
    console.log('A13 • damaged extension, stale tab, quota and recovery passed');
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
