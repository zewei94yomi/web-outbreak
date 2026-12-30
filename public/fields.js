// World-space ability effects. The host owns every radius, duration and hit.
// A persistent footprint follows the quay surface. One separate dynamic batch
// carries the short-lived filaments, discharges and airborne particles.
;(function(){
'use strict';
const {sin,cos,sqrt,exp,min,max,abs,PI}=Math,tau=PI*2;
const sat=n=>min(1,max(0,n)),ease=n=>1-(1-sat(n))**3;
function random(i){
  let h=Math.imul(i^(i>>>16),0x45d9f3b);
  h=Math.imul(h^(h>>>16),0x45d9f3b);
  return ((h^(h>>>16))>>>0)/4294967296;
}
const smooth=v=>{const x=sat(v);return x*x*(3-2*x)};
const ice=0x289eff,mint=0x4affb4,volt=0x609aff,amber=0xff9b36;
const glsl=`
  uniform float uTime,uAge,uRadius,uLife,uMotion,uMode,uFront,uGain;
  uniform vec3 uTint;
  varying vec2 xy;
  varying vec3 eye,normalV;
  varying float level;
  const float tau=6.28318530718;
`;
const fieldVertex=glsl+`
  attribute float elevation;
  void main(){
    xy=position.xz;
    float d=length(xy);
    vec3 p=vec3(xy.x*uRadius, elevation+1.75,xy.y*uRadius);
    level=0.;
    vec3 N=vec3(0.,1.,0.);
    if(uMode==1.){
      // Latitude samples cluster near the foot, where the energy wall is steep.
      level=position.y;
      float open=mix(1.,smoothstep(0.,.37,uAge),uMotion);
      p.y+=level*108.*(.15+.85*open);
      N=vec3(xy.x,level*1.34,xy.y);
    }else if(uMode==5.||uMode==6.){
      // The shock front lifts above the terrain then breaks up into spray.
      float a=atan(xy.y,xy.x+.00001);
      float k=max(0.,1.-abs(d-uFront+.04)*9.);
      float ridges=.32+.16*sin(a*12.+uAge*8.)+.12*cos(a*19.-uAge*7.)+.4*pow(abs(sin(a*7.)),8.);
      level=k*k*ridges;
      p.y+=uMotion*level*(uMode==5.?28.:19.);
    }
    vec4 v=modelViewMatrix*vec4(p,1.);
    normalV=normalMatrix*N;
    eye=-v.xyz;
    gl_Position=projectionMatrix*v;
  }
`;
const fieldFragment=glsl+`
  uniform vec3 uContact;
  float band(float d,float w){return exp2(-abs(d)/w);}
  float hash(vec2 p){
    vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    p3+=dot(p3,p3.yzx+33.33);
    return fract((p3.x+p3.y)*p3.z);
  }
  float noise(vec2 p){
    vec2 u=fract(p),i=floor(p);
    u=u*u*(3.-2.*u);
    return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),
               mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y);
  }
  // Distance to the nearest cell wall and a stable phase for each cell.
  vec2 honey(vec2 p){
    vec2 cell=vec2(1.,1.7320508);
    vec2 a=mod(p,cell)-cell*.5,b=mod(p+cell*.5,cell)-cell*.5;
    vec2 v=dot(a,a)<dot(b,b)?a:b;
    vec2 q=abs(v);
    return vec2(.5-max(q.x,dot(q,vec2(.5,.8660254))),hash(floor((p-v)*2.+.5)));
  }
  void main(){
    float d=length(xy),a=atan(xy.y,xy.x+.00001)/tau+.5;
    float t=uTime,alpha=uLife;
    vec3 col=vec3(0.);
    if(uMode==1.){
      // A translucent ceramic lattice. Incidence and local contact light
      // the facets, leaving a clear window over the squad at the centre.
      float incidence=abs(dot(normalize(normalV),normalize(eye)));
      float fres=pow(1.-min(1.,incidence),3.);
      float arc=acos(clamp(level,0.,1.));
      vec2 uv=xy*(arc/max(d,.001))*4.15;
      vec2 cell=honey(uv);
      float pulse=fract(t*.47-.09);
      float wave=band(level-pulse*1.7+.22,.05);
      float opening=band(level-uAge*2.35+.14,.055)*uMotion;
      float foot=band(level,.064);
      float impact=max(0.,1.-length(vec3(xy-uContact.xy,level-.23)*vec3(2.,2.,1.7)))*uContact.z;
      float facets=(.10+fres*.52+wave*.71+opening*.8+foot*.31+impact*.84)*(.3+.91*cell.y);
      float halo=band(level-.34-.16*cos(a*tau*3.+t*1.7),.11);
      float current=band(fract(a*3.+.09*level-t*.14)-.5,.034);
      float contactWave=band(length(vec3(xy-uContact.xy,level-.23))-.12-.12*sin(t*9.),.021)*uContact.z;
      float plates=pow(cell.y,3.)*(.11+halo*.49+current*.72+wave*.66+impact*.3);
      float veins=band(max(0.,cell.x),.025);
      float edge=pow(fres,3.);
      float fold=band(fract(a*12.+.5)-.5,.013)*(.06+.5*foot+wave*.18);
      float sweep=band(fract(a-t*.105)-.5,.018);
      float sheen=pow(max(0.,dot(normalize(normalV),normalize(vec3(-.39,.73,.57)))),14.);
      col=vec3(.05,.42,.88)*plates*(.26+veins)+vec3(.15,.76,1.)*contactWave*.59;
      col+=uTint*(.008+facets*(veins+.049)+fres*.26+foot*.19+wave*.048+fold*.65+sheen*.13+
         sweep*(.035+fres*.66+veins*.61)+impact*.18);
      col+=vec3(.67,.91,1.)*(edge*.49+opening*.14+impact*.26*veins+foot*.099);
      // Stagger the power-down over distinct hexagonal panels.
      alpha*=smoothstep(.0,.31,uLife-cell.y*.26+.12);
    }else if(uMode==7.){
      // Locked impact point. The dashed outer edge stays on the hit radius,
      // even in reduced motion, while the inner iris closes on the timer.
      float warning=pow(uFront,3.);
      float ring=band(d-1.,.011)+.42*band(d-1.,.037);
      float split=fract(a*8.);
      float edge=step(.064,split)*step(split,.936);
      float marks=smoothstep(.74,.97,cos(a*tau*80.));
      float hatching=smoothstep(.76,.94,cos((xy.x+xy.y)*83.));
      float iris=band(d-(.94-.73*uFront),.008);
      float lug=band(min(split,1.-split),.042)*band(d-.91,.068);
      float center=band(min(abs(xy.x),abs(xy.y)),.013)*smoothstep(.063,.17,d)*(1.-smoothstep(.17,.26,d));
      float fill=1.-smoothstep(.8,1.,d);
      col=uTint*(edge*ring*.69+marks*band(d-.943,.026)*.37+lug*1.1+center+
        fill*(.036+.092*warning+hatching*.069)+iris*(.37+warning*.49)+.15*band(d,.5));
      col+=vec3(1.,.81,.69)*(.35*lug+warning*edge*ring*.18);
    }else if(uMode>=5.){
      float phase=uAge*uMotion;
      vec2 dir=xy/max(d,.001);
      float grain=noise(dir*17.+xy*12.-phase*6.);
      float rag=noise(dir*47.+xy*15.+phase*7.);
      float order=uMode==5.?.025:.088;
      float sd=d-uFront-(grain-.5)*order;
      float crest=band(sd,.007)*(.56+rag);
      float diffuse=band(sd,.059)*(.35+grain*.88);
      float breaking=band(sd+.047+rag*.075,.026);
      float falloff=smoothstep(.0,.12,uFront)*(1.-smoothstep(1.,1.065,d));
      float wake=band(sd+.11,.16)*smoothstep(.0,.18,-sd);
      float blades=pow(rag,3.)*wake;
      col=uTint*(diffuse*.46+breaking*(.24+level)*rag+blades*.75+level*.34)+
          mix(uTint,vec3(1.),.67)*crest*.9;
      if(uMode==5.){
        // The trailing medical echo has breaks like the marks on an ECG.
        float echo=band(d-uFront*.73,.004)*smoothstep(.36,.5,fract(a*28.-phase));
        col+=uTint*(echo*.46+band(d-.999,.004)*.65+band(sd+.026,.003)*.58);
      }else col+=uTint*(band(sd+.06,.11)*rag*rag*.5+band(sd-.02,.006)*rag);
      alpha*=falloff;
    }else{
      float edge=band(d-1.,.005);
      float spill=band(d-.99,.058);
      float u=fract(a*12.);
      float joints=smoothstep(.15,.18,u)*(1.-smoothstep(.82,.87,u));
      float notches=smoothstep(.82,.95,cos(a*tau*96.));
      float studs=band(min(u,1.-u),.038);
      float launch=band(d-uFront,.019)*uMotion*max(0.,1.-uAge*1.5);
      float dial=step(fract(a+.75),uLife);
      float lit=(.34+.28*joints)*edge+spill*.075+launch;
      lit+=band(d-.954,.011)*notches*(.15+.19*dial)+studs*band(d-.985,.042)*.88;
      lit+=band(d-1.042,.003)*joints*dial*.63;
      if(uMode==0.){
        lit+=spill*.11+band(d-1.,.017)*.18;
      }else if(uMode==2.){
        float ray=fract(a-t*.39+.5);
        float fan=pow(ray,10.)*(1.-smoothstep(.93,1.,d));
        float scan=band(d-fract(t*.68),.011)*(1.-smoothstep(.74,1.,d));
        lit=lit*.56+fan*(.076+notches*.021)+scan*.25+band(ray-1.,.002)*fan*.52;
      }else if(uMode==3.){
        vec2 cell=honey(xy*7.);
        lit+=band(cell.x,.016)*(.015+.14*cell.y*band(d-.89,.094))+band(d-.81,.008)*studs*.44;
      }else if(uMode==4.){
        float wave=pow(fract(uAge*.5),3.);
        lit*=.72;
        lit+=band(d-.9,.016)*wave*.6+studs*band(d-.75,.14)*(.16+wave*.47);
      }
      col=uTint*lit+vec3(.86,1.,1.)*(studs*edge*.81+launch*.26);
      alpha=min(1.,uLife*9.);
    }
    gl_FragColor=vec4(col,alpha*uGain);
  }
`;

// Pooled decals. Only the first frame samples Terrain.height. The height of
// every subsequent wave is computed in the vertex stage, including on ramps.
function makeSurface(T,scene,dome){
  const n=72,m=dome?20:21,vertices=[],indices=[];
  for(let j=0;j<=m;j++){
    const r=dome?sin(j*PI/(2*m)):1.067*j/m;
    for(let i=0;i<n;i++){
      const a=tau*i/n;
      vertices.push(r*cos(a),dome?cos(j*PI/(2*m)):0,r*sin(a));
      if(j<m){
        const p=j*n+i,q=j*n+(i+1)%n;
        indices.push(p,q,p+n,q,q+n,p+n);
      }
    }
  }
  const geo=new T.BufferGeometry(),pos=new T.Float32BufferAttribute(vertices,3);
  const lift=new T.BufferAttribute(new Float32Array(pos.count),1);
  geo.setIndex(indices);
  geo.setAttribute('position',pos);
  geo.setAttribute('elevation',lift);
  const u={uTime:{value:0},uMode:{value:0},uAge:{value:0},uMotion:{value:1},
    uLife:{value:1},uRadius:{value:0},uTint:{value:new T.Vector3()},
    uFront:{value:0},uGain:{value:1},uContact:{value:new T.Vector3()}};
  const mat=new T.ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,
    vertexShader:fieldVertex,fragmentShader:fieldFragment,side:T.DoubleSide,
    forceSinglePass:true,blending:T.AdditiveBlending});
  const mesh=new T.Mesh(geo,mat);
  mesh.frustumCulled=false;mesh.renderOrder=dome?4:1;mesh.visible=false;
  scene.add(mesh);
  let key=null;
  function place(f,mode,color,t,age,life,front,ground,motion,gain){
    if(key!==f.id||mesh.position.x!==f.x||mesh.position.z!==f.y||u.uRadius.value!==f.r){
      key=f.id;
      const h=ground(f.x,f.y);
      mesh.position.set(f.x,h,f.y);
      for(let j=0;j<pos.count;j++){
        const x=f.x+f.r*pos.getX(j),z=f.y+f.r*pos.getZ(j);
        lift.array[j]=ground(x,z)-h;
      }
      lift.needsUpdate=true;
    }
    mesh.visible=true;
    u.uTint.value.set((color>>16)/255,((color>>8)&255)/255,(color&255)/255);
    u.uGain.value=gain;u.uMode.value=mode;u.uTime.value=t;u.uAge.value=age;
    u.uLife.value=sat(life);u.uRadius.value=f.r;u.uFront.value=front;u.uMotion.value=motion?1:0;
    return u.uContact.value.set(0,0,0);
  }
  return {place,mesh,clear(){mesh.visible=false;key=null}};
}

