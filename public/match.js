// A port is a single world with independent squad lifecycles. Keep world
// ownership outside the first captain's Game so any squad can leave first.
;(function(){
  'use strict';
  const node=typeof module!=='undefined'&&module.exports;
  const T=node?require('./terrain.js'):globalThis.Terrain;
  const Director=node?require('./port-raid.js'):globalThis.PortRaid;
  const live=g=>g.phase==='playing'&&g.port;
  const present=g=>live(g)&&g.players.some(p=>p.connected);
  const dist=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
  function manager(){
    const fields=new Set();
    function prune(){
      for(const field of fields){
        for(const g of field.games)if(!live(g)||g.port!==field.port)field.games.delete(g);
        if(!field.games.size)fields.delete(field);
      }
    }
    function available(g,accounts){
      prune();
      return [...fields].find(f=>f.difficulty===g.difficulty&&f.games.size<4&&
        f.time<630&&!accounts.some(a=>f.used.has(a))&&[...f.games].some(present));
    }
    function enter(team,extra){
      const g=team.game;
      if(!g.port)return;
      const accounts=[...team.seats.values()].map(s=>s.account).concat(extra).filter(Boolean);
      let f=available(g,accounts);
      if(!f){
        f={games:new Set(),port:g.port,time:0,difficulty:g.difficulty,used:new WeakSet(),issued:0};
        fields.add(f);
      }
      const prev=[...f.games][0];
      const index=f.issued++;
      // Distinct host-issued numeric ranges keep events, projectiles and
      // dropped object IDs unique without exposing the account identifier.
      if(prev){
        for(const key of ['zombies','raidDrops','loot','hazards','alarmed','port'])g[key]=prev[key];
        g.t=f.time;
        g.sortie=f.port.boss.id;
        g.serial+=index*1e7;
        g.raidSerial+=index*1e7;
        for(const p of g.players)for(const item of p.raid.bag){
          const held=p.raid.gun===item.id;
          item.id='r'+ ++g.raidSerial;
          if(held)p.raid.gun=item.id;
        }
        const rivals=[...f.games].flatMap(v=>v.players);
        const score=pt=>Math.min(...rivals.map(p=>dist(pt,p)));
        const spawn=[5,2,7,4].map(i=>T.zones[i]).sort((a,b)=>score(b)-score(a))[0];
        for(const p of g.players){
          p.x=spawn.x+(p.slot%2?32:-32);p.y=spawn.y+(p.slot>1?32:-32);
          T.fit(p,18);
        }
      }
      f.games.add(g);
      accounts.forEach(a=>f.used.add(a));
      g.squad=team.code;
      g.raidPeers=()=>[...f.games].filter(other=>other!==g&&present(other)&&other.port===g.port);
      g.alreadyVisited=a=>!!a&&f.used.has(a);
      g.admit=(p,a)=>{p.squad=team.code;if(a)f.used.add(a)};
      for(const p of g.players)g.admit(p);
      if(prev)Director.link(g);
    }
    function prepare(dt){
      prune();
      for(const f of fields){
        const games=[...f.games].filter(present);
        if(!games.length)continue;
        for(const g of f.games){g.t=f.time;g.worldTick=g===games[0]}
        f.time+=dt;
      }
    }
    return {enter,prepare};
  }
  function rivals(g){
    if(!g.raidPeers||!live(g))return [];
    const own=g.players.filter(p=>p.connected&&p.hp>0);
    const visible=[];
    for(const other of g.raidPeers())for(const p of other.players){
      if(!p.connected||p.raid?.status==='dead'||!own.some(q=>dist(q,p)<725&&T.clear(q,p)))continue;
      const {id,name,squad,slot,role,hp,maxHp,a,x,y,plates,inv,dashing,search,reload,reloadMax,revive}=p;
      visible.push({id,name,squad,slot,role,hp,maxHp,a,x,y,plates,inv,dashing,search,reload,reloadMax,revive,
        connected:true,weapon:p.equipped?p.special:p.role,special:p.equipped?p.special:null,
        shielded:!!other._shield(p),moving:!!(p.control.mx||p.control.my)});
    }
    return visible;
  }
  const Match={manager,rivals};
  if(node)module.exports=Match;else globalThis.Match=Match;
})();
