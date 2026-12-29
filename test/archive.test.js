'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {setTimeout:delay}=require('node:timers/promises');
const {once}=require('node:events');
const Game=require('../public/game.js');
const cp=require('../public/checkpoint.js');
const {host}=require('../server.js');
const {WebSocket}=require('../vendor/ws');
const core={op:'core',x:1984,y:1280};

function temp(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'outbreak-test-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
async function session(t,archiveDir){
  const s=await host({port:0,archiveDir,graceMs:40});
  const close=async()=>{
    if(!s.server.listening)return;
    for(const ws of s.room.clients)ws.terminate();
    s.server.closeAllConnections();
    await new Promise(resolve=>s.server.close(resolve));
  };
  t.after(close);
  async function open(){
    const ws=new WebSocket(s.local.replace('http:','ws:')+'/ws',{origin:s.local});
    const q=[];
    ws.on('message',d=>q.push(JSON.parse(d)));
    const receive=async(type,match=()=>true)=>{
      const end=Date.now()+4000;
      while(Date.now()<end){
        const i=q.findIndex(m=>m.type===type&&match(m));
        if(i>=0)return q.splice(i,1)[0];
        await delay(8);
      }
      assert.fail('missing '+type+' '+JSON.stringify(q.filter(m=>m.type==='error')));
    };
    await receive('lobby');
    return {ws,q,receive,send:(type,data)=>ws.send(JSON.stringify({type,...data}))};
  }
  const room=()=>[...s.room.clients].find(ws=>ws.seat)?.seat.team;
  return {open,close,room,local:s.local};
}

test('endless snapshots preserve typed collections, ownership, active hazards and an independent dawn backup',()=>{
  const g=new Game(Math.random,'endless');
  g.add('1','甲','guard');g.start();
  const cmd=build=>{g.input('1',{build});g.step(.28)};
  cmd(core);
  const id='A1B2C3D4E5F6';
  const day=cp.record(g,id);
  cmd({...core,op:'research:tools'});
  g.camp.materials=40;
  for(const op of ['tower','upgrade','upgrade','specB'])cmd({op,x:2048,y:1216});
  g.camp.left=.01;g.step(.05);
  assert.equal(g.camp.phase,'night');
  const z=g.zombies[0];
  z.contributors=new Map([['1',g.t]]);
  z.charge={hits:new Set(['1']),x:z.x,y:z.y,ttl:.3};
  g.hazards.push({type:'blast',id:++g.serial,x:1984,y:1280,r:45,ttl:1,duration:1,damage:9});
  g.players[0].control.fire=true;
  const file=JSON.parse(JSON.stringify(cp.record(g,id,[],day)));
  const h=cp.restore(file,id);
  assert.equal(h.players[0].control.fire,false);
  assert(h.zombies[0].charge.hits.has('1'));assert(h.zombies[0].contributors.has('1'));
  assert.equal(h.camp.core,h.camp.buildings[0]);
  assert.deepEqual(h.hazards,g.hazards);
  assert.equal(h.camp.buildings[1].spec,'specB');
  assert.deepEqual(h.camp.tech,['tools']);
  assert.deepEqual(h.snapshot().camp,g.snapshot().camp);
  h.step(.2);
  const backup=cp.restore(file,id,true);
  assert.equal(backup.camp.phase,'day');assert.equal(backup.camp.buildings.length,1);
  assert(!cp.due(backup,day.meta));backup.t+=31;assert(cp.due(backup,day.meta));
  assert.throws(()=>cp.restore({...file,format:-1},id));
  assert.throws(()=>cp.restore(file,'B1B2C3D4E5F6'));
});

test('four clients save, restart the LAN host, return out of order and resume only after readiness',async t=>{
  const dir=temp(t),a=await session(t,dir);
  const guests=await Promise.all(Array.from({length:5},a.open));
  const names=['河岸','暮色','极光','深海'],roles=['guard','engineer','assault','medic'],ids=[];
  for(let i=0;i<4;i++){
    guests[i].send('join',{name:names[i],role:roles[i],mode:'endless',wait:true});
    ids.push((await guests[i].receive('joined')).id);
    if(i)guests[i].send('ready',{ready:true});
  }
  const lead=guests[0];
  await lead.receive('lobby',m=>m.count===4&&m.players.slice(1).every(p=>p.ready));
  lead.send('launch');
  const {game}=a.room();
  await lead.receive('state');
  lead.send('input',{build:core});
  const meta=(await lead.receive('saved')).meta;
  assert(cp.valid(meta.code));assert.equal(meta.crew.length,4);
  assert(!JSON.stringify(guests[4].q).includes(meta.code));
  assert.equal((await fetch(a.local+'/saves/'+meta.code+'.json')).status,404);
  guests[1].send('save',{close:true});
  assert.equal((await guests[1].receive('error')).code,'leader');
  assert.equal(game.players.length,4);
  for(const [i,p] of game.players.entries()){p.kits=i;p.plates=i*10}
  game.camp.core.hp=314;
  guests[2].send('input',{build:{op:'tower',x:2048,y:1216}});
  await lead.receive('state',m=>m.state.camp.buildings.length===2);
  lead.send('save',{close:true});
  await Promise.all(guests.slice(0,4).map(ws=>ws.receive('suspended')));
  assert(!a.room());
  await a.close();
  const b=await session(t,dir);
  const people=await Promise.all(Array.from({length:4},b.open));
  people[3].send('recent');
  const recent=(await people[3].receive('recent')).list;
  assert.equal(recent.length,1);assert.equal(recent[0].code,meta.code);
  assert(!('data' in recent[0]));
  people[3].send('load',{archive:'../package'});
  assert.equal((await people[3].receive('error')).code,'save');
  people[3].send('load',{archive:meta.code,name:names[3]});
  assert.equal((await people[3].receive('joined')).id,ids[3]);
  const frozen=b.room().game;
  const before=frozen.t;
  assert.equal(frozen.phase,'lobby');assert.equal(frozen.camp.core.hp,314);
  for(const i of [0,2,1]){
    people[i].send(i===2?'load':'join',{archive:meta.code,code:b.room().code,name:names[i]});
    assert.equal((await people[i].receive('joined')).id,ids[i]);
  }
  const captain=people[3];
  captain.send('launch');
  assert.equal((await captain.receive('error')).code,'waiting');
  captain.send('mode',{mode:'survival'});
  assert.equal((await captain.receive('error')).code,'save');
  assert.equal(frozen.t,before);
  for(const p of people.slice(0,3))p.send('ready',{ready:true});
  await captain.receive('lobby',m=>m.count===4&&m.players.slice(1).every(p=>p.ready));
  captain.send('launch');
  for(const p of people){
    const {state:s}=await p.receive('state');
    assert.equal(s.mode,'endless');assert.equal(s.camp.core.hp,314);
    assert.equal(s.camp.buildings[1].by,ids[2]);
    assert.deepEqual(s.players.map(x=>x.role),roles);
    assert.deepEqual(s.players.map(x=>x.kits),[0,1,2,3]);
    assert.deepEqual(s.players.map(x=>x.plates),[0,10,20,30]);
    assert(s.t>before);
  }
  captain.send('save',{close:true});
  await captain.receive('suspended');
  captain.send('load',{archive:meta.code,name:names[3],dawn:true});
  await captain.receive('joined');
  assert.equal(b.room().game.camp.core.hp,420);
  assert.equal(b.room().game.camp.buildings.length,1);
  assert.equal(fs.readdirSync(dir).length,1);
});

test('a write failure keeps the party in play and reports the failure',async t=>{
  const file=path.join(temp(t),'blocked');fs.writeFileSync(file,'unchanged');
  const a=await session(t,file),p=await a.open();
  p.send('join',{mode:'endless'});await p.receive('joined');
  p.send('input',{build:core});await p.receive('saveError');
  p.send('save',{close:true});await p.receive('saveError');
  assert.equal(a.room().game.phase,'playing');
  assert.equal(fs.readFileSync(file,'utf8'),'unchanged');
});

test('a returning party can claim the right survivor and leave unused seats for late arrivals',async t=>{
  const dir=temp(t),a=await session(t,dir);
  const p=await a.open(),q=await a.open();
  p.send('join',{mode:'endless',name:'一号',role:'engineer'});
  const one=await p.receive('joined');
  q.send('join',{name:'二号',role:'guard'});
  const two=await q.receive('joined');
  p.send('input',{build:core});
  const {meta}=await p.receive('saved');
  const g=a.room().game;
  g.players[1].kits=2;
  g.fields.push({type:'turret',x:1984,y:1280,r:420,ttl:6,by:one.id,cooldown:0});
  g.camp.left=1;await p.receive('saved',m=>m.meta.period==='dusk');
  p.send('save',{close:true});await p.receive('suspended');
  p.send('load',{archive:meta.code,name:'一号'});
  await p.receive('joined');
  p.send('claim',{id:two.id});
  assert.equal((await p.receive('claimed')).id,two.id);
  p.send('launch');
  await p.receive('state',m=>m.state.players.length===1&&m.state.players[0].id===two.id);
  const h=a.room().game;
  assert.equal(h.players[0].kits,2);
  assert.equal(h.fields.length,0);
  q.send('join',{name:'一号'});
  assert.equal((await q.receive('joined')).id,one.id);
  await p.receive('state',m=>m.state.players.length===2&&m.state.t>h.t-.04);
  q.send('leave');await q.receive('left');
  q.send('join',{name:'一号'});await q.receive('joined');
  await delay(65);
  assert(h.players.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)));
  assert.equal(h.camp.core.by,one.id);
  p.send('save',{close:true});await p.receive('suspended');
});
