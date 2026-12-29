'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('../public/game.js');
const Encounters = require('../public/encounters.js');
const F = require('../public/fortress.js');
const Abilities = require('../public/abilities.js');
const home = { x:1984, y:1280 };

function start(mode='endless', size=1) {
  let seed=177;
  const g=new Game(()=>(seed=seed*16807%2147483647)/2147483647,mode);
  for(let i=0;i<size;i++)g.add(i,'P'+i,'assault');
  g.start();
  command(g,'core');
  return g;
}

function command(g,op,cell=home) {
  g.input(0,{build:{op,x:cell.x,y:cell.y}});
  g.step(.25);
}

function enemy(g,dx,variant=null) {
  const z={id:++g.serial,type:'normal',r:16,a:0,raider:true,speed:0,variant,
    x:home.x+dx,y:home.y,hp:20,maxHp:20};
  g.zombies.push(z);
  return z;
}

function quietNight(g) {
  g.camp.left=.01;
  g.step(.02);
  g.zombies=[];
  g.camp.nextRaid=g.spawnDelay=g.incidentIn=999;
}

test('endless crosses 100 dawns with bounded raids and meaningful late shipment votes',()=>{
  const g=start();
  const late=[6,10,30,100], seen=new Set();
  // Shorten the quiet stretches, keeping real raid, boss, dawn and vote logic.
  for(let night=1;night<=100;night++){
    const c=g.camp;
    assert.equal(g.wave,night);
    assert.equal(c.phase,'day');
    assert.equal(c.bossNight,night%5===0);
    assert.equal(c.overtime,false);
    assert.ok(c.caches.length>=8&&c.caches.length<=17);
    assert.ok(c.fronts.length>0&&c.fronts.length<=4);
    assert.equal(g.snapshot().waves,0);
    c.left=.01;
    g.step(.02);
    assert.equal(c.phase,'night');
    assert.ok(c.duration>=45&&c.duration<=70);
    assert.ok(c.nextRaid>=1.9&&c.nextRaid<6);
    assert.ok(g.zombies.length>0&&g.zombies.length<=64);
    if(late.includes(night)){
      seen.add(night);
      assert.ok(g.zombies.every(z=>Number.isFinite(z.speed)&&z.speed>0&&z.speed<300));
      assert.match(g.snapshot().chapter,new RegExp(String(night)));
      assert.equal(g.add(1,'joined','medic'),true);
      g.step(.02);
      assert.equal(g.crew,2);
      g.remove(1);
      g.step(.02);
      assert.equal(g.crew,1);
    }
    if(c.bossNight){
      c.left=32;
      g.step(.02);
      const boss=g.zombies.find(z=>z.type==='boss');
      assert.ok(boss&&boss.hp<=200);
      c.left=.01;
      g.step(.02);
      assert.ok(c.overtime&&c.left===35);
      g._damage(boss,g.players[0],1000);
    }
    c.left=.01;
    g.step(.02);
    assert.equal(g.phase,'break');
    assert.equal(g.stations,2*night);
    assert.ok(g.events.some(e=>e.type==='dawn'));
    assert.ok(!g.events.some(e=>e.type==='evac'));
    const s=g.snapshot();
    assert.equal(new Set(s.choices).size,3);
    assert.equal(new Set(Object.values(s.routes).map(r=>r.name)).size,3);
    assert.ok(s.choices.every(id=>Game.UPGRADES[id]));
    const permanent=s.choices.find(id=>!Object.hasOwn(F.rewards,id));
    const vote=permanent||['grid','arsenal','rescue'][night%3];
    const before=c.materials,p=g.players[0];
    if(!permanent){p.hp=25;p.reserve=0;c.core.hp=100}
    g.input(0,{vote});
    assert.equal(g.phase,'playing');
    assert.equal(g.upgrades.length,Math.min(8,night));
    if(vote==='grid')assert.equal(c.materials,Math.min(c.capacity,before+6));
    if(vote==='arsenal')assert.equal(p.reserve,2*p.mag);
    if(vote==='rescue')assert.equal(p.hp,70);
  }
  assert.deepEqual([...seen],late);
  assert.equal(g.wave,101);
  assert.equal(g.camp.evolution,5);
});

