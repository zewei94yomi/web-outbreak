'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const Game=require('../public/game.js');
const Terrain=require('../public/terrain.js');

function squad(roles,mode='survival'){
  const g=new Game(()=>.28,mode);
  roles.forEach((role,id)=>g.add(id,'队员'+id,role));
  g.start();
  g.zombies=[];
  g.spawnDelay=g.incidentIn=g.nextFlank=999;
  return g;
}

function foe(g,site,hp=20){
  const z={id:++g.serial,type:'normal',x:site.x,y:site.y,hp,maxHp:hp,r:16,a:0,speed:0};
  g.zombies.push(z);
  return z;
}

function gate(roles=['assault'],fort=Terrain.forts[0]){
  const g=squad(roles);
  g.plan[g.stepIndex]={kind:'siege',fort,duration:40};
  g.station={kind:'siege',started:false,x:fort.x,y:fort.y,r:110,serial:++g.serial,
    duration:40,belt:0,heat:0,overheat:0,integrity:100,maxIntegrity:100,progress:0};
  g.players.forEach((p,i)=>{p.x=fort.x+i*40;p.y=fort.y});
  return g;
}

test('all three gates acquire the incoming column only on a clear line and fire only on command',()=>{
  for(const fort of Terrain.forts){
    const g=gate(['guard'],fort),s=g.station;
    g.step(.025);
    g.zombies=[];
    const z=foe(g,fort.front);
    const belt=s.belt;
    for(const site of fort.spawns){
      z.x=site.x;z.y=site.y;
      g.step(.025);
      assert.equal(g.snapshot().players[0].aimTarget,z.id,fort.name);
    }
    assert.equal(s.belt,belt);
    g.input(0,{fire:true});
    g.step(.025);
    assert.equal(z.hp,17);
    assert.equal(s.belt,belt-1);
    g.input(0,{});
    g.step(.25);
    assert.equal(s.belt,belt-1);
  }
});

test('a firing teammate can take an idle gun, but moving between operators never bypasses its cycle',()=>{
  const g=gate(['medic','guard']),s=g.station,[a,b]=g.players;
  g.step(.05);
  assert(a.mounted);
  g.zombies=[];
  const z=foe(g,{x:s.x,y:s.y-385}),belt=s.belt;
  g.input(1,{fire:true});
  g.step(.025);
  assert.equal(s.gunner,b.id);
  assert(!a.mounted&&b.mounted);
  assert.equal(z.hp,17);
  assert.equal(b.ammo,b.mag);
  g.input(0,{fire:true});
  g.step(.025);
  assert.equal(s.gunner,b.id);
  g.setConnected(1,false);
  g.step(.025);
  assert(a.mounted&&!b.mounted);
  assert.equal(s.belt,belt-1);
  g.step(.05);
  assert.equal(s.belt,belt-2);
});

test('two held triggers hand off a blocked lane without firing through the train or stealing an active gun',()=>{
  const g=gate(['guard','guard']),s=g.station,[a,b]=g.players;
  a.x=s.x-98;
  g.step(.025);
  g.zombies=[];
  const z=foe(g,Terrain.forts[0].front),belt=s.belt;
  assert(!Terrain.clear(a,z)&&Terrain.clear(b,z));
  g.input(0,{fire:true});
  g.step(.025);
  assert.equal(s.belt,belt);
  assert.equal(z.hp,20);
  g.input(1,{fire:true});
  g.step(.025);
  assert.equal(s.gunner,b.id);
  assert.equal(z.hp,17);
  a.x=s.x;
  g.step(.4);
  assert.equal(s.gunner,b.id);
});

test('a short burst keeps the mount and its stowed weapon, then a teammate can take over',()=>{
  const g=gate(['guard','guard']),s=g.station,[a,b]=g.players;
  Object.assign(a,{equipped:true,special:'saw',rounds:12});
  g.step(.025);
  g.zombies=[];
  foe(g,Terrain.forts[0].front);
  g.input(0,{fire:true,swap:true});
  g.step(.025);
  assert(a.equipped&&a.mounted);
  assert.equal(a.rounds,12);
  g.input(0,{});
  g.input(1,{fire:true});
  const belt=s.belt;
  g.step(.25);
  assert.equal(s.gunner,a.id);
  assert.equal(s.belt,belt);
  g.step(.15);
  assert.equal(s.gunner,b.id);
  assert.equal(s.belt,belt-1);
});

