'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Game=require('../public/game.js');
const Raid=require('../public/raid.js');
const Career=require('../public/career.js');
const T=require('../public/terrain.js');

const move=(p,b,dx=0)=>{p.x=b.x+dx;p.y=b.y};
const find=(profile,key)=>profile.raid.stash.find(i=>i.key===key);
const trade=(p,cmd)=>assert.deepEqual(Raid.trade(p,cmd).ok,true,JSON.stringify(cmd));
function outfit(p,...mods){
  const id=p.raid.load[0].id;
  for(const key of mods){
    if(!find(p,key))trade(p,{action:'buy',key});
    trade(p,{action:'fit',id,mod:find(p,key).id});
  }
}
function squad(profiles=[Career.fresh()],commit){
  let seed=417;
  const g=new Game(()=>(seed=seed*16807%2147483647)/2147483647,'raid');
  g.sortie=1;
  for(const [id,p] of profiles.entries()){
    g.add(id,'玩家'+id,'assault');
    assert(Career.bind(g,id,p,commit));
  }
  assert(g.start());
  g.zombies=[];g.incidentIn=g.spawnDelay=g.nextFlank=999;
  return g;
}
function finish(g){
  g.plan=[g.plan[0],{kind:'extract'}];
  g.loot.find(b=>b.room===g.station.room).opened=true;
  g.step(.025);
  move(g.players[0],g.station);
  g.station.progress=.99999;
  g.step(.025);
  assert.equal(g.phase,'won');
}
function shot(mod){
  const profile=Career.fresh();
  trade(profile,{action:'first',key:'carry'});
  if(mod)outfit(profile,mod);
  const g=squad([profile]),p=g.players[0];
  const enemy={id:314,x:p.x+55,y:p.y,type:'normal',r:10,hp:99,maxHp:99};
  g.zombies.push(enemy);
  p.cooldown=0;
  g._shoot(p,g._lock(p));
  return {p,g,noise:p.noise,damage:99-enemy.hp,interval:p.cooldown,range:g._lock(p).range};
}

test('old profiles receive a single starter load and malformed storage cannot exceed the raid limits',()=>{
  const profile=Career.normalize({xp:112});
  assert.equal(profile.xp,112);
  assert.deepEqual(profile.raid,Raid.fresh());
  const empty=Raid.normalize({load:[],stash:[],cash:0});
  assert.equal(empty.cash,0);
  assert.equal(empty.load.length,0);
  const raw={cash:Infinity,cleared:[2,2,'2',-1,4,5],load:[
    {id:'w2',key:'lynx',rounds:1000,mods:['brake','suppressor','drum','aid','reflex','__proto__']},
    {id:'w3',key:'nova',rounds:6,mods:[]},{id:'w1',key:'trophy4'},
    {id:'w2',key:'frag'},{id:'w9',key:'__proto__'},{id:'w12',key:'drum'}]};
  const p=Raid.normalize(raw);
  assert.equal(p.cash,0);assert.deepEqual(p.cleared,[2,4]);
  assert.equal(p.load.length,1);assert.equal(p.load[0].rounds,54);
  assert.deepEqual(p.load[0].mods,['brake','drum','reflex']);
  assert.deepEqual(p.stash.map(i=>i.key),['nova','trophy4','drum']);
  assert.deepEqual(Raid.normalize(p),p);
});

test('merchant enforces price, inventory and capacity on every command including duplicate taps',()=>{
  const p=Career.fresh(),a=p.raid;
  const before=structuredClone(a);
  for(const cmd of [{action:'sell',id:'fake'},{action:'buy',key:'rail',price:1},
    {action:'buy',key:'trophy2'},{action:'buy',key:['nova']},{action:'buy',key:'__proto__'},
    {action:'load',id:'w4'},{action:'fit',id:'w3',mod:'w4'},{action:'fit',id:'w1',mod:'w5'},
    {action:'strip',id:'w1',slot:'optic'},null,'load'])assert(!Raid.trade(p,cmd).ok);
  assert.deepEqual(a,before);
  trade(p,{action:'buy',key:'nova',price:0});
  const gun=find(p,'nova');
  assert.equal(a.cash,650-Raid.items.nova.buy);
  assert(!Raid.trade(p,{action:'load',id:gun.id}).ok);
  trade(p,{action:'unload',id:'w1'});
  trade(p,{action:'load',id:gun.id});
  a.cash=5000;
  while(Raid.used(a.load)<Raid.capacity){
    trade(p,{action:'buy',key:'aid'});
    trade(p,{action:'load',id:find(p,'aid').id});
  }
  assert(!Raid.trade(p,{action:'load',id:'w5'}).ok);
  const cash=a.cash;
  trade(p,{action:'sell',id:gun.id});
  assert.equal(a.cash,cash+Raid.value(gun));
  assert(!Raid.trade(p,{action:'sell',id:gun.id}).ok);
});

