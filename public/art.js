/* Original sprite atlas & 2D camera. All geometry is in simulation units. */
(function(){
'use strict';
const $ = id=>document.getElementById(id), TAU=Math.PI*2;
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const colors=['#ffb442','#60e0ed','#dc92ff','#a5ec61'];
const shadow=['#bc4023','#285fba','#8441a2','#449253'];
for(let i=0;i<28;i++){
  const particle=document.createElement('i'),r=Math.random;
  particle.style.cssText='left:'+100*r()+'%;top:'+(55+60*r())+'%;width:'+(1+r()*3)+'px;height:3px;animation-delay:-'+r()*12+'s;animation-duration:'+(4+r()*7)+'s';
  $('embers').appendChild(particle);
}

// All actors are painted once at native pixel resolution. The same portraits
// are used in the lobby, on the squad panel and in the field.
const ink='#07131c',paper='#fff5ce';
const palette={k:ink,f:'#ffce98',s:'#c97c55',d:'#894346',w:paper,t:'#443036',b:'#271e28',
  h:'#885144',r:'#fa5b30',l:'#ffbd54',y:'#db752b',m:'#71888d',g:'#3b515e',v:'#183144',
  o:'#bcd6ce',u:'#30dee6',i:'#4280a3',n:'#19435b',e:'#eef7e5',a:'#52dba6'};
const faces={
  assault:[
    '     kk  kkk    kk   ',
    '    khhkkhhhkkkkhk   ',
    '  kkhhhhhttthhhtbkk  ',
    ' khhhhttthttttttttkk ',
    ' khtttttttttbbtbbtbk ',
    'khhtttbbttbbkbbbkbbkk',
    'khttbbtbkbbkffbkfbbk ',
    ' kbbbbbkkbkfffffkfk  ',
    ' kbbbbbbbbbbbbbbbbk  ',
    ' kyyylllllllllllllk  ',
    ' kdddyyyyyyyyyyyyyk  ',
    ' kggkkssffkkkkffkkk  ',
    ' kvmmksfffeeekffgek  ',
    ' kvggkssffeeekfffek  ',
    ' kkvkkssffffffffffk  ',
    '   kddsssffffsssfk   ',
    '    kddssssfddddsk   ',
    '     kkddsssssssk    ',
    '       kkkkkkkkk     '
  ],
  medic:[
    '        kkkkkkkk     ',
    '     kkkoeeeeeeekk   ',
    '    koeeeeeerrreeek  ',
    '   koeeeeeeerrreeek  ',
    '  koeeeeeerrrrrrrek  ',
    '  koeeeeeerrrrrrrek  ',
    '  koeeeeeeeerrreeek  ',
    ' kkoooeeeeeerrreeekk ',
    ' khaaaaaaaaaaaaaaaak ',
    ' khthhttkffssssskhkk ',
    ' khttbbkkkfffffffk   ',
    ' khtbbkssffkkkffkkk  ',
    ' khtfskssfeekfffeek  ',
    ' kbtsskkffeekffffek  ',
    ' khttbkaaaeeeeeeaak  ',
    'khhttbknnaaaaooook   ',
    'khttbkkaannnnaaak    ',
    ' kbbk  kknnnaaak     ',
    '  kk     kkkkkk      '
  ],
  engineer:[
    '        kkkkkk       ',
    '     kkkfflllykkk    ',
    '    kfllyflllylllk   ',
    '   kflllyflllyylllk  ',
    '  kflllyyflllyyyllyk ',
    '  kllllllyllyyyyllyk ',
    '  kyyyyyyyyyyyyyyyyk ',
    ' kfllllllllllllllllkk',
    ' kddyyyyyyyyyyyyyyyyk',
    ' kbbtbbbkssssssskkkk ',
    ' kgggkkkkkkkkkkkkkkk ',
    ' kvvmkkguuuugkguuuuk ',
    ' kvugkkueeuuukunuuuk ',
    ' kvvgkkuiiiinkuiiiik ',
    '  kkkdsnnnnnsfnnnnk  ',
    '    ktssfffsssssffk  ',
    '    kbtsshtttttttk   ',
    '     kbbttthhhhtk    ',
    '       kkkkkkkkk     '
  ],
  guard:[
    '      kkkkkkkkkk     ',
    '    kkoooomgggmmkk   ',
    '   kommggmmgggmmmgk  ',
    '  komggggmmggggmmggk ',
    '  kmggvvvmmvvvvmgggk ',
    ' kmgvvvvvggvvvvvvgvk ',
    ' kmgvgkkkkkkkkkkkkkk ',
    ' kgvkkmmgggggggggggkk',
    ' kggkkvvvvvvvvvvvvvvk',
    ' kmgvkrrrrrrrrrrrrrrk',
    ' kmgvkrllleellllleelk',
    ' kvvvkkdrrrrrrrrrrrk ',
    ' kvkgggkkkkkkkkkkkk  ',
    ' kvkvmggggggmmmmmkk  ',
    '  kkvgggvkkmgvgvgvk  ',
    '    kvvvkkkmvkvkvkk  ',
    '     kgggvvgvkvkvk   ',
    '      kkggvvggggk    ',
    '        kkkkkkkk     '
  ]
};
function sprite(w,h,paint){
  const img=document.createElement('canvas');
  img.width=w;img.height=h;
  const g=img.getContext('2d');
  const rect=(x,y,a,b,color)=>{g.fillStyle=color;g.fillRect(x,y,a,b)};
  const bitmap=(x,y,rows,pal=palette)=>rows.forEach((row,j)=>{
    for(let i=0;i<row.length;i++)if(row[i]!==' ')rect(x+i,y+j,1,1,pal[row[i]]);
  });
  paint(rect,bitmap,g);
  return img;
}
function hero(role,slot){
  return sprite(24,28,(rect,bitmap)=>{
    const col=colors[slot],lo=shadow[slot],heavy=role==='guard',medic=role==='medic';
    const armor=medic?'#dfebe2':role==='engineer'?'#b06e3a':heavy?'#53637d':'#8e935e';
    const shade=medic?'#4e998d':role==='engineer'?'#634646':heavy?'#343651':'#425151';
    rect(3,18,19,9,ink);rect(4,18,16,8,shade);rect(6,21,14,3,armor);
    rect(9,22,1,4,ink);rect(15,22,1,4,ink);rect(18,21,1,5,ink);
    rect(heavy?0:1,17,heavy?10:7,9,ink);
    rect(heavy?1:2,18,heavy?8:5,6,shade);
    rect(heavy?1:2,18,heavy?8:5,2,armor);
    rect(heavy?1:2,20,heavy?8:5,2,col);
    if(medic){rect(2,20,5,5,'#e24037');rect(4,20,1,5,paper);rect(2,22,5,1,paper)}
    if(heavy){
      rect(18,16,6,9,ink);rect(19,17,4,6,shade);rect(19,17,4,2,armor);
      for(let x=10;x<=16;x+=2)rect(x,22,1,3,'#faac48');
    }
    if(role==='engineer'){rect(0,10,2,8,ink);rect(0,9,2,3,'#52efff')}
    bitmap(1,0,faces[role]);
    rect(6,18,14,3,ink);rect(7,18,12,2,lo);rect(6,17,7,3,col);
    rect(10,20,6,2,col);rect(9,18,4,1,paper);
  });
}
const heroes={};
for(const role of Object.keys(faces))heroes[role]=colors.map((_,i)=>hero(role,i));
function portrait(canvas,role,slot=0){
  const g=canvas.getContext('2d');
  g.clearRect(0,0,canvas.width,canvas.height);g.imageSmoothingEnabled=false;
  g.drawImage((heroes[role]||heroes.assault)[slot]||heroes.assault[0],0,0,24,24,0,0,canvas.width,canvas.height);
}



const infected=[
  '     kkkkk       ',
  '   kkhhhhhk kk   ',
  '  khhhbbkkhkhhk  ',
  ' kbbsbsddbbhhhhk ',
  ' kbsssfsdfssbbbk ',
  ' kbsffffffffffsk ',
  '  ksfffsssfffffk ',
  '  kssskkkkfsfkkk ',
  ' ksfskkrrrkkfkrk ',
  ' kssskkrlrkkfkek ',
  ' kbbssssssffssfk ',
  '  kbbssfffsddkkk ',
  '   kggssskkkkkkk ',
  '  kgggsskkewkwk  ',
  ' kggvvgggkdrdkk  ',
  ' kgmmvvgggkkk    ',
  ' kgmmgvgggggk    ',
  ' kggvgvvdgggk    ',
  ' kssvvgggvvgk    ',
  ' kksssvvvgvvk    ',
  '  kkkkkkkkkkk    '
];
const infectedPalette={
  normal:{...palette,h:'#637349',b:'#2d432c',s:'#68905c',f:'#bdd780',r:'#ff3216',g:'#496465',d:'#812f28'},
  fast:{...palette,h:'#ff9746',b:'#7e332b',s:'#bc7640',f:'#edbd68',g:'#b7462c',v:'#582034',m:'#ed813a'},
  tank:{...palette,h:'#b03652',b:'#673452',s:'#91597b',f:'#ccb1ba',g:'#654e7c',v:'#2f243d',m:'#9f759f'},
  spitter:{...palette,h:'#f7ff5d',b:'#839f20',s:'#a1b82f',f:'#d8e95f',g:'#52654a',v:'#27423a',m:'#8fb23f'}
};
function infectedSprite(type){
  const p=infectedPalette[type];
  return sprite(24,26,(rect,bitmap)=>{
    const heavy=type==='tank',fast=type==='fast',spit=type==='spitter';
    const x=fast?6:4;
    bitmap(x,4,infected,p);
    if(heavy){
      rect(3,15,18,11,ink);rect(3,16,16,8,p.v);rect(6,16,12,5,p.g);
      for(let j=0;j<3;j++)rect(12,17+2*j,6,1,p.m);
      rect(0,12,10,10,ink);rect(1,13,8,8,p.g);rect(1,13,8,2,p.m);rect(1,16,8,2,'#c74759');
      rect(2,10,2,6,ink);rect(3,10,1,4,p.f);rect(6,9,2,6,ink);rect(7,9,1,4,p.f);
      rect(7,4,14,2,ink);rect(6,5,14,3,p.v);rect(5,6,16,2,p.m);rect(12,5,3,4,p.h);
    }else if(fast){
      for(let j=0;j<4;j++){
        rect(2+j*2,4+j,8,2,ink);rect(4+j*2,5+j,7,1,p.h);
        rect(1+j*2,14+j,6,2,p.g);rect(3+j*2,14+j,3,1,p.m);
      }
    }else if(spit){
      for(const [x,y,r] of [[5,9,4],[3,14,3],[9,3,3],[16,3,2],[8,18,3]]){
        rect(x-r,y-r,r*2,r*2,ink);rect(x-r+1,y-r+1,r*2-2,r*2-2,p.b);
        rect(x-r+1,y-r+1,r,r,p.h);rect(x-r+1,y-r+1,1,1,paper);
      }
      rect(13,17,8,5,ink);rect(14,18,6,3,p.b);rect(16,18,3,2,p.h);rect(19,19,1,5,p.f);
      rect(12,12,3,2,p.h);rect(18,12,2,2,p.h);
    }
  });
}
function tyrant(enraged){
  const p={...palette,b:'#582539',g:'#762432',s:'#bd3c3b',h:'#fc6841',l:enraged?'#fff49d':'#ffbe52',
    f:enraged?'#ffcc69':'#ffe0ba',r:enraged?'#ffb117':'#ff3528'};
  return sprite(36,36,(rect,bitmap)=>{
    // An infected riot suit. The jaw and three bone spurs remain visible in a crowd.
    rect(4,14,30,21,ink);rect(5,16,28,17,p.b);rect(10,19,20,12,p.g);
    for(let i=0;i<3;i++){
      rect(12,22+3*i,18,2,p.b);rect(13,22+3*i,15,1,p.s);
      rect(24,21+3*i,5,2,p.h);
    }
    rect(6,32,24,3,ink);
    for(let i=0;i<5;i++)rect(10+i*4,31,3,3,p.v);
    for(let i=0;i<3;i++){
      const x=i*7+5,y=i===1?0:4;
      rect(x,y,3,7,ink);rect(x+1,y+2,1,4,p.f);
      rect(x,y+5,5,6,ink);rect(x+1,y+5,3,5,p.h);
      rect(x-1,y+10,7,7,ink);rect(x,y+11,5,6,p.s);
    }
    bitmap(12,4,[
      '        kkkkkkkkkk    ',
      '     kkksrrsshssssk   ',
      '    kssskssssssssssk  ',
      '   kshssgsggsghhsssk  ',
      '  ksghssghhhhhfhhsshk ',
      '  kgggghhsssshhhfhhhk ',
      '  kgbbsbhhhsgsshsssssk',
      '  kbgbbbggssggggsggggk',
      '  kbgssgkkkkkkgggkkkkk',
      '  kgggggkrrllrkkgkllrk',
      '  kbbgggkkllllkghklllk',
      '   kbbghhrkkkrgshkrkkk',
      '    kbgshhsshhhkkhhsk ',
      '     kghshsggghffhhhk ',
      '     kghffhkkkkkkkkkk ',
      '    kbshhkkffkfkkffk  ',
      '    kgsfhkkkfkgggfkk  ',
      '    kbshhkgggssgggk   ',
      '     kgshhkffkfkffk   ',
      '      kgsghhssssggk   ',
      '       kkgsgsggsgk    ',
      '         kkkkkkkk     '
    ],p);
    bitmap(0,13,[
      '   kkkkkkkkkk  ',
      '  kmmmmmmmmmkk ',
      ' kmgmmmmgggggkk',
      'kmggggggggvvvgk',
      'kmggvvvvvvvvgvk',
      'kggvksrrhhrskvk',
      'kgvksrrlllhhgkk',
      'kvvksrhlfflhgkk',
      'kvvksrrlllhhgkk',
      'kvvgksrrhhrskvk',
      'kkgvvkkkkkkvvkk',
      ' kkmggggggggkk ',
      '  kkkkkkkkkkk  '
    ],p);
    if(enraged){
      rect(13,3,2,6,p.l);rect(12,8,1,4,p.r);
      rect(8,25,3,5,p.s);rect(10,25,1,4,p.l);
      for(let i=0;i<3;i++)rect(23,21+3*i,5,1,p.l);
    }
  });
}
const hordes={boss:tyrant(false),rage:tyrant(true)};
for(const type of Object.keys(infectedPalette))hordes[type]=infectedSprite(type);


const weaponColor={assault:'#ffb449',medic:'#75ffbb',engineer:'#65d9ff',guard:'#ff7357',turret:'#6effea'};
const guns={};
for(const [role,len] of Object.entries({assault:19,medic:15,engineer:23,guard:18})){
  guns[role]=sprite(len+3,10,rect=>{
    const tint=weaponColor[role];
    rect(1,3,len,4,ink);rect(0,2,12,6,ink);rect(2,3,9,1,'#b0c3bc');
    rect(4,4,8,2,'#4a6167');rect(12,4,len-11,1,'#828c8d');
    rect(len-2,2,3,5,ink);rect(0,6,4,3,'#d57c51');rect(1,6,3,2,'#ffd493');
    if(role==='engineer'){
      rect(1,0,9,3,ink);rect(3,1,6,1,'#6e98ac');rect(9,0,1,2,tint);rect(6,6,3,4,ink);
      rect(9,4,9,1,tint);rect(13,2,5,1,'#dcece9');rect(21,3,2,1,tint);
    }else if(role==='guard'){
      rect(1,1,18,4,ink);rect(5,2,11,1,'#80909e');rect(8,4,8,1,tint);rect(4,3,5,1,'#a45432');
      rect(7,6,7,2,'#f1a535');rect(7,7,7,1,'#a34a25');
    }else{
      rect(5,6,3,4,ink);rect(6,6,2,3,'#344657');rect(3,1,4,2,ink);rect(5,1,2,1,tint);
      rect(10,4,4,1,tint);if(role==='medic')rect(2,3,6,2,'#d1eadf');
    }
    rect(9,6,3,2,'#ffcd90');rect(9,7,2,1,'#ba694e');
  });
}
const canvas=$('world'),c=canvas.getContext('2d',{alpha:false});
let arena,port,dpr=1,scale=1,zoom=1,W=1,H=1,cx=0,cy=0,meX=0,meY=0,flash=0,shake=0,tick=0;
let live=new Map(),effects=[],vignette,skills;
let motion=!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const splats=[],hits=new Map(),recoil=new Map();
function resize(){
  W=innerWidth;H=innerHeight;
  // Cap the backing texture on high-DPI desktop displays and tablets.
  dpr=Math.min(2,devicePixelRatio||1,Math.sqrt(4608000/(W*H)));
  canvas.width=W*dpr;canvas.height=H*dpr;
  scale=zoom*Math.max(W/1550,H/1210,Math.min(W,H)/(Math.min(W,H)<620?515:700));
  const ring=Math.max(W,H)*.61;
  vignette=c.createRadialGradient(W/2,H/2,Math.min(W,H)*.27,W/2,H/2,ring);
  vignette.addColorStop(0,'#00141a00');vignette.addColorStop(1,'#010914a3');
  c.imageSmoothingEnabled=false;
}
// Screen-space picks are hints. Resolve a covered or overlapping target on
// the host first. A click on a rear head cannot turn into a front headshot.
const parts=['body','head','legs'];
function findZone(x,y,s,id,projectPart){
  const me=s.players.find(p=>p.id===id);
  if(!me||!me.hp||me.mounted||me.weapon==='frag')return;
  let best=Infinity,choice;
  for(const z of s.zombies){
    if(z.vessel||!z.hp||Math.abs(z.x-me.x)>800||Math.abs(z.y-me.y)>800)continue;
    for(const zone of parts){
      const [u,v,r]=projectPart(z,zone);
      const dx=x-u,dy=y-v;
      const score=(dx*dx+dy*dy)/(r*r);
      if(score<1&&score<best){
        best=score;
        choice={id:z.id,zone,dx:z.x-me.x,dy:z.y-me.y};
      }
    }
  }
  return choice;
}
function aimedPart(input,p,z){
  if(p.mounted||p.weapon==='frag'||z.hostile||z.vessel||p.settling&&input.zone==='head'||
    input.zoneTarget!=null&&input.zoneTarget!==z.id)return 'body';
  return input.zone||'body';
}
function zoneSight(c,x,y,r,zone,fire){
  if(zone==='body')return Charts.reticle(c,x,y,r,fire);
  const head=zone==='head',color=head?'#ff9f65':'#80e2ff';
  const a=clamp(r*.69,8,27)+(fire?0:2),b=a*.55;
  c.save();c.translate(x,y);
  c.beginPath();
  if(head){
    for(let i=0;i<4;i++){
      c.rotate(Math.PI/2);
      c.moveTo(a*.94,-a*.34);c.arc(0,0,a,-.35,.35);
      c.moveTo(a-2,0);c.lineTo(a+4.5,0);
    }
  }else for(const side of [-1,1]){
    c.moveTo(side*(a-4),-b);c.lineTo(side*a,-b);c.lineTo(side*a,b);c.lineTo(side*(a-4),b);
    c.moveTo(side*(a+4),0);c.lineTo(side*(a-2),0);
  }
  c.lineWidth=4;c.strokeStyle='#07131ec9';c.stroke();
  c.lineWidth=1.7;c.strokeStyle=color;c.stroke();
  c.beginPath();c.arc(0,0,fire?2.1:1.65,0,TAU);
  c.fillStyle=fire?'#fff4cf':color;c.strokeStyle=ink;c.lineWidth=1.65;c.stroke();c.fill();c.restore();
}
function contact(e){
  if(e.type==='deflect')return '格挡';
  if(e.zone==='head')return e.type==='kill'?'爆头':'头部';
  if(e.cripple)return '击倒';
  if(e.blast)return '击飞';
  return e.zone==='legs'?'腿部':'';
}
function flatPoint(z,zone){
  const d=z.r/(z.type==='boss'?15:10),face=Math.cos(z.a)<0?-1:1;
  const x=zone==='head'?2:0,y=zone==='head'?(z.type==='boss'?-16:-9):zone==='legs'?8:0;
  if(z.crawl){
    const along=zone==='head'?10:zone==='legs'?-10:0;
    return [z.x+d*face*along,z.y+d*(zone==='head'?1:6)-(z.lift||0)*.72];
  }
  const kneel=z.kneel?clamp((.72-z.kneel)*7,0,1):0;
  return [z.x+x*d*face,z.y+d*(y+(zone==='legs'?0:6*kneel))-(z.lift||0)*.72];
}
function pickZone(x,y,s,id){
  return findZone(x,y,s,id,(p,zone)=>{
    const z=live.get(p.id)||p,[u,v]=flatPoint(z,zone);
    return [W/2+(u-cx)*scale,H/2+(v-cy)*scale,Math.max(4,z.r*scale*(zone==='body'?.79:.61))];
  });
}
function reset(){
  window.Stronghold?.reset();
  live.clear();splats.length=0;effects=[];hits.clear();recoil.clear();tick=flash=shake=0;resize();
}
const burstEvents=new Set(['belt','repulse','zap','interrupt','frenzy','pounce','tactic','dash','boost','pulse','turret','shield','shot','hit','kill','deflect','heal','revive','blast','rage','online','boss','ping','battery','dropBattery','relay','strike','extract','evac','chain']);
const civicEvents=new Set(['evacuated','civilianRevive','civilianLost','chest']);
function event(e,id){
  const born=performance.now();
  window.Stronghold?.event(e);
  if(e.type==='hurt'&&e.target===id){flash=1;shake=4}
  if(e.type==='shot'&&e.weapon!=='turret')recoil.set(e.by,born);
  if(e.type==='hit'||e.type==='deflect')hits.set(e.target,{born,dir:e.dir||0,power:e.force||.78});
  if(e.type==='kill'){
    hits.delete(e.target);
    const drops=[];
    for(let i=0;i<11;i++)drops.push([Math.round(Math.random()*34-17),Math.round(Math.random()*24-9),2+Math.floor(Math.random()*6)]);
    splats.push({x:e.x,y:e.y,drops});if(splats.length>45)splats.shift();
  }
  if(e.type==='rage'||e.type==='boss'||e.type==='strike'||e.type==='chain')shake=4;
  if(e.type==='blast'&&e.effect!=='ember'&&Math.hypot((e.x-cx)*scale+W/2-meX,(e.y-cy)*scale+H/2-meY)<170*scale)shake=3;
  if(burstEvents.has(e.type)||civicEvents.has(e.type)){
    const shot=e.type==='shot',contact=e.type==='kill'||e.type==='hit'||e.type==='deflect';
    const z=(shot||contact)&&live.get(e.endId??e.target);
    const event={...e,born,local:e.by===id&&!e.remote};
    if(z?.type&&!z.vessel){
      const zone=shot&&e.endId!=null&&e.endId!==e.target?'body':e.zone;
      const [x,y]=flatPoint(z,zone);
      if(shot){event.x2=x;event.y2=y}
      else{event.x=x;event.y=y}
      if(e.blast&&e.type==='kill')event.flying={...z,x:e.x,y:e.y};
    }
    effects.push(event);
    if(effects.length>160)effects.shift();
  }
}
function box(x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h)}
function circle(x,y,r,color,ratio=1){c.fillStyle=color;c.beginPath();c.ellipse(x,y,r,r*ratio,0,0,TAU);c.fill()}
function ring(x,y,r,color,w=2,pct=1,a=-Math.PI/2){
  c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.arc(x,y,r,a,a+TAU*pct);c.stroke();
}
function line(x,y,u,v,color,w=2){
  c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();
}
function label(txt,x,y,size,col){
  c.font='bold '+size+'px system-ui,sans-serif';c.textAlign='center';c.lineWidth=3;
  c.strokeStyle='#061015eb';c.strokeText(txt,x,y);c.fillStyle=col;c.fillText(txt,x,y);
}
// Reuse small textures rather than issuing a new radial gradient per enemy.
const halos=new Map();
function glow(x,y,r,rgba){
  if(!halos.has(rgba))halos.set(rgba,sprite(64,64,(_,__,g)=>{
    const grad=g.createRadialGradient(32,32,0,32,32,32);
    grad.addColorStop(0,rgba);grad.addColorStop(1,rgba.slice(0,7)+'00');
    g.fillStyle=grad;g.fillRect(0,0,64,64);
  }));
  c.drawImage(halos.get(rgba),x-r,y-r,2*r,2*r);
}
function plus(x,y,r,col){box(x-r,y-r*.33,r*2,r*.66,col);box(x-r*.33,y-r,r*.66,r*2,col)}

// These sprites share their silhouettes and clothing with the WebGL rigs.
// Draw limbs separately so a waiting worker can wave even in low power mode.
const outfits={
  nurse:['#35c2b7','#12626e','#f4efe4','#ffba8d','#35211d'],
  driver:['#ef6225','#79341b','#225e94','#ba7050','#442812'],
  scout:['#f4ba34','#b05c1b','#8e2245','#e9a26f','#642314'],
  porter:['#3b7fd2','#263456','#fb9133','#d78c5c','#292426']
};
function civilian(p,t,now){
  const down=p.status==='down',hurt=now-p.hitAt<.19,nurse=p.profile==='nurse';
  const [coat,hem,cap,skin,hair]=outfits[p.profile];
  const arc=Math.sin(t*.013),stride=p.moving&&!down?arc*5:0;
  c.save();c.translate(p.x,p.y);
  circle(0,0,19,'#06101578',.46);
  c.scale(Math.cos(p.a)<0?-1:1,1);
  if(down){c.translate(10,0);c.rotate(-1.2)}
  for(const side of [-1,1]){
    const x=side*(5+stride),y=(side*stride<0?-4:-1);
    line(side*4,-16,x,y,ink,9);line(side*4,-16,x,y,'#45566e',6);
    box(x-3,y-2,9,4,'#1f222a')
  }
  c.translate(0,-Math.abs(stride)*.36);
  box(-10,-28,20,17,ink);box(-8,-27,16,14,hurt?paper:coat);
  box(-8,-16,16,3,hem);box(0,-27,2,13,hem);
  if(p.profile==='driver')box(-8,-20,16,3,'#fffaaf');
  if(p.profile==='scout'){box(-10,-29,20,5,cap);box(-13,-27,5,11,cap)}
  if(p.profile==='porter')box(-14,-26,7,14,hem);
  for(const side of [-1,1]){
    const wave=side===1&&p.status==='waiting';
    const x=wave?14+2*Math.sin(t*.006):side*(11-stride);
    const y=wave?-36:down?-14:-13;
    line(side*8,-24,x,y,ink,9);line(side*8,-24,x,y,coat,6);
    box(x-3,y-3,6,6,skin);
  }
  box(-9,-40,19,15,ink);box(-7,-38,16,12,skin);
  box(-9,-39,5,12,hair);box(-7,-40,16,4,hair);
  for(const x of [1,7])box(x,-33,2,3,ink);
  box(-9,-41,18,5,cap);box(-6,-43,12,3,cap);
  if(nurse){plus(1,-39,3,'#e43822');box(-12,-39,6,6,hair)}
  if(p.profile==='driver')box(1,-37,13,3,cap);
  if(p.profile==='scout')box(-3,-47,6,5,'#fff3b7');
  if(hurt)glow(0,-20,33,'#ff3a2bcd');
  c.restore()
}
function ambulance(exit,t){
  c.save();c.translate(exit.x,exit.y-50);
  circle(0,1,55,'#04111274',1.16);
  box(-26,-48,52,96,ink);box(-24,-46,48,92,'#eee7d3');
  box(-21,-34,42,15,'#15384a');box(-19,-33,38,3,'#6a919e');
  box(-24,-17,48,6,'#ad3027');box(-21,-9,42,53,'#f8f6e4');
  box(-19,41,38,10,ink);box(-16,45,32,3,'#77ffbd');
  plus(0,15,14,'#ca3322');
  for(const side of [-1,1]){
    for(const axle of [-30,25])box(side*26-3,axle,6,16,ink);
    box(side*16-5,-47,10,4,'#fffaad');
    box(side*23-2,-9,4,48,'#c43d32');
    const col=side>0?'#55ecff':'#ff442d';
    const flash=Math.sin(t*.008)*side>0;
    for(const y of [-17,37]){
      box(side*14-8,y,16,6,flash?col:'#384a55');
      if(flash)glow(side*14,y,32,col+'96')
    }
    c.save();c.translate(side*24,42);c.rotate(-side*1.03);
    box(-5,0,11,21,ink);box(-3,0,7,19,'#ebe1c5');box(-2,5,5,10,'#2e5468');
    c.restore()
  }
  glow(0,58,57,'#54ffa582');c.restore()
}
const caseLight=['','#ffd37f','#75efff','#e3a5ff'];
function cache(b){
  const lift=Math.round(10*b.progress);
  c.save();c.translate(b.x,b.y);glow(0,-4,63,'#ffb82192');
  box(-25,-16,50,28,ink);box(-23,-12,46,21,'#d87825');
  box(-22,-13,44,9,'#ffec75');box(-25,-22-lift,50,16,ink);
  box(-23,-20-lift,46,12,'#ffb824');box(-23,-20-lift,46,3,'#ffec88');
  for(const side of [-1,1]){
    box(side*16-3,-21-lift,6,15,ink);box(side*16-3,-4,6,14,ink);
    box(side*16-2,-4,4,5,'#a6bcb3')
  }
  box(-9,-18-lift,18,9,ink);
  for(let i=1;i<=b.tier;i++)box((i-(b.tier+1)/2)*5-1,-16-lift,3,6,caseLight[b.tier]);
  box(-6,-5,12,10,ink);box(-3,-3,6,4,caseLight[b.tier]);c.restore()
}
function medkit(d,t){
  const x=d.x,y=d.y-3+Math.sin(t*.005+d.id)*2;
  circle(x,d.y+10,13,'#07181ba3',.32);glow(x,y,38,'#35ec8f80');
  box(x-7,y-14,14,7,ink);box(x-4,y-12,8,3,'#95c6b4');box(x-13,y-10,26,21,'#082320');
  box(x-11,y-8,22,16,'#23935d');box(x-11,y-8,22,3,'#7bed97');
  box(x-11,y+5,22,3,'#146447');plus(x,y-1,6,paper);
}


// Hit flashes use an opaque sprite mask instead of tinting the world behind it.
const masks=new Map();
function damaged(img,x,y,age){
  c.drawImage(img,x,y);
  if(age>=0&&age<85){
    if(!masks.has(img))masks.set(img,sprite(img.width,img.height,(rect,_,g)=>{
      g.drawImage(img,0,0);g.globalCompositeOperation='source-in';rect(0,0,img.width,img.height,'#fff3cc');
    }));
    c.globalAlpha=(1-age/85)*.82;c.drawImage(masks.get(img),x,y);c.globalAlpha=1;
  }
}
function zombie(z,t){
  const fast=z.type==='fast',boss=z.type==='boss',tank=z.type==='tank',spit=z.type==='spitter';
  const stride=Math.sin(t*(z.crawl?.014:fast?.018:.009)+z.id);
  const d=z.r/(boss?15:10),hit=hits.get(z.id),age=t-hit?.born;
  const img=hordes[z.enraged?'rage':z.type]||hordes.normal;
  c.save();c.translate(z.x,z.y);c.scale(Math.cos(z.a)<0?-d:d,d);
  const foot=boss?13:10;
  circle(0,foot,foot+2,'#030d16b8',.38);
  if(z.vessel){
    glow(0,-1,21,'#ff164b85');
    for(const k of [-1,1]){
      box(6*k-2,-11,4,21,ink);box(6*k-1,-10,2,18,'#9a637a');
      box(-8,9*k-2,16,4,ink);box(-7,9*k-1,14,2,'#b98b81');
    }
    circle(0,-1,7,age<90?paper:'#9f183d',1.2);
    circle(0,-2,4+Math.sin(t*.006),'#ff4165',1.4);
    box(-2,-6,2,4,paper);c.restore();return;
  }
  const kneel=z.kneel?clamp((.72-z.kneel)*7,0,1):0;
  if(z.air){
    c.translate(0,-(z.lift||0)*.72/d);
    const k=1-z.air/z.airMax;
    const roll=z.corpse&&!z.crawl?Math.PI*.5*k:motion?.84*Math.sin(Math.PI*k):0;
    c.rotate((Math.cos(z.pushDir-z.a)>0?1:-1)*roll);
  }
  if(z.crawl){
    // The palms reach and plant alternately while both feet drag behind.
    const strideX=z.moving?stride:0;
    for(const s of [-1,1]){
      const hand=13+s*strideX*5;
      line(-3,6+s*2,-15+s*strideX*2,7+s*3,ink,6);
      line(-3,6+s*2,-15+s*strideX*2,7+s*3,'#4a5156',4);
      line(1,4,hand,7+s*5,ink,6);
      line(1,4,hand,7+s*5,infectedPalette[z.type].s,4);
      box(hand-1,5+s*5,4,4,infectedPalette[z.type].f);
    }
    box(-9,1,17,10,ink);box(-8,2,15,8,infectedPalette[z.type].g);
    c.drawImage(img,1,1,22,17,-1,-6+strideX,20,15);
    glow(13,1+strideX,6,spit?'#e5ff0070':'#ff1c0b80');
    c.restore();zombieStatus(z,t);return;
  }
  for(const side of [-1,1]){
    const x=side*(boss?7:4)-3-side*kneel*2,y=foot+(1-kneel)*side*stride*(fast?3:1.5);
    box(x,y-6,boss?8:6,8,ink);box(x+1,y-6,boss?5:3,5,boss?'#613044':'#32464f');
  }
  if(kneel){c.translate(0,6*kneel);c.rotate(.28*kneel)}
  if(hit&&motion){
    const impulse=(boss?1.3:tank?2.2:4.3)*hit.power*Math.exp(-age*.012)*Math.cos(age*.026);
    const slide=Math.cos(hit.dir)*impulse*(Math.cos(z.a)<0?-1:1);
    c.translate(slide,Math.sin(hit.dir)*impulse);
    c.rotate(slide*.047);
  }
  c.translate(0,Math.round(stride));
  if(boss){
    glow(0,-7,z.enraged?32:25,z.enraged?'#ff662670':'#d626386a');
    damaged(img,-18,-26,age);
    c.translate(-1,Math.round(stride));
    box(-9,0,17,11,ink);box(-8,1,14,8,'#8f2e3b');box(-8,1,14,3,'#c95345');
    box(3,-2,11,13,ink);box(4,-1,9,10,'#692c3d');box(4,-1,9,4,z.enraged?'#fc8131':'#cd4a3b');
    for(let i=4;i<13;i+=3){box(i,3,2,4,'#a94339');box(i,3,2,2,paper)}
    glow(10,-12,10,'#ff5d3685');
    if(z.lord){
      const col=Bosses.specs[z.lord].color;
      for(const sign of [-1,1]){
        const x=sign*13;
        if(z.lord===1){
          for(let n=0;n<3;n++){
            const u=x+sign*n,v=-6-6*n;
            circle(u,v,6,ink);circle(u,v,5,'#9e294f');circle(u-1,v-1,3,col);
          }
        }else if(z.lord===2){
          box(x-6,-20,12,23,ink);box(x-5,-19,10,18,'#886748');
          for(let y=-17;y<-2;y+=5)box(x-4,y,8,2,col);
          box(x-2,-26,4,7,'#dacbbb');box(x-1,-29,2,4,paper);
        }else if(z.lord===3){
          for(let n=0;n<3;n++){
            circle(x,-7*n-5,6,'#213b30');circle(x,-7*n-6,4,col);circle(x,-7*n-6,2,'#448732');
            box(x-1,-30-n,2,8,col);
          }
        }else{
          box(x-4,-23,9,25,ink);box(x-3,-19,7,18,'#564680');box(x-1,-34,2,26,col);box(x-2,-33,4,4,paper);
          box(-11,-24,22,4,ink);box(-8,-23,16,2,col);
        }
      }
      glow(2,-3,14,z.weak?'#fff88ee5':col+'88');
      circle(2,-3,5,ink);circle(2,-3,3.6,z.weak?'#ffffd7':col);
    }
  }else{
    damaged(img,-12,-18,age);
    c.translate(0,Math.round(stride));
    if(tank){
      box(-9,-4,21,10,ink);box(-8,-3,18,7,'#8b586c');box(-8,-3,10,2,'#ad7d9e');
      box(6,-5,8,10,ink);box(7,-4,6,8,'#934967');box(7,-4,6,2,'#cd9aa6');
    }else if(spit){
      glow(5,-2,14,'#cbff007f');box(3,-1,4,4,'#f3fb49');box(6,3,2,3,'#c9e73a');
    }else{
      box(-2,-1,15,5,ink);box(0,0,7,3,fast?'#943823':'#43585b');
      box(7,0,5,3,fast?'#dfad5a':'#9cb86b');box(11,-1,2,2,'#738f58');
    }
    if(z.variant&&Abilities.variants[z.variant]){
      const col=Abilities.variants[z.variant].color;
      if(z.variant==='jammer'){
        for(const k of [-1,1]){
          box(k*6-2,-22,3,17,ink);
          box(k*6-2,-23,4,5,col);
          box(k*6-3,-16,6,2,col)
        }
      }else if(z.variant==='mender'){
        box(-13,-16,12,13,'#0b503d');
        plus(-7,-10,5,col);
        box(3,-12,4,8,col)
      }else if(z.variant==='sapper'){
        circle(-8,-11,8,'#69822a');
        for(const [x,y] of [[-9,-15],[-6,-9],[-12,-10]])circle(x,y,2.6,col);
        box(-10,-4,2,6,col)
      }else for(const k of [-1,1])box(-5+k*4,-11,6,7,col);
      glow(-5,-9,18,col+'71')
    }
    glow(6,-6,6,spit?'#e5ff0070':'#ff1c0b80');
  }
  c.restore();
  zombieStatus(z,t);
}
function zombieStatus(z,t){
  if(z.corpse)return;
  if(z.hp<z.maxHp||z.type==='tank'||z.type==='boss'){
    const col=z.type==='boss'?'#ff613c':z.type==='spitter'?'#dbe938':'#ff684c';
    const top=z.y-(z.crawl?1:2)*z.r-2-(z.lift||0)*.72;
    box(z.x-z.r,top,z.r*2,5,ink);
    box(z.x-z.r,top,2*z.r*z.hp/z.maxHp,3,col);
  }
  if(z.marked){
    const r=z.r+7+Math.sin(t*.012)*2;
    for(const u of [-1,1])for(const v of [-1,1]){
      box(z.x+u*r,z.y+v*r,-u*10,2,'#ffae66');box(z.x+u*r,z.y+v*r,2,-v*10,'#ffae66');
    }
  }
}
function mountedGun(){
  box(4,-10,26,21,ink);box(9,-7,16,14,'#6e7886');
  box(16,-19,6,37,'#263a50');box(21,-18,2,36,'#ffb640');
  for(const k of [-1,0,1])box(24,k*4-1,33,3,'#92adbd');
  for(const k of [29,43,51])box(k,-7,4,14,k===43?'#fab441':ink)
}
function player(p,t,self){
  const col=p.hostile?'#ff574b':colors[p.slot],x=p.x,y=p.y,gun=guns[Game.WEAPONS[p.weapon]?.model||p.role]||guns.assault;
  const stride=p.moving?Math.sin(t*.022):0,hero=(heroes[p.role]||heroes.assault)[p.slot];
  const kick=clamp(1-(t-(recoil.get(p.id)??-1000))/90,0,1);
  const uphill=Math.sin(p.a)<-.46;
  function weapon(){
    c.save();
    if(uphill)c.translate(Math.cos(p.a)<0?-13:13,0);
    c.rotate(p.a);if(Math.cos(p.a)<0)c.scale(1,-1);
    c.rotate(p.reload ? .36 : -kick*.08);
    if(p.mounted)mountedGun();
    else if(p.sidearm){box(7,-4,17,7,ink);box(9,-4,13,3,'#b1cbcd')}
    else c.drawImage(gun,-5-4*kick,-7,gun.width*1.8,18);
    c.restore();
  }
  c.save();c.translate(x,y);
  if(!p.hp){
    if(p.hostile){c.rotate(Math.PI*.5);c.drawImage(hero,-18,-23,36,42);c.restore();return}
    if(p.raid?.status==='dead'){
      c.globalAlpha=.54;c.rotate(Math.PI*.5);c.drawImage(hero,-18,-23,36,42);c.restore();return;
    }
    circle(0,2,68,'#58ed8a1e');ring(0,2,68,'#9cf3a3a6',1);ring(0,2,68,'#7affba',4,p.revive);
    c.rotate(Math.PI*.5);c.drawImage(hero,-18,-23,36,42);c.restore();
    plus(x,y-30,9,'#71ff98');box(x-20,y+22,40,5,ink);box(x-20,y+22,40*p.revive,5,'#79f59c');return;
  }
  circle(0,15,21,'#021016b3',.4);
  c.lineWidth=self?2:1.3;c.strokeStyle=col;c.beginPath();c.ellipse(0,13,24,10,0,0,TAU);c.stroke();
  if(p.inv>.1&&!p.shielded)ring(0,-4,32+(motion?Math.sin(t*.01)*2:0),col+'66',1.4);
  if(uphill)weapon();
  c.save();
  if(Math.cos(p.a)<0)c.scale(-1,1);
  box(-10,8,8,12+stride*3,ink);box(2,8,8,12-stride*3,ink);
  box(-10,9,6,6+stride*3,'#516064');box(2,9,6,6-stride*3,'#516064');
  c.translate(0,Math.round(Math.abs(stride)*2));
  box(-21,-5,9,16,ink);box(-19,-3,6,12,'#775735');box(-19,-3,6,3,'#ba904d');
  box(-23,-7,11,5,col);box(-26,-6+Math.round(stride)*2,6,4,shadow[p.slot]);
  c.drawImage(hero,-19,-30,38,44);c.restore();
  if(!uphill)weapon();
  if(p.boost||p.burst||p.shielded)skills.player(p,p.mounted?55:p.sidearm?23:gun.width*1.8-5);
  c.restore();
  if(p.reload>0){box(x-20,y+28,40,4,ink);box(x-20,y+28,40*(1-p.reload/(p.reloadMax||1.2)),4,'#ffcc52')}
}
function name(p,self,crew){
  const col=colors[p.slot],x=p.x,y=p.y;
  if(p.raid?.status==='dead'){label('阵亡 · '+p.name,x,y-35,Math.max(12,10/scale),'#ff927f');return}
  if(!p.hp){label(self?'等待救援':p.name+' · 救援',x,y-45,Math.max(14,11/scale),'#8affb0');return}
  if(self){
    box(x-6,y-44,12,3,col);box(x-4,y-41,8,3,col);box(x-2,y-38,4,3,col);
  }else{
    if(p.hp===p.maxHp&&crew.some(q=>q!==p&&q.connected&&Math.hypot(p.x-q.x,p.y-q.y)<106)){
      box(x-14+p.slot*8,y-54,7,7,ink);box(x-13+p.slot*8,y-53,5,5,col);return;
    }
    const chars=Array.from(p.name),size=Math.max(14,11/scale);
    const text=chars.length>7?chars.slice(0,4).join('')+'…'+chars.slice(-2).join(''):p.name;
    const span=Math.min(7,chars.length)*size*.5+19;
    const busy=(dy)=>crew.some(q=>q!==p&&Math.abs(q.x-x)<span&&Math.abs(q.y-y-dy)<33);
    const below=busy(-42)&&!busy(42),offset=below?(p.reload?36:27):-38;
    box(x-19,y+offset,38,5,ink);box(x-19,y+offset,38*p.hp/p.maxHp,4,col);
    label(text,x,y+offset+(below?size+6:-6),size,col);
  }
}


function cell(x,y){
  glow(x,y,39,'#ffbc4e91');
  box(x-11,y-15,22,30,ink);box(x-9,y-12,18,24,'#6f4c22');
  box(x-5,y-18,10,4,'#ffe699');box(x-9,y-12,18,3,'#ffc16a');
  for(let i=0;i<3;i++)box(x-6,y-5+i*5,12,3,'#ffdd69');
}
function drone(s,t){
  const dx=s.aux.x-s.x,dy=s.aux.y-s.y;
  c.save();c.translate(s.x,s.y);c.rotate(Math.atan2(dy,dx));
  circle(0,2,32,'#050d16b0',.75);
  for(const side of [-1,1]){
    box(-24,side*14-6,48,12,ink);
    for(let i=0;i<7;i++){
      const u=-23+i*6+(s.crew?Math.floor(t*.04)%6:0);
      box(u,side*14-4,4,8,'#4a5c63');box(u,side*14-4,4,2,'#7a8e89');
    }
    box(19,side*9-3,6,6,'#ffdb86');glow(23,side*9,21,'#ffb94968');
  }
  box(-22,-12,42,24,ink);box(-20,-10,38,20,'#497788');box(-20,-10,38,4,'#a2c0b9');
  box(-15,-9,22,18,'#142533');box(-13,-7,18,14,'#5a7073');
  box(-5,-7,3,14,'#c6c6a6');box(-13,-2,18,4,'#c6c6a6');
  box(11,-6,4,12,'#061722');box(12,-4,2,8,'#83efff');
  box(-23,-8,4,4,'#f7524b');box(-23,4,4,4,'#f7524b');c.restore();
}
function landing(s,t){
  const {x,y,r,progress}=s;
  // The rotorcraft approaches from the upper right. Keep the centre of
  // the pad clear for players and the final horde as the searchlight arrives.
  for(const side of [-1,1])box(x+side*26-6,y-41,12,82,'#b4ffd982');
  box(x-26,y-6,52,12,'#b4ffd982');ring(x,y,67,'#b4ffd968',4);
  for(let i=0;i<8;i++){
    const a=i*TAU/8,px=x+Math.sin(a)*r,py=y+Math.cos(a)*r;
    box(px-4,py-4,8,8,'#bcffbc');glow(px,py,24,'#6cffa889');
  }
  const u=x+90+490*(1-progress)**2,v=y-94-220*(1-progress);
  c.save();c.translate(u,v);
  c.fillStyle='#b9ffe520';c.beginPath();c.moveTo(0,4);
  c.lineTo(x-u-64,y-v+17);c.lineTo(x-u+58,y-v+30);c.closePath();c.fill();
  glow(x-u,y-v,102,'#d2ffe734');
  c.rotate(-.62);
  box(-29,-15,58,30,ink);box(-27,-12,52,24,'#405357');
  box(-35,-9,10,18,ink);box(-28,-9,8,18,'#7cbcca');box(-25,-9,4,18,'#b5e0ea');
  box(20,-5,52,10,ink);box(23,-3,47,6,'#758176');box(64,-15,7,30,'#889486');
  box(63,-16,10,5,'#f56042');glow(68,-14,14,'#f543398e');
  for(const side of [-1,1]){
    box(-23,side*18-3,45,6,ink);box(-21,side*18-2,41,3,'#657476');
  }
  circle(-3,0,60,'#9dadb025');ring(-3,0,59,'#b2bdb538');
  c.translate(-3,0);if(motion)c.rotate(t*.02);
  box(-60,-2,120,4,'#bacac693');box(-2,-60,4,120,'#bacac693');
  circle(0,0,7,ink);circle(0,0,4,'#97a5a0');c.restore();
}
function missionNode(node,kind,progress,t){
  const {x,y,r,crew,done}=node;
  const belt=kind==='belt';
  const color=done?'#84ef99':belt&&node.left<3?'#ff6745':kind==='cell'||belt?'#ffc767':kind==='extract'?'#78ffb2':'#6beeff';
  if(!done){
    circle(x,y,r,color+'1d');
    c.setLineDash([10,5]);ring(x,y,r,color+'be',2);c.setLineDash([]);
    if(crew&&motion)ring(x,y,(t*.043)%r,color+'48',2);
    ring(x,y,r-5,'#062534cc',5);ring(x,y,r-5,color,4,belt?node.left/11:progress);
    const status=belt?Math.ceil(node.left)+'s':kind==='extract'?Math.ceil(node.eta)+'s':kind==='cell'||kind==='end'?'':Math.floor(progress*100)+'%';
    if(kind!=='siege'||!node.started)label(node.label+' '+status,x,y-r-10,Math.max(14,11/scale),color);
  }
  if(kind==='loot')return;
  if(belt){
    glow(x,y,49,color+'65');
    box(x-24,y-19,48,36,ink);box(x-22,y-18,44,7,'#6d7e56');box(x-22,y+7,44,8,'#596344');
    for(let j=-3;j<=3;j++){
      box(x+6*j-2,y-7,4,12,'#ffa339');box(x+6*j-1,y-10,2,4,'#fff49e')
    }
    return;
  }
  if(kind==='scan'){
    box(x-28,y-13,56,27,ink);box(x-26,y+8,52,4,'#738a96');
    for(let j=-1;j<=1;j++){
      const col=j+1<node.samples?'#5dff99':'#ff9f39';
      box(x+16*j-6,y-23,12,30,ink);box(x+16*j-5,y-22,10,3,'#a1b6bf');
      box(x+16*j-4,y-16,8,17,col);box(x+16*j-3,y-14,2,12,paper)
    }
    const d=motion?Math.sin(t*.004)*15:0;
    line(x-24,y-11-d,x+24,y-11-d,'#98ffd7',2);
    return;
  }
  if(kind==='rescue'){
    box(x-16,y-31,32,62,ink);box(x-14,y-29,28,58,'#bc512a');
    for(const k of [-1,1]){
      box(x+16*k-2,y-36,4,72,'#bdc6d0');box(x+5*k-4,y+10,8,17,ink)
    }
    box(x-9,y-23,18,16,'#ffac35');box(x-7,y-18,14,5,ink);
    box(x-11,y-7,22,18,'#38808e');plus(x,y-43,10,ink);plus(x,y-43,8,'#98ffbc');
    return;
  }
  if(kind==='siege'){
    box(x-31,y-25,62,50,'#243448aa');ring(x,y,35,'#ffbf54',2);
    if(!node.started&&node.front){
      c.save();c.translate(x,y);c.rotate(Math.atan2(node.front.y-y,node.front.x-x));
      mountedGun();c.restore()
    }
    return;
  }
  if(kind==='extract')return landing(node,t);
  if(kind==='cell')return cell(x,y);
  if(kind==='escort')return drone(node,t);
  if(kind==='end'){
    box(x-2,y-37,4,49,ink);box(x+1,y-37,22,15,'#6beeff');
    for(let i=0;i<4;i++)box(x+1+i*5,y-37+i%2*7,5,7,'#223a45');
    return;
  }
  c.save();c.translate(x,y);
  if(done)c.globalAlpha=.52;
  circle(0,11,24,'#040f16aa',.37);
  glow(0,-8,48,done?'#50ff7e4b':'#55dfff6e');
  box(-15,-11,30,24,ink);box(-13,-9,26,19,'#334a5e');box(-13,-9,26,3,'#809da9');
  box(-10,-4,12,9,ink);box(-8,-2,8,5,color);box(6,-4,4,4,color);box(6,2,4,4,ink);
  if(kind==='relay'){
    for(const sign of [-1,1])line(sign*10,-12,0,-44,'#7796a2',4);
    box(-13,-36,26,4,ink);box(-10,-24,20,3,'#9ab4b9');
  }
  box(-3,-29,6,18,ink);box(-1,-29,2,18,'#7cb7bd');box(-3,-34,6,6,color);
  if(!done)for(const size of [9,16]){
    const f=(t*.011+size)*.05%1;
    c.globalAlpha=1-f*.8;
    ring(0,-31,size+f*4,color,2,.28,-.14*TAU);
    ring(0,-31,size+f*4,color,2,.28,.36*TAU);
  }
  c.restore();
}
function mission(s,t,crew){
  const carrier=crew.find(p=>p.id===s.carrier);
  const start=carrier||s,end=carrier?s:s.aux;
  const pickup=s.kind==='battery'&&s.aux;
  if(!s.done&&end&&s.kind!=='relay'){
    c.setLineDash([15,11]);
    if(motion)c.lineDashOffset=-t*.05;
    line(start.x,start.y,end.x,end.y,pickup?'#ffce77ad':'#7ef1ff99',3);
    c.setLineDash([]);c.lineDashOffset=0;
  }
  if(s.aux&&(!s.done||s.kind==='relay')){
    const kind=s.kind==='siege'?'belt':s.kind==='escort'?(s.stalled?'radio':'end'):s.kind;
    missionNode(s.aux,kind,s.aux.progress,t);
  }
  missionNode(s,pickup?'cell':s.kind,s.nodeProgress,t);
}
function strike(h){
  const {x,y,r}=h,f=clamp(h.ttl/h.duration,0,1);
  circle(x,y,r,'#41eeca13');ring(x,y,r,'#72f8e599',2);
  ring(x,y,r*f,'#78fff5',3);
  label('友军空袭',x,y-r-8,Math.max(14,11/scale),'#85ffe4');
  if(!motion)return;
  const dx=210*f,dy=490*f;
  line(x+dx,y-dy,x+dx+62,y-dy-140,'#b8fff78a',6);
  glow(x+dx,y-dy,44,'#74f4ff99');circle(x+dx,y-dy,7,paper);
}
function field(f,me){
  skills.device(f);
  // Inside the field the buff line already shows the remaining immunity.
  if(f.type==='shield'&&!me.shielded&&(f.y+f.r+17-cy)*scale+H/2<H-(H<530?105:135)){
    label('免伤 '+f.ttl.toFixed(1),f.x,f.y+f.r+17,Math.max(14,11/scale),'#a3e0ff');
  }
}
function medicRange(me,crew){
  if(me.role!=='medic'||me.skillCd||!me.hp)return;
  const targets=crew.filter(q=>q!==me&&q.hp<q.maxHp&&Math.hypot(q.x-me.x,q.y-me.y)<265);
  if(!targets.length)return;
  c.setLineDash([8,10]);ring(me.x,me.y,175,'#87ffae9c',1.8);c.setLineDash([]);
  for(const p of targets){
    const status=Game.pulse(me,p);
    if(!status)continue;
    if(status==='blocked')label('遮挡',p.x,p.y+42,14,'#ff9867');
    else {
      ring(p.x,p.y,23,'#8dffb8',2);
      plus(p.x,p.y+34,9,ink);plus(p.x,p.y+34,7,'#8dffb8');
    }
  }
}
function hazard(h,me){
  const {x,y,r}=h,acid=h.type==='acid',f=clamp(1-h.ttl/h.duration,0,1);
  const color=acid?'#d8f93b':'#ff674c';
  const danger=me.hp&&!me.shielded&&Math.hypot(me.x-x,me.y-y)<=r;
  circle(x,y,r,acid?'#a0cf1c29':'#ff3f233f');
  circle(x,y,r*f,acid?'#c9e84041':'#ff543e48');
  ring(x,y,r,ink,danger?8:5);ring(x,y,r,color,danger?5:3);ring(x,y,r*f,color,2);
  for(let i=0;i<8;i++)ring(x,y,r-4,'#fff8bf',3,.049,i*TAU/8);
  // The exclamation mark sits clear of the targeted player's feet.
  const v=y+r-18;
  circle(x,v,11,ink);box(x-2,v-8,4,10,color);box(x-2,v+4,4,4,color);
  if(motion&&h.ttl<.42){
    const height=230*(1-(1-h.ttl/.42)**2);
    const dx=acid?height*.25:0;
    line(x+dx,y-height,x+dx*1.35,y-height-45,color+'7d',5);
    glow(x+dx,y-height,35,color+'b3');circle(x+dx,y-height,9,color);circle(x+dx,y-height,5,paper);
  }
}
const signals={rally:'集合',focus:'集火 ×2',help:'救援',radio:'到这里',supply:'医疗包'};
const signalColors={rally:'#ffce67',focus:'#ff9b65',help:'#89ffad',radio:'#83eeff',supply:'#89ffad'};
function ping(m,t,z,canLink){
  if(m.kind==='help')return; // Downed players already have a rescue beacon.
  const x=z?z.x:m.x,y=z?z.y-2*z.r-22:m.y-(m.kind==='radio'?51:18),col=canLink?'#82faff':signalColors[m.kind];
  if(canLink)ring(x,z.y,z.r+9,col,3,m.ttl/4);
  if(z?.lord)return; // Merge the mark with the armor message above this boss.
  if(!z)ring(x,m.y,18+Math.sin(t*.01)*4,col,2);
  const size=Math.max(14,11/scale),width=size*(m.kind==='focus'?4:signals[m.kind].length)+12;
  box(x-width/2,y-size-6,width,size+10,'#121c28ec');
  box(x-width/2,y-size-6,width*m.ttl/4,2,col);
  label(canLink?'引雷':signals[m.kind],x,y,size,col);
  box(x-5,y+5,10,3,col);box(x-3,y+8,6,3,col);
}
function indicators(s,id){
  // Screen-space arrows reserve the upper HUD band and the lower touch zone.
  const used=[],short=H<530,margin=short?28:36;
  function point(pos,txt,col){
    const u=(pos.x-cx)*scale,v=(pos.y-cy)*scale;
    if(Math.abs(u)<W*.5-14&&v>65-H*.5&&v<H*.5-67)return;
    const fac=Math.max(Math.abs(u)/Math.max(40,W*.5-margin),Math.abs(v)/Math.max(50,H*.5-(short?85:118)));
    let x=u/fac+W/2,y=v/fac+H/2;
    if(short){
      if(x<168||x>W-168)y=clamp(y,H*.49,Math.max(H*.49,H-177));
      else if(Math.abs(x-W*.5)<204)y=clamp(y,109,H-119);
    }
    if(used.some(p=>Math.abs(x-p.x)<47&&Math.abs(y-p.y)<27))return;
    used.push({x,y});
    if(txt.length>4)txt=Array.from(txt).slice(0,4).join('');
    c.save();c.translate(x,y);c.rotate(Math.atan2(v,u));
    c.fillStyle=col;c.beginPath();c.moveTo(10,0);c.lineTo(-4,-6);c.lineTo(-4,6);c.fill();c.restore();
    label(txt,clamp(x,29,W-29),y+19,12,col);
  }
  const waypoint=s.port&&Explore.goal(s);
  if(waypoint)point(waypoint,waypoint.label,waypoint.tint);
  for(const r of s.rivals||[])if(r.hp)point(r,'敌队','#ff675d');
  if(Charts.rendezvous(s))point(s.boat,s.boat.label,'#73ffd7');
  const goal=Charts.bossGoal(s,s.players.find(p=>p.id===id));
  if(goal)point(goal,goal.label,'#c7ff82');
  for(const p of s.players)if(p.id!==id&&!p.hp&&p.connected&&p.raid?.status!=='dead')point(p,'救援','#7eff9a');
  for(const m of s.pings)point(m,m.kind==='focus'?'集火':signals[m.kind],signalColors[m.kind]);
  if(s.crisis?.type==='drop')point(s.crisis,'空投','#6affba');
  if(!s.port&&s.station&&!s.station.done&&(s.station.kind!=='camp'||s.camp?.core)){
    const evac=s.station.civilians,down=evac?.some(v=>v.status==='down');
    point(s.station,down?'救援':s.station.label,down?'#ff8e74':evac||s.station.kind==='extract'?'#89ffac':'#70eaff');
    for(const v of evac||[])if(v.status==='following')point(v,v.name,'#95ffdf');
    if(s.station.aux&&!s.station.aux.done)point(s.station.aux,s.station.aux.label,'#baf5ff');
  }
  const chest=Charts.nearestChest(s,s.players.find(p=>p.id===id));
  if(chest)point(chest,'宝箱','#ffda6b');
  const boss=s.zombies.find(z=>z.type==='boss');if(boss&&!s.port)point(boss,s.station?.lord?.name||'暴君','#ff7551');
  for(const p of s.players)if(p.id!==id&&p.hp&&p.connected)point(p,p.name,colors[p.slot]);
}

function effect(e,t){
  const d=Math.max(0,t-e.born)*.001;
  const {x,y,x2,y2,type}=e;
  if(civicEvents.has(type)||skills.draw(e,d))return;
  if(type==='shot'){
    const beam=e.weapon==='engineer',shotgun=e.weapon==='guard'&&!e.heavy&&!e.special,tint=e.heavy?'#ffb036':weaponColor[e.weapon]||'#ffca58';
    const len=Math.hypot(x2-x,y2-y)||1,ux=(x2-x)/len,uy=(y2-y)/len;
    const offset=Math.min(len,e.heavy?55:e.pistol?22:e.weapon==='turret'?24:(guns[e.weapon]?.width||21)*1.8-5);
    const u=x+ux*offset,v=y+uy*offset;
    c.globalAlpha=Math.max(0,1-d*(beam?5:9));
    line(u,v,x2,y2,tint+'6e',beam?9:5);line(u,v,x2,y2,beam?'#d3faff':'#fff2a1',beam?3:1.8);
    if(e.heavy)line(u,v,x2,y2,'#ff962fb0',5);
    if(shotgun)for(const j of [-1,1]){
      const l=Math.min(150,len);
      line(u,v,u+(ux+j*uy*.28)*l,v+(uy-j*ux*.28)*l,'#ffbe7997',1.5);
    }
    glow(u,v,beam||shotgun?50:34,tint+'cc');c.save();c.translate(u,v);c.rotate(Math.atan2(uy,ux));
    box(-1,-4,11,8,tint);box(-2,-2,16,4,'#ffffbc');box(3,-7,4,14,'#fff4b1');c.restore();
    glow(x2,y2,19,tint+'96');
  }else if(type==='frenzy'){
    c.globalAlpha=clamp(1-d*2,0,1);ring(x,y,e.r*Math.min(1,d*3),'#e493ff',4)
  }else if(type==='pounce'){
    c.globalAlpha=clamp(1-d*2,0,1);
    line(x,y,x2,y2,'#fe675390',7)
  }else if(type==='tactic'||type==='interrupt'||type==='belt'){
    c.globalAlpha=clamp(2-3*d,0,1);
    const name=type==='tactic'?Abilities.tactics[e.kind].name:type==='belt'?'弹链送达':'打断';
    label(name,x,y-69-(motion?42*d:0),14,type==='belt'?'#ffd466':weaponColor[e.kind]||'#8ffbf6')
  }else if(type==='heal'||type==='revive'){
    c.globalAlpha=clamp(2-2*d,0,1);label(type==='heal'?'+'+e.amount:'救起',x,y-68-(motion?d*36:0),17,'#8cffbe');
  }else if(type==='hit'||type==='kill'||type==='deflect'){
    const dead=type==='kill',blocked=type==='deflect';
    const hue=blocked?'#89e5ff':e.zone==='head'?'#ffb45b':e.zone==='legs'?'#84e1ff':dead?'#ff6a45':e.weak?'#ffc361':paper;
    if(e.flying){
      const z=e.flying,duration=.19+e.blast*.0019,k=clamp(d/duration,0,1);
      const a=e.pushDir??e.dir,distance=e.blast*k*(2-k);
      const lift=(e.lift||0)*(1-k)+4*k*(1-k)*(7+e.blast*.21);
      c.globalAlpha=clamp((duration+.16-d)*7,0,1);
      if(c.globalAlpha>0)zombie({...z,x:z.x+Math.cos(a)*distance,y:z.y+Math.sin(a)*distance,
        pushDir:a,lift,air:Math.max(.001,duration-d),airMax:duration,corpse:true},t);
    }
    const dir=(e.dir||0)+(blocked?Math.PI:0);
    c.globalAlpha=Math.max(0,1-d*3.8);
    if(d<.06)circle(x,y-4,10,'#fff2bdaa');
    if(motion)for(let i=0;i<(dead?13:7);i++){
      const a=dir+Math.sin(i*8.1+e.id)*.96,dist=d*(89+i*14)*(e.force||1);
      const u=Math.cos(a),v=Math.sin(a),drop=156*d*d-6;
      line(x+u*dist,y+v*dist+drop,x+u*(dist+6),y+v*(dist+6)+drop,blocked||i%3===0?hue:'#b32a26',2);
    }
    if(e.local){
      if(d<.17)for(const u of [-1,1])for(const v of [-1,1]){
        line(x+5*u,y-6+5*v,x+10*u,y-6+10*v,hue,1.9);
      }
      c.globalAlpha=Math.max(0,1-d*2.35);
      const name=contact(e);
      label([name,e.amount].filter(Boolean).join(' '),x+13*(e.id%3-1),y-23-(motion?d*70:0),dead?17:14,hue);
    }
  }else if(type==='chain'){
    c.globalAlpha=clamp(2-d*3.5,0,1);
    label('协同雷击',x,y-48-(motion?d*40:0),18,'#96ffff');
  }else if(type==='rage'||type==='boss'){
    const col='#ff713d',r=e.r||98;
    const f=Math.min(1,d/.44);
    c.globalAlpha=1-f;
    circle(x,y,r,col+'55');ring(x,y,r*Math.sqrt(f),col,5);
    glow(x,y,r*1.2,col+'99');
    for(let i=0;i<19;i++){
      const a=i*2.4+e.id,dist=r*Math.sqrt(f)*(i%3+2)*.3;
      box(x+Math.cos(a)*dist,y+Math.sin(a)*dist-Math.sin(f*Math.PI)*23,6,6,i%2?col:paper);
    }
  }else{
    const heal=type==='online',f=Math.min(1,d/.65);
    const col=heal?'#78ffac':type==='ping'?signalColors[e.kind]:'#74d8ff';
    const r=type==='ping'?52:112;
    c.globalAlpha=1-f;
    ring(x,y,r*(1-(1-f)**3),col,3);
    if(heal){
      circle(x,y,r,col+'26');
      for(let i=0;i<12;i++){
        const a=i*2.4,dist=r*(.25+(i%4)/6);
        plus(x+Math.cos(a)*dist,y+Math.sin(a)*dist-f*20,7,col);
      }
    }
  }
  c.globalAlpha=1;
}


function aim(me,input,terrain){
  if(!input.ax&&!input.ay)return;
  const a=Math.atan2(input.ay,input.ax),spec=Game.WEAPONS[me.weapon]||Game.ROLES[me.role];
  const length=spec.manual*(!me.mounted&&me.run?.gear==='falcon'?1+.04*me.run.rank:1),col=weaponColor[me.role],cs=Math.cos(a),sn=Math.sin(a);
  function ray(x,y,alpha,width){
    let k=1;
    if(terrain){
      const dx=x*cs-y*sn,dy=x*sn+y*cs;
      k=Math.min(Terrain.trace(me,{x:me.x+dx,y:me.y+dy}),
        dx?(dx>0?Terrain.W-me.x:-me.x)/dx:1,dy?(dy>0?Terrain.H-me.y:-me.y)/dy:1);
    }
    if(x*k>37)line(37,y*37/x,x*k,y*k,col+alpha,width);
    return x*k;
  }
  c.save();c.translate(me.x,me.y);c.rotate(a);
  c.setLineDash([4,9]);const end=ray(length,0,'b3',1.8);
  if((me.weapon||me.role)==='guard')for(const sign of [-1,1]){
    ray(length*.9,sign*length*.44,'99',1.4);
  }
  c.setLineDash([]);box(end-1,-4,2,8,col+'bb');c.restore();
}
// Nameplates are anchored in world space but packed in screen space, so two
// evacuees following one operator don't hide each other or the operator.
function civicLabels(c,s,me,project,px,t,effects){
  const group=s.station?.civilians,crates=s.chests;
  if(!group&&!crates?.length&&!effects.some(e=>civicEvents.has(e.type)))return;
  const occupied=[];
  c.save();c.font='bold '+12*px+'px system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';
  for(const p of s.players)if(p.connected){
    const [x,y]=project(p.x,p.y,30),head=project(p.x,p.y,65)[1];
    occupied.push({x,y,w:(me.id===p.id?15:29)*px,h:Math.abs(y-head)+8*px})
  }
  function plate(p,z,text,col,amount,accent){
    const [u,v]=project(p.x,p.y,z),w=Math.max(19*px,c.measureText(text).width*.5+6*px),h=11*px;
    let x=u,y=v-h;
    // Prefer the unmodified position and then offset away from the leader.
    const side=p.x<me.x?-1:1;
    for(const [dx,dy] of [[0,0],[1,0],[-1,0],[0,1],[1,1],[-1,1],[0,2],[1,2],[0,3]]){
      x=u+side*dx*(w+8*px);y=v-h-dy*23*px;
      if(!occupied.some(q=>Math.abs(x-q.x)<w+q.w&&Math.abs(y-q.y)<h+q.h))break;
    }
    occupied.push({x,y,w,h});
    if(y<v-h||x!==u){
      c.beginPath();c.moveTo(u,v);c.lineTo(x,y+h-2*px);
      c.strokeStyle=col+'85';c.lineWidth=px;c.stroke()
    }
    c.fillStyle='#081820e0';c.fillRect(x-w,y-h+px,2*w,2*h-2*px);
    c.fillStyle=col;c.fillText(text,x,y-(amount!=null?px:0));
    if(amount!=null){
      c.fillStyle='#2f424b';c.fillRect(x-w,y+h-4*px,2*w,3*px);
      c.fillStyle=accent||col;c.fillRect(x-w,y+h-4*px,2*w*amount,3*px)
    }
  }
  for(const v of group||[]){
    if(v.status==='safe'||v.status==='lost')continue;
    const down=v.status==='down',waiting=v.status==='waiting',hurt=s.t-v.hitAt<.24;
    const col=down||hurt?'#ff957f':waiting?'#8bedff':v.hp<v.maxHp*.4?'#ffba6e':'#a1ffdf';
    const text=down?v.name+' '+Math.ceil(v.bleed)+'s':v.name;
    const progress=down?v.revive||v.bleed/12:v.hp/v.maxHp;
    plate(v,down?31:66,text,col,progress,down&&v.revive?'#6bffbe':col);
    if(hurt&&motion){
      const [x,y]=project(v.x,v.y,30),f=(s.t-v.hitAt)/.24;
      c.beginPath();c.arc(x,y,(14+18*f)*px,0,TAU);
      c.strokeStyle='#ff5845';c.lineWidth=(3-2*f)*px;c.stroke()
    }
  }
  for(const b of crates||[]){
    const attendance=b.need>1?' · '+Math.min(b.crew,b.need)+'/'+b.need:'';
    plate(b,91,b.name+' '+Math.ceil(b.left)+'s'+attendance,b.left<=5?'#ff9773':caseLight[b.tier],b.armed?b.progress:null)
  }
  for(const e of effects)if(civicEvents.has(e.type)){
    const d=clamp((t-e.born)/640,0,1),chest=e.type==='chest',lost=e.type==='civilianLost';
    const col=chest?'#ffdc6e':lost?'#ff846a':'#92ffd6';
    const [x,y]=project(e.x,e.y,68+(motion?d*46:0));
    c.globalAlpha=1-d*d;
    if(!chest){
      const text=e.name+(lost?' 牺牲':e.type==='civilianRevive'?' 已救起':' 已上车');
      c.lineWidth=3*px;c.strokeStyle='#07141b';c.strokeText(text,x,y);c.fillStyle=col;c.fillText(text,x,y)
    }
    if(!lost&&motion)for(let i=0;i<16;i++){
      const a=i*2.4,r=(23+i*3)*Math.sqrt(d);
      const [u,v]=project(e.x+Math.sin(a)*r,e.y+Math.cos(a)*r,20+(26+i*2)*Math.sin(Math.PI*d));
      c.fillStyle=i%2?col:'#fff5c5';c.fillRect(u,v,3*px,5*px)
    }
  }
  c.restore()
}
// Shared telegraphs for both renderers. Coordinates and warning extents are
// always projected from the host's world-space geometry, not HUD pixels.
function tacticsLayer(c,s,t,project,px=1,me,webgl=false){
  const time=motion?t*.001:0;
  const trace=(points,color,width,fill)=>{
    c.beginPath();
    for(const [x,y,z] of points)c.lineTo(...project(x,y,z||0));
    c.lineWidth=width*px;c.strokeStyle=color;c.stroke();
    if(fill){c.closePath();c.fillStyle=fill;c.fill()}
  };
  const arcPoints=(x,y,r,start,length)=>{
    const count=Math.max(5,Math.ceil(36*length/TAU)),pts=[];
    for(let i=0;i<=count;i++){
      const a=start+length*i/count;
      pts.push([x+r*Math.cos(a),y+r*Math.sin(a)]);
    }
    return pts;
  };
  const ringAt=(x,y,r,color,width=1,fill,progress=1)=>{
    trace(arcPoints(x,y,r,-Math.PI/2,TAU*progress),color,width,fill)
  };
  const tag=(text,x,y,z,col,size=12)=>{
    const [u,v]=project(x,y,z);
    c.textAlign='center';c.font='800 '+size*px+'px system-ui,sans-serif';
    c.strokeStyle='#06111cd9';c.lineWidth=3*px;c.strokeText(text,u,v);
    c.fillStyle=col;c.fillText(text,u,v);
  };
  c.save();c.lineCap='round';c.lineJoin='round';
  const st=s.station;
  if(s.port){
    for(const e of s.port.exits){
      const {x,y,r}=e;
      if(me&&Math.hypot(x-me.x,y-me.y)>1260)continue;
      const col=Explore.exitColor(e);
      c.setLineDash([12*px,6*px]);ringAt(x,y,r,col,1.8,col+'17');c.setLineDash([]);
      if(e.progress)ringAt(x,y,r-7,col,5,null,e.progress);
      const status=Explore.exitLabel(e);
      tag(e.name+'  /  '+status,x,y+(y<250?r:-r),18,col,13);
      trace([[x-23,y],[x+23,y]],col,2.1);
      trace([[x+7,y-16],[x+23,y],[x+7,y+16]],col,2.1);
    }
    const b=s.port.boss;
    if(b.status==='dormant'&&me&&Math.hypot(b.x-me.x,b.y-me.y)<1220){
      c.setLineDash([9*px,10*px]);
      ringAt(b.x,b.y,b.r,'#f38f6dad',1.5,'#e63b190d');c.setLineDash([]);
      tag('首领巢穴  /  '+b.name,b.x,b.y,48,'#ff9470',13);
    }
    const marker=Explore.goal(s);
    if(marker&&(marker.kind==='waypoint'||marker.kind==='loot')){
      ringAt(marker.x,marker.y,32+Math.sin(time*4)*3,marker.tint,2);
      if(marker.kind==='waypoint')tag(marker.label,marker.x,marker.y,65,marker.tint);
    }
  }
  if(s.boat||s.port&&!webgl){
    const b=s.boat||s.port.exits.find(e=>e.id===2),{x,y,r}=b;
    if(!s.port)ringAt(x,y,r,'#79f9cd',1.6,'#30f4b311');
    if(!s.port&&b.progress)ringAt(x,y,r,'#e0ffbe',5,null,b.progress);
    if(!webgl){
      const hull=(d,h)=>[[x-83*d,y+86-35*d,h],[x+43*d,y+86-34*d,h],[x+100*d,y+86,h],
        [x+43*d,y+86+34*d,h],[x-83*d,y+86+35*d,h],[x-83*d,y+86-35*d,h]];
      trace(hull(1,0),'#0a1d24',6,'#233943');
      trace(hull(1,15),'#61daa7',2,'#456971');
      trace(hull(.78,15),'#a2bcbb',1,'#122c37');
      for(const u of [-39,-7,25])trace([[x+u,y+66,20],[x+u,y+106,20]],'#859ea1',7);
      trace([[x+26,y+61,24],[x+39,y+86,28],[x+26,y+111,24]],'#bcf8fa',3);
      trace([[x-84,y+86,15],[x-98,y+86,20]],'#091d24',10);
    }
    if(!s.port)tag('南岸快艇  '+b.crew+'/'+b.need+'  ·  '+b.eta+' 秒',x,y-122,28,'#9effd6',13);
  }
  for(const d of s.raidDrops||[]){
    const {x,y}=d,item=Raid.items[d.item.key];
    if(!item||me&&Math.hypot(x-me.x,y-me.y)>1420)continue;
    const col=['','#bacfce','#75edb0','#80c5ff','#ffc164'][item.tier];
    const k=item.tier===4?1.4:1;
    const [u,v]=project(x,y,webgl?26:7),[a,b]=project(x,y,36+item.tier*10+Math.sin(time*3)*4);
    const grad=c.createLinearGradient(u,v,a,b);
    grad.addColorStop(0,col+'d0');grad.addColorStop(1,col+'00');
    c.fillStyle=grad;c.beginPath();c.moveTo(u-4*px,v);c.lineTo(a-2*px,b);
    c.lineTo(a+2*px,b);c.lineTo(u+4*px,v);c.fill();
    // A rectangular case, with a clasp and a silhouette for each item class.
    c.save();c.translate(u,v);c.scale(px*k,px*k);
    c.fillStyle='#071117';c.fillRect(-11,-7,22,14);
    c.strokeStyle=col;c.lineWidth=1.3;c.strokeRect(-9,-5.5,18,11);
    c.fillStyle=col;c.fillRect(-3,-8,6,2);
    if(item.type==='gun'){
      c.fillRect(-7,-2,14,2);c.fillRect(-5,0,2,3);c.fillRect(-1,-3,4,1);c.fillRect(-1,0,3,2);
    }else if(item.type==='supply'){
      c.fillRect(-4,-1,8,2);c.fillRect(-1,-4,2,8);
    }else if(item.type==='mod'){
      c.beginPath();c.arc(0,0,3,0,TAU);c.stroke();c.fillRect(-5,-1,3,2);c.fillRect(2,-1,3,2);
    }else{
      c.beginPath();c.moveTo(-5,0);c.lineTo(0,-4);c.lineTo(5,0);c.lineTo(0,4);c.fill();
    }
    c.restore();
    if(item.tier===4)tag(item.name,x,y,webgl?79:65,col);
  }
  const l=st?.lord,boss=l&&s.zombies.find(z=>z.lord);
  if(boss){
    const tint=Bosses.specs[l.id].color;
    const {x,y}=boss;
    for(const n of l.nodes||[]){
      c.setLineDash([10*px,5*px]);c.lineDashOffset=time*22*px;
      trace([[x,y,43],[n.x,n.y,18]],'#ff598a',2);
      c.setLineDash([]);ringAt(n.x,n.y,n.r+4,tint,1.75);
      tag(n.label,n.x,n.y,74,tint);
    }
    if(l.pad){
      const p=l.pad;
      ringAt(p.x,p.y,p.r,'#97ffd7',2.4,p.crew?'#45ffc44a':'#45ffc414');
      ringAt(p.x,p.y,p.r-8,'#97ffd78c',1);
      trace([[p.x-15,p.y],[p.x+15,p.y]],'#baffa6',5);
      trace([[p.x,p.y-15],[p.x,p.y+15]],'#baffa6',5);
      tag(p.crew?'净化中':'站入净化圈',p.x,p.y+40,0,'#b6ffde');
    }
    if(l.lane){
      const q=l.lane;
      trace([[x,y],[q.x,q.y]],'#ffc86a88',3);
      trace(arcPoints(x,y,77,q.angle+Math.PI-1.45,2.9),'#ffec75',4);
      tag(q.by===me?.id?'横移避开':'散热口',x-96*Math.cos(q.angle),y-96*Math.sin(q.angle),14,'#ffed86');
    }
    if(l.marker!=null&&!l.weak){
      const p=s.players.find(p=>p.id===l.marker);
      if(p){
        const a=Math.atan2(p.y-y,p.x-x);
        trace([[x,y],[p.x,p.y]],'#d7aeff88',2);
        trace(arcPoints(x,y,104,a+Math.PI/3,Math.PI*4/3),'#baff9d',3);
        tag('交叉火力位',x-146*Math.cos(a),y-146*Math.sin(a),13,'#baff9d');
      }
    }
    const cue=l.weak?(boss.marked?'弱点 ×2':'弱点暴露')+(l.left?'  '+l.left+'s':''):boss.marked?'已标记 · 未破甲':'护甲阻挡';
    tag(cue,x,y,149,l.weak?'#fffa9e':tint,13);
  }
  if(st?.civilians&&!st.done){
    const {x,y,r}=st.exit;
    // Leave the part of the ring behind the ambulance out of the decal.
    trace(arcPoints(x,y,r,.32-Math.PI/2,TAU-.64),'#88ffc5',2,'#32f68a11');
    for(let i=0;i<3;i++){
      const z=y+24+(i+1-time%1)*18;
      trace([[x-13,z],[x,z-7],[x+13,z]],'#8dffc6',2.5)
    }
    tag('接应车',x,y-91,59,'#baffdd',13);
    if(st.phase==='contact'){
      trace(arcPoints(st.x,st.y,st.r,-.53,Math.PI+1.06),'#6ae6ff',2,'#48dcff14');
      tag('靠近接应',st.x,st.y+st.r-15,0,'#9aefff',13)
    }
    const warning=[];
    for(const v of st.civilians){
      if(v.status==='safe'||v.status==='lost')continue;
      if(v.status==='down'){
        ringAt(v.x,v.y,68,'#ff7655',2,'#ff5c3617');
        ringAt(v.x,v.y,64,'#b0ffdb',3,null,v.revive);
        tag('救治',v.x,v.y+51,0,'#ffb59c');
      }else{
        ringAt(v.x,v.y,17,v.inv?'#fef4be':'#8cffda',1.5);
      }
      if(st.alertActive&&(v.status==='following'||v.status==='down'))warning.push(v);
    }
    if(warning.length){
      // Trace the union of the two interruption ranges. Either escort can
      // silence the pulse, including in the space shared by both bubbles.
      const [a,b]=warning,d=b?Math.hypot(b.x-a.x,b.y-a.y):Infinity,r=125;
      const light='#ff945a',wash='#ff721c18';
      if(d>0&&d<2*r){
        const angle=Math.atan2(b.y-a.y,b.x-a.x),cut=Math.acos(d/(2*r));
        const outer=(p,start)=>arcPoints(p.x,p.y,r,start+cut,TAU-2*cut);
        trace(outer(a,angle).concat(outer(b,angle+Math.PI)),light,2.3,wash);
      }else for(const v of warning)ringAt(v.x,v.y,r,light,2.3,wash);
    }
  }else if(st?.alertActive){
    const r=st.r||90;
    ringAt(st.x,st.y,r,'#ff945a',3,'#ff721c18');
    ringAt(st.x,st.y,r*(.65+.3*(time*1.4%1)),'#ffde93',1.6);
    tag('圈内标记 · 切断尖啸',st.x,st.y-r,24,'#ffda88',13);
  }
  for(const b of s.chests||[]){
    const {x,y,r}=b,col=b.left<=5?'#ff9161':'#ffda62';
    c.setLineDash([9*px,5*px]);ringAt(x,y,r,col+'be',1.6,'#ffb8210c');c.setLineDash([]);
    if(b.progress)ringAt(x,y,r-4,col,3.5,null,b.progress);
    const [u,v]=project(x,y,25),[a,h]=project(x,y,146);
    const beam=c.createLinearGradient(u,v,a,h);
    beam.addColorStop(0,col+'92');beam.addColorStop(1,col+'00');
    c.fillStyle=beam;c.beginPath();c.moveTo(u-7*px,v);c.lineTo(a-16*px,h);
    c.lineTo(a+16*px,h);c.lineTo(u+7*px,v);c.fill();
    if(motion)for(let i=0;i<9;i++){
      const f=(time*.6+i*.237)%1;
      const [l,n]=project(x+Math.cos(2.4*i)*20,y+Math.sin(2.4*i)*14,23+100*f);
      c.fillStyle=col;c.fillRect(l,n,2*px,4*px)
    }
  }
  if(me&&window.Terrain)for(const box of s.loot||[]){
    const room=Terrain.rooms.find(r=>r.id===box.room);
    if(!room||Math.hypot(me.x-room.x,me.y-room.y)>=410)continue;
    const indoor=Terrain.roomAt(me.x,me.y)===room;
    if(s.port&&room.ladder){
      const pad=indoor?room.ladder.inside:room.ladder.outside;
      const col=indoor||s.port.ladder?'#91e4da':'#ccd6d6';
      ringAt(pad.x,pad.y,pad.r,col,1.5,col+'16');
      tag(indoor?'外梯 · 翻出':s.port.ladder?'攀入 · '+s.port.ladder+'s':'外梯 · 仓内放下',pad.x,pad.y,12,col);
    }
    if(box.opened&&!box.weapon)continue;
    const quiet=s.port&&PortRaid.switchHeld(s,me,box);
    if(s.port&&box.alarm){
      const pad=room.panel,col=quiet?'#a7ffce':'#ffd289';
      ringAt(pad.x,pad.y,pad.r,col,1.8,col+'1a');
      tag(box.unpowered?'已断电 '+box.unpowered+'s':quiet?'断电中':room.id===5?'断电闸':'断电圈 · 留人',pad.x,pad.y,8,col);
    }
    if(!indoor&&st?.phase==='contact'&&st.civilians&&Terrain.roomAt(st.x,st.y)===room)continue;
    const anchor=indoor?box:room.west&&me.x<room.west.x?room.west:room.door;
    const stock=({med:'医疗箱',ammo:'弹药箱',scrap:'零件箱'})[box.stock];
    const sign=s.port?(box.sealed?(quiet?'静默开箱':'军械箱 · 强开封近撤点'):
      box.alarm&&!quiet?'警报箱':stock||'搜刮物资'):s.mode==='raid'?(box.alarm?'警报箱 · 高价值':'搜刮物资'):box.alarm?'警报箱 · 满甲 + 双急救包':box.weapon?'换枪':stock||'物资箱';
    const color=box.alarm?'#ff8068':box.weapon?'#91e8ff':box.stock==='med'?'#88f7b7':box.stock==='scrap'?'#cda1ff':'#ffd27a';
    tag((indoor?'':'▾  '+room.name+' · ')+sign,anchor.x,anchor.y,indoor?48:16,color)
  }
  if(st?.kind==='siege'&&st.front&&!st.done){
    const {x,y,front}=st;
    const a=Math.atan2(front.y-y,front.x-x),u=Math.cos(a),v=Math.sin(a);
    const pos=(d,w,h)=>[x+u*d-v*w,y+v*d+u*w,h||0];
    const eta=(1-st.progress)*st.duration;
    const color=st.integrity<=35?'#ff4938':'#ffbb4d';
    for(const sign of [-1,1]){
      for(let i=0;i<10;i++)trace([pos(96+10*i,sign*76),pos(89+10*i,sign*87)],color+'bb',3);
    }
    if(st.started){
      // Incoming arrows race through the throat toward the firing line.
      const since=(st.progress*3%1)*st.duration/3;
      if(since<3&&eta>2)for(let j=0;j<4;j++){
        const r=220+51*j-(time*92)%51;
        trace([pos(r+15,-16),pos(r,0),pos(r+15,16)],'#ff7653c5',3)
      }
      const hp=st.integrity/st.maxIntegrity;
      for(let j=0;j<10;j++){
        const u=j*12-59;
        trace([pos(-86,u),pos(-86,u+8)],'#07141fb8',7);
        trace([pos(-86,u),pos(-86,u+8)],hp*10>j?color:'#354657',4);
      }
      if(since<2.6&&eta>2)tag('攻势 '+st.assault+' / 3',...pos(274,0,28),'#ff9272',14)
    }
  }
  const supply=s.crisis;
  if(supply?.type==='drop'){
    c.setLineDash([8*px,5*px]);ringAt(supply.x,supply.y,65,'#7dffb0',2,'#75ff9912');c.setLineDash([]);
    tag('空投补给',supply.x,supply.y,78,'#a9ffd0');
  }
  // Both renderers now draw their own device footprints within the scene.
  for(const z of s.zombies){
    const v=z.variant&&Abilities.variants[z.variant],{x,y}=z;
    if(z.pinned||z.furious){
      const u=z.r*.65;
      const col=z.pinned?'#ffb457':'#ef8bff',q=z.pinned?1:-1;
      trace([[x-u,y-4*q,4],[x,y+3*q,4],[x+u,y-4*q,4]],col,2.5)
    }
    if(!v)continue;
    const h=z.type==='tank'?87:z.type==='fast'?51:62;
    if(!z.wind){
      const [a,b]=project(x,y,h);
      c.fillStyle=v.color;c.beginPath();
      c.moveTo(a,b-3*px);c.lineTo(a+3*px,b);c.lineTo(a,b+3*px);c.lineTo(a-3*px,b);
      c.closePath();c.fill();
      continue
    }
    const k=clamp(1-z.wind/v.duration,0,1);
    if(z.variant==='jammer'||z.variant==='sapper'){
      // Only the destination is affected. The telegraph follows the same
      // locked coordinates as the server, even if the target has been sold.
      const jam=z.variant==='jammer',u=z.tx,vv=z.ty;
      c.setLineDash([6*px,5*px]);trace([[x,y,39],[u,vv,25]],v.color,1.9);c.setLineDash([]);
      ringAt(u,vv,v.r,v.color,2,v.color+'21');
      ringAt(u,vv,v.r-6,v.color,3,null,k);
      for(let i=0;i<3;i++){
        const d=(time*1.9+i/3)%1;
        if(jam)ringAt(u,vv,8+20*d,v.color+'be',1.4);
        else trace([[u-5+i*6,vv,11+21*d],[u-5+i*6,vv,21*d]],v.color,3)
      }
      ringAt(x,y,z.r+5,v.color,2,null,k);
    }else if(z.variant==='breaker'){
      // The throw locks onto the building at windup, even if it is destroyed.
      // Show both the interruptible source and the eventual blast footprint.
      const arc=[];
      for(let j=0;j<=16;j++){
        const u=j/16;
        arc.push([x+(z.tx-x)*u,y+(z.ty-y)*u,(1-u)*(56+u*480)]);
      }
      c.setLineDash([6*px,4*px]);
      trace(arc,v.color+'bc',1.6);
      ringAt(z.tx,z.ty,v.r,v.color,1.7,v.color+'28');
      c.setLineDash([]);
      ringAt(z.tx,z.ty,v.r-4,'#ff7449',3,null,k);
      ringAt(x,y,z.r+6,v.color,2,null,k);
    }else if(z.variant==='lunge'){
      const a=Math.atan2(z.ty-y,z.tx-x),u=Math.sin(a)*v.r,w=Math.cos(a)*v.r;
      trace([[x+u,y-w],[z.tx+u,z.ty-w],[z.tx-u,z.ty+w],[x-u,y+w]],v.color,1.8,v.color+'3a');
      const tip=[x+(z.tx-x)*k,y+(z.ty-y)*k];
      trace([[x,y],tip],'#ffb688',4);
      ringAt(z.tx,z.ty,v.r,v.color,1.5,v.color+'1b')
    }else{
      c.setLineDash([6*px,3*px]);ringAt(x,y,v.r,v.color,1.7,v.color+'1e');c.setLineDash([]);
      ringAt(x,y,v.r-4,v.color,3,null,k)
    }
    tag(v.name,x,y,h+9,v.color,12)
  }
  c.restore();
}
function atmosphere(c,mode,x,y,w,h,reach){
  const tint=({blackout:'#010615',fog:'#9ab7be',acid:'#809923',rush:'#fa3016'})[mode];
  if(!tint)return;
  const dense=mode==='blackout'||mode==='fog';
  const r=Math.max(125,Math.min(Math.hypot(w,h)*.55,(dense?1.05:1.42)*reach));
  const shade=c.createRadialGradient(x,y,r*.24,x,y,r);
  shade.addColorStop(0,tint+'00');
  shade.addColorStop(.5,tint+(dense?'16':'02'));
  shade.addColorStop(1,tint+(mode==='blackout'?'91':mode==='fog'?'52':'19'));
  c.fillStyle=shade;c.fillRect(0,0,w,h);
}
function draw(s,id,t,input){
  if(!s)return;
  const large=window.Terrain&&s.w===Terrain.W&&s.h===Terrain.H;
  if(W!==innerWidth||H!==innerHeight)resize();
  const dt=tick?Math.min(.1,(t-tick)/1000):.04;tick=t;
  const smooth=1-Math.exp(-dt*32);
  const next=new Map(),entities=[];
  // Player IDs are strings over WebSocket, but can also be numbers in practice.
  const evacuees=s.station?.civilians||[];
  const rivals=(s.rivals||[]).map(v=>({...v,hostile:true}));
  for(const p of s.players.concat(s.zombies,evacuees,rivals)){
    if(p.status==='lost'||p.status==='safe')continue;
    const key=p.profile?'c'+p.id:p.type?p.id:'p'+p.id,old=live.get(key),o={...p};
    if(old&&!p.air&&Math.hypot(p.x-old.x,p.y-old.y)<80){
      o.x=old.x+(p.x-old.x)*smooth;o.y=old.y+(p.y-old.y)*smooth;
      o.moving=Math.abs(old.x-p.x)+Math.abs(old.y-p.y)>.8;
    }
    if(p.connected!==false)entities.push(o);
    next.set(key,o);
  }
  live=next;
  if(evacuees.length)s={...s,station:{...s.station,civilians:evacuees.map(v=>next.get('c'+v.id)||v)}};
  const me=next.get('p'+id);if(!me)return;
  const hw=W/(2*scale),hh=H/(2*scale);
  // Keep the survivor clear of thumb zones and the top HUD near walls.
  const side=Math.min(232,Math.max(108,156/scale));
  const top=Math.min(230,Math.max(106,145/scale));
  const bottom=Math.min(275,Math.max(122,182/scale));
  cx=clamp(me.x,hw-side,s.w-hw+side);
  cy=clamp(me.y,hh-top,s.h-hh+bottom);
  if(hw>s.w/2+side)cx=s.w/2;
  if(2*hh>s.h+top+bottom)cy=s.h/2;
  if(motion&&shake>0){
    cx+=shake*Math.sin(.09*t);cy+=shake*Math.cos(.075*t);
  }
  shake=Math.max(0,shake-dt*27);
  meX=(me.x-cx)*scale+W/2;meY=(me.y-cy)*scale+H/2;
  c.setTransform(dpr,0,0,dpr,0,0);c.save();
  c.translate(W/2,H/2);c.scale(scale,scale);c.translate(-cx,-cy);
  box(cx-hw,cy-hh,2*hw,2*hh,'#07151e');
  const visible=(p,pad=60)=>Math.abs(p.x-cx)<hw+pad&&Math.abs(p.y-cy)<hh+pad;
  if(large){
    if(!port&&window.makeFlatPort)port=makeFlatPort(Terrain);
    if(port)port(c,cx,cy,hw,hh,motion?t:0,s.wave,s);
  }else{
    if(!arena)arena=window.makeArena();
    c.drawImage(arena,-300,-300);
    if(motion&&arena.animate)arena.animate(c,t,visible,s.wave);
  }
  for(const q of splats)if(visible(q,30)){
    for(const r of q.drops)box(q.x+r[0],q.y+r[1],r[2],r[2]*.8,'#5b2329b0');
  }
  const crew=s.players.filter(p=>p.connected).map(p=>next.get('p'+p.id));
  if(s.camp)Stronghold.flat(c,s,t,motion,visible);
  if(large&&window.Charts)Charts.route(c,s,me,(x,z)=>[x,z],motion?t:0);
  if(evacuees.length)ambulance(s.station.exit,motion?t:0);
  else if(!s.port&&s.station&&s.station.kind!=='hunt'&&s.station.kind!=='camp')mission(s.station,t,crew);
  for(const chest of s.chests||[])if(visible(chest,100))cache(chest);
  if(s.camp)Stronghold.hud(c,s,me,t,(x,y,h=0)=>[x,y-h*.64],1/scale,motion,true);
  if(s.crisis?.type==='drop'){
    const {x,y}=s.crisis;
    box(x-22,y-18,44,36,'#091717');box(x-20,y-16,40,30,'#739055');
    for(const sign of [-1,1])box(x+13*sign,y-16,4,30,'#283930');
    plus(x,y-2,9,'#f3ffff');glow(x,y,46,'#93ffbd77');
  }
  tacticsLayer(c,s,t,(x,y,h=0)=>[x,y-h*.67],1/scale,large?me:null);
  skills??=createFlatSkills(c,{box,line,ring,circle,plus,sprite});
  skills.begin(t,motion,cy-hh);
  for(const f of s.gadgets||[])if(visible(f,f.r+12))skills.device(f);
  for(const h of s.strikes)strike(h);
  for(const f of s.fields)if(visible(f,f.r+28))field(f,me);
  medicRange(me,evacuees.length?crew.concat(s.station.civilians.filter(v=>v.status==='following'||v.status==='down')):crew);
  for(const h of s.hazards)hazard(h,me);
  for(const d of s.drops)medkit(d,t);
  if(me.hp){
    glow(me.x,me.y,110,'#fece7935');aim(me,input,large);
  }
  entities.sort((a,b)=>a.y-b.y);
  for(const p of entities)if(p!==me&&visible(p,90)){
    if(p.profile)civilian(p,motion?t:0,s.t);else if(p.type)zombie(p,t);else player(p,t,false);
  }
  const lock=next.get(me.aimTarget)||(me.aimTarget!=null&&next.get('p'+me.aimTarget));
  if(me.hp&&lock&&visible(lock,90)&&window.Charts){
    const radius=lock.hostile?20:lock.r;
    const zone=aimedPart(input,me,lock);
    const [x,y]=lock.hostile?[lock.x,lock.y-7]:flatPoint(lock,zone);
    zoneSight(c,x,y,radius*1.32,zone,!!input.fire);
  }
  // A tank in the foreground must not hide the survivor the user controls.
  player(me,t,true);
  for(const f of s.fields)if(f.type==='shield'&&visible(f,f.r+28))skills.glass(f);
  effects=effects.filter(e=>t-e.born<(e.type==='shot'?205:e.type==='pulse'||e.type==='heal'||e.type==='revive'?990:650));
  // Keep long tracers even when their muzzle starts outside the viewport.
  for(const e of effects)if(e.x2!=null||visible(e,Math.max(270,e.r||0)))effect(e,t);
  for(const r of rivals){
    const p=next.get('p'+r.id);
    if(!p||!visible(p,60))continue;
    const col='#ff675d',text='敌 '+p.squad+' · '+(p.hp?Array.from(p.name).slice(0,6).join(''):'倒地');
    ring(p.x,p.y,24,col,2/scale);
    const size=Math.max(13,11/scale),margin=6.4*size;
    if(Math.abs(p.x-cx)<hw)label(text,clamp(p.x,cx-hw+margin,cx+hw-margin),p.y-46,size,col);
    box(p.x-20,p.y-39,40,5,ink);box(p.x-20,p.y-39,40*p.hp/p.maxHp,4,col);
  }
  for(const p of crew){
    name(p,p.id===id,crew);
    if(s.station?.carrier===p.id){
      c.save();c.translate(p.x-25,p.y-28);c.scale(.68,.68);cell(0,0);c.restore();
    }
  }
  const marked=new Set();
  for(const m of s.pings){
    if(m.target&&marked.has(m.target))continue;
    marked.add(m.target);ping(m,t,next.get(m.target),me.linkTarget!=null&&m.target===me.linkTarget);
  }
  for(const [key,value] of hits)if(t-value.born>290)hits.delete(key);
  for(const [key,value] of recoil)if(t-value>100)recoil.delete(key);
  civicLabels(c,s,me,(x,y,h=0)=>[x,y-h*.67],1/scale,t,effects);
  c.restore();
  box(0,0,W,H,vignette);
  atmosphere(c,s.crisis?.type,meX,meY,W,H,scale*350);
  indicators(s,id);
  if(flash>0){
    c.globalAlpha=flash*(motion ? .22 : .1);box(0,0,W,H,'#fb3622');
    c.globalAlpha=1;flash=Math.max(0,flash-dt*3.7);
  }
}
window.Art={
  reset,event,draw,colors,portrait,tacticsLayer,atmosphere,civicLabels,
  combatZoom:value=>{scale*=value/zoom;zoom=value},
  findZone,pickZone,zoneSight,aimedPart,contact,
  origin:()=>[meX,meY],
  world:(x,y)=>[cx+(x-W/2)/scale,cy+(y-H/2)/scale],
  ground:(x,y)=>{
    if(!tick)return null;
    const point={x:cx+(x-W/2)/scale,y:cy+(y-H/2)/scale};
    return window.Stronghold?Stronghold.pick(point.x,point.y,point):point
  },
  motion:enabled=>{motion=!!enabled}
};
})();

