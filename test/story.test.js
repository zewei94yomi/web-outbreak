'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const Game=require('../public/game.js');
const Terrain=require('../public/terrain.js');

function start(mode='survival',size=1){
  let seed=177;
  const g=new Game(()=>(seed=seed*16807%2147483647)/2147483647,mode);
  Object.keys(Game.ROLES).slice(0,size).forEach((role,id)=>g.add(id,role,role));
  g.start();
  g.zombies=[];
  g.nextFlank=g.spawnDelay=g.incidentIn=500;
  return g;
}
function stand(p,s,offset=0){p.x=s.x+offset;p.y=s.y}
function leg(g,kind){
  g.plan=[g.plan[0],{kind,duration:36,fort:Terrain.forts[0]}];
  if(kind!=='extract')g.plan.push({kind:'extract'});
  g.loot.find(b=>b.room===g.station.room).opened=true;
  g.step(.025);
  return g.station;
}
function vote(g,id,pick,serial=g.station.serial){
  g.input(id,{order:{serial,pick}});
}
test('briefings and resolved reports follow the actual route, not the previous objective',()=>{
  for(const mode of ['survival','convoy']){
    const g=start(mode),s=g.station;
    const room=Terrain.rooms.find(r=>r.id===s.room);
    assert.match(s.story.line,/七号诊所/);
    assert(s.story.line.includes(room.name));
    assert.equal(s.decision,null);
    const next=leg(g,'battery');
    assert(next.story.line.includes('电池'));
    assert.equal(s.result,g.events.find(e=>e.type==='secured').result);
    assert.equal(s.result,g.reports.at(-1).result);
    assert.equal(s.story.title,g.reports.at(-1).name);
    assert.notEqual(s.story.title,next.story.title);
  }
});

test('a live ballot survives a handoff, rejects stale votes, tallies only active players, and pays once',()=>{
  const g=start('convoy',3),s=g.station;
  g.step(5.95);
  assert.equal(s.decision,null);
  vote(g,1,1);
  g.step(.1);
  const saved=g.snapshot().station.decision;
  assert.deepEqual(saved.counts,[0,0]);
  vote(g,0,1);
  vote(g,1,'1');
  g.step(.025);
  assert.deepEqual(s.decision.counts,[0,1]);
  const next=leg(g,'rescue');
  vote(g,1,1,s.serial);
  g.step(.025);
  assert.deepEqual(next.decision.counts,[0,1]);
  g.setConnected(2,false);
  vote(g,1,1);
  g.step(.025);
  assert.equal(next.decision.selected,1);
  assert.equal(next.manifest,'血清 8 箱');
  assert(g.zombies.length);
  assert.equal(g.events.find(e=>e.type==='decision').result,next.decision.result);
  vote(g,0,0);
  g.step(.1);
  assert.equal(next.decision.selected,1);
  assert.equal(next.manifest,'血清 8 箱');
  assert.equal(g.events.filter(e=>e.type==='decision').length,1);
  assert.deepEqual(saved.counts,[0,0]);
  assert.deepEqual(saved.votes,{});
});

test('ties and abstention resolve without blocking play or duplicating supplies',()=>{
  for(const timeout of [true,false]){
    const g=start('survival',2);
    g.players.forEach(p=>p.kits=0);
    g.step(6.1);
    if(!timeout){
      vote(g,0,1);
      vote(g,1,0);
    }
    g.step(timeout?11:.1);
    assert.equal(g.station.decision.selected,0);
    g.step(.5);
    assert.deepEqual(g.players.map(p=>p.kits),[1,1]);
  }
});

test('the chapter three order affects its own gate or truck once even if the squad has already arrived',()=>{
  for(const mode of ['survival','convoy']){
    const g=start(mode);
    g.wave=3;
    const van=mode==='convoy';
    const s=leg(g,van?'escort':'siege');
    g.step(6);
    vote(g,0,0);
    g.step(.1);
    assert.equal(s.decision.selected,0);
    if(van)assert.equal(s.duration,28);
    else assert.equal(s.integrity,130);
  }
});

