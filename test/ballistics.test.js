'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { setTimeout: delay } = require('node:timers/promises');
const { WebSocket } = require('../vendor/ws');
const { host } = require('../server.js');
const Game = require('../public/game.js');
const T = require('../public/terrain.js');

function range(role='assault',mode='classic'){
  const g=new Game(()=>.25,mode);
  g.add('shooter','甲',role);
  g.start();
  g.zombies=[];
  g.nextFlank=g.incidentIn=g.spawnDelay=1e4;
  const p=g.players[0];
  Object.assign(p,{x:2000,y:1275,inv:0});
  return {g,p};
}
function enemy(g,x=100,y=0,hp=2,type='normal'){
  const p=g.players[0];
  const z={id:++g.serial,x:p.x+x,y:p.y+y,a:Math.PI,type,hp,maxHp:hp,
    speed:0,r:({fast:13,tank:24,spitter:18,boss:39})[type]||16,attack:0,variant:null};
  g.zombies.push(z);
  return z;
}
function fire(g,zone,extra={}){
  g.input(g.players[0].id,{assist:true,fire:true,zone,...extra});
  g.step(.02);
  g.input(g.players[0].id,{});
}
const impact=(g,z)=>g.events.find(e=>['hit','kill','deflect'].includes(e.type)&&e.target===z.id);
const near=(actual,expected,eps=.001)=>assert.ok(Math.abs(actual-expected)<eps,actual+' / '+expected);

test('aim alone never fires, headshots trade cadence for lethal damage and invalid zones cannot inflate hits',()=>{
  const {g,p}=range();
  const z=enemy(g,120,0,3);
  g.input(p.id,{assist:true,zone:'head'});
  g.step(.3);
  assert.equal(p.aimTarget,z.id);
  assert.equal(g.snapshot().players[0].zone,'head');
  assert.equal(p.ammo,p.mag);
  assert.equal(z.hp,3);
  fire(g,'head');
  const e=impact(g,z);
  assert.equal(e.zone,'head');
  assert.equal(e.h,Game.impactHeight(z,'head'));
  assert.equal(e.type,'kill');
  assert.equal(p.kills,1);
  assert.equal(p.ammo,p.mag-1);
  near(p.cooldown,Game.ROLES.assault.interval*1.5);
  for(const bad of [undefined,null,['head'],{},'constructor','HEAD']){
    const {g,p}=range(),q=enemy(g);
    fire(g,bad,{damage:99,force:100,blast:480});
    assert.equal(q.hp,1);
    assert.equal(impact(g,q).zone,'body');
    near(p.cooldown,Game.ROLES.assault.interval);
  }
});

test('a clicked ID cannot override range, line of sight or the nearer body in a lane',()=>{
  const {g}=range();
  const close=enemy(g,105),far=enemy(g,220);
  fire(g,'head',{zoneTarget:far.id,ax:1,assist:false});
  assert.equal(close.hp,1);
  assert.equal(far.hp,2);
  assert.equal(impact(g,close).zone,'body');

  const a=range();
  const off=enemy(a.g,180,19);
  fire(a.g,'head',{zoneTarget:off.id,ax:1,assist:false});
  assert.equal(off.hp,2);
  assert.equal(a.g.events.find(e=>e.type==='shot').target,null);

  const b=range('guard');
  b.p.x=T.rooms[0].x;b.p.y=T.rooms[0].y;
  const wall=enemy(b.g,-145,0);
  assert.equal(T.clear(b.p,wall),false);
  fire(b.g,'head',{zoneTarget:wall.id,ax:-1,assist:false});
  assert.equal(wall.hp,2);
  assert.equal(wall.air,undefined);
});

