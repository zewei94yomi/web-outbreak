'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('../public/game.js');
const Encounters = require('../public/encounters.js');
const Terrain = require('../public/terrain.js');
const { act } = require('../tools/lan-playtest.js');

function wave(number, players = 1, difficulty = 'normal') {
  const game = new Game(() => .25, 'classic');
  for (let i = 0; i < players; i++) game.add(i, '队员' + i);
  game.difficulty = difficulty;
  game.start();
  if (number > 1) {
    game.zombies = [];
    game.wave = number - 1;
    game._beginWave();
  }
  return game;
}

// Keep one stationary enemy alive so we can isolate an objective or attack.
function isolate(game, type = 'normal') {
  const z = game.zombies.find(enemy => enemy.type === type);
  assert.ok(z);
  Object.assign(z, { x: 60, y: 50, speed: 0 });
  game.zombies = [z];
  game.pending = 0;
  game.spawnDelay = Infinity;
  return z;
}

test('a radio retains partial progress, counts only live connected allies and rewards the whole team once', () => {
  const g = wave(5, 4);
  isolate(g);
  g.zombies[0].hp = 100;
  const [lead, ally, remote, offline] = g.players, s = g.station;
  for (const p of g.players) Object.assign(p, { hp: 65, skillCd: 10 });
  Object.assign(lead, { x: s.x - 40, y: s.y });
  Object.assign(offline, { x: s.x, y: s.y });
  g.setConnected(offline.id, false);
  g.step(1);
  const first = g.snapshot();
  assert.equal(first.station.crew, 1);
  assert.equal(first.station.progress, .25);
  lead.y = 420;
  g.step(.4);
  assert.equal(g.snapshot().station.progress, .25);
  lead.y = s.y;
  Object.assign(ally, { x: s.x + 40, y: s.y });
  g.step(1.5);
  assert.equal(g.snapshot().station.done, true);
  assert.equal(g.snapshot().stations, 1);
  assert.equal(first.station.progress, .25);
  assert.equal(g.events.at(-1).type, 'online');
  for (const p of [lead, ally, remote]) {
    assert.equal(p.hp, 90);
    assert.equal(p.skillCd, 0);
  }
  assert.equal(offline.hp, 65);
  g.step(2);
  assert.equal(remote.hp, 90);
  assert.equal(g.stations, 1);
});

test('an unopened cache, even in a cleared warehouse, blocks every route until the right box is searched', () => {
  const routes = new Set();
  for (const seed of [.25, .75]) {
    const g = new Game(() => seed, 'classic');
    g.add(0, '搜救员');
    g.start();
    const s = g.station, p = g.players[0];
    assert.equal(s.kind, 'loot');
    const room = Terrain.roomAt(s.x, s.y);
    assert.equal(room.id, s.room);
    assert.deepEqual([s.x, s.y], [room.cache.x, room.cache.y]);
    assert.ok(Math.hypot(p.x - s.x, p.y - s.y) < 550);
    routes.add(room.id);
    g.zombies = [];
    g.pending = 0;
    g.spawnDelay = Infinity;
    g.loot.find(box => box.room !== room.id).opened = true;
    Object.assign(p, room.cache);
    g.step(.5);
    assert.equal(g.phase, 'playing');
    assert.equal(s.progress, 0);
    g.input(0, { search: true });
    g.step(.5);
    assert.ok(s.progress > 0 && s.progress < 1);
    assert.equal(s.done, false);
    g.step(Game.SEARCH_TIME - .5);
    assert.equal(g.phase, 'break');
    assert.equal(g.stations, 1);
    assert.equal(g.snapshot().station, null);
    g.input(0, { vote: g.choices[0] });
    const socket = g.station.aux;
    assert.equal(room.x < Terrain.W / 2, g.station.x < Terrain.W / 2);
    g.zombies = [];
    g.pending = 0;
    g.station.done = true;
    g.step(.02);
    g.input(0, { vote: g.choices[0] });
    assert.equal(g.station.kind, 'escort');
    assert.deepEqual([g.station.x, g.station.y], [socket.x, socket.y]);
  }
  assert.equal(routes.size, 2);
});

