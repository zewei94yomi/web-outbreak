'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const Game=require('../public/game.js');
const Terrain=require('../public/terrain.js');
const Checkpoint=require('../public/checkpoint.js');

function play(mode='survival',n=1){
  let seed=177;
  const g=new Game(()=>(seed=seed*16807%2147483647)/2147483647,mode);
  for(let i=0;i<n;i++)g.add(i,'队员'+i,'guard');
  g.start();
  g.spawnDelay=g.incidentIn=g.nextFlank=500;g.zombies=[];
  return g;
}
function clearLoot(g){
  g.loot.find(b=>b.room===g.station.room).opened=true;
  g.step(.025);
}
function build(g){
  g.input(0,{build:{op:'core',x:1984,y:1280}});
  g.step(.1);
  assert.ok(g.camp.core);
}
function night(g){
  g.camp.left=.01;
  g.step(.02);
  assert.equal(g.camp.phase,'night');
  g.zombies=[];g.camp.nextRaid=g.incidentIn=g.spawnDelay=900;
}

test('results outlive FX, are immutable across clients and do not repeat during the draft',()=>{
  const g=play('survival',4);
  const title=g.station.story.title;
  g.plan.length=1;
  clearLoot(g);g.step(1.5);
  assert.equal(g.phase,'break');
  assert(!g.events.length);
  const a=g.snapshot(),b=g.snapshot();
  assert.equal(a.station,null);
  assert.equal(a.reports.length,1);
  assert.equal(a.reports[0].name,title);
  a.reports[0].ok=false;
  assert(b.reports[0].ok&&g.reports[0].ok);
  for(const p of g.players)g.input(p.id,{vote:g.choices[0]});
  g.step(.65);
  assert.equal(g.phase,'playing');
  assert.deepEqual(g.reports,b.reports);
  g.deadline=.01;
  const later=g.station.story.title;
  g.step(1);
  assert.equal(g.phase,'lost');
  assert.equal(g.reports.at(-1).name,later);
  assert(!g.reports.at(-1).ok);
  assert.equal(g.reports.length,2);
  g.start();
  assert.deepEqual(g.reports,[]);
});

test('squad wipes, removal of last standing operator, and day-one failure are all reported',()=>{
  const solo=play();
  solo.players[0].hp=0;solo.step(.02);
  const multi=play('convoy',2);
  multi.players[1].hp=0;multi.remove(0);
  const camp=play('siege');
  camp.camp.left=.01;camp.step(.02);
  for(const g of [solo,multi,camp]){
    assert.equal(g.phase,'lost');
    assert.deepEqual(g.snapshot().reports.map(r=>r.ok),[false]);
  }
  assert.match(camp.reports[0].result,/核心/);
});

test('a supply grabbed on its final tick pays once, a missed supply does not fail the chapter',()=>{
  const g=play();
  for(let i=0;i<11;i++){
    const p=g.players[0];
    g.crisis={type:'drop',left:.01,x:p.x+(i%2)*600,y:p.y};
    g.step(.05);
    assert.equal(g.reportSeq,i+1);
    const r=g.reports.at(-1);
    assert.equal(r.ok,i%2===0);
    assert(r.side);
  }
  assert.equal(g.phase,'playing');
  assert.equal(g.reports.length,8);
  assert.equal(g.reports[0].id,4);
  assert.equal(g.stations,0);
});

test('belt, repair and tunnel notices belong to the sub-objective, never advance the parent twice',()=>{
  const g=play('convoy'),p=g.players[0];
  g.plan=[g.plan[0],{kind:'siege',duration:48,fort:Terrain.forts[0]},{kind:'escort',duration:30}];
  clearLoot(g);
  const s=g.station;
  p.x=s.x;p.y=s.y;g.step(.02);
  s.progress=.34;g.step(.02);
  s.aux.left=.01;g.step(.02);
  assert.equal(g.reports.at(-1).ok,false);
  assert.equal(g.reports.at(-1).name,'回收弹链');
  s.progress=.68;g.step(.02);
  p.x=s.aux.x;p.y=s.aux.y;g.step(.02);
  assert.equal(g.reports.at(-1).ok,true);
  p.x=s.x;p.y=s.y;s.progress=.9999;g.step(.02);
  assert.equal(g.stations,2);
  const van=g.station;van.progress=.7;
  g.step(.02);
  assert(van.stalled);
  p.x=van.aux.x;p.y=van.aux.y;
  van.aux.progress=.999;g.step(.02);
  assert.equal(g.reports.at(-1).name,'抢修车队');
  assert.equal(g.stations,2);
  const boss=play('survival',2);
  boss.plan=[boss.plan[0],{kind:'hunt'}];clearLoot(boss);boss.step(.02);
  boss._damage(boss.zombies.find(z=>z.type==='boss'),boss.players[0],9999);
  boss.step(.02);
  const h=boss.station;
  assert(h.burrowed);
  boss.players.forEach((p,i)=>{p.x=(i?h.aux:h).x;p.y=(i?h.aux:h).y});
  boss.step(3.05);
  assert.equal(boss.reports.at(-1).name,'封锁双裂口');
  assert.equal(boss.stations,1);
});

test('day, night and optional protection report separately and survive an endless save',()=>{
  const g=play('endless');
  build(g);night(g);
  g.camp.left=.01;g.step(.02);
  assert.equal(g.phase,'break');
  assert.deepEqual(g.reports.map(r=>r.side),[true,false,false]);
  assert.equal(g.stations,2);
  g.input(0,{vote:g.choices[0]});
  night(g);g.step(1);
  const key='123456789ABC';
  const file=Checkpoint.record(g,key);
  const h=Checkpoint.restore(file,key);
  assert.deepEqual(h.reports,g.reports);
  assert.equal(h.station.watch.left,g.station.watch.left);
  const initial=h.parts;
  h.step(21.02);
  assert(!h.station.watch);
  assert(h.reports.at(-1).side&&h.reports.at(-1).ok);
  assert.equal(h.parts,initial+1);
  assert.equal(h.reportSeq,g.reportSeq+1);
  // A real corrosive hit must interrupt the relay even if the squad repairs it.
  g.camp.core.acid=3;g.step(.05);
  assert(!g.station.watch);
  assert.equal(g.reports.at(-1).ok,false);
  assert.equal(g.reportSeq,h.reportSeq);
  assert.equal(g.phase,'playing');
  assert.equal(g.parts,initial);
});
