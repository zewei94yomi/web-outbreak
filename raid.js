// Extraction inventory. Profiles own the warehouse and the next deployment.
// Once the deployment is debited, only the host simulation owns field items.
;(function(){
  'use strict';
  const node=typeof module!=='undefined'&&module.exports;
  const T=node?require('./terrain.js'):globalThis.Terrain;
  const capacity=12,radius=95,bleedTime=20;
  const slots={optic:'瞄具',barrel:'枪口',mag:'弹匣'};
  const guns={
    lynx:{name:'猞猁卡宾枪',model:'assault',mag:36,damage:2,interval:.119,range:335,manual:515,desc:'中距离精准连射',icon:'rapid'},
    nova:{name:'新星战术霰弹枪',model:'guard',mag:14,damage:5,interval:.39,range:265,manual:340,desc:'扇面最多命中 4 个目标',icon:'drum'},
    saw:{name:'猎隼轻机枪',model:'assault',mag:52,damage:2,interval:.091,range:360,manual:505,desc:'52 发弹链 · 持续压制',icon:'drum'},
    rail:{name:'长钉磁轨枪',model:'engineer',mag:15,damage:8,interval:.56,range:520,manual:680,desc:'15 发重弹 · 穿透 5 个目标',icon:'hollow'},
    frag:{name:'破片榴弹炮',model:'guard',mag:10,damage:6,interval:.68,range:375,manual:470,desc:'10 发榴弹 · 范围爆炸',icon:'rapid'}
  };
  function gun(key,tier,buy,sell,size){
    const {name,desc}=guns[key];
    return {type:'gun',name,desc,tier,buy,sell,size};
  }
  const mod=(name,desc,slot,tier,buy,sell)=>({type:'mod',name,desc,slot,tier,buy,sell,size:1});
  const supply=(name,desc,buy,sell)=>({type:'supply',name,desc,tier:1,buy,sell,size:1});
  const valuable=(name,desc,tier,sell,size=1)=>({type:'valuable',name,desc,tier,buy:0,sell,size});
  const items={
    lynx:gun('lynx',1,400,210,3),
    nova:gun('nova',2,560,310,3),
    saw:gun('saw',2,740,420,4),
    rail:gun('rail',3,1050,610,4),
    frag:gun('frag',3,970,560,4),
    scope:mod('长距瞄准镜','射程 +25%','optic',2,270,140),
    reflex:mod('红点瞄具','射程 +10% · 射速 +8%','optic',1,170,90),
    brake:mod('破甲制退器','直击伤害 +1 · 射速 −10%','barrel',3,390,210),
    suppressor:mod('消音器','射击噪声 −70% · 射程 −5%','barrel',2,220,125),
    drum:mod('加长弹匣','容量 +50% · 需另行补弹','mag',3,310,180),
    quick:mod('高速供弹器','射速 +18%','mag',2,260,145),
    ammo:supply('通用弹盒','给指定枪械补半匣，或补充两匣职业枪备弹',80,40),
    aid:supply('止血包','使用后恢复 50 点生命',55,28),
    plates:supply('防弹插板','使用后增加 35 点护甲，上限 75',70,35),
    chip:valuable('军用芯片','港口中继站遗失的通讯元件，带回出售',2,215),
    gold:valuable('封存金条','防疫署转运的硬通货，带回出售',3,490,2),
    core:valuable('休眠反应芯','精英感染者体内的稀有样本，带回出售',3,390),
    trophy1:valuable('母巢血清','母巢崩解时析出的抗体样本',4,1420,2),
    trophy2:valuable('钨钢散热芯','过热装甲遗留的钨钢冷却部件',4,1660,2),
    trophy3:valuable('净潮原液','具有中和剧毒能力的活性物质',4,1940,2),
    trophy4:valuable('指挥官密钥','港区最高级别的访问许可',4,2260,2)
  };
  const valid=key=>typeof key==='string'&&Object.hasOwn(items,key);
  const used=list=>list.reduce((sum,v)=>sum+items[v.key].size,0);
  function stats(item){
    const base=typeof item?.key==='string'&&Object.hasOwn(guns,item.key)&&guns[item.key];
    if(!base)return null;
    const has=id=>item.mods?.includes(id);
    const aim=(has('scope')?1.25:has('reflex')?1.1:1)*(has('suppressor')?.95:1);
    const speed=(has('quick')?1.18:1)*(has('reflex')?1.08:1)*(has('brake')?.9:1);
    return {...base,range:Math.round(base.range*aim),manual:Math.round(base.manual*aim),
      damage:base.damage+Number(!!has('brake')),interval:base.interval/speed,
      mag:Math.ceil(base.mag*(has('drum')?1.5:1)),noise:has('suppressor')?.3:1};
  }
  function value(v){
    if(!valid(v?.key))return 0;
    const def=items[v.key];
    if(v.key==='ammo')return Math.floor(def.sell*(v.left??1));
    if(def.type!=='gun')return def.sell;
    const extra=v.mods.reduce((sum,k)=>sum+items[k].sell,0);
    // The price of each spent round is less than the cost to replace it.
    return extra+def.sell-Math.ceil((stats(v).mag-v.rounds)*def.sell*.18/stats(v).mag);
  }
  function refill(v){
    if(!valid(v?.key)||items[v.key].type!=='gun')return 0;
    const max=stats(v).mag;
    return Math.ceil((max-v.rounds)*items[v.key].buy*.24/max);
  }
  function make(key,id){
    return Object.hasOwn(guns,key)?{key,id,mods:[],rounds:guns[key].mag}:{key,id};
  }
  function fresh(){
    return {cash:650,found:0,escaped:0,cleared:[],seq:6,first:'class',
      load:[make('lynx','w1'),make('aid','w2')],
      stash:[make('reflex','w3'),make('brake','w4'),make('ammo','w5'),make('plates','w6')]};
  }
  const integer=n=>Number.isSafeInteger(n)&&n>=0?Math.min(1e12,n):0;
  function normalize(raw){
    if(raw==null)return fresh(); // Existing careers get a starter kit once.
    const result={cash:integer(raw.cash),found:integer(raw.found),escaped:integer(raw.escaped),
      cleared:[1,2,3,4].filter(id=>Array.isArray(raw.cleared)&&raw.cleared.includes(id)),
      seq:integer(raw.seq),first:raw.first==='class'?'class':'carry',load:[],stash:[]};
    const ids=new Set();
    for(const key of ['load','stash']){
      if(!Array.isArray(raw[key]))continue;
      for(const v of raw[key]){
        if(!valid(v?.key)||typeof v.id!=='string'||!/^w[1-9]\d{0,11}$/.test(v.id)||ids.has(v.id))continue;
        ids.add(v.id);
        result.seq=Math.max(result.seq,Number(v.id.slice(1)));
        const item=make(v.key,v.id);
        if(item.key==='ammo'&&v.left!==undefined){
          if(!Number.isFinite(v.left)||v.left<=0)continue;
          item.left=Math.min(1,v.left);
        }
        if(item.mods){
          const seen=new Set();
          for(const k of Array.isArray(v.mods)?v.mods:[]){
            if(!valid(k)||items[k].type!=='mod'||seen.has(items[k].slot))continue;
            item.mods.push(k);seen.add(items[k].slot);
          }
          item.rounds=Math.min(integer(v.rounds),stats(item).mag);
        }
        if(key==='load'&&loadError(result.load,item))result.stash.push(item);
        else result[key].push(item);
      }
    }
    return result;
  }
  function loadError(load,item){
    const def=items[item.key];
    if(def.type==='valuable')return '贵重物品只能留仓或出售';
    if(def.type==='mod')return '请先把配件装到枪上';
    if(def.type==='gun'&&load.some(v=>items[v.key].type==='gun'))return '每次只能携带一把改装枪';
    if(used(load)+def.size>capacity)return '背包空间不足';
  }
  const fail=message=>({ok:false,message});
  const ok=message=>({ok:true,message});
  function trade(profile,cmd){
    const a=profile?.raid;
    if(!a||!cmd||typeof cmd!=='object')return fail('无效委托');
    const {stash,load}=a;
    if(cmd.action==='first'&&['class','carry'].includes(cmd.key)){
      a.first=cmd.key;
      return ok(cmd.key==='class'?'首发职业枪':'首发携行枪 · 无弹时改用职业枪');
    }
    if(cmd.action==='buy'){
      if(!valid(cmd.key)||!items[cmd.key].buy)return fail('商人没有这件物品');
      const def=items[cmd.key];
      if(a.cash<def.buy)return fail('港币不足');
      a.cash-=def.buy;
      stash.push(make(cmd.key,'w'+ ++a.seq));
      return ok(def.name+' 已入库');
    }
    const src=stash.some(v=>v.id===cmd.id)?stash:load;
    const i=src.findIndex(v=>v.id===cmd.id);
    if(i<0)return fail('未找到物品');
    const item=src[i],def=items[item.key];
    switch(cmd.action){
      case 'load':{
        if(src!==stash)return fail('已在背包中');
        const error=loadError(load,item);
        if(error)return fail(error);
        load.push(src.splice(i,1)[0]);
        return ok('已装入背包');
      }
      case 'unload':
        if(src!==load)return fail('物品已在仓库');
        stash.push(src.splice(i,1)[0]);
        return ok('已存入仓库');
      case 'sell':{
        const price=value(item);
        a.cash+=price;
        src.splice(i,1);
        return ok('出售'+def.name+' · +'+price+' 港币');
      }
      case 'refill':{
        const cost=refill(item);
        if(!cost)return fail('无需补弹');
        if(a.cash<cost)return fail('港币不足');
        a.cash-=cost;
        item.rounds=stats(item).mag;
        return ok('弹药已补满');
      }
      case 'fit':
      case 'strip':{
        if(def.type!=='gun')return fail('请选择枪械');
        const fit=cmd.action==='fit';
        const at=stash.findIndex(v=>v.id===cmd.mod);
        const part=stash[at];
        if(fit&&(!part||items[part.key].type!=='mod'))return fail('仓库中没有这件配件');
        const slot=fit?items[part.key].slot:cmd.slot;
        const j=item.mods.findIndex(k=>items[k].slot===slot);
        if(!fit&&j<0)return fail('该槽位为空');
        if(fit&&item.mods[j]===part.key)return fail('已安装相同配件');
        if(fit)stash.splice(at,1);
        if(j>=0)stash.push(make(item.mods.splice(j,1)[0],'w'+ ++a.seq));
        if(fit)item.mods.push(part.key);
        const before=item.rounds;
        item.rounds=Math.min(item.rounds,stats(item).mag);
        return ok((fit?'改装完成':'已卸下配件')+(item.rounds<before?' · 超出弹匣的弹药已丢弃':''));
      }
      default:return fail('无效委托');
    }
  }

  // Field IDs are per sortie, so teammates can exchange two copies of the
  // same starter gun without collision. No profile credential is serialized.
  const entered=new WeakMap();
  function reset(g){
    delete g.raidDrops;delete g.raidSerial;delete g.raidElites;
    entered.delete(g);
    for(const p of g.players)delete p.raid;
    if(g.mode==='raid'){
      entered.set(g,new WeakSet());
      g.raidDrops=[];g.raidSerial=g.raidElites=0;
    }
  }
  const canJoin=(g,profile)=>g.mode!=='raid'||!entered.get(g)?.has(profile);
  const copy=v=>v.mods?{...v,mods:[...v.mods]}:{...v};
  const issue=(g,key)=>make(key,'r'+ ++g.raidSerial);
  function spawn(p){
    if(!p.raid)p.raid={bag:[],gun:null,status:'live',bleed:0,lost:0};
  }
  function equip(p,item,draw=true){
    const drawn=p.equipped;
    p.raid.gun=item?.id||null;
    p.rounds=item?.rounds||0;
    p.special=p.rounds?item.key:null;
    p.equipped=draw&&!!p.special;
    if(drawn||p.equipped)p.cooldown=Math.max(.18,p.cooldown);
  }
  const carried=p=>p.raid?.bag.find(v=>v.id===p.raid.gun);
  // The class magazine and the selected field gun are independent. A
  // holstered gun still has an ID and ammunition but isn't the firing gun.
  // Use the same decision for simulation objects and client snapshots.
  function ammoTarget(p){
    const gun=carried(p);
    if(gun?.rounds&&(p.equipped??(p.weapon===gun.key)))return gun.id;
    return 'primary';
  }
  // Store the fraction of a universal box, not the calibre of the last
  // recipient. Always round DOWN to whole rounds when switching targets.
  function boxSupply(p,box,target){
    const gun=target==='primary'?null:p.raid.bag.find(v=>v.id===target&&items[v.key].type==='gun');
    if(!box||box.key!=='ammo'||(!gun&&target!=='primary'))return {gain:0};
    const max=gun?stats(gun).mag:p.capacity;
    const perBox=gun?Math.ceil(max/2):2*(p.primaryMag??p.mag);
    const left=box.left??1;
    const gain=Math.min(max-(gun?gun.rounds:p.reserve),Math.floor(perBox*left+1e-8));
    return {gun,gain,left:Math.max(0,left-gain/perBox)};
  }
  function ammoBox(p,target=ammoTarget(p)){
    let best;
    for(const v of p.raid.bag){
      if(v.key==='ammo'&&(!best||(v.left??1)<(best.left??1))&&boxSupply(p,v,target).gain>0)best=v;
    }
    return best;
  }
  function canReload(p){
    if(!p?.hp||!p.connected||p.mounted||p.raid?.status!=='live')return false;
    if(ammoTarget(p)!=='primary')return !!ammoBox(p);
    return !p.reload&&(p.primaryAmmo??p.ammo)<(p.primaryMag??p.mag)&&(p.reserve>0||!!ammoBox(p));
  }
  function reload(g,p){
    if(!canReload(p))return;
    const target=ammoTarget(p);
    const box=ammoBox(p,target);
    if(box&&(target!=='primary'||!p.reserve)){
      // Ignore duplicate quick-reload packets in the same simulation tick.
      if(p.raid.lastRefill===g.t)return;
      p.raid.lastRefill=g.t;
      act(g,p,{action:'use',id:box.id,target});
      if(target==='primary')p.control.reload=true;
    }else p.control.reload=true;
  }
  function deploy(g,p,link){
    if(g.mode!=='raid')return;
    spawn(p);
    if(!link||p.raid.issued||!canJoin(g,link.profile))return;
    const {profile,onCommit}=link;
    entered.get(g).add(profile);
    p.raid.issued=true;
    const a=profile.raid,list=a.load;
    if(!list.length)return;
    a.load=[];
    let success;
    try{success=onCommit?.(profile,{id:p.id,raid:'deploy'})!==false}
    catch{success=false}
    if(!success){
      a.load=list;
      return;
    }
    const bag=p.raid.bag=list.map(v=>({...copy(v),id:'r'+ ++g.raidSerial}));
    const first=bag.find(v=>items[v.key].type==='gun');
    if(first)equip(p,first,a.first!=='class');
  }
  function inside(p,d){
    return Math.hypot(p.x-d.x,p.y-d.y)<=radius&&T.clear(p,d);
  }
  function nearby(s,p){
    if(!p?.hp||!p.connected||s.phase!=='playing'||!s.raidDrops)return [];
    return s.raidDrops.filter(d=>inside(p,d));
  }
  // 0/1 knapsack shared by the HUD and host. Survival reserves a single
  // missing first-aid kit; the other slots still maximize resale value.
  function quickList(s,p,survival=false){
    if(p?.raid?.status!=='live')return [];
    const free=capacity-used(p.raid.bag);
    if(free<=0)return [];
    const wantAid=survival&&!p.raid.bag.some(v=>v.key==='aid');
    const best=Array.from({length:free+1},()=>({total:0,list:[],aid:false}));
    for(const d of nearby(s,p)){
      if(d.droppedBy===p.id)continue;
      const size=items[d.item.key].size,price=value(d.item);
      for(let n=free;n>=size;n--){
        const prev=best[n-size],current=best[n];
        const aid=prev.aid||!!(wantAid&&d.item.key==='aid'),total=prev.total+price;
        if(aid!==current.aid?aid:total>current.total)best[n]={total,aid,list:[...prev.list,d]};
      }
    }
    return best[free].list.sort((a,b)=>value(b.item)-value(a.item));
  }
  function notify(g,p,text,all=false){
    Object.assign(g._event('raid',p,p.id),{text,all});
  }
  function drop(g,pos,item,owner){
    const n=++g.raidSerial;
    const d={id:'d'+n,x:pos.x,y:pos.y,item};
    if(owner)d.droppedBy=owner.id;
    // Spread a pile across visible ground without placing items beyond a wall.
    for(let i=0;i<8;i++){
      const a=n*2.4+i*Math.PI/4;
      const point={x:Math.round(pos.x+Math.cos(a)*31),y:Math.round(pos.y+Math.sin(a)*31)};
      if(T.walkable(point.x,point.y,9)&&T.clear(pos,point,4)&&
        !g.raidDrops.some(q=>Math.hypot(point.x-q.x,point.y-q.y)<20)){
        d.x=point.x;d.y=point.y;break;
      }
    }
    g.raidDrops.push(d);
  }
  const pick=(g,list)=>list[Math.min(list.length-1,Math.floor(g.random()*list.length))];
  const mods=['scope','reflex','brake','suppressor','drum','quick'];
  function consume(g,p,item,target){
    if(item.key==='aid'){
      if(p.hp>=p.maxHp)return false;
      g.heal(p,50,p.id);
    }else if(item.key==='plates'){
      if(p.plates>=75)return false;
      p.plates=Math.min(p.plates+35,75);
    }else if(item.key==='ammo'){
      const {gun,gain,left}=boxSupply(p,item,target);
      if(!gain)return false;
      item.left=left;
      if(gun){
        gun.rounds+=gain;
        if(gun.id===p.raid.gun)equip(p,gun,p.equipped);
      }else{
        p.reserve+=gain;
        if(!p.ammo&&!p.reload)p.reload=p.reloadMax;
      }
    }else return false;
    return true;
  }
  function receive(p,item,draw=true){
    const gun=carried(p);
    p.raid.bag.push(item);
    if(items[item.key].type==='gun'&&(!gun||(!gun.rounds&&item.rounds)))equip(p,item,draw);
  }
  function backup(p){
    const guns=p.raid.bag.filter(v=>items[v.key].type==='gun');
    equip(p,guns.find(v=>v.rounds)||guns[0],false);
  }
  function act(g,p,cmd){
    if(g.mode!=='raid'||!p.raid||p.raid.status!=='live'||!p.hp||!p.connected||
      g.phase!=='playing'||!cmd||typeof cmd!=='object')return;
    if(cmd.action==='takeAll'){
      const list=quickList(g,p,cmd.survival===true);
      if(!list.length)return notify(g,p,'没有可直接收取的物品');
      // Remove in place: other squads hold this same ground array.
      for(const d of list){
        g.raidDrops.splice(g.raidDrops.indexOf(d),1);
        receive(p,d.item);
      }
      return notify(g,p,'已收取 '+list.length+' 件 · 背包 '+used(p.raid.bag)+' / '+capacity);
    }
    if(typeof cmd.id!=='string')return;
    if(cmd.action==='extract'&&g.port){
      const port=node?require('./port-raid.js'):globalThis.PortRaid;
      return port.extract(g,p,cmd.id);
    }
    if(!['take','exchange','use','equip','drop'].includes(cmd.action))return;
    const r=p.raid,bag=r.bag;
    if(cmd.action==='take'||cmd.action==='exchange'){
      const i=g.raidDrops.findIndex(d=>d.id===cmd.id&&inside(p,d));
      if(i<0)return notify(g,p,'物品已被取走或不在拾取范围');
      const d=g.raidDrops[i],item=d.item,def=items[item.key];
      if(cmd.action==='exchange'){
        const j=bag.findIndex(v=>v.id===cmd.out);
        if(j<0)return;
        const out=bag[j];
        if(used(bag)-items[out.key].size+def.size>capacity)return notify(g,p,'换下这件物品后空间仍然不足');
        // Commit both sides together. A new pickup ID prevents a competing
        // packet from silently taking the item that just replaced its target.
        g.raidDrops[i]={id:'d'+ ++g.raidSerial,x:d.x,y:d.y,item:out,droppedBy:p.id};
        bag[j]=item;
        if(out.id===r.gun){
          if(def.type==='gun'&&item.rounds)equip(p,item,p.equipped);
          else backup(p);
        }
        else if(def.type==='gun'&&(!r.gun||(!p.rounds&&item.rounds)))equip(p,item);
        return notify(g,p,items[out.key].name+' 已换成 '+def.name);
      }
      if(used(bag)+def.size>capacity)return notify(g,p,'背包空间不足，可选一件物品交换');
      g.raidDrops.splice(i,1);
      receive(p,item);
      return notify(g,p,'拾取 '+def.name);
    }
    const j=bag.findIndex(v=>v.id===cmd.id);
    if(j<0)return;
    const item=bag[j],def=items[item.key];
    if(cmd.action==='equip'){
      if(def.type!=='gun')return;
      equip(p,item);
      if(!item.rounds)return notify(g,p,'已携行 '+def.name+' · 使用通用弹盒补弹');
      g._event('swap',p,p.id,item.key);
      return notify(g,p,'已装备 '+def.name);
    }
    if(cmd.action==='use'){
      if(def.type!=='supply')return;
      const target=cmd.target===undefined?ammoTarget(p):cmd.target;
      if(!consume(g,p,item,target))return notify(g,p,'当前无需补给或目标已变更');
      if(item.key==='ammo'){
        if(item.left<1e-8)bag.splice(j,1);
        const gun=bag.find(v=>v.id===target);
        const label=gun?items[gun.key].name+' · '+gun.rounds+' / '+stats(gun).mag+' 发':
          '职业枪备弹 · '+p.reserve+' / '+p.capacity;
        return notify(g,p,label+(item.left>=1e-8?' · 弹盒余 '+Math.ceil(item.left*100)+'%':' · 用完 1 盒'));
      }
    }else{
      drop(g,p,item,p);
    }
    bag.splice(j,1);
    if(item.id===r.gun)backup(p);
    notify(g,p,(cmd.action==='use'?'已使用 ':'已放下 ')+def.name);
  }
  function canReceive(q,gun){
    return !!(q?.hp&&q.connected&&q.raid?.status==='live'&&gun&&used(q.raid.bag)+items[gun.key].size<=capacity);
  }
  function pass(g,p,q){
    const gun=carried(p);
    if(!canReceive(q,gun)){
      notify(g,p,'对方没有空位，可丢下枪械让队友拾取');
      return false;
    }
    p.raid.bag.splice(p.raid.bag.indexOf(gun),1);
    receive(q,gun,false);backup(p);
    notify(g,q,'收到 '+items[gun.key].name+(q.raid.gun===gun.id&&gun.rounds?' · X 或点切枪装备':' · 已存入背包'));
    return true;
  }
  function cache(g,p,box){
    if(g.port&&box.risk){
      const level=box.tier||box.risk;
      const gun=issue(g,box.weapon);
      if(level>=3)gun.mods.push(pick(g,['reflex','scope']));
      if(level>=4)gun.mods.push(pick(g,['brake','suppressor']));
      drop(g,box,gun);
      drop(g,box,issue(g,box.stock==='ammo'?'ammo':box.stock==='med'?'aid':'plates'));
      const gear=[null,['ammo','aid','plates'],['scope','reflex'],['brake','suppressor','quick'],['drum','quick']];
      drop(g,box,issue(g,pick(g,gear[level])));
      if(level>=3)drop(g,box,issue(g,level===3?'chip':pick(g,['gold','core'])));
      if(box.airdrop)drop(g,box,issue(g,'gold'));
      if(g.port.signal?.room===box.room)g.port.signal=null;
      box.airdrop=false;box.opened=true;box.weapon=null;box.rounds=0;
      notify(g,p,level>=3?'已撬开军规箱 · 拾取战利品后转移':'已开箱 · 选择要带走的物资');
      return false;
    }
    const s=g.station;
    const vault=s?.vault&&s.room===box.room;
    if(vault){
      const live=g.players.filter(q=>q.connected&&q.hp>0);
      s.disarmed=live.length>1?live.some(q=>q!==p&&Math.hypot(q.x-s.aux.x,q.y-s.aux.y)<=s.aux.r&&T.clear(q,s.aux)):s.cutUntil>g.t;
      if(s.disarmed)drop(g,box,issue(g,pick(g,['drum','brake','quick'])));
    }
    const gun=issue(g,box.weapon);
    if(box.alarm)gun.mods.push(pick(g,mods));
    drop(g,box,gun);
    drop(g,box,issue(g,pick(g,mods)));
    drop(g,box,issue(g,box.stock==='ammo'?'ammo':box.stock==='med'?'aid':pick(g,['plates','chip'])));
    if(box.alarm)drop(g,box,issue(g,pick(g,['gold','core'])));
    box.weapon=null;box.rounds=0;box.opened=true;
    notify(g,p,'已开箱 · 查看附近物资，挑选战利品');
    return !!(vault&&s.disarmed);
  }
  function chest(g,b){
    drop(g,b,issue(g,b.tier===3?pick(g,['core','gold','drum','brake']):b.tier===2?
      pick(g,mods):pick(g,['ammo','aid','plates','chip'])));
  }
  function kill(g,z,p){
    if(z.vessel)return;
    if(z.lord){
      if(g.port){
        if(g.port.boss.status==='dead')return;
        g.port.boss.status='dead';g.port.lord=null;
        g.wonBoss=true;
      }
      const key='trophy'+z.lord;
      drop(g,z,issue(g,key));
      drop(g,z,issue(g,pick(g,['drum','quick','brake'])));
      notify(g,p,'首领掉落 '+items[key].name+'，拾取后带到撤离点',true);
    }else if(g.raidDrops.length<65){
      const rare=['tank','spitter'].includes(z.type)||z.variant;
      if(rare&&++g.raidElites%4===0)drop(g,z,issue(g,pick(g,['chip','core',...mods])));
      else if(g.kills%22===0)drop(g,z,issue(g,pick(g,['ammo','aid','plates'])));
    }
  }
  function lose(g,p,status='dead'){
    const r=p.raid;
    if(!r||r.status!=='live')return;
    r.status=status;r.bleed=0;r.lost=r.bag.length;
    for(const item of r.bag)drop(g,p,item);
    r.bag=[];equip(p,null);
    p.revive=0;
    g.pings=g.pings.filter(m=>m.by!==p.id);
    if(status==='dead')notify(g,p,p.name+' 阵亡，遗物可由队友带走',true);
    else if(status==='left'&&r.lost)notify(g,p,p.name+' 离队，物品掉落在原地',true);
  }
  function tick(g,dt){
    for(const p of g.players){
      const r=p.raid;
      if(p.hp||!r||r.status!=='live')continue;
      if((r.bleed-=dt)<=1e-8)lose(g,p);
    }
  }
  function settle(g,p,profile){
    const r=p.raid,s=g.station;
    if(!r||r.status!=='live')return false;
    const safe=g.phase==='won'&&p.connected&&p.hp>0&&s?.kind==='extract'&&
      Math.hypot(p.x-s.x,p.y-s.y)<=s.r&&T.clear(p,s);
    if(!safe){lose(g,p,'lost');return false}
    r.status='safe';
    if(profile){
      const a=profile.raid;
      a.escaped++;a.found+=r.bag.length;
      if(!g.early&&(!g.port||g.wonBoss)&&[1,2,3,4].includes(g.sortie)&&!a.cleared.includes(g.sortie)){
        a.cleared.push(g.sortie);
        a.cleared.sort((x,y)=>x-y);
      }
      for(const v of r.bag)a.stash.push({...copy(v),id:'w'+ ++a.seq});
    }
    return true;
  }
  function player(p){
    const r=p.raid;
    if(!r)return;
    const {bag,status,gun,bleed,lost}=r;
    return {raid:{bag:bag.map(copy),status,gun,bleed:Math.max(0,Math.ceil(bleed*10)/10),lost,
      used:used(bag),capacity,value:bag.reduce((total,v)=>total+value(v),0)}};
  }
  function snapshot(g){
    if(g.mode!=='raid')return;
    return {raidDrops:g.raidDrops.map(({id,x,y,item,droppedBy})=>({id,x,y,item:copy(item),
      ...(droppedBy!==undefined&&g.players.some(p=>p.id===droppedBy)?{droppedBy}:{})}))};
  }
  const api={items,guns,slots,capacity,radius,bleedTime,fresh,normalize,stats,value,refill,used,trade,canJoin,
    reset,deploy,spawn,nearby,quickList,ammoTarget,ammoBox,boxSupply,canReload,reload,act,canReceive,pass,carried,cache,chest,kill,lose,tick,settle,player,snapshot};
  if(node)module.exports=api;else globalThis.Raid=api;
})();