test('every unfinished mission attracts pursuers even after all regular enemies die', () => {
  for (let i = 1; i <= Game.WAVES.length; i++) {
    const g = wave(i);
    g.zombies = [];
    g.pending = 0;
    g.spawnDelay = .1;
    g.step(.2);
    assert.equal(g.phase, 'playing');
    assert.equal(g.pending, 0);
    assert.equal(g.zombies.length, 1);
    assert.equal(g.station.done, false);
    g.station.deadline = .03;
    g.step(.03);
    assert.equal(g.phase, 'lost');
    assert.equal(g.failure, 'timeout');
  }
});

test('spit locks its impact point, allows evasion, and only damages on expiry', () => {
  for (const evade of [false, true]) {
    const g = wave(4);
    const z = isolate(g, 'spitter'), p = g.players[0];
    p.inv = 0;
    Object.assign(z, { x: p.x + 180, y: p.y, attack: 0 });
    g.step(.02);
    const [h] = g.snapshot().hazards;
    assert.equal(h.type, 'acid');
    assert.equal(h.ttl, h.duration);
    assert.equal(h.x, p.x);
    assert.equal(h.damage, undefined);
    if (evade) g.input(p.id, { mx: -1 });
    g.step(h.duration - .02);
    assert.equal(p.hp, p.maxHp);
    assert.equal(g.snapshot().hazards[0].x, h.x);
    assert.equal(h.ttl, h.duration);
    g.step(.02);
    assert.equal(g.snapshot().hazards.length, 0);
    const blast = g.events.find(e => e.type === 'blast');
    assert.equal(blast.r, h.r);
    assert.equal(blast.effect, h.type);
    assert.equal(p.hp, evade ? 100 : 84);
  }
});

test('tanks share one telegraphed throw, so a marked player can escape or shelter the team', () => {
  for (const shield of [false, true]) {
    const g = wave(3, 2);
    const tank = isolate(g, 'tank');
    const [bait, ally] = g.players;
    ally.role = 'guard';
    Object.assign(tank, { x: bait.x + 190, y: bait.y });
    g.zombies.push({ ...tank, id: ++g.serial, y: tank.y + 90 });
    g.step(1.27);
    const [rock] = g.snapshot().hazards;
    assert.equal(g.hazards.length, 1);
    assert.equal(rock.type, 'blast');
    assert.equal(rock.by, tank.id);
    assert.ok(rock.ttl > 1);
    assert.equal(rock.x, bait.x);
    g.input(bait.id, { my: 1 });
    if (shield) g.input(ally.id, { skill: true });
    g.step(rock.ttl - .02);
    assert.equal(ally.hp, 100);
    assert.equal(g.snapshot().hazards[0].y, rock.y);
    g.step(.03);
    assert.equal(ally.hp, shield ? 100 : 76);
    assert.equal(bait.hp, 100);
    assert.equal(g.hazards.length, 0);
  }
});

function reachBoss(g) {
  const remaining = g.pending;
  for (let i = 0; i < remaining && !g.bossSpawned; i++) {
    g.zombies = [];
    g.spawnDelay = 0;
    g.step(.02);
  }
  const boss = g.zombies.find(z => z.type === 'boss');
  assert.ok(boss);
  return boss;
}

