'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Game=require('../public/game.js');
const Career=require('../public/career.js');
const Checkpoint=require('../public/checkpoint.js');
const Terrain=require('../public/terrain.js');

function squad(n=1,mode='survival',load=()=>Career.fresh()){
  let seed=177;
  const g=new Game(()=>(seed=seed*16807%2147483647)/2147483647,mode);
  const profiles=[],pays=[];
  for(let id=0;id<n;id++){
    const profile=load(id);
    profiles.push(profile);
    g.add(id,'队员'+id,'assault');
    assert(Career.bind(g,id,profile,(_,pay)=>pays.push(pay)));
  }
  g.start();g.zombies=[];
  g.spawnDelay=g.incidentIn=g.nextFlank=999;
  return {g,profiles,pays};
}
function gear(key){
  const profile=Career.fresh();
  profile.xp=Career.xpFor(15);
  profile.gear[key]=3;
  Career.equip(profile,key);
  return profile;
}
function stationLoot(g){
  assert.equal(g.station.kind,'loot');
  g.loot.find(b=>b.room===g.station.room).opened=true;
  g.step(.02);
}
function near(p,site,dx=0){
  p.x=site.x+dx;p.y=site.y;
}
function open(g,b=g.chests[0]){
  g.input(0,{chest:b.id});
  g.step(1.38);
}
function night(g){
  g.camp.left=.01;g.step(.02);
  g.zombies=[];g.camp.nextRaid=g.spawnDelay=g.incidentIn=999;
}
function dawn(g){
  g.camp.left=.01;g.step(.02);
  assert.equal(g.phase,'break');
}

test('career level, owned gear and prices enforce the per-route limits',()=>{
  const p=Career.fresh();
  assert.equal(Career.level(p),1);
  assert.equal(Career.level({xp:1e9}),30);
  assert(!Career.upgrade(p,'plating'));
  assert(!Career.equip(p,'plating'));
  p.credits=1000;
  for(const key of ['__proto__','constructor','toString',null,{},['falcon'],'bore']){
    assert(!Career.equip(p,key));assert(!Career.upgrade(p,key));
  }
  p.xp=Career.xpFor(9);
  assert.equal(Career.level(p),9);
  const start=p.credits;
  for(const cost of [36,92,210]){
    assert.equal(Career.price(p,'bore'),cost);
    assert(Career.upgrade(p,'bore'));
  }
  assert.equal(p.credits,start-36-92-210);
  assert.equal(Career.price(p,'bore'),0);
  assert(!Career.upgrade(p,'bore'));
  assert(Career.equip(p,'bore'));
  assert.deepEqual(Career.normalize(JSON.parse(JSON.stringify(p))),p);
  const bad=Career.normalize({credits:-4,xp:Infinity,gear:{bore:3,plating:100},equipped:'bore',receipts:[null]});
  assert.equal(bad.equipped,'falcon');
  assert.equal(bad.gear.bore,0);
  assert.equal(bad.gear.plating,3);
  assert.equal(bad.credits,0);
});

test('loadout uses one immutable kit per run, even on role changes, reconnects and quick joins',()=>{
  const {g,profiles:[profile]}=squad(1,'survival',()=>gear('plating'));
  const p=g.players[0];
  assert.equal(p.maxHp,100+18+6);
  p.hp-=31;
  g.setConnected(0,false);
  g.setConnected(0,true);
  assert(Career.bind(g,0,profile));
  assert.equal(p.hp,p.maxHp-31);
  g.add(1,'晚到','medic');assert(Career.bind(g,1,gear('coil')));
  assert.equal(g.players[1].skillMax,17);
  const snap=g.snapshot();
  snap.players[0].run.rank=0;
  assert.equal(p.run.rank,3);
  assert.equal(JSON.stringify(snap).includes('"receipts"'),false);
  assert.equal(JSON.stringify(g).includes('"equipped":"plating"'),false);
  Career.equip(profile,'falcon');
  assert.equal(p.run.gear,'plating');
  g.deadline=.01;g.step(.025);g.regroup();
  assert(!p.run);assert(g.setRole(0,'guard'));assert(g.start());
  assert.equal(p.run.gear,'falcon');assert.equal(p.maxHp,136);
});

