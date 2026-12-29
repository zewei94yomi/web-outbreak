'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Game = require('../public/game.js');
const Terrain = require('../public/terrain.js');

function playing(count = 1) {
  let seed = 77;
  const g = new Game(() => (seed = (seed * 16807) % 2147483647) / 2147483647, 'classic');
  for (let i = 0; i < count; i++) assert.ok(g.add(i, '玩家' + i));
  assert.ok(g.start());
  return g;
}

test('2.x packets keep the survivor, enemies and radio visible without airstrike data', () => {
  const g = new Game();
  g.add('1', '重装兵', 'guard');
  g.start();
  const packet = g.snapshot();
  delete packet.strikes;
  delete packet.chainCd;
  delete packet.players[0].linkTarget;
  const first = Game.normalizeSnapshot(packet);
  assert.equal(first.classic, true);
  assert.deepEqual([...first.strikes, ...first.hazards], []);
  assert.equal(first.players[0].hp, 130);
  assert.ok(first.zombies.length);
  const radio = Game.normalizeSnapshot({ ...packet, wave: 2,
    station: { x: 285, y: 225, r: 105, progress: .25, crew: 1, done: false } });
  assert.equal(radio.station.kind, 'radio');
  assert.equal(radio.station.label, '电台');
  assert.equal(radio.station.nodeProgress, .25);
});

test('current snapshots preserve airstrikes and mission data on the client', () => {
  const g = playing();
  g._beginWave();
  g.strikes.push({ x: 400, y: 300, r: 167, duration: .78, ttl: .6 });
  const packet = g.snapshot();
  const expected = structuredClone(packet);
  assert.deepEqual(Game.normalizeSnapshot(packet), expected);
  assert.equal(packet.station.kind, 'battery');
  assert.equal(packet.strikes.length, 1);
});

test('classic browser scripts start without modules and expose only Terrain, Encounters and Game', () => {
  const sandbox = {};
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/terrain.js'), 'utf8'), sandbox);
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/encounters.js'), 'utf8'), sandbox);
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/game.js'), 'utf8'), sandbox);
  assert.deepEqual(Object.keys(sandbox), ['Terrain', 'Encounters', 'Game']);
  const g = new sandbox.Game();
  assert.equal(g.phase, 'lobby');
  assert.ok(g.add('local', '本地', 'medic'));
  assert.ok(g.start());
  g.step(0.04);
  const s = g.snapshot();
  assert.equal(s.players[0].role, 'medic');
  assert.equal(s.left, Game.WAVES[0].count);
});

test('join in progress, reject duplicates and overflow, reuse slots, empty room resets', () => {
  const g = playing(3);
  assert.equal(g.add(0, 'duplicate'), false);
  assert.ok(g.add(3, 'last'));
  assert.equal(g.add(4, 'overflow'), false);
  assert.equal(g.start(), false);
  assert.ok(g.remove(2));
  assert.ok(g.add(4, 'new'));
  assert.equal(g.snapshot().players.find(p => p.id === 4).slot, 2);
  for (const id of [0, 1, 3, 4]) assert.ok(g.remove(id));
  assert.equal(g.phase, 'lobby');
  assert.equal(g.snapshot().left, 0);
  assert.equal(g.start(), false);
});

test('invalid input cannot inject position or damage and diagonal movement is normalized', () => {
  const g = playing(), p = g.players[0];
  g.input(0, { mx: Infinity, my: NaN, hp: -1, x: 800, fire: 'false' });
  g.step(0.02);
  assert.deepEqual([p.x, p.y, p.hp, p.ammo], [2000, 1275, 100, 24]);
  g.input(0, { mx: 9, my: 2 });
  g.step(1);
  assert.ok(Math.abs(Math.hypot(p.x - 2000, p.y - 1275) - 172) < 1e-6);
  Object.assign(p, { x: Terrain.W - 120, y: Terrain.H / 2 });
  g.input(0, { mx: 1 });
  g.step(1);
  assert.equal(p.x, Terrain.W - 18);
});

test('manual shot passes through ally, assisted fire chooses nearest, events survive multiple reads', () => {
  const g = playing(2), [p, ally] = g.players;
  ally.x = p.x + 50;
  const [far, near] = g.zombies;
  Object.assign(far, { x: p.x + 200, y: p.y, speed: 0 });
  Object.assign(near, { x: p.x, y: p.y + 100, speed: 0 });
  g.zombies = [far, near];
  g.input(0, { fire: true, ax: 1 });
  g.step(0.02);
  const first = g.snapshot();
  assert.equal(ally.hp, 100);
  assert.equal(first.events[0].target, far.id);
  assert.equal(first.events[0].x2, far.x);
  assert.equal(first.events[1].type, 'hit');
  g.input(0, { fire: true });
  g.step(0.27);
  assert.equal(g.players[0].kills, 1);
  assert.equal(g.events.at(-1).target, near.id);
  assert.equal(g.events.at(-1).type, 'kill');
  assert.equal(g.snapshot().events[0].id, first.events[0].id);
  assert.equal(first.zombies.length, 2);
  g.input(0, {});
  g.step(0.45);
  assert.equal(g.snapshot().events.length, 0);
});

