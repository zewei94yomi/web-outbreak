'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('../public/game.js');
const Terrain = require('../public/terrain.js');

function mission(size=1) {
  const g = new Game(() => .33, 'classic');
  for (let i=0; i<size; i++) g.add(i, '搜救员'+i, 'guard');
  g.start();
  g.pending = 0;
  g.zombies = [Object.assign(g.zombies[0], { x: 55, y: 55, speed: 0 })];
  return g;
}
function at(p, place, dx=0, dy=0) {
  p.x = place.x + dx;
  p.y = place.y + dy;
}
function take(g,p,box) {
  at(p,box);
  g.input(p.id,{search:true});
  g.step(Game.SEARCH_TIME + .01);
}
function tap(g,p,action) {
  g.input(p.id,{[action]:true});
  g.step(.02);
}

test('each room has one reachable cache, hidden contents and one of three shuffled weapons', () => {
  const g = mission(), p = g.players[0], state = g.snapshot();
  assert.equal(g.loot.length,Terrain.rooms.length);
  assert.equal(g.loot.length,12);
  assert.equal(state.loot.filter(box=>box.alarm).length,4);
  assert.equal(state.loot.find(box=>box.room===state.station.room).alarm,false);
  for (const id of Object.keys(Game.WEAPONS)) assert.equal(g.loot.filter(b=>b.weapon===id).length,4);
  for (const box of state.loot) {
    assert.ok(!('weapon' in box) && !('rounds' in box));
    const room=Terrain.roomAt(box.x,box.y);
    assert.equal(room.id,box.room);
    at(p,room.door,0,1);
    assert.equal(Game.nearby(state,p),null);
    at(p,box);
    assert.equal(Game.nearby(state,p).id,box.id);
  }
});

test('search suppresses fire, can be abandoned or interrupted and never resumes itself', () => {
  const g=mission(), p=g.players[0], box=g.loot[0];
  for (const end of ['distance','dash','disconnect','down']) {
    at(p,box);
    g.input(0,{search:true,ax:0,ay:1,fire:true,assist:false});
    g.step(.45);
    assert.ok(p.search>0 && p.search<1);
    assert.equal(p.ammo,p.mag);
    if (end==='distance') at(p,Terrain.rooms[0].door,0,60);
    if (end==='dash') tap(g,p,'dash');
    if (end==='disconnect') {g.setConnected(0,false);g.setConnected(0,true)}
    if (end==='down') {p.inv=0;g.hurt(p,200);p.hp=p.maxHp}
    g.input(0,{});
    g.step(.5);
    assert.equal(p.search,0);
    assert.equal(p.box,null);
    assert.equal(box.opened,false);
  }
  assert.equal(p.special,null);
});

test('coincident claims issue one weapon, protect against duplicate rewards and leave real ammunition behind', () => {
  const g=mission(2), [a,b]=g.players, box=g.loot[0], stock=box.weapon;
  at(a,box,-20);at(b,box,20);
  g.input(0,{search:true});g.input(1,{search:true});
  g.step(Game.SEARCH_TIME+.02);
  assert.equal(a.special,stock);
  assert.equal(b.special,null);
  assert.equal(a.plates,35);
  assert.equal(a.kits,1);
  assert.equal(b.search,0);
  assert.equal(Game.nearby(g,b),null);
  assert.equal(g.events.filter(e=>e.type==='loot').length,1);
  a.rounds=3;
  const next=g.loot[1], second=next.weapon;
  take(g,a,next);
  assert.equal(a.special,second);
  assert.equal(g.snapshot().loot[1].rounds,3);
  at(a,next,50);
  take(g,b,next);
  assert.equal(b.special,stock);
  assert.equal(b.rounds,3);
  assert.equal(b.plates+b.kits+b.searches,0);
  assert.equal(a.kits,2);
  assert.equal(next.weapon,null);
});

