'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const context={};
vm.runInNewContext(fs.readFileSync(require.resolve('../public/motion-capture.js'),'utf8'),context);
const {joints,clips}=context.DockMotion;
const axis=(frame,joint,k)=>frame[3*joints.indexOf(joint)+k];
const x=(frame,joint)=>axis(frame,joint,0);
const y=(frame,joint)=>axis(frame,joint,1);
const z=(frame,joint)=>axis(frame,joint,2);
const span=arr=>Math.max(...arr)-Math.min(...arr);
const mean=arr=>arr.reduce((n,v)=>n+v,0)/arr.length;
const distance=(a,b,from,to)=>Math.hypot(x(a,from)-x(b,to),y(a,from)-y(b,to),z(a,from)-z(b,to));

test('capture data is a standalone browser asset in metres with stable joint names and handedness',()=>{
  assert.equal(joints.join(' '),'hips spine chest neck head lshoulder lelbow lwrist rshoulder relbow rwrist lhip lknee lankle ltoe rhip rknee rankle rtoe');
  for(const key of ['walk','run','crawl','zombie']){
    const {frames,stride,fps}=clips[key];
    assert.equal(fps,30);
    assert.ok(frames.length>=20&&stride>.6&&stride<4);
    for(const f of frames){
      assert.equal(f.length,joints.length*3);
      assert.ok(f.every(Number.isFinite));
      assert.ok(x(f,'lshoulder')>x(f,'rshoulder')+.2);
      assert.ok(x(f,'lhip')>x(f,'rhip')+.12);
      for(const name of joints)assert.ok(y(f,name)>=0&&y(f,name)<2);
    }
    assert.ok(Math.abs(mean(frames.map(f=>x(f,'hips'))))<.001);
    assert.ok(Math.abs(mean(frames.map(f=>z(f,'hips'))))<.001);
    assert.ok(span(frames.map(f=>y(f,'hips')))>.02);
  }
});

test('the loop boundary is a normal step and limb lengths survive resampling',()=>{
  for(const [key,{frames}] of Object.entries(clips)){
    const speeds=frames.map((f,i)=>Math.max(...joints.map(j=>distance(f,frames[(i+1)%frames.length],j,j))));
    assert.ok(Math.max(...speeds)<.21,key);
    assert.ok(speeds.at(-1)>.005&&speeds.at(-1)<mean(speeds)*1.5,key);
    for(const side of ['l','r'])for(const [a,b] of [['shoulder','elbow'],['elbow','wrist'],['hip','knee'],['knee','ankle']]){
      const lengths=frames.map(f=>distance(f,f,side+a,side+b));
      assert.ok(Math.min(...lengths)>.18&&Math.max(...lengths)<.55);
      assert.ok(span(lengths)<.01,key+' '+side+a);
    }
  }
});

test('different gaits retain foot contacts, crawl height, and the forward-reaching zombie pose',()=>{
  const speed=c=>c.stride*c.fps/c.frames.length;
  const flight=c=>Math.max(...c.frames.map(f=>Math.min(y(f,'ltoe'),y(f,'rtoe'))));
  assert.ok(speed(clips.run)>2*speed(clips.walk));
  assert.ok(flight(clips.walk)<.06&&flight(clips.run)>.12);
  for(const {frames} of [clips.walk,clips.run]){
    assert.ok(z(frames[0],'lankle')>z(frames[0],'rankle')+.55);
    assert.ok(frames.some(f=>z(f,'rankle')>z(f,'lankle')+.55));
  }
  assert.ok(clips.crawl.frames.every(f=>y(f,'head')<.4&&z(f,'head')>z(f,'hips')+.4));
  for(const side of ['l','r']){
    assert.ok(Math.min(...clips.crawl.frames.map(f=>y(f,side+'wrist')))<.05);
    assert.ok(clips.zombie.frames.every(f=>z(f,side+'wrist')>z(f,'hips')+.25));
  }
  assert.ok(span(clips.zombie.frames.map(f=>x(f,'hips')))>.13);
});
