'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Game=require('../public/game.js');
const Terrain=require('../public/terrain.js');
const Evacuees=require('../public/evacuees.js');
const Career=require('../public/career.js');

function at(p,q,dx=0,dy=0){p.x=q.x+dx;p.y=q.y+dy}
function mission(mode='survival',roles=['assault'],seed=177){
  const g=new Game(()=>(seed=seed*16807%2147483647)/2147483647,mode);
  roles.forEach((role,i)=>g.add(i,role,role));
  g.start();
  g.zombies=[];
  g.nextFlank=g.spawnDelay=g.incidentIn=500;
  g.loot.find(b=>b.room===g.station.room).opened=true;
  g.step(.025);
  const s=g.station;
  assert.equal(s.kind,'rescue');
  // Isolate the escort from the independent Q challenge in story.test.
  g.dispatch.alert={done:true};
  return {g,s,p:g.players[0],v:s.civilians[0],other:s.civilians[1]};
}
function contact(g,s){
  at(g.players[0],s);
  g.step(.4);
  assert.equal(s.phase,'escort');
  assert(s.civilians.every(v=>v.status==='following'));
}
function infected(g,v,variant=null){
  const z={id:++g.serial,type:'normal',hp:10,maxHp:10,speed:0,r:16,variant};
  at(z,v,-19);
  g.zombies.push(z);
  return z;
}
function drive(g,s){
  for(const p of g.players)at(p,s.exit);
  const events=new Map();
  for(let i=0;i<660&&!s.done;i++){
    g.zombies=[];
    const last=s.civilians.map(v=>({x:v.x,y:v.y}));
    g.step(.025);
    for(const [i,v] of s.civilians.entries()){
      assert(Terrain.walkable(v.x,v.y,14));
      assert(Terrain.clear(last[i],v,13.99));
      assert(Math.hypot(v.x-last[i].x,v.y-last[i].y)<6);
    }
    for(const e of g.events)events.set(e.id,e);
  }
  assert(s.done);
  return [...events.values()];
}

test('the opening rescue leaves a warehouse through its door and boards two people, never a timer',()=>{
  const {g,s,p,v}=mission('survival',['assault'],201);
  assert(Terrain.roomAt(s.x,s.y));
  assert(Terrain.walkable(s.exit.x,s.exit.y-46,100));
  infected(g,v);
  g.step(.4);
  assert.equal(v.hp,v.maxHp);
  assert.equal(v.status,'waiting');
  g.zombies=[];
  const before=g.snapshot().station;
  contact(g,s);
  g.step(9);
  assert.equal(s.saved,0);
  assert.equal(s.done,false);
  assert.equal(before.civilians[0].status,'waiting');
  assert.notEqual(before.exit,s.exit);
  assert.equal(g.snapshot().players.length,1);
  p.kits=0;
  const events=drive(g,s);
  assert(s.ambushed);
  assert.equal(events.filter(e=>e.type==='evacuated').length,2);
  assert.equal(p.kits,1);
  assert.equal(s.saved,2);
  assert.equal(s.manifest,'已接应 2 人');
  assert(s.civilians.every(v=>v.status==='safe'));
});

test('a closer defender takes aggro, then an exposed civilian bleeds and can be helped back up',()=>{
  const {g,s,p,v}=mission();
  contact(g,s);
  const z=infected(g,v);
  at(p,z);
  g.step(.025);
  assert.equal(v.hp,v.maxHp);
  at(p,v,120);
  v.hp=1;
  g.step(.025);
  assert.equal(v.status,'down');
  assert.equal(s.label,'救起'+v.name);
  assert(g.events.some(e=>e.type==='civilianDown'&&e.target===v.id));
  g.zombies=[];
  at(p,v);
  g.step(.65);
  assert(v.revive>0&&v.revive<1);
  at(p,v,150);
  g.step(.1);
  assert.equal(v.revive,0);
  at(p,v);
  g.step(1.82);
  assert.equal(v.status,'following');
  assert(v.hp>0&&v.inv>1);
  assert.equal(s.label,'接应车');
  assert.equal(p.revives,1);
});

