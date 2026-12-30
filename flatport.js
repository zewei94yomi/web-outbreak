// Canvas fallback for Dock 07. One texel represents two world units, matching
// the original sprite scale. Bake architecture once, then blit the camera crop.
window.makeFlatPort=function makeFlatPort(map){
  'use strict';
  const {W,H,zones,buildings,height}=map,pad=300,tau=2*Math.PI,lamps=[];
  let seed=98762;
  const random=()=> (seed=seed*16807%2147483647)/2147483647;
  function canvas(w,h){
    const layer=document.createElement('canvas');
    layer.width=w;layer.height=h;return layer;
  }
  const sheet=canvas(W/2+pad,H/2+pad);
  let g=sheet.getContext('2d',{alpha:false});
  const roofs=[],fires=[];
  g.scale(.5,.5);g.translate(pad,pad);
  function box(x,y,w,h,c){g.fillStyle=c;g.fillRect(x,y,w,h)}
  function line(x,y,u,v,c,width=2){
    g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.strokeStyle=c;g.lineWidth=width;g.stroke();
  }
  function disk(x,y,r,c,stroke=0){
    g.beginPath();g.arc(x,y,r,0,tau);
    if(stroke){g.strokeStyle=c;g.lineWidth=stroke;g.stroke()}
    else{g.fillStyle=c;g.fill()}
  }
  function stencil(x,y,text,size,col){
    g.font='900 '+size+'px "Arial Black", "PingFang SC", "Microsoft YaHei", sans-serif';
    g.fillStyle=col;g.textAlign='center';g.textBaseline='middle';g.fillText(text,x,y);
  }
  function stripe(x,y,w,h){
    box(x,y,w,h,'#18222c');
    for(let i=3;i<w-h;i+=18)line(x+i,y+h,x+i+h*.8,y,'#dda440',8);
  }
  function pool(x,y,r,color){
    const grad=g.createRadialGradient(x,y,0,x,y,r);
    grad.addColorStop(0,color);grad.addColorStop(1,color.slice(0,7)+'00');
    box(x-r,y-r,r*2,r*2,grad);
  }
  function lamp(x,y,color='#ffad38',r=52){
    pool(x,y,r,color+'61');box(x-5,y-3,10,6,color);
    box(x-3,y-2,6,4,'#fff4c7');lamps.push({x,y,color,r});
  }
  // Harbor edge and water. The yellow lip is the last walkable pixel.
  box(-pad,-pad,W+2*pad,H+2*pad,'#102633');
  for(let i=0;i<5600;i++){
    const x=random()*(W+2*pad)-pad,y=random()*(H+2*pad)-pad;
    if(x>0&&x<W&&y>0&&y<H)continue;
    box(x,y,10+random()*86,2+random()*6,random()>.6?'#68acbd24':'#010b1844');
  }
  function rim(x,y,len,a){
    g.save();g.translate(x,y);g.rotate(a);
    box(-24,-48,len+48,48,'#08141d');box(-24,-32,len+48,32,'#374453');
    g.beginPath();g.rect(0,-48,len,48);g.clip();
    for(let i=0;i<len;i+=120){
      box(i,-36,116,28,'#4a5661');box(i,-36,116,3,'#8c999a');
      stripe(i,-14,116,12);
      box(i+45,-42,24,16,'#111d27');box(i+47,-40,20,8,'#818580');
      if(i%360===0){pool(i+56,-36,90,'#ff991e52');box(i+47,-36,20,4,'#fff3a0')}
    }
    g.restore();
  }
  rim(0,0,W,0);rim(W,0,H,tau/4);rim(W,H,W,tau/2);rim(0,H,H,tau*.75);
  g.save();g.beginPath();g.rect(0,0,W,H);g.clip();
  // Retaining slabs. Height tint and small uphill chevrons below follow the
  // same continuous slopes used for movement speed and weapon range.
  for(let x=0;x<W;x+=200)for(let y=0;y<H;y+=170){
    const n=Math.round(random()*10+height(x+100,y+85)*.065);
    const base=x<W/2?(y<H/2?[55,70,83]:[74,66,61]):y<H/2?[47,68,72]:[64,61,68];
    box(x,y,200,170,'rgb('+base.map(v=>v+n).join(',')+')');
    box(x,y,200,3,'#1b2e38');box(x,y,3,170,'#1b2e38');
    box(x+3,y+3,196,2,'#d1f4ff3b');box(x+3,y+3,2,166,'#d1f4ff3b');
    for(const p of [8,190])for(const q of [8,160])box(x+p,y+q,3,3,'#13202b');
    if(random()<.24)stripe(x+22,y+16,98,12);
  }
  const xs=[...new Set(zones.map(z=>z.x))],ys=[...new Set(zones.map(z=>z.y))];
  function road(x,y,length,width,vertical){
    g.save();g.translate(x,y);if(vertical)g.rotate(tau/4);
    const u=width/2;
    box(0,-u,length,width,'#2b3b47');
    for(const s of [-1,1]){
      box(0,s*u-3,length,6,'#14222e');
      box(0,s*(u-8)-2,length,4,width===178?'#bb8c42':'#8f9691');
      for(let p=25;p<length;p+=300){
        box(p,s*(u-21)-6,58,14,'#0f222e');
        for(let k=2;k<58;k+=6)box(p+k,s*(u-21)-5,2,12,'#58666d');
      }
      for(let k=0;k<180;k++)box(random()*length,s*(u*.55+random()*18),random()*190,random()*5,'#0f131f19');
    }
    for(let p=6;p<length;p+=72)box(p,-2,38,4,'#f2d29869');
    for(let p=210;p<length;p+=140){
      const dh=vertical?height(x,y+p+50)-height(x,y+p-50):height(x+p+50,y)-height(x+p-50,y);
      if(Math.abs(dh)<4)continue;
      const sign=Math.sign(dh);
      for(const s of [-1,1])for(const k of [-8,8]){
        const q=s*u*.45;
        line(p+k,q-13,p+k+sign*11,q,'#ffdd9980',6);line(p+k+sign*11,q,p+k,q+13,'#ffdd9980',6);
      }
    }
    g.restore();
  }
  for(const x of [69,W-69,...xs])road(x,0,H,x===W/2?178:xs.includes(x)?158:123,true);
  for(const y of [69,H-69,...ys])road(0,y,W,y===H/2?178:ys.includes(y)?158:123,false);
  // Soft shading across each ramp. Derive the light from the actual slope.
  function slopeTint(length,vertical){
    const paint=g.createLinearGradient(0,0,vertical?0:W,vertical?H:0);
    const alt=d=>vertical?height(W/2,d):height(d,H/2);
    for(let i=0;i<=100;i++){
      const u=i*length/100;
      const lit=alt(u)*.0014+(alt(u-40)-alt(u+40))*.009;
      paint.addColorStop(i/100,lit>0?'rgba(136,199,218,'+lit+')':'rgba(3,16,28,'+(-lit)+')');
    }
    box(0,0,W,H,paint);
  }
  slopeTint(W,false);slopeTint(H,true);
  function rampSeam(x,y,vertical){
    g.save();g.translate(x,y);if(vertical)g.rotate(tau/4);
    const u=(vertical?x===W/2:y===H/2)?76:66;
    box(-28,-u,56,2*u,'#182731');
    for(let k=-u+14;k<u-12;k+=7)box(-27,k,54,3,'#43525a');
    for(const s of [-1,1]){
      box(s*28-2,-u,4,2*u,'#90a1a4');
      stripe(-26,s*(u-6)-6,52,12);
      for(const t of [-1,1])disk(s*21,t*(u-17),3,'#08141a');
    }
    g.restore();
  }
  for(const y of ys)for(const x of [440,1370,W-1370,W-440])rampSeam(x,y,false);
  for(const x of xs)for(const y of [856,H-856])rampSeam(x,y,true);
  function landing(x,y){
    disk(x,y,224,'#14222d');disk(x,y,215,'#435360');disk(x,y,188,'#364852');
    for(let i=-180;i<200;i+=90){
      const n=Math.sqrt(215*215-i*i);
      line(x+i,y-n,x+i,y+n,'#132532a8',3);line(x-n,y+i,x+n,y+i,'#132532a8',3);
    }
    disk(x,y,187,'#ccd9ce99',5);disk(x,y,147,'#edaa46af',8);
    g.setLineDash([50,14]);disk(x,y,196,'#cfdccda9',4);g.setLineDash([]);
    stencil(x,y+3,'H',165,'#e0e6dbc5');stencil(x,y+87,'D O C K   0 7',21,'#f8ddaac9');
    stencil(x,y-99,zones[0].name,22,'#d6eaeda1');
    for(let i=0;i<12;i++){
      const a=i*tau/12,d=Math.cos(a),s=Math.sin(a);
      disk(x+d*215,y+s*215,10,'#111f26');lamp(x+d*215,y+s*215,'#62dafa',44);
    }
  }
  zones.forEach(({x,y,name},i)=>{
    if(!i){landing(x,y);return}
    box(x-90,y-90,180,180,'#2b3b47');
    for(const s of [-1,1])for(let k=-63;k<=63;k+=18){
      box(x+k-4,y+103*s-13,8,26,'#c7d3c19c');box(x+103*s-13,y+k-4,26,8,'#c7d3c19c');
    }
    const h=Math.round(height(x,y));
    stencil(x,y-24,'0'+(i+1),62,'#e5af5e98');stencil(x,y+21,name,24,'#e2ecdebb');
    stencil(x,y+53,'ALT  '+(h>0?'+':'')+h,17,'#aad6dbb0');
  });
  // Rain streaks in asphalt, wheel scuffs, asphalt cracks and oil patches.
  for(let j=0;j<680;j++){
    let x=random()*W,y=random()*H,a=random()*tau;
    for(let i=0;i<8;i++){
      const u=x+Math.cos(a)*11,v=y+Math.sin(a)*12;
      line(x,y,u,v,'#0a142268');x=u;y=v;a+=random()*1.6-.8;
    }
  }
  for(let k=0;k<230;k++){
    const x=random()*W,y=random()*H,lit=random()>.77?'#eb9b44':'#50c3df';
    pool(x,y,105,'#04102380');
    for(let j=0;j<20;j++){
      const u=x+random()*66,v=y+random()*42;
      box(u,v,random()*35,3,lit+(random()<.12?'57':'17'));
    }
  }
  function shed(w,h,id){
    const roof=h-42;
    box(0,0,w,h,'#0d1b22');
    box(4,5,w-8,h-9,'#3e4d5a');box(7,5,w-14,roof,'#616f76');
    for(let i=10;i<w-10;i+=16){
      box(i,7,5,roof-3,'#44515b');box(i+5,7,3,roof-3,'#839094');
    }
    box(6,6,w-12,4,'#a7b1af');box(4,roof,w-8,8,'#1b2934');
    box(4,roof,w-8,3,'#b2683e');
    for(const x of [16,54]){
      box(x,20,34,46,'#263441');box(x+1,20,32,36,'#889599');disk(x+17,38,14,'#162733');
      for(let k=0;k<6;k++){
        line(x+17,38,x+17+Math.cos(k*tau/6)*12,38+Math.sin(k*tau/6)*12,'#52636b',5);
      }
      disk(x+17,38,4,'#9faaa9');
    }
    stencil(w-52,roof/2,String(id).padStart(2,'0'),38,'#ecede48a');
    const room=map.rooms[id-1],gap=room.door.width/2,bay=room.door.x-room.x+w/2;
    if(room.west){
      box(0,h/2-48,8,96,'#68f7ce');
      box(93,roof/2-23,46,46,'#d5e4d8');
      box(97,roof/2-6,38,12,'#bd4032');box(110,roof/2-19,12,38,'#bd4032');
    }
    box(bay-gap,roof+9,gap*2,34,'#070e12');
    box(bay-gap-8,roof+6,gap*2+16,5,'#9affdd');
    for(const s of [-1,1]){
      const x=bay+s*(gap+4);
      box(x-5,roof+10,10,32,'#1a242c');
      box(x-2,roof+11,4,30,'#62fddc');
      for(let k=1;k<5;k++)box(x+s*17-6,roof+k*8,12,6,k%2?'#ffbd43':'#0f1722');
    }
  }
  function workshop(room){
    const {w,h,door,side,wall,id}=room,gap=door.width/2,bay=door.x-room.x+w/2;
    box(1,1,w-2,h-2,'#101e2a');
    box(side,wall,w-2*side,h-wall,'#344954');
    for(let j=wall;j<h;j+=24)line(side,j,w-side,j,'#182830',2);
    for(let j=w/2-65;j<w-side;j+=32)line(j,wall,j,h,'#182830',2);
    box(0,0,w,wall+4,'#192b3a');box(2,0,w-4,4,'#c49a53');
    box(w/2-33,7,66,11,'#10697c');box(w/2-30,12,60,4,'#9ef6ff');
    pool(w/2,17,80,'#62ddff74');
    for(const s of [-1,1]){
      const u=w/2+s*(w/2-side/2);
      box(u-side/2,8,side,h-16,'#132531');
      for(let i=0;i<4;i++){
        const y=16+i*(h-32)/4;
        box(u-10,y,20,22,'#6d8290');
        box(u-8,y+2,16,15,['#ab5c2f','#336887','#9a9f87'][(id+i)%3]);
        box(u-5,y+7,10,3,'#beb692');
        box(u-11,y+19,22,3,'#ffaa37');
      }
      const a=bay+s*gap;
      box(a-1,wall,2,h-wall,'#cd9e50');
      box(s<0?0:a,h-wall,s<0?a:w-a,wall,'#151f2c');
      box(s<0?0:a,h-4,s<0?a:w-a,4,'#e6a84c');
      box(a-4,h-wall,8,wall,'#7dffdc');
    }
    if(room.west){
      box(0,h/2-48,side,96,'#344954');
      for(const sign of [-1,1])box(0,h/2+sign*49-2,side,4,'#71ffcf');
      for(const n of [16,32,48])for(const sign of [-1,1])line(-n,h/2,-n-9,h/2+sign*16,'#9affe1dc',5);
      box(w/2-7,wall,14,22,'#e3dbcf');
      box(w/2-6,22,12,4,'#c44136');box(w/2-2,18,4,12,'#c44136');
    }
    if(room.ladder){
      const u=w/2+52;
      for(const s of [-1,1])box(u+s*10,-22,3,45,'#dd993f');
      for(let i=-18;i<20;i+=7)box(u-10,i,20,2,'#b8c1b3');
    }
    if(id===5){
      box(w-3,h/2-12,12,24,'#e4a749');box(w+2,h/2-8,5,15,'#ae3c2b');
    }
    const cx=room.cache.x-room.x+w/2,cy=room.cache.y-room.y+h/2;
    box(cx-31,cy-21,62,42,'#0f1b27');
    box(cx-26,cy-18,52,35,'#40586b');
    const roof=canvas(w,h),saved=g;
    g=roof.getContext('2d');shed(w,h,id);g=saved;
    roofs.push({room,roof});
    pool(bay,h+12,92,'#3eecbf66');
    for(const s of [-1,1]){
      stripe(s<0?0:bay+gap,h+4,(s<0?bay:w-bay)-gap,12);
      for(const k of [14,29,44])line(bay,h+k,bay+s*20,h+k+9,'#9affe1dc',6)
    }
  }
  function container(w,h,id){
    g.save();
    if(h>w){g.translate(w,0);g.rotate(tau/4);[w,h]=[h,w]}
    const tint=['#a75237','#35758b','#9a7040'][id%3];
    box(4,4,w-8,h-8,tint);box(4,h-19,w-8,16,'#0b10184f');
    for(let x=12;x<w-12;x+=14){
      box(x,8,5,h-31,'#f4f8ea36');box(x+5,8,4,h-31,'#1a131950');
      box(x,h-16,6,10,'#1a131967');
    }
    box(4,4,w-8,3,'#fff8de69');box(4,h-21,w-8,3,'#101821');
    stripe(w-53,12,43,10);
    for(const x of [6,w-13])for(const y of [6,h-13])box(x,y,7,7,'#879697');
    g.restore();
  }
  function tank(w){
    const x=w/2,y=x-9,r=x-13;
    disk(x,y+15,r,'#414850');disk(x,y+9,r,'#ab5235');disk(x,y+5,r,'#263544');
    disk(x,y,r,'#849397');disk(x,y,r-6,'#394752',3);disk(x,y,r-13,'#77888c');
    line(x-r*.6,y-r*.6,x+r*.6,y+r*.6,'#9caaab',3);disk(x,y,11,'#41525d');disk(x,y-2,7,'#a2adb0');
    for(let k=0;k<12;k++)disk(x+Math.cos(k*tau/12)*(r-10),y+Math.sin(k*tau/12)*(r-10),2,'#313e48');
    for(let i=0;i<7;i++)box(x-7,y+r-16+i*5,14,2,'#bf9951');
  }
  function mast(w){
    box(5,5,w-10,w-10,'#485869');box(10,10,w-20,w-20,'#29343d');
    const x=w/2;
    for(const u of [12,w-12])for(const v of [12,w-12]){
      box(u-6,v-6,12,12,'#899199');line(x,x,u,v,'#bd6139',10);line(x,x,u,v,'#e2dfcd',4);
    }
    disk(x,x,21,'#101f2c');disk(x,x,17,'#a7b5b9');disk(x,x,12,'#5c6c7a');
    line(x,x,x,10,'#e6dbc4',6);line(x-14,19,x+14,19,'#bec3c3',6);
    disk(x,11,7,'#502735');box(x-3,8,6,6,'#ff906b');
  }
  function wreck(w,h){
    const medic=w>h,base=medic?'#dbd7bf':'#55624e',len=Math.max(w,h);
    g.save();
    if(!medic){g.translate(0,h);g.rotate(-Math.PI/2)}
    for(const u of [21,len-28,len-57]){
      box(u-9,0,18,11,'#0a1219');box(u-9,60,18,10,'#0a1219');
    }
    box(4,6,len-8,59,base);
    box(30,7,16,57,'#102334');box(32,9,5,50,'#314657');
    box(62,6,6,59,'#1c2a31');
    if(medic){
      box(90,30,49,11,'#ae3e25');box(109,13,11,46,'#ae3e25');
      box(47,12,12,20,'#86def7');box(47,39,12,20,'#f16031')
    }else{
      disk(89,35,23,'#293630');disk(89,35,16,'#617459');
      box(24,31,64,8,'#0d1115');
      for(let j=0;j<5;j++)box(116+j*6,12,4,45,'#263437')
    }
    g.restore()
  }
  // Match the collision footprint of each gate, including the narrow dry
  // crossing between the lock chambers. No WebGL resources are needed here.
  for(const f of map.forts){
    const tone=['#ffbe5c','#73fff3','#ff9364'][f.id];
    g.save();g.translate(f.x,f.y);
    disk(0,0,72,'#121e2abf');disk(0,0,69,tone,4);
    stencil(0,-10,'0'+(f.id+1),62,tone);stencil(0,35,f.name,20,'#f1e5cc');
    if(f.id===1)g.rotate(-Math.PI/2);
    if(f.id===0){
      for(const s of [-1,1]){
        for(let j=0;j<25;j++)box(102*s-35,-474+j*18,70,7,'#463c32');
        for(const q of [-23,23])box(102*s+q,-480,4,437,'#87929b')
      }
    }else{
      box(-59,-365,118,280,'#172330');
      for(let j=0;j<19;j++)box(-58,-361+j*15,116,10,f.id===1?'#415d66':'#4e3731');
      for(const sign of [-1,1])box(sign*51-2,-365,4,280,tone)
    }
    for(const v of [-108,-134,-160])for(const sign of [-1,1])line(sign*23,v,0,v-12,tone,6);
    g.restore();
  }
  for(const q of map.fortWalls){
    const {x,y,w,h,fort}=q,l=x-w/2,n=y-h/2;
    box(l-6,n+5,w+5,h+4,'#060f1c99');
    box(l,n,w,h,'#141e26');
    if(fort===0){
      box(l+5,n+5,w-10,h-10,'#98422a');
      for(let j=0;j<5;j++)box(l+11+j*15,n+8,6,h-16,'#542820');
      if(h>w){
        box(l+5,n+h-66,w-10,56,'#b25533');stencil(x,n+h-36,'07',25,'#ddd7bc');
        box(l+9,n+h-17,w-18,9,'#101d2a');
        for(const s of [-1,1])lamp(x+s*28,n+h-6,'#ffcd76',65);
      }else fires.push({x:x+18,y});
    }else if(fort===1){
      box(l+5,n+4,w-10,h-8,'#154151');
      for(let j=0;j<52;j++)box(l+6+random()*(w-24),n+random()*(h-5),11,2,'#a5eeff4a');
      for(let a=n+8;a<n+h;a+=39)for(const s of [-1,1])disk(x+s*(w/2-5),a,5,'#b67443');
      const end=y<2060?n+h:n;
      stripe(l,end-6,w,12);
      for(const s of [-1,1])lamp(x+s*(w/2-6),end,'#72f6fb',68);
      if(y>2060){
        box(x-21,y-74,42,147,'#e6ac53');box(x-19,y-70,38,139,'#43515b');
        box(x-16,y-47,32,46,'#e4e0c0');box(x-11,y-20,22,9,'#162431');
        lamp(x-6,y-48,'#ff6038',48)
      }
    }else{
      for(let j=0;j<4;j++){
        const v=n+(j+.5)*h/4;
        disk(x,v,24,'#633323');disk(x,v,17,'#ff692f');disk(x,v,9,'#ffd463');
        for(let k=-1;k<=1;k++)box(x+8*k-2,v-17,4,34,'#262832');
        pool(x,v,63,'#ff781b88');
      }
      fires.push({x,y:y+53})
    }
  }
  buildings.forEach(({x,y,w,h,kind,height},id)=>{
    const q=height*.43,L=x-w/2,N=y-h/2;
    g.save();g.translate(L,N);
    g.beginPath();g.moveTo(0,0);g.lineTo(-q,q);g.lineTo(-q,h+q);g.lineTo(w-q,h+q);g.lineTo(w,h);
    g.fillStyle='#050f1c73';g.fill();
    g.lineWidth=2;g.strokeStyle='#d3c9b68c';g.strokeRect(-7,-7,w+14,h+14);
    if(kind!=='warehouse')stripe(0,h+4,Math.min(w,105),12);
    box(0,0,w,h,'#0e1a24');
    if(kind==='warehouse')workshop(map.roomAt(x,y));
    else if(id===1||id===3)wreck(w,h);
    else if(kind==='container')container(w,h,id);
    else if(kind==='tank')tank(w);
    else mast(w);
    g.restore();
    if(kind==='tower')lamp(x,N+11,'#ff6038',56);
    if(kind==='warehouse'){
      const {door}=map.roomAt(x,y);
      for(const s of [-1,1])lamp(door.x+s*(door.width/2+3),N+h,'#66ffcd',39);
    }
    if(kind==='container'&&id===1){
      lamp(x-32,y-13,'#55baff',78);lamp(x-32,y+13,'#ff6038',78);
    }else if(kind==='container'&&(id%3===1||id===3)){
      const u=x+w*.33,v=y+h*.27;
      pool(u,v,74,'#ff4b1c8d');lamp(u,v,'#ff862e',56);
      fires.push({x:u,y:v})
    }
  });
  // Tile grain is small and repeatable. Avoid CPU reads of the world texture.
  const tile=canvas(256,256),tc=tile.getContext('2d'),grain=tc.createImageData(256,256);
  for(let i=0;i<grain.data.length;i+=4){
    const v=random()>.6?255:0;
    grain.data[i]=grain.data[i+1]=grain.data[i+2]=v;grain.data[i+3]=random()*(v?13:32);
  }
  tc.putImageData(grain,0,0);
  g.scale(2,2);box(0,0,W/2,H/2,g.createPattern(tile,'repeat'));g.restore();
  const halos=new Map();
  for(const {color} of lamps){
    if(halos.has(color))continue;
    const tex=canvas(64,64),ctx=tex.getContext('2d'),grad=ctx.createRadialGradient(32,32,0,32,32,32);
    grad.addColorStop(0,color+'cc');grad.addColorStop(.34,color+'52');grad.addColorStop(1,color+'00');
    ctx.fillStyle=grad;ctx.fillRect(0,0,64,64);halos.set(color,tex);
  }
  // The roof is the only changing layer. A chest stays hidden under a roof
  // until somebody approaches the loading bay or steps into the room.
  function chest(c,q,t){
    c.save();c.translate(q.x,q.y);
    const supply=q.stock==='med'?'#69f4a5':q.stock==='scrap'?'#d799ff':'#ffc354';
    c.fillStyle='#0e141d';c.fillRect(-23,-16,46,36);
    c.fillStyle=q.opened?'#687b81':q.alarm?'#ee432a':supply;c.fillRect(-20,-14,40,28);
    c.fillStyle='#233640';c.fillRect(-15,-11,30,22);
    if(q.opened){
      c.fillStyle='#111d23';c.fillRect(-13,-10,26,18);
      c.fillStyle='#63747b';c.fillRect(-21,-24,42,9);
      if(q.weapon){
        c.fillStyle='#61e4fe';c.fillRect(-12,-4,17,5);c.fillRect(-5,0,5,6);c.fillRect(4,-3,9,3)
      }
    }else if(q.alarm){
      c.fillStyle='#fff1a6';c.fillRect(-2.5,-9,5,11);c.fillRect(-2.5,5,5,4);
      c.globalAlpha=.72+.28*Math.cos(t*.006);
      c.strokeStyle='#ff5e39';c.lineWidth=3;c.strokeRect(-25,-19,50,40);
      c.globalCompositeOperation='lighter';
      for(const s of [-1,1]){
        c.drawImage(halos.get('#ff6038'),s*21-27,-27,54,54);
        c.fillStyle='#ff4426';c.fillRect(s*18-2,-11,4,22)
      }
    }else{
      c.fillStyle='#ffefb5';
      if(q.stock==='ammo'){
        for(const x of [-8,0,8]){
          c.fillRect(x-2,-6,4,11);c.fillRect(x-2,7,4,2);c.fillRect(x-1,-9,2,3);
        }
      }else if(q.stock==='scrap'){
        c.save();c.rotate(-.61);c.fillRect(-11,-2,20,4);
        for(const sign of [-1,1])c.fillRect(6,sign*3-2,7,4);
        c.fillRect(-12,-3,6,6);c.restore();
      }else{c.fillRect(-9,-3,18,6);c.fillRect(-3,-9,6,18)}
      c.fillStyle='#80ffee';c.fillRect(-5,12,10,4);
      c.globalAlpha=.68+.27*Math.sin(t*.004);
      c.strokeStyle=supply;c.lineWidth=2;c.strokeRect(-25,-19,50,40)
    }
    c.restore()
  }
  return function render(c,cx,cy,hw,hh,t,wave,s={}){
    const l=Math.floor((cx-hw)/2)*2,n=Math.floor((cy-hh)/2)*2;
    const w=Math.ceil(hw)+1,h=Math.ceil(hh)+1;
    c.drawImage(sheet,(l+pad)/2,(n+pad)/2,w,h,l,n,w*2,h*2);
    const sky=s.camp&&Stronghold.sky(s.camp,wave);
    if(sky){
      c.save();
      c.globalCompositeOperation='lighter';
      c.globalAlpha=sky.day*.32;
      c.fillStyle='#694722';c.fillRect(l,n,w*2,h*2);
      c.globalAlpha=sky.dusk*.42;
      c.fillStyle='#c95620';c.fillRect(l,n,w*2,h*2);
      c.globalCompositeOperation='source-over';
      c.globalAlpha=sky.night*.54;
      c.fillStyle=sky.eclipse?.wash||'#06142b';c.fillRect(l,n,w*2,h*2);
      c.restore()
    }
    if(s.crisis?.type==='blackout'||s.crisis?.type==='acid'){
      c.save();
      c.fillStyle=s.crisis.type==='blackout'?'#01102586':'#4260103d';
      c.fillRect(l,n,w*2,h*2);
      c.restore()
    }
    for(const q of s.loot||[])if(Math.abs(q.x-cx)<hw+30&&Math.abs(q.y-cy)<hh+30)chest(c,q,t);
    for(const {room,roof} of roofs){
      const {x,y,w,h,door}=room;
      if(Math.abs(x-cx)>hw+w/2||Math.abs(y-cy)>hh+h/2)continue;
      const inside=p=>Math.abs(p.x-x)<=w/2&&Math.abs(p.y-y)<=h/2;
      if((s.players||[]).some(p=>p.connected!==false&&(inside(p)||
        (room.west&&Math.abs(p.y-y)<=100&&Math.abs(p.x-room.west.x)<=126)||
        (p.y>=door.y&&p.y<=door.y+126&&Math.abs(p.x-door.x)<=door.width/2+58))))continue;
      if((s.zombies||[]).some(inside)||(s.drops||[]).some(inside)||(s.fields||[]).some(inside))continue;
      c.drawImage(roof,x-w/2,y-h/2,w,h);
    }
    if(!t)return;
    c.save();c.globalCompositeOperation='lighter';
    for(const {x,y,r,color} of lamps){
      if(Math.abs(x-cx)>hw+r||Math.abs(y-cy)>hh+r)continue;
      c.globalAlpha=(.35+.28*Math.cos(t*(color==='#ff6038' ? .008 : .003)+x*.007+y*.01))*(1-.58*(sky?.day||0));
      c.drawImage(halos.get(color),x-r,y-r,r*2,r*2);
    }
    for(const {x,y} of fires){
      if(Math.abs(x-cx)>hw+84||Math.abs(y-cy)>hh+84)continue;
      for(let k=0;k<14;k++){
        const p=(t*.00087+k*.397)%1;
        c.globalAlpha=1-p;c.fillStyle=k%2?'#ffad41':'#ff5924';
        c.fillRect(x+8*Math.sin(k+t*.007)+23*p*p,y-4-p*(k<8?24:53),k<8?6:3,k<8?11:3)
      }
    }
    if(sky&&!sky.night&&s.crisis?.type!=='acid'){c.restore();return}
    if(sky?.eclipse?.ash&&!['acid','blackout'].includes(s.crisis?.type)){
      for(let i=0;i<58;i++){
        const k=(t*.000197+i*.261)%1;
        c.globalAlpha=.93*sky.night*Math.sin(Math.PI*k);
        c.fillStyle=i%2?'#ff6e25':'#ffcd6c';
        c.fillRect(l+(i*541+99*k)%(2*hw),n+(i*517+188*(1-k))%(2*hh),2,3)
      }
      c.restore();return
    }
    c.globalAlpha=.4;c.strokeStyle='#a0e2ff4a';c.lineWidth=1.3;c.beginPath();
    for(let i=0;i<48+Math.min(wave,5)*8;i++){
      const x=l+((i*937+1700-t*.12)%(2*hw)+2*hw)%(2*hw);
      const y=n+(i*83+t*(.41+(i%7)*.014))%(2*hh);
      c.moveTo(x,y);c.lineTo(x-5,y+16);
    }
    c.stroke();c.restore();
  };
};