test('six attachment choices affect actual aim, damage, firing delay, noise or magazine capacity',()=>{
  const base=shot(),scope=shot('scope'),reflex=shot('reflex'),brake=shot('brake'),
    silent=shot('suppressor'),drum=shot('drum'),quick=shot('quick');
  assert.equal(scope.range,Math.round(335*1.25)*1.04);
  assert(reflex.range>base.range&&reflex.interval<base.interval);
  assert(brake.damage===base.damage+1&&brake.interval>base.interval);
  assert.equal(silent.g.events.find(e=>e.type==='shot').noise,.3);
  assert(Math.abs(silent.noise/base.noise-.3)<1e-9);
  assert(silent.range<base.range);
  assert.equal(drum.g.snapshot().players[0].mag,54);
  assert.equal(drum.p.rounds,35);
  assert(quick.interval<reflex.interval);
});

test('mod swaps return the part, refill consumes cash and stripping a drum cannot duplicate ammo',()=>{
  const p=Career.fresh(),a=p.raid;
  a.cash=2000;
  outfit(p,'reflex','brake','drum');
  assert.equal(a.load[0].rounds,36);
  const cost=Raid.refill(a.load[0]),cash=a.cash;
  assert(cost>0);trade(p,{action:'refill',id:'w1'});
  assert.equal(a.cash,cash-cost);assert.equal(a.load[0].rounds,54);
  outfit(p,'scope','quick');
  assert.equal(a.load[0].rounds,36);
  assert(find(p,'reflex')&&find(p,'drum'));
  trade(p,{action:'strip',id:'w1',slot:'barrel'});
  assert(find(p,'brake'));
  outfit(p,'drum');
  assert.equal(a.load[0].rounds,36);
  assert.equal(Raid.refill(a.load[0]),cost);
});

test('the warehouse is debited before the first shot and a write failure never deploys the same items',()=>{
  for(const fail of [()=>false,()=>{throw Error('disk full')}]){
    const p=Career.fresh(),before=structuredClone(p.raid);
    const g=squad([p],(profile,a)=>{
      assert.equal(a.raid,'deploy');assert(!profile.raid.load.length);
      return fail();
    });
    assert(!g.players[0].special&&!g.players[0].raid.bag.length);
    assert.deepEqual(p.raid,before);
    assert(!Raid.canJoin(g,p));
  }
  const p=Career.fresh();
  let calls=0;
  const g=squad([p],()=>{calls++});
  assert(!p.raid.load.length);assert.equal(calls,1);
  assert(Career.bind(g,0,p,()=>{calls++}));
  assert.equal(calls,1);
  g.setConnected(0,false);g.setConnected(0,true);
  assert.equal(g.players[0].raid.bag.length,2);
  assert(!JSON.stringify(g.snapshot()).includes('"stash"'));
});

test('simultaneous warehouse searches yield one loose gun and a physical selection of loot',()=>{
  const g=squad([Career.fresh(),Career.fresh()]);
  const [p,q]=g.players,box=g.loot.find(b=>b.room===g.station.room);
  const key=box.weapon;box.alarm=true;
  move(p,box,-18);move(q,box,18);
  g.input(0,{search:true});g.input(1,{search:true});
  g.step(1.08);
  const found=Raid.nearby(g,p);
  assert.equal(found.length,4);
  assert.equal(found.filter(d=>d.item.key===key).length,1);
  assert.equal(p.searches+q.searches,1);
  assert.equal(p.special,'lynx');
  const gun=found.find(d=>d.item.key===key);
  const snap=g.snapshot();
  snap.raidDrops.find(d=>d.id===gun.id).item.mods.length=0;
  assert.equal(gun.item.mods.length,1);
  for(const player of [p,q])g.input(player.id,{raid:{action:'take',id:gun.id}});
  assert(!g.raidDrops.includes(gun));assert.equal(p.raid.bag.length+q.raid.bag.length,5);
  g.input(0,{raid:{action:'equip',id:gun.item.id}});
  assert.equal(p.special,key);
  g.input(0,{raid:{action:'drop',id:gun.item.id}});
  assert(!p.equipped);assert.equal(p.special,'lynx');
  assert(g.raidDrops.some(d=>d.item.id===gun.item.id));
});

