// The host moves and damages evacuees. Their leader, injuries and boarding
// state travel in the station snapshot, never as extra LAN seats.
;(function(){
  'use strict';
  const node=typeof module!=='undefined'&&module.exports;
  const T=node?require('./terrain.js'):globalThis.Terrain;
  const career=node?require('./career.js'):null;
  const radius=14;
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const near=(a,b,r)=>dist(a,b)<=r&&T.clear(a,b);
  const profiles={
    nurse:{hp:48,names:['苏晴','小乔','方敏','贺秀','苏梅']},
    driver:{hp:58,names:['陈师傅','老杨','阿坤','吴师傅','罗叔']},
    porter:{hp:68,names:['大卫','阿亮','小武','雷哥','阿波']},
    scout:{hp:54,names:['阿岚','小麦','南星','小禾','夏雨']}
  };
  function start(g,s){
    const van=g.mode==='convoy',index=(g.wave-1)%5;
    const pair=[van?'driver':'nurse',(s.serial+index)%2?'scout':'porter'];
    // Hide the first pair just inside a loading bay. Later calls alternate
    // between stranded groups on the road and other warehouse interiors.
    const rooms=T.rooms.filter(r=>dist(r,s)<620&&r.id!==g.station?.room);
    const room=rooms.length&&(g.wave===1||s.serial%2===1)&&rooms[(s.serial+index)%rooms.length];
    if(room){s.x=room.x;s.y=room.door.y-48}
    const exits=T.zones.filter(z=>dist(z,s)>930&&dist(z,s)<1650);
    const station=exits[(s.serial+g.wave)%exits.length];
    s.exit={x:station.x,y:station.y,r:118,label:'接应车'};
    s.phase='contact';s.r=room?66:90;s.label='受困人员';s.lost=s.saved=0;s.failed=false;
    s.distance=dist(s,s.exit);
    s.tip=room?'从南门进入'+room.name+'，接出两名幸存者':'靠近两名幸存者，护送他们上车';
    s.civilians=pair.map((profile,i)=>{
      const {hp,names}=profiles[profile];
      return {id:'c'+s.serial+'-'+i,profile,name:names[index],
        x:s.x+(i?29:-29),y:s.y,a:Math.PI/2,moving:false,
        hp,maxHp:hp,status:'waiting',leader:null,bleed:0,revive:0,inv:0,hitAt:-10};
    });
  }
  function hurt(g,v,damage,by){
    if(v.status!=='following'||v.inv||g._shield(v))return;
    v.hp=Math.max(0,v.hp-damage);
    v.inv=.75;v.hitAt=g.t;
    if(!v.hp){
      v.status='down';v.bleed=12;v.moving=false;
      g._event('civilianDown',v,by,v.id).name=v.name;
    }
  }
  function revive(g,v,p){
    v.hp=Math.round(v.maxHp*.65);v.inv=2;
    v.status='following';v.bleed=v.revive=0;v.leader=p.id;
    p.revives++;
    g._event('civilianRevive',v,p.id,v.id).name=v.name;
  }
  // Consume each pulse only once even though its effect event persists for
  // several network updates. The guard's field is checked at impact.
  function aid(g,s,team,dt){
    for(const v of s.civilians)v.inv=Math.max(0,v.inv-dt);
    for(const e of g.events){
      if(e.type!=='pulse'||e.id<=(s.lastPulse||s.serial))continue;
      s.lastPulse=e.id;
      const medic=team.find(p=>p.id===e.by);
      if(!medic)continue;
      for(const v of s.civilians){
        if(!near(v,e,175))continue;
        if(v.status==='down')revive(g,v,medic);
        else if(v.status==='following'){
          const n=Math.min(v.maxHp-v.hp,45);
          medic.healing+=n;v.hp+=n;
        }
      }
    }
  }
  function treat(g,v,dt,team){
    const help=team.filter(p=>!p.hitThisTick&&near(v,p,68));
    const rank=p=>(career||globalThis.Career)?.rank(p,'medic')||0;
    const speed=help.reduce((n,p)=>n+(p.role==='medic'?2:1)*(1+.15*rank(p)),0);
    v.revive=help.length?v.revive+dt*speed*(g.upgrades.includes('triage')?2:1)/1.8:0;
    if(v.revive>=1-1e-8){
      revive(g,v,help[0]);
      for(const p of help.slice(1))p.revives++;
      return;
    }
    v.bleed=Math.max(0,v.bleed-dt);
    if(v.bleed<=1e-8){
      v.status='lost';v.leader=null;v.bleed=v.revive=0;
      g._event('civilianLost',v,null,v.id).name=v.name;
    }
  }
  function board(g,v,team){
    v.status='safe';v.moving=false;
    const e=g._event('evacuated',v,v.leader,v.id);
    e.name=v.name;e.profile=v.profile;
    if(v.profile==='nurse'){
      const p=team.find(q=>q.id===v.leader&&q.kits<3)||team.find(q=>q.kits<3);
      if(p){p.kits++;e.bonus=p.name+' 获得急救包'}
    }else if(v.profile==='driver'){
      if(g.parts<12){g.parts++;e.bonus='零件 +1'}
    }else if(v.profile==='porter'){
      for(const p of team)p.reserve=Math.min(p.capacity,p.reserve+p.mag);
      e.bonus='全队补弹';
    }else{
      for(const p of team)p.plates=Math.min(75,p.plates+10);
      e.bonus='全队补甲';
    }
  }
  function follow(g,s,v,i,team,dt){
    const nearest=team.reduce((a,b)=>dist(v,a)<=dist(v,b)?a:b);
    const prior=team.find(p=>p.id===v.leader);
    // A close escort can take over after a dash, disconnect or casualty.
    // Keep the current guide in a tightly packed group to prevent jitter.
    let guide=prior&&dist(v,prior)<dist(v,nearest)+210?prior:nearest;
    // A sentry holding the doorway must not strand both passengers while
    // the rest of the squad moves out for the rendezvous. A south-facing
    // loading bay can require initially running away from the exit.
    if(team.length>1&&Math.hypot(guide.control.mx,guide.control.my)<.1){
      const inside=T.roomAt(v.x,v.y);
      const runner=team.find(p=>Math.hypot(p.control.mx,p.control.my)>.3&&
        ((inside&&p.control.my>.3)||dist(p,s.exit)+50<dist(guide,s.exit))&&near(v,p,152));
      if(runner)guide=runner;
    }
    v.leader=guide.id;
    const loading=dist(v,s.exit)<230&&near(guide,s.exit,s.exit.r+25);
    const d=dist(v,guide);
    let goal=loading?s.exit:guide;
    // Form a staggered pair behind the running guide. Never use gun aim as
    // heading; a burst aimed behind the squad must not send them forward.
    if(!loading&&T.clear(v,guide,radius)){
      const {mx,my}=guide.control,len=Math.hypot(mx,my);
      const offset=i?27:-27;
      const slot=len>.1?{x:guide.x-(52*mx+offset*my)/len,y:guide.y-(52*my-offset*mx)/len}:
        {x:guide.x+offset,y:guide.y+39};
      if(T.clear(v,slot,radius)&&T.clear(guide,slot,radius)&&T.walkable(slot.x,slot.y,radius))goal=slot;
      else if(d<38)return;
    }
    const step=T.waypoint(v,goal,radius);
    const distance=dist(v,step);
    if(distance<.1)return;
    const pace=Math.min(236,(v.profile==='scout'?169:151)+Math.max(0,d-54)*.85);
    const k=Math.min(1,pace*dt/distance,T.trace(v,step,radius));
    if(k<=0)return;
    v.a=Math.atan2(step.y-v.y,step.x-v.x);
    v.x+=(step.x-v.x)*k;v.y+=(step.y-v.y)*k;v.moving=true;
    T.fit(v,radius);
  }
  // The squad's advance, not time spent inside a circle, trips an ambush
  // at the next crossing. Never spawn on top of a sentry or through a wall.
  function ambush(g,s,escort,team,api){
    const a=Math.atan2(s.exit.y-escort.y,s.exit.x-escort.x);
    let needed=2+Math.floor(team.length/2);
    for(let i=0;i<16&&needed&&g.zombies.length<52;i++){
      const angle=a+(i%2?1:-1)*(.55+Math.floor(i/2)*.32);
      const at={x:escort.x+296*Math.cos(angle),y:escort.y+296*Math.sin(angle)};
      if(!T.walkable(at.x,at.y,18)||!T.clear(escort,at,14)||
        team.some(p=>dist(p,at)<186)||s.civilians.some(v=>dist(v,at)<195)||
        g.zombies.some(z=>dist(z,at)<48))continue;
      const z=api.spawn(g,team,false,'fast',at);
      z.speed=Math.max(z.speed,174);z.stunUntil=g.t+.65;
      needed--;
    }
    if(needed<2+Math.floor(team.length/2))g._event('rescueAmbush',escort);
  }
  function tick(g,s,dt,team,api){
    const contact=s.phase==='contact';
    if(contact){
      const p=team.find(p=>near(p,s,s.r));
      if(!p)return [];
      s.phase='escort';
      for(const v of s.civilians){v.status='following';v.leader=p.id}
      g._event('rescueContact',s,p.id,null,s.exit);
    }
    for(const [i,v] of s.civilians.entries()){
      v.moving=false;
      if(v.status==='down')treat(g,v,dt,team);
      if(v.status!=='following')continue;
      follow(g,s,v,i,team,dt);
      if(near(v,s.exit,s.exit.r))board(g,v,team);
    }
    s.saved=s.civilians.filter(v=>v.status==='safe').length;
    s.lost=s.civilians.filter(v=>v.status==='lost').length;
    const out=s.civilians.filter(v=>v.status==='following'||v.status==='down');
    if(!out.length){
      s.progress=s.nodeProgress=1;
      s.failed=!s.saved;
      return [];
    }
    const down=out.filter(v=>v.status==='down').sort((a,b)=>a.bleed-b.bleed)[0];
    const ahead=out.reduce((a,b)=>dist(a,s.exit)<dist(b,s.exit)?a:b);
    const left=Math.max(...out.map(v=>dist(v,s.exit)));
    if(!s.ambushed&&dist(ahead,s.exit)<s.distance*.67){
      s.ambushed=true;
      ambush(g,s,ahead,team,api);
    }
    // First contact starts the radio warning on the *next* tick, so a
    // focus mark fired on approach cannot accidentally clear it.
    s.progress=s.nodeProgress=contact?.16:Math.max(.18,Math.min(.98,.16+.82*(1-left/s.distance)));
    const goal=down||s.exit;
    s.x=goal.x;s.y=goal.y;s.r=down?68:goal.r;
    s.label=down?'救起'+down.name:s.exit.label;
    s.tip=down?'靠近'+down.name+'救援 · 剩 '+Math.ceil(down.bleed)+' 秒':
      '护送'+out.map(v=>v.name).join('、')+'上车 · 已撤 '+s.saved+'/2';
    const escorts=team.filter(p=>out.some(v=>near(p,v,125)));
    s.crew=escorts.length;
    return escorts;
  }
  const api={start,tick,hurt,aid};
  if(node)module.exports=api;
  else globalThis.Evacuees=api;
})();