test('field kit stats affect actual aim, tactical reloads, marked fire and teammate recovery',()=>{
  const {g}=squad(4,'survival',i=>gear(['falcon','loader','bore','medic'][i]));
  const [scope,loader,marked,helper]=g.players;
  const z={id:999,type:'tank',hp:40,maxHp:40,x:scope.x+340,y:scope.y,r:20,a:0,speed:0};
  g.zombies=[z];
  assert.equal(g._lock(scope).target,z);
  assert.equal(g._target(scope,310,false),null);
  loader.ammo=0;loader.reload=.8;loader.reserve=5;
  g.input(1,{dash:true});
  g.step(.025);assert.equal(loader.ammo,5);assert(!loader.reserve&&!loader.reload);
  g.pings=[{kind:'focus',target:z.id,by:marked.id,ttl:4}];
  marked.skillCd=10;
  g._damage(z,marked,1);
  assert.equal(marked.skillCd,8.65);
  g._damage(z,marked,1);
  assert.equal(marked.skillCd,8.65);
  g.zombies=[];
  near(helper,{x:2000,y:1750});near(scope,helper);
  near(marked,helper);
  scope.hp=0;
  g.step(.84);
  assert(scope.hp>0);
  assert.equal(scope.plates,24);
  assert.equal(marked.revives,1);assert.equal(helper.revives,1);
});

test('mission crate grants each connected teammate cargo once and requires a real approach',()=>{
  const {g}=squad(4);
  const [p,q]=g.players;
  const room=Terrain.rooms.find(r=>r.id===g.station.room);
  near(p,room.cache);
  g.plan=[g.plan[0],{kind:'loot'}];
  stationLoot(g);
  const b=g.chests[0];
  assert.equal(b.tier,1);assert.equal(b.need,1);
  assert(Terrain.walkable(b.x,b.y,18));assert.equal(Career.nearby(g,p),b);
  assert.equal(Career.nearby(g,q),null);
  g.input(1,{chest:b.id});
  g.input(0,{chest:String(b.id)});
  g.input(0,{chest:-b.id});
  g.step(.3);
  assert(!b.armed);
  g.input(0,{chest:b.id});
  g.input(0,{});
  g.step(.2);assert(b.armed&&b.progress>0);
  const before=g.snapshot().chests[0];
  g.step(1.2);assert(g.chests.length===0);
  assert(before.progress<.25);
  for(const pl of g.players){
    assert.equal(pl.run.cargo,8);assert.equal(pl.run.chests,1);
    g.input(pl.id,{chest:b.id});
  }
  g.step(.05);
  assert(g.events.some(e=>e.type==='chest'&&e.credits===8&&e.bonus));
  assert.equal(p.run.chests,1);
});

test('two-person seal pauses without a partner, permits a late arrival or sole survivor',()=>{
  const {g}=squad(2);
  const [p,q]=g.players;
  g.plan=[g.plan[0]];
  stationLoot(g);const b=g.chests[0];
  assert.equal(g.phase,'break');
  assert.equal(b.need,2);
  assert.equal(Career.nearby(g,p),null);
  const left=b.left;g.step(.5);assert.equal(b.left,left);
  g.input(0,{vote:g.choices[0]});g.input(1,{vote:g.choices[0]});g.step(.61);
  g.zombies=[];g.spawnDelay=100;
  near(q,{x:760,y:490});
  open(g,b);
  assert(b.armed&&b.progress===0);
  near(q,b);
  g.step(.3);assert(b.progress>0);
  g.setConnected(1,false);g.step(1.12);
  assert.equal(b.need,1);assert.equal(g.chests.length,0);
  assert.equal(p.run.cargo,22);
  assert.equal(q.run.cargo,0);
  assert(p.run.bonus);
});

