'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const Game=require('../public/game.js');
const browser=vm.createContext({Game});
for(const file of ['three.min','actors']){
  vm.runInContext(fs.readFileSync(require.resolve('../public/'+file+'.js'),'utf8'),browser);
}
const T=browser.THREE;
function stage(){
  const scene=new T.Scene(),actors=browser.createActors(T,scene);
  function sample(s,time,dt=.025,motion=true){
    actors.update(s,null,time,dt,motion);
    let x=0,z=0,height=-Infinity,count=0;
    for(const mesh of scene.children)if(mesh.visible){
      const a=mesh.instanceMatrix.array;
      assert.ok(a.subarray(0,mesh.count*16).every(Number.isFinite),mesh.name);
      assert.ok(mesh.instanceColor.array.subarray(0,mesh.count*3).every(Number.isFinite));
      count+=mesh.count;
      for(let i=0;i<mesh.count;i++){
        x+=a[i*16+12];z+=a[i*16+14];height=Math.max(height,a[i*16+13]);
      }
    }
    return {count,x:x/count,z:z/count,height};
  }
  return {actors,scene,sample};
}

test('all operator rigs retain their weapon socket through turns, recoil, reload, search, dash and downing',()=>{
  const {actors,sample,scene}=stage();
  const p={id:'test',x:0,y:0,a:Math.PI/2,slot:0,reloadMax:1.2};
  let t=1000;
  for(const role of Object.keys(Game.ROLES)){
    for(const weapon of [role,...Object.keys(Game.WEAPONS),'sidearm','mounted']){
      actors.reset();
      Object.assign(p,{hp:100,role,weapon,sidearm:weapon==='sidearm',mounted:weapon==='mounted',reload:0,search:0,dashing:0});
      const state={players:[p],preview:weapon===role};
      const before=sample(state,t+=30);
      assert.ok(before.count>80&&before.height>45);
      const muzzle=()=>actors.muzzle(new T.Vector3(),role,new T.Quaternion());
      const idle=muzzle();
      actors.event({type:'shot',by:p.id,force:1.5});
      sample(state,t+=27);
      assert.ok(idle.distanceTo(muzzle())>1);
      for(let i=0;i<20;i++){
        p.a+=.19;p.x+=.7;p.y+=.3;
        p.reload=i<10?1.2-.12*i:0;p.search=i>=10&&i<14?.7:0;p.dashing=i===15?.12:0;
        p.hp=i>=17?0:95;
        assert.equal(sample(state,t+=65,.065).count,before.count);
      }
    }
  }
  actors.dispose();
  assert.equal(scene.children.length,0);
});

test('directional flinch and collapse preserve collision coordinates, reduced motion damps recoil and corpses expire',()=>{
  const {actors,sample,scene}=stage();
  const z=Object.freeze({id:17,x:150,y:125,a:1.1,type:'normal',hp:6});
  const live={players:[],zombies:[z]},empty={players:[]};
  function run(dir,motion=true){
    actors.reset();
    sample(live,1000);
    actors.event({type:'hit',target:z.id,dir,force:1.4});
    const flinch=sample(live,1021,.021,motion);
    actors.event({type:'kill',target:z.id,dir,force:1.4});
    sample(empty,1040,.019,motion);
    const rest=sample(empty,1660,.1,motion);
    assert.ok(rest.count&&rest.height<flinch.height);
    assert.equal(sample(empty,2350).count,0);
    return {flinch,rest};
  }
  const east=run(0),west=run(Math.PI);
  const shift=east.flinch.x-west.flinch.x;
  assert.ok(shift>3);
  assert.ok(east.rest.x-west.rest.x>60);
  assert.ok(run(0,false).flinch.x-run(Math.PI,false).flinch.x<shift*.4);
  actors.dispose();assert.equal(scene.children.length,0);
});

test('a crowd of mutants shares geometry across attacks and resets',()=>{
  const {actors,scene,sample}=stage();
  const zombies=Array.from({length:84},(_,i)=>({
    id:i+1,type:['normal','fast','tank','spitter'][i%4],x:i*15,y:0,a:1,hp:9,
    variant:['mender','sapper','jammer','lunge','siren','breaker'][i%6],wind:.7,moving:true
  }));
  const state={players:[],zombies};
  const initial=sample(state,1000);
  const count=scene.children.length;
  assert.ok(count<32&&initial.count>2000);
  for(let i=0;i<9;i++){
    for(const z of zombies){
      z.y+=6;
      actors.event({type:'hurt',by:z.id});
    }
    assert.equal(sample(state,1030+i*30).count,initial.count);
    assert.equal(scene.children.length,count);
  }
  actors.reset();assert.equal(sample({players:[]},1500).count,0);
  actors.dispose();
});

test('gunfire sends one directional impact per contact, with separate armour feedback and unchanged boss HP on a block',()=>{
  const g=new Game(()=>.3,'classic');g.add('a','A','guard');g.start();
  const p=g.players[0],z={id:8,type:'tank',hp:25,maxHp:25,x:p.x,y:p.y+105,r:14};
  g.zombies=[z];
  g._shoot(p,{target:z,manual:false,range:200});
  const shot=g.events.find(e=>e.type==='shot'),hit=g.events.find(e=>e.type==='hit');
  assert.equal(hit.force,shot.force);assert.ok(hit.force>1);
  assert.ok(Math.abs(hit.dir-Math.PI/2)<.001);
  assert.equal(hit.amount,25-z.hp);
  assert.equal(shot.h,hit.h);
  g.station={kind:'hunt',lord:{id:1}};
  z.type='boss';z.lord=1;z.weak=false;
  const before=z.hp;
  g._damage(z,p,5,shot);
  assert.equal(g.events.at(-1).type,'deflect');
  assert.equal(z.hp,before);
  z.weak=true;
  g._damage(z,p,5,{x:z.x+90,y:z.y,force:.84});
  const last=g.events.at(-1);
  assert.equal(last.weak,true);
  assert.ok(Math.abs(Math.PI-last.dir)<.001);
  assert.equal(last.amount,5);
});

test('frustum skips distant rigs without removing the same enemy on return',()=>{
  const {sample,scene,actors}=stage(),camera=new T.PerspectiveCamera(50,1,1,2000);
  const a={id:2,type:'normal',hp:8,x:0,y:0,a:1};
  const b={...a,id:6,x:2300};
  const state={players:[],zombies:[a,b]};
  const count=sample({players:[],zombies:[a]},400).count;
  for(const x of [0,2300,0]){
    camera.position.set(x,300,280);camera.lookAt(x,0,0);camera.updateMatrixWorld();
    actors.update(state,null,800,.025,true,camera);
    assert.equal(scene.children.reduce((n,m)=>n+m.count,0),count);
  }
  actors.dispose();
});
