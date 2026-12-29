'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const lines=require('../public/radio-lines.js');
const Game=require('../public/game.js');
const Missions=require('../public/missions.js');
const vm=require('node:vm');
const src=f=>fs.readFileSync(path.join(__dirname,'../public',f));
const world={};
vm.runInNewContext(String(src('radio-bank.js')),world);
const bank=world.RadioBank;

test('each scripted Chinese line has a distinct audible clip within the standalone radio sprite',()=>{
  const wav=src('sfx/radio.wav');
  assert.equal(wav.toString('ascii',0,4),'RIFF');
  assert.equal(wav.readUInt16LE(22),1);
  assert.equal(wav.readUInt32LE(24),24000);
  assert.equal(wav.readUInt16LE(34),16);
  assert.deepEqual(Object.keys(bank).sort(),Object.keys(lines).sort());
  assert.equal(Object.keys(bank).length,56);
  let cursor=0;
  for(const [id,[start,duration]] of Object.entries(bank)){
    const a=Math.round(start*24000),b=Math.round((start+duration)*24000);
    assert(a>=cursor&&b<=((wav.length-44)/2),id);
    let peak=0;
    for(let i=a;i<b;i++)peak=Math.max(peak,Math.abs(wav.readInt16LE(44+i*2)));
    assert(peak>1300&&peak<32767,id);
    cursor=b;
  }
});
test('all chapter ballots and their two outcomes reference voiced dialogue',()=>{
  for(const mode of ['convoy','survival'])for(let wave=1;wave<=5;wave++)for(const pick of [0,1]){
    const g=new Game(()=>.33,mode);
    g.add('a','小队','guard');g.start();g.wave=wave-1;g._beginWave();
    g.dispatch.at=0;g.step(.1);
    const st=g.station,b=st.decision;
    for(const id of st.story.cues)assert(bank[id],id);
    assert.equal(lines[b.cue],b.prompt);
    g.input('a',{order:{serial:st.serial,pick}});g.step(.1);
    assert.equal(st.decision.selected,pick);
    assert(bank[st.decision.reply]);
    assert.equal(st.decision.spoken,lines[st.decision.reply]);
  }
});
test('the evacuation outcome survives the station replacement and retains the passenger roster',()=>{
  for(const [saved,cue] of ['lost','partial','safe'].entries()){
    const g=new Game(()=>.23,'survival');g.add('a','队员','medic');g.start();
    const s={kind:'rescue',serial:34,done:false,failed:!saved,saved,
      civilians:['苏晴','阿岚'].map((name,i)=>({name,profile:i?'scout':'nurse',status:i<saved?'safe':'lost'}))};
    g.station=s;const before=Missions.before(g);s.done=true;g.station=null;
    Missions.after(g,before,.04);
    assert.equal(g.reports.at(-1).cue,cue);
    assert.equal(g.snapshot().roster.filter(v=>v.status==='safe').length,saved);
    g._beginWave();assert.equal(g.snapshot().roster.length,2);
    g.phase='lost';g.start();assert.equal(g.snapshot().roster,undefined);
  }
});
