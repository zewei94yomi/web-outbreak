// Free extraction. A port is shared by competing Games. Inventory, extraction
// calls, player controls and outcomes are always scoped to the caller's squad.
;(function(){
  'use strict';
  const node=typeof module!=='undefined'&&module.exports;
  const T=node?require('./terrain.js'):globalThis.Terrain;
  const Bosses=node?require('./bosses.js'):globalThis.Bosses;
  const Abilities=node?require('./abilities.js'):globalThis.Abilities;
  const Raid=node?require('./raid.js'):globalThis.Raid;
  const limit=720,boarding=8,turnaround=15;
  const active=p=>p.connected&&p.hp>0;
  const distance=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
  const near=(p,q)=>active(p)&&distance(p,q)<=q.r&&T.clear(p,q);
  // Entering the circle confirms a proposal. A recoverable casualty (or
  // reconnecting seat) still owns a live pack and cannot be written off.
  function roster(g){
    return g.players.filter(p=>p.connected&&(p.hp>0||p.raid?.status==='live'&&p.raid.bleed>0));
  }
  const pick=(g,list)=>list[Math.min(list.length-1,Math.floor(g.random()*list.length))];
  const zones=[
    ['西哨仓群','急救 · 卡宾枪'],
    ['干船坞','霰弹枪 · 瞄具'],
    ['高压电站','机枪 · 轮换军械箱'],
    ['燃油禁区','战术配件 · 轮换军械箱']
  ].map(([name,loot],i)=>({id:i+1,name,risk:i+1,loot,x:i>=2?T.W/2:0,y:i%2?T.H/2:0,w:T.W/2,h:T.H/2}));
  const exits=[
    ['北岸索降',2000,170],['南岸快艇',2000,2370],['东岸货梯',3800,1275]
  ].map(([name,x,y],i)=>({id:i+1,name,x,y,r:124}));
  const riskAt=p=>1+(p.x>=T.W/2?2:0)+(p.y>=T.H/2?1:0);
  function rivals(g){
    return (g.raidPeers?.()||[]).filter(q=>q!==g&&q.port===g.port&&q.phase==='playing'&&q.players.some(active));
  }
  function alert(g,point,text){
    g._event('challenge',point).text=text;
  }
  // Keep the local event id monotonic for each client. Only broadcast world
  // effects at visible positions, never squad orders or inventory updates.
  const publicFx=new Set(['shot','hit','kill','deflect','dash','blast','alarm','windup','interrupt',
    'pounce','mender','frenzy','repulse','strike']);
  function relay(g,peers){
    const previous=g.relayed;
    g.relayed=g.serial;
    if(!peers.length||previous===g.serial)return;
    for(const e of g.events){
      if(e.id<=previous||e.remote||!publicFx.has(e.type))continue;
      for(const peer of peers){
        if(!peer.players.some(p=>active(p)&&distance(e,p)<725&&T.clear(p,e)))continue;
        peer.events.push({...e,id:++peer.serial,t:peer.t,remote:true});
      }
    }
  }
  function stock(g,box,airdrop=false){
    const risk=box.risk=riskAt(box);
    // Grade follows the manifest, not the danger colour. Only one premium
    // shipment per sector. A returned air drop has its own public deadline.
    const level=box.tier=airdrop||box.sealed?4:
      risk<3?risk:g.random()<(risk===3?.24:.55)?3:2;
    const weapons=[null,['lynx'],['nova','nova','lynx'],['saw','saw','nova'],['rail','frag']];
    box.weapon=pick(g,weapons[level]);box.rounds=Raid.guns[box.weapon].mag;
    box.stock=pick(g,level===1?['med','med','ammo']:['ammo','med','scrap']);
    if(box.room===3)box.stock='med';
    box.alarm=level>=3||box.room===5||risk===4;
    box.sealed=!airdrop&&!!box.sealed;
    box.powerUntil=0;
    box.airdrop=airdrop;box.opened=false;
    g.alarmed.delete(box.room);
  }
  function begin(g){
    const id=Bosses.id(g);
    const boss={id,name:Bosses.specs[id].name,x:2000,y:1275,r:380,status:'dormant'};
    g.port={zones,exits:exits.map(e=>({...e,ready:0})),boss,lord:null,
      nextDrop:65+g.random()*25,signal:null,nextThrow:1.25};
    g.early=false;g.boat=null;g.alarmed=new Set();
    g.plan=null;g.parts=2;g.pending=g.budget=0;g.deadline=g.limit=limit;
    g.station={kind:'roam',label:'自由搜撤',tip:'自由探索 · 任选撤离点呼叫接应',
      x:boss.x,y:boss.y,r:boss.r,serial:++g.serial,deadline:limit,limit,
      done:false,split:false,crew:0,progress:0,nodeProgress:0,aux:null,carrier:null};
    for(const risk of [3,4])pick(g,g.loot.filter(b=>riskAt(b)===risk)).sealed=true;
    for(const box of g.loot)stock(g,box);
    // Keep the same short formation as the start screen, away from the nest.
    for(const p of g.players){
      p.x+=T.zones[4].x-boss.x;
      p.y+=T.zones[4].y-boss.y;
      T.fit(p,18);
    }
    link(g);
  }
  function link(g){
    g.sortie=g.port.boss.id;
    g.deadline=g.station.deadline=Math.max(0,limit-g.t);
    g.exitCall=null;g.wonBoss=false;g.patrolAt=g.t+1;
    g.tracedExits=new Map();
    g.entryTime=g.t;
    g.relayed=g.serial;
    g.purifiedUntil=0;
    syncBoss(g);
  }
  function syncBoss(g){
    const s=g.station,port=g.port,b=port.boss;
    if(!s||s.done)return;
    if(b.status==='active'){
      s.kind='hunt';s.label=b.name;s.lord=port.lord;
      s.tip=port.hint||(g.players.filter(active).length===1?Bosses.specs[b.id].solo:Bosses.specs[b.id].weakness);
      if(b.id===3&&s.lord.pad){
        const team=g.players.filter(active),inside=team.filter(p=>near(p,s.lord.pad)).length;
        if(inside)g.purifiedUntil=g.t+5;
        s.tip=Bosses.cleansing(team.length,inside,g.purifiedUntil,g.t).tip;
      }
      const z=g.zombies.find(z=>z.lord);
      if(z){s.x=z.x;s.y=z.y;s.progress=s.nodeProgress=1-z.hp/z.maxHp}
    }else if(s.lord){
      delete s.lord;
      s.kind='roam';s.label='自由搜撤';s.tip='巢穴已清除 · 自由选择撤离点';
      s.progress=s.nodeProgress=0;
    }
  }
  function readyAt(g,e){
    return Math.max(e.ready,g.tracedExits.get(e.id)||0);
  }
  function switchHeld(s,p,box){
    if(!box.alarm)return false;
    if(box.powerUntil>s.t||box.unpowered)return true;
    const pad=T.rooms[box.room-1].panel;
    return s.players.some(q=>q.id!==p.id&&!q.reconnecting&&near(q,pad));
  }
  function fixture(s,p){
    const motor=T.rooms[4],crate=s.loot[4],dock=T.rooms[11],ladder=dock.ladder;
    if(crate&&!crate.opened&&!crate.unpowered&&!(crate.powerUntil>s.t)&&near(p,motor.panel))
      return {id:'switch',fixture:'切断机务仓电源'};
    if(near(p,ladder.inside))return {id:'lower',fixture:'放下外梯并翻出'};
    if((s.port.ladderUntil>s.t||s.port.ladder>0)&&near(p,ladder.outside))
      return {id:'climb',fixture:'攀入船坞库'};
    return null;
  }
  function operate(g,p,id){
    if(id==='switch'){
      g.loot[4].powerUntil=g.t+15;
      alert(g,p,'机务仓断电 15 秒 · 可从南门潜入');
    }else{
      const ladder=T.rooms[11].ladder;
      if(id==='lower'){
        g.port.ladderUntil=g.t+30;
        alert(g,p,'外梯已放下 30 秒 · 所有小队均可从北侧攀入');
      }
      const to=id==='lower'?ladder.outside:ladder.inside;
      p.x=to.x;p.y=to.y;
    }
  }
  function trace(g,box){
    const nearest=g.port.exits.slice().sort((a,b)=>distance(a,box)-distance(b,box))[0];
    // This squad tripped the beacon. Never lock another team's getaway.
    g.tracedExits.set(nearest.id,g.t+24);
    if(g.exitCall?.id===nearest.id)g.exitCall=null;
    alert(g,box,'军械箱警报 · '+nearest.name+' 暂停接应 24 秒，可换撤离点');
    for(const q of rivals(g))alert(q,box,T.rooms[box.room-1].name+' · 截获敌队撬箱信号');
  }
  function extract(g,p,id){
    const exit=g.port.exits.find(e=>String(e.id)===id);
    if(!exit||!near(p,exit)||readyAt(g,exit)>g.t||g.deadline<=0||g.exitCall)return;
    g.exitCall={id:exit.id,progress:0};
    alert(g,exit,exit.name+' · 全体生还者入圈，守住 8 秒');
    for(const other of rivals(g))alert(other,exit,exit.name+' 收到敌队撤离信号');
  }
  function departure(g,dt,peers){
    const call=g.exitCall;
    if(!call)return;
    const e=g.port.exits[call.id-1];
    const crew=g.players.filter(p=>near(p,e)).length;
    if(!crew||readyAt(g,e)>g.t||g.deadline<=0){
      g.exitCall=null;
      if(crew===0)alert(g,e,'队伍离开接应圈，撤离已取消');
      return;
    }
    if(peers.some(q=>q.players.some(p=>near(p,e)))){
      if(call.progress>0)alert(g,e,'敌队进入接应圈 · 清场后重新倒数');
      call.progress=0;
      return;
    }
    if(crew<roster(g).length){
      if(call.progress>0)alert(g,e,'有队员离圈或倒地 · 全员归队后重新倒数');
      call.progress=0;
      return;
    }
    call.progress=Math.min(1,call.progress+dt/boarding);
    if(call.progress<1-1e-8)return;
    e.ready=g.t+turnaround;
    // Missions.after observes the station captured at the start of the tick.
    // Mutate only this team's station. Other teams keep fighting and looting.
    const s=g.station;
    delete s.lord;
    Object.assign(s,{x:e.x,y:e.y,r:e.r,name:e.name,label:e.name,kind:'extract',done:true,
      crew,progress:1,nodeProgress:1,eta:0,result:e.name+' · '+crew+' 人抵达接应区，正在运回物资'});
    g._event('evac',s);
    g.exitCall=null;
  }
  function resupply(g,all){
    const port=g.port;
    if(port.signal){
      const box=g.loot.find(b=>b.room===port.signal.room);
      if(box.opened||port.signal.until<=g.t){
        if(!box.opened){box.opened=true;box.weapon=null;box.rounds=0}
        box.airdrop=false;
        port.signal=null;
      }
      return;
    }
    if(g.t<port.nextDrop||limit-g.t<50)return;
    const empty=g.loot.filter(b=>b.opened);
    if(!empty.length){port.nextDrop=g.t+10;return}
    const box=pick(g,empty),room=T.rooms.find(r=>r.id===box.room);
    stock(g,box,true);
    port.nextDrop=g.t+90+g.random()*40;
    port.signal={room:box.room,x:box.x,y:box.y,name:room.name,until:g.t+48};
    for(const q of all)alert(q,box,room.name+' · 军规补给已投放，48 秒后回收');
  }
  function spawnNear(g,api,all,anchor,risk,hunt){
    const roll=g.random();
    const kind=risk>=3&&roll<.12?'spitter':risk>=2&&roll<risk*.066?'tank':
      roll<.16+risk*.15?'fast':'normal';
    const radius=hunt?340:430;
    let a=g.random()*Math.PI*2;
    for(let i=0;i<12;i++,a+=2.4){
      const d=radius+g.random()*180;
      const x=Math.round(anchor.x+d*Math.cos(a)),y=Math.round(anchor.y+d*Math.sin(a));
      if(!T.walkable(x,y,25)||T.roomAt(x,y)||all.some(p=>distance(p,{x,y})<260))continue;
      if(g.zombies.some(z=>distance(z,{x,y})<50))continue;
      const z=api.spawn(g,[anchor],false,kind,{x,y});
      z.speed*=1.05+.14*risk;
      if(kind==='normal'&&risk===4&&roll>.83)z.variant='fuse';
      if(kind==='fast'&&hunt)z.variant='lunge';
      break;
    }
  }
  function patrol(g,api,all){
    if(g.t<g.patrolAt||!all.length)return;
    const team=g.players.filter(active);
    if(!team.length)return;
    const focus=team.reduce((a,b)=>a.noise>b.noise?a:b);
    const loud=focus.noise>3.4;
    const anchor=loud?focus:pick(g,team);
    const risk=riskAt(anchor),alarm=!!g.exitCall||loud;
    const pressure=1+.48*(team.length-1)+(g.difficulty==='nightmare'? .5:0);
    g.patrolAt=g.t+(alarm? .85:(3.65-.68*risk))*(.8+g.random()*.43)/pressure;
    const cap=Math.min(52,4+3*risk+4*team.length+(alarm?6:0));
    if(g.zombies.length>=58||g.zombies.filter(z=>distance(z,anchor)<700).length>=cap)return;
    if(loud){focus.noise=0;alert(g,focus,'枪声引来追兵 · 转移阵地')}
    for(let i=0;i<(alarm?2:1);i++)spawnNear(g,api,all,anchor,risk,alarm);
  }
  function awaken(g,api,teams){
    const port=g.port,b=port.boss;
    if(b.status!=='dormant')return;
    const visitors=teams.find(q=>q.players.some(p=>near(p,b)));
    if(!visitors)return;
    const local=visitors.players.filter(active);
    // Each squad can handle the boss independently; distant players do not
    // scale its health up just by joining the port.
    g.station.kind='hunt';
    const oldScale=g.spawnScale;
    g.spawnScale=local.length*(g.difficulty==='nightmare'?1.35:1);
    g.bossHp=Math.ceil(135*g.spawnScale);
    const z=api.spawn(g,local,false,'boss',b);
    z.speed*=1.46;z.surfaced=true;
    g.spawnScale=oldScale;
    b.status='active';port.lord=g.station.lord;
    for(const q of teams){
      syncBoss(q);
      if(q!==g)q._event('boss',z,z.id);
    }
  }
  // Only the elected world tick moves an infected or resolves a warning.
  // Keep player lists private during movement, abilities and transactions.
  function world(g,dt,api,groups){
    const port=g.port;
    const players=groups.flatMap(q=>q.players);
    const live=players.filter(active);
    if(!live.length)return;
    resupply(g,groups);
    for(const q of groups)patrol(q,api,live);
    awaken(g,api,groups);
    const boss=g.zombies.find(z=>z.lord);
    if(boss&&!boss.enraged&&boss.hp<=boss.maxHp*.5){
      boss.enraged=true;boss.attack=.25;
      for(const q of groups)q._event('rage',boss,boss.id);
    }
    // A short-lived view lets shared AI see every target. Mutations to
    // shields, downed-player signals and healing stay on the owner's Game.
    const view=Object.create(g);
    view.players=players;
    view.gadgets=groups.flatMap(q=>q.gadgets);
    view.pings=groups.flatMap(q=>q.pings);
    view.nextThrow=port.nextThrow;
    view._event=g._event.bind(g);
    view.hurt=(p,n,by)=>groups.find(q=>q.players.includes(p))?.hurt(p,n,by);
    Object.defineProperty(view,'serial',{get:()=>g.serial,set:v=>{g.serial=v}});
    Abilities.windups(view,dt);
    api.resolveHazards(view,dt);
    api.advance(view,dt);
    port.nextThrow=view.nextThrow;
    if(port.boss.status==='active')port.hint=g.station.tip;
    for(const q of groups)syncBoss(q);
  }
  function tick(g,dt,api){
    g.deadline=g.station.deadline=Math.max(0,limit-g.t);
    if(g.deadline<1e-8){g.station.deadline=g.deadline=0;g.failure='timeout';return}
    const peers=rivals(g);
    syncBoss(g);
    g.supportCd=Math.max(0,g.supportCd-dt);
    api.airSupport(g,dt);
    if(g.worldTick!==false)world(g,dt,api,[g,...peers]);
    departure(g,dt,peers);
    relay(g,peers);
  }
  function snapshot(g){
    const port=g.port,others=rivals(g),call=g.exitCall;
    const signal=port.signal,team=roster(g);
    return {
      left:Math.max(0,Math.ceil(limit-g.t)),squads:1+others.length,
      zones:zones.map(z=>({...z})),boss:{...port.boss},wonBoss:!!g.wonBoss,
      signal:signal&&{room:signal.room,name:signal.name,x:signal.x,y:signal.y,left:Math.ceil(signal.until-g.t)},
      exitId:call?.id??null,
      ladder:Math.max(0,Math.ceil((port.ladderUntil||0)-g.t)),
      exits:port.exits.map(here=>{
        const {id,name,x,y,r}=here;
        const calling=call?.id===id;
        const contested=others.some(q=>q.players.some(p=>near(p,here)));
        const crew=team.filter(p=>near(p,here)).length;
        const progress=calling&&!contested&&crew===team.length?call.progress:0;
        return {id,name,x,y,r,crew,
          need:team.length,calling,contested,
          active:others.some(q=>q.exitCall?.id===id),
          tracked:(g.tracedExits.get(id)||0)>g.t,
          cooldown:Math.max(0,Math.ceil(readyAt(g,here)-g.t)),progress,eta:Math.ceil((1-progress)*boarding)};
      })
    };
  }
  const api={limit,zones,exits,riskAt,begin,link,tick,snapshot,extract,switchHeld,fixture,operate,trace};
  if(node)module.exports=api;else globalThis.PortRaid=api;
})();
