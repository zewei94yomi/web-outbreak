'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Game=require('../public/game.js');
const Terrain=require('../public/terrain.js');
const {act}=require('../tools/lan-playtest.js');

function play(mode, size=1, seed=177){
  const g=new Game(()=>(seed=seed*16807%2147483647)/2147483647,mode);
  Object.keys(Game.ROLES).slice(0,size).forEach((role,i)=>g.add(i,role,role));
  g.start();
  return g;
}
function at(p,q,dx=0){p.x=q.x+dx;p.y=q.y}
function leg(g,kind){
  g.plan=[g.plan[0],{kind,fort:Terrain.forts[0],duration:48},{kind:'extract'}];
  g.loot.find(b=>b.room===g.station.room).opened=true;
  g.zombies=[];g.spawnDelay=200;
  g.step(.025);
  return g.station;
}

test('mission decks, crate supplies, weather, approaches and objective positions are re-dealt',()=>{
  const sets=Array.from({length:5},()=>new Set());
  for(const seed of [177,116,281,61,802]){
    const g=play('survival',2,seed);
    sets[0].add(g.plan.map(n=>n.kind).join());
    sets[1].add(g.snapshot().loot.map(b=>b.stock).join());
    sets[2].add(g.fortOrder.map(f=>f.name).join());
    const s=leg(g,'scan');
    const sites=new Set();
    for(let i=0;i<3;i++){
      sites.add([s.x,s.y].join());
      at(g.players[0],s);
      g.step(2.55);
    }
    assert.equal(sites.size,3);
    sets[3].add([...sites].join());
    // Pull a whole incident deck, avoiding the start of extraction.
    g.station.kind='rescue';
    const deck=new Set();
    for(let k=0;k<5;k++){
      g.incidentIn=0;g.crisis=null;g.step(.02);
      deck.add(g.events.findLast(e=>e.type==='crisis').kind);
    }
    assert.equal(deck.size,5);
    sets[4].add([...deck].join());
  }
  assert(sets.every(set=>set.size>1));
});

test('shooting from spawn alone cannot clear the chapter even with invulnerability',()=>{
  const g=play();
  g.players[0].inv=200;
  g.input(0,{fire:true});
  g.step(153);
  assert.equal(g.phase,'lost');
  assert.equal(g.failure,'timeout');
  assert.equal(g.stations,0);
});

test('emergency sidearm is trigger-only, parts are atomic and magazines carry over between chapters',()=>{
  const g=play('survival',2), [a,b]=g.players;
  g.parts=1; a.ammo=a.reserve=b.reserve=0;
  g.step(.1);
  assert(g.snapshot().players[0].sidearm);
  assert(!g.events.some(e=>e.type==='shot'));
  g.input(0,{fire:true,ax:1});g.step(.02);
  assert(g.events.some(e=>e.type==='shot'&&e.pistol));
  for(const p of [a,b])g.input(p.id,{fabricate:true});
  g.step(.02);
  assert.equal(g.parts,0);
  assert.equal(a.reserve,2*a.mag);
  assert.equal(b.reserve,0);
  g.step(a.reloadMax);
  assert.equal(a.ammo,a.mag);
  assert.equal(a.reserve,a.mag);
  a.ammo=1;
  g._beginBreak();
  const choice=g.choices.find(id=>g.routes[id]==='grid');
  assert.equal(new Set(Object.values(g.routes)).size,3);
  for(const p of [a,b])g.input(p.id,{vote:choice});
  g.step(.61);
  assert.equal(a.ammo,1);
  assert.equal(g.station.kind,'relay');
  at(a,g.station);at(b,g.station.aux);
  g.step(3.1);
  assert.equal(g.parts,4);
});

test('convoy failure needs a separate mechanic and guard, then adapts on disconnect',()=>{
  const g=play('convoy',2),[a,b]=g.players, s=leg(g,'escort');
  at(a,s);at(b,s,40);g.faultAt=0;g.step(.02);
  assert(s.stalled);
  assert(Math.hypot(s.x-s.aux.x,s.y-s.aux.y)>s.r+s.aux.r);
  at(a,s.aux);at(b,s.aux,36);g.step(1);
  assert.equal(s.aux.progress,0);
  at(b,s);g.step(1);
  assert(s.aux.progress>.2&&s.aux.progress<.3);
  g.setConnected(b.id,false);
  g.step(3.1);
  assert(!s.stalled&&!s.split);
  const progress=s.progress;
  at(a,s);g.step(1);
  assert(s.progress>progress);
});

test('a single gunner holds the lane, cools, shares a belt and can hand over the weapon',()=>{
  const g=play('survival',2),[a,b]=g.players,s=leg(g,'siege');
  at(a,s);at(b,s,45);g.step(.05);
  assert(a.mounted&&!b.mounted);
  const original=s.belt;
  g.input(0,{fire:true,ax:1,assist:false});g.step(2.45);
  assert(s.overheat>0&&!a.mounted);
  assert.equal(s.belt,original-30);
  g.input(0,{});g.step(2.7);
  assert.equal(s.overheat,0);
  assert(a.mounted);
  s.progress=.36;g.step(.05);
  assert(s.aux);
  at(b,s.aux);g.step(.05);
  assert(!s.aux);
  assert.equal(s.belt,original-30+72);
  at(b,s);at(a,Terrain.zones[0]);g.step(.06);
  assert(!a.mounted&&b.mounted);
  s.integrity=50;g.input(1,{fortify:true});
  g.step(.02);
  assert.equal(s.integrity,85);
  s.integrity=0;g.step(.02);
  assert.equal(g.failure,'breach');
  assert.equal(g.phase,'lost');
});

test('boss cannot skip the dive, sealing the breaches requires both teams, one kill unlocks extraction',()=>{
  const g=play('survival',2),[a,b]=g.players,s=leg(g,'hunt');
  g.step(.025);
  const boss=g.zombies.find(z=>z.type==='boss');
  g._damage(boss,a,999);g._damage(boss,b,999);g.step(.02);
  assert(s.burrowed&&!g.zombies.includes(boss));
  at(a,s);at(b,s,44);g.step(1);
  assert.equal(s.progress,0);
  assert(g.hazards.length);
  at(b,s.aux);g.step(3.1);
  assert(boss.surfaced&&boss.enraged&&g.zombies.includes(boss));
  assert.equal(s.kind,'hunt');
  g._damage(boss,b,999);g.step(.02);
  assert.equal(g.station.kind,'extract');
  assert.equal(g.kills,1);
});

for(const [mode,n] of Object.entries({survival:23,convoy:20})){
  test('four operators complete '+mode+' within 5–15 minutes using only client inputs',()=>{
    const g=play(mode,4);
    let dive=false, stall=false;
    while(g.t<901&&['playing','break'].includes(g.phase)){
      const s=g.snapshot();
      if(s.station?.burrowed)dive=true;
      if(s.station?.stalled)stall=true;
      for(const p of s.players)g.input(p.id,act(s,p));
      for(let k=0;k<5;k++)g.step(.02);
    }
    assert.equal(g.phase,'won');
    assert.equal(g.stations,n);
    assert.equal(g.upgrades.length,4);
    assert(g.t>=300&&g.t<=900);
    assert(g.eventCount>=6&&dive);
    assert.equal(stall,mode==='convoy');
  });
}
