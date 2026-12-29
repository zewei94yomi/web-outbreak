// Host-owned campaign state. Both campaigns cross the same quarantine line
// from opposite directions. Only the current assignment and ballot go on wire.
;(function () {
  'use strict';
  const common=typeof module!=='undefined'&&module.exports;
  const T=common?require('./terrain.js'):globalThis.Terrain;
  const warning=1.65;
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const convoy=g=>g.mode==='convoy';
  const manifest=g=>convoy(g)?'血清 '+g.dispatch.count+' 箱':'已接应 '+g.dispatch.count+' 人';
  const lines=common?require('./radio-lines.js'):globalThis.RadioLines;
  // Keep place names in the order strip. The operator can read every
  // spoken cue verbatim even when the level chooses a different depot.
  function briefing(g,s){
    const van=convoy(g),first=!g.stepIndex;
    const [title,report]={
      loot:['缄默取件',van?'冷柜重新结霜了':'药交给护士了'],
      rescue:van?['翻车现场','司机带着血清归队了']:['三短一长','接应车已经出发'],
      relay:['接通夜线',van?'路灯亮了，司机能看清弯道了':'担架队看到指路灯了'],
      battery:['最后一格电','电台恢复了，听到七号诊所的回话了'],
      scan:['红区取样','三管样本封好了，已标出安全水源'],
      escort:van?['冷链穿行','冷藏车通过关卡']:['担架车','担架车到了接应点'],
      siege:['铁闸落下','闸门合上了，尸群被隔在另一头'],
      radio:['灯塔七号','直升机回话了。等等，地下还有个信号'],
      hunt:['地下的心跳','跑道不震了，直升机可以进场'],
      extract:['末班机','']
    }[s.kind];
    const order=van&&lines['v'+s.kind]?'v'+s.kind:s.kind;
    const cues=first?[(van?'v':'s')+g.wave]:[];
    if(s.kind!=='rescue')cues.push(order);
    if(s.kind==='extract'&&g.dispatch.count>=8)cues.push('support');
    const location=s.kind==='loot'?T.rooms.find(r=>r.id===s.room)?.name:s.kind==='siege'?s.label:'';
    const line=cues.map(id=>lines[id]).join('')+(location?' 〔'+location+'〕':'')+
      (s.kind==='rescue'?' 〔寻找两名失联者〕':'');
    const speaker=order.startsWith('v')?'领航员 · 老周':van&&first?'联合频段 · 七号诊所':'夜莺 · 林医生';
    return {story:{speaker,title,line,cues},report};
  }

  // The first option is the fallback on a tie. Taking on extra cargo or
  // calling stragglers is deliberately riskier, and changes the final tally.
  function call(g){
    const van=convoy(g);
    return [
      [van?lines.truck1:lines.ask1,
        '静默 · 每人 1 药包',van?'吊装 · 多 2 箱，引敌':'广播 · 多救 2 人，引敌'],
      [lines.ask2,'启动护甲 · 每人 +25','接急救站 · 全队回血 40'],
      [van?lines.truck3:lines.ask3,
        van?'抄近路 · 车程减 8 秒':'焊死侧门 · 闸门 +30',
        van?'绕行 · 多 3 箱，遇伏':'开侧门 · 多救 3 人，遇伏'],
      [lines.ask4,'打向外海 · 甩开追兵',
        van?'照亮码头 · 多 2 箱，引敌':'照亮码头 · 多救 2 人，引敌'],
      [lines.ask5,'轻装快撤 · 坚守 18 秒',
        van?'加挂吊网 · 30 秒，多 4 箱':'放下吊篮 · 30 秒，多救 4 人']
    ][g.wave-1];
  }
  function prepare(g){
    g.dispatch=g.mode==='survival'||g.mode==='raid'||convoy(g)?{count:convoy(g)?6:0,roster:[]}:null;
  }
  function open(g,s){
    if(!g.stepIndex)g.dispatch={count:g.dispatch.count,roster:g.dispatch.roster,at:g.t+6,decision:null};
    const d=g.dispatch;
    const {story,report}=briefing(g,s);
    if(s.kind==='hunt'&&s.label!=='暴君')story.title=s.label;
    if(s.vault)story.title=s.label;
    d.report=report;
    d.alert=null;
    d.exposed=false;
    d.armed=0;
    d.loud=false;
    d.arcAt=0;
    d.nextShort=0;
    d.lastEvent=g.serial;
    s.story=story;
    s.manifest=manifest(g);
    s.decision=d.decision;
    if(s.kind==='extract')s.duration=s.eta=d.decision?.selected===1?30:18;
    adjustRoute(g,s);
  }
  function adjustRoute(g,s){
    if(g.wave!==3||g.dispatch.decision?.selected!==0)return;
    if(convoy(g)&&s.kind==='escort')s.duration-=8;
    if(!convoy(g)&&s.kind==='siege'){s.maxIntegrity+=30;s.integrity+=30}
  }
  function order(g,p,input){
    const s=g.station,b=s?.decision;
    if(!b||s.done||g.phase!=='playing'||!p.connected||p.hp<=0||b.selected!==null||
       input?.serial!==s.serial||![0,1].includes(input.pick))return;
    s.decision=g.dispatch.decision={...b,votes:{...b.votes,[p.id]:input.pick}};
  }
  function settle(g,s,b,team,api){
    const d=g.dispatch, pick=Number(b.counts[1]>b.counts[0]);
    let result;
    if(g.wave===1&&!pick){
      for(const p of team)p.kits=Math.min(3,p.kits+1);
      result='保持静默。每人补给 1 个药包，上限 3 个';
    }else if(g.wave===2){
      for(const p of team)if(pick)g.heal(p,40);else p.plates=Math.min(75,p.plates+25);
      result=pick?'急救站来电。全队恢复 40 生命':'护甲接通。每人补充 25 护甲';
    }else if(g.wave===5){
      result=pick?'飞行员会悬停 30 秒，撤离时'+(convoy(g)?'加运 4 箱':'再救 4 人'):'机组轻装进场，撤离时坚守 18 秒';
    }else if(pick){
      d.count+=g.wave===3?3:2;
      result=manifest(g)+'。动静太大，留意两翼！';
      flank(g,team[0],team,api,g.crew+3);
    }else if(g.wave===3){
      result=convoy(g)?'近路畅通。本章护送车程缩短 8 秒':'侧门焊死。本章闸门耐久增加 30';
    }else{
      g.spawnDelay=Math.max(9,g.spawnDelay);
      g.nextFlank=Math.max(g.t+9,g.nextFlank);
      result='照明弹飞向外海，巡逻尸群暂停增援 9 秒';
    }
    s.manifest=manifest(g);
    const reply=[['quiet','noisy'],['armor','heal'],[convoy(g)?'shortcut':'weld','noisy'],['flare','noisy'],['light',convoy(g)?'net':'lift']][g.wave-1][pick];
    s.decision=d.decision={...b,left:0,selected:pick,result,reply,spoken:lines[reply]};
    adjustRoute(g,s);
    g._event('decision',s).result=result;
  }
  function tick(g,team,api){
    const s=g.station,d=g.dispatch;
    if(g.t+1e-8<d.at||d.decision?.selected!=null)return;
    if(!d.decision){
      const [prompt,...choices]=call(g);
      const cue=(convoy(g)&&[1,3].includes(g.wave)?'truck':'ask')+g.wave;
      d.decision={prompt,choices,cue,selected:null,votes:{}};
    }
    const counts=[0,0],votes={};
    for(const p of team){
      const choice=d.decision.votes[p.id];
      if(choice===0||choice===1){votes[p.id]=choice;counts[choice]++}
    }
    const left=Math.max(0,Math.ceil(d.at+11-g.t-1e-8));
    // Replace the whole record so local/offline snapshots never change
    // after the next vote, even if the assignment moved to the next site.
    const b={...d.decision,counts,votes,left};
    if(!left||counts[0]+counts[1]===team.length)settle(g,s,b,team,api);
    else s.decision=d.decision=b;
  }

  function flank(g,site,team,api,n){
    const origin=T.roomAt(site.x,site.y)?.door||site;
    for(let i=0;i<16&&n&&g.zombies.length<56;i++){
      const angle=Math.PI/2+i*2.4;
      const at={x:origin.x+Math.cos(angle)*318,y:origin.y+Math.sin(angle)*318};
      if(!T.walkable(at.x,at.y,20)||T.roomAt(at.x,at.y)||team.some(p=>distance(p,at)<220)||
        g.zombies.some(z=>distance(z,at)<43)||!T.clear(origin,at,10))continue;
      const z=api.spawn(g,team,false,n===1&&g.wave>=3?'spitter':'fast',at);
      if(z.type==='fast')z.variant='lunge';
      z.stunUntil=g.t+.6;
      n--;
    }
  }
  function arc(g,site,r,type='blast'){
    g.hazards.push({id:++g.serial,by:0,type,x:site.x,y:site.y,ttl:warning,duration:warning,
      r,damage:g.difficulty==='nightmare'?22:14});
  }
  function silence(g,s,team,crew,api){
    const d=g.dispatch;
    if(!d.alert){
      if(s.progress<.18)return;
      d.alert={until:g.t+4,ready:new Set()};
    }
    const a=d.alert;
    if(a.done)return;
    const left=Math.ceil(a.until-g.t);
    s.alertActive=true;
    s.alertLeft=left;
    s.tip='尖啸干扰 · '+(s.kind==='rescue'?'靠近伤员按标记':'圈内按标记切断')+' · '+left+' 秒';
    // A new ping by an operator *in the ring* is required. A prior mark,
    // auto-ping when downed, or a teammate across town cannot satisfy it.
    const ok=g.events.some(e=>e.type==='ping'&&e.id>d.lastEvent&&crew.some(p=>p.id===e.by));
    if(!ok&&left>0){
      // An ordinary focus mark made just before the interrupt must not
      // consume the new action. Stepping out and back cannot farm resets.
      for(const p of crew)if(!a.ready.has(p.id)){
        p.pingCd=0;
        a.ready.add(p.id);
      }
      return;
    }
    a.done=true;a.ok=ok;
    s.alertActive=false;
    const van=convoy(g), escort=s.kind==='escort', rescue=s.kind==='rescue';
    let result;
    if(ok){
      for(const p of team)p.skillCd*=.5;
      result='切断尖啸，全队剩余技能冷却减半';
    }else{
      flank(g,s.civilians?.find(v=>v.status==='following')||s,team,api,g.crew+2);
      result=(rescue?'伤员位置暴露':escort?(van?'一箱血清摔碎了':'一副担架掉队了'):'信标位置暴露')+'，小心夹击！';
    }
    Object.assign(g._event('sideMission',s),{ok,name:'切断尖啸',result});
    s.tip=result;
  }
  function landing(g,s,team,crew,api){
    const d=g.dispatch;
    // Advance on loading progress, not wall-clock time. Abandoning the
    // pad cannot make the final push go away. Rotate the targeted group.
    if(crew.length&&s.progress>=[.14,.48,.78][d.armed]){
      for(let i=0;i<crew.length;i+=2)arc(g,crew[(i+d.armed)%crew.length],88);
      d.arcAt=g.t+warning;
      d.armed++;
      flank(g,s,team,api,2+g.crew);
      if(d.armed===2&&d.count>=8){
        const salvos=Math.min(4,Math.floor(d.count/6));
        if(g.air){
          g.air.left+=salvos;
          g.air.time+=2*salvos;
        }else g.air={left:salvos,delay:0,time:10,turn:0};
      }
    }
    if(d.arcAt>g.t)s.tip='停机坪塌陷 · 分散避开地裂！';
  }
  function action(g,s,team,crew,api){
    const d=g.dispatch;
    if(s.kind==='loot'&&!d.loud){
      if(g.events.some(e=>e.type==='shot'&&e.id>s.serial&&T.roomAt(e.x,e.y)?.id===s.room)){
        d.loud=true;
        flank(g,s,team,api,2+Math.floor(team.length/2));
        s.tip='枪声惊动尸群，守住南门！';
      }
    }else if(s.kind==='scan'){
      if(crew.length&&s.nodeProgress>0&&s.samples===d.armed){
        d.armed++;
        arc(g,crew[0],54,'acid');
      }
      if(crew.some(p=>p.hitThisTick))d.exposed=true;
      if(s.nodeProgress>0)s.tip='绕到圈边避开酸液 · '+s.samples+'/3';
    }else if(s.kind==='relay'&&!s.burrowed&&!d.armed&&s.progress>0){
      d.armed=1;
      arc(g,s,58);
      if(s.split)arc(g,s.aux,58);
    }else if(s.kind==='battery'){
      const runner=team.find(p=>p.id===s.carrier);
      if(runner&&g.t>=d.nextShort&&g.events.some(e=>e.id>d.lastEvent&&e.type==='shot'&&e.by===s.carrier&&e.weapon!=='turret')){
        arc(g,runner,74);
        d.arcAt=g.t+warning;
        d.nextShort=g.t+2.5;
      }
      s.arcActive=!!runner&&d.arcAt>g.t;
      if(s.arcActive)s.tip='电池短路 · 停火并避开电弧';
    }else if(s.kind==='escort'||s.kind==='rescue'||s.kind==='radio'){
      if(s.kind==='rescue'&&s.phase==='escort'&&!s.story.contact){
        const cue=convoy(g)?'vrescue':'rescue';
        s.story={...s.story,contact:true,cues:[cue],line:lines[cue]};
      }
      silence(g,s,team,crew,api);
    }else if(s.kind==='extract')landing(g,s,team,crew,api);
    d.lastEvent=g.serial;
  }
  function finish(g,s){
    const d=g.dispatch,van=convoy(g);
    let result=d.report;
    let bonus;
    if(s.vault){
      result=s.disarmed?'断电成功，搜出额外军规配件。记得拾取！':'警报响了！带上战利品，掩护队友出仓。';
    }else if(s.kind==='loot'){
      if(d.loud)result+='，枪声引来了追兵';
      else bonus='室内静默';
    }else if(s.kind==='scan'){
      if(!d.exposed)bonus='无伤取样';
    }else if(s.kind==='battery'&&!d.arcAt){
      bonus='电芯完好';
    }else if(s.kind==='rescue'){
      d.count+=s.saved;
      result=s.saved+' 人登车'+(s.lost?'，失去 '+s.lost+' 人':'')+' · '+manifest(g);
    }else if(s.kind==='escort'||s.kind==='siege'){
      // A failed interception loses the incoming payload, never someone
      // previously counted as safe or a crate already delivered.
      d.count+=(s.kind==='escort'?1:2)-(d.alert?.ok===false?1:0);
      result+='。'+manifest(g);
    }else if(s.kind==='extract'){
      if(d.decision?.selected===1)d.count+=4;
      result=g.mode==='raid'?'舱门关闭，货舱已封存。'+(d.count?'另有 '+d.count+' 名幸存者获救。':'接应机正在返航。'):
        van?d.count+' 箱血清送达七号诊所。'+(d.count>=20?'还有余量，隔壁病区也有救了。':'第一批病人已经退烧。'):
        '机组点名，'+d.count+' 人登机。'+(d.count>=16?'三短一长。护士长在机舱里敲了敲窗。':'林医生说，最小的孩子醒了。');
    }
    if(bonus){
      result+='。'+bonus+(g.parts<12?'，额外零件 +1':'，零件已满');
      if(g.parts<12)g.parts++;
    }
    s.manifest=manifest(g);
    s.result=result;
  }
  const Story={prepare,open,order,tick,action,finish};
  if(common)module.exports=Story;
  else globalThis.Story=Story;
})();
