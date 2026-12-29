'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const Game=require('../public/game.js');
const Terrain=require('../public/terrain.js');
const Bosses=require('../public/bosses.js');

function run(id=1,count=2,mode='raid'){
  let seed=177;
  const g=new Game(()=>(seed=seed*16807%2147483647)/2147483647,mode);
  g.sortie=id;
  for(let i=0;i<count;i++)g.add(i,'队员'+i,'guard');
  g.start();
  for(const p of g.players)p.inv=500;
  quiet(g);
  return g;
}
function quiet(g){
  g.zombies=[];g.nextFlank=g.spawnDelay=g.incidentIn=500;
}
function at(p,q,dx=0,dy=0){
  p.x=q.x+dx;p.y=q.y+dy;
}
function hunt(id,count=2,mode='raid'){
  const g=run(id,count,mode);
  g.plan=[g.plan[0],{kind:'hunt'},{kind:'extract'}];
  g.loot.find(b=>b.room===g.station.room).opened=true;
  g.step(.05);
  const boss=g.zombies.find(z=>z.type==='boss');
  return {g,boss,team:g.players};
}
function center(g,z){
  // Remove battlefield obstacles from geometry-specific assertions.
  g.zombies=[z];at(z,Terrain.zones[0]);z.a=0;
  Bosses.attach(g,z);
  g.players.forEach((p,i)=>at(p,z,i?200:-140));
}

test('each raid keeps its voted opener, unlocks the boat after two chapters and ends in a hunt',()=>{
  for(let id=1;id<=4;id++){
    const g=run(id,4);
    assert.equal(g.plan[0].kind,'loot');
    for(let n=2;n<=5;n++){
      g.route='grid';
      g._beginWave();
      assert.equal(g.plan[0].kind,'relay');
      assert.equal(!!g.snapshot().boat,n>=3);
      if(n===3)assert.ok(g.plan.find(v=>v.kind==='siege'));
    }
    assert.deepEqual(g.plan.slice(-3).map(v=>v.kind),['radio','hunt','extract']);
    const {g:h,boss}=hunt(id,2,'survival');
    assert.equal(boss.lord,id);
    assert.equal(h.snapshot().station.lord.name,Bosses.specs[id].name);
  }
  assert.equal(hunt(0,2,'survival').boss.lord,undefined);
});

test('the boat requires every living player for eight uninterrupted seconds, then banks only survivors',()=>{
  const g=run();
  g.wave=2;g._beginWave();quiet(g);
  const [a,b]=g.players;
  at(a,g.boat);g.step(1.1);
  assert.equal(g.boat.progress,0);
  at(b,g.boat,45);g.step(4);
  assert.ok(g.snapshot().boat.progress>.48);
  at(b,g.boat,188);g.step(.1);
  assert.equal(g.boat.progress,0);
  b.hp=0;b.raid.bleed=2;
  g.step(.5);
  assert.equal(g.boat.progress,0);
  g.step(1.7);
  assert.equal(b.raid.status,'dead');
  assert.equal(g.boat.need,1);
  g.step(7.9);
  assert.equal(g.phase,'won');
  assert.equal(g.snapshot().early,true);
  assert.equal(g.station.kind,'extract');
  assert.equal(a.raid.status,'safe');
  assert.equal(b.raid.status,'dead');
  assert.equal(g.reports.at(-1).name,'南岸快艇');
});

test('mother forces two different pod finishers, resets after tunnelling and drops one trophy',()=>{
  const {g,boss:z,team:[a,b]}=hunt(1);
  for(let n=0;n<2;n++){
    const [left,right]=g.zombies.filter(v=>v.vessel);
    assert.ok(left&&right&&Terrain.clear(z,left)&&Terrain.clear(z,right));
    assert.ok(g.snapshot().zombies.find(v=>v.vessel==='A'));
    const hp=z.hp;
    g._damage(z,a,9999);
    assert.equal(z.hp,hp);
    g._damage(left,a,9999);
    g._damage(right,a,9999);
    assert.equal(right.hp,right.maxHp);
    g.step(.025);
    assert.equal(g.station.lord.first,a.id);
    g._damage(right,b,9999);
    g.step(.025);
    assert.ok(g.station.lord.weak);
    assert.equal(g.raidDrops.length,0);
    g._damage(z,a,9999);g.step(.025);
    if(!n){
      assert.equal(g.buried,z);
      assert.ok(!g.station.lord);
      at(a,g.station);at(b,g.station.aux);g.step(3.05);
      assert.ok(z.surfaced&&g.station.lord);
    }
  }
  assert.equal(g.station.kind,'extract');
  assert.equal(g.raidDrops.filter(d=>d.item.key==='trophy1').length,1);
});

test('ram locks the lure and facing through a charge; only a flanking teammate can damage its vents',()=>{
  const {g,boss:z,team:[a,b]}=hunt(2);
  center(g,z);
  g._damage(z,b,3);assert.equal(z.hp,z.maxHp);
  z.attack=0;g.step(.05);
  const lane=g.station.lord.lane;
  assert.equal(lane.by,a.id);
  at(a,z,90);at(b,z,-160);
  g._damage(z,a,3);g._damage(z,b,3);
  assert.equal(z.hp,z.maxHp);
  at(b,z,190);
  g._damage(z,b,3);assert.equal(z.hp,z.maxHp-3);
  g.step(2.3);
  assert.ok(Math.hypot(z.x-lane.x,z.y-lane.y)<3);
  g.step(3.9);
  assert.equal(g.station.lord.lane,undefined);
  g._damage(z,b,3);assert.equal(z.hp,z.maxHp-3);
});

