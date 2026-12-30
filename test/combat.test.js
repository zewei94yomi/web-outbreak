'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('../public/game.js');
const Terrain = require('../public/terrain.js');

// Park a last zombie out of range to isolate weapons, cooldowns and the vote.
function squad(...roles) {
  const g = new Game(() => 0.25, 'classic');
  roles.forEach((role, id) => g.add(id, '队员' + id, role));
  g.start();
  g.pending = 0;
  g.zombies = [Object.assign(g.zombies[0], { x: 40, y: 40, speed: 0 })];
  return g;
}

function enemy(g, dx, dy, hp = 10) {
  const p = g.players[0];
  const z = { ...g.zombies[0], id: ++g.serial, x: p.x + dx, y: p.y + dy, hp, maxHp: hp };
  g.zombies.push(z);
  return z;
}

function intermission(g) {
  g.station.done = true;
  g.pending = 0;
  g.zombies = [];
  g.step(0.02);
  assert.equal(g.phase, 'break');
  assert.equal(g.wait, 7);
  assert.equal(new Set(g.choices).size, 3);
}

test('role changes require a lobby, regroup and replay clear combat data but keep seats', () => {
  const g = new Game();
  g.difficulty = 'nightmare';
  assert.ok(g.add(0, '甲', '__proto__'));
  assert.ok(g.add(1, '乙', 'medic'));
  assert.equal(g.players[0].role, 'assault');
  assert.equal(g.setRole(0, 'constructor'), false);
  assert.ok(g.setRole(0, 'guard'));
  g.setConnected(1, false);
  g.start();
  assert.equal(g.setRole(0, 'assault'), false);
  assert.equal(g.regroup(), false);
  const [p, q] = g.players;
  assert.equal(p.hp, 130);
  assert.equal(q.connected, false);
  g.input(0, { skill: true });
  g.step(0.02);
  assert.equal(g.fields.length, 1);
  p.kills = 20;
  g.phase = 'lost';
  assert.ok(g.regroup());
  const lobby = g.snapshot();
  assert.equal(lobby.phase, 'lobby');
  assert.equal(lobby.difficulty, 'nightmare');
  assert.equal(lobby.fields.length, 0);
  assert.equal(p.kills, 0);
  assert.equal(p.skillCd, 0);
  assert.equal(p.role, 'guard');
  assert.equal(q.slot, 1);
  assert.equal(q.connected, false);
  assert.ok(g.setRole(0, 'engineer'));
  assert.ok(g.start());
  assert.equal(p.mag, Game.ROLES.engineer.mag);
  assert.equal(p.hp, 100);
});

test('a dash retains the tap direction, grants brief immunity, respects bounds and cannot chain', () => {
  const g = squad('medic');
  const [p] = g.players;
  p.inv = 0;
  g.input(0, { dash: true, my: -1, ax: 1 });
  g.input(0, {});
  g.step(0.18);
  assert.deepEqual([p.x, p.y], [2000, 1149]);
  assert.equal(g.hurt(p, 9, 99), 0);
  assert.equal(g.events[0].type, 'dash');
  assert.equal(g.events[0].y2, 1149);
  g.input(0, { dash: true, ax: 1 });
  g.step(0.2);
  assert.equal(p.x, 2000);
  assert.equal(g.hurt(p, 9, 99), 9);
  g.step(Game.DASH_CD);
  p.x = Terrain.W - 50;
  g.input(0, { dash: true, ax: 1 });
  g.step(0.18);
  assert.equal(p.x, Terrain.W - 18);
});

test('engineer pierces at most three and shotgun fans out with distance falloff', () => {
  const g = squad('engineer');
  const line = [75, 115, 155, 195].map(x => enemy(g, x, 0));
  const side = enemy(g, 100, 45);
  g.input(0, { fire: true, ax: 1 });
  g.step(0.02);
  assert.deepEqual(line.map(z => z.hp), [7, 7, 7, 10]);
  assert.equal(side.hp, 10);
  assert.equal(g.events[0].x2, line[2].x);
  assert.equal(g.players[0].ammo, g.players[0].mag - 1);

  const h = squad('guard');
  const group = [[90, 0], [120, -42], [150, 65], [200, 10], [250, 0], [-100, 0]];
  const targets = group.map(([x, y]) => enemy(h, x, y));
  h.input(0, { fire: true, ax: 1 });
  h.step(0.02);
  assert.deepEqual(targets.map(z => z.hp), [7, 7, 7, 8, 10, 10]);
  assert.equal(h.players[0].ammo, h.players[0].mag - 1);
});

