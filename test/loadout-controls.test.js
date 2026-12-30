'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Game=require('../public/game.js');
const Raid=require('../public/raid.js');
const Career=require('../public/career.js');
const Terrain=require('../public/terrain.js');

function setup(mode='survival',role='assault',profiles=[Career.fresh()]){
  let seed=177;
  const g=new Game(()=>(seed=seed*16807%2147483647)/2147483647,mode);
  if(mode==='raid'){g.freeRaid=true;g.sortie=1}
  profiles.forEach((c,i)=>{
    g.add(i,'队员'+i,i?'assault':role);
    if(mode==='raid')assert(Career.bind(g,i,c));
  });
  assert(g.start());
  g.zombies=[];g.patrolAt=g.incidentIn=g.nextFlank=g.spawnDelay=1e5;
  const [p,q]=g.players;
  Object.assign(p,{x:2000,y:1275,inv:20});
  if(q)Object.assign(q,{x:2070,y:p.y,inv:20});
  return {g,p,q};
}
function target(g,x,hp=30,type='normal'){
  const p=g.players[0],z={id:++g.serial,x:p.x+x,y:p.y,type,hp,maxHp:hp,
    a:0,speed:0,r:16,attack:0,variant:null};
  g.zombies.push(z);
  return z;
}
const tap=(g,data)=>{g.input(0,{fire:true,assist:true,...data});g.input(0,{fire:false});g.step(.02)};

test('all roles default to class weapons, old loadouts keep their choice and empty carry guns fall back safely',()=>{
  for(const role of Object.keys(Game.ROLES)){
    const {p,g}=setup('raid',role);
    const v=g.snapshot().players[0];
    assert.equal(v.weapon,role);assert.equal(v.ammo,Game.ROLES[role].mag);
    assert.equal(Raid.carried(p).rounds,36);
    g.input(0,{swap:true});assert.equal(g.snapshot().players[0].weapon,'lynx');
  }
  const a=Career.fresh();
  delete a.raid.first;
  const legacy=Career.normalize(a);
  assert.equal(legacy.raid.first,'carry');assert(setup('raid','guard',[legacy]).p.equipped);
  assert(!Raid.trade(a,{action:'first',key:'fake'}).ok);
  assert(Raid.trade(a,{action:'first',key:'carry'}).ok);
  a.raid.load[0].rounds=0;
  assert(!setup('raid','guard',[a]).p.equipped);
});

test('a released click keeps its forward cone for one tick, then centered fire can acquire a rear target',()=>{
  for(const role of Object.keys(Game.ROLES)){
    const {g,p}=setup('survival',role);
    const rear=target(g,-166);
    tap(g,{ax:1});
    assert.equal(p.ammo,p.mag-1);assert.equal(rear.hp,rear.maxHp);
    assert.equal(g.events.find(e=>e.type==='shot').target,null);
    g.step(.6);assert.equal(p.ammo,p.mag-1);
    tap(g,{});assert.equal(p.ammo,p.mag-2);assert(rear.hp<rear.maxHp);
    g.step(.6);assert.equal(p.ammo,p.mag-2);
  }
});

test('a cancelled, cooling, searching or reloading tap cannot leak into a later frame',()=>{
  for(const state of ['cancel','cooldown','search','reload']){
    const {g,p}=setup();target(g,105);
    if(state!=='cancel')p[state]=.01;
    g.input(0,{fire:true});g.input(0,{fire:false,cancelFire:state==='cancel'});
    g.step(.5);
    assert.equal(p.ammo,p.mag,state);
    assert(!g.events.some(e=>e.type==='shot'));
  }
});

test('auto head fire needs a stable lock, manual precision and mobile torso suppression remain distinct',()=>{
  for(const move of [0,1]){
    const {g,p}=setup(),tank=target(g,186,45,'tank');
    g.input(0,{zone:'head',mx:move});g.step(.25);
    assert.equal(!!g.snapshot().players[0].settling,!!move);
    g.input(0,{zone:'head',mx:move,fire:true});g.step(.02);
    assert.equal(tank.hp,move?44:43);
    assert(p.cooldown>Game.ROLES.assault.interval);
  }
  const {g,p}=setup(),z=target(g,158);
  Object.assign(p,{ammo:0,reserve:0});
  tap(g,{zone:'head'});
  assert.equal(z.hp,29);
  g.step(.5);tap(g,{zone:'head',ax:1});
  assert.equal(z.hp,27);
  const runner=setup();target(runner.g,158);
  runner.g.input(0,{zone:'body',mx:1,fire:true});runner.g.step(.28);
  assert.equal(runner.p.ammo,runner.p.mag-3);
});