test('entry and recovery use the gun cycle even if the backup launcher is still cycling',()=>{
  const g=gate(),p=g.players[0],s=g.station;
  Object.assign(p,{special:'frag',rounds:5,equipped:true,cooldown:.62});
  foe(g,{x:s.x,y:s.y-150},100);
  g.input(0,{fire:true});
  g.step(.025);
  assert.equal(s.belt,81);
  assert.equal(p.rounds,5);
  s.heat=.99;
  g.step(.1);
  assert(s.overheat>0&&!p.mounted);
  assert.equal(s.belt,80);
  g.step(2.55);
  assert(p.rounds<5);
  const reserve=p.rounds;
  p.cooldown=.5;
  g.step(.05);
  assert.equal(s.overheat,0);
  assert(p.mounted);
  assert.equal(s.belt,79);
  assert.equal(p.rounds,reserve);
});

test('an exhausted gun falls back immediately, and a solo belt run restores it without a new press',()=>{
  const g=gate(),p=g.players[0],s=g.station;
  g.step(.025);
  g.zombies=[];
  s.belt=1;
  const z=foe(g,{x:s.x,y:s.y-130});
  g.input(0,{fire:true});
  g.step(.025);
  assert.equal(s.belt,0);
  assert(!g.snapshot().players[0].mounted);
  g.step(.025);
  assert.equal(p.ammo,p.mag-1);
  assert.equal(z.hp,16);
  s.progress=.36;
  g.step(.025);
  p.x=s.aux.x;p.y=s.aux.y;
  const progress=s.progress;
  g.step(.025);
  assert.equal(s.progress,progress);
  assert.equal(s.belt,72);
  assert(!p.mounted);
  p.x=s.x;p.y=s.y;
  g.step(.025);
  assert(p.mounted);
  assert.equal(s.belt,71);
});

test('light machine gun and engineer turret ignore a blocked enemy and reacquire when a lane opens',()=>{
  const g=squad(['engineer']),p=g.players[0];
  const wall=Terrain.buildings.find(b=>b.kind==='container');
  p.x=wall.x;p.y=wall.y+wall.h/2+24;
  Object.assign(p,{equipped:true,special:'saw',rounds:1});
  const z=foe(g,{x:p.x,y:wall.y-wall.h/2-24});
  g.input(0,{fire:true,skill:true});
  g.step(.15);
  assert.equal(z.hp,20);
  assert.equal(p.rounds,1);
  assert.equal(p.aimTarget,null);
  z.y=p.y+100;
  g.step(.025);
  assert.equal(z.hp,17);
  assert.equal(p.special,null);
  assert(!p.equipped);
  assert(g.events.some(e=>e.special==='saw'));
  assert(g.events.some(e=>e.weapon==='turret'));
  g.step(.1);
  assert.equal(p.ammo,p.mag-1);
});

test('camp tower waits through day, jam and empty belt, then reacquires after reloading',()=>{
  const g=squad(['assault'],'endless'),c=g.camp;
  c.materials=12;
  function build(op,x){
    g.input(0,{build:{op,x,y:1280}});
    g.step(.25);
  }
  build('core',1984);
  build('tower',2048);
  const b=c.buildings.find(v=>v.type==='tower');
  const day=foe(g,{x:b.x+100,y:b.y});
  g.step(.3);
  assert.equal(day.hp,20);
  c.left=.01;
  g.step(.025);
  g.zombies=[];
  c.nextRaid=999;
  const z=foe(g,{x:b.x+100,y:b.y});
  b.jam=.6;
  b.ammo=1;
  g.step(.5);
  assert.equal(z.hp,20);
  g.step(.15);
  assert.equal(z.hp,19);
  assert.equal(b.ammo,0);
  g.step(.5);
  assert.equal(z.hp,19);
  build('reload',2048);
  assert.equal(z.hp,18);
  assert.equal(b.ammo,b.capacity-1);
});