test('boost affects all shooters before firing and grants support assists once per kill', () => {
  const g = squad('medic', 'assault');
  enemy(g, 150, 0, 2);
  g.input(0, { fire: true });
  g.input(1, { skill: true });
  g.input(1, {});
  g.step(0.1);
  const [shooter, leader] = g.players;
  assert.equal(shooter.kills, 1);
  assert.equal(leader.assists, 1);
  assert.ok(shooter.boost > 4.9);
  g.input(1, { skill: true });
  g.step(5);
  assert.equal(shooter.boost, 0);
  assert.ok(leader.skillCd > 12);
  assert.equal(g.snapshot().players[1].assists, 1);
});

test('medic pulse counts actual ally HP restored, revives nearby players and cannot cross the map', () => {
  const g = squad('medic', 'assault', 'guard', 'engineer');
  const [medic, wounded, down, distant] = g.players;
  medic.hp = 40;
  wounded.hp = 78;
  down.hp = 0;
  distant.x += 350;
  distant.hp = 10;
  g.input(0, { skill: true });
  g.step(0.02);
  assert.deepEqual(g.players.map(p => p.hp), [85, 100, 55, 10]);
  assert.equal(medic.healing, 22);
  assert.equal(medic.revives, 1);
  assert.equal(g.events.find(e => e.type === 'heal' && e.target === 1).amount, 22);
  assert.ok(down.inv > 1.9);
});

test('guard field stays where cast, protects allies and expires', () => {
  const g = squad('guard', 'medic', 'assault');
  const [p, ally, outside] = g.players;
  for (const q of g.players) q.inv = 0;
  outside.x += 350;
  g.input(0, { skill: true });
  g.step(0.02);
  const s = g.snapshot();
  assert.deepEqual(s.players.map(q => q.shielded), [true, true, false]);
  assert.equal(g.hurt(ally, 30, 1), 0);
  assert.equal(g.hurt(outside, 30, 1), 30);
  p.x -= 220;
  assert.equal(g.hurt(p, 30, 1), 30);
  g.step(4);
  assert.equal(g.fields.length, 0);
  assert.equal(g.hurt(ally, 30, 1), 30);
  assert.equal(s.fields[0].ttl, 4);
});

test('turret uses its own ammo and owner credit, and despawns on owner removal or expiry', () => {
  const g = squad('engineer', 'medic');
  const [p] = g.players;
  enemy(g, 180, 0, 2);
  g.input(0, { skill: true });
  g.step(0.36);
  assert.equal(p.kills, 1);
  assert.equal(p.ammo, p.mag);
  assert.equal(g.events.filter(e => e.weapon === 'turret').length, 2);
  g.step(8);
  assert.equal(g.fields.length, 0);
  g.step(p.skillCd);
  g.input(0, { skill: true });
  g.step(0.02);
  assert.equal(g.fields.length, 1);
  g.remove(0);
  assert.equal(g.fields.length, 0);
});

test('a focus mark tracks the enemy, doubles damage, obeys cooldown and disappears on kill', () => {
  const g = squad('assault', 'medic');
  const marked = enemy(g, 205, 0, 4);
  const near = enemy(g, 120, 90);
  g.input(1, { ping: true, px: marked.x, py: marked.y });
  g.input(0, { fire: true });
  g.step(0.02);
  assert.equal(marked.hp, 2);
  assert.equal(near.hp, 10);
  assert.equal(g.snapshot().zombies.find(z => z.id === marked.id).marked, true);
  marked.x += 10;
  g.input(1, { ping: true, px: 350, py: 300 });
  g.step(0.02);
  assert.equal(g.snapshot().pings[0].x, marked.x);
  g.step(0.12);
  assert.equal(g.pings.length, 0);
  assert.equal(g.players[1].assists, 1);
  assert.equal(g.players[0].kills, 1);
  assert.ok(!JSON.stringify(g.snapshot()).includes('contributors'));
});

