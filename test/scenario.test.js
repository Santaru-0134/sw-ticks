'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { simulate, validate, iterate } = require('../public/scenario');
const skills = require('../public/advanced-skills');

const unit = (uid, plus = 85, monsterId) => ({ uid,name:uid,base:100,plus,monsterId });
const battle = (us=[unit('a')],them=[]) => ({mode:'normal',teams:[us,them].map(units=>({tower:15,units}))});
const fx = (op,value,target='self',options={}) => ({op,value,target,...options});
const fixed = (id,at,effects,options={}) => ({id,source:'a',when:'tick',at,effects,...options});
const personal = (id,at,effects,options={}) => fixed(id,at,effects,{when:'turn',...options});
const react = (id,trigger,effects,options={}) => fixed(id,1,effects,{when:'reaction',trigger,...options});
const start = (...effects) => fixed('start',0,effects,{when:'start'});
function run(events, b=battle(),horizon=4,units={}) {
  const result = simulate(b,{events,horizon,units});
  assert.equal(result.error,'');
  return result;
}

test('A05 · ATB add, set, floor, clear, clamp, actual absorption and swap', () => {
  for (const [effect,expected] of [
    [fx('add',100),135000], [fx('set',100),100000], [fx('add',-50),0],
    [fx('set',0),0], [fx('fill'),100000],
  ]) {
    const {frames,log} = run([start(fx('set',35),effect)]);
    assert.equal(frames[0].bars[0],expected);
    assert.equal(log[0].changes.at(-1).after,expected);
  }
  assert.equal(run([start(fx('set',115),fx('fill'))]).frames[0].bars[0],115000);
  const two = battle([unit('a'),unit('b')]);
  const events = [start(fx('set',35,['b']),fx('absorb',50,['b']))];
  const r = run(events,two);
  assert.deepEqual(r.frames[0].bars,[35000,0]);
  assert.deepEqual(r.log[0].changes.map(c=>c.after-c.before),[35000,-35000,35000]);
  assert.deepEqual(run([start(fx('set',25),fx('set',125,['b']),fx('swap',0,['b']))],two).frames[0].bars,[125000,25000]);
});

test('A06 · sequential clamping is visible in the log and event order matters', () => {
  const inc = fixed('inc',1,[fx('add',15)]);
  const dec = fixed('dec',1,[fx('add',-30)]);
  for (const [first,second,expected] of [[dec,inc,15000],[inc,dec,5000]]) {
    const {frames} = run([start(fx('set',20)),first,second]);
    assert.equal(frames[1].log.at(-1).changes[0].after,expected);
    assert.equal(frames[1].bars[0],expected+14000);
    assert.equal(frames[1].gains[0],14000);
  }
});

test('A07 · recipient durations, same-tick extra turn, second independent source, reload', () => {
  const two = battle([unit('a',185),unit('b')]);
  const buff = fx('up',0,'allies',{duration:'turn',count:2});
  const events = [
    personal('cast',1,[buff,fx('extra')]),
    personal('other',1,[{...buff,target:['a']}],{source:'b'}),
  ];
  const result = run(events,two,12);
  const [first,extra,next] = result.turns;
  assert.equal(first.tick,extra.tick);
  assert.equal(extra.extra,true);
  assert.deepEqual(extra.gains,[0,0]);
  assert.deepEqual(extra.remaining,[2,2]);
  assert.deepEqual(next.remaining,[1,2]);
  assert.equal(next.actor,1);
  assert.deepEqual(result.frames[next.tick+1].remaining,[2,1]);
  assert.equal(result.frames[next.tick+1].speeds[0],390);
  assert.deepEqual(JSON.parse(JSON.stringify(result)),JSON.parse(JSON.stringify(run(JSON.parse(JSON.stringify(events)),two,12))));
});

