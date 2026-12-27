'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { simulate, speedBuff, frameSpeed, opening, passiveBonus, RATES } = require('../public/engine');
const { applySkill, clearSkill, matchesSkill, allySkillsFor, save, restore } = require('../public/battle');
const example = require('../tools/battles');
const { definition } = require('../public/passives');
const { tune, hammerPreview, hammerVariants, teamPlusAtSpeed, startSpeeds, mirror } = require('../public/tune');

const unit = (monsterId,speed,props={}) => ({ name:String(monsterId), monsterId, base:100, plus:speed-115, ...props });
const battle = (us,them=[],mode='normal') => ({ mode, teams:[us,them].map(units=>({lead:0,tower:15,units})) });
const cast = (b,slot,skillId,side=0,target) => applySkill(b,{side,slot},skillId,target);
const elsh = (v,props) => unit(19214,v,props);
const miriam = (v,props) => unit(25812,v,props);
const dummy = v => unit(13413,v);

test('PDF p.3: Megan grants four buffs, but the instant bar gain is never a fifth buff', () => {
  const b = battle([unit(15911,300),elsh(230)],[dummy(280)]);
  cast(b,0,7311);
  const {frames,units} = simulate(b);
  assert.equal(frames[5].bars[1],80500);
  assert.equal(frames[5].stacks[1],0);
  assert.equal(frames[6].stacks[1],4);
  assert.equal(frameSpeed(units[1],frames[6],1),250);
  assert.deepEqual(frames[6].bars,[41000,118000,117600]);
  assert.equal(frames[6].actor,1);
  b.teams[0].units[1].plus--;
  const run = simulate(b);
  assert.equal(run.frames[6].bars[1],117580);
  assert.equal(opening(b,run).increase,1);
  b.teams[0].units[1].passiveOff = true;
  b.teams[0].units[1].plus++;
  assert.equal(simulate(b).frames[6].bars[1],116600);
});

test('Elsharion counts his own Will from tick zero, ignores enemies and loses Will after acting', () => {
  const b = battle([elsh(240,{will:true})],[unit(19214,243)]);
  const {frames,turns} = simulate(b);
  assert.deepEqual(frames[0].stacks,[1,0]);
  assert.equal(turns[0].actor,0);
  assert.deepEqual(frames[turns[0].tick+1].stacks,[0,0]);
  assert.deepEqual(frames[1].bars,[17150,17010]);
});

test('Will, rune shields and skill shields have independent recipient timers', () => {
  const b = battle([miriam(300),elsh(210),dummy(180)]);
  for (const u of b.teams[0].units) Object.assign(u,{will:true,runeShield:true});
  cast(b,0,15607).hammer = 3;
  const {frames,turns} = simulate(b,20);
  assert.equal(frames[0].stacks[1],6); // three Will and only three rune shields
  assert.equal(frames[6].stacks[1],14); // one Will spent, nine new buffs
  assert.equal(frames[turns[1].tick+1].stacks[1],13);
  assert.equal(turns.at(-1).stacks[1],0);
});

test('a skill refreshing Will is one immunity, and caster extra turns spend only that caster’s effects', () => {
  const b = battle([unit(26811,300),elsh(240,{will:true})]);
  cast(b,0,16611);
  const r = simulate(b);
  assert.equal(r.frames[6].stacks[1],6);
  assert.equal(r.frames[7].stacks[1],6);
  const x = battle([unit(21015,300,{will:true}),elsh(180,{will:true})]);
  cast(x,0,11815);
  const r2 = simulate(x);
  assert.ok(r2.turns[1].extra);
  assert.equal(r2.turns[1].stacks[1],5);
  assert.equal(r2.frames[6].stacks[1],5);
  assert.equal(r2.frames[6].remaining[0],2);
  assert.equal(r2.frames[6].remaining[1],3);
});

test('Elsharion is capped at +100 before applying SPD UP, separately on each side', () => {
  const us = [unit(26811,300),elsh(220),elsh(190),dummy(140),dummy(140),dummy(140)];
  us[0].runeShield = true;
  const b = battle(us,[elsh(160)]);
  cast(b,0,16611);
  const { units,frames } = simulate(b);
  assert.deepEqual(frames[6].stacks,[0,24,24,0,0,0,0]);
  assert.equal(passiveBonus(units[1],24),100);
  assert.equal(frameSpeed(units[1],frames[6],1),416);
  assert.equal(frameSpeed(units[6],frames[6],6),160);
});

test('the first two turns of Berenice count CR and SPD once for every ally, on either team', () => {
  const b = battle([dummy(291)],[unit(24912,300),elsh(200),miriam(150)]);
  cast(b,0,14812,1);
  const { frames, units } = simulate(b);
  assert.equal(frames[6].stacks[2],6);
  assert.equal(frames[6].bars[2],122540);
  assert.equal(frames[6].actor,2);
  assert.equal(units[0].miriam,false);
});

