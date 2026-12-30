'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {randomBytes,randomInt}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const attach=require('../public/room.js');
const Game=require('../public/game.js');
const Career=require('../public/career.js');
const Match=require('../public/match.js');
const Port=require('../public/port-raid.js');
const Checkpoint=require('../public/checkpoint.js');

// Drive the same transport-independent handler as LAN and browser hosts.
// Inputs are synchronous so the late-join test controls the exact game clock.
function fixture(t,graceMs=12000){
  const server=new EventEmitter();
  const room=Object.assign(new EventEmitter(),{clients:new Set(),close(){}});
  const accounts=new Map(),archives=new Map();
  const profiles={
    open(key){
      if(!accounts.has(key)){
        key=randomBytes(24).toString('hex');
        accounts.set(key,{key,profile:Career.fresh()});
      }
      return accounts.get(key);
    },write(){}
  };
  const storage={
    create:()=>({code:'0AB13DEA5014'}),
    read(code){const file=archives.get(code);return {game:Checkpoint.restore(file,code),archive:{code,file,meta:file.meta}}},
    write(team){
      const a=team.archive;
      a.file=Checkpoint.record(team.game,a.code,team.reserve,a.file);
      archives.set(a.code,a.file);
      return a.meta=a.file.meta;
    }
  };
  attach(server,room,{profiles,storage,randomBytes,randomInt,graceMs});
  t.after(()=>server.emit('close'));
  return function open(key,delta=1){
    const ws=Object.assign(new EventEmitter(),{readyState:1,bufferedAmount:0,
      send(raw){const m=JSON.parse(raw);this[m.type+'Msg']=m},
      close(){this.readyState=3;room.clients.delete(this);this.emit('close')},
      input(type,data){this.emit('message',JSON.stringify({type,...data}),false)}
    });
    room.clients.add(ws);
    room.emit('connection',ws,{socket:{remoteAddress:'peer'},headers:{}});
    ws.input('career',{key,delta});
    return ws;
  };
}

test('a dropped last standing survivor remains vulnerable but cannot shoot or rescue until resume',t=>{
  const open=fixture(t),a=open(),b=open();
  a.input('join',{mode:'raid'});b.input('join',{code:a.lobbyMsg.code});
  const game=a.seat.team.game,[p,q]=game.players;
  const spot=Port.exits[0];
  for(const [d,player] of [[0,p],[36,q]])Object.assign(player,{x:spot.x+d,y:spot.y,inv:0});
  game.hurt(q,500,'test');
  a.input('input',{fire:true,mx:1});
  a.close();
  assert.equal(b.lobbyMsg.players[0].grace,12);
  assert(p.reconnecting&&p.connected&&!p.control.fire&&!p.control.mx);
  game.step(.25);
  assert.equal(game.phase,'playing');
  assert.equal(q.revive,0);
  assert.equal(game.hurt(p,15,'test'),15);
  const c=open(a.careerMsg.key);
  c.input('resume',{token:a.joinedMsg.token});
  assert.equal(c.joinedMsg.id,p.id);
  assert(!p.reconnecting);
  game.step(.25);
  assert(q.revive>0);
  c.input('leave');
  assert.equal(game.phase,'lost');
});

test('grace expiry settles a last standing disconnect and invalidates the old token',async t=>{
  const open=fixture(t,50),a=open(),b=open();
  a.input('join',{mode:'raid'});b.input('join',{code:a.lobbyMsg.code});
  const game=a.seat.team.game;
  game.players[1].hp=0;
  a.close();
  assert.equal(game.phase,'playing');
  await delay(95);
  assert.equal(game.phase,'lost');
  const c=open(a.careerMsg.key);
  c.input('resume',{token:a.joinedMsg.token});
  assert.equal(c.errorMsg.code,'expired');
});

test('raid admission checks the authoritative clock before withdrawing gear even if directory is stale',t=>{
  const open=fixture(t),a=open(),guest=open();
  a.input('join',{mode:'raid'});
  const game=a.seat.team.game,code=a.lobbyMsg.code;
  assert.equal(guest.lobbyMsg.closed,false);
  const bag=structuredClone(guest.account.profile.raid);
  game.t=Port.limit-90;
  assert(Match.clock(game).closed);
  game.t=Port.limit-.67;
  guest.input('join',{code,mode:'raid'});
  assert.equal(guest.errorMsg.code,'sealed');
  assert.deepEqual(guest.account.profile.raid,bag);
  assert.equal(game.players.length,1);
  guest.input('select',{code});
  assert.equal(guest.lobbyMsg.remaining,1);
  assert(guest.lobbyMsg.closed);
});

test('offline raid seats block launch, and only a captain can release a missing teammate',t=>{
  const open=fixture(t),a=open(),b=open(),c=open();
  a.input('join',{mode:'raid',wait:true});
  for(const guest of [b,c]){
    guest.input('join',{code:a.lobbyMsg.code});
    guest.input('ready',{ready:true});
  }
  b.close();
  const id=b.joinedMsg.id;
  assert(a.lobbyMsg.waiting);
  a.input('launch');assert.equal(a.errorMsg.code,'waiting');
  c.input('dismiss',{id});assert.equal(c.errorMsg.code,'leader');
  a.input('dismiss',{id});assert(!a.lobbyMsg.waiting);
  a.input('launch');assert.equal(a.seat.team.game.phase,'playing');
  assert.equal(a.seat.team.game.players.length,2);
});

