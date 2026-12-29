'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

const Terrain = require('../public/terrain.js');
const Abilities = require('../public/abilities.js');
const browser = { Terrain, Abilities };
browser.window = browser;
vm.createContext(browser);
for (const file of ['three.min','fields','kinetics']) {
  const script = fs.readFileSync(require.resolve('../public/'+file+'.js'),'utf8');
  vm.runInContext(script,browser,{filename:file+'.js'});
}
const T = browser.THREE;
function rig() {
  const scene = new T.Scene();
  const points = [];
  const glow = {point(...args){assert.ok(args.every(Number.isFinite));points.push(args)}};
  const port = {glow,smoke:glow};
  const fields = browser.createSkillFields(T,scene,port);
  const sparks = browser.createKinetics(T,scene,port);
  const crew = ['guard','assault','medic','engineer'].map((role,i)=>({
    id:'p'+i, role, slot:i, x:756+37*i, y:1270-25*i, hp:50, connected:true, a:-.3
  }));
  const s = {players:crew,fields:[],gadgets:[],zombies:[],hazards:[],strikes:[],events:[]};
  function emit(e){fields.event(e);sparks.event(e,crew[0].id)}
  function draw(t,animate=true,low=false){
    points.length=0;
    const before = JSON.stringify(s);
    fields.update(s,'p0',t,Terrain.height,animate,low);
    sparks.update(s,'p0',t,.02,Terrain.height,animate,low);
    assert.equal(JSON.stringify(s),before);
    for(const mesh of scene.children){
      if(!mesh.visible||!mesh.geometry)continue;
      for(const attr of Object.values(mesh.geometry.attributes)){
        assert.ok(attr.array.every(Number.isFinite));
      }
      if(mesh.isInstancedMesh){
        assert.ok(mesh.count<=mesh.instanceMatrix.count);
        assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
      }
    }
  }
  function clear(){
    fields.reset();sparks.reset();
    assert.ok(scene.children.every(node=>node.isLight?node.intensity===0:!node.visible));
  }
  return {s,scene,points,draw,emit,clear};
}

test('deployed fields reconstruct from a mid-raid snapshot and share brightness when overlapping',()=>{
  const {s,scene,draw,clear}=rig();
  const shell=(id,x)=>({type:'shield',id,x,y:1274,r:145,ttl:2.1,by:'p'+id});
  const domes=()=>scene.children.filter(o=>o.visible&&o.material?.uniforms?.uMode?.value===1);
  s.fields.push(shell(1,755));
  draw(1);
  const brightness=domes()[0].material.uniforms.uGain.value;
  s.fields.push(shell(2,770),shell(3,671),shell(4,700));
  s.zombies.push({id:27,x:900,y:1274});
  draw(1.2);
  assert.equal(domes().length,4);
  assert.ok(domes().every(m=>m.material.uniforms.uGain.value<brightness));
  assert.ok(domes()[0].material.uniforms.uContact.value.z>.9);
  s.fields.length=0;draw(1.3);
  assert.equal(domes().length,0);
  clear();
});

test('eight active abilities, a chain strike and warning volumes stay finite and release their pooled visuals',()=>{
  const {s,scene,draw,emit,clear,points}=rig();
  const p=s.players[0];
  s.fields.push({...p,type:'shield',ttl:4,r:145});
  s.players[1].boost=5;s.players[1].burst=6;
  for(const [type,r,ttl] of [['arc',132,8],['shock',150,6],['decoy',252,6]]){
    s.gadgets.push({...p,id:s.gadgets.length+1,by:p.id,type,r,ttl});
  }
  s.hazards.push({id:5,x:760,y:1222,ttl:.28,duration:1,r:95,type:'acid'});
  s.zombies.push({x:818,y:1328,r:16,type:'normal',variant:'siren',wind:.85});
  const types=['pulse','heal','revive','zap','chain','repulse','shot','blast','strike','dash','turret','tactic','boost','frenzy','pounce'];
  types.forEach((type,id)=>emit({type,id,by:'p0',target:'p1',kind:'assault',weapon:'turret',
    x:p.x,y:p.y,x2:871,y2:1380,r:150,links:[{x:780,y:1145},{x:904,y:1250}]}));
  draw(3);draw(3.07);
  assert.ok(points.length>20);
  const resources=scene.children.length;
  draw(3.1,false,true);
  draw(3.21,true,true);
  assert.equal(scene.children.length,resources);
  s.fields=[];s.gadgets=[];s.hazards=[];s.zombies=[];s.players[1].boost=s.players[1].burst=0;
  draw(7);
  assert.equal(points.length,0);
  assert.ok(!scene.children.some(m=>m.visible&&m.geometry));
  clear();
});

test('visuals survive throttled updates, resets and repeated waves without growing the scene',()=>{
  const {s,scene,emit,draw,clear}=rig();
  let n=0;
  for(let i=0;i<4;i++){
    for(let j=0;j<4;j++)emit({id:i*10+j,type:'pulse',x:s.players[j].x,y:1270});
    draw(i*5);
    draw(i*5+.55);
    if(i)assert.equal(scene.children.length,n);
    n=scene.children.length;
    clear();
  }
});
