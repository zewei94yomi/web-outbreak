'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('../public/game.js');
const Terrain = require('../public/terrain.js');
const Abilities = require('../public/abilities.js');

// Test the same input, substeps, enemy AI and snapshots the LAN host uses.
// Remove unrelated patrols, leaving the first objective untouched.
function setup(role='assault', mode='survival') {
  const g = new Game(() => .28, mode);
  g.add('a', '甲', role);
  g.start();
  g.zombies = [];
  g.spawnDelay = 200;
  g.incidentIn = 100;
  g.players[0].inv = 0;
  return g;
}
function enemy(g, dx, dy, variant=null) {
  const p = g.players[0];
  const z = {id: ++g.serial, x:p.x+dx, y:p.y+dy, hp:10, maxHp:10, r:16, a:0,
    type:variant==='lunge'?'fast':'normal', speed:0, flank:0, variant};
  g.zombies.push(z);
  return z;
}

test('V casts survive packet coalescing, respect charge, blackout, cooldown and restart', () => {
  for (const [role, spec] of Object.entries(Abilities.tactics)) {
    const g = setup(role);
    g.upgrades.push('charge');
    g.input('a',{tactic:true});
    g.input('a',{});
    g.step(.025);
    const s = g.snapshot();
    assert.equal(s.players[0].tacticMax, spec.cd*.7);
    assert.ok(s.players[0].tacticCd > 0);
    assert.equal(s.players[0].burst, role==='assault'?spec.duration:0);
    assert.equal(s.gadgets[0]?.type, spec.type);
    g.crisis = {type:'blackout',left:8};
    g.input('a',{tactic:true});
    g.step(.15);
    const after = g.snapshot();
    assert.equal(after.players[0].tacticCd, s.players[0].tacticCd);
    assert.equal(after.events.filter(e=>e.type==='tactic').length,1);
    if (spec.type) assert.ok(after.gadgets[0].ttl < s.gadgets[0].ttl);
    else assert.ok(after.players[0].burst < s.players[0].burst);
    g.crisis = null;
    g.step(.2);
    assert.ok(g.players[0].tacticCd < s.players[0].tacticCd);
    g.phase='lost';
    g.start();
    assert.equal(g.players[0].tacticCd,0);
    assert.equal(g.gadgets.length,0);
    assert.equal(g.players[0].burst,0);
  }
});

test('assault burst only explodes on a real hit, never on aim lock or a missed shot', () => {
  const g = setup(), p = g.players[0];
  const a = enemy(g,100,0), b = enemy(g,100,45);
  g.input('a',{tactic:true});
  g.step(.3);
  assert.equal(p.aimTarget,a.id);
  assert.equal(p.ammo,p.mag);
  assert.equal(a.hp,10);
  g.input('a',{fire:true,ax:-1});
  g.step(.05);
  assert.equal(p.ammo,p.mag-1);
  assert.equal(g.events.some(e=>e.type==='blast'),false);
  g.input('a',{});
  g.step(.2);
  g.input('a',{fire:true});
  g.step(.05);
  g.input('a',{});
  g.step(.2);
  assert.ok(g.events.some(e=>e.type==='shot'&&e.ember));
  assert.equal(a.hp,7);
  assert.equal(b.hp,8);
  assert.equal(p.ammo,p.mag-2);
});

test('medic decoy draws ordinary enemies away from a survivor, respects boss immunity and disconnect', () => {
  const g = setup('medic'), p = g.players[0];
  const z = enemy(g,27,0);
  z.speed=72;
  g.input('a',{tactic:true});
  g.step(.45);
  assert.ok(z.x>p.x+35);
  assert.equal(p.hp,p.maxHp);
  assert.equal(Abilities.handle(g,{...z,type:'boss'},p,.025),false);
  g.add('b','乙','guard');
  g.setConnected('a',false);
  g.step(.025);
  assert.equal(g.gadgets.length,0);
});

test('guard delivers three pulses and cannot push an enemy through a shipping container', () => {
  const g = setup('guard'), p = g.players[0];
  const b = Terrain.buildings.find(b=>b.kind==='container');
  const wall = b.x-b.w/2;
  p.x=wall-115;
  p.y=b.y;
  const z = enemy(g,72,0);
  g.input('a',{tactic:true});
  let pulses=0;
  for(let j=0;j<3;j++){
    g.step(j?2:.3);
    pulses+=g.events.filter(e=>e.type==='repulse').length;
    assert.ok(z.x>wall-43&&z.x<=wall-z.r+.01);
    assert.ok(Terrain.walkable(z.x,z.y,z.r));
  }
  assert.equal(pulses,3);
  g.step(1.8);
  assert.equal(g.gadgets.length,0);
  assert.equal(g.events.some(e=>e.type==='repulse'),false);
});

test('electric trap prioritises interrupting a windup, arcs to five enemies and slows its area', () => {
  const g = setup('engineer');
  const group = [enemy(g,45,0),enemy(g,80,0),enemy(g,118,0),enemy(g,80,52),enemy(g,80,-52)];
  const siren = enemy(g,177,0,'siren');
  g.step(.025);
  assert.ok(siren.wind);
  g.input('a',{tactic:true});
  g.step(.25);
  assert.equal(siren.wind,null);
  assert.equal(siren.hp,9);
  assert.equal(group.filter(z=>z.hp===9).length,4);
  assert.equal(group[0].slow,.47);
  const e=g.snapshot().events.find(e=>e.type==='zap');
  assert.equal(e.links.length,5);
  assert.equal(e.links[0].x,siren.x);
  assert.equal(g.events.some(e=>e.type==='interrupt'),true);
});

