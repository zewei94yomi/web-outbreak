// Real-time smoke test. Start an isolated host and play an entire round using
// only WebSocket messages and the same public snapshots a browser receives.
'use strict';
const { once } = require('node:events');
const assert = require('node:assert/strict');
const { host } = require('../server.js');
const { WebSocket } = require('../vendor/ws');
const Game = require('../public/game.js');
const Terrain = require('../public/terrain.js');
const { bossGoal } = require('../public/charts.js');
const Fortress = require('../public/fortress.js');
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);

// Divide the map into sectors. Budget for the return trip, the south-facing
// warehouse doors and a few seconds of construction before the first raid.
function scout(s, p, index, count) {
  const { core, caches, left } = s.camp;
  const box = Game.nearby(s,p);
  if (box && !box.opened) return { site:p, search:!p.search };
  let site, best = Infinity;
  for (const item of [...caches, ...s.loot]) {
    if (item.opened) continue;
    const angle = Math.atan2(item.y-core.y, item.x-core.x);
    if ((Math.round(count*angle/(2*Math.PI))+count)%count !== index) continue;
    const d = distance(p,item);
    const warehouse = item.room != null;
    if (left < (d+distance(core,item))/130 + (warehouse ? 11 : 8)) continue;
    const score = d - (warehouse ? 115 : 0);
    if (score < best) { best=score; site=item; }
  }
  return site && { site };
}

// Assign one nearby builder. The squad shares a material pool so simultaneous
// commands for the same cell would only race and produce spurious errors.
function defend(s, p, team) {
  const {core, buildings, fronts, materials} = s.camp;
  const nearest = team.reduce((a,b) => distance(a,core)<=distance(b,core) ? a : b);
  if (nearest.id!==p.id || p.buildCd || !materials || distance(p,core)>180) return;
  const order = (op, {x,y}) => ({op,x,y});
  const legal = cmd => Fortress.check(s,p,cmd).ok;
  const jobs = [];
  if (core.hp <= core.maxHp*.8) jobs.push(order('repair',core));
  for (const b of buildings) {
    if (b.type==='tower' && b.ammo<=b.capacity*.15) jobs.push(order('reload',b));
    if (b.type!=='core' && b.hp<=b.maxHp*.6) jobs.push(order('repair',b));
  }
  const urgent = jobs.find(legal);
  if (urgent) return urgent;
  // Four inner towers, a square perimeter and traps in the attack corridors.
  // Build the exposed sides first and save a reserve for repairs and belts.
  const reserve = Math.max(3,s.wave*2);
  if (materials <= reserve) return;
  const slots = [];
  for (let i=0;i<8;i++) {
    const x=Math.round(Math.cos(i*Math.PI/4)), y=Math.round(Math.sin(i*Math.PI/4));
    const cell = (radius, offset=0) => ({
      x:core.x+(x*radius-y*offset)*Fortress.CELL, y:core.y+(y*radius+x*offset)*Fortress.CELL
    });
    const exposed = fronts.some(f => Math.round(Math.atan2(f.y-core.y,f.x-core.x)*4/Math.PI+8)%8===i);
    if (i%2) slots.push({ ...order('tower',cell(1)), priority:0 });
    else for (const offset of [-1,1]) slots.push({ ...order('wall',cell(2,offset)),priority:exposed?2:5 });
    slots.push({ ...order('wall',cell(2)),priority:exposed?1:4 });
    if (exposed) slots.push({ ...order('trap',cell(3)),priority:3 });
  }
  for (const b of buildings) {
    if (b.type!=='core' && b.level<3) slots.push({
      ...order('upgrade',b), priority:b.type==='tower'?(b.level===1?0:3):6
    });
  }
  for (const {op,x,y} of slots.sort((a,b) => a.priority-b.priority)) {
    const cmd = {op,x,y}, check = Fortress.check(s,p,cmd);
    if (check.ok && materials >= check.cost+reserve) return cmd;
  }
}

