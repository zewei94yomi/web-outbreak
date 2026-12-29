'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const Game=require('../public/game.js');
const T=require('../public/terrain.js');
const F=require('../public/fortress.js');

function start(size=1, seed=177){
  const g=new Game(()=>(seed=seed*16807%2147483647)/2147483647,'siege');
  for(let i=0;i<size;i++)g.add(i,'守卫'+i,'assault');
  g.start();
  g.spawnDelay=g.incidentIn=999;
  return g;
}
const at=(p,v,offset=0)=>{p.x=v.x+offset;p.y=v.y};
const cmd=(g,op,dx=0,dy=0,id=0)=>{
  g.input(id,{build:{op,x:1984+dx*64,y:1280+dy*64}});
  g.step(.23);
};
const goDark=g=>{
  g.camp.left=.01;
  g.step(.02);
  g.zombies=[];g.camp.nextRaid=999;g.incidentIn=999;
};
function walker(g,x,y){
  const z={id:++g.serial,type:'normal',hp:5,maxHp:5,x,y,r:16,a:0,speed:82,variant:null,raider:true};
  g.zombies.push(z);
  return z;
}

test('siege requires a player-selected outdoor site before first night; replay resets it',()=>{
  const g=start(),p=g.players[0],c=g.camp;
  assert.equal(c.core,null);
  cmd(g,'tower');cmd(g,'core',15,10);
  assert.equal(c.buildings.length,0);
  at(p,T.rooms[0].cache);
  assert(!F.check(g,p,{op:'core',x:p.x,y:p.y}).ok);
  g.input(0,{build:{op:'__proto__',x:1,y:3}});
  g.input(0,{build:{op:'core',x:Infinity,y:12}});
  g.step(.3);
  assert.equal(c.core,null);
  g.step(58);
  assert.equal(c.phase,'dusk');
  g.step(12);
  assert.equal(g.phase,'lost');
  assert.equal(g.failure,'noBase');
  g.start();
  cmd(g,'core');
  assert.equal(g.camp.core.x,1984);
  const snapshot=g.snapshot();
  snapshot.camp.core.hp=0;snapshot.camp.fronts[0].x=0;snapshot.camp.buildings.length=0;
  assert.equal(g.camp.core.hp,420);
  assert.equal(g.camp.buildings.length,1);
  assert(g.camp.fronts[0].x>0);
  g.phase='lost';g.start();assert.equal(g.camp.core,null);
});

test('every legal site gets a usable attack direction, even on map edges',()=>{
  const g=start(), p=g.players[0];
  let valid=0;
  for(let x=0;x<T.W;x+=64)for(let y=0;y<T.H;y+=64){
    const build={op:'core',x,y};
    at(p,build);p.buildAt=0;
    if(!F.check(g,p,build).ok)continue;
    valid++;
    F.build(g,p,build);
    const front=g.camp.fronts[0];
    assert(front&&T.walkable(front.x,front.y,39)&&!T.roomAt(front.x,front.y));
    assert(Math.hypot(front.x-x,front.y-y)>400);
    g.camp.core=null;g.camp.buildings=[];g.camp.fronts=[];
  }
  assert(valid>1000);
});

test('two players cannot spend the same material, stack cores or remove a teammate’s wall',()=>{
  const g=start(2),c=g.camp;
  for(const id of [0,1])g.input(id,{build:{op:'core',x:1984+id*64,y:1280}});
  g.step(.25);
  assert.equal(c.buildings.length,1);
  c.materials=1;
  for(const id of [0,1])g.input(id,{build:{op:'wall',x:1984+id*64,y:1216}});
  g.step(.25);
  assert.equal(c.materials,0);assert.equal(c.buildings.length,2);
  cmd(g,'scrap',0,-1,1);
  assert.equal(c.buildings.length,2);
  g.setConnected(0,false);
  cmd(g,'scrap',0,-1,1);
  assert.equal(c.buildings.length,1);
  cmd(g,'scrap',0,0,1);
  assert(c.core);
});

