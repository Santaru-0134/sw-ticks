'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const exampleBattle = require('../public/example');
const engine = require('../public/engine');
const { search, byId, select, elements } = require('../public/catalog');

test('every selectable form has a unique ID, title, speed and local PNG', () => {
  const all = search();
  assert.ok(all.length >= 2005);
  assert.equal(byId.size, all.length);
  assert.equal(new Set(all.map(m => m.title)).size, all.length);
  for (const m of all) {
    assert.ok(Object.hasOwn(elements, m.element));
    assert.ok(Number.isInteger(m.speed) && m.speed > 0 && m.speed <= 300);
    const file = path.join(__dirname, '../public/portraits', m.id + '.png');
    assert.equal(fs.readFileSync(file).subarray(0,8).toString('hex'), '89504e470d0a1a0a');
  }
});

test('common English, Cyrillic, family, alias and ID searches', () => {
  for (const [q, id] of [
    ['Тиана',18913], ['Галлеон',19411], ['  ZAIROSS ',14412],
    ['tian lang',21214], ['Майлз',25311], ['Water RYU',24011], ['10514',10514],
  ]) assert.equal(search(q)[0].id, id, q);
  assert.ok(search('Dragon Knight','Wind','1').some(m => m.name === 'Leo'));
  assert.ok(search('RYU','Water').some(m => m.name === 'Moore'));
  assert.equal(search('Tiana','Fire').length, 0);
});

test('forms remain distinct, including 2A and unawakened', () => {
  assert.deepEqual(search('Bernard').map(m => m.id), [11533,11513]);
  assert.equal(search('Bernard 2А')[0].form, 2);
  assert.equal(search('Bernard','Wind','1')[0].id, 11513);
  assert.equal(search('Griffon','Wind','0')[0].id, 11503);
  assert.equal(search('Bernard 2a', '', '1').length, 0);
  assert.equal(search('', '', '', [11533])[0].id, 11533);
});

test('Russian localization is independent of phonetic typing', () => {
  for (const [q, id] of [
    ['Калиса',10514], ['Кабилла',10514], ['Kabilla',10514], ['калиСА',10514],
    ['проХлаД',20711], ['Чиллинг',20711], ['Chilling',20711],
    ['Ветреный',20713], ['Калина 2А',12132], ['Коллин 1a',12112],
    ['Лулу и её друзья',13231], ['Фурия света',10514],
    ['Полярная королева ветра',18913], ['Фрой',36311], ['Фройен',36311],
  ]) assert.equal(search(q)[0]?.id, id, q);
  assert.equal(search('Светильник Джека','Water')[0].name, 'Chilling');
  assert.equal(search('Полярная Королева','Wind')[0].name, 'Tiana');
  assert.equal(search('Полярная Королева','Wind','0')[0].id, 18903);
  assert.equal(search('Калиса', 'Fire').length, 0);
  assert.equal(search('Калиса','Light','1')[0].speed, 120);
});

test('every record is searchable by its English and Russian names and family', () => {
  const index = new Map();
  for (const m of byId.values()) {
    assert.ok(m.nameRu, 'Missing RU name for ' + m.id);
    assert.ok(m.familyRu, 'Missing RU family for ' + m.id);
    for (const query of new Set([m.name, m.nameRu, m.family, m.familyRu])) {
      if (!query) continue;
      if (!index.has(query)) index.set(query, new Set(search(query).map(x => x.id)));
      assert.ok(index.get(query).has(m.id), query + ' must find ID ' + m.id);
    }
  }
});

test('selection preserves rune fields and removes a previous booster on replacement', () => {
  const cfg = exampleBattle();
  const team = cfg.teams[0];
  const tiana = team.units[0];
  assert.deepEqual(select(byId.get(tiana.monsterId), tiana), tiana);
  team.units[0] = select(byId.get(11533), tiana);
  assert.deepEqual(team.units[0], {
    monsterId:11533, name:'Bernard 2A', base:111, plus:189, swift:true, boost:0,
  });
  assert.equal(engine.simulate(cfg).units[0].speed, 317);
  assert.equal(select(byId.get(11533)).plus, 0);
  assert.equal(tiana.boost, 30);
});