test('the priest takes only outside fire while someone guards a live purification pad',()=>{
  const {g,boss:z,team:[a,b]}=hunt(3);
  center(g,z);
  const pad=g.station.lord.pad;
  at(b,z,0,-120);
  g._damage(z,b,3);
  assert.equal(z.hp,z.maxHp);
  at(a,pad);g.step(.05);
  assert.equal(pad.crew,1);
  assert.equal(Bosses.canHit(g,z,a),false);
  assert.equal(Bosses.canHit(g,z,{type:'turret',by:b.id}),true);
  assert.equal(g._target(a,340,false),null);
  assert.equal(g._target(b,340,false),z);
  g._damage(z,a,4);g._damage(z,b,3);
  assert.equal(z.hp,z.maxHp-3);
  at(a,z,-185);g.step(.05);
  g._damage(z,b,3);
  assert.equal(z.hp,z.maxHp-3);
  assert.ok(!g.station.lord.weak);
});

test('the commander requires a live focus mark and at least sixty degrees of crossfire',()=>{
  const {g,boss:z,team:[a,b]}=hunt(4);
  center(g,z);
  g._damage(z,b,3);
  g.input(a.id,{ping:true});g.step(.025);
  assert.equal(g.station.lord.marker,a.id);
  at(b,a,-87);
  g._damage(z,a,3);g._damage(z,b,3);
  assert.equal(z.hp,z.maxHp);
  at(b,z,0,185);
  assert.equal(Bosses.canHit(g,z,b),true);
  assert.equal(z.weak,false);
  g._damage(z,b,3);g._damage(z,a,1);
  assert.equal(z.hp,z.maxHp-8);
  g.step(4.6);
  assert.ok(!g.station.lord.weak);
  g._damage(z,b,3);
  assert.equal(z.hp,z.maxHp-8);
});

test('losing a teammate mid-hunt leaves each mechanic solvable by the last survivor',()=>{
  for(let id=1;id<=4;id++){
    const {g,boss:z,team:[p,q]}=hunt(id);
    center(g,z);
    q.hp=0;q.raid.bleed=.01;g.step(.05);
    assert.equal(q.raid.status,'dead');
    if(id===1)for(const n of g.zombies.filter(v=>v.vessel))g._damage(n,p,999);
    if(id===2)z.attack=0;
    if(id===3)at(p,g.station.lord.pad);
    if(id===4)g.input(p.id,{ping:true});
    g.step(.1);
    if(id===3)at(p,z,0,-105);
    const before=z.hp;
    g._damage(z,p,1);
    assert.ok(z.hp<before,'solo weakness '+id);
  }
});

test('every lord rig and pod emits visible finite Three.js instances for both shield states',()=>{
  const browser={Terrain};browser.window=browser;
  vm.createContext(browser);
  for(const file of ['three.min','actors']){
    vm.runInContext(fs.readFileSync(require.resolve('../public/'+file+'.js'),'utf8'),browser);
  }
  const scene=new browser.THREE.Scene(),actors=browser.createActors(browser.THREE,scene);
  const shapes=new Set();
  for(let id=1;id<=4;id++){
    const {g}=hunt(id);
    const s=g.snapshot();s.players=[];
    for(const weak of [false,true]){
      const boss=s.zombies.find(z=>z.lord);
      boss.weak=weak;boss.enraged=weak;
      actors.update(s,null,1000,.025);
      const points=[];
      for(const mesh of scene.children)if(mesh.visible&&mesh.isInstancedMesh){
        for(let i=0;i<mesh.count;i++){
          const matrix=new browser.THREE.Matrix4();
          mesh.getMatrixAt(i,matrix);
          assert.ok(matrix.elements.every(Number.isFinite));
          points.push(new browser.THREE.Vector3().setFromMatrixPosition(matrix));
        }
      }
      for(const z of s.zombies)assert.ok(points.some(p=>Math.hypot(p.x-z.x,p.z-z.y)<30));
      if(!weak){
        // Two silhouettes can use the same number of meshes. Compare the
        // height and radial distribution with the blood pods excluded.
        shapes.add(points.map(p=>[Math.round(p.y),Math.round(Math.hypot(p.x-boss.x,p.z-boss.y))])
          .filter(([y,r])=>r<98).sort().join(';'));
      }
    }
  }
  assert.equal(shapes.size,4);
  actors.dispose();
});

test('raid weapon attachments are visible when fitted and removed when switching back',()=>{
  const browser={Terrain,Game};browser.window=browser;
  vm.createContext(browser);
  for(const file of ['three.min','actors']){
    vm.runInContext(fs.readFileSync(require.resolve('../public/'+file+'.js'),'utf8'),browser);
  }
  const scene=new browser.THREE.Scene(),actors=browser.createActors(browser.THREE,scene);
  const s=run(2,1).snapshot(),p=s.players[0];
  const count=()=>{
    actors.update(s,p.id,1000,.025);
    return scene.children.reduce((n,m)=>n+(m.visible&&m.isInstancedMesh?m.count:0),0);
  };
  for(const weapon of ['lynx','nova','saw','frag','rail']){
    p.weapon=p.special=weapon;
    p.raid.gun='w';
    p.raid.bag=[{id:'w',key:weapon,mods:[],rounds:9}];
    const plain=count();
    p.raid.bag[0].mods=['scope','drum','suppressor'];
    assert.ok(count()>plain);
    p.raid.bag[0].mods=['reflex','quick','brake'];
    assert.ok(count()>plain);
    p.raid.gun=null;
    assert.equal(count(),plain);
  }
  actors.dispose();
});