test('assisted fire protects against a close attacker first, damage and mark assists are deduplicated', () => {
  const g = squad('assault', 'assault');
  const marked = enemy(g, 180, 0, 4);
  enemy(g, 40, 0, 1);
  g.input(1, { ping: true, px: marked.x, py: marked.y, fire: true, ax: 1 });
  g.input(0, { fire: true });
  g.step(0.02);
  g.input(1, {});
  assert.equal(marked.hp, 2);
  assert.equal(g.players[0].kills, 1);
  g.step(0.14);
  assert.equal(g.players[1].assists, 1);
});

test('Q answers a distant teammate, striking the marked enemy and up to five nearby enemies', () => {
  const g = squad('assault', 'medic');
  const [leader, responder] = g.players;
  responder.x = 130;
  const marked = enemy(g, 170, 0, 8);
  const victims = Array.from({ length: 6 }, (_, i) =>
    enemy(g, 170 + (50 + i * 20) * Math.cos(i), (50 + i * 20) * Math.sin(i), 3));
  const distant = enemy(g, 170, 192);
  enemy(g, -430, 0);
  g.input(leader.id, { ping: true, px: marked.x, py: marked.y });
  g.step(.02);
  const before = g.snapshot();
  assert.equal(before.players[0].linkTarget, null);
  assert.equal(before.players[1].linkTarget, marked.id);
  g.input(responder.id, { ping: true });
  g.step(.02);
  const after = g.snapshot();
  const lightning = after.events.find(e => e.type === 'chain');
  assert.equal(lightning.target, marked.id);
  assert.equal(lightning.by, responder.id);
  assert.equal(lightning.partner, leader.id);
  assert.equal(lightning.links.length, 5);
  assert.equal(after.chainCd, 12);
  assert.ok(after.players.every(p => p.linkTarget === null && p.hp === p.maxHp));
  assert.equal(responder.kills, 6);
  assert.equal(leader.assists, 6);
  assert.equal(victims[5].hp, 3);
  assert.equal(distant.hp, 10);
  assert.equal(g.pings.length, 0);
  lightning.links[0].x = -1;
  assert.ok(g.snapshot().events.find(e => e.type === 'chain').links[0].x > 0);
});

test('simultaneous map calls trigger once, respect other selections and share a cooldown', () => {
  const g = squad('medic', 'guard', 'engineer', 'assault');
  const primary = enemy(g, 156, 0, 80);
  const secondary = enemy(g, -186, 0, 80);
  const mark = (who, target) => g.input(who, { ping: true, px: target.x, py: target.y });
  mark(0, primary);
  mark(1, secondary);
  mark(2, primary);
  mark(3, secondary);
  g.step(.02);
  assert.equal(g.events.filter(e => e.type === 'chain').length, 1);
  assert.equal(primary.hp, 72);
  assert.equal(secondary.hp, 80);
  g.step(2.5);
  assert.ok(g.snapshot().players.every(p => p.linkTarget === null));
  mark(0, primary);
  mark(1, primary);
  g.step(.02);
  assert.equal(primary.hp, 72);
  assert.ok(g._marked(primary));
  g.step(Game.CHAIN_CD);
  mark(0, primary);
  mark(1, primary);
  g.step(.02);
  assert.equal(primary.hp, 64);
  g.phase = 'won';
  g.start();
  assert.equal(g.snapshot().chainCd, 0);
});

test('an expired, solo, dropped or downed mark cannot trigger lightning', () => {
  for (const mode of ['solo', 'expired', 'drop', 'down', 'leave']) {
    const g = squad('assault', 'medic');
    const target = enemy(g, 160, 0, 40);
    g.input(0, { ping: true });
    g.step(.02);
    if (mode === 'expired') g.step(4);
    if (mode === 'solo') g.step(2.6);
    if (mode === 'drop') g.setConnected(0, false);
    if (mode === 'leave') g.remove(0);
    if (mode === 'down') {
      g.players[0].inv = 0;
      g.hurt(g.players[0], 100, 5);
    }
    const caller = mode === 'solo' ? 0 : 1;
    assert.equal(g.snapshot().players.find(p => p.id === caller).linkTarget, null);
    g.input(caller, { ping: true });
    g.step(.02);
    assert.equal(g.chainCd, 0);
    assert.equal(target.hp, 40);
  }
});

