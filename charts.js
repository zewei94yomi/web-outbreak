// Shared terrain survey and navigation for WebGL, Canvas and the squad map.
;(function () {
  'use strict';
  const node=typeof module!=='undefined'&&module.exports;
  const Terrain=node?require('./terrain.js'):globalThis.Terrain;
  const { W, H, height, zones, buildings } = Terrain;
  const large = s => s.w === W && s.h === H;
  const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  const zone = p => zones.reduce((a,b) => distance(a,p) < distance(b,p) ? a : b);
  let survey;
  function background() {
    if (survey) return survey;
    const canvas = survey = document.createElement('canvas');
    canvas.width=1200;canvas.height=765;
    const c=canvas.getContext('2d'), img=c.createImageData(canvas.width,canvas.height);
    // One relief raster with slope shading and 15-unit contours.
    for(let y=0,k=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++,k+=4){
      const u=x/.3,v=y/.3,h=height(u,v),a=(h+56)/181;
      const contour=Math.floor((h+3)/15)!==Math.floor((height(u+4,v+4)+3)/15);
      const value=(height(u+18,v+18)-h)*2+(contour?16:0);
      img.data[k]=10+a*30+value;
      img.data[k+1]=33+a*48+value;
      img.data[k+2]=47+a*36+value;
      img.data[k+3]=255
    }
    c.putImageData(img,0,0);
    c.scale(.3,.3);
    c.fillStyle='#80ccde28';
    for(let x=0;x<W;x+=250)c.fillRect(x,0,2,H);
    for(let y=0;y<H;y+=250)c.fillRect(0,y,W,2);
    const lanes=[[760,0,760,H],[2000,0,2000,H],[3240,0,3240,H],[0,490,W,490],[0,1275,W,1275],[0,2060,W,2060]];
    c.beginPath();
    for(const [x,y,u,v] of lanes){c.moveTo(x,y);c.lineTo(u,v)}
    for(const [color,width] of [['#77d0d42e',121],['#102d3bbd',113],['#bbe4ec49',5]]){
      c.strokeStyle=color;c.lineWidth=width;
      if(width===5)c.setLineDash([30,25]);
      c.stroke()
    }
    c.setLineDash([]);
    c.strokeStyle='#a3dae484';c.lineWidth=5;
    c.beginPath();c.arc(W/2,H/2,167,0,Math.PI*2);c.stroke();
    c.fillStyle='#071b27';
    for(const b of buildings){
      const {x,y,w,h,kind}=b;
      c.save();c.translate(x,y);
      c.fillRect(-w/2+8,-h/2+12,w,h);
      c.beginPath();
      if(kind==='tank')c.arc(0,0,w*.49,0,Math.PI*2);
      else c.rect(-w/2,-h/2,w,h);
      c.fillStyle=({tower:'#98734d',tank:'#746b5b',warehouse:'#4a7081',container:'#865443'})[kind];
      c.fill();c.strokeStyle='#aad0d0';c.lineWidth=5;c.stroke();
      c.fillStyle='#c0d7df65';
      if(kind==='tank'){c.beginPath();c.arc(0,0,11,0,Math.PI*2);c.fill()}
      else if(kind==='tower'){c.strokeRect(-19,-19,38,38)}
      else for(let i=-w/2+14;i<w/2;i+=24)c.fillRect(i,-h/2+9,4,h-18);
      c.restore()
    }
    for(const b of Terrain.fortWalls||[]){
      c.fillStyle='#061825';c.fillRect(b.x-b.w/2+10,b.y-b.h/2+13,b.w,b.h);
      c.fillStyle=['#cd6b40','#528398','#e08538'][b.fort];
      c.fillRect(b.x-b.w/2,b.y-b.h/2,b.w,b.h);
      c.strokeStyle='#fcd396';c.strokeRect(b.x-b.w/2,b.y-b.h/2,b.w,b.h);
    }
    return canvas;
  }
  function canSilence(st,me) {
    if(!me?.hp||!st?.alertActive)return false;
    if(!st.civilians)return distance(me,st)<=st.r&&Terrain.clear(me,st);
    return st.civilians.some(v=>(v.status==='following'||v.status==='down')&&distance(me,v)<=125&&Terrain.clear(me,v));
  }
  function nearestChest(s,me) {
    let closest;
    for(const b of s.chests||[])if(!closest||distance(me,b)<distance(me,closest))closest=b;
    return closest;
  }
  function rendezvous(s){
    return s.boat&&(window.OutbreakBoat||s.boat.progress>0);
  }
  // A compass aims at the next action, including the teammates assigned
  // to flank the lure. The server never imposes a class requirement.
  function bossGoal(s,me){
    const lord=s.station?.lord;
    if(!lord)return null;
    if(s.port&&!s.zombies.some(z=>z.lord&&distance(me,z)<625))return null;
    const team=s.players.filter(p=>p.connected&&p.hp).sort((a,b)=>a.slot-b.slot);
    const boss=s.zombies.find(z=>z.lord);
    if(!boss)return null;
    if(lord.nodes?.length){
      if(lord.first===me.id&&team.length>1)return null;
      return lord.nodes[Math.max(0,team.findIndex(p=>p.id===me.id))%lord.nodes.length];
    }
    if(lord.pad){
      const keeper=team.find(p=>distance(lord.pad,p)<=lord.pad.r&&Terrain.clear(p,lord.pad))||
        team.reduce((best,p)=>!best||distance(p,lord.pad)<distance(best,lord.pad)?p:best,null);
      if(keeper?.id===me.id&&(!lord.weak||team.length>1))return lord.pad;
    }
    const side=lord.lane&&lord.lane.by!==me.id;
    const marker=lord.marker!=null&&lord.marker!==me.id&&team.find(p=>p.id===lord.marker);
    if(team.length>=2&&(side||marker&&!lord.weak)){
      const a=side?lord.lane.angle:Math.atan2(marker.y-boss.y,marker.x-boss.x);
      for(const offset of [0,.7,-.7,1.2,-1.2]){
        const pos={x:boss.x-152*Math.cos(a+offset),y:boss.y-152*Math.sin(a+offset),label:side?'背后散热口':'交叉火力位'};
        if(Terrain.walkable(pos.x,pos.y,18)&&Terrain.clear(pos,boss))return pos;
      }
    }
    return null;
  }
  // Recommend complementary positions, but let players exchange jobs in the field.
  function assignment(s,me) {
    if(s.port)return window.Explore?.goal(s)||null;
    const st=s.station;
    if(!st||st.done)return null;
    if(rendezvous(s))return s.boat;
    if(st.lord)return bossGoal(s,me)||st;
    if(s.camp){
      if(s.camp.phase!=='day')return s.camp.core?st:null;
      const full=s.camp.capacity&&s.camp.materials>=s.camp.capacity;
      const finds=[...(full?[]:s.camp.caches),...s.loot.filter(b=>!b.opened)];
      const cost=b=>distance(me,b)+(b.room?100:0);
      return finds.sort((a,b)=>cost(a)-cost(b))[0]||null;
    }
    if(st.kind==='siege'&&st.aux){
      if(s.players.filter(p=>p.connected&&p.hp).length===1)return st.aux;
      if(st.gunner==null)return st;
      const runner=s.players.filter(p=>p.connected&&p.hp&&p.id!==st.gunner)
        .sort((a,b)=>distance(a,st.aux)-distance(b,st.aux))[0];
      if(runner?.id===me.id)return st.aux;
    }
    if(st.stalled&&!st.split)return st.aux;
    if(st.vault&&!st.split&&!st.aux.progress)return st.aux;
    if(st.split&&st.aux){
      const crew=s.players.filter(p=>p.connected&&p.hp).sort((a,b)=>a.slot-b.slot);
      const inA=p=>distance(p,st)<=st.r;
      const inB=p=>distance(p,st.aux)<=st.aux.r;
      // Leave one operator on each occupied pad. Route duplicate
      // operators toward the empty pad if both came to the same tower.
      const atA=crew.find(inA),atB=crew.find(inB);
      if(atA?.id===me.id)return st;
      if(atB?.id===me.id)return st.aux;
      if(!!atA!==!!atB)return atA?st.aux:st;
      if(inB(me))return st.aux;
      if(inA(me))return st;
      return crew.findIndex(p=>p.id===me.id)%2===1?st.aux:st
    }
    if(st.kind==='relay'&&st.aux&&!st.aux.done&&distance(me,st.aux)<distance(me,st))return st.aux;
    return st
  }
  function target(s,me) {
    if(s.port){
      const route=window.Explore?.goal(s);
      if(route)return route;
      return s.pings.find(m=>m.kind==='rally'||m.kind==='supply')||null;
    }
    const aid=s.players.find(p=>p.connected&&!p.hp&&p.raid?.status!=='dead'&&p!==me);
    if(aid)return aid;
    if(rendezvous(s))return s.boat;
    if(s.station?.civilians&&!s.station.done){
      const st=s.station;
      if(st.civilians.some(v=>v.status==='down'))return st;
      if(st.alertActive&&!canSilence(st,me)){
        const nearby=st.civilians.filter(v=>v.status==='following').sort((a,b)=>distance(me,a)-distance(me,b));
        if(nearby.length)return nearby[0];
      }
    }
    if(s.camp?.core&&s.camp.phase!=='day'&&distance(me,s.camp.core)>245)return s.station;
    for(let i=s.pings.length-1;i>=0;i--){
      const m=s.pings[i];
      if(m.kind==='rally'||m.kind==='supply'||(m.kind==='radio'&&!s.station?.split))return m
    }
    const site=assignment(s,me);
    if(site)return site;
    // Guide the team to stragglers hidden behind buildings after a task.
    if(s.station?.done&&s.chests?.length)return nearestChest(s,me);
    if(s.station?.done&&s.zombies.length&&s.zombies.length<6){
      return s.zombies.reduce((a,b)=>distance(a,me)<distance(b,me)?a:b)
    }
    return null
  }
  // The tactical view and the guidance arrows share the path. Update it
  // after a short walk or when the objective moves to another corner.
  let cachedPath;
  function path(me,goal){
    if(cachedPath&&distance(cachedPath.from,me)<9&&distance(cachedPath.goal,goal)<8&&
       Terrain.clear(me,cachedPath.steps[0],18))return cachedPath.steps;
    const steps=[];
    let p=me;
    for(let i=0;i<16;i++){
      const next=Terrain.waypoint(p,goal);
      steps.push(next);
      if(distance(next,p)<1||distance(next,goal)<1)break;
      p=next
    }
    cachedPath={from:me,goal,steps};
    return steps
  }
  // A short sequence of chevrons indicates the next passable corner, even
  // when the goal itself is off screen or on the other side of a warehouse.
  function route(c,s,me,project,t){
    if(!large(s)||!me?.hp||s.phase!=='playing')return;
    const goal=target(s,me);
    if(!goal||distance(me,goal)<(goal.kind==='loot'?Game.SEARCH_RADIUS:(goal.r||52)*.9))return;
    const step=path(me,goal)[0];
    const length=distance(step,me);
    if(length<1)return;
    const dx=(step.x-me.x)/length,dy=(step.y-me.y)/length;
    const point=d=>project(me.x+dx*d,me.y+dy*d);
    c.save();c.lineJoin='round';c.lineCap='round';
    for(let i=0;i<4;i++){
      const d=53+i*30+((t*.042)%30);
      if(d>distance(me,goal)-15||d>length+19)break;
      const [x,y]=point(d),[u,v]=point(d+8);
      c.save();c.translate(x,y);c.rotate(Math.atan2(v-y,u-x));
      c.globalAlpha=Math.min(.86,(177-d)/67,(d-46)/28);
      c.beginPath();c.moveTo(-4,-5);c.lineTo(2,0);c.lineTo(-4,5);
      c.strokeStyle='#071a23';c.lineWidth=5;c.stroke();
      c.strokeStyle=goal.tint|| (goal.hp===0?'#7effae':goal.kind==='rally'||goal.tier?'#ffce68':'#7deaff');
      c.lineWidth=2.5;c.stroke();c.restore()
    }
    c.restore()
  }
  function reticle(c,x,y,r,fire){
    c.save();c.translate(x,y);
    const radius=Math.max(13,r+3);
    c.beginPath();
    for(let i=0;i<4;i++){
      c.rotate(Math.PI/2);
      c.moveTo(radius*Math.cos(.34),-radius*Math.sin(.34));
      c.arc(0,0,radius,-.34,.34);
      c.moveTo(radius-3,0);c.lineTo(radius+4,0);
    }
    c.lineWidth=4;c.strokeStyle='#07131eb0';c.stroke();
    c.lineWidth=2;c.strokeStyle=fire?'#ffad43':'#c5fff4';c.stroke();
    c.restore()
  }
  function raidSurvey(c,s,me,full){
    const {port}=s;
    const area=Explore.zone(s,me);
    const unit=full?Math.max(4.3,Math.min(9.5,W/c.canvas.clientWidth)):19;
    const narrow=full&&c.canvas.clientWidth<460;
    const black='#111716', white='#f7eedb';
    const ring=(x,y,r,col,width=1.5)=>{
      c.beginPath();c.arc(x,y,r,0,Math.PI*2);
      c.strokeStyle=col;c.lineWidth=unit*width;c.stroke();
    };
    const title=(x,y,v,col,weight=700,size=12)=>{
      c.fillStyle=col;c.font=weight+' '+Math.round(unit*size)+'px system-ui,sans-serif';
      c.lineWidth=3.4*unit;c.strokeStyle='#101717e8';c.strokeText(v,x,y);c.fillText(v,x,y);
    };
    c.save();c.textAlign='center';c.textBaseline='middle';c.lineJoin='round';
    c.fillStyle='#171d1982';c.fillRect(0,0,W,H);
    for(const sector of port.zones){
      const {x,y,w,h,name,risk:r}=sector;
      const color=Explore.risk[r];
      c.fillStyle=color+(sector===area?'36':'21');c.fillRect(x,y,w,h);
      if(full){
        c.strokeStyle='#ede3c44d';c.lineWidth=unit*.75;c.setLineDash([5*unit,4*unit]);c.strokeRect(x,y,w,h);c.setLineDash([]);
        const at=x===0?835:3165,top=y===0?100:H-100;
        const gear=c.canvas.clientWidth>=710?'    ·    '+sector.loot:'';
        title(at,top,Explore.short[r]+'  /  '+name+'   '+Explore.rank[r]+gear,color,750,narrow?10:13);
      }
    }
    for(const q of s.loot){
      if(q.opened)continue;
      const signal=port.signal?.room===q.room;
      const color=signal||q.sealed?'#ffc163':q.tier>=3?'#ffdc9e':white;
      if(!full&&!signal&&!q.sealed)continue;
      const r=(full?(narrow?5:7):3.2)*unit;
      c.save();c.translate(q.x,q.y);
      c.fillStyle=black;c.fillRect(-r*1.35,-r*1.07,2.7*r,2.14*r);
      c.fillStyle=color;c.fillRect(-r,-r*.75,r*2,r*1.5);
      c.fillStyle=black;c.fillRect(-r,-r*.2,r*2,r*.23);c.fillRect(-r*.16,-r*.2,r*.32,r*.55);
      if(signal||q.sealed)ring(0,0,r*1.85,color);
      if(q.alarm&&full){
        c.fillStyle='#fc8549';c.beginPath();c.arc(r,-r*.73,r*.5,0,2*Math.PI);c.fill();
      }
      if(full&&!narrow){
        const label=signal?'补给 '+Math.ceil(port.signal.left)+'s':(q.sealed?'军械 · ':'')+Terrain.rooms.find(room=>room.id===q.room)?.name;
        title(0,q.y<350?r*2.2:-r*2.2,label,color,600,11);
      }
      c.restore();
    }
    const boss=port.boss,bCol=boss.status==='dead'?'#c1b8a7':'#ff8d68';
    if(full){
      c.setLineDash([6*unit,4*unit]);ring(boss.x,boss.y,boss.r,bCol+'a9',1);c.setLineDash([]);
      c.fillStyle=bCol+'14';c.fill();
    }
    // Stencilled skull, chest and exit symbols are also legible without colour.
    c.save();c.translate(boss.x,boss.y);c.scale(unit,unit);
    const r=full?11:4;
    c.fillStyle=black;c.beginPath();c.arc(0,0,r*1.4,0,Math.PI*2);c.fill();
    c.fillStyle=bCol;c.beginPath();c.arc(0,-r*.17,r*.83,0,Math.PI*2);c.fill();
    c.fillRect(-.5*r,0,r,r*.85);
    c.fillStyle=black;
    for(const sign of [-1,1]){
      c.fillRect(r*(sign*.38-.16),-r*.24,.34*r,.32*r);
      c.fillRect(r*(sign*.18-.07),r*.55,.14*r,r*.4);
    }
    c.restore();
    if(full)title(boss.x,boss.y+unit*24,boss.name,bCol,750,narrow?10:12);
    for(const e of port.exits){
      const col=Explore.exitColor(e),size=full?10:4;
      const R=unit*size;
      c.fillStyle=black;c.fillRect(e.x-R*1.1,e.y-R*1.1,R*2.2,R*2.2);
      c.strokeStyle=col;c.lineWidth=R*.21;
      c.strokeRect(e.x-R,e.y-R,R*2,R*2);
      c.beginPath();c.moveTo(e.x-R*.52,e.y);c.lineTo(e.x+R*.55,e.y);
      c.moveTo(e.x+R*.05,e.y-R*.52);c.lineTo(e.x+R*.55,e.y);c.lineTo(e.x+R*.05,e.y+R*.52);c.stroke();
      if(full){
        const side=e.x>W-400;
        title(side?e.x-unit*40:e.x,side?e.y:e.y+(e.y<H/2?1:-1)*unit*22,e.name,col,750,narrow?10:12);
      }
    }
    c.restore();
    return area;
  }
  function surveyMap(c,s,me,full){
    let area=zone(me),elevation=Math.round(height(me.x,me.y));
    c.drawImage(background(),0,0,W,H);
    c.fillStyle='#01111b42';c.fillRect(0,0,W,H);
    if(s.port)area=raidSurvey(c,s,me,full);
    else if(full){
      const textSize=Math.max(61,Math.min(129,Math.round(45500/c.canvas.clientWidth)));
      c.save();c.font='bold '+textSize+'px system-ui,sans-serif';c.textAlign='center';
      c.lineWidth=textSize*.24;c.lineJoin='round';c.strokeStyle='#0a222e';
      for(const z of zones){
        c.fillStyle=area===z?'#ffcd7f':'#d9ecef';
        c.strokeText(z.name,z.x,z.y-209);c.fillText(z.name,z.x,z.y-209)
      }
      c.restore()
    }
    if(full&&!s.port){
      c.save();
      const r=Math.min(62,Math.max(30,20000/c.canvas.clientWidth));
      for(const box of s.loot||[]){
        if(box.opened&&!box.weapon||s.station?.room===box.room&&!s.station.done)continue;
        c.fillStyle='#06161c';c.fillRect(box.x-r-5,box.y-.8*r-5,r*2+10,r*1.6+10);
        c.fillStyle=box.alarm?'#ff654e':box.weapon?'#91e8ff':box.stock==='med'?'#88f7b7':box.stock==='scrap'?'#cda1ff':'#ffc356';c.fillRect(box.x-r,box.y-.8*r,r*2,r*1.6);
        c.fillStyle='#453119';c.fillRect(box.x-r,box.y-.25*r,r*2,r*.22);
        c.fillRect(box.x-.18*r,box.y-.16*r,.36*r,.41*r);
        if(box.alarm){
          c.fillStyle='#3d100d';c.fillRect(box.x-.4*r,box.y-.8*r,.8*r,1.6*r);
          c.fillStyle='#fff0b7';c.fillRect(box.x-.12*r,box.y-.63*r,.24*r,.8*r);
          c.fillRect(box.x-.12*r,box.y+.35*r,.24*r,.25*r)
        }
      }
      c.restore()
    }
    const goal=target(s,me);
    if(goal&&me.hp){
      c.save();c.strokeStyle=goal.tint||'#b1fcfd';c.lineWidth=full?8:15;
      if(s.port){
        c.beginPath();c.arc(goal.x,goal.y,full?94:110,0,Math.PI*2);
        c.stroke();
      }
      c.setLineDash([26,22]);
      c.beginPath();c.moveTo(me.x,me.y);
      for(const step of path(me,goal))c.lineTo(step.x,step.y);
      c.stroke();c.restore()
    }
    return {name:area.name,level:(elevation>0?'+':'')+elevation,risk:area.risk,loot:area.loot}
  }
  if(node)module.exports={bossGoal};
  else window.Charts={large,route,reticle,surveyMap,assignment,canSilence,nearestChest,bossGoal,rendezvous};
})();
