// Shared by the offline simulator and the LAN client. All rewards, prices
// and unlocks are checked again by the simulation or the host.
;(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const set=(el,v)=>{if(el.textContent!==String(v))el.textContent=v};
  const node=(tag,v)=>{const el=document.createElement(tag);if(v!=null)set(el,v);return el};
  const two=n=>String(n).padStart(2,'0');
  const items=Career.items;
  const badges=['未制作','I','II','III'];
  let profile=Career.fresh(),callbacks,selected,tab,options={},nearby;
  function bind(api){
    callbacks=api;
    $('armTab').onclick=()=>show('gear');
    $('routeTab').onclick=()=>show('route');
    $('upgradeGear').onclick=()=>api.spend('upgrade',selected);
    $('equipGear').onclick=()=>api.spend('equip',selected);
    $('openChest').onclick=()=>{
      if(nearby&&!nearby.armed)api.tap({chest:nearby.id});
    };
    set($('careerSave'),api.offline?'离线档案保存在当前浏览器，与联机进度分开。':'档案由局域网主机保存。下次请用同一浏览器和地址，清除网站数据会丢失档案凭证。');
  }
  function lobby(p,opts){
    profile=p;options=opts;
    $('careerHome').disabled=!opts.ready;
    set($('homeLevel'),'LV.'+two(Career.level(p)));
    const stage=Campaign.stages[opts.id]||Campaign.stages[0];
    $('sortieHome').hidden=!opts.survival;
    $('modeDuration').hidden=opts.survival;
    set($('sortieHome'),'关卡 · '+stage.name+'  ›');
    set(document.querySelector('[data-mode=survival] small'),opts.id?two(opts.id)+' '+stage.name:'潜入 · 护送');
    if(!$('careerPanel').hidden)draw();
  }
  function show(which,reset=false){
    if(reset||!selected)selected=profile.equipped;
    tab=which;draw();
  }
  function draw(){
    const p=profile,lv=Career.level(p),base=Career.xpFor(lv),next=Career.xpFor(lv+1);
    set($('rankLevel'),'LV.'+two(lv));
    set($('rankXP'),lv===30?'战员满级':(p.xp-base)+' / '+(next-base)+' XP');
    $('rankBar').style.width=(lv===30?100:(p.xp-base)*100/(next-base))+'%';
    set($('rankCash'),p.credits+' 补给券');
    set($('careerRecord'),'撤离 '+p.wins+'　过章 '+p.chapters+'　开箱 '+p.chests);
    const routes=tab==='route';
    $('armTab').setAttribute('aria-pressed',!routes);
    $('routeTab').setAttribute('aria-pressed',routes);
    $('armView').hidden=routes;$('routeView').hidden=!routes;
    if(routes){
      $('routeView').replaceChildren(...Campaign.stages.map((stage,id)=>{
        const btn=node('button'),copy=node('div'),ok=Campaign.allowed(p,id),active=id===options.id&&options.survival;
        btn.dataset.sortie=id;
        btn.setAttribute('aria-pressed',active);
        copy.append(node('b',stage.name),node('span',stage.desc),node('small',stage.rule));
        btn.append(node('strong',id?two(id):'∞'),copy,node('em',active?'已选择':!ok?'未解锁':id&&id<=p.cleared?'已通关':'选择 ›'));
        btn.disabled=!ok||!options.lead||!options.ready||options.restoring;
        btn.onclick=()=>callbacks.select(id);
        return btn;
      }));
      set($('armHint'),!options.lead?'由队长选择关卡，队员可跟队进入尚未解锁的区域。':'每关五章。整队撤离可解锁下一关。选择关卡会切换为「绝境搜救」，加入现有小队时跟随队长。');
      return;
    }
    $('armList').replaceChildren(...Object.entries(items).map(([id,item])=>{
      const btn=node('button'),icon=node('i'),name=node('div'),rank=p.gear[id];
      btn.dataset.gear=id;
      btn.setAttribute('aria-pressed',selected===id);
      GearArt.icon(icon,id);
      name.append(node('b',item.name),node('small',lv<item.unlock?'LV.'+two(item.unlock)+' 解锁':rank?item.stats[rank-1]:'可制作'));
      btn.append(icon,name,node('em',id===p.equipped?'出战':rank?badges[rank]:''));
      btn.onclick=()=>{selected=id;draw()};
      return btn;
    }));
    const k=selected,item=items[k],rank=p.gear[k],cost=Career.price(p,k),locked=lv<item.unlock;
    GearArt.icon($('armIcon'),k);
    set($('armName'),item.name);
    set($('armNote'),locked?'LV.'+two(item.unlock)+' 解锁':(p.equipped===k?'已装备  /  ':'')+badges[rank]);
    set($('armDesc'),item.desc);
    $('armStats').replaceChildren(...item.stats.map((text,i)=>{
      const li=node('li');li.append(node('b',badges[i+1]),node('span',text));
      li.classList.toggle('active',i<rank);return li;
    }));
    set($('equipGear'),k===p.equipped?'已出战':'装备');
    set($('upgradeGear'),locked?'等级不足':!cost?'已满级':(rank?'升级':'制作')+' · '+cost+' 券');
    const blocked=!options.ready||options.restoring;
    $('equipGear').disabled=blocked||!rank||k===p.equipped;
    $('upgradeGear').disabled=blocked||locked||!cost||cost>p.credits;
    set($('armHint'),options.restoring?'本次续玩沿用存档中的出战装备。':'每人带一件装备，每升 5 级生命上限 +2，最高 30 级。任务宝箱全队共享，每章保住新券的一半，余款撤离带回。无尽每五夜结清。');
  }
  function update(s,p){
    nearby=Career.nearby(s,p);
    const btn=$('openChest'),b=nearby;
    btn.hidden=!b||BuildUI.open()||Hud.expanded()||!$('pack').hidden;
    if(!btn.hidden){
      btn.disabled=b.armed;
      set(btn.querySelector('span'),(b.armed?b.crew<b.need?'等队友':'解锁中':'开'+b.name)+'  '+Math.min(b.crew,b.need)+'/'+b.need+' · '+b.left+'s');
      btn.style.setProperty('--fill',100*b.progress+'%');
    }
    const r=p.run;
    $('runGear').hidden=!r;
    if(r&&!$('pack').hidden)set($('runGear'),items[r.gear].name+' '+badges[r.rank]+'　+'+r.xp+' XP　入库 '+r.banked+' 券 · 携带 '+r.cargo+' 券'+(r.bonus?'　'+r.bonus:''));
  }
  function results(p){
    const r=p?.run,el=$('runHaul');
    el.hidden=!r;
    if(r)set(el,'LV.'+two(r.level)+'　+'+r.xp+' XP　团队奖励宝箱 '+r.chests+'　补给券到账 '+r.banked+' 张'+(r.lost?'　遗失 '+r.lost+' 券':''));
  }
  window.CareerUI={bind,lobby,show,update,results};
})();
