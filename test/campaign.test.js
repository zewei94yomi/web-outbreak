'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Game=require('../public/game.js');
const Campaign=require('../public/campaign.js');
const Terrain=require('../public/terrain.js');
const Evacuees=require('../public/evacuees.js');

function play(sortie,roles=['assault'],mode='survival'){
  let seed=177;
  const g=new Game(()=>(seed=seed*16807%2147483647)/2147483647,mode);
  g.sortie=sortie;
  roles.forEach((role,id)=>g.add(id,role,role));
  g.start();
  g.zombies=[];
  g.spawnDelay=g.nextFlank=g.incidentIn=g.dispatch.at=500;
  return g;
}
function stand(p,s){p.x=s.x;p.y=s.y}
function rescue(g,abandon=false){
  const p=g.players[0];
  g.loot.find(b=>b.room===g.station.room).opened=true;
  g.step(.025);
  const s=g.station;
  g.dispatch.alert={done:true};
  assert.equal(s.kind,'rescue');
  const v=s.civilians[1];
  assert.equal(v.hp,Math.ceil(v.maxHp/2));
  assert.match(s.challenge,/带伤/);
  stand(p,s);
  g.step(.1);
  if(abandon)Evacuees.hurt(g,v,999,1);
  stand(p,s.exit);
  for(let n=0;n<330&&!s.done;n++){
    g.zombies=[];
    g.step(.05);
  }
  assert(s.done);
  return s;
}

test('sortie selection requires the previous clear and rejects malformed or out-of-range IDs',()=>{
  assert.equal(Campaign.stages.length,5);
  for(let cleared=0;cleared<=4;cleared++){
    Campaign.stages.forEach(({name,desc,rule},id)=>{
      assert(name&&desc&&rule);
      assert.equal(Campaign.allowed({cleared},id),id<=cleared+1);
    });
  }
  for(const id of [null,undefined,NaN,1.5,'2',[],true,-1,5,Infinity])assert(!Campaign.allowed({cleared:4},id));
  assert(!Campaign.allowed({cleared:'4'},3));
  assert(Campaign.allowed(null,1));
  assert(Campaign.allowed(null,0));
});

test('the stage deck keeps the voted opener, the set piece and the evacuation chain intact',()=>{
  const base=['loot','battery','relay','siege','radio','hunt','extract'].map(kind=>({kind}));
  for(const sortie of [1,2,3,4]){
    const out=Campaign.plan({mode:'survival',wave:5,sortie},base);
    assert.equal(out[0],base[0]);
    assert.deepEqual(out.slice(3),base.slice(3));
    const priority=['','rescue','battery','scan','rescue'][sortie];
    assert(out.some(v=>v.kind===priority));
    if(sortie===4)assert(out.some(v=>v.kind==='battery'));
  }
  assert.equal(base[1].kind,'battery');
  assert.equal(Campaign.plan({mode:'survival',wave:1,sortie:0},base),base);
  for(const g of [play(0),play(4,['assault'],'convoy'),play(5)]){
    assert.equal(g.scenario,undefined);
    assert.equal(g.snapshot().station.challenge,undefined);
  }
});

test('a full medical evacuation restores skills, and partial success earns no all-clear bonus',()=>{
  for(const abandon of [true,false]){
    const g=play(1);
    g.players[0].skillCd=45;
    const s=rescue(g,abandon);
    assert.equal(s.saved,abandon?1:2);
    assert.equal(g.players[0].skillCd===0,!abandon);
  }
});

test('real gunfire builds noise once per round, silence, emplacements and turrets do not draw shells',()=>{
  const g=play(2),p=g.players[0];
  g.input(p.id,{ax:1,fire:true});
  g.step(.025);
  assert.equal(g.scenario.noise,10);
  g._event('shot',p,p.id).heavy=true;
  g._event('shot',p,p.id).weapon='turret';
  g.input(p.id,{fire:false});
  g.step(.3);
  assert.equal(g.scenario.noise,10);
  g.step(.65);
  assert.equal(g.scenario.noise,0);
  g.input(p.id,{ax:1,fire:true});
  g.step(1.35);
  g.input(p.id,{fire:false});
  assert.equal(g.hazards.length,1);
  const h=g.hazards[0];
  assert.equal(h.type,'blast');
  assert.equal(h.x,p.x);
  assert(h.ttl>1.5);
  assert.match(g.snapshot().station.challenge,/装填/);
  assert.equal(g.events.filter(e=>e.type==='challenge').length,1);
  p.x+=160;
  g.step(2.2);
  assert.equal(p.hp,p.maxHp);
  assert.equal(g.hazards.length,0);
  assert.equal(g.scenario.noise,0);
});

test('three wind pulses re-evaluate cover, warehouse shelter and shields at each impact',()=>{
  const g=play(3,['assault','medic','engineer','guard']);
  const [west,east,indoors,guard]=g.players;
  const tower=Terrain.buildings.find(b=>b.kind==='tower');
  stand(west,{x:tower.x-tower.w/2-35,y:tower.y});
  stand(east,{x:tower.x+tower.w/2+35,y:tower.y});
  stand(indoors,Terrain.rooms[0]);
  stand(guard,Terrain.zones[0]);
  for(const p of g.players)p.inv=p.plates=0;
  g.scenario.wind=g.t+.5;
  g.input(guard.id,{skill:true});
  g.step(.1);
  assert.match(g.snapshot().station.challenge,/1 人暴露/);
  assert(g.events.some(e=>e.type==='challenge'));
  g.step(.5);
  assert.equal(west.hp,west.maxHp-8);
  for(const p of [east,indoors,guard])assert.equal(p.hp,p.maxHp);
  stand(west,Terrain.rooms[1]);
  g.fields=[];
  g.step(3.6);
  assert.equal(west.hp,west.maxHp-8);
  assert.equal(guard.hp,guard.maxHp-16);
  assert.equal(g.scenario.pulse,0);
  assert(g.scenario.wind>g.t+20);
});

test('saving both passengers disables only this chapter’s artillery, never the wind or the next chapter',()=>{
  const g=play(4);
  rescue(g);
  assert(g.scenario.offline);
  g.input(0,{ax:1,fire:true});
  g.step(1.4);
  assert.equal(g.scenario.noise,0);
  assert.equal(g.hazards.length,0);
  assert(g.scenario.wind>0);
  g.wave++;
  Campaign.begin(g);
  assert.equal(g.scenario.offline,false);
});
