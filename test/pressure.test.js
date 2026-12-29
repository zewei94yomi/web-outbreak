'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Game=require('../public/game.js');
const Fortress=require('../public/fortress.js');

const home={x:1984,y:1280};
function night(crew=1,mode='siege'){
  let seed=177;
  const g=new Game(()=>(seed=seed*16807%2147483647)/2147483647,mode);
  for(let i=0;i<crew;i++)g.add(i,'P'+i,'assault');
  g.start();
  g.input(0,{build:{op:'core',...home}});
  g.step(.25);
  g.camp.left=.01;
  g.step(.02);
  g.zombies=[];
  g.camp.nextRaid=g.spawnDelay=g.incidentIn=999;
  g.players.forEach((p,i)=>Object.assign(p,{inv:0,x:home.x,y:home.y+i*100}));
  return g;
}
function attacker(g,type,dx){
  const z={id:++g.serial,x:home.x+dx,y:home.y,a:0,hp:10,maxHp:20,
    r:16,speed:0,attack:0,flank:0,variant:null,type,raider:true};
  g.zombies.push(z);
  return z;
}

function patrol(){
  let seed=177;
  const g=new Game(()=>(seed=seed*16807%2147483647)/2147483647,'survival');
  for(let i=0;i<3;i++)g.add(i,'P'+i,'assault');
  g.start();
  g.zombies=[];
  g.nextThrow=0;
  g.spawnDelay=g.incidentIn=999;
  g.players.forEach((p,i)=>Object.assign(p,{inv:0,x:home.x,y:home.y+i*60}));
  return g;
}

test('a moving survivor draws a delayed rock but marking prevents the entire throw',()=>{
  const g=patrol(),z=attacker(g,'tank',350);
  g.input(0,{my:-1});
  g.pings.push({kind:'focus',target:z.id,by:0,ttl:1});
  g.step(.02);
  assert.equal(g.hazards.length,0);
  g.pings=[];
  g.step(.02);
  const [first,second]=g.hazards;
  assert.equal(first.by,z.id);
  assert.ok(second.y<first.y-150);
  assert.ok(second.ttl>first.ttl);
});

test('stacking in concentrated acid draws exactly one smaller aftershock',()=>{
  const g=patrol(),z=attacker(g,'spitter',390);
  g.step(.02);
  assert.equal(g.hazards.length,1);
  const first=g.hazards[0];
  g.step(1.2);
  assert.equal(g.hazards.length,1);
  assert.equal(g.hazards[0].by,z.id);
  assert.ok(g.hazards[0].r<first.r);
  g.step(1.2);
  assert.equal(g.hazards.length,0);
  assert.equal(g.players[0].hp,g.players[0].maxHp-32);
});

test('a howler calls from behind an advancing escort and a mark can still interrupt it',()=>{
  const g=night(),z=attacker(g,'normal',380);
  z.variant='siren';
  g.step(.02);
  assert.ok(!z.wind);
  const escort=attacker(g,'fast',285);
  g.step(.02);
  assert.ok(z.wind);
  g.pings.push({kind:'focus',target:z.id,by:0,ttl:2});
  g.step(1.7);
  assert.ok(!z.wind&&!escort.furious);
});

test('a large squad must move farther out for double salvage later in the siege',()=>{
  const g=night(4);
  g.wave=4;
  Fortress.begin(g);
  const {caches,core}=g.camp;
  const distance=b=>Math.hypot(b.x-core.x,b.y-core.y);
  assert.ok(caches.some(b=>distance(b)>1050&&distance(b)<1500&&b.amount===1));
  assert.ok(caches.some(b=>b.amount===2));
  assert.ok(caches.every(b=>b.amount===1||distance(b)>1500));
});

test('evolved sappers can attack from behind the pack and block automatic repairs',()=>{
  const g=night(1,'endless'),c=g.camp;
  const z=attacker(g,'normal',360);
  z.variant='sapper';
  c.evolution=2;
  g.step(.02);
  assert.ok(!z.wind);
  c.evolution=3;
  g.step(.02);
  assert.ok(z.wind);
  g.step(1.65);
  assert.ok(c.core.acid>0);
  const hp=c.core.hp;
  c.core.spec='specB';
  g.step(.02);
  assert.equal(c.core.hp,hp);
  c.core.acid=0;c.core.pulseAt=0;
  g.step(.02);
  assert.equal(c.core.hp,c.core.maxHp);
});

for(const mode of ['siege','endless']){
  test(mode+' boss enrages at half health and locks one warning per living defender',()=>{
    const g=night(2,mode);
    const z=attacker(g,'boss',300);
    g.step(.02);
    assert.ok(z.enraged);
    assert.equal(g.events.filter(e=>e.type==='rage').length,1);
    assert.equal(g.snapshot().hazards.length,3);
    g.step(.1);
    assert.equal(g.hazards.length,3);
    assert.equal(g.hazards.filter(h=>h.r===87).reduce((sum,h)=>sum+h.structure,0),22);
  });
}

test('an acid volley fans out at a packed pair, locks its impacts and can be dodged',()=>{
  const g=night(2);
  attacker(g,'spitter',420);
  g.step(.02);
  const rings=g.snapshot().hazards;
  assert.equal(rings.length,2);
  assert.ok(rings.every(h=>h.type==='acid'&&h.ttl>1));
  g.players.forEach(p=>{p.x-=180});
  g.step(.4);
  assert.deepEqual(g.hazards.map(h=>h.x),rings.map(h=>h.x));
  g.step(1.2);
  assert.ok(g.players.every(p=>p.hp===p.maxHp));

  const spread=night(2);
  spread.players[1].y+=100;
  attacker(spread,'spitter',420);
  spread.step(.02);
  assert.equal(spread.hazards.length,1);
  spread.step(1.2);
  assert.ok(spread.players[0].hp<spread.players[0].maxHp);
});

test('fast pursuers cut across a moving player unless pinned',()=>{
  function angle(pinned){
    const g=night(),z=attacker(g,'fast',190);
    z.raider=false;z.speed=100;
    if(pinned)z.pinnedUntil=g.t+1;
    g.input(0,{my:1});
    g.step(.02);
    return Math.sin(z.a);
  }
  assert.ok(angle(true)<.1);
  assert.ok(angle(false)>.4);
});

test('a pincer targets a gap between defended approaches and respects the raid cap',()=>{
  const g=night(),c=g.camp;
  g.wave=4;
  c.fronts=[{x:home.x+570,y:home.y,label:'东'},{x:home.x,y:home.y-570,label:'北'},
    {x:home.x,y:home.y+570,label:'南'}];
  g.players[0].x+=115;
  g.input(0,{build:{op:'wall',x:home.x,y:home.y+128}});
  g.step(.25);
  assert.equal(c.buildings.length,2);
  c.group=2;c.nextRaid=0;
  g.step(.02);
  const call=g.events.find(e=>e.type==='pincer');
  assert.equal(call.front,'北');
  assert.ok(g.zombies.some(z=>z.variant==='breaker'&&z.y<home.y-450));
  assert.ok(g.zombies.some(z=>z.y>home.y+450));
  c.group=5;c.nextRaid=0;
  g.step(.02);
  assert.equal(g.events.filter(e=>e.type==='pincer').length,1);
  assert.ok(g.zombies.length<=60);
});
