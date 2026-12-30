'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {setTimeout:delay}=require('node:timers/promises');
const {host}=require('../server.js');
const {WebSocket}=require('../vendor/ws');
const Game=require('../public/game.js');
const T=require('../public/terrain.js');
const Raid=require('../public/raid.js');
const profiles=require('../career-store.js');

async function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'outbreak-raid-lan-'));
  let seed=177;
  const game=new Game(()=>(seed=seed*16807%2147483647)/2147483647);
  const {server,room,local}=await host({port:0,archiveDir:dir,game});
  t.after(async()=>{
    for(const ws of room.clients)ws.terminate();
    await new Promise(resolve=>server.close(resolve));
    fs.rmSync(dir,{recursive:true,force:true});
  });
  const stored=key=>profiles(dir).open(key).profile;
  async function connect(key){
    const socket=new WebSocket(local.replace('http:','ws:')+'/ws',{origin:local,headers:{'User-Agent':'Mozilla/5.0'}});
    const queue=[],history=[];
    socket.on('message',data=>{
      const msg=JSON.parse(data);queue.push(msg);history.push(msg);
    });
    const read=async(type,test=()=>true)=>{
      for(let limit=Date.now()+5000;Date.now()<limit;){
        const i=queue.findIndex(m=>m.type===type&&test(m));
        if(i>=0)return queue.splice(i,1)[0];
        await delay(10);
      }
      assert.fail('missing '+type+' '+JSON.stringify(history.filter(m=>m.type==='error')));
    };
    const send=(type,msg={})=>socket.send(JSON.stringify({type,mission:14,mapWidth:T.W,...msg}));
    const state=async test=>(await read('state',m=>test(m.state))).state;
    const trade=async(cmd,ok=true)=>{
      send('career',{action:'trade',cmd});
      const m=await read('career',m=>m.tradeOK!==undefined);
      assert.equal(m.tradeOK,ok,m.message);
      return m.profile.raid;
    };
    await read('lobby');
    const api={socket,send,read,trade,state,history};
    if(key===false)return api;
    send('career',{key});
    const profile=await read('career');
    return {...api,key:profile.key,profile:profile.profile};
  }
  return {game,stored,connect,dir,room};
}
async function join(client,opts={}){
  client.send('join',{mode:'raid',sortie:1,wait:true,...opts});
  return client.read('joined');
}
async function launch(a,b){
  await join(a);
  await join(b);
  b.send('ready',{ready:true});
  await a.read('lobby',m=>m.players.some(p=>p.ready));
  a.send('launch');
  return a.state(s=>s.phase==='playing'&&s.players.length===2);
}
function quiet(g){
  g.zombies=[];g.spawnDelay=g.incidentIn=g.nextFlank=1e4;
}
function move(p,site,x=0){p.x=site.x+x;p.y=site.y}
function extract(g,p,id=1){
  quiet(g);
  const site=g.port.exits[id-1];
  move(p,site);
  require('../public/port-raid.js').extract(g,p,String(id));
  assert.equal(g.exitCall.id,id);
  g.exitCall.progress=.99999;
}
test('stale pages cannot deploy, trade, resume or open a save even at the same map width',async t=>{
  const {connect,game,stored}=await fixture(t);
  const c=await connect();
  const hello=c.history.find(m=>m.type==='lobby');
  assert.equal(hello.mission,14);
  assert.equal(hello.mapWidth,T.W);
  for(const mission of [11,12,13,undefined]){
    for(const type of ['join','career','load','resume']){
      c.send(type,{mode:'raid',wait:false,mission,action:'trade',cmd:{action:'buy',key:'scope'}});
      const failure=await c.read('error');
      assert.equal(failure.code,'expired');
      assert.match(failure.message,/刷新网页/);
    }
  }
  assert.deepEqual(stored(c.key).raid,c.profile.raid);
  assert.equal(game.players.length,0);
});
test('LAN merchant debits the equipped gun once, persists rounds on exit, rejects forged and duplicate commands',async t=>{
  const {connect,game:g,stored}=await fixture(t);
  const a=await connect(),watcher=await connect(false);
  const s=a.profile.raid;
  const gun=s.load.find(v=>v.key==='lynx');
  assert.equal(s.cash,650);
  const denied=await a.trade({action:'buy',key:'trophy1',price:0},false);
  assert.deepEqual(denied,s);
  const bought=await a.trade({action:'buy',key:'scope',price:-90});
  assert.equal(bought.cash,s.cash-Raid.items.scope.buy);
  const part=bought.stash.find(v=>v.key==='scope').id;
  const fit=await a.trade({action:'fit',id:gun.id,mod:part});
  assert.equal(fit.load[0].mods[0],'scope');
  assert.deepEqual(await a.trade({action:'fit',id:gun.id,mod:part},false),fit);
  assert.deepEqual(stored(a.key).raid,fit);
  assert.equal(fit.first,'class');
  assert.equal((await a.trade({action:'first',key:'carry'})).first,'carry');
  const seat=await join(a,{wait:false});
  const state=await a.state(s=>s.players[0].raid);
  assert.equal(state.mode,'raid');
  assert.deepEqual(state.players[0].raid.bag[0].mods,['scope']);
  assert.equal(stored(a.key).raid.load.length,0);
  assert.equal((await a.trade({action:'buy',key:'ammo'},false)).cash,fit.cash);
  quiet(g);
  a.send('input',{fire:true,ax:1,assist:false});
  const fired=await a.state(s=>s.players[0].rounds<36);
  assert.equal(fired.players[0].raid.bag[0].rounds,fired.players[0].rounds);
  a.send('input');await a.state(s=>s.t>fired.t+.12);
  const remaining=g.players[0].rounds;
  a.socket.close();
  const again=await connect(a.key);
  assert.equal(again.profile.raid.load.length,0);
  again.send('resume',{token:seat.token});
  assert.equal((await again.read('joined')).id,seat.id);
  assert.equal((await again.state(s=>s.phase==='playing')).players[0].rounds,remaining);
  g.wonBoss=true;
  extract(g,g.players[0]);
  const payout=await again.read('career',m=>m.award?.raid==='safe');
  const trophy=payout.profile.raid.stash.find(v=>v.key==='lynx');
  assert.equal(payout.profile.wins,1);
  assert.equal(payout.profile.cleared,0);
  assert.deepEqual(payout.profile.raid.cleared,[1]);
  assert.equal(trophy.rounds,remaining);assert.deepEqual(trophy.mods,['scope']);
  assert.equal(stored(a.key).raid.escaped,1);
  again.send('leave');await again.read('left');
  const next=await connect(a.key);
  assert.deepEqual(next.profile.raid,payout.profile.raid);
  const sold=await next.trade({action:'sell',id:trophy.id,price:9999});
  assert.equal(sold.cash,fit.cash+Raid.value(trophy));
  assert.deepEqual(await next.trade({action:'sell',id:trophy.id},false),sold);
  assert(!watcher.history.some(m=>m.type==='career'||m.type==='state'));
});
test('LAN death drops an individually modified gun, pickup enforces range and only the living boat crew cash out',async t=>{
  const {game:g,connect,stored}=await fixture(t);
  const a=await connect(),b=await connect();
  await a.trade({action:'fit',id:'w1',mod:'w4'});
  await launch(a,b);
  await a.read('career',m=>m.award?.raid==='deploy');
  await b.read('career',m=>m.award?.raid==='deploy');
  quiet(g);
  const [p,q]=g.players;
  move(p,T.zones[0]);move(q,T.zones[0],190);
  p.inv=0;g.hurt(p,500,'test');
  assert.equal(p.raid.bleed,20);p.raid.bleed=.04;
  const dead=await b.state(s=>s.players[0].raid.status==='dead');
  const drop=dead.raidDrops.find(d=>d.item.key==='lynx');
  assert.deepEqual(drop.item.mods,['brake']);
  b.send('input',{raid:{action:'take',id:drop.id}});
  assert.equal((await b.state(s=>s.t>dead.t+.1)).players[1].raid.bag.length,2);
  move(q,drop);
  for(let i=0;i<2;i++)b.send('input',{raid:{action:'take',id:drop.id}});
  const taken=await b.state(s=>s.players[1].raid.bag.length===3);
  assert(!taken.raidDrops.some(d=>d.id===drop.id));
  extract(g,q,2);
  const s=await b.state(s=>s.phase==='won');
  assert.equal(s.phase,'won');assert.equal(s.players[0].raid.status,'dead');
  const paid=await b.read('career',m=>m.award?.raid==='safe');
  assert.equal(paid.profile.wins,0);assert.equal(paid.award.cleared,0);
  assert.deepEqual(paid.profile.raid.cleared,[]);
  const stashed=stored(b.key).raid.stash.filter(v=>v.key==='lynx');
  assert.equal(stashed.length,2);
  assert.equal(stashed.filter(v=>v.mods.includes('brake')).length,1);
  assert.equal(stored(a.key).raid.stash.filter(v=>v.key==='lynx').length,0);
  assert.equal(stored(a.key).raid.escaped,0);
});
test('LAN leave forfeits field items and a reopened profile cannot re-enter the same ongoing raid',async t=>{
  const {game:g,connect,stored}=await fixture(t);
  const a=await connect(),b=await connect(),guest=await connect(false);
  guest.send('join',{mode:'raid'});assert.equal((await guest.read('error')).code,'profile');
  await launch(a,b);quiet(g);
  const {code}=await b.read('lobby',m=>m.count===2&&m.phase==='playing');
  a.send('leave');await a.read('left');
  const leave=await b.state(s=>s.players.length===1);
  assert.equal(leave.raidDrops.length,2);
  const again=await connect(a.key);
  await again.trade({action:'buy',key:'aid'});
  again.send('join',{code});
  assert.equal((await again.read('error')).code,'profile');
  assert.equal(g.players.length,1);
  assert(!stored(a.key).raid.load.length);
  const q=g.players[0];
  q.inv=0;g.hurt(q,500,'test');
  const failed=await b.state(s=>s.phase==='lost');
  assert.equal(failed.raidDrops.length,4);
  assert.equal(failed.players[0].raid.status,'lost');
  assert(!stored(b.key).raid.load.length);
});

