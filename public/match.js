// A port is a single world with independent squad lifecycles. Keep world
// ownership outside the first captain's Game so any squad can leave first.
;(function(){
  'use strict';
  const node=typeof module!=='undefined'&&module.exports;
  const T=node?require('./terrain.js'):globalThis.Terrain;
  const Director=node?require('./port-raid.js'):globalThis.PortRaid;
  const live=g=>g.phase==='playing'&&g.port;
  const present=g=>live(g)&&g.players.some(p=>p.connected);
  const awake=g=>live(g)&&g.players.some(p=>p.connected&&!p.reconnecting);
  // Allow one and a half minutes to reach, contest and board an exit.
  const admission=t=>t<Director.limit-90-1e-8;
  const clock=g=>({remaining:Math.max(0,Math.ceil(Director.limit-g.t-1e-8)),closed:!admission(g.t)});
  // One damage phase for the whole port, then all revives. Local/offline
  // simulations still run synchronously without a shared frame.
  const frames=new WeakMap();
  function finish(g,resolve){
    const frame=frames.get(g);
    if(!frame)return resolve();
    frames.delete(g);
    frame.pending.push(resolve);
    if(frame.pending.length===frame.size)for(const run of frame.pending)run();
  }
  const dist=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
  // Indexed by the northern and southern sealed shipment IDs. The four
  // lanes per manifest were measured along walkable routes (radius 18),
  // balancing first cache, closest extraction, shipment and rival distance.
  const lanes={
    '7/2': [[2824,2424],[1240,2088],[1528,840],[3544,1992]],
    '7/11':[[2920,2424],[2872,1368],[2824,456],[3688,2088]],
    '7/12':[[2920,1608],[1240,2088],[1528,840],[3640,2088]],
    '8/2': [[2824,2424],[2728,552],[1240,2088],[1528,840]],
    '8/11':[[2920,2424],[2872,504],[2872,1368],[3736,2088]],
    '8/12':[[3688,2088],[2920,1608],[2872,504],[1144,2088]]
  };
  function deployment(g,field){
    if(!field.lanes){
      const manifest=[3,4].map(r=>g.loot.find(b=>b.sealed&&b.risk===r)?.room).join('/');
      field.lanes=(lanes[manifest]||lanes['8/2']).map(([x,y])=>({x,y}));
      for(let i=3;i>0;i--){
        const j=Math.min(i,Math.floor(g.random()*(i+1)));
        [field.lanes[i],field.lanes[j]]=[field.lanes[j],field.lanes[i]];
      }
    }
    const rivals=[...field.games].flatMap(v=>v.players).filter(p=>p.connected&&p.hp>0);
    const gap=pt=>Math.min(...rivals.map(p=>dist(p,pt)),...g.zombies.map(z=>3*dist(z,pt)));
    // Late entrants avoid live ambushes. Prefer the original shuffled order
    // when safe, cycling a used lane to the back for replacement squads.
    const distances=field.lanes.map(gap);
    let i=distances.findIndex(d=>d>=765);
    if(i<0)i=distances.indexOf(Math.max(...distances));
    const [spawn]=field.lanes.splice(i,1);
    field.lanes.push(spawn);
    for(const p of g.players){
      p.x+=spawn.x-T.zones[4].x;p.y+=spawn.y-T.zones[4].y;
      T.fit(p,18);
    }
  }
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
        admission(f.time)&&!accounts.some(a=>f.used.has(a))&&[...f.games].some(awake));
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
      }
      deployment(g,f);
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
        if(!games.some(awake))continue;
        if(games.length>1){
          const frame={size:games.length,pending:[]};
          for(const g of games){
            frames.set(g,frame);
            for(const p of g.players)p.hitThisTick=false;
          }
        }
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
  const Match={manager,rivals,clock,finish,shared:g=>frames.has(g)};
  if(node)module.exports=Match;else globalThis.Match=Match;
})();