test('the same 12 slots limit field pickup, reject remote, behind-wall and forged requests',()=>{
  const a=Career.fresh();
  a.raid.cash=5000;
  for(let i=0;i<8;i++){
    trade(a,{action:'buy',key:'aid'});trade(a,{action:'load',id:find(a,'aid').id});
  }
  const g=squad([a]),p=g.players[0];
  const d={x:p.x,y:p.y,id:'d99',item:{id:'r99',key:'core'}};
  g.raidDrops.push(d);
  const take=()=>g.input(0,{raid:{action:'take',id:d.id,price:1234,key:'trophy1'}});
  take();assert(g.raidDrops.includes(d));
  const aid=p.raid.bag.find(v=>v.key==='aid');
  g.input(0,{raid:{action:'drop',id:aid.id}});
  p.x=d.x+Raid.radius+20;take();assert(g.raidDrops.includes(d));
  const b=T.rooms[0];
  p.x=d.x=b.x;
  p.y=b.y-25;d.y=b.y+25;
  // Search a segment straddling the north wall rather than depending on
  // the artist's dimensions of this particular warehouse.
  for(let i=0;i<250;i++){
    p.y=b.y-i;d.y=p.y-45;
    if(T.walkable(p.x,p.y,4)&&T.walkable(d.x,d.y,4)&&!T.clear(p,d))break;
  }
  assert(!T.clear(p,d));take();assert(g.raidDrops.includes(d));
  move(p,d);take();assert(!g.raidDrops.includes(d));
  assert.equal(p.raid.bag.at(-1).key,'core');
});

test('a spent gun remains in the bag, can be refilled, passed to a teammate and extracted with its modifications',()=>{
  const a=Career.fresh(),b=Career.fresh();
  outfit(a,'reflex');a.raid.load[0].rounds=1;
  trade(a,{action:'first',key:'carry'});
  trade(a,{action:'load',id:'w5'});
  trade(b,{action:'unload',id:'w1'});
  const g=squad([a,b]),[p,q]=g.players;
  move(q,p,45);
  g._shoot(p,{target:null,manual:true,range:250});
  assert.equal(p.special,null);assert.equal(Raid.carried(p).rounds,0);
  const ammo=p.raid.bag.find(v=>v.key==='ammo');
  g.input(0,{raid:{action:'use',id:ammo.id,target:p.raid.gun}});
  assert.equal(p.rounds,18);assert.equal(p.special,'lynx');
  assert(!p.equipped);
  g.input(0,{pass:true});g.step(.025);
  assert(!p.special);assert.equal(q.special,'lynx');assert.equal(q.rounds,18);
  assert(!q.equipped);
  assert.deepEqual(Raid.carried(q).mods,['reflex']);
  move(q,T.zones[0],44);
  finish(g);
  const received=b.raid.stash.filter(v=>v.key==='lynx');
  assert.equal(received.length,2);
  assert(received.some(v=>v.rounds===18&&v.mods.includes('reflex')));
  assert(!find(a,'lynx'));
});

test('wounded squadmates can be rescued, while bleedout drops gear and is irreversible for this sortie',()=>{
  const g=squad([Career.fresh(),Career.fresh()]),[p,q]=g.players;
  move(q,p,45);
  p.inv=0;g.hurt(p,900,'test');
  assert.equal(p.raid.bleed,20);
  g.step(2.1);assert(p.hp&&p.raid.status==='live');assert(!p.raid.bleed);
  p.inv=0;g.hurt(p,900,'test');move(q,p,200);
  g.step(19.9);assert.equal(p.raid.status,'live');g.step(.2);
  assert.equal(p.raid.status,'dead');assert.equal(g.raidDrops.length,2);
  move(q,p,40);q.role='medic';g._cast(q);
  assert.equal(p.hp,0);
  g._revive(p,null);assert.equal(p.hp,0);assert.equal(p.raid.bag.length,0);
});