test('only one boss joins the fifth wave, then enrage locks a volley onto each surviving player', () => {
  const g = wave(5, 2);
  const boss = reachBoss(g);
  assert.equal(g.events.at(-1).type, 'boss');
  assert.equal(boss.enraged, false);
  // Both survivors are in range with an unobstructed view of the boss.
  Object.assign(boss, { x: Terrain.W / 2, y: Terrain.H / 2 - 300 });
  boss.hp = Math.floor(boss.maxHp / 2);
  g.step(.02);
  const snapshot = g.snapshot();
  assert.equal(snapshot.zombies.find(z => z.type === 'boss').enraged, true);
  assert.equal(snapshot.hazards.length, 3);
  assert.ok(snapshot.hazards.every(h => h.type === 'blast'));
  assert.equal(g.events.at(-1).type, 'rage');
  for (let i = g.pending; i > 0; i--) {
    g.zombies = [boss];
    g.spawnDelay = 0;
    g.step(.02);
    assert.equal(g.zombies.filter(z => z.type === 'boss').length, 1);
  }
  assert.equal(g.pending, 0);
});

test('crew changes scale only unspawned enemies and preserve boss damage fraction', () => {
  const g = wave(5);
  const original = g.pending;
  g.add(1, '增援');
  g.step(.02);
  assert.equal(g.pending, 2 * original);
  g.setConnected(1, false);
  g.step(.02);
  assert.equal(g.pending, original);
  const boss = reachBoss(g);
  const originalHp = boss.maxHp;
  boss.hp = originalHp / 2;
  g.setConnected(1, true);
  g.step(.02);
  assert.equal(boss.maxHp, originalHp * 2);
  assert.equal(boss.hp, boss.maxHp / 2);
});

test('nightmare raises the enemy budget, spawn rate, movement speed and boss HP', () => {
  const normal = wave(5), nightmare = wave(5, 1, 'nightmare');
  assert.equal(nightmare.snapshot().left, Math.round(normal.snapshot().left * 1.35));
  assert.ok(Math.abs(normal.spawnInterval / nightmare.spawnInterval - 1.35) < 1e-8);
  assert.ok(Math.abs(nightmare.zombies[0].speed / normal.zombies[0].speed - 1.15) < 1e-8);
  assert.equal(nightmare.bossHp, Math.round(normal.bossHp * 1.35));
});

test('nightmare warns ahead of moving targets and does not track a change of direction', () => {
  const g = wave(4, 1, 'nightmare'), p = g.players[0];
  const z = isolate(g, 'spitter');
  p.inv = 0;
  Object.assign(z, { x: p.x, y: p.y - 180, attack: 0 });
  g.input(p.id, { mx: 1 });
  g.step(.02);
  const [warning] = g.snapshot().hazards;
  assert.ok(warning.x > p.x + warning.r);
  g.input(p.id, { mx: -1 });
  g.step(warning.duration);
  assert.equal(p.hp, p.maxHp);
  assert.equal(g.events.at(-1).x, warning.x);
});

for (const roles of [['assault'], Object.keys(Game.ROLES)]) {
  const crew = roles.length === 1 ? 'a solo operator' : 'a four-role squad';
  test(crew + ' can secure every objective, defeat the enraged boss and board', () => {
    let seed = 177;
    const g = new Game(() => (seed = seed * 16807 % 2147483647) / 2147483647, 'classic');
    for (const role of roles) g.add(role, role, role);
    g.start();
    let enraged = false, waveKills = 0;
    const zones = new Set();
    while (g.t < 220 && (g.phase === 'playing' || g.phase === 'break')) {
      const s = g.snapshot();
      if (s.station?.kind === 'extract' && !waveKills) waveKills = g.kills;
      for (const p of s.players) {
        for (const z of Terrain.zones) if (Math.hypot(z.x - p.x, z.y - p.y) < 140) zones.add(z.name);
        g.input(p.id, act(s, p));
      }
      for (let tick = 0; tick < 5; tick++) g.step(.02);
      if (g.zombies.some(z => z.enraged)) enraged = true;
    }
    assert.equal(g.phase, 'won');
    assert.equal(g.stations, 5);
    assert.equal(g.upgrades.length, 4);
    assert.ok(zones.size >= 7);
    assert.ok(enraged);
    assert.ok(g.players.every(p => p.kills > 0));
    if (roles.length > 1) assert.ok(g.players.every(p => p.assists > 0));
    assert.ok(waveKills >= roles.length * Game.WAVES.reduce((sum, w) => sum + w.count, 0));
    assert.equal(g.players.reduce((total, p) => total + p.kills, 0), g.kills);
    assert.ok(g.kills > waveKills);
    assert.equal(g.events.at(-1).type, 'evac');
  });
}

