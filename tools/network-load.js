'use strict';
// Same host, clients, duration and input pattern for both transports. Only
// state payload bytes count. Timings include local WS and patch application,
// not GPU display time, packet loss or a physical Wi-Fi round trip.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const {WebSocket}=require('../vendor/ws');
const {host}=require('../server.js');
const {wire,mission}=require('../public/room.js');
const Game=require('../public/game.js');
const T=require('../public/terrain.js');

async function trial(delta){
  let seed=97430;
  const archiveDir=fs.mkdtempSync(path.join(os.tmpdir(),'outbreak-traffic-'));
  const game=new Game(()=>(seed=seed*16807%2147483647)/2147483647);
  const {server,room,local}=await host({game,archiveDir,port:0});
  const clients=[];
  let sample=null;
  async function open(){
    const ws=new WebSocket(local.replace('http:','ws:')+'/ws',{origin:local});
    const c={ws,send:(type,data)=>ws.send(JSON.stringify({type,mission,mapWidth:T.W,...data}))};
    clients.push(c);
    c.wait=async check=>{
      for(let deadline=Date.now()+4000;Date.now()<deadline;){
        if(check())return;
        await delay(5);
      }
      assert.fail('missing '+check);
    };
    ws.on('message',bytes=>{
      const msg=JSON.parse(bytes);
      if(msg.type==='error')throw Error(msg.message);
      if(!['state','delta'].includes(msg.type)){c[msg.type]=msg;return}
      if(msg.type==='delta')assert.equal(msg.seq,c.seq+1);
      const before=c.state;
      c.state=msg.type==='state'?msg.state:wire.patch(c.state,msg.d);
      c.seq=msg.seq;
      if(!sample||!before)return;
      sample.bytes+=bytes.length;sample.frames++;
      const p=c.state.players.find(p=>p.id===c.joined.id);
      const q=before.players.find(q=>q.id===p.id);
      const dt=c.state.t-before.t;
      if(dt<0||q&&Math.hypot(p.x-q.x,p.y-q.y)>Math.max(24,dt*440))sample.jumps++;
      if(c.pending&&p.zone===c.zone){
        sample.latency.push(performance.now()-c.pending);
        c.pending=0;
      }
    });
    await c.wait(()=>c.lobby);
    c.send('career',{delta});
    await c.wait(()=>c.career);
    return c;
  }
  async function measure(label,firing=false){
    const start=performance.now(),s=sample={bytes:0,frames:0,jumps:0,latency:[]};
    let flip=false;
    const interval=firing&&setInterval(()=>{
      flip=!flip;
      for(const c of clients){
        c.zone=flip?'head':'body';
        c.pending=performance.now();
        c.send('input',{fire:true,assist:true,zone:c.zone,my:flip?.35:-.35});
      }
    },280);
    await delay(4200);
    if(interval)clearInterval(interval);
    sample=null;
    const seconds=(performance.now()-start)/1000;
    s.latency.sort((a,b)=>a-b);
    const data={transport:delta?'delta':'full',label,clients:clients.length,
      Mbps:+(8e-6*s.bytes/seconds).toFixed(2),fps:+(s.frames/seconds/clients.length).toFixed(1),jumps:s.jumps};
    if(firing){
      data.probes=s.latency.length;
      assert(s.latency.length>100);
      for(const pct of [50,95])data['p'+pct+'ms']=+s.latency[Math.floor(s.latency.length*pct/100)].toFixed(1);
    }
    console.log(JSON.stringify(data));
  }
  try{
    for(let i=0;i<4;i++){
      const lead=await open();
      lead.send('join',{mode:'raid',wait:true,create:true,name:'lead'+i,role:'guard'});
      await lead.wait(()=>lead.joined&&lead.lobby.leader===lead.joined.id);
      for(let j=1;j<4;j++){
        const c=await open();
        c.send('join',{mode:'raid',wait:true,code:lead.lobby.code,name:i+'p'+j,role:'guard'});
        await c.wait(()=>c.joined);
        c.send('ready',{ready:true});
      }
      await lead.wait(()=>lead.lobby.players.filter(p=>p.ready).length===3);
      lead.send('launch');await lead.wait(()=>lead.state);
      if(!i)await measure('one team');
    }
    assert.equal(clients.at(-4).state.port.squads,4);
    await measure('four teams');
    await measure('held fire 1',true);
    await measure('held fire 2',true);
  }finally{
    for(const c of clients)c.ws.terminate();
    for(const ws of room.clients)ws.terminate();
    await new Promise(ok=>server.close(ok));
    fs.rmSync(archiveDir,{recursive:true,force:true});
  }
}
trial(0).then(()=>trial(1)).catch(e=>{console.error(e);process.exitCode=1});
