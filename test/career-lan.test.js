'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {setTimeout:delay}=require('node:timers/promises');
const {host}=require('../server.js');
const {WebSocket}=require('../vendor/ws');
const Game=require('../public/game.js');
const Terrain=require('../public/terrain.js');
const store=require('../career-store.js');

async function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'outbreak-career-lan-'));
  let seed=177;
  const game=new Game(()=>(seed=seed*16807%2147483647)/2147483647,'survival');
  const {server,room,local}=await host({port:0,archiveDir:dir,game});
  t.after(async()=>{
    for(const ws of room.clients)ws.terminate();
    await new Promise(resolve=>server.close(resolve));
    fs.rmSync(dir,{recursive:true,force:true});
  });
  async function connect(key){
    const socket=new WebSocket(local.replace('http:','ws:')+'/ws',{origin:local});
    const history=[],q=[];
    socket.on('message',data=>{
      const m=JSON.parse(data);
      history.push(m);
      q.push(m);
    });
    const send=(type,msg)=>socket.send(JSON.stringify({type,...msg}));
    const get=async(type,test=()=>true)=>{
      for(let limit=Date.now()+4000;Date.now()<limit;){
        const i=q.findIndex(m=>m.type===type&&test(m));
        if(i>=0)return q.splice(i,1)[0];
        await delay(8);
      }
      assert.fail('missing '+type+' '+JSON.stringify(q.filter(m=>m.type==='error')));
    };
    await get('lobby');
    if(key===false)return {get,send,history,socket};
    send('career',{key,profile:{credits:999,cleared:4}});
    const a=await get('career');
    assert(!('receipts' in a.profile));
    return {get,send,history,socket,key:a.key,profile:a.profile};
  }
  const current=()=>[...room.clients].find(ws=>ws.seat)?.seat.team.game;
  return {connect,game,dir,current};
}

test('private LAN career rejects forged progress and duplicate seats, resumes with its seat',async t=>{
  const {connect,game,dir}=await fixture(t);
  const a=await connect('a'.repeat(48));
  assert.notEqual(a.key,'a'.repeat(48));
  assert.equal(a.profile.credits,0);assert.equal(a.profile.cleared,0);
  a.send('career',{action:'upgrade',item:'plating',credits:999});
  const denied=await a.get('career',m=>m.message);
  assert.equal(denied.profile.gear.plating,0);
  a.send('join',{name:'甲',wait:true,sortie:4});
  const seat=await a.get('joined');
  assert.equal(game.sortie,0);
  const b=await connect(a.key);
  assert.equal(b.key,a.key);
  b.send('join',{create:true});
  assert.equal((await b.get('error')).code,'profile');
  assert.equal(game.players.length,1);
  a.socket.close();
  const next=await connect(false);
  next.send('resume',{token:seat.token});
  assert.equal((await next.get('joined')).id,seat.id);
  assert.equal((await next.get('career')).key,a.key);
  next.send('leave');
  await next.get('left');
  b.send('join',{wait:true,sortie:1});
  await b.get('joined');
  assert.equal(game.sortie,1);
  assert.deepEqual(fs.readdirSync(dir),[]);
});

