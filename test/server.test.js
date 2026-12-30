'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { host, isLAN } = require('../server.js');
const { WebSocket } = require('../vendor/ws');
const Game = require('../public/game.js');

async function setup(t, graceMs) {
  const game = new Game();
  const service = await host({ port: 0, game, graceMs });
  const { server, room, local } = service;
  t.after(() => {
    for (const ws of room.clients) ws.terminate();
    server.close();
    server.closeAllConnections();
  });
  const endpoint = local.replace('http:', 'ws:') + '/ws';
  async function connect() {
    const ws = new WebSocket(endpoint, { origin: local });
    const queue = [];
    ws.on('message', data => queue.push(JSON.parse(data.toString())));
    const receive = async (type, test = () => true) => {
      const deadline = Date.now() + 2000;
      while (Date.now() < deadline) {
        while (queue.length) {
          const msg = queue.shift();
          if (msg.type === type && test(msg)) return msg;
        }
        await delay(5);
      }
      assert.fail('No matching ' + type + ' received');
    };
    const send = (type, data) => ws.send(JSON.stringify({ type, ...data }));
    const lobby = await receive('lobby');
    return { ws, send, receive, lobby };
  }
  return { ...service, endpoint, game, connect };
}

test('LAN and static file boundaries, private URLs and local QR only', async t => {
  const { local, urls } = await setup(t);
  for (const ip of ['192.168.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.254']) assert.ok(isLAN(ip));
  for (const ip of ['172.15.7.1', '172.32.7.1', '10.4.4.300', '192.0.2.1']) assert.ok(!isLAN(ip));
  const get = route => fetch(local + route);
  assert.deepEqual(await (await get('/lan.json')).json(), { urls });
  assert.match((await get('/game.js')).headers.get('content-type'), /javascript/);
  for (const file of ['terrain.js', 'charts.js', 'district.js', 'flatport.js']) {
    const response = await get('/' + file);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /javascript/);
  }
  for (const asset of ['logo', 'skills']) {
    const response = await get('/ui/' + asset + '.webp');
    assert.equal(response.headers.get('content-type'), 'image/webp');
    const data = Buffer.from(await response.arrayBuffer());
    assert.equal(data.toString('ascii', 8, 12), 'WEBP');
  }
  assert.equal((await get('/%2e%2e%2fserver.js')).status, 404);
  assert.equal((await get('/qr.svg?url=https://example.org')).status, 400);
  if (urls.length) {
    const qr = await get('/qr.svg?url=' + encodeURIComponent(urls[0]));
    assert.match(await qr.text(), /^<svg /);
  }
});

test('refuses a WebSocket from a different page origin', async t => {
  const { endpoint } = await setup(t);
  const bad = new WebSocket(endpoint, { origin: 'https://example.org' });
  await assert.rejects(once(bad, 'open'));
});

test('shared positions, shooting, replay, and spectator isolation', async t => {
  const { connect, game } = await setup(t);
  const p1 = await connect(), p2 = await connect(), observer = await connect();
  assert.equal(p1.lobby.count, 0);
  p1.send('join', { name: '甲' });
  const first = await p1.receive('joined');
  p2.send('join', { name: '乙' });
  await p2.receive('joined');
  await observer.receive('lobby', m => m.count === 2);
  const initial = (await p2.receive('state', m => m.state.players.length === 2)).state;
  assert.equal(initial.phase, 'playing');
  assert.deepEqual(initial.players.map(p => p.name), ['甲', '乙']);
  assert.ok(!JSON.stringify(initial).includes(first.token));
  p1.send('input', { mx: 1, fire: true });
  const moved = (await p2.receive('state', m => m.state.kills > 0)).state;
  assert.ok(moved.players[0].x > initial.players[0].x);
  assert.ok(moved.players[0].ammo < initial.players[0].ammo);
  assert.ok(moved.events.some(e => e.type === 'shot' && e.by === first.id));
  observer.send('replay');
  assert.equal((await observer.receive('error')).code, 'invalid');
  game.phase = 'lost';
  await p1.receive('state', m => m.state.phase === 'lost');
  p1.send('replay');
  const replay = (await p2.receive('state', m => m.state.phase === 'playing' && !m.state.kills)).state;
  assert.equal(replay.players.length, 2);
  assert.equal(replay.wave, 1);
  p1.send('leave');
  await p1.receive('left');
  p2.send('leave');
  await p2.receive('left');
  const empty = await observer.receive('lobby', m => m.count === 0);
  assert.equal(empty.phase, 'lobby');
});