test('two fast auto sweeps interrupt, then a fresh enemy resists until the follow-up',()=>{
  const {g}=setup(),pack=[75,115,151].map(x=>target(g,x));
  for(let i=0;i<3;i++){tap(g,{zone:'legs'});g.step(.13)}
  assert(pack[0].kneel>0&&pack[1].kneel>0);
  assert(!pack[2].kneel&&pack[2].legHit);
  g.step(.05);tap(g,{zone:'legs'});assert(pack[2].kneel>0);
});

test('a single-round top-up preserves the other 17 rounds through storage, and R never switches a holstered gun',()=>{
  const c=Career.fresh();
  assert(Raid.trade(c,{action:'load',id:'w5'}).ok);
  c.raid.load[0].rounds=35;c.raid.first='carry';
  const {g,p}=setup('raid','assault',[c]),gun=Raid.carried(p),box=Raid.ammoBox(p);
  g.input(0,{reload:true});
  assert.equal(gun.rounds,36);
  assert.equal(Raid.boxSupply(p,box,gun.id).gain,0);
  const saved=Raid.normalize({stash:[{...box,id:'w9'}]});
  assert.equal(saved.stash[0].left,box.left);
  assert.equal(Raid.value(box),37);
  gun.rounds=p.rounds=1;p.cooldown=0;
  tap(g,{ax:1});
  assert.equal(Raid.boxSupply(p,saved.stash[0],gun.id).gain,17);
  p.ammo-=2;
  const reserve=p.reserve;
  g.input(0,{reload:true});g.step(1.3);
  assert.equal(p.reserve,reserve-2);assert.equal(p.ammo,p.mag);
  assert.equal(gun.rounds,0);assert(!p.equipped);
  g.input(0,{raid:{action:'use',id:box.id,target:gun.id}});
  assert.equal(gun.rounds,17);assert(!p.equipped);assert(!p.raid.bag.includes(box));
});

test('a received gun leaves class fire uninterrupted, discarding it promotes the other copy for X',()=>{
  const source=Career.fresh(),to=Career.fresh();to.raid.load=[];
  const {g,p,q}=setup('raid','guard',[source,to]);
  const first=Raid.carried(p);
  assert(Raid.pass(g,p,q));
  assert.equal(q.cooldown,0);assert(!q.equipped);assert.equal(Raid.carried(q),first);
  const second={key:'lynx',id:'other',mods:['drum'],rounds:49};
  g.raidDrops.push({id:'pile',x:q.x,y:q.y,item:second});
  g.input(1,{raid:{action:'take',id:'pile'}});
  g.input(1,{swap:true});assert(q.equipped);
  g.input(1,{raid:{action:'drop',id:first.id}});
  assert(!q.equipped);assert.equal(Raid.carried(q),second);
  g.input(1,{swap:true});assert(q.equipped);assert.equal(q.rounds,49);
  assert.deepEqual(Raid.carried(q).mods,['drum']);
});

test('three available cells pack 453 instead of 400, or reserve missing medicine when requested',()=>{
  const {g,p}=setup('raid');
  p.raid.bag=Array.from({length:9},(_,i)=>({key:'plates',id:'p'+i}));p.raid.gun=null;
  const drops=['nova','brake','chip','aid'].map((key,i)=>({id:'t'+i,x:p.x,y:p.y,
    item:{key,id:'i'+i,...(i===0?{rounds:Raid.guns.nova.mag,mods:['reflex']}:null)}}));
  g.raidDrops=drops;
  const list=survival=>Raid.quickList(g,p,survival).map(d=>d.item);
  assert.equal(Raid.value(drops[0].item),400);
  assert.equal(list(false).reduce((sum,v)=>sum+Raid.value(v),0),453);
  drops[2].droppedBy=p.id;
  assert.deepEqual(list(false).map(v=>v.key),['nova']);
  assert.deepEqual(list(true).map(v=>v.key),['brake','aid']);
  g.input(0,{raid:{action:'takeAll',survival:true}});
  assert.deepEqual(g.raidDrops.map(d=>d.item.key),['nova','chip']);
});

test('medic preview and pulse use the same wall for a downed teammate and civilian',()=>{
  for(const visible of [false,true]){
    const {g,p,q}=setup('survival','medic',[Career.fresh(),Career.fresh()]);
    g.loot.find(b=>b.room===g.station.room).opened=true;g.step(.025);
    const s=g.station;assert.equal(s.kind,'rescue');
    const v=s.civilians[0];
    s.phase='escort';Object.assign(p,{x:1630,y:visible?1065:914});
    Object.assign(q,{x:1630,y:1010,hp:0,revive:0});
    Object.assign(v,{x:q.x,y:q.y,hp:0,status:'down',bleed:12});
    assert.equal(Terrain.clear(p,q),visible);
    const snap=g.snapshot();
    for(const unit of [snap.players[1],snap.station.civilians[0]])
      assert.equal(Game.pulse(snap.players[0],unit),visible?'aid':'blocked');
    g.input(0,{skill:true});g.step(.02);
    assert.equal(q.hp>0,visible);assert.equal(v.hp>0,visible);
  }
});