test('A08 · replace opening locally, restore, suppress duplicate boost through an extra action', () => {
  const b = battle([{...unit('a'),boost:20,buffTurns:2,extraTurn:1}]);
  const change = personal('override',1,[fx('add',35,'allies',{defer:true}),fx('up',0,'allies',{count:2}),fx('extra')],{replace:true});
  const original = run([],b);
  assert.deepEqual(original.turns.slice(0,2).map(f=>f.tick),[8,8]);
  assert.equal(original.frames[9].bars[0],38200);
  const altered = run([change],b);
  assert.equal(altered.frames[9].bars[0],53200);
  assert.deepEqual(altered.frames.filter(f=>f.appliedATB).map(f=>f.tick),[9]);
  assert.equal(altered.turns[1].appliedATB,null);
  assert.equal(run([{...change,enabled:false}],b).frames[9].bars[0],38200);
  assert.equal(run([],b).frames[9].bars[0],38200);
});

test('A09 · three-step rotation, one override, one skipped turn and a dependent reaction', () => {
  const rotation = [1,2,3].map(n=>({name:'S'+n,effects:[fx('stack',n)]}));
  const overrides = {5:{name:'single',effects:[fx('stack',5)]}};
  const events = [
    personal('sequence',1,[],{rotation,overrides,replace:true}),
    fixed('follows',1,[fx('add',1)],{when:'after',parent:'sequence'}),
    personal('skip',4,[fx('skip')]),
  ];
  for (const plus of [85,90]) {
    const {turns,log} = run(events,battle([unit('a',plus)]),8);
    assert.deepEqual(turns.map(t=>t.action),['S1','S2','S3',undefined,'single','S3','S1','S2']);
    assert.equal(turns[3].skipped,true);
    assert.equal(turns[4].personal,5);
    assert.equal(log.filter(e=>e.id==='follows').length,7);
    assert.ok(log.some(e=>e.id==='sequence' && e.status==='skipped' && e.personal===4));
  }
});

test('A09 · rotation may ignore extras and an exact replacement wins over the series', () => {
  const series = personal('series',1,[],{rotation:[
    {name:'extra',effects:[fx('extra')]},{name:'normal',effects:[fx('note')]},
  ],includeExtra:false});
  const r = run([series,personal('specific',3,[fx('stack',1)],{replace:true,name:'specific'})],battle(),5);
  assert.deepEqual(r.turns.map(t=>t.action),['extra',undefined,'specific','extra',undefined]);
  assert.equal(r.turns[1].extra,true);
});

test('A10 · Nemesis exact example and a manual zero never double the reaction', () => {
  for (const [nemesis,delta] of [[undefined,8],[0,0],[undefined,8]]) {
    const {log,frames} = run([start(fx('loss',14,'self',{nemesis}))],battle(),2,{a:{nemesis:1}});
    assert.equal(frames[0].bars[0],delta*1000);
    assert.equal(frames[0].hp[0],86);
    const reactions = log.filter(e=>e.name==='Nemesis');
    assert.equal(reactions.length,1);
    assert.equal(reactions[0].changes[0].after,delta*1000);
  }
});

test('Nemesis · per-hit thresholds, set count, shield, capped loss and max HP are explicit assumptions', () => {
  for (const [settings,damage,hits,atb] of [[{nemesis:1},6,1,0],[{nemesis:3},7,1,12],[{nemesis:2},10,2,16],[{nemesis:1,hp:8},22,1,4]]) {
    const r = run([start(fx('loss',damage,'self',{hits}))],battle(),2,{a:settings});
    assert.equal(r.frames[0].bars[0],atb*1000);
    assert.ok(r.log.some(e=>e.reason.includes('допущение')));
  }
  const b = battle([{...unit('a'),runeShield:true}]);
  const r = run([start(fx('maxHp',50),fx('loss',7),fx('heal',3))],b,2,{a:{nemesis:1}});
  assert.equal(r.frames[0].maxHp[0],50);
  assert.equal(r.frames[0].hp[0],46);
  assert.equal(r.frames[0].bars[0],8000); // 7 HP out of the new 50 maximum = 14%.
  assert.equal(r.log.filter(e=>e.name==='Nemesis').length,1);
  assert.ok(r.log.some(e=>e.reason.includes('допущение')));
});

