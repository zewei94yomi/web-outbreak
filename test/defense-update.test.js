'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Game=require('../public/game.js'),Fort=require('../public/fortress.js'),cp=require('../public/checkpoint.js');
const issue=(g,op,x=1984,y=1280)=>{g.input('1',{build:{op,x,y}});g.step(.27)};
function start(mode='endless'){
  let seed=177;
  const g=new Game(()=>(seed=seed*16807%2147483647)/2147483647,mode);
  g.add('1','solo','assault');g.start();
  if(mode!=='convoy')issue(g,'core');
  return g;
}
for(const mode of ['siege','endless'])for(const phase of ['day','dusk','night']){
  test(mode+' walls hold until broken at '+phase,()=>{
    const g=start(mode),p=g.players[0];
    issue(g,'wall',2112);g.step(3.6);
    const wall=g.camp.buildings[1],z=g.zombies[0];
    if(phase!=='day'){g.camp.left=phase==='night' ? .01 : 12;g.step(.02)}
    g.camp.nextRaid=g.spawnDelay=g.incidentIn=999;
    Object.assign(p,{inv:0,x:2000,y:1280});
    Object.assign(z,{x:2212,y:1280,variant:null});g.zombies=[z];
    g.step(5);
    assert.equal(g.camp.phase,phase);
    assert(z.x>2140&&wall.hp>0&&wall.hp<wall.maxHp);
    Fort.damage(g,wall,999,z.id);g.step(2.4);
    assert(z.x<2112);
  });
}

for(const wave of [2,4])test('convoy chapter '+wave+' rewards either scouting or accompanying the shipment',()=>{
  for(const scout of [true,false]){
    const g=start('convoy'),p=g.players[0];
    g.wave=wave;
    g.plan=[g.plan[0],{kind:'escort',duration:40},{kind:'extract'}];
    g.loot.find(b=>b.room===g.station.room).opened=true;
    g.zombies=[];g.spawnDelay=g.incidentIn=999;g.step(.025);
    const s=g.station;
    assert.equal(s.junction,'open');
    g.parts=0;p.reserve=0;p.inv=100;g.spawnDelay=g.incidentIn=999;
    if(scout){p.x=s.aux.x;p.y=s.aux.y;g.step(1.5)}
    for(let i=0;i<190&&s.progress<.55;i++){
      p.x=s.x;p.y=s.y;g.step(.2);
    }
    assert.equal(s.junction,scout?'express':'depot');
    assert.equal(g.parts,scout?0:2);
    assert.equal(p.reserve,scout?0:p.mag);
    assert(s.progress>=.55&&!s.stalled);
    assert(scout?s.duration<40:s.duration>40);
    assert(scout||s.shoulder);
    assert.equal(g.reports.filter(r=>['闸门断电','经停补给线'].includes(r.name)).length,1);
  }
});

test('one shared crew works on at most three sites, charging for each visit and observing cooldown and reach',()=>{
  const g=start(),c=g.camp;c.materials=36;
  for(const x of [1856,1920,2048,2112])issue(g,'wall',x);
  issue(g,'tower',1984,1408);
  const walls=c.buildings.filter(b=>b.type==='wall'),tower=c.buildings.find(b=>b.type==='tower');
  for(const [i,b] of walls.entries())b.hp=10+i*10;
  tower.ammo=0;
  assert.equal(Fort.workload(c).worst,walls[0]);
  const before=c.materials;
  issue(g,'service');issue(g,'supply');
  assert.equal(c.repairs,3);assert.equal(c.materials,before-3);assert.equal(walls[3].hp,40);
  assert.equal(tower.ammo,0);assert(g.snapshot().camp.serviceLeft>0);
  g.spawnDelay=999;g.step(10);g.players[0].x=2410;issue(g,'supply');assert.equal(tower.ammo,0);
  g.players[0].x=2000;issue(g,'supply');
  assert.equal(tower.ammo,tower.capacity);assert.equal(c.materials,before-4);
});

test('previous night determines day six contract, with persisted decline and exactly one payout',()=>{
  const code='123456ABCDEF';
  for(const kind of ['breach','ammo','quiet','patrol']){
    const g=start(),c=g.camp;
    issue(g,'tower',2112);
    if(kind==='breach')c.lastWatch='lost';
    if(kind==='patrol')c.hitLastNight=true;
    if(kind==='ammo')c.buildings[1].ammo=0;
    g.wave=5;g._beginWave();g.step(.05);
    assert.equal(c.job.kind,kind);assert.equal(g.snapshot().camp.job.status,'open');
    const clone=cp.restore(cp.record(g,code),code);
    issue(clone,'decline');
    assert.equal(cp.restore(cp.record(clone,code),code).camp.job.status,'declined');
    if(kind!=='breach')continue;
    c.core.hp=100;issue(g,'wall',1920);
    assert.equal(c.job.status,'earned');
    c.left=.01;g.step(.03);assert.equal(c.job.status,'paid');
    assert.equal(c.core.hp,205);
    const h=cp.restore(cp.record(g,code),code);h.step(.2);
    assert.equal(h.camp.core.hp,205);assert.equal(h.camp.job.status,'paid');
  }
});

test('dawn contracts are achievable even when no alarm warehouse restocked',()=>{
  for(const kind of ['ammo','quiet','patrol']){
    const g=start(),c=g.camp,p=g.players[0];
    issue(g,'tower',2112);
    if(kind==='patrol')c.hitLastNight=true;
    if(kind==='ammo')c.buildings[1].ammo=0;
    for(const b of g.loot)b.alarm=false;
    g.wave=5;g._beginWave();g.spawnDelay=g.incidentIn=999;
    assert.equal(c.job.kind,kind);
    if(kind==='patrol'){
      const cache=c.caches[0];cache.amount=3;
      p.x=cache.x;p.y=cache.y;g.step(.04);
    }else{
      assert.equal(c.job.task,'搜一座仓库');
      const box=g.loot.find(b=>!b.opened&&b.weapon);
      p.x=box.x;p.y=box.y;g.input('1',{search:true});g.step(1.2);
    }
    assert.equal(c.job.status,'earned');
    p.plates=p.reserve=0;c.left=.01;
    g.step(.02);
    assert.equal(c.job.status,'paid');
    if(kind==='ammo')assert.equal(c.buildings[1].ammo,Math.ceil(c.buildings[1].capacity/2));
    if(kind==='quiet')assert.equal(p.plates,25);
    if(kind==='patrol')assert.equal(p.reserve,p.mag);
  }
});