test('split the battery run, recover it after a disconnect, and keep the precharge', () => {
  const g = wave(2, 3);
  isolate(g);
  const [runner, guard, medic] = g.players;
  const s = g.station;
  const site = g.snapshot().station;
  assert.equal(site.kind, 'battery');
  Object.assign(guard, { x: site.aux.x, y: site.aux.y });
  g.step(1.5);
  assert.equal(g.snapshot().station.aux.progress, .5);
  assert.equal(site.aux.progress, 0);
  Object.assign(runner, { x: s.x, y: s.y });
  g.step(.02);
  assert.equal(s.carrier, runner.id);
  assert.equal(s.aux, null);
  assert.ok(g.events.some(e => e.type === 'battery' && e.by === runner.id));
  Object.assign(runner, { x: 660, y: 455 });
  g.setConnected(runner.id, false);
  assert.equal(s.carrier, null);
  assert.deepEqual([s.x, s.y], [660, 455]);
  assert.ok(s.aux.progress > .5);
  assert.equal(g.events.at(-1).type, 'dropBattery');
  g.step(2);
  assert.equal(s.aux.done, true);
  assert.equal(s.done, false);
  Object.assign(medic, { x: 660, y: 455 });
  g.step(.02);
  assert.equal(s.carrier, medic.id);
  Object.assign(medic, { x: s.x, y: s.y });
  g.step(.02);
  assert.equal(s.done, true);
  assert.equal(g.stations, 1);
});

test('a fallen or departing battery runner leaves the cell where a teammate can pick it up', () => {
  for (const leave of [false, true]) {
    const g = wave(2, 2);
    isolate(g);
    const s = g.station;
    const [runner, helper] = g.players;
    Object.assign(runner, { x: s.x, y: s.y, inv: 0 });
    g.step(.02);
    assert.equal(s.carrier, runner.id);
    Object.assign(runner, { x: 600, y: 520 });
    if (leave) g.remove(runner.id);
    else g.hurt(runner, 100, 0);
    assert.deepEqual([s.carrier, s.x, s.y], [null, 600, 520]);
    Object.assign(helper, { x: s.x, y: s.y });
    g.step(.02);
    assert.equal(s.carrier, helper.id);
    if (!leave) {
      // A downed online player still counts. Bring them back before handoff.
      g.step(2);
      assert.ok(runner.hp > 0);
      Object.assign(runner, { x: s.x + 45, y: s.y });
    }
    Object.assign(helper, { x: s.x, y: s.y });
    g.step(3);
    assert.ok(s.done);
  }
});

test('escort drone waits when abandoned, moves faster with cover, and slows in a crowd', () => {
  const g = wave(3, 2);
  const z = isolate(g);
  const [lead, ally] = g.players, s = g.station;
  g.step(.5);
  assert.equal(s.progress, 0);
  Object.assign(lead, { x: s.x, y: s.y });
  g.step(.5);
  const solo = s.progress;
  assert.equal(g.snapshot().station.progress, .05);
  Object.assign(ally, { x: s.x, y: s.y });
  g.step(.5);
  const duo = s.progress - solo;
  assert.ok(duo > solo);
  g.setConnected(ally.id, false);
  const prior = s.progress;
  Object.assign(lead, { x: s.x, y: s.y });
  Object.assign(z, { x: s.x + 20, y: s.y });
  g.step(.5);
  assert.ok(s.progress - prior < solo);
  Object.assign(lead, { x: Terrain.W / 2, y: Terrain.H / 2 });
  const stalled = s.progress;
  g.step(1);
  assert.equal(s.progress, stalled);
  Object.assign(z, { x: 60, y: 50 });
  while (!s.done && g.phase === 'playing' && g.t < 18) {
    Object.assign(lead, { x: s.x, y: s.y });
    g.step(.1);
  }
  assert.equal(s.done, true);
  assert.deepEqual([s.x, s.y], [s.aux.x, s.aux.y]);
});

