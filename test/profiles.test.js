'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Career = require('../public/career.js');
const Game = require('../public/game.js');
const store = require('../career-store.js');
const campaigns = require('../campaign-store.js');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outbreak-career-'));
  t.after(() => fs.rmSync(dir, {recursive:true,force:true}));
  return { dir, vault: store(dir) };
}

test('private account tokens are host generated and new seats do not touch the archive', t => {
  const {dir,vault} = fixture(t);
  const seen = new Set();
  for (const request of [undefined, null, {}, ['x'], '../profile', 'a'.repeat(48), 'F'.repeat(48)]) {
    const a = vault.open(request);
    assert.match(a.key, /^[a-f0-9]{48}$/);
    assert.notEqual(a.key, request);
    assert(!seen.has(a.key));
    seen.add(a.key);
    assert.equal(vault.open(a.key), a);
    assert.deepEqual(a.profile, Career.fresh());
    assert.throws(() => vault.write({...a}));
  }
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('the private store persists loadouts and keeps accounts separate from shared saves', t => {
  const {dir,vault} = fixture(t);
  const a = vault.open(), b = vault.open();
  const p = a.profile;
  p.xp = Career.xpFor(11);
  p.credits = 320;
  p.cleared = 3;
  assert(Career.upgrade(p,'coil'));
  assert(Career.equip(p,'coil'));
  vault.write(a);
  b.profile.credits = 10;
  vault.write(b);
  const other = store(dir);
  assert.deepEqual(other.open(a.key).profile, p);
  assert.deepEqual(other.open(b.key).profile, b.profile);
  assert.deepEqual(campaigns(dir).recent(), []);
  const files = fs.readdirSync(path.join(dir, 'profiles'));
  assert.equal(files.length, 2);
  for (const name of files) {
    const file = path.join(dir,'profiles',name);
    assert(name.endsWith('.json'));
    const output = name + fs.readFileSync(file, 'utf8');
    assert(!output.includes(a.key) && !output.includes(b.key));
  }
});

test('a restart and a rewind cannot grant a paid night twice, a new night still pays', t => {
  const {dir,vault} = fixture(t);
  const account = vault.open();
  function mission(storage, wave) {
    const a = storage.open(account.key);
    const g = new Game(Math.random,'endless');
    g.add('p','队员','engineer');
    Career.bind(g,'p',a.profile,() => storage.write(a));
    g.start();
    g.career.id = 'evac-exercise';
    g.wave = wave;
    g.phase = 'break';
    g.players[0].run.pending = g.players[0].run.cargo = 8;
    Career.settle(g);
    return a.profile;
  }
  const first = mission(vault,2);
  assert.equal(first.credits,16);
  for (let i=0;i<300;i++) first.receipts.push({id:'other-'+i,day:10});
  vault.write(account);
  for (const wave of [1,2]) assert.deepEqual(mission(store(dir),wave),first);
  assert.equal(mission(store(dir),3).credits,32);
  assert.equal(mission(store(dir),5).credits,52);
});

test('a failed replacement or invalid JSON never silently resets earned progress', t => {
  const {dir,vault} = fixture(t);
  const a = vault.open();
  a.profile.credits = 36;
  vault.write(a);
  const folder = path.join(dir,'profiles');
  const dest = path.join(folder,fs.readdirSync(folder)[0]);
  fs.mkdirSync(dest+'.'+process.pid+'.tmp');
  a.profile.credits = 110;
  assert.throws(() => vault.write(a));
  assert.equal(store(dir).open(a.key).profile.credits,36);
  fs.writeFileSync(dest,'{');
  assert.throws(() => store(dir).open(a.key));
  assert.equal(fs.readFileSync(dest,'utf8'),'{');
});