test('a downed member can call for help and two nearby rescuers halve the required time', () => {
  const g = squad('assault', 'guard', 'medic');
  const [p, q, r] = g.players;
  Object.assign(q, { x: p.x - 50, y: p.y });
  Object.assign(r, { x: p.x + 50, y: p.y });
  p.inv = 0;
  g.input(0, { ping: true, px: 5000, py: -30 });
  g.step(0.02);
  assert.deepEqual([g.pings[0].kind, g.pings[0].x, g.pings[0].y], ['rally', Terrain.W, 0]);
  g.hurt(p, 100, 7);
  assert.equal(g.pings[0].kind, 'help');
  g.input(0, { skill: true, dash: true, fire: true });
  g.step(0.5);
  assert.equal(g.snapshot().players[0].revive, 0.5);
  g.step(0.5);
  assert.equal(p.hp, 55);
  assert.equal(p.skillCd, 0);
  assert.equal(p.dashCd, 0);
  assert.deepEqual([q.revives, r.revives], [1, 1]);
  assert.equal(g.pings.length, 0);
});

test('offline members cannot rescue, take hits or prevent a loss, empty connections pause time', () => {
  const g = squad('assault', 'medic', 'guard');
  const [p, q, r] = g.players;
  p.hp = 0;
  q.x = p.x + 40;
  q.inv = 0;
  r.x += 320;
  g.setConnected(q.id, false);
  g.input(q.id, { skill: true });
  g.step(2.1);
  assert.equal(g.hurt(q, 10, 8), 0);
  assert.equal(p.hp, 0);
  assert.equal(p.revive, 0);
  g.setConnected(p.id, false);
  g.setConnected(r.id, false);
  const paused = g.t;
  g.step(3);
  assert.equal(g.t, paused);
  g.setConnected(p.id, true);
  g.step(0.02);
  assert.equal(g.phase, 'lost');
});

test('break votes can change, ignore invalid choices and disconnected voters, resolve ties left to right', () => {
  const g = squad('assault', 'medic', 'engineer');
  intermission(g);
  const [a, b, c] = g.choices;
  g.input(0, { vote: c });
  g.input(0, { vote: a });
  g.input(0, { vote: '__proto__' });
  g.input(1, { vote: b });
  g.input(2, { vote: b });
  g.setConnected(2, false);
  assert.deepEqual(g.snapshot().players.map(p => p.vote), [a, b, '']);
  g.step(g.wait);
  assert.deepEqual(g.upgrades, [a]);
  assert.equal(g.events.find(e => e.type === 'upgrade').target, a);
  assert.deepEqual(g.choices, []);
  assert.ok(g.players.every(p => p.vote === ''));
  g.setConnected(2, true);
  intermission(g);
  const second = g.choices[2];
  assert.ok(!g.choices.includes(a));
  g.input(0, { vote: g.choices[0] });
  g.input(1, { vote: second });
  g.input(2, { vote: second });
  g.step(g.wait);
  assert.deepEqual(g.upgrades, [a, second]);
  intermission(g);
  const noVote = g.choices[0];
  g.step(g.wait);
  assert.deepEqual(g.upgrades, [a, second, noVote]);
});

test('voted loadout upgrades apply once to all roles and late arrivals, then reset on replay', () => {
  const g = squad('assault');
  for (const id of ['armor', 'drum', 'charge', 'boots']) {
    intermission(g);
    g.choices = [id, 'triage', 'rapid'];
    g.input(0, { vote: id });
    g.step(g.wait);
  }
  g.add(1, '增援', 'guard');
  const [p, q] = g.players;
  assert.deepEqual([p.maxHp, p.hp, p.mag, p.skillMax, p.dashMax], [130, 130, 36, 12.6, 2]);
  assert.deepEqual([q.maxHp, q.hp, q.mag, q.skillMax, q.dashMax], [160, 160, 12, 12.6, 2]);
  g.phase = 'won';
  g.start();
  assert.deepEqual(g.upgrades, []);
  assert.deepEqual([q.maxHp, q.hp, q.mag, q.skillMax, q.dashMax], [130, 130, 8, 18, 3]);
});