test('4 slots, reconnect the same player, reject expired token, free a seat', async t => {
  const { connect, game } = await setup(t, 400);
  const players = [];
  for (let i = 0; i < 4; i++) {
    const peer = await connect();
    peer.send('join');
    players.push({ ...peer, ...(await peer.receive('joined')) });
  }
  const extra = await connect();
  extra.send('join');
  assert.equal((await extra.receive('error')).code, 'full');
  players[0].send('input', { fire: true, my: 1 });
  await players[0].receive('state', m => m.state.players[0].ammo < 24);
  players[0].ws.close();
  await once(players[0].ws, 'close');
  const replacement = await connect();
  replacement.send('resume', { token: players[0].token });
  assert.equal((await replacement.receive('joined')).id, players[0].id);
  assert.equal(game.players[0].control.fire, false);
  assert.equal(game.players[0].control.my, 0);
  replacement.ws.close();
  await extra.receive('lobby', m => m.count === 3);
  extra.send('resume', { token: players[0].token });
  assert.equal((await extra.receive('error')).code, 'expired');
  extra.send('join');
  assert.notEqual((await extra.receive('joined')).id, players[0].id);
  assert.equal(game.players.length, 4);
});

test('a suspended phone stops moving and can reclaim its live seat', async t => {
  const { connect, game } = await setup(t);
  const phone = await connect();
  phone.send('join');
  const first = await phone.receive('joined');
  const initialY = game.players[0].y;
  phone.send('input', { my: 1, fire: true });
  await phone.receive('state', m => m.state.players[0].y > initialY);
  await phone.receive('state', m => m.state.t > 1.1);
  assert.equal(game.players[0].control.my, 0);
  assert.equal(game.players[0].control.fire, false);
  const renewed = await connect();
  const disconnected = once(phone.ws, 'close');
  renewed.send('resume', { token: first.token });
  assert.equal((await renewed.receive('joined')).id, first.id);
  assert.equal((await disconnected)[0], 4001);
  const { state } = await renewed.receive('state');
  assert.equal(state.players.length, 1);
  assert.ok(state.players[0].y > initialY);
});

test('a phone can request a private host directly, public addresses and mismatched hosts fail', () => {
  const { localRequest } = require('../server.js');
  const phone = {
    socket: { localPort: 8080, localAddress: '192.168.1.88', remoteAddress: '192.168.1.45' },
    headers: { host: '192.168.1.88:8080' }
  };
  assert.equal(localRequest(phone), true);
  assert.equal(localRequest({ ...phone, headers: { host: 'example.com:8080' } }), false);
  phone.socket.remoteAddress = '203.0.113.108';
  assert.equal(localRequest(phone), false);
});