// Each segment is a camera-facing capsule. Evaluating its profile once in
// view space keeps branches connected when their endpoints overlap on screen.
function filamentBatch(T,scene){
  const capacity=1600;
  const geo=new T.InstancedBufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3));
  geo.setIndex([0,1,2,2,1,3]);
  const attr=(k,n)=>{
    const a=new T.InstancedBufferAttribute(new Float32Array(n*capacity),n);
    geo.setAttribute(k,a.setUsage(T.DynamicDrawUsage));return a;
  };
  const A=attr('tail',3),B=attr('tip',3),C=attr('tint',3),D=attr('beam',3);
  const m=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      attribute vec3 tip,tail,tint,beam;
      varying vec3 style,color;
      varying vec2 coords;
      void main(){
        vec4 b=modelViewMatrix*vec4(tip,1.),a=modelViewMatrix*vec4(tail,1.);
        vec2 axis=b.xy-a.xy;
        float len=length(axis);
        vec2 dir=len<.001?vec2(1.,0.):axis/len;
        vec4 p=position.x<0.?a:b;
        float extrusion=beam.x*4.5;
        vec2 o=position.xy*extrusion;
        p.xy+=dir*o.x+vec2(-dir.y,dir.x)*o.y;
        gl_Position=projectionMatrix*p;
        coords=(o+vec2(position.x*len*.5,0.))/beam.x;
        style=vec3(len*.5/beam.x,beam.yz);
        color=tint;
      }`,
    fragmentShader:`
      varying vec3 style,color;
      varying vec2 coords;
      void main(){
        float x=max(0.,abs(coords.x)-style.x);
        float d=length(vec2(x,coords.y));
        float core=1.-smoothstep(.14,.62,d);
        float halo=exp2(-d*1.25)*(1.-smoothstep(3.,4.4,d));
        gl_FragColor=vec4((color*(halo*.88+core*.34)+vec3(1.)*style.z*core)*style.y,1.);
      }`
  });
  const mesh=new T.Mesh(geo,m);mesh.renderOrder=6;mesh.frustumCulled=false;
  mesh.visible=false;scene.add(mesh);
  let count=0;
  function beam(x,y,z,X,Y,Z,w,color,value,core=.52){
    if(count>=capacity||value<.009||w<=0)return;
    A.setXYZ(count,x,y,z);B.setXYZ(count,X,Y,Z);
    C.setXYZ(count,(color>>16)/255,((color>>8)&255)/255,(color&255)/255);
    D.setXYZ(count++,w,value,core);
  }
  function flush(){
    mesh.visible=count>0;geo.instanceCount=count;
    if(count)for(const a of [A,B,C,D]){
      a.clearUpdateRanges();a.addUpdateRange(0,count*3);a.needsUpdate=true;
    }
    count=0;
  }
  return {beam,flush,reset(){count=0;flush()}};
}

// The beacon projects a broken, life-size return above the transducer.
// The alternating scan and transparent body identify it as bait at a glance.
function echoBatch(T,scene){
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{scan:{value:0}},
    vertexShader:`
      uniform float scan;
      varying float h,incidence,power;
      void main(){
        vec4 P=instanceMatrix*vec4(position,1.);
        h=P.y; power=instanceColor.r;
        vec4 v=modelViewMatrix*P;
        incidence=abs(dot(normalize(normalMatrix*mat3(instanceMatrix)*normal),normalize(v.xyz)));
        float slice=sin(floor(h*.38)*2.2+floor(scan*10.)*1.3);
        v.x+=smoothstep(.976,1.,slice)*sin(scan*11.)*2.1;
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`
      uniform float scan;
      varying float h,incidence,power;
      void main(){
        float line=.5+.5*cos(h*2.45-scan*4.);
        float lcd=smoothstep(.3,.85,line);
        float readout=pow(.5+.5*cos(h*.101-6.*scan),8.);
        vec3 col=mix(vec3(.024,.78,.48),vec3(.35,1.,.84),readout);
        float bright=.045+.25*pow(1.-incidence,2.)+lcd*.12+readout*.2;
        gl_FragColor=vec4(col*bright*power,1.);
      }`
  });
  const ghosts=new T.InstancedMesh(new T.BoxGeometry(),material,96);
  ghosts.instanceMatrix.setUsage(T.DynamicDrawUsage);
  ghosts.count=0;ghosts.renderOrder=4;ghosts.frustumCulled=false;scene.add(ghosts);
  const pivot=new T.Object3D(),part=new T.Object3D(),m=new T.Matrix4(),color=new T.Color();
  function person(x,y,z,t,alpha){
    const gait=sin(t*6.3),bob=abs(gait)*1.3;
    pivot.position.set(x,y,z);pivot.rotation.y=t*.47+.52;pivot.updateMatrix();
    function piece(dx,dy,dz,w,h,d,rz=0,rx=0,shine=1){
      if(ghosts.count>=96)return;
      part.position.set(dx,dy,dz);part.scale.set(w,h,d);part.rotation.set(rx,0,rz);part.updateMatrix();
      ghosts.setMatrixAt(ghosts.count,m.multiplyMatrices(pivot.matrix,part.matrix));
      ghosts.setColorAt(ghosts.count++,color.setScalar(alpha*shine));
    }
    for(const side of [-1,1]){
      const step=side*gait;
      piece(step*3.2,18+bob,side*4.8,8,15,7,.49*step);
      piece(step*5.4-2,7+bob,side*4.8,7,13,7,.29-.22*step);
      piece(step*5.4,2.6+bob,side*4.8,12,6,7);
      piece(4,35+bob,side*10.7,8,14,7,.31);
      piece(11+(side>0?0:6),33+bob,side*7.5,16,6,6,.43);
    }
    piece(-8,35+bob,0,10,20,15,-.15);
    piece(1,33+bob,0,13,23,17,-.12);
    piece(3,51+bob,0,13,14,14);
    piece(3,56+bob,0,16,7,16);
    piece(10,51+bob,0,2,3,14,0,0,2.35);
    piece(20,38+bob,1,31,7,6,-.06);
    piece(38,38+bob,1,16,3,3);
    piece(23,33+bob,1,5,10,5,.2);
  }
  function flush(t){
    ghosts.visible=ghosts.count>0;
    if(!ghosts.visible)return;
    material.uniforms.scan.value=t;
    ghosts.instanceMatrix.needsUpdate=ghosts.instanceColor.needsUpdate=true;
  }
  return {person,flush,clear(){ghosts.count=0;ghosts.visible=false}};
}