test('marking near evacuees silences the radio, a remote ping or missed window calls a flank once',()=>{
  for(const ok of [true,false]){
    const g=start('survival',2),[a,b]=g.players,s=leg(g,'rescue');
    stand(a,s);
    stand(b,Terrain.zones[0]);
    g.input(0,{ping:true});
    g.step(1.7);
    assert(s.alertActive);
    assert.equal(a.pingCd,0);
    assert.match(s.tip,/尖啸/);
    g.input(1,{ping:true});
    g.step(1);
    assert(s.alertActive);
    a.skillCd=10;
    if(ok)g.input(0,{ping:true});
    g.step(ok?.05:2.9);
    assert.equal(s.alertActive,false);
    assert.equal(g.reports.at(-1).ok,ok);
    assert.equal(g.reports.at(-1).name,'切断尖啸');
    if(ok)assert(a.skillCd<5);
    else assert(g.zombies.length);
    g.zombies=[];
    g.step(9);
    assert.equal(g.reports.filter(r=>r.name==='切断尖啸').length,1);
    assert.equal(s.manifest,'已接应 0 人');
    assert.equal(s.done,false);
    // A missed intercept draws attackers, it cannot subtract a living
    // person. Only people who physically boarded enter the manifest.
    for(const p of g.players)stand(p,s.exit);
    for(let i=0;i<300&&!s.done;i++){g.zombies=[];g.step(.05)}
    assert.equal(s.saved,2);
    assert.equal(s.manifest,'已接应 2 人');
  }
});

test('an escort already following the truck can respond immediately even if their combat mark was cooling down',()=>{
  const g=start('convoy'),s=leg(g,'escort'),p=g.players[0];
  while(!s.alertActive&&g.t<10){
    stand(p,s);
    p.pingCd=Game.PING_CD;
    g.step(.025);
  }
  assert(s.alertActive);
  assert.equal(p.pingCd,0);
  g.input(0,{ping:true});
  g.step(.025);
  assert.equal(s.alertActive,false);
  assert(g.reports.at(-1).ok);
  assert.equal(g.reports.at(-1).name,'切断尖啸');
  assert(p.pingCd>2);
});

test('a gunshot inside the assigned warehouse attracts pursuers and forfeits the quiet bonus',()=>{
  const g=start(),p=g.players[0],s=g.station;
  const initial=g.parts;
  stand(p,s);
  g.input(0,{fire:true,ax:1});
  g.step(.05);
  assert(g.zombies.length);
  leg(g,'scan');
  assert.match(s.result,/追兵/);
  assert.equal(g.parts,initial);
});

test('opening a silent crate at the parts cap reports the cap instead of an unearned extra part',()=>{
  const g=start(),s=g.station;
  g.parts=12;
  leg(g,'scan');
  assert.equal(g.parts,12);
  assert.match(s.result,/零件已满/);
});

test('sampling has a visible dodge window, and a moving operator gets an extra part',()=>{
  const g=start(),p=g.players[0],s=leg(g,'scan');
  const initial=g.parts;
  for(let i=0;i<3;i++){
    stand(p,s);
    g.step(.1);
    assert(g.hazards.some(h=>h.type==='acid'&&h.ttl>1));
    stand(p,s,75);
    g.step(2.45);
  }
  assert.equal(p.hp,p.maxHp);
  assert.equal(g.parts,initial+3);
  assert.match(s.result,/无伤/);
});

test('battery discharge follows the carrier only, with one fixed, telegraphed impact per burst',()=>{
  const g=start('convoy',2),[a,b]=g.players,s=leg(g,'battery');
  stand(a,s);
  g.input(1,{fire:true,ax:1});
  g.step(.1);
  assert.equal(s.carrier,0);
  assert.equal(g.hazards.length,0);
  g.input(0,{fire:true,ax:1});
  g.step(.35);
  assert(s.arcActive);
  assert.equal(g.hazards.length,1);
  const h=g.hazards[0];
  assert.equal(h.x,a.x);
  assert(h.ttl>1);
  stand(b,s);
  stand(a,s,40);
  g.step(3.3);
  assert(s.done);
  assert.equal(s.arcActive,false);
  assert(!s.result.includes('电芯完好'));
});

test('final vote changes loading time and manifests, with hazards and support from the people saved',()=>{
  for(const pick of [0,1]){
    const g=start('convoy'),p=g.players[0];
    g.wave=5;
    g.dispatch.count=12;
    g.step(6.1);
    vote(g,0,pick);
    g.step(.025);
    const s=leg(g,'extract');
    assert.equal(s.duration,pick?30:18);
    stand(p,s);
    p.inv=100;
    g.step(s.duration*.15);
    assert(g.hazards.some(h=>h.r===88&&h.ttl>0));
    for(let i=0;i<400&&s.progress<.48;i++)g.step(.05);
    g.step(.1);
    assert(g.strikes.length);
    g.step(35);
    assert.equal(g.phase,'won');
    assert.equal(s.manifest,pick?'血清 16 箱':'血清 12 箱');
    assert.equal(g.reports.at(-1).result,s.result);
  }
});
