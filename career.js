// The host and the offline simulator use the same rules. Profiles belong to
// the player, not to the room, and must never travel in snapshots or saves.
;(function(){
  'use strict';
  const node=typeof module!=='undefined'&&module.exports;
  const T=node?require('./terrain.js'):globalThis.Terrain;
  const Raid=node?require('./raid.js'):globalThis.Raid;
  const bindings=new WeakMap();
  const items={
    falcon:{name:'鹰眼镜',icon:'hollow',unlock:1,desc:'手持武器的锁定与指向射程提升。',
      stats:['射程 +4%','射程 +8%','射程 +12%']},
    plating:{name:'防弹衬里',icon:'armor',unlock:1,desc:'提高生命上限，适合在前排保护同伴。',
      stats:['生命 +6','生命 +12','生命 +18']},
    loader:{name:'快拆弹袋',icon:'reload',unlock:2,desc:'冲刺时从备弹补充职业枪弹匣。',
      stats:['补充 20% 弹匣','补充 30% 弹匣','补充 40% 弹匣']},
    medic:{name:'救护背架',icon:'triage',unlock:4,desc:'加快救起速度，给救起的队员补甲。',
      stats:['救援 +15% · 护甲 +8','救援 +30% · 护甲 +16','救援 +45% · 护甲 +24']},
    coil:{name:'脉冲电容',icon:'charge',unlock:6,desc:'缩短职业技能的冷却时间。',
      stats:['冷却 −5%','冷却 −10%','冷却 −15%']},
    bore:{name:'穿甲机匣',icon:'rapid',unlock:9,desc:'击中已标记的重型、喷吐者或暴君时，返还技能冷却。每 1.5 秒触发一次。',
      stats:['返还 0.45 秒','返还 0.9 秒','返还 1.35 秒']}
  };
  const keys=Object.keys(items),prices=[36,92,210];
  const integer=(v,cap=1e9)=>Number.isSafeInteger(v)&&v>0?Math.min(v,cap):0;
  function fresh(){
    return {xp:0,credits:0,wins:0,chapters:0,chests:0,cleared:0,equipped:'falcon',
      gear:{falcon:1,plating:0,loader:0,medic:0,coil:0,bore:0},receipts:[],raid:Raid.fresh()};
  }
  function xpFor(n){
    const steps=Math.max(0,integer(n,30)-1);
    return 55*steps+5*steps*(steps-1);
  }
  function level(profile){
    let n=1;
    while(n<30&&profile.xp>=xpFor(n+1))n++;
    return n;
  }
  function normalize(raw){
    const p=fresh();
    if(!raw||typeof raw!=='object')return p;
    if(typeof raw.crewId==='string'&&/^[a-f0-9]{32}$/.test(raw.crewId))p.crewId=raw.crewId;
    p.raid=Raid.normalize(raw.raid);
    for(const k of ['xp','credits','wins','chapters','chests'])p[k]=integer(raw[k]);
    p.cleared=integer(raw.cleared,4);
    for(const k of keys){
      if(level(p)>=items[k].unlock)p.gear[k]=Math.max(p.gear[k],integer(raw.gear?.[k],3));
    }
    if(keys.includes(raw.equipped)&&p.gear[raw.equipped])p.equipped=raw.equipped;
    if(Array.isArray(raw.receipts)){
      // One high-water mark per expedition, independent of the night count.
      // Older saves remain replayable, so their receipts must not expire.
      p.receipts=raw.receipts.filter(r=>typeof r?.id==='string'&&r.id.length<=96&&integer(r.day))
        .map(r=>({id:r.id,day:r.day}));
    }
    return p;
  }
  const price=(p,k)=>keys.includes(k)?prices[p.gear[k]]||0:0;
  function upgrade(p,k){
    const cost=price(p,k);
    if(!cost||level(p)<items[k].unlock||p.credits<cost)return false;
    p.credits-=cost;p.gear[k]++;
    return true;
  }
  function equip(p,k){
    if(!keys.includes(k)||!p.gear[k]||level(p)<items[k].unlock)return false;
    p.equipped=k;
    return true;
  }

  function reset(g){
    delete g.career;
    delete g.chests;
    for(const p of g.players)delete p.run;
  }
  function deploy(g,p){
    const profile=bindings.get(p)?.profile;
    if(!profile||g.mode==='classic'||p.run)return;
    if(!g.career){
      // This is an accounting key, never a credential. An old endless save
      // predating careers has the same core across both checkpoint branches.
      const core=g.camp?.core;
      const id=core?'old-'+[core.by,core.x,core.y,core.id].join('-'):
        Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
      g.career={id,roll:Math.floor(Math.random()*8)};
      g.chests=[];
    }
    p.run={gear:profile.equipped,rank:profile.gear[profile.equipped],level:level(profile),
      xp:0,banked:0,cargo:0,lost:0,chests:0,bonus:'',
      goals:0,opened:0,pending:0,reload:0,speed:0,cell:0};
    if(g.mode==='raid')Raid.deploy(g,p,bindings.get(p));
    g._applyUpgrades(p);
  }
  function bind(g,id,profile,onCommit){
    const p=g.players.find(q=>q.id===id);
    if(!p||!profile||typeof profile!=='object')return false;
    if(g.players.some(q=>q!==p&&bindings.get(q)?.profile===profile))return false;
    Object.assign(profile,normalize(profile));
    bindings.set(p,{profile,onCommit});
    if(g.wave>0)deploy(g,p);
    return true;
  }
  function unbind(g,id){
    const p=g.players.find(q=>q.id===id);
    if(p)bindings.delete(p);
  }
  function player(p){
    if(!p.run)return;
    const {gear,rank,level,xp,banked,cargo,lost,chests,bonus}=p.run;
    return {run:{gear,rank,level,xp,banked,cargo,lost,chests,bonus}};
  }

  // A failed extraction loses the unprotected share from every chapter.
  // Previously secured earnings and permanent equipment are never debited.
  function settle(g){
    const finished=g.phase==='lost'||g.phase==='won',endless=g.mode==='endless',raid=g.mode==='raid';
    if(!g.career||(!finished&&g.phase!=='break')||g.career.settled===g.wave)return;
    g.career.settled=g.wave;
    const rate=g.difficulty==='nightmare'?1.25:1;
    for(const p of g.players){
      const r=p.run,link=bindings.get(p);
      const safe=raid&&finished&&Raid.settle(g,p,link?.profile);
      const lost=raid?(finished?!safe:p.raid?.status==='dead'):g.phase==='lost';
      const won=g.phase==='won'&&!lost&&!g.early&&(!g.port||g.wonBoss);
      const cleared=won&&g.mode==='survival'?integer(g.sortie,4):0;
      const cashOut=won||safe||(endless&&g.wave%5===0);
      if(!r)continue;
      if(lost){r.lost+=r.cargo;r.cargo=0}
      if(!link)continue;
      const {profile,onCommit}=link;
      // A dawn restore can replay combat but cannot mint the same night's
      // credits twice. Check this before paying for any carried cargo.
      if(endless){
        if(lost)continue;
        const receipt=profile.receipts.find(v=>v.id===g.career.id);
        if(receipt&&receipt.day>=g.wave){
          r.goals=r.pending=r.opened=r.cargo=0;
          continue;
        }
        if(receipt)receipt.day=g.wave;
        else profile.receipts.push({id:g.career.id,day:g.wave});
      }
      const crates=cashOut?r.cargo:lost?0:Math.ceil(r.pending/2);
      // Empty extractions cannot farm permanent rewards. Still commit an
      // empty ledger to restore carried equipment, including its ammo.
      const activity=g.port?Math.min(6,p.searches+Math.floor(p.kills/8)):0;
      const xp=Math.round(((g.port?0:r.goals*4)+r.opened*6+(lost?0:g.port?activity*7:38)+(won?45:0))*rate);
      const credits=lost?0:crates+Math.round(((g.port?activity*3:12)+(won?40:0)+15*cleared)*rate);
      const award={id:p.id,xp,credits,chapters:lost||g.port?0:1,wins:won?1:0,chests:r.opened,cleared};
      if(raid&&finished)award.raid=safe?'safe':'lost';
      if(!xp&&!credits&&!safe)continue;
      for(const k of ['xp','credits','chapters','wins','chests'])profile[k]+=award[k];
      profile.cleared=Math.max(profile.cleared,cleared);
      r.xp+=xp;r.banked+=credits;r.cargo-=crates;r.level=level(profile);
      r.goals=r.pending=r.opened=0;
      if(onCommit)onCommit(profile,award);
    }
    if(finished)g.chests=[];
  }
  const live=p=>p.hp>0&&p.connected;
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const inside=(p,b)=>live(p)&&distance(p,b)<=b.r&&T.clear(p,b);
  function nearby(s,p){
    if(s.phase!=='playing'||!p||!live(p))return null;
    let best=null;
    for(const b of s.chests||[])if(inside(p,b)&&(!best||distance(p,b)<distance(p,best)))best=b;
    return best;
  }
  function arm(g,p,id){
    const box=g.chests?.find(b=>b.id===id);
    if(!box||!inside(p,box))return;
    box.armed=true;
  }
  function count(g,b){
    b.crew=g.players.filter(p=>inside(p,b)).length;
    b.need=b.tier>1&&g.players.filter(live).length>1?2:1;
  }
  function drop(g,site,tier){
    const p=g.players.filter(live).sort((a,b)=>distance(a,site)-distance(b,site))[0];
    if(!p)return;
    const id=++g.serial;
    // Place at the operator's feet even when the completed target was on
    // the far side of a collapsed wall. Never put a chest inside a prop.
    let x=p.x,y=p.y;
    for(let j=0;j<12;j++){
      const a=(id+j)*Math.PI/6;
      const v={x:Math.round(p.x+60*Math.cos(a)),y:Math.round(p.y+60*Math.sin(a))};
      if(T.walkable(v.x,v.y,19)&&T.clear(p,v,12)&&!g.chests.some(q=>distance(q,v)<55)&&
        !g.camp?.buildings.some(q=>distance(q,v)<50)){
        x=v.x;y=v.y;break;
      }
    }
    const b={id,x,y,r:85,tier,progress:0,left:24,armed:false,
      name:['','港务箱','联合补给箱','特勤密箱'][tier],credits:[0,8,14,22][tier]};
    count(g,b);
    g.chests.push(b);
    if(g.chests.length>3)g.chests.shift();
    Object.assign(g._event('chestDrop',b),{name:b.name,tier,need:b.need});
  }
  function reward(g,b){
    // Opening a crate must not reroll the mission deck. A special case
    // always contains a new field upgrade while the squad can still use one.
    const upgrades=['reload','speed','cell'];
    const rolls=b.tier===3?upgrades:['reload','plates','speed','ammo','cell','plates','reload','kits'];
    const crew=g.players.filter(p=>p.connected&&p.run&&p.raid?.status!=='dead');
    if(g.mode==='raid')Raid.chest(g,b);
    const roll=rolls[(g.career.roll+b.tier)%rolls.length];
    g.career.roll=(g.career.roll+3)%rolls.length;
    const useful=k=>crew.some(p=>k==='ammo'?p.reserve<p.capacity:
      k==='kits'?p.kits<3:k==='plates'?p.plates<75:p.run[k]<3);
    const kind=[roll,...upgrades,'ammo','plates','kits'].find(useful)||'ammo';
    const text={reload:'轻量弹匣 · 换弹耗时 −3%',speed:'减震鞋垫 · 移速 +2%',cell:'备用电池 · 冷却 −2%',
      ammo:'职业枪补给 1 匣',plates:'护甲 +12',kits:'急救包 +1'};
    for(const p of crew){
      const r=p.run;
      r.cargo+=b.credits;r.pending+=b.credits;r.chests++;r.opened++;
      if(kind==='ammo')p.reserve=Math.min(p.capacity,p.reserve+p.mag);
      else if(kind==='plates')p.plates=Math.min(75,p.plates+12);
      else if(kind==='kits')p.kits=Math.min(3,p.kits+1);
      else{
        r[kind]=Math.min(3,r[kind]+1);
        r.bonus=[r.reload&&'换弹 −'+r.reload*3+'%',r.speed&&'移速 +'+r.speed*2+'%',
          r.cell&&'冷却 −'+r.cell*2+'%'].filter(Boolean).join(' · ');
        g._applyUpgrades(p);
      }
    }
    Object.assign(g._event('chest',b),{name:b.name,tier:b.tier,credits:b.credits,bonus:text[kind]});
  }
  function after(g,before,dt,seq){
    if(!g.career)return;
    if(g.phase==='lost'){settle(g);return}
    for(let i=g.chests.length-1;i>=0;i--){
      const b=g.chests[i];
      b.left-=dt;
      count(g,b);
      if(!b.crew)b.armed=false;
      if(b.armed&&b.crew>=b.need)b.progress+=dt*(1+.3*(b.crew-b.need))/1.35;
      else b.progress=Math.max(0,b.progress-dt);
      if(b.progress>=1-1e-8)reward(g,b);
      else if(b.left>0)continue;
      g.chests.splice(i,1);
    }
    const core=g.camp&&!before.core&&g.camp.core;
    if(core)drop(g,core,1);
    if(seq!==g.reportSeq){
      const reports=g.reports.filter(r=>r.id>seq&&r.ok);
      for(const p of g.players)if(p.run&&p.connected&&p.raid?.status!=='dead')p.run.goals+=reports.length;
      if(g.phase!=='won'&&reports.some(r=>!r.side)){
        const s=before.s;
        const tier=g.phase==='break'||['siege','hunt'].includes(s.kind)?3:
          ['rescue','relay','escort','camp'].includes(s.kind)?2:1;
        drop(g,g.camp?.core||s,tier);
      }
    }
    if(g.phase==='break'||g.phase==='won')settle(g);
  }
  function snapshot(g){
    if(!g.chests)return;
    return {chests:g.chests.map(b=>({...b,left:Math.ceil(b.left),progress:Math.round(b.progress*100)/100}))};
  }
  const rank=(p,k)=>p.run?.gear===k?p.run.rank:0;
  const api={items,fresh,normalize,level,xpFor,price,upgrade,equip,bind,unbind,nearby,
    reset,deploy,rank,arm,settle,after,snapshot,player};
  if(node)module.exports=api;else globalThis.Career=api;
})();