window.createSkillFields=function(T,scene,port){
  const lines=filamentBatch(T,scene),echo=echoBatch(T,scene);
  const events=[],pads=[],domes=[];
  const lifetimes={mender:.72,sapper:.72,jammer:.72,frenzy:.72,pounce:.39,pulse:1.18,heal:1.06,revive:1.36,repulse:.85,zap:.39,chain:.72,interrupt:.39,turret:.55};
  // Keep the number of scene lights constant for the lifetime of the renderer.
  // Prefer the strongest local source, rather than adding lights per enemy.
  const lamp=new T.PointLight(0x85eaff,0,242,1.63);
  scene.add(lamp);
  let gain=1,np=0,nd=0,t=0,ground,anim,lite,now,player,brightness=0;
  function reset(){
    events.length=0;echo.clear();lines.reset();lamp.intensity=0;
    for(const p of pads)p.clear();
    for(const p of domes)p.clear();
  }
  function event(e){
    const limit=lifetimes[e.type];
    if(!limit)return;
    if(events.length>=44)events.shift();
    events.push({e,limit,born:null});
  }
  function beam(x,y,z,X,Y,Z,width,tint,value,core){
    lines.beam(x,y,z,X,Y,Z,width,tint,value*gain,core);
  }
  function bloom(x,y,z,r,c,intensity){
    port.glow.point(x,y,z,r,c,intensity*gain);
  }
  function source(x,y,z,c,power){
    power*=gain;
    const rank=power/(1+((player.x-x)**2+(player.y-z)**2)/47000);
    if(rank<=brightness)return;
    lamp.position.set(x,y,z);lamp.color.setHex(c);
    lamp.intensity=power*(anim?1:.46);brightness=rank;
  }
  function surface(f,mode,color,age,life,front){
    const dome=mode===1;
    const pool=dome?domes:pads,i=dome?nd++:np++;
    const item=pool[i]||(pool[i]=makeSurface(T,scene,dome));
    return item.place(f,mode,color,t,age,life,front,ground,anim,gain);
  }
  function flare(x,y,z,w,c,k){
    bloom(x,y,z,w*3,c,k*.54);
    bloom(x,y,z,w*.75,0xf1ffff,k*.83);
    beam(x-w*.78,y,z,x+w*.78,y,z,.68,c,k*.48,.32);
  }
  // A bolt crosses the world at a finite speed, including its forks. Keep
  // coarse displacements stable between arc refreshes to avoid TV static.
  function discharge(x,y,z,X,Y,Z,seed,w,k){
    if(k<=.01)return;
    const dx=X-x,dy=Y-y,dz=Z-z,R=sqrt(dx*dx+dy*dy+dz*dz);
    const count=min(lite?23:37,max(6,Math.ceil(R/6)));
    const flat=Math.hypot(dx,dz)||1,ux=dz/flat,uz=-dx/flat;
    const step=anim?Math.floor(now*21):0;
    const a=random(seed+7)*tau,b=random(seed+8)*tau;
    let u=x,v=y,q=z;
    for(let i=1;i<=count;i++){
      const r=i/count,off=min(22,R*.093)*sin(PI*r);
      const grit=seed+step*617+i*43;
      const drift=(sin(r*11+a)*.52+sin(r*26+b)*.37+random(grit)-.5)*off;
      const high=(cos(r*15+b)*.56+random(grit+2)-.15)*off;
      const ex=x+dx*r+ux*drift,ey=y+dy*r+high,ez=z+dz*r+uz*drift;
      beam(u,v,q,ex,ey,ez,w*(.8+.37*random(grit+6)),0x67bcff,k,.81);
      if(i%3===0)bloom(ex,ey,ez,22*w,0x395dff,k*.44);
      if(i<count-1&&i%5===2&&R>44){
        const sign=random(grit+3)<.5?-1:1;
        const len=min(28,R*.19)*sign;
        const bx=ex+dx*.078+ux*len*.41,by=ey+dy*.083+len*.23,bz=ez+dz*.078+uz*len*.41;
        beam(ex,ey,ez,bx,by,bz,w*.58,volt,k*.81,.26);
        beam(bx,by,bz,bx+dx*.048+ux*len*.6,by-len*.62,bz+dz*.048+uz*len*.6,w*.47,0x7bceff,k*.41,.17);
      }
      u=ex;v=ey;q=ez;
    }
  }
  function sparks(x,y,z,age,seed,c,size,k){
    if(!anim||age<0||k<=.01)return;
    const count=lite?7:15;
    for(let i=0;i<count;i++){
      const a=tau*random(seed+i*17),speed=size*(.46+random(seed+i*31)),d=age*speed;
      const h=age*(size*(random(seed+i*3)+.2)-242*age);
      const X=x+cos(a)*d,Y=y+h,Z=z+sin(a)*d;
      const opacity=k*(1-random(seed+i*4)*age*1.27);
      beam(X,Y,Z,X-speed*cos(a)*.023,Y-(h+.1)*.12,Z-speed*sin(a)*.023,.78,c,opacity);
    }
  }
  function zap(e,age,chain,s){
    const k=exp(-age*(chain?4.9:8.1))*(anim?1+.18*cos(age*49):.76);
    const trap=!chain&&s.gadgets?.find(f=>f.type==='arc'&&f.by===e.by);
    const top=trap&&anim?29+14*smooth((8-trap.ttl)/.26)*smooth(trap.ttl/.28):43;
    let x=e.x,z=e.y,y=ground(x,z)+(chain?32:top);
    if(chain){
      discharge(x+59,y+410,z-27,x,y,z,e.id,3.05,k*1.71);
      flare(x,y,z,91,volt,k*1.52);
      sparks(x,y,z,age,e.id,ice,196,k*2);
    }
    source(x,y+20,z,0x71baff,(chain?9600:5700)*k);
    for(let i=0;i<e.links.length;i++){
      const q=e.links[i],X=q.x,Z=q.y,Y=ground(X,Z)+28;
      const elapsed=age-(chain&&anim?i*.025:0);
      if(elapsed<0)break;
      const sign=X>=x?1:-1;
      const seed=e.id+i*167;
      discharge(chain?x:x+sign*17,y,z,X,Y,Z,seed,chain?2.15:1.64,k*1.84);
      flare(X,Y,Z,34,0x558dff,k*1.85);
      sparks(X,Y,Z,elapsed,seed+80,0xa9f7ff,99,k*1.8);
      if(chain){x=X;y=Y;z=Z}
    }
  }
  function shield(f,s){
    const age=4-f.ttl,x=f.x,z=f.y,h=ground(x,z);
    const front=ease(age*2),life=f.ttl/4,k=anim?sat(f.ttl*2.8):1;
    surface(f,0,ice,age,life,front);
    const contact=surface(f,1,ice,age,k,front);
    let best=38;
    for(const q of s.zombies){
      const dx=q.x-x,dz=q.y-z;
      if(abs(dx)>f.r+38||abs(dz)>f.r+38)continue;
      const d=Math.hypot(dx,dz),error=abs(d-f.r);
      if(error>=best)continue;
      best=error;contact.set(dx/d,dz/d,1-error/38);
    }
    if(contact.z>.09){
      const X=x+contact.x*f.r,Z=z+contact.y*f.r;
      bloom(X,ground(X,Z)+21,Z,91,ice,.75*contact.z*k);
    }
    const startup=anim?exp(-age*4.9):0;
    source(x,h+74,z,ice,(1180+startup*3400)*k);
    const count=lite?22:46;
    for(let i=0;i<count;i++){
      const a=tau*random(i+f.id),v=(random(i+43)+t*.29)%1;
      const level=sat(v*.92)*ease(age*3);
      const r=f.r*sqrt(1-level*level);
      const X=x+cos(a)*r,Z=z+sin(a)*r;
      const H=ground(X,Z)+3+level*108;
      const power=(1-v)*k*(.51+startup);
      beam(X,H,Z,X-cos(a)*level*6,H+3+level*4,Z-sin(a)*level*6,.85,ice,power);
    }
    for(let j=0;j<6;j++){
      const a=tau*(j/6+.014),X=x+cos(a)*f.r,Z=z+sin(a)*f.r;
      const Y=ground(X,Z);
      flare(X,Y+6,Z,21,ice,(.39+startup+sin(t*5+j)*.14)*k);
      beam(X,Y+2,Z,X,Y+10+startup*21,Z,2.1,ice,k*.52);
    }
  }
  function gadget(f){
    const x=f.x,z=f.y,h=ground(x,z);
    const arc=f.type==='arc',decoy=f.type==='decoy';
    const duration=arc?8:6,age=duration-f.ttl,k=sat(f.ttl*3);
    const color=arc?volt:decoy?mint:amber;
    surface(f,arc?3:decoy?2:4,color,age,f.ttl/duration,ease(age*2.2));
    const online=anim?(arc?smooth(age/.26)*smooth(f.ttl/.28):smooth(age/.31)*smooth(f.ttl/.22)):1;
    if(arc){
      const top=h+29+14*online;
      discharge(x-17,top,z,x+17,top,z,f.id,1.27,k*(.79+.23*sin(t*28)));
      for(const sign of [-1,1])flare(x+17*sign,top,z,22,0x598dff,k*.76);
      for(let i=0;i<3;i++){
        const angle=tau*i/3+t*.48;
        const dx=cos(angle)*f.r,dz=sin(angle)*f.r;
        const X=x+dx,Z=z+dz;
        const rate=(t*1.32+i*.36)%1;
        const strength=k*(1-rate)*.69*online;
        discharge(x+(dx>0?17:-17),top,z,X,ground(X,Z)+4,Z,f.id+i*237,1.02,strength);
        bloom(X,ground(X,Z)+4,Z,44,volt,strength);
      }
      source(x,h+52,z,volt,1150*k);
    }else if(decoy){
      const level=k*online,H0=h+30+18*online;
      flare(x,H0,z,33,mint,.64*k);
      const H=H0+11+sin(t*4)*2;
      echo.person(x,H,z,t,level);
      for(let i=0;i<8;i++){
        const a=t*1.67+i*tau/8;
        beam(x,H0,z,x+13*cos(a),H+4,z+13*sin(a),1.28,mint,.21*level,.18);
      }
      const scan=t*.39*tau-PI;
      for(let i=0;i<19;i++){
        const a=scan-i*.013,r=(.93-i*.021)*f.r;
        const X=x+cos(a)*r,Z=z+sin(a)*r;
        bloom(X,ground(X,Z)+5,Z,34,mint,.47*level*(1-i/19));
      }
      source(x,h+57,z,mint,1290*k);
    }else{
      const charge=anim?(age%2)/2:.4;
      flare(x,h+30,z,23+charge*26,amber,k*(.36+charge*charge));
      for(let i=0;i<6;i++){
        const a=tau*(i/6+.069),dx=cos(a),dz=sin(a);
        const r=112-86*charge;
        if(f.ttl>1)beam(x+dx*r,h+4,z+dz*r,x+dx*(r+13),h+6,z+dz*(r+13),1.3,amber,k*charge*.78);
      }
    }
  }
  function wave(e,age,medical){
    const x=e.x,z=e.y,h=ground(x,z),r=medical?175:e.r;
    const k=sat((1-age/(medical?1.14:.82))*1.6);
    const f=anim?1-(1-sat(age/(medical?.76:.57)))**2:1;
    const color=medical?mint:amber;
    surface({x,y:z,r,id:e.id},medical?5:6,color,age,k,f);
    const start=exp(-age*5.7);
    source(x,h+58,z,color,(medical?4900:6400)*(start+.19*k));
    flare(x,h+30,z,medical?115:95,color,anim?start:.12);
    if(!anim)return;
    const n=lite?38:81;
    for(let i=0;i<n;i++){
      const seed=e.id*271+i*37;
      const a=(i+random(seed))*(tau/n),u=cos(a),v=sin(a);
      const radius=r*f*(.68+.33*random(seed+32));
      const X=x+radius*u,Z=z+radius*v,Y=ground(X,Z);
      const phase=age*(.6+random(seed+14));
      if(medical){
        const H=Y+4+phase*(27+random(seed+16)*86);
        const fade=k*(1-sat(phase))*sat(age*7.7);
        if(i%7===0){
          const w=2.45+random(seed+13)*2;
          beam(X-w,H,Z,X+w,H,Z,1.34,mint,fade*1.6);
          beam(X,H-w*1.3,Z,X,H+w*1.3,Z,1.34,mint,fade*1.6);
        }else{
          beam(X,H,Z,X,H+2+random(seed+4)*9,Z,.88,mint,fade);
        }
        if(i%2===0)bloom(X,Y+9,Z,36,mint,.36*fade);
      }else{
        const lift=phase*(96+random(seed+7)*141-302*phase);
        if(i%2===0){
          const size=(19+40*random(seed+7))*(.42+f);
          port.smoke.point(X,Y+8+phase*30,Z,size,0x7b674d,.55*k*(1-random(seed+2)*.39));
        }
        if(lift>0){
          const l=(1-f)*22+1;
          beam(X,Y+lift,Z,X-u*l,Y+lift+(phase-.3)*11,Z-v*l,1.34,amber,k*1.29);
        }
      }
    }
  }
  function restore(e,age,s){
    const p=s.players.find(q=>q.id===e.target)||e,revive=e.type==='revive';
    const x=p.x,z=p.y,y=ground(x,z);
    const u=sat(age/(revive?1.34:1.05)),k=(1-u*u)*sat(.18+u*9);
    const h=revive?115:84;
    bloom(x,y+34,z,79,mint,.51*k);
    bloom(x,y+4,z,117,0x21ffa4,k*.47);
    if(!anim)return;
    for(let i=0;i<(lite?14:24);i++){
      const a=i*2.4+t*1.94,d=(i/23+u*.84)%1;
      const r=(16+random(i*47)*14)*(1-d*.4);
      const X=x+cos(a)*r,Z=z+sin(a)*r,Y=y+h*d;
      const power=k*(1-d)*(.4+random(i+83));
      beam(X,Y,Z,X,Y+6+r*.55,Z,i%4?1.1:2.2,mint,power);
      if(i%5===0)bloom(X,Y+8,Z,23,mint,power);
    }
    for(let j=0;j<2;j++){
      const radius=revive?39:30;
      for(let i=0;i<18;i++){
        const a=t*4+j*PI-i*.084,A=a+.084;
        const H=y+4+u*h*(1-i*.018),r=radius*(1-u*.48);
        beam(x+cos(a)*r,H,z+sin(a)*r,x+cos(A)*r,H+u*1.6,z+sin(A)*r,1.11,mint,k*(1-i/18)*.83);
      }
    }
  }
  function incoming(h){
    const x=h.x,z=h.y,y=ground(x,z),progress=sat(1-h.ttl/h.duration);
    const c=!h.type?0x37dfff:h.type==='acid'?0xb1fe2d:0xff3727;
    surface(h,7,c,h.duration-h.ttl,1,progress);
    bloom(x,y+9,z,1.1*h.r,c,.1+progress**4*.39);
    // Ground clamps survive small-camera views where the projectile starts
    // off screen. No simulated attack is added by this visual warning.
    for(let i=0;i<4;i++){
      const a=tau*i/4,X=x+cos(a)*h.r,Z=z+sin(a)*h.r,H=ground(X,Z)+2;
      beam(X,H,Z,X,H+6+16*progress,Z,1.24,c,.88,.21);
    }
    if(h.type||!anim)return;
    const X=x-177*(1-progress),Y=y+440*(1-progress*progress);
    beam(X,Y,z,X-32,Y+70,z,2.88,c,1.45);
    flare(X,Y,z,47,c,1.04);
  }
  // Draw power collecting at the interruptible enemy. The HUD still marks
  // the actual target, which can be a different point from the source.
  function charge(z){
    const spec=Abilities.variants[z.variant];
    if(!spec)return;
    const k=sat(1-z.wind/spec.duration),c=parseInt(spec.color.slice(1),16);
    const x=z.x,Z=z.y,h=ground(x,Z)+(z.type==='tank'?54:34);
    bloom(x,h,Z,z.r*(1.9+k*2.9),c,.27+k*.48);
    if(!anim)return;
    for(let i=0;i<(lite?5:10);i++){
      const v=(i*.29+2.1*t)%1;
      const a=i*2.39+t*2.6,r=(1-v)*(z.r+28);
      const X=x+r*cos(a),Y=h+sin(i*9)*r*.69,W=Z+r*sin(a);
      beam(X,Y,W,X+(x-X)*.22,Y+(h-Y)*.22,W+(Z-W)*.22,1.32,c,(.35+.66*k)*sin(PI*v));
    }
  }
  function surge(e,age){
    const pounce=e.type==='pounce',c=pounce?0xff503e:e.type==='jammer'?0xba5bff:
      e.type==='frenzy'?0xdf73ff:e.type==='mender'?0x59ff84:0xccfa3e;
    const x=e.x,z=e.y;
    if(pounce){
      if(!anim)return;
      const t=sat(age/.29);
      for(let i=0;i<6;i++){
        const d=max(0,t-.18-i*.016),h=6+3*i,off=3*(i-2);
        const X=x+(e.x2-x)*d,Z=z+(e.y2-z)*d;
        const U=x+(e.x2-x)*t,V=z+(e.y2-z)*t;
        beam(X+off,ground(X,Z)+h,Z-off,U+off,ground(U,V)+h,V-off,1.68,c,1-t*.76,.24);
      }
      return;
    }
    const k=sat(1-age/.72);
    const r=e.r||90;
    const f=anim?ease(age/.63):1;
    surface({x,y:z,r,id:e.id},6,c,age,k*.76,f);
    if(anim)sparks(x,ground(x,z)+27,z,age,e.id,c,155,k);
  }
  // Share the exposure budget only between overlapping effects. A warning
  // keeps full contrast even under simultaneous shockwaves from four guards.
  function exposure(f,s){
    let crowd=0;
    for(const q of s.fields)if(q!==f&&q.type==='shield'){
      crowd+=(f.type==='shield'?1.12:.52)*sat(1-Math.hypot(q.x-f.x,q.y-f.y)/310)*sat(q.ttl*4);
    }
    for(const q of s.gadgets||[])if(q!==f&&q.by!==f.by){
      crowd+=.26*sat(1-Math.hypot(q.x-f.x,q.y-f.y)/290)*sat(q.ttl*3);
    }
    for(const other of events){
      const e=other.e;
      if(e===f||(e.type!=='pulse'&&e.type!=='repulse'))continue;
      const age=other.born===null?0:now-other.born;
      crowd+=1.06*sat(1-Math.hypot(e.x-f.x,e.y-f.y)/315)*sat((other.limit-age)*2);
    }
    // Reserve contrast for hostile windups and impact telegraphs.
    if(['shield','pulse','repulse','heal','revive','zap','chain','turret'].includes(f.type)){
      if(s.hazards.some(h=>Math.hypot(h.x-f.x,h.y-f.y)<210+(h.r||0))||
        s.zombies.some(z=>z.wind&&Math.hypot(z.x-f.x,z.y-f.y)<280))crowd+=.82;
      crowd*=1.48;
    }
    return 1/(1+crowd);
  }
  function update(s,id,time,floor,motion,low){
    player=s.players.find(p=>p.id===id);
    if(!player){reset();return}
    ground=floor;anim=motion;lite=low;now=time;t=anim?time:0;
    lamp.intensity=brightness=np=nd=0;
    echo.clear();
    const near=f=>abs(f.x-player.x)<1240&&abs(f.y-player.y)<920;
    for(const f of s.fields)if(f.type==='shield'&&near(f)){
      gain=.92*exposure(f,s);shield(f,s);
    }
    for(const f of s.gadgets||[])if(near(f)){
      gain=.92*exposure(f,s);gadget(f);
    }
    gain=1;
    for(const h of s.hazards)if(near(h))incoming(h);
    for(const h of s.strikes)if(near(h))incoming(h);
    for(const z of s.zombies)if(z.wind&&near(z))charge(z);
    for(let i=events.length-1;i>=0;i--){
      const item=events[i],{e,limit}=item;
      if(item.born===null)item.born=time;
      const age=time-item.born;
      if(age>=limit||age<0){events.splice(i,1);continue}
      if(!near(e))continue;
      gain=exposure(e,s);
      if(e.type==='zap'||e.type==='chain'||e.type==='heal'||e.type==='revive')gain=sqrt(gain);
      switch(e.type){
        case 'mender':case 'sapper':case 'frenzy':case 'jammer':case 'pounce':surge(e,age);break;
        case 'pulse':case 'repulse':wave(e,age,e.type==='pulse');break;
        case 'heal':case 'revive':restore(e,age,s);break;
        case 'zap':case 'chain':zap(e,age,e.type==='chain',s);break;
        case 'interrupt':case 'turret':
          sparks(e.x,ground(e.x,e.y)+31,e.y,age,e.id,e.type==='turret'?amber:ice,102,exp(-age*4)*1.23);
          break;
      }
    }
    for(let i=np;i<pads.length;i++)pads[i].mesh.visible=false;
    for(let i=nd;i<domes.length;i++)domes[i].mesh.visible=false;
    echo.flush(t);lines.flush();
  }
  return {event,update,reset};
};
})();