test('scavenging pays once, actual tower ammunition, cooldown and repairs survive disconnects',()=>{
  const g=start(2),p=g.players[0],c=g.camp;
  cmd(g,'core');
  const stash=c.caches[0],before=c.materials;
  at(p,stash);
  g.step(.25);
  assert.equal(c.materials,before+stash.amount);
  assert(!c.caches.includes(stash));
  const box=g.loot.find(b=>!b.alarm);at(p,box);
  g.input(0,{search:true});g.step(1.1);
  assert(box.opened&&p.gathered>stash.amount);
  at(p,c.core);c.materials=42;
  cmd(g,'tower',1);
  const b=c.buildings[1];
  cmd(g,'upgrade',1);cmd(g,'upgrade',1);
  const maxed=c.materials;cmd(g,'upgrade',1);
  assert.equal(c.materials,maxed);assert.equal(b.level,3);
  g.setConnected(0,false);
  goDark(g);
  walker(g,b.x+160,b.y);
  g.step(.2);
  assert(b.ammo<b.capacity);assert(g.events.some(e=>e.type==='towerShot'));
  g.zombies=[];
  cmd(g,'reload',1,0,1);assert.equal(b.ammo,b.capacity);
  F.damage(g,b,19,77);cmd(g,'repair',1,0,1);
  assert.equal(b.hp,b.maxHp);
  cmd(g,'scrap',1,0,1);assert(c.buildings.includes(b));
});

test('an attacking mob is stopped by walls, breaks them and can destroy the generator',()=>{
  const g=start(),c=g.camp;
  cmd(g,'core');cmd(g,'wall',2);
  goDark(g);
  at(g.players[0],c.core,-150);
  const wall=c.buildings[1];
  const z=walker(g,wall.x+70,wall.y);
  g.step(.8);
  assert(z.x>=wall.x+47);assert(wall.hp<wall.maxHp);
  assert.equal(c.core.hp,c.core.maxHp);
  wall.hp=1;g.step(1.2);
  assert(!c.buildings.includes(wall));
  c.core.hp=1;g.step(4);
  assert.equal(g.failure,'breach');assert.equal(g.phase,'lost');
});

test('a trap can stun a pack and wear out, while a shield protects the generator from artillery',()=>{
  const g=start(), c=g.camp;
  cmd(g,'core');cmd(g,'trap',2);
  goDark(g);const trap=c.buildings[1];trap.hp=1;
  const z=walker(g,trap.x+10,trap.y);
  g.step(.2);
  assert(z.hp<5&&z.stunUntil>g.t);
  assert(!c.buildings.includes(trap));
  const hit={x:c.core.x,y:c.core.y,r:90,damage:33,by:z.id};
  g.fields.push({type:'shield',...hit,ttl:5});
  F.blast(g,hit);
  assert.equal(c.core.hp,420);
  g.fields=[];F.blast(g,hit);
  assert.equal(c.core.hp,387);
});

test('marking the siege specialist during windup cancels its attack',()=>{
  const g=start(),c=g.camp;
  cmd(g,'core');goDark(g);
  const z=walker(g,c.core.x+350,c.core.y);
  Object.assign(z,{type:'tank',variant:'breaker',r:24});
  g.step(.04);
  assert(z.wind);
  g.input(0,{ping:true});g.step(.025);
  assert(!z.wind);
  assert(g.events.some(e=>e.type==='interrupt'));
  assert(!g.hazards.length);
});

test('night ends at dawn, persists damage, and an unopposed final boss cannot be timed out for victory',()=>{
  const g=start(),c=g.camp;
  cmd(g,'core');cmd(g,'wall',2);
  goDark(g);c.core.hp=200;c.left=.01;
  g.step(.02);
  assert.equal(g.phase,'break');
  g.input(0,{vote:g.choices.find(key=>g.routes[key]==='grid')});
  assert.equal(g.camp,c);
  assert.equal(c.core.hp,263);
  assert.equal(c.buildings.length,2);
  g.wave=4;g._beginWave();goDark(g);
  g.bossSpawned=false;c.left=.01;
  g.step(.02);
  assert(c.overtime);assert.equal(g.phase,'playing');
  assert(g.zombies.some(z=>z.type==='boss'));
  c.left=.01;g.step(.02);
  assert.equal(g.phase,'lost');assert.equal(g.failure,'timeout');
});