test('fire-rate, armor-piercing, reload and triage upgrades change real shots and recovery', () => {
  const g = squad('assault', 'medic');
  const [p, ally] = g.players;
  g.upgrades = ['rapid', 'hollow', 'reload', 'triage'];
  g._applyUpgrades(p);
  const tank = enemy(g, 130, 0);
  tank.type = 'tank';
  p.hp = 25;
  g.drops.push({ id: ++g.serial, x: p.x, y: p.y });
  Object.assign(ally, { hp: 0, x: p.x - 55, y: p.y });
  g.input(0, { fire: true });
  g.step(0.125);
  assert.equal(tank.hp, 6);
  assert.equal(p.hp, 80);
  g.input(0, { reload: true });
  g.step(0.025);
  assert.equal(p.reload, 0.72);
  g.step(0.72);
  assert.equal(p.ammo, p.mag);
  g.step(0.13);
  assert.equal(ally.hp, 55);
});

test('supply drops use the shared kill count and the selected difficulty', () => {
  for (const [difficulty, interval] of [['normal', 8], ['nightmare', 12]]) {
    const g = squad('assault');
    g.difficulty = difficulty;
    g.kills = interval - 2;
    enemy(g, 110, 0, 1);
    const last = enemy(g, 225, 0, 1);
    g.input(0, { fire: true });
    g.step(0.02);
    assert.equal(g.drops.length, 0);
    g.step(0.14);
    assert.equal(g.drops.length, 1);
    assert.equal(g.drops[0].x, last.x);
  }
});

test('radio and supply calls use real map objects and expire after the objective', () => {
  const g = squad('assault','guard');
  g.station = { x: 180, y: 150, r: 105, crew: 0, progress: 0, done: false };
  g.drops.push({id: ++g.serial, x: 770, y: 465});
  g.input(0, { ping: true, px: 181, py: 151 });
  g.input(1, { ping: true, px: 775, py: 460 });
  g.step(.02);
  assert.deepEqual(g.snapshot().pings.map(m => [m.kind,m.x,m.y]), [
    ['radio',180,150], ['supply',770,465]
  ]);
  g.station.done = true;
  g.drops = [];
  g.step(.02);
  assert.equal(g.pings.length, 0);
});

test('legacy wide aim on all four weapons locks before firing, recovers a missed aim and conserves idle ammunition', () => {
  for (const role of Object.keys(Game.ROLES)) {
    const g = squad(role), p = g.players[0];
    const side = enemy(g, 0, 150);
    g.input(p.id, { assist: true, wideAim: true, ax: 1 });
    g.step(.02);
    assert.equal(p.a, Math.PI / 2);
    assert.equal(p.ammo, p.mag);
    g.input(p.id, { fire: true, assist: true, wideAim: true, ax: 1 });
    g.step(.02);
    assert.equal(g.events[0].target, side.id);
    assert.equal(p.ammo, p.mag - 1);
    assert.ok(side.hp < side.maxHp);
    g.zombies = g.zombies.filter(z => z !== side);
    g.step(1.2);
    assert.equal(p.ammo, p.mag - 1);
    const front = enemy(g, 165, 0);
    enemy(g, 0, 55);
    g.step(.02);
    assert.equal(g.events[0].target, front.id);
  }
});

test('a lone survivor immediately equips a choice and begins the next wave', () => {
  for (const disconnected of [false, true]) {
    const g = squad('guard');
    if (disconnected) {
      g.add(1, '离线', 'medic');
      g.setConnected(1, false);
    }
    intermission(g);
    const [,, choice] = g.choices;
    g.input(0, { vote: 'bad' });
    assert.equal(g.phase, 'break');
    g.input(0, { vote: choice });
    assert.equal(g.phase, 'playing');
    assert.equal(g.wave, 2);
    assert.equal(g.wait, 0);
    assert.deepEqual(g.upgrades, [choice]);
    assert.equal(g.snapshot().confirming, false);
    g.input(0, { vote: choice });
    assert.equal(g.wave, 2);
  }
});

test('all online votes open a short editable confirmation and packets do not restart it', () => {
  const g = squad('medic', 'engineer');
  intermission(g);
  const [a, b] = g.choices;
  g.input(0, { vote: a });
  g.step(.4);
  assert.equal(g.snapshot().confirming, false);
  assert.equal(g.snapshot().wait, 6.6);
  g.input(1, { vote: b });
  assert.equal(g.snapshot().confirming, true);
  assert.equal(g.snapshot().wait, .6);
  g.step(.3);
  g.input(0, { vote: b });
  assert.equal(g.snapshot().wait, .6);
  g.step(.3);
  g.input(1, { vote: b });
  g.step(.29);
  assert.equal(g.phase, 'break');
  g.step(.01);
  assert.equal(g.wave, 2);
  assert.deepEqual(g.upgrades, [b]);
});

