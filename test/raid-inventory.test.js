'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Game=require('../public/game.js');
const Raid=require('../public/raid.js');
const Career=require('../public/career.js');
const T=require('../public/terrain.js');

const boxes=p=>p.raid.bag.filter(i=>i.key==='ammo');
const take=(g,p,action,id,rest)=>g.input(p.id,{raid:{action,id,...rest}});
const trade=(profile,cmd)=>assert.equal(Raid.trade(profile,cmd).ok,true,JSON.stringify(cmd));
function profile(rounds=36,count=0,drum=false){
  const a=Career.fresh();
  trade(a,{action:'first',key:'carry'});
  a.raid.cash=3000;
  if(drum){
    trade(a,{action:'buy',key:'drum'});
    trade(a,{action:'fit',id:'w1',mod:a.raid.stash.at(-1).id});
  }
  a.raid.load[0].rounds=rounds;
  for(let i=0;i<count;i++){
    if(i)trade(a,{action:'buy',key:'ammo'});
    trade(a,{action:'load',id:a.raid.stash.find(v=>v.key==='ammo').id});
  }
  return a;
}
function start(...profiles){
  const g=new Game(()=>.31,'raid');
  g.freeRaid=true;g.sortie=1;
  for(const [id,a] of profiles.entries()){
    g.add(id,'队员'+id,'assault');
    assert(Career.bind(g,id,a));
  }
  assert(g.start());
  g.zombies.length=0;g.patrolAt=1e5;
  const [p,q,r]=g.players;
  return {g,p,q,r};
}
function ground(g,p,key,extra={}){
  const n=++g.raidSerial;
  const d={x:p.x,y:p.y,id:'d'+n,item:{id:'r'+n,key,...extra}};
  g.raidDrops.push(d);
  return d;
}
function fire(g,p){
  p.cooldown=0;
  g.input(p.id,{fire:true,ax:1,assist:false});
  g.step(.025);g.input(p.id,{});
}
function checkView(g,p){
  const view=g.snapshot().players.find(v=>v.id===p.id);
  assert.equal(Raid.ammoTarget(view),Raid.ammoTarget(p));
  assert.equal(Raid.canReload(view),Raid.canReload(p));
  assert.equal(view.ammo,p.equipped?p.rounds:p.ammo);
  assert.equal(view.mag,p.equipped?Raid.stats(Raid.carried(p)).mag:p.mag);
  assert.equal(view.rounds,Raid.carried(p)?.rounds||0);
  assert.equal(view.primaryAmmo,p.ammo);
  assert.equal(view.raid.used,Raid.used(p.raid.bag));
  assert(view.raid.used<=Raid.capacity);
}

test('R loads a half magazine once per tap, X redirects legacy ammo use to class reserves in packet order',()=>{
  const {g,p}=start(profile(4,4));
  const field=Raid.carried(p),initial=p.reserve;
  assert.equal(Raid.ammoTarget(p),field.id);
  assert(Raid.canReload(p));checkView(g,p);
  g.input(0,{reload:true});g.input(0,{reload:true});
  assert.equal(field.rounds,22);assert.equal(boxes(p).length,3);
  assert.equal(p.reserve,initial);checkView(g,p);
  g.input(0,{swap:true});
  assert.equal(Raid.ammoTarget(p),'primary');
  const box=boxes(p)[0];
  take(g,p,'use',box.id);take(g,p,'use',box.id);
  assert.equal(p.reserve,initial+2*p.mag);assert.equal(boxes(p).length,2);
  assert.equal(p.equipped,false);assert.equal(field.rounds,22);
  take(g,p,'use',boxes(p)[0].id,{target:field.id});
  assert.equal(field.rounds,36);assert.equal(p.equipped,false);
  const last=boxes(p)[0];
  assert.equal(Raid.value(last),Math.floor(Raid.items.ammo.sell*4/18));
  p.reserve=p.capacity;
  for(const target of [field.id,'primary',last.id,'missing',null,[field.id]]){
    take(g,p,'use',last.id,{target});
    assert.equal(boxes(p).length,2);
  }
  fire(g,p);
  assert.equal(p.ammo,p.mag-1);
  assert(Raid.canReload(p));
  g.input(0,{reload:true});g.step(.025);
  assert(p.reload>0);
  g.input(0,{swap:true});g.step(p.reloadMax+.03);
  assert.equal(p.ammo,p.mag);assert.equal(p.reserve,p.capacity-1);
  assert.equal(boxes(p).length,2);assert.equal(field.rounds,36);
  assert(!Raid.canReload(p));checkView(g,p);
});

