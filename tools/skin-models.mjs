// Offline build only. Requires Node, meshoptimizer 1.x and sharp 0.35.
// Run with node tools/skin-models.mjs <directory of the original CC0 GLBs>.
// All joint landmarks and weights are authored here. No prefab skeletons.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {MeshoptSimplifier as opt} from 'meshoptimizer';
import sharp from 'sharp';
const out=fileURLToPath(new URL('../public/models/',import.meta.url));
await opt.ready;
// Coordinates in the artist's front / side calibration views. Feet at zero,
// 259 units tall, +Z forward. Torso, neck, shoulder, elbow, hand, hip, knee,
// ankle. The blue-shirted walker stands in a staggered pose in the source.
const rigs={
 assault:['special-forces-soldier',-7,132,[215,-6],[29,200,-8],[40,166,-10],[46,133,5],[17,126,-6],[20,75,-3],[23,20,-10],32],
 medic:['female-soldier-in-camouflage',3,132,[215,4],[25,201,0],[35,164,-1],[43,131,6],[15,126,2],[19,75,6],[20,20,-1],31],
 engineer:['army-soldier-in-desert-camouflage',-2,134,[216,-5],[28,200,-6],[41,166,-3],[51,134,7],[16,127,-6],[21,73,-1],[24,20,-6],32],
 guard:['post-apocalyptic-survivor',15,130,[213,9],[31,197,2],[41,164,5],[48,132,17],[16,125,13],[20,72,16],[22,20,4],35],
 walker:['realistic-zombie-man',-3,127,[217,-6],[23,202,-8],[39,166,-4],[51,128,5],[15,121,-3],[18,71,0],[21,18,-9],28],
 clerk:['zombie-office-worker',4,127,[215,17],[23,205,6],[43,175,12],[55,151,35],[14,119,4],[19,73,4],[26,19,-14],28],
 carrier:['shambling-zombie-character',8,128,[212,13],[24,202,10],[52,177,3],[75,151,17],[17,124,5],[23,76,16],[30,19,10],29],
 fiend:['scary-monster-creature',-17,139,[211,7],[30,211,-4],[52,166,-18],[69,107,7],[16,135,-18],[26,93,5],[32,19,-21],36]
};
const bones=['hips','spine','chest','neck','head'];
for(const side of ['left','right'])for(const limb of ['Arm','Forearm','Hand','Thigh','Shin','Foot'])bones.push(side+limb);
const parent=[-1,0,1,2,3, 2,5,6,0,8,9, 2,11,12,0,14,15];
const sat=n=>Math.max(0,Math.min(1,n));
const mix=(a,b,t)=>a+(b-a)*t;
function fade(v,mid,span){
 const f=sat(.5+(v-mid)/(2*span));
 return f*f*(3-2*f);
}
function skin(id,points,tri){
 const [slug,z,h,[ny,nz],arm,elbow,wrist,hip,knee,foot,pit]=rigs[id];
 const joints=[[0,h,z],[0,h+24,z],[0,arm[1]-17,arm[2]],[0,ny,nz],[0,ny+6,nz+3]];
 for(const s of [1,-1]){
   const pins=[arm,elbow,wrist,hip,knee,foot].map(([x,y,z])=>[x*s,y,z]);
   if(id==='carrier'&&s===-1){pins[4][2]=0;pins[5][2]=-36}
   joints.push(...pins);
 }
 const weights=[],neighbors=[],weld=new Map();
 for(let i=0;i<points.length;i+=3){
   const x=Math.abs(points[i]),y=points[i+1],d=points[i+2];
   const side=points[i]>0?5:11;
   const w=Array(17).fill(0);
   const cutoff=mix(pit,wrist[0]-(id==='fiend'?15:9),sat((arm[1]-y)/(arm[1]-wrist[1])));
   // The shoulders sit farther inboard than a line through the wrist.
   const threshold=({walker:23,clerk:23,carrier:24,fiend:27})[id]||pit-6;
   const gate=mix(cutoff,threshold,fade(y,arm[1]-33,19));
   const armpit=fade(x,gate,3.4);
   const handMin=id==='fiend'?45:id==='clerk'?113:id==='carrier'?106:99;
   let sleeve=armpit*fade(y,handMin,4)*(1-fade(y,arm[1]+6,9));
   if(id==='guard'&&d< -6)sleeve*=fade(d,-15,6);
   if(id==='medic'&&d< -10)sleeve*=fade(d,-13,6);
   if(id==='clerk')sleeve=Math.max(sleeve,fade(d,28,5)*fade(x,41,6)*fade(y,120,5)*(1-fade(y,185,8)));
   const below=fade(y,elbow[1],10),lower=fade(y,wrist[1]+1,6);
   w[side]=sleeve*below;w[side+1]=sleeve*(1-below)*lower;w[side+2]=sleeve*(1-lower);
   const leg=(1-sleeve)*(1-fade(y,h-10,17))*fade(x,0,4);
   const upper=fade(y,knee[1],12),shin=fade(y,foot[1]+1,8);
   w[side+3]=leg*upper;w[side+4]=leg*(1-upper)*shin;w[side+5]=leg*(1-upper)*(1-shin);
   const torso=1-sleeve-leg;
   let head=fade(y,ny,7);
   if(id==='fiend')head=fade(y,ny-(d>18?19:0),9)*fade(d,-7,19)*(1-fade(x,19,7));
   if(id==='clerk')head=fade(y,ny-Math.max(0,d-23)*.61,7)*(1-fade(x,19,6));
   if(id==='walker'||id==='carrier')head=fade(y,ny-3,6)*(1-fade(x,16,5));
   if((id==='guard'||id==='medic')&&d<z-17)head*=fade(d,z-26,6);
   const neck=head*(1-fade(y,ny+4,6)),spine=fade(y,h+14,16);
   const chest=fade(y,h+37,18);
   w[0]=torso*(1-head)*(1-spine);w[1]=torso*(1-head)*spine*(1-chest);
   w[2]=torso*(1-head)*spine*chest;w[3]=torso*neck;w[4]=torso*(head-neck);
   weights.push(w);neighbors.push(new Set());
   const key=points.slice(i,i+3).map(t=>Math.round(t*100)).join('/');
   if(!weld.has(key))weld.set(key,[]);
   weld.get(key).push(i/3);
 }
 for(let i=0;i<tri.length;i+=3)for(let j=0;j<3;j++){
   const a=tri[i+j],b=tri[i+(j+1)%3];neighbors[a].add(b);neighbors[b].add(a);
 }
 // Smooth only over connected edges. Collapse UV duplicates together on
 // every pass to avoid tears when an elbow bends or a sleeve swings.
 for(let k=0;k<4;k++){
   const smooth=weights.map((w,i)=>w.map((n,j)=>{
     const row=neighbors[i];let sum=0;
     for(const p of row)sum+=weights[p][j];
     return row.size?mix(n,sum/row.size,.53):n;
   }));
   for(const group of weld.values()){
     const avg=smooth[group[0]].map((_,j)=>group.reduce((v,i)=>v+smooth[i][j],0)/group.length);
     for(const i of group)weights[i]=avg;
   }
 }
 const idx=[],wt=[];
 for(const w of weights){
   const top=w.map((v,i)=>i).sort((a,b)=>w[b]-w[a]).slice(0,4);
   const total=top.reduce((s,i)=>s+w[i],0);
   const q=top.map(i=>Math.round(w[i]*255/total));q[0]+=255-q.reduce((v,x)=>v+x,0);
   idx.push(...top);wt.push(...q);
 }
 return {idx:new Uint8Array(idx),wt:new Uint8Array(wt),joints};
}
function pack(file){
 const b=fs.readFileSync(file),n=b.readUInt32LE(12),json=JSON.parse(b.subarray(20,20+n));
 const buf=i=>{const v=json.bufferViews[i];return b.subarray(28+n+(v.byteOffset||0),28+n+(v.byteOffset||0)+v.byteLength)};
 function attr(i){
   const a=json.accessors[i],data=buf(a.bufferView),C=({5123:Uint16Array,5125:Uint32Array,5126:Float32Array})[a.componentType];
   return new C(data.buffer,data.byteOffset+(a.byteOffset||0),a.count*({VEC3:3,VEC2:2,SCALAR:1})[a.type]);
 }
 const p=json.meshes[0].primitives[0],a=p.attributes;
 return {tri:Uint32Array.from(attr(p.indices)),pos:attr(a.POSITION),nor:attr(a.NORMAL),uv:attr(a.TEXCOORD_0),images:json.images.map(t=>buf(t.bufferView))};
}
for(const [id,[slug]] of Object.entries(rigs)){
 const {tri,pos,nor,uv,images}=pack(path.resolve(process.argv[2],slug+'.glb'));
 const min=[Infinity,Infinity,Infinity],max=min.map(n=>-n);
 pos.forEach((v,i)=>{const d=i%3;min[d]=Math.min(v,min[d]);max[d]=Math.max(v,max[d])});
 const points=Array.from(pos,(v,i)=>(v-min[i%3]-(i%3===1?0:(max[i%3]-min[i%3])/2))*259/(max[1]-min[1]));
 // The office worker comes on a display stand. Exclude the base from both LODs.
 const keep=id==='clerk'?tri.filter((_,i)=>{
   const k=i-i%3;return Math.max(...tri.subarray(k,k+3).map(t=>points[t*3+1]))>3;
 }):tri;
 const rig=skin(id,points,keep);
 const bind=rig.joints.map(a=>a.map(v=>v/259));
 const positions=new Float32Array(points.map(v=>v/259));
 const [lo]=opt.simplifyWithAttributes(keep,positions,3,uv,2,[.045,.045],null,3*4200,.06,['Permissive','RegularizeLight']);
 const bytes=[],bufferViews=[],accessors=[];let offset=0;
 function view(data){
   const k=bufferViews.push({buffer:0,byteOffset:offset,byteLength:data.byteLength})-1;
   const pad=(4-data.byteLength%4)%4;
   bytes.push(Buffer.from(data.buffer,data.byteOffset,data.byteLength),Buffer.alloc(pad));offset+=data.byteLength+pad;
   return k;
 }
 function attr(a,type,componentType,n,extra={}){
   return accessors.push({bufferView:view(a),componentType,count:a.length/n,type,...extra})-1;
 }
 const attrs={POSITION:attr(positions,'VEC3',5126,3,{min:[0,1,2].map(i=>Math.min(...positions.filter((_,j)=>j%3===i))),max:[0,1,2].map(i=>Math.max(...positions.filter((_,j)=>j%3===i)))}),
   NORMAL:attr(nor,'VEC3',5126,3),TEXCOORD_0:attr(uv,'VEC2',5126,2),
   JOINTS_0:attr(rig.idx,'VEC4',5121,4),WEIGHTS_0:attr(rig.wt,'VEC4',5121,4,{normalized:true})};
 const indices=attr(new Uint16Array(keep),'SCALAR',5123,1);
 const crowd=attr(new Uint16Array(lo),'SCALAR',5123,1);
 const inverseBindMatrices=attr(new Float32Array(bind.flatMap(([x,y,z])=>[1,0,0,0,0,1,0,0,0,0,1,0,-x,-y,-z,1])),'MAT4',5126,16);
 const nodes=bones.map((name,i)=>({name,translation:bind[i].map((v,k)=>v-(bind[parent[i]]?.[k]||0))}));
 parent.forEach((p,i)=>{if(p>=0)(nodes[p].children??=[]).push(i)});
 nodes.push({skin:0,mesh:0});
 const maps=[];
 for(let i=0;i<3;i++){
   const pixels=await sharp(images[i]).resize(i===0?1024:i===2?768:512).jpeg({quality:i===0?90:84}).toBuffer();
   maps.push({bufferView:view(pixels),mimeType:'image/jpeg'});
 }
 const data={asset:{version:'2.0',generator:'Dock 07',copyright:'CC0 source mesh https://mint.gg/free-3d-models/'+slug},
   nodes,scenes:[{nodes:[0,17]}],scene:0,meshes:[{primitives:[{attributes:attrs,indices,material:0}],extras:{crowd}}],
   skins:[{joints:bones.map((v,i)=>i),inverseBindMatrices,skeleton:0}],images:maps,textures:maps.map((_,source)=>({source})),
   materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0},metallicRoughnessTexture:{index:1}},normalTexture:{index:2}}],
   bufferViews,buffers:[{byteLength:offset}],accessors};
 const j=Buffer.from(JSON.stringify(data)),pad=Buffer.alloc((4-j.length%4)%4,32),size=j.length+pad.length;
 const header=new Uint32Array([0x46546c67,2,28+size+offset,size,0x4e4f534a]);
 fs.writeFileSync(path.join(out,id+'.glb'),Buffer.concat([Buffer.from(header.buffer),j,pad,Buffer.from(new Uint32Array([offset,0x004e4942]).buffer),...bytes]));
 console.log(id,keep.length/3,lo.length/3,offset);
}