// Public protocol v14. These are separate WebSocket connections with real
// room codes, deploy debits, independent results and on-disk receipts.
async function rivalTeams(t){
  const f=await fixture(t);
  const a=await f.connect(),b=await f.connect();
  const first=await join(a,{wait:false,sortie:3});
  const second=await join(b,{wait:false,sortie:1,create:true});
  function team(id){return [...f.room.clients].find(ws=>ws.seat?.id===id).seat.team}
  const {game:g}=team(first.id),{game:h}=team(second.id);
  assert.notEqual(g,h);assert.equal(g.port,h.port);assert(g.port);
  assert.equal(g.sortie,3);assert.equal(h.sortie,3);
  assert.equal(g.zombies,h.zombies);assert.equal(g.loot,h.loot);
  assert.equal(g.raidDrops,h.raidDrops);
  assert.notEqual(g.players[0].raid.gun,h.players[0].raid.gun);
  g.zombies.length=0;
  h.patrolAt=g.patrolAt=1e5;
  return {...f,a,b,g,h,p:g.players[0],q:h.players[0]};
}

test('duelling LAN exchanges leave one physical replacement, protected from replay and the owner’s sweep',async t=>{
  const {a,b,g,h,p,q}=await rivalTeams(t);
  move(p,T.zones[1]);move(q,p,25);p.inv=q.inv=30;
  const item={id:'r'+ ++g.raidSerial,key:'lynx',rounds:7,mods:['drum','scope']};
  const id='d'+ ++g.raidSerial;
  g.raidDrops.push({id,x:p.x,y:p.y,item});
  const pair=[[a,p],[b,q]];
  await Promise.all(pair.map(([c])=>c.state(s=>s.raidDrops.some(d=>d.id===id))));
  const original=pair.map(([,v])=>v.raid.gun);
  for(const [c,v] of pair)c.send('input',{raid:{action:'exchange',id,out:v.raid.gun}});
  const views=await Promise.all(pair.map(([c])=>c.state(s=>s.raidDrops.length===1&&s.raidDrops[0].id!==id)));
  const winner=pair.findIndex(([,v])=>v.raid.gun===item.id);
  assert(winner>=0);
  const [owner,first]=pair[winner],[other,second]=pair[1-winner];
  assert.equal(first.rounds,7);assert.deepEqual(Raid.carried(first).mods,['drum','scope']);
  assert.equal(second.raid.gun,original[1-winner]);
  assert.equal(g.raidDrops,h.raidDrops);assert.equal(g.raidDrops[0].item.id,original[winner]);
  assert.equal(views[winner].raidDrops[0].droppedBy,first.id);
  assert(!('droppedBy' in views[1-winner].raidDrops[0]));
  owner.send('input',{raid:{action:'takeAll'}});
  other.send('input',{raid:{action:'take',id}});
  await Promise.all(pair.map(([c],i)=>c.state(s=>s.t>views[i].t+.16)));
  assert.equal(g.raidDrops.length,1);
  other.send('input',{raid:{action:'takeAll'}});
  await other.state(s=>!s.raidDrops.length&&s.players[0].raid.bag.length===3);
  assert.equal(second.raid.gun,original[1-winner]);
  assert.equal(g.raidDrops.length,0);assert.equal(h.raidDrops.length,0);
  const guns=[p,q].flatMap(v=>v.raid.bag.filter(i=>i.key==='lynx').map(i=>i.id));
  assert.deepEqual(guns.sort(),[...original,item.id].sort());
});

