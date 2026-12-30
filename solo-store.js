// Serialize short edits and hold the same exclusive lock for the lifetime
// of a solo game. Never replay a command against a different item list.
;(function(){
  'use strict';
  function soloStore({read,write,locks,conflict}) {
    let raw=read(),waiting=false,release=null,revision=0;
    function parse(){
      try{return JSON.parse(raw)}catch{return null}
    }
    function sync(){
      const current=read();
      if(current===raw)return false;
      raw=current;
      return true;
    }
    function commit(value){
      // Also check the exact bytes for legacy tabs and browsers without
      // Web Locks. A callback from a stale expedition cannot win by accident.
      if(raw!==read())return false;
      const next=JSON.stringify({...value,revision:(Number(parse()?.revision)||0)+1});
      write(next);
      if(read()!==next)return false;
      raw=next;
      return true;
    }
    function end(){
      revision++;
      if(release){release();release=null}
    }
    function run(action,hold=false){
      if(waiting||release){conflict();return}
      const generation=revision;
      const execute=acquired=>{
        waiting=false;
        if(generation!==revision)return;
        if(!acquired){conflict();return}
        if(sync()){conflict(parse(),true);return}
        if(hold){
          const gate=new Promise(resolve=>release=resolve);
          try{action()}catch(e){end();throw e}
          return gate;
        }
        action();
      };
      if(!locks?.request)return execute(true);
      waiting=true;
      locks.request('outbreak-career-solo',{ifAvailable:true},execute).catch(err=>{
        waiting=false;console.warn('单人存档操作未完成',err);conflict();
      });
    }
    return {run,end,commit,parse,sync};
  }
  if(typeof module!=='undefined'&&module.exports)module.exports=soloStore;
  else globalThis.createSoloStore=soloStore;
})();