test('A14 · no live actors, unreachable placement, cyclic definitions and runtime recursion', () => {
  const inactive = simulate(battle(),{events:[start(fx('leave'))]});
  assert.match(inactive.error,/вне боя/);
  const future = run([fixed('future',500,[fx('add',5)])]);
  assert.equal(future.log[0].status,'future');
  const first = fixed('first',0,[],{when:'before',parent:'last'});
  const last = fixed('last',0,[],{when:'after',parent:'first'});
  assert.match(validate([first,last]),/Цикл/);
  assert.match(validate([personal('a',1,[],{replace:true}),personal('b',1,[],{replace:true})]),/Два/);
  const cycle = simulate(battle(),{events:[fixed('begin',3,[fx('stack',1)]),react('loop','stack',[fx('stack',1)])]});
  assert.match(cycle.error,/Цикл/);
  assert.equal(cycle.frames.at(-1).tick,2);
  assert.equal(cycle.frames.at(-1).manualStacks[0],0);
});

test('ATB boundaries · preselection differs from post-action, no growth on tick zero', () => {
  for (const [v,actor] of [[99.99,-1],[100,0],[100.01,0]]) {
    const {frames} = run([fixed('e',1,[fx('set',v)],{phase:'ready'})]);
    assert.equal(frames[1].actor,actor);
    assert.equal(frames[1].bars[0],Math.round(v*1000));
    assert.equal(frames[1].log[0].changes[0].stage,'ready');
  }
  const r = run([start(fx('set',101)),fixed('end',1,[fx('set',45)],{phase:'end'})]);
  assert.equal(r.frames[0].actor,-1);
  assert.deepEqual(r.frames[0].gains,[0]);
  assert.deepEqual(r.frames[1].bars,[115000]);
  assert.equal(r.frames[1].after[0],45000);
});

test('SPD stages · base, flat, stack, percent, multiplier, limit and replacement', () => {
  // 100 base + green 85 + tower. 110 base × 1.15 rounds to 127.
  const before = [fx('base',10),fx('flat',8),fx('perStack',5),fx('stack',2)];
  const mixed = [...before,fx('percent',10),fx('up'),fx('multiply',1.5)];
  for (const [effects,expected] of [
    [before,230],[mixed,483],[[...mixed,fx('cap',360)],360],[[...mixed,fx('speed',280)],280],
  ]) {
    const f = run([start(...effects)]).frames[1];
    assert.equal(f.speeds[0],expected);
    assert.equal(f.bars[0],expected*70);
  }
  const now = run([fixed('late',1,[fx('speed',320)],{phase:'ready'})]).frames;
  assert.equal(now[1].bars[0],14000);
  assert.equal(now[2].bars[0],36400);
  assert.equal(now[1].growthSpeeds[0],200);
});

test('Independent recipient, tick and event durations, suppression, refresh and block', () => {
  const up = fx('up',0,'self',{duration:'tick',count:5});
  const down = fx('down',0,'self',{duration:'tick',count:2});
  const events = [
    fixed('u',1,[up]),fixed('d',2,[down]),
    fixed('change',5,[{...up,count:2},{...up,count:1}]),
    fixed('deny',7,[fx('block',0,'self',{status:'up',duration:'event',until:'off'}),up]),
    fixed('off',8,[fx('note')]),fixed('ok',9,[up]),
  ];
  const frames = run(events).frames;
  assert.deepEqual(frames.slice(1,10).map(f=>f.speeds[0]),[260,140,140,260,260,260,200,200,260]);
  assert.deepEqual(frames[2].statuses[0].map(t=>t.status),['up','down']);
  assert.equal(frames[2].remaining[0],0);
  assert.equal(frames[3].slowed[0],1);
  assert.equal(frames[4].slowed[0],0);
  assert.equal(frames[5].statuses[0].length,1);
});

test('Buff icons · steal, refresh, extend, shorten, remove and clear immediately change passives', () => {
  const b = battle([unit('a',85,19214),unit('b')]);
  const status = (op,v=0,target='self')=>fx(op,v,target,{status:'attack'});
  const events = [
    start(status('apply',0,['b']),fx('apply',0,['a'],{status:'defense'})),
    fixed('take',1,[status('steal',0,['b'])]),
    fixed('more',2,[status('extend',2)]),
    fixed('less',3,[status('shorten',1)]),
    fixed('replace',4,[status('refresh',5)]),
    fixed('remove',5,[status('remove')]),
    fixed('clear',6,[fx('clear')]),
  ];
  const {frames} = run(events,b);
  assert.equal(frames[0].speeds[0],210);
  assert.equal(frames[1].statuses[1].length,0);
  assert.deepEqual(frames.slice(1,5).map(f=>f.statuses[0].find(t=>t.status==='attack').count),[2,4,3,5]);
  assert.deepEqual(frames.slice(4,7).map(f=>f.speeds[0]),[210,205,200]);
});