test('five-night siege still extracts and rejects endless research and core upgrades',()=>{
  const g=start('siege');
  assert.equal(g.snapshot().waves,5);
  for(const op of ['research:tools','upgrade','specA'])assert.ok(!F.check(g,g.players[0],{op,...home}).ok);
  g.wave=5;
  Encounters.begin(g);
  quietNight(g);
  g.camp.left=32;
  g.step(.02);
  const boss=g.zombies.find(z=>z.type==='boss');
  g._damage(boss,g.players[0],boss.hp);
  g.camp.left=.01;
  g.step(.02);
  assert.equal(g.phase,'won');
  assert.ok(g.events.some(e=>e.type==='evac'));
});

test('endless research is atomic, shared, persistent and detached from snapshots',()=>{
  const g=start('endless',2),c=g.camp;
  assert.equal(c.data,2);
  assert.ok(!F.valid({op:'research:__proto__',...home}));
  assert.ok(!F.check(g,g.players[0],{op:'research:foundry',...home}).ok);
  const before=c.materials;
  for(const id of [0,1])g.input(id,{build:{op:'research:salvage',...home}});
  g.step(.25);
  assert.deepEqual(c.tech,['salvage']);
  assert.equal(c.data,0);
  assert.equal(c.materials,before);
  assert.ok(g.events.some(e=>e.type==='research'&&e.kind==='salvage'));
  assert.ok(g.events.some(e=>e.type==='buildError'));
  for(let i=0;i<3;i++)F.salvage(g,g.players[0],{...home,alarm:true});
  assert.equal(c.data,2);
  assert.equal(c.materials,before+12);
  const snap=g.snapshot();
  snap.camp.tech.push('armory');
  assert.deepEqual(c.tech,['salvage']);
  const tower={...home,x:home.x+64};
  command(g,'tower',tower);
  command(g,'research:belt');
  const b=c.buildings.find(v=>v.type==='tower');
  assert.equal(b.ammo,Math.ceil(F.specs.tower.ammo[0]*1.3));
  command(g,'upgrade',tower);
  assert.equal(b.capacity,Math.ceil(F.specs.tower.ammo[1]*1.3));
  quietNight(g);
  c.left=.01;
  g.step(.02);
  assert.equal(c.data,2);
  for(const id of [0,1])g.input(id,{vote:g.choices[0]});
  g.step(.62);
  assert.equal(g.wave,2);
  assert.deepEqual(c.tech,['salvage','belt']);
  g.phase='lost';
  g.start();
  assert.deepEqual(g.camp.tech,[]);
});

test('endless storage depends on core level and full storage leaves salvage on the map',()=>{
  const g=start(),c=g.camp,p=g.players[0];
  assert.equal(g.snapshot().camp.capacity,36);
  c.materials=35;
  const item=c.caches[0];
  Object.assign(item,{x:p.x,y:p.y,amount:3});
  g.step(.1);
  assert.equal(c.materials,36);
  assert.equal(item.amount,2);
  assert.ok(c.caches.includes(item));
  assert.equal(c.gathered,1);
  command(g,'upgrade');
  assert.equal(c.capacity,52);
  assert.equal(c.materials,32);
  assert.ok(!c.caches.includes(item));
  command(g,'upgrade');
  assert.equal(c.capacity,72);
  const cell={x:home.x+64,y:home.y};
  command(g,'tower',cell);
  c.materials=71;
  assert.equal(F.check(g,p,{...cell,op:'scrap'}).cost,-1);
  command(g,'scrap',cell);
  assert.equal(c.materials,72);
});

test('late expeditions have fewer renewable supplies, while dropped magazines retain their rounds',()=>{
  const g=start();
  const early=g.camp.caches.length;
  for(const box of g.loot){box.opened=true;box.weapon='rail';box.rounds=2}
  g.wave=100;
  g.random=()=>.5;
  Encounters.begin(g);
  assert.equal(g.camp.caches.length,8);
  assert.ok(g.camp.caches.length<early);
  assert.equal(g.loot.filter(b=>!b.opened).length,3);
  assert.ok(g.loot.every(b=>b.weapon==='rail'&&b.rounds===2));
  quietNight(g);
  const seen=new Set();
  for(let group=0;group<3;group++){
    g.camp.group=group;g.camp.nextRaid=0;g.zombies=[];
    g.step(.02);
    for(const z of g.zombies)seen.add(z.variant);
  }
  for(const variant of ['mender','jammer','sapper'])assert.ok(seen.has(variant));
});

