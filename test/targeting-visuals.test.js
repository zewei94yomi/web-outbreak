'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

function element(){
  return {style:{}, appendChild(){}, getContext(){return {fillRect(){}}}};
}
const ui = vm.createContext({
  document:{getElementById:element, createElement:element},
  matchMedia:()=>({matches:false})
});
ui.window=ui;
for(const name of ['art','three.min','kinetics']){
  const filename=name+'.js';
  vm.runInContext(fs.readFileSync(require.resolve('../public/'+filename),'utf8'),ui,{filename});
}
const {Art,THREE}=ui;

test('screen picks follow the closest projected joint and never transfer to a different target',()=>{
  const me={id:'p1',x:17,y:20,hp:100};
  const z={id:8,x:110,y:20,hp:20};
  const s={players:[me],zombies:[z]};
  // A crawler seen from the side, with all three joints at a similar height.
  const project=(p,part)=>[p.x+({head:10,body:0,legs:-10})[part],20,7];
  const pick=x=>Art.findZone(x,20,s,me.id,project);
  for(const [x,zone] of [[119,'head'],[109,'body'],[101,'legs']]){
    const a=pick(x);
    assert.equal(a.zone,zone);
    assert.equal(a.id,z.id);
    assert.equal(a.dx,z.x-me.x);
    assert.equal(a.dy,0);
    const input={zone,zoneTarget:a.id};
    assert.equal(Art.aimedPart(input,me,z),zone);
    for(const other of [{id:9},{...z,hostile:true},{...z,vessel:true}]){
      assert.equal(Art.aimedPart(input,me,other),'body');
    }
  }
  assert.equal(pick(130),undefined);
  me.mounted=true;
  assert.equal(pick(120),undefined);
  me.mounted=false;me.weapon='frag';
  assert.equal(pick(120),undefined);
});

test('impact notifications distinguish blocks, lethal hits, limb damage and knockback',()=>{
  assert.equal(Art.contact({type:'deflect',zone:'head'}),'格挡');
  assert.equal(Art.contact({type:'hit',zone:'head'}),'头部');
  assert.equal(Art.contact({type:'kill',zone:'head',blast:50}),'爆头');
  assert.equal(Art.contact({type:'hit',zone:'legs',cripple:true}),'击倒');
  assert.equal(Art.contact({type:'hit',zone:'legs'}),'腿部');
  assert.equal(Art.contact({type:'kill',zone:'body',blast:80}),'击飞');
});

test('airborne landing dust follows the authoritative endpoint, independent of the animated hit joint',()=>{
  const scene=new THREE.Scene();
  const fx=ui.createKinetics(THREE,scene,{glow:{point(){}}});
  const s={players:[]};
  const draw=(t,motion=true)=>fx.update(s,'p1',t,.016,()=>0,motion,false);
  const hit={id:17,type:'kill',zone:'head',x:70,y:66,h:43,fromX:60,fromY:56,blast:80,
    dir:0,pushDir:Math.PI/2,force:1.9};
  fx.event(hit);
  draw(0);draw(.4);
  const dust=scene.children.find(o=>o.material.defines.SMOKE);
  assert.ok(dust.visible);
  const {attributes,instanceCount}=dust.geometry;
  const {origin}=attributes;
  assert.ok(Array.from({length:instanceCount},(_,i)=>i).some(i=>
    origin.getX(i)===60&&origin.getZ(i)===136));
  for(const obj of scene.children)assert.ok(obj.geometry.attributes.origin.array.every(Number.isFinite));
  draw(.45,false);
  assert.equal(dust.visible,false);
  draw(.9);
  assert.ok(scene.children.every(o=>!o.visible));
});