test('R stays on the class gun, explicit supply respects extended capacity and X draws it',()=>{
  const {g,p}=start(profile(1,1,true));
  const gun=Raid.carried(p),reserve=p.reserve;
  fire(g,p);
  assert(!p.equipped);assert.equal(gun.rounds,0);
  assert.equal(Raid.ammoTarget(p),'primary');
  assert(!Raid.canReload(p));checkView(g,p);
  g.input(0,{reload:true});
  assert(!p.equipped);assert.equal(gun.rounds,0);assert.equal(boxes(p).length,1);
  take(g,p,'use',boxes(p)[0].id,{target:gun.id});
  assert(!p.equipped);assert.equal(gun.rounds,27);assert(!boxes(p).length);
  g.input(0,{swap:true});assert(p.equipped);
  assert.equal(p.ammo,p.mag);assert.equal(p.reserve,reserve);
  assert(!Raid.canReload(p));checkView(g,p);
  for(let i=0;i<27;i++)fire(g,p);
  assert(!p.equipped);assert(!Raid.canReload(p));
  fire(g,p);assert(Raid.canReload(p));
  g.input(0,{reload:true});g.step(p.reloadMax+.05);
  assert.equal(p.ammo,p.mag);assert.equal(p.reserve,reserve-1);
  assert.equal(gun.rounds,0);checkView(g,p);
});

test('class R with empty reserves consumes one box and actually loads a partial or empty magazine',()=>{
  for(const left of [0,9]){
    const {g,p}=start(profile(12,2));
    g.input(0,{swap:true});
    p.ammo=left;p.reserve=0;
    assert(Raid.canReload(p));checkView(g,p);
    g.input(0,{reload:true});g.step(.025);
    assert(p.reload>0);assert(!Raid.canReload(p));
    g.input(0,{reload:true});g.step(p.reloadMax);
    assert.equal(p.ammo,p.mag);assert.equal(p.reserve,p.mag+left);
    assert.equal(boxes(p).length,1);assert.equal(p.rounds,12);
    assert(!p.equipped);checkView(g,p);
  }
});

test('two same-model guns keep IDs, mods and rounds through transfer, selective refill, firing, extraction and redeploy',()=>{
  const a=profile(1,0,true),b=profile(9,2);
  const {g,p,q}=start(a,b);
  const empty=Raid.carried(p),loaded=Raid.carried(q);
  fire(g,p);
  assert.equal(empty.rounds,0);assert.notEqual(empty.id,loaded.id);
  assert.equal(Game.partner(g,p,true),q);
  g.input(0,{pass:true});g.input(0,{pass:true});
  assert(!Raid.carried(p));assert.equal(p.shares,1);
  assert.equal(Raid.carried(q),loaded);
  assert.equal(q.raid.bag.filter(i=>i.key==='lynx').length,2);
  take(g,q,'use',boxes(q)[0].id,{target:empty.id});
  assert.equal(empty.rounds,27);assert.equal(q.rounds,9);
  fire(g,q);assert.equal(loaded.rounds,8);assert.equal(empty.rounds,27);
  take(g,q,'equip',empty.id);fire(g,q);
  assert.equal(empty.rounds,26);assert.equal(loaded.rounds,8);
  take(g,q,'use',boxes(q)[0].id,{target:loaded.id});
  assert.equal(loaded.rounds,26);assert.equal(q.rounds,26);
  fire(g,q);assert.equal(empty.rounds,25);checkView(g,q);
  const exit=g.port.exits[0];
  p.x=exit.x+45;p.y=exit.y;
  q.x=exit.x;q.y=exit.y;
  take(g,q,'extract',String(exit.id));
  g.exitCall.progress=.99999;g.step(.025);assert.equal(g.phase,'won');
  const saved=Career.normalize(JSON.parse(JSON.stringify(b)));
  const guns=saved.raid.stash.filter(i=>i.key==='lynx');
  assert.equal(guns.length,2);assert.notEqual(guns[0].id,guns[1].id);
  assert.deepEqual(guns.map(v=>[v.rounds,v.mods]),[[26,[]],[25,['drum']]]);
  trade(saved,{action:'load',id:guns[1].id});
  trade(saved,{action:'refill',id:guns[0].id});
  assert.equal(guns[0].rounds,36);assert.equal(guns[1].rounds,25);
  const next=start(saved);
  assert.equal(next.p.rounds,25);assert.equal(Raid.stats(Raid.carried(next.p)).mag,54);
  checkView(next.g,next.p);
});

