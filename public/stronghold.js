// All placements and damage come from the room. Local state only times the
// animations, so reconnecting never leaves an obsolete barricade on screen.
;(function(){
'use strict';
const tau=Math.PI*2,step=()=>Fortress.CELL;
const clamp=v=>Math.min(1,Math.max(0,v));
const smooth=v=>clamp(v)**2*(3-2*clamp(v));
const distance=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
const key=(x,y)=>x+4096*y;
// The same forecast palette drives the sky, sea mist, back-light and the
// low-spec renderer. Crimson is reserved for the authoritative boss flag.
const eclipses=[
  {rim:0x68e9ff,fill:0x8fbbff,fog:0x061632,wash:'#06142b'},
  {rim:0x78f6e3,fill:0x87cddf,fog:0x0a323b,wash:'#063234'},
  {rim:0x94a5ff,fill:0xb6c4ff,fog:0x201849,wash:'#1b1445'},
  {rim:0xe484ff,fill:0xb6a9ed,fog:0x3f1e4f,wash:'#391442'},
  {rim:0xffa16c,fill:0x98c3ff,fog:0x4d2523,wash:'#451e1b',ash:true},
  {rim:0xff627a,fill:0xbfbfff,fog:0x54192b,wash:'#4f1024',ash:true}
];
const siegeMoon={rim:0xff3219,fill:0xb9b1ff,fog:0x691726,wash:'#680f12',ash:true};
const effects=[],recent=new Map(),hits=[];
const lifetimes={construct:960,demolish:830,damageBase:350,towerShot:170,gather:790,trap:540,
  barrier:1030,mend:1140,jammer:820,mender:920,sapper:780,research:1420,evolve:1300};
const branchColors={core:[0x62dcff,0x57ff9d],tower:[0x8cf3ff,0xeb8aff],
  wall:[0xff4d20,0xffdd69],trap:[0x6ae9ff,0xff8b23]};
const researchColors={salvage:0xffbb60,foundry:0xffbb60,refinery:0xffbb60,
  tools:0x57ff9d,plating:0x57ff9d,shelter:0x57ff9d,
  belt:0x62dcff,relay:0x62dcff,armory:0x62dcff};
const branch=b=>b?.spec?branchColors[b.type]?.[b.spec==='specA'?0:1]:0;
const css=tint=>'#'+tint.toString(16).padStart(6,'0');
function effectColor(e){
  if(e.type==='towerShot'||e.type==='trap')return branch({spec:e.spec,type:e.type==='trap'?'trap':'tower'})||0;
  if(e.type==='barrier')return branchColors.core[0];
  if(e.type==='mend')return branchColors.core[1];
  if(e.type==='evolve')return 0xff6639;
  if(e.type==='research')return researchColors[e.kind]||0x89edff;
  const v=window.Abilities?.variants[e.type];
  return v?parseInt(v.color.slice(1),16):0
}
function event(e){
  if(!Object.hasOwn(lifetimes,e.type))return;
  const v={...e,born:performance.now()};
  effects.push(v);if(effects.length>132)effects.shift();
  if(['construct','damageBase','towerShot','trap','mend'].includes(e.type)){
    recent.set(e.type+key(e.x,e.y),v);
    // A secondary ricochet starts at an enemy, not at a grid coordinate.
    // Long runs must not retain each individual impact location.
    if(recent.size>170)for(const [k,p] of recent)if(v.born-p.born>1250)recent.delete(k)
  }
}
let clock;
function reset(){effects.length=0;recent.clear();hits.length=0;clock=null}
function falloff(o,type,t,ms){
  const v=recent.get(type+key(o.x,o.y));
  return v?clamp(1-(t-v.born)/ms):0
}
function sky(camp,wave){
  if(!camp)return null;
  const now=performance.now();
  if(!clock||clock.left!==camp.left||clock.phase!==camp.phase||clock.wave!==wave)
    clock={wave,phase:camp.phase,left:camp.left,t:now};
  const left=camp.left-clamp((now-clock.t)*.001);
  const dawn=camp.phase==='day'&&wave>1?clamp(1-(camp.duration-left)/6):0;
  const u=camp.phase==='night'?1:camp.phase==='dusk'?clamp(1-left/12):dawn;
  const night=smooth((u-.39)/.61),day=1-smooth(u/.58);
  const eclipse=camp.endless?(camp.bossNight?siegeMoon:eclipses[camp.evolution]||eclipses[0]):null;
  return {night,day,dusk:1-night-day,eclipse}
}
function preview(){
  const q=window.BuildUI?.preview;
  return q&&Number.isFinite(q.x)&&Number.isFinite(q.y)?q:null
}
// Only occupy the visible silhouette. Ground picking still works in the
// surrounding gap and an unplaced blueprint never captures the pointer.
function pick(x,y,ground){
  if(!window.BuildUI?.open?.())return ground;
  let best=1,hit;
  for(const b of hits){
    const score=((x-b.u)/b.w)**2+((y-b.v)/b.h)**2;
    if(score<best){best=score;hit=b}
  }
  return hit?{x:hit.x,y:hit.y}:ground
}
function site(b,camp){
  if(b.type!=='wall')return false;
  const stepX=step(),x=b.x,z=b.y;
  // Rotate the segment toward neighbouring walls. Outermost isolated
  // segments face away from the core while both ends of a corner interlock.
  let horizontal=false,vertical=false;
  for(const q of camp.buildings)if(q.type==='wall'){
    if(q.x===x&&Math.abs(q.y-z)===stepX)vertical=true;
    if(q.y===z&&Math.abs(q.x-x)===stepX)horizontal=true
  }
  return vertical&&horizontal?2:vertical?1:horizontal?0:
    camp.core&&Math.abs(x-camp.core.x)>Math.abs(z-camp.core.y)?1:0
}
const altitude=b=>({core:82+5*(b.level-1),wall:31+7*b.level,tower:45+10*b.level,trap:b.spec?16:11})[b.type]||24;
const spotlight=time=>-.91+Math.sin(time*.42)*1.8;
function create(T,scene,port,low){
  const root=new T.Group();root.name='Siege · fieldworks';scene.add(root);
  const plate=new T.MeshStandardMaterial({metalness:.35,roughness:.68,flatShading:true});
  const lit=new T.MeshBasicMaterial({toneMapped:false});
  const ghost=new T.MeshBasicMaterial({transparent:true,opacity:.21,depthWrite:false,toneMapped:false});
  // Dynamic batches keep the draw count independent of the length of a wall.
  const batches=[];
  function batch(geo,mat,cap){
    const mesh=new T.InstancedMesh(geo,mat,cap);
    mesh.frustumCulled=false;mesh.count=0;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.castShadow=mat===plate&&!low;mesh.receiveShadow=mat===plate;
    root.add(mesh);batches.push(mesh);return mesh
  }
  const cube=new T.BoxGeometry(),round=new T.CylinderGeometry(1,1,1,12);
  const taper=new T.ConeGeometry(1,1,5),solid=batch(cube,plate,5120);
  const drum=batch(round,plate,1230),tooth=batch(taper,plate,1640),lens=batch(cube,lit,1320);
  const hologram=batch(cube,ghost,4096),holoDrum=batch(round,ghost,1024),holoSpike=batch(taper,ghost,960);
  const shadow=batch(new T.PlaneGeometry(),new T.MeshBasicMaterial({
    color:0x000309,map:port.halo,transparent:true,opacity:.88,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2
  }),96);
  shadow.renderOrder=1;
  const shield=new T.Mesh(new T.SphereGeometry(1,low?21:36,12,0,tau,0,Math.PI/2),new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,uniforms:{t:{value:0}},
    vertexShader:`varying vec3 n;varying vec3 ray;varying vec2 st;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        n=normalMatrix*normal; ray=-p.xyz; st=uv;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`varying vec3 n;varying vec3 ray;varying vec2 st;uniform float t;
      void main(){
        float f=pow(1.-abs(dot(normalize(n),normalize(ray))),2.85);
        float pulse=pow(.5+.5*cos(st.y*19.-t*4.),12.);
        float seams=smoothstep(.986,1.,cos(st.x*150.7964));
        gl_FragColor=vec4(.21,.71,1.,.015+.32*f+.085*pulse+.08*seams*(1.-st.y));
      }`
  }));
  shield.renderOrder=4;shield.visible=false;root.add(shield);
  const frame=new T.Object3D(),local=new T.Object3D(),join=new T.Matrix4(),tint=new T.Color();
  const hot=new T.Color(0xff3e16);
  const known=new Set();
  let x,z,y,stretch=1,faded=false,outline=0,hit=0,wear=1,slopeX=0,slopeZ=0,cutaway=null;
  const ink=0x101c26,black=0x08121d,steel=0x5d757c,silver=0xbec8bd,white=0xfff0cb;
  const metal=0x324350,amber=0xff9a21,gold=0xffd674,teal=0x37f5dd,coral=0xff4228;
  const glow=(u,v,w,r,c,a)=>{if(!faded)port.glow.point(x+u,y+v,z+w,r,c,a)};
  function orient(a=0,offset=0){
    frame.position.set(x,y+offset,z);frame.scale.y=stretch;
    frame.rotation.set(slopeZ,-a,slopeX,'ZXY');frame.updateMatrix()
  }
  function part(batch,x,y,z,w,h,d,color,ry=0,rz=0,rx=0){
    local.position.set(x,y,z);local.rotation.set(rx,ry,rz,'YXZ');local.scale.set(w,h,d);local.updateMatrix();
    join.multiplyMatrices(frame.matrix,local.matrix);
    if(cutaway&&batch!==shadow&&cutaway(join.elements,w,h,d))return;
    const m=faded?(batch===drum?holoDrum:batch===tooth?holoSpike:hologram):batch;
    if(m.count===m.instanceMatrix.count)return;
    m.setMatrixAt(m.count,join);
    tint.setHex(outline||color);
    if(!outline&&batch!==lens){
      if(wear<1)tint.multiplyScalar(wear);
      if(hit)tint.lerp(hot,.75*hit)
    }
    m.setColorAt(m.count++,tint)
  }
  const box=(...args)=>part(solid,...args),led=(...args)=>part(lens,...args);
  function core(b,time,night,camp){
    const hp=b.hp/b.maxHp,alert=hp<.32,signal=alert?coral:teal;
    const coat=[0,0xb55d31,0x32849a,0x835493][b.level];
    // Bolt-down turntable with an open brazier, batteries, armoured shield
    // segments and an independently tracking floodlight above the generator.
    part(drum,0,0,0,34,12,34,ink);
    part(drum,0,6,0,30,6,30,steel);
    part(drum,0,10,0,26,5,26,ink);
    for(let i=0;i<8;i++){
      orient(i*tau/8);
      box(29,8,0,9,8,16,i%2?metal:coat);
      box(31,12,0,5,1.5,9,i%2?silver:amber);
      if(i%2){
        box(28,23,0,8,22,18,metal,0,.19);
        box(29,32,0,8,4,20,gold,0,.19);
        led(34,21,0,2,3,11,signal,0,.19)
      }
    }
    orient();
    box(0,27,-7,38,34,24,metal);
    box(0,43,-7,45,6,26,ink);
    for(const s of [-1,1]){
      part(drum,22*s,26,-7,8,30,8,coat);
      for(const h of [15,34,40])part(drum,22*s,h,-7,8.7,3,8.7,h===34?silver:ink);
      box(21*s,25,4,8,19,6,ink);
      led(21*s,26,8,4,14,1,signal);
      box(18*s,55,-11,3,36,3,silver);
      box(18*s,45,-11,6,20,6,black);
      led(18*s,74,-11,4,4,4,signal);
      glow(18*s,75,-11,27,signal,.5+.4*Math.sin(time*4)**6)
    }
    for(let j=-2;j<=2;j++)box(j*6,31,6,4,19,2,j?steel:amber);
    for(let j=-1;j<=1;j++)box(0,32+j*5,8,31,2,2,ink);
    part(drum,0,48,-6,14,7,14,coat);
    part(drum,0,56,-6,7,14,7,steel);
    box(0,58,-5,26,5,11,ink);
    for(let j=-1;j<=1;j++)led(j*6,58,1,4,3,2,gold);
    for(const s of [-1,1]){
      box(27*s,54,-12,13,6,17,metal,0,s*.46);
      led(27*s,58,-12,11,2,14,0x66bdff,0,s*.46)
    }
    orient(spotlight(time));
    part(drum,0,63,0,9,7,9,ink);
    box(0,69,0,21,12,22,coat);
    box(9,68,0,7,13,24,black,0,-.25);
    for(const s of [-1,1])led(13,67,s*5.5,3,9,9,night>.12?0xe2ffff:silver,0,-.25);
    orient();
    part(drum,0,16,19,12,11,12,0x7e4633);
    part(drum,0,22,19,13,3,13,ink);
    for(let j=-1;j<=1;j++)box(0,25,19,22,4,4,0x723914,j*1.04);
    if(camp.endless){
      const hue=branch(b)||0x79dfff;
      // Three strips double as a physical research display on the generator.
      let slot=-4;
      for(const id in researchColors){
        if(known.has(id))led(slot*4,45.5,6,2.6,2.2,3,researchColors[id]);
        slot++
      }
      if(known.has('foundry')){
        for(const sign of [-1,1]){
          const h=sign===1?64:58;
          part(drum,sign*30,h-13,-22,4.5,31,4.5,steel);
          part(drum,sign*30,h,-22,6,6,6,ink);
          led(sign*30,h+4,-22,7,2,7,known.has('refinery')?coral:gold);
          if(known.has('refinery')&&!cutaway&&!outline){
            glow(sign*30,h+6,-22,32,amber,.48+.22*Math.cos(time*6));
            for(let j=0;j<3;j++){
              const t=(time*.72+j*.33+sign*.17+1)%1;
              port.smoke.point(x+sign*30+31*t*t,y+h+t*82,z-22,18+t*42,0x25313f)
            }
          }
        }
      }
      if(known.has('tools')){
        box(30,13,18,12,17,9,0x347459);
        box(30,21,18,14,5,11,metal);
        if(known.has('shelter')){
          led(30,13,23,9,3,1,white);led(30,13,23,3,9,1,white)
        }else box(30,13,23,3,10,1,silver,0,-.63)
      }
      for(const sign of [-1,1]){
        if(b.level>1){
          box(27*sign,32,-7,9,33,17,metal);
          box(28*sign,47,-7,11,8,20,coat);
          for(const h of [26,33,40])box(28*sign,h,2,9,3,3,silver)
        }
        if(b.level>2){
          box(sign*19,69,-12,7,30,7,ink);
          box(sign*19,82,-12,11,5,11,coat);
          led(sign*19,85,-12,8,2,8,hue)
        }
        if(b.spec==='specA'){
          for(let j=0;j<3;j++){
            box(sign*19,62+7*j,-12,12,4,12,steel);
            led(sign*19,64+7*j,-12,11,2,11,hue)
          }
          glow(sign*19,81,-12,58,hue,b.shield?.82:.29)
        }else if(b.spec==='specB'){
          box(sign*24,63,-6,21,20,6,ink);
          led(sign*24,63,-2,15,5,2,hue);
          led(sign*24,63,-2,5,15,2,hue);
          box(sign*30,58,-6,5,27,6,steel,0,-sign*.65)
        }
      }
      if(!outline&&b.shield>0){
        shield.visible=true;shield.material.uniforms.t.value=time;
        shield.position.set(x,y-3,z);shield.scale.set(b.range,112,b.range)
      }
      if(!outline&&b.spec==='specB'){
        const flight=falloff(b,'mend',time*1000,1140);
        for(let j=0;j<3;j++){
          const a=j*tau/3+time*1.48;
          const r=39+96*Math.sin(flight*Math.PI);
          const dx=Math.cos(a)*r,dz=Math.sin(a)*r,dy=53+Math.sin(time*3+j)*6;
          box(dx,dy,dz,8,6,9,ink,-a);
          box(dx,dy+3,dz,6,2,6,silver);
          led(dx,dy+1,dz+5,5,2,2,hue);
          glow(dx,dy,dz,21,hue,.68)
        }
      }
    }
    if(b.hp>0&&!faded&&!cutaway){
      glow(0,30,23,124,0xff6c17,.62+.17*Math.sin(time*13));
      for(let i=0;i<(low?17:32);i++){
        const t=(i*.39+time*(1.12+i%5*.15))%1;
        glow(Math.sin(i*5+time*4)*7+13*t*t,24+t*(i%4?26:72),20+Math.cos(i*5)*7,(i%4?26:6)*(1-t),i%2?0xff580f:0xffc036,1.9)
      }
      const a=spotlight(time);
      glow(15*Math.cos(a),67,15*Math.sin(a),85,0xc8faff,night*.98)
    }
  }
  function wall(b,rot){
    const l=b.level,cap=22+7*l;
    const build=(a)=>{
      orient(a);
      box(0,1,0,63,12,20,ink);
      if(l===1){
        for(let j=0;j<3;j++)box(0,8+j*8,0,63,7,12,[0x74412b,0xb06a32,0xe99746][j],0,Math.sin(j+b.x)*.034);
        for(const s of [-1,1])box(0,16,s*7,49,5,3,0x904924,0,s*.39)
      }else{
        box(0,cap/2,0,63,cap-2,l===2?16:22,metal);
        for(let i=-2;i<=2;i++){
          box(i*12,cap*.52,0,10,cap-8,l===2?18:24,l===2?0x41778a:0x74372d);
          if(l>2&&b.spec!=='specB')part(tooth,i*12,cap+6,0,5,14,5,b.spec?amber:silver,0,-.3)
        }
        box(0,cap-3,0,64,5,l===2?19:25,l===2?silver:amber)
      }
      for(const s of [-1,1]){
        box(s*24,cap*.5,0,7,cap+4,l===3?26:20,ink);
        box(s*24,cap+3,0,9,4,l===3?27:21,steel);
        led(s*24,cap+5,0,5,1.5,9,l===1?gold:l===2?teal:coral);
        for(const q of [-1,1])box(s*24,12,q*13,6,27,5,l===1?steel:silver,0,0,-q*.44)
        if(known.has('plating')){
          box(s*24,cap*.52,0,10,cap*.65,l===3?30:24,0x53776e);
          box(s*24,cap*.36,0,10,4,l===3?31:25,silver)
        }
      }
      if(l===3)for(let j=-1;j<=1;j++)box(j*11,24,13,5,20,2,amber,0,-.5);
      if(b.spec==='specA')for(const sign of [-1,1]){
        led(0,cap-6,sign*13,45,4,2,branch(b));
        for(let j=-2;j<=2;j++)part(tooth,j*12,27,sign*18,4,23,4,j%2?0xee4320:silver,0,0,sign*1.2)
      }else if(b.spec==='specB'){
        box(0,cap+2,0,59,6,32,steel);
        for(const sign of [-1,1]){
          box(0,23,sign*15,58,35,6,ink,0,0,-.16*sign);
          for(const u of [-18,0,18]){
            box(u,23,sign*19,16,32,6,0x917341,0,0,-.16*sign);
            box(u,32,sign*21,14,4,3,amber)
          }
          led(sign*20,cap+6,0,13,2,19,branch(b))
        }
      }
    };
    build(rot?Math.PI*.5:0);
    if(rot===2)build(0)
  }
  function tower(b,time,kick,active){
    const a=b.a||0,l=b.level,h=29+10*l,empty=!b.ammo;
    const paint=b.spec==='specA'?0x336a9a:b.spec==='specB'?0x8b479f:[0,0x968356,0x42788c,0xc54a21][l];
    const light=b.jam?0xff43ec:empty?coral:active?branch(b)||teal:amber;
    part(drum,0,0,0,27,9,27,metal);
    part(drum,0,5,0,20,6,20,ink);
    for(let i=0;i<4;i++){
      orient(Math.PI*.25+i*Math.PI*.5);
      box(21,6,0,18,9,10,ink);
      box(15,h*.43,0,7,h*.76,7,steel,0,.44);
      box(25,11,0,6,2,8,amber)
    }
    part(drum,0,h*.41,0,7+2*l,h*.77,7+2*l,metal);
    for(let j=0;j<l;j++)part(drum,0,11+6*j,0,10+2*l,3,10+2*l,amber);
    part(drum,0,h-12,0,17,8,17,ink);
    part(drum,0,h-7,0,14,4,14,silver);
    orient(a,h);
    const offset=kick*6;
    box(-4,0,0,30,14,20,metal);
    box(-7,7,0,24,7,22,paint);
    box(-7,12,0,11,5,10,black);
    led(-1,12,0,3,3,7,light);
    if(known.has('belt')){
      box(-18,-4,12,10,18,11,0x496440);
      for(let j=0;j<4;j++)box(-18+j*2.7,5,12,1.8,6,8,gold);
      if(known.has('relay')){
        box(-13,15,-10,2,21,2,silver);
        led(-13,26,-10,4,4,4,b.jam?coral:teal)
      }
      if(known.has('armory')){
        part(drum,-18,-3,-13,7,12,7,steel,0,0,Math.PI/2);
        box(-18,-3,-20,5,11,2,amber)
      }
    }
    for(let j=0;j<l;j++)led(-14+5*j,11,8,3,1.5,4,gold);
    for(const s of [-1,1]){
      box(-6,-1,s*13,17,15,7,paint);
      box(-8,6,s*13,16,3,8,steel);
      if(l>1)box(3,1,s*14,19,19,4,paint,s*.24);
      if(l>2)led(0,6,s*17,11,2,2,amber,s*.24)
    }
    if(b.spec==='specA'){
      box(31-offset,0,0,49,11,12,ink);
      box(52-offset,0,0,20,7,7,silver);
      for(const sign of [-1,1]){
        box(27-offset,0,sign*8,42,14,6,paint);
        led(28-offset,7,sign*9,38,2,3,branch(b))
      }
      part(drum,60-offset,0,0,6,9,6,black,0,Math.PI/2);
      for(let j=0;j<4;j++)box(12+j*9-offset,5,0,4,5,14,steel);
      led(58-offset,0,0,2,14,10,branch(b))
    }else if(b.spec==='specB'){
      for(const sign of [-1,1]){
        box(19,0,sign*11,28,7,7,ink);
        for(let j=0;j<4;j++)box(15+j*5,0,sign*11,3,12,12,j%2?paint:steel);
        led(34,0,sign*11,8,8,8,branch(b))
      }
      box(17,0,0,21,5,5,silver);
      led(28,0,0,6,6,6,white)
    }else for(const sign of l===1?[0]:[-1,1]){
      const u=sign*6.5;
      box(16-offset,0,u,20,9,9,ink);
      if(l===3){
        for(let j=0;j<4;j++){
          const p=(kick?time*9:0)+j*tau/4;
          part(drum,32-offset,Math.sin(p)*3,u+Math.cos(p)*3,1.7,24,1.7,silver,0,Math.PI/2)
        }
      }else part(drum,30-offset,0,u,3,22,3,silver,0,Math.PI/2);
      for(const dx of [25,40])part(drum,dx-offset,0,u,l>2?5.4:4.1,5,l>2?5.4:4.1,dx===25?amber:ink,0,Math.PI/2)
    }
    if(empty||b.jam)glow(0,h+12,0,53,light,.58+.39*Math.cos(time*6))
    else if(active)glow(0,h+13,0,34,light,.34+.1*Math.cos(time*4))
  }
  function trap(b,fire,active){
    const l=b.level;
    box(0,0,0,50,7,50,ink);
    for(const sign of [-1,1]){
      box(23*sign,4,0,5,5,50,steel);
      box(0,4,23*sign,50,5,5,l===1?0xe3a135:l===2?teal:coral);
      for(let i=-2;i<=2;i++)box(i*9,7,23*sign,4,1,7,ink,.47)
    }
    if(b.spec==='specA'){
      part(drum,0,5,0,20,7,20,0x206382);
      part(drum,0,10,0,9,7,9,silver);
      for(let i=0;i<6;i++){
        orient(i*tau/6);
        led(13,10,0,16,3,3,branch(b));
        part(tooth,15,12,0,5,12+fire*27,5,0x9afbff,0,-.39)
      }
      glow(0,14,0,55,branch(b),.35+fire);
      return
    }
    if(b.spec==='specB'){
      part(drum,0,6,0,20,8,20,steel);
      part(drum,0,10+fire*11,0,16,6+22*fire,16,0x9a431c);
      for(let i=0;i<4;i++){
        orient(i*tau/4);
        led(12,15+fire*22,0,8,3,16,branch(b));
        box(17,10,17,8,15,8,steel)
      }
      return
    }
    const n=l+2;
    for(let i=0;i<n;i++){
      const u=(i-(n-1)*.5)*36/(n-1);
      box(0,5,u,39,4,6,metal);
      for(let j=0;j<n;j++){
        const h=(active?6:3)+1.4*l+22*fire;
        part(tooth,(j-(n-1)*.5)*36/(n-1),6+h*.5,u,3.6,h,3.6,fire?white:silver)
      }
    }
  }
  function cache(){
    box(0,8,0,33,19,25,0x39324a);
    box(0,18,0,35,4,27,0x9877af);
    for(const s of [-1,1]){
      box(12*s,10,0,4,22,28,ink);
      led(12*s,21,0,3,2,14,0xe2a2ff)
    }
    box(-1,23,-4,17,4,3,silver,.14);
    box(0,24,3,5,4,10,steel,-.2);
    if(known.has('salvage'))led(0,12,13,15,4,2,gold);
    glow(0,23,0,49,0xb071ff,.63)
  }
  function update(s,t,motion,project){
    root.visible=!!s.camp;
    if(!root.visible)return;
    const camp=s.camp,time=motion?t*.001:0,q=preview();
    const {night}=sky(camp,s.wave);
    shield.visible=false;
    known.clear();
    for(const id of camp.tech||[])known.add(id);
    for(const m of batches)m.count=0;
    const onScreen=(u,v)=>u>-190&&u<innerWidth+190&&v>-190&&v<innerHeight+190;
    const heroes=s.players.filter(p=>p.connected&&p.hp).map(p=>project(p.x,p.y,27));
    // Let corpses pile up against solid cover without making the whole
    // perimeter disappear. Only fade if the attacker's head is hidden.
    const hostiles=s.zombies.map(p=>project(p.x,p.y,p.type==='tank'?65:p.type==='boss'?91:39));
    const behind=([u,v])=>Math.abs(u-left)<half&&v<=bottom&&v>top;
    let left,half,bottom,top;
    // A squad often assembles directly on the generator. Cut through its
    // individual panels at eye level, leaving the base and light mast intact.
    function coversOperator(matrix,w,h,d){
      if(matrix[13]<y+10)return false;
      const [u,v]=project(matrix[12],matrix[14],matrix[13]-y);
      const rx=half*(14+Math.min(14,Math.max(w,d)*.38))/36;
      const ry=half*(34+Math.min(12,h*.54))/36;
      return heroes.some(([a,b])=>Math.abs(a-u)<rx&&Math.abs(b-v)<ry)
    }
    function place(b,ghost=false){
      x=b.x;z=b.y;
      const [u,v]=project(x,z);
      if(!onScreen(u,v))return;
      y=Terrain.height(x,z);
      slopeX=Math.atan((Terrain.height(x+8,z)-Terrain.height(x-8,z))/16);
      slopeZ=-Math.atan((Terrain.height(x,z+8)-Terrain.height(x,z-8))/16);
      const h=altitude(b);
      left=u;half=Math.abs(project(x+36,z)[0]-u);
      bottom=v+half*.37;top=project(x,z,h)[1];
      cutaway=b.type==='core'&&!ghost&&heroes.some(behind)?coversOperator:null;
      faded=ghost||b.type!=='trap'&&b.type!=='core'&&(heroes.some(behind)||hostiles.some(behind));
      outline=ghost?(b.valid?0x53fce0:0xff533d):0;
      hit=ghost?0:falloff(b,'damageBase',t,240);
      wear=ghost||!b.maxHp?1:.48+.52*clamp(2*b.hp/b.maxHp);
      const op=recent.get('construct'+key(x,z))?.action;
      const raise=motion&&!ghost&&op===b.type?falloff(b,'construct',t,340):0;
      stretch=1-(raise**3)*.8;
      if(motion&&hit)x+=Math.sin(85*time)*2.1*hit;
      orient();
      if(!faded)part(shadow,0,.74,0,b.amount?77:121,b.amount?63:100,1,0xffffff,0,0,-Math.PI/2);
      // Bed traps and boards follow the ramp. The generator and tower
      // footings extend to the downhill side so the machinery stays level.
      if(b.type==='core'||b.type==='tower'){
        const r=b.type==='core'?33:26,rise=r*Math.hypot(slopeX,slopeZ);
        slopeX=slopeZ=0;
        y+=rise*.68;orient();
        if(rise>.85)part(drum,0,-rise,0,r,2*rise,r,metal)
      }
      if(b.type==='core')core(b,time,night,camp);
      else if(b.type==='wall')wall(b,site(b,camp));
      else if(b.type==='tower')tower(b,time,motion?falloff(b,'towerShot',t,128):0,camp.phase==='night');
      else if(b.type==='trap')trap(b,motion?falloff(b,'trap',t,465):0,camp.phase==='night');
      else cache();
      if(b.acid>0&&!ghost)glow(0,h*.32,0,70,0xdbff3d,.51+.14*Math.sin(time*9));
      if(b.hp<b.maxHp*.34&&!ghost&&!faded){
        for(let j=0;j<6;j++){
          const f=(time*(.92+j*.17)+j*.357)%1;
          glow(9*Math.sin(j*4)+f*12,h*.47+f*47,9*Math.cos(j*2),11-6*f,0xff6712,1.3-f);
          if(j%2===0)port.smoke.point(x+27*f*f,y+h*.52+f*60,z,31+f*30,0x28333c)
        }
      }
    }
    for(const p of camp.caches)place(p);
    for(const b of camp.buildings)place(b);
    if(q&&!q.selected)place({...q,level:1,maxHp:1,hp:1,ammo:1},true);
    for(const e of effects){
      const d=clamp((t-e.born)/lifetimes[e.type]);
      if(d===1||!onScreen(...project(e.x,e.y)))continue;
      const gun=e.type==='towerShot',fix=e.type==='construct'||e.type==='research',hurt=e.type==='damageBase',trap=e.type==='trap';
      const b=camp.buildings.find(b=>b.x===e.x&&b.y===e.y);
      const h=b?altitude(b)-13:22,col=effectColor(e);
      x=e.x;y=Terrain.height(e.x,e.y);z=e.y;faded=false;
      if(gun){
        const a=Math.atan2(e.y2-z,e.x2-x),len=!b?0:e.spec==='specA'?62:e.spec?36:43;
        glow(len*Math.cos(a),h,len*Math.sin(a),e.spec==='specA'?161:104,col||0xff8813,2.3*(1-d));
        if(col)glow(e.x2-x,22,e.y2-z,72,col,1.65*(1-d))
      }else{
        const color=col||(fix?0x45fff2:trap?0xff3931:0xff9118);
        glow(0,trap?14:h*.72,0,hurt?41:107,color,1.1-d);
        if(motion)for(let j=0;j<(hurt?6:16);j++){
          const a=j*2.4+(e.id||0),r=e.r?e.r*(.21+.79*d):32*(d+.4);
          glow(Math.cos(a)*r,(fix?50*d:h*.65+114*d*(1-d))*(.7+.4*Math.sin(j*5)),Math.sin(a)*r,8-d*5,color,1.4-d)
        }
      }
    }
    for(const m of batches){
      m.visible=!!m.count;
      if(!m.visible)continue;
      m.instanceMatrix.clearUpdateRanges();m.instanceMatrix.addUpdateRange(0,m.count*16);
      m.instanceColor.clearUpdateRanges();m.instanceColor.addUpdateRange(0,m.count*3);
      m.instanceMatrix.needsUpdate=true;m.instanceColor.needsUpdate=true
    }
  }
  return {update,hide:()=>{root.visible=false}}
}

// Shared tactical overlay. Use the same collision-sized cells, range values and
// terrain projection for picking, the placement hologram and the selected tile.
function hud(c,s,me,t,project,k,motion,flat=false){
  const camp=s.camp,base=camp.core,q=preview(),time=motion?t*.001:0;
  const cell=step(),half=cell*.5,placing=q||window.BuildUI?.open?.();
  hits.length=0;
  const ink='#041424',mint='#6bffee',orange='#ffad49',red='#ff654d';
  c.save();c.lineJoin='round';c.lineCap='round';
  function text(msg,x,y,h,color,font=12){
    const [u,v]=project(x,y,h);
    c.font='800 '+font*k+'px system-ui,sans-serif';c.textAlign='center';
    c.lineWidth=3*k;c.strokeStyle=ink;c.strokeText(msg,u,v);c.fillStyle=color;c.fillText(msg,u,v)
  }
  function trace(points,color,width=1,fill){
    c.beginPath();
    for(const p of points)c.lineTo(...project(...p));
    if(fill){c.closePath();c.fillStyle=fill;c.fill()}
    c.lineWidth=width*k;c.strokeStyle=color;c.stroke()
  }
  function ring(x,y,r,color,width=1,fill){
    const pts=[],n=r>120?60:32;
    for(let i=0;i<=n;i++)pts.push([x+r*Math.cos(tau*i/n),y+r*Math.sin(tau*i/n),1]);
    trace(pts,color,width,fill)
  }
  function cellAt(x,y,color){
    const pts=[[x-half,y-half],[x+half,y-half],[x+half,y+half],[x-half,y+half]];
    trace(pts,color,1.8,color+'21');
    for(const [u,v] of pts)trace([[u+(x-u)*.4,v],[u,v],[u,v+(y-v)*.4]],color,3.3)
  }
  const show=base&&distance(base,me)<880;
  if(show){
    for(const f of camp.fronts){
      const a=Math.atan2(f.y-base.y,f.x-base.x),u=Math.cos(a),v=Math.sin(a);
      const point=(r,d)=>[base.x+u*r-v*d,base.y+v*r+u*d,3];
      const attack=camp.phase!=='day';
      if(attack||placing||camp.duration-camp.left<6){
        const color=attack?red:orange;
        for(let j=0;j<3;j++){
          const r=209+j*21-(time*45)%21;
          const chevron=[point(r+11,-16),point(r,0),point(r+11,16)];
          trace(chevron,ink+'8e',5);trace(chevron,color+'b8',2.5)
        }
        if(camp.phase!=='night')text(f.label+'侧来袭',...point(280,0),color,11)
      }
    }
  }
  if(placing){
    if(!q?.selected){
      const start=Fortress.snap(s,me.x,me.y);
      const n=Math.ceil(Fortress.REACH/cell);
      c.beginPath();
      for(let j=-n;j<=n;j++)for(let i=-n;i<=n;i++){
        const x=start.x+i*cell,y=start.y+j*cell;
        if(Math.hypot(x-me.x,y-me.y)>Fortress.REACH||base&&Math.hypot(x-base.x,y-base.y)>Fortress.RADIUS)continue;
        if(!Terrain.walkable(x,y,base?31:65)||Terrain.roomAt(x,y))continue;
        for(const dx of [-1,1])for(const dy of [-1,1]){
          const u=x+dx*(half-1),v=y+dy*(half-1);
          c.moveTo(...project(u-10*dx,v));c.lineTo(...project(u,v));c.lineTo(...project(u,v-10*dy))
        }
      }
      c.lineWidth=1.1*k;c.strokeStyle='#93fff38a';c.stroke();
      c.setLineDash([8*k,8*k]);
      if(show)ring(base.x,base.y,Fortress.RADIUS,mint+'af',1.5);
      ring(me.x,me.y,Fortress.REACH,'#c0f8ff8c',1.3);
      c.setLineDash([]);
    }
  }
  if(q){
    const b=camp.buildings.find(b=>b.x===q.x&&b.y===q.y);
    const type=b?.type||q.type,level=b?.level||1;
    const color=q.selected?orange:q.valid?mint:red;
    const radius=type==='core'?Fortress.RADIUS:b?.range||Fortress.specs[type]?.range[level-1];
    if(radius){
      c.setLineDash([9*k,5*k]);ring(q.x,q.y,radius,color+'b6',1.5,color+'0d');c.setLineDash([])
    }
    cellAt(q.x,q.y,color);
    if(b?.spec&&b.range&&type==='core')ring(b.x,b.y,b.range,css(branch(b)),1.5,css(branch(b))+'13');
    if(q.selected)ring(q.x,q.y,42+2*Math.sin(time*5),orange,2.3);
    else if(!q.valid)for(const sign of [-1,1])trace([[q.x-23,q.y-23*sign,4],[q.x+23,q.y+23*sign,4]],red,2.5)
  }
  const notifications=[];
  for(const b of camp.buildings){
    const {type,x,y,level}=b;
    const core=type==='core',tower=type==='tower';
    if(distance(b,me)>1000)continue;
    const amount=b.hp/b.maxHp,lowAmmo=tower&&b.ammo<=b.capacity*.24;
    const selected=q&&q.x===x&&q.y===y;
    const h=altitude(b)+7;
    const color=amount<.31?red:amount<.64?orange:mint;
    const [u,v]=project(x,y,h);
    const low=project(x,y),high=project(x,y,flat?13:altitude(b));
    const r=Math.abs(project(x+(type==='wall'?29:24),y)[0]-low[0]);
    hits.push({x,y,u:(low[0]+high[0])*.5,v:(low[1]+high[1])*.5,w:r,h:(low[1]-high[1])*.5+r*.59});
    const width=(core?66:32)*k;
    const damaged=amount<1;
    if(core||damaged||selected||placing||lowAmmo||b.jam||b.acid){
      c.fillStyle=ink;c.fillRect(u-width/2-k,v-2*k,width+2*k,(tower?8:5)*k);
      c.fillStyle=color;c.fillRect(u-width/2,v-k,width*clamp(amount),3*k);
      if(tower){
        c.fillStyle=lowAmmo?red:orange;c.fillRect(u-width/2,v+3*k,width*clamp(b.ammo/b.capacity),2*k)
      }
      if(!core&&placing)for(let j=0;j<level;j++){
        c.fillStyle=ink;c.fillRect(u+((j-(level-1)/2)*7-3)*k,v-8*k,6*k,6*k);
        c.fillStyle=b.spec?css(branch(b)):level===3?orange:level===2?mint:'#ffedcb';c.fillRect(u+((j-(level-1)/2)*7-2)*k,v-7*k,4*k,4*k)
      }
    }
    const path=b.spec&&Fortress.specs[type].branches?.[b.spec];
    if(core){
      const name=path?.name||(camp.endless?'核心 '+['','Ⅰ','Ⅱ','Ⅲ'][level]:'据点核心');
      text(name+'  '+Math.round(amount*100)+'%',x,y,h+12,color);
      if(b.shield>0)ring(x,y,b.range,'#66eaffd6',2,'#73caff13')
    }else if(selected&&path)text(path.name,x,y,h+18,css(branch(b)),11);
    else if(!b.ammo&&tower&&!placing&&!b.jam)text('缺弹',x,y,h+10,red,11);
    if(b.jam>0||b.acid>0){
      const [u,v]=project(x,y,core?27:h*.51);
      if(b.jam>0)notifications.push({u,v,color:'#ff8fef',text:'干扰 '+Math.ceil(b.jam)});
      if(b.acid>0)notifications.push({u,v,color:'#dfff48',text:'腐蚀 '+Math.ceil(b.acid)})
    }
  }
  for(const p of camp.caches)if(distance(p,me)<485){
    const {x,y}=p;
    const n=Math.min(p.amount,(camp.capacity||Infinity)-camp.materials);
    text(n>0?'废料 +'+n:'建材已满',x,y,43+2*Math.sin(time*4),n>0?'#ebbeff':'#b7a4c2',11)
  }
  for(let i=effects.length-1;i>=0;i--){
    const e=effects[i],{x,y,type}=e,d=clamp((t-e.born)/lifetimes[type]);
    if(d>=1){effects.splice(i,1);continue}
    if(distance(e,me)>1180)continue;
    const b=camp.buildings.find(b=>b.x===x&&b.y===y),accent=effectColor(e),tint=accent&&css(accent);
    c.globalAlpha=1-d;
    if(type==='towerShot'){
      const l=Math.max(1,Math.hypot(e.y2-y,e.x2-x)),rail=e.spec==='specA';
      const k=b?Math.min(1,(rail?62:e.spec?36:42)/l):0;
      const ray=[[x+k*(e.x2-x),y+k*(e.y2-y),flat?(b?9:6):b?altitude(b)-16:24],[e.x2,e.y2,flat?6:24]];
      trace(ray,tint?tint+'61':'#ff811274',rail?12:6);
      trace(ray,tint||'#ffdc68',rail?4:2.4);trace(ray,'#ffffed',1);
      if(rail)ring(e.x2,e.y2,8+d*40,tint,2)
    }else if(type==='trap'){
      const r=e.r*Math.min(1,d*2.6);
      const color=tint||red;
      ring(x,y,r,color,2.5,color+'33');
      if(e.spec==='specB')ring(x,y,r*.69,color,6);
      for(let j=0;j<10;j++){
        const u=Math.cos(j*tau/10)*r*.69,v=Math.sin(j*tau/10)*r*.69;
        trace([[x+u,y+v,0],[x+u,y+v,23*(1-d)]],tint||orange,2)
      }
    }else if(type==='mend'||type==='barrier'||type==='mender'||type==='sapper'||type==='jammer'){
      const hue=tint||mint;
      ring(x,y,e.r*Math.min(1,.12+d*1.62),hue,2.5,hue+'1e');
      if(type==='mend'||type==='mender'){
        const group=type==='mend'?camp.buildings:s.zombies;
        for(const p of group)if(p.hp>0&&distance(e,p)<=e.r&&p.hp<p.maxHp){
          const h=(type==='mend'?altitude(p):43)+d*29;
          trace([[p.x-6,p.y,h],[p.x+6,p.y,h]],hue,3);
          trace([[p.x,p.y,h-7],[p.x,p.y,h+7]],hue,3)
        }
      }
    }else if(type==='research'||type==='evolve'){
      ring(x,y,53+123*d,tint,2);
      const note=type==='research'?Fortress.tech[e.kind]?.name:'尸群进化  '+e.level;
      if(note)text(note,x,y,123+d*58,tint,14)
    }else if(type==='damageBase'){
      const h=b?altitude(b)*.52:21;
      for(let j=-1;j<=1;j++)trace([[x-8+11*j,y,h-8],[x+10+11*j,y,h+13+18*d]],red,3)
    }else{
      const destroyed=type==='demolish',pickup=type==='gather';
      const name=Fortress.specs[e.kind]?.branches?.[e.action]?.name;
      const msg=destroyed?'工事失守':pickup?'建材 +'+e.amount:name||({
        upgrade:'强化  '+['','I','II','III'][e.level],repair:'修复',reload:'装填',scrap:'回收'
      })[e.action];
      const color=destroyed?red:pickup?'#edbeff':mint;
      ring(x,y,19+48*d,color,2.3);
      if(msg)text(msg,x,y,(b?altitude(b)+20:42)+d*42,color,13)
    }
    c.globalAlpha=1
  }
  if(notifications.length){
    // Projected rows can overlap in the distance. Avoid covering the core
    // health label, and offset multiple debuffs on one tower independently.
    const [u,v]=base?project(base.x,base.y,altitude(base)+15):[-1e5,-1e5];
    const placed=[{u,v,size:67}];
    c.textAlign='center';c.textBaseline='middle';c.font='800 '+10*k+'px system-ui,sans-serif';
    for(const n of notifications){
      let offset=0;
      for(let i=0;i<5;i++){
        if(!placed.some(a=>Math.abs(a.u-n.u)<a.size*k&&Math.abs(a.v-n.v-offset)<16*k))break;
        offset=((i%2)?-1:1)*(1+Math.floor(i/2))*16*k
      }
      const {u,v}=n;
      placed.push({u,v:v+offset,size:41});
      c.fillStyle='#0b1426ec';c.fillRect(u-19*k,v+offset-7*k,38*k,14*k);
      c.fillStyle=n.color;c.fillText(n.text,u,v+offset)
    }
  }
  c.restore()
}

// Canvas clients share the animation timers and silhouettes, including
// retracting spikes and the two magazines on a twin-barrel watchtower.
function flat(c,s,t,motion,visible){
  const camp=s.camp,base=camp.core,q=preview(),time=motion?t*.001:0;
  const {night}=sky(camp,s.wave);
  const known=new Set(camp.tech);
  const black='#091824',iron='#344658',steel='#68808a',silver='#dee2cc',gold='#ffba4c';
  const cyan='#56ffe6',red='#ff5335',copper='#b95f2e';
  function box(x,y,w,h,color){c.fillStyle=color;c.fillRect(x-w/2,y-h/2,w,h)}
  function disk(x,y,r,col){c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=col;c.fill()}
  function bloom(x,y,r,color){
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color+'cc');g.addColorStop(1,color+'00');
    c.save();c.globalCompositeOperation='lighter';disk(x,y,r,g);c.restore()
  }
  function spike(x,y,h,col){
    c.beginPath();c.moveTo(x-4,y);c.lineTo(x+1,y-h);c.lineTo(x+4,y);c.fillStyle=col;c.fill()
  }
  function segment(b,angle){
    const {level,spec}=b;
    c.save();c.rotate(angle);
    const h=14+level*4;
    box(0,1,64,h+5,black);
    box(0,-4,62,h-3,level===1?'#744130':level===2?'#286876':'#924533');
    box(0,-h/2,62,6,level===1?'#cb884b':level===2?steel:gold);
    if(level>1)for(let i=-2;i<=2;i++){
      box(i*12,-3,3,h-8,iron);
      if(level===3&&spec!=='specB')spike(i*12,-h/2-3,9,spec?red:silver)
    }
    for(const sign of [-1,1]){
      box(sign*23,-3,9,h+10,black);box(sign*23,-5,6,h+8,steel);
      box(sign*23,-h*.59,5,5,[gold,gold,cyan,red][level])
      if(known.has('plating'))box(sign*23,-5,8,h-5,'#93ada4')
    }
    if(spec==='specB'){
      for(const i of [-1,0,1]){
        box(i*18,-2,17,33,black);box(i*18,-2,13,29,'#ae844d');box(i*18,-11,12,6,gold)
      }
    }else if(spec==='specA'){
      c.rotate(Math.PI);
      for(let j=-2;j<=2;j++)spike(j*12,-11,9,red)
    }
    c.restore()
  }
  function render(b,ghost=false){
    if(!visible(b,112))return;
    c.save();c.translate(b.x,b.y);
    const l=b.level,a=b.a||0;
    const accent=b.spec&&css(branch(b));
    const hit=falloff(b,'damageBase',t,240);
    if(motion&&hit)c.translate(3*hit*Math.sin(time*51),0);
    if(ghost)c.globalAlpha=.48;
    box(3,5,52,47,'#00121b76');
    if(b.type==='core'){
      disk(0,0,35,black);disk(0,-4,33,steel);disk(0,-4,28,iron);
      for(let i=0;i<8;i++){
        c.save();c.rotate(tau*i/8);box(29,0,9,15,black);box(29,0,7,11,i%2?gold:cyan);c.restore()
      }
      box(0,-6,44,36,black);box(0,-10,39,26,[0,copper,'#398db0','#985dc0'][l]);
      for(const sign of [-1,1]){
        box(sign*22,-10,9,25,iron);box(sign*22,-17,6,14,cyan);
        box(sign*22,-29,l===1?3:6,l*4+13,silver);disk(sign*22,-38,3,cyan);
        if(l>1)box(sign*28,-10,7,28,steel);
        if(b.spec==='specA'){
          for(let j=0;j<3;j++)box(sign*22,-23-6*j,13,3,accent);
          bloom(sign*22,-38,21,accent)
        }else if(b.spec==='specB'){
          box(sign*23,-28,17,17,black);
          box(sign*23,-28,13,4,accent);box(sign*23,-28,4,13,accent)
        }
      }
      let j=-4;
      for(const id in researchColors){
        if(known.has(id))box(j*4,4,3,3,css(researchColors[id]));
        j++
      }
      if(known.has('foundry'))for(const sign of [-1,1]){
        box(sign*31,-23,9,17,steel);box(sign*31,-32,10,6,black);
        box(sign*31,-33,6,3,known.has('refinery')?red:gold)
      }
      if(known.has('tools')){
        box(25,14,14,14,'#347459');
        box(25,14,8,3,silver);
        if(known.has('shelter'))box(25,14,3,8,silver)
      }
      if(b.spec==='specB')for(let j=0;j<3;j++){
        const a=j*tau/3+time*1.48,r=41+96*Math.sin(falloff(b,'mend',t,1140)*Math.PI);
        const u=r*Math.cos(a),v=r*Math.sin(a);
        box(u,v,10,9,black);box(u,v,6,3,accent)
      }
      disk(0,-13,16,black);disk(0,-13,12,steel);disk(0,-13,8,iron);
      c.save();c.translate(0,-13);c.rotate(spotlight(time));box(9,0,13,18,black);box(14,0,5,14,cyan);c.restore();
      disk(0,17,11,black);disk(0,17,9,copper);bloom(0,16,58+night*55,'#fb6524');
      for(let j=0;j<14;j++){
        const pct=(time*1.8+j*.33)%1;
        box(Math.sin(j*4+time*4)*7+pct**2*10,18-pct*24,6-4*pct,9-5*pct,j%2?silver:gold)
      }
    }else if(b.type==='wall'){
      const rot=site(b,camp);
      if(rot!==1)segment(b,0);
      if(rot)segment(b,Math.PI/2)
    }else if(b.type==='tower'){
      const tone=b.spec==='specA'?'#327caa':b.spec==='specB'?'#934798':[0,'#938051','#457789','#cc5e34'][l];
      disk(0,0,26,black);disk(0,-2,22,steel);disk(0,-4,18,iron);
      for(const sign of [-1,1])for(const side of [-1,1]){
        box(sign*17,side*17,11,11,black);box(sign*17,side*17,6,6,gold)
      }
      c.translate(0,-6);c.rotate(a);
      const offset=motion?falloff(b,'towerShot',t,138)*7:0;
      if(b.spec==='specA'){
        box(34-offset,0,55,16,black);box(32-offset,0,52,7,silver);
        for(const sign of [-1,1])box(29-offset,7*sign,35,3,accent);
        box(55-offset,0,4,14,accent)
      }else if(b.spec==='specB'){
        for(const sign of [-1,1]){
          box(22,sign*11,32,11,black);
          for(let i=0;i<4;i++)box(13+5*i,sign*11,3,12,tone);
          box(33,sign*11,6,7,accent)
        }
      }else for(const sign of l===1?[0]:[-1,1]){
        const u=sign*6;
        box(25-offset,u,37,l===3?11:9,black);
        box(25-offset,u,29,l===3?7:4,silver);box(35-offset,u,5,9,gold);
        if(l>2)box(26-offset,u,28,2,iron)
      }
      box(-4,0,35,29,black);box(-4,0,29,19,tone);
      for(const sign of [-1,1])box(-8,sign*12,18,5,steel);
      if(known.has('belt')){
        for(let j=-1;j<=1;j++)box(-17+4*j,12,2,7,gold);
        if(known.has('relay')){box(-15,-16,2,12,silver);disk(-15,-21,3,b.jam?red:cyan)}
        if(known.has('armory'))box(-19,-10,7,5,gold)
      }
      box(0,0,19,9,iron);box(7,0,5,7,!b.ammo?red:camp.phase==='night'?cyan:gold);
      if(offset)bloom(b.spec==='specA'?62:40,0,30,accent||'#ff9c2f')
    }else if(b.type==='trap'){
      box(0,0,53,53,black);box(0,0,48,48,accent||[gold,gold,cyan,red][l]);box(0,0,42,42,iron);
      const fire=motion?falloff(b,'trap',t,485):0;
      const n=l+2,spacing=37/(n-1);
      if(b.spec==='specA'){
        c.save();
        for(let i=0;i<6;i++){
          c.rotate(tau/6);box(0,-9,3,19,accent);spike(0,-12,7+fire*11,silver)
        }
        c.restore();disk(0,0,6,silver);bloom(0,0,25+24*fire,accent)
      }else if(b.spec==='specB'){
        disk(0,0,20,black);disk(0,-fire*6,16,accent);disk(0,-fire*6,11,copper);
        for(const x of [-16,16])for(const y of [-16,16])box(x,y,7,7,steel)
      }else for(let j=0;j<n;j++)for(let i=0;i<n;i++){
        const x=i*spacing-18.5,y=j*spacing-15;
        disk(x,y,4,black);spike(x,y,7+fire*16,fire?gold:silver)
      }
    }else{
      box(0,0,40,30,black);box(0,-3,36,25,'#9980b2');box(0,-4,36,8,'#675477');
      for(const sign of [-1,1])box(sign*12,-3,4,26,black);
      box(0,-3,9,6,'#f4d5ff');bloom(0,-1,35,'#b069e8')
      if(known.has('salvage'))box(0,7,16,4,gold)
    }
    if(hit)bloom(0,0,25,red);
    c.restore()
  }
  c.save();
  if(night&&base&&visible(base,490)){
    c.save();c.translate(base.x,base.y);c.rotate(spotlight(time));
    c.globalCompositeOperation='lighter';c.globalAlpha=night*.45;
    const g=c.createLinearGradient(0,0,390,0);
    g.addColorStop(0,'#d8ffff');g.addColorStop(1,'#91ddff00');
    c.fillStyle=g;c.beginPath();c.moveTo(0,-7);c.lineTo(390,-84);c.lineTo(390,84);c.lineTo(0,7);c.fill();
    bloom(278,0,74,'#aadeff');c.restore()
  }
  for(const b of camp.caches)render(b);
  for(const b of camp.buildings)render(b);
  if(q&&!q.selected)render({...q,level:1,ammo:1},true);
  c.restore()
}
window.Stronghold={sky,spotlight,reset,event,create,hud,flat,pick};
})();