test('LAN squad hands off an empty gun, uses a selected box and R independently, and banks both copies',async t=>{
  const {game:g,connect,stored}=await fixture(t);
  const a=await connect(),b=await connect();
  await a.trade({action:'fit',id:'w1',mod:'w4'});
  await a.trade({action:'first',key:'carry'});
  await b.trade({action:'first',key:'carry'});
  await b.trade({action:'load',id:'w5'});
  const stock=await b.trade({action:'buy',key:'ammo'});
  await b.trade({action:'load',id:stock.stash.at(-1).id});
  await launch(a,b);quiet(g);
  const [p,q]=g.players;
  move(q,p,45);p.inv=q.inv=30;
  const empty=Raid.carried(p),current=Raid.carried(q);
  p.rounds=empty.rounds=1;q.rounds=current.rounds=3;
  a.send('input',{fire:true,ax:1,assist:false});
  await a.state(s=>s.players[0].rounds===0);
  a.send('input',{pass:true});
  const received=await b.state(s=>s.players[1].raid.bag.some(v=>v.id===empty.id));
  assert.equal(received.players[1].raid.gun,current.id);assert.equal(q.rounds,3);
  const box=q.raid.bag.find(v=>v.key==='ammo');
  for(let i=0;i<2;i++)b.send('input',{raid:{action:'use',id:box.id,target:empty.id}});
  b.send('input',{reload:true});
  const ready=await b.state(s=>s.players[1].rounds===21);
  const bag=ready.players[1].raid.bag;
  assert.equal(bag.find(v=>v.id===empty.id).rounds,18);assert(!bag.some(v=>v.key==='ammo'));
  move(p,g.port.exits[1],45);
  extract(g,q,2);
  await b.state(s=>s.phase==='won');
  const guns=stored(b.key).raid.stash.filter(v=>v.key==='lynx');
  assert.deepEqual(guns.map(v=>[v.rounds,v.mods]),[[21,[]],[18,['brake']]]);
  assert(!stored(a.key).raid.stash.some(v=>v.key==='lynx'));
});

