// Authoritative objective results outlive the short FX event window. A
// station may be replaced in the very tick in which it completes.
;(function(){
  'use strict';
  const names={loot:'关键物资',relay:'接通双塔',battery:'恢复供电',escort:'护送车队',
    rescue:'营救伤员',scan:'封存样本',radio:'撤离信标',hunt:'猎杀暴君',extract:'最后撤离'};
  const night=c=>c.phase==='night';
  function title(g,s){
    if(g.camp)return '第 '+g.wave+(night(g.camp)?' 夜 · 保卫核心':' 天 · 日落前布防');
    if(s?.stalled)return '抢修车队';
    if(s?.burrowed)return '封锁双裂口';
    return s?.story?.title||names[s?.kind]||s?.label||'小队行动';
  }
  function log(g,ok,name,result,side=false){
    g.reports.push({id:++g.reportSeq,t:Math.round(g.t*10)/10,wave:g.wave,ok,name,result,side});
    if(g.reports.length>8)g.reports.shift();
  }
  function fail(g){
    const reason=g.failure==='breach'?(g.camp?'据点核心被摧毁':'隘口防线被攻破'):
      g.failure==='noBase'?'天已黑，未能放置据点核心':
      g.failure==='timeout'?(g.camp?'未能在时限内击杀暴君':'封锁倒计时耗尽'):'没有队员能继续战斗';
    log(g,false,title(g,g.station),reason);
  }

  const lines=typeof module!=='undefined'&&module.exports?require('./radio-lines.js'):globalThis.RadioLines;
  const days=['最后一台发报机','一车氧气','断电病房','隔墙的敲击声','岸边的脚印'];
  // These contracts run alongside the main clock. Their state, including
  // payouts and declined requests, travels with the camp in a checkpoint.
  function contract(g){
    const c=g.camp,low=c.buildings.some(b=>b.type==='tower'&&b.ammo<=b.capacity/3);
    const lost=c.broken>(c.brokenAtDusk??c.broken)||c.lastWatch==='lost'||c.core.hp<c.core.maxHp*.65;
    const clean=!c.hitLastNight&&c.lastWatch!=='lost';
    const kind=lost?'breach':low?'ammo':clean?'quiet':'patrol';
    const alarm=g.loot.some(b=>!b.opened&&b.alarm);
    const [title,cue,task,bonus]={
      breach:[c.lastWatch==='lost'?'接应中断':'缺口未封','day2','新建一段围墙','入夜核心修复 25%'],
      ammo:['空弹链','day3','搜一座仓库','入夜全塔补半仓'],
      quiet:[c.lastWatch==='saved'?'平安回港':'寂静清晨','day4',alarm?'搜一座警报仓':'搜一座仓库','入夜全员护甲 +25'],
      patrol:['外围哨戒','day4','回收 3 建材','入夜全队补一匣']
    }[kind];
    return {kind,title,cue,task,bonus,alarm,status:'open',start:c.gathered};
  }
  function updateJob(g,events,nightfall){
    const c=g.camp,j=c.job;
    if(!j)return;
    if(j.status==='open'){
      const ok=j.kind==='breach'?events.some(e=>e.type==='construct'&&e.action==='wall'):
        j.kind==='ammo'||(j.kind==='quiet'&&!j.alarm)?events.some(e=>e.type==='loot'&&e.first):
        j.kind==='quiet'?c.samples>0:c.gathered-j.start>=3;
      if(ok||nightfall){
        j.status=ok?'earned':'expired';
        log(g,ok,j.title,ok?j.bonus:'未完成委托，原计划守夜',true);
      }
    }
    if(!nightfall||j.status!=='earned')return;
    j.status='paid';
    if(j.kind==='breach')c.core.hp=Math.min(c.core.maxHp,c.core.hp+Math.ceil(c.core.maxHp/4));
    if(j.kind==='ammo')for(const b of c.buildings)if(b.type==='tower')b.ammo=Math.min(b.capacity,b.ammo+Math.ceil(b.capacity/2));
    for(const p of g.players)if(p.hp>0&&p.connected){
      if(j.kind==='quiet')p.plates=Math.min(75,p.plates+25);
      if(j.kind==='patrol')p.reserve=Math.min(p.capacity,p.reserve+p.mag);
    }
  }
  function briefing(g,resuming=false){
    const c=g.camp,s=g.station;
    if(!c||!s)return;
    const boss=c.bossNight,i=boss?4:g.wave<=5?g.wave-1:1+(g.wave-6)%3;
    if(!night(c)&&c.endless&&g.wave>5&&!resuming){
      delete c.job;
      if(!boss&&c.core)c.job=contract(g);
    }
    const job=!night(c)&&c.job;
    const guard=night(c)&&g.wave>1&&!boss&&(!resuming||!!s.watch);
    const tower=resuming?s.watch?.tower:guard&&g.wave%2===1&&c.buildings.some(b=>b.type==='tower'&&b.hp>0);
    const id=job?job.cue:!night(c)?'day'+(i+1):boss?(c.endless?'boss':'boat'):!guard?'night':tower?'tower':'oxygen';
    const title=job?job.title:!night(c)?days[i]:boss?'堤岸震动':guard?(tower?'照亮回家的路':'氧气接驳'):g.wave===1?'第一道防线':'守住防线';
    s.story={speaker:'领航员 · 老周',title,line:lines[id],cues:[id]};
    if(guard&&!resuming)s.watch={tower,left:22};
  }
  // A short, optional protection objective. Independent of ordinary night
  // completion, and part of the saved station, including elapsed time.
  function watch(g,dt,events){
    const s=g.station,w=s.watch;
    if(!w)return;
    w.left=Math.max(0,w.left-dt);
    const lost=events.some(e=>w.tower?e.type==='demolish'&&e.kind==='tower':
      (e.type==='damageBase'||e.type==='demolish')&&e.kind==='core');
    if(!lost&&w.left>1e-8&&!s.done)return;
    const rewarded=!lost&&g.parts<12;
    if(rewarded)g.parts++;
    log(g,!lost,s.story.title,lost?(w.tower?'塔台倒塌，车队改道':'接驳中断，转用备用氧气'):
      (w.tower?'车队安全入城':'供氧恢复')+(rewarded?' · 零件 +1':' · 零件已满'),true);
    if(g.camp.endless)g.camp.lastWatch=lost?'lost':'saved';
    delete s.watch;
  }
  function before(g){
    const s=g.station;
    if(!s)return null;
    return {s,done:s.done,seq:g.serial,night:g.camp&&night(g.camp),core:g.camp?.core,
      belt:s.kind==='siege'&&s.aux,drop:g.crisis?.type==='drop'&&g.crisis,burrowed:s.burrowed};
  }
  function after(g,prev,dt){
    const {s,seq,belt,drop}=prev,c=g.camp;
    if(g.phase==='lost')return fail(g);
    let i=g.events.length;
    while(i&&g.events[i-1].id>seq)i--;
    const events=i===0?g.events:g.events.slice(i);
    for(const e of events){
      if(e.type==='sideMission')log(g,e.ok,e.name,e.result,true);
      if(e.type==='repaired')log(g,true,'抢修车队','道路恢复通行，跟上车队',true);
      if(e.type==='belt')log(g,true,'回收弹链','重机枪补充 72 发弹药',true);
      if(e.type==='supply')log(g,true,'紧急空投','小队得到弹药和零件',true);
    }
    if(belt&&belt.left<=0&&!events.some(e=>e.type==='belt'))log(g,false,'回收弹链','弹链遗失，改用随身武器支援',true);
    if(drop&&drop.left<=0&&!events.some(e=>e.type==='supply'))log(g,false,'紧急空投','补给箱已失效，继续主任务',true);
    if(prev.burrowed&&!s.burrowed)log(g,true,'封锁双裂口',s.lord?s.lord.name+'破土，重新击破弱点':'暴君破土，躲开冲击波',true);
    if(c){
      if(!prev.core&&c.core)log(g,true,'建立据点','诊所收到信号，赶在天黑前布防',true);
      if(c.job&&!prev.night)updateJob(g,events,night(c));
      if(!prev.night&&night(c)){
        log(g,true,'第 '+g.wave+' 天 · 日落前布防','全员回防 · '+c.fronts.map(f=>f.label).join('、')+'面来袭');
        briefing(g);
      }
      if(s.watch)watch(g,dt,events);
    }
    if(!s.done||prev.done)return;
    const result=c?(g.phase==='won'?'诊所全员登船，最后一班船已离港':'黎明到来 · 击退 '+c.nightKills+' 名感染者'):
      s.result||(g.phase==='won'?'全队撤离成功':'目标已完成');
    log(g,!s.failed,title(g,s),result);
    if(s.kind==='rescue'){
      const cue=s.saved>1?'safe':s.saved?'partial':'lost';
      g.reports.at(-1).cue=cue;
      for(const {name,profile,status} of s.civilians){
        g.dispatch.roster.push({name,profile,status,wave:g.wave});
      }
    }
  }
  const api={before,after,fail,briefing};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else globalThis.Missions=api;
})();