test('squad assembly syncs roles, difficulty, readiness, leadership and regroup', async t => {
  const { connect, game } = await setup(t);
  const host = await connect(), guest = await connect(), browser = await connect();
  host.send('join', { wait: true, role: 'medic', name: '甲' });
  const a = await host.receive('joined');
  guest.send('join', { role: '__proto__', difficulty: 'nightmare' });
  const b = await guest.receive('joined');
  const lobby = await browser.receive('lobby', m => m.count === 2);
  assert.equal(lobby.phase, 'lobby');
  assert.equal(lobby.difficulty, 'normal');
  assert.deepEqual(lobby.players.map(p => p.role), ['medic', 'assault']);
  assert.equal(lobby.leader, a.id);
  assert.equal(JSON.stringify(lobby).includes(b.token), false);
  guest.send('launch');
  assert.equal((await guest.receive('error')).code, 'leader');
  guest.send('difficulty', { difficulty: 'nightmare' });
  assert.equal((await guest.receive('error')).code, 'leader');
  host.send('launch');
  assert.equal((await host.receive('error')).code, 'waiting');
  guest.send('role', { role: 'engineer' });
  guest.send('ready', { ready: true });
  await host.receive('lobby', m => m.players[1]?.ready && m.players[1].role === 'engineer');
  host.send('difficulty', { difficulty: 'nightmare' });
  await guest.receive('lobby', m => m.difficulty === 'nightmare' && !m.players[1].ready);
  guest.send('ready', { ready: true });
  await host.receive('lobby', m => m.difficulty === 'nightmare' && m.players[1]?.ready);
  host.send('launch');
  const s = (await guest.receive('state')).state;
  assert.equal(s.phase, 'playing');
  assert.equal(s.difficulty, 'nightmare');
  assert.deepEqual(s.players.map(p => p.role), ['medic', 'engineer']);
  guest.send('input', { skill: true, dash: true, mx: 1, ping: true, px: 40, py: 40 });
  const used = (await host.receive('state', m => m.state.players[1].skillCd > 0)).state;
  assert.ok(used.players[1].dashCd > 0);
  assert.ok(used.fields.some(f => f.type === 'turret'));
  assert.ok(used.pings.some(p => p.by === b.id));
  game.zombies = [];
  game.pending = 0;
  game.station.done = true;
  const rest = (await guest.receive('state', m => m.state.phase === 'break')).state;
  guest.send('input', { vote: rest.choices[1] });
  await host.receive('state', m => m.state.players[1].vote === rest.choices[1]);
  game.phase = 'lost';
  await guest.receive('state', m => m.state.phase === 'lost');
  browser.send('join');
  assert.equal((await browser.receive('error')).code, 'ended');
  guest.send('regroup');
  await host.receive('lobby', m => m.phase === 'lobby' && m.players.length === 2 && !m.players[1].ready);
  host.ws.close();
  const changed = await guest.receive('lobby', m => m.leader === b.id && !m.players[0].connected);
  assert.equal(changed.players[1].role, 'engineer');
  guest.send('launch');
  const next = (await guest.receive('state')).state;
  assert.equal(next.wave, 1);
  assert.equal(next.players[0].connected, false);
  const rejoin = await connect();
  rejoin.send('resume', { token: a.token });
  await rejoin.receive('joined');
  assert.equal((await rejoin.receive('state')).state.players[0].connected, true);
});

test('a QR viewer stays unseated while phones leave and build independent teams', async t => {
  const { connect, urls, local } = await setup(t);
  const display = await connect(), blue = await connect(), phone = await connect();
  blue.send('join', { name: '一队', wait: true });
  const a = await blue.receive('joined');
  const {code} = await display.receive('lobby', m => m.count === 1);
  assert.match(code, /^\d{4}$/);
  if (urls.length) {
    const path = local + '/qr.svg?url=' + encodeURIComponent(urls[0]) + '&team=';
    assert.equal((await fetch(path + code)).status, 200);
    assert.equal((await fetch(path + 'abcd')).status, 400);
  }
  phone.send('join', {code, name:'队员'});
  const old = await phone.receive('joined');
  phone.send('ready',{ready:true});
  await blue.receive('lobby',m=>m.players[1]?.ready);
  blue.send('launch');
  await phone.receive('state');
  phone.send('leave');
  await phone.receive('left');
  phone.send('join', {wait:true,create:true,name:'二队'});
  const b = await phone.receive('joined');
  const second = await phone.receive('lobby',m=>m.code !== code && m.leader === b.id);
  assert.equal(second.count,1);
  assert.equal(second.phase,'lobby');
  assert.equal(second.teams.length,2);
  const overview = await display.receive('lobby',m=>m.teams.length===2);
  assert.equal(overview.teams.reduce((sum,q)=>sum+q.count,0),2);
  assert.ok(!JSON.stringify(overview).includes(a.token));
  display.send('select',{code});
  await display.receive('lobby',m=>m.code===code && m.phase==='playing' && m.count===1);
  display.send('resume',{token:old.token});
  assert.equal((await display.receive('error')).code,'expired');
  phone.send('launch');
  const next = (await phone.receive('state')).state;
  assert.deepEqual(next.players.map(p=>p.name),['二队']);
  const first = (await blue.receive('state',m=>m.state.players.length===1)).state;
  assert.deepEqual(first.players.map(p=>p.name),['一队']);
  phone.send('leave');
  await phone.receive('left');
  phone.send('join',{code:second.code});
  assert.equal((await phone.receive('error')).code,'missing');
  phone.send('join',{code});
  await phone.receive('joined');
  assert.equal((await phone.receive('state')).state.players.length,2);
});

