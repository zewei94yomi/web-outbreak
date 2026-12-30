// Shared by the LAN server and offline practice. All timers are in seconds.
;(function () {
  'use strict';
  const Fortress=typeof module!=='undefined'&&module.exports?require('./fortress.js'):globalThis.Fortress;

  const common=typeof module !== 'undefined' && module.exports;
  const Abilities=common?require('./abilities.js'):globalThis.Abilities;
  const Operations=common?require('./operations.js'):globalThis.Operations;
  const Missions=common?require('./missions.js'):globalThis.Missions;
  const Match=common?require('./match.js'):globalThis.Match;
  const Career=common?require('./career.js'):globalThis.Career;
  const Raid=common?require('./raid.js'):globalThis.Raid;
  const PortRaid=common?require('./port-raid.js'):globalThis.PortRaid;
  const Bosses=common?require('./bosses.js'):globalThis.Bosses;
  const Encounters = typeof module !== 'undefined' && module.exports
    ? require('./encounters.js') : globalThis.Encounters;
  const { WIDTH, HEIGHT, RADIUS, Terrain } = Encounters ?? {};
  const SPEED = 172;
  const REVIVE_RADIUS = 68, REVIVE_SECONDS = 2, INTERMISSION = 7, CONFIRM = .6;
  const DASH_CD = 3, DASH_TIME = 0.18, DASH_DISTANCE = 126, PING_CD = 2.5;
  const CHAIN_CD = 12, CHAIN_RADIUS = 165;
  const TAU = Math.PI * 2;
  const ROLES = {
    assault: {
      name: '突击手', weapon: '突击步枪', skill: '火力激励', desc: '全队射速提升 50%，持续 5 秒',
      hp: 100, mag: 24, reload: 1.2, interval: 0.125, range: 310, manual: 490, damage: 1, cd: 18
    },
    medic: {
      name: '医护兵', weapon: '冲锋枪', skill: '急救脉冲', desc: '半径 175 内视线可达的伤员回血 45 或起身',
      hp: 100, mag: 36, reload: 1.15, interval: 0.1, range: 250, manual: 380, damage: 1, cd: 20
    },
    engineer: {
      name: '工程师', weapon: '穿透步枪', skill: '自动炮塔', desc: '在脚下架设自动炮塔，持续 8 秒',
      hp: 100, mag: 10, reload: 1.5, interval: 0.46, range: 375, manual: 570, damage: 3, cd: 20
    },
    guard: {
      name: '重装兵', weapon: '霰弹枪', skill: '防护力场', desc: '展开半径 145 的力场，圈内全员免伤 4 秒',
      hp: 130, mag: 8, reload: 1.4, interval: 0.42, range: 245, manual: 315, damage: 3, cd: 18
    }
  };
  // Field weapons have one finite belt, independent of the class weapon.
  // The ordinary modes enumerate only their original, balanced crate pool.
  // UI and weapon lookups also recognize both raid-exclusive models.
  const WEAPONS = {
    saw: { name:'猎隼轻机枪', model:'assault', mag:52, damage:2, interval:.091, range:360, manual:505,
      desc:'52 发弹链 · 持续压制', icon:'drum' },
    rail: { name:'长钉磁轨枪', model:'engineer', mag:15, damage:8, interval:.56, range:520, manual:680,
      desc:'15 发重弹 · 穿透 5 个目标', icon:'hollow' },
    frag: { name:'破片榴弹炮', model:'guard', mag:10, damage:6, interval:.68, range:375, manual:470,
      desc:'10 发榴弹 · 范围爆炸', icon:'rapid' }
  };
  if(Raid)for(const key of ['lynx','nova'])Object.defineProperty(WEAPONS,key,{value:Raid.guns[key]});
  // The three incoming columns start 498–608 units from the gun.
  const MG={model:'assault',interval:.079,range:620,manual:620,damage:3};
  const PISTOL={model:'medic',interval:.27,range:240,manual:350,damage:1};
  const sidearm=p=>!p.mounted&&!p.equipped&&!p.ammo&&!p.reserve;
  const weapon=p=>p.mounted?MG:p.equipped?
    (p.raid&&Raid.stats(Raid.carried(p))||WEAPONS[p.special]):sidearm(p)?PISTOL:ROLES[p.role];
  const SEARCH_TIME = 1.05, SEARCH_RADIUS = 62, SHARE_RADIUS = 96;
  const UPGRADES = {
    drum: { name: '扩容弹匣', desc: '弹匣容量 +50%' },
    reload: { name: '快速换弹', desc: '换弹时间 −40%' },
    rapid: { name: '高速击发', desc: '武器射速 +25%' },
    triage: { name: '急救训练', desc: '救援速度翻倍，药包多回 20' },
    armor: { name: '强化护甲', desc: '生命上限与当前生命 +30' },
    charge: { name: '快速充能', desc: '技能冷却 −30%' },
    boots: { name: '轻装疾行', desc: '移速 +15%，冲刺冷却减至 2 秒' },
    hollow: { name: '破甲弹', desc: '对重型、喷吐者和首领伤害 +1' }
  };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const sq = x => x * x;
  const distance2 = (a, b) => sq(a.x - b.x) + sq(a.y - b.y);
  const round = x => Math.round(x * 1000) / 1000;
  const coord = x => Math.round(x * 10) / 10;
  const component = x => Number.isFinite(x) ? clamp(x, -1, 1) : 0;
  const decay = (v, dt) => v <= dt + 1e-8 ? 0 : v - dt;
  const active = p => p.connected && p.hp > 0;
  // Only the host resolves a body part. An input is a preference, never a
  // client-supplied hit, damage value or instruction to target another player.
  const zones={
    normal:{head:47,body:34,legs:10},fast:{head:31,body:22,legs:8},
    spitter:{head:51,body:34,legs:11},tank:{head:61,body:47,legs:15},
    boss:{head:94,body:69,legs:22},crawl:{head:14,body:10,legs:5}
  };
  const zoneOf=value=>value==='head'||value==='legs'?value:'body';
  function impactHeight(z,zone='body'){
    if(z.vessel)return 14;
    if(z.squad||!z.type)return 43;
    const part=zoneOf(zone);
    const h=(zones[z.type]||zones.normal)[part];
    const low=zones.crawl[part]*(z.type==='tank'?1.4:1);
    const drop=z.crawl?1:z.kneel?.47+.53*clamp((.32-z.kneel)/.32,0,1):0;
    return coord(h+(low-h)*drop+(z.lift||0));
  }
  function shotZone(p,target){
    const u=p.control;
    if(p.mounted||p.equipped&&p.special==='frag'||target?.squad||target?.vessel||
      u.zoneTarget!=null&&u.zoneTarget!==target?.id)return 'body';
    return zoneOf(u.zone);
  }
  function settling(p,lock){
    if(lock.manual||!lock.target||shotZone(p,lock.target)!=='head')return false;
    return !!(p.control.mx||p.control.my||p.dashing||
      (weapon(p)===PISTOL||distance2(p,lock.target)>sq(115))&&!(p.focusTime>=.21));
  }
  const elite = z => z.type === 'boss' || z.type === 'spitter' || z.type === 'tank';
  function reach(a, b, range) {
    // Firing downhill extends the effective range by up to 20%.
    const drop = Terrain.height(a.x, a.y) - Terrain.height(b.x, b.y);
    return range * (1 + clamp(drop / 300, 0, .2));
  }

  function clip(a, b, r = 0) {
    const fraction = Terrain.trace(a, b, r);
    b.x = a.x + (b.x - a.x) * fraction;
    b.y = a.y + (b.y - a.y) * fraction;
    return Terrain.fit(b, r);
  }

  function separate(a, b) {
    const d2 = distance2(a, b);
    if (d2 >= 34 * 34 || a.dashing || b.dashing) return;
    // Teammates crossing head-on can share a doorway or a tight corner.
    // Once they stop or turn together, keep their silhouettes separated.
    if (a.control.mx*b.control.mx + a.control.my*b.control.my < -.01) return;
    const d = Math.sqrt(d2);
    const push = (34 - d) * 0.5;
    const x = d ? (b.x - a.x) * push / d : push;
    const y = d ? (b.y - a.y) * push / d : 0;
    a.x -= x; a.y -= y;
    b.x += x; b.y += y;
  }

  function nearby(s,p) {
    if (!p?.hp || s.phase !== 'playing' || !s.loot?.length) return null;
    if(s.port){
      const fixture=PortRaid.fixture(s,p);
      if(fixture)return fixture;
    }
    const room = Terrain.roomAt(p.x,p.y);
    return room && s.loot.find(box => box.room === room.id && (!box.opened || box.weapon) &&
      distance2(p,box) <= sq(SEARCH_RADIUS) && Terrain.clear(p,box)) || null;
  }

  function partner(s,p,gun=false) {
    let target=null, best=sq(SHARE_RADIUS);
    const field=gun&&p.raid&&Raid.carried(p);
    for(const q of s.players) {
      if(!active(q)||p.id===q.id)continue;
      if(gun){
        if(p.raid?!Raid.canReceive(q,field):q.special)continue;
      }else if(q.kits>=3)continue;
      const d=distance2(p,q);
      if(d<=best&&Terrain.clear(p,q)){best=d;target=q}
    }
    return target;
  }

  // Same prediction for the host, teammate badges and evacuee names.
  function pulse(p,q){
    if(q.hp>=q.maxHp||q.connected===false||q.raid?.status==='dead'||
       q.status&&!['down','following'].includes(q.status)||distance2(p,q)>sq(175))return '';
    return p===q||Terrain.clear(p,q)?'aid':'blocked';
  }

  function control() {
    return { mx: 0, my: 0, ax: 0, ay: 0, zone:'body', zoneTarget:null, fire: false, assist: true, reload: false, dash: null, skill: false, ping: null, action: null, tactic:false };
  }

  function survivor(id, name, slot, role, connected = true) {
    if (typeof role !== 'string' || !Object.hasOwn(ROLES, role)) role = 'assault';
    const spec = ROLES[role];
    return {
      id, name, slot, role, connected, x: WIDTH / 2, y: HEIGHT / 2, a: 0,
      hp: spec.hp, maxHp: spec.hp, ammo: spec.mag, mag: spec.mag,
      reload: 0, reloadMax: spec.reload, revive: 0, inv: 2, cooldown: 0,
      kills: 0, assists: 0, revives: 0, healing: 0, hitThisTick: false,
      built:0,repairs:0,gathered:0,buildAt:0,noise:0,
      reserve:spec.mag*3,capacity:spec.mag*6,mounted:false,
      tacticCd:0, tacticMax:0, burst:0, ember:null, flareAt:0,
      skillCd: 0, skillMax: spec.cd, boost: 0, booster: null, pingCd: 0,
      dashCd: 0, dashMax: DASH_CD, dashing: 0, dashAngle: 0,
      special:null, rounds:0, equipped:false, plates:0, kits:0, searches:0, shares:0, search:0, box:null,
      vote: '', aimTarget: null, control: control()
    };
  }

  class Game {
    // A running 2.x host may serve newer files while its simulation is still
    // in memory. Normalize once before the radar and either renderer see it.
    static normalizeSnapshot(s) {
      const classic = s.strikes === undefined && s.chainCd === undefined;
      for (const key of ['strikes', 'hazards', 'fields', 'drops', 'pings', 'events']) {
        if (!Array.isArray(s[key])) s[key] = [];
      }
      if (classic) s.classic = true;
      if (s.station && !s.station.kind) {
        Object.assign(s.station, {
          kind: 'radio', label: '电台', nodeProgress: s.station.progress,
          tip: '站圈接通电台，回血并刷新技能', carrier: null, aux: null
        });
      }
      return s;
    }

    constructor(random = Math.random, mode='survival') {
      this.mode=!Operations||mode==='classic'?'classic':Object.hasOwn(Operations.modes,mode)?mode:'survival';
      this.random = random;
      this.difficulty = 'normal';
      this.sortie = 0;
      this.players = [];
      this.serial = 0;
      this._reset();
    }

    _reset() {
      for(const key of ['port','worldTick','squad','raidPeers','alreadyVisited','admit'])delete this[key];
      Career?.reset(this);
      Raid?.reset(this);
      this.camp=null;
      this.phase = 'lobby';
      this.gadgets=[];this.buried=null;this.crisis=null;this.parts=0;this.supportCd=0;
      this.stepIndex=0;this.plan=null;this.routes={};this.eventCount=0;
      this.t = this.wave = this.kills = this.wait = this.pending = 0;
      this.confirming = false;
      this.zombies = [];
      this.drops = [];
      this.events = [];
      this.reports = [];
      this.reportSeq = 0;
      this.station = null;
      this.loot = [];
      this.failure = '';
      this.stations = 0;
      this.strikes = [];
      this.air = null;
      this.hazards = [];
      this.fields = [];
      this.pings = [];
      this.chainCd = 0;
      this.choices = [];
      this.upgrades = [];
    }

    add(id, name, role) {
      if (!(Number.isSafeInteger(id) || (typeof id === 'string' && id.length)) ||
          this.players.length >= 4 || this.players.some(p => p.id === id)) return false;
      const slot = [0, 1, 2, 3].find(i => !this.players.some(p => p.slot === i));
      const label = typeof name === 'string' ? Array.from(name.trim()).slice(0, 16).join('') : '';
      const p = survivor(id, label || 'P' + (slot + 1), slot, role);
      if(this.mode==='raid'&&this.wave>0)Raid.spawn(p);
      this._applyUpgrades(p);
      const ally = this.players.find(active);
      if (ally) {
        p.x = ally.x + (slot % 2 ? 48 : -48);
        p.y = ally.y + (slot > 1 ? 48 : -48);
        Terrain.fit(p, RADIUS);
      }
      this.players.push(p);
      this._checkVotes();
      return true;
    }

    setConnected(id, connected, grace = false) {
      const p = this.players.find(q => q.id === id);
      if (!p || typeof connected !== 'boolean') return false;
      if (connected !== p.connected || p.reconnecting) {
        if (!connected) Encounters.dropBattery(this, p);
        // A dropped transport cannot steer, shoot or assist. Its survivor is
        // still physically present and vulnerable until the seat expires.
        p.reconnecting = !connected && grace && p.connected && this.phase==='playing';
        p.connected = connected || p.reconnecting;
        p.control = control();
        p.aimTarget = null;
        p.revive = p.dashing = p.search = 0;
        p.box = null;
        p.vote = '';p.mounted=false;p.ember=null;p.burst=0;
        if (!connected) this.pings = this.pings.filter(mark => mark.by !== id);
        this._checkVotes();
      }
      return true;
    }

    setRole(id, role) {
      const p = this.players.find(q => q.id === id);
      if (!p || this.phase !== 'lobby' || typeof role !== 'string' || !Object.hasOwn(ROLES, role)) return false;
      Object.assign(p, survivor(p.id, p.name, p.slot, role, p.connected));
      return true;
    }

    regroup() {
      if (this.phase !== 'won' && this.phase !== 'lost') return false;
      this._reset();
      for(const p of this.players){delete p.squad;delete p.downs}
      for (const p of this.players) Object.assign(p, survivor(p.id, p.name, p.slot, p.role, p.connected));
      return true;
    }

    remove(id) {
      const i = this.players.findIndex(p => p.id === id);
      if (i < 0) return false;
      Encounters.dropBattery(this, this.players[i]);
      if(this.mode==='raid')Raid.lose(this,this.players[i],'left');
      Career?.unbind(this,id);
      this.players.splice(i, 1);
      this.fields = this.fields.filter(f => f.by !== id);
      this.pings = this.pings.filter(m => m.by !== id);
      if (!this.players.length) this._reset();
      else if (this.phase === 'playing' && this.players.some(p => p.connected) &&
               !this.players.some(active)) {
        this.phase = 'lost';
        Missions?.fail(this);
        if(this.career)Career.settle(this);
      }
      this._checkVotes();
      return true;
    }

    start() {
      if (!this.players.length || this.phase === 'playing' || this.phase === 'break') return false;
      this._reset();
      this.players.forEach((p, i) => {
        Object.assign(p, survivor(p.id, p.name, p.slot, p.role, p.connected));
        if(this.mode==='raid')Raid.spawn(p);
        Career?.deploy(this,p);
        if (this.players.length > 1) {
          const angle = i * TAU / this.players.length;
          p.x += Math.cos(angle) * 40;
          p.y += Math.sin(angle) * 40;
          p.a = angle;
        }
      });
      // Four guarded depots off the main route. Rotate the risk between
      // neighbouring depots without changing the opening objective.
      const guarded = new Set([[3,6],[4,7],[9,10],[11,12]].map(pair => pair[this.random() < .5 ? 0 : 1]));
      const stock = Object.keys(this.mode==='raid'?Raid.guns:WEAPONS);
      this.loot = Terrain.rooms.map((room,i) => {
        if(i % stock.length === 0) {
          for(let n=stock.length-1;n>0;n--){
            const j=Math.min(n,Math.floor(this.random()*(n+1)));
            [stock[n],stock[j]]=[stock[j],stock[n]];
          }
        }
        const weapon=stock[i % stock.length];
        return { id:room.id, room:room.id, x:room.cache.x, y:room.cache.y, opened:false,
          alarm:guarded.has(room.id), weapon, rounds:WEAPONS[weapon].mag };
      });
      this._beginWave();
      return true;
    }

    input(id, data) {
      const p = this.players.find(q => q.id === id);
      if (!p || !p.connected || p.raid?.status==='dead' || !data || typeof data !== 'object') return;
      const u = p.control;
      const mx = component(data.mx), my = component(data.my);
      const speed = Math.max(1, Math.hypot(mx, my));
      u.mx = mx / speed;
      u.my = my / speed;
      u.ax = component(data.ax);
      u.ay = component(data.ay);
      u.zone = zoneOf(data.zone);
      u.zoneTarget = Number.isSafeInteger(data.zoneTarget) ? data.zoneTarget : null;
      const press=data.fire===true&&!u.fire;
      u.fire = data.fire === true;
      u.wideAim=data.wideAim===true;
      u.assist = data.assist === true || (data.assist === undefined && !u.ax && !u.ay);
      // Preserve one eligible press between ticks, including the direction
      // before a pointer was released. Never queue behind cooldown/reload.
      if(data.cancelFire===true)u.press=null;
      else if(press&&this.phase==='playing'&&active(p)&&!p.search&&
        (p.mounted?this.station.shotCd||0:p.cooldown)<=1e-8&&(p.mounted||p.equipped||!p.reload)){
        const {ax,ay,zone,zoneTarget,assist,wideAim}=u;
        u.press={ax,ay,zone,zoneTarget,assist,wideAim,fire:true};
      }
      if (this.phase === 'break' && this.choices.includes(data.vote) && p.vote !== data.vote) {
        p.vote = data.vote;
        this._checkVotes();
        return;
      }
      // Preserve taps across multiple input packets arriving in one simulation step.
      if (data.ping === true) {
        u.ping = Number.isFinite(data.px) && Number.isFinite(data.py)
          ? { x: clamp(data.px, 0, WIDTH), y: clamp(data.py, 0, HEIGHT) } : {};
      }
      if (!p.hp) return;
      if(this.phase==='playing'){
        if(data.raid&&this.mode==='raid')Raid.act(this,p,data.raid);
        if(Number.isSafeInteger(data.chest))Career?.arm(this,p,data.chest);
        if(data.order&&!this.camp)Operations?.order(this,p,data.order);
        if(this.camp&&Fortress.valid(data.build))u.build={op:data.build.op,x:data.build.x,y:data.build.y};
        if(data.tactic===true)u.tactic=true;
        for(const cmd of ['fabricate','support','fortify','search','kit','pass','give','swap']){
          if(data[cmd]!==true)continue;
          // Keep weapon changes in packet order with immediate bag actions.
          // A later equip or drop must never change which gun gets handed off.
          if(p.raid&&(cmd==='swap'||cmd==='pass')){
            if(!data.raid)this._equipment(p,cmd);
          }else u.action=cmd;
          break;
        }
      }
      if(data.reload===true&&!p.mounted){
        if(p.raid){
          if(this.phase==='playing'&&!data.raid)Raid.reload(this,p);
        }else if(!p.equipped)u.reload=true;
      }
      if (data.dash === true) {
        u.dash = (u.mx || u.my) ? Math.atan2(u.my, u.mx)
          : Math.hypot(u.ax, u.ay) > 0.01 ? Math.atan2(u.ay, u.ax) : p.a;
      }
      if (data.skill === true && this.phase === 'playing') u.skill = true;
    }

    _beginWave() {
      this.wave++;
      this.phase = 'playing';
      this.wait = 0;
      this.confirming = false;
      Encounters.begin(this);
      if(this.camp)Missions?.briefing(this);
    }

    _beginBreak() {
      for (const p of this.players) {
        if(this.mode==='classic')p.ammo=p.mag;
        p.ember=null;p.burst=0;p.control.build=null;
        p.reload = p.boost = p.search = 0;
        p.box = p.control.action = p.control.build = null;
        p.aimTarget = null;
      }
      this.fields = [];
      this.pings = [];
      this.phase = 'break';
      this.confirming = false;
      this.wait = INTERMISSION;
      this.voteDeadline = this.t + INTERMISSION;
      const pool = Object.keys(UPGRADES).filter(id => !this.upgrades.includes(id));
      while (pool.length && this.choices.length < 3) {
        const index = Math.floor(this.random() * pool.length);
        this.choices.push(...pool.splice(clamp(index, 0, pool.length - 1), 1));
      }
      if(this.mode==='endless'&&this.choices.length<3){
        this.choices.push(...Object.keys(Fortress.rewards).slice(0,3-this.choices.length));
      }
      if(this.mode!=='classic')Operations.vote(this);
    }

    // Keep the original deadline independent of the short group confirmation
    // window. A late joiner or a reconnect gets the remaining voting time.
    _checkVotes() {
      if (this.phase !== 'break') return;
      const online = this.players.filter(p => p.connected&&!p.reconnecting&&p.raid?.status!=='dead');
      this.confirming = online.length > 0 && online.every(p => p.vote);
      this.wait = Math.max(0, this.voteDeadline - this.t);
      if (!this.confirming) return;
      if (online.length === 1) this._resolveVote();
      else this.wait = Math.min(this.wait, CONFIRM);
    }

    _resolveVote() {
      // Left-to-right tie break, including rounds where nobody participates.
      let winner, high = -1;
      for (const id of this.choices) {
        const count = this.players.filter(p => p.connected && p.vote === id).length;
        if (count > high) { winner = id; high = count; }
      }
      this.route=this.routes[winner];
      if(Object.hasOwn(UPGRADES,winner))this.upgrades.push(winner);
      this.choices = [];
      for (const p of this.players) {
        p.vote = '';
        this._applyUpgrades(p);
      }
      this._event('upgrade', this.players[0], null, winner);
      this._beginWave();
    }

    _applyUpgrades(p) {
      // Recompute from the loadout for replay consistency and late arrivals.
      const spec = ROLES[p.role];
      const maxHp = spec.hp + (this.upgrades.includes('armor') ? 30 : 0)
        + (p.run?2*Math.floor(p.run.level/5)+6*Career.rank(p,'plating'):0);
      if(p.hp>0)p.hp += maxHp - p.maxHp;
      p.maxHp = maxHp;
      p.mag = this.upgrades.includes('drum') ? Math.ceil(spec.mag * 1.5) : spec.mag;
      if(this.mode==='classic')p.ammo=p.mag;
      p.capacity=p.mag*6;
      p.reloadMax = round(spec.reload * (this.upgrades.includes('reload') ? 0.6 : 1) * (1-.03*(p.run?.reload||0)));
      const cooldown = round(spec.cd * (this.upgrades.includes('charge') ? 0.7 : 1)
        * (p.run?1-.02*p.run.cell-.05*Career.rank(p,'coil'):1));
      p.skillCd *= cooldown / p.skillMax;
      p.skillMax = cooldown;
      p.dashMax = this.upgrades.includes('boots') ? 2 : DASH_CD;
      p.dashCd = Math.min(p.dashCd, p.dashMax);
    }

    _equipment(p,action) {
      if (action==='swap' && p.special && !p.mounted) {
        p.equipped=!p.equipped;
        p.cooldown=Math.max(p.cooldown,.18);
        this._event('swap',p,p.id,p.equipped?p.special:p.role);
      } else if(action==='kit' && p.kits && p.hp<p.maxHp) {
        p.kits--;
        this.heal(p,this.upgrades.includes('triage')?65:45,p.id);
      } else if(action==='give'||action==='pass') {
        const gun=action==='pass', q=partner(this,p,gun);
        const label=gun?(p.raid?Raid.carried(p)?.key:p.special):'kit';
        if(q&&(gun?label:p.kits)){
          if(gun&&p.raid){
            if(!Raid.pass(this,p,q))return;
          }else if(gun){
            q.special=p.special;q.rounds=p.rounds;q.equipped=true;
            p.special=null;p.rounds=0;p.equipped=false;
          } else {p.kits--;q.kits++}
          p.shares++;
          this._event('give',p,p.id,q.id,q).item=label;
        }
      }
    }

    _interact(p,dt) {
      if(p.control.build){
        Fortress.build(this,p,p.control.build);
        p.control.build=null;
      }
      const action=p.control.action;
      p.control.action=null;
      if(action){
        if(this.mode!=='classic')Operations.spend(this,p,action);
        this._equipment(p,action);
      }
      if(action==='search'||p.box!=null) {
        const box=nearby(this,p);
        if(!box||p.dashing||p.box!=null&&box.id!==p.box){
          p.search=0;p.box=null;return;
        }
        p.box=box.id;
        if(box.fixture){
          p.search+=dt/SEARCH_TIME;
          if(p.search>=1-1e-8){
            PortRaid.operate(this,p,box.id);
            p.box=null;p.search=0;
          }
          return;
        }
        const quiet=this.port&&PortRaid.switchHeld(this,p,box);
        if(box.sealed&&!quiet&&!this.alarmed.has(box.room)){
          Encounters.alarm(this,box);
          this._event('challenge',box).text='警报触发 · 守住军械箱，开箱将封锁最近撤离点 24 秒';
        }
        p.search+=dt/(box.sealed?(quiet?1.8:6):SEARCH_TIME);
        if(p.search<1-1e-8)return;
        // Resolve the cache once on the host. Leave a replaced weapon and its
        // actual remaining rounds in the same crate for another member.
        const first=!box.opened, alarm=first&&box.alarm;
        const plates=p.plates,kits=p.kits,gathered=p.gathered;
        if(first){
          if(this.mode!=='classic')Operations.salvage(this,p,box);
          else{
            p.kits=Math.min(3,p.kits+(alarm?2:1));
            p.plates=alarm?75:Math.min(75,p.plates+35);
          }
          p.searches++;
        }
        for(const q of this.players)if(q.box===box.id){q.box=null;q.search=0}
        if(this.mode==='raid'){
          if(box.sealed&&!quiet)PortRaid.trace(this,box);
          const disarmed=Raid.cache(this,p,box)||quiet;
          if(alarm&&!disarmed)Encounters.alarm(this,box);
          return;
        }
        const old=p.special, rounds=p.rounds;
        p.special=box.weapon;p.rounds=box.rounds;p.equipped=true;
        box.weapon=old;box.rounds=rounds;box.opened=true;
        const e=this._event('loot',box,p.id,p.special);
        if(first&&box.stock)e.stock=box.stock;
        if(p.gathered>gathered)e.materials=p.gathered-gathered;
        e.first=first;e.plates=p.plates-plates;e.kits=p.kits-kits;
        if(alarm)Encounters.alarm(this,box);
      }
    }

    _event(type, pos, by, target, end) {
      const ev = { id: ++this.serial, t: round(this.t), type, x: coord(pos.x), y: coord(pos.y), by, target };
      if (end) { ev.x2 = coord(end.x); ev.y2 = coord(end.y); }
      this.events.push(ev);
      return ev;
    }

    _owner(p) {
      if(this.raidPeers&&p.squad&&p.squad!==this.squad)
        return this.raidPeers().find(g=>g.squad===p.squad);
    }

    _shield(p) {
      const owner=this._owner(p);
      if(owner)return owner._shield(p);
      return this.fields.find(f => f.type === 'shield' && distance2(f, p) <= sq(f.r));
    }

    hurt(p, amount, by) {
      const owner=this._owner(p);
      if(owner)return owner.hurt(p,amount,by);
      if (!active(p) || p.inv > 0 || this._shield(p)) return 0;
      const absorbed=Math.min(p.plates,amount);
      p.plates-=absorbed;
      const damage = Math.min(p.hp, amount-absorbed);
      p.hp -= damage;
      p.inv = 0.7;
      p.hitThisTick = true;
      const hit=this._event('hurt',p,by,p.id);
      hit.amount=damage;hit.absorbed=absorbed;
      if (!p.hp) {
        if(p.raid)p.raid.bleed=Raid.bleedTime;
        Encounters.dropBattery(this, p);
        p.aimTarget = null;
        p.dashing = p.search = 0;
        p.box = p.control.action = p.control.build = null;
        this._ping(p, {});
      }
      return damage;
    }

    heal(p, amount, by = null) {
      if (!active(p)) return 0;
      const restored = Math.min(amount, p.maxHp - p.hp);
      if (restored <= 0) return 0;
      p.hp += restored;
      const medic = this.players.find(q => q.id === by && q !== p);
      if (medic) medic.healing += restored;
      this._event('heal', p, by, p.id).amount = restored;
      return restored;
    }

    _revive(p, ally) {
      if(p.raid){
        if(p.raid.status!=='live')return;
        p.raid.bleed=0;
      }
      p.hp = 55;
      p.inv = 2;
      p.revive = p.reload = 0;
      if(this.mode==='classic')p.ammo = p.mag;
      if (ally) {
        ally.revives++;
        if(ally.run)p.plates=Math.min(75,p.plates+8*Career.rank(ally,'medic'));
      }
      this.pings = this.pings.filter(m => m.by !== p.id || m.kind !== 'help');
      this._event('revive', p, ally ? ally.id : null, p.id);
    }

    _link(p, selected = null) {
      if (this.phase !== 'playing' || this.chainCd || p.pingCd || !active(p)) return null;
      for (const m of this.pings) {
        if (m.kind !== 'focus' || m.by === p.id || (selected && m.target !== selected.id)) continue;
        const partner = this.players.find(q => q.id === m.by);
        if (!partner || !active(partner)) continue;
        const target = this.zombies.find(z => z.id === m.target);
        if (target) return { target, partner };
      }
      return null;
    }

    _chain(p, partner, target) {
      this.chainCd = CHAIN_CD;
      const neighbors = this.zombies.filter(z => z !== target && distance2(target, z) <= sq(CHAIN_RADIUS))
        .sort((a, b) => distance2(target, a) - distance2(target, b)).slice(0, 5);
      const event = this._event('chain', target, p.id, target.id);
      event.partner = partner.id;
      event.r = CHAIN_RADIUS;
      event.links = neighbors.map(z => ({ x: coord(z.x), y: coord(z.y) }));
      // One shared cast. Both operators earn credit, while the main target
      // still receives the usual focus bonus and armor-piercing damage.
      for (const z of [target, ...neighbors]) {
        z.contributors ??= new Map();
        z.contributors.set(partner.id, this.t);
        this._damage(z, p, z === target ? 4 : 3);
      }
    }

    _ping(p, point) {
      const manual = point.x !== undefined;
      const radio = p.hp && manual && this.phase === 'playing' && this.station &&
        [this.station, this.station.aux].find(s => s && !s.done && distance2(s, point) <= sq(38));
      const supply = p.hp && manual && !radio
        ? this.drops.find(d => distance2(d, point) <= sq(30)) : null;
      // Q accepts a teammate's mark across the map. A deliberate click on a
      // different enemy, medkit or rendezvous always honors that selection.
      let link = manual ? null : this._link(p);
      let target = link?.target || null, best = Infinity;
      if (!target && p.hp && !radio && !supply) {
        for (const z of this.zombies) {
          const d = distance2(manual ? point : p, z);
          if (d > sq(manual ? 45 + z.r : z.variant==='breaker' ? 570 : 420)) continue;
          const rank = manual ? 0 : z.wind&&z.variant==='breaker' ? 6 : z.wind ? 4 : z.type === 'boss' ? 3 : z.type === 'spitter' ? 2 : z.type === 'tank' ? 1 : 0;
          const score = d - rank * sq(421);
          if (score < best) { target = z; best = score; }
        }
      }
      if (manual && target) link = this._link(p, target);
      const pos = radio || supply || target || (manual && p.hp ? point : p);
      const kind = !p.hp ? 'help' : radio ? 'radio' : supply ? 'supply' : target ? 'focus' : 'rally';
      const ping = { by: p.id, kind, x: pos.x, y: pos.y, target: target?.id ?? null, ttl: 4 };
      if (radio) ping.site = radio.label;
      this.pings = this.pings.filter(m => m.by !== p.id);
      this.pings.push(ping);
      p.pingCd = PING_CD;
      this._event('ping', pos, p.id, ping.target).kind = kind;
      if (link) this._chain(p, link.partner, link.target);
    }

    _cast(p) {
      p.skillCd = p.skillMax;
      if (p.role === 'assault') {
        for (const q of this.players) if (active(q)) {
          q.boost = 5;
          q.booster = p.id;
        }
        this._event('boost', p, p.id);
      } else if (p.role === 'medic') {
        this._event('pulse', p, p.id);
        for (const q of this.players) if (pulse(p,q)==='aid') {
          if (!q.hp) this._revive(q, p);
          else this.heal(q, 45, p.id);
        }
      } else {
        const shield = p.role === 'guard', type = shield ? 'shield' : 'turret';
        // A mission can refresh the skill before the first field expires.
        this.fields = this.fields.filter(f => f.by !== p.id);
        this.fields.push({
          id: ++this.serial, by: p.id, x: p.x, y: p.y, a: p.a, type,
          r: shield ? 145 : 275, ttl: shield ? 4 : 8, cooldown: 0
        });
        this._event(type, p, p.id);
      }
    }

    _marked(z) {
      return this.pings.some(m => m.kind === 'focus' && m.target === z.id);
    }

    _impact(type,z,p,amount,shot) {
      const e=this._event(type,z,p.id,z.id);
      const origin=shot?.type==='shot'&&shot.weapon!=='turret'?p:shot||p;
      e.amount=amount;
      e.dir=round(Math.atan2(z.y-origin.y,z.x-origin.x));
      e.zone=shot?.target===z.id?zoneOf(shot?.zone):'body';
      e.h=impactHeight(z,e.zone);
      e.force=type==='deflect'?.28:shot?.force||.78;
      if(z.lord&&amount)e.weak=true;
      return e;
    }

    _damage(z, p, amount, shot=null) {
      const marked = this._marked(z);
      // Only the primary target of a shot gets precision damage. Splash,
      // pellets off the centre line and secondary pierces remain torso hits.
      const zone=shot?.target===z.id&&!z.vessel?zoneOf(shot?.zone):'body';
      if(zone==='head'){
        amount=z.type==='boss'||z.type==='tank'?Math.ceil(amount*1.5):Math.max(shot.pistol?2:3,amount*2);
      }
      if (this.upgrades.includes('hollow') && elite(z)) amount++;
      if (marked) amount *= 2;
      if(z.lord||z.vessel){
        amount=Bosses.damage(this,z,p,amount);
        if(!amount){
          if(shot)this._impact('deflect',z,p,0,shot);
          return;
        }
      }
      if(z.type==='boss'&&this.mode!=='classic'&&this.station?.kind==='hunt'&&!z.surfaced) {
        // Pause the first health bar at the dive threshold, including when
        // several different attacks hit during one host frame.
        amount=Math.min(amount,Math.max(0,z.hp-Math.floor(z.maxHp/2)));
        if(!amount)return;
      }
      // Two rapid sweeps are an emergency interrupt. Further automatic
      // sweeps need a breather or a second leg hit on a fresh attacker.
      const resistant=shot?.sweep&&p.sweepUntil>this.t&&p.sweeps>=2;
      const leg=zone==='legs'&&z.type!=='boss'&&!z.crawl&&!z.kneel;
      if(zone==='legs'){
        amount=Math.max(1,Math.floor(amount*.5));
        // Leave a newly disabled target alive even if it had one HP. The
        // next shot can finish it. Armour requires a second light hit.
        if(leg)amount=Math.min(amount,z.hp-1);
      }
      z.hp -= amount;
      if(p.run&&marked&&elite(z)&&p.skillCd>0&&this.t>=(p.run.nextReturn||0)){
        const rank=Career.rank(p,'bore');
        if(rank){
          p.skillCd=decay(p.skillCd,rank*.45);
          p.run.nextReturn=this.t+1.5;
        }
      }
      const hit=this._impact(z.hp > 0 ? 'hit' : 'kill',z,p,amount,shot);
      if(leg){
        if((!resistant&&z.type!=='tank')||z.legHit||shot.force>=1.45){
          if(shot.sweep){
            if(!(p.sweepUntil>this.t))p.sweeps=0;
            if(++p.sweeps<=2)p.sweepUntil=this.t+1.8;
          }
          hit.cripple=true;
          z.kneel=.72;
          z.legHit=false;
          z.flank=0;
          z.corner=null;
          Abilities?.disrupt(this,z,p.id);
        }else z.legHit=true;
      }
      if((shot?.buckshot||z.air&&z.hp<=0)&&!z.vessel&&z.type!=='boss')Encounters.launch(this,p,z,hit);
      // Recent damage, a fire-rate boost, cover or a live focus mark can earn
      // one assist per ally per kill, even when a head-on shot kills instantly.
      z.contributors ??= new Map();
      z.contributors.set(p.id, this.t);
      if (p.boost) z.contributors.set(p.booster, this.t);
      const shield = this._shield(p);
      if (shield) z.contributors.set(shield.by, this.t);
      if (z.hp > 0) return;
      if (marked) {
        for (const m of this.pings) if (m.target === z.id) z.contributors.set(m.by, this.t);
        this.pings = this.pings.filter(m => m.target !== z.id);
      }
      for (const q of this.players) {
        if (q.aimTarget === z.id) q.aimTarget = null;
        if (q !== p && z.contributors.get(q.id) >= this.t - 5) q.assists++;
      }
      this.zombies.splice(this.zombies.indexOf(z), 1);
      this.kills++;
      p.kills++;
      if(this.mode==='raid')Raid.kill(this,z,p);
      if(z.vessel)return;
      const dropRate = this.mode==='classic' ? (this.difficulty==='nightmare'?12:8) :
        Math.ceil((this.difficulty==='nightmare'?28:19)*Math.sqrt(this.crew)*(this.crew===1?2.15:1));
      if (this.kills % dropRate === 0) {
        if (this.drops.length >= 6) this.drops.shift();
        this.drops.push({ id: ++this.serial, x: coord(z.x), y: coord(z.y) });
      }
    }

    _target(origin, range, manual, spread = 0.12) {
      let best = Infinity, target = null;
      const cos = Math.cos(origin.a), sin = Math.sin(origin.a);
      for (const z of this.zombies) {
        if(!manual&&(z.lord||z.vessel)&&!Bosses.canHit(this,z,origin))continue;
        const dx = z.x - origin.x, dy = z.y - origin.y, d = Math.hypot(dx, dy);
        if (d > range * 1.2 || d > reach(origin, z, range)) continue;
        const zone=origin.control?shotZone(origin,z):'body';
        // Leg sweeps go to the next standing threat while the wounded fall.
        // A deliberate manual shot always allows a follow-up.
        if(!manual&&zone==='legs'&&z.kneel)continue;
        const accuracy=(zone==='head'?.56:zone==='legs'?.8:1)*(z.crawl?.77:1);
        if (manual && (dx * cos + dy * sin < 0 ||
            Math.abs(dx * sin - dy * cos) > Math.max(z.r, d * spread)*accuracy)) continue;
        // Auto-aim protects the immediate perimeter before engaging a marked enemy.
        const priority = manual ? 0 : d <= 110 ? 3 : this._marked(z) ? 2 : z.wind ? 1 : 0;
        const score = d - (priority-(!manual&&zone==='legs'&&z.crawl?4:0)) * (range * 1.2 + 1);
        if (score < best && Terrain.clear(origin, z)) { best = score; target = z; }
      }
      if(this.raidPeers&&origin.type!=='turret'){
        for(const rival of this.raidPeers())for(const q of rival.players){
          if(!active(q)||q.inv>0.7||rival._shield(q))continue;
          const dx=q.x-origin.x,dy=q.y-origin.y,d=Math.hypot(dx,dy);
          if(d>Math.min(710,reach(origin,q,range))||!Terrain.clear(origin,q))continue;
          if(manual&&(dx*cos+dy*sin<0||Math.abs(dx*sin-dy*cos)>Math.max(16,d*spread)))continue;
          // Protect against point-blank bites, but allow directional shots
          // to single out a hostile operator through an approaching pack.
          const score=d-(manual?0:range*1.2+1);
          if(score<best){best=score;target=q}
        }
      }
      return target;
    }

    // Retain the aim between shots so slow-firing weapons track a moving
    // target continuously. A deliberate directional shot still has priority.
    _lock(p) {
      const spec=weapon(p),u=p.control;
      const optics=p.run&&!p.mounted?1+.04*Career.rank(p,'falcon'):1;
      const manual = Math.hypot(u.ax, u.ay) > .01;
      if (manual) {
        p.a = Math.atan2(u.ay, u.ax);
        const spread = (spec===ROLES.guard||p.equipped&&p.special==='nova') ? .44 : u.assist ? .21 : .12;
        const target = this._target(p, spec.manual*optics, true, spread);
        if (target || !u.assist || !u.wideAim) return { target, manual: true, range: spec.manual*optics };
      }
      const range=spec.range*optics*(this.crisis?.type==='fog'&&!p.mounted ? .74 : 1);
      return { target: this._target(p, range, false), manual: false, range };
    }

    _shoot(p, lock = this._lock(p)) {
      const spec=weapon(p),field=!p.mounted&&p.equipped?p.special:null;
      const buckshot=spec===ROLES.guard||field==='nova', pierce=spec===MG||field==='rail'||spec===ROLES.engineer;
      const {target, manual, range} = lock;
      const requested=shotZone(p,target);
      // An automatic head lock needs a steady target at distance. Fire
      // immediately into the torso while settling, at the precision cadence.
      const zone=settling(p,lock)?'body':requested;
      const shot=(id,end)=>{
        const e=this._event('shot',p,p.id,id,end);
        e.weapon=spec.model||p.role;
        e.zone=zone;
        if(zone==='legs'&&!manual)e.sweep=true;
        if(buckshot)e.buckshot=true;
        if(spec.noise)e.noise=spec.noise;
        if(field)e.special=field;
        if(spec===MG)e.heavy=true;
        if(spec===PISTOL)e.pistol=true;
        if(id!=null&&end){
          e.endId=end.id;
          e.h=impactHeight(end,end.id===id?zone:'body');
        }
        e.force=e.pistol?.53:field==='frag'?1.82:field==='rail'?2.04:
          buckshot?1.68:e.heavy?1.34:field==='saw'?1.11:e.weapon==='engineer'?1.52:e.weapon==='medic'?.68:1;
        Abilities?.shot(this,p,end,e);
        return e;
      };
      if (!target && !manual) return;
      if(this.mode!=='classic')p.noise=Math.min(12,p.noise+Math.max(.09,spec.interval)*(field?2:1.35)*(spec.noise||1));
      const sustainedSweep=zone==='legs'&&!manual&&(target?.crawl||p.sweepUntil>this.t&&p.sweeps>=2);
      const interval=spec.interval*(requested==='head'?1.5:sustainedSweep?1.16:1) / (p.boost ? 1.5 : 1) / (this.upgrades.includes('rapid') ? 1.25 : 1);
      if(spec!==MG)p.cooldown+=interval;
      if(spec===MG){
        const gun=this.station;
        gun.shotCd+=interval;
        gun.belt--;
        gun.heat=Math.min(1,(gun.heat||0)+.034);
        gun.lastShot=this.t;
        if(gun.heat===1){
          gun.overheat=2.6;
          this._event('overheat',gun,p.id);
        }
      }
      else if(field){
        p.rounds--;
        if(p.raid)Raid.carried(p).rounds=p.rounds;
        if(!p.rounds){
          p.special=null;p.equipped=false;
          this._event('empty',p,p.id,field);
        }
      } else if (spec!==PISTOL && --p.ammo === 0){
        if(p.reserve||this.mode==='classic')p.reload=p.reloadMax;
        else this._event('sidearm',p,p.id);
      }
      if (!target) {
        const end = { x: p.x + Math.cos(p.a) * range, y: p.y + Math.sin(p.a) * range };
        shot(null,clip(p,end));
        return;
      }
      if (!buckshot || !manual) p.a = Math.atan2(target.y - p.y, target.x - p.x);
      if(target.squad){
        const rival=this._owner(target);
        if(!rival)return;
        const bullet=shot(target.id,target);
        // PVP damage is calibrated separately from the infected's low HP.
        // Keep the revive window, armor and shields, and independent scoring.
        const amount=Math.min(43,Math.round(4+spec.damage*3+spec.interval*25));
        const before=target.hp+target.plates;
        rival.hurt(target,amount,p.id);
        if(target.hp+target.plates<before){
          target.inv=Math.min(target.inv,.14);
          this._impact('hit',target,p,before-target.hp-target.plates,bullet);
          if(!target.hp){
            p.downs=(p.downs||0)+1;
            this._event('challenge',p).text='击倒敌队干员 · '+target.name;
          }
        }
        return;
      }
      let hits = [target];
      if (pierce || buckshot) {
        const cos = Math.cos(p.a), sin = Math.sin(p.a);
        const candidates = this.zombies.filter(z => {
          if (z === target || distance2(p, z) > sq(reach(p, z, range)) || !Terrain.clear(p, z)) return false;
          const dx = z.x - p.x, dy = z.y - p.y, forward = dx * cos + dy * sin;
          return forward > 0 && Math.abs(dx * sin - dy * cos) <= (pierce ? z.r + 3 : z.r + forward * 0.5);
        }).sort((a, b) => distance2(p, a) - distance2(p, b));
        hits.push(...candidates.slice(0, buckshot ? 3 : field==='rail'?4:2));
        if (pierce) hits.sort((a, b) => distance2(p, a) - distance2(p, b));
      }
      const bullet=shot(target.id,pierce?hits.at(-1):target);
      if(field==='frag'){
        this._event('blast',target,p.id,target.id).r=102;
        hits.push(...this.zombies.filter(z=>z!==target&&distance2(z,target)<=sq(102)&&Terrain.clear(z,target)));
      }
      for (const z of hits) {
        const damage = field==='frag'&&z!==target?4:buckshot && distance2(p, z) > sq(180) ? spec.damage-1 : spec.damage;
        this._damage(z, p, damage,bullet);
      }
    }

    _turrets(dt) {
      for (const f of this.fields) {
        if (f.type !== 'turret') continue;
        f.cooldown = f.cooldown > 0 ? f.cooldown - dt : 0;
        if (f.cooldown > 1e-8) continue;
        const target = this._target(f, f.r, false);
        if (!target) continue;
        const owner = this.players.find(p => p.id === f.by);
        f.cooldown += 0.29;
        f.a = Math.atan2(target.y - f.y, target.x - f.x);
        const bullet=this._event('shot', f, f.by, target.id, target);
        bullet.weapon='turret';bullet.h=impactHeight(target);bullet.force=.84;
        bullet.zone='body';bullet.endId=target.id;
        this._damage(target, owner, 1,bullet);
      }
    }

    _movePlayer(p, dt) {
      const u = p.control;
      if (Math.hypot(u.ax, u.ay) > 0.01) p.a = Math.atan2(u.ay, u.ax);
      else if (!u.fire && (u.mx || u.my)) p.a = Math.atan2(u.my, u.mx);
      if (u.dash !== null && !p.dashCd) {
        const loader=p.run&&Career.rank(p,'loader');
        if(loader&&p.ammo<p.mag&&p.reserve){
          const n=Math.min(Math.ceil(p.mag*(loader+1)/10),p.mag-p.ammo,p.reserve);
          p.ammo+=n;p.reserve-=n;
          if(p.ammo===p.mag||!p.reserve)p.reload=0;
        }
        p.dashAngle = u.dash;
        p.dashCd = p.dashMax;
        p.dashing = DASH_TIME;
        p.inv = Math.max(0.3, p.inv);
        const end = { x: p.x + Math.cos(p.dashAngle) * DASH_DISTANCE, y: p.y + Math.sin(p.dashAngle) * DASH_DISTANCE };
        this._event('dash', p, p.id, null, clip(p, end, RADIUS));
      }
      u.dash = null;
      const dashTime = Math.min(p.dashing, dt);
      if (dashTime) {
        const travel = DASH_DISTANCE * dashTime / DASH_TIME;
        p.x += Math.cos(p.dashAngle) * travel;
        p.y += Math.sin(p.dashAngle) * travel;
        p.dashing = decay(p.dashing, dt);
      }
      const downhill = Terrain.height(p.x, p.y) - Terrain.height(p.x + 32 * u.mx, p.y + 32 * u.my);
      const walk = (dt - dashTime) * SPEED * (this.upgrades.includes('boots') ? 1.15 : 1) *
        (1+.02*(p.run?.speed||0)) *
        (1 + clamp(downhill / 80, 0, .1));
      p.x += walk * u.mx;
      p.y += walk * u.my;
      Terrain.fit(p, RADIUS);
      p.noise=Math.max(0,p.noise-dt*((u.mx||u.my) ? .35 : .15));
      p.cooldown = p.cooldown > 0 ? p.cooldown - dt : 0;
      if (p.reload > 0 && (p.reload -= dt) < 1e-8) {
        if(this.mode==='classic')p.ammo=p.mag;
        else {
          const n=Math.min(p.mag-p.ammo,p.reserve);
          p.ammo+=n;p.reserve-=n;
        }
        p.reload = 0;
      }
      if ((u.reload||!p.ammo) && p.reserve && p.ammo < p.mag && !p.reload) p.reload = p.reloadMax;
      u.reload = false;
      if (p.hp < p.maxHp) {
        const index = this.drops.findIndex(d => distance2(d, p) <= sq(32));
        if (index >= 0) {
          this.drops.splice(index, 1);
          this.heal(p, this.upgrades.includes('triage') ? 55 : 35, p.id);
        }
      }
    }

    step(seconds) {
      if (!Number.isFinite(seconds) || seconds <= 0 || !this.players.some(p => p.connected)) return;
      // Substep slower frame rates without skipping hits or reload deadlines.
      while (seconds > 1e-9 && (this.phase === 'playing' || this.phase === 'break')) {
        const dt = Math.min(seconds, 0.025);
        const before=this.phase==='playing'&&Missions?.before(this);
        const reportSeq=this.reportSeq;
        const shared=this.port&&Match.shared(this);
        const rescue=this._tick(dt,shared);
        const finish=()=>{
          if(rescue)rescue();
          if(!before)return;
          Missions.after(this,before,dt);
          if(this.career)Career.after(this,before,dt,reportSeq);
          else if(this.mode==='raid'&&(this.phase==='won'||this.phase==='lost')){
            for(const p of this.players)Raid.settle(this,p);
          }
        };
        if(shared)Match.finish(this,finish);
        else finish();
        seconds -= dt;
      }
    }

    _tick(dt,shared) {
      this.t += dt;
      this.chainCd = decay(this.chainCd, dt);
      while (this.events.length && this.events[0].t < this.t - 0.4) this.events.shift();
      this.fields = this.fields.filter(f => (f.ttl = decay(f.ttl, dt)) > 0);
      this.pings = this.pings.filter(m => {
        if (m.kind === 'supply' && !this.drops.some(d => d.x === m.x && d.y === m.y)) return false;
        return (m.ttl = decay(m.ttl, dt)) > 0;
      });
      for (const p of this.players) {
        if(!shared)p.hitThisTick = false;
        if(this.crisis?.type!=='blackout')p.skillCd = decay(p.skillCd, dt);
        p.dashCd = decay(p.dashCd, dt);
        p.boost = decay(p.boost, dt);
        p.inv = decay(p.inv, dt);
        p.pingCd = decay(p.pingCd, dt);
        if (p.control.ping && !p.pingCd) this._ping(p, p.control.ping);
        p.control.ping = null;
        if (!active(p)) continue;
        this._movePlayer(p, dt);
        if(this.phase==='playing')this._interact(p,dt);
        for (const q of this.players) if (q.slot < p.slot && active(q)) separate(p, q);
      }
      for (const p of this.players) Terrain.fit(p, RADIUS);
      if (this.phase === 'break') {
        this.wait = decay(this.wait, dt);
        if (!this.wait) this._resolveVote();
        return;
      }

      // Resolve the entire squad's skills before anyone shoots or takes damage.
      for (const p of this.players) {
        if (active(p) && p.control.skill && !p.skillCd) this._cast(p);
        p.control.skill = false;
      }
      Abilities?.tick(this,dt);
      for(const p of this.players){
        const u=p.control,press=u.press;
        u.press=null;
        if(press&&!u.fire&&active(p))p.control={...u,...press,released:u};
      }
      if(this.station?.kind==='siege'&&!this.station.done){
        Operations.emplacement(this,dt,p=>
          (Math.hypot(p.control.ax,p.control.ay)>.01)||this._target(p,MG.range,false));
      }
      for (const p of this.players) {
        p.aimTarget = null;
        p.settling=false;
        if (!active(p)){p.focusId=null;p.focusTime=0;continue}
        const cooldown=p.mounted?this.station.shotCd:p.cooldown;
        const ready = p.control.fire && !p.search && cooldown <= 1e-8 && (p.mounted||p.equipped||!p.reload);
        if (!ready && !p.control.assist){
          p.focusId=null;p.focusTime=0;
          if(p.control.released)p.control=p.control.released;
          continue;
        }
        const lock = this._lock(p);
        p.aimTarget = lock.target?.id ?? null;
        const steady=lock.target&&!lock.manual&&p.control.zone==='head'&&!p.control.mx&&!p.control.my&&!p.dashing;
        p.focusTime=steady&&p.focusId===p.aimTarget?p.focusTime+dt:0;
        p.focusId=steady?p.aimTarget:null;
        p.settling=settling(p,lock);
        if (p.control.assist && lock.target) p.a = Math.atan2(lock.target.y - p.y, lock.target.x - p.x);
        if (ready) this._shoot(p, lock);
        if(p.control.released)p.control=p.control.released;
      }
      this._turrets(dt);
      if (this.players.some(active)) Encounters.tick(this, dt);
      // Convoy calls travel with the drone. A picked-up cell or completed
      // tower must not keep summoning the squad back to its old position.
      if (this.pings.length) this.pings = this.pings.filter(m => {
        if (m.kind !== 'radio') return true;
        const s = this.station;
        if (!s || s.done) return false;
        const site = s.label === m.site ? s : s.aux;
        if (!site || site.done || site.label !== m.site) return false;
        m.x = site.x;
        m.y = site.y;
        return true;
      });
      if (!this.players.some(active)) {
        this.phase = 'lost';
        return;
      }
      if(this.mode==='raid')Raid.tick(this,dt);
      const extracting = this.station?.kind === 'extract';
      const clear=this.port?extracting&&this.station.done:Encounters.complete(this);
      if(!clear&&(this.port?this.failure==='timeout'||this.station?.deadline<=0:Encounters.fail(this))){
        this.failure||='timeout';
        this._event('timeout',this.station||this.players[0]);
        this.phase='lost';
        return;
      }
      if(shared&&!clear)return ()=>this._rescue(dt,false);
      this._rescue(dt,clear);
      if (!clear) return;
      if (extracting || this.mode==='siege'&&this.wave===5) this.phase = 'won';
      else if (!this.camp && this.wave === Encounters.waves.length) Encounters.extract(this);
      else this._beginBreak();
    }

    _rescue(dt,clear) {
      const extracting=this.station?.kind==='extract';
      for (const p of this.players) {
        if (p.hp > 0||p.raid?.status==='dead') continue;
        if (clear) {
          if(!extracting||!p.raid)this._revive(p,null);
          continue;
        }
        if (!p.connected) continue;
        const helpers = this.players.filter(q => active(q) && !q.reconnecting && !q.hitThisTick && distance2(p, q) <= sq(REVIVE_RADIUS) && Terrain.clear(p,q));
        const medicRank = q => q.run ? Career.rank(q,'medic') : 0;
        const speed = helpers.reduce((n,q)=>n+1+.15*medicRank(q),0) *
          (this.upgrades.includes('triage') ? 2 : 1);
        p.revive = speed ? Math.min(1, p.revive + dt * speed / REVIVE_SECONDS) : 0;
        if (p.revive > 1 - 1e-8) {
          // A teammate who arrived first must not mask the best medic's armor.
          if(helpers.length>1)helpers.sort((a,b)=>medicRank(b)-medicRank(a));
          this._revive(p, helpers[0]);
          for (const helper of helpers.slice(1)) helper.revives++;
        }
      }
    }

    snapshot() {
      // Keep only display data. Never expose controls or server-only hit tracking.
      return {
        mode:this.mode,
        sortie:this.sortie||0,
        ...Raid?.snapshot(this),
        ...Career?.snapshot(this),
        reports:this.reports.map(r=>({...r})),
        ...(this.mode!=='classic'?Operations.snapshot(this):{}),
        ...Abilities?.snapshot(this),
        phase: this.phase, difficulty: this.difficulty, w: WIDTH, h: HEIGHT, t: round(this.t),
        wave: this.wave, waves: this.mode==='endless'?0:Encounters.waves.length, left: this.pending + this.zombies.length,
        wait: round(this.wait), confirming: this.confirming, kills: this.kills, chainCd: round(this.chainCd),
        failure:this.failure,
        ...(this.port?{rivals:Match.rivals(this),squad:this.squad}:{}),
        loot:this.loot.map(b=>({...(b.risk?{risk:b.risk,tier:b.tier,sealed:b.sealed,unpowered:Math.max(0,Math.ceil(b.powerUntil-this.t))}:{}),id:b.id,room:b.room,x:b.x,y:b.y,opened:b.opened,stock:b.stock,
          alarm:!b.opened&&b.alarm&&!(this.station?.vault&&this.station.room===b.room&&this.station.aux.progress),
          ...(b.opened&&b.weapon?{weapon:b.weapon,rounds:b.rounds}:{})})),
        choices: [...this.choices], upgrades: [...this.upgrades],
        ...Encounters.snapshot(this),
        fields: this.fields.map(f => ({
          id: f.id, type: f.type, by: f.by, x: coord(f.x), y: coord(f.y),
          a: round(f.a), ttl: round(f.ttl), r: f.r
        })),
        pings: this.pings.map(m => {
          const pos = m.kind === 'focus' && this.zombies.find(z => z.id === m.target) || m;
          return { ...m, x: coord(pos.x), y: coord(pos.y), ttl: round(m.ttl) };
        }),
        players: this.players.map(p => ({
          id: p.id, name: p.name, slot: p.slot, role: p.role, connected: p.connected,
          ...(p.reconnecting?{reconnecting:true}:{}),
          x: coord(p.x), y: coord(p.y), a: round(p.a),
          ...(this.port?{squad:p.squad,downs:p.downs||0}:{}),
          ...Abilities?.player(p),
          ...Career?.player(p),
          ...Raid?.player(p),
          ...(this.camp?{buildCd:round(Math.max(0,p.buildAt-this.t)),built:p.built,gathered:p.gathered,repairs:p.repairs}:{}),
          primaryAmmo:p.ammo,primaryMag:p.mag,reserve:p.reserve,capacity:p.capacity,
          mounted:p.mounted,sidearm:sidearm(p),
          zone:zoneOf(p.control.zone),
          ...(p.settling?{settling:true}:{}),
          hp:p.hp,maxHp:p.maxHp,ammo:p.mounted?this.station.belt:p.equipped?p.rounds:p.ammo,mag:p.equipped?(p.mounted?WEAPONS[p.special]:weapon(p)).mag:p.mag,
          reload:p.equipped||p.mounted?0:round(p.reload), reloadMax:p.reloadMax, weapon:p.equipped?p.special:p.role,
          special:p.special,rounds:p.rounds,plates:p.plates,kits:p.kits,search:round(p.search),searches:p.searches,shares:p.shares,
          revive: round(p.revive), inv: round(p.inv), kills: p.kills, assists: p.assists,
          revives: p.revives, healing: p.healing, vote: p.vote, shielded: !!this._shield(p),
          skillCd: round(p.skillCd), skillMax: p.skillMax, boost: round(p.boost),
          dashCd: round(p.dashCd), dashMax: p.dashMax, dashing: round(p.dashing), pingCd: round(p.pingCd),
          linkTarget: this._link(p)?.target.id ?? null,
          aimTarget: this.phase === 'playing' && active(p) ? p.aimTarget : null
        })),
        zombies: this.zombies.map(z => ({
          ...Abilities?.enemy(z),
          id: z.id, type: z.type, x: coord(z.x), y: coord(z.y), a: round(z.a),
          hp: z.hp, maxHp: z.maxHp, r: z.r, marked: this._marked(z),
          ...(z.legHit?{legHit:true}:{}),
          ...(z.kneel?{kneel:round(z.kneel)}:{}),
          ...(z.crawl?{crawl:true}:{}),
          ...(z.air?{air:round(z.air),airMax:z.airMax,pushDir:z.pushDir,lift:coord(z.lift)}:{}),
          ...(z.type === 'boss' ? { enraged: !!z.enraged } : {}),
          ...(z.lord?{lord:z.lord,weak:!!z.weak}:{}),
          ...(z.vessel?{vessel:z.vessel}:{})
        })),
        drops: this.drops.map(d => ({ ...d })),
        events: this.events.map(ev => ev.links ? { ...ev, links: ev.links.map(pos => ({ ...pos })) } : { ...ev })
      };
    }
  }

  Object.assign(Game, {
    MODES:Operations?.modes, ROLES, WEAPONS, nearby, partner, pulse, impactHeight, SEARCH_TIME, SEARCH_RADIUS, SHARE_RADIUS,
    UPGRADES:{...UPGRADES,...Fortress?.rewards}, WAVES: Encounters?.waves, REVIVE_RADIUS, REVIVE_SECONDS, INTERMISSION,
    DASH_CD, PING_CD, CHAIN_CD, RELOAD: ROLES.assault.reload
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = Game;
  else globalThis.Game = Game;
})();