test('Passives and statuses · Miriam, Chilling and Shumar retain individual controls', () => {
  const a = unit('a',85,25812), b = unit('b',85,10635), c = {...unit('c',85,20711),chilling:'none'};
  const r = run([
    start(fx('up',0,'allies')),
    fixed('off',2,[fx('passive',0,'allies')]),
    fixed('on',3,[fx('passive',1,'allies')]),
    fixed('remove',4,[fx('remove',0,'allies',{status:'up'})]),
  ],battle([a,b,c]));
  assert.deepEqual(r.frames[1].speeds,[280,315,308]);
  assert.deepEqual(r.frames[2].speeds,[260,260,260]);
  assert.deepEqual(r.frames[3].speeds,[280,315,308]);
  assert.deepEqual(r.frames[4].speeds,[200,225,200]);
});

test('Reaction chain · health, side, target, source, stack and status conditions and overrides', () => {
  const b = battle([unit('a')],[unit('b')]);
  const condition = {side:1,source:'a',target:'b',status:'defense',hpBelow:70,stacks:2};
  const events = [
    start(fx('apply',0,'enemies',{status:'defense'}),fx('stack',2,['b'])),
    fixed('damage',1,[fx('loss',20,['b'])],{every:1,end:3}),
    react('respond','loss',[fx('add',5)],{condition,overrides:{2:{effects:[fx('add',10)]}}}),
    react('wrong','loss',[fx('add',20)],{condition:{...condition,source:'b'}}),
    react('after','apply',[fx('stack',1)]),
    react('stacked','stack',[fx('add',5)],{condition:{target:'a'}}),
  ];
  const r = run(events,b);
  assert.equal(r.frames[0].bars[0],5000);
  assert.deepEqual(r.frames.slice(1,4).map(f=>f.bars[0]),[19000,38000,62000]);
  assert.ok(r.log.some(e=>e.id==='wrong' && e.status==='unmet'));
  assert.ok(r.log.some(e=>e.id==='stacked' && e.parent==='after'));
  assert.equal(r.log.filter(e=>e.id==='respond').length,2);
});

test('Turns · force another actor, Violent, deterministic outcomes, reaction without spending a turn', () => {
  const b = battle([unit('a',185),unit('b')]);
  const r = run([
    personal('cast',1,[fx('outside',0,['b']),fx('force',0,['b']),fx('violent')]),
    personal('skip',2,[fx('skip',1)],{replace:true}),
    react('hit','hit',[fx('add',5)]),
    react('opening','turnStart',[fx('add',3,['b'],{outcome:'resist'})]),
    react('close','turnEnd',[fx('up',0,'allies',{outcome:'immune'})]),
    fixed('miss',2,[fx('extra',0,'self',{outcome:'miss'})]),
  ],b,5);
  assert.deepEqual(r.turns.slice(0,3).map(t=>t.actor),[0,1,0]);
  assert.deepEqual(r.turns.slice(0,3).map(t=>t.tick),[5,5,5]);
  assert.equal(r.turns[1].forced,true);
  assert.equal(r.turns[2].extra,true);
  assert.equal(r.turns[2].skipped,true);
  assert.equal(r.turns[2].personal,2);
  assert.equal(r.turns[0].after[0],5000);
  assert.equal(r.log.filter(e=>e.id==='opening').length,5);
  assert.equal(r.log.filter(e=>e.id==='close').length,5);
  assert.ok(r.frames.every(f=>f.remaining.every(n=>n===0)));
});

