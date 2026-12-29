'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const Terrain=require('../public/terrain.js');

// Exercise the actual instancing code without a GL context. The renderer
// must submit finite transforms even for the first frame after reconnect.
const browser={Terrain};
browser.window=browser;
vm.createContext(browser);
for(const file of ['three.min','charts','actors','vehicles']){
  const src=fs.readFileSync(require.resolve('../public/'+file+'.js'),'utf8');
  vm.runInContext(src,browser,{filename:file+'.js'});
}
const {THREE,Charts}=browser;
function instances(scene){
  const result=[];
  for(const mesh of scene.children){
    if(!mesh.visible||!mesh.isInstancedMesh)continue;
    for(let i=0;i<mesh.count;i++){
      const matrix=new THREE.Matrix4();
      mesh.getMatrixAt(i,matrix);
      assert.ok(matrix.elements.every(Number.isFinite));
      result.push(new THREE.Vector3().setFromMatrixPosition(matrix));
    }
  }
  return result;
}

test('both rescue pairs animate, stay visible when down and disappear after evacuation',()=>{
  const scene=new THREE.Scene();
  const actors=browser.createActors(THREE,scene);
  for(const profiles of [['nurse','scout'],['porter','driver']]){
    const civilians=profiles.map((profile,i)=>({
      id:'c-'+profile,profile,x:200*i,y:420,a:1,hp:40,maxHp:55,status:'waiting',hitAt:-10
    }));
    const s={players:[],zombies:[],station:{civilians}};
    for(const [i,status] of ['waiting','following','down','safe'].entries()){
      for(const v of civilians){
        Object.assign(v,{status,hp:status==='down'?0:40,moving:status==='following'});
        v.y+=4;
      }
      actors.update(s,null,1000+i*50,.05);
      const parts=instances(scene);
      if(status==='safe')assert.equal(parts.length,0);
      else for(const v of civilians)assert.ok(parts.some(p=>Math.hypot(p.x-v.x,p.z-v.y)<30));
    }
  }
  actors.dispose();
});

test('rescue vehicle and three cache tiers stay in their own world locations',()=>{
  const scene=new THREE.Scene();
  const equipment=browser.createEquipment(THREE,scene,{halo:null,glow:{point(){}}});
  const exit={x:800,y:300};
  const chests=[1,2,3].map(tier=>({x:150*tier,y:530,tier,progress:tier/3}));
  const s={players:[],zombies:[],drops:[],fields:[],chests,station:{kind:'rescue',exit,civilians:[]}};
  equipment.update(s,1,false);
  const parts=instances(scene);
  assert.ok(parts.some(p=>Math.abs(p.x-exit.x)<24&&p.z<exit.y&&p.y>30));
  for(const b of chests)assert.ok(parts.some(p=>Math.hypot(p.x-b.x,p.z-b.y)<25));
  equipment.update({...s,chests:[],station:null},2,false);
  assert.equal(instances(scene).length,0);
});

test('the interrupt prompt follows a nearby casualty, never the distant pickup van',()=>{
  const p={...Terrain.zones[0],hp:1};
  const v={x:p.x+125,y:p.y,status:'following'};
  const st={...Terrain.zones[1],alertActive:true,civilians:[v]};
  assert.equal(Charts.canSilence(st,p),true);
  v.status='down';
  assert.equal(Charts.canSilence(st,p),true);
  v.x++;
  assert.equal(Charts.canSilence(st,p),false);
  v.x=p.x;v.status='safe';
  assert.equal(Charts.canSilence(st,p),false);
  const far={x:p.x+120,y:p.y},near={x:p.x+15,y:p.y};
  assert.equal(Charts.nearestChest({chests:[far,near]},p),near);
});