function campOrders(s,p,team,index) {
  const {core,phase,fronts} = s.camp;
  if (!core) {
    const {x,y} = Terrain.zones[0];
    return {site:{x,y}, build:index===0?{op:'core',x,y}:undefined};
  }
  const lanes = fronts.length || 1;
  const front = fronts[index % lanes] || core;
  const a = Math.atan2(front.y-core.y,front.x-core.x) + Math.floor(index/lanes)*.7;
  const post = {x:core.x+55*Math.cos(a), y:core.y+55*Math.sin(a)};
  const trip = phase==='day' && scout(s,p,index,team.length);
  return {site:post, ...trip, build:defend(s,p,team)};
}

// A runner crossing the windward side of a warehouse may detour to its
// eastern wall. Do not abandon a staffed gun or interrupt a rescue to do it.
function windCover(p,site){
  const protectedAt=q=>Terrain.roomAt(q.x,q.y)||!Terrain.clear({x:q.x-210,y:q.y},q);
  if(protectedAt(p))return protectedAt(site)&&Terrain.clear(p,site,18)?site:p;
  let best=Infinity,point;
  for(const b of [...Terrain.buildings,...Terrain.fortWalls]){
    const q={x:b.x+b.w/2+56,y:b.y};
    const travel=distance(p,q);
    if(travel>385||!Terrain.walkable(q.x,q.y,18))continue;
    const score=travel+.45*distance(q,site);
    if(score<best){best=score;point=q}
  }
  return point||site;
}