test('a burst aimed at legs interrupts a mutation, drops a wounded target, then sweeps standing enemies',()=>{
  const {g,p}=range('assault','survival');
  const z=enemy(g,96,0,1,'fast'),other=enemy(g,165);
  Object.assign(z,{variant:'lunge',wind:{ttl:.4,x:p.x,y:p.y},flank:1.15});
  fire(g,'legs');
  assert.equal(impact(g,z).cripple,true);
  assert.equal(impact(g,z).amount,0);
  assert.equal(z.hp,1);
  assert.equal(z.wind,null);
  assert.ok(g.events.some(e=>e.type==='interrupt'&&e.target===z.id));
  assert.ok(z.kneel>.65);
  assert.equal(g.snapshot().zombies[0].kneel,.7);
  g.step(.13);
  fire(g,'legs');
  assert.ok(other.kneel>0);
  assert.equal(g.kills,0);
  g.step(.58);
  assert.equal(g.snapshot().zombies[0].crawl,true);
  assert.ok(!z.kneel&&other.kneel>0);
  assert.equal(z.flank,0);
  fire(g,'head');
  assert.equal(impact(g,z).h,Game.impactHeight(z,'head'));
  assert.equal(impact(g,z).type,'kill');
});

test('crawlers stay dangerous at close range but lose speed, reach and ranged attacks',()=>{
  const {g,p}=range(),z=enemy(g,90,0,4,'spitter');
  z.speed=100;
  fire(g,'legs');
  g.step(.7);
  assert.equal(z.x,p.x+90);
  assert.equal(z.crawl,true);
  g.step(.2);
  near(z.x,p.x+84);
  assert.equal(g.hazards.length,0);
  assert.ok(Game.impactHeight(z,'head')<Game.impactHeight({...z,crawl:false},'body'));
  z.x=p.x+34;
  g.step(.02);
  assert.equal(p.hp,p.maxHp);
  z.x=p.x+29;
  g.step(.02);
  assert.equal(p.hp,p.maxHp-4);
  assert.equal(g.hazards.length,0);
});

test('two light hits or one heavy round break tank posture; boss armour remains authoritative',()=>{
  const {g}=range(),tank=enemy(g,100,0,8,'tank');
  fire(g,'legs');
  assert.equal(g.snapshot().zombies[0].legHit,true);
  assert.ok(!tank.kneel);
  g.step(.14);
  fire(g,'legs');
  assert.ok(tank.kneel>0);
  const b=range('engineer'),heavy=enemy(b.g,80,0,8,'tank');
  fire(b.g,'legs');
  assert.ok(heavy.kneel>0);

  const c=range('guard'),lord=enemy(c.g,72,0,120,'boss');
  c.g.station={kind:'hunt',lord:{id:1}};
  Object.assign(lord,{lord:1,weak:false,surfaced:true});
  const shoot=zone=>{
    c.g.events=[];
    c.g.input(c.p.id,{zone});
    c.g._shoot(c.p,{target:lord,manual:true,range:200});
    assert.ok(!lord.air&&!lord.crawl&&!lord.kneel);
    return impact(c.g,lord);
  };
  assert.equal(shoot('head').type,'deflect');
  assert.equal(lord.hp,120);
  lord.weak=true;
  assert.equal(shoot('head').weak,true);
  assert.equal(lord.hp,115);
  assert.equal(shoot('legs').cripple,undefined);
});

test('secondary pierces and pellets, turret fire and fragmentation cannot copy a primary headshot',()=>{
  for(const role of ['engineer','guard']){
    const {g}=range(role),front=enemy(g,74,0,12),back=enemy(g,112,0,12);
    fire(g,'head');
    const shot=g.events.find(e=>e.type==='shot');
    assert.equal(shot.zone,'head');
    assert.equal(shot.endId,role==='engineer'?back.id:front.id);
    assert.equal(impact(g,front).amount,6);
    assert.equal(impact(g,back).amount,3);
    assert.equal(impact(g,back).zone,'body');
  }
  const {g,p}=range('engineer'),z=enemy(g);
  g.input(p.id,{zone:'head',skill:true});
  g.step(.02);
  assert.equal(impact(g,z).zone,'body');
  assert.equal(z.hp,1);
  const b=range('guard'),other=enemy(b.g,96,0,20);
  Object.assign(b.p,{equipped:true,special:'frag',rounds:5});
  fire(b.g,'head');
  assert.equal(impact(b.g,other).zone,'body');
  assert.equal(other.hp,14);
  assert.ok(!other.air);
});

