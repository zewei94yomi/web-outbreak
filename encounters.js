// Host and offline mission director. Movement, warnings, objectives and
// extraction all run on the same simulation clock, including reconnect pauses.
;(function () {
  'use strict';
  const Fortress=typeof module!=='undefined'&&module.exports?require('./fortress.js'):globalThis.Fortress;

  const common=typeof module !== 'undefined' && module.exports;
  const Abilities=common?require('./abilities.js'):globalThis.Abilities;
  const Bosses=common?require('./bosses.js'):globalThis.Bosses;
  const Operations=common?require('./operations.js'):globalThis.Operations;
  const Evacuees=common?require('./evacuees.js'):globalThis.Evacuees;
  const Terrain = typeof module !== 'undefined' && module.exports
    ? require('./terrain.js') : globalThis.Terrain;
  const { W: WIDTH, H: HEIGHT, fit: confine } = Terrain;
  const RADIUS = 18, TAU = 2 * Math.PI, MAX_INFECTED = 64;
  const waves = [
    { name: '进仓搜刮', tip: '从仓库南门进入，搜刮标记的物资箱', limit: 42, count: 12, pack: 6, interval: .96, speed: 49 },
    { name: '联手复电', tip: '运送电池，多人时须有队友在电台接应', limit: 52, count: 26, pack: 8, interval: .86, speed: 64 },
    { name: '护送', tip: '贴近无人车护送，避开重型投石的红圈', limit: 55, count: 38, pack: 10, interval: .59, speed: 72 },
    { name: '双塔', tip: '多人分守双塔，单人依次接通', limit: 60, count: 48, pack: 12, interval: .61, speed: 80 },
    { name: '暴君', tip: '启动信标召唤空袭，消灭暴君后返回停机坪', limit: 85, count: 60, pack: 14, interval: .43, speed: 90 }
  ];
  const enemies = {
    normal:  { r: 16, speed: 1,    hp: 2, damage: 9 },
    fast:    { r: 13, speed: 1.78, hp: 2, damage: 7 },
    tank:    { r: 24, speed: .76,  hp: 8, damage: 18 },
    spitter: { r: 18, speed: .93,  hp: 4, damage: 8 },
    boss:    { r: 39, speed: .98,  hp: 104, damage: 22 }
  };
  const sq = x => x * x;
  const distance2 = (a, b) => sq(a.x - b.x) + sq(a.y - b.y);
  const round = n => Math.round(n * 1000) / 1000;
  const online = p => p.connected !== false;
  const alive = p => online(p) && p.hp > 0;
  const campaign = g => g.mode==='survival'||g.mode==='convoy'||g.mode==='raid';
  // Endless keeps the final movement profile. Siege escalation happens via
  // raid composition, never by indexing past the finite campaign table.
  const profile = g => waves[Math.min(g.wave,waves.length)-1];

  // Keep the unspawned budget in single-player units. A player who joins or
  // leaves mid-wave changes the remaining pressure, never the kills earned.
  function scaleToCrew(g) {
    const crew = Math.max(1, g.players.filter(p=>online(p)&&p.raid?.status!=='dead').length);
    if (g.crew === crew) return;
    g.crew = crew;
    const difficulty = g.difficulty === 'nightmare' ? 1.35 : 1;
    g.spawnScale = difficulty * crew;
    g.spawnInterval = profile(g).interval / g.spawnScale;
    if (g.pending) g.pending = Math.max(1, Math.round(g.budget * g.spawnScale));
    const extra=g.mode==='endless'?Math.min(.55,Math.floor(g.wave/5)*.11):0;
    g.bossHp = Math.round(enemies.boss.hp * g.spawnScale*(1+extra));
    const boss = g.buried || g.zombies.find(z => z.type === 'boss');
    if (boss&&!g.port) {
      boss.hp = Math.max(1, Math.round(boss.hp / boss.maxHp * g.bossHp));
      boss.maxHp = g.bossHp;
    }
  }

  function begin(g) {
    const config = profile(g);
    g.hazards = [];
    g.crew = g.spawnIndex = 0;
    g.budget = g.pending = config.count;
    g.bossSpawned = false;
    g.nextThrow = g.t + 1.25;
    scaleToCrew(g);
    g.spawnDelay = g.spawnInterval;
    g.spawnAngle = g.random() * TAU;
    if(g.mode!=='classic'){
      g.strikes=[];g.air=null;g.operators=new Set();
      return Operations.begin(g,spawn);
    }
    const targets = g.players.filter(alive);
    if (targets.length) {
      const pack = Math.min(g.pending, Math.round(config.pack * Math.sqrt(g.spawnScale)));
      for (let i = 0; i < pack; i++) spawn(g, targets, g.wave === 1);
    }
    g.strikes = [];
    g.air = null;
    g.operators = new Set();
    // Mirror one continuous route across both axes. The convoy departs
    // from the powered radio and travels along an unobstructed avenue.
    if (g.wave === 1) {
      g.alarmed = new Set();
      const center = { x: WIDTH / 2, y: HEIGHT / 2 };
      const nearby = [...Terrain.rooms].sort((a, b) => distance2(a, center) - distance2(b, center));
      const room = nearby[g.random() < .5 ? 0 : 1];
      g.station = { ...room.cache, room: room.id, label: '关键物资', r: 62, kind: 'loot',
        progress: 0, nodeProgress: 0, crew: 0, done: false, carrier: null, aux: null,
        tip: '从南门进入' + room.name + '，搜刮物资箱' };
      g.routeX = room.x < WIDTH / 2 ? 760 : WIDTH - 760;
      g.routeY = g.random() < .5 ? 490 : HEIGHT - 490;
    } else {
      const x = g.wave < 4 ? g.routeX : WIDTH - g.routeX;
      const y = g.wave === 2 ? HEIGHT / 2 : g.wave === 5 ? HEIGHT - g.routeY : g.routeY;
      const common = { x, y, progress: 0, nodeProgress: 0, crew: 0, done: false, aux: null, carrier: null };
      const far = { r: 96, progress: 0, crew: 0, done: false };
      if (g.wave === 2) {
        g.station = { ...common, kind: 'battery', label: '电池', r: 60,
          tip: g.crew > 1 ? '一人取电池，另一人去电台接应' : '靠近取电池，送到电台', aux: { ...far, x, y: g.routeY, label: '电台' } };
      } else if (g.wave === 3) {
        g.station = { ...common, kind: 'escort', label: '无人车', r: 120,
          tip: '靠近无人车护送，多人加速', aux: { ...far, x: WIDTH / 2, y, label: '终点' } };
        g.origin = { x, y };
      } else if (g.wave === 4) {
        g.station = { ...common, kind: 'relay', label: 'A 塔', r: 96,
          tip: g.crew > 1 ? '分头同时站住 A、B 两塔' : '依次站圈接通双塔', aux: { ...far, x, y: HEIGHT / 2, label: 'B 塔' } };
      } else {
        g.station = { ...common, kind: 'radio', label: '信标', r: 105,
          tip: '站圈启动信标，呼叫空袭' };
      }
    }
    g.station.limit = g.station.deadline = config.limit;
    g.station.split = g.crew > 1 && (g.wave === 2 || g.wave === 4);
  }

  function enemyType(g, i) {
    if (g.station?.kind === 'extract') return i % 8 === 0 ? 'tank' : i % 2 === 1 ? 'fast' : 'normal';
    // Let the opening horde reach the squad before the boss joins the fight.
    if (g.mode==='classic' && g.wave === 5 && !g.bossSpawned && g.budget <= waves[4].count * .55) return 'boss';
    // Campaign patrols start fielding ranged support while the squad is
    // still crossing town. Keep the introductory streets free of artillery.
    if (campaign(g) && g.wave>=2 && i%9===0) return 'spitter';
    if (g.wave >= 4 && i % 12 === 0) return 'spitter';
    if (g.wave >= 3 && i % (g.wave === 5 ? 6 : 8) === 3) return 'tank';
    if (g.wave >= 2 && i % (g.wave === 2 ? 3 : 4) === 1) return 'fast';
    return 'normal';
  }

  function spawn(g, targets, first, force=null, origin=null) {
    const i = g.spawnIndex++;
    const anchor = targets[i % targets.length];
    const type = force||enemyType(g, i), stats = enemies[type], r = stats.r;
    const hp = type === 'boss' ? g.bossHp : type === 'normal' && g.wave >= 4 ? 3 : stats.hp;
    const speed = profile(g).speed * stats.speed * (g.difficulty === 'nightmare' ? 1.15 : 1);
    // Try several approaches if a player is cornered or the team is spread out.
    let best = -Infinity, x=origin?.x,y=origin?.y;
    let angle = g.spawnAngle + i * 2.4;
    for (let attempt = 0; !origin && attempt < 16; attempt++, angle += 2.4) {
      // The initial ambush is visible when the camera opens. Reinforcements
      // approach from nearby streets rather than the distant world border.
      const distance = first ? 208 + g.random() * 78 : 735 + g.random() * 120;
      const pos = { x: anchor.x + Math.cos(angle) * distance, y: anchor.y + Math.sin(angle) * distance };
      confine(pos, r);
      let clearance = Infinity;
      for (const p of targets) clearance = Math.min(clearance, distance2(p, pos));
      const crowded = g.zombies.some(z => distance2(z, pos) < sq(z.r + r + 5));
      const open = Terrain.clear(pos, anchor);
      const score = clearance - (crowded ? 800000 : 0) - (open ? 0 : 30000);
      if (score > best) { best = score; x = pos.x; y = pos.y; }
      if (open && !crowded && clearance >= sq(first ? 180 : 705)) break;
    }
    // A trickle of pursuers after the main wave never changes its quota.
    if (g.pending > 0) {
      g.pending--;
      g.budget -= 1 / g.spawnScale;
    }
    const z = {
      id: ++g.serial, type, x, y, a: Math.atan2(anchor.y - y, anchor.x - x),
      hp, maxHp: hp, r, speed: speed * (.94 + g.random() * .12)
    };
    if (type === 'fast') z.flank = 1.15;
    if (type === 'spitter') z.attack = .55 + g.random() * .85;
    if (type === 'boss') {
      g.bossSpawned = true;
      z.attack = .8;
      z.enraged = false;
      Bosses.attach(g,z);
      g._event('boss', z, z.id);
    }
    g.zombies.push(z);
    return z;
  }

  // Extra pursuers arrive immediately so the frame that opens a cache cannot
  // also clear the wave. Keep them separate from the wave budget and boss roll.
  function alarm(g, box) {
    const room = Terrain.rooms.find(r => r.id === box.room);
    if (!room || g.phase !== 'playing' || g.alarmed.has(room.id)) return 0;
    g.alarmed.add(room.id);
    const event = g._event('alarm', box);
    event.room = room.id;
    event.count = 0;
    const team = g.players.filter(online);
    const count = Math.min(MAX_INFECTED - g.zombies.length, 2 + Math.ceil(team.length / 2));
    const { door } = room;
    const { r, hp } = enemies.fast;
    const speed = Math.max(125, profile(g).speed * enemies.fast.speed) * (g.difficulty === 'nightmare' ? 1.15 : 1);
    // Try a spread across the southern approach, with shallower angles near
    // the sea wall. Never snap a blocked candidate into a warehouse or player.
    for (const angle of [0, -.4, .4, -.62, .62, -.2, .2, -.52, .52, -.29, .29, -.85, .85, -1.1, 1.1, -1.3, 1.3]) {
      if (event.count >= count) break;
      for (const d of [233, 188, 287]) {
        const x = door.x + Math.sin(angle) * d, y = door.y + Math.cos(angle) * d;
        const pos = { x, y };
        if (!Terrain.walkable(x, y, r) || !Terrain.clear(door, pos, r) || !Terrain.clear(box,pos)) continue;
        if (team.some(p => distance2(p, pos) < sq(140)) ||
            g.zombies.some(z => distance2(z, pos) < sq(z.r + r + 10))) continue;
        g.zombies.push({ id: ++g.serial, type: 'fast', x, y, a: Math.atan2(door.y - y, door.x - x),
          hp, maxHp: hp, r, speed, flank: 0 });
        event.count++;
        break;
      }
    }
    return event.count;
  }

  function warn(g, by, type, pos, r, duration, damage, structure=damage) {
    // The impact location is locked and visible for the full lead time.
    const hazard = {
      id: ++g.serial, by, type, x: Math.round(pos.x), y: Math.round(pos.y),
      r, duration, ttl: duration, damage, structure
    };
    g.hazards.push(hazard);
    return hazard;
  }

  function intercept(p, distance) {
    // A short projection punishes running in a straight line. Stopping or
    // changing direction after the ring appears can avoid the entire hit.
    const pos = { x: p.x + distance * (p.control?.mx||0), y: p.y + distance * (p.control?.my||0) };
    confine(pos, RADIUS);
    return pos;
  }

  function resolveHazards(g, dt) {
    for (let i = g.hazards.length - 1; i >= 0; i--) {
      const h = g.hazards[i];
      h.ttl -= dt;
      if (h.ttl > 1e-8) continue;
      g.hazards.splice(i, 1);
      const event = g._event('blast', h, h.by);
      if (h.gate && h.gate === g.station?.serial && !g._shield(g.station)) {
        g.station.integrity=Math.max(0,g.station.integrity-14);
      }
      if(g.camp)Fortress.blast(g,h);
      for(const v of g.station?.civilians||[]){
        if(distance2(v,h)<=sq(h.r)&&Terrain.clear(v,h))Evacuees.hurt(g,v,h.damage,h.by);
      }
      event.effect = h.type;
      event.r = h.r;
      let exposed = 0;
      for (const p of g.players) {
        if (alive(p) && distance2(p, h) <= sq(h.r) && Terrain.clear(h, p)) {
          exposed++;
          g.hurt(p, h.damage, h.by);
        }
      }
      // Concentrated acid burns once more if the squad stays stacked inside
      // the main pool. The smaller follow-up ring cannot chain into another.
      if (h.linger && exposed>=2) warn(g, h.by, 'acid', h, 72, 1.1, 16);
    }
  }

  function special(g, z, target, d, dt, visible) {
    z.attack -= dt;
    if (z.type === 'spitter') {
      if (!visible) return 1;
      const hunter = g.mode !== 'classic' && target.control;
      if (d < (hunter ? 490 : 370) && z.attack <= 0) {
        const lead = g.difficulty === 'nightmare' || z.id % 2 ? 165 : 0;
        const aim = intercept(target, lead);
        // A packed squad draws a fan of acid. Split up to limit the volley
        // to one pool. Cover still breaks sight to either survivor.
        const other = hunter && g.players.find(p => p !== target && alive(p) &&
          distance2(p, target) < sq(150) && distance2(p, z) <= sq(490) && Terrain.clear(z, p));
        const impact = Terrain.clear(z, aim) ? aim : target;
        const pool = warn(g, z.id, 'acid', impact, other ? 96 : 78, 1.15, 16, hunter && !other ? 12 : 16);
        if (other && campaign(g) && g.crew>=3) pool.linger=true;
        if (other && distance2(other, impact) > sq(72)) warn(g, z.id, 'acid', other, 78, 1.45, 16, 4);
        z.attack = 3.1;
      }
      // Stop within shotgun range so auto-aim can always finish a wave.
      return d < 148 ? 0 : 1;
    }
    if(z.lord)return Bosses.special(g,z,target,d,visible,warn);
    if (!z.enraged && z.hp * 2 <= z.maxHp && (g.mode==='classic'||g.camp||z.surfaced)) {
      z.enraged = true;
      z.attack = 0;
      g._event('rage', z, z.id);
    }
    if (visible && d <= 420 && z.attack <= 0) {
      if (z.enraged) {
        // The second phase punishes clustering. Each teammate draws a volley,
        // then the boss slams its own position so rescuers must time a dash.
        for (const p of g.players) if (alive(p) && distance2(z, p) <= sq(420) && Terrain.clear(z, p)) {
          // The personal volleys share a structural damage budget. Defending
          // with four people must not instantly erase a healthy barricade.
          warn(g, z.id, 'blast', intercept(p, 150), 87, 1.05, 22, Math.ceil(22/g.crew));
        }
        warn(g, z.id, 'blast', z, 130, 1.62, 26);
      } else if (d <= 105) {
        warn(g, z.id, 'blast', z, 126, 1.22, 24);
      } else {
        warn(g, z.id, 'blast', intercept(target, 172), 92, 1.24, 20);
      }
      z.attack = z.enraged ? 2.45 : 3.1;
    }
    return z.enraged ? 1.46 : 1;
  }

  // Trace the whole width of the body. Death animations use this exact same
  // limit as the host's surviving target, including diagonal map edges.
  function throwLimit(g,z,dir,range){
    const dx=Math.cos(dir)*range,dy=Math.sin(dir)*range;
    const end={x:z.x+dx,y:z.y+dy};
    let stop=Terrain.trace(z,end,z.r);
    if(dx)stop=Math.min(stop,((dx>0?WIDTH-z.r:z.r)-z.x)/dx);
    if(dy)stop=Math.min(stop,((dy>0?HEIGHT-z.r:z.r)-z.y)/dy);
    if(g.camp)stop=Math.min(stop,Fortress.trace(g.camp,z,dx,dy));
    return Math.max(0,range*stop);
  }

  function launch(g,p,z,hit){
    if(z.air){
      // A teammate finishing an airborne target inherits its remaining arc,
      // never a fresh impulse or a second full-length displacement.
      if(z.hp<=0){
        hit.pushDir=z.pushDir;
        hit.lift=round(z.lift);
        hit.blast=round(throwLimit(g,z,z.pushDir,z.throwRange*sq(z.air/z.airMax)));
      }
      return;
    }
    const d=Math.sqrt(distance2(p,z));
    if(d>145)return;
    const mass=z.type==='tank'?.46:z.type==='fast'?1.08:1;
    const power=(hit.force>1.6?1:.9)*mass*(151-.81*d);
    // Leave room for the 0.1-unit position quantization in a network frame.
    const range=hit.blast=Math.max(0,Math.floor(10*throwLimit(g,z,hit.dir,power)-2)/10);
    if(z.hp<=0)return;
    Abilities?.disrupt(g,z,p.id);
    if(!range)return;
    z.pushDir=hit.dir;
    z.throwRange=range;
    z.air=z.airMax=round(.19+range*.0019);
    z.lift=0;
    z.corner=null;
  }

  // Called once by the world owner even if four squads share this infected.
  // Integrate a decelerating horizontal sweep and an independent vertical arc.
  function disabled(g,z,dt){
    if(z.air){
      const before=z.air/z.airMax;
      z.air=z.air>dt+1e-8?z.air-dt:0;
      const left=z.air/z.airMax;
      const step=z.throwRange*(sq(before)-sq(left));
      const distance=throwLimit(g,z,z.pushDir,step);
      z.x+=Math.cos(z.pushDir)*distance;
      z.y+=Math.sin(z.pushDir)*distance;
      z.lift=4*left*(1-left)*(7+z.throwRange*.21);
      return true;
    }
    if(!z.kneel)return false;
    z.kneel=z.kneel>dt+1e-8?z.kneel-dt:0;
    if(!z.kneel)z.crawl=true;
    return true;
  }

  function separate(z, other) {
    if(other.vessel||z.vessel||other.air||other.kneel)return;
    const limit = (z.r + other.r) * .94, d2 = distance2(z, other);
    if (d2 >= limit * limit) return;
    const d = Math.sqrt(d2), push = limit - d;
    const x = d ? (other.x - z.x) * push / d : push;
    const y = d ? (other.y - z.y) * push / d : 0;
    // Heavier bodies part the crowd instead of getting pinned at the back.
    const share = other.r / (z.r + other.r);
    z.x -= x * share; z.y -= y * share;
    other.x += x * (1 - share); other.y += y * (1 - share);
  }

  function advance(g, dt) {
    for (let i = 0; i < g.zombies.length; i++) {
      const z = g.zombies[i];
      if(z.vessel||disabled(g,z,dt))continue;
      let target = null, best = Infinity;
      for (const p of g.players) {
        if (!alive(p)) continue;
        const d = distance2(p, z);
        if (d < best) { target = p; best = d; }
      }
      if (!target) return;
      // The nest is optional. Break pursuit once every nearby hunter
      // withdraws, leaving ordinary infected free to pursue to the exits.
      if(g.port&&z.lord&&distance2(target,g.port.boss)>sq(720)){
        const home=g.port.boss;
        if(distance2(z,home)>sq(12)){
          const to=Terrain.waypoint(z,home,z.r);
          z.a=Math.atan2(to.y-z.y,to.x-z.x);
          z.x+=Math.cos(z.a)*dt*110;z.y+=Math.sin(z.a)*dt*110;
        }
        continue;
      }
      // Walking between the infected and a civilian draws aggro. A wall
      // must still be rounded before an attacker can land a bite.
      if(g.station?.civilians){
        for(const v of g.station.civilians){
          if(v.status!=='following')continue;
          const d=distance2(v,z);
          if(d<best&&d<=sq(480)){target=v;best=d}
        }
      }
      // A column attacks the gate unless a defender intercepts it directly.
      if(z.line&&g.station.kind==='siege'&&best>100*100&&distance2(target,g.station)>110*110){
        target=g.station;best=distance2(z,target);
      }
      if(g.camp){
        target=Fortress.target(g,z,target,best);
        best=distance2(z,target);
      }
      if(Abilities?.handle(g,z,target,dt))continue;
      const d = Math.sqrt(best);
      const visible = Terrain.clear(z, target);
      // Tanks share one attack window, leaving room to defend a teammate
      // or move away before impact. The boss gets its own clear telegraphs.
      const barrage = campaign(g) && target.control;
      if (!z.crawl && visible && z.type === 'tank' && d <= (barrage ? 425 : 235) && g.t >= g.nextThrow &&
          !g.zombies.some(q => q.type === 'boss') && !(barrage && g._marked(z))) {
        warn(g, z.id, 'blast', target, 102, 1.24, 24);
        // Cut off a straight retreat with a delayed second impact. Sidesteps
        // and corners beat both rings, and a focus mark prevents the throw.
        if (barrage) {
          const exit = intercept(target, 182);
          if (distance2(exit, target) > sq(105) && Terrain.clear(z, exit)) {
            warn(g, z.id, 'blast', exit, 82, 1.62, 22);
          }
        }
        g.nextThrow = g.t + (g.difficulty === 'nightmare' ? 2.9 : 4.2);
      }
      const pace = (!z.crawl&&z.type==='spitter') || z.type==='boss' ? special(g, z, target, d, dt, visible) : 1;
      let next = target;
      if (z.speed && (!visible || !Terrain.clear(z, target, z.r))) {
        // Reuse a corner briefly. A change of target or crowd displacement
        // can invalidate it before the next periodic route update.
        if (!z.corner || g.t >= z.repath || z.chasing !== target.id ||
            distance2(z, z.corner) < sq(3) || !Terrain.clear(z, z.corner, z.r)) {
          z.corner = Terrain.waypoint(z, target, z.r);
          z.chasing = target.id;
          z.repath = g.t + .35;
        }
        next = z.corner;
      } else {
        z.corner = null;
        // After peeling away from the pack, runners cut across a moving
        // survivor's path. A turn, suppression or cover beats the intercept.
        if (z.type === 'fast' && !z.crawl && target.control && !z.pinned && d > 80 && d < 380 &&
            Math.abs(target.control.mx)+Math.abs(target.control.my) > .5) {
          const cut = intercept(target, Math.min(d * .58, 135));
          if (Terrain.clear(z, cut, z.r)) next = cut;
        }
      }
      z.a = z.lord===2&&g.station?.lord?.lane?z.facing:Math.atan2(next.y - z.y, next.x - z.x);
      // Fast infected arc around the pack before closing for a direct bite.
      if (z.type === 'fast' && !z.crawl && (z.flank -= dt) > 0 && d > 95 && next === target) z.a += (z.id % 2 ? .46 : -.46);
      // Stragglers sprint to catch a moving convoy instead of teleporting.
      const speed = z.speed&&(!z.lord||pace>0) ? Math.max(z.speed * pace, Math.min(228, (d - 370) * .8)) * (z.slow??1) : 0;
      const reach=RADIUS+z.r-(z.crawl?6:0);
      const travel = Math.min(speed * (z.crawl?.3:1) * dt, Math.max(0, d - reach + 5));
      z.x += Math.cos(z.a) * travel;
      z.y += Math.sin(z.a) * travel;
      for (let j = 0; j < i; j++) separate(z, g.zombies[j]);
      if (target!==g.camp?.core && target!==g.station && visible && d <= reach){
        const damage=z.crawl?Math.ceil(enemies[z.type].damage*.5):enemies[z.type].damage;
        if(target.status==='following')Evacuees.hurt(g,target,damage,z.id);
        else g.hurt(target,damage,z.id);
      }
    }
    // A retaliating wall may kill and remove its attacker during collision.
    for (const z of g.camp?.endless ? [...g.zombies] : g.zombies) {
      if(g.camp)Fortress.collide(g,z);
      confine(z,z.r);
    }
  }

  function occupants(g, node) {
    const people = g.players.filter(p => alive(p) && distance2(p, node) <= sq(node.r) && Terrain.clear(p, node));
    node.crew = people.length;
    return people;
  }

  function contribute(g, people) {
    for (const p of people) g.operators.add(p.id);
  }

  const fill = (v, increment) => v + increment >= 1 - 1e-8 ? 1 : v + increment;

  function dropBattery(g, p) {
    const s = g.station;
    if (g.phase !== 'playing' || s?.kind !== 'battery' || s.carrier !== p.id || s.done) return;
    // The socket keeps its charge. Move only the portable part of the mission.
    s.aux = { x: s.x, y: s.y, label: '电台', r: s.r, progress: s.nodeProgress,
      crew: s.crew, done: s.nodeProgress === 1 };
    Object.assign(s, { x: p.x, y: p.y, r: 60, label: '电池', carrier: null,
      tip: '电池掉落，靠近接手运送', nodeProgress: 0, crew: 0, progress: s.aux.progress * .5 });
    g._event('dropBattery', p, p.id);
  }

  function battery(g, s, dt) {
    if (s.aux) {
      const runner = occupants(g, s)[0];
      if (runner) {
        const pad = s.aux;
        g._event('battery', s, runner.id);
        g.operators.add(runner.id);
        Object.assign(s, { x: pad.x, y: pad.y, r: pad.r, label: pad.label, carrier: runner.id,
          nodeProgress: pad.progress, aux: null, tip: '护送队友到电台，站圈充能' });
      }
    }
    const pad = s.aux || s;
    const workers = occupants(g, pad);
    // A courier can charge the socket alone only while playing solo. A
    // precharged socket still needs its operator present at handoff.
    const operators = s.split ? workers.filter(p => p.id !== s.carrier) : workers;
    const prior = s.aux ? pad.progress : s.nodeProgress;
    contribute(g, operators);
    const charge = fill(prior, dt * operators.length / 3);
    if (s.aux) {
      pad.progress = charge;
      pad.done = charge === 1;
      s.progress = charge * .5;
      s.tip = s.split ? '一人取电池，另一人守住电台' : '取回电池并送到电台';
      return;
    }
    const delivered = workers.some(p => p.id === s.carrier);
    const linked = delivered && operators.length > 0;
    s.nodeProgress = charge;
    s.progress = (linked ? .5 : .25) + charge * .5;
    if (linked && charge === 1) s.carrier = null;
    if (!s.split) s.tip = delivered ? '保持在电台圈内充能' : '将电池送到电台';
    else if (!operators.length) s.tip = '需要另一名队友进电台接应';
    else s.tip = delivered ? '交接中，双方留在电台圈内' : '接应就位，携电池入圈';
  }

  function escort(g, s, dt) {
    const team = occupants(g, s);
    if (!team.length) {
      s.tip = '靠近无人车护送，多人加速';
      return;
    }
    contribute(g, team);
    // The drone slows in a crowd but never gets permanently pinned.
    const blocked = g.zombies.some(z => distance2(z, s) < sq(66));
    const rate = (1 + .11 * (team.length - 1)) * (blocked ? .45 : 1);
    s.progress = s.nodeProgress = fill(s.progress, dt * rate / 10);
    s.x = g.origin.x + (s.aux.x - g.origin.x) * s.progress;
    s.y = g.origin.y + (s.aux.y - g.origin.y) * s.progress;
    s.tip = blocked ? '清理车边尸群，恢复车速' : '保持在圈内，多人护送更快';
  }

  function relay(g, s, dt) {
    const a = occupants(g, s);
    const b = occupants(g, s.aux);
    if (s.split) {
      // If a teammate joined partway through a solo run, retain all charge
      // but show both positions again until the two teams have linked up.
      s.aux.done = false;
      s.tip = '分头同时站住 A、B 两塔';
      if (!a.length || !b.length) return;
      s.tip = '双塔同步中，双方留在圈内';
    } else s.tip = '依次站圈接通双塔';
    contribute(g, a);
    contribute(g, b);
    const rate = dt / (s.split ? 3 : 4);
    const nextA = fill(s.nodeProgress, a.length ? rate : 0);
    const nextB = fill(s.aux.progress, b.length ? rate : 0);
    if (nextA === 1 && s.nodeProgress < 1) g._event('relay', s);
    if (nextB === 1 && s.aux.progress < 1) g._event('relay', s.aux);
    s.progress = (nextA + nextB) / 2;
    s.nodeProgress = nextA;
    s.aux.progress = nextB;
    s.aux.done = nextB === 1 && (!s.split || nextA === 1);
    if (!s.split && nextA === 1 && nextB < 1) {
      // Point the solo navigator at the remaining tower.
      const { x, y, r, label, crew } = s;
      const next = s.aux;
      Object.assign(s, { x: next.x, y: next.y, crew: next.crew, label: next.label, nodeProgress: nextB,
        aux: { x, y, r, label, crew, progress: 1, done: true } });
    }
    if (s.aux.done) s.tip = '一座已接通，前往' + s.label;
  }

  function capture(g, dt) {
    const s = g.station;
    if (!s || s.done || !g.players.some(alive)) return;
    if (s.kind === 'extract') {
      occupants(g, s);
      const rate = (1 + .2 * Math.max(0, s.crew - 1)) / 12;
      s.tip = s.crew ? '留在圈内掩护撤离' : '进入停机坪，至少一人留在圈内';
      if (s.crew) s.progress = s.nodeProgress = fill(s.progress, dt * rate);
      s.eta = (1 - s.progress) / rate;
      if (s.progress === 1) {
        s.done = true;
        g._event('evac', s);
        g.zombies = [];
        g.hazards = [];
      }
      return;
    }
    if (s.kind === 'loot') {
      const team = occupants(g, s);
      const opened = g.loot.some(box => box.room === s.room && box.opened);
      s.progress = s.nodeProgress = opened ? 1 : Math.max(0, ...team.map(p => p.search || 0));
      if (opened) {
        s.done = true;
        s.tip = '物资已取，清除余敌';
        g.stations++;
      }
      return;
    }
    s.split = g.crew > 1 && (s.kind === 'battery' || s.kind === 'relay');
    if (s.kind === 'battery') battery(g, s, dt);
    else if (s.kind === 'escort') escort(g, s, dt);
    else if (s.kind === 'relay') relay(g, s, dt);
    else {
      contribute(g, occupants(g, s));
      s.progress = s.nodeProgress = fill(s.progress, dt * s.crew / 4);
    }
    if (s.split && g.players.filter(alive).length < 2) s.tip = '先救起队友，再分工完成任务';
    if (s.progress < 1) return;
    s.done = true;
    s.split = false;
    s.tip = '标记强敌，引导下一轮空袭';
    g.stations++;
    for (const p of g.players) {
      if (!alive(p)) continue;
      g.heal(p, 25);
      p.skillCd = 0;
    }
    g._event('online', s);
    g.air = { left: 3, delay: 0, time: 8, turn: 0 };
  }

  function airSupport(g, dt) {
    if (!g.air) return;
    const support = g.air;
    support.time -= dt;
    support.delay -= dt;
    if (support.delay <= 0 && support.time > 0 && support.left && g.zombies.length) {
      // Lock a visible impact area, preferring marked targets and clusters.
      let best = -1, target;
      for (const z of g.zombies) {
        const cluster = g.zombies.filter(other => distance2(z, other) < sq(140)).length;
        const score = cluster + (z.type === 'boss' ? 4 : 0) + (g._marked(z) ? 10 : 0);
        if (score > best) { target = z; best = score; }
      }
      g.strikes.push({ id: ++g.serial, x: Math.round(target.x), y: Math.round(target.y),
        r: 167, ttl: .78, duration: .78 });
      support.left--;
      support.delay = 1.65;
    }
    for (let i = g.strikes.length - 1; i >= 0; i--) {
      const spot = g.strikes[i];
      spot.ttl -= dt;
      if (spot.ttl > 1e-8) continue;
      g.strikes.splice(i, 1);
      const team = g.players.filter(p => alive(p) && g.operators.has(p.id));
      const owner = team.length ? team[support.turn++ % team.length] : g.players.find(alive);
      g._event('strike', spot, owner.id).r = spot.r;
      for (const z of [...g.zombies]) if (distance2(spot, z) <= sq(spot.r)) {
        z.contributors ??= new Map();
        for (const p of team) z.contributors.set(p.id, g.t);
        g._damage(z, owner, 9);
      }
    }
    if ((!support.left || support.time <= 0) && !g.strikes.length) g.air = null;
  }

  function extract(g) {
    g.air = null;
    g.strikes = [];
    g.hazards = [];
    g.pings = [];
    g.spawnDelay = .55;
    g.station = { x: WIDTH / 2, y: HEIGHT / 2, r: 157, label: '撤离点', kind: 'extract',
      progress: 0, nodeProgress: 0, crew: 0, done: false, aux: null, carrier: null,
      eta: 12, limit: 48, deadline: 48, split: false, tip: '进入停机坪，至少一人留在圈内' };
    for (const p of g.players) {
      p.ammo = p.mag;
      p.reload = p.skillCd = 0;
    }
    g._event('extract', g.station);
  }

  const director={spawn,airSupport,resolveHazards,advance,battery,relay,occupants};
  function tick(g, dt) {
    if (!g.players.some(alive)) return;
    scaleToCrew(g);
    if(g.mode!=='classic')return Operations.tick(g,dt,director);
    const s = g.station;
    if (s && s.deadline !== undefined) s.deadline = s.deadline <= dt + 1e-8 ? 0 : s.deadline - dt;
    const extracting = s?.kind === 'extract';
    if (g.pending > 0 || extracting) {
      g.spawnDelay -= dt;
      if (g.spawnDelay <= 0 && g.zombies.length < MAX_INFECTED) {
        spawn(g, g.players.filter(alive), false);
        const interval = extracting ? .48 / g.spawnScale : g.spawnInterval;
        g.spawnDelay = Math.max(0, g.spawnDelay + interval);
      }
    }
    airSupport(g, dt);
    // A warning already in flight must keep its original impact time even
    // if the squad kills the last attacker while still working on a task.
    if (g.pending || g.zombies.length || !s?.done) resolveHazards(g, dt);
    if (g.zombies.length) advance(g, dt);
    capture(g, dt);
    if (!extracting && !g.pending && s && !s.done) {
      // Survivors can't wait out an objective after the main horde dies.
      // Stop adding pursuers as soon as the task is secured.
      g.spawnDelay -= dt;
      const targets = g.players.filter(alive);
      if (targets.length && g.spawnDelay <= 0 && g.zombies.length < 3 + 2 * g.crew) {
        spawn(g, targets, false);
        g.spawnDelay = 1.65 / Math.sqrt(g.spawnScale);
      }
    }
  }

  function complete(g) {
    if(g.port&&g.mode==='raid')return g.station?.kind==='extract'&&!!g.station.done;
    return !!g.station?.done && !g.pending && !g.zombies.length;
  }

  function fail(g) {
    return (g.failure==='noBase'||g.failure==='breach'||g.station?.deadline === 0) && !complete(g);
  }

  function report(s, air) {
    const aux = s.aux && { ...s.aux, progress: round(s.aux.progress) };
    const lord=s.lord;
    return {
      ...s,
      ...(lord?{lord:{...lord,...(lord.pad?{pad:{...lord.pad}}:{})}}:{}),
      x: round(s.x), y: round(s.y), aux, deadline: round(s.deadline), progress: round(s.progress),
      ...(s.watch?{watch:{...s.watch,left:Math.ceil(s.watch.left)}}:{}),
      ...(s.civilians?{exit:{...s.exit},civilians:s.civilians.map(v=>({...v,
        x:round(v.x),y:round(v.y),a:round(v.a),revive:round(v.revive),bleed:round(v.bleed),inv:round(v.inv)}))}:{}),
      nodeProgress: round(s.nodeProgress || 0), ...(s.eta !== undefined ? { eta: round(s.eta) } : {}),
      ...(air && air.time > 0 ? { salvos: air.left } : {})
    };
  }

  function snapshot(g) {
    const live = g.phase === 'playing';
    const station=live&&g.station?report(g.station,g.air):null;
    if(g.port&&station?.lord?.pad){
      // A rival holding the spring can't grant armor penetration to us.
      const pad=station.lord.pad,team=g.players.filter(alive);
      pad.crew=team.filter(p=>distance2(p,pad)<=sq(pad.r)&&Terrain.clear(p,pad)).length;
      const {weak,left,tip}=Bosses.cleansing(team.length,pad.crew,g.purifiedUntil,g.t);
      Object.assign(station.lord,{weak,left});
      station.tip=tip;
    }
    return {
      stations: g.stations,
      station,
      strikes: live ? g.strikes.map(h => ({ ...h, ttl: round(h.ttl) })) : [],
      hazards: live ? g.hazards.map(({ id, by, type, x, y, r, duration, ttl }) =>
        ({ id, by, type, x, y, r, duration, ttl: round(ttl) })) : []
    };
  }

  const Encounters = { WIDTH, HEIGHT, RADIUS, Terrain, waves, begin, tick, snapshot, dropBattery, alarm, extract, complete, fail, launch };
  if (typeof module !== 'undefined' && module.exports) module.exports = Encounters;
  else globalThis.Encounters = Encounters;
})();