function act(s, p) {
  const modern=s.mode&&s.mode!=='classic';
  const objective = s.station && !s.station.done && s.station;
  const team = s.players.filter(q => q.connected && q.hp);
  const index = team.findIndex(q => q.id === p.id);
  const room = s.station?.kind === 'loot' && Terrain.rooms.find(r => r.id === s.station.room);
  // One operator searches while others cover the doorway. At the handoff,
  // hold a fully charged radio until the courier actually gets there.
  const orders = s.camp && s.phase==='playing' && index>=0 && campOrders(s,p,team,index);
  let site = orders?.site || objective;
  if (room && index > 0 && objective) {
    site = { x: room.door.x + (index - 2) * 96, y: room.door.y + 115 };
  } else if (objective?.split && index % 2 && objective.aux) site = objective.aux;
  if(objective?.stalled&&!objective.split)site=objective.aux;
  if(modern&&objective?.kind==='siege'){
    const shift=[[-15,-5],[31,-28],[-25,39],[29,31]][index]||[0,0];
    site={x:objective.x+shift[0],y:objective.y+shift[1]};
    if(objective.aux && (team.length===1||p.id===team.find(q=>q.id!==objective.gunner)?.id))site=objective.aux;
  }
  if(modern&&objective?.kind==='hunt'){
    const boss=s.zombies.find(z=>z.type==='boss');
    if(boss&&Math.hypot(boss.x-p.x,boss.y-p.y)<205&&Terrain.clear(p,boss)){
      const angle=Math.atan2(p.y-boss.y,p.x-boss.x)+.4;
      site={x:boss.x+189*Math.cos(angle),y:boss.y+189*Math.sin(angle)};
      Terrain.fit(site,18);
    }
  }
  if(objective?.windWarning&&p.hp+p.plates<75&&!p.mounted&&!p.shielded&&!p.search&&objective.deadline>45&&
      !objective.started&&!objective.civilians?.some(v=>v.status==='down'))site=windCover(p,site);
  const down = s.players.find(q => q.connected && !q.hp && q.raid?.status!=='dead');
  if (down && team.length) {
    const distance = q => Math.hypot(q.x - down.x, q.y - down.y);
    const rescuer = team.reduce((a,b) => distance(a) <= distance(b) ? a : b);
    if (rescuer.id === p.id) site = down;
  }
  // Pick one public exit for the whole team. Wait for everyone before
  // transmitting and stay in cover if a second squad contests the site.
  const exit=s.port?.exits[(Number(process.env.EXIT)||1)-1]||s.port?.exits[0];
  if(exit&&!down)site=exit;
  const weakPoint = exit?null:bossGoal(s,p);
  if(weakPoint)site=weakPoint;
  const angle = s.t * .8 + p.slot * .17;
  const center = room ? { x: room.x, y: room.door.y + 185 } : s.station || Terrain.zones[0];
  const { x, y } = Terrain.waypoint(p, site || {
    x: center.x + 175 * Math.cos(angle), y: center.y + 175 * Math.sin(angle)
  });
  const steer = Math.max(40, Math.hypot(x - p.x, y - p.y));
  const danger = s.hazards.some(h => h.ttl < .24 && Math.hypot(h.x-p.x, h.y-p.y) < h.r + 25);
  // Keep a mark ready to interrupt incoming siege throws. Assign pairs to
  // different throwers when two attack corridors light up together.
  const hold = s.camp?.phase==='night' && s.wave>=2 && s.phase==='playing' && team.length>1;
  const breakers = hold && s.zombies.filter(z=>z.variant==='breaker' && z.wind);
  const mark = breakers?.length && breakers[Math.floor(index/2)%breakers.length];
  // Protect civilians on the same information the LAN clients receive.
  const close = (a,b,r) => Math.hypot(a.x-b.x,a.y-b.y)<=r && Terrain.clear(a,b);
  const escort = (objective?.civilians || []).filter(v => v.status==='following'||v.status==='down');
  const skill = p.role === 'medic' ? s.players.some(q => q.hp < q.maxHp - 35)
      || escort.some(v => close(v,p,175) && (v.status==='down'||v.hp<v.maxHp*.6))
    : p.role === 'guard' ? danger || objective?.windWarning || s.zombies.some(z => Math.hypot(z.x-p.x, z.y-p.y) < 100)
      || escort.some(v => close(v,p,145) && s.zombies.some(z => close(v,z,100)))
    : s.zombies.length >= 3;
  const reward = s.camp ? Fortress.rewards[p.hp<55?'rescue':p.reserve<p.primaryMag?'arsenal':'grid'].name
    : p.hp<65?'营救伤员':p.reserve<p.primaryMag?'军械分队':'电力支援';
  const vote = modern && s.choices.find(id=>s.routes[id]?.name===reward)
    || ['hollow','rapid','reload'].find(id => s.choices.includes(id)) || s.choices[0];
  return {
    type: 'input', fire: true, assist: true, mx: (x - p.x) / steer, my: (y - p.y) / steer,
    ...(weakPoint?.label?.includes('供血囊') && {ax:(x-p.x)/steer,ay:(y-p.y)/steer}),
    raid:exit&&!exit.calling&&exit.crew===exit.need&&!down?{action:'extract',id:String(exit.id)}:undefined,
    build: orders?.build,
    search: !!orders?.search || !!(room && objective && !p.search && Game.nearby(s, p)?.room === room.id),
    tactic:modern&&!p.tacticCd && (s.zombies.some(z=>Math.hypot(z.x-p.x,z.y-p.y)<240)||objective?.kind==='siege'&&objective.started),
    fabricate:modern&&s.parts>0&&p.reserve<p.primaryMag*.7&&!p.mounted,
    support:modern&&!index&&!s.supportCd&&s.parts>=4&&(s.zombies.length>9||objective?.kind==='hunt'),
    fortify:modern&&objective?.kind==='siege'&&objective.integrity<=60&&s.parts>=2,
    kit: p.kits > 0 && p.hp < p.maxHp - 40,
    dash: danger && !p.dashCd, skill: skill && !p.skillCd, ping: !p.pingCd && (!hold || !!mark),
    ...(mark && {px:mark.x, py:mark.y}), vote
  };
}

