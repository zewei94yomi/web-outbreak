// Same on-disk format in the LAN host and the standalone browser build.
// Keep simulation precision. Network snapshots are rounded and omit AI state.
;(function(){
  'use strict';
  const node=typeof module!=='undefined'&&module.exports;
  const Game=node?require('./game.js'):globalThis.Game;
  const Missions=node?require('./missions.js'):globalThis.Missions;
  const normal=code=>typeof code==='string'?code.toUpperCase().replace(/[ -]/g,''):'';
  const valid=code=>typeof code==='string'&&/^[A-F0-9]{12}$/.test(code);
  function pack(key,value){
    if(value instanceof Set)return {$set:[...value]};
    if(value instanceof Map)return {$map:[...value]};
    if(typeof value==='number'&&!Number.isFinite(value))return {$number:String(value)};
    return value;
  }
  function unpack(key,value){
    if(value&&typeof value==='object'){
      if(Object.hasOwn(value,'$set'))return new Set(value.$set);
      if(Object.hasOwn(value,'$map'))return new Map(value.$map);
      if(Object.hasOwn(value,'$number'))return Number(value.$number);
    }
    return value;
  }
  const live=g=>g.mode==='endless'&&['playing','break'].includes(g.phase)&&!!g.camp?.core&&
    g.camp.core.hp>0&&g.players.some(p=>p.hp>0);
  function due(g,last) {
    if(!live(g)||g.phase!=='playing')return false;
    return !last||g.wave!==last.day||g.camp.phase!==last.period||g.t-last.t>=30;
  }
  function record(g,code,reserve=[],previous=null) {
    if(!live(g)||!valid(code))throw Error('请先在无尽围城建立据点');
    const players=g.players.concat(reserve);
    const meta={code,time:Date.now(),day:g.wave,period:g.camp.phase,t:g.t,
      crew:players.map(p=>p.name),difficulty:g.difficulty,
      hp:Math.ceil(g.camp.core.hp),buildings:g.camp.buildings.length,tech:g.camp.tech.length};
    const data=JSON.stringify({...g,players,events:[]},pack);
    // Keep the first safe daylight save separately from the rolling combat
    // save. A near-fatal siege should never overwrite the fallback.
    const dawn=g.phase==='playing'&&g.camp.phase==='day'&&previous?.dawn?.meta.day!==g.wave
      ?{data,meta}:previous?.dawn;
    return {format:1,meta,data,dawn};
  }
  function restore(file,code,atDawn=false){
    if(file?.format!==1||!valid(code)||file.meta?.code!==code)throw Error('找不到兼容的存档');
    const entry=atDawn?file.dawn:file;
    if(entry?.meta?.code!==code)throw Error('没有可用的白天存档');
    const raw=JSON.parse(entry.data,unpack);
    if(!live(raw)||!Number.isSafeInteger(raw.wave)||raw.wave<1||raw.players.length>4||
      raw.players.some(p=>!Object.hasOwn(Game.ROLES,p.role))||
      !Array.isArray(raw.camp.tech)||!Array.isArray(raw.loot)||!(raw.alarmed instanceof Set))
      throw Error('存档不完整');
    const g=new Game(Math.random,'endless');
    for(const [k,v] of Object.entries(raw)){
      if(k==='__proto__'||k==='constructor'||k==='random'||typeof g[k]==='function')continue;
      g[k]=v;
    }
    g.camp.core=g.camp.buildings.find(b=>b.type==='core');
    if(!g.camp.core||g.camp.core.hp<=0)throw Error('据点已损毁');
    // Migrate earlier text-only saves without resetting a running watch.
    if(g.station&&!g.station.story?.cues)Missions.briefing(g,true);
    // Never hold a trigger or repeat a construction tap across sessions.
    for(const p of g.players){
      p.control={mx:0,my:0,ax:0,ay:0,fire:false,assist:true,dash:null,ping:null,action:null};
      p.connected=true;p.vote='';p.search=0;p.box=null;p.aimTarget=null;
    }
    if(g.phase==='break'){
      g.confirming=false;g.wait=Game.INTERMISSION;g.voteDeadline=g.t+g.wait;
    }
    return g;
  }
  const api={live,due,normal,valid,record,restore};
  if(node)module.exports=api;else globalThis.Checkpoint=api;
})();
