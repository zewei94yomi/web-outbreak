// This layer never stops the simulation or captures the trigger. A client
// joining mid-operation has the same journal but skips the old popups.
;(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const flash=$('missionFlash'),radio=$('dispatch'),orders=$('orders');
  const buttons=Array.from(orders.querySelectorAll('button'));
  const set=(el,text)=>{if(el.textContent!==String(text))el.textContent=text};
  let last,showing,timer,station,briefUntil,decision,replyUntil,phase,submit,latest,logKey,paused;
  const queue=[];
  function reset(){
    last=showing=station=latest=decision=logKey=phase=null;
    briefUntil=replyUntil=0;
    paused=false;
    queue.length=0;
    clearTimeout(timer);
    flash.hidden=radio.hidden=orders.hidden=true;
    document.body.append(flash);
  }
  function place(){
    const final=phase==='lost'||(phase==='won'&&$('evacuation').hidden);
    const slot=phase==='break'?$('vote'):final?$('results'):document.body;
    if(flash.parentNode===slot)return;
    if(slot===$('vote'))slot.firstElementChild.after(flash);
    else if(slot===$('results'))slot.prepend(flash);
    else slot.append(flash);
  }
  function pop(){
    clearTimeout(timer);
    if(paused)return;
    if(!queue.length){
      if(phase==='playing'){flash.hidden=true;showing=null}
      return;
    }
    const r=showing=queue.shift();
    flash.hidden=false;
    flash.classList.toggle('failed',!r.ok);
    flash.classList.toggle('optional',r.side);
    set(flash.querySelector('strong'),r.ok?'Mission Successful':'Mission Failed');
    set(flash.querySelector('b'),r.side?'支线':phase==='won'?'撤离':'主线');
    set(flash.querySelector('small'),r.name);
    set(flash.querySelector('p'),r.result);
    place();
    if(!$('embers').hidden&&flash.animate){
      flash.animate([{opacity:0,transform:'translateY(-9px) scale(.96)'},{opacity:1,transform:'none'}],{duration:210,easing:'ease-out'});
    }
    if(phase==='playing')submit.sound(r.ok?'ready':'alert');
    timer=setTimeout(pop,queue.length?1450:r.side?2050:2600);
  }
  // A LAN round can continue behind settings or the archive picker. Keep
  // each unread report until its banner can be shown over the field.
  function modal(id){
    paused=!!id&&id!=='results';
    if(paused){
      clearTimeout(timer);
      showing=null;flash.hidden=true;
    }else if(!id&&!showing&&queue.length)pop();
  }
  function result(s,p){
    const reports=s.reports||[],end=phase==='won'||phase==='lost';
    if(last==null)last=end?0:reports.filter(r=>r.t<s.t-.45).at(-1)?.id||0;
    for(const r of reports){
      if(r.id<=last)continue;
      last=r.id;
      if(end&&!r.side&&r===reports.at(-1)){
        // Never leave a previous green banner over a defeat screen.
        queue.length=0;showing=null;
        // Keep the shared journal intact. The final banner is personal.
        if(phase==='won'&&p?.raid&&p.raid.status!=='safe'){
          queue.push({...r,ok:false,name:'个人撤离',result:p.raid.status==='dead'?'阵亡，未能撤离':'未在接应圈内撤离'});
          continue;
        }
      }
      queue.push(r);
      if(queue.length>8)queue.shift();
    }
    if(!showing&&queue.length)pop();
    else if(showing)place();
  }
  function pick(i){
    const st=latest?.station;
    if(!st||st.decision?.selected!==null||orders.hidden||buttons[i].disabled)return false;
    submit.tap({order:{serial:st.serial,pick:i}});
    return true;
  }
  buttons.forEach((button,i)=>button.onclick=()=>pick(i));
  function transmit(s,p){
    const st=s.station,b=st?.decision,story=st?.story;
    if(!story||s.phase!=='playing'){radio.hidden=orders.hidden=true;return}
    const now=performance.now(),pending=b?.selected===null;
    const key=[s.wave,st.serial,s.camp?.phase,story.contact].join('/');
    if(key!==station){
      if(station==null&&b?.selected!=null)decision=s.wave;
      station=key;
      const duration=(story.cues||[]).reduce((n,id)=>n+1000*(RadioBank[id]?.[1]||0)+360,650);
      briefUntil=now+Math.max(4100,duration);
    }
    if(b?.selected!=null&&decision!==s.wave){
      decision=s.wave;replyUntil=now+3200;
    }
    const reply=replyUntil>now&&b?.selected!=null;
    // A fast squad can change objective during a call. Hold its briefing
    // until the radio is clear, without replaying an already read message.
    if((pending||reply)&&briefUntil>now+1000)briefUntil=Math.max(briefUntil,now+4400);
    const spoken=window.OutbreakAudio.cue;
    radio.hidden=!pending&&!reply&&!spoken&&briefUntil<now;
    orders.hidden=!pending;
    if(radio.hidden)return;
    radio.classList.toggle('liveOrder',pending);
    const feedback=['safe','lost','partial','down'].includes(spoken);
    const speaker=spoken&&(/^(v|day)/.test(spoken)||['tower','night','oxygen','boss','boat'].includes(spoken))?'领航员 · 老周':'夜莺 · 林医生';
    set($('caller'),pending?'全队表决':spoken?speaker:reply?'指令确认':story.speaker);
    set($('airTitle'),pending?b.left+'s':feedback?'救援频道':reply?st.manifest:story.title);
    set($('airLine'),pending?b.prompt:spoken?RadioLines[spoken]:reply?b.spoken||b.result:story.line);
    if(!pending)return;
    for(const [i,btn] of buttons.entries()){
      btn.disabled=!p.hp;
      const chosen=b.votes[p.id]===i;
      if(btn.getAttribute('aria-pressed')!==String(chosen))btn.setAttribute('aria-pressed',String(chosen));
      set(btn.querySelector('span'),b.choices[i]);
      set(btn.querySelector('b'),b.counts[i]||'');
    }
    orders.querySelector('i').style.width=100*b.left/11+'%';
  }
  function journal(s){
    const st=s.station,b=st?.decision;
    if(!st)return;
    const story=st.story;
    set($('logTitle'),[story?.title||st.label,story?.speaker,st.manifest].filter(Boolean).join('　/　'));
    set($('logStory'),story?.line||'');
    const direction=$('bearing').textContent;
    set($('logGoal'),[direction,$('taskTip').textContent||st.tip].filter(Boolean).join('　'));
    set($('logDecision'),b?.result||(b?'电台正在等待表决 · 返回战场选择':''));
    if(s.port){
      const a=s.port,way=Explore.goal(s);
      set($('logTitle'),'自由搜打撤　/　'+a.squads+' 支小队');
      set($('logStory'),'按危险程度选择物资仓。首领可绕开。撤离点会向敌队发送信号，敌人进圈会打断倒数。');
      set($('logGoal'),(way?'导航至 '+way.label+'　·　':'')+a.exits.map(e=>e.name+' '+Explore.exitLabel(e)).join(' ／ '));
      const spec=Bosses.specs[a.boss.id];
      set($('logDecision'),a.boss.name+' · '+(a.boss.status==='dead'?'已被击杀':s.players.length>1?spec.weakness:spec.solo));
    }
    const key=[s.reports?.at(-1)?.id,st.serial,b?.selected,b?.cue,story?.contact,s.camp?.phase].join('/');
    if(logKey===key)return;
    logKey=key;
    const entry=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e};
    const calls=[...(story?.cues||[]),b?.cue,b?.reply,...(s.reports||[]).map(r=>r.cue)].filter(Boolean);
    $('radioReplay').replaceChildren(...Array.from(new Set(calls),id=>{
      const button=entry('button','▶　'+RadioLines[id]);
      button.onclick=()=>submit.replay(id);
      return button;
    }));
    const professions={nurse:'护士',porter:'装卸工',driver:'司机',scout:'侦察员'};
    const list=$('rescueList');
    list.hidden=!s.roster?.length;
    if(!list.hidden)list.replaceChildren(entry('b','接应车点名册'),...(s.roster||[]).map(v=>{
      const row=entry('span',v.name+' · '+professions[v.profile]+'　'+(v.status==='safe'?'已登车':'遇难'));
      row.classList.toggle('lost',v.status!=='safe');return row;
    }));
    $('logHistory').replaceChildren(...(s.reports||[]).slice().reverse().map(r=>{
      const item=document.createElement('li');
      item.classList.toggle('failed',!r.ok);
      item.append(entry('b',(r.ok?'✓ ':'× ')+(r.side?'支线 · ':'')+r.name),entry('span',r.result));
      return item;
    }));
  }
  function update(s,p){
    if(s.phase!==phase){
      phase=s.phase;
      if(phase==='playing'&&showing&&!queue.length){flash.hidden=true;showing=null}
    }
    latest=s;
    result(s,p);
    transmit(s,p);
    if(!$('journal').hidden)journal(s);
  }
  window.MissionUI={bind:handlers=>{submit=handlers},reset,update,pick,journal,place,modal};
})();