test('a roster matches account identity, not display name, and leaves unused slots free',t=>{
  const open=fixture(t),a=open(),b=open();
  a.input('join',{mode:'endless',name:'same',role:'guard'});
  b.input('join',{code:a.lobbyMsg.code,name:'same',role:'medic'});
  const medic=b.joinedMsg.id;
  const g=a.seat.team.game;
  a.input('input',{build:{op:'core',x:1984,y:1280}});g.step(.2);
  a.input('save',{close:true});
  const archive=a.savedMsg.meta.code;
  b.input('load',{archive,name:'changed',role:'engineer'});
  assert.equal(b.seat.id,medic);
  assert.equal(b.lobbyMsg.players[0].role,'medic');
  const guest=open();
  guest.input('join',{code:b.lobbyMsg.code,name:'same',role:'guard'});
  assert(guest.rosterMsg&&!guest.seat);
  assert(!guest.lobbyMsg.archive);
  guest.input('substitute',{id:a.joinedMsg.id});
  assert(!guest.seat);
  b.input('review',{request:b.reviewMsg.request,allow:false});
  assert(!guest.seat);
  guest.input('join',{code:b.lobbyMsg.code,name:'same',role:'engineer'});
  guest.input('substitute',{id:'new'});
  assert(!guest.seat);
  assert(b.reviewMsg.slot.fresh);
  b.input('review',{request:b.reviewMsg.request,allow:true});
  assert(guest.seat);
  a.input('join',{code:b.lobbyMsg.code,name:'renamed'});
  const roster=b.lobbyMsg.players;
  assert.deepEqual(roster.map(p=>p.role),['medic','engineer','guard']);
  assert.equal(new Set(roster.map(p=>p.slot)).size,3);
  assert(b.account.profile.crewId);
  assert(!JSON.stringify(b.lobbyMsg).includes(b.account.profile.crewId));
});

for(const first of [true,false])for(const source of ['blast','rifle']){
  test(source+' disrupts even the final revival tick with responders '+(first?'first':'last'),()=>{
    const m=Match.manager();
    function squad(code,n){
      const g=new Game(Math.random,'raid');
      g.freeRaid=true;g.sortie=1;
      for(let i=0;i<n;i++)g.add(code+i,code+i,'assault');
      g.start();
      return {code,game:g,seats:new Map()};
    }
    const a=squad('a',2),b=squad('b',1),teams=first?[a,b]:[b,a];
    for(const team of teams)m.enter(team);
    const g=a.game,h=b.game,[p,q]=g.players,[enemy]=h.players;
    g.patrolAt=h.patrolAt=999;
    const s=Port.exits[0];
    for(const [r,d] of [[p,0],[q,34],[enemy,-105]])Object.assign(r,{x:s.x+d,y:s.y,inv:0});
    g.hurt(q,500,'test');
    q.revive=.999;
    if(source==='blast')g.hazards.push({id:++g.serial,type:'blast',x:p.x,y:p.y,by:1,r:20,ttl:.02,duration:1,damage:13});
    else h.input(enemy.id,{fire:true,assist:true});
    m.prepare(.02);
    for(const team of teams)team.game.step(.02);
    assert(p.hp<p.maxHp);
    assert.equal(q.hp,0);
    assert.equal(q.revive,0);
  });
}

test('incremental snapshots reproduce every field, repair gaps, and leave legacy clients intact',()=>{
  const {wire}=attach;
  const receiver=deltas=>({ws:{deltas,readyState:1,bufferedAmount:0,send(s){this.msg=JSON.parse(s)}}});
  const modern=receiver(true),legacy=receiver(false),team={seats:new Set([modern,legacy])};
  const game=new Game(Math.random,'raid');
  game.freeRaid=true;game.add('p','名','assault');game.start();
  let previous,count=0;
  for(let i=0;i<80;i++){
    game.input('p',{fire:true,mx:i<40?1:-1});game.step(.04);
    const state=game.snapshot();
    if(i%3)state.test=[null,{},[1,2],false,i];
    modern.ws.bufferedAmount=i===12?70000:0;
    if(i===31)modern.ws.lastSeq=null;
    wire.publishSnapshot(team,state);
    assert.equal(legacy.ws.msg.type,'state');
    if(i===12)continue;
    const m=modern.ws.msg;
    if([0,13,31,49].includes(i))assert.equal(m.type,'state');
    const copy=JSON.stringify(previous);
    const decoded=m.type==='state'?m.state:wire.patch(previous,m.d);
    if(m.type==='delta')count++;
    assert.equal(JSON.stringify(previous),copy);
    assert.deepEqual(decoded,legacy.ws.msg.state);
    previous=decoded;
  }
  assert(count>70);
  assert.throws(()=>wire.patch({},[1,'__proto__',[0,{}]]));
});
