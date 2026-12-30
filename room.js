// Shared authoritative room runtime for the Node LAN host and the optional
// browser host. Transport and persistence are injected, never read from peers.
;(function(){
'use strict';
const node=typeof module!=='undefined'&&module.exports;
const {Game,Terrain,Career,Campaign,Raid,Checkpoint,Match}=node?{
  Game:require('./game.js'),Terrain:require('./terrain.js'),Career:require('./career.js'),
  Campaign:require('./campaign.js'),Raid:require('./raid.js'),Checkpoint:require('./checkpoint.js'),
  Match:require('./match.js')}:globalThis;
const raidStage = id=>Number.isInteger(id)&&id>=1&&id<=4;
const MAX_PLAYERS=4,MISSION=14;
// Deltas operate on the public JSON representation, never on live Game
// objects. A scalar is a replacement. [0,value] replaces a whole subtree,
// [1,key,change,…] edits a record, [2] removes a field and [3,len,i,change,…]
// edits an array. Reuse untouched branches so interpolation can keep the
// previous frame. No lossy quantization or reduced near-combat update rate.
function diff(a,b){
  if(a===b)return undefined;
  if(!b||typeof b!=='object')return b;
  const list=Array.isArray(b);
  if(!a||typeof a!=='object'||Array.isArray(a)!==list||a.id!==b.id)return [0,b];
  if(list){
    const edits=[3,b.length];
    for(let i=0;i<b.length;i++){
      const d=diff(a[i],b[i]);
      if(d!==undefined)edits.push(i,d);
    }
    return edits.length>2||a.length!==b.length?edits:undefined;
  }
  const edits=[1];
  for(const k of Object.keys(a))if(!Object.hasOwn(b,k))edits.push(k,[2]);
  for(const k of Object.keys(b)){
    const d=diff(a[k],b[k]);
    if(d!==undefined)edits.push(k,d);
  }
  return edits.length>1?edits:undefined;
}
function patch(a,d){
  if(!Array.isArray(d))return d;
  if(d[0]===0)return d[1];
  const list=d[0]===3;
  if(!a||typeof a!=='object'||Array.isArray(a)!==list||(!list&&d[0]!==1))throw Error('bad delta');
  const next=list?a.slice(0,d[1]):{...a};
  for(let i=list?2:1;i<d.length;i+=2){
    const k=d[i],change=d[i+1];
    if(list?(!Number.isSafeInteger(k)||k<0||k>=d[1]):(typeof k!=='string'||k==='__proto__'||k==='prototype'||k==='constructor'))throw Error('bad field');
    if(Array.isArray(change)&&change[0]===2)delete next[k];
    else next[k]=patch(a[k],change);
  }
  return next;
}
function publishSnapshot(team,snapshot){
  const peers=[];
  for(const {ws} of team.seats.values())if(ws?.readyState===1&&ws.bufferedAmount<65536)peers.push(ws);
  if(!peers.length)return;
  const seq=team.seq=(team.seq||0)+1;
  const full=JSON.stringify({type:'state',seq,state:snapshot});
  let delta;
  if(peers.some(ws=>ws.deltas)){
    // Stringify first to detach mutable nested snapshots and omit undefined.
    const base=team.base,next=JSON.parse(full).state;
    if(base&&base.phase===next.phase&&base.wave===next.wave&&seq%50!==0){
      delta=JSON.stringify({type:'delta',seq,d:diff(base,next)||[1]});
      if(delta.length>=full.length)delta=null;
    }
    team.base=next;
  }else team.base=null;
  for(const ws of peers){
    // A skipped packet, tab swap, late join or explicit repair request
    // always gets a complete baseline on the next writable frame.
    ws.send(delta&&ws.deltas&&ws.lastSeq===seq-1?delta:full);
    ws.lastSeq=seq;
  }
}
function attach(server,room,{firstGame=new Game(),version,graceMs=12000,storage,profiles,randomInt,randomBytes}){
  const matches=Match.manager();
  const teams = new Map(), tokens = new Map();
  let serial = 0;
  const send = (ws, msg) => {
    if (ws.readyState === 1) ws.send(JSON.stringify(msg));
  };
  function createTeam(loaded) {
    let code;
    do { code = String(randomInt(1000, 10000)); } while (teams.has(code));
    const game = loaded?.game || (teams.size ? new Game() : firstGame);
    const team = { code, game, seats: new Map(), phase: 'lobby', wave: 0, reserve:[], archive:null };
    if (loaded) {
      team.archive=loaded.archive;
      team.pending=game.phase;
      game.phase='lobby';
      team.reserve=game.players.splice(0);
    }
    teams.set(code, team);
    return team;
  }
  // A QR identifies the host and optionally suggests a team. Only joining
  // allocates a seat. Home screens can browse and create parallel squads.
  const choose = ws => ws.seat?.team || teams.get(ws.selected) ||
    [...teams.values()].find(t => t.game.phase === 'lobby' && t.seats.size < MAX_PLAYERS) ||
    teams.values().next().value;
  const leader = team => [...team.seats.values()].find(s => s.ws);
  const blocked = team => team.game.mode==='raid'&&[...team.seats.values()].some(s=>!s.ws);
  const preview=({id,name,role,slot,hp})=>({id,name,role,slot,down:hp<=0});
  function lobby(ws) {
    const team = choose(ws);
    const summary = t => ({
      code: t.code, phase: t.game.phase, count: t.seats.size, wave: t.game.wave || 0,
      ...(t.game.port&&t.game.phase==='playing'?Match.clock(t.game):{}),
      mode:t.game.mode, free:!!t.game.port, sortie:t.game.sortie||0, difficulty: t.game.difficulty, captain: t.game.players.find(p => p.id === leader(t)?.id)?.name
    });
    return {
      type: 'lobby', version, mission:MISSION, mapWidth:Terrain.W, max: MAX_PLAYERS, teams: [...teams.values()].map(summary),
      ...(team ? summary(team) : { code: '', phase: 'lobby', count: 0, wave: 0, difficulty: 'normal', mode:'survival' }),
      leader: team && leader(team)?.id,
      waiting:!!team&&blocked(team),
      restoring: !!team?.pending,
      ...(ws.seat&&team.pending?{unclaimed:team.reserve.map(preview)}:{}),
      // Never put the private save code in the public room directory.
      ...(ws.seat&&team.archive?{archive:team.archive.meta||{code:team.archive.code}}:{}),
      players: team ? [...team.seats.values()].map(seat => {
        const { id, name, role, slot } = team.game.players.find(p => p.id === seat.id);
        return { id, name, role, slot, connected: !!seat.ws, ready: seat.ready,
          ...(!seat.ws?{grace:Math.max(0,Math.ceil((seat.until-Date.now())/1000))}:{}) };
      }) : []
    };
  }
  function resetReady(team) {
    for (const seat of team.seats.values()) seat.ready = false;
  }
  function sendLobby(ws) {
    if (ws.readyState !== 1) return;
    const msg = JSON.stringify(lobby(ws));
    if (msg === ws.previousLobby) return;
    ws.previousLobby = msg;
    ws.send(msg);
  }
  function broadcastLobby() {
    for (const ws of room.clients) sendLobby(ws);
  }
  // This random roster ID grants no access to a personal profile. Never
  // persist an account key or a reconnect token in a shared checkpoint.
  function owner(account){
    if(!account)return null;
    if(!account.profile.crewId){
      account.profile.crewId=randomBytes(16).toString('hex');
      try{profiles.write(account)}catch{delete account.profile.crewId;return null}
    }
    return account.profile.crewId;
  }
  function saveTeam(team,notify=false) {
    if(!team.archive||!Checkpoint.live(team.game))return false;
    try{
      for(const seat of team.seats.values()){
        const p=team.game.players.find(q=>q.id===seat.id);
        if(p)p.crewId=owner(seat.account);
      }
      const meta=storage.write(team);
      team.retryAt=0;
      for(const {ws} of team.seats.values())if(ws){
        ws.memberCode=team.archive.code;
        send(ws,{type:'saved',meta,notify});
      }
      return true;
    }catch(err){
      team.retryAt=team.game.t+30;
      console.error('存档失败',err.code||err.message);
      for(const {ws} of team.seats.values())if(ws)send(ws,{type:'saveError',message:'主机写入失败，检查存档目录权限与剩余空间，对局继续'});
      return false;
    }
  }
  function retire(team){
    // One atomic departure. No per-seat teardown may overwrite the full roster.
    teams.delete(team.code);
    for(const seat of team.seats.values()){
      tokens.delete(seat.token);
      clearTimeout(seat.timer);
      if(!seat.ws)continue;
      seat.ws.seat=null;
      seat.ws.selected='';
      seat.ws.previousLobby='';
      send(seat.ws,{type:'suspended',meta:team.archive.meta});
    }
    team.seats.clear();
    team.game.players=[];
    team.game._reset();
    team.game.mode='survival';team.game.sortie=0;team.game.difficulty='normal';
    broadcastLobby();
  }
  function startTeam(team,extra){
    if(team.pending){
      team.game.phase=team.pending;
      team.pending=null;
      team.game.players.sort((a,b)=>a.slot-b.slot);
      // Drop temporary skills whose caster did not return. The garrison's
      // permanent buildings are independent of their owner's presence.
      const joined=new Set(team.game.players.map(p=>p.id));
      for(const key of ['fields','gadgets','pings']){
        team.game[key]=team.game[key].filter(f=>joined.has(f.by));
      }
      team.game._checkVotes();
    }else{
      team.reserve=[];
      team.archive=team.game.mode==='endless'?storage.create():null;
      team.game.start();
      matches.enter(team,extra);
    }
  }
  function release(seat) {
    clearTimeout(seat.timer);
    const { game, seats, code } = seat.team;
    if(seat.ws)saveTeam(seat.team);
    if(seat.team.archive&&!ended(game)){
      const p=game.players.find(p=>p.id===seat.id);
      p.crewId=owner(seat.account);
      p.control={mx:0,my:0,ax:0,ay:0,assist:true,fire:false,dash:null};
      p.search=0;p.box=null;p.vote='';
      seat.team.reserve.push(p);
    }
    tokens.delete(seat.token);
    seats.delete(seat.token);
    game.remove(seat.id);
    if (!seats.size) {
      teams.delete(code);
      game.difficulty = 'normal';
      game.mode='survival';
      game.sortie=0;
    }
    broadcastLobby();
  }
  // Progress is private to a browser. The public snapshots carry only the
  // deployed loadout and earnings for the current round.
  function profileMessage(ws,message,award,tradeOK){
    if(!ws?.account)return;
    const {key,profile}=ws.account;
    const {receipts,crewId,...visible}=profile;
    send(ws,{type:'career',key,profile:visible,message,award,tradeOK});
  }
  function bindCareer(seat){
    const a=seat.account;
    if(!a)return;
    Career.bind(seat.team.game,seat.id,a.profile,(_,award)=>{
      let warning;
      try{profiles.write(a)}catch{
        if(award?.raid==='deploy'){
          seat.gearError=!seat.ws;
          if(seat.ws)send(seat.ws,{type:'deployError'});
          return false;
        }
        warning='成长进度暂存于内存，主机写盘失败，请检查空间与权限';
      }
      profileMessage(seat.ws,warning,award);
      return true;
    });
  }
  const activeAccount=a=>a&&[...tokens.values()].find(s=>s.account===a);
  function attach(ws, seat) {
    ws.lastSeq=null;
    clearTimeout(seat.timer);
    if (seat.ws) {
      // A suspended tab may return before its old connection times out.
      seat.ws.seat = null;
      // Tell the displaced page to return to the lobby instead of retrying
      // the same token and repeatedly evicting the new connection.
      seat.ws.close(4001, 'replaced');
    }
    ws.selected = seat.team.code;
    const { game } = seat.team;
    seat.ws = ws;
    seat.until=0;
    ws.seat = seat;
    if(seat.account){
      ws.account=seat.account;
      profileMessage(ws);
    }
    seat.lastInput = 0;
    game.setConnected(seat.id, true);
    game.input(seat.id, {});
    send(ws, { type: 'joined', id: seat.id, token: seat.token, phase: game.phase, graceMs });
    if(seat.gearError){send(ws,{type:'deployError'});seat.gearError=false}
    ws.previousLobby = '';
    broadcastLobby();
  }
  const ended = game => game.phase === 'won' || game.phase === 'lost';
  function cancelOffer(ws,message){
    if(!ws.offer)return;
    if(ws.offer.request){
      const captain=leader(ws.offer.team);
      if(captain)send(captain.ws,{type:'reviewClosed',request:ws.offer.request});
    }
    clearTimeout(ws.offer.timer);
    ws.offer=null;
    if(message)send(ws,{type:'error',code:'substitute',message});
  }
  function handle(ws, msg,approved) {
    const error = (code, message) => send(ws, { type: 'error', code, message });
    const seat = ws.seat;
    const team = seat?.team;
    const game = team?.game;
    // Old pages share the same dimensions but disagree about walls, exits,
    // ammunition and reserved seats. Reject before even opening the ledger.
    if(ws.page&&['career','join','resume','load'].includes(msg.type)&&
      (msg.mapWidth!==Terrain.W||msg.mission!==MISSION))
      return error('expired','网页与主机版本不一致，请刷新网页，仍不一致时请房主更新并重启主机');
    if (msg.type === 'ping') return send(ws, { type: 'pong', t: msg.t });
    if(msg.type==='sync'){ws.lastSeq=null;return}
    if(msg.type==='cancelOffer')return cancelOffer(ws);
    if(msg.type==='career'){
      if(msg.delta===1)ws.deltas=true;
      if(!ws.account&&!seat){
        try{ws.account=profiles.open(msg.key)}
        catch{return error('profile','无法读取成长档案，请检查主机存档')}
      }
      if(!ws.account)return;
      if(!msg.action)return profileMessage(ws);
      const active=activeAccount(ws.account);
      if((seat&&(game.phase!=='lobby'||team.pending))||(active&&active!==seat))
        return profileMessage(ws,'当前装备已随队出发，回到集结页后再整备',null,msg.action==='trade'?false:undefined);
      if(msg.action==='trade'){
        // The client sends only intent. Price, item ownership and all
        // attachments are resolved against a private copy on this host.
        const a=ws.account,previous=a.profile,next=Career.normalize(previous);
        const result=Raid.trade(next,msg.cmd);
        if(!result?.ok)return profileMessage(ws,result?.message||'交易无效',null,false);
        a.profile=next;
        try{profiles.write(a)}
        catch{a.profile=previous;return profileMessage(ws,'主机写入失败，交易已撤销',null,false)}
        Object.assign(previous,next);
        a.profile=previous;
        if(seat?.ready){seat.ready=false;broadcastLobby()}
        return profileMessage(ws,result.message,null,true);
      }
      if(!['upgrade','equip'].includes(msg.action)||typeof msg.item!=='string')return;
      const p=ws.account.profile,next=Career.normalize(p);
      if(!Career[msg.action](next,msg.item))return profileMessage(ws,'等级、图纸或补给券不足');
      const previous={...p};
      Object.assign(p,next);
      try{profiles.write(ws.account)}
      catch{Object.assign(p,previous);return profileMessage(ws,'主机写入失败，已退回本次消耗')}
      if(seat?.ready){seat.ready=false;broadcastLobby()}
      return profileMessage(ws, Career.items[msg.item].name+(msg.action==='equip'?' 已装备':' 已升至 '+p.gear[msg.item]+' 级'));
    }
    if (!seat&&msg.type==='recent'&&ws.onHost){
      if(ws.listedAt>Date.now()-1500)return;
      ws.listedAt=Date.now();
      try{send(ws,{type:'recent',list:storage.recent()})}
      catch{error('save','无法读取主机存档目录')}
      return;
    }
    if (msg.type === 'leave') {
      cancelOffer(ws);
      if (seat) {
        ws.seat = null;
        release(seat);
      }
      return send(ws, { type: 'left' });
    }
    if (!seat && msg.type === 'resume') {
      const saved = tokens.get(msg.token);
      if (!saved) return error('expired', '重连已过期，请重新加入');
      cancelOffer(ws);
      return attach(ws, saved);
    }
    if (!seat && msg.type === 'select') {
      if (!teams.has(msg.code)) return error('missing', '该小队已解散，可以重新组队');
      ws.selected = msg.code;
      ws.previousLobby = '';
      sendLobby(ws);
      return;
    }
    if(!seat&&msg.type==='substitute'){
      const offer=ws.offer;
      if(!offer||offer.request)return;
      const slot=offer.slots.find(p=>p.id===msg.id);
      if(!slot){cancelOffer(ws);return error('substitute','已取消席位选择')}
      if(!offer.team)return handle(ws,offer.msg,{team:null,slot});
      const captain=leader(offer.team);
      if(!captain)return cancelOffer(ws,'队长暂时离线，请稍后重试');
      offer.chosen=slot;
      offer.request=randomBytes(12).toString('hex');
      send(captain.ws,{type:'review',request:offer.request,name:offer.name,slot});
      return send(ws,{type:'requested'});
    }
    if(seat&&msg.type==='review'&&leader(team)===seat){
      const guest=[...room.clients].find(c=>c.offer?.team===team&&c.offer.request&&c.offer.request===msg.request);
      if(!guest)return error('substitute','替补申请已过期');
      if(msg.allow!==true)return cancelOffer(guest,'队长保留了原席位');
      const offer=guest.offer;
      return handle(guest,offer.msg,{team,slot:offer.chosen});
    }
    if (!seat && (msg.type === 'join'||msg.type==='load')) {
      cancelOffer(ws);
      if(activeAccount(ws.account))return error('profile','该成长档案已在队伍中，请回到原页面或使用另一台设备');
      let selected;
      if(msg.type==='load'){
        const code=Checkpoint.normal(msg.archive);
        if(!Checkpoint.valid(code))return error('save','请检查 12 位存档码');
        selected=[...teams.values()].find(t=>t.archive?.code===code);
        if(!selected){
          if(teams.size>=16)return error('limit','小队数量已达上限');
          try{selected=createTeam(storage.read(code,msg.dawn===true))}
          catch{return error('save','这台主机找不到可用的存档，请检查存档码和所选进度')}
        }else if(ended(selected.game))return error('save','原小队正在结算，请先返回首页再读档');
      }else{
        if (msg.code && !teams.has(msg.code)) return error('missing', '该小队已解散，可以重新组队');
        if (msg.create === true && teams.size >= 16) return error('limit', '小队数量已达上限');
        selected = msg.create === true ? createTeam() : teams.get(msg.code) || choose(ws) || createTeam();
      }
      const { game, seats } = selected;
      if((seats.size?game.mode:msg.mode)==='raid'&&!selected.pending){
        if(game.port&&game.phase==='playing'&&Match.clock(game).closed)
          return error('sealed','封锁前 90 秒停止增援，装备未扣除。请另建小队或等待返航');
        if(!ws.account){
          if(!seats.size)teams.delete(selected.code);
          return error('profile','搜打撤需要先连接个人档案');
        }
        if(game.phase!=='lobby'&&(game.alreadyVisited?.(ws.account)||!Raid.canJoin(game,ws.account.profile)))
          return error('profile','本次行动已出战过，请等待小队返航或另建小队');
      }
      if (seats.size >= MAX_PLAYERS) return error('full', '小队已满，最多 4 人');
      if (ended(game)) return error('ended', '小队正在结算，请稍后加入');
      const name = typeof msg.name === 'string' ? Array.from(msg.name.replace(
        /[<>\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '').trim()).slice(0, 12).join('') : '';
      const token = randomBytes(24).toString('hex');
      const role = typeof msg.role === 'string' && Object.hasOwn(Game.ROLES, msg.role) ? msg.role : 'assault';
      const reserve=selected.reserve;
      // Legacy anonymous hosts can only match a unique name when the
      // connection also knows the private code. Nicknames alone never grant a seat.
      const code=selected.archive?.code;
      const legacy=!ws.account&&code&&(Checkpoint.normal(msg.archive)===code||ws.memberCode===code);
      const same=legacy?reserve.filter(p=>!p.crewId&&p.name===name):[];
      let prior=reserve.find(p=>p.crewId&&p.crewId===ws.account?.profile.crewId)||
        (same.length===1?same[0]:null);
      if(!prior&&reserve.length){
        const spare=reserve.length+seats.size<MAX_PLAYERS;
        const target=approved?.slot;
        if(target&&(approved.team===selected||!approved.team&&!seats.size)){
          prior=reserve.find(p=>p.id===target.id&&p.name===target.name&&p.role===target.role);
          if(!prior&&!(target.fresh&&spare)){
            if(!seats.size)teams.delete(selected.code);
            return error('substitute','席位已变化，请重新选择');
          }
        }else{
          if(!seats.size)teams.delete(selected.code);
          const slots=reserve.map(preview);
          if(spare)slots.push({id:'new',fresh:true,name:name||'新队员',role});
          ws.offer={team:seats.size?selected:null,msg:seats.size?{...msg,type:'join',code:selected.code}:msg,name:name||'新队员',slots,
            timer:setTimeout(()=>cancelOffer(ws,'席位选择已过期，请重新加入'),45000)};
          ws.offer.timer.unref?.();
          send(ws,{type:'roster',slots,captain:!seats.size});
          return;
        }
      }else if(!prior&&approved&&!approved.slot.fresh)return error('substitute','原席位已有人归队');
      // IDs of saved players survive host restarts. Fresh endless recruits
      // use a separate namespace so abandoned tower ownership stays intact.
      const id=prior?.id||(selected.archive?'r'+randomBytes(8).toString('hex'):String(++serial));
      if(prior){
        reserve.splice(reserve.indexOf(prior),1);
        prior.crewId=owner(ws.account);
        prior.connected=true;prior.reconnecting=false;
        if(!selected.pending)game._applyUpgrades(prior);
        game.players.push(prior);
        game._checkVotes();
      }else if (!game.add(id, name || '玩家' + id, role)) return error('full', '小队已满，最多 4 人');
      else if(reserve.length){
        const p=game.players.find(q=>q.id===id);
        p.slot=[0,1,2,3].find(i=>!reserve.some(q=>q.slot===i)&&!game.players.some(q=>q!==p&&q.slot===i));
      }
      // Quick start never bypasses an existing squad's ready check.
      if(!seats.size&&!selected.pending)game.freeRaid=true;
      if (!seats.size && game.phase === 'lobby'&&!selected.pending) {
        if(typeof msg.mode==='string'&&Object.hasOwn(Game.MODES,msg.mode))game.mode=msg.mode;
        game.sortie=game.mode==='raid'?(raidStage(msg.sortie)?msg.sortie:1):
          game.mode==='survival'&&ws.account&&Campaign.allowed(ws.account.profile,msg.sortie)?msg.sortie:0;
        game.difficulty = msg.difficulty === 'nightmare' ? 'nightmare' : 'normal';
        if (msg.wait !== true) startTeam(selected,ws.account);
      }
      const joined = { id, token, ready: false, team: selected,account:ws.account };
      game.admit?.(game.players.find(p=>p.id===id),ws.account);
      bindCareer(joined);
      tokens.set(token, joined);
      seats.set(token, joined);
      return attach(ws, joined);
    }
    if (seat && game.phase === 'lobby') {
      const captain = leader(team) === seat;
      if(team.pending&&['role','mode','difficulty','sortie'].includes(msg.type))return error('save','续玩保留存档中的职业与难度');
      switch (msg.type) {
        case 'claim': {
          if(!team.pending)return error('save','仅续玩集结时可更换席位');
          if(!captain)return error('leader','仅队长可以确认更换存档席位');
          const i=team.reserve.findIndex(p=>p.id===msg.id);
          if(i<0)return error('save','这个席位已有人选择');
          const j=game.players.findIndex(p=>p.id===seat.id);
          Career.unbind(game,seat.id);
          [team.reserve[i],game.players[j]]=[game.players[j],team.reserve[i]];
          team.reserve[i].crewId=null;
          game.players[j].crewId=owner(seat.account);
          game.players[j].connected=true;game.players[j].reconnecting=false;
          seat.id=game.players[j].id;
          bindCareer(seat);
          seat.ready=false;
          send(ws,{type:'claimed',id:seat.id});
          break;
        }
        case 'role':
          if (typeof msg.role === 'string' && Object.hasOwn(Game.ROLES, msg.role)) {
            game.setRole(seat.id, msg.role);
            seat.ready = false;
          }
          break;
        case 'ready':
          seat.ready = msg.ready === true;
          break;
        case 'mode':
          if(!captain)return error('leader','由队长选择模式');
          if(typeof msg.mode==='string'&&Object.hasOwn(Game.MODES,msg.mode)&&game.mode!==msg.mode){
            if(msg.mode==='raid'&&[...team.seats.values()].some(s=>!s.account))
              return error('profile','队员须连接成长档案才能进入搜打撤');
            game.mode=msg.mode;
            game.sortie=game.mode==='raid'?1:0;
            resetReady(team);
          }
          break;
        case 'sortie':
          if(!captain)return error('leader','由队长选择关卡');
          if(!ws.account||!(game.mode==='raid'?raidStage(msg.id):game.mode==='survival'&&Campaign.allowed(ws.account.profile,msg.id)))
            return error('profile','通关上一关后，队长可带队出发');
          if(game.sortie!==msg.id){game.sortie=msg.id;resetReady(team)}
          break;
        case 'difficulty':
          if (!captain) return error('leader', '由队长选择难度');
          if (['normal', 'nightmare'].includes(msg.difficulty) && game.difficulty !== msg.difficulty) {
            game.difficulty = msg.difficulty;
            resetReady(team);
          }
          break;
        case 'dismiss': {
          if(!captain)return error('leader','由队长管理掉线席位');
          const absent=[...team.seats.values()].find(s=>s.id===msg.id&&!s.ws);
          if(!absent)return error('waiting','队员已重连或离队');
          return release(absent);
        }
        case 'launch':
          if (!captain) return error('leader', '由队长带队出发');
          if(blocked(team))
            return error('waiting','有队员正在重连，请等他归队或离队后出发');
          if ([...team.seats.values()].some(s => s !== seat && s.ws && !s.ready))
            return error('waiting', '还有队友未准备');
          if(team.pending&&!game.players.some(p=>p.hp&&p.connected))return error('save','需要一名仍站立的队员归队，或从清晨存档继续');
          resetReady(team);
          startTeam(team);
          break;
        default: return;
      }
      broadcastLobby();
      return;
    }
    if(seat&&msg.type==='save'){
      if(!team.archive||!Checkpoint.live(game))return error('save','先在无尽围城建好据点');
      if(msg.close===true&&leader(team)!==seat)return error('leader','仅队长可以保存并结束本次联机');
      if(msg.close!==true&&team.lastManual>Date.now()-1200)return error('save','刚刚保存过，请稍后再试');
      team.lastManual=Date.now();
      if(saveTeam(team,true)&&msg.close===true)retire(team);
      return;
    }
    if (seat && msg.type === 'input') {
      const axis = v => Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0;
      const location = Number.isFinite(msg.px) && Number.isFinite(msg.py)
        ? { px: msg.px, py: msg.py } : {};
      game.input(seat.id, {
        mx: axis(msg.mx), my: axis(msg.my), ax: axis(msg.ax), ay: axis(msg.ay),
        zone:msg.zone,zoneTarget:msg.zoneTarget,
        wideAim:msg.wideAim===true,cancelFire:msg.cancelFire===true,
        assist: msg.assist === true, fire: msg.fire === true, reload: msg.reload === true,
        search:msg.search===true, swap:msg.swap===true, kit:msg.kit===true, give:msg.give===true, pass:msg.pass===true,
        build:msg.build,order:msg.order,chest:Number.isSafeInteger(msg.chest)?msg.chest:undefined,
        raid:msg.raid&&typeof msg.raid==='object'&&!Array.isArray(msg.raid)?msg.raid:undefined,
        tactic:msg.tactic===true, fabricate:msg.fabricate===true, support:msg.support===true, fortify:msg.fortify===true,
        skill: msg.skill === true, dash: msg.dash === true, ping: msg.ping === true, ...location,
        vote: typeof msg.vote === 'string' && msg.vote.length <= 32 ? msg.vote : ''
      });
      seat.lastInput = Date.now();
      return;
    }
    if (seat && msg.type === 'regroup') {
      if (ended(game)) {
        team.archive=null;team.reserve=[];
        game.regroup();
        resetReady(team);
        broadcastLobby();
      }
      return;
    }
    if (seat && msg.type === 'replay') {
      if (ended(game)) {
        if(game.mode==='raid'){game.regroup();resetReady(team)}
        else startTeam(team);
        broadcastLobby();
      }
      return;
    }
    error('invalid', '请先加入小队');
  }
  room.on('connection', (ws, req) => {
    ws.onHost=req.socket.remoteAddress==='127.0.0.1';
    let rate = 0, start = Date.now();
    ws.page = req.headers['sec-fetch-mode'] === 'websocket' || /^Mozilla\//.test(req.headers['user-agent'] || '');
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => ws.terminate());
    ws.on('message', (bytes, binary) => {
      if (ws.readyState !== 1) return;
      if (Date.now() - start >= 1000) { start = Date.now(); rate = 0; }
      if (binary || ++rate > 180) return ws.close(1008);
      let msg;
      try { msg = JSON.parse(bytes.toString()); } catch { return ws.close(1007); }
      if (msg && typeof msg === 'object') handle(ws, msg);
    });
    ws.on('close', () => {
      cancelOffer(ws);
      const seat = ws.seat;
      if (!seat) return;
      const { game } = seat.team;
      if(![...seat.team.seats.values()].some(s=>s!==seat&&s.ws))saveTeam(seat.team);
      seat.ws = null;
      seat.until=Date.now()+graceMs;
      seat.ready = false;
      game.input(seat.id, {});
      game.setConnected(seat.id, false,true);
      broadcastLobby();
      seat.timer = setTimeout(() => release(seat), graceMs);
      seat.timer.unref?.();
    });
    send(ws, lobby(ws));
  });
  const heartbeat = setInterval(() => {
    for (const ws of room.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
  }, 4000);
  let even = false,nextDirectory=0;
  const tick = setInterval(() => {
    even = !even;
    const now = Date.now();
    if(now>=nextDirectory){
      nextDirectory=now+1000;
      for(const ws of room.clients)if(!ws.seat||[...ws.seat.team.seats.values()].some(s=>!s.ws))sendLobby(ws);
    }
    matches.prepare(.02);
    const publish=[];
    for (const team of teams.values()) {
      const { game, seats } = team;
      if (game.phase === 'lobby') continue;
      let connected = false;
      for (const seat of seats.values()) {
        if (!seat.ws) continue;
        connected = true;
        if (seat.lastInput && now - seat.lastInput > 800) {
          seat.lastInput = 0;
          game.input(seat.id, {});
        }
      }
      if (!connected&&!Match.shared(game)) continue;
      game.step(.02);
      if(connected)publish.push(team);
    }
    // Publish only after all squads' damage and rescue passes have finished.
    for(const team of publish){
      const {game,seats}=team;
      if(team.archive&&!(team.retryAt>game.t)&&Checkpoint.due(game,team.archive.meta))saveTeam(team);
      if (!even) continue;
      if (team.phase !== game.phase || team.wave !== game.wave) {
        team.phase = game.phase;
        team.wave = game.wave;
        broadcastLobby();
      }
      // Idle result screens need only an occasional refresh.
      if (ended(game) && now - team.lastResult < 500) continue;
      team.lastResult = ended(game) ? now : 0;
      const snapshot=game.snapshot();
      for(const seat of seats.values())if(!seat.ws){
        const p=snapshot.players.find(q=>q.id===seat.id);
        if(p?.reconnecting)p.grace=Math.max(0,Math.ceil((seat.until-now)/1000));
      }
      publishSnapshot(team,snapshot);
    }
  }, 20);
  server.on('close', () => {
    clearInterval(heartbeat);
    clearInterval(tick);
    for (const seat of tokens.values()) clearTimeout(seat.timer);
    for (const ws of room.clients)cancelOffer(ws);
    room.close();
  });
  return room;
}


attach.wire={diff,patch,publishSnapshot};
attach.mission=MISSION;
if(node)module.exports=attach;
else globalThis.attachHost=attach;
})();