test('HP, form transfer, leave and return · no phantom hits or natural gain while absent', () => {
  const r = run([
    start(fx('up'),fx('stack',3),fx('set',20)),
    fixed('change',1,[fx('form',100,'self',{monsterId:10615,keepBars:false,keepBuffs:false,keepStacks:false})]),
    fixed('exit',2,[fx('leave')]),fixed('enter',4,[fx('return')]),
    react('formed','form',[fx('hit')]), react('response','hit',[fx('stack',1)]),
  ]);
  assert.equal(r.frames[1].forms[0],10615);
  assert.equal(r.frames[1].speeds[0],215);
  assert.equal(r.frames[1].statuses[0].length,0);
  assert.equal(r.frames[1].manualStacks[0],1);
  assert.deepEqual(r.frames.slice(1,5).map(f=>f.bars[0]),[15050,15050,15050,30100]);
  assert.deepEqual(r.frames.slice(1,5).map(f=>f.active[0]),[true,false,false,true]);
  const keep = run([start(fx('set',25),fx('up'),fx('stack',2),fx('form',100,'self',{monsterId:10635}))]);
  assert.equal(keep.frames[0].bars[0],25000);
  assert.equal(keep.frames[0].remaining[0],2);
  assert.equal(keep.frames[0].manualStacks[0],2);
});

test('Cooldowns · availability, explicit fallback, cooldown changes, skill form validation', () => {
  const b = battle([unit('a',85,15911)]);
  const cast = {monsterId:15911,skillId:7311,cooldown:3,name:'Megan',replace:true,every:1};
  const fallback = {name:'other',effects:[fx('note')]};
  const action = personal('cast',1,skills.create(cast),{...cast,fallback});
  const r = run([action],b,5);
  assert.deepEqual(r.turns.map(t=>t.action),['Megan','other','other','Megan','other']);
  assert.equal(r.turns[3].cooldowns[0][7311],0);
  const cd = (op,n)=>fx(op,n,'self',{skillId:7311});
  const adjusted = run([action,start(cd('cdSet',5),cd('cdAdd',-3)),personal('reset',2,[cd('cdReset')])],b,4);
  assert.deepEqual(adjusted.turns.map(t=>t.action),['other','Megan','Megan','other']);
  assert.ok(run([action]).log.some(e=>e.status==='invalid'));
  const inherited = run([personal('next',2,action.effects,cast)],battle([{...b.teams[0].units[0],boost:20}]));
  assert.ok(inherited.log.some(e=>e.id==='next' && e.status==='skipped'));
});

test('Before / after a particular occurrence respects the parent, including cancellation', () => {
  const p = fixed('p',1,[fx('add',5)],{every:1,end:3});
  const a = fixed('a',1,[fx('add',2)],{when:'before',parent:'p',parentAt:2});
  const z = fixed('z',1,[fx('add',-3)],{when:'after',parent:'p'});
  const r = run([p,a,z,fixed('other',2,[fx('add',1)])]);
  const changes = r.frames[2].log.flatMap(e=>e.changes).sort((a,b)=>a.order-b.order);
  assert.deepEqual(changes.map(c=>c.after-c.before),[2000,5000,-3000,1000]);
  for (const events of [[a,z],[{...p,enabled:false,overrides:{1:{enabled:true}}},a,z]]) {
    const inactive = run(events);
    assert.ok(inactive.log.every(row=>row.status!=='applied'));
    assert.equal(inactive.frames[3].bars[0],42000);
  }
});

test('Invalid target never broadens to everyone and disabling a replacement restores the linked opener', () => {
  const b = battle([{...unit('a'),boost:20},unit('b')]);
  const replacement = personal('replace',1,[fx('add',50,['lost'],{defer:true})],{replace:true});
  const dangling = run([replacement],b);
  assert.equal(dangling.log.find(e=>e.id==='replace').status,'invalid');
  assert.equal(dangling.frames[9].appliedATB,null);
  const link = fixed('follow',1,[fx('stack',3)],{when:'after',parent:'first:a'});
  const healthy = run([{...replacement,enabled:false},link],b);
  assert.equal(healthy.frames[9].manualStacks[0],3);
  assert.equal(healthy.frames[9].appliedATB.deltas[1],20000);
  const altered = run([{...replacement,effects:[fx('note')]},link],b);
  assert.equal(altered.frames[9].manualStacks[0],0);
  assert.equal(altered.frames[9].appliedATB,null);
});