test('map calls follow the moving drone and retire when a battery or tower no longer needs help', () => {
  for (const number of [2, 3, 4]) {
    const g = wave(number, 2);
    isolate(g);
    const [p, ally] = g.players;
    const { x, y, aux } = g.station;
    g.input(p.id, { ping: true, px: x, py: y });
    g.input(ally.id, { ping: true, px: aux.x, py: aux.y });
    g.step(.02);
    assert.equal(g.pings.length, 2);
    Object.assign(p, { x, y });
    if (number === 4) {
      Object.assign(ally, { x: aux.x, y: aux.y });
      g.station.nodeProgress = aux.progress = .95;
      g.step(.5);
      assert.ok(g.station.done);
      assert.equal(g.pings.length, 0);
      continue;
    }
    g.step(.5);
    if (number === 3) {
      const drone = g.pings.find(m => m.by === p.id);
      assert.notEqual(drone.x, x);
      assert.deepEqual([drone.x, drone.y], [g.station.x, g.station.y]);
    } else {
      assert.equal(g.pings.length, 1);
    }
    const other = g.pings.find(m => m.by === ally.id);
    assert.deepEqual([other.x, other.y], [aux.x, aux.y]);
  }
});

test('dual towers can charge sequentially or simultaneously, with both routes delivering one reward', () => {
  for (const split of [false, true]) {
    const g = wave(4, split ? 2 : 1);
    isolate(g);
    const s = g.station;
    const [a, b] = g.players;
    Object.assign(a, { x: s.x, y: s.y });
    if (split) Object.assign(b, { x: s.aux.x, y: s.aux.y });
    g.step(split ? 3 : 2.5);
    if (!split) {
      assert.ok(!s.done);
      g.step(1.5);
      assert.equal(s.label, 'B 塔');
      assert.equal(s.aux.label, 'A 塔');
      assert.equal(s.aux.done, true);
      assert.equal(s.progress, .5);
      Object.assign(a, { x: s.x, y: s.y });
      g.step(4);
    }
    assert.equal(s.done, true);
    assert.equal(g.stations, 1);
  }
});

test('friendly air support locks onto a marked threat, credits operators and never damages survivors', () => {
  const g = wave(5, 2);
  const decoy = isolate(g);
  const s = g.station;
  const [a,b] = g.players;
  for (const p of g.players) Object.assign(p, { x: s.x, y: s.y, inv: 10 });
  const target = { ...decoy, x: s.x, y: s.y + 60, id: ++g.serial, hp: 8, maxHp: 8 };
  g.zombies.push(target);
  g.step(2);
  assert.equal(s.done, true);
  assert.equal(g.snapshot().station.salvos, 3);
  g.input(a.id, { ping: true, px: target.x, py: target.y });
  g.step(.02);
  const strike = g.snapshot().strikes[0];
  assert.equal(g.snapshot().station.salvos, 2);
  assert.deepEqual([strike.x, strike.y], [target.x,target.y]);
  assert.ok(strike.ttl > 0);
  a.inv = b.inv = 0;
  g.step(.8);
  assert.equal(g.zombies.includes(target), false);
  assert.equal(g.zombies.includes(decoy), true);
  assert.equal(g.players.reduce((n,p) => n + p.kills, 0), 1);
  assert.equal(g.players.reduce((n,p) => n + p.assists, 0), 1);
  assert.equal(a.hp + b.hp, a.maxHp + b.maxHp);
  decoy.hp = 100;
  g.step(4);
  assert.equal(g.snapshot().station.salvos, undefined);
  assert.equal(g.snapshot().strikes.length, 0);
  assert.equal(decoy.hp, 82);
});