test('rare crates fill distinct capped upgrades without reviving downed teammates',()=>{
  const {g}=squad(2);
  const [p,q]=g.players;
  const {skillMax,reloadMax}=p;
  q.hp=0;
  near(q,{x:760,y:490});
  for(let i=0;i<10;i++){
    const chest={id:++g.serial,x:p.x,y:p.y,r:85,tier:3,credits:22,
      name:'特勤密箱',left:24,armed:false,progress:0};
    g.chests.push(chest);
    open(g,chest);
    assert.equal(q.hp,0);
  }
  for(const player of [p,q]){
    assert.equal(player.run.speed,3);
    assert.equal(player.run.reload,3);
    assert.equal(player.run.cell,3);
    assert(player.skillMax<skillMax&&player.reloadMax<reloadMax);
    assert.equal(player.run.cargo,220);
    assert.equal(player.run.chests,10);
  }
});

test('a lost crate expires, while a completed chapter banks half and loss destroys only the remainder',()=>{
  const {g,pays,profiles:[profile]}=squad();
  g.plan=[g.plan[0],{kind:'loot'},{kind:'loot'}];
  stationLoot(g);g.chests[0].left=.05;g.step(.1);
  assert(!g.chests.length);
  stationLoot(g);open(g);
  assert(!profile.credits);
  stationLoot(g);
  const r=g.players[0].run;
  assert.equal(r.banked,16);assert.equal(r.cargo,4);
  assert.equal(profile.chests,1);assert.equal(profile.credits,r.banked);
  assert.equal(pays.length,1);
  g.input(0,{vote:g.choices[0]});g.deadline=.01;g.step(.05);
  assert.equal(g.phase,'lost');
  assert.equal(r.lost,4);assert.equal(r.cargo,0);assert.equal(profile.credits,16);
  g.step(1);assert.equal(pays.length,1);
});

test('extraction cashes out the full balance, updates highest cleared sortie, and preserves earlier wins',()=>{
  const {g,pays,profiles:[profile]}=squad();
  g.plan=[g.plan[0],{kind:'extract'}];g.sortie=3;
  stationLoot(g);open(g);
  near(g.players[0],g.station);
  g.station.progress=.99999;g.step(.04);
  assert.equal(g.phase,'won');
  assert.equal(g.snapshot().sortie,3);
  assert.equal(pays[0].cleared,3);
  assert.equal(profile.credits,8+12+40+45);
  assert.equal(profile.wins,1);assert.equal(profile.cleared,3);
  assert.equal(g.players[0].run.cargo,0);
  Career.settle(g);assert.equal(profile.wins,1);
  g.sortie=0;g.start();g.sortie=1;g.zombies=[];
  g.plan=[g.plan[0],{kind:'extract'}];stationLoot(g);
  near(g.players[0],g.station);
  g.station.progress=.99999;g.step(.02);
  assert.equal(profile.wins,2);assert.equal(profile.cleared,3);
});

test('endless checkpoint keeps the crate but never stores a profile or awards a night twice',()=>{
  const {g,profiles:[profile]}=squad(1,'endless');
  const code='ABCDEF123456';
  g.input(0,{build:{op:'core',x:1984,y:1280}});g.step(.25);
  const b=g.chests[0];g.input(0,{chest:b.id});g.step(.4);
  const file=Checkpoint.record(g,code);
  assert(!file.data.includes('"receipts"'));
  g.step(1);night(g);dawn(g);
  assert.equal(profile.chapters,1);assert.equal(profile.chests,1);
  const saved=Career.normalize(profile);
  for(const day of [false,true]){
    const h=Checkpoint.restore(file,code,day);
    assert(Career.bind(h,0,saved));
    assert(h.chests[0].progress>0);h.step(1);
    night(h);dawn(h);
    assert.deepEqual(saved,profile);
    assert(!h.players[0].run.cargo);
  }
});
