(function(){
'use strict';
const $=id=>document.getElementById(id);
const many=(query,doIt)=>document.querySelectorAll(query).forEach(doIt);
const set=(el,text)=>{if(el.textContent!==String(text))el.textContent=text};
const cloud=window.Outpost;
const deployment={mission:14,mapWidth:Terrain.W};
const offline=location.protocol==='file:'||window.PRACTICE===true||cloud.static&&!cloud.online;
const identity=cloud.online?'outbreak-web-'+cloud.room+'-':'outbreak-';
const localKey=key=>(key==='career-key'||key==='seat'?identity:'outbreak-')+key;
const touch=navigator.maxTouchPoints>0||matchMedia('(pointer:coarse)').matches;
const save=(key,val,session=false)=>{try{(session?sessionStorage:localStorage).setItem(localKey(key),val)}catch{}};
const read=(key,session=false)=>{try{return (session?sessionStorage:localStorage).getItem(localKey(key))}catch{return null}};
if(touch)document.documentElement.classList.add('touch');
$('nickname').value=read('name')||'幸存者'+Math.floor(Math.random()*900+100);
$('nickname').maxLength=10;
let me=null,state=null,modal=null,roundEnded=false,practice=null,token='',network=false,ws=null;
let toastTimer,tipTimer,lastEvent=0,busy=false,recovering=false;
let reconnectTimer,graceMs=12000;
let incompatible=false;
let lobby={count:0,max:4,phase:'lobby',players:[],difficulty:'normal'};
let staged=false,role=read('role'),difficulty='normal',regroup=false;
const inviteCode=new URLSearchParams(location.search).get('team');
let selecting=!offline&&/^\d{4}$/.test(inviteCode)?inviteCode:'';
let campaign=read('mode');
let district=Number(read('raid-zone'));
if(!Number.isInteger(district)||district<1||district>4)district=1;
let profile=Career.fresh(),profileLoaded=offline,sortie=0;
function loadProfile(value){
  profile=Career.normalize(value);
  if(!Campaign.allowed(profile,sortie))sortie=0;
  updateLobby();
}
const single=offline&&createSoloStore({
  read:()=>read('career-solo'),write:v=>save('career-solo',v),locks:navigator.locks,
  conflict(value,changed){
    if(changed&&!me)loadProfile(value);
    const text=changed?'已同步其他页面的新进度，请确认配置后重试':'另一个页面正在使用存档，请先在该页返回大厅';
    if(modal==='raidPanel')RaidUI.message(text,false);
    else if(modal==='archives')archives.error(text);
    else toast(text,4400);
  }
});
if(offline){
  profile=Career.normalize(single.parse());
  addEventListener('storage',e=>{
    if(!me&&(e.key===null||e.key===localKey('career-solo'))&&single.sync())loadProfile(single.parse());
  });
}
function localReward(p,award){
  if(!single.commit(p)){
    if(award?.raid==='deploy'){
      setTimeout(()=>toast('本机未能保存出战记录，已保留仓库物品，本次轻装出发',4200),100);
      return false;
    }
    toast('浏览器未能保存成长档案，当前进度仅本次有效',4200);
    return false;
  }
  else if(award?.chapters)toast('本章 +'+award.xp+' XP · 入库 '+award.credits+' 券',2800);
}
if(!Object.hasOwn(Game.MODES,campaign))campaign='raid';
if(!Object.hasOwn(Game.ROLES,role))role='assault';
$('home').classList.toggle('solo',offline);
let motion=read('motion')===null?!matchMedia('(prefers-reduced-motion:reduce)').matches:read('motion')==='1';
function applyMotion(){
  Art.motion(motion);
  $('embers').hidden=!motion;
  set($('motion').querySelector('span'),motion?'动态效果开':'动态效果关');
}
applyMotion();
$('motion').onclick=()=>{motion=!motion;save('motion',motion?'1':'0');applyMotion()};
const input={mx:0,my:0,ax:0,ay:0,fire:false,assist:true,zone:'body'};
let zoneChoice='body';
input.wideAim=read('wide-aim')==='1';
$('wideAim').checked=input.wideAim;
$('wideAim').onchange=()=>{
  input.wideAim=$('wideAim').checked;save('wide-aim',input.wideAim?'1':'0');
};
let layout=['classic','right','left'].includes(read('thumb'))?read('thumb'):'classic';
function applyLayout(){
  $('play').dataset.thumb=layout;
  set($('thumbLayout'),'触屏 · '+({classic:'经典',right:'右手轮盘',left:'左手轮盘'})[layout]);
}
applyLayout();
$('thumbLayout').onclick=()=>{
  clearControls();
  layout=({classic:'right',right:'left',left:'classic'})[layout];applyLayout();save('thumb',layout);
  if(layout!=='classic')toast('轻点轮换部位，按住圆钮向内滑选头、胸、腿',3000);
};
let muted=read('mute')==='1';
const audio=window.OutbreakAudio;
let radio=read('radio')!=='0';
function updateRadio(){
  audio.radio?.(radio);
  set($('radio'),radio?'战术语音开':'战术语音关')
}
updateRadio();
$('radio').onclick=()=>{radio=!radio;save('radio',radio?'1':'0');updateRadio()};
let finaleTimer;
function endFlyby(){
  clearTimeout(finaleTimer);
  $('evacuation').hidden=true;
  $('play').classList.remove('flyby');
}
function scores(){
  endFlyby();
  if(!roundEnded||!state)return;
  dialog('results',state.phase==='won'?(state.camp?'守过五夜':'突围成功'):state.failure==='timeout'?'港区已封锁':state.failure==='noBase'?'未能建立据点':state.failure==='breach'?(state.camp?'据点沦陷':'防线被突破'):'小队失联');
  const player=state.players.find(p=>p.id===me);
  Hud.results(state,me);CareerUI.results(player);Dock.results(state,player);MissionUI.place();
  fx(state.phase==='won'&&(!player?.raid||player.raid.status==='safe')?'ready':'alert');
}
$('evacuation').onclick=scores;
audio.mute(muted);
const unlock=()=>audio.unlock();
const fx=(type,quiet=false)=>audio.play(type,quiet);
function soundUI(){
  many('.sound',b=>{
    b.querySelector('use').setAttribute('href',muted?'#i-mute':'#i-sound');
    b.setAttribute('aria-label',muted?'打开音效':'关闭音效');
    if(b.querySelector('span'))set(b.querySelector('span'),muted?'音效关':'音效开');
  })
}
soundUI();
many('.sound',b=>b.onclick=()=>{muted=!muted;audio.mute(muted);save('mute',muted?'1':'0');unlock();fx('click');soundUI()});
function toast(text,ms=2400){
  clearTimeout(toastTimer);set($('toast'),text);$('toast').hidden=false;
  toastTimer=setTimeout(()=>$('toast').hidden=true,ms);
}
let rosterOffer=false;
function dialog(id,title){
  if(rosterOffer&&id!=='teams'){
    rosterOffer=false;busy=false;
    if(!me)send({type:'cancelOffer'});
    $('teams').querySelector('p').textContent='选择要加入的小队，或在首页另建小队。';
    updateLobby();
  }
  BuildUI.close();RaidUI.close();
  $('pack').hidden=true;Hud.expand(false);clearControls();
  modal=id;
  MissionUI.modal(id);
  if(offline&&modal)audio.stop(!!state&&modal!=='results');
  for(const v of ['share','guide','settings','results','teams','archives','journal','careerPanel','raidPanel','zonesPanel','onlinePanel'])$(v).hidden=v!==id;
  $('scrim').hidden=!id;$('close').hidden=id==='results';
  if(id){set($('dtitle'),title);document.querySelector('.panel').scrollTop=0}
}
function dismiss(){if(modal!=='results')dialog(null)}
$('scrim').onclick=e=>{if(e.target===$('scrim'))dismiss()};
$('close').onclick=dismiss;
many('.dismiss',b=>b.onclick=dismiss);
$('help').onclick=()=>dialog('guide','玩法说明');
$('controls').onclick=$('help').onclick;
$('openLog').onclick=()=>{
  if(!active()||state?.phase!=='playing')return;
  MissionUI.journal(state);
  dialog('journal',offline?'行动日志 · 已暂停':'行动日志 · 战斗继续');
};
const presets={auto:'自动',fast:'流畅',fine:'精细'};
let quality=read('quality');
if(!Object.hasOwn(presets,quality))quality='auto';
Art.quality(quality);
function cameraRange(close){
  $('cameraRange').setAttribute('aria-pressed',String(close));
  set($('cameraRange'),close?'镜头 · 近景':'镜头 · 标准');
  Art.combatZoom(close?1.62:1);
}
function chooseRange(close){
  cameraRange(close);
  save('closeView',close?'1':'0');
}
cameraRange(read('closeView')==='1');
$('cameraRange').onclick=()=>chooseRange($('cameraRange').getAttribute('aria-pressed')!=='true');
function graphicsLabel(){
  const gl=document.documentElement.classList.contains('webgl');
  $('quality').disabled=!gl;
  set($('quality'),gl?'画质 · '+presets[quality]:'画面 · 2D');
}
$('quality').onclick=()=>{
  quality=({auto:'fast',fast:'fine',fine:'auto'})[quality];
  Art.quality(quality);save('quality',quality);graphicsLabel()
};
function screenLabel(){
  $('screenMode').hidden=!document.fullscreenEnabled;
  set($('screenMode'),document.fullscreenElement?'退出全屏':'全屏游戏')
}
document.addEventListener('fullscreenchange',screenLabel);
$('screenMode').onclick=async()=>{
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  }catch{toast('当前浏览器无法切换全屏')}
};
$('menu').onclick=()=>{
  $('saveMenu').hidden=!state?.camp?.endless;
  Hud.gear(state,me);graphicsLabel();screenLabel();dialog('settings','游戏菜单')
};
const archives=createArchives({
  offline,show:title=>dialog('archives',title),toast,
  requestRecent(){
    if(['127.0.0.1','localhost'].includes(location.hostname))send({type:'recent'});
  },
  load({game,code,dawn}){
    if(busy||me)return;
    unlock();fx('click');
    if(offline){
      return single.run(()=>{
        practice=game;campaign='endless';difficulty=game.difficulty;
        Career.bind(game,game.players[0].id,profile,localReward);
        selectRole(game.players[0].role);
        enter(game.players[0].id,game.phase);
        receive(game.snapshot());
      },true);
    }
    if(!network){archives.error('请等待连接主机');return}
    busy=true;selecting='';updateLobby();
    const name=$('nickname').value.trim();
    if(name)save('name',name);
    send({type:'load',...deployment,archive:code,dawn,name,role});
  },
  saveNow(close){
    if(offline){
      if(archives.soloSave(practice,true)&&close){home();toast('进度已保存 · 从首页继续存档')}
    }else if(!network)archives.error('连接中断，重连后再保存');
    else send({type:'save',close});
  }
});
$('saveMenu').onclick=()=>archives.gamePanel(offline||lobby.leader===me,!!state?.camp?.core);
function share(){
  const code=me?lobby.code:'';
  dialog('share',code?'邀请加入 · '+code:'邀请队友');
  set($('shareHome'),me?'离队并返回首页':'返回首页');
  const qr=$('qr'),addresses=$('addresses'),info=$('inviteInfo');
  qr.replaceChildren();addresses.replaceChildren();
  if(cloud.online)return cloud.invite(code);
  set(info,'正在获取本机地址…');
  fetch('/lan.json',{cache:'no-store'}).then(r=>r.json()).then(({urls})=>{
    if(!urls.length)throw Error();
    const list=[...new Set(urls)];
    if(list.includes(location.origin)){list.splice(list.indexOf(location.origin),1);list.unshift(location.origin)}
    set(info,'手机连接相同 Wi-Fi，扫码打开首页。'+(code?'已为队友选中 '+code+' 队，仍可自行换队。':'本机仅展示二维码，无需参战。')+(list.length>1?' 请选择同网段地址。':''));
    const suffix=code?'/?team='+code:'';
    function select(url,btn){
      const img=new Image();img.alt='扫码打开 '+url;img.src='/qr.svg?url='+encodeURIComponent(url)+(code?'&team='+code:'');
      qr.replaceChildren(img);
      many('#addresses button',b=>b.classList.toggle('selected',b===btn));
    }
    list.forEach((url,i)=>{
      const b=document.createElement('button');b.textContent=url;
      if(suffix){
        const team=document.createElement('span');team.textContent=suffix;
        b.append(document.createElement('wbr'),team);
      }
      addresses.appendChild(b);
      b.onclick=()=>select(url,b);if(!i)select(url,b)
    })
  }).catch(()=>set(info,'未找到局域网地址。请让开房电脑连上 Wi-Fi，再重启游戏服务。'));
}
many('.invite',b=>b.onclick=share);
function send(msg){
  if(ws&&ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(msg))
}
RaidUI.bind({
  trade(cmd){
    if(!network||!profileLoaded)return RaidUI.message('请等待主机连接',false);
    if(!offline)return send({type:'career',...deployment,action:'trade',cmd});
    single.run(()=>{
      const next=Career.normalize(profile);
      const result=Raid.trade(next,cmd);
      if(result.ok){
        if(localReward(next)===false)return RaidUI.message('浏览器无法保存，交易已撤销',false);
        Object.assign(profile,next);updateLobby();
      }
      RaidUI.message(result.message,result.ok);
    });
  },tap,toast,read,save,role:()=>role,sound:type=>soundFrame(()=>fx(type)),clearControls:()=>clearControls(true),oldPack:togglePack
});
many('[data-arm]',b=>b.onclick=()=>{
  if(!network||!profileLoaded||busy)return toast('等待主机载入仓库');
  unlock();fx('click');dialog('raidPanel','战备仓库');RaidUI.show(b.dataset.arm);
});
Dock.bind({
  choose(id){
    district=id;save('raid-zone',id);
    if(staged)send({type:'sortie',id});
    dismiss();updateLobby();fx('ready');
  },
  zones(){unlock();fx('click');dialog('zonesPanel','港区情报')},
  routes:()=>arsenal('route'),tip
});
CareerUI.bind({
  tap,offline,
  spend(action,item){
    unlock();fx('click');
    if(!offline)return send({type:'career',...deployment,action,item});
    single.run(()=>{
      const next=Career.normalize(profile);
      if(Career[action](next,item)&&localReward(next)!==false){
        profile=next;updateLobby();fx('ready');
      }
    });
  },
  select(id){
    campaign='survival';save('mode',campaign);sortie=id;
    if(staged){
      if(lobby.mode!==campaign)send({type:'mode',mode:campaign});
      send({type:'sortie',id});
    }
    dismiss();updateLobby();fx('ready');
    toast('绝境搜救 · '+Campaign.stages[id].name);
  }
});
function arsenal(tab){
  if(!network||!profileLoaded)return toast('等待主机读取成长档案');
  unlock();fx('click');
  dialog('careerPanel','战员成长');
  CareerUI.show(tab,true);
}
$('careerHome').onclick=()=>arsenal('gear');
$('sortieHome').onclick=()=>arsenal('route');
function selectRole(key){
  role=key;save('role',role);
  const spec=Game.ROLES[role];
  Hud.icon($('roleIcon'),role);
  const second=Abilities.tactics[role];
  Hud.icon($('tacticIcon'),second.icon);
  set($('tacticTitle'),second.name+' · '+second.cd+'s');
  set($('tacticAbility'),second.desc);
  set($('weapon'),spec.weapon);set($('skillTitle'),spec.skill+' · '+spec.cd+'s');
  set($('ability'),spec.desc);
  for(const b of $('roles').children)b.setAttribute('aria-pressed',b.dataset.role===role);
}
Object.entries(Game.ROLES).forEach(([key,spec],i)=>{
  const button=document.createElement('button'),label=document.createElement('span');
  button.type='button';button.dataset.role=key;
  set(label,spec.name);
  button.append(Dock.portrait(key),label,document.createElement('small'));
  button.lastChild.hidden=true;
  button.onclick=()=>{
    unlock();fx('click');
    if(staged&&role!==key)send({type:'role',role:key});
    else {selectRole(key);updateLobby()}
  };
  $('roles').append(button);
});
selectRole(role);
many('[data-mode]',b=>b.onclick=()=>{
  if(b.disabled)return;
  unlock();fx('click');
  campaign=b.dataset.mode;save('mode',campaign);
  if(staged){
    send({type:'mode',mode:campaign});
    if(campaign==='raid')send({type:'sortie',id:district});
  }
  else updateLobby()
});
many('[data-level]',b=>b.onclick=()=>{
  unlock();fx('click');
  if(offline){difficulty=b.dataset.level;updateLobby()}
  else send({type:'difficulty',difficulty:b.dataset.level})
});
function seatRow(p,vacancy){
  const node=document.createElement(vacancy?'button':'div');
  node.className='seat';
  if(vacancy){
    node.type='button';node.classList.add('unclaimed');
    node.append(Dock.portrait(vacancy.role));
    const name=document.createElement('b'),claim=document.createElement('em');
    set(name,vacancy.name+' · '+Game.ROLES[vacancy.role].name+(vacancy.down?'（倒地）':''));
    const captain=me===lobby.leader;
    set(claim,captain?'换席':'保留中');
    node.disabled=!captain;
    node.append(name,claim);
    node.onclick=()=>{
      if(claim.textContent!=='确认换席')return set(claim,'确认换席');
      send({type:'claim',id:vacancy.id});
    };
    return node;
  }
  if(!p){node.classList.add('vacant');set(node,'等待队友');return node}
  const info=document.createElement('div'),name=document.createElement('b');
  const spec=document.createElement('small'),status=document.createElement('em');
  node.style.color=Art.colors[p.slot];
  set(name,p.name+(p.id===me?' (你)':''));
  set(spec,Game.ROLES[p.role].name+' · '+Game.ROLES[p.role].skill);
  const leader=p.id===lobby.leader;
  set(status,!p.connected?'掉线 '+(p.grace??0)+'s':leader?'队长':p.ready?'已准备':'未准备');
  status.classList.toggle('waiting',!p.connected||(!leader&&!p.ready));
  info.append(name,spec);node.append(Dock.portrait(p.role),info,status);
  if(!p.connected&&lobby.leader===me){
    const kick=document.createElement('button');
    kick.type='button';kick.className='dismissSeat';set(kick,'移出');
    kick.onclick=()=>send({type:'dismiss',id:p.id});
    node.append(kick);
  }
  return node;
}
function showRoster(msg){
  rosterOffer=true;
  dialog('teams',msg.captain?'选择存档席位':'申请归队');
  set($('teams').querySelector('p'),msg.captain?'未匹配到原角色，请确认要恢复的席位。':'原队员席位已保留。选择席位后等待队长确认，个人档案保持独立。');
  $('teamList').replaceChildren(...msg.slots.map(slot=>{
    const button=document.createElement('button'),name=document.createElement('b'),action=document.createElement('span');
    button.type='button';
    set(name,slot.name+' · '+Game.ROLES[slot.role].name+(slot.down?'（倒地）':''));
    set(action,slot.fresh?(msg.captain?'使用空位':'申请空位'):msg.captain?'恢复此角色':'申请替补');
    button.append(name,action);
    button.onclick=()=>{
      for(const b of $('teamList').children)b.disabled=true;
      send({type:'substitute',id:slot.id});
    };
    return button;
  }));
}
function reviewSeat({request,name,slot}){
  // A late substitute can request a seat mid-fight. Keep movement live.
  if(!me||$('reviewSeat'))return send({type:'review',request,allow:false});
  const pane=document.createElement('aside'),description=document.createElement('span');
  pane.id='reviewSeat';pane.dataset.request=request;
  set(description,slot.fresh?name+' 申请使用空位 · '+Game.ROLES[slot.role].name:
    name+' 申请接替 '+slot.name+' · '+Game.ROLES[slot.role].name+(slot.down?'（倒地）':''));
  pane.append(description);
  const timer=setTimeout(()=>pane.remove(),45000);
  for(const allow of [false,true]){
    const action=document.createElement('button');
    action.type='button';set(action,allow?(slot.fresh?'允许加入':'允许替补'):'拒绝申请');
    action.onclick=()=>{clearTimeout(timer);pane.remove();send({type:'review',request,allow})};
    pane.append(action);
  }
  document.body.append(pane);
}
function portTime(t){
  if(!Number.isFinite(t.remaining))return '';
  const n=t.remaining;
  return ' · '+Math.floor(n/60)+':'+String(n%60).padStart(2,'0')+(t.closed?' 停止增援':' 后封锁');
}
function listTeams(){
  const buttons=(lobby.teams||[]).map(team=>{
    const button=document.createElement('button');
    const name=document.createElement('b'),status=document.createElement('span');
    set(name,team.code+' · '+(team.captain||'等待重连'));
    const phase=team.phase==='lobby'?'集结中':['won','lost'].includes(team.phase)?'结算中':team.free?'自由探索':'第 '+team.wave+(['siege','endless'].includes(team.mode)?' 天':' 章');
    set(status,(Game.MODES[team.mode]?.name||'')+(team.free&&team.remaining!=null?portTime(team):' · '+phase)+'　'+team.count+'/4');
    button.append(name,status);
    button.setAttribute('aria-pressed',team.code===lobby.code);
    button.onclick=()=>{
      if(!network||busy||selecting)return;
      selecting=team.code;
      dismiss();updateLobby();
      send({type:'select',code:selecting});
    };
    return button
  });
  $('teamList').replaceChildren(...buttons);
  if(!buttons.length)set($('teamList'),'当前还没有小队')
}
$('net').onclick=()=>{if(!offline&&!me){listTeams();dialog('teams','局域网小队')}};
function updateLobby(){
  const classic=lobby.classic;
  $('net').classList.toggle('off',!network);
  if(modal==='teams'&&!rosterOffer)listTeams();
  $('net').disabled=offline||staged||!network||busy||!!selecting||!!classic;
  $('archivesHome').disabled=!network||staged||busy;
  set($('status'),offline?'单人行动':incompatible?'版本不符':!network?'正在连接…':classic?'旧版主机':selecting?'切换小队…':lobby.code?'小队 '+lobby.code:cloud.online?'港区在线':'局域网在线');
  set($('count'),offline||!network?'':lobby.count+'/'+lobby.max+(staged||classic?'':' ▾'));
  set($('teamHeading'),lobby.code?'小队 '+lobby.code:'小队集结');
  const full=lobby.count>=lobby.max,playing=['playing','break'].includes(lobby.phase);
  const ended=['won','lost'].includes(lobby.phase);
  const leader=lobby.leader===me, squad=lobby.players;
  const selected=staged?lobby.mode:campaign;
  const loadable=network&&profileLoaded&&!busy;
  RaidUI.lobby(profile,{ready:loadable&&(!me||staged&&!lobby.restoring)});
  Dock.lobby(profile,selected,staged?lobby.sortie:selected==='raid'?district:sortie,
    {staged,role:staged?squad.find(q=>q.id===me)?.role||role:role,canSelect:!staged||leader&&!lobby.restoring,ready:loadable,offline});
  CareerUI.lobby(profile,{id:staged&&selected==='survival'?lobby.sortie||0:sortie,survival:selected==='survival',
    lead:!staged||leader,restoring:staged&&lobby.restoring,ready:network&&profileLoaded&&!busy});
  many('[data-mode]',button=>{
    button.setAttribute('aria-pressed',button.dataset.mode===selected);
    button.disabled=staged&&(lobby.restoring||!leader||!network)
  });
  $('home').classList.toggle('staging',staged);
  $('assembly').hidden=!staged;
  $('difficulty').hidden=!staged&&!offline;
  many('[data-level]',b=>{
    b.setAttribute('aria-pressed',b.dataset.level===(offline?difficulty:lobby.difficulty));
    b.disabled=!offline&&(lobby.restoring||!leader||!network)
  });
  for(const b of $('roles').children){
    const count=squad.filter(q=>q.id!==me&&q.role===b.dataset.role).length;
    b.lastChild.hidden=!count;set(b.lastChild,'×'+count);
    b.disabled=staged&&(lobby.restoring||!network);
  }
  if(staged){
    const self=squad.find(q=>q.id===me);
    if(!self)return;
    selectRole(self.role);
    set($('tagline'),Game.MODES[lobby.mode]?.name+' · '+(lobby.difficulty==='nightmare'?'噩梦':'标准')+' · 小队集结');
    set($('capacity'),squad.length+' / 4');
    $('seats').replaceChildren(...Array.from({length:4},(_,i)=>seatRow(squad.find(p=>p.slot===i),lobby.unclaimed?.find(p=>p.slot===i))));
    const waiting=lobby.waiting??(selected==='raid'&&squad.some(q=>!q.connected));
    const pending=waiting||squad.some(q=>q.connected&&q.id!==me&&!q.ready);
    $('launch').disabled=!network||(leader&&pending);
    set($('launch'),leader?waiting?'等待重连':pending?'等待队友准备':lobby.restoring?'继续守城':'带队出发':self.ready?'取消准备':'准备就绪');
    if(waiting){
      set($('readyNote'),leader?'队员掉线，等候重连或移出掉线席位后出发。':'等待掉线队员归队。');
      return;
    }
    if(lobby.restoring){
      set($('readyNote'),'第 '+lobby.wave+' 天 · 计时暂停'+(lobby.unclaimed?.length?' · 缺席席位已保留，可申请替补':' · 保留原装备'));
      return;
    }
    if(selected==='raid'&&network&&leader&&!pending){
      set($('readyNote'),'同难度多队同场，全队入圈后守住 8 秒撤离');return;
    }
    set($('readyNote'),!network?'连接中断，正在重连…':leader?
      (squad.length===1?'邀请队友扫码加入，也可以独自出发。':pending?'队员准备后即可出发，切换模式或难度需重新准备。':'全员就绪，出发！'):
      self.ready?'等待队长出发，切换职业需重新准备。':'选好职业，点击准备。');
    return;
  }
  $('quick').hidden=offline||!!(classic&&lobby.count);
  set($('quick'),lobby.count?'另建小队':'快速开局');
  $('quick').disabled=!network||busy||!!selecting||selected==='raid'&&!profileLoaded;
  $('join').disabled=$('quick').disabled||full||ended||!!lobby.closed||lobby.mode==='raid'&&!profileLoaded;
  const join=busy?'正在进入':lobby.closed?'停止增援':full?'小队已满':ended?'小队结算中':offline?'进入战场':playing?(lobby.mode==='raid'?'带装加入':'加入战斗'):lobby.count?'加入小队':'组建小队';
  set($('join').querySelector('span'),join);
  $('join').querySelector('use').setAttribute('href',playing||offline?'#i-arrow':'#i-team');
  const mode=lobby.difficulty==='nightmare'?'噩梦':'标准';
  const teamMode=Game.MODES[lobby.mode]?.name||'';
  set($('tagline'),incompatible?'请房主更新主机，全员刷新网页':classic?'重启主机服务可启用新版玩法':lobby.count&&!ended?
      teamMode+' · '+mode+(playing?lobby.free?portTime(lobby)||' · 自由探索':' · 第 '+lobby.wave+(['endless','siege'].includes(lobby.mode)?' 天':' 章'):lobby.restoring?' · 续玩集结':' · 集结中'):'第七港区　／　隔离封锁线');
}
function enter(id,phase){
  clearInterval(reconnectTimer);
  const newRun=!me||staged;me=id;busy=false;recovering=false;
  $('toast').hidden=true;
  staged=phase==='lobby';
  $('home').hidden=!staged;$('play').hidden=staged;
  if(staged){
    MissionUI.reset();endFlyby();state=null;roundEnded=false;audio.stop();dialog(null);
    updateLobby();
  }else if(newRun)beginRound();
}
function tip(text,duration=3000){
  clearTimeout(tipTimer);set($('tip'),text);$('tip').hidden=false;
  tipTimer=setTimeout(()=>$('tip').hidden=true,duration);
}
function beginRound(){
  MissionUI.reset();RaidUI.reset();Dock.reset();Explore.reset();
  set($('zoneWheel').firstElementChild,'胸');
  zoneChoice=input.zone='body';delete input.zoneTarget;
  Hud.zone(zoneChoice);
  soundFailed=false;
  endFlyby();
  roundEnded=false;lastEvent=0;
  dialog(null);Art.reset();
  tip(touch?(layout==='classic'?'点左上角切换头、胸、腿 · 按住右侧开火':'滑动部位轮盘 · 按住'+(layout==='left'?'左':'右')+'侧开火'):'WASD 移动 · 按住空格或左键开火 · 1 / 2 / 3 瞄头、胸、腿',3900);
}
function home(){
  clearInterval(reconnectTimer);
  $('reviewSeat')?.remove();
  if(offline){
    single.end();
    if(single.sync())profile=Career.normalize(single.parse());
  }
  MissionUI.reset();RaidUI.reset();Dock.reset();Explore.reset();
  endFlyby();
  archives.clear();
  audio.stop();selecting='';
  me=null;state=null;busy=false;token='';save('seat','',true);recovering=staged=false;
  practice=null;roundEnded=false;dialog(null);
  $('home').hidden=false;$('play').hidden=true;$('toast').hidden=true;
  updateLobby();
}
let leaveWarning=0;
function leave(){
  if(state?.mode==='raid'&&!roundEnded&&state.players.find(p=>p.id===me)?.raid?.bag.length&&performance.now()>=leaveWarning){
    leaveWarning=performance.now()+5000;
    toast('退出将掉落随身物品。5 秒内再点一次确认离队',5000);
    return;
  }
  if(offline&&practice?.mode==='endless'&&Checkpoint.live(practice)&&!archives.soloSave(practice,true)&&performance.now()>=leaveWarning){
    leaveWarning=performance.now()+5000;
    toast('存档失败 · 5 秒内再次点退出将放弃未保存的进度',5000);
    return;
  }
  leaveWarning=0;
  if(!offline&&me)send({type:'leave'});
  if(!offline&&location.search){const u=new URL(location.href);u.searchParams.delete('team');history.replaceState(null,'',u)}
  home()
}
many('.leave',b=>b.onclick=leave);
$('retry').onclick=()=>{
  unlock();fx('click');
  if(state?.mode==='raid'){
    if(offline||!regroup){leave();return}
    send({type:'regroup'});return;
  }
  if(offline){if(practice.mode==='endless')archives.startSolo();practice.start();receive(practice.snapshot())}
  else if(network)send({type:regroup?'regroup':'replay'});
  else toast('正在重连，连上后请重试');
};
$('launch').onclick=()=>{
  unlock();fx('click');
  if(me===lobby.leader)send({type:'launch'});
  else send({type:'ready',ready:!lobby.players.find(q=>q.id===me)?.ready});
};
// Audio devices and browser decoders may fail mid-round. Losing a cue
// should never prevent rendering the next snapshot or enabling a control.
let soundFailed=false;
function soundFrame(fn){
  if(soundFailed)return;
  try{fn()}catch(e){
    soundFailed=true;
    console.warn('战斗声音已暂停',e);
  }
}
function receive(s){
  const p=s.players.find(q=>q.id===me);
  if(!p)return;
  const end=s.phase==='won'||s.phase==='lost';
  if(!end&&roundEnded)beginRound();
  if(!state&&s.mode==='raid'&&p.role==='guard'&&p.raid?.gun){
    const buck=p.weapon==='guard';
    tip((buck?'霰弹枪近射击飞':'切到重装霰弹枪可近射击飞')+' · '+(touch?'背包里点切枪':'X 切枪'),4100);
  }
  if(s.phase!=='playing'&&modal==='journal')dismiss();
  if(s.phase==='break'&&state?.phase!=='break'){BuildUI.close();$('pack').hidden=true;Hud.expand(false);clearControls();$('tip').hidden=true;fx('ready')}
  if(!s.chapter&&state?.wave!==s.wave&&s.wave>1)tip(s.classic?'站圈接通电台，回血并刷新技能':Game.WAVES[s.wave-1].tip,3300);
  if(state?.players.find(q=>q.id===me)?.skillCd>0&&p.skillCd===0)fx('ready',true);
  if(s.camp&&s.phase==='playing'&&(!state||state.phase!=='playing'||s.wave!==state.wave)){
    if(!s.camp.core)tip(touch?'点「建造」选择据点 · 天黑前放置核心':'按 K 打开建造 · 点击室外空地建立据点',4800);
    else if(s.camp.phase==='day')tip('天亮了 · 搜集建材，补给机枪塔，修复工事',2700);
  }
  state=s;
  if(end&&!roundEnded){
    roundEnded=true;
    $('toast').hidden=true;
    regroup=s.players.length>1;
    if(s.phase==='won'&&!s.port&&!s.classic&&!s.early&&p.raid?.status!=='lost'&&p.raid?.status!=='dead'&&motion&&Art.flyby?.()){
      dialog(null);
      $('play').classList.add('flyby');
      $('evacuation').hidden=false;
      finaleTimer=setTimeout(scores,3600);
    }else scores();
  }
  for(const e of s.events){
    if(e.id<=lastEvent)continue;lastEvent=e.id;
    Art.event(e,me);
    soundFrame(()=>audio.event(e,me,s));
    switch(e.type){
      case 'raid':if((e.all||e.by===me)&&!RaidUI.receipt(e.text))tip(e.text,2200);break;
      case 'challenge':tip(e.text,2900);break;
      case 'rescueContact':tip('接到两名幸存者 · 放慢脚步，护送到接应车',3000);break;
      case 'rescueAmbush':tip('前面有埋伏 · 保护落后的伤员',2100);break;
      case 'civilianDown':tip(e.name+' 倒地 · 靠近抢救，或使用医疗技能',2800);break;
      case 'civilianRevive':tip(e.name+' 已起身 · 继续护送',1600);break;
      case 'civilianLost':tip(e.name+' 没能撑住',2200);break;
      case 'evacuated':tip(e.name+' 已上车'+(e.bonus?' · '+e.bonus:''),2300);break;
      case 'rescueFailed':tip('未能救出幸存者 · 继续执行下一项任务',2700);break;
      case 'chestDrop':if(e.need>1)tip(e.name+' · 两人靠近协力解锁',2300);break;
      case 'chest':toast(e.name+' · 每人 +'+e.credits+' 券 · '+e.bonus,3000);fx('ready');break;
      case 'buildError':if(e.by===me)tip(e.reason,1350);break;
      case 'service':toast((e.action==='service'?'抢修':'补弹')+'完成 '+e.count+' 座 · 建材 −'+e.cost,1800);break;
      case 'construct':{
        const name=Fortress.specs[e.kind].name;
        const feedback={upgrade:name+'升至 '+e.level+' 级',reload:'机枪塔已装满',repair:name+'已修复',scrap:'工事已拆除'};
        if(e.kind==='core'&&e.action==='core')tip('据点已建立 · 关注来袭方向，布置工事',2600);
        else if(e.by===me){
          const branch=Fortress.specs[e.kind].branches?.[e.action];
          tip((branch?'已改装 · '+branch.name:feedback[e.action]||'已建造'+name)+(e.cost?' · 建材 '+(e.cost<0?'+':'−')+Math.abs(e.cost):''),1400);
        }
        break;
      }
      case 'research':{
        const tech=Fortress.tech[e.kind];
        if(tech){fx('ready');tip('小队科技 · '+tech.name+'　研究点 −'+tech.cost,2200)}
        break;
      }
      case 'evolve':toast('尸群进化 · 阶段 '+e.level,2500);break;
      case 'gather':if(e.by===me)tip('回收建材 +'+e.amount,1100);break;
      case 'dusk':tip(s.camp?.core?'日落警报 · 全员回防！':'尚未选址 · 快打开建造放置核心！',3400);break;
      case 'night':tip('第 '+s.wave+' 夜 · 尸潮从'+s.camp.fronts.map(f=>f.label).join('、')+'面来袭',2500);break;
      case 'demolish':if(e.kind!=='core')tip(Fortress.specs[e.kind].name+'已损毁 · 留意缺口',1350);break;
      case 'flank':tip('侧翼有动静 · 疾行者正在包抄',1700);break;
      case 'pincer':tip(e.front+'侧包抄 · 标记打断破城者',2300);break;
      case 'workshop':
        if(e.by===me||e.action!=='fabricate')tip(({fabricate:'备用弹药已补充',fortify:'防线已抢修',support:'空袭已呼叫 · 标记引导打击'})[e.action]+' · 零件 −'+e.cost,1700);
        break;
      case 'sidearm':
        if(e.by===me)tip(p.raid?.bag.some(i=>i.key==='ammo')?'切换应急手枪 · 在背包点通用弹盒，补充职业备弹':
          touch?'弹药耗尽 · 点背包补弹':'切换应急手枪 · Z 消耗 1 零件补弹',2400);
        break;
      case 'stall':tip('车队急停 · 查看维修位置',1800);break;
      case 'gate':tip(s.players.filter(p=>p.connected).length>1?'圈内按住开火可接管空闲机枪 · 队友取弹链':'按住攻击架枪 · 可暂时离开取弹链',2300);break;
      case 'overheat':if(e.by===me)tip('枪管过热 · 暂用随身武器，短点射可散热',1850);break;
      case 'burrow':tip('暴君钻地 · 封锁两处裂口，避开地裂！',2200);break;
      case 'surge':if(e.index>1)tip('第 '+e.index+' 轮冲击 · 留意侧翼',1200);break;
      case 'secured':{
        const msg={arsenal:'军械到手 · 全队弹药补满',grid:'电力恢复 · 零件 +4',scan:'样本封存 · 零件 +2',battery:'供电恢复 · 零件 +2',relay:'双塔同步 · 零件 +2'};
        if(msg[e.reward])tip(msg[e.reward],1700);
        break;
      }
      case 'loot':
        if(e.by===me)tip(Game.WEAPONS[e.target].name+(e.plates?' · 护甲 +'+e.plates:'')+(e.kits?' · 急救包 +'+e.kits:'')+(e.materials?' · 建材 +'+e.materials:''),2500);
        else if(e.first)tip((s.players.find(q=>q.id===e.by)?.name||'队友')+' 搜到了'+Game.WEAPONS[e.target].name,1700);
        break;
      case 'alarm':{
        const name=Terrain.roomAt(e.x,e.y)?.name||'仓库';
        toast(name+'警报 · '+(e.count?'疾行者正向南门靠近':'留意南门'),2100);
        break;
      }
      case 'empty':
        if(e.by===me)tip(!p.raid?'特殊弹药已耗尽 · 切回职业武器':
          !p.raid.bag.some(i=>i.key==='ammo')?'携行枪已空 · 搜刮通用弹盒或打开背包换枪':
          touch?'携行枪已空 · 点弹量指定补弹，再点切枪':'携行枪已空 · 长按 R 指定补弹，再按 X 切回',3000);
        break;
      case 'give':{
        const item=Game.WEAPONS[e.item]?.name||'急救包';
        if(e.target===me&&!(p.raid&&Game.WEAPONS[e.item]))tip('队友递来了'+item);
        if(e.by===me)tip('已转交'+item);
        break;
      }
      case 'ping':{
        const label={radio:'到任务点集合',supply:'这里有医疗包',rally:'到标记处集合'};
        const sender=s.players.find(q=>q.id===e.by);
        if(sender&&label[e.kind])tip((sender.id===me?'你':sender.name)+' · '+label[e.kind],1800);
        break;
      }
      case 'upgrade':toast((Object.hasOwn(Fortress.rewards,e.target)?'黎明补给 · ':'小队升级 · ')+Game.UPGRADES[e.target].name,1700);break;
      case 'online':tip(s.classic?'电台接通 · 技能就绪':'任务完成 · 空袭到达 · 技能就绪');break;
      case 'chain':tip('协同雷击 · 击中 '+(1+e.links.length)+' 个目标',1800);break;
      case 'battery':tip(e.by===me?'携带电池 · 送往电台':'护送携带电池的队友');break;
      case 'dropBattery':tip('电池掉落 · 靠近即可接手');break;
      case 'relay':tip('信号塔已接通');break;
      case 'extract':tip('直升机正在接近 · 全队前往停机坪');break;
      case 'boss':case 'rage':{
        const lord=s.station?.lord;
        const spec=lord&&Bosses.specs[lord.id];
        const solo=s.players.filter(q=>q.connected&&q.hp>0).length<=1;
        tip(spec?lord.name+' · '+(solo?spec.solo:spec.weakness):e.type==='boss'?'暴君来袭 · 标记后集火':'暴君狂暴 · 分散躲避连环轰击');
        break;
      }
    }
  }
  Dock.field(s,p);
  Explore.update(s,p);
  Hud.update(s,p,tap);
  RaidUI.update(s,p);
  CareerUI.update(s,p);
  MissionUI.update(s,p);
  soundFrame(()=>audio.update(s,me));
}
function join(quick){
  if($(quick?'quick':'join').disabled||staged||me)return;
  unlock();fx('click');$('nickname').blur();
  const name=$('nickname').value.trim()||'幸存者';save('name',name);
  if(offline){
    single.run(()=>{
      if(campaign==='endless')archives.startSolo();
      practice=new Game(Math.random,campaign);practice.difficulty=difficulty;
      practice.add('local',name,role);
      Career.bind(practice,'local',profile,localReward);
      if(campaign==='survival'&&Campaign.allowed(profile,sortie))practice.sortie=sortie;
      if(campaign==='raid'){practice.sortie=district;practice.freeRaid=true}
      practice.start();enter('local',practice.phase);receive(practice.snapshot());
    },true);
  }else{
    const create=quick&&!!lobby.count;
    busy=true;updateLobby();
    send({type:'join',...deployment,mode:campaign,sortie:campaign==='raid'?district:sortie,name,role,create,code:create?'':lobby.code,wait:create||!quick})
  }
}
$('enter').onsubmit=e=>{e.preventDefault();join(false)};
$('quick').onclick=()=>join(true);
// Keyboard, pointer, and independent left/right touch contacts use the same intent.
const keys=new Set(),sticks=new Map();
let reloadTimer;
let mouse=null,mouseDown=false,attackPointer=null,lastSend=0,lastValue='',lastControls=0;
function active(){return !!me&&!staged&&!modal&&!roundEnded&&!recovering&&!document.hidden}
function tap(command){
  if(!active())return;
  unlock();dispatch(true,command);
}
function dispatch(force=false,command){
  if(!me||staged||recovering)return;
  if(offline){practice.input(me,{...input,...command});return}
  if(!network)return;
  const now=performance.now(),value=JSON.stringify(input);
  if(!force&&((now-lastSend<32)||(value===lastValue&&now-lastSend<130)))return;
  send({type:'input',...input,...command});lastSend=now;lastValue=value;
}
function syncInput(force=false){
  const move=sticks.get('move'),fire=sticks.get('fire');
  const fieldOpen=!RaidUI.open()&&state?.phase==='playing'&&!Hud.expanded()&&$('pack').hidden;
  const held=(a,b)=>fieldOpen&&(keys.has(a)||keys.has(b))?1:0;
  input.mx=move?move.x:held('KeyD','ArrowRight')-held('KeyA','ArrowLeft');
  input.my=move?move.y:held('KeyS','ArrowDown')-held('KeyW','ArrowUp');
  const attack=!!fire||mouseDown||keys.has('Space')||keys.has('KeyF')||attackPointer!==null;
  const shooting=attack&&fieldOpen;
  if(input.fire!==shooting)$('attack').setAttribute('aria-pressed',shooting);
  input.fire=shooting;
  input.ax=input.ay=0;
  input.zone=zoneChoice;
  delete input.zoneTarget;
  if(shooting&&fire){[input.ax,input.ay]=Art.direction(fire.x,fire.y)}
  else if(shooting&&mouseDown&&mouse&&!keys.has('Space')&&!keys.has('KeyF')){
    // A direct click is a direction plus a requested zone, never a forced
    // hit. The host still chooses the first target with line of sight.
    const pick=Art.pickZone(mouse.x,mouse.y,state,me);
    const [x,y]=Art.origin();
    const [dx,dy]=pick?[pick.dx,pick.dy]:Art.direction(mouse.x-x,mouse.y-y);
    const d=Math.hypot(dx,dy);
    if(d>(pick ? .01 : 5)){input.ax=dx/d;input.ay=dy/d}
    if(pick&&zoneChoice==='body'&&pick.zone!=='body'){
      input.zone=pick.zone;
      input.zoneTarget=pick.id;
    }
  }
  Hud.zone(zoneChoice,input.zone);
  dispatch(force)
}
function resetStick(id){
  const b=$(id);b.classList.remove('active');
  b.querySelector('div').style.transform='';b.style.transform='';sticks.delete(id)
}
function clearControls(keepMovement=false){
  cancelWheel();
  if(keepMovement===true&&input.fire)tip('收起面板后重新按住开火',2300);
  mouseDown=false;mouse=null;attackPointer=null;
  clearTimeout(reloadTimer);reloadTimer=null;
  if(keepMovement===true){keys.delete('KeyF');keys.delete('Space')}
  else keys.clear();
  input.zone=zoneChoice;delete input.zoneTarget;Hud.zone(zoneChoice);
  $('attack').setAttribute('aria-pressed','false');
  resetStick('move');resetStick('fire');
  input.mx=input.my=input.ax=input.ay=0;input.fire=false;dispatch(true,{cancelFire:true})
}
function handleStick(e,st){
  let x=e.clientX-st.cx,y=e.clientY-st.cy;
  const d=Math.hypot(x,y),scale=Math.max(1,d/st.radius);
  x/=scale;y/=scale;
  st.x=x/st.radius;st.y=y/st.radius;
  if(d<(st.id==='fire'?12:4))st.x=st.y=0;
  $(st.id).querySelector('div').style.transform='translate('+x+'px,'+y+'px)';
}
function findStick(e){for(const st of sticks.values())if(e.pointerId===st.pid)return st}
const field=$('play');
field.oncontextmenu=e=>e.preventDefault();
field.addEventListener('touchmove',e=>{if(!e.target.closest('#raidField,#labPanel'))e.preventDefault()},{passive:false});
// Chording left and right buttons generates only one pointerdown. Mouse
// events still report both transitions, so marking never interrupts a burst.
field.addEventListener('mousedown',e=>{
  if(!active()||RaidUI.open()||state?.phase!=='playing'||Hud.expanded()||!$('pack').hidden||e.target.closest('button,#raidField')||e.sourceCapabilities?.firesTouchEvents)return;
  if(e.button===2){
    const [px,py]=Art.world(e.clientX,e.clientY);
    tap({ping:true,px,py});
  }else if(e.button===0){
    e.preventDefault();unlock();
    mouseDown=true;mouse={x:e.clientX,y:e.clientY};syncInput(true)
  }
});
addEventListener('mouseup',e=>{
  if(e.button===0&&mouseDown){mouseDown=false;syncInput(true)}
});
field.addEventListener('pointerdown',e=>{
  if(!active()||RaidUI.open()||state?.phase!=='playing'||Hud.expanded()||!$('pack').hidden||e.target.closest('button,#raidField')||e.button!==0||e.pointerType==='mouse')return;
  e.preventDefault();unlock();
  try{field.setPointerCapture(e.pointerId)}catch{}
  document.documentElement.classList.add('touch');
  const id=(e.clientX<innerWidth/2)!==(layout==='left')?'move':'fire';
  if(sticks.has(id))return;
  const b=$(id),rect=b.getBoundingClientRect(),radius=rect.width*.31;
  const px=rect.x+rect.width/2,py=rect.y+rect.height/2;
  // Grab a visible stick from any point or start a floating stick farther away.
  const floating=Math.hypot(e.clientX-px,e.clientY-py)>rect.width*.58;
  const cx=floating?e.clientX:px,cy=floating?e.clientY:py;
  const st={id,pid:e.pointerId,cx,cy,radius,x:0,y:0};sticks.set(id,st);
  b.classList.add('active');b.style.transform='translate('+(cx-px)+'px,'+(cy-py)+'px)';
  if(id==='move')handleStick(e,st);
  else {st.cx=e.clientX;st.cy=e.clientY}
  syncInput(true);
});
field.addEventListener('pointermove',e=>{
  if(!active())return;
  if(e.pointerType==='mouse'){
    if(!mouseDown)return;
    if(!(e.buttons&1)){mouseDown=false;syncInput(true);return}
    mouse={x:e.clientX,y:e.clientY}
  }
  else{const st=findStick(e);if(!st)return;handleStick(e,st)}
  syncInput()
});
function release(e){
  if(e.pointerType==='mouse'){if(!mouseDown)return;mouseDown=false}
  else{const st=findStick(e);if(!st)return;resetStick(st.id)}
  syncInput(true);
}
for(const event of ['pointerup','pointercancel','lostpointercapture'])field.addEventListener(event,release);
const zoneButtons=[...$('aimZones').children];
const wheel=$('zoneWheel');
let dragZone=null;
function cancelWheel(){
  dragZone=null;
  wheel.classList.remove('choosing');
  for(const option of wheel.querySelectorAll('i'))option.classList.remove('chosen');
}
wheel.onpointerdown=e=>{
  if(dragZone||!active()||e.button!==0)return;
  e.preventDefault();
  wheel.setPointerCapture(e.pointerId);
  const r=wheel.getBoundingClientRect();
  dragZone={pid:e.pointerId,x:r.left+r.width/2,y:r.top+r.height/2,index:-1};
  wheel.classList.add('choosing');
};
wheel.onpointermove=e=>{
  if(!dragZone||dragZone.pid!==e.pointerId)return;
  const dx=(e.clientX-dragZone.x)*(layout==='left'?1:-1),dy=e.clientY-dragZone.y;
  const index=dx<0||Math.hypot(dx,dy)<17?-1:dy<-.46*dx?0:dy>.46*dx?2:1;
  dragZone.index=index;
  if(index>=0)dragZone.moved=true;
  [...wheel.querySelectorAll('i')].forEach((b,i)=>b.classList.toggle('chosen',i===index));
};
wheel.onpointerup=e=>{
  if(dragZone?.pid!==e.pointerId)return;
  const {index,moved}=dragZone;
  cancelWheel();
  if(index>=0)selectZone(zoneButtons[index]);
  else if(!moved)selectZone(zoneButtons[(zoneButtons.findIndex(b=>b.dataset.zone===zoneChoice)+1)%3]);
};
wheel.onpointercancel=wheel.onlostpointercapture=cancelWheel;
function selectZone(button){
  if(!active()||button.disabled||state?.phase!=='playing'||RaidUI.open()||Hud.expanded()||!$('pack').hidden)return;
  zoneChoice=button.dataset.zone;
  set($('zoneWheel').firstElementChild,({head:'头',body:'胸',legs:'腿'})[zoneChoice]);
  unlock();syncInput(true);
}
for(const button of zoneButtons){
  button.onpointerdown=e=>{
    if(e.pointerType==='mouse'||button.disabled)return;
    e.preventDefault();selectZone(button);
  };
  button.onclick=e=>{if(!e.pointerType||e.pointerType==='mouse')selectZone(button)};
}
const attack=$('attack');
attack.onpointerdown=e=>{
  if(!active()||RaidUI.open()||state?.phase!=='playing'||Hud.expanded()||e.button!==0||attackPointer!==null)return;
  e.preventDefault();unlock();attackPointer=e.pointerId;
  try{attack.setPointerCapture(e.pointerId)}catch{}
  syncInput(true)
};
for(const event of ['pointerup','pointercancel','lostpointercapture'])addEventListener(event,e=>{
  if(e.pointerId!==attackPointer)return;
  attackPointer=null;syncInput(true)
});
for(const id of ['reload','skill','tactic','dash','ping']){
  const button=$(id);
  const activate=()=>{
    if(id==='reload'&&state?.mode==='raid'&&RaidUI.chooseAmmo())return;
    tap({[id]:true});
  };
  // Trigger a touch ability on contact, even with both sticks already held.
  button.onpointerdown=e=>{
    if(e.pointerType==='mouse'||button.disabled)return;
    e.preventDefault();activate()
  };
  button.onclick=e=>{if(!e.pointerType||e.pointerType==='mouse')activate()};
}
function togglePack(){
  BuildUI.close();
  if(!active()||state?.phase!=='playing')return;
  clearControls(true);Hud.expand(false);$('pack').hidden=!$('pack').hidden;
}
function backpack(){
  if(state?.mode!=='raid'||!$('pack').hidden)return togglePack();
  if(!active()||state.phase!=='playing')return;
  Hud.expand(false);RaidUI.toggle();
}
$('bag').onclick=backpack;
$('closePack').onclick=togglePack;
for(const id of ['search','swap','kit','pass','give','fabricate','support','fortify'])$(id).onclick=()=>{
  if(!active()||$(id).disabled||state?.phase!=='playing')return;
  const p=state.players.find(q=>q.id===me);
  if(id==='search'&&!Game.nearby(state,p))return;
  tap({[id]:true});$('pack').hidden=true
};
function toggleMap(){
  BuildUI.close();
  if(!active()||!state||state.phase!=='playing')return;
  $('pack').hidden=true;clearControls(true);Hud.expand(!Hud.expanded(),state,me);
}
$('radar').onclick=$('closeMap').onclick=toggleMap;
$('chart').onclick=e=>{
  if(!state||!Hud.expanded())return;
  const box=$('chart').getBoundingClientRect();
  const x=(e.clientX-box.left)/box.width*state.w,y=(e.clientY-box.top)/box.height*state.h;
  if(state.port)Explore.select(x,y);
  else tap({ping:true,px:x,py:y});
  toggleMap()
};
$('station').onclick=()=>{
  if(!state?.station||state.station.done)return;
  const p=state.players.find(q=>q.id===me);
  if(p.pingCd){tip('标记冷却中 · '+p.pingCd.toFixed(1)+'s',900);return}
  const goal=Charts.assignment(state,p)||state.station;
  tap({ping:true,px:goal.x,py:goal.y})
};
const fieldActions={KeyZ:'fabricate',KeyY:'fortify',KeyU:'support',KeyC:'search',KeyX:'swap',KeyH:'kit',KeyG:'give',KeyJ:'pass'};
const actions={KeyR:'reload',KeyE:'skill',KeyV:'tactic',ShiftLeft:'dash',ShiftRight:'dash',KeyQ:'ping'};
const keyNames=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight','Space','KeyF'];
BuildUI.bind({active,tap,clearControls});
MissionUI.bind({tap,sound:type=>soundFrame(()=>fx(type,true)),replay:id=>{
  unlock();soundFrame(()=>{const error=audio.replay(id);if(error)toast(error)});
}});
addEventListener('keydown',e=>{
  // A physical direction may be pressed or released while a panel masks
  // movement. F and Space deliberately need a fresh press after closing.
  if(!e.repeat&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&active()&&state?.phase==='playing'&&
    (RaidUI.open()||Hud.expanded()||!$('pack').hidden)&&/^(Key[WASD]|Arrow(Up|Down|Left|Right))$/.test(e.code)&&
    !e.target.closest?.('input,select,textarea'))keys.add(e.code);
  if(RaidUI.open()){
    if(!e.repeat&&RaidUI.key(e))e.preventDefault();
    return;
  }
  if(BuildUI.key(e))return;
  if(e.code==='KeyO'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&(modal==='journal'||active())){
    e.preventDefault();if(!e.repeat){if(modal==='journal')dismiss();else $('openLog').click()}return;
  }
  if(!$('evacuation').hidden&&['Escape','Space','Enter'].includes(e.code)){
    e.preventDefault();scores();return;
  }
  if(e.code==='Escape'){if(!$('pack').hidden)togglePack();else if(Hud.expanded())toggleMap();else if(modal)dismiss();else if(me&&!staged)$('menu').click();return}
  if(!active())return;
  if(e.code==='KeyM'){e.preventDefault();if(!e.repeat)toggleMap();return}
  if(Hud.expanded())return;
  if(['Equal','Minus','NumpadAdd','NumpadSubtract'].includes(e.code)&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&$('pack').hidden){
    e.preventDefault();
    if(!e.repeat)chooseRange(e.code==='Equal'||e.code==='NumpadAdd');
    return;
  }
  if(e.code==='KeyB'||e.code==='KeyI'&&state?.mode==='raid'){e.preventDefault();if(!e.repeat)backpack();return}
  if(state?.mode==='raid'&&$('pack').hidden&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
    if(e.code==='KeyL'){e.preventDefault();if(!e.repeat)RaidUI.take();return}
    if(e.code==='KeyK'){e.preventDefault();if(!e.repeat)RaidUI.takeAll();return}
    if(e.code==='BracketLeft'||e.code==='BracketRight'){
      e.preventDefault();if(!e.repeat)RaidUI.cycle(e.code==='BracketRight'?1:-1);return
    }
    if(state.port&&['KeyN','KeyT'].includes(e.code)){
      e.preventDefault();if(!e.repeat)e.code==='KeyN'?Explore.next():Explore.extract();return
    }
    if(e.code==='KeyN'&&state.boat){e.preventDefault();if(!e.repeat)$('navBoat').click();return}
  }
  if(fieldActions[e.code]){e.preventDefault();if(!e.repeat)$(fieldActions[e.code]).click();return}
  if(!$('pack').hidden)return;
  if(e.code==='KeyP'&&!$('openChest').hidden&&!BuildUI.open()){
    e.preventDefault();if(!e.repeat)$('openChest').click();return;
  }
  if(/^Digit[12]$/.test(e.code)&&state?.phase==='playing'&&!e.repeat&&MissionUI.pick(Number(e.code.slice(-1))-1)){
    e.preventDefault();return;
  }
  if(state?.phase==='playing'&&/^Digit[123]$/.test(e.code)&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&
     !BuildUI.open()&&$('orders').hidden){
    e.preventDefault();
    if(!e.repeat)selectZone(zoneButtons[Number(e.code.at(-1))-1]);
    return;
  }
  if(e.code==='KeyT'){e.preventDefault();if(!e.repeat)$('station').click();return}
  const vote=/^Digit[123]$/.test(e.code)&&state?.choices[Number(e.key)-1];
  if(!vote&&state?.phase==='break')return;
  if(!vote&&!actions[e.code]&&!keyNames.includes(e.code))return;
  e.preventDefault();if(e.repeat)return;
  if(vote){tap({vote});return}
  if(e.code==='KeyR'&&state?.mode==='raid'&&state.players.find(q=>q.id===me)?.raid?.bag.some(v=>v.key==='ammo')){
    reloadTimer=setTimeout(()=>{
      reloadTimer=null;
      if(active()&&!RaidUI.open()&&!Hud.expanded()&&$('pack').hidden)RaidUI.chooseAmmo();
    },350);
    return;
  }
  if(actions[e.code]){tap({[actions[e.code]]:true});return}
  keys.add(e.code);syncInput(true);
});
addEventListener('keyup',e=>{
  if(e.code==='KeyR'&&reloadTimer){
    clearTimeout(reloadTimer);reloadTimer=null;
    if(active()&&!RaidUI.open()&&!Hud.expanded()&&$('pack').hidden)tap({reload:true});
  }
  if(keys.delete(e.code))syncInput(true);
});
addEventListener('blur',clearControls);
addEventListener('resize',clearControls);
addEventListener('pagehide',clearControls);
addEventListener('pagehide',e=>{
  if(!offline)return;
  if(practice?.mode==='endless')archives.soloSave(practice,true);
  if(!e.persisted)single.end();
});
let timer,lastPacket=0,openedAt=0;
function connect(){
  clearTimeout(timer);
  let firstLobby=true;
  let baseline=null,sequence=0;
  const sock=cloud.online?cloud.socket():new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/ws');
  ws=sock;openedAt=performance.now();lastPacket=openedAt;
  sock.onopen=()=>{
    if(sock!==ws)return;
    // Wait for the host's map and rules before sending a profile or seat.
    profileLoaded=false;network=false;busy=!!token;updateLobby();
  };
  sock.onmessage=e=>{
    if(sock!==ws)return;
    lastPacket=performance.now();
    const msg=JSON.parse(e.data);
    switch(msg.type){
      case 'deployError':setTimeout(()=>toast('主机写盘失败，仓库物品已保留，本次轻装出发',4200),200);break;
      case 'career':{
        const before=Career.level(profile);
        profile=Career.normalize(msg.profile);profileLoaded=true;
        save('career-key',msg.key);
        if(!Campaign.allowed(profile,sortie))sortie=0;
        if(!me||staged)updateLobby();
        if(typeof msg.tradeOK==='boolean'){RaidUI.message(msg.message,msg.tradeOK);break}
        if(read('career-key')!==msg.key)toast('浏览器未允许保存档案凭证，下次可能无法找回进度',4200);
        else if(msg.message)toast(msg.message,3000);
        else if(msg.award?.chapters)toast((Career.level(profile)>before?'升级至 LV.'+Career.level(profile)+' · ':'')+
          '+'+msg.award.xp+' XP · 入库 '+msg.award.credits+' 券',3000);
        break;
      }
      case 'lobby':
        if(msg.mission!==deployment.mission||msg.mapWidth!==deployment.mapWidth){
          if(!incompatible){
            incompatible=true;network=false;busy=false;selecting='';
            if(me||token)home();else updateLobby();
            toast('网页与主机版本不一致，请房主更新并重启主机，全员刷新网页',8000);
          }
          return;
        }
        if(firstLobby){
          incompatible=false;network=true;busy=!!token;
          send({type:'career',...deployment,key:read('career-key'),delta:window.attachHost?.wire?1:0});
          if(token){selecting='';send({type:'resume',...deployment,token})}
        }
        lobby=msg;
        if(msg.archive&&me)archives.remember(msg.archive);
        lobby.classic=!Array.isArray(msg.teams);
        if(lobby.classic)selecting='';
        else if(firstLobby&&selecting)send({type:'select',code:selecting});
        else if(selecting&&lobby.code===selecting)selecting='';
        firstLobby=false;
        if(me&&!recovering&&staged!==(lobby.phase==='lobby'))enter(me,lobby.phase);
        updateLobby();break;
      case 'joined':
        if(!busy){
          // A roster request can be cancelled just as approval arrives.
          if(!me)send({type:'leave'});
          break;
        }
        graceMs=msg.graceMs??12000;
        baseline=null;sequence=0;
        token=msg.token;save('seat',token,true);
        enter(msg.id,msg.phase);updateLobby();break;
      case 'roster':showRoster(msg);break;
      case 'requested':set($('teams').querySelector('p'),'已申请替补，等待队长确认。关闭此窗口可撤回。');break;
      case 'review':reviewSeat(msg);break;
      case 'reviewClosed':if($('reviewSeat')?.dataset.request===msg.request)$('reviewSeat').remove();break;
      case 'state':
        if(me){
          baseline=msg.state;sequence=msg.seq;
          receive(Game.normalizeSnapshot(baseline));
        }
        break;
      case 'delta':
        if(!me)break;
        if(!baseline||msg.seq!==sequence+1){
          if(baseline)send({type:'sync'});
          baseline=null;break;
        }
        try{baseline=window.attachHost.wire.patch(baseline,msg.d)}
        catch{baseline=null;send({type:'sync'});break}
        sequence=msg.seq;
        receive(Game.normalizeSnapshot(baseline));break;
      case 'claimed':if(staged)me=msg.id;break;
      case 'recent':if(!me)archives.hostList(msg.list);break;
      case 'saved':archives.saved(msg.meta,msg.notify);break;
      case 'suspended':
        archives.remember(msg.meta);
        if(location.search)history.replaceState(null,'',location.pathname);
        home();toast('全队已保存 · 下次从「继续存档」归队',4400);break;
      case 'saveError':archives.error(msg.message);break;
      case 'error':
        if(rosterOffer)dismiss();
        if(msg.code==='expired')home();
        if(msg.code==='missing')selecting='';
        busy=false;updateLobby();
        if(modal==='archives')archives.error(msg.message);else toast(msg.message);
        break;
    }
  };
  sock.onclose=e=>{
    if(sock!==ws)return;
    if(rosterOffer)dismiss();
    $('reviewSeat')?.remove();
    network=false;busy=false;audio.stop();clearControls();updateLobby();
    if(e.code===4001){home();toast('其他页面已接管这个席位')}
    if(me&&!recovering){
      recovering=true;
      const until=performance.now()+graceMs;
      const countdown=()=>{
        const left=Math.ceil((until-performance.now())/1000);
        if(left>0)toast('正在重连 · 席位保留约 '+left+' 秒',1500);
        else{clearInterval(reconnectTimer);toast('等待主机确认席位…',10000)}
      };
      countdown();reconnectTimer=setInterval(countdown,1000);
    }
    timer=setTimeout(connect,800)
  };
  sock.onerror=()=>sock.close();
}
function checkConnection(){
  if(offline)return;
  const old=ws,now=performance.now();
  if(cloud.online&&old?.readyState===0&&now-openedAt<18000)return;
  if(!old||old.readyState>=2||now-lastPacket>4800){
    network=false;clearControls();updateLobby();
    if(me){recovering=true;toast('正在恢复连接…',24000)}
    connect();if(old)old.close()
  }else send({type:'ping',t:Math.floor(now)})
}
document.addEventListener('visibilitychange',()=>{
  clearControls();
  if(!document.hidden)checkConnection();
});
addEventListener('pageshow',e=>{if(e.persisted)checkConnection()});
addEventListener('online',checkConnection);
Explore.bind({tap,tip,toggleMap});
cloud.bind({dialog,toast,share,dismiss,canLeave:()=>!me&&!busy});
if(offline){
  network=true;updateLobby();
  many('.invite',b=>b.hidden=true);
  set($('gameNote'),'单人试玩已暂停');
  $('settings').querySelector('.settings-row').style.justifyContent='center';
}else{
  // A saved seat is per tab. A normal new navigation must not take over another player.
  if(performance.getEntriesByType('navigation')[0]?.type==='reload')token=read('seat',true)||'';
  connect();setInterval(checkConnection,1600)
}
let then=0;
function frame(now){
  // One frame must not permanently stop input and rendering for later packets.
  requestAnimationFrame(frame);
  const dt=then?Math.min(.08,(now-then)/1000):0;then=now;
  if(me&&!staged&&!document.hidden){
    if(active()&&now-lastControls>16){syncInput();lastControls=now}
    if(offline&&active()&&dt>0){
      practice.step(dt);receive(practice.snapshot());
      if(practice.mode==='endless')archives.soloSave(practice)
    }
    if(state&&!recovering)Art.draw(state,me,now,input)
  }else if(!document.hidden&&!$('lineup')?.open)Art.lobby(role,now,staged,!!modal);
}
requestAnimationFrame(frame);
})();
