'use strict';
// Reconstruct the frozen outputs using an unmodified 1.1.3 export. Read only.
const fs=require('node:fs'),z=require('node:zlib');
const path=require('node:path');
const assert=require('node:assert/strict');
if (!process.argv[2]) throw new Error('Укажи путь к каталогу public из коммита cee4344');
const root=path.resolve(process.argv[2]);
const tick=require(path.join(root,'engine'));
const plan=require(path.join(root,'tune'));
const ws=require(path.join(root,'workspace'));
let state=0x143623;
function num(n){state=(Math.imul(state,1664525)+1013904223)>>>0;return state%n;}
const u=(id,plus=85,o={})=>({uid:'u'+id,base:100,plus,name:String(id),...o});
const examples=[];
function insert(mode,a,b=[],leads=[0,0]){
 const input={mode,teams:[a,b].map((units,i)=>({tower:15,lead:leads[i],units}))};
 const expectations={};
 for (const n of [1,16,32]){
   const run=tick.simulate(input,n);
   expectations[n]={...run,opening:tick.opening(input,run),insight:ws.inspect(input,run)};
 }
 if (a.length>=2&&b.length) expectations.plans=[plan.tune(input),plan.tune(input,true)];
 examples.push({input,expectations});
}
for(const mode of ['normal','rta','raid']){
 insert(mode,[u(0),u(1)],[u(2)]);
 insert(mode,[u(0,200,{boost:25.5,boostTarget:{side:0,slot:1},buffTurns:3,buffTarget:{side:0,slot:1},extraTurn:1}),u(1,111,{artifact:24,swift:true,base:103})],[u(2,189,{boost:-99.9,boostTarget:{side:0,slot:0},slowTurns:2})]);
 insert(mode,[u(0,210,{monsterId:25812,hammer:3}),u(1,160,{monsterId:19214,will:true}),u(2,95,{monsterId:20711,chilling:'both',buffTurns:2})],[u(3,188,{slowTurns:3,boost:15,extraTurn:1})]);
 for(let size=1;size<=6;size++){
  const team=(side,n)=>Array.from({length:n},(_,i)=>u(side+'-'+i,80+num(140),{base:80+num(55),swift:num(2)===1,artifact:num(50),extraTurn:num(5)===0?1:0,boost:[-15.5,0,20,34.5][num(4)],buffTurns:!i?1+num(3):0,slowTurns:i===n-1?num(4):0,will:!num(3),runeShield:!num(4)}));
  insert(mode,team(0,size),team(1,7-size),[num(34),num(34)]);
 }
}
const fixture=path.join(__dirname,'../test/fixtures/cee4344.json.gz');
const original=JSON.parse(z.gunzipSync(fs.readFileSync(fixture)));
assert.deepEqual(JSON.parse(JSON.stringify(examples)),original.examples);
console.log(original.commit,examples.length,'эталонных боёв совпали');
