// Pages ships the same room runtime as the LAN host. Only a deliberate
// online session needs a signaling service. No microphone or camera is used.
;(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const site=location.protocol!=='file:'&&(location.hostname.endsWith('.github.io')||
    document.documentElement.dataset.hosting==='pages');
  const query=new URLSearchParams(location.search);
  const hex=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),v=>v.toString(16).padStart(2,'0')).join('');
  const check=k=>/^[a-f0-9]{10}$/.test(k);
  const hosting=site&&query.get('host')==='1';
  function hostId(){
    let id='';
    try{id=localStorage.getItem('dock-host');if(check(id))return id}catch{}
    id=hex(5);
    try{localStorage.setItem('dock-host',id)}catch{}
    return id;
  }
  const room=hosting?hostId():site&&check(query.get('room'))?query.get('room'):'';
  const online=!!room;
  const prefix='dock12-'+room+'-';
  const url=new URL(location.pathname,location.origin==='null'?'https://localhost':location.origin);
  let api,peer,serverRoom,service,status='正在连接配对服务…',connected=false;
  function read(key){
    try{return JSON.parse(localStorage.getItem(prefix+key))}catch{return null}
  }
  function write(key,v){
    const raw=JSON.stringify(v);
    localStorage.setItem(prefix+key,raw);
    if(localStorage.getItem(prefix+key)!==raw)throw Error('storage');
  }
  function stores(){
    const cache=new Map();
    return {
      randomInt:(min,max)=>min+Math.floor(Math.random()*(max-min)),
      randomBytes:n=>({toString:()=>hex(n)}),version:'14.0.0',
      profiles:{
        open(key){
          if(typeof key!=='string'||!/^[0-9a-f]{48}$/.test(key))key=hex(24);
          if(cache.has(key))return cache.get(key);
          const account={key,profile:Career.normalize(read('profile-'+key)||Career.fresh())};
          cache.set(key,account);return account;
        },
        write(a){write('profile-'+a.key,a.profile)}
      },
      storage:{
        create:()=>({code:hex(6).toUpperCase()}),
        read(code,dawn){
          const file=read('save-'+code);
          const game=Checkpoint.restore(file,code,dawn);
          return {game,archive:{code,file,meta:(dawn?file.dawn:file).meta}};
        },
        write(team){
          const a=team.archive;
          const file=Checkpoint.record(team.game,a.code,team.reserve,a.file);
          write('save-'+a.code,file);a.file=file;a.meta=file.meta;
          try{write('index',[a.meta,...(read('index')||[]).filter(m=>m.code!==a.code)].slice(0,32))}catch{}
          return a.meta;
        },
        recent:()=>read('index')||[]
      }
    };
  }
  const emitter=()=>{
    const events={};
    return {on(k,fn){events[k]=fn},emit(k,...args){events[k]?.(...args)}};
  };
  function start(){
    const server=emitter();
    serverRoom=Object.assign(emitter(),{clients:new Set(),close(){}});
    attachHost(server,serverRoom,stores());
    addEventListener('pagehide',e=>{if(!e.persisted)server.emit('close')});
  }
  function accept(link,own=false){
    if(serverRoom.clients.size>=16)return link.close();
    const sock=Object.assign(emitter(),{
      readyState:1,
      send:data=>link.send(data),
      ping(){if(link.open)this.emit('pong')},
      terminate(){this.close()},
      close(code){
        if(this.readyState!==1)return;
        this.readyState=3;serverRoom.clients.delete(this);
        this.emit('close');link.close(code);
      }
    });
    Object.defineProperty(sock,'bufferedAmount',{get:()=>link.dataChannel?.bufferedAmount||0});
    serverRoom.clients.add(sock);
    link.on('data',data=>{
      if(typeof data!=='string'||data.length>1024)return sock.close(1008);
      sock.emit('message',data,false);
    });
    link.on('close',()=>sock.close());link.on('error',()=>sock.close());
    serverRoom.emit('connection',sock,{headers:{'sec-fetch-mode':'websocket'},socket:{remoteAddress:own?'127.0.0.1':'peer'}});
  }
  function notice(text){
    status=text;
    if($('webState'))$('webState').textContent=text;
    if($('onlinePanel').hidden&&api)api.toast(text,4300);
  }
  function load(file){
    return new Promise((ok,fail)=>{
      const s=document.createElement('script');s.src=file+'?v=14.0.0';s.onload=ok;s.onerror=fail;
      document.head.append(s);
    });
  }
  async function signal(){
    if(!window.Peer)await load('peerjs.min.js');
    const id='dock07-raid12-'+room;
    return new Promise((ok,fail)=>{
      const p=peer=new Peer(hosting?id:undefined,{secure:true,debug:0});
      const timer=setTimeout(()=>fail(Error('timeout')),12000);
      p.on('connection',link=>{
        if(!hosting||link.label!=='outbreak-v12')return link.close();
        link.on('open',()=>accept(link));
      });
      p.on('open',()=>{
        clearTimeout(timer);connected=true;
        notice(hosting?'房间已开放 · '+room.toUpperCase():'已连接配对服务');
        ok(p);
      });
      p.on('disconnected',()=>{connected=false});
      p.on('error',e=>{
        clearTimeout(timer);
        if(e.type==='peer-unavailable')notice('找不到房主。请确认房间码和房主页面。');
        if(!connected)fail(e);
      });
    });
  }
  function serviceReady(){
    if(!service){
      service=signal().catch(e=>{
        service=null;connected=false;
        peer?.destroy();
        notice(e.type==='unavailable-id'?'房间已在另一个页面打开，请返回原窗口。':'配对服务不可用。可重试或退出联机，直接单人游玩。');
        throw e;
      });
    }else if(peer?.disconnected&&!peer.destroyed)peer.reconnect();
    return service;
  }
  function socket(){
    const s={readyState:0,send(data){if(s.readyState===1)link.send(data)},
      close(code){if(s.readyState===3)return;s.readyState=3;link?.close();s.onclose?.({code})}};
    let link;
    queueMicrotask(async()=>{
      if(hosting){
        if(!serverRoom)start();
        const loop=Object.assign(emitter(),{open:true,send:data=>queueMicrotask(()=>s.onmessage?.({data})),close:code=>s.close(code)});
        link={send:data=>queueMicrotask(()=>loop.emit('data',data)),close:()=>loop.emit('close')};
        accept(loop,true);s.readyState=1;s.onopen?.();
        serviceReady().catch(()=>{});
        return;
      }
      try{
        const p=await serviceReady();
        if(s.readyState===3)return;
        link=p.connect('dock07-raid12-'+room,{label:'outbreak-v12',reliable:true,serialization:'binary'});
        link.on('open',()=>{if(s.readyState!==0)return;notice('已加入网页房间 · '+room.toUpperCase());s.readyState=1;s.onopen?.()});
        link.on('data',data=>{if(typeof data==='string'&&data.length<=2000000)s.onmessage?.({data})});
        link.on('close',()=>s.close());link.on('error',()=>s.close());
        setTimeout(()=>{if(s.readyState===0){notice('未能直连，尝试同一 Wi-Fi 或局域网主机。');s.close()}},13000);
      }catch{setTimeout(()=>s.close(),5000)}
    });
    return s;
  }
  async function invite(code){
    const link=new URL(url);link.searchParams.set('room',room);if(code)link.searchParams.set('team',code);
    const b=document.createElement('button');b.textContent=link.href;
    b.onclick=async()=>{try{await navigator.clipboard.writeText(link.href);api.toast('邀请链接已复制')}catch{api.toast('请长按链接复制')}};
    $('addresses').append(b);
    $('inviteInfo').textContent='房间 '+room.toUpperCase()+' · 扫码后可加入同一队，或另建小队同场对抗。房主请保持游戏在前台。';
    try{
      if(!window.qrcode)await load('room-qr.js');
      const qr=qrcode(0,'M');qr.addData(link.href);qr.make();
      $('qr').innerHTML=qr.createSvgTag(6);
    }catch{api.toast('请直接分享邀请链接')}
  }
  function bind(handlers){
    api=handlers;
    if(!site)return;
    const btn=$('cloudLan');btn.hidden=false;
    btn.textContent=online?room.toUpperCase():'网页联机';
    btn.onclick=()=>{
      if(!api.canLeave())return api.toast('请先退出小队，或点邀请图标分享房间');
      api.dialog('onlinePanel','网页联机');
      const panel=$('onlinePanel');
      panel.innerHTML='<small>DOCK 07　 /　 PEER SESSION</small>'+
        (online?'<h3>房间　'+room.toUpperCase()+'</h3><p id="webState"></p><button id="webShare" class="primary">分享二维码和邀请链接</button><button id="webLeave">退出联机，返回单人大厅</button>':
        '<h3>在这台设备上开房</h3><p>房主保持网页在前台。好友扫码或输入房间码，可同队出发，也可另建小队在港区交锋。</p><button id="webHost" class="primary">创建或重开我的房间</button><form><input id="webCode" maxlength="10" placeholder="10 位房间码" autocomplete="off" aria-label="房间码"><button>加入房间</button></form>')+
        '<p>使用 PeerJS 公共服务配对，设备通过 WebRTC 直连。仅和信任的朋友分享房间码。仓库与存档保存在房主浏览器，和单人模式分开。网络受限时可使用局域网版。</p>';
      if(online){
        $('webState').textContent=status;
        $('webShare').onclick=api.share;
        $('webLeave').onclick=()=>location.assign(url);
        if(!connected)serviceReady().catch(()=>{});
      }else{
        $('webHost').onclick=()=>location.assign(url+'?host=1');
        panel.querySelector('form').onsubmit=e=>{
          e.preventDefault();
          const id=$('webCode').value.trim().toLowerCase();
          if(!check(id))return api.toast('请输入 10 位房间码');
          location.assign(url+'?room='+id);
        };
      }
    };
  }
  window.Outpost={static:site,online,room,hosting,socket,invite,bind};
})();