test('extraction progresses only with a living occupant and pauses its deadline when everyone disconnects', () => {
  const g = wave(5, 2);
  g.stations = 5;
  g.station.done = true;
  g.pending = 0;
  g.zombies = [];
  for (const p of g.players) Object.assign(p, { ammo: 1, inv: 60, skillCd: 7 });
  g.step(.02);
  const s = g.station;
  assert.equal(s.kind, 'extract');
  assert.equal(s.eta, 12);
  assert.ok(g.players.every(p => p.skillCd === 0 && p.ammo === p.mag));
  g.step(1);
  assert.equal(g.snapshot().station.eta, 9);
  assert.equal(g.snapshot().station.crew, 2);
  g.setConnected(0, false);
  g.setConnected(1, false);
  const paused = g.t;
  g.step(10);
  assert.equal(g.t, paused);
  assert.equal(g.snapshot().station.deadline, 47);
  g.setConnected(0, true);
  Object.assign(g.players[0], { x: 55, y: 55 });
  g.step(12);
  assert.equal(g.phase, 'playing');
  assert.equal(g.snapshot().station.eta, 10.8);
  assert.equal(g.snapshot().station.progress, .1);
  assert.ok(g.zombies.every(z => z.type !== 'boss'));
  Object.assign(g.players[0], { x: s.x, y: s.y });
  g.step(10.8);
  assert.equal(g.phase, 'won');
  assert.equal(g.snapshot().left, 0);
});

test('the district covers ten arenas, with distinct elevations, a level landing area and navigable streets', () => {
  const { W, H, zones, height, clear, walkable, waypoint } = Terrain;
  const s = wave(1).snapshot();
  assert.equal(s.w * s.h, 10 * 1200 * 850);
  assert.deepEqual([s.w, s.h], [W, H]);
  assert.equal(zones.length, 9);
  assert.equal(new Set(zones.map(z => z.name)).size, zones.length);
  const elevations = zones.map(z => height(z.x, z.y));
  assert.equal(Math.min(...elevations), -56);
  assert.equal(Math.max(...elevations), 125);
  for (let x = -230; x <= 230; x += 46) {
    for (let y = -230; y <= 230; y += 46) {
      if (Math.hypot(x, y) > 230) continue;
      assert.equal(height(W / 2 + x, H / 2 + y), 0);
      assert.ok(walkable(W / 2 + x, H / 2 + y));
    }
  }
  // All districts are mutually reachable, including by the largest enemy.
  for (const r of [18, 39]) for (const start of zones) for (const goal of zones) {
    let at = start;
    for (let n = 0; n < 14 && (at.x !== goal.x || at.y !== goal.y); n++) {
      const next = waypoint(at, goal, r);
      assert.ok(walkable(next.x, next.y, r));
      assert.ok(clear(at, next, r));
      at = next;
    }
    assert.deepEqual([at.x, at.y], [goal.x, goal.y]);
  }
});

test('reinforcements enter from surrounding streets and close the distance before the next objective', () => {
  const g = wave(2, 4);
  const nearest = z => Math.min(...g.players.map(p => Math.hypot(z.x - p.x, z.y - p.y)));
  for (const z of g.zombies) {
    assert.ok(nearest(z) > 680 && nearest(z) < 900);
    assert.ok(Terrain.walkable(z.x, z.y, z.r));
  }
  g.step(2.5);
  assert.ok(g.zombies.some(z => nearest(z) < 450));
});

