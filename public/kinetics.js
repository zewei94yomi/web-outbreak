// Short-lived combat FX. Emit only from authoritative events, never cast,
// hit-test or use the simulation's RNG. Geometry lives for the whole session.
;(function(){
'use strict';
const {min,max,cos,sin,exp,sqrt,imul}=Math,pi=Math.PI;
const sat=x=>max(0,min(1,x)),fall=x=>sat(1-x);
function rand(n){
  n=imul(n^(n>>>16),0x7feb352d);
  n=imul(n^(n>>>15),0x846ca68b);
  return ((n^(n>>>16))>>>0)/4294967296;
}

// Wrap every octave at the tile edge. The three channels describe broad
// convection, fine soot and ridged eddies, sampled at different velocities.
function turbulence(T){
  const n=128,data=new Uint8Array(n*n*4);
  function sample(x,y,f){
    const u=x*f/n,v=y*f/n,a=u|0,b=v|0,du=u-a,dv=v-b;
    const r=du*du*(3-2*du),s=dv*dv*(3-2*dv);
    const i=b*f,j=((b+1)%f)*f,h=(a+1)%f;
    return (1-s)*((1-r)*rand(i+a+f)+r*rand(i+h+f))+
      s*((1-r)*rand(j+a+f)+r*rand(j+h+f));
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=4*(x+n*y),a=sample(x,y,4),b=sample(x,y,8),c=sample(x,y,16),d=sample(x,y,32),e=sample(x,y,64);
    data[i]=255*(.53*a+.27*b+.13*c+.07*d);
    data[i+1]=255*(.52*c+.32*d+.16*e);
    data[i+2]=255*(1-Math.abs((b*.63+c*.27+e*.1)*2-1));
    data[i+3]=255;
  }
  const map=new T.DataTexture(data,n,n,T.RGBAFormat);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.magFilter=map.minFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

// Vertex modes: a view-facing strip between two 3D points, a billboard
// or a projected ground footprint. All use the opaque scene's depth test.
const vertexShader=`
  attribute vec4 origin, axis, pigment, detail;
  varying vec4 ink;
  varying vec4 mode;
  varying vec2 uv0;
  void main(){
    ink=pigment;
    mode=detail;
    float kind=detail.x;
    vec4 a=modelViewMatrix*vec4(origin.xyz,1.);
    vec2 q=position.xy;
    if(kind<.5){
      vec4 b=modelViewMatrix*vec4(axis.xyz,1.);
      vec2 d=b.xy*a.z-a.xy*b.z;
      vec2 side=vec2(d.y,-d.x)*inversesqrt(max(dot(d,d),.00001));
      a=mix(a,b,q.x*.5+.5);
      a.xy+=side*q.y*origin.w;
    }else{
      vec2 d=q*axis.xy;
      vec2 cs=vec2(cos(axis.z),sin(axis.z));
      d=mat2(cs.x,cs.y,-cs.y,cs.x)*d;
      if(kind==3.||kind==6.){
        a+=modelViewMatrix*vec4(d.x,0.,d.y,0.);
      }else a.xy+=d;
    }
    uv0=q;
    gl_Position=projectionMatrix*a;
  }`;

// The port renderer adds its glows in display space. The same convention
// keeps luminous trails a stable colour across rooftop, fog and night.
const fragmentShader=`
  uniform sampler2D noiseMap;
  varying vec4 ink;
  varying vec4 mode;
  varying vec2 uv0;
  void main(){
    vec2 p=uv0;
    float kind=mode.x,age=mode.y,seed=mode.z;
    vec3 color=ink.rgb;
    float r2=dot(p,p),a=0.;
    #ifdef SMOKE
      vec2 uv=p*.31+seed;
      vec3 n=texture2D(noiseMap,uv+vec2(-age*.08,-age*.19)).rgb;
      float split=texture2D(noiseMap,uv*1.73+n.rr*.21+age*.05).b;
      float density=1.-r2+(n.r-.5)*1.46+(n.g-.5)*.49+.22*(split-.66);
      if(kind>6.5){
        a=1.-smoothstep(.34,.92,r2+n.g*.19);
        color+=vec3(.44,.13,.08)*smoothstep(.32,1.,1.-length(p-vec2(.16,.36))*2.);
      }else if(kind>5.5){
        a=smoothstep(.12,.81,density)*(.53+.45*n.g);
      }else{
        a=smoothstep(.18,.93,density)*(.32+.65*n.g);
        color*=.38+n.r*.91+split*.24;
        color+=vec3(1.,.33,.095)*mode.w*max(.0,.6-p.y)*split;
      }
      gl_FragColor=vec4(color,ink.a*a*(1.-smoothstep(.6,1.,r2)));
    #else
      if(kind<.5){
        // Hot head, fading tail, bright hairline core inside a soft filament.
        float l=p.x*.5+.5;
        float crossSection=1.-abs(p.y);
        float core=pow(crossSection,6.);
        a=(.13*crossSection*crossSection+core*1.33)*
            smoothstep(0.,.22,l)*(1.-smoothstep(.88,1.,l))*mix(.16+.97*l,1.,mode.w);
        color=mix(color,vec3(1.,.98,.88),.58*core);
      }else if(kind<1.5){
        // Curl a pair of independently advected noise fields up the plume.
        float h=p.y*.5+.5;
        vec2 u=vec2(p.x*.32,h*.46-age*.58)+seed;
        vec3 n=texture2D(noiseMap,u).rgb;
        vec3 m=texture2D(noiseMap,u*1.73+vec2(n.r*.32,age*.34)).rgb;
        float xc=p.x+(n.r-.5)*(.26+h*.85);
        float body=1.-abs(xc)*(1.23+h*.79)-h*.94;
        float fuel=body+(n.g-.5)*.50+(m.r-.5)*.8+(m.b-.65)*.28;
        a=smoothstep(.015,.59,fuel)*smoothstep(0.,.19,h)*(1.-smoothstep(.69,1.,h))*
          (1.-smoothstep(.66,1.,abs(p.x)));
        color=mix(color,vec3(1.,.96,.66),smoothstep(.48,1.02,fuel)*.74);
      }else if(kind<2.5){
        // A compact core, horizontal optical streak and two aperture spikes.
        a=.4*exp(-7.*r2)+1.45*exp(-67.*r2);
        a+=(1.-abs(p.x))*.49*exp(-54.*abs(p.y));
        vec2 q=abs(mat2(.50,.866,-.866,.50)*p);
        a+=.34*(1.-q.x)*exp(-49.*q.y-3.*q.x);
        a*=1.-smoothstep(.61,1.,r2);
        color=mix(color,vec3(1.,.98,.87),smoothstep(.08,.85,a));
      }else if(kind>3.5){
        // A turbulent fireball rolls into darker soot as the fuel burns off.
        vec2 uv=p*.38+seed;
        vec3 a0=texture2D(noiseMap,uv*.78-vec2(.0,.31*age)).rgb;
        vec3 a1=texture2D(noiseMap,uv*1.58+a0.rg*.28-age*.24).rgb;
        float edge=1.-r2+(a0.r-.5)*.94+(a1.g-.5)*.48;
        float fuel=.83-.85*age-.37*p.y+(a0.r-.5)*1.36+(a1.g-.5)*.78+(a1.b-.66)*.52;
        a=smoothstep(.06,.64,edge)*smoothstep(-.12,.43,fuel)*(1.-smoothstep(.76,1.,r2));
        color=mix(vec3(.72,.061,.009),vec3(1.,.46,.052),smoothstep(.08,.78,fuel));
        color=mix(color,vec3(1.,.89,.48),smoothstep(.61,1.11,fuel));
      }else{
        // Broken, backlit ground spray. The centre falls away immediately.
        vec3 n=texture2D(noiseMap,p*.48+seed+age*.035).rgb;
        float edge=length(p)+(n.r-.5)*.17+(n.g-.5)*.075;
        a=smoothstep(.28,.79,edge)*(1.-smoothstep(.745,.95,edge))*
          smoothstep(.25,.76,n.g+.23*(n.b-.5))*(1.-smoothstep(.84,1.,r2));
      }
      gl_FragColor=vec4(color*ink.a*a,1.);
    #endif
  }`;

function batch(T,scene,map,count,dust){
  const geo=new T.InstancedBufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  geo.setIndex([0,1,2,0,2,3]);
  const a=new Float32Array(count*16);
  const buf=new T.InstancedInterleavedBuffer(a,16).setUsage(T.DynamicDrawUsage);
  ['origin','axis','pigment','detail'].forEach((k,i)=>geo.setAttribute(k,new T.InterleavedBufferAttribute(buf,4,i*4)));
  const mat=new T.ShaderMaterial({
    uniforms:{noiseMap:{value:map}},defines:dust?{SMOKE:1}:{},
    vertexShader,fragmentShader,transparent:true,depthWrite:false,
    blending:dust?T.NormalBlending:T.AdditiveBlending,side:T.DoubleSide
  });
  mat.forceSinglePass=true;
  const mesh=new T.Mesh(geo,mat);
  mesh.frustumCulled=false;mesh.visible=false;mesh.renderOrder=dust?2:4;
  mesh.name=dust?'Smoke and carbon':'Tracers and ignition';
  scene.add(mesh);
  let k=0;
  function put(kind,x,y,z,w,u,v,r,color,gain,age=0,seed=0,hard=0){
    if(gain<.012||k>=a.length)return;
    a[k++]=x;a[k++]=y;a[k++]=z;a[k++]=w;
    a[k++]=u;a[k++]=v;a[k++]=r;a[k++]=0;
    a[k++]=(color>>16)/255;a[k++]=((color>>8)&255)/255;a[k++]=(color&255)/255;a[k++]=gain;
    a[k++]=kind;a[k++]=age;a[k++]=seed;a[k++]=hard;
  }
  put.flush=()=>{
    mesh.visible=k>0;
    geo.instanceCount=k/16;
    if(k){
      buf.clearUpdateRanges();
      buf.addUpdateRange(0,k);
      buf.needsUpdate=true;
    }
    k=0;
  };
  return put;
}

window.createKinetics=function(T,scene,port){
  const map=turbulence(T);
  const dust=batch(T,scene,map,338,true),light=batch(T,scene,map,1152,false);
  const glow=port.glow;
  const amber=0xff8b20,hot=0xff5111,white=0xffedc2,cyan=0x53defd;
  const lengths={assault:36,medic:29,engineer:43,guard:33,turret:41,saw:47,rail:48,frag:36,pistol:19};
  const lifetimes={boost:.91,tactic:.8,dash:.65,hit:.38,kill:.61,deflect:.44,shot:.38,strike:1.95,blast:1.5};
  const queue=[];
  let floor,anim=true,lite=false,clock=0;
  function event(e){
    let life=lifetimes[e.type];
    if(!life||(e.type==='tactic'&&e.kind!=='assault'))return;
    if(e.blast>0)life=.83;
    if(e.effect==='ember')life=.84;
    queue.push({e,life,born:null,seed:(e.id|0)*151});
    if(queue.length>154)queue.shift();
  }
  function reset(){
    queue.length=0;
    dust.flush();light.flush();
  }
  function ray(x,y,z,X,Y,Z,width,color,alpha,full=0){
    light(0,x,y,z,width,X,Y,Z,color,alpha,0,0,full);
  }
  function flash(x,y,z,r,color,gain){
    light(2,x,y,z,0,r*1.55,r*.76,0,color,gain);
  }
  function cloud(x,y,z,r,shade,gain,age,seed,heat=0){
    dust(5,x,y,z,0,r,r*.86,seed*5+age*.37,shade,gain,age,seed,heat);
  }

  // High initial velocity, air drag and one inelastic impact. Draw the last
  // few milliseconds of each trajectory as a filament instead of a circle.
  function sparks(x,y,z,base,t,key,count,v,color,spread=2*pi,dir=0){
    if(!anim||t>.86)return;
    const n=lite?Math.ceil(count*.45):count;
    for(let i=0;i<n;i++){
      const j=key+i*7,life=.21+rand(j+1)*.56;
      const time=t-rand(j+2)*.046;
      if(time<0||time>life)continue;
      const f=fall(time/life),a=dir+(rand(j+3)-.5)*spread;
      const speed=v*(.33+rand(j+4)*.89);
      const vy=(rand(j+5)*.87+.05)*v;
      const b=(vy+sqrt(vy*vy+1200*(y-base)))/600;
      const q=time-b;
      const h=q>0?q*(600*b-vy)*.34-300*q*q:y-base+vy*time-300*time*time;
      if(h<0)continue;
      const tail=.022+.036*rand(j+6),coeff=q>0?.42:1;
      const drag=exp(-1.64*time);
      const r=speed*(1-drag)/1.64,l=tail*speed*drag*coeff;
      const u=cos(a),w=sin(a),X=x+u*r,Z=z+w*r,Y=base+1+h;
      const dh=(q>0?(600*b-vy)*.34-600*q:vy-600*time)*tail;
      ray(X-u*l,max(base+1,Y-dh),Z-w*l,X,Y,Z,1.75+rand(j)*1.88,color,2.02*f);
      if(i%5===0)glow.point(X,Y,Z,12,color,.78*f);
    }
  }

  function tracer(e,t,key,s){
    const {x,y:z,x2:X,y2:Z,weapon,special}=e;
    const length=Math.hypot(X-x,Z-z);
    if(!(length>.01))return;
    const u=(X-x)/length,v=(Z-z)/length;
    const turret=weapon==='turret',rail=weapon==='engineer'&&!e.pistol;
    const heavy=e.heavy||special==='saw',buck=weapon==='guard'&&!e.pistol&&special!=='frag';
    const p=!turret&&!e.remote&&s.players.find(p=>p.id===e.by);
    const boost=p?.boost>0,burn=e.ember||p?.burst>0;
    const hue=burn?hot:rail?cyan:turret?0x70ffda:boost?amber:0xffb14f;
    const lengthGun=e.heavy?58:e.pistol?19:lengths[special||weapon]||35;
    const r=min(lengthGun*1.10,.87*length),offset=turret||e.heavy?0:3;
    const x0=x+u*r-v*offset,z0=z+v*r+u*offset,y0=floor(x,z)+(turret?35:46);
    const Y=floor(X,Z)+(e.h||33);
    const fade=fall(t/(rail?.205:heavy||burn?.16:.125));
    const power=anim?1:.56;
    if(fade>0){
      // A fast luminous head and a dimmer persistent ionised trail.
      const m=anim?min(1,.51+t*(rail?21:14)):1;
      const dx=X-x0,dy=Y-y0,dz=Z-z0;
      const a=max(0,m-(rail?.69:heavy?.34:.28));
      const k=fade*power;
      const w=rail?6.8:burn?6.1:heavy?4.9:3.05;
      ray(x0,y0,z0,X,Y,Z,w,hue,k*(rail?.77:.51),1);
      ray(x0+dx*a,y0+dy*a,z0+dz*a,x0+dx*m,y0+dy*m,z0+dz*m,w*.72,rail?0xe4ffff:white,k*1.35);
      if(buck)for(const sign of [-1,1]){
        const fan=min(32,.16*length)*sign;
        ray(x0,y0,z0,X+v*fan,Y+sign*5,Z-u*fan,2.35,hue,k*.73);
      }
      if(rail||burn)glow.point(X,Y,Z,68,hue,.93*k);
      const muzzle=fall(t/(heavy||burn?.102:.08))*power;
      const size=(e.pistol?12:heavy||burn?31:buck?25:18)*(.88+.3*rand(key));
      if(muzzle>0){
        flash(x0+u*3,y0,z0+v*3,size*1.29,hue,1.12*muzzle);
        glow.point(x0,y0,z0,size*3.84,hue,.96*muzzle);
        for(let i=-1;i<=1;i++){
          const r=size*(i?.53:1.28)*muzzle,side=size*i*.4;
          ray(x0,y0,z0,x0+u*r-v*side,y0+(i?4:-1),z0+v*r+u*side,size*.37,hue,muzzle*1.4,1);
        }
      }
    }
    if(!anim)return;
    if(burn||heavy||rail) sparks(x0,y0,z0,y0-36,t,key,heavy?7:5,134,hue,1.26,Math.atan2(v,u));
    if((!lite||heavy||burn)&&t>.036){
      const d=t/.38;
      cloud(x0+u*15+7*d,y0+d*21,z0+v*15,8+d*16,0xbec2bb,.45*fall(d),d,rand(key+1),burn?.46:0);
    }
  }

  function impact(e,t,key){
    const kill=e.type==='kill',blocked=e.type==='deflect';
    const {x,y:z,dir=0}=e,y=floor(x,z),h=e.h||32;
    const force=min(2,e.force||1),u=cos(dir),v=sin(dir);
    const head=e.zone==='head',legs=e.zone==='legs';
    const c=blocked?0x83dfff:e.weak?0xffdd76:head?0xff8125:kill?0xff592d:0xffad55;
    if(t<.105)flash(x-u*8,y+h,z-v*8,(kill?29:17)+7*force,c,(anim?1.08:.43)*fall(t/.105));
    if(!anim)return;
    // Sparks fly back off armour. A penetrating round throws a fan of
    // droplets out the far side, with independent drag, lift and gravity.
    if(blocked||e.weak){
      sparks(x-u*12,y+h,z-v*12,y,t,key,blocked?13:8,175,c,2.22,dir+pi);
      if(blocked)return;
    }
    if(e.blast>0){
      // Body and landing dust share the host's collision-limited distance.
      const a=e.pushDir??dir,dx=cos(a),dz=sin(a),range=e.blast;
      const fromX=e.fromX??x,fromZ=e.fromY??z;
      const duration=.19+range*.0019,k=sat(t/duration),sweep=range*k*(2-k);
      if(k<1&&!lite){
        cloud(fromX+dx*sweep,y+8,fromZ+dz*sweep,9+22*k,0xc1a889,.41*fall(k),k,rand(key+4));
      }
      const life=(t-duration)/.32;
      if(life>=0&&life<1){
        const X=fromX+dx*range,Z=fromZ+dz*range,Y=floor(X,Z);
        const radius=min(52,17+range*.34);
        cloud(X,Y+5+life*13,Z,radius*(.47+life),0xc8b39b,.77*fall(life),life,rand(key+83));
        if(!lite)light(3,X,Y+2.1,Z,0,radius*(.43+life),radius*(.43+life),a,0xccaa89,.47*fall(life),life,rand(key));
      }
    }else if(e.cripple&&t>.065){
      const k=(t-.065)/.32;
      cloud(x,y+5,z,10+k*19,0xb6a491,.67*fall(k),k,rand(key+24));
    }
    if(head&&t<.16){
      const k=t/.16,X=x+u*7,Z=z+v*7;
      const power=kill?1:.66;
      glow.point(X,y+h,Z,36,0xff7841,.64*fall(k)*power);
      if(!lite)for(let i=0;i<5;i++){
        const a=dir+(rand(key+67*i)-.5)*2.1,r=8+k*36;
        const rise=(rand(key+14*i+7)-.26)*26;
        ray(X+cos(a)*r*.52,y+h+rise*k*.52,Z+sin(a)*r*.52,
          X+cos(a)*r,y+h+rise*k,Z+sin(a)*r,1.9,0xffcc80,fall(k)*power);
      }
    }
    const n=(lite?4:7)+(kill?4:0)+(head?3:0),s=force*.55+.56;
    if(t<.21)sparks(x,y+h,z,y,t,key+21,kill?6:3,102*s,c,1.51,dir);
    const travel=(1-exp(-5*t))*s,fade=fall(t/(kill?.58:.38));
    const drift=11+travel*29;
    cloud(x+drift*u,y+h+15*t-50*t*t,z+drift*v,(10+travel*17)*(kill?1.32:1),
      kill?0x761121:0x951f21,.93*fade,t,rand(key));
    for(let i=0;i<n;i++){
      const j=key+i*13,spread=(rand(j+1)-.5)*1.79;
      const a=dir+spread+(i===0?pi:0),range=18+rand(j+4)*56;
      const distance=8+travel*range,vy=rand(j+3)*112-(head?17:legs?67:47);
      const X=x+cos(a)*distance,Z=z+sin(a)*distance,H=h+vy*t-356*t*t;
      const radius=.95+rand(j+2)*1.4;
      if(H<=0){
        if(!lite&&kill)dust(6,X,y+.93,Z,0,radius*2.5,radius*1.44,-a,0x591021,.9*fade,0,rand(j));
        continue;
      }
      const rx=cos(a),ry=-sin(a)*.68+(vy-712*t)*.006;
      dust(7,X,y+H,Z,0,radius*(1+3.2*exp(-10*t)),radius*.82,Math.atan2(ry,rx),
        i%3?0x71101a:0xca3326,min(1,fade*1.8),0,rand(j));
    }
    if(kill&&!e.blast&&!lite&&t>.32){
      const d=t-.32;
      cloud(x+24*u,y+4+d*22,z+24*v,14+64*d,0xb3997e,.54*fall(d/.29),d,rand(key+12));
    }
  }

  function explosion(e,t,key,life){
    const strike=e.type==='strike',ember=e.effect==='ember',acid=e.effect==='acid';
    const color=acid?0xb9ee32:ember?hot:0xff6924;
    const r=min(186,e.r||106),x=e.x,z=e.y,y=floor(x,z);
    const seed=rand(key+4),dur=ember?.42:strike?.86:.66;
    const f=fall(t/dur),rush=fall(t/(ember?.18:.41)),bright=fall(t/(ember?.126:.21));
    if(bright>0){
      flash(x,y+21,z,r*(strike?1.32:.87),color,bright*(anim?1.29:.4));
      glow.point(x,y+23,z,r*2.65,color,bright*(anim?1.21:.55));
    }
    if(rush>0){
      const reach=r*(anim?.24+.93*(1-rush*rush):1);
      light(3,x,y+4,z,0,reach,reach,seed,color,rush*(anim?1.32:.41),t,seed);
    }
    if(!anim)return;
    if(!lite&&!ember)dust(6,x,y+1,z,0,r*.66,r*.59,seed*5,0x12100f,.83*fall(t/life),0,seed);
    sparks(x,y+9,z,y,t,key,ember?14:strike?45:30,ember?144:strike?322:239,color);

    // The outer jets fan out low while the core climbs. Each column dies
    // separately, leaving cooler smoke to drift and reveal targets again.
    if(!acid&&!ember){
      const m=lite?4:8;
      for(let i=0;i<m;i++){
        const j=key+i*9,a=i*2.4+seed,k=max(0,t-.073*rand(j+2));
        const d=sat(k/(dur*(.61+rand(j+1)*.42))),size=r*(.16+.24*rand(j+4))*(.22+.99*(1-exp(-11*k)));
        const off=r*(.57-.042*i)*(1-exp(-k*9));
        const X=x+cos(a)*off,Z=z+sin(a)*off;
        const Y=y+size*.43+k*r*(.21+.44*rand(j+3));
        if(d<1)light(4,X,Y,Z,0,size,size*.96,cos(a)*.22,hot,(lite?.8:.62)*fall(d),d,rand(j+5));
        const sm=sat(k/(life*.74)),drift=sm*r;
        if(sm<1)cloud(X+drift*.28,Y+drift*.32,Z,size*(1.17+sm),0x393535,
          .88*sat(k*11)*fall(sm),sm,rand(j+6),.76*f);
      }
    }
    const n=lite?(ember?4:6):(ember?7:strike?15:11);
    for(let i=0;i<n;i++){
      const j=key+9*i,a=2.4*i+seed*6;
      const delay=i===0?0:rand(j+1)*.093,q=t-delay;
      if(q<0)continue;
      const g=rand(j+2),lifetime=dur*(.51+.69*rand(j+3)),k=sat(q/lifetime);
      const dist=i===0?0:r*(.18+g*.61)*(1-exp(-q*13));
      const X=x+cos(a)*dist,Z=z+sin(a)*dist;
      const size=r*(i===0?.39:.13+.2*rand(j+4))*(ember?.82:1);
      const h=size*(.96+rand(j+5))*(.49+sin(k*pi)*.56)*(strike?1.09:1);
      if(k<1){
        const phase=q*(ember?2.1:1.55);
        const A=fall(k)*(.58+.45*sin(pi*k));
        light(1,X,y+h*.51+k*size*.59,Z,0,size*1.14,h,-cos(a)*.61,color,A*(ember?.97:.62),phase,rand(j+6));
        if(i%3===0)glow.point(X,y+11,Z,size*2.8,color,.69*A);
      }
      if(i%2||q<.08||q>life*(.61+g*.39))continue;
      const d=q/life,mist=acid?0xabbf5e:ember?0x734433:0x55534f;
      cloud(X+d*r*.33,y+16+d*r*(.47+rand(j+7)),Z,size*(1.15+d*1.36),mist,
        (ember?.38:.7)*fall(d/(.61+g*.39))*sat(q*6),d,rand(j+8),acid?0:f);
    }
  }

  function dash(e,t,key){
    const x=e.x,z=e.y,dx=e.x2-x,dz=e.y2-z,len=Math.hypot(dx,dz);
    if(!(len>3))return;
    const u=dx/len,v=dz/len;
    const k=sat(t/.18),f=fall(t/.39);
    const color=0xb2e8fe;
    if(!anim){
      ray(x,floor(x,z)+4,z,e.x2,floor(e.x2,e.y2)+4,e.y2,4,color,f*.54);
      return;
    }
    const X=x+k*dx,Z=z+k*dz,Y=floor(X,Z)+19;
    if(t<.26){
      for(const sign of [-1,1]){
        const m=max(.0,k-.68),wing=sign*28;
        const a=x+dx*m-v*wing,b=z+dz*m+u*wing;
        const c=x+dx*(k+m)*.5-v*wing*.78,d=z+dz*(k+m)*.5+u*wing*.78;
        ray(a,floor(a,b)+4,b,c,floor(c,d)+16,d,3.5,0x73c9fe,.67*f);
        ray(c,floor(c,d)+16,d,X-v*wing*.31,Y,Z+u*wing*.31,5,color,.88*f);
      }
      sparks(x,floor(x,z)+4,z,floor(x,z),t,key+32,13,118,white,2.9,Math.atan2(-v,-u));
    }
    // Anchor the streaks at the heels and shoulders of the moving operator.
    for(let i=0;i<(lite?5:9);i++){
      const j=key+i*8,sgn=i%2?1:-1;
      const off=sgn*(6+rand(j)*10),h=4+rand(j+1)*34;
      const q=sat((t-.039*rand(j+2))/.18);
      const end=q*len,start=max(0,end-(24+rand(j+3)*88)*f);
      const X=x+end*u,Z=z+end*v,P=x+start*u,Q=z+start*v;
      if(end>start){
        ray(P-v*off*1.45,floor(P,Q)+h-2,Q+u*off*1.45,
          X-v*off,floor(X,Z)+h,Z+u*off,2.5+rand(j+4)*3,color,f*(i<3?1.24:.71));
      }
      if(t<.17&&i===0)glow.point(X,floor(X,Z)+18,Z,62,color,f*.53);
      const side=off*(.4+t*1.84),at=i/(lite?5:9),d=(t-.18*at)/.455;
      if(d>0&&d<1){
        const xx=x+at*dx-side*v-u*12*d,zz=z+at*dz+side*u-v*12*d;
        cloud(xx,floor(xx,zz)+6+19*d,zz,11+19*d,0x9ba9aa,.63*fall(d),d,rand(j+5));
      }
    }
    if(k===1)sparks(e.x2,floor(e.x2,e.y2)+4,e.y2,floor(e.x2,e.y2),t-.18,key,9,109,white,2.54,Math.atan2(v,u));
  }

  function ignite(e,t,key){
    const rally=e.type==='boost',x=e.x,z=e.y,y=floor(x,z);
    const c=rally?0xffad32:hot,f=fall(t/.68);
    if(t<.26){
      const b=fall(t/.26)*(anim?1:.46);
      flash(x,y+33,z,68,c,b);
      glow.point(x,y+28,z,156,c,b*.94);
    }
    if(!anim)return;
    sparks(x,y+6,z,y,t,key,rally?28:17,rally?176:137,c);
    if(!rally||!f)return;
    // Two banks of swept, tapered blades open out from the caster. Leave
    // the centre transparent so the sight line stays clear even at full heat.
    const sweep=1-f*f*f;
    for(const sign of [-1,1]){
      for(let i=0;i<4;i++){
        const reach=(109-i*17)*sweep;
        const h=20-i*5+t*29;
        const a=x+sign*(16+reach*.28),b=x+sign*reach;
        const rise=(49-i*4)*sweep;
        ray(a,y+h,z+6,b,y+h+rise,z-16,8-i,c,f*1.08);
        ray(b,y+h+rise,z-16,b-sign*23,y+h+rise-5,z-14,3,white,f*.83,1);
        if(i===0)flash(b,y+h+rise,z-16,25,c,f*.8);
      }
    }
    const r=154*sweep;
    light(3,x,y+3,z,0,r,r,0,amber,f*.89,t,rand(key));
  }

  function status(p,id){
    if(!p.connected||!p.hp)return;
    const x=p.x,z=p.y,y=p.ground??floor(x,z);
    if(p.boost>0){
      const k=min(1,p.boost*3),own=p.id===id;
      // Small paired chevrons travel with each buffed teammate.
      const cycle=anim?.5+.5*sin(clock*5+p.slot):.5;
      for(const s of [-1,1]){
        for(let i=0;i<2;i++){
          const h=y+44+i*6+cycle*2;
          ray(x+s*16,h-3,z,x+s*24,h+6,z-2,3.7,amber,k*(i?.85:1.05),1);
        }
        glow.point(x+18*s,y+45,z,31,amber,k*(.45+.25*cycle));
      }
      if(anim&&!lite){
        for(let i=0;i<6;i++){
          const d=(clock*1.55+i*.32)%1;
          const a=i*2.4,dX=x+cos(a)*22,dZ=z+sin(a)*22;
          ray(dX,y+7+d*41,dZ,dX+1.6,y+16+d*41,dZ,2.3,amber,k*sin(pi*d)*.7);
        }
      }
      if(own)glow.point(x,y+8,z,86,amber,.28*k);
    }
    if(p.burst>0&&!p.dashing&&!p.reload){
      const a=p.a||0,u=cos(a),v=sin(a),len=p.mounted?58:lengths[p.weapon]||36;
      const X=x+u*len-3*v,Z=z+v*len+3*u,Y=y+41;
      const k=min(1,p.burst*3);
      glow.point(X,Y,Z,55,hot,.72*k);
      flash(X,Y,Z,11,amber,.79*k);
      ray(X-u*19,Y,Z-v*19,X,Y,Z,4.5,hot,.88*k,1);
      if(anim){
        light(1,X,Y+5,Z,0,9,14,-u*.53,hot,.97*k,clock%64,.31);
        for(let i=0;i<(lite?3:7);i++){
          const d=(clock*2.8+i*.29)%1;
          const U=X+sin(7*i)*d*17,V=Z+cos(3*i)*d*13;
          ray(U,Y+18*d,V,U+u*3,Y+23*d+2,V+v*3,1.91,amber,k*fall(d)*1.48);
        }
      }
    }
  }

  function update(s,id,time,dt,ground,motion,low){
    floor=ground;anim=motion;lite=low;clock=time;
    const me=s.players.find(p=>p.id===id);
    for(const p of s.players)status(p,id);
    // Newest shots keep priority under sustained fire. Sample between
    // snapshots using render time, even when the host sends at 25 Hz.
    let impacts=0,bursts=0;
    for(let i=queue.length-1;i>=0;i--){
      const item=queue[i],{e,seed,life}=item;
      if(item.born===null)item.born=time-min(.18,max(0,(s.t-e.t)||0));
      const t=time-item.born;
      if(t>=life||t<0){queue.splice(i,1);continue}
      if(me&&e.type!=='shot'&&(Math.abs(e.x-me.x)>1170||Math.abs(e.y-me.y)>930))continue;
      switch(e.type){
        case 'shot':tracer(e,t,seed,s);break;
        case 'hit':case 'kill':case 'deflect':
          if(impacts++<(lite?12:27))impact(e,t,seed);
          break;
        case 'strike':case 'blast':
          if(bursts++<(lite?6:12))explosion(e,t,seed,life);
          break;
        case 'dash':dash(e,t,seed);break;
        case 'boost':case 'tactic':ignite(e,t,seed);break;
      }
    }
    dust.flush();light.flush();
  }
  return {event,reset,update};
};
})();
