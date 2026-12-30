// Deployment and sector selection. Keep inventory economics in Raid on the host.
;(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const set=(el,v)=>{if(el.textContent!==String(v))el.textContent=v};
  const node=(type,text)=>{const item=document.createElement(type);if(text)set(item,text);return item};
  const two=n=>String(n).padStart(2,'0');
  const tasks={
    survival:['自由行动','进仓搜救，护送幸存者登机。'],
    convoy:['血清运输','掩护五段冷链车程，守住沿途关口。'],
    siege:['五夜防线','选址建造工事，在第五夜击败暴君。'],
    endless:['无尽围城','建立长期据点，每五夜迎击进化尸潮。']
  };
  function face(el,index,boss=false){
    el.style.setProperty('--col',index*100/3+'%');
    el.style.setProperty('--row',boss?'100%':'0%');
    return el;
  }
  function portrait(role){
    const el=node('i');el.className='mug';el.setAttribute('aria-hidden','true');
    return face(el,Object.keys(Game.ROLES).indexOf(role));
  }
  let setup,mode,sector,crew,ready,mapEnabled;
  function bind(handlers){
    setup=handlers;
    $('dossier').onclick=()=>{
      if(mode==='survival')return setup.routes();
      if(mode!=='raid')return;
      cards();setup.zones();
    };
    $('navBoat').onclick=()=>{
      window.OutbreakBoat=!window.OutbreakBoat;
      setup.tip(window.OutbreakBoat?'导航至南岸快艇 · 全队集合 8 秒撤离':'继续前往主任务',2100);
    };
    $('round').append($('navBoat'));
    reset();
  }
  function cards(){
    const solo=$('home').classList.contains('solo');
    const intel=$('zonesPanel').querySelector('p');
    set(intel,'港区开放 '+PortRaid.limit/60+' 分钟。'+(solo?'四区连通，可随时前往北、南或东岸，呼叫撤离并守住 8 秒。':
      '多队同场，随时可从北、南或东岸撤离。守圈 8 秒，敌队入圈会打断，掉队者无法入库。'));
    if(!$('portRecon')){
      const areas=node('div');areas.id='portRecon';
      const bearings=['西北','西南','东北','东南'];
      for(const z of PortRaid.zones){
        const entry=node('section');
        entry.dataset.risk=z.risk;
        entry.append(node('small',bearings[z.id-1]+'　/　威胁 '+two(z.risk)),node('b',z.name),node('span',z.loot));
        areas.append(entry);
      }
      intel.after(areas,node('h3','中央巢穴　/　可选挑战'));
    }
    $('zoneCards').replaceChildren(...[1,2,3,4].map(id=>{
      const boss=Bosses.specs[id],badge=Raid.items['trophy'+id];
      const btn=node('button');btn.dataset.zone=id;btn.disabled=!mapEnabled||!ready;
      btn.setAttribute('aria-pressed',id===sector);
      const img=face(node('i'),id-1,true);
      img.className='mug';
      const block=node('div');
      block.append(node('strong',boss.name),node('p',solo?boss.solo:boss.weakness),node('b',badge.name+'　₳ '+badge.sell.toLocaleString()));
      btn.append(img,block);
      btn.onclick=()=>setup.choose(id);return btn;
    }));
    set($('zoneHelp'),solo?'点选本局首领。进入中央巢穴才会惊动它。':
      (mapEnabled?'点选偏好的首领。':'队长选择首领。')+'首支进场的小队决定本局首领，后来者与其共享。');
  }
  function lobby(profile,selected,id,opts){
    mode=selected;sector=mode==='raid'&&!Bosses.specs[id]?1:id;crew=profile.raid||Raid.fresh();ready=opts.ready;
    mapEnabled=opts.canSelect;
    $('home').dataset.playlist=mode;
    for(const b of document.querySelectorAll('[data-arm]'))b.disabled=!ready;
    if(!$('zonesPanel').hidden)cards();
    const mission=mode==='raid',staged=opts.staged;
    $('kitPreview').hidden=staged||!mission;
    $('squadLoad').hidden=!staged||!mission;
    const {load,cash}=crew;
    const gun=load.find(v=>Raid.items[v.key]?.type==='gun');
    const first=gun?.rounds&&crew.first!=='class'?Raid.items[gun.key].name:Game.ROLES[opts.role]?.weapon||'职业枪';
    const name='首发 '+first;
    const stats=Raid.used(load)+' / '+Raid.capacity+' 格';
    set($('squadLoad'),name+'　·　'+stats+'　整备 ›');
    $('pocketLoad').hidden=staged||!mission;
    set($('pocketLoad').querySelector('span'),'整备　'+name+'　'+stats);
    set($('wallet'),'₳ '+cash.toLocaleString());
    set($('carryGun'),name);set($('carryInfo'),stats+'　/　'+(gun?Raid.items[gun.key].name:'配置背包'));
    RaidModel.icon($('carryIcon'),gun||'ammo');
    const boss=(mode==='survival'||mission)&&Bosses.specs[sector];
    const tile=$('dossier'),pic=tile.querySelector('i');
    pic.hidden=!boss;
    if(boss)face(pic,sector-1,true);
    tile.disabled=!mission&&mode!=='survival';
    $('zonePick').hidden=!mission;
    tile.querySelector('svg').hidden=tile.disabled;
    tile.title=mission?'港区情报与首领选择':mode==='survival'?'选择关卡':'';
    set($('sector'),mission?'中央巢穴　/　可选挑战':boss?'区域 '+two(sector)+'　/　'+Campaign.stages[sector].name:Game.MODES[mode]?.name||'行动');
    set($('siteName'),boss?boss.name:tasks[mode]?.[0]);
    set($('siteDetail'),mission?(opts.offline?'四区搜刮，三处出口任选其一':'多队同场，争夺物资和撤离点'):boss?(opts.offline?boss.solo:boss.weakness):tasks[mode]?.[1]);
    if(mode!=='survival')set($('modeDuration'),mode==='endless'?'不限时':mission?'自由探索　·　随时撤离':'五段护送');
    if(mode==='siege')set($('modeDuration'),'守过五夜');
  }
  function reset(){
    window.OutbreakBoat=false;$('navBoat').hidden=true;
  }
  function field(s,p){
    const btn=$('navBoat');
    if(!s.boat&&s.phase==='playing')window.OutbreakBoat=false;
    btn.hidden=!s.boat||s.phase!=='playing'||!p.hp;
    if(!btn.hidden){
      btn.setAttribute('aria-pressed',!!window.OutbreakBoat);
      const {crew,need,progress,eta}=s.boat;
      set(btn,(window.OutbreakBoat?'返回主线':'快艇早撤')+'　'+crew+'/'+need+(progress?' · '+eta+'s':'')+
        (document.documentElement.classList.contains('touch')?'':'　N'));
    }
    const badge=$('boss').querySelector('.mug'),lord=s.station?.lord;
    badge.hidden=!lord;
    if(lord)face(badge,lord.id-1,true);
  }
  function results(s,p){
    const el=$('raidHaul'),r=p?.raid;
    el.hidden=!r;
    if(!r)return;
    const ok=r.status==='safe';
    const title=ok?s.early?'快艇撤离成功':r.bag.length?'成功带回战利品':'成功撤离':r.status==='dead'?(r.lost?'阵亡 · 装备遗失':'行动中阵亡'):s.phase==='won'?'错过撤离':'行动失败';
    set($('dtitle'),title);
    const safe=s.players.filter(q=>q.raid?.status==='safe').length;
    set($('record'),(s.phase==='won'?safe+' / '+s.players.length+' 人撤离　·　':'')+(ok?
      s.port?(s.port.wonBoss?'已带回物资，首领击杀已记录。':'背包已入库，未获得首领击杀。'):s.early?'南岸快艇已离港，未计入区域通关。':'接应机已离开港区，背包已送回仓库。':
      s.phase==='won'?'队友成功撤离，你的背包未入库。':'随身物品留在港区，仓库和永久装备保留。'));
    $('results').classList.toggle('won',ok);
    el.replaceChildren(node('b',ok?'入库 '+r.bag.length+' 件 · 估价 '+r.value.toLocaleString()+' 港币（出售后到账）':'遗失 '+r.lost+' 件随身物品'));
    if(ok&&r.bag.length)el.append(node('p',r.bag.map(v=>Raid.items[v.key].name).join('　·　')));
    set($('retry'),s.players.length>1?'返回小队整备':'返回大厅整备');
  }
  window.Dock={bind,portrait,lobby,reset,results,field};
})();
