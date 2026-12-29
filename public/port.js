// Dock 07. The concrete, painted markings, drains, puddles and lights are
// generated once. Moving machinery and actors share the same coordinate frame.
;(function(){
'use strict';
globalThis.buildPort=function(T,scene,low){
  const stage=new T.Group();
  scene.add(stage);
  let seed=89174;
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  const tau=Math.PI*2, V=T.Vector3;
  function texture(w,h,paint){
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
    paint(canvas.getContext('2d'),w,h);
    const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;
    tex.anisotropy=4;return tex;
  }
  // Periodic value noise used for oil stains, concrete aggregate and storm clouds.
  const hash=Float32Array.from({length:65536},rand);
  function noise(x,y){
    const i=Math.floor(x),j=Math.floor(y),k=(i+j*256)&65535;
    const u=x-i,v=y-j,a=u*u*(3-2*u),b=v*v*(3-2*v);
    return (hash[k]*(1-a)+hash[(k+1)&65535]*a)*(1-b)+
      (hash[(k+256)&65535]*(1-a)+hash[(k+257)&65535]*a)*b;
  }
  function pool(g,x,y,r,c){
    const grad=g.createRadialGradient(x,y,0,x,y,r);
    grad.addColorStop(0,c);grad.addColorStop(1,c.slice(0,7)+'00');
    g.fillStyle=grad;g.fillRect(x-r,y-r,r*2,r*2)
  }
  const sky=texture(1024,512,(g,w,h)=>{
    const img=g.createImageData(w,h),d=img.data;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=(y*w+x)*4,u=x/w,v=y/h;
      const clouds=noise(u*7,v*7)*.55+noise(u*16,v*21)*.25+noise(u*39,v*50)*.14+noise(u*105,v*126)*.06;
      const r=Math.hypot((u-.584)*1.85,v-.154),sun=Math.exp(-r*5),line=Math.exp(-Math.abs(v-.22)*5.7);
      const amount=(sun*.88+line*.55)*Math.min(1.25,Math.max(.15,2.1-2.9*clouds));
      d[i]=19+amount*270+sun*75;d[i+1]=39+amount*77+sun*90;d[i+2]=52+amount*31+sun*24;d[i+3]=255;
    }
    g.putImageData(img,0,0);
    pool(g,w*.584,h*.154,158,'#ff782fb3');pool(g,w*.584,h*.154,59,'#ffcb64d4');
    g.fillStyle='#fff0af';g.beginPath();g.arc(w*.584,h*.154,20,0,tau);g.fill();
  });
  const w=low?1536:2048,h=Math.round(w*.75);
  const rough=texture(w,h,()=>{});rough.colorSpace=T.NoColorSpace;
  const concrete=texture(w,h,(g,w,h)=>{
    const img=g.createImageData(w,h),d=img.data,rc=rough.image.getContext('2d'),surface=rc.createImageData(w,h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=(y*w+x)*4,u=x/w,v=y/h;
      const water=noise(u*16,27+v*21)*.57+noise(u*44,v*65)*.26+noise(u*165,v*200)*.12+rand()*.05;
      const wet=Math.min(1,Math.max(0,(water-.55)*60));
      const grit=(rand()-.5)*31+noise(u*420,v*315)*21+noise(u*120,v*90)*15+noise(u*15,v*10)*26;
      const n=26+grit-wet*10;
      d[i]=n*.83;d[i+1]=n*.99;d[i+2]=n*1.08;d[i+3]=255;
      const b=(1-wet)*(162+rand()*65)+wet*(31+rand()*18);
      surface.data[i]=b;surface.data[i+1]=b;surface.data[i+2]=b;surface.data[i+3]=255;
    }
    g.putImageData(img,0,0);rc.putImageData(surface,0,0);
    g.scale(w/1840,h/1380);g.translate(320,265);
    function line(x,y,x2,y2,c,width=1){g.strokeStyle=c;g.lineWidth=width;g.beginPath();g.moveTo(x,y);g.lineTo(x2,y2);g.stroke()}
    const yellow='#e8ac4b',cream='#e7e1ca';
    // Large paving slabs, expansion joints and erosion cracks.
    for(let x=-240;x<1600;x+=240)for(let z=-170;z<1250;z+=170){
      g.strokeStyle='#1017196b';g.lineWidth=2;g.strokeRect(x,z,240,170);
      g.strokeStyle='#a8c7d035';g.lineWidth=.9;g.strokeRect(x+2,z+2,236,166);
      if(rand()<.5){g.fillStyle=rand()<.5?'#141b1f10':'#c1e3e608';g.fillRect(x,z,240,170)}
      for(let i=0;i<4;i++){const u=x+6+228*(i%2),v=z+6+158*Math.floor(i/2);g.fillStyle='#141c21';g.fillRect(u,v,2,2)}
    }
    for(let i=0;i<145;i++){
      let x=rand()*1370-80,y=rand()*1010-80,a=rand()*tau;
      for(let n=0;n<12;n++){const u=x+Math.cos(a)*rand()*9,v=y+Math.sin(a)*rand()*9;
        line(x,y,u,v,'#11191aa0',.3+rand()*1.5);x=u;y=v;a+=rand()*1.6-.8}
    }
    g.globalAlpha=.7;
    for(const x of [146,1054]){
      line(x,-70,x,914,yellow,4);line(x+8,-70,x+8,914,yellow,1);
      for(let z=6;z<855;z+=42)line(x+16,z,x+16,z+21,cream,3);
      for(let z=24;z<885;z+=184){
        g.fillStyle='#182528';g.fillRect(x-42,z,22,110);
        for(let i=0;i<21;i++)line(x-40,z+4+i*5,x-22,z+4+i*5,'#617077',2);
      }
    }
    for(const z of [110,740]){
      line(-80,z,1280,z,cream,2);
      for(let i=0;i<10;i++)line(40+i*126,z+10,89+i*126,z+10,cream,5)
    }
    function stripes(x,y,n){g.fillStyle='#15191d';g.fillRect(x-9,y,n*21+10,19);
      for(let i=0;i<n;i++)line(x+i*21,y+16,x+i*21+12,y+3,yellow,10)}
    stripes(475,20,12);stripes(475,812,12);
    for(const x of [210,890])for(const z of [155,610]){
      g.strokeStyle='#ccd7d78c';g.lineWidth=2;g.strokeRect(x,z,98,81);
      stripes(x+5,z+32,4);
    }
    // Faded landing circle, aircraft alignment guides, sector number.
    g.globalAlpha=.57;
    const ring=(x,y,r,c,l)=>{g.strokeStyle=c;g.lineWidth=l;g.beginPath();g.arc(x,y,r,0,tau);g.stroke()};
    ring(600,425,187,cream,4);g.setLineDash([43,14]);ring(600,425,194,cream,2);g.setLineDash([]);
    ring(600,425,135,yellow,6);
    for(let j=0;j<4;j++){g.save();g.translate(600,425);g.rotate(j*tau/4);line(139,0,207,0,cream,3);
      line(190,-27,190,27,cream,3);g.restore()}
    g.font='1000 140px Helvetica, sans-serif';g.textAlign='center';g.fillStyle=cream;g.fillText('H',600,470);
    for(const [x,y] of [[319,414],[869,483]]){
      g.save();g.translate(x,y);g.rotate(-Math.PI/2);g.font='900 53px Arial';g.fillStyle='#d7d9ce';g.fillText('07',0,0);
      g.font='900 15px Arial';g.fillText('D O C K',0,21);g.restore()
    }
    g.globalAlpha=1;
    // Tire marks, grit, soot and edge lighting baked into the deck.
    for(let j=0;j<7;j++){
      const x=rand()*1070,a=(rand()-.5)*1.7;
      g.save();g.translate(x,-140);g.rotate(a);
      for(const dx of [-17,17]){
        line(dx,0,dx,1300,'#11191c2b',11);
        for(let z=0;z<1280;z+=5)line(dx-5,z,dx+5,z+2,'#24232725',2)
      }
      g.restore();
    }
    for(let n=0;n<35000;n++){
      g.fillStyle=n%3?'#202b3070':'#8c989e66';g.fillRect(rand()*1260-30,rand()*940-45,rand()*3+.4,rand()*2+.3)
    }
    for(const x of [-20,1220])for(const z of [45,420,790])pool(g,x,z,230,'#05090fce');
    for(const z of [0,860])for(const x of [20,360,620,880,1160])pool(g,x,z,115,'#00000075');
    for(const [x,z] of [[100,24],[1140,350],[270,818],[980,15],[40,670]]){
      pool(g,x,z,124,'#f9551255');pool(g,x,z,53,'#ffa13f99')
    }
    for(const [x,z] of [[750,15],[80,300],[1115,645],[470,838]])pool(g,x,z,190,'#47b7f748');
  });
  const floor=new T.Mesh(new T.PlaneGeometry(1840,1380),new T.MeshStandardMaterial({
    map:concrete,roughnessMap:rough,roughness:1,metalness:.18,bumpMap:concrete,bumpScale:.48
  }));
  floor.rotation.x=-Math.PI/2;floor.position.set(600,0,425);floor.receiveShadow=true;stage.add(floor);
  // Batch static industrial architecture by material into a few instanced draws.
  const batches=new Map(),dummy=new T.Object3D();
  const boxGeo=new T.BoxGeometry(),tubGeo=new T.CylinderGeometry(1,1,1,10);
  const solid=new T.MeshStandardMaterial({roughness:.72,metalness:.24,flatShading:true});
  const lit=new T.MeshBasicMaterial({toneMapped:false});
  function block(x,y,z,w,h,d,c,ry=0,rz=0,rx=0,light=false,cylinder=false){
    const key=(light?'light':'wall')+(cylinder?'pipe':'box');
    if(!batches.has(key))batches.set(key,{list:[],geo:cylinder?tubGeo:boxGeo,mat:light?lit:solid});
    dummy.position.set(x,y,z);dummy.rotation.set(rx,ry,rz);dummy.scale.set(w,h,d);dummy.updateMatrix();
    batches.get(key).list.push([dummy.matrix.clone(),new T.Color(c)]);
  }
  function pole(a,b,r,c){
    const start=new V(...a),end=new V(...b);
    dummy.position.lerpVectors(start,end,.5);dummy.scale.set(r,start.distanceTo(end),r);
    dummy.quaternion.setFromUnitVectors(new V(0,1,0),end.sub(start).normalize());dummy.updateMatrix();
    batches.get('wallbox').list.push([dummy.matrix.clone(),new T.Color(c)]);
  }
  const steel=0x384854,black=0x151e25,hazard=0xfbb448,offwhite=0xb0b7ad;
  const sparks=[],lamps=[];
  function lamp(x,y,z,color,r){
    lamps.push({x,y,z,color,r});
    block(x,y,z,5,3,4,color,0,0,0,true)
  }
  // Low crash barriers, rails and warning lamps mark the actual map limit.
  for(let side=0;side<4;side++){
    const long=side%2===0,n=long?24:17;
    const base=side===0?-7:side===1?1207:side===2?857:-7;
    for(let i=0;i<n;i++){
      const x=long?i*50+25:base,z=long?base:i*50+25;
      block(x,4,z,long?49:14,8,long?14:49,steel);
      block(x,10,z,long?48:9,5,long?9:48,i%2?0x78868a:0x48555b);
      for(let j=-1;j<2;j++)block(x+(long?j*14:0),13,z+(long?0:j*14),8,1,8,j?black:hazard,.24);
      if(i%3===0)lamp(x,15,z,i%2?0xff6038:0xffbe53,23)
    }
  }
  function container(x,y,z,c,rot=0){
    const place=(a,b,d,w,h,l,col)=>block(x+Math.cos(rot)*a+Math.sin(rot)*d,y+b,z-Math.sin(rot)*a+Math.cos(rot)*d,w,h,l,col,rot);
    place(0,37,0,172,74,74,c);
    const deep=new T.Color(c).multiplyScalar(.61);
    for(let s of [-1,1]){
      for(let j=-75;j<=75;j+=9)place(j,37,s*37,3,69,2,deep);
      for(let j=-24;j<=24;j+=16)place(s*87,37,j,2,68,2,offwhite);
      place(s*86,38,0,2,70,3,black);
      for(let j of [4,70])place(0,j,s*37,174,4,4,deep);
    }
    for(let i=-78;i<=78;i+=10)place(i,74,0,3,2,70,deep);
    place(-59,51,39,25,13,1,offwhite);place(54,17,39,34,5,1,hazard)
  }
  const paints=[0x994536,0x29495b,0x9f5935,0x52706d,0xb7aea0];
  for(let i=0;i<8;i++){
    const x=i*179-32;
    for(let j=0;j<1+Math.floor(rand()*3);j++)container(x,j*76,-126,paints[(i+j)%5]);
    if(i%3)container(x,0,1034,paints[(i+2)%5]);
  }
  for(const x of [-140,1340])for(let i=0;i<6;i++){
    container(x,0,i*179-14,paints[(i+1)%5],Math.PI/2);
    if(i%2)container(x,76,i*179-14,paints[i%5],Math.PI/2)
  }
  function drum(x,z){
    block(x,15,z,10,30,10,0xa5492b,0,0,0,false,true);
    for(const y of [2,10,20,29])block(x,y,z,10.6,2,10.6,y===20?hazard:black,0,0,0,false,true)
  }
  for(const x of [-68,1270])for(const z of [140,268,590,730]){
    drum(x,z);drum(x+16,z+24);drum(x-6,z+28)
  }
  for(const z of [-42,915])for(const x of [121,302,691,1080]){
    block(x,17,z,42,34,42,0x584438);
    for(const u of [-16,16])block(x+u,18,z,4,36,44,black);
    drum(x+40,z+6)
  }
  // Steel gantry cranes and layered skyline behind the quay.
  for(const [x,z,h,dir] of [[160,-470,460,1],[1120,-590,600,-1],[1790,-770,440,-1]]){
    const c=0x894335;
    for(const s of [-1,1]){
      pole([x+s*72,0,z],[x+s*21,h,z],22,c);
      pole([x+s*72,0,z-100],[x+s*21,h,z-100],22,c);
      for(let i=0;i<5;i++)pole([x-s*51,h*i/5,z],[x+s*50,h*(i+1)/5,z],6,steel)
    }
    block(x+dir*100,h-85,z,530,18,64,c);block(x-dir*128,h-45,z,62,50,74,steel);
    for(const s of [-1,1])pole([x,h,z+s*24],[x+dir*342,h-80,z+s*24],4,black);
    for(let i=0;i<3;i++)block(x+dir*240+i*13,h-196,z,2,212,2,black);
    block(x+dir*253,h-303,z,51,16,20,hazard);lamp(x,h+2,z,0xff2633,34);
  }
  for(let i=0;i<54;i++){
    const x=-1550+rand()*4140,z=-1040-rand()*1200,h=(95+rand()*382)*(x>378&&x<1050?.72:1);
    const span=88+rand()*112;
    block(x,h/2-460,z,span,h+920,150,steel);
    block(x-9,h+10,z,span*.7,20,95,black);
    for(let j=0;j<12;j++){
      const y=h-(1+Math.floor(hash[76+i*37+j]*(h/24)))*21;
      const u=x+((j%4)-1.5)*span*.215;
      block(u,y,z+76,span*.135,7,3,j%4?0xffc675:0x87caff,0,0,0,true)
    }
    if(i%6===0){block(x,h+60,z,6,122,6,steel);lamp(x,h+122,z,0xff4b19,22)}
  }
  for(const [x,z] of [[-58,64],[358,-68],[930,-63],[1250,400],[-52,660],[1230,755]]){
    block(x,105,z,5,210,5,steel);block(x,207,z,59,17,10,black);
    for(let i=-2;i<=2;i++){
      block(x+10*i,208,z+6,8,12,3,0xffe5ba,0,0,0,true)
    }
    lamp(x,209,z+9,0xffe2a3,89);
  }
  // Debris lies nearly flat to keep the walkable deck legible.
  for(let i=0;i<800;i++){
    const x=rand()*1360-80,z=rand()*990-70;
    const edge=x<45||x>1155||z<40||z>815;
    const size=(edge?9:3)*rand()+1;
    block(x,size*.14,z,size,size*.38,size*(.3+rand()),rand()<.1?0x96613b:rand()<.5?0x384043:0x191f22,rand()*tau,.2)
  }
  for(const [x,z] of [[100,-22],[1224,350],[270,880],[980,-32],[-24,670]]){
    sparks.push({x,z});drum(x,z);drum(x-21,z-6);lamp(x,31,z,0xff7a1f,105)
  }
  for(const {list,geo,mat} of batches.values()){
    const mesh=new T.InstancedMesh(geo,mat,list.length);
    list.forEach(([m,c],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,c)});
    mesh.castShadow=mat===solid;mesh.receiveShadow=mat===solid;
    stage.add(mesh)
  }
  // A common soft sprite atlas for warning beacons, smoke and muzzle light.
  const halo=texture(128,128,g=>{
    const grad=g.createRadialGradient(64,64,0,64,64,64);
    for(const [p,a] of [[0,1],[.1,.78],[.3,.32],[.6,.08],[1,0]])grad.addColorStop(p,'rgba(255,255,255,'+a+')');
    g.fillStyle=grad;g.fillRect(0,0,128,128)
  });
  function lights(count,transparent=true){
    const geo=new T.BufferGeometry(),pos=new Float32Array(count*3),col=new Float32Array(count*3),size=new Float32Array(count);
    geo.setAttribute('position',new T.BufferAttribute(pos,3));
    geo.setAttribute('tint',new T.BufferAttribute(col,3));
    geo.setAttribute('radius',new T.BufferAttribute(size,1));
    const m=new T.ShaderMaterial({
      uniforms:{blob:{value:halo},pixels:{value:1}},transparent:true,depthWrite:false,
      blending:transparent?T.AdditiveBlending:T.NormalBlending,
      vertexShader:'attribute vec3 tint;attribute float radius;varying vec3 c;uniform float pixels;void main(){c=tint;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(radius*pixels*projectionMatrix[1][1]/gl_Position.w,1.,480.);}',
      fragmentShader:'uniform sampler2D blob; varying vec3 c;void main(){gl_FragColor=vec4(c,texture2D(blob,gl_PointCoord).a);}'
    });
    const o=new T.Points(geo,m);o.frustumCulled=false;o.renderOrder=transparent?5:2;scene.add(o);
    let k=0;
    return {
      point(x,y,z,r,hex,intensity=1){
        if(k>=count)return;
        pos[k*3]=x;pos[k*3+1]=y;pos[k*3+2]=z;
        col[k*3]=(hex>>16)*intensity/255;col[k*3+1]=((hex>>8)&255)*intensity/255;col[k*3+2]=(hex&255)*intensity/255;
        size[k++]=r;
      },
      flush(pixels){
        geo.setDrawRange(0,k);m.uniforms.pixels.value=pixels/2;
        for(const attribute of Object.values(geo.attributes))attribute.needsUpdate=true;
        k=0;
      }
    };
  }
  const glow=lights(1850),smoke=lights(156,false);
  // Keep the cinematic stage independent from the playable map. Legacy
  // servers still send coordinates relative to the smaller stage.
  let district;
  function loadMap(){
    if(!district&&window.Terrain&&window.buildDistrict)
      district=buildDistrict(T,scene,low,{texture,noise,pool,glow,smoke});
  }
  if(window.requestIdleCallback)requestIdleCallback(loadMap,{timeout:2200});
  const rainCount=low?350:1050;
  const rainGeo=new T.BufferGeometry(),drops=new Float32Array(rainCount*6);
  rainGeo.setAttribute('position',new T.BufferAttribute(drops,3));
  const rain=new T.LineSegments(rainGeo,new T.LineBasicMaterial({transparent:true,color:0xd2eefb,opacity:.21,depthWrite:false}));
  rain.frustumCulled=false;scene.add(rain);
  const sun=new T.DirectionalLight(0xffc184,2.9);sun.position.set(1150,920,-95);
  sun.target.position.set(600,0,425);scene.add(sun.target,sun);
  sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-920,right:920,top:920,bottom:-920,near:20,far:2500});
  sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.65;sun.shadow.bias=-.0002;
  const fill=new T.HemisphereLight(0xb6e3ff,0x71645d,1.42);scene.add(fill);
  const rim=new T.DirectionalLight(0x87d6ff,1.5);rim.position.set(-400,240,250);scene.add(rim);
  const key=new T.DirectionalLight(0xffe3c4,2.6);key.position.set(195,170,170);scene.add(key);
  const sunset=new T.DirectionalLight(0xff823c,3);sunset.position.set(24,64,-198);scene.add(sunset);
  const search=new T.SpotLight(0xacf0ff,320000,960,.32,.76,1.68);
  scene.add(search,search.target);
  const ember=new T.PointLight(0xff802b,0,259,1.65);
  ember.visible=false;scene.add(ember);
  // Thin mist in the headlight beam. Its axis and footprint follow the real
  // spotlight, including when it sweeps off the apron onto a sloping road.
  const beam=new T.Mesh(new T.CylinderGeometry(7,77,1,low?14:28,1,true),new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{gain:{value:0}},
    vertexShader:`varying float along;varying vec3 norm;varying vec3 eye;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        along=uv.y;norm=normalMatrix*normal;eye=-p.xyz;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`uniform float gain;varying float along;varying vec3 norm;varying vec3 eye;
      void main(){
        float edge=abs(dot(normalize(norm),normalize(eye)));
        float light=gain*smoothstep(0.,.32,along)*(.095+.42*pow(along,5.))*edge;
        gl_FragColor=vec4(.63,.85,1.,light);
      }`
  }));
  const yAxis=new V(0,1,0),direction=new V();
  beam.visible=false;beam.renderOrder=3;scene.add(beam);
  const target=new T.Color();
  function palette(light,clock,day,dusk,night){
    light.color.setHex(day).lerp(target.setHex(dusk),clock.dusk).lerp(target.setHex(night),clock.night)
  }
  function animate(t,preview,wave,motion,s,cx,cz,camera){
    const time=motion?t*.001:0;
    const large=!!(!preview&&s&&window.Terrain&&s.w===Terrain.W);
    // Long sorties can run well past sunset. Keep the late-night palette
    // instead of indexing nonexistent wave colours or darkening indefinitely.
    wave=Math.min(5,Math.max(1,wave||1));
    const acid=large&&s.crisis?.type==='acid',blackout=large&&s.crisis?.type==='blackout';
    if(large)loadMap();
    stage.visible=!large;
    if(district)district.root.visible=!!large;
    const x=large?(cx??s.w/2):600,z=large?(cz??s.h/2):425;
    const level=large?Terrain.height(x,z):0;
    sun.target.position.set(x,level,z);
    sun.position.set(x+550,level+920,z-520);
    sky.repeat.x=Math.min(1,innerWidth/innerHeight*.5);
    sky.offset.x=.584*(1-sky.repeat.x);
    scene.background=sky;
    const night=preview?0:wave/5;
    fill.intensity=preview?1.58:large?1.63-night*.27:1.88;
    rim.intensity=preview?2:1.36;
    sun.intensity=preview?2.8:2.25-night*(large?1.18:.8);
    key.intensity=preview?2.46:.54;
    sunset.intensity=preview?3.65:wave===5?1.36:.5;
    fill.color.setHex(preview?0xb6e3ff:[0,0xffdec0,0xbde6ff,0xbde2ff,0x7ffae8,0x77adff][wave]);
    search.color.setHex(wave===4?0x8affc4:0xacf0ff);
    search.intensity=large?245000+53000*night:320000;
    search.position.set(x+340*Math.cos(time*.28),level+390,z+340*Math.sin(time*.28));
    search.target.position.set(x-50+440*Math.cos(time*.44),level,z+280*Math.sin(time*.51));
    search.visible=!preview;
    const daylight=large&&s.camp&&Stronghold.sky(s.camp,s.wave);
    beam.visible=false;
    ember.visible=!!daylight;
    if(daylight){
      const {day,dusk,night,eclipse}=daylight;
      palette(fill,daylight,0xffedd6,0xffb982,eclipse?.fill||0x8fbbff);
      palette(rim,daylight,0xbbdcff,0xff965c,eclipse?.rim||0x7fb6ff);
      palette(sunset,daylight,0xff823c,0xff823c,eclipse?.rim||0xff823c);
      palette(sun,daylight,0xffdb9c,0xff8a3f,0x95cfff);
      palette(key,daylight,0xffead6,0xffbc6b,0x6e9ddd);
      // The shadow length follows the setting sun. A colder fill remains at
      // night so the advancing horde is visible outside the torch beams.
      sun.position.set(x-620*day+845*dusk+444*night,level+940*day+320*dusk+620*night,z-540);
      sun.intensity=3.1*day+3.7*dusk+.89*night;
      fill.intensity=1.85*day+1.41*dusk+.83*night;
      rim.intensity=1.19*day+1.4*dusk+1.16*night;
      key.intensity=.63*day+.4*dusk+.29*night;
      sunset.intensity=.39*day+1.91*dusk+(eclipse?.ash?night*1.39:0);
      search.intensity*=night;
      search.color.setHex(0xb6ebff);
      ember.intensity=0;
      const core=s.camp.core;
      if(core?.hp){
        const {x:u,y:v}=core,a=Stronghold.spotlight(time),h=Terrain.height(u,v);
        const tx=u+296*Math.cos(a),tz=v+296*Math.sin(a);
        ember.position.set(u,h+48,v+38);
        ember.intensity=(1500+7800*night+3700*dusk)*(.95+.08*Math.sin(time*14)+.072*Math.sin(time*26));
        search.position.set(u,h+70,v);
        search.target.position.set(tx,Terrain.height(tx,tz),tz);
        search.intensity=201000*night;
        if(night>.01&&!blackout){
          beam.visible=true;
          beam.position.lerpVectors(search.position,search.target.position,.5);
          direction.subVectors(search.position,search.target.position);
          beam.scale.y=direction.length();
          beam.quaternion.setFromUnitVectors(yAxis,direction.normalize());
          beam.material.uniforms.gain.value=night
        }
      }
    }else{
      sun.color.setHex(0xffc184);rim.color.setHex(0x87d6ff);key.color.setHex(0xffe3c4);sunset.color.setHex(0xff823c)
    }
    if(blackout){
      for(const source of [sun,key,rim,sunset,fill])source.intensity*=.6;
      search.visible=false;
    }else if(acid){
      fill.color.setHex(0x95cc74);sun.intensity*=.77;key.intensity*=.79;
      search.color.setHex(0xb6f48e);
    }
    if(large)district.update(time,s,x,z,camera);
    if(!large)for(const p of lamps)glow.point(p.x,p.y,p.z,p.r,p.color,.87+Math.sin(p.x+time*3)*.13);
    if(!large)for(const {x,z} of sparks){
      for(let i=0;i<32;i++){
        const f=(time*(.45+hash[i]*.65)+hash[40+i])%1;
        const u=x+(hash[101+i]-.5)*28+Math.sin(i*3+time*4)*3+f*21;
        const v=z+(hash[207+i]-.5)*22;
        glow.point(u,28+f*(i<18?41:124),v,(i<18?36:6)*(1-f),i%3?0xff5612:0xffcb42,1.35);
      }
      for(let i=0;i<10;i++){
        const f=(time*.24+i/10)%1;
        smoke.point(x+f*f*98+Math.cos(4*f)*14,50+f*245,z+12*Math.sin(i+time),65+f*120,0x172129);
      }
    }
    if(preview){
      for(let i=0;i<63;i++){
        const age=(hash[i*9]+time*(.066+hash[i+76]*.081))%1;
        const x=(i<31?869:188)+age*age*190+hash[i+271]*81;
        smoke.point(x,69+age*419,-282,78+age*235,i%2?0x22262c:0x323439);
        if(i%5===0)glow.point(x,137+age*78,-265,177,0xff6b25,(1-age)*.44)
      }
      glow.point(652,167,-84,420,0xff8831,.48);
    }
    const ash=motion&&daylight?.eclipse?.ash&&daylight.night>.1&&!acid&&!blackout;
    if(ash&&!s.localRoom){
      for(let j=0;j<(low?37:94);j++){
        const k=(time*(.11+.09*hash[124+j])+hash[508+j])%1;
        const px=x+(hash[j+462]-.5)*1340+160*k,pz=z+(hash[342+j]-.5)*1040;
        const py=Terrain.height(px,pz)+8+203*k;
        glow.point(px+8*Math.sin(time*3+j),py,pz,3+hash[644+j]*6,
          j%3?0xff6224:0xffcd6c,1.72*daylight.night*Math.sin(k*Math.PI))
      }
    }
    rain.visible=motion&&!preview&&!ash&&(!daylight||acid||blackout||daylight.night>.1);
    if(rain.visible){
      rain.position.set(x-600,level,z-425);
      rain.material.opacity=acid?.55:blackout?.27:daylight?.16*daylight.night:.17;
      rain.material.color.setHex(acid?0xb1ff48:blackout?0x7ca3cc:0xc5e2ff);
      const shelter=large&&s.localRoom?Terrain.rooms.find(room=>room.id===s.localRoom):null;
      for(let i=0;i<rainCount;i++){
        const j=i*6,y=(hash[i+445]*520+520-(time*(430+hash[i+920]*140)%520))%520;
        drops[j]=hash[i*3]*1500-120-y*.19;drops[j+1]=y;drops[j+2]=hash[i*3+1]*1200-120;
        // Keep a cutaway roof dry. Test a drop's projected footprint rather
        // than its altitude, so high streaks do not cut through the room.
        if(shelter&&Math.abs(drops[j]+x-600-shelter.x)<shelter.w/2+36&&
           Math.abs(drops[j+2]+z-425-y*.72-shelter.y)<shelter.h/2+36){
          drops[j+3]=drops[j];drops[j+4]=y;drops[j+5]=drops[j+2];continue
        }
        drops[j+3]=drops[j]-(acid?5:2);drops[j+4]=y+(acid?23:11);drops[j+5]=drops[j+2]-1;
      }
      rainGeo.attributes.position.needsUpdate=true;
    }
  }
  return {animate,glow,smoke,halo,flush:pixels=>{smoke.flush(pixels);glow.flush(pixels)}};
};
})();