test('losing the last phone freezes only its battle and resume overrides a different QR selection', async t => {
  const { connect, game } = await setup(t, 1800);
  const phone = await connect(), other = await connect(), display = await connect();
  const displayMessages = new Set();
  display.ws.on('message', data => displayMessages.add(JSON.parse(data.toString()).type));
  phone.send('join', { create: true, role: 'medic', difficulty: 'nightmare' });
  const a = await phone.receive('joined');
  const first = await phone.receive('lobby', m => m.leader === a.id);
  other.send('join', { create: true });
  const b = await other.receive('joined');
  const second = await other.receive('lobby', m => m.leader === b.id);
  display.send('select', { code: first.code });
  await display.receive('lobby', m => m.code === first.code && m.teams.length === 2);
  phone.send('input', { mx: 1, fire: true });
  await phone.receive('state', m => m.state.players[0].ammo < m.state.players[0].mag);
  phone.ws.terminate();
  await display.receive('lobby', m => m.code === first.code && !m.players[0].connected);
  const frozen = game.t, x = game.players[0].x;
  // Drain snapshots from before the disconnect so only fresh ticks count.
  other.send('ping');
  await other.receive('pong');
  const start = (await other.receive('state')).state.t;
  const { state } = await other.receive('state', m => m.state.t > start + 0.12);
  assert.deepEqual(state.players.map(p => p.id), [b.id]);
  assert.equal(state.difficulty, 'normal');
  assert.equal(game.t, frozen);

  const restored = await connect();
  restored.send('select', { code: second.code });
  await restored.receive('lobby', m => m.code === second.code);
  restored.send('resume', { token: a.token });
  assert.equal((await restored.receive('joined')).id, a.id);
  const lobby = await restored.receive('lobby');
  assert.equal(lobby.code, first.code);
  assert.equal(lobby.leader, a.id);
  const resumed = (await restored.receive('state')).state;
  assert.deepEqual(resumed.players.map(p => [p.id, p.role, p.connected]), [[a.id, 'medic', true]]);
  assert.equal(resumed.difficulty, 'nightmare');
  assert.ok(game.t > frozen);
  assert.equal(game.players[0].x, x);
  assert.equal(game.players[0].control.fire, false);
  assert.equal(displayMessages.has('state'), false);
});

test('expired QR selection and token cannot silently join the remaining team', async t => {
  const { connect } = await setup(t, 200);
  const phone = await connect(), captain = await connect(), viewer = await connect();
  phone.send('join', { create: true, wait: true });
  const a = await phone.receive('joined');
  const first = await phone.receive('lobby', m => m.leader === a.id);
  captain.send('join', { create: true, wait: true });
  const b = await captain.receive('joined');
  const second = await captain.receive('lobby', m => m.leader === b.id);
  viewer.send('select', { code: first.code });
  await viewer.receive('lobby', m => m.code === first.code && m.teams.length === 2);
  phone.ws.terminate();
  const reserved = await viewer.receive('lobby', m => m.code === first.code && !m.players[0].connected);
  assert.equal(reserved.count, 1);
  const fallback = await viewer.receive('lobby', m => m.code === second.code && m.teams.length === 1);
  assert.equal(fallback.leader, b.id);
  assert.equal(fallback.count, 1);
  viewer.send('resume', { token: a.token });
  assert.equal((await viewer.receive('error')).code, 'expired');
  for (const request of ['select', 'join']) {
    viewer.send(request, { code: first.code });
    assert.equal((await viewer.receive('error')).code, 'missing');
  }
  viewer.send('join', { code: second.code });
  const joined = await viewer.receive('joined');
  const team = await captain.receive('lobby', m => m.count === 2);
  assert.deepEqual(team.players.map(p => p.id), [b.id, joined.id]);
});