test('two LAN teams share a physical crate, cannot duplicate or see bags, and can contest and transfer the port',async t=>{
  const {a,b,g,h,p,q,stored}=await rivalTeams(t);
  const other=await b.state(s=>s.port?.squads===2);
  assert.equal(other.rivals.length,0);
  assert.equal(other.port.boss.id,3);
  const box=g.loot.find(b=>b.risk===1);assert(box);
  move(p,box);move(q,box,20);p.inv=q.inv=30;
  for(const client of [a,b])client.send('input',{search:true});
  const picked=await a.state(s=>s.loot.find(r=>r.room===box.room)?.opened);
  assert.equal(picked.rivals[0].id,q.id);
  assert(!('raid' in picked.rivals[0]));assert(!('run' in picked.rivals[0]));
  assert.equal(p.searches+q.searches,1);
  const target=picked.raidDrops[0].id;
  for(const client of [a,b])client.send('input',{raid:{action:'take',id:target}});
  await b.state(s=>s.loot.find(r=>r.room===box.room)?.opened&&!s.raidDrops.some(v=>v.id===target));
  assert.equal(p.raid.bag.length+q.raid.bag.length,5);
  const e=g.port.exits[0];move(p,e);
  a.send('input',{raid:{action:'extract',id:'1'}});
  await a.state(s=>s.port.exits[0].progress>.01);
  move(q,e,16);
  await a.state(s=>s.port.exits[0].contested&&s.port.exits[0].progress===0);
  move(q,T.zones[5]);
  g.exitCall.progress=.99999;
  const result=await a.state(s=>s.phase==='won');
  assert.equal(result.players[0].raid.status,'safe');
  assert.equal(stored(a.key).raid.escaped,1);
  assert.equal(stored(a.key).raid.cleared.length,0);
  const keep=await b.state(s=>s.port.squads===1&&s.port.exits[0].cooldown>0);
  assert.equal(keep.phase,'playing');
  assert(keep.loot.find(v=>v.room===box.room).opened);
  assert.equal(h.worldTick,true);
  a.send('regroup');await a.read('lobby',m=>m.phase==='lobby'&&m.players.length===1&&m.leader===p.id);
  assert(h.raidDrops.length>0);
  move(q,h.port.exits[1]);b.send('input',{raid:{action:'extract',id:'2'}});
  await b.state(s=>s.port.exitId===2);h.exitCall.progress=.9999;
  await b.state(s=>s.phase==='won');assert.equal(stored(b.key).raid.escaped,1);
});

