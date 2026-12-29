'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Game=require('../public/game.js');
const Career=require('../public/career.js');
const Raid=require('../public/raid.js');
const Port=require('../public/port-raid.js');
const Terrain=require('../public/terrain.js');
const Match=require('../public/match.js');

function squad(code,count=1,boss=1,seed=181){
  const g=new Game(()=>(seed=seed*16807%2147483647)/2147483647,'raid');
  g.freeRaid=true;g.sortie=boss;
  const profiles=[];
  for(let i=0;i<count;i++){
    const id=code+i;
    g.add(id,id,'assault');
    const profile=Career.fresh();
    profiles.push(profile);
    Career.bind(g,id,profile);
  }
  g.start();
  for(const p of g.players)p.inv=1e4;
  return {code,game:g,profiles,seats:new Map(profiles.map(p=>[p,{account:{profile:p}}]))};
}
function together(...teams){
  const m=Match.manager();
  for(const team of teams)m.enter(team);
  const step=seconds=>{
    for(let i=0;i<Math.round(seconds*50);i++){
      m.prepare(.02);
      for(const t of teams)t.game.step(.02);
    }
  };
  return {step,m};
}
function move(q,target,dx=0){q.x=target.x+dx;q.y=target.y}
function call(g,p,id){
  g.input(p.id,{raid:{action:'extract',id:String(id)}});
}
test('free port starts without a chapter and each extraction is immediately available by request only',()=>{
  for(const e of Port.exits){
    const {game:g,profiles}=squad('p');
    const p=g.players[0],s=g.snapshot();
    assert.equal(g.plan,null);assert.equal(s.steps,0);assert.equal(s.port.left,720);
    assert.equal(s.port.zones.length,4);
    assert.equal(g.station.kind,'roam');
    assert.equal(s.port.boss.status,'dormant');
    assert(!g.zombies.some(z=>z.lord));
    assert(Terrain.walkable(e.x,e.y,e.r));
    call(g,p,e.id);assert(!g.exitCall);
    move(p,e);g.step(9);
    assert.equal(g.phase,'playing');assert(!g.exitCall);
    call(g,p,e.id);g.step(7.9);
    assert(g.exitCall.progress>.95);
    move(p,Terrain.zones[1]);g.step(.05);
    assert(!g.exitCall);
    move(p,e);call(g,p,e.id);g.step(8);
    assert.equal(g.phase,'won');assert.equal(g.reports.at(-1).ok,true);
    assert(g.reports.at(-1).result.includes(e.name));
    assert.equal(p.raid.status,'safe');
    assert.equal(profiles[0].raid.escaped,1);
    assert.equal(profiles[0].raid.stash.length,6);
    assert.deepEqual(profiles[0].raid.cleared,[]);
    assert.equal(profiles[0].wins,0);assert.equal(profiles[0].xp,0);
    assert(g.zombies.length>0,'a launch need not clear the horde');
  }
});
test('risk regions seed all twelve depots, and every tier has a distinct supply table',()=>{
  const {game:g}=squad('p');
  const byTier=[[],[],[],[]];
  for(const box of g.loot){
    const p=g.players[0];
    const n=g.raidDrops.length;
    assert.equal(box.risk,Port.riskAt(box));assert(!box.opened);
    move(p,box);g.input(p.id,{search:true});g.step(1.1);
    assert(box.opened);
    const loot=g.raidDrops.slice(n).map(d=>d.item);
    assert.equal(loot.filter(i=>Raid.guns[i.key]).length,1);
    assert.equal(loot.some(i=>['chip','gold','core'].includes(i.key)),box.risk>=3);
    byTier[box.risk-1].push(loot.reduce((a,v)=>a+Raid.value(v),0));
  }
  assert.equal(byTier.flat().length,12);
  const means=byTier.map(v=>v.reduce((n,k)=>n+k,0)/v.length);
  assert(means.every((m,i)=>!i||m>means[i-1]));
  assert.equal(g.wave,1);assert.equal(g.reports.length,0);
});
test('a depot is consumed only once and the next shared supply beacon vanishes on pickup',()=>{
  const a=squad('a'),b=squad('b'),{step}=together(a,b);
  const g=a.game,h=b.game,box=g.loot[2];
  assert.equal(g.port,h.port);assert.equal(g.loot,h.loot);
  assert.equal(g.snapshot().port.squads,2);
  for(const game of [g,h]){
    const p=game.players[0];move(p,box);
    game.input(p.id,{search:true});
  }
  step(1.1);
  assert.equal(g.players[0].searches+h.players[0].searches,1);
  assert.equal(h.raidDrops.length,3);
  const gun=g.raidDrops[0];
  for(const q of [b,a])q.game.input(q.game.players[0].id,{raid:{action:'take',id:gun.id}});
  assert.equal(h.players[0].raid.bag.length,3);
  assert.equal(g.players[0].raid.bag.length,2);
  g.port.nextDrop=g.t;
  step(.1);
  assert.equal(g.snapshot().port.signal.name,h.snapshot().port.signal.name);
  assert.equal(h.port.signal.room,box.room);
  assert(box.airdrop&&box.alarm&&!box.opened);
  h.input(h.players[0].id,{search:true});step(1.1);
  assert.equal(g.port.signal,null);assert.equal(g.raidDrops.length,7);
  assert.equal(new Set(g.raidDrops.map(d=>d.id)).size,g.raidDrops.length);
});
test('a contested extraction loses progress, then its cooldown and simulation survive the host squad boarding',()=>{
  const a=squad('a',2),b=squad('b'),{step}=together(a,b);
  const g=a.game,h=b.game,e=g.port.exits[2],[p,distant]=g.players,rival=h.players[0];
  move(p,e);call(g,p,e.id);step(4);
  assert(g.exitCall.progress>.49);assert(h.snapshot().port.exits[2].active);
  move(rival,e,44);step(9);
  assert.equal(g.phase,'playing');assert.equal(g.exitCall.progress,0);
  assert(g.snapshot().port.exits[2].contested);
  move(rival,Terrain.zones[2]);step(8);
  assert.equal(g.phase,'won');assert.equal(h.phase,'playing');
  assert.equal(p.raid.status,'safe');assert.equal(distant.raid.status,'lost');
  assert.equal(h.raidDrops.length,2);
  move(rival,e);
  call(h,rival,e.id);assert(!h.exitCall);
  step(15.1);assert(h.worldTick);
  call(h,rival,e.id);step(8);
  assert.equal(h.phase,'won');assert.equal(rival.raid.status,'safe');
});
test('infected movement, attacks and variant windups resolve once for every squad under one world tick',()=>{
  const a=squad('a'),b=squad('b'),{step}=together(a,b),g=a.game,h=b.game;
  const q=h.players[0];q.inv=0;
  const z={id:221,type:'normal',variant:'fuse',hp:2,maxHp:2,r:16,speed:50,a:0};
  move(z,q,33);z.wind={ttl:.8,x:z.x,y:z.y};
  g.zombies.push(z);step(.44);
  assert(z.wind.ttl>.35);assert.equal(q.hp,q.maxHp);
  step(.38);assert(!h.zombies.includes(z));assert(q.hp<q.maxHp);
  assert.equal(g.players[0].hp,g.players[0].maxHp);
  assert(h.events.some(e=>e.type==='hurt'&&e.target===q.id));
});
test('nearby rival gunfire is visible once with local event ids; squad information stays private',()=>{
  const a=squad('a'),b=squad('b'),c=squad('c'),{step}=together(a,b,c);
  const g=a.game,h=b.game,k=c.game,p=g.players[0],q=h.players[0];
  move(p,Port.exits[0]);move(q,p,78);move(k.players[0],Port.exits[1]);
  const before=h.serial;
  g._event('shot',p,p.id,q.id,q).weapon='lynx';
  g._event('ping',p,p.id);
  step(.2);
  assert.equal(g.events.filter(e=>e.type==='shot').length,1);
  const shots=h.events.filter(e=>e.type==='shot');
  assert.equal(shots.length,1);
  assert(shots[0].id>before);
  assert.equal(shots[0].weapon,'lynx');assert.equal(shots[0].x2,q.x);
  assert(!h.events.some(e=>e.type==='ping'));
  assert(!k.events.some(e=>e.type==='shot'));
});
test('each optional lair is activated only by approach; kills and trophies persist for the port, clears for the killing squad',()=>{
  for(let id=1;id<=4;id++){
    const a=squad('a',1,id),b=squad('b',1,5-id),{m,step}=together(a,b);
    const g=a.game,h=b.game,q=h.players[0];
    step(.1);assert.equal(h.port.boss.status,'dormant');
    assert.equal(h.sortie,id);
    move(q,g.port.boss,235);step(.1);
    const boss=g.zombies.find(z=>z.lord);
    assert(boss);assert.equal(boss.lord,id);
    assert.equal(g.station.lord,h.station.lord);
    const c=squad('c',1,id);m.enter(c);
    assert.equal(c.game.station.lord,g.station.lord);
    assert.equal(c.game.port.boss.status,'active');
    if(id===1){for(const pod of [...h.zombies].filter(z=>z.vessel))h._damage(pod,q,100);step(.1)}
    if(id===2)boss.open=h.t+4;
    if(id===3){
      move(q,h.station.lord.pad);step(.08);
      move(q,g.port.boss,260);step(.04);
      assert(h.snapshot().station.lord.weak);
      assert(!g.snapshot().station.lord.weak);
      g._damage(boss,g.players[0],1000);
      assert.equal(g.port.boss.status,'active');
    }
    if(id===4)h.pings.push({kind:'focus',by:q.id,target:boss.id,ttl:4});
    h._damage(boss,q,1000);step(.04);
    assert.equal(g.port.boss.status,'dead');
    assert.equal(g.station.kind,'roam');assert.equal(g.phase,'playing');
    assert.equal(g.raidDrops.filter(d=>d.item.key==='trophy'+id).length,1);
    const [e,f]=g.port.exits;
    move(g.players[0],e);move(q,f);call(g,g.players[0],e.id);call(h,q,f.id);step(8);
    assert.deepEqual(a.profiles[0].raid.cleared,[]);
    assert.deepEqual(b.profiles[0].raid.cleared,[id]);
  }
});
test('deadline overrides unfinished boarding and shares no launch with a remote or downed player',()=>{
  const {game:g,profiles}=squad('a');
  const p=g.players[0],e=g.port.exits[1];
  move(p,e);g.t=Port.limit-4;call(g,p,e.id);g.step(5);
  assert.equal(g.phase,'lost');assert.equal(g.failure,'timeout');
  assert.equal(p.raid.status,'lost');assert(!profiles[0].raid.escaped);
  assert.equal(g.reports.at(-1).ok,false);
});
