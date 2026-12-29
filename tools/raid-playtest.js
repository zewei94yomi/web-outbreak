// Check quick evacuation for each boss preference with the same inputs used by the LAN playtest.
// No host, profile directory or clock acceleration in the production game.
'use strict';
const Game = require('../public/game.js');
const {act} = require('./lan-playtest.js');
const Bosses = require('../public/bosses.js');
const Career = require('../public/career.js');
const {strict:assert} = require('node:assert');
const seed = Number(process.env.SEED)||177;
const rows = [];
for (const size of [4,1]) for(let zone=1;zone<=4;zone++){
  let cursor=seed;
  const game=new Game(()=> (cursor=cursor*16807%2147483647)/2147483647,'raid');
  game.freeRaid=true;
  game.sortie=zone;
  const profiles=[];
  for(const role of ['guard','medic','assault','engineer'].slice(0,size)){
    game.add(role,role,role);
    // Start with a basic weapon to keep the test independent of progression.
    const profile=Career.fresh();
    profile.raid.load=[];
    profiles.push(profile);
    Career.bind(game,role,profile);
  }
  game.start();
  assert.equal(game.station.kind,'roam');
  assert.equal(game.port.exits.length,3);
  assert(!game.plan);
  const phases=new Set();
  for(let n=0;n<9600&&['playing','break'].includes(game.phase);n++){
    const s=game.snapshot();
    phases.add(s.station?.kind);
    for(const p of s.players)if(p.connected&&p.hp)game.input(p.id,act(s,p));
    game.step(.1);
  }
  assert(['won','lost'].includes(game.phase),'simulation stalled');
  const passengers=game.players.filter(p=>p.raid.status==='safe').length;
  assert.equal(profiles.filter(p=>p.raid.cleared.includes(zone)).length,game.wonBoss?passengers:0);
  if(game.phase==='won'){
    assert(phases.has('roam')&&game.station.kind==='extract'&&passengers===size);
    assert(!game.early);
  }
  rows.push({zone,boss:Bosses.specs[zone].name,size,time:game.t.toFixed(1),phase:game.phase,last:game.station.name,passengers});
}
console.table(rows);