test('infected follow a route around cover and spitters cannot attack through it', () => {
  const box = Terrain.buildings.find(b => b.kind === 'container');
  for (const type of ['normal', 'spitter']) {
    const g = wave(4), p = g.players[0];
    const z = isolate(g, type);
    Object.assign(z, { x: box.x, y: box.y - 90, speed: 80, attack: 0 });
    Object.assign(p, { x: box.x, y: box.y + 90, inv: 0 });
    assert.equal(Terrain.clear(z, p), false);
    let rounded = false;
    for (let i = 0; i < 400 && p.hp === p.maxHp; i++) {
      g.step(.02);
      assert.ok(Terrain.walkable(z.x, z.y, z.r));
      if (Math.abs(z.x - box.x) >= box.w / 2 + z.r) rounded = true;
      if (!Terrain.clear(z, p)) assert.equal(g.hazards.length, 0);
    }
    assert.ok(rounded);
    assert.ok(p.hp < p.maxHp);
  }
});

test('a precharged battery still requires a second operator at handoff, unless that seat goes offline', () => {
  for (const disconnect of [false, true]) {
    const g = wave(2, 2);
    isolate(g);
    const [runner, operator] = g.players;
    const s = g.station;
    Object.assign(operator, { x: s.aux.x, y: s.aux.y });
    g.step(3);
    assert.equal(s.aux.done, true);
    Object.assign(operator, { x: 2000, y: 1275 });
    Object.assign(runner, { x: s.x, y: s.y });
    g.step(.02);
    Object.assign(runner, { x: s.x, y: s.y });
    g.step(4);
    assert.equal(s.split, true);
    assert.equal(s.nodeProgress, 1);
    assert.equal(s.carrier, runner.id);
    assert.equal(s.done, false);
    if (disconnect) g.setConnected(operator.id, false);
    else Object.assign(operator, { x: s.x + 40, y: s.y });
    g.step(.02);
    assert.equal(s.done, true);
    assert.equal(s.carrier, null);
    assert.equal(g.stations, 1);
  }
});

test('two players cannot queue at a single relay, and a lost connection allows sequential completion', () => {
  const g = wave(4, 2);
  isolate(g);
  const [a, b] = g.players;
  const s = g.station;
  Object.assign(a, { x: s.x, y: s.y });
  Object.assign(b, { x: s.x + 40, y: s.y });
  g.step(5);
  assert.equal(s.progress, 0);
  Object.assign(b, { x: s.aux.x, y: s.aux.y });
  g.step(1.5);
  assert.equal(g.snapshot().station.progress, .5);
  b.hp = 0;
  g.step(1);
  assert.equal(g.snapshot().station.progress, .5);
  assert.equal(s.split, true);
  assert.match(s.tip, /救起/);
  g.setConnected(b.id, false);
  g.step(2);
  assert.equal(s.split, false);
  assert.equal(s.label, 'B 塔');
  assert.equal(g.snapshot().station.progress, .75);
  Object.assign(a, { x: s.x, y: s.y });
  g.step(2);
  assert.equal(s.done, true);
});

test('a teammate joining after the first tower must hold it while the second tower charges', () => {
  const g = wave(4);
  isolate(g);
  const [a] = g.players;
  const s = g.station;
  Object.assign(a, { x: s.x, y: s.y });
  g.step(4);
  assert.equal(s.aux.done, true);
  Object.assign(a, { x: s.x, y: s.y });
  g.add(1, '增援');
  g.step(4);
  assert.equal(s.split, true);
  assert.equal(s.done, false);
  assert.equal(s.aux.done, false);
  assert.equal(g.snapshot().station.progress, .5);
  Object.assign(g.players[1], { x: s.aux.x, y: s.aux.y });
  g.step(3);
  assert.equal(s.done, true);
});