test('a targeted buff counts once, and changing the preset removes associated effects', () => {
  const b = battle([unit(10911,300),elsh(190),dummy(150)]);
  const caster = cast(b,0,1906,0,{side:0,slot:1});
  assert.equal(simulate(b).frames[6].stacks[1],1);
  caster.boost = 45;
  assert.equal(simulate(b).frames[6].stacks[1],0);
  clearSkill(caster);
  caster.buffTurns = 2;
  caster.buffTarget = {side:0,slot:2};
  assert.equal(simulate(b).frames[6].stacks[1],1);
});

test('Miriam uses separate rounding, never stacks, and does not change ordinary SPD or the enemy team', () => {
  for (const [artifact,percent] of [[0,40],[2,40],[5,41],[15,44],[20,46],[25,47],[40,52],[100,70]]) {
    assert.equal(speedBuff(200,artifact,true).buffPercent,percent);
    const b = battle([miriam(300,{buffTurns:2}),miriam(200,{artifact})],[dummy(260)]);
    const {units,frames} = simulate(b);
    assert.equal(units[1].buffPercent,percent);
    assert.equal(frameSpeed(units[1],frames[5],1),200);
    assert.equal(frameSpeed(units[1],frames[6],1),200+2*percent);
    assert.equal(units[2].buffPercent,30);
  }
});

test('PDF p.4: Miriam is active before her turn, and Berenice still gives only one boost', () => {
  const b = battle([unit(24912,300),dummy(197),miriam(119)],[dummy(280)]);
  cast(b,0,14812);
  const r = simulate(b);
  assert.equal(r.frames[6].bars[1],118256);
  assert.equal(r.frames[6].actor,1);
  assert.equal(r.frames[7].appliedATB,null);
  b.teams[0].units[2].passiveOff = true;
  assert.equal(simulate(b).frames[6].bars[1],116877);
});

test('PDF p.5: normal S2 and GREAT refresh ATK, preserve ATB and give the two exact cut thresholds', () => {
  const b = example('elsharion');
  const first = simulate(b);
  assert.deepEqual(startSpeeds(b),[300,290,220,267]);
  assert.deepEqual(first.frames.slice(5,8).map(f=>f.stacks[2]),[0,9,12]);
  assert.deepEqual(first.frames.slice(5,8).map(f=>f.bars[2]),[77000,102970,130410]);
  assert.equal(first.frames[7].bars[3],130830);
  assert.equal(opening(b,first).increase,1);
  const snapshot = structuredClone(b);
  const plan = tune(b);
  assert.equal(plan.rows[2].speed,221);
  assert.deepEqual(hammerVariants(b,plan)[0].targets,[{index:2,normal:221,great:219}]);
  assert.deepEqual(b,snapshot);
  b.teams[0].units[1].hammer = 3;
  const great = simulate(b);
  assert.equal(great.frames[7].stacks[2],15);
  assert.equal(great.frames[7].bars[2],131880);
  assert.equal(tune(b).rows[2].speed,219);
  assert.equal(opening(b,great).status,'clear');
});

test('PDF p.6: the three control cases distinguish rounding of Miriam and artifacts', () => {
  // The last row of the game protocol compares hypothetical 45% and 46%.
  // Our selected formula (p. 4) gives 44% at A=15 for both recipients.
  for (const [spd,artifact,enemy,expected] of [[252,0,281,137592],[252,15,284,139003.2],[246,15,278,135693.6]]) {
    const b = example('elsharion');
    b.teams[0].units[2] = unit(19211,spd,{artifact});
    b.teams[1].units[0] = dummy(enemy);
    const r = simulate(b);
    assert.equal(r.frames[7].bars[2],expected);
    assert.equal(r.frames[7].actor,3);
  }
});

test('Miriam S2 and her passive are independent, and pending skill state clears cleanly', () => {
  const b = example('elsharion');
  const u = b.teams[0].units[1];
  u.hammer = 3;
  u.passiveOff = true;
  assert.ok(matchesSkill(u,{side:0,slot:1},allySkillsFor(25812)[0]));
  const r = simulate(b);
  assert.equal(r.units[2].buffPercent,30);
  assert.equal(r.frames[7].stacks[2],15);
  clearSkill(u);
  assert.equal(u.hammer,undefined);
  assert.equal(u.passiveOff,true);
  u.hammer = 1;
  assert.throws(()=>simulate(b),/Мириам/);
});

test('GREAT never changes the SPD UP multiplier, starting speed or the speed of ordinary allies', () => {
  const b = example('elsharion');
  b.teams[0].units[2] = dummy(220);
  const normal = simulate(b);
  const before = startSpeeds(b);
  b.teams[0].units[1].hammer = 3;
  const great = simulate(b);
  assert.deepEqual(startSpeeds(b), before);
  assert.deepEqual(normal.frames.map(f => f.bars), great.frames.map(f => f.bars));
  assert.equal(great.units[2].buffPercent, 40);
  assert.deepEqual(hammerPreview(b,great,0,1), { targets:[] });
  assert.deepEqual(hammerVariants(b,tune(b)), []);
});

