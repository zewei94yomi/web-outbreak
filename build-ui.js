// A blueprint is local intent only. Recheck it against the latest authoritative
// snapshot on release so two teammates can work on the same stretch of wall.
(function () {
  'use strict';
  const $=id=>document.getElementById(id);
  const play=$('play'), dock=$('buildDock'), toggleButton=$('buildToggle');
  const plans=[...$('blueprints').children], work=[...dock.querySelectorAll('[data-work]')];
  const descriptions={
    core:'全队唯一 · 放置后不能移动',
    wall:'阻挡尸群 · 队友可穿越',
    tower:'夜间自动开火 · 点塔装弹',
    trap:'夜间启动 · 保护防线缺口'
  };
  const set=(node,text)=>{if(node.textContent!==String(text))node.textContent=text};
  const controls={};
  let state,me,plan='core',selected=null,preview=null,drag=null,hover=null;
  let scrapUntil=0,noticeUntil=0,notice='';
  const lab=$('labPanel'), labButton=$('labToggle');
  let screenMode=null,fromDock=false,techId=null,branchId=null,pathLevel=0;
  const open=()=>!dock.hidden;
  const capable=()=>!!state?.camp&&me?.hp>0&&state.phase==='playing'&&controls.active();
  const selectedSite=()=>state.camp.buildings.find(b=>b.id===selected);
  const check=(op,p)=>Fortress.check(state,me,{op,x:p.x,y:p.y});
  const price=n=>n<0?'返 '+(-n):n>0?n+' 建材':'免费';
  const inventory=c=>c.capacity?c.materials+'/'+c.capacity:c.materials;
  const towerAmmo=level=>Math.ceil(Fortress.specs.tower.ammo[level-1]*(state.camp.tech?.includes('belt')?1.3:1));

  // Tech is a squad-wide decision. Per-building specialisations are separate
  // purchases, so a tower can take a different path to its neighbours.
  const tracks=[
    ['回收','salvage','foundry','refinery'],
    ['防御','tools','plating','shelter'],
    ['军备','belt','relay','armory']
  ];
  const art={salvage:'charge',foundry:'engineer',refinery:'strike',tools:'medic',
    plating:'armor',shelter:'triage',belt:'drum',relay:'chain',armory:'reload'};
  const branchArt={core:['guard','medic'],wall:['hollow','armor'],
    tower:['engineer','chain'],trap:['charge','strike']};
  const node=(tag,text)=>{
    const n=document.createElement(tag);
    if(text!==undefined)set(n,text);
    return n;
  };
  const isKnown=id=>state.camp.tech.includes(id);
  const research=id=>check('research:'+id,state.camp.core||me);
  const researchable=()=>Object.keys(Fortress.tech).find(id=>research(id).ok);
  const levels=['','Ⅰ','Ⅱ','Ⅲ'];
  function initTech(){
    if($('techPaths').childElementCount)return;
    for(const [name,...ids] of tracks){
      const row=node('section');
      row.append(node('strong',name));
      for(const id of ids){
        const b=node('button');
        b.dataset.tech=id;
        b.append(Hud.icon(node('i'),art[id]),node('b',Fortress.tech[id].name),node('small'));
        b.onclick=()=>{techId=id;refresh()};
        row.append(b);
      }
      $('techPaths').append(row);
    }
  }
  function initRoute(b){
    const data=Fortress.specs[b.type];
    $('gradePath').replaceChildren(...data.hp.map((hp,i)=>{
      const cell=node('div');
      cell.append(node('b',levels[i+1]),node('span',hp+' 耐久'),node('small',price(data.cost[i])));
      return cell;
    }));
    $('branchPaths').replaceChildren(...Object.entries(data.branches).map(([id,branch],i)=>{
      const button=node('button');
      button.dataset.branch=id;
      button.append(Hud.icon(node('i'),branchArt[b.type][i]),node('b',branch.name),
        node('small',price(branch.cost)),node('span',branch.desc));
      button.onclick=()=>{
        const live=selectedSite();
        if(!live||live.spec)return;
        branchId=id;
        refresh();
      };
      return button;
    }));
  }
  function openLab(mode){
    if(!capable()||!state.camp.endless)return;
    const b=selectedSite();
    if(mode==='route'&&!b)return;
    fromDock=open();
    if(!fromDock)toggle();
    else controls.clearControls();
    screenMode=mode;
    drag=hover=preview=null;
    noticeUntil=scrapUntil=0;
    play.classList.add('researching');
    lab.hidden=false;lab.scrollTop=0;
    labButton.setAttribute('aria-expanded','true');
    $('engineers').hidden=mode!=='tech';
    $('techPaths').hidden=mode!=='tech';
    $('buildingPath').hidden=mode!=='route';
    if(mode==='tech'){
      initTech();
      techId=researchable()||Object.keys(Fortress.tech).find(id=>!isKnown(id))||'salvage';
    }else{
      initRoute(b);
      branchId=b.spec||null;
      pathLevel=b.level;
    }
    refresh();
    $('labClose').focus({preventScroll:true});
  }
  function hideLab(){
    screenMode=null;
    lab.hidden=true;
    play.classList.remove('researching');
    labButton.setAttribute('aria-expanded','false');
  }
  function dismissLab(){
    hideLab();
    if(!fromDock)close();
    else refresh();
  }
  function confirmLab(){
    if(!screenMode||!capable()||$('labConfirm').disabled)return;
    if(screenMode==='tech'){
      if(state.camp.core)issue('research:'+techId,state.camp.core);
      return;
    }
    const b=selectedSite();
    if(!b)return;
    if(b.level<3)issue('upgrade',b);
    else if(branchId&&!b.spec)issue(branchId,b);
  }
  function labAction(allowed,action,help){
    const button=$('labConfirm');
    set(button,action);
    button.disabled=!allowed||me.buildCd>0;
    set($('labNotice'),state.t<noticeUntil?notice:help);
  }
  const jobs={batchRepair:'service',batchAmmo:'supply',passRequest:'decline'};
  for(const [id,op] of Object.entries(jobs))$(id).onclick=()=>{
    if(capable()&&screenMode==='tech'&&state.camp.core)issue(op,state.camp.core);
  };
  $('markDamage').onclick=()=>{
    if(!capable()||screenMode!=='tech')return;
    const site=Fortress.workload(state.camp).worst;
    if(!site)return;
    close();controls.tap({ping:true,px:site.x,py:site.y});
  };
  function renderService(c){
    const {damaged,empty,worst}=Fortress.workload(c);
    set($('damageList'),'受损 '+damaged.length+' · 缺弹 '+empty.length+' · 建材 '+c.materials);
    const mark=$('markDamage');
    mark.disabled=!worst||me.pingCd>0;
    set(mark,worst?'标记'+Fortress.specs[worst.type].name:'防线正常');
    const fix=check('service',c.core||me),refill=check('supply',c.core||me);
    set($('serviceTime'),c.serviceLeft?'调度 '+c.serviceLeft+'s':!c.core?'先建核心':
      [fix,refill].find(r=>r.visits?.length&&!r.ok)?.reason||'每批至多 3 座');
    for(const [id,text,r] of [['batchRepair','抢修',fix],['batchAmmo','补弹',refill]]){
      $(id).disabled=!r.ok||me.buildCd>0;
      set($(id),text+(r.cost?' ×'+r.visits.length+' / −'+r.cost:r.reason==='建材不足'?' · 缺料':''));
    }
    const j=c.job;
    $('dayRequest').hidden=!j||c.phase==='night';
    if(j){
      $('passRequest').hidden=j.status!=='open';
      set($('dayRequest').firstElementChild,j.title+' · '+(j.status==='declined'?'已放弃':j.status==='open'?j.task+' → '+j.bonus:'已安排 '+j.bonus));
    }
  }
  function renderTech(){
    const c=state.camp;
    renderService(c);
    set($('labHeading'),'小队科技');
    set($('labBalance'),'研究点 '+c.data);
    for(const button of $('techPaths').querySelectorAll('[data-tech]')){
      const id=button.dataset.tech,data=Fortress.tech[id];
      const missing=data.requires.some(r=>!isKnown(r)),have=isKnown(id);
      button.setAttribute('aria-pressed',id===techId);
      button.classList.toggle('owned',have);
      button.classList.toggle('locked',missing);
      button.classList.toggle('available',!have&&!missing&&c.data>=data.cost&&!!c.core);
      set(button.querySelector('small'),have?'✓ 已研发':(missing?'待解锁 · ':'')+data.cost+' 点');
    }
    const data=Fortress.tech[techId],result=research(techId);
    set($('labTitle'),data.name+' · '+data.cost+' 研究点');
    set($('labEffect'),data.desc);
    const label=!c.core?'先建核心':isKnown(techId)?'已研发':result.ok?'确认研发':
      data.requires.some(r=>!isKnown(r))?'尚未解锁':'研究点不足';
    const all=c.tech.length===Object.keys(Fortress.tech).length;
    labAction(result.ok,label,all?'科技全部完成 · 每天前两个警报箱额外获得 1 建材':
      !result.ok&&!isKnown(techId)?result.reason+' · 守夜和搜警报箱可获得研究点':
      '小队共享 · 守夜 +2 · 警报箱 +1，今日已取 '+c.samples+'/2');
  }
  function renderRoute(b){
    const spec=Fortress.specs[b.type];
    if(pathLevel!==b.level){
      pathLevel=b.level;
      branchId=null;
    }
    if(b.spec)branchId=b.spec;
    set($('labHeading'),spec.name+'路线');
    set($('labBalance'),'建材 '+inventory(state.camp));
    [...$('gradePath').children].forEach((cell,i)=>{
      cell.classList.toggle('owned',i+1<=b.level);
      cell.classList.toggle('current',i+1===b.level);
    });
    for(const button of $('branchPaths').children){
      button.setAttribute('aria-pressed',button.dataset.branch===branchId);
      button.disabled=!!b.spec&&b.spec!==button.dataset.branch;
      button.classList.toggle('owned',b.spec===button.dataset.branch);
    }
    const current=spec.branches[branchId];
    const next=b.level<3;
    const op=next?'upgrade':branchId;
    const result=op&&check(op,b);
    set($('labTitle'),next?'升级至 '+levels[b.level+1]+' 级 · '+price(spec.cost[b.level]):
      current?current.name+(b.spec?' · 已专精':' · '+price(current.cost)):'选择一条专精路线');
    const ammo=next&&spec.ammo?towerAmmo(b.level+1):0;
    const extra=ammo?'，补满 '+ammo+' 发弹药':
      b.type==='core'&&Fortress.storage?'，建材上限升至 '+Fortress.storage[b.level]:'';
    set($('labEffect'),next?'修满耐久至 '+spec.hp[b.level]+extra+'。三级解锁专精。':
      (b.spec?'已部署。':'确认后无法切换。')+'专精后每次修复消耗 2 建材。');
    const name=b.spec?'已经专精':next?'升级工事':current?'确认专精':'先选路线';
    labAction(!!result?.ok,name,result?.reason&&!b.spec?result.reason:'每座工事独立选择 · 消耗全队共享建材');
  }
  function renderLab(b){
    const c=state.camp;
    const day=c.phase==='day';
    const crisis=c.core&&c.core.hp<c.core.maxHp*.35;
    lab.classList.toggle('danger',!day||!!c.bossNight||!!crisis);
    set($('labTime'),(day?'白昼 ':c.phase==='dusk'?'黄昏 ':'夜间 ')+Math.ceil(c.left)+'s');
    set($('labRisk').querySelector('b'),'进化 '+c.evolution+' 阶');
    $('labRisk').querySelector('i').style.setProperty('--level',c.evolution*20+'%');
    set($('labRisk').querySelector('span'),crisis?'核心告急 · 耐久 '+Math.ceil(c.core.hp)+'/'+c.core.maxHp:
      c.bossNight?'暴君之夜 · 当心重击':
      '第 '+state.wave+' 夜 · '+(5-state.wave%5)+' 夜后暴君来袭');
    if(screenMode==='tech')renderTech();
    else if(b)renderRoute(b);
    else dismissLab();
  }

  function info(title,hint,invalid=false) {
    const recent=state.t<noticeUntil;
    set($('buildTitle'),title);
    set($('buildHint'),recent?notice:hint);
    $('buildInfo').classList.toggle('blocked',invalid||recent);
  }
  function deny(reason){
    $('tip').hidden=true;
    notice=reason;
    noticeUntil=state.t+1.4;
    refresh();
  }
  function choose(type) {
    if(type!=='core'&&!state.camp.core)return;
    plan=type;
    drag=null;
    selected=null;
    scrapUntil=noticeUntil=0;
    hover=null;
    refresh();
  }
  function close(){
    if(!open())return;
    if(screenMode)hideLab();
    drag=hover=preview=selected=null;
    dock.hidden=true;
    play.classList.remove('constructing');
    toggleButton.setAttribute('aria-expanded','false');
  }
  function toggle(){
    if(open()){close();return}
    if(!capable())return;
    controls.clearControls();
    $('tip').hidden=true;
    dock.hidden=false;
    play.classList.add('constructing');
    toggleButton.setAttribute('aria-expanded','true');
    choose(state.camp.core?'wall':'core');
  }
  function issue(op,point) {
    if(me.buildCd>0){deny('施工间隔 · 稍后再点');return}
    const result=check(op,point);
    if(!result.ok){deny(result.reason);return}
    if(op==='scrap'&&state.t>=scrapUntil){
      scrapUntil=state.t+2.5;
      refresh();
      return;
    }
    noticeUntil=scrapUntil=0;
    controls.tap({build:{op,x:result.x,y:result.y}});
  }
  function maintain(op) {
    if(!capable()||!open())return;
    if(op==='upgrade'&&state.camp.endless){openLab('route');return}
    const site=selectedSite();
    if(site)issue(op,site);
  }
  function inspect(b) {
    preview={x:b.x,y:b.y,type:b.type,valid:true,selected:true};
    const data=Fortress.specs[b.type], hp=Math.ceil(b.hp)+'/'+b.maxHp;
    const armed=b.type==='tower', base=b.type==='core';
    const endless=state.camp.endless;
    const level=base&&!endless?'':' '+levels[b.level];
    const title=(b.spec?data.branches[b.spec].name:data.name)+level+' · '+hp+(armed?' · '+b.ammo+'/'+b.capacity+' 发':'');
    let hint=base?'核心可用建材修复 · 无法移动':b.level<3?
      '升级后耐久 '+data.hp[b.level]+(armed?' · 弹量 '+data.ammo[b.level]:' · 自动修满'):'已达最高等级';
    const far=Math.hypot(me.x-b.x,me.y-b.y)>Fortress.REACH;
    if(endless){
      if(b.spec)hint=data.branches[b.spec].desc;
      else if(b.level===3)hint='选专精 · '+data.branches.specA.name+' / '+data.branches.specB.name;
      else hint='升级后耐久 '+data.hp[b.level]+' · 三级选专精';
      if(b.acid)hint='工事遭腐蚀 · 尽快修复';
      if(b.jam)hint='机枪塔被干扰 · 标记干扰者';
    }
    if(armed&&!b.acid&&!b.jam){
      if(!b.ammo)hint='弹箱已空 · 点装弹恢复火力';
      else if(state.camp.phase!=='night')hint='白天待机 · 入夜自动射击';
      else hint='夜间警戒 · 只能击中视野内目标';
    }
    if(far)hint='走近一些再施工';
    else if(state.t<scrapUntil)hint='再按一次拆除以确认';
    info(title,hint,far||state.t<scrapUntil);
    for(const button of work){
      const op=button.dataset.work;
      button.hidden=base&&op!=='repair'&&!(endless&&op==='upgrade')||op==='reload'&&!armed;
      if(button.hidden)continue;
      if(op==='upgrade'){
        const specialized=endless&&b.level>=3;
        set(button.querySelector('b'),specialized?b.spec?'路线':'专精':'升级');
        button.querySelector('use').setAttribute('href',specialized?'#i-branch':'#i-upgrade');
        if(endless){
          button.disabled=false;
          set(button.querySelector('small'),specialized?b.spec?'已选':'二选一':price(data.cost[b.level]));
          button.title='查看升级与专精路线';
          continue;
        }
      }
      const result=check(op,b);
      const deleting=op==='scrap'&&state.t<scrapUntil;
      button.disabled=!result.ok;
      button.classList.toggle('confirm',deleting);
      if(op==='scrap')set(button.querySelector('b'),deleting?'确认':'拆除');
      const cost=op==='scrap'&&result.ok?'返 '+(-result.cost):result.ok||result.cost?price(result.cost):
        op==='upgrade'?'满级':op==='scrap'?state.camp.phase==='night'?'夜禁':far?'太远':'队友':'已满';
      set(button.querySelector('small'),cost);
      button.title=result.reason||button.querySelector('b').textContent+' · '+cost;
    }
  }
  function blueprints() {
    const camp=state.camp,ready=!!camp.core,manage=ready&&plan==='core';
    const data=Fortress.specs[plan];
    for(const button of plans){
      const type=button.dataset.plan;
      const spec=Fortress.specs[type];
      const manageButton=type==='core'&&ready;
      button.disabled=!ready&&type!=='core';
      button.setAttribute('aria-pressed',type===plan);
      button.classList.toggle('short',spec.cost[0]>camp.materials);
      if(type==='core')set(button.querySelector('b'),manageButton?'管理':'核心');
      set(button.querySelector('small'),manageButton?'点选':price(spec.cost[0]));
      button.title=manageButton?'选中已有工事进行维护':spec.name+' · '+spec.hp[0]+' 耐久 · '+descriptions[type];
    }
    const pos=hover&&Art.ground(hover.x,hover.y);
    // The client stores grid centres, not screen coordinates, for a selected
    // building. A blueprint, on the other hand, follows the camera and cursor.
    const result=pos&&check(plan,pos);
    preview=null;
    if(result?.building){
      const b=result.building;
      preview={x:b.x,y:b.y,type:b.type,valid:true,selected:true};
      info(Fortress.specs[b.type].name+' · '+Math.ceil(b.hp)+'/'+b.maxHp,'点选工事进行维护');
      return;
    }
    if(manage){info('管理工事','点工事升级、修复、装弹或拆除');return}
    if(result)preview={x:result.x,y:result.y,type:plan,valid:result.ok,selected:false};
    const title=data.name+' · '+data.hp[0]+' 耐久'+(data.ammo?' · '+towerAmmo(1)+' 发':'');
    const invalid=result&&!result.ok;
    const hint=invalid?result.reason:!ready?'点空地安放 · 不可迁移':result?
      '点空地连建 · 点工事维护':descriptions[plan];
    info(title,hint,invalid);
  }
  function refresh() {
    if(!open())return;
    const camp=state.camp;
    dock.style.setProperty('--building',Math.min(1,(me.buildCd||0)/.22));
    set($('buildBalance').querySelector('b'),inventory(camp));
    const b=selectedSite();
    if(screenMode){renderLab(b);return}
    if(!b)selected=null;
    $('blueprints').hidden=!!b;
    $('buildActions').hidden=!b;
    if(b)inspect(b);
    else blueprints();
  }
  function update(s,p){
    const hadCore=!!state?.camp?.core;
    state=s;me=p;
    toggleButton.hidden=!s.camp;
    labButton.hidden=!s.camp?.endless;
    if(!labButton.hidden){
      labButton.disabled=!p.hp||s.phase!=='playing';
      set($('dataCount'),s.camp.data);
      labButton.classList.toggle('researchable',!!s.camp.core&&!!researchable());
    }
    if(!s.camp){close();return}
    toggleButton.disabled=!p.hp||s.phase!=='playing';
    set($('materialCount'),s.camp.materials);
    toggleButton.classList.toggle('placeCore',!s.camp.core);
    if(toggleButton.disabled){close();return}
    if(open()&&!hadCore&&s.camp.core)choose('wall');
    else refresh();
  }
  function key(e){
    if(!capable()||!$('atlas').hidden||!$('pack').hidden||e.metaKey||e.ctrlKey||e.altKey)return false;
    const k=e.code;
    if(k==='KeyN'&&state.camp.endless){
      e.preventDefault();
      if(!e.repeat){
        if(screenMode)dismissLab();
        else openLab('tech');
      }
      return true;
    }
    if(screenMode){
      if(k==='Tab'){
        const buttons=[...lab.querySelectorAll('button:enabled')].filter(b=>b.offsetWidth);
        const here=buttons.indexOf(document.activeElement);
        const next=(here+(e.shiftKey?-1:1)+buttons.length)%buttons.length;
        buttons[next]?.focus({preventScroll:true});
        e.preventDefault();
        return true;
      }
      if(k==='Enter'||k==='Space')return true;
      e.preventDefault();
      if(!e.repeat&&k==='Escape')dismissLab();
      if(!e.repeat&&k==='KeyK'){hideLab();refresh()}
      return true;
    }
    if(k==='KeyK'){
      e.preventDefault();
      if(!e.repeat)toggle();
      return true;
    }
    if(!open())return false;
    const blueprint=/^Digit[1-4]$/.test(k)&&plans[Number(k.at(-1))-1];
    const op=({KeyR:'repair',KeyI:'upgrade',KeyL:'reload'})[k];
    if(k!=='Escape'&&!blueprint&&!(op&&selected!=null))return false;
    e.preventDefault();
    if(e.repeat)return true;
    if(k==='Escape')close();
    else if(blueprint)blueprint.click();
    else maintain(op);
    return true;
  }

  // Leave contacts on both visible sticks to the game's normal controls.
  // A separate pointer can drag the construction preview and release to place.
  function onStick(e) {
    if(e.pointerType==='mouse')return false;
    for(const id of ['move','fire']){
      const rect=$(id).getBoundingClientRect();
      if(rect.width&&Math.hypot(e.clientX-rect.x-rect.width/2,e.clientY-rect.y-rect.height/2)<rect.width*.54)return true;
    }
    return false;
  }
  const overUI=node=>!!node?.closest('button,#hud,#crew,#buildDock,#crisis');
  const screen=e=>({x:e.clientX,y:e.clientY});
  const stop=e=>{e.preventDefault();e.stopImmediatePropagation()};
  function start(e){
    if(screenMode){
      if(!e.target.closest('button')){
        stop(e);
        if(e.target===lab)dismissLab();
      }
      return;
    }
    if(!open()||!capable()||e.button!==0||e.target.closest('button')||onStick(e))return;
    stop(e);
    if(drag!==null||overUI(e.target))return;
    $('tip').hidden=true;
    drag=e.pointerId;
    hover=screen(e);
    noticeUntil=0;
    play.setPointerCapture(e.pointerId);
    refresh();
  }
  function move(e){
    if(!open()||!capable()||screenMode)return;
    if(drag!==null&&drag!==e.pointerId)return;
    if(drag===null&&e.pointerType!=='mouse')return;
    hover=overUI(e.target)?null:screen(e);
    if(drag!==null)stop(e);
    if(selected==null)refresh();
  }
  function end(e){
    if(drag!==e.pointerId)return;
    drag=null;
    hover=null;
    if(e.type!=='pointerup'||!open()||!capable())return;
    stop(e);
    const target=document.elementFromPoint(e.clientX,e.clientY);
    if(!target||overUI(target)||onStick(e))return;
    const pos=Art.ground(e.clientX,e.clientY);
    if(!pos)return;
    const result=check(plan,pos);
    if(result.building){
      selected=result.building.id;
      scrapUntil=noticeUntil=0;
    }else if(selected!==null){
      selected=null;
    }else if(plan==='core'&&state.camp.core){
      deny('请点选已有工事');
    }else{
      issue(plan,pos);
    }
    refresh();
  }
  function bind(api){
    Object.assign(controls,api);
    toggleButton.onclick=toggle;
    labButton.onclick=()=>openLab('tech');
    $('labClose').onclick=dismissLab;
    $('labConfirm').onclick=confirmLab;
    $('closeBuild').onclick=close;
    $('backPlans').onclick=()=>choose(plan);
    for(const b of plans)b.onclick=()=>{
      $('tip').hidden=true;
      choose(b.dataset.plan);
    };
    for(const b of work)b.onclick=()=>maintain(b.dataset.work);
    play.addEventListener('pointerdown',start,true);
    play.addEventListener('pointermove',move,true);
    for(const name of ['pointerup','pointercancel','lostpointercapture'])play.addEventListener(name,end,true);
    play.addEventListener('mousedown',e=>{
      if(!open()||e.target.closest('button'))return;
      stop(e);
      if(e.button===2)close();
    },true);
    window.addEventListener('blur',close);
  }
  window.BuildUI={bind,open,toggle,close,key,update,get preview(){return preview}};
})();
