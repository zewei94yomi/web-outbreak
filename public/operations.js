// Shared chapter planner, supply economy and live objectives. The host owns
// the route deck and the incident schedule. Clients only see today's orders.
;(function () {
  'use strict';
  const common = typeof module !== 'undefined' && module.exports;
  const T = common ? require('./terrain.js') : globalThis.Terrain;
  const Fortress=common?require('./fortress.js'):globalThis.Fortress;
  const Story=common?require('./story.js'):globalThis.Story;
  const Evacuees=common?require('./evacuees.js'):globalThis.Evacuees;
  const Campaign=common?require('./campaign.js'):globalThis.Campaign;
  const Bosses=common?require('./bosses.js'):globalThis.Bosses;
  const PortRaid=common?require('./port-raid.js'):globalThis.PortRaid;
  const modes = {
    raid:{name:'暗区搜打撤',desc:'自由搜刮，争夺撤离点，任选路线挑战巢穴'},
    survival:{name:'绝境搜救',desc:'搜寻失联者，穿越封锁区，选择支援路线'},
    siege:{name:'铁壁围城',desc:'自由选址，日间拾荒，抵挡五夜尸潮'},
    endless:{name:'无尽围城',desc:'建设永久据点，研究科技，对抗不断进化的尸潮'},
    convoy:{name:'末日车队',desc:'为车队开路，护送物资，拆除路障'}
  };
  const chapters = {
    raid:['夜袭仓库','锁定货源','南岸接驳','穿越断桥','猎杀撤离'],
    survival:['失联信号','隔离区','深夜救援','最后电台','天亮之前'],
    siege:['落脚点','围猎','重围','破晓前线','最后一夜'],
    convoy:['车队集结','危险货物','封锁公路','穿越死区','最后一程']
  };
  const routes = {
    arsenal:{name:'军械分队',desc:'搜警报箱，补足全队弹药'},
    rescue:{name:'营救伤员',desc:'救出幸存者，全员回血补甲'},
    grid:{name:'电力支援',desc:'分守双塔，获得 4 零件'}
  };
  const incidents = {
    fog:['海雾侵港','远处锁敌距离缩短，靠近队友'],
    blackout:['电网瘫痪','技能回转暂停，留意手电照亮的区域'],
    rush:['疾行者迁徙','成群疾行者逼近，寻找掩体'],
    acid:['腐蚀暴雨','躲进仓库或离开地面酸圈'],
    drop:['紧急空投','靠近绿箱，全队补弹并获得 2 零件']
  };
  const alive = p => p.connected && p.hp > 0;
  const dist = (p,q) => Math.hypot(q.x-p.x,q.y-p.y);
  const near = (a,b) => dist(a,b)<=b.r && T.clear(a,b);
  const pick = (g,list) => list[Math.min(list.length-1,Math.floor(g.random()*list.length))];
  const pos = p => ({x:p.x,y:p.y});
  const clamp = (v,max) => Math.min(max,Math.max(0,v));
  function shuffle(g,list) {
    const out=[...list];
    for(let i=out.length-1;i>0;i--){
      const j=Math.min(i,Math.floor(g.random()*(i+1)));
      [out[i],out[j]]=[out[j],out[i]];
    }
    return out;
  }

  function stock(g,p,mags) {
    p.reserve=Math.min(p.capacity,p.reserve+Math.ceil(mags*p.mag));
    if(!p.ammo && !p.reload && p.reserve) p.reload=p.reloadMax;
  }
  function salvage(g,p,box) {
    // In the free port the host issues consumables once as physical drops.
    // Only salvaged scrap belongs in the shared team pool.
    if(g.port){
      if(box.stock==='scrap')g.parts=clamp(g.parts+1,12);
      return;
    }
    if(g.camp)Fortress.salvage(g,p,box);
    const medical=box.stock==='med', ammo=box.stock==='ammo';
    const parts=box.stock==='scrap'?3:1;
    g.parts=clamp(g.parts+parts,12);
    p.kits=clamp(p.kits+(box.alarm||medical?2:ammo?0:1),3);
    p.plates=box.alarm?75:clamp(p.plates+(medical?45:g.camp?10:20),75);
    // Every carried crate contains enough loose ammunition to share.
    for(const ally of g.players) if(alive(ally)) stock(g,ally,ammo?2:.5);
  }
  function spend(g,p,action) {
    const s=g.station;
    let cost=0;
    if(action==='fabricate' && g.parts>=1 && p.reserve<p.capacity) {
      cost=1;stock(g,p,2);
    }else if(action==='fortify' && g.parts>=2 && s.kind==='siege' && s.started &&
          s.integrity<s.maxIntegrity && near(p,s)){
      cost=2;s.integrity=Math.min(s.maxIntegrity,s.integrity+35);
    }else if(action==='support' && g.parts>=3 && !g.supportCd && !g.air) {
      cost=3;g.supportCd=25;g.operators=new Set([p.id]);
      g.air={left:3,delay:0,time:10,turn:0};
    }
    if(cost) {
      g.parts-=cost;
      const e=g._event('workshop',p,p.id);
      e.action=action;e.cost=cost;
    }
  }
  function prepare(g) {
    Story.prepare(g);
    g.early=false;g.boat=null;
    g.alarmed=new Set();g.buried=null;
    g.nextFlank=11;g.parts=2;g.supportCd=0;g.route=null;g.routes={};g.crisis=null;
    g.fortOrder=shuffle(g,T.forts);
    g.weather=[];g.eventCount=0;g.lastRoad=g.prevRoad=null;
    const supplies=shuffle(g,['med','ammo','scrap','ammo','med','scrap','ammo','scrap','med','ammo','med','scrap']);
    for(const box of g.loot)box.stock=supplies.pop();
  }
  function vote(g){
    const keys=shuffle(g,Object.keys(routes));
    // Once all permanent upgrades are installed, a card *is* the shipment.
    // In the two mixed drafts keep all three shipments available.
    const remaining=keys.filter(k=>!g.choices.includes(k));
    g.routes=Object.fromEntries(g.choices.map(id=>[id,keys.includes(id)?id:remaining.shift()]));
  }
  function snapshot(g){
    if(g.mode==='raid'&&g.port)return {
      port:PortRaid.snapshot(g),parts:g.parts,supportCd:Math.ceil(g.supportCd),
      chapter:'自由搜撤',step:0,steps:0,early:false,boat:null,crisis:null,eventCount:g.eventCount,routes:{}
    };
    const wave=g.phase==='break'?Math.min(5,g.wave+1):g.wave;
    return {
      ...(g.camp?{camp:Fortress.snapshot(g)}:{}),
      ...(g.mode==='raid'?{early:!!g.early,boat:g.boat&&g.phase==='playing'?{...g.boat}:null}:{}),
      ...(g.dispatch?.roster?.length?{roster:g.dispatch.roster.slice()}:{}),
      chapter:g.mode==='endless'?'第 '+(g.wave+(g.phase==='break'?1:0))+' 夜':chapters[g.mode][wave-1],
      step:g.stepIndex+1,steps:g.plan?.length||0,
      parts:g.parts,supportCd:Math.ceil(g.supportCd),crisis:g.crisis?
        {...g.crisis,left:Math.ceil(g.crisis.left)}:null,eventCount:g.eventCount,
      routes:Object.fromEntries(Object.entries(g.routes||{}).map(([key,v])=>[key,(g.camp?Fortress.rewards:routes)[v]]))
    };
  }

  // A chapter is assembled from travel legs, split duties and a set piece.
  // For a convoy, the next leg departs from the previous road's terminus.
  function plan(g) {
    const w=g.wave;
    const opener=w===1?'loot':({grid:'relay',arsenal:'loot',rescue:'rescue'})[g.route]||'rescue';
    const pool=shuffle(g,['battery','rescue','relay','scan','loot'].filter(k=>k!==opener));
    // Both campaigns introduce the escort on the first outing. Chapter
    // three brings it back under heavier pressure, whatever card won.
    if((w===1||w===3)&&opener!=='rescue')pool.push(...pool.splice(pool.indexOf('rescue'),1));
    const fortChapters = {survival:[2,3,5],raid:[2,3,5],convoy:[2,4]};
    const fortIndex = fortChapters[g.mode].indexOf(w) % g.fortOrder.length;
    const fort = g.fortOrder[fortIndex];
    const first={kind:opener,reward:w>1?g.route:null};
    let legs;
    if(g.mode==='convoy'){
      legs=[first,{kind:pool.pop()},{kind:'escort',duration:34+2*w}];
      if(w===2||w===4)legs.push({kind:'siege',fort,duration:32});
    }else{
      legs=[first,{kind:pool.pop()},{kind:pool.pop()}];
      // Each sortie visits a different workshop; no fixed sequence of jobs.
      if(w===1||w===4)legs.push({kind:'escort',duration:28});
      else legs.push({kind:'siege',fort,duration:40});
    }
    if(w===5)legs.push({kind:'radio'},{kind:'hunt'},{kind:'extract'});
    return legs;
  }
  function chooseZone(g,from,min=1000,max=2450,exclude=[]) {
    const available=T.zones.filter(z=>!exclude.some(q=>q.x===z.x&&q.y===z.y));
    const places=available.filter(z=>dist(z,from)>=min && dist(z,from)<=max);
    return pick(g,places.length?places:available.filter(z=>dist(z,from)>720));
  }
  function selectCrate(g,from,leg) {
    let options=g.loot.filter(b=>!b.opened);
    if(g.wave===1 && g.stepIndex===0)options=options.slice(0,2);
    if(leg.reward==='arsenal'&&options.some(b=>b.alarm))options=options.filter(b=>b.alarm);
    if(!options.length) {
      // A thorough scout can empty the map ahead of orders. A supply flight
      // restocks a distant room without deleting a weapon left for a friend.
      const empty=g.loot.filter(b=>!b.weapon);
      if(!empty.length)return null;
      const refill=pick(g,empty);
      const weapon=pick(g,['frag','saw','rail']);
      Object.assign(refill,{opened:false,weapon,rounds:g.constructor.WEAPONS[weapon].mag});
      options=[refill];
    }
    const local=options.filter(b=>dist(b,from)>690&&dist(b,from)<2450);
    const box=pick(g,local.length?local:options);
    if(leg.reward==='arsenal'||leg.vault){box.alarm=true;g.alarmed.delete(box.room)}
    return box;
  }
  function next(g){
    const leg=g.plan[g.stepIndex],from=g.players.find(alive)||g.players[0];
    const site=chooseZone(g,from);
    let s={...pos(site),r:100,kind:leg.kind,progress:0,nodeProgress:0,crew:0,done:false,
      carrier:null,aux:null,split:false,limit:g.limit,deadline:g.deadline,serial:++g.serial};
    if(leg.kind==='loot'){
      const box=selectCrate(g,from,leg);
      if(box) {
        const room=T.rooms.find(r=>r.id===box.room);
        Object.assign(s,pos(box),{room:box.room,r:62,label:'关键物资',
          tip:'从南门进入'+room.name+'，搜刮'+(box.alarm?'警报箱':'物资箱')});
        if(leg.vault){
          s.vault=true;s.label='封存军械库';s.split=g.crew>1;
          s.aux={x:room.door.x,y:room.door.y+89,r:77,label:'南门断电器',progress:0,crew:0};
          s.tip='强开会触发警报 · 先去南门断电可取得额外配件';
        }
      }else s.kind='scan';
    }
    if(s.kind==='siege'){
      const f=leg.fort;
      Object.assign(s,pos(f),{label:f.name,front:f.front,r:110,started:false,integrity:100,maxIntegrity:100,
        belt:0,heat:0,overheat:0,duration:leg.duration,tip:'前往'+f.name+'，入圈架设重机枪'});
      g.assaultTimer=0;g.surge=0;
    }else if(s.kind==='escort'){
      const start=g.mode==='convoy'&&g.lastRoad?g.lastRoad:site;
      const options=T.zones.filter(z=>(z.x===start.x||z.y===start.y)&&dist(z,start)>1220);
      const end=pick(g,options.filter(z=>z!==g.prevRoad).length?options.filter(z=>z!==g.prevRoad):options);
      g.prevRoad=start;g.lastRoad=end;
      g.origin=pos(start);
      Object.assign(s,g.origin,{r:137,label:'无人车',duration:leg.duration,tip:'进入护送圈，掩护车队前进',
        aux:{...pos(end),r:96,progress:0,done:false,label:'终点'}});
      g.faultAt=g.mode==='convoy' ? 0.36+g.random()*.27:Infinity;
      g.fault=pick(g,['jam','line']);
      if(g.mode==='convoy'&&[2,4].includes(g.wave)){
        // A scout can open the express lane before the convoy reaches
        // the junction. Solo drivers can leave the truck parked to do it.
        g.faultAt=Infinity;
        s.junction='open';s.destination=s.aux;
        s.aux={x:start.x+(end.x-start.x)*.50,y:start.y+(end.y-start.y)*.50,
          r:66,progress:0,crew:0,label:'近路断电闸'};
        s.tip='前出断电抄近路，或随车走补给线';
      }
    }else if(s.kind==='relay'||s.kind==='battery'){
      const relay=s.kind==='relay',dest=chooseZone(g,site,770,1650);
      Object.assign(s,{label:relay?'A 塔':'电池',r:relay?96:60,split:g.crew>1,
        tip:relay?'接通双塔':'携带电池前往电台',
        aux:{...pos(dest),label:relay?'B 塔':'电台',r:96,progress:0,done:false,crew:0}});
    }else if(s.kind==='rescue'){
      Evacuees.start(g,s);
    }else if(s.kind==='scan'){
      g.sampleSites=[];
      Object.assign(s,{label:'样本拆封',r:95,tip:'进入污染区，逐个封存样本',samples:0});
    }else if(s.kind==='radio'){
      Object.assign(s,{label:'撤离信标',tip:'启动信标，准备迎战'+(Bosses.specs[Bosses.id(g)]?.name||'暴君')});
    }else if(s.kind==='hunt'){
      g.bossSpawned=false;
      const spec=Bosses.specs[Bosses.id(g)];
      Object.assign(s,{label:spec?.name||'暴君',tip:spec?(g.crew>1?spec.weakness:spec.solo):'标记暴君，合力击杀'});
      g.boat=null;
    }else if(s.kind==='extract'){
      Object.assign(s,pos(T.zones[0]),{r:157,label:'撤离点',eta:24,tip:'向中央停机坪撤离'});
      g._event('extract',s);
    }
    g.station=s;
    Story.open(g,s);
    Campaign?.open(g,s);
    g.pings=g.pings.filter(p=>p.kind!=='radio');
    for(const p of g.players)p.mounted=false;
    g._event('orders',s).kind=s.kind;
  }

  function begin(g,spawn) {
    if(g.mode==='raid'&&g.freeRaid)return PortRaid.begin(g);
    if(g.wave===1)prepare(g);
    if(g.mode==='siege'||g.mode==='endless')return Fortress.begin(g);
    const legs=plan(g);
    g.plan=Campaign?.plan(g,legs)||legs;
    g.limit=g.deadline=Math.min([152,158,164,172,218][g.wave-1],900-g.t);
    g.stepIndex=0;g.routes={};g.gadgets=[];g.zombies=[];
    g.crisis=null;g.incidentIn=15+g.random()*10;
    g.pending=g.budget=0;
    if(g.mode==='raid'&&g.wave>=3)g.boat={x:2000,y:2370,r:145,label:'南岸快艇',crew:0,need:g.crew,progress:0,eta:8};
    Campaign?.begin(g);
    next(g);
    if(g.boat&&g.wave===3)g._event('challenge',g.boat).text='南岸快艇可早撤 · 全员到齐留 8 秒';
    const team=g.players.filter(alive);
    if(team.length)for(let j=0;j<3+2*g.crew;j++)spawn(g,team,g.wave===1);
    g.spawnDelay=2;
  }

  function reward(g,kind) {
    if(kind==='grid')g.parts=clamp(g.parts+4,12);
    for(const p of g.players)if(alive(p)){
      if(kind==='arsenal')stock(g,p,8);
      if(kind==='rescue'){g.heal(p,45);p.plates=clamp(p.plates+30,75)}
    }
  }
  function finish(g) {
    const s=g.station, leg=g.plan[g.stepIndex];
    s.done=true;s.progress=s.nodeProgress=1;
    if(s.failed){
      s.result='没能救回幸存者，接应车已撤离';
      g._event('rescueFailed',s).result=s.result;
    }else{
      g.stations++;
      if(leg.reward)reward(g,leg.reward);
      if(s.kind==='rescue'&&!leg.reward)for(const p of g.players)if(alive(p))g.heal(p,23);
      if(s.kind==='battery'||s.kind==='scan'||(s.kind==='relay'&&!leg.reward))g.parts=clamp(g.parts+2,12);
      if(s.kind==='escort'||s.kind==='siege'||s.kind==='radio'){
        g.parts=clamp(g.parts+1,12);
        for(const p of g.players)if(alive(p)){stock(g,p,.5);p.skillCd*=.5}
      }
      Story.finish(g,s);
      Campaign?.finish(g,s);
      Object.assign(g._event('secured',s),{reward:leg.reward||s.kind,result:s.result});
    }
    if(g.stepIndex+1<g.plan.length){g.stepIndex++;next(g);return}
    if(s.kind==='extract')g._event('evac',s);
    clearArea(g);
  }
  function clearArea(g){
    g.zombies=[];g.hazards=[];g.crisis=null;g.gadgets=[];g.air=null;g.strikes=[];
    for(const p of g.players)p.mounted=false;
  }

  // The boat only sails for a unanimous physical rendezvous. A recoverable
  // casualty blocks sailing; a confirmed death or disconnect frees a berth.
  function embark(g,s,team,dt){
    const b=g.boat;
    if(!b||g.failure||g.deadline<=0)return false;
    b.need=g.players.filter(p=>p.connected&&p.raid?.status!=='dead').length;
    b.crew=team.filter(p=>near(p,b)).length;
    if(b.crew&&b.crew===b.need)b.progress=clamp(b.progress+dt/8,1);
    else b.progress=0;
    b.eta=Math.ceil((1-b.progress)*8);
    if(b.progress<1-1e-8)return false;
    const result='快艇已离岸 · 装备入库，未获得关主战利品';
    Object.assign(s,{...b,done:true,early:true,kind:'extract',progress:1,nodeProgress:1,
      story:{title:'南岸快艇'},split:false,aux:null,eta:0,result});
    g.boat=null;g.early=true;
    clearArea(g);
    return true;
  }

  // An isolated shooter who keeps firing gives away their position. Send
  // hunters in from the side streets, with a short, audible warning. Running
  // quietly and breaking the line of sight reduce this pressure.
  function flank(g,team,api){
    if(g.nextFlank>g.t||g.zombies.length>48||g.camp?.phase==='night')return;
    const scout=team.find(p=>p.noise>=(g.camp?3.1:1.8)&&team.every(q=>p===q||dist(p,q)>410));
    if(!scout)return;
    const night=g.difficulty==='nightmare';
    g.nextFlank=g.t+(night?11:g.camp?18:14)+g.random()*6;
    scout.noise=0;
    const room=T.roomAt(scout.x,scout.y);
    const origin=room?room.door:scout;
    const dir=room?Math.PI/2:scout.a+Math.PI;
    const positions=[];
    for(const offset of [0,1.4,-1.4,Math.PI,.62,-.62,2.36,-2.36,1.96,-1.96]){
      const a=dir+offset,d=room?241:g.camp?320:263;
      const site={x:Math.round(origin.x+Math.cos(a)*d),y:Math.round(origin.y+Math.sin(a)*d)};
      if(!T.walkable(site.x,site.y,24)||T.roomAt(site.x,site.y)||team.some(p=>dist(p,site)<225))continue;
      if(!T.clear(site,origin,14)&&positions.length<2)continue;
      positions.push(site);
      if(positions.length>=(night?6:g.wave>2?5:4))break;
    }
    if(!positions.length)return;
    g._event('flank',positions[0],scout.id);
    positions.forEach((v,i)=>{
      const z=api.spawn(g,team,false,i===2&&g.wave>=3?'spitter':'fast',v);
      z.speed=Math.max(z.speed,z.type==='fast'?166:91);
      if(!i||!g.camp&&i===3)z.variant='lunge';
      z.stunUntil=g.t+(g.camp ? 0.64:.42);
    });
  }
  function incidentsTick(g,dt,team){
    g.supportCd=Math.max(0,g.supportCd-dt);
    g.incidentIn-=dt;
    if(!g.crisis&&g.incidentIn<=0&&g.station.kind!=='extract') {
      if(!g.weather.length)g.weather=shuffle(g,Object.keys(incidents));
      const type=g.weather.pop();
      const [name,tip]=incidents[type];
      const loc=type==='drop'?pos(pick(g,T.zones.filter(z=>dist(z,team[0])<1770))||team[0]):{};
      g.crisis={type,name,tip,...loc,left:type==='drop'?32:type==='rush'?9:14};
      g.eventCount++;g.pulse=1.2;g.incidentIn=36+g.random()*13;
      g._event('crisis',team[0]).kind=type;
    }
    const c=g.crisis;
    if(!c)return;
    c.left-=dt;g.pulse-=dt;
    if(c.type==='drop'&&team.some(p=>dist(p,c)<=65&&T.clear(p,c))){
      g.parts=clamp(g.parts+2,12);
      for(const p of team)stock(g,p,3);
      g._event('supply',c);c.left=0;
    }
    if(c.type==='acid'&&g.pulse<=0){
      g.pulse=3.1;
      for(const p of team)if(!T.roomAt(p.x,p.y))g.hazards.push({
        id:++g.serial,by:0,type:'acid',x:Math.round(p.x),y:Math.round(p.y),
        ttl:1.65,duration:1.65,r:59,damage:8
      });
    }
    if(c.left<=0)g.crisis=null;
  }
  // A short trigger release lets the operator fire controlled bursts.
  // A vacant or idle gun yields to a teammate actually holding attack.
  function assignGunner(g,s,crew,canHit){
    const firing=p=>p.control.fire&&!p.search;
    let owner=crew.find(p=>p.id===s.gunner);
    if(!owner||s.lastShot==null||g.t-s.lastShot>=.35){
      if(!owner||!firing(owner))owner=crew.find(firing)||owner||crew[0];
      // The two sides of a gun pit can have different sight lines.
      if(canHit&&crew.length>1&&s.belt&&!s.overheat&&firing(owner)&&!canHit(owner)){
        owner=crew.find(p=>p!==owner&&firing(p)&&canHit(p))||owner;
      }
    }
    s.gunner=owner?.id??null;
    for(const p of g.players)p.mounted=p===owner&&s.belt>0&&!s.overheat;
  }
  // Resolve entry, transfers and cooldown before checking the trigger.
  // The gun's action and barrel belong to the emplacement across transfers.
  function emplacement(g,dt,canHit){
    const s=g.station;
    const team=g.players.filter(alive),crew=team.filter(p=>near(p,s));
    if(!s.started){
      if(!crew.length)return;
      s.started=true;s.belt=72+10*team.length;g.surge=0;g.assaultTimer=0;
      g.salvo=7;
      g._event('gate',s);
    }
    s.shotCd=s.shotCd>0?s.shotCd-dt:0;
    if(s.overheat){
      s.overheat=s.overheat<=dt+1e-8?0:s.overheat-dt;
      s.heat=s.overheat/2.6;
    }else if(g.t-s.lastShot>.19)s.heat=Math.max(0,s.heat-dt*.46);
    assignGunner(g,s,crew,canHit);
  }
  function defence(g,s,dt,team,crew,api){
    if(!s.started)return;
    const fort=g.plan[g.stepIndex].fort;
    const elapsed=s.progress*s.duration;
    if(crew.length)s.progress=Math.min(1,s.progress+dt/s.duration);
    s.nodeProgress=s.progress;
    s.tip=!crew.length?'回到火力位，守住防线':s.integrity<=60?'防线告急 · 背包消耗 2 零件抢修':
      s.belt?'一人操机枪，队友掩护侧翼':'弹链耗尽 · 队友掩护缺口';
    if(s.aux){
      const helpers=api.occupants(g,s.aux);
      s.tip='派人取侧翼弹链 · '+Math.ceil(s.aux.left)+' 秒后失效';
      s.aux.left-=dt;
      if(helpers.length){
        s.belt+=72;g.parts=clamp(g.parts+1,12);
        g._event('belt',s.aux);s.aux=null;
      }else if(s.aux.left<=0)s.aux=null;
    }
    // A shot, a casualty or a fresh belt can change the weapon shown now.
    assignGunner(g,s,crew);
    // Telegraph indirect fire on the gate. Shields protect both the team
    // and the structure. Otherwise the team can dodge and salvage repairs.
    g.salvo-=dt;
    if(g.salvo<=0){
      g.salvo=11+g.random()*3;
      g.hazards.push({id:++g.serial,by:0,type:'blast',gate:s.serial,x:s.x,y:s.y,
        ttl:2.1,duration:2.1,r:86,damage:15});
    }
    // Three attack fronts, with short gaps for repairs, reserve changes or a
    // dash to the next cache. An unattended line remains vulnerable.
    const stage=Math.min(2,Math.floor(elapsed*3/s.duration));
    if(g.surge<=stage){
      g.surge=stage+1;g.assaultTimer=0;g.column=0;
      if(stage>0){
        const right=fort.front.x===s.x;
        const choice=pick(g,[-1,1]);
        const site={x:s.x+(right?choice*237:0),y:s.y+(right?0:choice*228)};
        T.fit(site,22);
        s.aux={...site,r:59,label:'备用弹链',left:11,progress:0,crew:0,done:false};
      }
      g._event('surge',s).index=g.surge;
    }
    s.assault=g.surge;
    g.assaultTimer-=dt;
    if(g.assaultTimer<=0&&elapsed<(stage+1)*s.duration/3-2.7) {
      const count=3+g.crew+stage+(g.difficulty==='nightmare'?2:0);
      const front=shuffle(g,fort.spawns).filter(v=>team.every(p=>dist(p,v)>145));
      for(let i=0;i<count&&i<front.length&&g.zombies.length<60;i++){
        const type=i===0&&stage===2?'tank':i===1&&stage?'fast':'normal';
        const z=api.spawn(g,team,false,type,front[i]);
        z.line=true;
      }
      // Send the same number of ranks in a tighter column, followed by a
      // lull to cool the barrel or change gunner. The last push is a triple.
      const rows=stage===2?3:2;
      const interval=stage===2?1.44:stage===1?1.69:2.05;
      g.column=(g.column+1)%rows;
      g.assaultTimer = g.column ? 0.47 : interval*rows - 0.47*(rows-1);
    }
    let pressure=0;
    for(const z of g.zombies)if(dist(z,s)<82&&T.clear(z,s))pressure+=z.type==='tank'?2:1;
    if(pressure)s.integrity=Math.max(0,s.integrity-dt*Math.min(12,pressure*1.7));
    if(!s.integrity){g.failure='breach';s.progress=0;return}
    if(s.progress===1){
      // The road is sealed. Remaining enemies outside the gate no longer
      // pursue the next convoy. Enemies already inside keep fighting.
      g.zombies=g.zombies.filter(z=>!z.line||dist(z,s)<130);
      for(const z of g.zombies)z.line=false;
    }
  }
  function junction(g,s,dt){
    const box=s.aux;
    box.crew=g.players.filter(p=>alive(p)&&near(p,box)).length;
    if(box.crew)box.progress=Math.min(1,box.progress+dt/1.35);
    if(box.progress<1&&s.progress<.28)return;
    const express=box.progress>=1;
    s.junction=express?'express':'depot';
    s.aux=s.destination;delete s.destination;
    if(express){
      s.duration*=.84;
    }else{
      // Bypass the locked lane on the open shoulder. Check the swept
      // route against the map rather than sending the truck indoors.
      const horizontal=g.origin.y===s.aux.y;
      for(const offset of [110,-110,72,-72]){
        s.shoulder=horizontal?{x:0,y:offset}:{x:offset,y:0};
        if(Array.from({length:49},(_,i)=>roadPoint(g,s,.28+i*.01)).every(q=>T.walkable(q.x,q.y,26)))break;
        delete s.shoulder;
      }
      s.duration*=1.08;
      for(const p of g.players.filter(alive))p.reserve=Math.min(p.capacity,p.reserve+p.mag);
      g.parts=clamp(g.parts+2,12);
    }
    Object.assign(g._event('sideMission',s),{ok:true,name:express?'闸门断电':'经停补给线',
      result:express?'近路畅通，车队加速':'全队补一匣，零件 +2，受携带上限限制'});
  }
  function roadPoint(g,s,t){
    const turn=s.shoulder&&t>.28&&t<.76?Math.sin(Math.PI*(t-.28)/.48):0;
    return {x:g.origin.x+(s.aux.x-g.origin.x)*t+(s.shoulder?.x||0)*turn,
      y:g.origin.y+(s.aux.y-g.origin.y)*t+(s.shoulder?.y||0)*turn};
  }
  function escort(g,s,dt,crew) {
    if(s.junction==='open')junction(g,s,dt);
    if(s.progress>=g.faultAt){
      g.faultAt=Infinity;
      const horizontal=g.origin.y===s.aux.y;
      const velocity=horizontal?Math.sign(s.aux.x-g.origin.x):Math.sign(s.aux.y-g.origin.y);
      const target=g.fault==='line'?226:-226;
      s.destination=s.aux;
      s.aux={x:s.x+(horizontal?target*velocity:0),y:s.y+(horizontal?0:target*velocity),
        label:g.fault==='line'?'拆路障':'接电缆',r:73,progress:0,crew:0,done:false};
      s.stalled=true;g._event('stall',s);
    }
    if(s.stalled){
      const helpers=g.players.filter(p=>alive(p)&&near(p,s.aux));
      s.split=g.crew>1;
      s.aux.crew=helpers.length;
      s.tip=s.split?'一人守车，另一人去'+s.aux.label:'离开车辆，前往'+s.aux.label;
      if(helpers.length&&(!s.split||crew.some(p=>!helpers.includes(p))))s.aux.progress+=dt/4;
      if(s.aux.progress>=1){
        s.aux=s.destination;delete s.destination;s.stalled=s.split=false;
        g._event('repaired',s);
      }
      return;
    }
    const slowed=g.zombies.some(z=>dist(z,s)<70);
    s.tip=!crew.length?'回到车队周围，继续护送':slowed?'清除车身旁的感染者':'保持在移动圈内，提防前后夹击';
    if(s.junction==='open')s.tip=s.aux.crew?'正在断电 · '+Math.floor(s.aux.progress*100)+'%':
      '进度 28% 前断电抄近路，随车可补给';
    if(!crew.length)return;
    s.progress=s.nodeProgress=clamp(s.progress+dt*(slowed ? 0.53:1)/s.duration,1);
    const point=s.junction==='open'?{aux:s.destination}:s;
    Object.assign(s,roadPoint(g,point,s.progress));
  }
  // At half health the boss tunnels between two breaches. Its hit points,
  // kill credit and identity follow it underground. No invulnerable target
  // remains in the auto-aim list while the team is sealing the breaches.
  function dive(g,s,boss){
    g.buried=boss;
    delete s.lord;
    g.zombies.splice(g.zombies.indexOf(boss),1);
    g.pings=g.pings.filter(m=>m.target!==boss.id);
    const a=T.zones.reduce((q,v)=>dist(boss,v)<dist(boss,q)?v:q);
    const b=chooseZone(g,a,740,1350);
    Object.assign(s,pos(a),{kind:'relay',burrowed:true,split:g.crew>1,progress:0,nodeProgress:0,
      r:103,label:'A 封锁器',tip:'封锁两处裂口',crew:0,
      aux:{...pos(b),label:'B 封锁器',r:103,progress:0,done:false,crew:0}});
    g.quakeIn=.35;
    g._event('burrow',boss);
  }
  function seal(g,s,dt,team,api){
    s.split=g.crew>1;
    api.relay(g,s,dt);
    const name=Bosses.specs[g.buried.lord]?.name||'暴君';
    s.tip=name+(s.split?'钻地 · 分守两处封锁器，躲避地裂':'钻地 · 依次封锁两处裂口，躲避地裂');
    g.quakeIn-=dt;
    const boss=g.buried;
    if(g.quakeIn<=0){
      g.quakeIn=3.2;
      for(const p of team)g.hazards.push({id:++g.serial,by:boss.id,type:'blast',
        ...pos(p),ttl:1.55,duration:1.55,r:70,damage:16});
    }
    if(s.progress<1)return;
    // Surface on the far pad. It was fully charged, so the approaching
    // shockwave is a reason to regroup or dash away from the pad.
    Object.assign(boss,pos(s.aux),{surfaced:true,corner:null,enraged:true,attack:0});
    g.buried=null;
    g.zombies.push(boss);
    Object.assign(s,pos(boss),{kind:'hunt',burrowed:false,split:false,aux:null,crew:0,
      label:'暴君',tip:'暴君破土 · 躲开冲击波，集中火力',progress:.5,nodeProgress:.5});
    Bosses.attach(g,boss);
    g._event('rage',boss,boss.id);
  }
  function capture(g,dt,team,api) {
    const s=g.station;
    let crew=api.occupants(g,s);
    switch(s.kind){
      case 'loot':
        if(s.vault){
          s.split=team.length>1;
          s.aux.crew=team.filter(p=>near(p,s.aux)).length;
          if(!s.split&&s.aux.crew)s.cutUntil=g.t+10;
          const cut=s.aux.crew>0||(!s.split&&s.cutUntil>g.t);
          s.aux.progress=cut?1:0;
          s.tip=s.split?(cut?'断电中 · 一人守住断电器，另一人进仓搜箱':'一人站南门断电器，队友搜箱 · 可冒险强开'):
            cut?'断电剩 '+Math.ceil(s.cutUntil-g.t)+' 秒 · 进仓搜箱':'踩南门断电器可停警报 10 秒 · 可冒险强开';
        }
        s.progress=s.nodeProgress=g.loot.some(b=>s.room===b.room&&b.opened)?1:
          Math.max(0,...crew.map(p=>p.search||0));
        break;
      case 'battery':case 'relay':
        if(s.burrowed)seal(g,s,dt,team,api);
        else{s.split=g.crew>1;api[s.kind](g,s,dt)}
        break;
      case 'siege':defence(g,s,dt,team,crew,api);break;
      case 'escort':escort(g,s,dt,crew);break;
      case 'hunt':{
        const boss=g.zombies.find(z=>z.type==='boss');
        if(boss){
          if(!boss.surfaced&&boss.hp*2<=boss.maxHp){dive(g,s,boss);break}
          s.x=boss.x;s.y=boss.y;s.progress=s.nodeProgress=1-boss.hp/boss.maxHp;
        }else if(g.bossSpawned)s.progress=1;
        break;
      }
      case 'scan':{
        if(crew.length)s.nodeProgress=clamp(s.nodeProgress+dt/2.5,1);
        if(s.nodeProgress>=1){
          s.samples++;
          if(s.samples<3){
            g.sampleSites.push(pos(s));
            const step=chooseZone(g,s,740,1300,g.sampleSites);
            Object.assign(s,pos(step));s.nodeProgress=0;
          }
          g._event('sample',crew[0]||s);
        }
        s.progress=s.samples>=3?1:(s.samples+s.nodeProgress)/3;
        s.tip='逐个封存样本 · 已完成 '+s.samples+'/3';
        break;
      }
      case 'rescue':crew=Evacuees.tick(g,s,dt,team,api);break;
      case 'radio':case 'extract':{
        const evacuating=s.kind==='extract', danger=g.zombies.some(z=>dist(s,z)<65);
        const duration=evacuating?s.duration:7;
        if(crew.length)s.progress=s.nodeProgress=clamp(s.progress+dt*(danger ? 0.65:1)/duration,1);
        if(evacuating){
          s.eta=duration*(1-s.progress);
          s.tip=crew.length?'守住降落区，掩护撤离':'返回停机坪，至少一人留在圈内';
        }
        if(danger)s.tip='击退圈内感染者，恢复行动速度';
        else if(s.kind==='radio')s.tip='启动信标，准备迎战'+(Bosses.specs[Bosses.id(g)]?.name||'暴君');
        break;
      }
    }
    Story.action(g,s,team,crew,api);
    if(g.mode==='raid'&&s.kind==='extract'){
      s.tip='升空时仅圈内生还者带出装备 · 已到 '+crew.length+'/'+g.crew;
    }
    if(s.split&&team.length<2)s.tip='先救起队友，再分头行动';
    if(s.progress>=1&&!g.failure)finish(g);
  }

  function tick(g,dt,api) {
    if(g.mode==='raid'&&g.port)return PortRaid.tick(g,dt,api);
    const team=g.players.filter(alive);
    const s=g.station;
    if(s.done)return;
    flank(g,team,api);
    if(g.camp)return Fortress.tick(g,dt,api,incidentsTick);
    Story.tick(g,team,api);
    Campaign?.tick(g,dt,team,api);
    if(s.kind==='rescue'){
      if(!s.civilians)Evacuees.start(g,s);
      Evacuees.aid(g,s,team,dt);
    }
    g.deadline=s.deadline=g.deadline<=dt+1e-8?0:g.deadline-dt;
    incidentsTick(g,dt,team);
    const siege=s.kind==='siege'&&s.started,extract=s.kind==='extract';
    const rush=g.crisis?.type==='rush';
    if(s.kind==='hunt'&&!g.bossSpawned)api.spawn(g,team,false,'boss');
    g.spawnDelay-=dt;
    if(g.spawnDelay<=0&&g.zombies.length<Math.min(56,12+9*g.crew)){
      // Outside defensive stands, patrols and attacks from the flank
      // alternate with quiet corridors for looting and regrouping.
      const tempo=Math.sin(g.t*.205+g.wave);
      const gap=siege?5.5:extract ? 0.65:rush ? 0.62:tempo<-.35?2.45:tempo<.35?1.5:1.03;
      const interval=gap/(1+.48*(g.crew-1))/(g.difficulty==='nightmare'?1.24:1);
      if(!siege||rush||g.surge>1){
        const z=api.spawn(g,team,false,rush?'fast':null);
        // Lone operators have no crossfire. Stalkers approach in an arc,
        // and a howler can accelerate the next group if it isn't stopped.
        if(g.crew===1&&!siege&&!extract&&g.spawnIndex%7===3&&z.type==='normal'){
          z.variant='siren';z.speed*=1.3;
        }
      }
      g.spawnDelay=interval;
    }
    api.airSupport(g,dt);api.resolveHazards(g,dt);api.advance(g,dt);
    const live=team.filter(alive);
    if(live.length&&!embark(g,s,live,dt))capture(g,dt,live,api);
  }
  const Operations={modes,snapshot,begin,tick,vote,salvage,spend,emplacement,order:Story.order};
  if(common)module.exports=Operations;
  else globalThis.Operations=Operations;
})();
