'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const create=require('../public/solo-store.js');

test('shared solo storage rejects stale drafts, then preserves both purchases after refresh',()=>{
  let raw='{"cash":650}',changed=false;
  const config={read:()=>raw,write:value=>raw=value,conflict:(profile,sync)=>{changed=sync;assert.equal(profile.cash,90)}};
  const a=create(config),b=create(config);
  a.run(()=>assert(a.commit({cash:90,gun:true})));
  b.run(()=>assert.fail('a stale offer must be reviewed again'));
  assert(changed);
  b.run(()=>assert(b.commit({...b.parse(),cash:35,aid:true})));
  assert.equal(a.commit({cash:650}),false);
  assert(a.sync());assert.deepEqual(a.parse(),{cash:35,gun:true,aid:true,revision:2});
});

test('the expedition owns the ledger until it leaves, and a failed write never advances it',async()=>{
  let busy=false,raw=null,denied=0,full=false;
  const locks={async request(key,options,cb){
    assert(options.ifAvailable);
    if(busy)return cb(null);
    busy=true;try{await cb({name:key})}finally{busy=false}
  }};
  const config={locks,read:()=>raw,write:v=>{if(!full)raw=v},conflict:()=>denied++};
  const a=create(config),b=create(config);
  a.run(()=>a.commit({cash:90}),true);
  b.run(()=>assert.fail('duplicate expedition'),true);
  assert.equal(denied,1);assert(a.commit({cash:100}));a.end();
  await new Promise(resolve=>setImmediate(resolve));
  b.sync();full=true;b.run(()=>assert.equal(b.commit({cash:10}),false));
  assert.equal(b.parse().cash,100);
});

test('a stale endless checkpoint cannot roll back a newer save without Web Locks',()=>{
  const fs=require('node:fs'),vm=require('node:vm'),Checkpoint=require('../public/checkpoint.js');
  const Game=require('../public/game.js'),code='AF665BEEF123';
  const game=new Game(Math.random,'endless');
  game.add('1','solo','assault');game.start();game.input('1',{build:{op:'core',x:1984,y:1280}});game.step(.25);
  const key='outbreak-campaign-'+code,storage=new Map([[key,JSON.stringify(Checkpoint.record(game,code))]]);
  const localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
  const source=fs.readFileSync(require.resolve('../public/archives.js'),'utf8');
  function tab(){
    const els={},document={getElementById:id=>els[id]??={hidden:true,classList:{toggle(){}}}};
    const api=vm.runInNewContext(source+';createArchives',{Checkpoint,document,localStorage});
    let loaded;
    const archive=api({offline:true,load:({game})=>loaded=game,toast(){}});
    document.getElementById('archiveInput').value=code;
    els.archiveForm.onsubmit({preventDefault(){}});
    return t=>{loaded.t=t;return archive.soloSave(loaded,true)};
  }
  const a=tab(),b=tab();
  assert(a(150));assert.equal(b(20),false);
  assert.equal(Checkpoint.restore(JSON.parse(storage.get(key)),code).t,150);
});