test('guarded caches award full plates and two kits once, warning the squad', () => {
  const g=mission(),p=g.players[0],box=g.loot.find(b=>b.alarm);
  take(g,p,box);
  assert.equal(p.plates,75);
  assert.equal(p.kits,2);
  assert.equal(g.snapshot().loot.find(b=>b.id===box.id).alarm,false);
  assert.equal(g.events.filter(e=>e.type==='alarm').length,1);
  assert.equal(g.station.done,false);
});

test('plates take damage first, kits cannot be wasted and heal upgrades apply', () => {
  const g=mission(),p=g.players[0];
  take(g,p,g.loot[0]);
  tap(g,p,'kit');
  assert.equal(p.kits,1);
  p.inv=0;
  assert.equal(g.hurt(p,26),0);
  assert.equal(p.plates,9);
  p.inv=0;
  assert.equal(g.hurt(p,86),77);
  assert.equal(p.plates,0);
  g.upgrades.push('triage');
  tap(g,p,'kit');
  assert.equal(p.hp,p.maxHp-12);
  assert.equal(p.kits,0);
  tap(g,p,'kit');
  assert.equal(p.hp,p.maxHp-12);
});

test('teammates must be active and within reach, with room to accept gifts', () => {
  const g=mission(2),[a,b]=g.players,box=g.loot[0];
  take(g,a,box);
  const gun=a.special;
  a.rounds=7;
  tap(g,a,'give');
  assert.equal(b.kits,0);
  at(b,a,40);
  g.setConnected(1,false);
  tap(g,a,'pass');
  assert.equal(a.special,gun);
  g.setConnected(1,true);
  b.kits=3;
  tap(g,a,'give');
  assert.equal(a.kits,1);
  b.kits=0;
  tap(g,a,'give');
  tap(g,a,'pass');
  assert.equal(a.shares,2);
  assert.equal(b.kits,1);
  assert.equal(b.special,gun);
  assert.equal(a.rounds,0);
  assert.equal(a.equipped,false);
  assert.equal(b.rounds,7);
  g.setConnected(1,false);
  g.setConnected(1,true);
  assert.equal(g.snapshot().players[1].ammo,7);
  g.phase='lost';
  g.start();
  assert.ok(g.loot.every(box=>!box.opened));
  assert.equal(b.special,null);
  assert.equal(a.plates+a.shares+a.searches+b.rounds+b.kits,0);
});

test('limited magazines survive a swap and wave break, and revert to the class gun on empty', () => {
  for (const gun of Object.keys(Game.WEAPONS)) {
    const g=mission(),p=g.players[0];
    take(g,p,g.loot.find(b=>b.weapon===gun&&!b.alarm));
    p.rounds=1;
    tap(g,p,'swap');
    assert.equal(g.snapshot().players[0].weapon,p.role);
    tap(g,p,'swap');
    g._beginBreak();
    g.input(0,{vote:g.choices[0]});
    assert.equal(g.snapshot().players[0].ammo,1);
    g.input(0,{fire:true,assist:false,ax:1});
    g.step(.24);
    assert.equal(p.special,null);
    assert.equal(g.snapshot().players[0].weapon,p.role);
    assert.equal(p.ammo,p.mag);
    assert.equal(p.rounds,0);
  }
});

test('rail pierces five, light machine gun hits one, grenade splashes without friendly fire', () => {
  for(const gun of Object.keys(Game.WEAPONS)) {
    const g=mission(2),[a,b]=g.players;
    a.special=gun;a.equipped=true;a.rounds=4;
    at(a,{x:1880,y:1275});
    at(b,a,84,48);
    g.zombies=Array.from({length:6},(_,i)=>({...g.zombies[0],x:a.x+64+i*42,y:a.y,id:30+i,hp:20,maxHp:20}));
    g.input(0,{fire:true});
    g.step(.02);
    assert.equal(b.hp,b.maxHp);
    assert.deepEqual(g.zombies.map(z=>20-z.hp),{
      rail:[8,8,8,8,8,0],saw:[2,0,0,0,0,0],frag:[6,4,4,0,0,0]
    }[gun]);
  }
});