async function play(local, role, size, mode, sortie) {
  const ws = new WebSocket(local.replace('http:', 'ws:') + '/ws', { origin: local });
  await once(ws, 'open');
  return new Promise((resolve, reject) => {
    let id, leader = false, launched = false, wave = 0, next = 0, bytes = 0, packets = 0;
    const seen = new Set(), chains = new Set();
    const send = msg => ws.send(JSON.stringify(msg));
    ws.on('error', reject);
    ws.on('close', () => reject(Error('Unexpected disconnect for ' + role)));
    ws.on('message', data => {
      const m = JSON.parse(data);
      if (m.type === 'error') return reject(Error(m.message));
      if (m.type === 'joined') {
        id = m.id;
        send({ type: 'ready', ready: true });
      }
      if (m.type === 'lobby' && id) leader = m.leader === id;
      if (m.type === 'lobby' && leader && id && !launched && m.players.length === size &&
          m.players.every(p => p.id === id || p.ready)) {
        launched = true;
        send({ type: 'launch' });
      }
      if (m.type !== 'state') return;
      const s = m.state;
      bytes += data.length;
      packets++;
      if (leader && s.wave !== wave) {
        wave = s.wave;
        console.log('Wave', wave, 'at', s.t, 's | kills', s.kills, '| objectives', s.stations);
      }
      if (s.station) seen.add(s.station.kind);
      if (s.camp) {
        seen.add(s.camp.phase);
        for (const b of s.camp.buildings) seen.add(b.type);
      }
      if (s.loot.some(box => box.opened)) seen.add('search');
      if (s.strikes.length) seen.add('strike');
      if (s.hazards.some(h => h.type === 'blast' &&
          s.zombies.some(z => z.id === h.by && z.type === 'tank'))) seen.add('throw');
      for (const event of s.events) if (event.type === 'chain') chains.add(event.id);
      const p = s.players.find(q => q.id === id);
      if (!p) return reject(Error('Missing player'));
      if (s.phase === 'won' || s.phase === 'lost') {
        return resolve({ role, phase: s.phase, wave: s.wave, stations: s.stations, upgrades: s.upgrades.length,
          stages: [...seen].join('/'), chains: chains.size, seconds: s.t,
          ...(s.camp && {core:s.camp.core?.hp, built:p.built, gathered:p.gathered, repairs:p.repairs}),
          kills: p.kills, assists: p.assists, revives: p.revives, healing: p.healing,
          packets, kBps: Math.round(bytes / s.t / 1000) });
      }
      if (s.t >= next) {
        send(act(s, p));
        next = s.t + .09;
      }
    });
    if(mode==='raid')send({type:'career'});
    send({ type: 'join', wait: true, name: Game.ROLES[role].name, role, mode, sortie });
  });
}

async function run() {
  const roles = process.argv.includes('--solo') ? ['assault'] : Object.keys(Game.ROLES);
  const mode = process.argv.find(k=>Object.hasOwn(Game.MODES,k))||'survival';
  const sortie = Number(process.env.ZONE)||1;
  let seed = Number(process.env.SEED)||177;
  const game = new Game(() => (seed = seed * 16807 % 2147483647) / 2147483647);
  game.mode=mode;
  const archiveDir = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'outbreak-test-'));
  const { local, server, room } = await host({ port: 0, game, archiveDir });
  const timeout = setTimeout(() => {
    for (const ws of room.clients) ws.terminate();
  }, 970000);
  try {
    const squad = await Promise.all(roles.map(role => play(local, role, roles.length,mode,mode==='raid'?sortie:0)));
    console.table(squad);
    for (const p of squad) {
      assert.equal(p.phase, 'won');
      if(mode==='raid'){
        assert.equal(p.wave,1);
        continue;
      }
      if (mode==='siege') {
        assert.equal(p.stations, 10);
        assert.equal(p.wave, 5);
        assert.ok(p.core>0 && p.gathered>0);
      } else assert.ok(p.stations >= 17);
      assert.ok(p.seconds>=300&&p.seconds<=901);
      assert.equal(p.upgrades, 4);
      if (roles.length > 1) assert.ok(p.chains > 1 && p.chains === squad[0].chains);
      const stages = mode==='siege' ? ['camp','day','dusk','night','search','core','tower','trap','wall']
        : ['loot', 'search', 'siege', 'radio', 'hunt', 'extract', 'escort'];
      for (const kind of stages) {
        assert.ok(p.stages.split('/').includes(kind), kind + ' snapshot never received');
      }
      assert.equal(p.seconds, squad[0].seconds);
      assert.ok(p.kills && (roles.length === 1 || p.assists));
    }
  } finally {
    clearTimeout(timeout);
    for (const ws of room.clients) ws.terminate();
    server.close();
  }
}
module.exports = { act };
if (require.main === module) run().catch(err => { console.error(err); process.exitCode = 1; });
