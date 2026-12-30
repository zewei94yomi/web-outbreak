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
  let fieldState,fieldPlayer,near=[],marked,fieldKey,pickId,survival;
  const remaining=item=>item.left==null?'':'余 '+Math.ceil(item.left*100)+'%';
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
    survival=api.read('raid-priority')==='survival';
    $('raidPanel').innerHTML=
      '<div class="rkHeader"><nav id="rkNav" aria-label="仓库分区"></nav><div id="rkCash"></div></div>'+
      '<div class="rkBody"><div class="rkStock"><div id="rkLoad"></div><div id="rkFilter"></div><div id="rkList"></div></div>'+
      '<div id="rkInspect"><div id="rkTitle"></div><div id="rkStage"><div id="rkMesh"></div><small id="rkAngle"></small></div>'+
      '<div id="rkDetails"></div><div id="rkActions"></div></div></div>'+
      '<div class="rkFooter"><span id="rkMessage" role="status"></span><span id="rkRecord"></span></div>';
    $('raidField').innerHTML=
      '<div id="raidQuick" hidden></div><section id="raidPack" aria-label="行动背包" hidden>'+
      '<div id="rkBagHead"></div><div id="rkCarry"></div><div id="rkBagBody"><div id="rkNearby"></div><div id="rkPockets"></div></div>'+
      '<div id="rkBagInspect"></div><span id="rkReceipt" hidden role="status"></span></section>';
    const note=el('span');
    note.id='rkQuickReceipt';note.hidden=true;note.setAttribute('role','status');
    $('bag').querySelector('.stockrow').append(note);
    $('raidQuick').addEventListener('wheel',e=>{
      if(!e.deltaY||fieldActive()||near.length<2)return;
      e.preventDefault();
      if(e.timeStamp<nextWheel)return;
      nextWheel=e.timeStamp+115;
      cycle(Math.sign(e.deltaY));
    },{passive:false});
    let nextWheel=0;
    const obs=new MutationObserver(()=>{
      if($('raidPanel').hidden){
        RaidModel.finish();stamp=null;confirm=null;
      }
    });
    obs.observe($('raidPanel'),{attributes:true,attributeFilter:['hidden']});
    // Mobile emulation and some touch browsers delegate presses to the
    // movement surface in a parent listener. Never let an inventory tap fire.
    // Let releases reach the window if a held shot ends over the quick row.
    for(const ev of ['pointerdown','pointermove','mousedown']){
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
    if(item.left!=null)tag=[remaining(item),tag].filter(Boolean).join(' · ');
    const b=mark(button('rkCard',null,onClick),selected);
    b.dataset.item=item.id;b.dataset.type=d.type;b.dataset.tier=d.tier;
    b.setAttribute('aria-label',[name,tag].filter(Boolean).join(' · '));
    b.append(pic(item),el('span',null,name));
    if(hasGun(item)){
      b.append(el('em',null,[tag,item.rounds+'/'+Raid.stats(item).mag+(item.mods.length?' · '+item.mods.length+' 配':'')].filter(Boolean).join(' ')));
      b.title=gunTag(item);
      b.setAttribute('aria-label',[name,tag,gunTag(item)].filter(Boolean).join(' · '));
    }else if(tag)b.append(el('em',null,tag));
    return b;
  }
  function group(name,right){
    return row('rkGroup',el('strong',null,name),el('span',null,right));
  }
  function listHeader(){
    const count=Raid.used(stock.load);
    const head=group('出战背包',count+' / '+Raid.capacity+' 格');
    const gun=stock.load.find(hasGun);
    if(gun){
      const fromClass=stock.first==='class'||!gun.rounds;
      const label=fromClass?Game.ROLES[api.role()].weapon:itemOf(gun).name;
      const choice=costAction('首发 '+label+(gun.rounds?' ⇄':''),
        {action:'first',key:fromClass?'carry':'class'},'rkFirst',!gun.rounds);
      choice.title=gun.rounds?'切换职业枪 / 携行枪':'携行枪无弹，补满后可切换';
      head.lastChild.before(choice);
    }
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
      const capacity=Raid.stats(preview).mag,after=Math.min(item.rounds,capacity);
      const bullets=item.rounds+' / '+Raid.stats(item).mag+(candidate?
        ' → '+after+' / '+capacity:'')+' 发'+(after<item.rounds?'（损失 '+(item.rounds-after)+' 发）':'');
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
      details.append(el('p',null,[remaining(item),d.desc].filter(Boolean).join(' · ')));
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
  // Physical guns keep their individual rounds, modifications and instance IDs.
  // Identical supplies only share a row in this view. Moving one always sends
  // one real ID, even if the other team takes a drop between two snapshots.
  let batch=[],swapIn=null,swapOut=null,caution=null,ammoFor=null,pendingPick=null,manualPick=null;
  let noteTimer,quickNoteTimer;
  const ownGun=()=>Raid.carried(fieldPlayer);
  const quickSpace=()=>Raid.capacity-fieldPlayer.raid.used;
  const fitsExchange=size=>fieldPlayer.raid.bag.some(i=>itemOf(i).size+quickSpace()>=size);
  const floorBy=id=>near.find(d=>d.id===id);
  const bagBy=id=>fieldPlayer.raid.bag.find(v=>v.id===id);
  const shortMod={scope:'长镜',reflex:'红点',brake:'破甲',suppressor:'消音',drum:'长匣',quick:'快供'};
  function gunTag(i,compact=false){
    const gun=Raid.stats(i);
    const mods=i.mods.map(k=>compact?shortMod[k]||Raid.items[k].name:Raid.items[k].name);
    return i.rounds+'/'+gun.mag+' 发'+(mods.length?' · '+mods.join(compact?' ':' / '):'');
  }
  function grouped(list){
    const rows=[],byKey=new Map();
    for(const entry of list){
      const i=entry.item||entry,key=i.key+(i.left??'')+(entry.droppedBy===fieldPlayer.id?'-self':'');
      if(!hasGun(i)&&byKey.has(key)){
        const stack=byKey.get(key);
        stack.count++;
        if(entry.id===marked)stack.id=entry.id;
        continue;
      }
      const row={item:i,id:entry.id,count:1};
      rows.push(row);
      if(!hasGun(i))byKey.set(key,row);
    }
    return rows;
  }
  function receipt(text){
    if(!fieldActive()){
      if($('raidQuick').hidden||!$('pack').hidden)return false;
      const note=$('rkQuickReceipt');
      note.textContent=text;note.hidden=false;
      clearTimeout(quickNoteTimer);
      quickNoteTimer=setTimeout(()=>note.hidden=true,1600);
      return true;
    }
    const node=$('rkReceipt');
    node.textContent=text;
    node.hidden=false;
    clearTimeout(noteTimer);
    noteTimer=setTimeout(()=>node.hidden=true,2200);
    return true;
  }
  function unmark(){
    swapIn=swapOut=caution=ammoFor=pendingPick=null;
  }
  function send(action,id,other={}){
    unmark();
    if(fieldActive()&&(action==='take'||action==='exchange')){
      pendingPick={id:floorBy(id).item.id,until:performance.now()+1800};
    }else if(action==='use'&&id===marked){
      // Keep the next box and recipient selected after the host accepts.
      const item=bagBy(id);
      const next=fieldPlayer.raid.bag.find(v=>v.id!==id&&v.key===item?.key);
      if(next&&(item.key!=='ammo'||Raid.boxSupply(fieldPlayer,item,other.target).left<1e-8)){
        pendingPick={id:next.id,after:id,until:performance.now()+1800};
      }
      ammoFor=other.target;
    }
    api.tap({raid:{action,id,...other}});
    if(fieldActive())pack();
  }
  function close(){
    if(!fieldActive())return false;
    $('raidPack').hidden=true;
    clearTimeout(noteTimer);$('rkReceipt').hidden=true;
    unmark();
    marked=null;fieldKey=null;
    api.clearControls?.();return true;
  }
  function reset(){
    close();
    fieldState=null;fieldPlayer=null;near=[];batch=[];pickId=manualPick=null;
    $('raidQuick').hidden=true;
    clearTimeout(quickNoteTimer);$('rkQuickReceipt').hidden=true;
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
  function take(id=pickId){
    const d=floorBy(id);
    if(!d)return false;
    const size=itemOf(d.item).size;
    if(size>quickSpace()){
      if(!fieldActive()&&!toggle())return false;
      unmark();marked=id;
      if(fitsExchange(size))swapIn=id;
      else receipt('请先腾出 '+(size-quickSpace())+' 格');
      pack();
    }else send('take',d.id);
    return true;
  }
  function takeAll(){
    if(batch.length){send('takeAll',undefined,{survival});return true}
    if(near.some(d=>d.droppedBy!==fieldPlayer.id)&&!fieldActive())return toggle();
    return false;
  }
  function cycle(direction){
    if(near.length<2)return false;
    const current=near.findIndex(d=>d.id===pickId);
    pickId=manualPick=near[(current+near.length+direction)%near.length].id;
    quickRow();
    return true;
  }
  function quickRow(){
    const d=floorBy(pickId),quick=$('raidQuick');
    $('raidField').hidden=!d&&!fieldActive();
    quick.hidden=!d;
    if(!d)return;
    const item=d.item,def=itemOf(item),full=def.size>quickSpace();
    const action=full?(fitsExchange(def.size)?'换入':'整理'):d.droppedBy===fieldPlayer.id?'捡回':'拾取';
    const key=[d.id,action,quickSpace(),near.length,near.indexOf(d),batch.length,fieldPlayer.id,survival].join(':');
    if(quick.dataset.last===key)return;
    quick.dataset.last=key;
    const b=button('rkTake',null,()=>take(d.id));b.id='raidTake';
    const tag=hasGun(item)?item.rounds+'/'+Raid.stats(item).mag+(item.mods.length?' · '+item.mods.length+' 配':' 发'):def.size+' 格';
    b.dataset.tier=def.tier;
    b.title=[action,def.name,hasGun(item)?gunTag(item):def.desc,cash(Raid.value(item))].join(' · ');
    b.append(pic(item),row('rkCopy',el('b',null,def.name),el('small',null,action+' · '+tag+' · '+num(Raid.value(item)))),
      el('kbd',null,'L'));
    const next=button('rkNext',(near.indexOf(d)+1)+'/'+near.length+' ›',()=>cycle(1));
    next.id='raidNext';next.hidden=near.length<2;
    next.title='切换目标 · 滚轮 或 [ ]';next.setAttribute('aria-label','切换附近物资');
    const all=button('rkCollect','全捡',takeAll);
    all.append(el('kbd',null,'K'));all.id='raidAll';all.hidden=batch.length===0||near.length<2;
    all.title=(survival?'生存优先':'按总价')+' · 可装 '+batch.length+' 件';
    const open=button('rkSee','背包',toggle);open.id='raidSee';
    open.append(el('kbd',null,'B'));
    open.title='查看附近 '+near.length+' 件物资与随身物品';
    quick.replaceChildren(b,next,all,open);
  }
  function choose(id){
    if(!fieldActive())return;
    if(swapIn&&bagBy(id)){
      swapOut=id;
    }else{
      unmark();marked=id;
      if(floorBy(id))pickId=manualPick=id;
    }
    pack();
  }
  function discard(id){
    const item=bagBy(id);
    if(!item||!fieldActive()||swapIn)return;
    // A second click is required only for an assigned gun or rare equipment.
    if(caution!==id&&(item.id===fieldPlayer.raid.gun||itemOf(item).tier>=3||item.mods?.length)){
      unmark();caution=marked=id;pack();return;
    }
    send('drop',id);
  }
  function exchange(){
    const d=floorBy(swapIn),out=bagBy(swapOut);
    if(!d||!out||itemOf(d.item).size>quickSpace()+itemOf(out).size)return;
    send('exchange',d.id,{out:out.id});
  }
  function actionButton(label,action,fn,disabled=false,cls='rkCTA'){
    const b=button(cls,label,fn,disabled);
    b.dataset.action=action;
    return b;
  }
  function bagEntry(entry,ground){
    const {item,id,count}=entry,t=itemOf(item),gun=hasGun(item);
    const equipped=!ground&&fieldPlayer.raid.gun===id,active=equipped&&fieldPlayer.weapon===item.key;
    const label=t.name+(count>1?' ×'+count:'');
    const state=active?'手持':equipped?'携行':gun&&!item.rounds?'空枪':
      ground&&floorBy(id)?.droppedBy===fieldPlayer.id?'已放下':'';
    const tag=gun?gunTag(item,true):(remaining(item)||t.size+' 格')+' · '+cash(Raid.value(item));
    const selected=marked===id||swapOut===id;
    const card=mark(button('rkEntry',null,()=>choose(id)),selected);
    card.dataset.item=id;
    const name=el('b',null,label);
    if(state)name.prepend(el('em',null,state));
    if(gun&&!ground)name.prepend(el('span',null,(fieldPlayer.raid.bag.filter(hasGun).indexOf(item)+1)+' '));
    card.append(pic(item),row('rkCopy',name,el('small',null,tag)));
    card.title=[label,gun?gunTag(item):tag,gun?t.size+' 格':t.desc].join(' · ');
    let move;
    if(ground){
      const full=t.size>quickSpace();
      const label=full?(fitsExchange(t.size)?'换入':'整理'):state==='已放下'?'捡回':'拾取';
      move=actionButton(id===swapIn?'待换':label,'take',()=>take(id),id===swapIn,'rkTransfer');
    }else if(swapIn){
      const enough=t.size+quickSpace()>=itemOf(floorBy(swapIn).item).size;
      move=actionButton(!enough?'不足':swapOut===id?'确认':'换出','exchange',()=>swapOut===id?exchange():choose(id),!enough,'rkTransfer');
    }else{
      const title=caution===id?'确认':count>1?'放 1':'放下';
      move=actionButton(title,'drop',()=>discard(id),false,caution===id?'rkWarn':'rkDiscard');
      move.title='放下 1 件 · 可右键或按 Delete';
      card.oncontextmenu=e=>{e.preventDefault();discard(id)};
    }
    move.setAttribute('aria-label',move.textContent+' '+t.name);
    const tile=row('rkTray',card,move);
    tile.dataset.tier=t.tier;
    tile.dataset.type=t.type;
    if(equipped)tile.classList.add('rkAssigned');
    return tile;
  }
  function inventory(id,title,empty,entries,ground){
    const area=$(id),last=area.querySelector('.rkGrid')?.scrollTop||0;
    const list=grouped(entries);
    const grid=row('rkGrid',...list.map(v=>bagEntry(v,ground)));
    const head=group(title+' · '+entries.length,'');
    if(ground){
      if(batch.length)head.append(actionButton('全捡 '+batch.length,'takeAll',takeAll,false,'rkAll'));
    }else{
      const p=fieldPlayer;
      const held=ownGun();
      if(held?.rounds>0&&!p.mounted){
        head.append(actionButton(held.key===p.weapon?'切职业枪':'切携行枪','swap',()=>api.tap({swap:true}),false,'rkAll'));
      }
    }
    area.replaceChildren(head,list.length?grid:el('div','rkEmpty',empty));
    grid.scrollTop=last;
  }
  function chooseAmmo(){
    const p=fieldPlayer;
    if(!p?.raid||p.mounted||fieldActive())return false;
    const empty=p.raid.bag.find(i=>hasGun(i)&&!i.rounds);
    const target=empty?.id||Raid.ammoTarget(p);
    const box=Raid.ammoBox(p,target)||p.raid.bag.find(i=>i.key==='ammo');
    if(!box||!toggle())return false;
    marked=box.id;ammoFor=target;
    pack();
    return true;
  }
  function useAmmo(strip,item,p){
    const guns=p.raid.bag.filter(hasGun);
    const targets=[...guns.map((g,i)=>({id:g.id,label:(i+1)+' · '+itemOf(g).name+' '+g.rounds+'/'+Raid.stats(g).mag})),
      {id:'primary',label:'职业备弹 '+p.reserve+'/'+p.capacity}];
    const suggested=targets.find(t=>t.id===Raid.ammoTarget(p));
    const target=targets.find(t=>t.id===ammoFor)||suggested||targets[0];
    const options=el('select','rkTarget');
    options.setAttribute('aria-label','选择补弹目标');
    for(const t of targets){
      const entry=el('option',null,t.label);
      entry.value=t.id;
      options.append(entry);
    }
    options.value=target.id;
    options.onchange=()=>{ammoFor=options.value;pack()};
    const {gain,left}=Raid.boxSupply(p,item,target.id);
    const full=target.id==='primary'?p.reserve===p.capacity:bagBy(target.id).rounds===Raid.stats(bagBy(target.id)).mag;
    strip.querySelector('small').textContent=gain?(left<1e-8?'用完本盒':'补后余 '+Math.ceil(left*100)+'%')+' · 不切枪':
      full?'选择另一把枪':'本盒不足 1 发，请切换目标';
    if(p.reserve&&Raid.ammoTarget(p)==='primary'&&Raid.canReload(p))
      strip.append(actionButton('备弹换匣','reload',()=>{close();api.tap({reload:true})},false,'rkAll'));
    strip.append(options,actionButton(gain?'补 '+gain+' 发':full?'弹药已满':'余量不足','use',
      ()=>send('use',item.id,{target:target.id}),!gain));
  }
  function pack(){
    const p=fieldPlayer,r=p.raid;
    if(pendingPick){
      if(bagBy(pendingPick.id)&&(!pendingPick.after||!bagBy(pendingPick.after))){
        marked=pendingPick.id;
        pendingPick=null;
      }else if(performance.now()>pendingPick.until)pendingPick=null;
    }
    if(swapIn&&!floorBy(swapIn)){
      unmark();receipt('物资已被取走或超出距离');
    }
    if(swapOut&&!bagBy(swapOut))swapOut=null;
    if(caution&&!bagBy(caution))caution=null;
    if(!floorBy(marked)&&!bagBy(marked))marked=near[0]?.id||r.bag[0]?.id;
    const signature=[marked,r.gun,p.weapon,p.primaryAmmo,p.reserve,p.hp>=p.maxHp,p.plates>=75,
      swapIn,swapOut,caution,ammoFor,survival,!!p.reload,...r.bag.map(i=>i.id+'_'+(i.rounds||i.left||0)),...near.map(d=>d.id)].join('/');
    if(fieldKey===signature)return;
    fieldKey=signature;
    const old=button('rkLink','职业补给',()=>{close();api.oldPack?.()});
    old.hidden=!api.oldPack;
    const back=button('rkExit','返回战场',close);back.id='raidBack';
    $('rkBagHead').replaceChildren(el('strong',null,'行动背包'),el('span',null,'战斗继续'),old,back);
    const priority=mark(button('rkPriority',survival?'全捡 · 生存优先':'全捡 · 按总价',()=>{
      survival=!survival;api.save('raid-priority',survival?'survival':'value');
      update(fieldState,fieldPlayer);
      receipt(survival?'缺少止血包时优先收取 1 个':'优先收取总价最高的组合');
    }),survival);
    priority.title='切换全捡策略 · 生存优先会预留一格补充缺少的止血包';
    $('rkCarry').replaceChildren(el('span',null,r.used+' / '+Raid.capacity+' 格'),gauge(r.bag),
      el('strong',null,'估价 '+cash(r.value)),priority);
    inventory('rkNearby','附近物资','靠近战利品即可拾取',near,true);
    inventory('rkPockets','随身物品','空背包 · 仍可使用职业枪',r.bag,false);
    const strip=$('rkBagInspect');
    const d=floorBy(marked),field=d?d.item:bagBy(marked);
    if(!field){
      strip.replaceChildren(el('span','rkFaint','进仓搜刮物资，靠近后点拾取或按 L。撤离时请亲自进入撤离区。'));
      return;
    }
    const t=itemOf(field);
    const about=(name,info)=>strip.replaceChildren(row('rkCopy',el('b',null,name),el('small',null,info)));
    function cancel(){unmark();pack()}
    if(swapIn){
      const out=bagBy(swapOut),enough=out&&itemOf(out).size+quickSpace()>=t.size;
      const need=t.size-quickSpace();
      about('换入 '+t.name+' · '+t.size+' 格',out?(enough?'放下 '+itemOf(out).name+(out.id===r.gun?'（携行枪）':''):'还差 '+(need-itemOf(out).size)+' 格，换一件更大的'):
        '选一件至少占 '+need+' 格的随身物品');
      strip.append(button(null,'取消',cancel),actionButton('确认交换','exchange',exchange,!enough));
    }else if(caution){
      about('放下 '+t.name+'？','其他人可以拾取这件装备');
      strip.append(button(null,'取消',cancel),actionButton('确认放下','drop',()=>discard(field.id),false,'rkWarn'));
    }else{
      const info=hasGun(field)?gunTag(field)+' · '+t.size+' 格':t.desc;
      about([t.name,remaining(field),cash(Raid.value(field))].filter(Boolean).join('　'),info);
      if(d){
        const shortage=t.size-quickSpace();
        const blocked=shortage>0&&!fitsExchange(t.size);
        strip.append(actionButton(blocked?'需腾出 '+shortage+' 格':shortage>0?'选择交换':'拾取','take',()=>take(d.id),blocked));
      }else if(field.key==='ammo'){
        useAmmo(strip,field,p);
      }else if(hasGun(field)){
        const active=field.id===r.gun&&field.key===p.weapon;
        const ammo=Raid.ammoBox(p,field.id);
        if(ammo){
          const {gain,left}=Raid.boxSupply(p,ammo,field.id);
          strip.append(actionButton('补 '+gain+' 发 · '+(left<1e-8?'用完本盒':'余 '+Math.ceil(left*100)+'%'),'use',
            ()=>send('use',ammo.id,{target:field.id}),false,'rkAll'));
        }
        const emptySlot=!field.rounds&&field.id===r.gun;
        const label=emptySlot?'需弹盒':!field.rounds?'携行空枪':active?'手持中':'装备';
        if(!emptySlot||!ammo)strip.append(actionButton(label,'equip',()=>send('equip',field.id),active||emptySlot));
      }else if(t.type==='supply'){
        const full=field.key==='plates'?p.plates>=75:p.hp>=p.maxHp;
        strip.append(actionButton(full?'已满':'使用','use',()=>send('use',field.id),full));
      }
    }
  }
  function key(e){
    if(!fieldActive()||e.altKey||e.ctrlKey||e.metaKey||e.target.closest?.('select'))return false;
    if(e.code==='Escape'&&(swapIn||caution)){
      unmark();pack();return true;
    }
    if(['Escape','KeyB','KeyI'].includes(e.code)){close();return true}
    if(['Backspace','Delete'].includes(e.code)){
      if(!swapIn&&bagBy(marked))discard(marked);
      return true;
    }
    if(e.code==='KeyL'&&floorBy(marked)&&!swapIn){take(marked);return true}
    if(e.code==='KeyK'&&!swapIn){takeAll();return true}
    return false;
  }
  function update(s,p){
    if(!p?.raid||s.mode!=='raid'||s.phase!=='playing'){
      if(fieldPlayer)reset();
      return;
    }
    fieldPlayer=p;fieldState=s;
    if(!p.hp||p.raid.status!=='live'){
      reset();return;
    }
    near=Raid.nearby(s,p);
    batch=near.length?Raid.quickList(s,p,survival):[];
    near.sort((a,b)=>Number(a.droppedBy===p.id)-Number(b.droppedBy===p.id)
      ||Number(itemOf(a.item).size>quickSpace())-Number(itemOf(b.item).size>quickSpace())
      ||itemOf(b.item).tier-itemOf(a.item).tier||Raid.value(b.item)-Raid.value(a.item));
    const focus=floorBy(pickId);
    if(!focus||(focus.droppedBy===p.id&&manualPick!==pickId&&batch.length)){
      manualPick=null;
      pickId=batch[0]?.id||near[0]?.id;
    }
    quickRow();
    if(fieldActive())pack();
  }
  window.RaidUI={bind,lobby,show,message,open:fieldActive,toggle,close,reset,update,take,takeAll,cycle,key,receipt,chooseAmmo};
})();