test('passing skips a full pack and preserves the receiving player’s drawn weapon',()=>{
  const {g,p,q,r}=start(profile(),profile(10,8),profile(9));
  q.x=p.x+26;r.x=p.x+55;q.y=r.y=p.y;
  const gun=Raid.carried(p),kept=Raid.carried(r);
  assert.equal(Raid.used(q.raid.bag),Raid.capacity);
  assert.equal(Game.partner(g,p,true),r);
  const view=g.snapshot();
  assert.equal(Game.partner(view,view.players[0],true).id,r.id);
  r.hp=0;g.input(0,{pass:true});assert.equal(Raid.carried(p),gun);
  r.hp=r.maxHp;g.input(0,{pass:true});
  assert.equal(Raid.carried(r),kept);assert.equal(r.rounds,9);
  assert(r.raid.bag.includes(gun)&&!p.raid.bag.includes(gun));
  assert.equal(Raid.used(q.raid.bag),Raid.capacity);
});

test('sweep prioritises valuable drops, skips oversized items, and deliberately dropped items stay manually selectable',()=>{
  const {g,p}=start(profile(31,4));
  const aid=p.raid.bag.find(i=>i.key==='aid');
  take(g,p,'drop',aid.id);
  const own=g.raidDrops[0];
  assert.equal(own.droppedBy,0);
  const ammo=ground(g,p,'ammo'),gold=ground(g,p,'gold'),chip=ground(g,p,'chip');
  ground(g,p,'saw',{rounds:12,mods:[]});
  const core=ground(g,p,'core');
  ground(g,p,'trophy1').x+=Raid.radius+5;
  const order=[gold,core,chip,ammo].map(d=>d.id);
  const s=g.snapshot();
  assert.deepEqual(Raid.quickList(s,s.players[0]).map(v=>v.id),order);
  assert.deepEqual(Raid.quickList(g,p).map(v=>v.id),order);
  take(g,p,'takeAll');take(g,p,'takeAll');
  assert.equal(Raid.used(p.raid.bag),Raid.capacity);assert(g.raidDrops.includes(own));
  assert.deepEqual(p.raid.bag.slice(-4).map(v=>v.key),['gold','core','chip','ammo']);
  take(g,p,'drop',chip.item.id);
  assert.equal(Raid.quickList(g,p).length,0);
  take(g,p,'take',own.id);
  assert(p.raid.bag.includes(aid));assert(!g.raidDrops.includes(own));
  checkView(g,p);
});

test('exchange is atomic at capacity; stale, forged, distant or through-wall commands leave both sides intact',()=>{
  const {g,p,q}=start(profile(19,8,true),profile());
  const gun=Raid.carried(p);
  const d=ground(g,p,'lynx',{rounds:3,mods:['scope']});
  const out=gun.id;
  const before=structuredClone(p.raid.bag);
  for(const id of [null,'forged',q.raid.gun,boxes(p)[0].id,[out]])take(g,p,'exchange',d.id,{out:id});
  p.x+=Raid.radius+1;
  take(g,p,'exchange',d.id,{out});
  const room=T.rooms[0];
  p.x=d.x=room.x;
  for(let i=0;i<250;i++){
    p.y=room.y-i;d.y=p.y-45;
    if(T.walkable(p.x,p.y,4)&&T.walkable(d.x,d.y,4)&&!T.clear(p,d))break;
  }
  assert(!T.clear(p,d));
  take(g,p,'exchange',d.id,{out});
  assert.deepEqual(p.raid.bag,before);assert.equal(g.raidDrops[0],d);
  p.y=d.y;
  g.input(0,{swap:true});
  take(g,p,'exchange',d.id,{out});
  const next=g.raidDrops[0];
  assert.notEqual(next.id,d.id);
  assert.equal(next.item,gun);assert.equal(next.x,d.x);assert.equal(next.y,d.y);
  assert.equal(next.item.rounds,19);assert.deepEqual(next.item.mods,['drum']);
  assert.equal(Raid.carried(p),d.item);assert.equal(p.rounds,3);
  assert(!p.equipped);checkView(g,p);
  q.x=p.x;q.y=p.y;
  take(g,q,'take',d.id);
  take(g,q,'exchange',d.id,{out:q.raid.gun});
  take(g,p,'exchange',d.id,{out:d.item.id});
  assert.equal(g.raidDrops[0],next);
  take(g,q,'takeAll');
  assert.equal(g.raidDrops.length,0);assert(q.raid.bag.includes(gun));
  const all=g.players.flatMap(v=>v.raid.bag.map(i=>i.id));
  assert.equal(new Set(all).size,all.length);
});