test('Horizon truncation, cancellation and repeated runs do not mutate inputs', () => {
  const events = [personal('extra',1,[fx('extra')]),fixed('after',8,[fx('add',7)],{phase:'end'})];
  const b = battle();
  const inputs = structuredClone({b,events});
  const short = run(events,b,1), long = run(events,b,40);
  assert.deepEqual(long.turns[0],short.turns[0]);
  assert.equal(long.turns[1].after[0],7000);
  const partial = iterate(b,{events,horizon:40});
  assert.equal(partial.next().done,false);
  partial.return();
  assert.deepEqual(run(events,b,40),long);
  assert.deepEqual({b,events},inputs);
});

test('Explicit personal casts respect list order relative to additional changes', () => {
  const cast = personal('cast',1,[fx('set',20)],{replace:true});
  const add = personal('add',1,[fx('add',5)]);
  assert.equal(run([cast,add]).turns[0].after[0],25000);
  assert.equal(run([add,cast]).turns[0].after[0],20000);
});

test('A turn granted at the end of a tick stays in that tick without repeating its trigger', () => {
  const grant = fixed('late',8,[fx('violent')],{phase:'end'});
  const {turns,log} = run([grant]);
  assert.deepEqual(turns.map(t=>t.tick),[8,8,16,24]);
  assert.deepEqual(turns[1].gains,[0]);
  assert.equal(log.filter(row=>row.id==='late').length,1);
});

test('E08 · only replacement rotations suppress an inherited action',()=>{
  const roster=battle([{...unit('a'),boost:30}]);
  const series=personal('series',1,[],{rotation:[{name:'I',effects:[]},{name:'II',effects:[fx('add',5)]}]});
  for (const replace of [false,true,undefined]) {
    const r=run([{...series,replace}],roster);
    assert.equal(r.frames[9].bars[0],replace===false?44000:14000);
    assert.equal(r.turns[0].actionId,replace===false?'first:a':'series');
    assert.equal(r.turns[1].after[0],5000);
  }
});

test('Skipped turn suppresses an added skill and its children but allows an independent effect', () => {
  const skill = {monsterId:15911,skillId:7311,replace:false};
  for (const cast of [personal('megan',1,skills.create(skill),skill),
    personal('megan',1,[fx('add',20)],{origin:'skill',replace:false})]) {
    const b = battle([unit('a',85,15911)]);
    const events = [start(fx('skip',1)),cast,
      fixed('follow',1,[fx('add',15)],{when:'after',parent:'megan'})];
    const r = run(events,b);
    assert.ok(r.turns[0].skipped);
    assert.equal(r.frames[9].bars[0],14000);
    assert.ok(r.log.some(e=>e.id==='megan' && e.status==='skipped'));
    assert.ok(!r.log.some(e=>e.id==='follow' && e.status==='applied'));
    const external = personal('other',1,[fx('add',5)],{origin:'external'});
    assert.equal(run([...events,external],b).frames[9].bars[0],19000);
  }
});

test('Expiry grants an extra turn on the same tick without extra growth or a repeated end phase', () => {
  const events = [start(fx('apply',0,'self',{status:'attack',count:1,duration:'tick'})),
    react('r','remove',[fx('extra')]), fixed('end',1,[fx('note')],{phase:'end'})];
  const r = run(events);
  const t = r.turns[0];
  assert.deepEqual([t.tick,t.extra,t.bars[0],t.gains[0]],[1,true,14000,0]);
  assert.equal(r.log.filter(e=>e.id==='end').length,1);
  assert.deepEqual(run(events,battle(),1).turns[0],t);
});

test('Changing the timer of SPD UP or DOWN does not change the last applied modifier', () => {
  for (const [first,last,speed] of [['up','down',140],['down','up',260]]) {
    for (const op of ['extend','shorten','refresh']) {
      const r = run([fixed('first',1,[fx(first,0,'self',{count:3})]),
        fixed('last',2,[fx(last,0,'self',{count:1})]),fixed('edit',3,[fx(op,2,'self',{status:first})])]);
      assert.equal(r.frames[3].speeds[0],speed);
      assert.equal(r.frames[3].statuses[0][0].count,{extend:5,shorten:1,refresh:2}[op]);
      assert.equal(r.frames[2].statuses[0][0].count,3);
    }
  }
});