test('at the team limit, leaving frees a slot immediately for the same socket', async t => {
  const { connect } = await setup(t);
  const captains = await Promise.all(Array.from({ length: 16 }, connect));
  for (const peer of captains) peer.send('join', { create: true, wait: true });
  const seats = await Promise.all(captains.map(peer => peer.receive('joined')));
  const viewer = await connect();
  assert.equal(new Set(viewer.lobby.teams.map(team => team.code)).size, 16);
  viewer.send('join', { create: true, wait: true });
  assert.equal((await viewer.receive('error')).code, 'limit');
  const phone = captains[0];
  phone.send('leave');
  phone.send('join', { create: true, wait: true });
  await phone.receive('left');
  const replacement = await phone.receive('joined');
  assert.notEqual(replacement.id, seats[0].id);
  const next = await phone.receive('lobby', m => m.leader === replacement.id);
  assert.equal(next.count, 1);
  assert.equal(next.teams.length, 16);
  viewer.send('resume', { token: seats[0].token });
  assert.equal((await viewer.receive('error')).code, 'expired');
});


test('LAN idle lock, trigger release and synchronized early upgrade confirmation', async t => {
  const { connect, game } = await setup(t);
  const lead = await connect(), mate = await connect();
  lead.send('join', { role: 'assault' });
  await lead.receive('joined');
  mate.send('join', { role: 'medic' });
  await mate.receive('joined');
  const player = game.players[0];
  Object.assign(game.zombies[0], { x: player.x + 100, y: player.y, hp: 50, maxHp: 50 });
  lead.send('input', { assist: true, fire: false });
  const { state: idle } = await mate.receive('state', m => m.state.players[0].aimTarget != null && m.state.t > .19);
  assert.equal(idle.w * idle.h, 1200 * 850 * 10);
  assert.equal(idle.players[0].ammo, player.mag);
  lead.send('input', { assist: true, fire: true });
  await mate.receive('state', m => m.state.players[0].ammo < player.mag);
  lead.send('input', { assist: true, fire: false });
  await delay(60);
  const ammo = player.ammo;
  await delay(210);
  assert.equal(player.ammo, ammo);
  assert.ok(player.aimTarget != null);
  game.pending = 0;
  game.station.done = true;
  game.zombies = [];
  const { state } = await lead.receive('state', m => m.state.phase === 'break');
  const choice = state.choices[1];
  lead.send('input', { vote: choice });
  await mate.receive('state', m => m.state.players[0].vote === choice && !m.state.confirming);
  mate.send('input', { vote: choice });
  const { state: all } = await lead.receive('state', m => m.state.confirming);
  assert.ok(all.wait > 0 && all.wait <= .6);
  for (const client of [lead, mate]) {
    const { state: next } = await client.receive('state', m => m.state.wave === 2);
    assert.deepEqual(next.upgrades, [choice]);
    assert.ok(next.t - state.t < 1.5);
  }
});

test('a browser from the previous map release must refresh to get search controls', async t => {
  const { endpoint, game, local } = await setup(t);
  const ws = new WebSocket(endpoint, {
    origin: local, headers: { 'Sec-Fetch-Mode': 'websocket' }
  });
  await once(ws, 'message');
  ws.send(JSON.stringify({ type: 'join', role: 'guard', mapWidth:4000 }));
  const [data] = await once(ws, 'message');
  const result = JSON.parse(data);
  assert.equal(result.type, 'error');
  assert.match(result.message, /刷新/);
  assert.equal(game.players.length, 0);
});