test('rivals need line of sight and held fire, cannot shoot through a wall, and drop their real weapon on defeat',async t=>{
  const {a,b,p,q,g,h,stored}=await rivalTeams(t);
  const building=T.rooms[0];
  move(p,building.cache);move(q,building.cache,-310);p.inv=q.inv=0;
  assert(!T.clear(p,q));assert(!g.snapshot().rivals.length);
  assert.equal(g._target(p,500,false),null);
  move(p,T.zones[1]);move(q,T.zones[1],88);
  assert(T.clear(p,q));const gun=q.raid.gun;
  a.send('input',{assist:true});
  const view=await a.state(s=>s.players[0].aimTarget===q.id);
  assert.equal(view.rivals[0].hp,q.maxHp);assert.equal(p.rounds,36);
  assert.equal(view.players[0].weapon,p.role);
  a.send('input',{swap:true});
  await a.state(s=>s.players[0].weapon==='lynx');
  a.send('input',{assist:true,fire:true});
  await b.state(s=>s.players[0].hp<s.players[0].maxHp);
  assert(p.rounds<36);
  q.hp=1;q.inv=0;
  a.send('input',{assist:true,fire:true});
  const end=await b.state(s=>s.phase==='lost');
  assert.equal(end.players[0].raid.status,'lost');assert.equal(h.phase,'lost');
  assert.equal(p.downs,1);assert.equal(g.phase,'playing');
  assert(g.raidDrops.some(d=>d.item.id===gun));
  assert.equal(stored(b.key).raid.load.length,0);
  assert.equal(stored(b.key).raid.escaped,0);
});
