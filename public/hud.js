// The HUD reads snapshots only. All buttons send the same commands as the keyboard.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const set = (node, text) => { if (node.textContent !== String(text)) node.textContent = text; };
  const el = (tag, text) => {
    const node = document.createElement(tag);
    if (text !== undefined) set(node, text);
    return node;
  };
  const portrait = (role, slot) => {
    const c = el('canvas');
    c.width = c.height = 80;
    Art.portrait(c, role, slot);
    return c;
  };
  const stat = (label, value) => {
    const box = el('div');
    box.append(el('small', label), el('b', value));
    return box;
  };
  const skillArt = ['assault','medic','engineer','guard','dash','ping','chain','strike',
    'drum','reload','rapid','triage','armor','charge','boots','hollow'];
  function icon(node,key) {
    if(node.dataset.art===key)return node;
    const i=skillArt.indexOf(key);
    node.className='icon ability-icon';
    node.setAttribute('aria-hidden','true');
    node.dataset.art=key;
    node.style.backgroundPosition=(i%4*100/3)+'% '+(Math.floor(i/4)*100/3)+'%';
    return node;
  }
  icon($('dash').querySelector('i'),'dash');
  icon($('station').querySelector('i'),'strike');
  icon($('fabricate').querySelector('i'),'drum');
  icon($('fortify').querySelector('i'),'armor');
  icon($('support').querySelector('i'),'strike');
  let previousTeam, previousChoices, currentRole, lastMap = -Infinity;
  const zones=$('aimZones');
  // Preserve the selected lock while showing a transient direct mouse hit.
  function zone(choice,live=choice){
    if(zones.dataset.choice===choice&&zones.dataset.live===live)return;
    zones.dataset.choice=choice;zones.dataset.live=live;
    for(const button of zones.children){
      button.setAttribute('aria-pressed',button.dataset.zone===choice);
      button.classList.toggle('tracking',button.dataset.zone===live);
    }
  }
  const expanded = () => !$('atlas').hidden;
  function expand(on,s,id) {
    $('atlas').hidden=!on;
    $('radar').setAttribute('aria-expanded',on);
    if(on)minimap(s,s.players.find(p=>p.id===id),true);
  }
  function minimap(s, me, full=false) {
    const radar = $(full?'chart':'radar').querySelector('canvas');
    const map = radar.getContext('2d');
    const large=Charts.large(s);
    const size=full?Math.min(1.9,Math.max(1,790/radar.clientWidth)):1;
    const factor=large?(full?size:2.65):1;
    // Draw in world coordinates so map clicks and dots share one transform.
    map.setTransform(radar.width / s.w, 0, 0, radar.height / s.h, 0, 0);
    map.clearRect(0, 0, s.w, s.h);
    const area=large?Charts.surveyMap(map,s,me,full):{name:'07 号码头'};
    set($('location'),s.port?area.name+' ／ '+area.loot:area.name+(large?'　高度 '+area.level:''));
    set($('districtName'),s.port?(s.rivals?.some(r=>r.hp)?'敌队接近':area.name):area.name+(large?'  '+area.level:''));
    function dot(point, size, color) {
      map.fillStyle = color;
      map.beginPath();
      map.arc(point.x, point.y, size, 0, Math.PI * 2);
      map.fill();
    }
    function ring(point, size, color, width = 9) {
      map.lineWidth = width;
      map.strokeStyle = color;
      map.beginPath();
      map.arc(point.x, point.y, size, 0, Math.PI * 2);
      map.stroke();
    }
    for (const z of s.zombies) {
      if(s.port&&Math.hypot(me.x-z.x,me.y-z.y)>540)continue;
      dot(z, factor*(z.type === 'boss' ? 40 : z.type === 'tank' ? 25 : 19),
        z.marked ? '#ffeb97' : z.variant ? Abilities.variants[z.variant].color : z.type === 'spitter' ? '#b9fe57' : '#ff655d');
    }
    for (const d of s.drops) {
      map.fillStyle = '#79f59c';
      const n=8*factor;
      map.fillRect(d.x-3*n,d.y-n,6*n,2*n);
      map.fillRect(d.x-n,d.y-3*n,2*n,6*n);
    }
    const task = s.station;
    function node(point, color, key) {
      const r=Math.max(point.r,52*factor);
      dot(point,r,color+'48');
      ring(point,r,color,13*factor);
      if (full&&large&&point.label) {
        map.save();
        map.textAlign='center';
        map.font='bold '+Math.round(57*size)+'px system-ui,sans-serif';
        map.lineWidth=17*size;map.lineJoin='round';map.strokeStyle='#061c2b';map.fillStyle=color;
        const y=point.y+r+65*size;
        map.strokeText(point.label,point.x,y);map.fillText(point.label,point.x,y);
        map.restore();
      } else if (key) {
        map.fillStyle = color;
        map.font = 'bold '+Math.min(160,92*factor)+'px sans-serif';
        map.textAlign = 'center';
        map.fillText(key, point.x, point.y + Math.min(55,32*factor));
      }
    }
    if(s.camp) {
      const camp=s.camp;
      const scale=full?size:2.3;
      for(const cache of camp.caches){
        // A hollow gold diamond distinguishes loose material from warehouse crates.
        const r=scale*20;
        map.save();
        map.translate(cache.x,cache.y);
        map.rotate(Math.PI/4);
        map.fillStyle='#382b1a';
        map.strokeStyle='#ffd17c';
        map.lineWidth=12*scale;
        map.fillRect(-r,-r,2*r,2*r);
        map.strokeRect(-r,-r,2*r,2*r);
        map.restore();
      }
      if(camp.core){
        for(const f of camp.fronts){
          map.save();
          map.translate(f.x,f.y);
          map.rotate(Math.atan2(camp.core.y-f.y,camp.core.x-f.x));
          map.scale(scale,scale);
          map.beginPath();
          map.moveTo(51,0);map.lineTo(-45,-52);map.lineTo(-23,0);map.lineTo(-45,52);
          map.closePath();
          map.lineWidth=8;
          map.strokeStyle='#4f1816';map.stroke();
          map.fillStyle='#ff755d';map.fill();
          map.restore();
        }
        if(full){
          map.save();
          map.setLineDash([24,24]);
          ring(camp.core,Fortress.RADIUS,'#7ff2df99',8*scale);
          map.restore();
          for(const b of camp.buildings){
            map.fillStyle=b.type==='tower'?'#b0e6ff':b.type==='trap'?'#ffac6a':'#85aab5';
            map.fillRect(b.x-26,b.y-26,52,52);
          }
        }
        node({...camp.core,label:'核心',r:76},'#77f8c8','');
      }
    }else if(task?.civilians&&!task.done){
      node(task.exit,'#77ffaf','+');
      if(task.phase==='contact')node(task,'#82efff','!');
      for(const v of task.civilians){
        if(v.status==='safe'||v.status==='lost')continue;
        const down=v.status==='down',col=down?'#ff7352':'#98ffdf';
        if(down)node({...v,r:68,label:'救起'+v.name},col,'+');
        else if(v.status==='following'){
          const n=10*factor;
          dot(v,3.8*n,'#0a2026');
          map.fillStyle=col;map.beginPath();
          map.moveTo(v.x,v.y-3*n);map.lineTo(v.x+2.4*n,v.y);
          map.lineTo(v.x,v.y+3*n);map.lineTo(v.x-2.4*n,v.y);map.fill();
        }
      }
    }else if (task && !task.done&&!s.port) {
      const carrier = s.players.find(p => p.id === task.carrier);
      const destination = task.aux || carrier;
      if (destination && task.kind !== 'relay') {
        map.setLineDash([26, 24]);
        map.lineWidth = 9;
        map.strokeStyle = '#daeffabb';
        map.beginPath();
        map.moveTo(task.x, task.y);
        map.lineTo(destination.x, destination.y);
        map.stroke();
        map.setLineDash([]);
      }
      const key = task.kind === 'relay' ? task.label[0] : task.kind === 'extract' ? 'H' : '';
      node(task, task.kind === 'extract' ? '#7affaf' : '#71e9ff', key);
      if (task.aux) node(task.aux, task.aux.done ? '#74ec9e' : '#ffcb57',
        task.kind === 'relay' ? task.aux.label[0] : '');
      if (carrier) ring(carrier, 60, '#ffcb57', 12);
    }
    if(s.crisis?.type==='drop')node({...s.crisis,r:62,label:'空投'},'#8bffc6','+');
    if(s.boat)node(s.boat,'#62ffc7','≋');
    if(task?.lord?.pad)node(task.lord.pad,'#78f9c6','+');
    for(const v of task?.lord?.nodes||[])node(v,'#ff8694',v.label.slice(-1));
    for(const d of s.raidDrops||[]){
      const item=Raid.items[d.item.key],n=(item.tier>=3?20:13)*factor;
      const col=['','#bacfce','#75edb0','#80c5ff','#ffc164'][item.tier];
      map.fillStyle='#061922';map.fillRect(d.x-n*1.3,d.y-n*1.3,n*2.6,n*2.6);
      map.fillStyle=col;map.fillRect(d.x-n,d.y-n,n*2,n*2);
      if(full&&item.tier===4)ring(d,n*1.6,col,6);
    }
    for(const b of s.chests||[]){
      const n=12*factor,col=b.left<=5?'#ff965a':'#ffda6b';
      if(full)node({...b,label:b.name+' '+Math.ceil(b.left)+'s'},col,'');
      map.fillStyle='#291812';map.fillRect(b.x-4*n,b.y-3*n,8*n,6*n);
      map.fillStyle=col;map.fillRect(b.x-3.5*n,b.y-2.5*n,7*n,1.6*n);
      map.fillRect(b.x-3.5*n,b.y-.3*n,7*n,2.8*n);
      map.fillStyle='#3e2609';map.fillRect(b.x-n,b.y-.8*n,2*n,2*n);
    }
    for (const bomb of s.strikes) ring(bomb, bomb.r * bomb.ttl / bomb.duration, '#65ffc0', 11);
    for (const h of s.hazards) ring(h, h.r, h.type === 'acid' ? '#cbff54' : '#ff6649', 10);
    for (const f of s.fields) if (f.type === 'shield') ring(f, f.r, '#81b9ff');
    // Draw the white ring last so the local player remains visible in a squad.
    for (const p of s.players) {
      if (!p.connected) continue;
      dot(p, 37*factor, '#011118');
      dot(p, 27*factor, p.hp ? Art.colors[p.slot] : p.raid?.status==='dead'?'#fb795c':'#93ffb2');
    }
    // Rivals are an explicit, sight-filtered list from the host. Never
    // infer their positions from distant loot, NPCs or a hidden team roster.
    for(const r of s.rivals||[]){
      const x=r.x,y=r.y,n=32*factor;
      map.fillStyle='#fa493b';map.lineWidth=10*factor;map.strokeStyle='#2e1212';
      map.beginPath();map.moveTo(x,y-n);map.lineTo(x+n,y);map.lineTo(x,y+n);map.lineTo(x-n,y);
      map.closePath();map.fill();map.stroke();
    }
    ring(me,40*factor,'#fffbe0',11*factor);
    for (const m of s.pings) {
      const link = me.linkTarget != null && m.target === me.linkTarget;
      ring(m, factor*(56 + 10 * Math.sin(s.t * 7)), link ? '#75f7ff' : m.kind === 'help' ? '#81ffa8' : '#ffcc61', 13*factor);
    }
  }

  function crew(s, me) {
    const team = s.players.filter(p => p.id !== me.id);
    const signature = team.map(p => p.id + '-' + p.role).join(',');
    if (signature !== previousTeam) {
      previousTeam = signature;
      $('crew').replaceChildren(...team.map(p => {
        const row = el('div'), bar = el('div');
        row.style.color = Art.colors[p.slot];
        bar.append(el('b', p.name), el('i'));
        row.append(portrait(p.role, p.slot), bar, el('span'));
        return row;
      }));
    }
    team.forEach((p, i) => {
      const row = $('crew').children[i];
      row.classList.toggle('down', !p.hp);
      row.classList.toggle('away', !p.connected||!!p.reconnecting);
      const aid=me.role==='medic'&&me.hp&&!me.skillCd&&Game.pulse(me,p);
      if(row.dataset.pulse!==(aid||''))row.dataset.pulse=aid||'';
      row.querySelector('i').style.width = (p.hp ? p.hp / p.maxHp : p.revive) * 100 + '%';
      set(row.lastChild, p.reconnecting?'断 '+p.grace+'s':!p.connected ? '掉线' : p.raid?.status==='dead'?'阵亡':!p.hp ? (p.raid?.bleed?Math.ceil(p.raid.bleed)+'s':'救援') :
        s.station?.carrier === p.id ? '电池' : p.mounted ? '架枪' : p.sidearm ? '缺弹' :
        p.skillCd ? Math.ceil(p.skillCd) + 's' : '就绪');
    });
  }

  // The thin upper strip tracks active time. A separate counter keeps
  // displaying the cooldown, even if a teammate refreshes an effect.
  function uptime(button,remaining,duration) {
    const running=remaining>0;
    button.classList.toggle('sustained',running);
    if(running)button.style.setProperty('--live',(Math.min(1,remaining/duration)*100).toFixed(1)+'%');
  }
  function power(id, cd, max, disabled) {
    const button = $(id);
    button.disabled = disabled || cd > 0;
    if(!cd&&button.classList.contains('cooling'))button.classList.add('ready');
    if(cd)button.classList.remove('ready');
    button.classList.toggle('cooling', cd > 0);
    button.style.setProperty('--wait', (cd / max * 100).toFixed(1) + '%');
    set(button.querySelector('b'), cd ? (cd > 1 ? Math.ceil(cd) : cd.toFixed(1)) : '');
  }

  function displayTime(seconds) {
    return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
  }

  function vote(s, me, send) {
    const active = s.phase === 'break';
    $('vote').hidden = !active;
    if (!active) return;
    const crew=s.players.filter(p=>p.connected&&!p.reconnecting&&p.raid?.status!=='dead'),solo=crew.length===1;
    const voted=crew.filter(p=>p.vote).length;
    set($('voteRule'),s.confirming?'全员已选 · 即将生效':solo?'选择后立即生效':'已选 '+voted+'/'+crew.length+' · 多数票生效');
    set($('clock'),s.confirming?'✓':Math.ceil(s.wait)+'s');
    const signature = [s.mode, s.wave, s.chapter, ...s.choices.map(k=>k+s.routes?.[k]?.name)].join();
    if (previousChoices !== signature) {
      previousChoices = signature;
      const next = Game.WAVES[s.wave];
      set($('voteHeading'),s.camp?'黎明补给':s.chapter?'路线与升级':'小队升级');
      const supplies=s.choices.some(id=>Object.hasOwn(Fortress.rewards,id));
      const tomorrow=s.wave+1;
      const forecast=tomorrow%5===0?'暴君来袭':Fortress.evolutionNights.includes(tomorrow)?
        '感染者进化':'据点继续留守';
      set($('nextWave'),s.camp?.endless?'第 '+tomorrow+' 夜 · '+forecast+' · '+(supplies?'选择补给':'选择补给与升级'):
        s.camp?'守过第 '+s.wave+' 夜 · 选择一组补给与升级':s.chapter?'下一章 · '+s.chapter+'　/　选择一组路线和升级':
        s.classic?'下一波 · 接通电台，回血并刷新技能':'下一波 · ' + next.name + '　' + next.tip);
      $('cards').replaceChildren(...s.choices.map((id, index) => {
        const data=Game.UPGRADES[id], route=s.routes?.[id];
        const button=el('button');
        const art=({grid:'charge',arsenal:'drum',rescue:'triage'})[id];
        button.append(el('kbd', index + 1), icon(el('i'),art||id), el('b', data.name), el('span', data.desc));
        if(route&&!art){
          const panel=el('div');
          panel.append(el('strong',route.name),el('span',route.desc));
          button.append(panel);
        }
        button.append(el('small'));
        button.onclick = () => send({ vote: id });
        return button;
      }));
    }
    for (const [index, id] of s.choices.entries()) {
      const b = $('cards').children[index], selected = me.vote === id;
      const count = crew.filter(p => p.vote === id).length;
      b.setAttribute('aria-pressed', selected);
      b.lastChild.hidden=solo;
      set(b.lastChild, (selected ? '已选 · ' : '') + count + ' 票');
    }
  }

  function fieldKit(s,p){
    const gun=Game.WEAPONS[p.weapon],special=Game.WEAPONS[p.special];
    const site=Game.nearby(s,p);
    const playing=s.phase==='playing'&&p.hp>0;
    const parts=s.parts,st=s.station;
    const carried=p.raid&&Raid.carried(p);
    const boxes=p.raid?.bag.filter(v=>v.key==='ammo').length||0;
    const refill=!!carried&&Raid.ammoTarget(p)===carried.id;
    const low=p.sidearm||(!p.mounted&&!gun&&p.reserve===0)||(refill&&!boxes&&carried.rounds<=5);
    $('bag').disabled=!playing;
    $('reload').disabled=p.raid?!playing||p.mounted||(!boxes&&!Raid.canReload(p)):!!(gun||p.mounted||p.sidearm||(parts!=null&&!p.reserve));
    const box=p.raid&&Raid.ammoBox(p);
    const reload=!p.raid?'换弹 (R)':(p.ammo===p.mag?'弹匣已满':
      !gun&&p.reserve?'R · 职业枪换匣，消耗 '+Math.min(p.mag-p.ammo,p.reserve)+' 发备弹':
      box?'R · 弹盒补给'+(gun?Raid.items[carried.key].name:'职业枪备弹')+' '+Raid.boxSupply(p,box,Raid.ammoTarget(p)).gain+' 发':
      '需要弹药盒')+(boxes?' · 长按 R 或点弹量指定补给':'');
    if($('reload').title!==reload){
      $('reload').title=reload;
      $('reload').setAttribute('aria-label',reload);
    }
    set($('gunName'),p.mounted?'重机枪':p.sidearm?'应急手枪':gun?.name||Game.ROLES[p.role].weapon);
    set($('ammo'),p.sidearm?'∞':p.reload?'换弹':p.ammo);
    set($('mag'),p.mounted?'发':p.sidearm?'单发':p.reload?p.reload.toFixed(1):'/ '+p.mag);
    $('reload').style.setProperty('--ammo',p.mounted||p.sidearm?'100%':
      100*(p.reload?1-p.reload/p.reloadMax:p.ammo/p.mag)+'%');
    set($('reserve'),p.mounted?'弹链':refill&&boxes?'弹盒 '+boxes:
      gun&&p.raid?(p.ammo<=5?'缺弹盒':'弹盒 0'):p.sidearm?'需补弹':gun?'限弹':parts==null?'背包':'备 '+p.reserve);
    set($('armor'),'◇ '+(p.plates||0));
    set($('kits'),p.kits||0);
    set($('parts'),parts??'–');
    $('vitals').classList.toggle('dry',low);
    $('bag').classList.toggle('armed',!!(gun||p.mounted));
    $('search').hidden=!site;
    $('search').disabled=!!p.search;
    if(site){
      const quiet=s.port&&PortRaid.switchHeld(s,p,site);
      $('search').classList.toggle('danger',!!site.alarm&&!quiet);
      icon($('search').querySelector('i'),site.weapon?Game.WEAPONS[site.weapon].icon:
        ({ammo:'drum',med:'triage',scrap:'charge'})[site.stock]||'triage');
      const supply=({ammo:'弹药箱',med:'医疗箱',scrap:'零件箱'})[site.stock]||'物资';
      set($('search').querySelector('span'),p.search?(site.fixture?'操作中 ':'搜刮中 ')+Math.floor(p.search*100)+'%':
        site.fixture?site.fixture:quiet?'静默开启'+(site.sealed?'军械箱':supply):
        site.sealed?'强开 6 秒 · 近撤点封锁':
        site.alarm?'强开'+supply+' · 警报':st?.vault&&site.room===st.room?'搜刮军械库 · 已断电':
        site.weapon&&!p.raid?'换取 '+Game.WEAPONS[site.weapon].name:'搜刮'+supply);
      $('search').style.setProperty('--progress',100*p.search+'%');
    }
    if(!playing)$('pack').hidden=true;
    const gift=Game.partner(s,p),recipient=Game.partner(s,p,true);
    $('swap').disabled=!playing||!p.special||p.mounted;
    $('kit').disabled=!playing||!p.kits||p.hp>=p.maxHp;
    $('pass').disabled=!playing||!(p.raid?carried:p.special)||!recipient;
    $('give').disabled=!playing||!p.kits||!gift;
    // Hotkeys trigger these same buttons, even with the pack closed.
    const canRepair=st?.kind==='siege'&&st.started&&
      Math.hypot(p.x-st.x,p.y-st.y)<=st.r&&Terrain.clear(p,st);
    $('fabricate').disabled=!playing||!parts||p.reserve>=p.capacity;
    $('fortify').disabled=!playing||!canRepair||parts<2||st.integrity>=st.maxIntegrity;
    $('fortify').hidden=!!s.camp;
    $('support').disabled=!playing||parts==null||parts<3||!!s.supportCd||!!st?.salvos;
    if($('pack').hidden)return site;
    set($('stock'),'护甲 '+p.plates+'　急救包 '+p.kits+'/3');
    const field=p.mounted?'架设重机枪 · 弹链 '+st.belt+' 发 · 枪温 '+percent(st.heat):
      st?.gunner===p.id&&st.overheat?'枪管冷却 '+st.overheat.toFixed(1)+'s · 暂用'+$('gunName').textContent:
      p.sidearm?'手持应急手枪 · 无限弹药 · 补弹换回职业枪':'';
    $('fieldWeapon').hidden=!field;
    set($('fieldWeapon'),field);
    function slot(id,art,name,desc,selected){
      const section=$(id);
      section.classList.toggle('equipped',selected);
      icon(section.querySelector('i'),art);
      set(section.querySelector('b'),(selected?'手持 · ':'')+name);
      set(section.querySelector('small'),desc);
    }
    const main=parts==null?'职业武器 · 可持续换弹':
      '弹匣 '+p.primaryAmmo+'/'+p.primaryMag+' · 备用 '+p.reserve+'/'+p.capacity;
    slot('primarySlot',p.role,Game.ROLES[p.role].weapon,main,!gun&&!p.mounted&&!p.sidearm);
    if(carried){
      const def=Raid.guns[carried.key];
      const rounds=carried.rounds+'/'+Raid.stats(carried).mag+' 发 · ';
      slot('specialSlot',def.icon,def.name,rounds+(boxes?'弹药盒 '+boxes+' 个 · 可在背包指定补弹':'需搜刮弹药盒'),!!gun);
    }else slot('specialSlot',special?.icon||'drum',special?.name||'特殊武器',special?special.desc.replace(/^\d+/,p.rounds):'进入仓库搜刮获得',!!gun&&!p.mounted);
    $('kit').firstChild.nodeValue='急救 +'+(s.upgrades.includes('triage')?'65':'45');
    const recipients=[];
    if(!$('give').disabled)recipients.push('递包给 '+gift.name);
    if(!$('pass').disabled)recipients.push('递枪给 '+recipient.name);
    set($('recipient'),recipients.length?recipients.join('　'):s.players.length>1?'靠近队友可递急救包或备用武器':
      p.raid?'R 只装手中枪 · 长按 R 或点弹量指定补给，X 切枪':'特殊武器打空后自动切回职业武器');
    set($('fabricate').querySelector('b'),p.raid?'补职业弹':'补充弹药');
    $('partLine').hidden=$('craft').hidden=$('craftHint').hidden=parts==null;
    if(parts!=null) {
      set($('teamParts'),parts+'/12');
      $('partLine').style.setProperty('--stock',parts*100/12+'%');
      set($('support').querySelector('span'),s.supportCd?'冷却 '+s.supportCd+'s':'3 件 · 支援');
      set($('craftHint'),s.camp?'另有 '+s.camp.materials+' 建材 · 在建造面板修复据点':
        !parts?'缺少零件，搜刮仓库可补充':p.sidearm?'职业枪已打空，补充弹药可恢复火力':
        st?.kind==='siege'?canRepair?'防线耐久 '+Math.ceil(st.integrity)+' / '+st.maxIntegrity:'进入火力圈，迎击时可就地抢修':
        '零件由全队共用 · 抢修仅限隘口防线圈内');
    }
    return site;
  }

  const percent=value=>Math.min(100,Math.floor((value||0)*100))+'%';
  let lastObjective;
  function campMission(s,p,task,hint) {
    const c=s.camp,core=c.core,night=c.phase==='night';
    const threshold=c.phase==='dusk'||c.overtime;
    const fronts=c.fronts.map(f=>f.label).join('、');
    const distance=q=>Math.ceil(Math.hypot(p.x-q.x,p.y-q.y)/Fortress.CELL);
    const key='camp-'+s.wave+'-'+c.phase;
    if(key!==lastObjective){
      lastObjective=key;
      $('chapterLine').replaceChildren(el('i'));
      $('shiftIcon').firstChild.setAttribute('href','#i-'+c.phase);
      $('play').dataset.shift=c.phase;
    }
    $('play').classList.toggle('urgent',!!threshold);
    $('play').classList.toggle('alarm',!!core&&core.hp<core.maxHp*.35);
    set($('waveName'),c.overtime?'决战':threshold?'黄昏':night?c.bossNight?'暴君':'守夜':'白昼');
    set($('deadline'),displayTime(Math.ceil(c.left)));
    $('chapterLine').firstChild.style.setProperty('--fill',percent(c.left/c.duration));
    task.disabled=false;
    task.querySelector('svg').style.display='';
    task.querySelector('i').hidden=true;
    task.style.setProperty('--done',core?percent(core.hp/core.maxHp):'0%');
    const full=c.capacity&&c.materials>=c.capacity;
    const stock=c.materials+(c.capacity?'/'+c.capacity:'');
    set($('objective'),'建材 '+stock);
    if(c.endless&&$('objective').dataset.stock!==stock)$('objective').dataset.stock=stock;
    set(task.querySelector('span'),core?'核心 '+Math.ceil(core.hp)+'/'+core.maxHp:'尚未选址');
    const touch=document.documentElement.classList.contains('touch');
    let call;
    if(!core)call=BuildUI.open()?'天黑前放置核心，全队共用':touch?'点「建造」放置核心':'按 K 建造 · 天黑前放置核心';
    else if(core.hp<core.maxHp*.35)call='核心告急 · 点核心抢修';
    else if(c.phase!=='day'&&distance(core)>4)call='立即回防 · 距核心 '+distance(core)+' 格';
    else if(c.overtime)call='守住防线 · 限时击杀暴君';
    else if(c.endless&&c.bossNight&&!night)call='暴君之夜 · 布防'+fronts+'面';
    else if(c.endless&&core.acid)call='核心遭腐蚀 · 注意修复';
    else if(c.endless&&c.buildings.some(b=>b.jam))call='塔台被干扰 · 集火干扰者';
    else if(night&&s.station.watch)call='支线 · '+(s.station.watch.tower?'保住所有机枪塔':'核心不能受伤')+' · '+Math.ceil(s.station.watch.left)+'s';
    else if(night&&c.buildings.some(b=>b.type==='tower'&&!b.ammo&&distance(b)<=4))call='附近机枪塔缺弹 · 点塔装弹';
    else if(night)call=fronts+'来袭 · 击退 '+c.nightKills;
    else if(threshold)call='天要黑了 · 布防'+fronts+'面';
    else if(BuildUI.open())call='今晚来袭 · '+fronts;
    else if(c.job?.status==='open')call='可选 · '+c.job.task+' → '+c.job.bonus;
    else if(c.job?.status==='earned')call='已安排 · '+c.job.bonus;
    else if(full)call='建材已满 · '+(core.level<3?'升级核心扩充仓储':'优先加固工事');
    else {
      const find=Charts.assignment(s,p);
      const supply=!find?'物资已耗尽':find.amount?'靠近废料 +'+Math.min(find.amount,(c.capacity||Infinity)-c.materials)+' 建材':
        find.alarm&&c.endless&&c.samples<2&&c.tech.length<Object.keys(Fortress.tech).length?'警报箱 +1 研究点':'搜仓获取建材';
      call=supply+' · 今晚防'+fronts+'面';
    }
    set(hint,call);
  }
  function mission(s,p,site) {
    const st=s.station;
    const camp=!!s.camp;
    playCamp(camp);
    const endless=!!s.camp?.endless;
    $('play').classList.toggle('endless',endless);
    if(s.port){
      $('play').classList.remove('urgent');
      for(const id of ['station','taskTip','gate','crisis','mutation','deadline'])$(id).hidden=true;
      set($('taskTip'),'');set($('bearing'),'');
      const boss=s.zombies.find(z=>z.lord&&Math.hypot(p.x-z.x,p.y-z.y)<625);
      $('boss').hidden=!boss;
      if(boss){
        const progress=Math.ceil(100*boss.hp/boss.maxHp);
        set($('boss').querySelector('span'),s.port.boss.name+' · '+(boss.weak?'破甲 ':boss.enraged?'狂暴 ':'')+progress+'%');
        $('boss').querySelector('i').style.width=progress+'%';
      }
      return;
    }
    $('mutation').hidden=!endless;
    if(endless){
      set($('mutation').querySelector('b'),s.camp.evolution);
      $('mutation').classList.toggle('bossNight',s.camp.bossNight);
    }
    set($('waveLimit'),endless?'/ ∞':'/ '+String(s.waves||5).padStart(2,'0'));
    const time=st?.deadline;
    $('deadline').hidden=time==null;
    $('play').classList.toggle('urgent',time!=null&&time<=12);
    if(time!=null)set($('deadline'),displayTime(Math.ceil(time)));
    set($('wave'),String(s.wave).padStart(2,'0'));
    set($('waveName'),st?.kind==='extract'?'撤离':s.chapter||Game.WAVES[s.wave-1]?.name||'行动');
    set($('left'),s.left);
    $('round').classList.toggle('nightmare',s.difficulty==='nightmare');
    const task=$('station'),hint=$('taskTip');
    task.hidden=hint.hidden=!st||s.phase!=='playing';
    $('gate').hidden=st?.kind!=='siege'||!st.started;
    if(camp&&!task.hidden){set($('bearing'),'');campMission(s,p,task,hint)}
    else if(!task.hidden) {
      // The chapter ticks advance at the same rate on every squad member's HUD.
      const key=s.wave+'-'+st.kind+'-'+st.serial+'-'+s.step;
      if(key!==lastObjective) {
        lastObjective=key;
        $('chapterLine').replaceChildren(...Array.from({length:s.steps||1},()=>el('i')));
        if(!$('embers').hidden&&task.animate)task.animate([{filter:'brightness(1.9)'},{filter:'brightness(1)'}],{duration:620});
      }
      const ticks=$('chapterLine').children;
      for(let i=0;i<ticks.length;i++){
        const fill=i<(s.step||1)-1?'100%':i===(s.step||1)-1?percent(st.progress):'0%';
        if(ticks[i].style.getPropertyValue('--fill')!==fill)ticks[i].style.setProperty('--fill',fill);
      }
      task.disabled=st.done;
      task.querySelector('svg').style.display=st.done?'none':'';
      task.querySelector('i').hidden=!st.salvos||!st.done;
      set($('objective'),s.steps?s.step+'/'+s.steps:'');
      const target=Charts.assignment(s,p)||st;
      const dx=target.x-p.x,dy=target.y-p.y,dist=Math.hypot(dx,dy);
      const dir=['东','东南','南','西南','西','西北','北','东北'][(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8];
      set($('bearing'),!st.done&&dist>230?dir+' '+Math.ceil(dist/Fortress.CELL)+'格':'');
      const goal=st.kind==='siege'?st:target;
      const progress=st.civilians?st.saved+'/'+st.civilians.length:st.kind==='extract'?Math.ceil(st.eta)+'s':
        st.kind==='siege'&&st.started?Math.ceil(st.duration*(1-st.progress))+'s':
        percent(st.stalled||st.vault&&target===st.aux?st.aux.progress:st.progress);
      const title=st.vault?(target===st.aux?'断电':'军械库'):st.kind==='loot'?'搜刮':st.kind==='extract'?'坚守':
        st.stalled&&target===st&&st.split?'守车':goal.label;
      const salvos=(st.salvos||0)+s.strikes.length;
      const reward=salvos?'空袭 ×'+salvos:'目标完成';
      set(task.querySelector('span'),st.done?reward:st.lord?title:title+' '+progress);
      task.style.setProperty('--done',percent(st.stalled||st.vault&&target===st.aux?st.aux.progress:st.progress));
      let call=st.done?'清除剩余感染者':st.tip;
      if(st.split&&st.aux&&s.players.filter(q=>q.hp&&q.connected).length>=2){
        if(st.kind==='relay'&&!st.burrowed)call='分守双塔 · A '+(st.crew?'就位':'空缺')+' / B '+(st.aux.crew?'就位':'空缺');
        if(st.kind==='battery')call=target===st.aux?'你去电台接应，等队友运到电池':'你运电池，队友在电台接应';
        if(st.stalled)call=target===st.aux?'你去'+st.aux.label+'，队友守车':'你守车，队友去'+st.aux.label;
      }
      if(st.kind==='loot'&&!st.done&&site){
        if(site.room!==st.room)call='额外补给 · 请跟随箭头找到关键物资';
        else if(st.vault)call=st.aux.progress?'警报已断电 · 现在搜箱可拿额外配件':'南门尚未断电 · 强开将惊动尸群';
        else if(p.search)call='保持在箱旁 · 搜刮时无法开火';
        else if(site.alarm)call='开箱会引来疾行者，守住南门';
        else call=document.documentElement.classList.contains('touch')?'点击下方搜刮按钮':'点击搜刮按钮或按 C';
      }
      if(!$('gate').hidden){
        const gate=$('gate');
        const hp=st.integrity/st.maxIntegrity;
        const hot=st.heat>=.72||!!st.overheat;
        const gunner=p.id===st.gunner;
        const alone=!s.players.some(q=>q.id!==p.id&&q.hp&&q.connected);
        if(alone&&st.aux&&!st.aux.done)call='可暂离火力圈 · 取弹链后返回';
        else if(st.integrity<=60)call='防线告急 · 圈内消耗 2 零件抢修';
        else if(st.gunner==null)call='防线无人 · 立即返回火力圈';
        else if(st.aux&&!st.aux.done){
          const action=target===st.aux?'去侧翼取弹链':gunner?'守住火力圈 · 侧翼有弹链':'掩护队友取弹链';
          call=action+' · '+Math.ceil(st.aux.left)+'s';
        }else if(!st.belt)call='弹链耗尽 · 用随身武器守住缺口';
        else if(gunner&&p.mounted&&p.aimTarget==null&&s.t-(st.lastShot||0)>.55)call='架枪待敌 · 射程内没有可见目标';
        else if(gunner)call=st.overheat?'暂用随身武器 · 等待枪管冷却':
          hot?'枪管发烫 · 松开攻击降温':'你操作重机枪 · 按住开火';
        else if(Math.hypot(p.x-st.x,p.y-st.y)<=st.r)call='机枪手停火后，按住攻击接管';
        else call='掩护机枪手 · 弹链剩余 '+st.belt+' 发';
        gate.classList.toggle('critical',hp<=.4);
        $('barrel').classList.toggle('hot',hot);
        set($('barrel'),!st.belt?'弹链耗尽':st.overheat?'冷却 '+st.overheat.toFixed(1)+'s':'枪温 '+percent(st.heat));
        set(gate.querySelector('b'),'防线 '+Math.ceil(hp*100)+'%');
        set(gate.querySelector('span'),'攻势 '+(st.assault||1)+'/3');
        gate.querySelector('i').style.width=100*hp+'%';
      }
      if(st.alertActive||st.arcActive)call=st.tip;
      if(st.civilians&&st.alertActive){
        const press=document.documentElement.classList.contains('touch')?'点标记':'按 Q';
        const action=Charts.canSilence(st,p)?press+' 切断尖啸':'进入橙圈，'+press+' 切断尖啸';
        call=action+(st.alertLeft?' · '+st.alertLeft+' 秒':'');
      }
      if(st.lord){
        const l=st.lord,alive=s.players.filter(q=>q.connected&&q.hp).length;
        if(l.first===p.id&&alive>1)call='守住侧翼 · 让队友击破另一个供血囊';
        if(l.lane&&alive>1)call=l.lane.by===p.id?'冲锋锁定你 · 横移，给队友留背身':'绕到金色散热口一侧射击';
        if(l.marker===p.id&&!l.weak&&alive>1)call='保持标记 · 等队友绕侧翼射击';
        if(l.weak&&l.left)call+=' · '+l.left+' 秒';
      }
      if(Charts.rendezvous(s)){
        const b=s.boat;
        call=b.crew===b.need?'快艇离港 '+b.eta+' 秒 · 离圈取消早撤':'全队到南岸早撤 · 已到 '+b.crew+'/'+b.need+' · 留 8 秒';
        set(task.querySelector('span'),b.label+' '+b.crew+'/'+b.need);
        task.style.setProperty('--done',percent(b.progress));
      }
      set(hint,call);
    }
    const boss=s.zombies.find(z=>z.type==='boss');
    $('boss').hidden=!boss;
    if(boss){
      const name=st?.lord?.name||'暴君';
      set($('boss').querySelector('span'),name+(boss.weak?' · 破甲 ':boss.enraged?' · 狂暴 ':' ')+Math.ceil(boss.hp/boss.maxHp*100)+'%');
      $('boss').querySelector('i').style.width=100*boss.hp/boss.maxHp+'%';
    }
    const incident=$('crisis'),cr=s.crisis,challenge=st?.challenge;
    incident.hidden=(!cr&&!challenge)||s.phase!=='playing';
    if(!incident.hidden) {
      // Share the radar's warning lane so the radio stays clear on mobile.
      incident.dataset.type=cr?.type||'challenge';
      set(incident.querySelector('b'),cr?.name||'关卡情报');
      set(incident.querySelector('p'),[cr?.tip,challenge].filter(Boolean).join(' · '));
      set(incident.querySelector('time'),cr?Math.ceil(cr.left)+'s':'');
    }
  }

  function playCamp(enabled) {
    $('play').classList.toggle('camp',enabled);
    $('shiftIcon').toggleAttribute('hidden',!enabled);
    if(!enabled&&$('play').dataset.shift){
      delete $('play').dataset.shift;
      $('play').classList.remove('alarm');
    }
  }

  // Count personal kills between snapshots, including multiple hits in one volley.
  let run;
  function streak(s,p) {
    const badge=$('streak');
    if(s.phase!=='playing'||!p.hp){
      run=null;
      badge.hidden=true;
      return;
    }
    if(!run||run.id!==p.id||s.t<run.last||p.kills<run.kills)
      run={id:p.id,last:s.t,kills:p.kills,count:0};
    if(s.t-run.last>3)run.count=0;
    const gained=p.kills-run.kills;
    if(gained){
      run.count+=gained;
      run.kills=p.kills;
      run.last=s.t;
    }
    badge.hidden=run.count<3;
    if(badge.hidden)return;
    if(gained){
      badge.classList.toggle('frenzy',run.count>=10);
      set(badge.querySelector('span'),run.count>=10?'火力压制':'连杀');
      set(badge.querySelector('b'),'×'+run.count);
      if(!$('embers').hidden&&badge.animate)badge.animate([{scale:'1.14'},{scale:'1'}],{duration:145});
    }
    badge.querySelector('i').style.transform='scaleX('+(1-(s.t-run.last)/3)+')';
  }

  function update(s, p, send) {
    if (currentRole !== p.role) {
      currentRole = p.role;
      $('powers').dataset.role=p.role;
      const spec = Game.ROLES[p.role];
      icon($('skill').querySelector('i'),p.role);
      set($('skill').querySelector('span'), spec.skill);
      $('skill').title = spec.desc;
      const tactic=Abilities.tactics[p.role];
      icon($('tactic').querySelector('i'),tactic.icon);
      set($('tactic').querySelector('span'),tactic.name);
      $('tactic').title=tactic.desc;
    }
    const resting = s.phase === 'break';
    BuildUI.update(s,p);
    const site=fieldKit(s,p);
    mission(s,p,site);
    streak(s,p);
    set($('hp'), p.hp);
    document.querySelector('.health div').style.width = 100 * p.hp / p.maxHp + '%';
    $('plates').style.width=100*(p.plates||0)/75+'%';
    $('vitals').classList.toggle('low', p.hp <= p.maxHp * .3);
    set($('members'), s.players.filter(q => q.connected).length + '/4');
    $('tactic').hidden=!s.chapter&&!s.port;
    power('tactic', p.tacticCd||0, p.tacticMax||1, !p.hp || resting);
    power('skill', p.skillCd, p.skillMax, !p.hp || resting);
    power('dash', p.dashCd, p.dashMax, !p.hp);
    power('ping', p.pingCd, Game.PING_CD, false);
    const canLink = p.linkTarget != null;
    const ping = $('ping'), cooling = s.chainCd && s.players.length > 1 && !resting;
    const interference=!!(p.hp&&s.station?.alertActive);
    const alert=interference&&Charts.canSilence(s.station,p);
    $('play').classList.toggle('signalAlert',interference);
    ping.classList.toggle('interrupt',alert);
    const timer = cooling ? Math.ceil(s.chainCd) : 0;
    ping.classList.toggle('linking', canLink&&!alert);
    icon(ping.querySelector('i'),!p.hp?'medic':canLink&&!alert?'chain':'ping');
    const pingStatus=timer?(s.camp?.endless?'标记 ': '标记 ⚡')+timer:'标记';
    set(ping.querySelector('span'), !p.hp ? '求救' : alert?'切断尖啸':canLink ? '引雷' : pingStatus);
    ping.title = !p.hp ? '呼叫救援 (Q)' : alert?'切断尖啸 (Q)':canLink ? '响应队友的集火标记，发动协同雷击 (Q)'
      : '标记 (Q)，右键可指定位置' + (timer ? ' · 雷击冷却 ' + timer + ' 秒' : '');
    const shield = p.shielded && s.fields.reduce((ttl, f) =>
      f.type === 'shield' && Math.hypot(f.x - p.x, f.y - p.y) <= f.r + .2 ? Math.max(ttl, f.ttl) : ttl, 0);
    const enemy = p.aimTarget!=null&&(s.zombies.find(z=>z.id===p.aimTarget)||s.rivals?.find(q=>q.id===p.aimTarget));
    const unavailable=!p.hp||s.phase!=='playing'||p.mounted||p.weapon==='frag';
    if(zones.firstElementChild.disabled!==unavailable){
      for(const button of zones.children)button.disabled=unavailable;
    }
    const held=$('attack').getAttribute('aria-pressed')==='true';
    const idle=held&&p.hp&&!p.reload&&!p.search&&!enemy&&(p.mounted||p.weapon==='saw');
    set($('attack').querySelector('span'),idle?'索敌':'开火');
    const advantage = enemy&&Charts.large(s) ? Math.round(Math.min(20,(Terrain.height(p.x,p.y)-Terrain.height(enemy.x,enemy.y))/3)) : 0;
    const gadget=s.gadgets?.find(item=>item.by===p.id);
    const tactical=p.burst||gadget?.ttl;
    const field=s.fields.find(f=>f.by===p.id);
    uptime($('skill'),field?.ttl||(p.role==='assault'&&p.skillCd>0?p.boost:0),field?.type==='shield'?4:field?8:5);
    uptime($('tactic'),tactical,Abilities.tactics[p.role].duration);
    set($('buffs'), [tactical&&Abilities.tactics[p.role].name+' '+tactical.toFixed(1)+'s', advantage>=4?'高地射程 +'+advantage+'%':'', shield && '免伤 ' + shield.toFixed(1) + 's', p.boost && '射速提升 ' + Math.ceil(p.boost) + 's'].filter(Boolean).join(' · '));
    const down = s.players.find(q => q.connected && !q.hp&&q.raid?.status!=='dead');
    const injured=s.station?.civilians?.filter(v=>v.status==='down').sort((a,b)=>a.bleed-b.bleed)[0];
    // Only interrupt the player with a wind-up they can actually react to.
    const threat=s.zombies.find(z=>z.wind&&Math.hypot(z.x-p.x,z.y-p.y)<
      (z.variant==='breaker'||z.variant==='jammer'||z.variant==='sapper'?570:330));
    const variant=threat&&Abilities.variants[threat.variant];
    let cue = '';
    if (p.raid?.status==='dead') cue='已阵亡 · 装备掉落，等待小队撤离';
    else if (!p.hp) cue = p.revive ? '救援中 ' + Math.round(100 * p.revive) + '%' :
      p.raid?.bleed?'已倒地 · 待救援 '+Math.ceil(p.raid.bleed)+' 秒':'已倒地 · 标记求救，或等待过关';
    else if(threat?.variant==='breaker')cue=document.documentElement.classList.contains('touch')?
      '破城者投石 · 点标记打断，力场护住工事':'破城者投石 · Q 标记打断，重装力场可护工事';
    else if(variant)cue=variant.name+' · '+variant.tip;
    else if (down) cue = down.revive ? '救援中 ' + Math.round(100 * down.revive) + '%' :
      '靠近 ' + down.name + ' 救援 · 多人更快';
    else if(injured)cue=injured.revive?'救治'+injured.name+' · '+percent(injured.revive):
      injured.name+' 倒地 · 进入红圈救人，剩 '+Math.ceil(injured.bleed)+' 秒';
    else if (canLink&&!alert) cue = document.documentElement.classList.contains('touch')
      ? '队友已标记 · 点「引雷」合击' : '队友已标记 · 按 Q 引雷合击';
    else if(p.sidearm&&s.parts)cue=document.documentElement.classList.contains('touch')?'职业枪没弹药了 · 打开背包补弹':'职业枪没弹药了 · 按 Z 补弹';
    $('cue').style.color=variant&&p.hp?variant.color:'';
    $('cue').hidden = !cue;
    set($('cue'), cue);
    crew(s, p);
    vote(s, p, send);
    if (s.t < lastMap || s.t - lastMap >= .06) {
      lastMap = s.t;
      minimap(s, p);
      if(expanded())minimap(s,p,true);
    }
  }

  function results(s, me) {
    const multi = s.players.length > 1;
    const title=s.port?'自由搜打撤':s.early?'南岸早撤':s.sortie?Campaign.stages[s.sortie].name:Game.MODES?.[s.mode]?.name||'港区行动';
    $('results').classList.toggle('won',s.phase==='won');
    const c=s.camp;
    $('summary').replaceChildren(
      stat('存活时长',displayTime(Math.floor(s.t))),stat('全队击杀',s.kills),
      s.port?stat('全队搜刮物资点',s.players.reduce((n,r)=>n+(r.searches||0),0)):c?stat('建材收集',c.gathered):stat('完成任务',s.stations),
      s.port?stat('成功撤离',s.players.filter(r=>r.raid?.status==='safe').length+'/'+s.players.length):c?stat('建成工事',c.built):stat('突发事件',s.eventCount||0));
    if(s.port)set($('report'),title+'　/　'+(s.port.wonBoss?'已击杀 '+s.port.boss.name:'第七港区'));
    else set($('report'),title+' · '+(s.difficulty==='nightmare'?'噩梦':'标准')+' · 第 '+s.wave+
      (c?c.phase==='night'?' 夜':' 天':' 章'));
    $('scores').replaceChildren(...s.players.map(p => {
      const row = el('div'), name = el('div');
      row.className = 'score';
      name.style.color = Art.colors[p.slot];
      const evac=p.raid?(p.raid.status==='safe'?' · 已撤离':p.raid.status==='dead'?' · 阵亡':' · 未撤离'):'';
      name.append(el('b', p.name + (p.id === me ? ' (你)' : '')), el('small', Game.ROLES[p.role].name+evac));
      row.append(name, stat('击杀', p.kills), stat('助攻', p.assists), stat('救起', p.revives),
        s.port?stat('击倒敌队',p.downs||0):c?stat('采集',p.gathered||0):stat('回血',p.healing),
        c?stat('建造',p.built||0):stat('个人搜刮点',p.searches||0),
        c?stat('修复',p.repairs||0):stat('转交',p.shares||0));
      return row;
    }));
    const teamLoot=s.players.reduce((total,p)=>total+(p.searches||0),0);
    const gifts=s.players.reduce((total,p)=>total+(p.shares||0),0);
    const extracted=s.players.filter(p=>p.raid?.status==='safe').length;
    const win=s.port?extracted+' 人撤离并带回装备。':s.mode==='raid'?(s.early?'快艇提前撤离':'关主已击败')+' · '+extracted+' 人带回装备。':'全队成功撤离。';
    const status=(s.phase==='won'?win:s.port?(s.failure==='timeout'?'港区已封锁。':'全队未能撤离。'):s.failure==='timeout'?'港区已封锁。跟随箭头，优先完成本章任务。':
      s.failure==='breach'?'防线被攻破。留人守住火力位，使用零件抢修。':'全员倒地。留好急救包，掩护队友救援。')+
      ' 全队搜刮 '+teamLoot+' 处 · 转交物资 '+gifts+' 次';
    const verdict=s.phase==='won'?'据点守住了，全队撤离。':
      s.failure==='noBase'?'天黑前点「建造」，选择空地放置核心。':
      s.failure==='breach'?'据点失守。留人修墙、补弹，优先修复核心。':
      s.failure==='timeout'?'未能及时击杀暴君。':'全员倒地。掩护队友救援。';
    set($('record'),c?.endless?verdict+' 守过 '+Math.max(0,s.wave-1)+' 夜 · 进化 '+c.evolution+' 阶 · 研发 '+c.tech.length+' 项':
      c?verdict+' 抢修 '+c.repairs+' 次 · 工事损失 '+c.broken+' 座':
      s.classic ? (s.phase === 'won' ? '小队突破了五波尸潮。' : '靠近倒地队友即可救援。') : status);
    const roster=s.roster||[],safe=roster.filter(v=>v.status==='safe'),lost=roster.filter(v=>v.status==='lost');
    $('afterword').hidden=!roster.length;
    if(roster.length){
      const v=safe[0];
      const memory=v? v.name+({
        nurse:'把白大褂撕成布条，给最后上车的伤员扎紧了绷带。',
        driver:'翻出一把备用钥匙，开走了停在路口的第二辆救护车。',
        porter:'在车厢里折了两排座椅，又腾出一副担架的位置。',
        scout:'用粉笔在门上画了箭头，给后面的人指路。'
      }[v.profile]):'车里的急救包一个都没拆。';
      set($('afterword'),'接应车记录　'+memory+(lost.length?' 点名时，'+lost.map(v=>v.name).join('、')+'的名字后面一片安静。':' '+safe.length+' 人登车，座位都有人应答。'));
    }
    set($('retry'), multi ? '全队重新集结' : '再来一局');
  }

  function gear(s, me) {
    if (!s) return;
    const p = s.players.find(q => q.id === me), spec = Game.ROLES[p.role];
    function item(tag,id,text){
      const row=el(tag);
      row.append(icon(el('i'),id),el('span',text));
      return row;
    }
    $('gear').replaceChildren(item('b',p.role,spec.name+' · '+spec.weapon+' · '+spec.skill),
      el('p', spec.desc),
      ...(s.chapter||s.port?[item('b',Abilities.tactics[p.role].icon,Abilities.tactics[p.role].name),el('p',Abilities.tactics[p.role].desc)]:[]),
      ...s.upgrades.map(id => item('p', id, Game.UPGRADES[id].name+'　'+Game.UPGRADES[id].desc)));
  }

  window.Hud = { update, results, gear, portrait, icon, expanded, expand, zone };
})();