test('LAN cache, weapon switching and gifts replicate to both squad members', async t => {
  const {connect,game}=await setup(t);
  const a=await connect(), b=await connect();
  a.send('join',{name:'小林'}); await a.receive('joined');
  b.send('join',{name:'小张'}); await b.receive('joined');
  const box=game.loot.find(item=>item.room===game.station.room), weapon=box.weapon;
  box.stock='med';
  game.players.forEach((p,i)=>{p.x=box.x-20+i*40;p.y=box.y;p.inv=5});
  a.send('input',{search:true});
  const claim=(await b.receive('state',m=>m.state.step===2&&m.state.loot.some(b=>b.opened))).state;
  assert.equal(claim.players[0].weapon,weapon);
  assert.equal(claim.loot.find(b=>b.room===box.room).opened,true);
  a.send('input',{swap:true});
  await a.receive('state',m=>m.state.players[0].special && m.state.players[0].weapon!==weapon);
  a.send('input',{give:true});
  await b.receive('state',m=>m.state.players[1].kits===1);
  a.send('input',{pass:true});
  for(const peer of [a,b]){
    const state=(await peer.receive('state',m=>m.state.players[1].weapon===weapon)).state;
    assert.equal(state.players[0].special,null);
    assert.equal(state.players[0].shares,2);
    assert.equal(state.players[1].ammo,Game.WEAPONS[weapon].mag);
  }
});

test('captain owns mode selection, a change clears readiness and the active mode is shared',async t=>{
  const {connect}=await setup(t);
  const a=await connect(),b=await connect();
  a.send('join',{wait:true,mode:'siege'});await a.receive('joined');
  b.send('join',{wait:true,mode:'survival'});const mate=await b.receive('joined');
  await b.receive('lobby',m=>m.mode==='siege'&&m.count===2);
  b.send('mode',{mode:'convoy'});
  assert.equal((await b.receive('error')).code,'leader');
  b.send('ready',{ready:true});
  await a.receive('lobby',m=>m.players.some(p=>p.id===mate.id&&p.ready));
  a.send('mode',{mode:'convoy'});
  const lobby=await b.receive('lobby',m=>m.mode==='convoy');
  assert(!lobby.players.find(p=>p.id===mate.id).ready);
  b.send('ready',{ready:true});
  await a.receive('lobby',m=>m.mode==='convoy'&&m.players.some(p=>p.id===mate.id&&p.ready));
  a.send('launch');
  for(const peer of [a,b])assert.equal((await peer.receive('state')).state.mode,'convoy');
});

test('LAN siege shares core ownership, construction, upgrades and build rejections', async t => {
  const { connect } = await setup(t);
  const lead = await connect(), mate = await connect();
  lead.send('join', { wait:true, mode:'siege' });
  const captain = await lead.receive('joined');
  mate.send('join', { wait:true });
  const partner = await mate.receive('joined');
  mate.send('ready', { ready:true });
  await lead.receive('lobby', m => m.players.some(p => p.id === partner.id && p.ready));
  lead.send('launch');

  const synced = async condition => {
    const [a,b] = await Promise.all([lead,mate].map(peer =>
      peer.receive('state', m => condition(m.state))));
    assert.deepEqual(a.state.camp,b.state.camp);
    return a.state;
  };
  const start = await synced(s => s.mode==='siege' && s.camp?.phase==='day');
  assert.equal(start.camp.core,null);
  assert.equal(start.camp.materials,10);
  lead.send('input', { build:{ op:'core', x:2000, y:1275 } });
  const base = await synced(s => s.camp.core);
  const { x,y,by } = base.camp.core;
  assert.equal(by,captain.id);
  assert.equal(base.camp.materials,10);

  // The host determines the owner, level and cost, even if a client sends its own.
  const site = { x:x+64, y };
  mate.send('input', { build:{ op:'tower', ...site, by:captain.id, level:3, cost:0 } });
  const built = await synced(s => s.camp.built===2 && s.players.every(p => !p.buildCd));
  const tower = built.camp.buildings.find(b => b.type==='tower');
  assert.equal(tower.by,partner.id);
  assert.equal(tower.level,1);
  assert.equal(built.camp.materials,5);
  lead.send('input', { build:{ op:'upgrade', ...site } });
  const upgraded = await synced(s => s.camp.materials===0 && s.players.every(p => !p.buildCd));
  assert.equal(upgraded.camp.buildings.find(b => b.id===tower.id).level,2);
  assert.deepEqual(upgraded.players.map(p => p.built),[1,1]);

  lead.send('input', { build:{ op:'core', x:x-64, y } });
  mate.send('input', { build:{ op:'wall', x, y:y+64, cost:0 }, materials:100 });
  const denied = await synced(s => s.events.filter(e => e.type==='buildError').length===2);
  const errors = denied.events.filter(e => e.type==='buildError');
  assert.match(errors.find(e => e.by===captain.id).reason,/已建立/);
  assert.match(errors.find(e => e.by===partner.id).reason,/建材不足/);
  assert.equal(denied.camp.materials,0);
  assert.deepEqual(denied.camp.buildings,upgraded.camp.buildings);
});