test('repeated small-arms shots suppress a second rank, but cannot suppress through a wall', () => {
  const g = setup(), p = g.players[0];
  const a = enemy(g,94,0), b = enemy(g,146,31), c = enemy(g,130,93);
  g.input('a',{fire:true});
  g.step(.025);
  assert.ok(!a.pinned && !b.pinned);
  g.step(.14);
  assert.ok(a.pinned && b.pinned && !c.pinned);
  assert.equal(b.hp,10);
  assert.equal(b.slow,.45);
  g.input('a',{});
  g.step(.6);
  assert.equal(b.slow,1);
  const wall = Terrain.buildings.find(b=>b.kind==='container');
  p.x=wall.x;
  p.y=wall.y+wall.h/2+20;
  const hidden = enemy(g,0,-wall.h-45);
  Abilities.shot(g,p,hidden,{heavy:true});
  assert.equal(hidden.pinnedUntil,undefined);
});

test('one gunner spends only shared rounds, pierces three ranks and interrupts on the first shot', () => {
  const g = setup(), p = g.players[0];
  g.add('b','乙','guard');
  g.plan[g.stepIndex].fort = Terrain.forts[0];
  g.station = {kind:'siege',started:false,x:p.x,y:p.y,belt:0,r:110,
    duration:40,integrity:100,maxIntegrity:100,progress:0};
  g.step(.025);
  g.zombies = [];
  const belt = g.station.belt;
  const a = enemy(g,90,0), b = enemy(g,145,0,'lunge'), c = enemy(g,201,0), d = enemy(g,256,29);
  g.step(.025);
  assert.ok(b.wind);
  assert.deepEqual(g.players.map(q=>q.mounted),[true,false]);
  assert.equal(g.station.belt,belt);
  g.input('a',{fire:true});
  g.step(.025);
  assert.ok(g.events.some(e=>e.type==='shot'&&e.heavy));
  assert.equal(g.station.belt,belt-1);
  assert.equal(p.ammo,p.mag);
  assert.deepEqual([a.hp,b.hp,c.hp,d.hp],[7,7,7,10]);
  assert.ok(d.pinnedUntil>g.t);
  assert.equal(b.wind,null);
  g.input('a',{});
  p.y+=180;
  g.step(.075);
  assert.deepEqual(g.players.map(q=>q.mounted),[false,true]);
});

test('a focus ping cancels each variant windup, snapshots expose only the telegraph', () => {
  for(const variant of Object.keys(Abilities.variants)) {
    const siege=variant==='breaker';
    const g=setup('assault',siege?'siege':'survival');
    // A breaker telegraphs a strike on a structure, never a player.
    if(siege){
      g.input('a',{build:{op:'core',x:1984,y:1280}});
      g.step(.025);
      assert.ok(g.camp.core);
      g.camp.left=.01;
      g.step(.025);
      g.zombies=[];
      g.camp.nextRaid=20;
    }
    const z=enemy(g,78,0,variant);
    if(siege)Object.assign(z,{type:'tank',raider:true,r:24});
    g.step(.025);
    const q=g.snapshot().zombies[0];
    assert.equal(q.variant,variant);
    assert.ok(q.wind>0&&Number.isFinite(q.tx)&&Number.isFinite(q.ty));
    if(siege)assert.deepEqual([q.tx,q.ty],[g.camp.core.x,g.camp.core.y]);
    g.input('a',{ping:true,px:z.x,py:z.y});
    g.step(.025);
    assert.ok(g.events.some(e=>e.type==='interrupt'&&e.target===z.id));
    g.step(2.1);
    assert.equal(g.players[0].hp,100);
    assert.equal(g.zombies.length,1);
    assert.equal(g.snapshot().zombies[0].wind,undefined);
  }
});

test('fuse detonation, dodging a locked lunge and temporary siren frenzy', () => {
  const g = setup();
  enemy(g,76,0,'fuse');
  g.step(1.4);
  assert.equal(g.zombies.length,0);
  assert.equal(g.kills,0);
  assert.equal(g.players[0].hp,76);
  for(const move of [false,true]){
    const l = setup();
    enemy(l,170,0,'lunge');
    l.step(.05);
    if(move)l.input('a',{my:1});
    l.step(1.4);
    assert.equal(l.players[0].hp,move?100:83);
  }
  const h=setup(), ally=enemy(h,130,80);
  enemy(h,110,0,'siren');
  h.step(1.8);
  assert.ok(ally.furious);
  assert.ok(ally.slow>1);
  h.step(5);
  assert.equal(ally.slow,1);
});

test('classic remains free of additional abilities, pressure and mutations', () => {
  const g = setup('guard','classic');
  const z=enemy(g,90,0);
  delete z.variant;
  g.input('a',{tactic:true});
  g.step(.2);
  Abilities.shot(g,g.players[0],z,{heavy:true});
  assert.equal(g.gadgets.length,0);
  assert.equal(z.variant,undefined);
  assert.equal(z.pinnedUntil,undefined);
  assert.equal(g.players[0].tacticCd,0);
});