test('guard and Nova launch heavy bodies on a bounded arc, with one impulse per landing',()=>{
  for(const gun of ['guard','nova']){
    const {g,p}=range(gun==='guard'?'guard':'medic');
    if(gun==='nova')Object.assign(p,{special:'nova',equipped:true,rounds:3});
    const z=enemy(g,66,0,18),start=z.x;
    fire(g,'body');
    const e=impact(g,z),s=g.snapshot().zombies[0];
    assert.ok(e.blast>85&&s.air>0&&s.air<s.airMax&&s.lift>0);
    assert.equal(s.pushDir,0);
    assert.ok(z.x>start&&z.x<start+e.blast);
    g.step(.16);
    assert.ok(z.lift>20);
    assert.ok(Game.impactHeight(z)>e.h+20);
    g.step(.5);
    near(z.x,start+e.blast);
    assert.equal(z.air,0);assert.equal(z.lift,0);
    assert.equal(g.snapshot().zombies[0].air,undefined);
  }
  const {g}=range('guard'),far=enemy(g,165,0,8);
  fire(g,'body');
  assert.ok(!far.air);
  assert.equal(impact(g,far).blast,undefined);
});

test('a swept blast clips dead and live bodies to warehouse walls, map corners and player barricades',()=>{
  for(const hp of [2,9]){
    const {g,p}=range('guard');
    p.x=T.rooms[0].x;p.y=T.rooms[0].y+62;
    const z=enemy(g,0,-82,hp),initial={...z};
    fire(g,'body');
    const e=impact(g,z);
    const end={x:initial.x+Math.cos(e.dir)*e.blast,y:initial.y+Math.sin(e.dir)*e.blast};
    assert.ok(e.blast>0&&e.blast<30);
    assert.ok(T.walkable(end.x,end.y,z.r));
    assert.ok(T.clear(initial,end,z.r));
    if(hp>2){
      g.step(.65);
      near(z.y,end.y);
    }else assert.equal(e.type,'kill');
  }
  const corner=range('guard');
  Object.assign(corner.p,{x:102,y:97});
  const edge=enemy(corner.g,-70,-70,8);
  fire(corner.g,'body');
  corner.g.step(.55);
  assert.ok(edge.x>=edge.r&&edge.y>=edge.r);
  const {g,p}=range('guard');
  const z=enemy(g,74,0,12);
  const wall={type:'wall',x:z.x+68,y:z.y,hp:150};
  g.camp={phase:'night',core:wall,buildings:[wall]};
  g._shoot(p,{target:z,manual:false,range:240});
  assert.ok(impact(g,z).blast>0&&impact(g,z).blast<21);
  g.step(.1);
  assert.ok(z.x<=wall.x-32-z.r);
  assert.equal(wall.hp,150);
});

