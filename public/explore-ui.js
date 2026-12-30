// Routes are private waypoints. Only an explicit radio ping or a request at
// an extraction site crosses the network. The host owns its boarding clock.
;(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const set=(el,v)=>{if(el.textContent!==String(v))el.textContent=v};
  const all=(sel,fn)=>document.querySelectorAll(sel).forEach(fn);
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const meters=(a,b)=>Math.round(distance(a,b)/10)+' m';
  const bearing=(a,b)=>['→','↘','↓','↙','←','↖','↑','↗'][(Math.round(Math.atan2(b.y-a.y,b.x-a.x)*4/Math.PI)+8)%8];
  const duration=t=>String(Math.floor(Math.ceil(t)/60)).padStart(2,'0')+':'+String(Math.ceil(t)%60).padStart(2,'0');
  const risk=['','#a8cfab','#dfc67a','#ff994e','#eb6858'];
  const rank=['','低危','警戒','高危','极危'];
  const short=['','I','II','III','IV'];
  const zone=(s,v)=>s.port.zones.find(z=>v.x>=z.x&&v.x<z.x+z.w&&v.y>=z.y&&v.y<z.y+z.h)||s.port.zones[0];
  const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+({
    map:'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',
    exit:'M11 3H4v18h7M9 12h12m-6-6 6 6-6 6',
    boss:'M4 14V6l8-3 8 3v8l-4 2v4h-8v-4zM7 9l3 2M17 9l-3 2M12 16v4',
    cache:'M3 6h18v13H3zM3 11h18M10 10v4h4v-4M7 6v-2h10v2',
    squad:'M5 20v-4l4-2h6l4 2v4M9 10V5l3-1 3 1v5l-3 1zM3 7v4M21 7v4',
    clock:'M9 2h6M12 5v8l5 2M5 6 3 4M19 6l2-2M12 5a8 8 0 1 1-.01 0',
    cross:'M5 5l14 14M5 19 19 5'
  })[k]+'"/></svg>';
  let api,state,me,mark,panel,nav,inside;
  function bind(handlers){
    api=handlers;
    if(panel)return;
    panel=document.createElement('section');panel.id='portHud';panel.hidden=true;
    panel.innerHTML='<header><span id="portSector"><i></i><strong></strong><em></em></span><time id="portTime" title="港区封锁倒计时"></time>'+
      '<span id="portTeams" title="港区内的小队总数">'+icon('squad')+'<b></b></span></header>'+
      '<nav><button id="portMap" type="button">'+icon('map')+'<span>自由探索</span><kbd>M</kbd></button>'+
      '<button id="portExit" type="button">'+icon('exit')+'<span>撤离点</span><kbd>N</kbd></button></nav>'+
      '<button type="button" id="portBoard" title="导航至小队接应圈" hidden></button>'+
      '<p id="portAlert" hidden></p>';
    $('round').prepend(panel);
    $('portMap').onclick=()=>api.toggleMap();
    $('portExit').onclick=()=>inside?extract():next();
    $('portBoard').onclick=()=>{
      const e=state?.port.exits.find(v=>v.calling);
      if(e)choose(evacuation(e));
    };
    nav=document.createElement('aside');nav.id='portRoutes';nav.hidden=true;
    nav.innerHTML='<div class="routeHead"><b>撤离航线</b><span id="portCountdown"></span></div>'+
      [1,2,3,'boss','cache'].map((k,i)=>'<button type="button" data-route="'+k+'">'+icon(i<3?'exit':k)+
        '<b></b><span></span><small></small></button>').join('')+
      '<div id="portActions"><button type="button" id="portPing">小队标记</button><button type="button" id="portClear">清除导航</button></div>'+
      '<p id="portHelp"></p>';
    $('atlas').append(nav);
    const key=document.createElement('footer');key.id='portLegend';
    key.innerHTML='<span>物资仓</span><span>首领</span><span>撤离</span><span>敌队</span><em>地图开启时战斗继续</em>';
    $('atlas').append(key);
    all('#portRoutes [data-route]',b=>b.onclick=()=>{
      const target=pointFor(b.dataset.route);if(!target)return;
      choose(target);api.toggleMap();
    });
    $('portClear').onclick=()=>{choose(null);api.toggleMap()};
    $('portPing').onclick=()=>{
      const aim=goal(state);
      if(aim)api.tap({ping:true,px:aim.x,py:aim.y});
      api.toggleMap();
    };
    reset();
  }
  function reset(){
    state=me=mark=inside=null;
    if(!panel)return;
    panel.hidden=nav.hidden=$('portLegend').hidden=true;
    $('play').classList.remove('roaming','closing');
    $('chart').setAttribute('aria-label','在地图上标记');
    $('atlas').querySelector('h2').textContent='港区地图';
  }
  function low(e){return e.cooldown>0}
  function exitLabel(e){
    if(low(e))return (e.tracked?'被追踪 ':'整备 ')+Math.ceil(e.cooldown)+'s';
    if(e.contested)return e.crew?'争夺中':'有敌队';
    if(e.calling)return e.crew<e.need?'集合中':'接应 '+Math.ceil(e.eta)+'s';
    if(e.active)return '敌队呼叫';
    return '可撤离';
  }
  function exitColor(e){
    return low(e)?'#b3b8b2':e.contested||e.active&&!e.calling?'#ff7767':'#93edbb';
  }
  function roomName(b){return Terrain.rooms.find(r=>r.id===b.room)?.name||'物资仓'}
  function cache(b){
    return {...b,key:'box'+b.room,kind:'loot',label:roomName(b),r:62,tint:risk[b.risk]||'#ffe1a4'};
  }
  function evacuation(e){return {...e,key:''+e.id,kind:'exit',label:e.name,tint:exitColor(e)}}
  function boss(b){return {...b,key:'boss',label:b.name,kind:'boss',r:65,tint:'#ff8c67'}}
  function pointFor(k){
    if(!state)return;
    if(k==='cache'){
      const signal=state.port.signal;
      const boxes=state.loot.filter(v=>!v.opened);
      const box=boxes.find(v=>v.room===signal?.room)||boxes.sort((a,b)=>b.tier-a.tier||distance(a,me)-distance(b,me))[0];
      return box&&cache(box);
    }
    if(k==='boss')return boss(state.port.boss);
    const e=state.port.exits.find(e=>''+e.id===k);
    return e&&evacuation(e);
  }
  function goal(s){
    if(!s?.port||!mark)return null;
    const port=s.port;
    if(mark.kind==='exit'){
      const current=port.exits.find(e=>e.id===mark.id);
      return current?evacuation(current):null;
    }
    if(mark.kind==='boss'){
      const z=s.zombies.find(z=>z.lord);
      return z?{...mark,x:z.x,y:z.y}:boss(port.boss);
    }
    return mark;
  }
  function choose(v){
    mark=v;
    if(!mark)api.tip('导航已清除 · 自由探索',1400);
    else{
      const suffix=v.kind==='loot'?' · '+rank[v.risk]+(v.sealed?' · 强开封锁近撤点 24 秒':v.alarm?' · 警报箱':''):
        v.kind==='exit'?' · '+exitLabel(v):v.kind==='boss'?' · 可选挑战':'';
      api.tip('导航至 '+v.label+'　'+meters(me,v)+suffix,2100);
    }
    if(state)update(state,me);
  }
  function next(){
    if(!state||!me.hp)return;
    const choices=state.port.exits.slice().sort((a,b)=>distance(a,me)-distance(b,me));
    const i=choices.findIndex(e=>mark?.kind==='exit'&&mark.id===e.id);
    // Repeated presses cycle by site number, so approaching one cannot
    // reorder the list underneath the player's thumb.
    const e=i<0?choices.find(e=>!e.contested&&!low(e))||choices[0]:
      state.port.exits[(state.port.exits.indexOf(choices[i])+1)%state.port.exits.length];
    if(e)choose(evacuation(e));
  }
  function select(x,y){
    if(!state)return;
    const raw={x,y},points=[
      ...state.port.exits.map(evacuation),
      ...state.loot.filter(b=>!b.opened).map(cache),
      boss(state.port.boss)];
    const close=points.sort((a,b)=>distance(raw,a)-distance(raw,b))[0];
    const tol=Math.max(98,Math.min(190,16*state.w/Math.max(1,$('chart').clientWidth)));
    if(close&&distance(raw,close)<Math.max(tol,close.kind==='exit'?close.r:0)){
      choose(mark?.key===close.key?null:close);
    }else{
      Terrain.fit(raw,20);
      choose(mark&&distance(mark,raw)<tol?null:{...raw,key:'custom',kind:'waypoint',r:30,label:'自定坐标',tint:'#f7da8b'});
    }
  }
  function extract(){
    if(!state||!me.hp)return;
    if(!inside)return next();
    if(inside.calling||inside.contested||low(inside))return api.tip(exitLabel(inside),1400);
    api.tap({raid:{action:'extract',id:String(inside.id)}});
  }
  function routeList(s,p){
    const {port}=s;
    const aim=goal(s);
    set($('portCountdown'),duration(port.left));
    all('#portRoutes [data-route]',b=>{
      const key=b.dataset.route,q=pointFor(key);
      b.disabled=!q||key==='boss'&&q.status==='dead';
      const title=b.querySelector('b'),sub=b.querySelector('small'),delta=b.querySelector('span');
      b.setAttribute('aria-pressed',String(!!q&&q.key===aim?.key));
      set(delta,q?meters(p,q):'');
      if(!q){set(title,'已搜空');set(sub,'等待补给信号');return}
      b.style.setProperty('--point',q.tint);
      set(title,q.label);
      set(sub,key==='boss'?q.status==='dead'?'首领已被击杀':q.status==='active'?'交战中 · 可选择加入':'可选首领 · 靠近唤醒':
        key==='cache'?(port.signal?'限时补给 '+Math.ceil(port.signal.left)+'s':(q.sealed?'封存军械箱':q.tier===3?'军用物资':'物资仓')+' · '+rank[q.risk]):
        exitLabel(q)+'　'+q.crew+'/'+q.need+' 在圈');
    });
    $('portPing').disabled=!aim||!p.hp||!!p.pingCd;
    $('portClear').disabled=!mark;
    set($('portHelp'),aim?.sealed?'强开需坚守 6 秒，最近撤离点暂停 24 秒。队友站断电圈可静默开箱。':
      aim?'当前导航 · '+aim.label+'　'+meters(p,aim)+'。可向队友发送集合点。':'点击地图选路。入圈呼叫接应，全体生还者入圈确认后守住 8 秒。离圈重置倒数。');
  }
  function update(s,p){
    if(!panel)return;
    if(!s?.port||s.phase!=='playing'){if(state)reset();return}
    if(!state){
      $('play').classList.add('roaming');
      panel.hidden=nav.hidden=$('portLegend').hidden=false;
      $('atlas').querySelector('h2').textContent='战术地图';
      $('chart').setAttribute('aria-label','在港区地图上选择导航目标');
    }
    state=s;me=p;
    const a=s.port,z=zone(s,p);
    inside=a.exits.find(e=>distance(e,p)<=e.r&&Terrain.clear(e,p));
    const called=a.exits.find(e=>e.calling);
    const tracked=a.exits.find(e=>e.tracked);
    if(mark?.kind==='loot'&&s.loot.find(v=>v.room===mark.room)?.opened||mark?.kind==='boss'&&a.boss.status==='dead')mark=null;
    const point=goal(s);
    const close=s.rivals?.filter(r=>r.hp>0).length||0;
    $('play').classList.toggle('closing',a.left<=60);
    $('portSector').style.setProperty('--risk',risk[z.risk]);
    set($('portSector').querySelector('strong'),z.name);
    set($('portSector').querySelector('em'),rank[z.risk]);
    set($('portTime'),duration(a.left));
    set($('portTeams').querySelector('b'),a.squads+' 队');
    const btn=$('portExit');
    btn.classList.toggle('canLeave',!!inside);
    btn.classList.toggle('blocked',!!inside&&(inside.contested||low(inside)));
    btn.style.setProperty('--boarding',Math.floor((inside?.progress||0)*100)+'%');
    btn.disabled=!p.hp;
    set(btn.querySelector('kbd'),inside?'T':'N');
    set(btn.querySelector('span'),inside?(inside.calling||inside.contested||low(inside)?exitLabel(inside):'呼叫撤离'):
      point?.kind==='exit'?'切换撤离点':'找撤离点');
    set($('portMap').querySelector('span'),point?point.label+' '+meters(p,point):'自由探索');
    const board=$('portBoard');
    board.hidden=!called;
    if(called){
      const away=called.id!==inside?.id;
      const missing=called.crew<called.need;
      const waiting=s.players?.some(v=>v.connected&&v.raid?.status==='live'&&v.hp<=0)?'先救人':'待集合';
      const stage=called.contested?'争夺中':missing?waiting:'撤离';
      board.dataset.warning=String(away||called.contested);
      set(board,called.name+' '+called.crew+'/'+called.need+' · '+stage+' '+called.eta+'s'+
        (away?' '+bearing(p,called)+' '+meters(p,called):''));
    }
    let alert='';
    const alertEl=$('portAlert');
    alertEl.dataset.level='normal';
    if(inside?.contested||close){
      alertEl.dataset.level='contact';
      alert=inside?.contested?'撤离受阻 · 清除圈内敌队':'敌队接触　× '+close;
    }else if(tracked&&!called){
      alertEl.dataset.level='contact';
      alert=tracked.name+' · 被追踪 '+tracked.cooldown+'s，可换撤离点';
    }else if(!called&&inside&&!low(inside)){
      alert='全员入圈后守住 8 秒 · '+inside.crew+'/'+inside.need+' 在圈';
    }else if(s.station?.lord&&s.zombies.some(r=>r.lord&&distance(r,p)<620)){
      alert=s.station.tip||'首领已苏醒';
    }else if(a.left<=60){
      alertEl.dataset.level='contact';alert='封锁将至 · 尽快撤离';
    }else if(a.signal){
      alert=a.signal.name+' · 限时补给　'+Math.ceil(a.signal.left)+'s';
    }
    alertEl.hidden=!alert;
    set(alertEl,alert);
    if(!$('atlas').hidden)routeList(s,p);
  }
  window.Explore={bind,reset,update,select,next,extract,goal,zone,rank,risk,short,exitColor,exitLabel};
})();