test('LAN mission drops a server-owned crate, pays each teammate privately, unlocks the next sortie',async t=>{
  const {connect,game:g,dir}=await fixture(t);
  const [a,b,watch]=await Promise.all([connect(),connect(),connect(false)]);
  a.send('join',{name:'队长',wait:true});const p=await a.get('joined');
  b.send('join',{name:'同伴',wait:true});const q=await b.get('joined');
  b.send('sortie',{id:1});assert.equal((await b.get('error')).code,'leader');
  a.send('sortie',{id:2});assert.equal((await a.get('error')).code,'profile');
  b.send('ready',{ready:true});
  await a.get('lobby',m=>m.players.some(x=>x.ready));
  a.send('sortie',{id:1});
  const lobby=await a.get('lobby',m=>m.sortie===1);
  assert(!lobby.players.some(x=>x.ready));
  b.send('ready',{ready:true});
  await a.get('lobby',m=>m.sortie===1&&m.players.some(x=>x.ready));
  a.send('launch');
  const {state}=await a.get('state');
  assert.equal(state.sortie,1);
  assert.equal(state.players[0].run.gear,'falcon');
  a.send('career',{action:'upgrade',item:'plating'});
  assert.equal((await a.get('career',m=>m.message)).profile.gear.plating,0);
  // Isolate the first loot room and extraction. The real host simulates
  // both objectives, verifies chest distance, and sends awards over /ws.
  const room=Terrain.rooms.find(r=>r.id===g.station.room);
  assert.equal(g.station.kind,'loot');
  g.zombies=[];g.spawnDelay=g.incidentIn=g.nextFlank=999;
  g.plan=[g.plan[0],{kind:'extract'}];
  const operator=g.players[0];
  operator.x=room.cache.x;operator.y=room.cache.y;
  g.loot.find(v=>v.room===g.station.room).opened=true;
  const s=(await b.get('state',m=>m.state.chests.length)).state;
  const chest=s.chests[0];
  b.send('input',{chest:chest.id,credits:100});
  const remote=(await b.get('state',m=>m.state.t>s.t+.15)).state;
  assert(!remote.chests[0].armed);
  a.send('input',{chest:chest.id});
  await b.get('state',m=>m.state.chests[0]?.armed);
  g.step(1.4);
  const opened=(await a.get('state',m=>m.state.players[0].run.chests===1)).state;
  assert(!opened.chests.length);
  assert(opened.players.every(x=>x.run.cargo===chest.credits));
  for(const pl of g.players){pl.x=g.station.x;pl.y=g.station.y}
  g.station.progress=.99999;
  for(const [client,id] of [[a,p.id],[b,q.id]]){
    const {key,profile,award}=await client.get('career',m=>m.award);
    assert.equal(award.id,id);assert.equal(award.cleared,1);
    assert.equal(key,client.key);
    assert.equal(profile.credits,12+40+15+chest.credits);
    assert.equal(profile.chests,1);assert.equal(profile.wins,1);
    assert.equal(store(dir).open(key).profile.credits,profile.credits);
  }
  await b.get('state',m=>m.state.phase==='won');
  a.send('regroup');
  await a.get('lobby',m=>m.phase==='lobby'&&m.wave===0&&m.sortie===1);
  a.send('sortie',{id:2});await b.get('lobby',m=>m.sortie===2);
  b.send('career',{action:'upgrade',item:'plating'});
  await b.get('career',m=>m.profile.gear.plating===1);
  b.send('career',{action:'equip',item:'plating'});
  await b.get('career',m=>m.profile.equipped==='plating');
  assert.equal(store(dir).open(b.key).profile.equipped,'plating');
  assert(!JSON.stringify(a.history).includes(b.key));
  assert(!JSON.stringify(b.history).includes(a.key));
  assert(!watch.history.some(m=>m.type==='career'||m.type==='state'));
  assert(!JSON.stringify(watch.history).includes(a.key));
  assert(!JSON.stringify(watch.history).includes(b.key));
});

test('claiming a different endless survivor transfers the field kit but pays the current account',async t=>{
  const {connect,game:g,dir,current}=await fixture(t);
  const a=await connect(),b=await connect();
  a.send('join',{name:'甲',mode:'endless',role:'engineer'});const one=await a.get('joined');
  b.send('join',{name:'乙',role:'guard'});const two=await b.get('joined');
  a.send('input',{build:{op:'core',x:1984,y:1280}});
  const {meta}=await a.get('saved');
  for(const [i,p] of g.players.entries())p.run.pending=p.run.cargo=i?22:8;
  a.send('save',{close:true});
  await Promise.all([a.get('suspended'),b.get('suspended')]);
  const record=fs.readFileSync(path.join(dir,meta.code+'.json'),'utf8');
  assert(!record.includes(a.key)&&!record.includes(b.key)&&!record.includes('receipts'));
  a.send('load',{name:'甲',archive:meta.code});await a.get('joined');
  a.send('claim',{id:two.id});
  assert.equal((await a.get('claimed')).id,two.id);
  b.send('join',{name:'甲'});
  const preview=await b.get('roster');
  assert(preview.slots.some(s=>s.id===one.id));
  b.send('substitute',{id:one.id});
  const request=await a.get('review');
  assert.equal(request.slot.id,one.id);
  a.send('review',{request:request.request,allow:true});
  assert.equal((await b.get('joined')).id,one.id);
  b.send('ready',{ready:true});
  await a.get('lobby',m=>m.restoring&&m.players.some(x=>x.ready));
  a.send('launch');
  const h=current();
  await a.get('state',m=>m.state.players.some(p=>p.id===two.id&&p.run.cargo===22));
  h.camp.left=.01;h.step(.02);
  h.zombies=[];h.camp.nextRaid=h.spawnDelay=h.incidentIn=999;
  h.camp.left=.01;h.step(.02);
  for(const [client,id,credits] of [[a,two.id,23],[b,one.id,16]]){
    const message=await client.get('career',m=>m.award);
    assert.equal(message.award.id,id);assert.equal(message.key,client.key);
    assert.equal(message.profile.credits,credits);assert(!('receipts' in message.profile));
    const restored=store(dir).open(client.key).profile;
    assert.equal(restored.credits,credits);assert.equal(restored.receipts[0].day,1);
  }
});
