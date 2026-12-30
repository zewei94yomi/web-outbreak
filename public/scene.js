// Three.js draws the physical scene. A transparent HUD keeps language, warnings
// and markers crisp even when the GPU drops to a lower render resolution.
;(function(){
'use strict';
const old=window.Art,canvas=document.getElementById('stage'),overlay=document.getElementById('marks');
const c=overlay.getContext('2d'),T=window.THREE,colors=old.colors;
const sunHaze=T&&new T.Color(0xe66836),nightHaze=T&&new T.Color(0x061632);
const tau=Math.PI*2,clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const compact=matchMedia('(pointer: coarse)').matches;
let enabled=false,started=false,motion=true,renderer,scene,menu,cam,port,actors,gear,ordnance,fields,kinetics,fort,depart=0;
let w=0,h=0,dpr=1,scale=1,cx=600,cz=425,px=0,pz=0,prev=0,shake=0,red=0;
let recoil=null;
let previous=new Map(),fx=[],blood=[],previewing=false;
let zoom=1,zoomTarget=1;
let factor=1,frames=0,slow=0,low=false,preset='auto';
const tilt=40*Math.PI/180;
let distance=850,focal=850,inside=0,lamp,flare,torchAngle=0;
let co=Math.cos(tilt),sn=Math.sin(tilt),terrain=false,base=0;
const ground=(x,z)=>terrain?Terrain.height(x,z):0;
function glow(x,y,z,...args){port.glow.point(x,y+ground(x,z),z,...args)}
const height={normal:49,fast:38,tank:72,boss:110,spitter:56};
function fallback(error){
  if(error)console.warn('WebGL unavailable, using the tactical map',error);
  enabled=false;started=true;document.documentElement.classList.remove('webgl');
  if(!previewing)old.reset()
}
function init(){
  if(started)return;
  started=true;
  try{
    const opts={antialias:true,powerPreference:'high-performance',alpha:false,stencil:false};
    const context=T&&(canvas.getContext('webgl2',opts)||canvas.getContext('webgl',opts));
    if(!context)return fallback();
    renderer=new T.WebGLRenderer({...opts,canvas,context});
    const ext=context.getExtension('WEBGL_debug_renderer_info');
    const software=ext&&/swiftshader|llvmpipe/i.test(context.getParameter(ext.UNMASKED_RENDERER_WEBGL));
    low=compact||!!software||navigator.hardwareConcurrency<=4;
    renderer.shadowMap.enabled=preset==='fine'||(preset==='auto'&&!low);
    renderer.shadowMap.type=T.PCFShadowMap;
    renderer.outputColorSpace=T.SRGBColorSpace;
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.24;
    scene=new T.Scene();scene.fog=new T.FogExp2(0xa96e53,.0013);
    menu=new T.PerspectiveCamera(33,1,1,3800);
    cam=new T.PerspectiveCamera(42,1,3,5600);
    lamp=new T.SpotLight(0xb0edff,0,375,.48,.75,1.62);
    flare=new T.PointLight(0xff8b36,0,172,1.62);
    scene.add(lamp,lamp.target,flare);
    port=buildPort(T,scene,low);actors=createActors(T,scene);gear=createEquipment(T,scene,port);
    ordnance=createOrdnance(T,scene,port);
    fields=createSkillFields(T,scene,port);
    kinetics=createKinetics(T,scene,port);
    enabled=true;resize();
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();fallback()});
    canvas.addEventListener('webglcontextrestored',()=>{enabled=true;reset()});
  }catch(e){fallback(e)}
}
function resize(){
  w=innerWidth;h=innerHeight;
  dpr=Math.min(devicePixelRatio||1,2,Math.sqrt(4000000/(w*h)));
  overlay.width=Math.round(w*dpr);overlay.height=Math.round(h*dpr);
  c.setTransform(dpr,0,0,dpr,0,0);
  const [cap,pixels]=preset==='fast'?[1,720000]:preset==='fine'?[2,3456000]:low?[1.5,1300000]:[1.85,3100000];
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,cap,Math.sqrt(pixels/(w*h)))*factor);
  renderer.setSize(w,h,false);menu.aspect=w/h;menu.updateProjectionMatrix();
}
function quality(mode){
  preset=mode;frames=slow=0;factor=1;
  if(!enabled)return;
  renderer.shadowMap.enabled=preset==='fine'||(preset==='auto'&&!low);
  resize()
}
function reset(){
  init();if(!enabled){old.reset();return}
  recoil=null;fx=[];blood=[];previous.clear();actors.reset();ordnance.reset();fields.reset();kinetics.reset();prev=shake=red=depart=0;
  window.Stronghold?.reset();fort?.hide();
  previewing=false;inside=0;frames=slow=0;resize()
}
// A confirmed hit is projected from the last displayed skeleton. Sample it
// before the kill event transfers that rig into the falling-body pool.
function impactPoint(e){
  const shot=e.type==='shot';
  if(!shot&&!['kill','hit','deflect'].includes(e.type))return e;
  const target=e.endId??e.target;
  if(!Number.isSafeInteger(target))return e;
  const zone=target===e.target?e.zone||'body':'body';
  const a=actors.anchors?.(target)?.[zone];
  if(!a)return e;
  const h=Math.max(1,a.y-ground(a.x,a.z));
  if(shot)return {...e,x2:a.x,y2:a.z,h};
  return {...e,x:a.x,y:a.z,h,fromX:e.x,fromY:e.y};
}
function event(source,id){
  if(!enabled)return old.event(source,id);
  const e=impactPoint(source);
  actors.event(source,id);ordnance.event(e);fields.event(e);kinetics.event(e,id);
  window.Stronghold?.event(source);
  if(e.type==='hurt'&&e.target===id){red=1;shake=6}
  if(motion&&e.type==='shot'&&e.weapon!=='turret'&&e.by===id&&e.x2!=null){
    const angle=Math.atan2(e.y2-e.y,e.x2-e.x);
    recoil={x:Math.cos(angle),z:Math.sin(angle),weight:e.force||1,born:performance.now()};
  }
  if(e.effect!=='ember'&&['blast','strike','boss','rage','chain','repulse','surge'].includes(e.type)){
    const close=Math.hypot(e.x-cx,e.y-cz)<380;
    shake=Math.max(shake,close?e.type==='strike'?10:5:2)
  }
  if(e.type==='kill'){
    const a=e.pushDir??e.dir??0,d=e.blast||0;
    blood.push([source.x+Math.cos(a)*d,source.y+Math.sin(a)*d,e.id,a,
      d?performance.now()+190+d*1.9:0]);if(blood.length>65)blood.shift()
  }
  fx.push({...e,born:performance.now()});if(fx.length>170)fx.shift()
}
// Use the same pinhole model as the Three.js camera for every decal, marker
// and input ray. Positive map Y points toward the near edge of the screen.
function magnification(x,z,y=0){
  return focal/Math.max(36,distance-(z-cz)*co-(y+ground(x,z)-base)*sn)
}
function project(x,z,y=0){
  const k=magnification(x,z,y);
  return [(x-cx)*k+w/2,((z-cz)*sn-(y+ground(x,z)-base)*co)*k+h/2]
}
function partPosition(z,zone){
  const a=actors.anchors?.(z.id)?.[zone];
  if(a)return project(a.x,a.z,a.y-ground(a.x,a.z));
  return project(z.x,z.y,Game.impactHeight(z,zone));
}
function pickZone(x,y,s,id){
  if(!enabled)return old.pickZone(x,y,s,id);
  return old.findZone(x,y,s,id,(p,zone)=>{
    const z=previous.get(p.id)||p;
    const [u,v]=partPosition(z,zone);
    const scale=magnification(z.x,z.y,Game.impactHeight(z,zone));
    return [u,v,Math.max(5,z.r*scale*(zone==='body'?.93:.78))];
  });
}
function world(x,y,alt=0){
  const u=(x-w/2)/focal,v=(y-h/2)/focal;
  const down=Math.max(.03,sn+v*co),dz=-co+v*sn;
  const eye=cam.position;
  // Intersect the view ray with the shared terrain, including warehouse floors.
  let a=Math.max(0,(eye.y-alt-126)/down),b=(eye.y-alt+57)/down;
  for(let i=0;i<13;i++){
    const mid=(a+b)*.5;
    if(eye.y-alt-mid*down>ground(eye.x+mid*u,eye.z+mid*dz))a=mid;
    else b=mid
  }
  const k=(a+b)*.5;
  return [eye.x+k*u,eye.z+k*dz]
}
function line(a,b,color,width){
  c.beginPath();c.moveTo(...a);c.lineTo(...b);c.strokeStyle=color;c.lineWidth=width;c.stroke()
}
function label(text,x,y,color,size=12){
  c.font='800 '+size+'px system-ui,sans-serif';c.textAlign='center';c.lineJoin='round';
  c.lineWidth=3;c.strokeStyle='#05121bec';c.strokeText(text,x,y);c.fillStyle=color;c.fillText(text,x,y)
}
function bar(x,y,value,color,width=38){
  c.fillStyle='#10171c';c.fillRect(x-width/2-1,y-1,width+2,5);
  c.fillStyle=color;c.fillRect(x-width/2,y,width*value,3)
}
function circle(x,z,r,color,width=1,amount=1,fill=false){
  const [u,v]=project(x,z);
  if(Math.abs(u-w/2)>w/2+r*scale*4||Math.abs(v-h/2)>h/2+r*scale*4)return;
  c.beginPath();
  if(terrain){
    const points=Math.max(1,Math.ceil((r<35?24:48)*amount));
    for(let i=0;i<=points;i++){
      const a=(i/points*amount-.25)*tau;
      c.lineTo(...project(x+r*Math.cos(a),z+r*Math.sin(a)))
    }
  }else c.ellipse(u,v,r*scale,r*scale*sn,0,-Math.PI/2,(amount-.25)*tau);
  if(fill){c.fillStyle=color;c.fill()}else{c.lineWidth=width;c.strokeStyle=color;c.stroke()}
}
const labels=[];
function edge(p,text,color,y=0,force=false){
  let [x,v]=project(p.x,p.y,y);
  const top=h<520?95:138,bottom=h<520?86:129,side=compact?34:46;
  if(x>side&&x<w-side&&v>top-23&&v<h-bottom+22&&!force)return false;
  const a=x-w/2,b=v-h/2,f=Math.max(1,Math.abs(a)/(w/2-side),Math.abs(b)/Math.max(32,h/2-(b>0?bottom:top)));
  x=w/2+a/f;v=h/2+b/f;
  if(x<152||x>w-148)v=clamp(v,Math.min(h*.43,compact?153:214),h-(compact?143:96));
  // Offset adjacent calls and squadmates on the same side of the screen.
  const vertical=Math.abs(a)/w>Math.abs(b)/h;
  const u=x,d=v;
  for(let i=1;i<=12&&labels.some(q=>Math.abs(q.x-x)<63&&Math.abs(q.v-v)<33);i++){
    const step=(i%2?1:-1)*Math.ceil(i/2);
    if(vertical)v=clamp(d+step*35,top,h-bottom);
    else x=clamp(u+step*64,side,w-side)
  }
  labels.push({x,v});
  c.save();c.translate(x,v);c.rotate(Math.atan2(b,a));c.fillStyle=color;
  c.beginPath();c.moveTo(10,0);c.lineTo(-5,-6);c.lineTo(-1,0);c.lineTo(-5,6);c.fill();c.restore();
  label(text,x,v+19,color);return true
}
function meter(p,primary,progress){
  const belt=!primary&&p.left!=null;
  const color=p.done?'#75ffb4':primary?'#6bf5ff':belt&&p.left<3?'#ff6745':'#ffcc75';
  if(p.done)return;
  circle(p.x,p.y,p.r,color+'15',1,1,true);
  c.setLineDash([8,6]);circle(p.x,p.y,p.r,color+'ad',1.8);c.setLineDash([]);
  circle(p.x,p.y,p.r-4,color,4,belt?p.left/11:progress);
  if(!edge(p,p.label,color,26)&&!(p.kind==='siege'&&p.started)){
    const [x,y]=project(p.x,p.y,29);
    const status=belt?'  '+Math.ceil(p.left)+'s':progress?'  '+Math.floor(progress*100)+'%':'';
    label(p.label+status,x,y-Math.max(29,p.r*scale*sn-8),color,13)
  }
}
function overlayWorld(s,me,t,input){
  c.clearRect(0,0,w,h);
  const time=t*.001;
  for(const [x,z,seed,angle,born] of blood){
    if(t<born)continue;
    const [u,v]=project(x,z),scale=magnification(x,z);
    if(u< -80||u>w+80||v< -80||v>h+80)continue;
    c.fillStyle='#47182185';
    for(let j=0;j<9;j++){
      const a=angle+.46*Math.sin(seed+j),r=scale*(j<5?12+j*2:5*j);
      c.beginPath();c.ellipse(u+Math.cos(a)*r,v+Math.sin(a)*sn*r,
        scale*(j<5?8+j:3),scale*(j<5?2+j*.5:1.25),-a,0,tau);c.fill()
    }
  }
  old.atmosphere(c,s.crisis?.type,px,pz,w,h,scale*342);
  labels.length=0;
  Charts.route(c,s,me,project,motion?t:0);
  if(s.camp)Stronghold.hud(c,s,me,t,project,1,motion);
  const st=s.station;
  if(st?.kind==='camp'&&s.camp?.core&&!st.done)edge(s.camp.core,'据点核心','#6bffee',52);
  if(st?.civilians&&!st.done){
    const injured=st.civilians.some(v=>v.status==='down');
    edge(st,injured?'救援':st.label,injured?'#ff8e74':'#8affcd',42);
    for(const v of st.civilians){
      if(v.status==='following'&&Math.hypot(v.x-st.x,v.y-st.y)>120)edge(v,v.name,'#95ffdf',40)
    }
  }else if(!s.port&&st&&!st.done&&st.kind!=='hunt'&&st.kind!=='camp'){
    if(st.aux){
      c.setLineDash([6,10]);line(project(st.x,st.y),project(st.aux.x,st.aux.y),'#ffe0a668',1.6);c.setLineDash([]);
      meter(st.aux,false,st.aux.progress);
    }
    meter(st,true,st.nodeProgress);
  }
  old.tacticsLayer(c,s,t,project,1,terrain?me:null,true);
  if(Charts.rendezvous(s))edge(s.boat,s.boat.label,'#73ffd7',28);
  const waypoint=s.port&&Explore.goal(s);
  if(waypoint)edge(waypoint,waypoint.label,waypoint.tint,28);
  const tactic=Charts.bossGoal(s,me);
  if(tactic)edge(tactic,tactic.label,'#c7ff82',36);
  const chest=Charts.nearestChest(s,me);
  if(chest)edge(chest,'宝箱 '+Math.ceil(chest.left)+'s','#ffda6b',30);
  if(s.crisis?.type==='drop')edge(s.crisis,'空投','#65ffca',24);
  for(const hazard of [...s.hazards,...s.strikes]){
    const {x,y:z,r,ttl,duration,type}=hazard,p=clamp(1-ttl/duration,0,1);
    const color=!type?'#42e9ff':type==='acid'?'#cfff45':'#ff5137';
    // Keep this outline visible over scenery, even for a strike behind a wall.
    circle(x,z,r,'#0616229c',3.4);circle(x,z,r,color,1.35);
    circle(x,z,r-4,color,2.7,p);
    const [u,v]=project(x,z);label(type?'!':'空袭',u,v+scale*r*sn*.7,color,type?18:13);
  }
  for(const z of s.zombies){
    const top=z.kneel||z.crawl?Game.impactHeight(z,'head')+9:height[z.type]+(z.lift||0);
    const [x,v]=project(z.x,z.y,top+10),scale=magnification(z.x,z.y,top*.55);
    if(z.variant||z.furious){
      const hue=z.furious?0xc150ff:parseInt(Abilities.variants[z.variant]?.color.slice(1),16)||0xd349fe;
      glow(z.x,height[z.type]*.78,z.y,z.r*(z.wind?4:2.95),hue,z.wind?.9:.43);
    }
    if(me.hp&&me.aimTarget===z.id){
      const zone=old.aimedPart(input,me,z);
      const [a,b]=partPosition(z,zone);
      const extent=zone==='body'?Math.max(z.r,Math.min(height[z.type],top)*.41):z.r*1.25;
      old.zoneSight(c,a,b,extent*scale,zone,input.fire)
    }
    if(z.hp<z.maxHp||z.type==='boss'||z.type==='tank')bar(x,v,z.hp/z.maxHp,z.enraged?'#ff572b':'#fb7059',z.r*scale*2);
    if(z.type==='boss'&&(!s.port||Math.hypot(me.x-z.x,me.y-z.y)<625&&waypoint?.kind!=='boss'))edge(z,st?.lord?.name||'暴君','#ff7351',54);
    if(z.type==='spitter'||z.enraged)glow(z.x,height[z.type]*.69,z.y,z.r*2,z.enraged?0xff4122:0xbcee4f,.78)
  }
  if(me.role==='medic'&&me.hp&&!me.skillCd&&s.players.concat(st?.civilians||[]).some(q=>
    q!==me&&q.raid?.status!=='dead'&&(!q.status||q.status==='following'||q.status==='down')&&q.hp<q.maxHp&&Math.hypot(q.x-me.x,q.y-me.y)<260)){
    c.setLineDash([8,5]);circle(me.x,me.y,175,'#81ffbcc1',1.5);c.setLineDash([])
    for(const q of s.players.concat(st?.civilians||[])){
      if(q===me)continue;
      const status=Game.pulse(me,q);
      if(!status)continue;
      const [x,y]=project(q.x,q.y);
      const color=status==='aid'?'#81ffbc':'#ff9867';
      circle(q.x,q.y,27,color,2);
      label(status==='aid'?'✚ 可急救':'遮挡',x,y+37,color,12);
    }
  }
  for(const p of s.players){
    if(!p.connected)continue;
    const self=p.id===me.id,col=colors[p.slot];
    if(p.raid?.status==='dead'){label('阵亡 · '+p.name,...project(p.x,p.y,35),'#ff927f',10);continue}
    if(!self&&edge(p,p.hp?Array.from(p.name).slice(0,4).join(''):'救援',p.hp?col:'#89ffbb',30))continue;
    const [x,b]=project(p.x,p.y),y=project(p.x,p.y,65)[1],scale=magnification(p.x,p.y);
    if(!p.hp){
      circle(p.x,p.y,68,'#55ffa528',1,1,true);circle(p.x,p.y,68,'#75ffab',2);
      const overlap=s.players.filter(q=>q.connected&&!q.hp&&q.slot<p.slot&&Math.hypot(q.x-p.x,q.y-p.y)<130).length;
      label(self?'等待救援':p.name+' · 救援',x,y-32-overlap*17,'#75ffab',13);bar(x,b+18,p.revive,'#75ffab',52);
      continue
    }
    const stacked=!self&&s.players.some(q=>q!==p&&q.connected&&Math.hypot(p.x-q.x,p.y-q.y)<106);
    if(stacked&&p.hp===p.maxHp&&st?.carrier!==p.id){
      // Hold a slot in the cluster instead of painting four nameplates.
      c.fillStyle='#081c22';c.fillRect(x+p.slot*8-14,y-20,8,8);
      c.fillStyle=col;c.fillRect(x+p.slot*8-13,y-19,6,6);
      continue;
    }
    circle(p.x,p.y,self?24:21,col+'cd',self?2.5:1.2);
    if(p.inv>0)circle(p.x,p.y,29+Math.sin(time*6)*2,col+'89',1.5);
    if(self){
      c.beginPath();c.moveTo(x-6,y-10);c.lineTo(x+6,y-10);c.lineTo(x,y-3);c.fillStyle=col;c.fill()
    }else{
      if(stacked)bar(x,b+10+p.slot*4,p.hp/p.maxHp,col,31);
      else{label(Array.from(p.name).slice(0,8).join(''),x,y-11,col,12);bar(x,y-6,p.hp/p.maxHp,col)}
    }
    if(st&&st.carrier===p.id)label('携带电池',x,y-28,'#ffca63',12);
    if(p.search)bar(x,b+scale*23,p.search,'#82faff',65);
    else if(p.reload)bar(x,b+scale*23,1-p.reload/p.reloadMax,'#ffcd62');
  }
  for(const r of s.rivals||[]){
    const col='#ff675d',[x,y]=project(r.x,r.y,72);
    circle(r.x,r.y,24,col,2);
    if(r.hp&&me.hp&&me.aimTarget===r.id){
      const [a,b]=project(r.x,r.y,34);
      Charts.reticle(c,a,b,25*magnification(r.x,r.y,34),input.fire);
    }
    if(edge(r,'敌队 '+r.squad,col,28))continue;
    const tag='敌 '+r.squad+' · '+(r.hp?Array.from(r.name).slice(0,6).join(''):'倒地');
    label(tag,clamp(x,77,w-77),y-11,col,12);
    bar(x,y-6,r.hp/r.maxHp,col,48);
  }
  if(me.hp&&(input.ax||input.ay)){
    const a=Math.atan2(input.ay,input.ax);
    const dx=270*Math.cos(a),dz=270*Math.sin(a);
    const frac=terrain?Terrain.trace(me,{x:me.x+dx,y:me.y+dz}):1;
    c.setLineDash([5,8]);line(project(me.x,me.y,38),project(me.x+frac*dx,me.y+frac*dz,38),'#ffdb9499',1);c.setLineDash([])
  }
  const marked=new Set();
  for(const m of s.pings){
    if(m.kind==='help'||(m.target&&marked.has(m.target)))continue;
    marked.add(m.target);
    if(m.kind==='radio'&&st&&!st.done)continue;
    const focus=m.kind==='focus',msg=({radio:'集合',focus:'集火 ×2',rally:'集合',supply:'医疗包'})[m.kind]||'集合';
    const color=focus?'#ff9957':'#ffdf78';
    const z=focus&&s.zombies.find(q=>q.id===m.target);
      const high=z?Game.impactHeight(z,'head')+43:52;
    const [x,y]=project(m.x,m.y,high);
    if(!z?.lord&&!edge(m,msg,color,high))label(msg,x,y,color,13);
    circle(m.x,m.y,27+Math.sin(time*8)*4,color,2,m.ttl/4)
  }
  fx=fx.filter(e=>(t-e.born)<(e.type==='shot'?153:850));
  for(const e of fx)particles(e,Math.max(0,(t-e.born)/1000),me);
  c.globalAlpha=1;
  old.civicLabels(c,s,me,project,1,t,fx);
  if(red>0){c.fillStyle='rgba(255,33,9,'+red*(motion?.18:.08)+')';c.fillRect(0,0,w,h)}
}
// The HUD only carries information. Light, tracers, blast volumes and
// deployed fields are depth-tested against the living scene in WebGL.
function particles(e,d,me){
  const {type,x,y:z}=e;
  c.globalAlpha=Math.max(0,1-d*1.24);
  if(type==='hit'||type==='kill'||type==='hurt'||type==='deflect'){
    const hurt=type==='hurt',dead=type==='kill',blocked=type==='deflect';
    if(hurt?e.target!==me.id:e.by!==me.id||e.remote)return;
    const color=hurt?'#ff6c54':blocked?'#92e7ff':e.zone==='head'?'#ffb45b':
      e.zone==='legs'?'#89e4ff':e.weak?'#ffcf59':dead?'#ff5b3e':'#fff5dc';
    const [u,v]=project(x,z,e.h||40);
    const ttl=dead?.252:.165;
    if(!hurt&&d<ttl){
      const f=1-d/ttl,r=(dead?7:5)+(motion?f*5:0),len=(dead?6:4)+f*2;
      c.globalAlpha=Math.min(1,2.7*f);
      c.beginPath();
      for(const dx of [-1,1])for(const dy of [-1,1]){
        c.moveTo(u+dx*r,v+dy*r);
        c.lineTo(u+dx*(r+len),v+dy*(r+len));
      }
      c.strokeStyle='#100a09aa';c.lineWidth=dead?4.3:3.6;c.stroke();
      c.strokeStyle=color;c.lineWidth=dead?2.7:1.65;c.stroke();
    }
    const name=old.contact(e);
    if((e.amount||name)&&d<.56){
      const lift=motion?1-Math.exp(-d*7.7):.46;
      c.globalAlpha=clamp((.56-d)*3.8,0,1);
      const size=(dead||e.weak?16:13)+(motion?4*Math.max(0,1-d*9):0);
      const amount=e.amount?(hurt?'−':'')+e.amount:'';
      label([name,amount].filter(Boolean).join(' '),u+(e.id%3-1)*14*lift+(name?26:16),v-14-37*lift,color,size);
    }
  }else if(type==='interrupt'){
    const [a,b]=project(x,z,84+38*d);
    label('打断',a,b,'#94ffcf',13)
  }else if(type==='belt'){
    const [a,b]=project(x,z,98+44*d);
    circle(x,z,47*d,'#ffe685',2);
    label('弹链送达',a,b,'#ffd466',14)
  }else if(type==='heal'||type==='revive'){
    c.globalAlpha=clamp((.84-d)*3.2,0,1);
    const [a,b]=project(x,z,100+48*d);
    label(type==='heal'?'+'+e.amount:'救起',a,b,'#b5ffdb',15)
  }else if(['battery','relay','online'].includes(type)){
    const color='#77eaff',[a,b]=project(x,z,78+42*d);
    circle(x,z,84*Math.min(1,d*2.3),color,2);
    label(({battery:'拾取电池',relay:'信号已接通',online:'空袭支援'})[type],a,b,color,14);
  }
  c.globalAlpha=1
}
function render(s,id,t,dt,preview){
  if(w!==innerWidth||h!==innerHeight)resize();
  const camera=preview?menu:cam;
  port.animate(t,preview,s.wave||1,motion,s,cx,cz,camera);
  lamp.intensity=flare.intensity=0;
  if(!preview){
    const me=s.players.find(p=>p.id===id);
    const turn=me.a-torchAngle;
    torchAngle+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-dt*15));
    const dx=Math.cos(torchAngle),dz=Math.sin(torchAngle);
    lamp.position.set(me.x+dx*18,(me.ground||0)+49,me.y+dz*18);
    lamp.target.position.set(me.x+dx*154,ground(me.x+dx*154,me.y+dz*154)+6,me.y+dz*154);
    lamp.intensity=me.hp?(inside*2300+(s.crisis?.type==='blackout'?11200:3800)+450*Math.min(5,s.wave)):0;
    if(s.camp&&me.hp)lamp.intensity*=.24+.93*Stronghold.sky(s.camp,s.wave).night+inside*.6;
    const shot=s.events.slice().reverse().find(e=>e.type==='shot'&&e.by===id&&e.weapon!=='turret');
    if(shot&&s.t-shot.t<.12){
      flare.position.set(me.x+dx*44,(me.ground||0)+41,me.y+dz*44);
      flare.color.setHex(shot.special==='rail'?0x5bdfff:0xff9f48);
      flare.intensity=(motion?(shot.heavy?3000:1800):480)*(1-(s.t-shot.t)/.12)
    }
  }
  actors.update(s,id,t,dt,motion,camera);gear.update(s,motion?t*.001:0,preview);
  ordnance.update(s,dt,motion);
  if(!preview){
    const lite=preset==='fast'||(preset==='auto'&&(low||factor<.95));
    fields.update(s,id,t*.001,ground,motion,lite);
    kinetics.update(s,id,t*.001,dt,ground,motion,lite);
  }
  if(s.camp&&!fort)fort=Stronghold.create(T,scene,port,low);
  if(fort)fort.update(s,t,motion,project);
  if(!preview)overlayWorld(s,s.players.find(p=>p.id===id),t,s.input);
  port.flush(canvas.height);renderer.render(scene,camera);
  if(!document.documentElement.classList.contains('webgl'))document.documentElement.classList.add('webgl');
}
let quay;
function lobby(role,t,staged,covered=false){
  if(!started)init();
  if(!enabled)return;
  if(previewing&&w===innerWidth&&h===innerHeight&&(covered||t-prev<(motion?34:500)))return;
  try{
    if(!previewing||w!==innerWidth||h!==innerHeight){
      resize();c.clearRect(0,0,w,h);
    }
    if(!quay)quay=createQuay(T,renderer,low);
    if(!quay(w,h,t,motion))return;
    previewing=true;prev=t;depart=0;
    document.documentElement.classList.add('webgl');
  }catch(e){fallback(e)}
}
function flyby(){
  if(!enabled||!gear.finale)return false;
  lamp.intensity=flare.intensity=0;depart=performance.now();
  actors.reset();ordnance.reset();fields.reset();kinetics.reset();fx=[];blood=[];
  fort?.hide();
  c.clearRect(0,0,w,h);
  return true
}
function escapeShot(t){
  const elapsed=clamp((t-depart)/1000,0,3.6),u=elapsed/3.6;
  if(w!==innerWidth||h!==innerHeight)resize();
  menu.clearViewOffset();
  actors.update({players:[],zombies:[]},null,t,.016);
  scene.fog.color.setHex(0xba785c);scene.fog.density=.0008;
  port.animate(t,true,5,true);
  const p=gear.finale(elapsed);
  const distance=Math.max(1,1.11/(w/h));
  menu.position.set(p.x+(-125+210*u)*distance,p.y+22-56*u,p.z+(310+286*u*u*u)*distance);
  menu.lookAt(p.x,p.y+3,p.z);
  port.flush(canvas.height);renderer.render(scene,menu)
}
function draw(s,id,t,input){
  if(!enabled)return old.draw(s,id,t,input);
  try{
    if(depart&&s.phase==='won')return escapeShot(t);
    const dt=prev?clamp((t-prev)*.001,.001,.12):.02;prev=t;
    if(dt>.048)slow++;
    if(++frames>=60){
      if(preset==='auto'&&slow>33&&factor>.72){factor*=.8;renderer.shadowMap.enabled=false;resize()}
      frames=slow=0
    }
    if(w!==innerWidth||h!==innerHeight)resize();
    terrain=Charts.large(s);
    const next=new Map();
    function smooth(p){
      const key=p.profile?'c'+p.id:p.type?p.id:'p'+p.id,q=previous.get(key);
      let u=p;
      if(q&&!p.air&&Math.hypot(q.x-p.x,q.y-p.y)<106){
        const a=1-Math.exp(-dt*33);
        u={...p,x:q.x+(p.x-q.x)*a,y:q.y+(p.y-q.y)*a,moving:Math.hypot(q.x-p.x,q.y-p.y)>.7}
      }
      if(terrain)u={...u,ground:ground(u.x,u.y)};
      next.set(key,u);return u
    }
    const state={...s,players:s.players.map(smooth),zombies:s.zombies.map(smooth),input};
    if(s.rivals)state.rivals=s.rivals.map(smooth);
    if(s.station?.civilians)state.station={...s.station,civilians:s.station.civilians.map(smooth)};
    previous=next;
    const me=next.get('p'+id);
    // Pull out from the squad before the first wave reaches the centre.
    // Late arrivals, reconnects and reduced motion use the tactical view at once.
    const start=motion&&s.wave===1&&!s.station?.lord?clamp(1-s.t/1.38,0,1):0;
    const intro=start*start*(3-2*start);
    state.localRoom=terrain?Terrain.roomAt(me.x,me.y)?.id:null;
    const indoors=state.localRoom?1:0;
    inside+=(indoors-inside)*(motion?1-Math.exp(-dt*5.3):1);
    // Broaden the view near a boss so the whole attack lane, teammates and
    // weak point stay visible. Near the dry dock reveal the moored launch.
    const lord=s.station?.lord&&state.zombies.find(z=>z.lord);
    const approach=(p,range)=>p?clamp((range-Math.hypot(p.x-me.x,p.y-me.y))/190,0,1):0;
    const fight=approach(lord,560),boarding=approach(s.boat||s.port?.exits.find(e=>e.id===2),365);
    const angle=tilt-intro*.20+inside*.246+fight*.095;
    co=Math.cos(angle);sn=Math.sin(angle);
    // Keep the wide reveal, building and boss sightlines. The same lens
    // drives screen picking, tracers, actor positions and the 3D camera.
    const focus=(1-intro)*(1-fight)*(1-boarding)*(1-.62*inside);
    const requested=window.BuildUI?.open()?1:1+(zoomTarget-1)*focus;
    zoom+=(requested-zoom)*(motion?1-Math.exp(-dt*11):1);
    scale=zoom*Math.max(w/1540,h/1000,Math.min(w,h)/(Math.min(w,h)<620?440:562))*(1+intro*1.02+inside*.23-fight*.19-boarding*.15);
    const hw=w/scale/2,hh=h/scale/2;
    base=ground(me.x,me.y);
    // Keep the controlled operator on screen even against the south seawall.
    cx=me.x;
    cz=me.y-28/scale-22*intro+80*boarding;
    if(lord){
      cx+=clamp(lord.x-me.x,-240,240)*.22*fight;
      cz+=clamp(lord.y-me.y,-185,185)*.2*fight;
    }
    if(recoil&&motion){
      const age=Math.max(0,t-recoil.born)*.001;
      if(age>.22)recoil=null;
      else {
        // A single, bounded kick, followed by spring return. No aim drift
        // from accumulating shots and no pause to the LAN clock.
        const k=Math.sin(age*39+.24)*Math.exp(-age*19)*recoil.weight*recoil.weight;
        cx-=recoil.x*k*2.6/scale;
        cz-=(recoil.z*2.6-1.1)*k/scale;
      }
    }
    if(motion){cx+=shake*Math.sin(t*.087);cz+=shake*Math.cos(t*.124)}
    shake=Math.max(0,shake-dt*37);red=Math.max(0,red-dt*3.5);
    distance=Math.max(480,hh*2.68,hw*1.28);
    focal=scale*distance;
    cam.aspect=w/h;
    cam.fov=2*Math.atan(hh/distance)*180/Math.PI;
    cam.position.set(cx,base+distance*sn,cz+distance*co);
    cam.lookAt(cx,base,cz);cam.updateProjectionMatrix();cam.updateMatrixWorld();
    [px,pz]=project(me.x,me.y,35);
    const fog=s.crisis?.type==='fog',dark=s.crisis?.type==='blackout';
    scene.fog.color.setHex(fog?0x7d919a:dark?0x061324:s.wave<3?0x344456:0x102537);
    scene.fog.density=(fog?.67:dark?.52:.285+.025*Math.min(5,s.wave))/distance;
    renderer.toneMappingExposure=(dark?.87:1.17)+inside*.08;
    if(s.camp){
      const {night,dusk,eclipse}=Stronghold.sky(s.camp,s.wave);
      if(!fog&&!dark){
        scene.fog.color.setHex(0x9c9481).lerp(sunHaze,dusk).lerp(nightHaze.setHex(eclipse?.fog||0x061632),night);
        scene.fog.density=(.28+.17*dusk+.066*night)/distance;
      }
      renderer.toneMappingExposure=(dark?.88:1.16-.083*night)+inside*.14
    }
    render(state,id,t,dt,false);
  }catch(e){fallback(e);old.draw(s,id,t,input)}
}
window.Art={...old,draw,lobby,event,reset,flyby,quality,pickZone,portrait:window.crewPortrait||old.portrait,
  motion:b=>{motion=b;old.motion(b)},
  combatZoom:v=>{zoomTarget=v;old.combatZoom(v)},
  origin:()=>enabled?[px,pz]:old.origin(),world:(x,y)=>enabled?world(x,y):old.world(x,y),
  ground:(x,y)=>{
    if(!enabled)return old.ground(x,y);
    if(!prev||previewing)return null;
    const [u,v]=world(x,y);
    return window.Stronghold?Stronghold.pick(x,y,{x:u,y:v}):{x:u,y:v}
  },
  direction:(x,y)=>{
    if(!enabled)return [x,y];
    if(!terrain||Math.hypot(x,y)<2)return [x,y/sn];
    const [a,b]=world(px,pz,35),[d,e]=world(px+x,pz+y,35);
    return [(d-a)*scale,(e-b)*scale]
  }
};
})();