test('Miriam preview compares the tick after S2 on either side without editing the battle', () => {
  for (const side of [0,1]) for (const hammer of [2,3]) {
    const b = example('elsharion');
    b.teams[0].units[1].hammer = hammer;
    if (side) b.teams.reverse();
    const before = structuredClone(b);
    const run = simulate(b);
    const i = side ? 3 : 2;
    assert.equal(frameSpeed(run.units[i],run.frames[6],i), 371);
    assert.deepEqual(hammerPreview(b,run,side,1), { tick:7,
      targets:[{ slot:2, normal:392, great:413, alreadyMoved:false }] });
    assert.deepEqual(b,before);
    assert.deepEqual(hammerPreview(b,simulate(b,2),side,1), { tick:null });
  }
});

test('Chilling counts the extra shield from GREAT, including more than four personal buffs', () => {
  const b = example('elsharion');
  b.teams[0].units[2] = { monsterId:20711, base:101, plus:105, chilling:'none', name:'Chilling' };
  const normal = simulate(b);
  assert.deepEqual(normal.frames.slice(5,8).map(f => f.stacks[2]), [0,3,4]);
  const plan = tune(b);
  assert.equal(plan.rows[2].plus,98);
  assert.deepEqual(hammerVariants(b,plan)[0].targets, [{index:2,normal:215,great:212}]);
  b.teams[0].units[1].hammer = 3;
  const great = simulate(b);
  assert.equal(tune(b).rows[2].plus,95);
  assert.equal(great.frames[7].stacks[2],5);
  assert.equal(frameSpeed(great.units[2],great.frames[7],2),449.4);
  assert.deepEqual(hammerPreview(b,great,0,1).targets,
    [{slot:2,normal:421.4,great:449.4,alreadyMoved:false}]);
  assert.ok(great.frames.every(f => f.bars.every(Number.isFinite)));
  assert.equal(great.frames.at(-1).stacks[2],0);
});

test('Miriam S2 gives Chilling personal buffs for his own turns only and does not leak to opponents', () => {
  for (const hammer of [2,3]) {
    const recipient = unit(20711,200,{chilling:'none'});
    const b = battle([miriam(300,{hammer}),recipient],[{...recipient}]);
    const r = simulate(b,24);
    const taken = r.turns.filter(f => f.actor === 1);
    assert.deepEqual(taken.slice(0,4).map(f => f.stacks[1]),hammer === 3 ? [3,3,3,0] : [2,2,0,0]);
    assert.ok(r.frames.every(f => f.stacks[2] === 0));
    recipient.chilling = 'off';
    assert.deepEqual(hammerPreview(b,simulate(b),0,0),{targets:[]});
  }
});

test('Shumar has a fixed full-HP bonus in every mode, applied before modifiers', () => {
  for (const [id,bonus] of [[10615,15],[10635,25]]) for (const mode of Object.keys(RATES)) {
    const b = battle([unit(id,200,{buffTurns:2})],[],mode);
    const r = simulate(b);
    const t = r.turns[0].tick;
    assert.equal(r.frames[1].bars[0],(200+bonus)*RATES[mode]);
    assert.equal(frameSpeed(r.units[0],r.frames[t+1],0),(200+bonus)*1.3);
    b.teams[0].units[0].passiveOff = true;
    assert.equal(startSpeeds(b)[0],200);
  }
});

test('slow does not receive Miriam’s bonus and suppresses an active SPD UP for stack counting', () => {
  const b = battle([miriam(300,{buffTurns:2}),elsh(160)],[unit(13912,290,{slowTurns:1})]);
  const {units,frames} = simulate(b);
  assert.equal(frames[6].stacks[1],2);
  assert.equal(frames[7].stacks[1],0);
  assert.equal(frameSpeed(units[1],frames[7],1),112);
});

test('239 and 286 presets, mirror and local saves include passive and rune settings', () => {
  const b = battle([elsh(200,{will:true}),unit(10635,195,{runeShield:true}),miriam(180,{hammer:3,passiveOff:true})]);
  for (const target of [239,286]) {
    const plus = teamPlusAtSpeed(b,target);
    plus.forEach((value,i)=> { b.teams[0].units[i].plus = value; });
    assert.deepEqual(startSpeeds(b),Array(3).fill(target));
  }
  assert.equal(mirror(b.teams[0].units[0]).will,true);
  assert.equal(mirror(b.teams[0].units[2]).hammer,undefined);
  assert.equal(mirror(b.teams[0].units[2]).passiveOff,true);
  let serialized;
  const store = {setItem:(_,s)=>{serialized=s;},getItem:()=>serialized};
  save(b,store);
  assert.deepEqual(simulate(restore(store)),simulate(b));
});

test('all four passive icons are local and bound to the correct awakened form', () => {
  for (const [monsterId,id] of [[10615,1515],[10635,1565],[19214,10014],[25812,15612]]) {
    assert.equal(definition({monsterId}).id,id);
    const png = readFileSync(require.resolve('../public/skill-icons/' + id + '.png'));
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  }
});