test('squad radio orders survive a live join and both browsers get the same durable result', async t => {
  const { connect, game }=await setup(t);
  const a=await connect(),b=await connect();
  a.send('join',{name:'甲',mode:'survival'});
  await a.receive('joined');
  game.spawnDelay=game.nextFlank=game.incidentIn=500;
  game.zombies=[];
  game.dispatch.at=game.t;
  const {state}=await a.receive('state',m=>m.state.station?.decision);
  const serial=state.station.serial;
  b.send('join',{name:'乙'});
  await b.receive('joined');
  a.send('input',{order:{serial,pick:1}});
  const partial=await b.receive('state',m=>m.state.station?.decision?.counts[1]===1);
  assert.equal(partial.state.station.decision.selected,null);
  b.send('input',{order:{serial,pick:1}});
  for(const seat of [a,b]){
    const m=await seat.receive('state',m=>m.state.station?.decision?.selected===1);
    assert.deepEqual(m.state.station.decision.counts,[0,2]);
  }
  game.loot.find(box=>box.room===game.station.room).opened=true;
  const success=await a.receive('state',m=>m.state.reports?.length>0);
  const later=await b.receive('state',m=>m.state.t>success.state.t+.45);
  assert.deepEqual(later.state.reports,success.state.reports);
  assert.equal(later.state.reports[0].name,state.station.story.title);
  assert(later.state.reports[0].ok);
  game.deadline=.01;
  const [first,second]=await Promise.all([a,b].map(c=>c.receive('state',m=>m.state.phase==='lost')));
  assert.deepEqual(first.state.reports,second.state.reports);
  assert.deepEqual(first.state.reports.map(r=>r.ok),[true,false]);
});

test('versioned assets stay reusable, bootstrap and private LAN data are never cached', async t => {
  const {local}=await setup(t);
  const {version}=require('../package.json');
  const get=(file,opts)=>fetch(local+'/'+file,opts);
  const entry=await get('');
  assert.equal(entry.headers.get('cache-control'),'no-store');
  const html=await entry.text();
  const names=Array.from(html.matchAll(/(?:src|href)="([^"]+\.(?:css|js)(?:\?[^"]+)?)"/g),m=>m[1]);
  assert(names.length>20&&names.every(url=>url.endsWith('?v='+version)));
  for(const file of ['models/walker.glb','sfx/field.wav','client.js','style.css']){
    const asset=await get(file+'?v='+version,{method:'HEAD'});
    assert.equal(asset.status,200);
    assert.match(asset.headers.get('cache-control'),/immutable/);
  }
  assert.equal((await get('lan.json')).headers.get('cache-control'),'no-store');
  const tile=await get('ui/skills.webp',{method:'HEAD'});
  assert.equal(tile.status,200);
  const etag=tile.headers.get('etag');
  assert(etag);
  assert.equal((await get('ui/skills.webp',{headers:{'If-None-Match':etag}})).status,304);
});
