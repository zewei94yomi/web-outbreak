// Trajectories are visual only. Their destinations and impact times come from
// server warnings, including if their source dies before the shell lands.
;(function(){
'use strict';
window.createOrdnance=function(T,scene,port){
  const stone=new T.InstancedMesh(new T.DodecahedronGeometry(1),new T.MeshStandardMaterial({flatShading:true}),180);
  const metal=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.34,metalness:.44}),288);
  const root=new T.Object3D(),tint=new T.Color();
  for(const mesh of [stone,metal]){
    mesh.count=0;mesh.castShadow=true;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(mesh);
  }
  function part(mesh,x,y,z,a,w,h,d,color){
    if(mesh.count===mesh.instanceMatrix.count)return;
    root.position.set(x,y,z);root.rotation.set(a,a*.4,a*1.6);
    root.scale.set(w,h,d);root.updateMatrix();
    mesh.setMatrixAt(mesh.count,root.matrix);mesh.setColorAt(mesh.count++,tint.setHex(color))
  }
  // All deployed kit is submitted with the casing batch, including moving
  // parts. No extra draw calls per survivor, beacon, or mounted station.
  const frame=new T.Object3D(),joint=new T.Matrix4();
  function device(x,y,z,a=0){
    frame.position.set(x,y,z);frame.rotation.y=Math.PI*.5-a;frame.updateMatrix()
  }
  function block(x,y,z,w,h,d,color,rx=0,ry=0,rz=0){
    if(metal.count===metal.instanceMatrix.count)return;
    root.position.set(x,y,z);root.rotation.set(rx,ry,rz);
    root.scale.set(w,h,d);root.updateMatrix();
    metal.setMatrixAt(metal.count,joint.multiplyMatrices(frame.matrix,root.matrix));
    metal.setColorAt(metal.count++,tint.setHex(color));
  }
  function kit(s,time,ground){
    const black=0x131f2a,steel=0x6c8395,yellow=0xfaa537;
    for(const f of s.gadgets||[]){
      const {x,y:z,type}=f,y=ground(x,z),a=time*3.1;
      device(x,y,z);
      if(type==='arc'){
        block(0,4,0,29,9,21,black);
        for(const sign of [-1,1]){
          block(sign*11,20,0,5,34,5,steel);
          for(let j=0;j<4;j++)block(sign*11,12+j*5,0,8,3,8,j%2?0x1ebad9:0x114461);
          block(sign*11,36,0,7,6,7,0xa5ffff);
          port.glow.point(x,y+36,z+sign*11,36,0x3beeff,.85+.19*Math.sin(a*5))
        }
      }else if(type==='decoy'){
        block(0,6,0,20,13,20,black);
        block(0,19,0,9,16,9,0x3b9f88);
        block(0,31,0,2,20,2,steel);
        device(x,y,z,a);
        block(0,38,0,22,5,5,0xc9ece8);
        block(0,23,0,15,3,15,0x55ebaa);
        for(const sign of [-1,1])port.glow.point(x+sign*9*Math.sin(a),y+38,z-sign*9*Math.cos(a),44,0x49ffbd,1.03)
      }else{
        for(let i=0;i<3;i++){
          device(x,y,z,i*Math.PI*2/3);
          block(0,5,18,8,8,28,steel,.27);
          block(0,3,30,14,5,8,yellow);
        }
        block(0,12,0,22,24,22,black);
        block(0,18,0,26,4,26,yellow);
        block(0,25+Math.cos(a)*4,0,17,8,17,steel);
        port.glow.point(x,y+26,z,56,0xff9942,.9)
      }
    }
    if(s.crisis?.type==='drop'){
      const {x,y:z}=s.crisis,y=ground(x,z);
      device(x,y,z,.24);
      block(0,15,0,54,30,38,0x355741);
      block(0,30,0,56,6,40,0x7fa34c);
      for(const sign of [-1,1])block(sign*18,18,0,5,34,42,0x172825);
      block(0,34,0,22,2,5,0xffffd6);block(0,34,0,5,2,22,0xffffd6);
      for(let j=0;j<14;j++){
        const f=(time*1.3+j/14)%1;
        port.glow.point(x+30+f*f*31+Math.sin(8*f)*5,y+4+f*144,z+11,12+f*45,0x5aff9c,.49*(1-f));
      }
    }
    const st=s.station;
    if(st?.kind!=='siege'||st.done||!st.front)return;
    const {x,y:z,front}=st,y=ground(x,z);
    const aim=Math.atan2(front.y-z,front.x-x),occupied=s.players.some(p=>p.hp&&p.mounted&&p.connected);
    if(st.aux){
      const {x,y:z,left}=st.aux,y=ground(x,z);
      device(x,y,z,-1.44);
      block(0,10,0,46,20,27,0x33442f);
      block(0,20,-14,45,23,4,0x536845,-.46);
      block(0,22,0,44,5,24,black);
      for(let j=-3;j<=3;j++){
        block(j*5,26,2,4,4,15,0xd48630);
        block(j*5,26,11,2,3,4,0xffcd7c);
      }
      for(const k of [-1,1]){
        block(k*16,11,0,4,23,30,black);
        block(k*16,17,16,5,7,2,yellow)
      }
      port.glow.point(x,y+30,z,67,left<3?0xff5223:0xffb847,.84+.22*Math.sin(time*9));
    }
    device(x,y,z,aim);
    for(const sign of [-1,1]){
      block(sign*44,8,0,17,14,32,0x384532);
      block(sign*44,15,0,19,3,34,0x8d7741);
      for(let j=-1;j<=1;j++)block(sign*44,16,j*10,21,3,3,black);
    }
    block(0,2,0,60,5,60,0x354654);
    for(let i=0;i<8;i++){
      device(x,y,z,i*Math.PI/4);
      block(0,5,31,17,4,3,i%2?black:yellow);
    }
    if(!occupied&&(!st.started||st.belt)&&!s.players.some(p=>p.connected&&Math.hypot(p.x-x,p.y-z)<45)){
      device(x,y,z,aim);
      for(let j=0;j<3;j++){
        device(x,y,z,j*2*Math.PI/3);
        block(0,18,12,5,36,5,black,-.6);
        block(0,6,20,8,5,9,steel);
      }
      device(x,y,z,aim);
      block(0,37,0,19,16,32,black);
      block(0,46,6,15,4,23,steel);
      block(0,49,9,8,3,12,yellow);
      block(-13,31,-3,10,21,16,0x9b753e);
      for(let i=0;i<6;i++)block(4*Math.sin(i*Math.PI/3),37+4*Math.cos(i*Math.PI/3),37,3,3,48,steel);
      for(const d of [18,41,54])block(0,37,d,13,13,4,d===41?yellow:black);
      for(const sign of [-1,1])block(sign*16,36,18,19,27,5,0x4b6077,0,.41*sign);
      port.glow.point(x,y+47,z,48,0xffb52f,.76+.16*Math.sin(time*5));
    }
  }
  let origin=new Map(),debris=[];
  function reset(){
    origin.clear();debris=[];stone.count=metal.count=0;
  }
  function event(e){
    const shell=e.type==='shot'||e.type==='towerShot';
    if(!shell&&!['strike','blast','chain','repulse','demolish'].includes(e.type))return;
    const angle=shell?Math.atan2(e.y2-e.y,e.x2-e.x)+Math.PI/2:0;
    const count=shell?(e.heavy?2:1):e.effect==='acid'||e.effect==='ember'?6:18;
    for(let i=0;i<count;i++){
      const a=shell?angle+Math.sin(e.id)*.45:i*2.4+e.id;
      const v=shell?84:64+97*(i%4)/3;
      debris.push({shell,x:e.x,z:e.y,y:shell?35:8,a,vx:v*Math.cos(a),vz:v*Math.sin(a),
        vy:shell?76:85+(i%7)*28,spin:12+(e.id+i)%13,size:2+i%5,
        color:shell?0xffc154:e.effect==='acid'?0xaff441:i%4===1?0xb55326:0x47535c})
    }
    if(debris.length>195)debris.splice(0,debris.length-195)
  }
  function update(s,dt,motion){
    stone.count=metal.count=0;
    const next=new Map(),ground=Charts.large(s)?Terrain.height:()=>0;
    kit(s,motion?s.t:0,ground);
    for(const h of s.hazards||[]){
      const src=origin.get(h.id)||s.zombies.find(z=>z.id===h.by);
      if(!src)continue;
      next.set(h.id,src);
      const u=Math.max(0,Math.min(1,1-h.ttl/h.duration)),acid=h.type==='acid';
      const r=acid?6:src.type==='tank'?11:15;
      const start=ground(src.x,src.y)+(acid?47:56),end=ground(h.x,h.y);
      const pos=q=>[src.x+(h.x-src.x)*q,(1-q)*(start+q*(acid?298:480))+q*end,src.y+(h.y-src.y)*q];
      const [x,y,z]=pos(u);
      part(stone,x,y,z,u*10,r,r*.93,r*.89,acid?0xccfc28:0x4c4847);
      for(let i=1;i<=6;i++){
        const [a,b,c]=pos(Math.max(0,u-i*.013));
        port.glow.point(a,b,c,(9-i)*4,acid?0xabff3b:0xff541a,1.16-i*.14)
      }
    }
    origin=next;
    if(!motion)debris=[];
    for(let i=debris.length-1;i>=0;i--){
      const p=debris[i];
      if(!p.placed){p.y+=ground(p.x,p.z);p.placed=true}
      p.x+=p.vx*dt;p.z+=p.vz*dt;p.a+=p.spin*dt;
      p.y+=p.vy*dt-290*dt*dt;p.vy-=580*dt;
      const floor=1+ground(p.x,p.z);
      if(p.y<floor){
        if(p.bounced){debris.splice(i,1);continue}
        p.bounced=true;p.y=floor;p.vy*=-.31;p.vx*=.46;p.vz*=.46;
      }
      if(p.shell)part(metal,p.x,p.y,p.z,p.a,1.8,4.1,1.8,p.color);
      else part(stone,p.x,p.y,p.z,p.a,p.size,p.size*.7,p.size*.85,p.color);
    }
    for(const mesh of [stone,metal])if(mesh.count){
      mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true
    }
  }
  return {reset,event,update}
};
})();