test('new arrivals cancel fast confirmation, while drops and deadlines unblock voters', () => {
  const g = squad('guard', 'engineer');
  intermission(g);
  const [a] = g.choices;
  g.input(0, { vote: a });
  g.input(1, { vote: a });
  g.step(.4);
  g.add(2, '增援', 'assault');
  assert.equal(g.snapshot().wait, 6.6);
  assert.equal(g.snapshot().confirming, false);
  g.step(.5);
  g.setConnected(2, false);
  assert.equal(g.snapshot().wait, .6);
  g.step(.2);
  g.setConnected(2, true);
  assert.equal(g.snapshot().wait, 5.9);
  g.step(5.7);
  g.remove(2);
  assert.equal(g.snapshot().wait, .2);
  g.step(.2);
  assert.equal(g.wave, 2);
  intermission(g);
  g.input(0, { vote: g.choices[1] });
  g.setConnected(1, false);
  assert.equal(g.wave, 3);
});

test('every role tracks while idle, stops when released and clears the reticle on disconnect or break', () => {
  for (const role of Object.keys(Game.ROLES)) {
    const g = squad(role), p = g.players[0];
    const target = enemy(g, 0, 150);
    g.step(1.2);
    assert.equal(g.snapshot().players[0].aimTarget, target.id);
    assert.equal(p.a, Math.PI / 2);
    assert.equal(p.ammo, p.mag);
    assert.equal(target.hp, 10);
    g.input(0, { fire: true, assist: true });
    g.step(.02);
    g.input(0, { fire: false, assist: true });
    target.x += 55;
    g.step(1.2);
    assert.equal(g.snapshot().players[0].aimTarget, target.id);
    assert.ok(p.a < Math.PI / 2);
    assert.equal(p.ammo, p.mag - 1);
    assert.equal(g.events.some(e => e.type === 'shot'), false);
    g.setConnected(0, false);
    assert.equal(g.snapshot().players[0].aimTarget, null);
    g.setConnected(0, true);
    g.step(.02);
    assert.equal(g.snapshot().players[0].aimTarget, target.id);
    intermission(g);
    assert.equal(g.snapshot().players[0].aimTarget, null);
  }
});

test('a container stops walking and dashes, clips bullets and blocks piercing, shotgun and turret fire', () => {
  const box = Terrain.buildings.find(b => b.kind === 'container');
  const face = box.y - box.h / 2;
  for (const role of ['engineer', 'guard']) {
    const g = squad(role), p = g.players[0];
    Object.assign(p, { x: box.x, y: face - 90 });
    const hidden = enemy(g, 0, 90 + box.h + 42);
    g.input(0, { fire: true, assist: true, skill: true });
    g.step(.02);
    assert.equal(p.aimTarget, null);
    assert.equal(p.ammo, p.mag);
    g.input(0, { fire: true, assist: false, ay: 1 });
    g.step(.02);
    assert.equal(g.events.find(e => e.type === 'shot').y2, face);
    g.input(0, {});
    g.step(.5);
    const exposed = enemy(g, 0, 50);
    g.input(0, { fire: true });
    g.step(.02);
    assert.ok(exposed.hp < exposed.maxHp);
    assert.equal(hidden.hp, hidden.maxHp);
    g.input(0, { dash: true, my: 1 });
    g.step(.18);
    assert.equal(p.y, face - 18);
    assert.equal(g.events.find(e => e.type === 'dash').y2, p.y);
    g.step(.8);
    assert.equal(p.y, face - 18);
    assert.equal(hidden.hp, hidden.maxHp);
  }
});

test('a downhill sightline increases effective range and a descending survivor moves faster', () => {
  const g = squad('assault'), p = g.players[0];
  Object.assign(p, { x: 2000, y: 600 });
  const target = enemy(g, 0, 340);
  assert.ok(340 > Game.ROLES.assault.range);
  g.step(.02);
  assert.equal(p.aimTarget, target.id);
  [p.y, target.y] = [target.y, p.y];
  g.step(.02);
  assert.equal(p.aimTarget, null);
  p.y = 690;
  g.input(0, { my: 1 });
  g.step(.5);
  assert.ok(p.y > 690 + .5 * 172);
});
