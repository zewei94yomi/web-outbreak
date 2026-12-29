// Three.js draws the physical scene. A transparent HUD keeps language, warnings
// and markers crisp even when the GPU drops to a lower render resolution.
;(function(){
'use strict';
const old=window.Art,canvas=document.getElementById('stage'),overlay=document.getElementById('marks');
const c=overlay.getContext('2d'),T=window.THREE,colors=old.colors;
const sunHaze=T&&new T.Color(0xe66836),nightHaze=T&&new T.Color(0x061632);
const tau=Math.PI*2,clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const compact=matchMedia('(pointer: coarse)').matches;
let enabled=false,started=false,motion=true,renderer,scene,menu,cam,port,actors,gear,ordnance,fort,depart=0;
let w=0,h=0,dpr=1,scale=1,cx=600,cz=425,px=0,pz=0,prev=0,shake=0,red=0;
let previous=new Map(),fx=[],blood=[],previewing=false;
let factor=1,frames=0,slow=0,low=false,preset='auto';
const tilt=40*Math.PI/180;
let distance=850,focal=850,inside=0,lamp,flare,torchAngle=0;
let co=Math.cos(tilt),sn=Math.sin(tilt),terrain=false,base=0;
const ground=(x,z)=>terrain?Terrain.height(x,z):0;
function glow(x,y,z,...args){port.glow.point(x,y+ground(x,z),z,...args)}
const height={normal:49,fast:38,tank:72,boss:110,spitter:56};
const light={engineer:'#65deff',guard:'#ffa061',medic:'#7cffc5',assault:'#ffcf78',turret:'#60ffed'};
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
  fx=[];blood=[];previous.clear();actors.reset();ordnance.reset();prev=shake=red=depart=0;
  window.Stronghold?.reset();fort?.hide();
  previewing=false;inside=0;frames=slow=0;resize()
}
function event(e,id){
  if(!enabled)return old.event(e,id);
  actors.event(e,id);ordnance.event(e);
  window.Stronghold?.event(e);
  if(e.type==='hurt'&&e.target===id){red=1;shake=6}
  if(e.type==='shot'&&e.heavy&&e.by===id)shake=Math.max(shake,1.45);
  if(e.effect!=='ember'&&['blast','strike','boss','rage','chain','repulse','surge'].includes(e.type)){
    const close=Math.hypot(e.x-cx,e.y-cz)<380;
    shake=Math.max(shake,close?e.type==='strike'?10:5:2)
  }
  if(e.type==='kill'){
    blood.push([e.x,e.y,e.id]);if(blood.length>65)blood.shift()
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
  for(const [x,z,seed] of blood){
    const [u,v]=project(x,z),scale=magnification(x,z);
    c.fillStyle='#47182180';
    for(let j=0;j<5;j++){
      c.beginPath();c.ellipse(u+Math.sin(seed+j)*11*scale,v+Math.cos(6*seed+j*5)*6*scale,
        scale*(4+j),scale*(1+j*.5),seed+j,0,tau);c.fill()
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
  for(const f of s.fields){
    const shield=f.type==='shield';
    circle(f.x,f.y,shield?f.r:24,shield?'#76dfff':'#80ffdc',2,f.ttl/(shield?4:8));
  }
  for(const hazard of [...s.hazards,...s.strikes]){
    const {x,y:z,r,ttl,duration,type}=hazard,p=clamp(1-ttl/duration,0,1);
    const color=!type?'#42e9ff':type==='acid'?'#cfff45':'#ff5137';
    circle(x,z,r,color+'29',1,1,true);circle(x,z,r,'#061622aa',5);circle(x,z,r,color,2);
    circle(x,z,r-4,color,4,p);circle(x,z,p*r,color+'aa',1.5);
    const [u,v]=project(x,z);label(type?'!':'空袭',u,v+scale*r*sn*.7,color,type?18:13);
    if(type)continue;
    const high=440*(1-p*p),dx=-177;
    const a=project(x+dx*(1-p),z,high),b=project(x+dx*(1-p+.18),z,high+70);
    line(a,b,color+'55',6);line(a,b,color,1.8);
    glow(x+dx*(1-p),high,z,54,parseInt(color.slice(1),16),1.3)
  }
  for(const z of s.zombies){
    const [x,v]=project(z.x,z.y,height[z.type]+10),scale=magnification(z.x,z.y,height[z.type]*.55);
    if(z.variant||z.furious){
      const hue=z.furious?0xc150ff:parseInt(Abilities.variants[z.variant]?.color.slice(1),16)||0xd349fe;
      glow(z.x,height[z.type]*.78,z.y,z.r*(z.wind?4:2.95),hue,z.wind?.9:.43);
    }
    if(me.hp&&me.aimTarget===z.id){
      const [a,b]=project(z.x,z.y,height[z.type]*.55);
      Charts.reticle(c,a,b,Math.max(z.r,height[z.type]*.41)*scale,input.fire)
    }
    if(z.hp<z.maxHp||z.type==='boss'||z.type==='tank')bar(x,v,z.hp/z.maxHp,z.enraged?'#ff572b':'#fb7059',z.r*scale*2);
    if(z.type==='boss'&&(!s.port||Math.hypot(me.x-z.x,me.y-z.y)<625&&waypoint?.kind!=='boss'))edge(z,st?.lord?.name||'暴君','#ff7351',54);
    if(z.type==='spitter'||z.enraged)glow(z.x,height[z.type]*.69,z.y,z.r*2,z.enraged?0xff4122:0xbcee4f,.78)
  }
  if(me.role==='medic'&&me.hp&&!me.skillCd&&s.players.concat(st?.civilians||[]).some(q=>
    q!==me&&q.raid?.status!=='dead'&&(!q.status||q.status==='following'||q.status==='down')&&q.hp<q.maxHp&&Math.hypot(q.x-me.x,q.y-me.y)<260)){
    c.setLineDash([8,5]);circle(me.x,me.y,175,'#81ffbcc1',1.5);c.setLineDash([])
  }
  for(const p of s.players){
    if(!p.connected)continue;
    const self=p.id===me.id,col=colors[p.slot];
    if(p.raid?.status==='dead'){label('阵亡 · '+p.name,...project(p.x,p.y,35),'#ff927f',10);continue}
    if(!self&&edge(p,p.hp?Array.from(p.name).slice(0,4).join(''):'救援',p.hp?col:'#89ffbb',30))continue;
    const [x,b]=project(p.x,p.y),y=project(p.x,p.y,65)[1],scale=magnification(p.x,p.y);
    if(!p.hp){
      circle(p.x,p.y,68,'#55ffa528',1,1,true);circle(p.x,p.y,68,'#75ffab',2);
      label(self?'等待救援':p.name+' · 救援',x,y-4,'#75ffab',13);bar(x,b+18,p.revive,'#75ffab',52);
      continue
    }
    circle(p.x,p.y,21,col+'cd',self?2:1.2);
    if(p.inv>0)circle(p.x,p.y,29+Math.sin(time*6)*2,col+'89',1.5);
    if(self){
      c.beginPath();c.moveTo(x-6,y-10);c.lineTo(x+6,y-10);c.lineTo(x,y-3);c.fillStyle=col;c.fill()
    }else{
      label(Array.from(p.name).slice(0,8).join(''),x,y-11,col,12);bar(x,y-6,p.hp/p.maxHp,col)
    }
    if(st&&st.carrier===p.id)label('携带电池',x,y-28,'#ffca63',12);
    if(p.search)bar(x,b+scale*23,p.search,'#82faff',65);
    else if(p.reload)bar(x,b+scale*23,1-p.reload/p.reloadMax,'#ffcd62');
    if(p.burst>0){
      const dx=Math.cos(p.a),dy=Math.sin(p.a);
      glow(p.x+32*dx,38,p.y+32*dy,58,0xff6415,.56);
      circle(p.x,p.y,31,'#ff8c49',2,p.burst/6);
    }
    if(p.boost>0)glow(p.x,25,p.y,75,0xff9023,.35)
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
    const high=z?height[z.type]+38:52;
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
function arc(a,b,seed,width){
  const dx=b[0]-a[0],dy=b[1]-a[1],d=Math.hypot(dx,dy)||1;
  const n=clamp(Math.ceil(d/13),4,42);
  c.beginPath();c.moveTo(...a);
  for(let j=1;j<n;j++){
    const u=j/n,r=(Math.sin(seed+j*71)+.59*Math.sin(j*161))*Math.sin(u*Math.PI)*Math.min(21,d*.104);
    c.lineTo(a[0]+dx*u+dy*r/d,a[1]+dy*u-dx*r/d)
  }
  c.lineTo(...b);
  c.strokeStyle='#00c8ff55';c.lineWidth=width*6;c.stroke();
  c.strokeStyle='#46e6ff';c.lineWidth=width*2.5;c.stroke();
  c.strokeStyle='#f7feff';c.lineWidth=width;c.stroke()
}
function particles(e,d,me){
  const {type,x,y:z,x2,y2,weapon}=e;
  c.globalAlpha=Math.max(0,1-d*1.24);
  if(type==='shot'){
    const color=e.heavy?'#ffa237':e.ember?'#ff5819':({rail:'#85faff',saw:'#ffbf54',frag:'#ff743e'})[e.special]||light[weapon]||'#ffe597',h=weapon==='turret'?23:39;
    const l=Math.max(1,Math.hypot(x2-x,y2-z)),u=(x2-x)/l,v=(y2-z)/l,dist=Math.min(l*.8,e.heavy?59:e.pistol?19:weapon==='engineer'?43:33);
    const ax=x+u*dist,az=z+v*dist,a=project(ax,az,h),b=project(x2,y2,29);
    c.globalAlpha=Math.max(0,1-7*d);
    if(e.heavy){
      // The broad amber trail decays behind a bright moving tracer.
      const u=Math.min(1,.52+d*8),dx=b[0]-a[0],dy=b[1]-a[1];
      const tip=[a[0]+dx*u,a[1]+dy*u];
      line(a,tip,'#ff6b224f',9);
      line([a[0]+dx*(u-.35),a[1]+dy*(u-.35)],tip,'#ffe264',4);
      glow(ax,h,az,130,0xff8224,c.globalAlpha*1.23);
    }
    line(a,b,color+'6f',weapon==='engineer'?6:3);line(a,b,'#fffadd',1.1);
    if(weapon==='guard'&&!e.special)for(const s of [-1,1])line(a,project(x2+s*v*25,y2-s*u*25,24),color,1.1);
    glow(ax,h,az,83,parseInt(color.slice(1),16),c.globalAlpha*1.6);
    glow(x2,28,y2,44,0xffb84c,c.globalAlpha);
  }else if(type==='hit'||type==='kill'||type==='hurt'){
    const hurt=type==='hurt',color=hurt?'#ff6c54':type==='hit'?'#ffdf9c':'#ff914c';
    const [a,b]=project(x,z,43+55*d);
    if((e.by===me.id||hurt&&e.target===me.id)&&e.amount&&d<.64)label((hurt?'−':'')+e.amount,a+9,b,color,13);
    if(d<.33){
      for(let j=0;j<6;j++){
        const q=j*2.4+e.id,y=24+d*(j*31+38)-240*d*d;
        glow(x+Math.cos(q)*d*107,y,z+Math.sin(q)*d*107,11,0xff9146,1-d*3)
      }
    }
  }else if(type==='zap'){
    c.globalAlpha=Math.max(0,1-d*4);
    if(c.globalAlpha>0)for(const hit of e.links){
      arc(project(x,z,32),project(hit.x,hit.y,22),e.id+(motion?Math.floor(d*15):0),1.2);
      glow(hit.x,21,hit.y,70,0x65e8ff,c.globalAlpha);
    }
  }else if(type==='tactic'||type==='interrupt'){
    c.globalAlpha=Math.max(0,1-d*1.2);
    const [a,b]=project(x,z,(type==='tactic'?113:92)+38*d);
    label(type==='tactic'?Abilities.tactics[e.kind].name:'打断',a,b,light[e.kind]||'#94ffcf',13)
  }else if(type==='belt'){
    const [a,b]=project(x,z,98+44*d);
    circle(x,z,47*d,'#ffe685',2);
    label('弹链送达',a,b,'#ffd466',14)
  }else if(type==='frenzy'||type==='repulse'){
    const col=type==='frenzy'?'#dc72ff':'#ffc363';
    c.globalAlpha=Math.max(0,1-d*1.85);
    const r=e.r*Math.min(1,d*3.5);
    circle(x,z,r,col+'40',13);circle(x,z,r,col,2);
    glow(x,20,z,137,parseInt(col.slice(1),16),c.globalAlpha)
  }else if(type==='pounce'){
    c.globalAlpha=Math.max(0,1-d*2.6);
    line(project(x,z,17),project(x2,y2,17),'#ff584785',7)
  }else if(type==='chain'){
    const end=project(x,z,24),seed=e.id+(motion?Math.floor(d*16):0);
    c.globalAlpha=Math.max(0,1-d*1.7);
    arc([end[0]+44,-32],end,seed,2.5);
    glow(x,42,z,286,0x30dfff,1.75*c.globalAlpha);
    let source=end;
    for(const [j,pos] of e.links.entries()){
      const b=project(pos.x,pos.y,34);
      arc(source,b,seed+j,1.7);source=b;
      glow(pos.x,33,pos.y,85,0x45faff,1.65*c.globalAlpha);
    }
    circle(x,z,e.r*Math.min(d*3,1),'#83efff',2)
  }else if(type==='blast'||type==='strike'){
    const color=e.effect==='acid'?0xc4ee36:0xff8121;
    const radius=e.r||100;
    glow(x,34,z,radius*2.8,color,Math.max(0,2.1-d*4));
    for(let j=0;j<(e.effect==='ember'?9:32);j++){
      const r=radius*(.4+.6*Math.sin(j*7))*(1-Math.exp(-d*7));
      glow(x+Math.cos(j*5)*r,9+d*(150+j*7)-420*d*d,z+Math.sin(j*5)*r,16+16*(j%4),color,1.3-d*1.55)
    }
    circle(x,z,radius*Math.min(1,d*4),e.effect==='acid'?'#dfff8a99':'#ffdf8999',2)
  }else if(type==='dash'){
    c.globalAlpha=Math.max(0,1-d*3.5);line(project(x,z,27),project(x2,y2,27),'#9cf1ff90',7)
  }else if(['heal','revive','boost','pulse','shield','turret','battery','relay','online'].includes(type)){
    const green=['heal','revive','pulse'].includes(type);
    const color=green?'#75ffaf':type==='boost'?'#ffbf5c':'#77eaff';
    const [a,b]=project(x,z,78+42*d);
    circle(x,z,(type==='pulse'?175:84)*Math.min(1,d*2.3),color,2);
    const msg=type==='heal'?'+'+e.amount:({revive:'救起',boost:'火力激励',shield:'免伤',turret:'炮塔就绪',battery:'拾取电池',relay:'信号已接通',online:'空袭支援'})[type];
    if(msg)label(msg,a,b,color,14)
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
  actors.update(s,id,t,dt);gear.update(s,motion?t*.001:0,preview);
  ordnance.update(s,dt,motion);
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
  actors.reset();ordnance.reset();fx=[];blood=[];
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
      if(q&&Math.hypot(q.x-p.x,q.y-p.y)<106){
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
    scale=Math.max(w/1540,h/1000,Math.min(w,h)/(Math.min(w,h)<620?440:562))*(1+intro*1.02+inside*.23-fight*.19-boarding*.15);
    const hw=w/scale/2,hh=h/scale/2;
    base=ground(me.x,me.y);
    // Keep the controlled operator on screen even against the south seawall.
    cx=me.x;
    cz=me.y-28/scale-22*intro+80*boarding;
    if(lord){
      cx+=clamp(lord.x-me.x,-240,240)*.22*fight;
      cz+=clamp(lord.y-me.y,-185,185)*.2*fight;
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
window.Art={...old,draw,lobby,event,reset,flyby,quality,portrait:window.crewPortrait||old.portrait,
  motion:b=>{motion=b;old.motion(b)},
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
