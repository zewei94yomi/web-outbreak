// Shared build rules. Only the simulation spends material and changes terrain.
// Positions are integer grid centres so two clients cannot stack defences.
;(function(){
  'use strict';
  const common=typeof module!=='undefined'&&module.exports;
  const T=common?require('./terrain.js'):globalThis.Terrain;
  const CELL=64, REACH=256, RADIUS=384, MAX=48;
  const specs={
    core:{name:'据点核心',cost:[0,6,10],hp:[420,600,820],range:[0,0,0]},
    wall:{name:'围墙',cost:[1,2,3],hp:[115,218,360],range:[0,0,0]},
    tower:{name:'机枪塔',cost:[5,5,7],hp:[78,122,178],range:[250,303,348],ammo:[45,55,68]},
    trap:{name:'地刺陷阱',cost:[2,2,4],hp:[54,82,124],range:[69,82,97]}
  };
  specs.core.branches={
    specA:{name:'脉冲电盾',cost:10,desc:'每 15 秒保护周围 170 内工事 4 秒'},
    specB:{name:'维修蜂群',cost:10,desc:'每 8 秒为周围 240 内未受腐蚀的工事修复 12 耐久'}
  };
  specs.wall.branches={
    specA:{name:'倒刺装甲',cost:3,desc:'受到近身撕咬时反击 4 点伤害'},
    specB:{name:'隔爆墙',cost:3,desc:'自身与周围 98 内工事受爆炸伤害降低 60%'}
  };
  specs.tower.branches={
    specA:{name:'磁轨重狙',cost:7,desc:'射程 470，优先打击重型，每 0.5 秒造成 8 点伤害，装弹 3 建材'},
    specB:{name:'弹射弹链',cost:7,desc:'命中后弹向 125 内另一目标，造成 2 点伤害，装弹 3 建材'}
  };
  specs.trap.branches={
    specA:{name:'霜冻地刺',cost:4,desc:'作用范围扩大到 135，眩晕延长至 1.8 秒'},
    specB:{name:'液压重锤',cost:4,desc:'每次造成 8 点伤害，对暴君同样有效'}
  };
  // Permanent, shared research persists through demolition and death. Keep
  // the tree declarative so the client can explain prerequisites and costs.
  const tech={
    salvage:{name:'分类回收',desc:'首次搜刮每批仓库物资额外获得 1 建材',cost:2,requires:[]},
    foundry:{name:'再生车间',desc:'每个黎明自动产出 2 建材',cost:4,requires:['salvage']},
    refinery:{name:'战场熔炉',desc:'夜间每击杀 120 只感染者回收 1 建材，每夜至多 3 次',cost:6,requires:['foundry']},
    tools:{name:'复合补片',desc:'手动维修量提升 50%，同时清除腐蚀',cost:2,requires:[]},
    plating:{name:'夹层装甲',desc:'所有工事承受的爆炸伤害降低 25%',cost:4,requires:['tools']},
    shelter:{name:'避难所',desc:'黎明时全员恢复 30 生命，补充 15 护甲',cost:6,requires:['plating']},
    belt:{name:'加长弹带',desc:'所有机枪塔弹药容量增加 30%',cost:2,requires:[]},
    relay:{name:'抗扰中继',desc:'机枪塔被干扰的时间缩短 70%',cost:4,requires:['belt']},
    armory:{name:'军需流水线',desc:'黎明每座机枪塔补 1/3 弹链，全员补 1 个弹匣',cost:6,requires:['relay']}
  };
  const storage=[36,52,72];
  const researchComplete=c=>c.tech?.length===Object.keys(tech).length;
  function credit(c,n){
    const added=c.endless?Math.min(n,Math.max(0,c.capacity-c.materials)):n;
    c.materials+=added;
    return added;
  }
  const known=(c,key)=>c.tech?.includes(key);
  const rewards={
    grid:{name:'抢修车组',desc:'天亮获得 6 建材，核心修复 15%'},
    arsenal:{name:'军械补给',desc:'天亮全队补 2 匣，机枪塔装满'},
    rescue:{name:'野战医院',desc:'天亮全员恢复 45 生命，补 30 护甲'}
  };
  const live=p=>p.connected&&p.hp>0;
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const snap=(s,x,y)=>({x:Math.round(x/CELL)*CELL,y:Math.round(y/CELL)*CELL});
  const allowed=new Set([...Object.keys(specs),'upgrade','repair','scrap','reload','specA','specB','service','supply','decline',
    ...Object.keys(tech).map(id=>'research:'+id)]);
  const valid=cmd=>!!(cmd&&allowed.has(cmd.op)&&Number.isFinite(cmd.x)&&Number.isFinite(cmd.y));
  const stock=(b)=>specs[b.type].cost.slice(0,b.level).reduce((a,v)=>a+v,0)+(specs[b.type].branches[b.spec]?.cost||0);

  // A dispatch is a single paid visit, not a passive buff. Preview and
  // simulation use the same priority and reconsider stock on receipt.
  function workload(c){
    const weak=b=>b.hp/b.maxHp-(b.type==='core' ? .18:0)-(b.acid ? .12:0);
    const damaged=c.buildings.filter(b=>b.hp<b.maxHp||(b.acid&&known(c,'tools')))
      .sort((a,b)=>weak(a)-weak(b)||a.id-b.id);
    const empty=c.buildings.filter(b=>b.type==='tower'&&b.ammo<=b.capacity/2)
      .sort((a,b)=>a.ammo/a.capacity-b.ammo/b.capacity||a.id-b.id);
    return {damaged,empty,worst:damaged[0]||empty[0]};
  }
  function check(s,p,cmd){
    const camp=s.camp,op=cmd?.op;
    const {x,y}=snap(s,cmd?.x,cmd?.y);
    const b=camp?.buildings.find(v=>v.x===x&&v.y===y);
    const out={ok:false,x,y,cost:0,reason:'',building:b||null};
    const fail=reason=>({...out,reason});
    if(!valid(cmd)||!camp||s.phase!=='playing'||!p||!live(p))return fail('当前无法施工');
    const core=camp.core;
    const plan=Object.hasOwn(specs,op);
    if(op==='core'&&core)return fail('小队已建立据点');
    if(!core&&op!=='core')return fail('先选择空地放置核心');
    if(op==='decline'){
      if(!camp.job||camp.job.status!=='open'||camp.phase==='night')return fail('委托已结束');
      out.ok=true;return out;
    }
    if(op==='service'||op==='supply'){
      if(!camp.endless)return fail('仅无尽围城开放调度');
      const work=workload(camp),repair=op==='service';
      const targets=repair?work.damaged:work.empty;
      out.visits=[];
      for(const v of targets){
        const price=v.spec?(repair?2:3):1;
        if(out.cost+price>camp.materials)continue;
        out.cost+=price;out.visits.push(v);
        if(out.visits.length===3)break;
      }
      if(!targets.length)return fail(repair?'无需维修':'塔弹超过半仓');
      if(!out.visits.length)return fail('建材不足');
      if(dist(core,p)>REACH||!T.clear(p,core))return fail('靠近核心调度');
      if((camp.serviceLeft??(camp.serviceAt-s.t))>0)return fail('调度中');
      out.ok=true;return out;
    }
    if(op.startsWith('research:')){
      if(!camp.endless)return fail('仅无尽围城开放研究');
      const id=op.slice(9),node=tech[id];
      out.cost=node.cost;
      if(known(camp,id))return fail('已完成研究');
      const missing=node.requires.find(k=>!known(camp,k));
      if(missing)return fail('需先研究'+tech[missing].name);
      if(camp.data<node.cost)return fail('研究点不足');
      out.ok=true;
      return out;
    }
    if(plan&&b)return fail('这里已有工事');
    if(!plan&&!b)return fail('请点选已有工事');
    if(plan){
      out.cost=specs[op].cost[0];
      if(op==='core'&&Math.min(x,y,T.W-x,T.H-y)<190)return fail('核心离地图边缘太近');
      if(core&&dist(core,out)>RADIUS)return fail('超出据点范围');
      if(!T.walkable(x,y,op==='core'?65:31)||T.roomAt(x,y))return fail('需要室外空地');
      if(camp.buildings.length>=MAX)return fail('据点最多容纳 48 座工事');
      if(s.zombies.some(z=>Math.abs(z.x-x)<30+z.r&&Math.abs(z.y-y)<30+z.r))return fail('清掉占位的感染者');
    }else if(op==='upgrade'){
      if(b.type==='core'&&!camp.endless)return fail('核心只能修复');
      if(b.level>=3)return fail('已升至最高级');
      out.cost=specs[b.type].cost[b.level];
    }else if(op==='specA'||op==='specB'){
      if(!camp.endless)return fail('仅无尽围城开放专精');
      if(b.level!==3)return fail('升至 3 级后可选专精');
      if(b.spec)return fail('这座工事已专精');
      out.cost=specs[b.type].branches[op].cost;
    }else if(op==='repair'){
      out.cost=b.spec?2:1;
      if(b.hp>=b.maxHp&&!(b.acid&&known(camp,'tools')))return fail('耐久已满');
    }else if(op==='reload'){
      out.cost=b.spec?3:1;
      if(b.type!=='tower')return fail('只能为机枪塔装弹');
      if(b.ammo>=b.capacity)return fail('弹链已满');
    }else if(op==='scrap'){
      if(b.type==='core')return fail('核心无法拆除');
      if(camp.phase==='night')return fail('夜间无法拆除');
      if(b.by!==p.id&&s.players.some(q=>q.id===b.by&&q.connected))return fail('只能拆除自己的工事');
      out.cost=-Math.floor(stock(b)/2);
      if(camp.endless)out.cost=Math.max(out.cost,Math.min(0,camp.materials-camp.capacity));
    }
    if(dist(p,out)>REACH)return fail('走近一些再施工');
    if(!T.clear(p,out))return fail('不能隔着建筑施工');
    if(out.cost>camp.materials)return fail('建材不足 · 搜仓或拾取废料');
    out.ok=true;return out;
  }
  function refit(b,c){
    const spec=specs[b.type];
    b.hp=b.maxHp=spec.hp[b.level-1];
    if(spec.ammo)b.ammo=b.capacity=Math.ceil(spec.ammo[b.level-1]*(known(c,'belt')?1.3:1));
  }
  function repair(c,b,p){
    const hp=Math.ceil(b.maxHp*(b.type==='core' ? .2 : .4)*(known(c,'tools')?1.5:1));
    if(known(c,'tools'))b.acid=0;
    b.hp=Math.min(b.maxHp,b.hp+hp);c.repairs++;p.repairs++;
  }
  function build(g,p,cmd){
    const c=g.camp;
    if(!c||!valid(cmd)||g.t<(p.buildAt||0))return;
    const checkResult=check(g,p,cmd);
    const {cost,x,y}=checkResult;
    let b=checkResult.building;
    if(!checkResult.ok){
      p.buildAt=g.t+.1;
      g._event('buildError',p,p.id).reason=checkResult.reason;
      return;
    }
    p.buildAt=g.t+.22;
    const op=cmd.op;
    if(op.startsWith('research:')){
      const id=op.slice(9);
      c.data-=cost;
      c.tech.push(id);
      if(researchComplete(c)){
        credit(c,c.data);
        c.data=0;
      }
      if(id==='belt')for(const tower of c.buildings)if(tower.type==='tower'){
        const capacity=Math.ceil(tower.capacity*1.3);
        tower.ammo+=capacity-tower.capacity;
        tower.capacity=capacity;
      }
      g._event('research',c.core,p.id).kind=id;
      return;
    }
    if(op==='decline'){c.job.status='declined';return}
    c.materials-=cost;
    if(checkResult.visits){
      for(const site of checkResult.visits){
        if(op==='service')repair(c,site,p);
        else site.ammo=site.capacity;
      }
      c.serviceAt=g.t+10;
      Object.assign(g._event('service',c.core,p.id),{count:checkResult.visits.length,cost,action:op});
      return;
    }
    if(!b){
      b={id:++g.serial,type:op,level:1,by:p.id,x,y,a:0};
      if(c.endless)b.spec=null;
      refit(b,c);
      c.buildings.push(b);c.built++;p.built++;
      if(op==='core'){
        c.core=b;
        c.fronts=approaches(g);
        Object.assign(g.station,{x,y,label:'据点核心'});
      }
    }else if(op==='upgrade'){
      b.level++;refit(b,c);
      if(b.type==='core')c.capacity=storage[b.level-1];
    }else if(op==='specA'||op==='specB'){
      b.spec=op;
    }else if(op==='reload'){
      b.ammo=b.capacity;
    }else if(op==='repair'){
      repair(c,b,p);
    }else{
      c.buildings.splice(c.buildings.indexOf(b),1);
    }
    const e=g._event('construct',b,p.id,b.id);
    e.action=op;e.kind=b.type;e.level=b.level;e.cost=cost;
  }

  // Night forecasts are actual entry corridors. Sites near the sea or a
  // warehouse get different directions. All origins fit a charging boss.
  const directions=['东','东南','南','西南','西','西北','北','东北'];
  function approaches(g){
    const c=g.camp,home=c.core;
    const candidates=[];
    for(let i=0;i<8;i++){
      const a=Math.PI*i/4;
      for(const d of [570,630,505,700,480]){
        const x=Math.round(home.x+Math.cos(a)*d),y=Math.round(home.y+Math.sin(a)*d);
        if(!T.walkable(x,y,43)||T.roomAt(x,y))continue;
        const label=directions[i];
        const score=g.random()+(T.clear(home,{x,y},14) ? 0.6:0)
          -(c.fronts.some(v=>v.label===label) ? 0.45:0);
        candidates.push({x,y,label,score});
        break;
      }
    }
    if(candidates.length<3){
      for(const v of T.zones){
        const d=dist(v,home);
        if(d<450||d>1920||!T.walkable(v.x,v.y,42))continue;
        const a=Math.round(Math.atan2(v.y-home.y,v.x-home.x)*4/Math.PI);
        const label=directions[(a+8)%8];
        if(!candidates.some(f=>f.label===label))candidates.push({x:v.x,y:v.y,label,score:-d});
      }
    }
    candidates.sort((a,b)=>b.score-a.score);
    const count=g.wave===1?1:g.wave<4?2:g.wave<10?3:4;
    return candidates.slice(0,count).map(({x,y,label})=>({x,y,label}));
  }

  function grant(g,p,n,where){
    n=credit(g.camp,n);
    if(!n)return;
    g.camp.gathered+=n;p.gathered+=n;
    g._event('gather',where,p.id).amount=n;
  }
  function salvage(g,p,box){
    const c=g.camp;
    if(!c)return;
    let supply=(box.alarm?3:1)+(box.stock==='scrap'?2:0)+(known(c,'salvage')?1:0);
    if(c.endless&&box.alarm&&c.samples<2){
      c.samples++;
      // Count converted samples in both the operator and squad salvage totals.
      if(researchComplete(c))supply++;
      else c.data=Math.min(40,c.data+1);
    }
    grant(g,p,supply,box);
  }
  function scatter(g){
    const c=g.camp;
    c.caches=[];
    // Nearby wreckage covers minor repairs. Valuable salvage is further out.
    const origin=c.core||T.zones[0];
    const stockCount=Math.max(8,17-(c.evolution||0)-reinforcements(g));
    // Larger crews exhaust the inner blocks after the first expedition.
    // Leave the high-value hauls beyond the perimeter for a roaming pair.
    const depleted=1050+Math.min(3,g.wave-1)*(g.crew-1)*52;
    function place(x,y){
      const site={x,y};
      if(!T.walkable(x,y,45)||T.roomAt(x,y)||dist(site,origin)<450||
        c.caches.some(v=>dist(v,site)<260))return;
      const soloBonus=g.crew===1&&c.caches.length%3===1?1:0;
      c.caches.push({x,y,id:++g.serial,amount:(dist(site,origin)<depleted?1:2)+soloBonus});
    }
    for(let i=0;i<280&&c.caches.length<stockCount;i++){
      const near=c.caches.length<5&&i<95;
      const a=g.random()*Math.PI*2,d=470+g.random()*560;
      const x=Math.floor(near?origin.x+Math.cos(a)*d:120+g.random()*(T.W-240));
      const y=Math.floor(near?origin.y+Math.sin(a)*d:120+g.random()*(T.H-240));
      place(x,y);
    }
    // Repeated random draws must not leave the whole island without supplies.
    if(c.endless)for(let i=0;i<96&&c.caches.length<stockCount;i++){
      const slot=(i*31+g.wave)%96;
      place(200+slot%12*320,160+Math.floor(slot/12)*315);
    }
    let restocks=c.endless?Math.max(3,12-c.evolution-Math.floor(g.wave/5)):12;
    // Rotate the first delivery so distant depots do not permanently miss
    // out. Never replace a weapon left behind by a player.
    if(g.wave>1)for(let i=0;i<g.loot.length&&restocks>0;i++){
      const b=g.loot[(i+(c.endless?g.wave:0))%g.loot.length];
      if(!b.opened||b.weapon&&!c.endless)continue;
      restocks--;
      if(!b.weapon){
        const weapons=Object.keys(g.constructor.WEAPONS);
        const weapon=weapons[Math.floor(g.random()*weapons.length)%weapons.length];
        b.weapon=weapon;b.rounds=g.constructor.WEAPONS[weapon].mag;
      }
      b.opened=false;b.alarm=g.random()<.4;
      b.stock=['ammo','scrap','med'][Math.floor(g.random()*3)%3];
      g.alarmed.delete(b.room);
    }
  }

  function damage(g,b,amount,by){
    if(!b||b.hp<=0||g._shield(b))return;
    const core=g.camp.core;
    if(core?.shield>0&&dist(core,b)<=170)return;
    if(g.camp.endless&&g.camp.phase==='night'&&amount>0)g.camp.hitLastNight=true;
    b.hp=Math.max(0,b.hp-amount);
    if(!b.hp){
      const c=g.camp;
      c.broken++;
      g._event('demolish',b,by,b.id).kind=b.type;
      if(b===c.core)g.failure='breach';
      else c.buildings.splice(c.buildings.indexOf(b),1);
    }else if(g.t>=(b.warnAt||0)){
      g._event('damageBase',b,by,b.id).kind=b.type;
      b.warnAt=g.t+.45;
    }
  }
  function blast(g,h){
    if(g.camp?.phase!=='night')return;
    const shields=g.camp.buildings.filter(b=>b.type==='wall'&&b.spec==='specB');
    for(const b of [...g.camp.buildings]){
      if(dist(h,b)>h.r+16||!T.clear(h,b))continue;
      const factor=(known(g.camp,'plating') ? .75 : 1)*(shields.some(v=>dist(v,b)<=98) ? .4 : 1);
      damage(g,b,Math.ceil((h.structure||h.damage)*factor),h.by);
    }
  }
  const barriers=b=>b.type!=='trap';
  const blockRadius=(z,b)=>z.r+(b.type==='wall'?32:26);
  // Sweep the same expanded squares as collide(). A terminal blast has no
  // moving actor left to resolve overlap on subsequent simulation ticks.
  function trace(camp,z,dx,dy){
    let stop=1;
    for(const b of camp.buildings){
      if(!barriers(b))continue;
      const x=z.x-b.x,y=z.y-b.y,r=blockRadius(z,b);
      if((x>=r&&x+dx>=r)||(x<=-r&&x+dx<=-r)||
         (y>=r&&y+dy>=r)||(y<=-r&&y+dy<=-r))continue;
      const enterX=dx?(-Math.sign(dx)*r-x)/dx:-Infinity;
      const enterY=dy?(-Math.sign(dy)*r-y)/dy:-Infinity;
      const leaveX=dx?(Math.sign(dx)*r-x)/dx:Infinity;
      const leaveY=dy?(Math.sign(dy)*r-y)/dy:Infinity;
      const enter=Math.max(0,enterX,enterY);
      if(enter<Math.min(stop,leaveX,leaveY))stop=enter;
    }
    return stop;
  }
  // Attack the core by default. Regular pursuers peel off to attack a nearby
  // defender, while sappers and heavy units keep pushing through the line.
  function target(g,z,p,d2){
    const c=g.camp;
    if(!c?.core||!z.raider)return p;
    if(z.type==='spitter'&&d2<=490*490&&T.clear(z,p))return p;
    if(z.type!=='tank'&&z.type!=='boss'&&z.variant!=='fuse'&&d2<100*100&&T.clear(z,p))return p;
    return c.core;
  }
  // Resolve after ordinary movement, knockback, lunges AND crowd separation.
  // No gaps between adjacent cells. A wall in the path is attacked instead of
  // letting the mob redirect magically to the owner on the other side.
  function collide(g,z){
    if(!g.camp.core||dist(g.camp.core,z)>485)return;
    let blocker=null;
    for(const b of g.camp.buildings){
      const dx=z.x-b.x,dy=z.y-b.y,n=blockRadius(z,b);
      if(!barriers(b)||Math.abs(dx)>n+1||Math.abs(dy)>n+1)continue;
      if(Math.abs(dx)<=n&&Math.abs(dy)<=n){
        if(Math.abs(dx)>Math.abs(dy))z.x=b.x+(dx<0?-n:n);
        else z.y=b.y+(dy<0?-n:n);
      }
      if(!blocker||b.type==='wall')blocker=b;
    }
    if(!blocker||z.air||z.kneel||z.stunUntil>g.t||z.wind||z.push||g.t<(z.biteAt||0))return;
    const boss=z.type==='boss',tank=z.type==='tank';
    z.a=Math.atan2(blocker.y-z.y,blocker.x-z.x);
    // Stragglers can break through by day, but are less destructive
    // than the organized wave. Collision is independent of the clock.
    const bite=boss?49:tank?25:z.type==='fast'?8:12;
    const amount=g.camp.phase==='night'?bite:Math.ceil(bite*.5);
    damage(g,blocker,z.crawl?Math.ceil(amount*.52):amount,z.id);
    if(blocker.type==='wall'&&blocker.spec==='specA'){
      const owner=g.players.find(p=>p.id===blocker.by&&live(p))||g.players.find(live);
      if(owner)g._damage(z,owner,4);
    }
    z.biteAt=g.t+(z.pinned?1.42:z.furious ? 0.49:boss ? 0.81:.95);
  }
  function range(b){
    if(b.type==='tower'&&b.spec==='specA')return 470;
    if(b.type==='trap'&&b.spec==='specA')return 135;
    if(b.type==='wall'&&b.spec==='specB')return 98;
    if(b.type==='core'&&b.spec)return b.spec==='specA'?170:240;
    return specs[b.type].range[b.level-1];
  }
  function maintain(g,dt){
    const c=g.camp,core=c.core;
    if(core.spec&&g.t>=(core.pulseAt||0)){
      const shield=core.spec==='specA',r=range(core);
      core.pulseAt=g.t+(shield?15:8);
      if(shield)core.shield=4;
      else for(const b of c.buildings)if(!b.acid&&dist(b,core)<=r)b.hp=Math.min(b.maxHp,b.hp+12);
      g._event(shield?'barrier':'mend',core,core.by).r=r;
    }
    for(const b of [...c.buildings]){
      if(b.shield)b.shield=Math.max(0,b.shield-dt);
      if(b.jam)b.jam=Math.max(0,b.jam-dt);
      if(b.acid){
        b.acid=Math.max(0,b.acid-dt);
        if(g.t>=(b.acidAt||0)){b.acidAt=g.t+1;damage(g,b,8,b.corroder)}
      }
    }
  }
  function fire(g,team){
    for(const b of [...g.camp.buildings]){
      if((b.type!=='tower'&&b.type!=='trap')||b.jam||g.t<(b.ready||0))continue;
      const i=b.level-1,r=range(b);
      const owner=team.find(p=>p.id===b.by)||team[0];
      const standing=z=>dist(z,b)<=r&&T.clear(z,b);
      if(b.type==='tower'){
        if(!b.ammo)continue;
        const sniper=b.spec==='specA';
        let target=null,best=Infinity;
        for(const z of g.zombies){
          const d=dist(z,b);
          if(d>r)continue;
          const score=d-(g._marked(z)?180:0)-(z.wind?100:0)
            -(sniper&&(z.type==='boss'||z.type==='tank')?480:0);
          if(score<best&&T.clear(z,b)){target=z;best=score}
        }
        if(!target){b.ready=g.t+.09;continue}
        b.a=Math.atan2(target.y-b.y,target.x-b.x);
        b.ammo--;
        b.ready=g.t+(sniper ? .5 : [.36,.32,.25][i]);
        const shot=g._event('towerShot',b,owner.id,target.id,target);
        shot.kind=b.type;shot.spec=b.spec;shot.force=sniper?1.92:.93;
        g._damage(target,owner,sniper?8:[1,2,2][i],shot);
        if(b.spec==='specB'){
          const next=g.zombies.find(z=>z!==target&&dist(z,target)<=125&&T.clear(z,target));
          if(next){
            const arc=g._event('towerShot',target,owner.id,next.id,next);
            arc.kind=b.type;arc.spec=b.spec;
            g._damage(next,owner,2,arc);
          }
        }
      }else{
        const pack=g.zombies.filter(standing);
        if(!pack.length){b.ready=g.t+.07;continue}
        b.ready=g.t+[1.85,1.53,1.18][i];
        const e=g._event('trap',b,owner.id,b.id);
        e.r=r;e.kind=b.type;e.spec=b.spec;
        for(const z of pack){
          if(z.type!=='boss')z.stunUntil=g.t+(b.spec==='specA'?1.8:.65+i*.18);
          g._damage(z,owner,b.spec==='specB'?8:2+i);
        }
        damage(g,b,7,pack[0].id);
      }
    }
  }
  const evolutionNights=[2,4,6,10,15];
  // Keep a bounded, repeating five-night pressure curve. Boss nights peak
  // before two quieter nights, while accumulated mutations remain active.
  const pressure=g=>g.wave<=5?g.wave:[3,4,4,5,5][(g.wave-1)%5];
  // Heavier second ranks every fifth dawn, capped at night 30. Avoid
  // multiplying all enemy health, which would render light weapons useless.
  const reinforcements=g=>Math.min(5,Math.max(0,Math.floor(g.wave/5)-1));
  function nightLength(g){return 40+5*pressure(g)+(g.camp.evolution||0)}
  function begin(g){
    if(g.wave===1)g.camp={
      buildings:[],core:null,materials:6+2*g.crew,fronts:[],built:0,broken:0,
      repairs:0,gathered:0,nightKills:0,
      ...(g.mode==='endless'?{endless:true,capacity:storage[0],tech:[],data:2,evolution:0}: {})
    };
    const c=g.camp;
    // Restore the one alias that a round-trip through JSON cannot retain.
    c.core=c.buildings.find(b=>b.type==='core')||null;
    c.overtime=false;
    c.bossNight=g.wave%5===0;
    if(c.endless){
      c.capacity=storage[(c.core?.level||1)-1];
      c.evolution=evolutionNights.filter(n=>n<=g.wave).length;
      c.samples=0;c.recovered=0;
      for(const b of c.buildings){
        b.shield=b.jam=b.acid=0;
        delete b.pulseAt;
      }
    }
    c.phase='day';c.left=c.duration=g.wave===1?70:55;
    c.nightKills=0;
    if(c.core){
      c.fronts=approaches(g);
      if(known(c,'foundry'))credit(c,2);
      if(g.route==='grid'){
        credit(c,6);
        c.core.hp=Math.min(c.core.maxHp,c.core.hp+Math.round(c.core.maxHp*.15));
      }
      if(g.route==='arsenal'||known(c,'armory')){
        for(const b of c.buildings)if(b.type==='tower'){
          b.ammo=g.route==='arsenal'?b.capacity:Math.min(b.capacity,b.ammo+Math.ceil(b.capacity/3));
        }
        const mags=(g.route==='arsenal'?2:0)+(known(c,'armory')?1:0);
        for(const p of g.players)p.reserve=Math.min(p.capacity,p.reserve+p.mag*mags);
      }
      if(g.route==='rescue'||known(c,'shelter')){
        for(const p of g.players)if(live(p)){
          g.heal(p,(g.route==='rescue'?45:0)+(known(c,'shelter')?30:0));
          p.plates=Math.min(75,p.plates+(g.route==='rescue'?30:0)+(known(c,'shelter')?15:0));
        }
      }
    }
    scatter(g);
    g.spawnDelay=4;g.zombies=[];g.gadgets=[];g.pending=g.budget=0;
    g.plan=[{kind:'day'},{kind:'night'}];g.stepIndex=0;
    g.routes={};g.crisis=null;g.incidentIn=17+g.random()*12;
    const home=c.core||T.zones[0];
    g.station={kind:'camp',label:c.core?'据点核心':'自由选址',serial:++g.serial,
      tip:c.core?'外出搜刮，修筑防线':'在室外空地放置核心',r:110,
      x:home.x,y:home.y,split:false,done:false,aux:null,carrier:null,crew:0,
      deadline:c.left,limit:c.duration,nodeProgress:0,progress:0};
    g._event('day',g.station);
    if(c.endless&&evolutionNights.includes(g.wave))g._event('evolve',g.station).level=c.evolution;
  }
  function sunset(g){
    const c=g.camp;
    if(!c.core){g.failure='noBase';return}
    c.hitLastNight=false;c.brokenAtDusk=c.broken;c.lastWatch=null;
    c.phase='night';c.left=c.duration=nightLength(g);c.startKills=g.kills;
    c.group=0;c.nextRaid=0;
    g.stepIndex=1;g.spawnDelay=1;
    g.stations++;g.crisis=null;g.incidentIn=12+g.random()*9;
    g.station.serial=++g.serial;
    g._event('night',c.core);
  }
  function dawn(g){
    g.stations++;
    g.station.done=true;
    g.station.progress=g.station.nodeProgress=1;
    g.zombies=[];g.hazards=[];g.air=null;g.strikes=[];g.gadgets=[];g.crisis=null;
    if(g.camp.endless&&!researchComplete(g.camp))g.camp.data=Math.min(40,g.camp.data+2);
    if(g.wave===5&&!g.camp.endless)g._event('evac',g.camp.core);
    else g._event('dawn',g.camp.core);
  }
  function snapshot(g){
    const c=g.camp;
    if(!c)return null;
    const buildings=c.buildings.map(({ready,warnAt,pulseAt,acidAt,corroder,...b})=>{
      if(c.endless){
        b.range=range(b);
        for(const k of ['jam','acid','shield'])b[k]=Math.ceil((b[k]||0)*10)/10;
      }
      return b;
    });
    return {
      ...(c.endless?{endless:true,capacity:c.capacity,tech:[...c.tech],data:c.data,evolution:c.evolution,
        bossNight:c.bossNight,samples:c.samples,serviceLeft:Math.max(0,Math.ceil((c.serviceAt||0)-g.t)),
        ...(c.job?{job:{...c.job}}:{})}:{}),
      phase:c.phase,overtime:!!c.overtime,left:Math.ceil(c.left),duration:c.duration,materials:c.materials,
      core:buildings.find(b=>b.type==='core')||null,buildings,
      caches:c.caches.map(b=>({...b})),fronts:c.fronts.map(f=>({...f})),
      nightKills:c.nightKills,repairs:c.repairs,broken:c.broken,built:c.built,gathered:c.gathered
    };
  }

  function column(g,team,api,front,boss=false,flank=false){
    const c=g.camp;
    const a=Math.atan2(c.core.y-front.y,c.core.x-front.x);
    const tier=c.evolution||0,late=reinforcements(g);
    const count=boss?1:4+g.crew*2+Math.floor(pressure(g)*.8)+Math.floor(tier/2)+Math.ceil(late/2)
      +(g.difficulty==='nightmare'?(g.crew===1?1:2):0);
    for(let i=0;i<count&&g.zombies.length<(boss?64:60);i++){
      const offset=43*((i%5)-2),depth=48*Math.floor(i/5);
      const at={x:front.x-offset*Math.sin(a)-depth*Math.cos(a),
                y:front.y+offset*Math.cos(a)-depth*Math.sin(a)};
      if(!T.walkable(at.x,at.y,42)||T.roomAt(at.x,at.y))Object.assign(at,front);
      const heavy=i===0&&(g.wave>=2||c.group%3===2)||i===8&&late>=2&&(late===5||c.group%2===1);
      // Against multiple defenders, acid keeps the weak-side breaker
      // covered while the other column draws their fire.
      const spit=i===1&&g.wave>1&&(c.group%2||flank&&g.crew>1)||i===9&&late>=4&&c.group%3===0;
      const type=boss?'boss':heavy?'tank':spit?'spitter':i%3===2?'fast':'normal';
      const z=api.spawn(g,team,false,type,at);
      z.raider=true;
      if(!boss){
        z.speed*=1.14+tier*.018;
        if(z.type==='tank'){
          z.maxHp+=late;
          z.hp=z.maxHp;
          if(i===0&&(flank||c.group%2===0))z.variant='breaker';
        }
        if(i===3&&c.group%3===1)z.variant='fuse';
        if(i===4&&g.wave>=3&&c.group%3===2)z.variant='siren';
        if(tier&&i===6&&c.group%(tier<4?2:1)===0){
          const cycle=tier<4?c.group/2:c.group;
          z.variant=['mender','jammer','sapper'][cycle%Math.min(3,tier)];
          z.hp=z.maxHp=5;
        }
        if(tier===5&&i===7&&c.group%3===0)z.variant='sapper';
      }
    }
  }
  // Reassess the advertised approaches between pushes. A breach matters until
  // repaired, and covering a gap in person can redirect the next attack.
  function weakFront(c,team){
    let weak,least=Infinity;
    for(const f of c.fronts){
      const len=dist(c.core,f),ux=(f.x-c.core.x)/len,uy=(f.y-c.core.y)/len;
      let score=0;
      for(const b of c.buildings){
        const x=b.x-c.core.x,y=b.y-c.core.y;
        if(x*ux+y*uy<=0||Math.abs(x*uy-y*ux)>80)continue;
        score+=b.hp/b.maxHp*(b.type==='wall'?2:1);
      }
      for(const p of team)if(dist(p,f)<len-65)score+=2;
      if(score<least){least=score;weak=f}
    }
    return weak;
  }
  function raid(g,dt,team,api){
    const c=g.camp;
    if(c.bossNight&&!g.bossSpawned&&c.left<=32)column(g,team,api,c.fronts[0],true);
    c.nextRaid-=dt;
    if(c.left<4||c.nextRaid>0)return;
    const index=c.group%c.fronts.length;
    const double=c.fronts.length>1&&c.group%3===2;
    const flank=double&&weakFront(c,team);
    const main=c.fronts[index]===flank?c.fronts[(index+1)%c.fronts.length]:c.fronts[index];
    column(g,team,api,main);
    if(double&&g.zombies.length<60){
      // Redirect the existing second column, never add bodies beyond budget.
      if(g.t>=(c.warnFlankAt||0)){
        g._event('pincer',flank).front=flank.label;
        c.warnFlankAt=g.t+16;
      }
      column(g,team,api,flank,false,true);
    }
    c.group++;
    const interval=5.65-pressure(g)*.43-g.crew*.21-(c.evolution||0)*.07;
    c.nextRaid=Math.max(1.9,interval*(g.difficulty==='nightmare'?(g.crew===1?1:.8):1));
  }
  function tick(g,dt,api,incidents){
    const c=g.camp,s=g.station,team=g.players.filter(live);
    c.left=Math.max(0,c.left-dt);
    if(c.left<1e-8)c.left=0;
    if(c.phase==='day'&&c.left<=12){
      c.phase='dusk';g._event('dusk',s);
    }
    if(c.phase!=='night'&&!c.left){
      sunset(g);
      if(g.failure)return;
    }
    const night=c.phase==='night';
    s.limit=c.duration;
    s.deadline=c.left;
    s.progress=s.nodeProgress=1-c.left/c.duration;
    s.crew=team.filter(p=>dist(p,s)<s.r).length;
    s.tip=!c.core?'入夜前在室外放置据点核心':c.phase==='day'?'搜仓、收废料，按预警方向布防':
      !night?'天要黑了，立刻回防':c.core.hp<150?'核心告急，立即抢修':
      c.overtime?'消灭暴君，守住最后的防线':'守住核心，提防侧翼';
    for(let i=c.caches.length-1;i>=0;i--){
      if(c.endless&&c.materials>=c.capacity)break;
      const v=c.caches[i],p=team.find(p=>dist(p,v)<=55&&T.clear(p,v));
      if(!p)continue;
      const amount=c.endless?Math.min(v.amount,c.capacity-c.materials):v.amount;
      if(amount===v.amount)c.caches.splice(i,1);
      else v.amount-=amount;
      grant(g,p,amount,v);
    }
    incidents(g,dt,team);
    if(night)raid(g,dt,team,api);
    g.spawnDelay-=dt;
    if(g.spawnDelay<=0){
      const rush=g.crisis?.type==='rush';
      const scouts=!night?team:team.filter(p=>dist(p,c.core)>370);
      if((scouts.length||rush)&&g.zombies.length<50){
        api.spawn(g,scouts.length?scouts:team,false,rush?'fast':null);
      }
      g.spawnDelay=rush ? 0.7:(night?2:2.7)/(1+.36*(g.crew-1));
    }
    if(night){
      if(c.endless)maintain(g,dt);
      fire(g,team);
    }
    api.airSupport(g,dt);api.resolveHazards(g,dt);api.advance(g,dt);
    if(g.failure||!night)return;
    c.nightKills=g.kills-c.startKills;
    if(known(c,'refinery')&&c.recovered<3&&c.nightKills>=(c.recovered+1)*120){
      credit(c,1);c.recovered++;
    }
    const boss=g.zombies.some(z=>z.type==='boss');
    if(!boss&&(c.overtime||!c.left)){dawn(g);return}
    if(!c.left&&boss&&!c.overtime){
      c.overtime=true;
      c.left=c.duration=s.limit=s.deadline=35;
      s.tip='消灭暴君，守住最后的防线';
    }
  }
  const api={specs,tech,workload,evolutionNights,storage,CELL,REACH,RADIUS,MAX,snap,check,build,valid,begin,rewards,snapshot,
    salvage,blast,collide,trace,tick,target,damage};
  if(common)module.exports=api;
  else globalThis.Fortress=api;
})();