// Use two real clients and private, disposable profiles. No game.input shortcut
// here: both zone and the selected target must survive the room's whitelist.
test('two LAN squads see one leg collapse clock, a crawling follow-up and no PvP headshot bonus', async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'outbreak-body-hit-'));
  const {server,room,local}=await host({port:0,archiveDir:dir});
  t.after(async()=>{
    for(const ws of room.clients)ws.terminate();
    await new Promise(ok=>server.close(ok));
    fs.rmSync(dir,{recursive:true,force:true});
  });
  async function join(create){
    const socket=new WebSocket(local.replace('http:','ws:')+'/ws',{origin:local});
    const inbox=[];
    socket.on('message',raw=>inbox.push(JSON.parse(raw)));
    const send=(type,fields={})=>socket.send(JSON.stringify({type,mission:14,mapWidth:T.W,...fields}));
    async function read(type,check=()=>true){
      const until=Date.now()+5000;
      while(Date.now()<until){
        while(inbox.length){
          const m=inbox.shift();
          if(m.type==='error')assert.fail(m.message);
          if(m.type===type&&check(m))return m;
        }
        await delay(10);
      }
      assert.fail('no matching '+type);
    }
    await read('lobby');
    send('career');await read('career');
    send('career',{action:'trade',cmd:{action:'first',key:'carry'}});
    assert.equal((await read('career')).profile.raid.first,'carry');
    send('join',{mode:'raid',sortie:1,create,wait:false});
    const {id}=await read('joined');
    const g=[...room.clients].find(ws=>ws.seat?.id===id).seat.team.game;
    return {g,p:g.players[0],input:msg=>send('input',msg),
      state:async check=>(await read('state',m=>check(m.state))).state};
  }
  const a=await join(false),b=await join(true);
  assert.notEqual(a.g,b.g);
  assert.equal(a.g.zombies,b.g.zombies);
  a.g.zombies.length=0;
  a.g.patrolAt=b.g.patrolAt=1e4;
  // Place observers on a clear street, out of the boss trigger. Neither rival
  // is targetable until we deliberately open the final player-vs-player test.
  Object.assign(a.p,{x:750,y:1275,inv:60});
  Object.assign(b.p,{x:763,y:1190,inv:60});
  const z=enemy(a.g,128,0,2);
  const legs={assist:true,zone:'legs',zoneTarget:z.id};
  a.input(legs);
  const idle=await a.state(s=>s.players[0].zone==='legs'&&s.players[0].aimTarget===z.id);
  assert.equal(idle.players[0].rounds,36);
  a.input({...legs,fire:true});
  const drops=s=>s.events.some(e=>e.target===z.id&&e.cripple);
  const [x,y]=await Promise.all([a.state(drops),b.state(drops)]);
  a.input({});
  for(const s of [x,y]){
    const hit=s.events.find(e=>e.cripple);
    assert.equal(hit.zone,'legs');
    assert.equal(hit.h,10);
    assert.equal(!!hit.remote,s===y);
    assert.equal(s.zombies[0].hp,1);
    assert.ok(s.zombies[0].kneel>0);
  }
  near(x.zombies[0].kneel,y.zombies[0].kneel,.05);
  const [standing,peer]=await Promise.all([a,b].map(c=>c.state(s=>s.zombies.some(q=>q.id===z.id&&q.crawl))));
  near(standing.t-x.t,x.zombies[0].kneel,.05);
  assert.equal(peer.zombies[0].crawl,true);
  assert.equal(standing.players[0].rounds,35);
  b.input({...legs,zone:'head'});
  await b.state(s=>s.t>peer.t+.35&&s.players[0].aimTarget===z.id);
  b.input({...legs,zone:'head',fire:true});
  const done=s=>s.events.some(e=>e.target===z.id&&e.type==='kill');
  const [witness,kill]=await Promise.all([a.state(done),b.state(done)]);
  b.input({});
  const e=witness.events.find(q=>q.type==='kill');
  assert.ok(e.remote);
  assert.equal(e.zone,'head');
  assert.equal(e.h,14);
  assert.equal(witness.kills,0);
  assert.equal(kill.kills,1);
  a.p.inv=0;
  const hp=a.p.hp;
  b.input({fire:true,assist:true,zone:'head'});
  const duel=await b.state(s=>s.events.some(v=>v.type==='hit'&&v.target===a.p.id));
  b.input({});
  const hit=duel.events.find(v=>v.type==='hit'&&v.target===a.p.id);
  assert.equal(hit.zone,'body');
  assert.equal(hit.amount,Math.round(4+2*3+.119*25));
  assert.equal(hp-duel.rivals[0].hp,hit.amount);
});
