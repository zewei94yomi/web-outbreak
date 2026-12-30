// Dock 07. All structures, the navigable surface and its painted road network
// use the same world coordinates as the host's collision and height queries.
;(function(){
'use strict';
globalThis.buildDistrict=function(T,scene,low,{texture,noise,pool,glow,smoke}){
  const {W,H,height,buildings,forts,fortWalls}=Terrain;
  const lock=fortWalls.filter(w=>w.fort===1);
  const root=new T.Group();
  root.name='Dock 07 · district';root.visible=false;scene.add(root);
  const cx=W/2,cz=H/2,tau=Math.PI*2;
  let seed=109207;
  const random=()=> (seed=seed*16807%2147483647)/2147483647;
  const steel=0x44515c,lightSteel=0x81909a,edge=0x29353d,ink=0x131e26,
    amber=0xffaf35,rust=0xa55431,red=0xbe4332,white=0xc1c6bb;
  const deckBlue='#4ab3d0',cream='#f4e6c8',yellow='#f9af39';
  const lamps=[],fires=[],puffs=[],sentries=[];
  function lamp(x,y,z,color=0xffd58e,size=42,blink=false){
    const item={x,y,z,color,size,blink};
    lamps.push(item);return item
  }
  const fronts=[];
  // Tile the fine roughness instead of allocating two more map-sized textures.
  const grain=512;
  const rough=texture(grain,grain,(g,w,h)=>{
    const img=g.createImageData(w,h);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const k=(j*w+i)*4;
      const u=64+63*Math.cos(i*tau/w),v=64+63*Math.cos(j*tau/h);
      const puddle=noise(u*.045,v*.076)*.64+noise(u*.34,v*.41)*.31+random()*.05;
      const grain=random();
      const wet=Math.min(1,Math.max(0,(puddle-.635)*28));
      img.data[k]=38+grain*40+noise(u*1.3,v*1.4)*42;
      img.data[k+1]=(162+72*grain)*(1-wet)+(35+grain*20)*wet;
      img.data[k+2]=0;img.data[k+3]=255;
    }
    g.putImageData(img,0,0)
  });
  rough.wrapS=rough.wrapT=T.RepeatWrapping;rough.repeat.set(W/661,H/661);
  rough.colorSpace=T.NoColorSpace;
  const mapWidth=low?2600:4000;
  const concrete=texture(mapWidth,Math.round(mapWidth*H/W),(g,w,h)=>{
    g.scale(w/W,h/H);
    function line(x1,z1,x2,z2,c,l=1){
      g.beginPath();g.moveTo(x1,z1);g.lineTo(x2,z2);g.strokeStyle=c;g.lineWidth=l;g.stroke()
    }
    function box(x,z,w,h,c){g.fillStyle=c;g.fillRect(x,z,w,h)}
    function ring(x,z,r,c,l=2){
      g.beginPath();g.arc(x,z,r,0,tau);g.lineWidth=l;g.strokeStyle=c;g.stroke()
    }
    function stencil(text,x,z,size,c,rot=0){
      g.save();g.translate(x,z);g.rotate(rot);
      g.font='900 '+size+'px "Arial Black", Arial, sans-serif';g.textBaseline='middle';g.textAlign='center';
      g.fillStyle=c;g.fillText(text,0,0);g.restore()
    }
    function hazard(x,z,w,h){
      box(x,z,w,h,'#18222bb3');
      for(let k=6;k<w-h;k+=19)line(x+k,z+h,x+k+h*.7,z,'#efab39c9',9)
    }
    function arrow(x,z,a,c){
      g.save();g.translate(x,z);g.rotate(a);
      box(-19,-4,25,8,c);
      line(3,-12,18,0,c,7);line(18,0,3,12,c,7);
      g.restore()
    }
    // Concrete slabs and expansion joints. Quarter-specific colours help the
    // crew recognise a district even while the camera is close to the ground.
    for(let x=0;x<W;x+=200)for(let z=0;z<H;z+=170){
      const shift=Math.round(11*random());
      const tint=(x<cx?(z<cz?[73,85,92]:[89,76,66]):(z<cz?[58,78,82]:[77,71,74]));
      box(x,z,201,171,'rgb('+tint.map(v=>v+shift).join(',')+')');
      line(x,z,x+200,z,'#222d36',2);line(x,z,x,z+170,'#222d36',2);
      line(x+2,z+2,x+200,z+2,'#c8dbdf66');line(x+2,z+2,x+2,z+170,'#c8dbdf66');
      for(const u of [7,193])for(const v of [7,163])box(x+u,z+v,2.2,2.2,'#111c23');
      for(let i=0;i<2;i++){
        let a=x+random()*200,b=z+random()*170,ang=random()*tau;
        for(let j=0;j<8;j++){
          const u=a+Math.cos(ang)*(6+random()*12),v=b+Math.sin(ang)*13;
          line(a,b,u,v,'#13182069',1.6);a=u;b=v;ang+=random()*1.5-.75;
        }
      }
    }
    // Long arterial roads, pedestrian strips and recessed trench drains.
    function road(x,z,length,width,vertical,main=false){
      g.save();g.translate(x,z);if(vertical)g.rotate(Math.PI/2);
      const u=width*.5;
      box(0,-u,length,width,main?'#343f49':'#3c454d');
      for(const s of [-1,1]){
        line(0,s*u,length,s*u,'#1c252d',6);
        line(0,s*(u-8),length,s*(u-8),main?'#eeb85bbf':'#eedbbb88',3);
        line(0,s*(u-4),length,s*(u-4),'#f6dd8177',1);
        for(let p=15;p<length;p+=300){
          const y=s*(u-20);
          box(p,y-5,65,11,'#131c24');
          for(let j=2;j<65;j+=5)line(p+j,y-5,p+j,y+4,'#82909a99',2)
        }
        for(let j=0;j<240;j++){
          const p=random()*length,b=(u*.53+(random()-.5)*19)*s;
          line(p,b,p+random()*130,b,'#11181c12',2+random()*4)
        }
      }
      for(let p=12;p<length;p+=77)line(p,0,p+41,0,main?'#ffca708a':'#fff4dc73',3.4);
      if(main){
        for(const p of vertical?[238,H-238]:[594,W-594]){
          arrow(p,40,0,'#ffe7ba83');arrow(p,-40,Math.PI,'#ffe7ba83');
        }
      }
      for(let p=0;p<length;p+=200)line(p,-u,p,u,'#18242a5b',1);
      g.restore()
    }
    for(const x of [760,W-760])road(x,0,H,158,true);
    for(const z of [490,H-490])road(0,z,W,158,false);
    road(cx,0,H,178,true,true);road(0,cz,W,178,false,true);
    for(const x of [69,W-69])road(x,0,H,123,true);
    for(const z of [69,H-69])road(0,z,W,123,false);
    for(const [i,{x,y:z}] of Terrain.zones.entries()){
      if(x===cx&&z===cz)continue;
      box(x-82,z-81,164,162,'#38424b');
      for(const s of [-1,1]){
        for(let k=-65;k<=65;k+=18){
          box(x+k-4,z+97*s-13,8,26,'#dadac883');
          box(x+97*s-13,z+k-4,26,8,'#dadac883')
        }
      }
      ring(x,z,32,'#f0c47360');stencil(String(i+1).padStart(2,'0'),x,z+2,28,'#ffdda691')
    }
    // Seam markings at the crest of each slope and inset metal road plates.
    const plate=(x,z,a,width)=>{
      g.save();g.translate(x,z);g.rotate(a);
      const u=width*.5-8;
      box(-40,-u,80,2*u,'#29343b');
      for(let j=-u+7;j<u-5;j+=7)line(-38,j,38,j,'#5b6a71',3);
      for(const s of [-1,1]){
        line(s*42,-u,s*42,u,'#a2b6bf',3);
        hazard(-39,s*(u-9)-7,78,14);
        for(const side of [-1,1]){
          box(s*34,side*(u-23),4,4,'#191f26')
        }
      }
      g.restore();
    };
    for(const z of [490,cz,H-490])for(const x of [440,1480,W-1480,W-440]){
      plate(x,z,0,z===cz?174:148)
    }
    for(const x of [760,cx,W-760])for(const z of [916,1612])plate(x,z,Math.PI/2,x===cx?174:148);
    // A climb has a reflective upper lip, paired arrows facing uphill, and a
    // shadow gradient against the rolling steel expansion joint below.
    function incline(x,z,angle,half,c){
      g.save();g.translate(x,z);g.rotate(angle);
      const shade=g.createLinearGradient(0,-119,0,118);
      shade.addColorStop(0,c+'44');shade.addColorStop(.6,'#23313b8e');shade.addColorStop(1,'#08101ab0');
      box(-half,-119,2*half,237,shade);
      line(-half,-119,half,-119,c+'91',5);
      for(let j=-half+4;j<half;j+=17)box(j,-114,10,3,'#fff6e088');
      for(const side of [-1,1]){
        const u=side*(half-8);
        box(u-5,-110,10,225,'#0c1821b8');
        for(let n=0;n<12;n++)box(u-3,n*19-105,6,9,c+'b3');
        for(let j=0;j<4;j++){
          const v=j*28-36;
          line(0,v,side*33,v+16,c+'a8',8);
        }
      }
      g.restore()
    }
    for(const x of [760,cx,W-760]){
      incline(x,750,0,x===cx?79:70,'#9adaf1');
      incline(x,1777,0,x===cx?79:70,'#ffd17a')
    }
    for(const z of [490,cz,H-490]){
      incline(1314,z,-Math.PI/2,z===cz?79:70,'#ffd17a');
      incline(W-1314,z,Math.PI/2,z===cz?79:70,'#9adaf1')
    }
    // Painted touchdown pad shares the physical extraction centre.
    const disk=(r,c)=>{g.fillStyle=c;g.beginPath();g.arc(cx,cz,r,0,tau);g.fill()};
    disk(224,'#202c34');disk(215,'#49565e');disk(187,'#404b52');
    for(let i=-2;i<=2;i++){
      const d=Math.sqrt(215*215-i*i*90*90);
      line(cx- d,cz+i*90,cx+d,cz+i*90,'#1a212976',2);
      line(cx+i*90,cz-d,cx+i*90,cz+d,'#1a212976',2)
    }
    ring(cx,cz,219,'#899399',3);
    ring(cx,cz,185,'#ebe2d0b0',4);ring(cx,cz,147,'#e6ad4aaf',7);
    g.setLineDash([50,14]);ring(cx,cz,192,'#efe1c582');g.setLineDash([]);
    for(let j=0;j<4;j++){
      g.save();g.translate(cx,cz);g.rotate(j*tau/4);
      line(154,0,222,0,'#ddddd295',4);line(193,-22,193,22,'#fff3d499',3);
      g.restore();
    }
    stencil('H',cx,cz+3,165,'#e9ede8aa');
    stencil('D O C K   0 7',cx,cz+88,18,'#fbe4a5c4');
    for(const s of [-1,1]){
      const x=cx+s*285;
      stencil(s===1?'EAST':'WEST',x,cz-33,18,'#f2dfb5a9');
      arrow(x,cz+31,s<0?Math.PI:0,'#efc580a3')
    }
    // Flush utility trenches connect the fuel tanks and the substation.
    function conduit(x,z,x2,z2,c){
      g.save();g.translate(x,z);g.rotate(Math.atan2(z2-z,x2-x));
      const len=Math.hypot(x2-x,z2-z);
      box(0,-10,len,20,'#101c24cc');
      for(const u of [-6,0,6]){
        line(0,u,len,u,u===0?c:'#4c5d66',4);
        line(0,u-1,len,u-1,'#fffbc138',1.5)
      }
      for(let j=0;j<len;j+=59){
        box(j,-12,7,24,'#242e35');box(j+1,-12,4,24,'#7b8b90')
      }
      g.restore()
    }
    const block=(x,z)=>[760,cx,W-760,W].findIndex(n=>x<n)+4*[490,cz,H-490,H].findIndex(n=>z<n);
    const pipes=new Set();
    for(const [i,a] of buildings.entries()){
      if(a.x<cx||(a.kind!=='tank'&&a.kind!=='tower'))continue;
      let length=520,near;
      for(const [j,b] of buildings.entries()){
        if(i===j||pipes.has(j+':'+i)||block(a.x,a.y)!==block(b.x,b.y))continue;
        const d=Math.hypot(a.x-b.x,a.y-b.y);
        if(d<length){length=d;near=j}
      }
      if(near===undefined)continue;
      const b=buildings[near];pipes.add(i+':'+near);
      conduit(a.x,a.y,b.x,b.y,a.y>cz?'#ab4c23':'#2d7893')
    }
    for(const b of buildings){
      if(b.kind!=='container')continue;
      const width=Math.max(b.h,b.w),v=Math.min(b.h,b.w)/2;
      g.save();g.translate(b.x,b.y);if(b.h>b.w)g.rotate(-Math.PI/2);
      for(const s of [-1,1]){
        for(const k of [-1,1]){
          const u=s*(width/2+17),y=k*(v+19);
          line(u,y,u-s*27,y,'#edcc87a2',4);line(u,y,u,y-k*22,'#edcc87a2',4);
        }
        line(width*.5+29,s*(v+19),width*.5+108,s*(v+19),'#e4bd788d',3)
      }
      g.restore()
    }
    // Paint under each building. The cast wedges also convey the height of
    // each roof when the GPU runs without a shadow map.
    for(const b of buildings){
      const {x,y:z,w,h}=b,L=x-w/2,R=x+w/2,N=z-h/2,S=z+h/2,q=b.height*.43;
      g.save();
      const fade=g.createLinearGradient(L,N,L-q,N+q);
      fade.addColorStop(0,'#0914228e');fade.addColorStop(1,'#050e1b66');
      g.fillStyle=fade;
      g.beginPath();g.moveTo(L,N);g.lineTo(R,N);g.lineTo(R,S);g.lineTo(R-q,S+q);
      g.lineTo(L-q,S+q);g.lineTo(L-q,N+q);g.fill();
      g.shadowBlur=18*w/150;g.shadowColor='#030813';
      box(L-1,N-1,w+2,h+2,'#152029');g.restore();
      g.strokeStyle='#e3d0a895';g.lineWidth=2;g.strokeRect(L-7,N-7,w+14,h+14);
      if(b.kind!=='warehouse')hazard(L,S+4,Math.min(w,105),11);
      if(b.kind==='warehouse'){
        const {door,west}=Terrain.roomAt(x,z),half=door.width/2,bay=door.x;
        pool(g,bay,S+12,123,'#1be6ca81');
        hazard(L,S+4,bay-L-half,11);hazard(bay+half,S+4,R-bay-half,11);
        if(west){
          pool(g,L-6,z,95,'#59ffd993');
          for(const s of [-1,1])for(const n of [20,36,52])line(L-n,z,L-n-10,z+s*20,'#9effe5d0',5);
        }
        for(const s of [-1,1]){
          const u=bay+half*s;
          line(u,S+5,u,S+66,'#7cffdfbb',4);
          for(const n of [18,33,48])line(bay,S+n,bay+s*20,S+n+9,'#9effe5ce',6)
        }
        for(const u of [L+8,R-8])line(u,S+7,u,S+58,'#fff1bf68',3);
        pool(g,L-9,S+28,58,'#350f17a2');
        for(let n=0;n<24;n++){
          const d=random()*86;
          box(L-14+random()*26+d*.36,S+d,2+random()*5,random()*11,'#500e1b90')
        }
      }
      if(b.kind==='tank'){
        pool(g,L,S,77,'#f2822b4d');
        for(let j=0;j<4;j++)line(L,N+9+j*9,L-30,N+9+j*9,'#f9ac336e',2)
      }
      if(b.kind==='container'){
        // Blast staining, shrapnel and pools of light from the emergency fires.
        pool(g,R,S,82,'#080e13bb');
        pool(g,R,S+17,94,'#ff622049');
        for(let j=0;j<33;j++){
          const q=random()*tau,r=11+random()*69;
          const u=R+Math.cos(q)*r,v=S+Math.sin(q)*r;
          line(u,v,u+Math.cos(q)*9,v+Math.sin(q)*9,j%3?'#141415aa':'#c26432a6',2+random()*3)
        }
      }
      if(b.kind==='tower')pool(g,x,S,120,'#5ed2ff64');
    }
    for(const [x,z,name,colour] of [
      [336,454,'RELAY',deckBlue],[W-340,454,'POWER',yellow],
      [342,H-527,'CARGO',yellow],[W-340,H-527,'FUEL',cream],
      [1034,cz+42,'WAREHOUSE',cream],[W-1034,cz+42,'FREIGHT',cream]
    ])stencil(name,x,z,27,colour+'9c');
    // A broken rail line, lock deck and scorched power conduit form three
    // very different approach lanes. The stencils follow the physical pass.
    for(const fort of forts){
      const {id,x,y:z}=fort,accent=['#ffb137','#75f4ee','#ff8156'][id];
      g.save();g.translate(x,z);
      if(id===1)g.rotate(-Math.PI/2);
      if(id===0){
        for(const s of [-1,1]){
          const u=105*s;
          box(u-41,-514,82,425,'#261a18a6');
          for(let i=0;i<27;i++){
            const v=-508+i*16;
            line(u-36,v,u+35,v+random()*4-2,i%2?'#544434':'#443b33',8);
          }
          for(const q of [-23,23]){
            line(u+q,-514,u+q,-83,'#161f28',8);
            line(u+q,-514,u+q,-83,'#abb0a0',3);
            line(u+q,-79,u+q+q*.3,-37,'#202525',8);
            line(u+q,-79,u+q+q*.3,-37,'#a79885',3);
          }
        }
        for(let j=0;j<95;j++){
          const u=(random()-.5)*328,v=-44-random()*105;
          line(u,v,u+random()*11,v+random()*8,'#14171399',random()*5+1);
        }
      }else if(id===1){
        box(-65,-272,130,214,'#162833');
        for(let i=0;i<21;i++){
          const v=-270+i*10;
          box(-59,v,118,8,i%5?'#48606a':'#724d39');
          line(-56,v,56,v,'#9da9af77');
          for(const s of [-42,42])box(s-1,v,3,3,'#11181f');
        }
        for(const s of [-1,1]){
          line(56*s,-270,56*s,-60,'#ffcb55',4);
          line(29*s,-270,29*s,-60,'#141d2acd',11);
        }
        for(const v of [-270,-70])hazard(-65,v,130,12);
      }else{
        box(-91,-364,182,331,'#201919b8');
        for(let v=-345;v<-38;v+=30){
          line(-56,v,56,v,'#080e16',4);
          for(const side of [-1,1])line(side*31,v,side*22,v+14,'#e6a2688f',7);
        }
        for(const s of [-1,1]){
          line(54*s,-361,54*s,-22,'#10131b',13);
          line(54*s,-361,54*s,-22,'#ff682ea6',4);
          pool(g,101*s,-126,134,'#ff5b2094');
          pool(g,105*s,-245,146,'#ff712366');
        }
      }
      box(-56,-129,112,19,'#09141d');
      stencil(['JUNCTION','LOCK  02','FURNACE'][id],0,-119,14,accent);
      for(const v of [-147,-168])for(const s of [-1,1])line(s*24,v,0,v-11,accent+'b5',5);
      for(const s of [-1,1]){
        line(94*s,-52,94*s,54,'#13212a',9);
        for(let n=0;n<5;n++)line(94*s,-50+21*n,94*s,-37+21*n,accent,5);
      }
      g.restore();
      ring(x,z,69,'#10171dc1',9);g.setLineDash([44,9]);ring(x,z,69,accent+'b5',4);g.setLineDash([]);
      stencil('0'+(id+1),x,z+2,72,accent+'76');
      stencil('L A S T   L I N E',x,z+45,11,'#f8f0d8db');
    }
    // Evacuation route leading into the apron. Tyre tracks end at the wreck.
    for(const side of [-19,19]){
      g.beginPath();g.moveTo(2870,1147+side);g.bezierCurveTo(2630,1210+side,2560,1060+side,2440,1060+side);
      g.strokeStyle='#05070b75';g.lineWidth=12;g.stroke();
    }
    stencil('E V A C',2583,1150,27,'#fb9c55a8',.39);
    arrow(2512,1120,-2.7,'#ffc5669e');
    // Plants pushing through expansion joints in the abandoned hill yards.
    // Keep the roads and warehouse thresholds free of thick vegetation.
    for(let k=0;k<160;k++){
      const x=58+random()*1430,z=57+random()*950;
      if(Math.abs(x-760)<103||Math.abs(z-490)<97||Terrain.roomAt(x,z))continue;
      const r=21+random()*82;
      pool(g,x,z,r,'#193329c6');
      for(let j=0;j<18;j++){
        const a=random()*tau,u=x+Math.cos(a)*r*.53*random(),v=z+Math.sin(a)*r*.51*random();
        line(u,v,u+Math.cos(a)*8,v+Math.sin(a)*5,j%5?'#56703292':'#98a843b8',2+random()*4)
      }
    }
    // Broken supply line. Pools of oil lead away from the burning tanks.
    for(const {x,y:z,w,kind} of buildings){
      if(kind!=='tank'||x<2600||z<1600)continue;
      const direction=x>3400?-1:1;
      for(let j=0;j<12;j++){
        const u=x+direction*(w*.31+9*j+random()*39),v=z+w*.39+9*j+Math.sin(j*.8)*18;
        pool(g,u,v,37+random()*26,'#0c081acc');
        const a=random()*tau;
        line(u,v,u+Math.cos(a)*16,v+Math.sin(a)*6,j%2?'#ad52604a':'#6978bf45',2);
      }
      pool(g,x+26,z+w/2+11,125,'#ff7d263c')
    }
    for(let n=0;n<46;n++){
      const x=random()*W,z=random()*H;
      g.save();g.translate(x,z);g.rotate((random()-.5)*tau);
      for(const side of [-14,14]){
        line(side,0,side,305,'#06101a29',11);
        for(let j=0;j<300;j+=6)line(side-4,j,side+5,j+3,'#111c2261',2)
      }
      g.restore()
    }
    for(let i=0;i<51;i++){
      const x=random()*W,z=random()*H;
      if(Math.hypot(x-cx,z-cz)<233)continue;
      const impact=i%3===1;
      pool(g,x,z,impact?91:42,impact?'#110e139a':'#460c1491');
      for(let n=0;n<48;n++){
        const a=random()*tau,d=random()**2*(impact?67:55),u=x+Math.cos(a)*d,v=z+Math.sin(a)*d*.75;
        const length=(impact?5:3)+random()*8;
        line(u,v,u+Math.cos(a)*length,v+Math.sin(a)*length,impact?'#11151e8c':'#660e168b',.8+random()*3)
      }
    }
    // Hasty quarantine markings and the remains of evacuation notices.
    for(const room of Terrain.rooms){
      const u=room.x-room.w/2-18,v=room.y-15;
      stencil(room.id%2?'QUARANTINE':'KEEP CLEAR',u,v,13,'#ffbf6288',-Math.PI/2);
      for(let j=0;j<16;j++){
        g.save();g.translate(u+random()*81-10,v+45+random()*76);
        g.rotate(random()*tau);box(-5,-3,11,7,j%4?'#ded7c682':'#9e805f80');
        line(-4,-1,3,-1,'#2a2a2778',1);g.restore()
      }
    }
    // Fine aggregate, road salt, tyre grit, chipped paint, cool pools and
    // floodlights. The small tile is repeated with a varying offset.
    const granule=document.createElement('canvas');granule.width=granule.height=grain;
    const c=granule.getContext('2d'),img=c.createImageData(grain,grain);
    for(let j=0;j<grain;j++)for(let i=0;i<grain;i++){
      const k=(j*grain+i)*4,s=random(),n=noise(i*.24,j*.24)*.5+noise(i*.04,j*.05)*.5;
      const v=s*.63+.37*n;img.data[k]=img.data[k+1]=img.data[k+2]=v>.52?204:8;
      img.data[k+3]=Math.abs(v-.52)*121;
    }
    c.putImageData(img,0,0);
    for(let z=0;z<H;z+=grain)for(let x=0;x<W;x+=grain)g.drawImage(granule,x,z);
    for(let i=0;i<700;i++)pool(g,random()*W,random()*H,26+random()*152,random()<.68?'#060f1b28':'#8dbecc18');
    for(let i=0;i<14000;i++){
      const x=random()*W,z=random()*H;
      box(x,z,1+random()*6,1.4+random()*2.6,random()>.6?'#c6c8b75e':'#0c172388')
    }
    for(const s of [-1,1]){
      pool(g,cx+s*276,cz-146,167,s>0?'#ff882f55':'#30c4ff48');
      pool(g,cx+s*201,cz+168,117,s>0?'#51a6fc45':'#ffa4283b');
    }
    for(const x of [6,W-6])for(let z=0;z<H;z+=174)pool(g,x,z,112,'#67bbd94b');
    for(const z of [8,H-8])for(let x=0;x<W;x+=180)pool(g,x,z,133,'#f8ae5564');
  });
  // Use the gameplay height field directly. Subdivide only sloped strips so
  // the deck stays within a pixel of characters without tessellating flat bays.
  function axis(length,level,coordinate,span){
    const steps=Math.ceil(length/(low?52:38)),marks=[0];
    for(let i=1;i<=steps;i++){
      const a=marks[marks.length-1],b=length*i/steps;
      if(level(a)!==level(b))marks.push((a+b)/2);
      marks.push(b)
    }
    // Snap the terrain to the thresholds so every door meets its landing.
    for(const room of Terrain.rooms)for(const s of [-1,1])marks.push(room[coordinate]+s*room[span]/2);
    for(const wall of lock)for(const s of [-1,1])marks.push(wall[coordinate]+s*wall[span]/2);
    return [...new Set(marks)].sort((a,b)=>a-b);
  }
  const columns=axis(W,x=>height(x,cz),'x','w'),rows=axis(H,z=>height(cx,z),'y','h');
  const surface=new T.PlaneGeometry(W,H,columns.length-1,rows.length-1);
  const terrainPos=surface.getAttribute('position'),tints=new Float32Array(terrainPos.count*3);
  for(let i=0;i<terrainPos.count;i++){
    const x=columns[i%columns.length],z=rows[Math.floor(i/columns.length)],y=height(x,z);
    const incline=Math.hypot(height(x-12,z)-height(x+12,z),height(x,z-12)-height(x,z+12));
    const value=Math.max(.44,.92+y*.0022-incline*.038+.19*noise(x*.004,z*.008));
    const t=Math.max(-1,Math.min(1,(z-cz)/325));
    terrainPos.setXYZ(i,x,y,z);
    surface.attributes.uv.setXY(i,x/W,1-z/H);
    tints.set([value*(.98+.06*t),value,value*(1-.075*t)],i*3)
  }
  surface.setAttribute('color',new T.BufferAttribute(tints,3));
  // Cut real holes in the terrain down to the water. The intact road between
  // them is the causeway. Its exact bounds are also used by the server.
  const quads=[];
  for(let row=0;row<rows.length-1;row++)for(let col=0;col<columns.length-1;col++){
    const x=(columns[col]+columns[col+1])/2,z=(rows[row]+rows[row+1])/2;
    if(lock.some(q=>Math.abs(x-q.x)<q.w/2&&Math.abs(z-q.y)<q.h/2))continue;
    const a=row*columns.length+col,b=a+columns.length;
    quads.push(a,b,a+1,b,b+1,a+1);
  }
  surface.setIndex(quads);
  surface.computeVertexNormals();
  const land=new T.Mesh(surface,new T.MeshStandardMaterial({
    map:concrete,vertexColors:true,roughnessMap:rough,bumpMap:rough,bumpScale:.57,roughness:.96,metalness:.19
  }));
  land.receiveShadow=true;root.add(land);
  // Weather the sheet metal with runoff and pits at a consistent scale,
  // irrespective of the width of an individual girder or rolling door.
  const wear=texture(256,256,(g,w,h)=>{
    const pixels=g.createImageData(w,h);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const k=(j*w+i)*4;
      const stain=noise(i*.27,j*.018);
      const grit=noise(i*.59,j*.54);
      const strength=184+32*random()+41*grit+stain*30-(stain>.8?31:0);
      pixels.data[k]=strength+3;
      pixels.data[k+1]=strength;
      pixels.data[k+2]=strength-(stain>.8?27:0);
      pixels.data[k+3]=255;
    }
    g.putImageData(pixels,0,0);
    for(let i=0;i<125;i++){
      g.fillStyle=i%2?'#20201c5a':'#69381878';
      g.fillRect(random()*w,random()*h,random()*2,random()*6)
    }
  });
  wear.wrapS=wear.wrapT=T.RepeatWrapping;
  const paint=new T.MeshStandardMaterial({map:wear,vertexColors:true,roughness:.64,metalness:.18});
  // Occluded buildings retain a translucent outline and their painted footprint.
  const ghost=new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.135,depthWrite:false,toneMapped:false});
  const cover=new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.32,depthWrite:false,toneMapped:false});
  const cube=new T.BoxGeometry(),round=new T.CylinderGeometry(.5,.5,1,low?16:24);
  const post=new T.CylinderGeometry(.5,.5,1,8),ball=new T.IcosahedronGeometry(.5,1);
  const origin=new T.Object3D(),normal=new T.Matrix3(),pos=new T.Vector3(),up=new T.Vector3(0,1,0),end=new T.Vector3();
  const palette=new Map();
  const strip=0xffdc96,cool=0x65e8ff,alert=0xff5434;
  const beams=new Set([strip,cool,alert]);
  function rgb(col){
    let v=palette.get(col);
    if(!v){
      v=new T.Color(col);if(beams.has(col))v.multiplyScalar(4);
      palette.set(col,v)
    }
    return v
  }
  let points=[],normals=[],colors=[],indices=[],uv=[];
  // Merge details into one draw per building. This also lets Three cull
  // entire roofs outside the camera without instancing a city for every frame.
  function append(geo,col){
    const a=geo.attributes,first=points.length/3;
    const c=rgb(col);
    origin.updateMatrix();normal.getNormalMatrix(origin.matrix);
    for(let i=0;i<a.position.count;i++){
      pos.fromBufferAttribute(a.normal,i).applyNormalMatrix(normal);
      normals.push(pos.x,pos.y,pos.z);
      const ax=Math.abs(pos.x),ay=Math.abs(pos.y),az=Math.abs(pos.z);
      pos.fromBufferAttribute(a.position,i).applyMatrix4(origin.matrix);
      points.push(pos.x,pos.y,pos.z);
      uv.push((ax>ay&&ax>az?pos.z:pos.x)/162,(ay>ax&&ay>az?pos.z:pos.y)/162);
      const shade=origin.scale.y>30&&a.position.getY(i)<0?.65:1;
      colors.push(c.r*shade,c.g*shade,c.b*shade)
    }
    if(geo.index)for(const i of geo.index.array)indices.push(first+i);
    else for(let i=0;i<a.position.count;i++)indices.push(first+i)
  }
  function shape(geo,x,y,z,w,h,d,col,ry=0,rx=0,rz=0){
    origin.position.set(x,y,z);origin.scale.set(w,h,d);origin.rotation.set(rx,ry,rz,'YXZ');append(geo,col)
  }
  const box=(...args)=>shape(cube,...args);
  const tube=(...args)=>shape(round,...args);
  function beam(x,y,z,x2,y2,z2,r,col,rect=false){
    pos.set(x,y,z);end.set(x2,y2,z2);
    origin.position.lerpVectors(pos,end,.5);
    origin.scale.set(r,pos.distanceTo(end),r);
    origin.quaternion.setFromUnitVectors(up,end.sub(pos).normalize());
    append(rect?cube:post,col)
  }
  function finish(name,casts=true){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
    geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.setIndex(indices);geo.computeBoundingSphere();
    points=[];normals=[];colors=[];indices=[];uv=[];
    const mesh=new T.Mesh(geo,paint);mesh.name=name;
    mesh.castShadow=casts;mesh.receiveShadow=true;
    mesh.matrixAutoUpdate=false;root.add(mesh);return mesh
  }
  // Seven-segment roof stencils are geometry so they stay sharp at close range.
  function serial(x,y,z,code,col,size){
    const patterns=[63,6,91,79,102,109,125,7,127,111];
    for(const [j,digit] of [...code].entries()){
      const draw=patterns[Number(digit)],u=x+(j-(code.length-1)/2)*size*1.34;
      const lines=[[0,-.93,1,.2],[.41,-.46,.2,.8],[.41,.46,.2,.8],[0,.93,1,.2],[-.41,.46,.2,.8],[-.41,-.46,.2,.8],[0,0,1,.2]];
      for(const [i,[dx,dz,w,h]] of lines.entries())if(draw&(1<<i))box(u+size*dx,y,z+dz*size,w*size,.6,h*size,col)
    }
  }
  function vents(x,y,z,n){
    for(let i=0;i<n;i++){
      const u=x+i*28;
      box(u,y+4,z,25,8,26,edge);box(u,y+8,z,26,1,27,lightSteel);
      tube(u,y+9,z,22,2,22,ink);
      for(let j=0;j<3;j++)box(u,y+10,z,17,.9,3.1,steel,j*tau/6);
      tube(u,y+10.5,z,5,2,5,lightSteel)
    }
  }
  function ladder(x,y,z,h){
    for(const s of [-8,8])box(x+s,y+h/2,z,2,h,3,amber);
    for(let j=4;j<h;j+=9)box(x,y+j,z,17,1.2,2,steel)
  }
  const colours=[0x9e472c,0x216375,0x2b546e,0xb06e30,0xbd5739,0x8d9e99];
  // Low cutaway walls, shelving, consoles and the work floor stay in view
  // when the roof assembly is lifted. All props stay in the solid wall strips.
  function workshop(room){
    const {x,y:z,w,h:d,floor:y,side,wall,door,id}=room;
    const L=x-w/2,R=x+w/2,N=z-d/2,S=z+d/2,gap=door.width/2;
    const hue=[0x4aa5a7,0xb46b37,0x3a799d][id%3];
    box(x,y-2,z,w,5,d,ink);
    for(let j=0;j<6;j++)for(let k=0;k<4;k++){
      box(L+(j+.5)*w/6,y+.5,N+(k+.5)*d/4,w/6-1,.85,d/4-1,(k+j)%2?0x374854:0x3d5159)
    }
    for(const s of [-1,1]){
      const q=x+s*(w/2-wall/2),u=x+s*(w/2-side/2);
      const jamb=door.x+s*gap,end=s<0?L:R,span=Math.abs(jamb-end);
      box(jamb,y+1,z,2,.6,d-wall,amber);
      box((jamb+end)/2,y+6,S-wall/2,span,12,wall,ink);
      box((jamb+end)/2,y+13,S-wall/2,span,2,wall,amber);
      box(jamb+s*3,y+17,S-4,6,34,8,edge);
      box(jamb+s*3,y+35,S-4,5,3,6,cool);
      if(s<0&&room.west){
        const len=(d-room.west.width)/2;
        for(const sign of [-1,1]){
          box(u,y+12,z+sign*(d-len)/2,side,24,len,steel);
          box(u,y+25,z+sign*(d-len)/2,side,2,len,cool);
        }
        continue;
      }
      box(q,y+12,z,wall,24,d,steel);
      box(q,y+25,z,wall,2,d,hue);
      // Wall-mounted shelving and staggered stacks of supplies.
      for(const a of [-1,0,1]){
        const v=z+a*(d/2-24);
        box(u,y+19,v,side-2,38,3,edge);
        box(u-s*(side/2-2),y+18,v,2,36,3,amber)
      }
      for(const v of [4,20,36])box(u,y+v,z,side-2,3,d-46,v===36?lightSteel:steel);
      for(let k=0;k<4;k++){
        const v=z+(k-1.5)*(d-48)/4;
        for(let j=0;j<2;j++){
          if((j+k+id+s)%4===0)continue;
          box(u,y+11+j*16,v,side-5,11,16,colours[(k+j+id)%colours.length]);
          box(u-s*(side/2-2),y+12+j*16,v,1,5,9,white)
        }
      }
      for(const j of [-1,1]){
        const v=z+j*(d/2-43);
        box(u,y+43,v,17,12,18,(id+j+s)%2?rust:0x44667b);
        box(u,y+50,v,16,2,4,amber);
        box(u,y+51,v,7,1,9,white);
        tube(u+s*5,y+44,v-j*15,7,14,7,edge);
        tube(u+s*5,y+52,v-j*15,5,2,5,amber)
      }
      const v=N+wall+1;
      for(const j of [0,1]){
        const m=x+s*(w*.26+j*17);
        box(m,y+23,v,14,36,3,steel);
        for(let k=0;k<4;k++)box(m,y+31+k*2,v+2,9,1,1,ink);
        box(m+s*5,y+21,v+2,2,6,1,white)
      }
      const hot=lamp(u,y+39,z,0xffa94b,62);
      hot.inside=true;
    }
    box(x,y+28,N+wall/2,w,56,wall,edge);
    box(x,y+46,N+wall,w-10,8,3,hue);
    box(x,y+58,N+wall/2,w+2,4,wall+1,steel);
    box(x,y+24,N+wall,65,31,4,ink);
    box(x,y+24,N+wall+3,56,23,2,0x16536a);
    for(let i=0;i<6;i++){
      const v=N+wall+5;
      box(x-13,y+17+i*2.7,v,9+i*2,1,1,cool);
      box(x+8+i*3,y+20+i,v,2,8+i*2,1,0x71ffd6)
    }
    box(x,y+50,N+wall+3,59,4,6,cool);
    lamp(x,y+48,N+wall+8,0x68dfff,107).inside=true;
    if(room.divider){
      const {top,bottom}=room.divider,v=(top+bottom)/2;
      box(x,y+17,v,14,34,bottom-top,white);
      box(x,y+35,v,14,3,bottom-top,cool);
      box(x,y+19,bottom+1,12,3,2,alert);
      box(x,y+19,bottom+1,3,12,2,alert);
      // Folded stretcher with rails under the west ward's windows.
      box(x-61,y+11,N+17,58,6,13,0xcad3bb);
      box(x-80,y+16,N+17,14,6,12,white);
      for(const q of [-1,1])box(x-61+q*23,y+5,N+17,3,10,11,steel);
    }
    if(id===5){
      box(R+1,y+19,z,6,32,25,steel);
      box(R+4,y+20,z,3,22,18,amber);
      box(R+7,y+22,z,3,14,4,ink);
      box(R+9,y+26,z,2,4,13,alert);
    }
    if(room.ladder){
      const u=room.ladder.inside.x;
      ladder(u,y+1,N-3,62);
      for(const q of [-10,10])box(u+q,y+62,N+7,3,4,24,amber);
      ladder(u,y+1,N+wall+4,61);
    }
    const {x:cx,y:cz}=room.cache;
    box(cx,y+1,cz,65,1,49,ink);
    box(cx,y+2,cz,59,1,43,steel);
    for(const q of [-27,27])box(cx+q,y+2.6,cz,3,1,41,amber);
    return finish('Workshop '+id);
  }
  function warehouse(x,y,z,w,h,d,i,room){
    const top=y+h,L=x-w/2,R=x+w/2,N=z-d/2,S=z+d/2;
    const body=i%3===0?0x59666c:i%3===1?0x674f42:0x4a656e;
    const accent=i%2?0x3b8e94:0xb95936;
    const gap=room.door.width/2,bay=room.door.x,wall=room.wall;
    box(x,y+h/2,N+wall/2,w,h,wall,body);
    box(x,top-13,S-3,w+1,16,10,accent);
    for(const side of [-1,1]){
      const end=x+side*w/2,span=Math.abs(end-bay)-gap;
      if(side<0&&room.west){
        const len=(d-room.west.width)/2;
        for(const sign of [-1,1]){
          box(L+wall/2,y+h/2,z+sign*(d-len)/2,wall,h,len,body);
          box(L,y+31,z+sign*(room.west.width/2+4),5,62,5,cool);
        }
        box(L+wall/2,y+(h+64)/2,z,wall,h-64,room.west.width,body);
      }else{
        box(x+side*(w/2-wall/2),y+h/2,z,wall,h,d+1,body);
        for(let n=N+12;n<S;n+=19)box(end,y+h*.48,n,3,h*.92,3,steel);
      }
      box(end-side*span/2,y+h*.48,S-wall/2,span,h*.96,wall,body);
      for(let u=4;u<span;u+=12)box(bay+side*(gap+u),y+h*.46,S,3,h*.9,3,steel);
      for(let j=0;j<4;j++)box(x+side*(w/2-17),y+4+j*7,S+3,19,5,2,j%2?amber:ink,0,0,.24)
      const u=bay+side*(gap+4);
      box(u,y+32,S+2,8,64,7,ink);
      box(u,y+34,S+6,4,52,3,cool);
      box(u,y+5,S+6,10,11,6,amber);
      lamp(u,y+34,S+11,0x46ffc9,65)
    }
    box(bay,y+63,S+1,2*gap+18,8,13,edge);
    box(bay,y+63,S+8,2*gap+6,3,3,cool);
    for(let j=68;j<h-6;j+=5)box(bay,y+j,S-7,2*gap,4,8,lightSteel);
    ladder(R-15,y+4,S+5,h-4);
    box(x,top-5,z,w+3,5,d+4,edge);
    box(x,top-2,z,w,3,d,i%2?0x597986:0x7e8784);
    for(const s of [-1,1]){
      box(x,top,z+s*(d*.5-1),w+4,6,4,edge);
      box(x+s*(w*.5-1),top,z,4,6,d+4,edge);
    }
    for(let u=L+8;u<R-6;u+=11)box(u,top-.4,z,1.5,2,d-8,0x485962);
    for(let j=0;j<2;j++){
      const u=x+w*.105+j*34;
      box(u,top+2,z-11,29,4,d*.64,edge);
      box(u,top+4,z-11,25,2,d*.61,0x274654);
      for(let n=-2;n<=2;n++)box(u,top+6,z-11+n*d*.112,25,1.6,1.8,lightSteel);
    }
    // Torn tarpaulins and welded patches break up the repeating factory roof.
    for(let j=0;j<6;j++){
      const u=x-w*.28+Math.sin(i*12+j*5)*w*.14,v=z+Math.sin(i*7+j*17)*d*.08;
      box(u,top+1.2,v,12+j,1.1,7+j%3,i%2?edge:steel,(j-2)*.24);
      box(u,top+2,v,8,.6,1.1,rust,(j-2)*.24)
    }
    box(L+52,top+2,N+30,74,3,36,steel);
    serial(L+52,top+4,N+30,String(room.id).padStart(2,'0'),white,13);
    if(room.west){
      box(L+53,top+3,z+11,48,3,48,white);
      box(L+53,top+5,z+11,38,2,12,alert);
      box(L+53,top+5,z+11,12,2,38,alert);
    }
    vents(L+30,top,S-27,3);
    for(let n=0;n<2;n++)beam(R-25+n*8,top+4,N+16,R-25+n*8,top+4,S-13,4,n?amber:steel);
    box(R-20,top+7,S-18,21,12,22,steel);
    tube(R-20,top+24,S-18,12,29,12,edge);
    tube(R-20,top+39,S-18,16,3,16,ink);
    if(i%3===0){
      puffs.push({x:R-20,y:top+40,z:S-18,building:i});
    }else if(i%2===1){
      fires.push({x:R-20,y:top+40,z:S-18,building:i});
    }
    box(L+6,top+4,S-5,5,7,5,alert);lamp(L+6,top+7,S-5,0xff3f2b,25,true)
  }
  function freight(x,y,z,w,h,d,i){
    if(i===1||i===3)return wreck(x,y,z,w,d,i);
    const vertical=d>w,c=colours[i%colours.length],len=Math.max(w,d),width=Math.min(w,d);
    const local=(u,v,q,a,b,k,col)=>vertical?box(x+q,y+v,z-u,k,b,a,col):box(x+u,y+v,z+q,a,b,k,col);
    local(0,h/2,0,len,h,width,c);
    for(let u=-len*.5+6;u<len*.5-5;u+=8){
      local(u,h,0,3.5,2,width-6,c);
      local(u,h/2,width*.5,3,h-8,3,c)
    }
    for(const s of [-1,1]){
      for(const row of [3,h-2])local(0,row,s*width*.5,len,4,4,edge);
      for(const v of [-1,1]){
        local(s*len*.5,h/2,v*width*.5,4,h,4,edge);
        local(s*len*.5,h+1,v*width*.5,5,3,5,amber);
        for(let k=1;k<=2;k++)local(s*len*.5,h/2,v*k*width*.15,3,h-6,2,lightSteel);
      }
      local(s*len*.5,h/2,0,3,h,2,edge)
    }
    local(-len*.5+20,h-12,width*.5+2,26,12,1,white);
    local(len*.5-22,11,width*.5+2,31,6,1,amber);
    local(0,h+1.4,0,len*.39,1,31,edge);
    local(0,h+2,0,len*.35,1,27,c);
    serial(x,y+h+2.8,z,String(i+1).padStart(2,'0'),white,10);
    if(i%3===1){
      const u=x+w*.33,v=z+d*.3;
      for(let j=0;j<7;j++){
        box(u+Math.sin(j*5)*10,y+h+3,v+Math.cos(j*7)*8,21,3,8,j%2?ink:edge,j*.66,j*.04)
      }
      fires.push({x:u,y:y+h+8,z:v,building:i});
      lamp(u,y+h+14,v,0xff641e,149)
    }
  }
  // The two vehicle hulls nearest the pad occupy the same steel barricade
  // footprints as the simulation. The long axis runs from the cab to the rear.
  function wreck(x,y,z,w,d,i){
    const ambulance=w>d,body=ambulance?0xe0dbbe:0x566252;
    const brick=(u,v,q,a,b,k,col)=>ambulance?box(x+u,y+v,z+q,a,b,k,col):box(x+q,y+v,z-u,k,b,a,col);
    const trim=ambulance?0xbc3028:0x222e2b;
    brick(0,12,0,147,13,53,ink);
    brick(-7,22,0,138,18,60,body);
    brick(-32,37,0,47,23,56,0x152632);
    brick(-32,49,0,51,5,60,body);
    brick(-68,29,0,24,5,56,body);
    brick(-76,19,0,4,15,58,edge);
    for(let n=-3;n<=3;n++)brick(-78,20,n*4,4,13,2,ink);
    brick(-80,11,0,7,6,62,lightSteel);
    brick(-55,37,0,4,23,3,body);
    for(const s of [-1,1]){
      for(const u of [-55,-11])brick(u,37,s*28,5,23,3,body);
      brick(-74,26,s*23,7,6,11,s===1?strip:ink);
      brick(-73,10,s*17,16,3,4,amber);
      brick(-29,26,s*30,43,4,2,trim);
      brick(-38,38,s*33,8,5,8,ink);
      for(const u of [-50,33,55]){
        const tire=(size,dist,col)=>ambulance?
          tube(x+u,y+12,z+dist*s,size,10,size,col,0,Math.PI/2):
          tube(x+dist*s,y+12,z-u,size,10,size,col,0,0,Math.PI/2);
        tire(25,29,ink);tire(13,30,steel);tire(7,31,edge);
      }
    }
    if(ambulance){
      brick(35,37,0,86,41,64,body);
      brick(35,58,0,86,3,63,white);
      for(const s of [-1,1]){
        brick(35,37,s*32,86,7,2,trim);
        brick(35,38,s*33,7,21,2,trim);
        brick(67,44,s*32,9,11,2,ink);
        brick(78,41,s*30,2,12,4,red);
        brick(-30,54,s*12,9,6,18,s>0?alert:cool);
        const light=lamp(x-30,y+57,z+s*12,s>0?0xff240e:0x1879ff,98);
        light.beat=s;
      }
      brick(35,60,0,40,2,11,trim);brick(35,60,0,11,2,40,trim);
      for(let j=0;j<6;j++)brick(68,60,j*6-15,8,2,3,edge);
      lamp(x-82,y+21,z+23,0xffc965,50);
    }else{
      brick(35,34,0,80,23,64,body);
      tube(x,y+47,z-16,50,6,50,ink);
      tube(x,y+52,z-16,38,8,38,body);
      brick(14,60,0,21,10,16,edge);
      brick(-18,61,0,54,5,6,ink);
      brick(-43,61,0,8,8,8,edge);
      for(const s of [-1,1]){
        brick(38,39,s*32,71,8,4,trim);
        for(let j=0;j<5;j++)brick(10+j*13,36,32*s,10,17,5,0x6b7362);
      }
      for(let j=0;j<4;j++)brick(46+j*6,46,0,3,3,42,ink);
      fires.push({x:x+11,y:y+49,z:z-56,building:i});
      lamp(x+11,y+56,z-56,0xff5517,101);
    }
  }
  function station(x,y,z,w,h,d,i){
    const top=y+h,b=w*.5-5;
    box(x,y+h*.42,z,w-2,h*.84,d-2,edge);
    box(x,y+h*.33,z,w+1,h*.56,d+1,i%2?steel:0x746355);
    for(const s of [-1,1]){
      box(x+s*b,y+h*.44,z,6,h*.88,d+4,lightSteel);
      for(let n=0;n<3;n++)box(x+s*b,y+h*.52+n*7,z+d*.5+2,7,5,1,n===1?edge:amber)
    }
    ladder(x-b+15,y+6,z+d*.5+2,h-13);
    for(let j=0;j<6;j++){
      const u=x-b+9+j*(w-20)/6;
      box(u,top-25,z+d*.5,(w-27)/6,16,2,j%3===i%3?0x22414c:i%2?strip:cool);
    }
    for(const v of [top-37,top-12])box(x,v,z,w+4,6,d+4,steel);
    box(x,top-6,z,w,8,d,0x667680);
    box(x,top,z,w+6,5,d+5,edge);
    box(x,top+3,z,w-5,2,d-5,0x627e85);
    for(const s of [-1,1]){
      for(const u of [-b,0,b])box(x+u,top+10,z+s*b,2,15,2,amber);
      box(x,top+18,z+s*b,w,2,2,amber);
    }
    if(x>cx){
      vents(x-29,top+4,z-21,3);
      for(const u of [-23,0,23]){
        tube(x+u,top+15,z+13,14,20,14,ink);
        for(let j=0;j<4;j++)tube(x+u,top+10+j*6,z+13,19,3,19,white);
        box(x+u,top+35,z+13,4,12,4,cool);
      }
      lamp(x,top+31,z+11,0x43dfff,63)
    }else{
      tube(x,top+9,z,52,10,52,edge);
      tube(x,top+18,z,17,19,17,amber);
      tube(x,top+27,z,54,6,54,white,.42,.79);
      tube(x,top+29,z,43,7,43,0x71858c,.42,.79);
      beam(x,top+28,z,x+7,top+45,z+16,4,edge);
      shape(ball,x+7,top+45,z+16,9,9,9,white)
    }
    box(x+b-8,top+29,z-b+5,3,56,3,lightSteel);
    box(x+b-8,top+57,z-b+5,5,5,5,alert);
    lamp(x+b-8,top+57,z-b+5,0xff5130,42,true);
    lamp(x,top-24,z+d*.5+4,i%2?0xffbd71:0x4afaff,55)
  }
  function fuel(x,y,z,w,h,d,i){
    const top=y+h,a=Math.min(w,d)*.45;
    box(x,y+6,z,w,12,d,steel);
    tube(x,y+h*.5,z,a*2,h,a*2,0x96a4a9);
    tube(x,top-24,z,a*2.025,22,a*2.025,i%3?red:0xbe792d);
    for(let j=0;j<5;j++)tube(x,y+10+j*(h-12)/4,z,a*2.07,2,a*2.07,edge);
    tube(x,top,z,a*1.94,5,a*1.94,white);
    tube(x,top+4,z,a*1.56,5,a*1.56,lightSteel);
    serial(x,top+7,z,String(i+1).padStart(2,'0'),edge,13);
    tube(x,top+11,z-a*.56,18,11,18,edge);
    tube(x,top+17,z-a*.56,13,3,13,amber);
    ladder(x,y+8,z+a,h+4);
    for(const s of [-1,1]){
      box(x+s*(w/2-4),y+13,z,5,7,d-5,amber);
      beam(x+s*a,y+8,z+a*.7,x+s*a,top-13,z+a*.7,7,rust);
      beam(x+s*a,top-13,z+a*.7,x+s*a*.35,top-13,z+a*.7,7,rust);
      tube(x+s*a,y+30,z+a*.7,12,4,12,steel)
    }
    for(let j=0;j<12;j++){
      const f=j*tau/12,u=Math.cos(f)*a,v=Math.sin(f)*a;
      box(x+u,top+7,z+v,2,14,2,amber);
      beam(x+u,top+15,z+v,x+Math.cos(f+tau/12)*a,top+15,z+Math.sin(f+tau/12)*a,2,amber)
    }
    lamp(x,top+13,z-a,0xff6d26,34,true)
  }
  // Ivy and volunteer saplings are merged into the building mesh. Fade
  // foliage with its host roof rather than covering an operator under it.
  function ruins(b,y,index){
    const {x,y:z,w,h:d,kind,height}=b,top=y+height;
    if(x<1530&&z<1110&&(kind==='tower'||kind==='warehouse')){
      const leaves=[0x63753c,0x36503b,0x3e6440,0x829247,0x78834b];
      for(const s of [-1,1]){
        const a=x+s*(w/2-11),v=z+d/2;
        for(let j=0;j<(low?4:9);j++){
          const h=j<3?12:top-y+random()*8;
          const u=a+random()*18-9,p=v+random()*12-(j<3?3:14);
          shape(ball,u,y+h,p,20+random()*19,11+18*random(),24+random()*18,leaves[j%5],random()*tau);
        }
        for(let k=0;k<3;k++){
          const u=a-s*k*7,drop=(.24+random()*.49)*height;
          const along=v+4+random()*2;
          beam(u,top,along,u+5,top-drop,along,3,0x4c6036);
          for(let j=0;j<4;j++)shape(ball,u+j+(j%2?2:0),top-j*drop/4,along,10,16,8,leaves[(j+k)%5],j*.44);
        }
      }
      if(kind==='tower'){
        const u=x-w*.3,v=z-d*.34;
        beam(u,top+4,v,u-6,top+65,v,8,0x53412b);
        for(let j=0;j<7;j++){
          const a=j*2.4,q=u+Math.cos(a)*24-5,t=v+Math.sin(a)*23;
          beam(u-3,top+22+j*5,v,q,top+40+j*4,t,4,0x5a4b34);
          shape(ball,q,top+43+j*5,t,39,25,38,leaves[j%5],a*.72);
        }
      }
    }else if(kind==='tank'&&x>2600&&z>1600&&x!==2980&&x!==3550){
      // Ruptured cap, rusted shrapnel and smoke confined to the tank roof.
      const u=x-w*.19;
      tube(u,top+7,z,37,3,37,ink);
      for(let j=0;j<7;j++){
        const a=j*tau/7;
        box(u+Math.cos(a)*13,top+12,z+Math.sin(a)*13,12,2,21,j%2?rust:edge,-a,1.12,a*.15)
      }
      fires.push({x:u,y:top+14,z,building:index});
      lamp(u,top+26,z,0xff5e16,156);
    }
  }
  const make={warehouse,container:freight,tower:station,tank:fuel};
  for(const [i,b] of buildings.entries()){
    const {x,y:z,w,h,kind}=b;
    const levels=[];
    for(const u of [-w/2,w/2])for(const v of [-h/2,h/2])levels.push(height(x+u,z+v));
    const base=Math.max(...levels),bottom=Math.min(...levels)-6;
    const lampStart=lamps.length;
    const room=kind==='warehouse'?Terrain.roomAt(x,z):null;
    let inside;
    if(room)inside=workshop(room);
    else{
      box(x,(base+bottom)/2,z,w+4,base-bottom,h+4,edge);
      box(x,base+3,z,w+4,6,h+4,steel);
    }
    make[kind](x,room?base:base+4,z,w,b.height,h,i,room);
    ruins(b,room?base:base+4,i);
    for(let k=lampStart;k<lamps.length;k++)lamps[k].building=i;
    const mesh=finish(kind+' '+(i+1));
    fronts.push({mesh,x,z,w,h,room,inside,openUntil:-1,top:base+b.height+(kind==='tower'?90:25),until:-1})
  }
  // Model the sides of the rail cutting and the smelter in solid obstacles.
  // The gate itself has no overhead beam to hide an incoming horde.
  function railCar(x,y,z,w,d,i){
    const cab=d>w;
    box(x,y+6,z,w,12,d,ink);
    box(x,y+13,z,w,5,d,amber);
    if(!cab){
      box(x,y+29,z,w-3,30,d-2,0x54332a);
      box(x,y+44,z,w-6,3,d-3,0x32373b);
      for(let n=-3;n<=3;n++)box(x+n*13,y+30,z,3,34,d+1,rust);
      for(let k=0;k<9;k++)box(x+31*Math.sin(k*2),y+45+k%3,z+16*Math.cos(k*4),24,6,7,k%2?ink:steel,k*.83,k*.11);
      fires.push({x:x+21,y:y+52,z:z-1,building:i});
      lamp(x+13,y+56,z,0xff4712,95);
      return
    }
    box(x,y+31,z,70,36,d-4,0x9d4623);
    box(x,y+48,z+31,78,21,54,0x293438);
    box(x,y+60,z+31,82,6,61,0x99502b);
    box(x,y+32,z+67,69,12,2,amber);
    box(x,y+34,z+67,36,13,2,ink);
    for(let j=-3;j<=3;j++)box(x+5*j,y+34,z+69,2,12,3,steel);
    for(const s of [-1,1]){
      box(x+s*17,y+49,z+58,28,15,3,0x0e2029);
      box(x+s*26,y+33,z+68,11,9,2,strip);
      lamp(x+s*26,y+33,z+71,0xffdb9a,77);
      box(x+s*38,y+49,z+33,4,14,29,ink);
      box(x+s*36,y+31,z-22,3,8,75,amber);
      for(let j=-3;j<=3;j++)box(x+s*43,y+23,z+j*20,2,20,2,steel);
      box(x+s*43,y+32,z,2,2,d-13,amber);
    }
    vents(x-15,y+48,z-39,2);
    tube(x,y+54,z-12,16,17,16,edge);tube(x,y+63,z-12,12,3,12,ink);
    puffs.push({x,y:y+64,z:z-12,building:i});
    serial(x,y+64,z+32,'07',white,10)
  }
  function smelter(x,z,w,d,i){
    const dir=x<3240?1:-1;
    // Step the furnaces down the hillside in modules so no corner floats.
    for(let j=0;j<4;j++){
      const v=z+(j-1.5)*d/4;
      const y=Math.max(height(x,v-d/8),height(x,v+d/8));
      box(x,y-26,v,w,65,d/4,edge);
      box(x,y+9,v,w-2,7,d/4,0x774837);
      box(x,y+14,v,w-9,4,d/4-7,ink);
      tube(x,y+24,v,41,20,41,rust);
      tube(x,y+33,v,46,7,46,ink);
      tube(x,y+37,v,36,3,36,alert);
      tube(x,y+39,v,23,3,23,amber);
      for(let q=-2;q<=2;q++)box(x+q*7,y+42,v,3,5,40-Math.abs(q)*5,edge);
      for(const s of [-1,1]){
        const u=x+s*(w/2-4);
        box(u,y+18,v,7,17,d/4-2,steel);
        box(u,y+26,v,4,3,32,s===dir?alert:amber);
      }
      lamp(x,y+45,v,0xff521c,88).furnace=true;
      if(j===(dir>0?3:1))fires.push({x,y:y+43,z:v,building:i});
      if(j===0||j===3){
        const u=x-dir*26;
        tube(u,y+42,v,14,80,14,ink);
        for(const h of [35,65,77])tube(u,y+h,v,16,7,16,h===65?amber:steel);
        tube(u,y+83,v,16,3,16,alert);
        lamp(u,y+86,v,0xff361f,39,true);
        puffs.push({x:u,y:y+87,z:v,building:i})
      }
    }
  }
  for(const wall of fortWalls){
    const {x,y:z,w,h:d,fort}=wall;
    if(fort===1)continue;
    const i=fronts.length,l=lamps.length,y=height(x,z);
    if(fort===0){
      box(x,y-17,z,w,34,d,edge);
      railCar(x,y,z,w,d,i);
    }else smelter(x,z,w,d,i);
    for(let k=l;k<lamps.length;k++)lamps[k].building=i;
    fronts.push({mesh:finish(fort?'Smelter':'Derailed train'),x,z,w,h:d,fort,
      top:Math.max(y,height(x,z-d/2),height(x,z+d/2))+(fort?89:66),until:-1});
  }
  // Flush approach lights point from the incoming column toward the breach.
  // They only illuminate at the gate under attack.
  for(const f of forts){
    const across=f.front.x!==f.x;
    for(const side of [-1,1])for(let j=0;j<10;j++){
      const d=121+j*24,x=f.x-(across?d:side*46),z=f.y-(across?side*46:d),y=height(x,z);
      box(x,y+1,z,7,3,7,ink);
      box(x,y+3,z,4,1,4,lightSteel);
      sentries.push({f,x,y:y+5,z,j});
    }
    finish('Gate lights',false);
  }
  // Suspended pipe racks link adjacent storage structures. Every anchor is
  // on an existing roof, leaving the whole street traversable underneath.
  const racks=[];
  for(const [i,a] of buildings.entries()){
    if(a.kind!=='tank'||a.y<cz)continue;
    const j=buildings.findIndex((b,k)=>k>i&&b.kind==='tank'&&Math.abs(b.y-a.y)<60&&Math.abs(b.x-a.x)<310);
    if(j<0)continue;
    const b=buildings[j],x1=a.x+a.w*.33,x2=b.x-b.w*.33;
    if(x2<x1)continue;
    const level=Math.max(fronts[i].top,fronts[j].top)+9,z1=a.y,z2=b.y;
    for(const [x,z,base] of [[x1,z1,fronts[i].top],[x2,z2,fronts[j].top]]){
      box(x,(level+base-14)/2,z,11,level-base+15,26,steel);
      box(x,level,z,13,8,27,ink);
    }
    for(const d of [-9,9]){
      beam(x1,level,z1+d,x2,level,z2+d,4,edge,true);
      beam(x1,level+17,z1+d,x2,level+17,z2+d,3,amber,true)
    }
    for(const q of [-4,4])beam(x1,level+6,z1+q,x2,level+6,z2+q,7,q<0?rust:white);
    const n=Math.ceil((x2-x1)/22);
    for(let k=0;k<=n;k++){
      const x=x1+(x2-x1)*k/n,z=z1+(z2-z1)*k/n;
      box(x,level,z,5,4,26,edge);
      for(const d of [-9,9])box(x,level+8,z+d,2,17,2,amber)
    }
    racks.push({i,j,mesh:finish('Overhead steam lines'),x1,x2,z1,z2,level,until:-1})
  }
  // Recessed runway lights and road studs follow the ramp, not a flat decal.
  for(let i=0;i<24;i++){
    const a=tau*i/24,x=cx+Math.cos(a)*208,z=cz+Math.sin(a)*208;
    box(x,1,z,11,1.9,19,ink,-a);
    box(x,2,z,6,1.8,14,i%3?cool:strip,-a);
    lamp(x,4,z,i%3?0x4ceaff:0xffb35c,36).azimuth=a;
  }
  finish('Landing pad',false);
  for(const x of [760,cx,W-760]){
    for(const d of [-1,1])for(const s of [-1,1]){
      const u=x+d*(x===cx?86:77);
      for(let n=0;n<9;n++){
        const z=cz+s*(290+n*47),y=height(u,z);
        box(u,y+1,z,6,3,11,ink);
        box(u,y+3,z,3,1.5,8,s<0?cool:strip);
        if(n%2===0)lamp(u,y+5,z,s<0?0x67e7ff:0xffac3a,25).ramp=s*n;
      }
    }
    finish('Inset road studs',false);
  }
  // Breakwater. The border is low enough to preserve a clear view of the
  // south approach. Tall cranes stay outside the playable width.
  for(const side of [-1,1])for(const across of [true,false]){
    const length=across?W:H,n=Math.ceil(length/48),pitch=length/n;
    for(let i=0;i<n;i++){
      const a=(i+.5)*pitch,x=across?a:cx+side*(cx+9),z=across?cz+side*(cz+9):a;
      const y=height(x,z),angle=across?0:tau/4;
      box(x,(y-126)/2,z,pitch+.5,y+126,23,edge,angle);
      box(x,y+4,z,pitch-.3,10,23,steel,angle);
      box(x,y+10,z,pitch-3,4,19,i%4===3?amber:ink,angle);
      box(x,y+13,z,pitch*.73,3,8,i%4===3?edge:rust,angle);
      if(i%4===0){
        box(x,y+18,z,22,17,22,steel);
        box(x,y+27,z,18,3,18,across?strip:cool);
        lamp(x,y+30,z,across?0xffb443:0x68d6ff,55)
      }
      if(i%16===15||i===n-1)finish('Quay wall');
    }
  }
  function crane(x,z){
    const h=height(x,z),top=h+168;
    box(x,h-20,z,134,25,263,edge);
    box(x,h-6,z,133,6,260,steel);
    for(const s of [-1,1]){
      for(const v of [-1,1]){
        const a=x+s*49,b=z+v*93;
        tube(a,h/2-65,b,25,h+100,25,edge);
        box(a,h+7,b,24,25,35,ink);
        beam(a,h+16,b,x+29*s,top,z+36*v,16,amber,true);
        beam(a,h+15,b,x+29*s,top-23,z-36*v,5,rust,true);
      }
      box(x+s*27,top,z+51,12,17,360,amber);
      beam(x+s*26,top,z-60,x+s*26,top+98,z-39,9,amber);
      for(const k of [105,227,-127])beam(x+s*26,top+97,z-39,x+s*26,top+5,z+k,3,edge);
      lamp(x+s*26,top+98,z-39,0xff4327,31,true);
      for(const k of [0,57])beam(x+s*21,top,z+145+k,x+s*21,top-58,z+145+k,2,ink);
    }
    box(x,top,z-74,73,30,54,red);
    box(x,top+19,z-74,73,11,54,edge);
    box(x,top+4,z+173,65,12,77,rust);
    box(x,top+9,z+173,43,22,52,edge);
    box(x,top+11,z+198,38,9,4,cool);
    lamp(x,top+10,z+202,0x73efff,49);
    freight(x,top-99,z+173,52,42,121,2);
    finish('Ship-to-shore crane');
  }
  for(const x of [-86,W+86])for(const z of [298,1160,2095])crane(x,z);
  // Moorings and a coastguard launch under the lip of the southern dry dock.
  for(const x of [cx-157,cx+157]){
    box(x,-83,H+98,36,14,166,edge);
    for(let i=0;i<16;i++)box(x,-75,H+23+i*10,35,4,9,i%2?steel:lightSteel);
    for(let i=0;i<3;i++){
      const z=H+38+i*62;
      tube(x,-95,z,21,62,21,ink);
      tube(x,-63,z,19,4,19,amber)
    }
    lamp(x,-57,H+164,0xff9326,71,true);
  }
  const shipZ=H+98;
  box(cx,-98,shipZ,221,29,96,ink);
  box(cx,-89,shipZ,222,10,97,red);
  box(cx,-82,shipZ,218,8,91,steel);
  for(const s of [-1,1]){
    box(cx-119,-96,shipZ+s*16,38,28,53,edge,s*.38);
    box(cx,-78,shipZ+s*44,219,5,6,white);
    for(let k=0;k<4;k++)tube(cx-92+k*62,-91,shipZ+s*49,19,14,17,ink,0,tau/4)
  }
  box(cx+23,-67,shipZ,101,25,66,white);
  box(cx+23,-48,shipZ,87,19,60,0x203a46);
  box(cx+23,-36,shipZ,95,8,68,white);
  for(let i=-2;i<=2;i++)box(cx+23+i*19,-49,shipZ+31,2,22,3,steel);
  box(cx+23,-31,shipZ,31,3,25,red);
  box(cx+23,-29,shipZ,19,3,5,white);box(cx+23,-29,shipZ,5,3,19,white);
  box(cx+52,-19,shipZ,3,46,3,ink);
  tube(cx+52,5,shipZ,9,6,9,cool);
  lamp(cx+52,11,shipZ,0x4ad9ff,48,true);
  vents(cx-85,-78,shipZ,2);
  finish('Rescue boat');
  // Stranded freighters beyond the northern berth, outside the walking area.
  // Keeping the horizon in-world avoids exposing the edge of the water when
  // a perspective camera approaches the seawall.
  for(const x of [450,1950,3420]){
    const z=x===1950?-820:-680;
    box(x,-73,z,595,76,159,ink);box(x,-40,z,608,18,165,rust);
    box(x,-26,z,607,11,164,steel);
    for(const s of [-1,1]){
      box(x-320,-69,z+s*31,74,82,70,edge,s*.30);
      box(x,-17,z+s*78,591,7,5,white)
    }
    box(x+220,24,z,100,96,128,0x768188);
    box(x+220,56,z,108,19,136,edge);
    box(x+220,69,z,114,5,143,white);
    for(let k=-3;k<=3;k++)box(x+220+k*14,55,z+69,10,11,4,k===1?ink:strip);
    box(x+236,95,z,4,52,4,ink);lamp(x+236,122,z,0xff562f,67,true);
    for(let j=0;j<4;j++)for(const dir of [-1,1]){
      const u=x-228+j*108,v=z+dir*35;
      box(u,1,v,104,49,66,colours[(j+dir+2)%6]);
      for(let k=-4;k<=4;k++)box(u+11*k,26,v,4,2,61,edge);
    }
    for(const u of [x-160,x-116,x+156])fires.push({x:u,y:36,z});
    finish('Stranded freighter',false)
  }
  const ripples=rough.clone();
  ripples.repeat.set(23,80);
  const sea=new T.Mesh(new T.PlaneGeometry(W+12000,H+12000),new T.MeshStandardMaterial({
    color:0x14425a,bumpMap:ripples,bumpScale:1.7,roughness:.36,metalness:.45
  }));
  sea.rotation.x=-Math.PI/2;sea.position.set(cx,-108,cz);sea.receiveShadow=true;
  root.add(sea);
  // Two open lock chambers at sea level. A partially submerged workboat,
  // cut mooring cables and pilings make the width of the bridge readable.
  const brine=new T.MeshStandardMaterial({color:0x175b69,bumpMap:ripples,bumpScale:1.4,roughness:.25,metalness:.36});
  for(const {x,y:z,w,h} of lock){
    const water=new T.Mesh(new T.PlaneGeometry(w,h),brine);
    water.rotation.x=-Math.PI/2;
    water.position.set(x,-74,z);water.receiveShadow=true;root.add(water);
    const segments=Math.ceil(h/14),d=h/segments;
    for(const side of [-1,1]){
      const u=x+(w/2-3)*side;
      for(let i=0;i<segments;i++){
        const v=z+(i+.5)*d-h/2,y=height(u,v);
        box(u,(y-92)/2,v,7,y+98,d+1,edge);
        box(u,y+5,v,9,6,d+1,i%4===0?amber:steel);
        if(i%4===0){
          box(u-3*side,(y-82)/2,v,6,y+92,7,ink);
          tube(u,y+11,v,8,8,8,rust);tube(u,y+15,v,10,3,10,edge);
          lamp(u,y+9,v,0x5ec6ef,29);
        }
      }
      const v=z+h/2*side,y=height(x,v),inner=Math.abs(v-2060)<90;
      box(x,(y-92)/2,v,w,y+96,6,steel);
      box(x,y+4,v,w,6,6,ink);
      if(inner){
        for(const sign of [-1,1]){
          const a=x+sign*(w/2-6);
          box(a,y+14,v,13,26,13,rust);box(a,y+27,v,15,4,15,cool);
          lamp(a,y+29,v,0x5bffff,61)
        }
        beam(x-w/2,y+15,v,x+w/2,y+15,v,5,amber,true);
      }
    }
    finish('Lock sides');
    if(z>2060){
      box(x,-66,z,44,28,145,0x663527,0,0,-.17);
      box(x,-53,z,44,7,142,amber,0,0,-.17);
      box(x,-49,z,42,4,140,steel,0,0,-.17);
      box(x-4,-34,z-23,33,30,49,white,0,0,-.17);
      box(x-6,-24,z-23,35,9,51,ink,0,0,-.17);
      box(x-7,-17,z-23,38,5,54,rust,0,0,-.17);
      for(let j=0;j<4;j++)box(x-18+j*8,-24,z+3,2,9,2,white);
      beam(x-7,-17,z-26,x-13,29,z-50,3,steel);
      lamp(x-13,29,z-50,0xff431e,46,true);
      for(let i=0;i<5;i++)box(x+Math.sin(i*13)*11,-41,z+15+i*9,16,15,15,colours[i],.3*i);
      finish('Stranded pilot boat');
    }else{
      for(let i=0;i<8;i++){
        const v=z+Math.sin(i*14)*94;
        box(x,-69,v,26,17,24,i%3?rust:amber,i*.8,.3,i*.3);
      }
      finish('Floating cargo');
    }
  }
  // Shared chest meshes. The host decides when a lid flips open, and a
  // pooled mesh follows each cache whether in a warehouse or out on the road.
  function chest(open,weapon=false,alarm=false,stock){
    const med=stock==='med',parts=stock==='scrap';
    box(0,1,0,43,3,31,ink);
    box(0,9,0,40,15,27,open?steel:alarm?0xb12b1e:med?0x167555:parts?0x684792:0xbd651f);
    box(0,17,0,38,2,25,ink);
    for(const s of [-1,1]){
      box(s*17,10,0,5,17,30,edge);
      box(s*13,9,15,5,6,3,white)
    }
    if(open){
      box(0,27,-16,43,5,24,steel,0,1.28);
      box(0,27,-13,35,3,18,ink,0,1.28);
      box(0,18,0,27,1,18,0x242d31);
      box(0,11,15,8,2,2,lightSteel);
      if(weapon){
        box(-2,21,0,19,5,6,steel);
        box(12,22,0,11,3,3,lightSteel);
        box(-12,21,0,7,6,7,rust);
        box(-4,22,5,5,4,8,ink);
        box(0,24,0,12,2,3,cool)
      }
    }else{
      box(0,20,0,43,7,29,alarm?red:med?0x39c487:parts?0xb677ec:amber);
      box(0,24,0,31,2,22,ink);
      if(alarm){
        box(0,26,-4,5,2,11,strip);box(0,26,7,5,2,4,strip);
        for(const s of [-1,1]){
          box(s*18,25,0,4,4,24,alert);
          for(let j=-1;j<=1;j++)box(s*11,26,j*7,5,2,3,amber,.36);
        }
      }else if(stock==='ammo'){
        for(const x of [-8,0,8]){
          box(x,26,0,5,2,11,strip);
          box(x,26,8,5,2,2,strip);
          box(x,26,-7,3,2,3,strip);
        }
      }else if(parts){
        box(0,26,0,20,2,4,cool,.66);
        for(const sign of [-1,1])box(9,26,-6+sign*4,7,2,3,cool,.32);
        box(-8,26,6,6,2,6,cool);
      }else{
        box(0,26,0,17,2,5,strip);box(0,26,0,5,2,17,strip);
      }
      box(0,13,15,11,9,3,ink);box(0,14,17,7,4,1,alarm?alert:cool)
    }
    const mesh=finish(open?'Searched':'Sealed');
    root.remove(mesh);return mesh.geometry
  }
  const sealed=chest(false),armed=chest(false,false,true),searched=chest(true),swap=chest(true,true),crates=[];
  const supplies={med:chest(false,false,false,'med'),ammo:chest(false,false,false,'ammo'),scrap:chest(false,false,false,'scrap')};
  function loot(items,time,x,z,actors){
    let count=0;
    for(const q of items){
      if(Math.abs(q.x-x)>1450||Math.abs(q.y-z)>1510)continue;
      if(!crates[count]){
        const mesh=new T.Mesh(sealed,paint);
        mesh.castShadow=mesh.receiveShadow=true;root.add(mesh);crates.push(mesh)
      }
      const mesh=crates[count++],y=height(q.x,q.y)+(q.room?3:1);
      mesh.geometry=q.opened?(q.weapon?swap:searched):(q.alarm?armed:supplies[q.stock]||sealed);
      const covered=actors.some(p=>Math.abs(p.x-q.x)<22&&p.y<q.y+13&&p.y>q.y-30);
      mesh.material=covered?ghost:paint;
      mesh.visible=true;mesh.position.set(q.x,y,q.y);
      if(covered)continue;
      if(q.alarm&&!q.opened){
        const pulse=.71+.29*Math.cos(time*6);
        for(const sign of [-1,1])glow.point(q.x+sign*19,y+28,q.y,62,0xff2614,pulse*1.8);
        glow.point(q.x,y+9,q.y+19,126,0xff3415,pulse);
      }else if(!q.opened){
        glow.point(q.x,y+28,q.y,76,q.stock==='med'?0x62ff9b:q.stock==='scrap'?0xb865ff:0xffb94f,.74+.26*Math.sin(time*4));
        glow.point(q.x,y+15,q.y+18,23,0x58ffff,.94)
      }else if(q.weapon)glow.point(q.x,y+22,q.y,47,0x6aeaff,.91);
    }
    for(let j=count;j<crates.length;j++)crates[j].visible=false;
  }
  // Parametrise the sight ray by its rise from an actor's feet. For each
  // slab, clip against the footprint and the roof height in world space.
  function intersects(p,l,r,n,s,top,bottom=-Infinity){
    let enter=Math.max(0,bottom-p.base),leave=top-p.base;
    const d=p.margin;
    if(Math.abs(p.dx)<1e-6){
      if(p.x<l-d||p.x>r+d)return false;
    }else{
      const a=(l-d-p.x)/p.dx,b=(r+d-p.x)/p.dx;
      enter=Math.max(enter,Math.min(a,b));leave=Math.min(leave,Math.max(a,b));
    }
    if(Math.abs(p.dz)<1e-6){
      if(p.z<n-d||p.z>s+d)return false;
    }else{
      const a=(n-d-p.z)/p.dz,b=(s+d-p.z)/p.dz;
      enter=Math.max(enter,Math.min(a,b));leave=Math.min(leave,Math.max(a,b));
    }
    return enter<=leave
  }
  function update(time,s,x,z,camera){
    const now=performance.now();
    ripples.offset.set(time*.008,time*.015);
    const actors=[...s.players.filter(p=>p.connected!==false),...s.zombies,...(s.drops||[]),...(s.fields||[])];
    if(s.camp){
      actors.push(...s.camp.buildings,...s.camp.caches);
      if(window.BuildUI?.preview)actors.push(BuildUI.preview)
    }
    for(const q of s.loot||[])if(!q.room&&!q.opened)actors.push(q);
    if(s.station&&!s.station.done&&!s.station.room&&s.station.kind!=='camp'){
      actors.push(s.station);
      if(s.station.aux)actors.push(s.station.aux)
    }
    const eye=camera?.isPerspectiveCamera?camera.position:null;
    const rays=actors.map(p=>{
      const base=height(p.x,p.y),rise=eye?Math.max(1,eye.y-base):1;
      return {x:p.x,z:p.y,base,margin:Math.min(p.r||18,39)+4,defender:p.connected!==undefined,
        dx:eye?(eye.x-p.x)/rise:0,dz:eye?(eye.z-p.y)/rise:s.wave===1&&s.t<1.38?1.95:.82}
    });
    // A short hold prevents flicker as survivors strafe around a corner.
    for(const b of fronts){
      const north=b.z-b.h*.5,south=b.z+b.h*.5,left=b.x-b.w*.5,right=b.x+b.w*.5;
      for(const p of rays){
        if(b.room&&p.x>=left&&p.x<=right&&p.z>=north&&p.z<=south){
          b.openUntil=now+300;continue;
        }
        if(b.room&&p.z>=south&&Math.abs(p.x-b.room.door.x)<=b.room.door.width/2)continue;
        if(intersects(p,left,right,north,south,b.top)){
          b.until=now+150;
          if(p.defender)b.clearUntil=now+150;
        }
      }
      if(b.room){
        if(s.players.some(p=>p.connected!==false&&(
          Math.abs(p.x-b.room.door.x)<=b.room.door.width/2+58&&p.y>=south&&p.y<=south+126||
          b.room.west&&Math.abs(p.y-b.z)<100&&p.x>=left-126&&p.x<=left)))b.openUntil=now+300;
        b.mesh.visible=now>=b.openUntil;
        // The cutaway already clears the sightline to our operator.
        // Enemies outside the rear wall must not fade the entire interior.
        if(b.room.id===s.localRoom)b.until=-1;
        b.inside.material=now<b.until?ghost:paint;
      }
      b.mesh.material=now<b.until?ghost:paint;
      // Infected entering the gate can momentarily pass behind a flank
      // wall. Keep the wall readable unless a player is also behind it.
      if(b.fort!==undefined&&b.mesh.material===ghost&&!(now<b.clearUntil))b.mesh.material=cover;
    }
    for(const r of racks){
      if(fronts[r.i].mesh.material===ghost||fronts[r.j].mesh.material===ghost)r.until=now+150;
      for(const p of rays){
        if(intersects(p,r.x1,r.x2,Math.min(r.z1,r.z2)-12,Math.max(r.z1,r.z2)+12,r.level+24,r.level-74)){
          r.until=now+150;break
        }
      }
      r.mesh.material=now<r.until?ghost:paint
    }
    loot(s.loot||[],time,x,z,[...s.players,...s.zombies]);
    const nearby=p=>{
      if(Math.abs(p.x-x)>1470||Math.abs(p.z-z)>1560)return false;
      const b=fronts[p.building];
      return !b||(b.mesh.material!==ghost&&(p.inside?!b.mesh.visible:b.mesh.visible))
    };
    const extracting=s.station?.kind==='extract';
    const day=s.camp?Stronghold.sky(s.camp,s.wave).day:0;
    if(s.station?.kind==='siege'&&!s.station.done){
      const urgent=s.station.integrity<=50;
      for(const p of sentries){
        if(p.f.x!==s.station.x||p.f.y!==s.station.y||!nearby(p))continue;
        const blink=Math.max(0,Math.cos(time*(urgent?6:4)+p.j*.67))**3;
        glow.point(p.x,p.y,p.z,13+blink*23,urgent?0xff2511:0xffa124,.34+blink*1.48)
      }
    }
    for(const p of lamps)if(nearby(p)){
      let brightness=p.blink?.62+.48*Math.sin(time*5+p.x):.91+.08*Math.sin(time*3+p.x);
      if(p.beat)brightness=.08+Math.max(0,p.beat*Math.sin(time*6))**3*1.74;
      if(p.furnace)brightness=.85+.31*Math.sin(time*7+p.z*11);
      if(p.ramp!==undefined)brightness=.52+Math.max(0,Math.cos(time*4+p.ramp*.68))**4;
      if(day&&!p.blink&&!p.beat&&!p.furnace)brightness*=1-.64*day;
      if(extracting&&p.azimuth!==undefined){
        const sweep=Math.max(0,Math.cos(p.azimuth*2-time*4.5))**6;
        glow.point(p.x,p.y,p.z,49+42*sweep,0x47ffb3,.86+1.4*sweep);
      }else{
        if(s.crisis?.type==='blackout'&&!p.blink&&!p.furnace&&!p.beat&&!p.inside)brightness*=.14;
        glow.point(p.x,p.y,p.z,p.size,p.color,brightness);
      }
    }
    for(const p of fires)if(nearby(p)){
      glow.point(p.x,p.y+6,p.z,95,0xff6021,.8+Math.sin(time*16)*.25);
      for(let j=0;j<24;j++){
        const a=(time*(.74+(j%5)*.13)+j*.387)%1;
        const u=p.x+a*a*21+Math.sin(3*j+time*5)*6,v=p.z+Math.cos(2*j+time*3)*7;
        glow.point(u,p.y+a*(j<17?45:93),v,(j<17?34:5)*(1-a),j%2?0xff4e12:0xffae2b,1.7)
      }
    }
    // Scatter glowing cinders with the wind. Their size and brightness fall
    // as they lift off the roof so they never look like targets on the ground.
    for(const p of fires)if(nearby(p)){
      for(let j=0;j<(low?8:16);j++){
        const f=(time*(.16+.013*(j%5))+j*.382+p.x*.031)%1;
        const wind=f*(164+Math.sin(j*3)*69),a=time*3+j*7;
        glow.point(p.x+wind,p.y+f*146+Math.cos(a)*9,p.z+Math.sin(a*.5)*31,6-4*f,0xff9421,1.8-f)
      }
    }
    for(const list of [fires,puffs])for(const p of list)if(nearby(p)){
      for(let j=0;j<8;j++){
        const f=(time*.31+j/8)%1;
        smoke.point(p.x+89*f*f+Math.sin(f*7)*11,p.y+9+f*174,p.z+12*Math.sin(f*6),34+f*119,0x253038);
      }
    }
  }
  return {root,update};
};
})();