test('only living passengers at extraction retain their raid bag and progress',()=>{
  const profiles=Array.from({length:4},()=>Career.fresh());
  const g=squad(profiles),[,far,injured,offline]=g.players;
  move(far,T.zones[0],280);
  injured.inv=0;g.hurt(injured,800,'test');
  g.setConnected(offline.id,false);
  finish(g);
  assert.deepEqual(g.players.map(p=>p.raid.status),['safe','lost','lost','lost']);
  assert.equal(injured.hp,0);
  for(let i=0;i<4;i++){
    const p=profiles[i];
    assert.equal(p.wins,i===0?1:0);assert.equal(p.cleared,0);
    assert.deepEqual(p.raid.cleared,i===0?[1]:[]);
    assert.equal(p.raid.stash.filter(v=>v.key==='lynx').length,i===0?1:0);
  }
  const saved=structuredClone(profiles);
  Career.settle(g);assert.deepEqual(saved,profiles);
});

test('each raid boss leaves a distinct sell-only trophy and auxiliary vessels give no loot',()=>{
  for(let lord=1;lord<=4;lord++){
    const profile=Career.fresh(),g=squad([profile]),p=g.players[0];
    g.sortie=lord;
    Raid.kill(g,{x:p.x,y:p.y,vessel:'A',type:'tank'},p);
    assert.equal(g.raidDrops.length,0);
    Raid.kill(g,{x:p.x,y:p.y,lord},p);
    const key='trophy'+lord,d=g.raidDrops.find(v=>v.item.key===key);
    assert(d);assert.equal(Raid.items[key].tier,4);
    g.input(0,{raid:{action:'take',id:d.id}});
    finish(g);
    assert.deepEqual(profile.raid.cleared,[lord]);
    const trophy=find(profile,key);assert(trophy);
    assert(!Raid.trade(profile,{action:'load',id:trophy.id}).ok);
    assert(!Raid.trade(profile,{action:'buy',key}).ok);
    const money=profile.raid.cash;
    trade(profile,{action:'sell',id:trophy.id});
    assert.equal(profile.raid.cash,money+Raid.items[key].sell);
  }
});

test('chapter 2 armory rewards a live southern guard, or a solo switch run, but allows loud entry',()=>{
  for(const variant of ['guard','forced','solo','expired']){
    const multiplayer=variant==='guard'||variant==='forced';
    const g=squad(multiplayer?[Career.fresh(),Career.fresh()]:[Career.fresh()]);
    const [p,q]=g.players;
    g.wave=1;g.route='arsenal';g._beginWave();
    const vault=g.plan.find(leg=>leg.vault);
    assert(vault);
    g.plan=[g.plan[0],vault,{kind:'radio'}];
    g.zombies=[];g.incidentIn=g.spawnDelay=g.nextFlank=999;
    g.loot.find(b=>b.room===g.station.room).opened=true;
    g.step(.025);
    const s=g.station;
    assert(s.vault);assert(T.walkable(s.aux.x,s.aux.y,19));
    const box=g.loot.find(b=>b.room===s.room);
    assert(box.alarm);
    if(multiplayer)move(q,variant==='guard'?s.aux:s,20);
    else{move(p,s.aux);g.step(.05);assert(s.cutUntil>g.t)}
    if(variant==='expired'){move(p,box);g.step(11)}
    move(p,box);g.input(p.id,{search:true});g.step(1.12);
    const quiet=variant==='guard'||variant==='solo';
    assert.equal(s.disarmed,quiet,variant);
    assert.equal(g.alarmed.has(s.room),!quiet);
    assert.equal(g.raidDrops.length,quiet?5:4);
    assert.equal(g.station.kind,'radio');
    assert(g.reports.some(r=>r.name==='封存军械库'&&r.result.includes(quiet?'断电成功':'警报响了')));
  }
});
