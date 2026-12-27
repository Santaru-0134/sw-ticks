'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const skills = require('../public/skills');
const advanced = require('../public/advanced-skills');
const editor = require('../public/event-editor');
const scenario = require('../public/scenario');
const battle = require('../public/battle');
const hero = (monsterId,uid,slot=0,side=0) => ({monsterId,uid,name:uid,slot,side,base:100,plus:85});
const team = (...units) => ({units,tower:15,lead:0});
const fight = (...units) => ({mode:'normal',teams:[team(...units),team()]});

test('Advanced presets preserve all existing form/skill pairs, targets and boost timing',()=>{
  let negative=0, slow=0, cooldowns=0;
  for (const s of skills) {
    const {monsterId,skillId} = s;
    const source = hero(monsterId,'a');
    const units = [source,hero(null,'b',1),hero(null,'c',0,1)];
    const config = {mode:'normal',teams:[team(...units.slice(0,2)),team(units[2])]};
    const enemy = s.effects.slowTurns || s.effects.boost?.value<0;
    const target = enemy ? units[2] : units[1];
    battle.applySkill(config,source,skillId,target);
    const inherited = advanced.inherited(source,units);
    const preset = advanced.create({monsterId,skillId,target:target.uid});
    assert.deepEqual(preset,inherited.effects,advanced.skillName(s)+' '+monsterId);
    assert.ok(Array.isArray(advanced.coverage(monsterId,skillId)));
    if (advanced.cooldown(monsterId,skillId)) cooldowns++;
    assert.throws(()=>advanced.create({monsterId:-1,skillId}),RangeError);
    for (const fx of preset) {
      if (fx.op === 'add') assert.equal(fx.defer,true);
      if (fx.op === 'down' || (fx.op === 'add' && fx.value < 0)) {
        assert.ok(fx.target === 'enemies' || fx.target[0] === 'c');
        if (fx.op === 'down') slow++;
        else negative++;
      }
    }
  }
  assert.equal(negative,21);
  assert.equal(slow,18);
  assert.equal(cooldowns,142);
});

test('2A boost variants and GREAT use matching grants without affecting the source',()=>{
  for (const s of skills.filter(s=>s.boostLevels)) {
    const config = fight(hero(s.monsterId,'a'),hero(null,'b',1));
    const [u,v] = config.teams[0].units;
    battle.applySkill(config,u,s.skillId,v);
    for (const [level,value] of s.boostLevels.entries()) {
      u.boost = value;
      const cast = advanced.inherited(u,[u,v]);
      assert.equal(cast.level,level);
      assert.deepEqual(cast.effects,advanced.create({...s,level,target:v.uid}));
    }
    assert.throws(()=>advanced.create({...s,level:500}),RangeError);
  }
  const m = {...hero(25812,'m'),hammer:3};
  const untouched = structuredClone(m);
  const primary = advanced.inherited(m,[m]);
  const great = advanced.create({monsterId:25812,skillId:15607,great:true});
  assert.equal(primary.great,true);
  assert.deepEqual(primary.effects,great);
  assert.deepEqual(great.map(f=>[f.status,f.count]),[['attack',3],['defense',3],['skillShield',3]]);
  assert.deepEqual(m,untouched);
});

test('Opening manual targets are resolved by instance, missing ones never become groups',()=>{
  const units = [hero(null,'x'),hero(null,'y',1),hero(null,'z',0,1)];
  Object.assign(units[0],{boost:7.25,boostTarget:{side:0,slot:1},buffTurns:1,buffSelf:true,slowTurns:2,slowTarget:{side:1,slot:0}});
  const before = structuredClone(units);
  const action = advanced.inherited(units[0],units);
  assert.deepEqual(action.effects.map(f=>f.target),[['y'],'self',['z']]);
  assert.deepEqual(advanced.inherited(units[0],units.slice(0,1)).effects.map(f=>f.target),[[],'self',[]]);
  assert.deepEqual(units,before);
  assert.equal(advanced.inherited(units[1],units),null);
});

test('Picking another skill replaces all cast effects and chooses the intended side',()=>{
  const units = [hero(14111,'src'),hero(null,'a',1),hero(null,'b',0,1)];
  const cast = {id:'x',when:'turn',at:2,source:'src',effects:[editor.effect('up','allies')]};
  editor.useSkill(cast,advanced.get(14111,5706),units,units[0]);
  assert.deepEqual(cast.effects,[{op:'down',target:['b'],duration:'turn',count:2}]);
  assert.equal(cast.cooldown,3);
  editor.useSkill(cast,advanced.get(14111,5711),units,units[0]);
  assert.deepEqual(cast.effects,[{op:'add',target:'enemies',value:-70,defer:true}]);
  assert.equal(cast.id,'x');
  assert.equal(cast.when,'turn');
  assert.equal(cast.at,2);
  assert.equal(cast.cooldown,4);
});

test('Targeting the caster with a single-ally skill keeps the destination editable',()=>{
  const u = hero(10911,'caster');
  battle.applySkill(fight(u),u,1906,u);
  const action = advanced.inherited(u,[u]);
  assert.equal(action.target,'caster');
  assert.deepEqual(action.effects,advanced.create(action));
  assert.deepEqual(action.effects.map(f=>f.target),[['caster'],['caster']]);
});

test('Local series replacements, exceptions and restoration survive a JSON round trip',()=>{
  const scene = {id:'r',when:'turn',at:1,source:'a',every:1,replace:true,
    rotation:[{name:'I',effects:[]},{name:'II',effects:[]},{name:'III',effects:[]}]};
  const changed=editor.changeSeries(scene,{name:'X',effects:[editor.effect('add','self')]},5,'edit');
  assert.equal(scene.overrides,undefined);
  const restored=JSON.parse(JSON.stringify(changed));
  const run = scenario.simulate(fight(hero(null,'a')),{horizon:8,events:[restored]});
  assert.deepEqual(run.log.filter(r=>r.id==='r' && r.status==='applied' && r.parent!=='r').map(r=>r.name),['I','II','III','I','X','III','I','II']);
  const omit = editor.changeSeries(restored,null,5,'omit');
  assert.deepEqual(omit.except,[5]);
  assert.deepEqual(editor.changeSeries(omit,null,5,'restore'),scene);
});