test('late industry supplements expeditions but does not grant unlimited ammo or materials',()=>{
  const g=start(),c=g.camp;
  command(g,'tower',{...home,x:home.x+64});
  const tower=c.buildings.find(b=>b.type==='tower');
  c.data=40;
  for(const id of Object.keys(F.tech))command(g,'research:'+id);
  assert.equal(c.tech.length,9);
  assert.equal(c.data,0);
  tower.ammo=0;
  g.players[0].reserve=0;
  const initial=c.materials;
  g.wave=30;
  Encounters.begin(g);
  assert.equal(c.materials,initial+2);
  assert.equal(tower.ammo,Math.ceil(tower.capacity/3));
  assert.equal(g.players[0].reserve,g.players[0].mag);
  quietNight(g);
  g.kills+=800;
  g.step(.4);
  assert.equal(c.materials,initial+5);
  F.salvage(g,g.players[0],{...home,alarm:true});
  assert.equal(c.materials,initial+10);
  assert.equal(c.gathered,5);
});

function specialize(type,branch) {
  const g=start(),c=g.camp;
  c.materials=c.capacity;g.spawnDelay=999;
  const at=type==='core'?home:{...home,x:home.x+64};
  if(type!=='core')command(g,type,at);
  assert.ok(!F.check(g,g.players[0],{op:branch,...at}).ok);
  command(g,'upgrade',at);
  command(g,'upgrade',at);
  const cost=F.specs[type].branches[branch].cost, before=c.materials;
  command(g,branch,at);
  assert.equal(c.materials,before-cost);
  const b=c.buildings.find(v=>v.type===type);
  assert.equal(b.spec,branch);
  for(const op of ['specA','specB','upgrade'])assert.ok(!F.check(g,g.players[0],{op,...at}).ok);
  quietNight(g);
  return {g,c,b};
}

test('endless core specializations pulse shielding or area repairs',()=>{
  const shield=specialize('core','specA');
  F.damage(shield.g,shield.b,60,0);
  assert.equal(shield.b.hp,shield.b.maxHp);
  shield.g.step(4.1);
  F.damage(shield.g,shield.b,60,0);
  assert.equal(shield.b.hp,shield.b.maxHp-60);
  const repair=specialize('core','specB');
  F.damage(repair.g,repair.b,60,0);
  repair.g.step(8.1);
  assert.equal(repair.b.hp,repair.b.maxHp-48);
});

test('endless walls retaliate or shield adjacent buildings from blasts',()=>{
  const spikes=specialize('wall','specA');
  const z=enemy(spikes.g,112);
  F.collide(spikes.g,z);
  assert.equal(z.hp,16);
  const blast=specialize('wall','specB');
  F.blast(blast.g,{...home,damage:50,r:100});
  assert.equal(blast.b.hp,blast.b.maxHp-20);
  assert.equal(blast.c.core.hp,blast.c.core.maxHp-20);
});

test('endless tower and trap specializations change targets, reach, damage and stun',()=>{
  const sniper=specialize('tower','specA');
  const heavy=enemy(sniper.g,470);
  heavy.type='tank';
  enemy(sniper.g,180);
  sniper.g.step(.15);
  assert.equal(heavy.hp,12);
  const bounce=specialize('tower','specB');
  const pair=[enemy(bounce.g,180),enemy(bounce.g,250)];
  bounce.g.step(.15);
  assert.deepEqual(pair.map(z=>z.hp),[18,18]);
  const frost=specialize('trap','specA'),chilled=enemy(frost.g,185);
  frost.g.step(.15);
  assert.ok(chilled.stunUntil>frost.g.t+1.6);
  const hammer=specialize('trap','specB'),hit=enemy(hammer.g,140);
  hammer.g.step(.15);
  assert.equal(hit.hp,12);
});

test('evolved raiders heal the pack, jam turrets and corrode fortifications',()=>{
  const g=start(),c=g.camp;
  command(g,'tower',{...home,x:home.x+64});
  quietNight(g);
  const tower=c.buildings.find(b=>b.type==='tower');
  const injured=enemy(g,220);
  injured.hp=7;
  for(const variant of ['mender','jammer','sapper']){
    const z=enemy(g,190,variant);
    assert.ok(Abilities.handle(g,z,c.core,.02));
    assert.ok(z.wind);
    Abilities.tick(g,2);
    assert.ok(g.events.some(e=>e.type===variant));
  }
  assert.equal(injured.hp,10);
  assert.equal(tower.jam,5);
  assert.ok(tower.acid>0);
  g.step(.15);
  assert.equal(tower.ammo,tower.capacity);
  assert.equal(tower.hp,tower.maxHp-8);
  command(g,'research:tools');
  command(g,'repair',tower);
  assert.equal(tower.acid,0);
  assert.equal(tower.hp,tower.maxHp);
});