test('manual miss consumes ammo, reload tap is queued, empty magazine triggers timed reload', () => {
  const g = playing(), p = g.players[0];
  g.zombies = [{ ...g.zombies[0], x: 100, speed: 0 }];
  g.input(0, { ax: 1, fire: true });
  g.step(0.02);
  assert.equal(g.events[0].target, null);
  assert.equal(p.ammo, 23);
  g.input(0, { reload: true });
  g.input(0, {});
  g.step(0.02);
  assert.equal(p.reload, Game.RELOAD);
  g.step(Game.RELOAD);
  assert.equal(p.ammo, 24);
  g.input(0, { ax: 1, fire: true });
  g.step(3);
  assert.equal(p.ammo, 0);
  assert.ok(p.reload > 1);
  g.input(0, {});
  g.step(Game.RELOAD);
  assert.equal(p.ammo, 24);
  assert.equal(p.reload, 0);
});

test('nearby teammate revives after uninterrupted two seconds, medkit heals once', () => {
  const g = playing(2), [p, ally] = g.players;
  ally.hp = 0;
  ally.x = p.x - 50;
  g.step(1);
  assert.equal(g.snapshot().players[1].revive, 0.5);
  ally.x -= 50;
  g.step(0.02);
  assert.equal(ally.revive, 0);
  ally.x += 50;
  g.step(Game.REVIVE_SECONDS);
  assert.equal(ally.hp, 55);
  assert.equal(g.events.at(-1).type, 'revive');
  g.drops.push({ id: 1, x: ally.x, y: ally.y });
  g.step(0.1);
  assert.equal(ally.hp, 90);
  assert.equal(g.drops.length, 0);
  assert.equal(g.events.at(-1).type, 'heal');
});

test('clear revives downed players, advances wave, then defeat allows replay', () => {
  const g = playing(2);
  g.players[1].hp = 0;
  g.zombies = [];
  g.pending = 0;
  g.station.done = true;
  g.step(0.02);
  assert.equal(g.phase, 'break');
  assert.equal(g.players[1].hp, 55);
  g.step(g.snapshot().wait);
  assert.equal(g.wave, 2);
  g.step(30);
  assert.equal(g.phase, 'lost');
  assert.ok(g.start());
  assert.equal(g.wave, 1);
  assert.equal(g.phase, 'playing');
  assert.deepEqual(g.players.map(p => p.hp), [100, 100]);
});

test('holding attack on the starting pad cannot skip the warehouse or its crisis deadline', () => {
  const g = playing();
  const p = g.players[0];
  p.inv = 60;
  g.input(0, { fire: true, assist: true });
  g.step(g.station.limit - .1);
  assert.equal(g.phase, 'playing');
  assert.equal(g.wave, 1);
  assert.equal(g.stations, 0);
  assert.ok(g.kills > Game.WAVES[0].count);
  assert.equal(g.snapshot().station.deadline, .1);
  g.step(.1);
  assert.equal(g.phase, 'lost');
  assert.equal(g.snapshot().failure, 'timeout');
  assert.equal(g.events.at(-1).type, 'timeout');
  assert.ok(g.start());
  assert.equal(g.failure, '');
  assert.equal(g.station.deadline, Game.WAVES[0].limit);
  assert.equal(g.stations, 0);
  assert.ok(g.loot.every(box => !box.opened));
});

test('taking damage interrupts rescue and idle teammates cannot revive each other forever', () => {
  const g = playing(2), [p, ally] = g.players;
  ally.x = p.x - 48;
  ally.hp = 0;
  g.step(1);
  assert.ok(ally.revive > 0);
  p.inv = 0;
  Object.assign(g.zombies[0], {x: p.x + 30, y: p.y});
  g.step(0.02);
  assert.equal(ally.revive, 0);
  g.step(45);
  assert.equal(g.phase, 'lost');
});

test('operators can pass head-on through a shared warehouse corner', () => {
  const g = playing(2), [a,b] = g.players;
  // Both routes used to converge on the southwest corner of workshop 2.
  Object.assign(a, {x:2258, y:1601});
  Object.assign(b, {x:2286, y:1621});
  g.input(a.id, {mx:.35, my:.25});
  g.input(b.id, {mx:-.35, my:-.25});
  g.step(.45);
  assert.ok(a.x > b.x && a.y > b.y);
  for (const p of [a,b]) assert.ok(Terrain.walkable(p.x,p.y,18));
});
