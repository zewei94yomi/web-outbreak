'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('../public/game.js');
const { act } = require('../tools/lan-playtest.js');

// Same public state and input cadence as the LAN bots. The control squad
// still loots, fights and votes but never spends its pile of building material.
function simulate(size, fortify) {
  let seed = 177;
  const g = new Game(() => (seed = seed * 16807 % 2147483647) / 2147483647, 'siege');
  Object.keys(Game.ROLES).slice(0,size).forEach((role,i) => g.add(String(i+1),role,role));
  g.start();
  const phases = new Set(), actions = new Set();
  while (g.t<640 && ['playing','break'].includes(g.phase)) {
    const s = g.snapshot();
    phases.add(s.wave+'/'+s.camp.phase);
    for (const event of s.events) {
      actions.add(event.type==='construct' ? 'build/'+event.action : event.type);
    }
    for (const p of s.players) {
      const cmd = act(s,p);
      if (!fortify && cmd.build?.op!=='core') delete cmd.build;
      g.input(p.id,cmd);
    }
    for (let i=0;i<6;i++) g.step(.02);
  }
  return { s:g.snapshot(), phases, actions };
}

for (const size of [1,4]) {
  test('fortress: '+size+' player squad scouts by day and defends all five nights', () => {
    const { s, phases, actions } = simulate(size,true);
    assert.equal(s.phase,'won', 'wave '+s.wave+' '+s.failure);
    assert.equal(s.stations,10);
    assert.equal(s.upgrades.length,4);
    assert.ok(s.t>=560 && s.t<610);
    for (let wave=1;wave<=5;wave++) {
      for (const stage of ['day','dusk','night']) assert.ok(phases.has(wave+'/'+stage),wave+'/'+stage);
    }
    for (const op of ['loot','build/core','build/wall','build/tower','build/trap','towerShot','build/upgrade','build/reload','boss']) {
      assert.ok(actions.has(op),op);
    }
    assert.ok(s.camp.core.hp>0 && s.camp.nightKills>0 && s.camp.materials>=0);
    assert.ok(s.players.every(p=>p.gathered>0 && p.kills>0));
    for (const key of ['built','gathered','repairs']) {
      assert.equal(s.camp[key],s.players.reduce((sum,p)=>sum+p[key],0),key);
    }
  });
}

test('fortress: a solo scavenger with no defences loses the same seed', () => {
  const {s} = simulate(1,false);
  assert.equal(s.phase,'lost');
  assert.equal(s.camp.built,1);
  assert.ok(s.camp.gathered>0 && s.kills>0);
});