test('a sentry can hold the warehouse while a teammate leads the evacuees through the south door',()=>{
  const {g,s}=mission('survival',['guard','assault']);
  const room=Terrain.roomAt(s.x,s.y),runner=g.players[1];
  assert(room&&s.exit.y<room.y);
  contact(g,s);
  at(runner,room.door,0,30);
  g.input(runner.id,{my:1});
  g.step(.55);
  assert(s.civilians.every(v=>v.leader===runner.id&&v.y>room.door.y));
});

test('the guard protects the pair and a replacement medic can revive and heal with one pulse',()=>{
  const {g,s,p,v,other}=mission('survival',['guard','medic']);
  contact(g,s);
  g.input(p.id,{skill:true});
  g.step(.05);
  Evacuees.hurt(g,v,999,1);
  assert.equal(v.hp,v.maxHp);
  const medic=g.players[1];
  at(medic,p);
  g.setConnected(p.id,false);
  g.step(4.05);
  assert.equal(v.leader,medic.id);
  Evacuees.hurt(g,v,999,1);
  Evacuees.hurt(g,other,30,1);
  g.input(medic.id,{skill:true});
  g.step(.025);
  assert.equal(v.status,'following');
  assert.equal(v.leader,medic.id);
  assert.equal(medic.revives,1);
  assert.equal(other.hp,other.maxHp);
  other.hp-=10;
  g.step(.025);
  assert.equal(other.hp,other.maxHp-10);
});

test('a leveled rescue harness accelerates civilian treatment as well as teammate treatment',()=>{
  const {g,s,p,v}=mission();
  const profile=Career.fresh();
  profile.xp=Career.xpFor(4);
  profile.gear.medic=3;
  profile.equipped='medic';
  Career.bind(g,p.id,profile);
  contact(g,s);
  Evacuees.hurt(g,v,999,1);
  at(p,v);
  g.step(1.3);
  assert.equal(v.status,'following');
  assert.equal(p.revives,1);
});

test('special infected and acid can hit the evacuees while cover blocks a blast',()=>{
  for(const [variant,damage] of [['lunge',17],['fuse',24]]){
    const {g,s,v}=mission();
    contact(g,s);
    const z=infected(g,v,variant);
    g.step(.025);
    assert(z.wind);
    g.step(1.42);
    assert.equal(v.maxHp-v.hp,damage);
  }
  const {g,s,v}=mission('survival',['assault'],201);
  const room=Terrain.roomAt(v.x,v.y);
  contact(g,s);
  const hazard=(x,y)=>g.hazards.push({id:++g.serial,by:0,type:'acid',r:220,damage:14,x,y,ttl:.01,duration:1});
  hazard(room.x,room.y-room.h/2-20);
  g.step(.025);
  assert.equal(v.hp,v.maxHp);
  hazard(v.x,v.y);
  g.step(.025);
  assert.equal(v.hp,v.maxHp-14);
});

test('only the surviving driver and their cargo count in a partial extraction',()=>{
  const {g,s,v,other}=mission('convoy');
  contact(g,s);
  const parts=g.parts,stock=g.dispatch.count;
  Evacuees.hurt(g,other,999,42);
  drive(g,s);
  assert.equal(other.status,'lost');
  assert.equal(v.status,'safe');
  assert.equal(s.saved,1);
  assert.equal(s.lost,1);
  assert.equal(s.failed,false);
  assert.equal(g.parts,parts+1);
  assert.equal(s.manifest,'血清 '+(stock+1)+' 箱');
  assert.equal(g.reports.at(-1).ok,true);
});

test('a total loss reports failure once, awards no station or loot and never blocks the next objective',()=>{
  const {g,s,p}=mission();
  contact(g,s);
  const n=g.stations,parts=g.parts;
  for(const v of s.civilians)Evacuees.hurt(g,v,999,1);
  at(p,s.exit);
  g.step(12.05);
  assert(s.failed&&s.done);
  assert.equal(s.lost,2);
  assert.equal(g.phase,'playing');
  assert.notEqual(g.station.serial,s.serial);
  assert.equal(g.stations,n);
  assert.equal(g.parts,parts);
  assert.equal(g.reports.at(-1).ok,false);
  assert.equal(g.reports.filter(r=>r.result===s.result).length,1);
  assert(!g.events.some(e=>e.type==='secured'));
});
