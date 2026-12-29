// Simulated by the host and by the standalone game, never by the renderer.
;(function(){
  'use strict';
  const Fortress=typeof module!=='undefined'&&module.exports?require('./fortress.js'):globalThis.Fortress;
  const Terrain = typeof module!=='undefined' && module.exports ? require('./terrain.js') : globalThis.Terrain;
  const Evacuees=typeof module!=='undefined'&&module.exports?require('./evacuees.js'):globalThis.Evacuees;
  const tactics={
    assault: { name:'燃烧弹链', icon:'rapid', cd:22, duration:6,
      desc:'6 秒内按住攻击，命中时引燃周围尸群，密集射击可压制冲锋。' },
    medic: { name:'诱饵信标', icon:'triage', cd:19, duration:6, type:'decoy', range:132, r:252,
      desc:'向前投出信标，吸引附近的普通感染者与疾行者 6 秒，掩护队友救人。' },
    engineer: { name:'电弧陷阱', icon:'charge', cd:23, duration:8, type:'arc', range:78, r:132,
      desc:'前方电网持续 8 秒，减速范围内的敌人，周期电击最多 5 个目标。' },
    guard: { name:'震荡拒马', icon:'armor', cd:21, duration:6, type:'shock', range:0, r:150,
      desc:'脚下部署拒马，6 秒内震退周围尸群 3 次，打断变种蓄力。' }
  };
  const variants={
    mender: { name:'缝合者', color:'#70ff9e', cd:7, duration:1.55, r:176, range:275, tip:'为附近感染者恢复生命，标记打断' },
    jammer: { name:'干扰者', color:'#cc91ff', cd:9, duration:1.75, r:116, range:310, tip:'干扰附近机枪塔 5 秒，标记打断' },
    sapper: { name:'蚀骨者', color:'#cced63', cd:7, duration:1.6, r:90, range:212, tip:'腐蚀阻止自动维修 5 秒，标记打断或用复合补片抢修' },
    breaker: { name:'破城者', color:'#ffba60', cd:8, duration:1.9, r:82, range:422, tip:'按标记打断投石，护盾能挡落弹' },
    fuse: { name:'殉爆者', color:'#ff9b42', cd:3.5, duration:1.3, r:111, range:88, tip:'离开橙圈，标记可打断' },
    lunge: { name:'突袭者', color:'#ff525b', cd:5, duration:.92, r:33, range:235, tip:'横向躲开扑击，标记可打断' },
    siren: { name:'号令者', color:'#e691ff', cd:7, duration:1.65, r:235, range:303, tip:'标记打断嚎叫，防止尸群加速' }
  };
  const active = p => p && p.connected && p.hp>0;
  const enabled = g => g.mode && g.mode!=='classic' && g.phase==='playing';
  const dist2 = (a,b) => (a.x-b.x)**2+(a.y-b.y)**2;
  const inside = (a,b,r) => dist2(a,b)<=r*r && Terrain.clear(a,b);
  const round = n => Math.round((n||0)*100)/100;
  const decay = (n,dt) => n>dt+1e-7 ? n-dt : 0;
  const ordinary = z => z.type==='normal'||z.type==='fast';

  // Use the same swept radius as the mover. A push, throw, or lunge must
  // stop at a warehouse jamb even when it travels farther than the wall.
  function slide(p,x,y,r) {
    const k=Terrain.trace(p,{x:p.x+x,y:p.y+y},r);
    p.x+=x*k;p.y+=y*k;
    return Terrain.fit(p,r);
  }
  function cast(g,p) {
    const a=tactics[p.role],pos={x:p.x,y:p.y};
    p.tacticMax=a.cd*(g.upgrades.includes('charge') ? 0.7:1);
    p.tacticCd=p.tacticMax;
    if(p.role==='assault') {
      p.burst=a.duration;
      p.flareAt=0;
    } else {
      slide(pos,Math.cos(p.a)*a.range,Math.sin(p.a)*a.range,9);
      g.gadgets=g.gadgets.filter(f=>f.by!==p.id);
      g.gadgets.push({...pos,id:++g.serial,type:a.type,by:p.id,r:a.r,ttl:a.duration,next:g.t});
    }
    g._event('tactic',pos,p.id).kind=p.role;
  }
  function interrupt(g,z,owner) {
    if(!z.wind)return;
    const v=variants[z.variant];
    z.wind=null;z.rearm=g.t+v.cd;
    z.stunUntil=g.t+.72;
    g._event('interrupt',z,owner,z.id).kind=z.variant;
  }

  // Charges and channeled attacks cannot continue through a collapse.
  function disrupt(g,z,owner){
    interrupt(g,z,owner);
    z.charge=null;
    z.push=null;
  }

  function field(g,f,p) {
    if(f.type==='decoy'||g.t+1e-8<f.next)return;
    f.next+=f.type==='shock'?2:1.15;
    const foes=g.zombies.filter(z=>inside(f,z,f.r));
    if(f.type==='shock'){
      g._event('repulse',f,p.id).r=f.r;
      for(const z of foes){
        if(z.type==='boss'||z.air)continue;
        disrupt(g,z,p.id);
        z.stunUntil=Math.max(z.stunUntil||0,g.t+.36);
        const a=Math.atan2(z.y-f.y,z.x-f.x);
        const force=z.type==='tank'?34:100;
        z.push={vx:force*Math.cos(a),vy:force*Math.sin(a),ttl:.24};
      }
    }else if(foes.length){
      const bolt=g._event('zap',f,p.id);
      bolt.links=[];
      // A winding special takes precedence over a closer ordinary enemy.
      foes.sort((a,b)=>Number(!!b.wind)-Number(!!a.wind)||dist2(f,a)-dist2(f,b));
      for(const z of foes.slice(0,5)){
        bolt.links.push({x:round(z.x),y:round(z.y)});
        interrupt(g,z,p.id);
        if(ordinary(z))z.stunUntil=Math.max(z.stunUntil||0,g.t+.2);
        g._damage(z,p,1);
      }
    }
  }

  // Run after a real shot, never on auto-lock. Include the lane in front
  // and the second rank beyond impact, so a belt can actually hold a gate.
  function shot(g,p,end,e) {
    if(!enabled(g))return;
    const dx=end.x-p.x,dy=end.y-p.y,len=Math.hypot(dx,dy);
    if(len<1)return;
    const ux=dx/len,uy=dy/len;
    const heavy=e.heavy||e.special==='saw'||p.burst>0;
    const reach=len+(heavy?110:64),width=heavy?43:25;
    for(const z of g.zombies){
      if(!ordinary(z)&&!z.wind)continue;
      const x=z.x-p.x,y=z.y-p.y,along=x*ux+y*uy;
      if(along<0||along>reach||Math.abs(x*uy-y*ux)>width+z.r||!Terrain.clear(p,z))continue;
      if(heavy||z.nearMissUntil>g.t){
        z.pinnedUntil=g.t+(heavy ? 0.68:.45);
        interrupt(g,z,p.id);
      }
      z.nearMissUntil=g.t+.48;
    }
    if(p.burst&&e.target!=null&&g.t>=p.flareAt){
      p.flareAt=g.t+.28;
      e.ember=true;
      // Damage after the firing weapon resolves its hit list. In particular
      // a splash kill cannot remove an about-to-be-pierced enemy twice.
      p.ember={x:end.x,y:end.y};
    }
  }

  // The spawn id is already unique within a run. This preserves the host's
  // mission and loot PRNG stream, even when variants are disabled.
  function mutation(z) {
    const n=Math.imul(z.id,2654435761)>>>16;
    if(z.type==='fast' && n%4===0)return 'lunge';
    if(z.type==='tank' && n%5===0)return 'siren';
    if(z.type==='normal'){
      if(n%13===0)return 'fuse';
      if(n%23===0)return 'siren';
    }
    return null;
  }
  function windup(g,z,target,v) {
    const w=z.wind={ttl:v.duration,x:z.x,y:z.y};
    z.a=Math.atan2(target.y-z.y,target.x-z.x);
    if(['breaker','jammer','sapper'].includes(z.variant)){
      w.x=target.x;w.y=target.y;
    }
    if(z.variant==='lunge'){
      const d=Math.min(253,Math.sqrt(dist2(z,target))+45);
      slide(w,Math.cos(z.a)*d,Math.sin(z.a)*d,z.r);
    }
    g._event('windup',z,z.id).kind=z.variant;
  }
  function release(g,z,i){
    const w=z.wind,v=variants[z.variant];
    z.wind=null;
    z.rearm=g.t+v.cd;
    if(z.variant==='mender'){
      g._event('mender',z,z.id).r=v.r;
      for(const q of g.zombies)if(q!==z&&q.type!=='boss'&&inside(z,q,v.r)){
        q.hp=Math.min(q.maxHp,q.hp+3);
      }
    }else if(z.variant==='jammer'||z.variant==='sapper'){
      g._event(z.variant,w,z.id).r=v.r;
      if(g.camp?.phase!=='night')return;
      for(const b of g.camp.buildings){
        if(!inside(w,b,v.r))continue;
        if(z.variant==='jammer'){
          if(b.type==='tower')b.jam=g.camp.tech?.includes('relay')?1.5:5;
        }else{
          b.acid=5;b.corroder=z.id;
        }
      }
    }else if(z.variant==='breaker'){
      g.hazards.push({id:++g.serial,by:z.id,type:'blast',x:w.x,y:w.y,r:v.r,
        ttl:1.35,duration:1.35,damage:23,structure:46});
    }else if(z.variant==='fuse'){
      const blast=g._event('blast',z,z.id);
      blast.r=v.r;blast.effect='fuse';
      if(g.camp)Fortress.blast(g,{x:z.x,y:z.y,r:v.r,damage:33,by:z.id});
      for(const p of g.players)if(active(p)&&inside(z,p,v.r))g.hurt(p,24,z.id);
      for(const c of g.station?.civilians||[])if(inside(z,c,v.r))Evacuees.hurt(g,c,24,z.id);
      // A detonation is not a kill, so do not award drops or credit.
      g.zombies.splice(i,1);
      g.pings=g.pings.filter(m=>m.target!==z.id);
    }else if(z.variant==='lunge'){
      z.charge={x:w.x,y:w.y,ttl:.29,hits:new Set()};
      g._event('pounce',z,z.id,null,w);
    }else{
      const howl=g._event('frenzy',z,z.id);
      howl.r=v.r;
      for(const q of g.zombies)if(q!==z&&ordinary(q)&&inside(z,q,v.r))q.furyUntil=g.t+5;
    }
  }

  function tick(g,dt) {
    if(!enabled(g))return;
    for(const p of g.players){
      const use=p.control.tactic;
      p.control.tactic=false;
      if(g.crisis?.type!=='blackout')p.tacticCd=decay(p.tacticCd,dt);
      p.burst=decay(p.burst,dt);
      if(!active(p)){p.burst=0;p.ember=null;continue}
      if(use&&!p.tacticCd&&!p.search)cast(g,p);
      if(p.ember){
        const ember=p.ember;
        p.ember=null;
        const e=g._event('blast',ember,p.id);
        e.effect='ember';e.r=76;
        for(const z of g.zombies.filter(z=>inside(ember,z,e.r)))g._damage(z,p,2);
      }
    }
    for(let i=g.gadgets.length-1;i>=0;i--){
      const f=g.gadgets[i],owner=g.players.find(p=>p.id===f.by);
      if(!owner?.connected||f.ttl<=0){g.gadgets.splice(i,1);continue}
      field(g,f,owner);
      f.ttl=decay(f.ttl,dt);
    }
    if(!g.port)windups(g,dt);
  }
  function windups(g,dt){
    // Resolve attack windups before movement. Reverse traversal permits a
    // fuse to remove itself without skipping the next enemy in the queue.
    for(let i=g.zombies.length-1;i>=0;i--){
      const z=g.zombies[i];
      if(z.wind){
        if(g._marked(z))interrupt(g,z,g.pings.find(m=>m.target===z.id)?.by);
        else if(!(z.wind.ttl=decay(z.wind.ttl,dt)))release(g,z,i);
      }
    }
  }
  function handle(g,z,target,dt) {
    if(!enabled(g))return false;
    if(z.variant===undefined)z.variant=mutation(z);
    z.pinned=z.pinnedUntil>g.t;z.furious=z.furyUntil>g.t;
    z.slow=z.furious?1.43:1;
    if(z.pinned)z.slow*=.45;
    if(z.push){
      const step=Math.min(z.push.ttl,dt)/.24;
      slide(z,z.push.vx*step,z.push.vy*step,z.r);
      if(!(z.push.ttl=decay(z.push.ttl,dt)))z.push=null;
      return true;
    }
    if(z.stunUntil>g.t||z.wind)return true;
    if(z.charge){
      const q=z.charge,k=Math.min(1,dt/q.ttl);
      slide(z,(q.x-z.x)*k,(q.y-z.y)*k,z.r);
      for(const p of g.players)if(active(p)&&!q.hits.has(p.id)&&inside(z,p,variants.lunge.r)){
        q.hits.add(p.id);
        g.hurt(p,17,z.id);
      }
      for(const c of g.station?.civilians||[])if(!q.hits.has(c.id)&&inside(z,c,variants.lunge.r)){
        q.hits.add(c.id);
        Evacuees.hurt(g,c,17,z.id);
      }
      if(!(q.ttl=decay(q.ttl,dt))){z.charge=null;z.stunUntil=g.t+.54}
      return true;
    }
    if(z.type==='boss')return false;
    let lure;
    for(const f of g.gadgets){
      if(f.type==='arc'&&inside(z,f,f.r))z.slow*=.47;
      if(f.type==='decoy'&&ordinary(z)&&dist2(z,f)<f.r*f.r&&Terrain.clear(z,f,z.r))lure=f;
    }
    if(lure){
      const a=z.id*2.4+g.t*.82,r=25+(z.id%5)*12;
      const dx=lure.x+r*Math.cos(a)-z.x,dy=lure.y+r*Math.sin(a)-z.y;
      const k=Math.min(1,z.speed*(z.crawl?.3:1)*dt*z.slow/(Math.hypot(dx,dy)||1));
      z.a=Math.atan2(dy,dx);slide(z,dx*k,dy*k,z.r);
      return true;
    }
    if(z.crawl)return false;
    const v=variants[z.variant];
    const evolved=g.camp?.evolution>=3;
    if(g.camp&&['breaker','jammer','sapper'].includes(z.variant)){
      if(g.t<(z.rearm||0)||g._marked(z)||(z.variant!=='breaker'&&z.pinned))return false;
      // From night six, siege specialists operate behind the first rank,
      // outside a standard tower's range. A sniper, sortie or mark can stop them.
      const range=evolved&&z.variant==='jammer'?410:evolved&&z.variant==='sapper'?375:v.range;
      const site=g.camp.buildings.filter(b=>(z.variant!=='jammer'||b.type==='tower')&&inside(z,b,range))
        .sort((a,b)=>Number(b.type==='tower')-Number(a.type==='tower')||dist2(z,a)-dist2(z,b))[0];
      if(site){windup(g,z,site,v);return true}
      return false;
    }
    if(!v||z.variant==='breaker'||(!active(target)&&target?.status!=='following'&&target!==g.camp?.core)||
        g.t<(z.rearm||0)||z.pinned||g._marked(z))return false;
    // A howler with escorts stops behind the first rank and accelerates
    // the rush. Lone howlers still have to close in before they can call.
    const support=z.variant==='siren'&&inside(z,target,425)&&
      g.zombies.some(q=>q!==z&&ordinary(q)&&dist2(q,target)<dist2(z,target)&&inside(z,q,v.r));
    const triage=evolved&&z.variant==='mender'&&inside(z,target,465)&&
      g.zombies.some(q=>q!==z&&q.type!=='boss'&&q.hp<q.maxHp&&inside(z,q,v.r));
    if(support||triage||inside(z,target,v.range)){
      windup(g,z,target,v);return true;
    }
    return false;
  }
  function snapshot(g) {
    return {gadgets:(g.gadgets||[]).map(f=>({
      id:f.id,type:f.type,by:f.by,x:round(f.x),y:round(f.y),r:f.r,ttl:round(f.ttl)
    }))};
  }
  const player=p=>({tacticCd:round(p.tacticCd),tacticMax:p.tacticMax||tactics[p.role].cd,burst:round(p.burst)});
  function enemy(z) {
    const data={};
    if(z.variant)data.variant=z.variant;
    if(z.wind)Object.assign(data,{wind:Math.max(.01,round(z.wind.ttl)),tx:round(z.wind.x),ty:round(z.wind.y)});
    if(z.charge)data.leaping=true;
    if(z.pinned)data.pinned=true;
    if(z.furious)data.furious=true;
    return data;
  }
  const Abilities={tactics,variants,tick,windups,shot,handle,disrupt,snapshot,player,enemy};
  if(typeof module!=='undefined'&&module.exports)module.exports=Abilities;
  else globalThis.Abilities=Abilities;
})();