test('failing to return to the helipad before the deadline loses the rescue', () => {
  const g = wave(5);
  g.pending = 0;
  g.zombies = [];
  g.station.done = true;
  Object.assign(g.players[0], { x: 760, y: 490, inv: 60 });
  g.step(.02);
  assert.equal(g.station.kind, 'extract');
  g.station.deadline = .5;
  g.step(.5);
  assert.equal(g.station.progress, 0);
  assert.equal(g.phase, 'lost');
  assert.equal(g.failure, 'timeout');
});

test('a warning keeps ticking when the final attacker dies before the objective is secured', () => {
  const g = wave(4);
  const spitter = isolate(g, 'spitter'), p = g.players[0];
  p.inv = 0;
  Object.assign(spitter, { x: p.x + 180, y: p.y, attack: 0 });
  g.step(.02);
  const [warning] = g.hazards;
  g.zombies = [];
  g.step(warning.duration);
  assert.equal(g.hazards.length, 0);
  assert.equal(g.phase, 'playing');
  assert.equal(p.hp, p.maxHp - 16);
});

test('a guarded cache calls one immediate squad without spending the wave budget or spawning a second boss', () => {
  const g = wave(5);
  const boss = reachBoss(g);
  const box = g.loot.find(b => b.alarm);
  const room = Terrain.rooms.find(r => r.id === box.room);
  Object.assign(g.players[0], room.cache);
  g.spawnDelay = Infinity;
  const quota = [g.pending, g.budget, g.spawnIndex, g.stations];
  g.input(0, { search: true });
  g.step(Game.SEARCH_TIME);
  const alarm = g.events.find(e => e.type === 'alarm');
  assert.deepEqual([alarm.x, alarm.y, alarm.room, alarm.count], [box.x, box.y, box.room, 3]);
  assert.equal(g.zombies.filter(z => z === boss).length, 1);
  assert.equal(g.zombies.filter(z => z.type === 'fast').length, 3);
  assert.deepEqual([g.pending, g.budget, g.spawnIndex, g.stations], quota);
  assert.equal(Encounters.alarm(g, { ...box }), 0);
  assert.equal(g.events.filter(e => e.type === 'alarm').length, 1);
});

test('alarm arrivals outside each loading bay are visible, passable and count toward wave clearance', () => {
  for (const room of Terrain.rooms.slice(2)) {
    const g = wave(2, 4);
    g.zombies = [];
    g.pending = 0;
    g.station.done = true;
    for (const p of g.players) Object.assign(p, room.cache);
    const box = g.loot.find(b => b.room === room.id);
    assert.equal(Encounters.alarm(g, box), 4);
    assert.equal(Encounters.complete(g), false);
    for (const z of g.zombies) {
      const d = Math.hypot(z.x - room.door.x, z.y - room.door.y);
      assert.ok(d >= 180 && d <= 300 && z.y > room.door.y);
      assert.ok(Terrain.walkable(z.x, z.y, z.r));
      assert.ok(Terrain.clear(room.door, z, z.r));
      assert.ok(Terrain.clear(box, z));
      assert.ok(g.zombies.every(q => q === z || Math.hypot(z.x - q.x, z.y - q.y) > z.r + q.r));
    }
  }
});

test('alarm respects the enemy cap and avoids spawning on a teammate guarding the entrance', () => {
  const g = wave(2, 2);
  const box = g.loot.find(b => b.alarm);
  const { door } = Terrain.roomAt(box.x, box.y);
  const guard = g.players[1];
  Object.assign(guard, { x: door.x, y: door.y + 233 });
  while (g.zombies.length < 63) g.zombies.push({ ...g.zombies[0], id: ++g.serial });
  assert.equal(Encounters.alarm(g, box), 1);
  const z = g.zombies.at(-1);
  assert.ok(Math.hypot(guard.x - z.x, guard.y - z.y) >= 140);
  assert.equal(g.zombies.length, 64);
  assert.equal(Encounters.alarm(g, g.loot.find(b => b.alarm && b !== box)), 0);
  assert.equal(g.zombies.length, 64);
});
