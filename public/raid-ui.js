// The workbench is a view over the latest private inventory. All mutations
// originate in Raid.trade (host or solo). The field pack only sends intents.
;(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const words={all:'全部',gun:'枪械',mod:'配件',supply:'物资',valuable:'贵重品'};
  const tier=['','制式','精选','军规','首领战利品'];
  const itemOf=i=>Raid.items[i.key];
  const hasGun=i=>i&&itemOf(i).type==='gun';
  const num=n=>Number(n||0).toLocaleString('en-US');
  const cash=v=>num(v)+' 港币';
  const number=n=>String(n).padStart(2,'0');
  const initials={lynx:'LX 04',nova:'NV 12',saw:'SW 52',rail:'RL 15',frag:'FG 10'};
  const owned=()=>[...stock.load,...stock.stash];
  const fromBag=id=>stock.load.some(i=>i.id===id);
  const modOf=(gun,slot)=>gun.mods.find(k=>Raid.items[k].slot===slot);
  const shop=()=>Object.keys(Raid.items).filter(k=>Raid.items[k].buy).map(key=>({
    key,id:'shop:'+key,...(Raid.guns[key]?{mods:[],rounds:Raid.guns[key].mag}:{})
  }));
  let api,stock,ready,revision,tab,focus,filter,slot,part,confirm,pending,warning,stamp,selling;
  let fieldState,fieldPlayer,near=[],marked,fieldKey,pickId;
  const fieldActive=()=>$('raidPack')&&!$('raidPack').hidden;
  function el(tag,cls,text){
    const n=document.createElement(tag);
    if(cls)n.className=cls;
    if(text!=null)n.textContent=text;
    return n;
  }
  function row(cls,...children){
    const n=el('div',cls);
    n.append(...children.filter(Boolean));
    return n;
  }
  function button(cls,text,click,disabled=false){
    const b=el('button',cls,text);b.type='button';
    b.disabled=!!disabled;
    b.onclick=()=>{if(!b.disabled){api.sound?.('click');click()}};
    return b;
  }
  function mark(b,on){
    b.setAttribute('aria-pressed',on?'true':'false');
    return b;
  }
  function pic(i){
    return RaidModel.icon(el('i','rkPic'),i);
  }
  function gauge(list){
    const used=Raid.used(list),bar=el('div','rkGauge');
    bar.setAttribute('aria-label','已装 '+used+' 格，共 '+Raid.capacity+' 格');
    for(let i=0;i<Raid.capacity;i++)bar.append(el('i',i<used?'on':''));
    return bar;
  }
  function bind(handlers){
    api=handlers;
    $('raidPanel').innerHTML=
      '<div class="rkHeader"><nav id="rkNav" aria-label="仓库分区"></nav><div id="rkCash"></div></div>'+
      '<div class="rkBody"><div class="rkStock"><div id="rkLoad"></div><div id="rkFilter"></div><div id="rkList"></div></div>'+
      '<div id="rkInspect"><div id="rkTitle"></div><div id="rkStage"><div id="rkMesh"></div><small id="rkAngle"></small></div>'+
      '<div id="rkDetails"></div><div id="rkActions"></div></div></div>'+
      '<div class="rkFooter"><span id="rkMessage" role="status"></span><span id="rkRecord"></span></div>';
    $('raidField').innerHTML=
      '<div id="raidQuick" hidden></div><section id="raidPack" aria-label="行动背包" hidden>'+
      '<div id="rkBagHead"></div><div id="rkCarry"></div><div id="rkBagBody"><div id="rkNearby"></div><div id="rkPockets"></div></div>'+
      '<div id="rkBagInspect"></div></section>';
    const obs=new MutationObserver(()=>{
      if($('raidPanel').hidden){
        RaidModel.finish();stamp=null;confirm=null;
      }
    });
    obs.observe($('raidPanel'),{attributes:true,attributeFilter:['hidden']});
    // Mobile emulation and some touch browsers delegate presses to the
    // movement surface in a parent listener. Never let an inventory tap fire.
    for(const ev of ['pointerdown','pointerup','pointermove','mousedown','mouseup']){
      $('raidField').addEventListener(ev,e=>e.stopPropagation());
    }
  }
  function lobby(profile,opts={}){
    const data=profile?.raid||Raid.fresh(),next=JSON.stringify(data);
    const changed=revision!==next||ready!==!!opts.ready;
    stock=data;ready=!!opts.ready;
    if(revision!==next){confirm=null;pending=null}
    revision=next;
    if(changed&&!$('raidPanel').hidden)draw();
  }
  function show(which='stash'){
    slot='optic';part=null;confirm=null;filter='all';warning='';stamp='';selling=false;
    tab=['gunsmith','market'].includes(which)?which:'stash';
    const candidates=owned();
    focus=tab==='market'?shop()[0]?.id:candidates.find(hasGun)?.id||candidates[0]?.id;
    if(tab==='gunsmith'&&!candidates.some(hasGun))focus=null;
    draw(true);
  }
  function message(text,ok=true){
    pending=null;
    warning=text||'';
    $('rkMessage').classList.toggle('rkDanger',!ok);
    if(!$('raidPanel').hidden)draw();
  }
  function trade(cmd){
    if(!ready||pending)return;
    confirm=null;
    const token=pending={};
    warning='正在核对库存…';
    draw();
    api.trade(cmd);
    setTimeout(()=>{if(pending===token)message('等待主机响应，请检查连接',false)},4100);
  }
  function costAction(title,cmd,cls='',disabled=false){
    const btn=button(cls,title,()=>trade(cmd),disabled||!ready||!!pending);
    btn.dataset.action=cmd.action;
    return btn;
  }
  function switchView(which,id,category='all'){
    tab=which;filter=category;focus=id;selling=false;
    warning='';confirm=null;part=null;slot='optic';
    draw(true);
  }
  function select(id){
    focus=id;confirm=null;warning='';part=null;
    draw();
  }
  function toSmith(gun,attachment){
    const selected=gun||owned().find(hasGun);
    if(!selected){switchView('market',null,'gun');return}
    focus=selected.id;part=attachment?.id;tab='gunsmith';filter='all';
    slot=attachment?itemOf(attachment).slot:'optic';
    warning='';confirm=null;
    draw(true);
  }
  function card(item,onClick,tag='',selected=false){
    const d=itemOf(item),name=d.name;
    const b=mark(button('rkCard',null,onClick),selected);
    b.dataset.item=item.id;b.dataset.type=d.type;b.dataset.tier=d.tier;
    b.setAttribute('aria-label',[name,tag].filter(Boolean).join(' · '));
    b.append(pic(item),el('span',null,name));
    if(tag)b.append(el('em',null,tag));
    else if(hasGun(item))b.append(el('em',null,item.rounds+' / '+Raid.stats(item).mag));
    return b;
  }
  function group(name,right){
    return row('rkGroup',el('strong',null,name),el('span',null,right));
  }
  function listHeader(){
    const count=Raid.used(stock.load);
    const head=group('出战背包',count+' / '+Raid.capacity+' 格');
    const parts=stock.load.map(i=>card(i,()=>select(i.id),'',focus===i.id));
    $('rkLoad').replaceChildren(head,gauge(stock.load),parts.length?row('rkGrid rkLoaded',...parts):
      el('div','rkEmpty','空包出发时仍有职业武器。'));
  }
  function filters(){
    const nav=$('rkFilter'),market=tab==='market';
    const types=Object.keys(words).filter(k=>k!=='valuable'||!market||selling);
    const tradeMode=flag=>{
      selling=flag;filter='all';focus=null;confirm=null;warning='';draw(true);
    };
    nav.replaceChildren(market?row('rkMerchant',
        mark(button(null,'购入装备',()=>tradeMode(false)),!selling),
        mark(button(null,'出售库存',()=>tradeMode(true)),selling)):
      group('安全仓库',stock.stash.length+' 件'),
      row('rkCategories',...types.map(k=>mark(button(null,words[k],()=>{
        filter=k;focus=null;confirm=null;warning='';draw(true);
      }),k===filter))));
  }
  function draw(resetScroll=false){
    const all=owned(),market=tab==='market',smith=tab==='gunsmith';
    const list=$('rkList'),scroll=resetScroll?0:list.scrollTop;
    const loaded=$('rkLoad'),loadScroll=resetScroll?0:loaded.querySelector('.rkLoaded')?.scrollTop||0;
    $('rkMessage').classList.toggle('rkDanger',!!confirm||(!ready&&!pending)||!!warning&&$('rkMessage').classList.contains('rkDanger'));
    const nav=$('rkNav');
    nav.replaceChildren(...[['stash','仓库配装'],['gunsmith','改枪台'],['market','交易所']].map(([id,label])=>{
      const b=mark(button(null,label,()=>switchView(id,id==='gunsmith'&&all.some(g=>g.id===focus&&hasGun(g))?focus:null)),id===tab);
      b.dataset.raidTab=id;return b;
    }));
    $('rkRecord').textContent='撤离 '+stock.escaped+' 次　运回 '+stock.found+' 件';
    $('rkCash').replaceChildren(el('span',null,'港币'),el('b',null,num(stock.cash)));
    $('raidPanel').dataset.section=tab;
    const candidates=market&&!selling?shop():smith?all.filter(hasGun):stock.stash;
    const rows=candidates.filter(i=>filter==='all'||itemOf(i).type===filter);
    const selected=(!market&&!smith?all:candidates).find(v=>v.id===focus)||rows[0]||(!smith&&!market&&filter==='all'?stock.load[0]:null);
    focus=selected?.id;
    loaded.hidden=market||smith;
    if(!loaded.hidden){
      listHeader();
      const carried=loaded.querySelector('.rkLoaded');
      if(carried)carried.scrollTop=loadScroll;
    }
    if(smith)$('rkFilter').replaceChildren(group('选择枪械',rows.length+' 把'));
    else filters();
    const listCards=rows.map(i=>card(i,()=>select(i.id),market?cash(selling?Raid.value(i):itemOf(i).buy):smith&&fromBag(i.id)?'出战':'',focus===i.id));
    list.replaceChildren(listCards.length?row('rkGrid',...listCards):
      row('rkEmpty',el('span',null,smith?'还没有枪械':'此分类暂无库存'),
        button('rkLink','前往交易所  ›',()=>switchView('market',null,smith?'gun':filter==='valuable'?'all':filter))));
    if(smith&&selected)attachmentList(list,selected);
    list.scrollTop=scroll;
    if(selected)inspect(selected);
    else empty();
    $('rkMessage').textContent=confirm?'出售包含已安装的所有配件，再点一次确认。':
      !ready?'当前无法调整装备，请在出发前整备。':warning||
      (smith?'选择槽位预览配件。替换的配件自动回仓。':market?(selling?'只收购仓库物品。枪械按剩余弹量和已安装配件估价。':'购入物品后，在「仓库配装」中放入出战背包。'):
       '搜打撤出发时扣除携带物品。活着进入撤离圈才能带回，死亡时全部掉落。');
  }
  function attachmentList(list,gun){
    const mounted=modOf(gun,slot);
    list.append(group('适用'+Raid.slots[slot],'选择后预览'));
    const section=el('div','rkModList');
    for(const [key,d] of Object.entries(Raid.items)){
      if(d.slot!==slot)continue;
      const ownedMod=stock.stash.find(i=>i.key===key);
      const label=mounted===key?'已安装':ownedMod?'仓库 '+stock.stash.filter(i=>i.key===key).length:cash(d.buy);
      const b=mark(button('rkPart',null,()=>{
        part=mounted===key?null:ownedMod?.id||'shop:'+key;warning='';draw();
      }),mounted===key&&!part||(!!part&&(part===ownedMod?.id||part==='shop:'+key)));
      b.dataset.mod=key;
      b.append(pic(key),row('rkCopy',el('b',null,d.name),el('small',null,d.desc)),el('em',null,label));
      section.append(b);
    }
    list.append(section);
  }
  function empty(){
    for(const id of ['rkTitle','rkDetails','rkActions'])$(id).replaceChildren();
    $('rkStage').hidden=true;
    $('rkTitle').append(el('h3',null,'空置储位'));
    $('rkDetails').append(el('p',null,'在交易所选购装备，或带职业武器进入战区，搜刮后撤离。'));
    $('rkActions').append(button('rkCTA','前往交易所',()=>switchView('market',null,'gun')));
  }
  function stats(base,preview){
    const meter=el('div','rkMetrics');
    const now=Raid.stats(preview),prev=Raid.stats(base);
    for(const [label,read] of [['伤害',s=>s.damage],['射速 / 分',s=>Math.round(60/s.interval)],
       ['锁定射程',s=>s.range],['弹容量',s=>s.mag]]){
      const v=read(now),delta=v-read(prev);
      const mark=delta?el('small',delta>0?'rkPlus':'rkDanger',(delta>0?'+':'')+delta):null;
      meter.append(row('',el('span',null,label),el('strong',null,v),mark));
    }
    return meter;
  }
  function inspect(item){
    const d=itemOf(item),smith=tab==='gunsmith',market=tab==='market',loaded=!market&&fromBag(item.id);
    const details=$('rkDetails'),actions=$('rkActions'),title=$('rkTitle');
    details.replaceChildren();actions.replaceChildren();
    const candidate=smith&&part&&(stock.stash.find(i=>i.id===part)||shop().find(i=>i.id===part));
    const preview=candidate?{...item,mods:[...item.mods.filter(k=>Raid.items[k].slot!==slot),candidate.key]}:item;
    const tag=market?selling?'收购':'待购':loaded?'出战':'库存';
    const desc=initials[item.key]||item.key.toUpperCase();
    title.dataset.tier=d.tier;
    title.replaceChildren(row('rkCopy',el('small',null,[tag,desc,tier[d.tier]].join('   /   ')),el('h3',null,d.name)),
      row('rkPrice',el('small',null,d.size+' 格'),el('b',null,cash(market&&!selling?d.buy:Raid.value(item)))));
    const stage=$('rkStage'),art=$('rkMesh');
    stage.hidden=false;
    const id=[preview.key,...preview.mods||[]].join('/');
    if(d.type==='gun'){
      details.append(stats(item,preview));
      const bullets=item.rounds+' / '+Raid.stats(preview).mag+' 发';
      details.append(el('p',null,bullets+'　'+(candidate?itemOf(candidate).desc:d.desc)));
      if(!market){
        const sockets=el('div','rkSockets');
        for(const [k,label] of Object.entries(Raid.slots)){
          const mod=modOf(preview,k),current=smith&&slot===k;
          const n=mark(button('rkSocket',null,()=>{
            const entering=tab!=='gunsmith';
            tab='gunsmith';filter='all';slot=k;part=null;confirm=null;warning='';draw(entering);
          }),current);
          n.dataset.slot=k;
          n.append(mod?pic(mod):el('i','rkSocketPlus','+'),
            row('rkCopy',el('small',null,label+(current&&candidate?' / 预览':'')),el('b',null,mod?Raid.items[mod].name:'空槽')));
          sockets.append(n);
        }
        details.append(sockets);
      }
    }else{
      details.append(el('p',null,d.desc));
      if(d.type==='mod')details.append(el('p','rkFaint','通用配件　/　'+Raid.slots[d.slot]+'槽'));
    }
    if(market&&!selling){
      const sent=stock.stash.find(i=>i.key===item.key);
      actions.append(button(null,sent?'查看库存':'返回仓库',()=>switchView('stash',sent?.id)));
      actions.append(costAction(stock.cash<d.buy?'差 '+cash(d.buy-stock.cash):'买入  '+cash(d.buy),
        {action:'buy',key:item.key},'rkCTA',stock.cash<d.buy));
    }else if(smith){
      const old=modOf(item,slot);
      if(candidate){
        actions.append(button(null,'取消预览',()=>{part=null;draw()}));
        if(candidate.id.startsWith('shop:')){
          actions.append(button('rkCTA','去购买  '+cash(itemOf(candidate).buy),()=>switchView('market',candidate.id,'mod')));
        }else{
          const discard=Math.max(0,item.rounds-Raid.stats(preview).mag);
          actions.append(costAction((old?'替换配件':'安装配件')+(discard?' · 损失 '+discard+' 发':''),{action:'fit',id:item.id,mod:candidate.id},'rkCTA'));
        }
      }else{
        if(old){
          const discard=old==='drum'?Math.max(0,item.rounds-Raid.guns[item.key].mag):0;
          actions.append(costAction('拆下'+Raid.slots[slot]+(discard?' · 损失 '+discard+' 发':''),
            {action:'strip',id:item.id,slot}));
        }
        actions.append(button('rkCTA','返回配装',()=>switchView('stash',item.id)));
      }
    }else{
      const sell=button(confirm===item.id?'rkWarn':'rkSale',confirm===item.id?'确认出售':'出售',()=>{
        if(confirm===item.id)return trade({action:'sell',id:item.id});
        confirm=item.id;draw();
      },!ready||pending);
      sell.dataset.action='sell';
      actions.append(sell);
      if(market){
        actions.append(button(null,'查看库存',()=>switchView('stash',item.id)));
      }else if(d.type==='gun'){
        const cost=Raid.refill(item);
        if(cost)actions.append(costAction('补满 '+cash(cost),{action:'refill',id:item.id},'',stock.cash<cost));
        actions.append(button(null,'改枪',()=>toSmith(item)));
      }
      if(!market&&d.type==='mod'){
        actions.append(button('rkCTA',owned().some(hasGun)?'选择改装枪械':'购买枪械',()=>toSmith(null,item)));
      }else if(!market&&d.type!=='valuable'){
        const clash=!loaded&&hasGun(item)&&stock.load.find(hasGun),full=!loaded&&Raid.used(stock.load)+d.size>Raid.capacity;
        if(clash)actions.append(button('rkCTA','先取下携行枪',()=>select(clash.id)));
        else actions.append(costAction(loaded?'移回仓库':full?'背包已满':'装入背包',
          {action:loaded?'unload':'load',id:item.id},'rkCTA',full));
      }
    }
    // Measure the camera after the details and buttons reclaim their rows.
    // A read in the middle of the rebuild would squash the model on mobile.
    if(stamp!==id||!art.childElementCount){
      stamp=id;
      if(d.type==='gun'||d.type==='mod')RaidModel.show(art,preview);
      else RaidModel.icon(art,preview);
    }
    $('rkAngle').textContent=(candidate?'改装预览　':'')+(art.querySelector('canvas')?'拖动旋转　360°':'物品图鉴');
  }
  function send(action,id){api.tap({raid:{action,id}})}
  function close(){
    if(!fieldActive())return false;
    $('raidPack').hidden=true;
    marked=null;fieldKey=null;
    api.clearControls?.();return true;
  }
  function reset(){
    close();
    fieldState=null;fieldPlayer=null;near=[];pickId=null;
    $('raidQuick').hidden=true;
    delete $('raidQuick').dataset.last;
    $('raidField').hidden=true;
  }
  function toggle(){
    if(close())return true;
    if(!fieldPlayer?.hp||fieldPlayer.raid?.status!=='live'||fieldState?.phase!=='playing')return false;
    api.clearControls?.();
    $('raidPack').hidden=false;
    $('raidField').hidden=false;
    marked=pickId||fieldPlayer.raid.gun;fieldKey=null;
    pack();
    return true;
  }
  function take(){
    if(!pickId||fieldActive()||!near.some(d=>d.id===pickId))return false;
    const d=near.find(d=>d.id===pickId);
    if(itemOf(d.item).size+fieldPlayer.raid.used>Raid.capacity)return toggle();
    send('take',pickId);return true;
  }
  function pack(){
    const r=fieldPlayer.raid;
    const signature=[marked,r.gun,...r.bag.map(i=>i.id+'_'+(i.rounds||0)),...near.map(d=>d.id)].join('/');
    if(fieldKey===signature)return;
    fieldKey=signature;
    const heading=$('rkBagHead');
    const old=button('rkLink','职业补给',()=>{close();api.oldPack?.()});
    old.hidden=!api.oldPack;
    const back=button('rkExit','返回战场',close);back.id='raidBack';
    heading.replaceChildren(el('strong',null,'行动背包'),el('span',null,'战斗继续'),old,back);
    $('rkCarry').replaceChildren(el('span',null,r.used+' / '+Raid.capacity+' 格'),gauge(r.bag),
      el('strong',null,'携带估价　'+cash(r.bag.reduce((v,i)=>v+Raid.value(i),0))));
    const d=near.find(x=>x.id===marked);
    const field=d?d.item:r.bag.find(x=>x.id===marked);
    if(!field&&r.bag.length+near.length){
      marked=near[0]?.id||r.bag[0].id;
      pack();return;
    }
    function choose(id){marked=id;pack()}
    function inventory(id,title,empty,cards){
      const area=$(id),last=area.querySelector('.rkGrid')?.scrollTop||0;
      const grid=row('rkGrid',...cards);
      area.replaceChildren(group(title,cards.length+' 件'),cards.length?grid:el('div','rkEmpty',empty));
      grid.scrollTop=last;
    }
    inventory('rkNearby','附近物资','靠近掉落物查看',near.map(o=>
      card(o.item,()=>choose(o.id),itemOf(o.item).size+' 格',marked===o.id)));
    inventory('rkPockets','随身物品','背包为空',r.bag.map(i=>
      card(i,()=>choose(i.id),r.gun===i.id?'携行':itemOf(i).size+' 格',marked===i.id)));
    const strip=$('rkBagInspect');
    if(!field){
      strip.replaceChildren(el('span','rkFaint','按 C 搜刮仓库，靠近物资后按 L 拾取。撤离时请亲自进入撤离区。'));
      return;
    }
    const t=itemOf(field);
    const info=hasGun(field)?field.rounds+' / '+Raid.stats(field).mag+' 发　'+
      (field.mods.map(k=>Raid.items[k].name).join(' · ')||t.desc):t.desc;
    strip.replaceChildren(row('rkCopy',el('b',null,t.name+'　'+cash(Raid.value(field))),el('small',null,info)));
    if(d){
      const noSpace=t.size+r.used>Raid.capacity;
      const b=button('rkCTA',noSpace?'容量不足':'拾取',()=>send('take',d.id),noSpace);b.dataset.action='take';
      strip.append(b);
    }else{
      const drop=button('rkSale','放下',()=>send('drop',field.id));drop.dataset.action='drop';
      strip.append(drop);
      if(t.type==='supply'||t.type==='gun'){
        const use=t.type==='supply',equipped=r.gun===field.id;
        const action=use?'use':'equip';
        const b=button('rkCTA',use?'使用':equipped?'携行中':!field.rounds?'携行空枪':'装备',
          ()=>send(action,field.id),!use&&equipped);
        b.dataset.action=action;strip.append(b);
      }
    }
  }
  function update(s,p){
    if(!p?.raid||s.mode!=='raid'||s.phase!=='playing'){
      if(fieldPlayer)reset();
      return;
    }
    fieldPlayer=p;fieldState=s;
    if(!p.hp||p.raid.status!=='live'){
      close();pickId=null;near=[];$('raidField').hidden=true;$('raidQuick').hidden=true;return;
    }
    const free=Raid.capacity-p.raid.used;
    near=Raid.nearby(s,p).sort((a,b)=>Number(itemOf(a.item).size>free)-Number(itemOf(b.item).size>free)
      ||itemOf(b.item).tier-itemOf(a.item).tier||Raid.value(b.item)-Raid.value(a.item));
    const d=near[0],quick=$('raidQuick');
    $('raidField').hidden=!d&&!fieldActive();
    quick.hidden=!d;
    pickId=d?.id;
    if(d){
      const noSpace=itemOf(d.item).size>free;
      const key=[d.id,p.raid.used,near.length].join(':');
      if(quick.dataset.last!==key){
        quick.dataset.last=key;
        const b=button('rkTake',null,take);b.id='raidTake';
        b.append(pic(d.item),el('span',null,noSpace?'背包已满':itemOf(d.item).name),el('kbd',null,'L'));
        const packButton=button('rkSee','查看 '+near.length+' 件',toggle);
        packButton.id='raidSee';
        quick.replaceChildren(b,packButton);
      }
    }
    if(fieldActive())pack();
  }
  window.RaidUI={bind,lobby,show,message,open:fieldActive,toggle,close,reset,update,take};
})();