test('Generic SPD status has the same polarity as a dedicated buff or slow', () => {
  const b = battle([unit('a',85,19214)]);
  for (const status of ['down','up']) {
    const generic = run([fixed('effect',1,[fx('apply',0,'self',{status,count:3,debuff:status==='up'})])],b);
    const dedicated = run([fixed('effect',1,[fx(status,0,'self',{count:3})])],b);
    assert.deepEqual(generic.frames.map(f=>f.speeds),dedicated.frames.map(f=>f.speeds));
    assert.equal(generic.frames[1].statuses[0][0].debuff,status==='down');
  }
  const stolen = run([start(fx('apply',0,'self',{status:'down'})),
    fixed('steal',1,[fx('steal',0,['a'],{status:'down'})],{source:'b'})],battle([unit('a'),unit('b')]));
  assert.deepEqual(stolen.frames[1].speeds,[140,200]);
});

test('Recasting a short buff cannot shorten a permanent or removable status', () => {
  for (const duration of ['permanent','untilRemoved']) {
    for (const statuses of [[{duration},{duration:'turn',count:1}],[{duration:'turn',count:1},{duration}]]) {
      const [a,b] = statuses.map(s=>fx('up',0,'self',s));
      const r = run([start(a),fixed('short',1,[b]),fixed('refresh',2,[fx('refresh',1,'self',{status:'up'})]),
        fixed('remove',10,[fx('remove',0,'self',{status:'up'})]),react('gone','remove',[fx('note')])]);
      assert.equal(r.frames[1].statuses[0].length,1);
      assert.equal(r.frames[2].statuses[0][0].count,null);
      assert.equal(r.frames[r.turns[0].tick+1].speeds[0],260);
      assert.equal(r.frames[10].speeds[0],200);
      assert.deepEqual(r.log.filter(e=>e.id==='gone' && e.status==='applied').map(e=>e.tick),[10]);
    }
  }
});

test('Mixed deadlines keep a single buff and trigger removal only when the last deadline expires', () => {
  const b = battle([unit('a',85,19214)]);
  const turn = fx('up',0,'self',{duration:'turn',count:1});
  const tick = fx('up',0,'self',{duration:'tick',count:9});
  const end = fx('up',0,'self',{duration:'event',until:'off'});
  for (const [casts,last] of [[[turn,tick],9],[[tick,turn],9],[[tick,end,turn],11],[[end,turn,tick],11]]) {
    const r = run([fixed('casts',1,casts),fixed('off',12,[fx('note')]),react('gone','remove',[fx('note')])],b);
    for (let t=1;t<=last;t++) {
      assert.equal(r.frames[t].statuses[0].length,1);
      assert.equal(r.frames[t].speeds[0],266.5);
    }
    assert.equal(r.frames[last+1].speeds[0],200);
    assert.deepEqual(r.log.filter(e=>e.id==='gone' && e.status==='applied').map(e=>e.tick),[casts.includes(end)?12:9]);
  }
});

test('Stealing a buff with mixed deadlines transfers one icon and leaves earlier snapshots intact', () => {
  const b = battle([unit('a'),unit('b')]);
  const r = run([fixed('casts',1,[fx('up',0,'self',{duration:'tick',count:3}),fx('up',0,'self',{count:2})]),
    fixed('take',2,[fx('steal',0,['a'],{status:'up'})],{source:'b'}),
    fixed('cut',3,[fx('shorten',1,['b'],{status:'up'})])],b);
  assert.deepEqual(r.frames[1].statuses[0][0].deadlines.map(d=>d.count),[2,3]);
  assert.deepEqual(r.frames[2].statuses.map(ts=>ts.length),[0,1]);
  assert.equal(r.frames[3].statuses[1][0].count,1);
  assert.equal(r.frames[3].statuses[1][0].source,1);
  assert.deepEqual(r.frames[4].speeds,[200,260]);
});

