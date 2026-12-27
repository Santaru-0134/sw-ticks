'use strict';
// Reference captured once with the unmodified public/ modules from git archive
// cee4344df2345fa8606ce28df82110ce7be49f73. No test writes or refreshes it.
const { readFileSync } = require('node:fs');
const { gunzipSync } = require('node:zlib');
const assert = require('node:assert/strict');
const test = require('node:test');
const ticks = require('../public/engine');
const workspace = require('../public/workspace');
const { tune } = require('../public/tune');
const { examples } = JSON.parse(gunzipSync(readFileSync(__dirname + '/fixtures/cee4344.json.gz')));
const json = value => JSON.parse(JSON.stringify(value));
test('R01 · exact reference runs, opening advice and strict / relaxed tuning from 1.1.3', () => {
  for (const {input, expectations} of examples) {
    for (const n of [1,16,32]) {
      const actual = ticks.simulate(input,n);
      assert.deepEqual(json({...actual, opening:ticks.opening(input,actual), insight:workspace.inspect(input,actual)}),expectations[n]);
    }
    if (expectations.plans) assert.deepEqual(json([tune(input),tune(input,true)]),expectations.plans);
  }
});
const scenario = require('../public/scenario');
const originalFields = (frame, reference) => Object.fromEntries(Object.keys(reference).map(key=>[key,frame[key]]));
test('R02 · empty scenario preserves every tick, turn and effect, including the 40-turn prefix', () => {
  for (const {input, expectations} of examples) {
    for (const horizon of [1,16,32,40]) {
      const expected = expectations[Math.min(32,horizon)];
      const result = scenario.simulate(input,{horizon,events:[]});
      assert.ok(!result.error,result.error);
      assert.equal(result.turns.length,horizon);
      for (const [i,u] of expected.units.entries()) {
        assert.equal(result.frames[0].speeds[i],ticks.frameSpeed(u,expected.frames[0],i));
      }
      for(const field of ['turns','frames']) {
        for(const [i,ref] of expected[field].entries()) {
          const frame=result[field][i];
          assert.deepEqual(originalFields(frame,ref),ref,field+' '+i+' '+input.mode);
          assert.deepEqual(frame.speeds,expected.units.map((unit,j)=>ticks.frameSpeed(unit,ref,j)));
        }
      }
      if(horizon<=32) {
        for(const [evaluate,advice] of [[ticks.opening,expected.opening],[workspace.inspect,expected.insight]]) {
          const actual=evaluate(input,result);
          if (actual.enemy && advice.enemy) actual.enemy=originalFields(actual.enemy,advice.enemy);
          assert.deepEqual(json(actual),advice);
        }
      }
    }
  }
});
test('R02 · seeded 0–6 × 0–6 rosters in every mode agree through the first 32 turns', () => {
  // The same roster is reused at each rate. Keep a distinct seed per matchup
  // so a failing size can be rerun independently of the rest of the matrix.
  const forms = [19214,20711,25812,10615,10635,15911,11533];
  for (let allies=0; allies<=6; allies++) for (let enemies=0; enemies<=6; enemies++) {
    if (!allies && !enemies) continue;
    let seed = 113 + 7*allies + enemies;
    const pick = limit => (seed = seed * 48271 % 2147483647) % limit;
    const sizes = [allies,enemies];
    const teams = sizes.map((size,side)=>({
      tower:15, lead:[0,19,24,33][pick(4)],
      units:Array.from({length:size}, (_,slot)=>{
        const monsterId = forms[pick(forms.length)];
        const unit = {
          uid:side+'-'+slot, name:String(monsterId), monsterId,
          base:85+pick(45), plus:80+pick(140), swift:!!pick(2), artifact:pick(35),
          will:!!pick(2), runeShield:pick(4)===0, extraTurn:pick(4)===0 ? 1 : 0,
        };
        if (monsterId===20711) unit.chilling = ['none','will','shield','both'][pick(4)];
        if (slot===0) {
          unit.buffTurns = 1+pick(3);
          if (pick(2)) unit.buffTarget = {side,slot:pick(size)};
        }
        if (sizes[1-side] && slot%2) {
          unit.boost = -12.5;
          unit.slowTurns = 1+pick(3);
          unit.slowTarget = {side:1-side,slot:pick(sizes[1-side])};
        } else {
          unit.boost = [0,15,31.5,100][pick(4)];
          if (unit.boost && pick(2)) unit.boostTarget = {side,slot:pick(size)};
        }
        return unit;
      }),
    }));
    for (const mode of Object.keys(ticks.RATES)) {
      const input = {mode,teams}, label = mode+' '+allies+'×'+enemies;
      const expected = ticks.simulate(input,32);
      const result = scenario.simulate(input,{horizon:40,events:[]});
      assert.equal(result.error,'',label);
      assert.equal(result.turns.length,40,label);
      for (const field of ['frames','turns']) {
        for (const [j,ref] of expected[field].entries()) {
          const actual = result[field][j];
          const context = label+' '+field+' '+j;
          assert.deepEqual(originalFields(actual,ref),ref,context);
          assert.deepEqual(actual.speeds,expected.units.map((unit,i)=>ticks.frameSpeed(unit,ref,i)),context);
        }
      }
    }
  }
});
function calculate(plus,events=[],duplicate=false) {
  const u = {base:100,plus,uid:'one'};
  return scenario.simulate({mode:'normal',teams:[{tower:15,units:duplicate?[u,{...u,uid:'two'}]:[u]},{units:[]}]},
    {events,horizon:40});
}
test('A01–02 · 40th turn, thresholds and earlier first turn from an event on an empty tick',()=>{
  const base=calculate(85);
  assert.equal(base.frames[0].speeds[0],200);
  assert.deepEqual(base.frames.slice(7,10).map(f=>f.bars[0]),[98000,112000,14000]);
  assert.equal(base.turns[39].tick,320);
  const event={when:'tick',at:7,id:'push',phase:'before',effects:[{op:'add',value:2,target:['one']}]};
  const shifted=calculate(85,[event]);
  assert.equal(shifted.turns[0].tick,7);
  assert.equal(shifted.frames[7].bars[0],100000);
});
test('A03 · personal event follows speed change and fixed tick stays at 8',()=>{
  const events=[{id:'owner',source:'one',when:'turn',at:1,effects:[{op:'note',target:'self'}]},
    {id:'fixed',when:'tick',phase:'before',at:8,effects:[{op:'note',target:['one']}]}];
  for(const plus of [89,90]){
    const r=calculate(plus,events);
    assert.equal(r.frames[7].bars[0],plus===89?99960:100450);
    assert.equal(r.log.find(e=>e.id==='owner').tick,plus===89?8:7);
    assert.equal(r.log.find(e=>e.id==='fixed').tick,8);
  }
});
test('A04 · identical units, priority, overflow and spending ATB',()=>{
  const {frames}=calculate(85,[],true);
  assert.equal(frames[8].actor,0);
  assert.equal(frames[8].tie,true);
  assert.deepEqual(frames[8].bars,[112000,112000]);
  assert.deepEqual(frames[9].bars,[14000,126000]);
});