test('Only actual manual stack changes emit reactions, including on a form reset', () => {
  const consume = fixed('consume',1,[fx('stack',-1),fx('stack',0)]);
  const reset = fixed('reset-form',2,[fx('form',100,'self',{keepStacks:false})]);
  const reward = react('reward','stack',[fx('add',20)]);
  const empty = run([consume,reset,reward]);
  assert.equal(empty.frames[1].bars[0],14000);
  assert.equal(empty.frames[2].bars[0],28000);
  const once = run([reset,reward],battle(),4,{a:{stacks:1}});
  assert.equal(once.frames[2].bars[0],48000);
  assert.equal(once.frames[2].manualStacks[0],0);
  const drain = run([consume,react('drain','stack',[fx('stack',-1)])],battle(),4,{a:{stacks:3}});
  assert.equal(drain.frames[1].manualStacks[0],0);
  assert.equal(drain.log.filter(e=>e.id==='drain' && e.status==='applied').length,3);
});

test('Elsharion and Chilling use manual stacks for conditions independently of passive buffs', () => {
  for (const monsterId of [19214,20711]) {
    const b = battle([{...unit('a',85,monsterId),chilling:'none'}]);
    const r = run([fixed('gain',1,[fx('stack',1),fx('perStack',5,'self',{duration:'permanent'})]),
      react('reward','stack',[fx('add',20)],{condition:{stacks:1}})],b);
    const f = r.frames[1];
    assert.deepEqual([f.manualStacks[0],f.speeds[0],f.bars[0]],[1,205,34350]);
    const auto = run([start(fx('apply',0,'self',{status:'attack'})),
      react('reward','apply',[fx('add',20)],{condition:{stacks:1}})],b);
    assert.equal(auto.frames[0].bars[0],0);
  }
});

test('Every Nth matching reaction or link counts matches from one and respects an inclusive end', () => {
  const events = [react('parent','turnStart',[fx('note')]),
    react('each','turnStart',[fx('note')],{every:2,end:4}),
    fixed('before',1,[fx('note')],{when:'before',parent:'parent',every:2}),
    fixed('after',1,[fx('note')],{when:'after',parent:'each',parentAt:2})];
  const r = run(events,battle(),6);
  const turns = id=>r.log.filter(e=>e.id===id && e.status==='applied').map(e=>e.turn);
  assert.deepEqual(turns('each'),[2,4]);
  assert.deepEqual(turns('before'),[2,4,6]);
  assert.deepEqual(turns('after'),[4]);
});

test('Links count applications, leaving tick/turn anchors for omissions and overrides', () => {
  const p = fixed('p',5,[fx('note')],{every:3,end:14,overrides:{8:{effects:[fx('add',1)],name:'special'}}});
  const links = ['before','after'].map(when=>fixed(when,1,[fx('note')],{when,parent:'p',parentAt:2}));
  for (const [except,tick] of [[[],8],[[5],11]]) {
    const r = run([{...p,except},...links]);
    for (const link of links) assert.deepEqual(r.log.filter(e=>e.id===link.id && e.status==='applied').map(e=>e.tick),[tick]);
    const second = r.log.find(e=>e.id==='p' && e.application===2);
    assert.equal(second.occurrence,tick);
    assert.equal(r.log.find(e=>e.id==='p' && e.occurrence===8).name,'special');
  }
  const r = run([personal('p',2,[fx('add',5,'self',{defer:true})],{every:2}),...links],battle(),4);
  assert.deepEqual(r.log.filter(e=>e.id==='after' && e.status==='applied').map(e=>e.turn),[4]);
});

test('Slow RTA battle can reach the same 32nd turn as basic mode beyond 30,000 ticks', () => {
  const b = battle([{...unit('a',0),base:6}]);
  b.mode = 'rta';
  const expected = require('../public/engine').simulate(b,32).turns[31].tick;
  assert.equal(expected,30496);
  const r = run([],b,32);
  assert.equal(r.turns.length,32);
  assert.equal(r.turns.at(-1).tick,expected);
});

test('Safety limit reports completed turns and retains the partial result', () => {
  const freeze = fixed('freeze',9,[fx('speed',0,'self',{duration:'permanent'})]);
  const r = simulate(battle(),{horizon:2,events:[freeze]});
  assert.equal(r.turns.length,1);
  assert.equal(r.frames.at(-1).tick,30000);
  assert.match(r.error,/лимит.*30000.*1 из 2/i);
});
