// Each sortie reshapes the normal five chapters. Votes still determine the
// first assignment, and the mission/evacuation director still owns outcomes.
;(function(){
  'use strict';
  const node=typeof module!=='undefined'&&module.exports;
  const T=node?require('./terrain.js'):globalThis.Terrain;
  const Evacuees=node?require('./evacuees.js'):globalThis.Evacuees;
  const stages=[
    {name:'自由行动',desc:'跟随七号诊所的无线电，穿过封锁区。',rule:'每局重新分配任务和物资'},
    {name:'七号病房',desc:'护士长拒绝独自撤离。把最后一批伤员带到车上。',rule:'每章有一人带伤。两人登车，全队职业技能就绪'},
    {name:'回声货道',desc:'旧炮台还在监听港区。尖锐的枪声会暴露你们的位置。',rule:'短点射，停火降噪。噪声满时离开炮击圈'},
    {name:'赤潮西风',desc:'西岸的储罐泄漏了。看好风向，别把伤员落在空地。',rule:'毒风来袭时进仓、躲在掩体东侧或展开护盾'},
    {name:'黎明封港',desc:'毒风正逼近诊所。伤员中有人知道炮台的停机码。',rule:'毒风与炮击同时来袭。救齐两人，本章炮台停火'}
  ];
  function allowed(profile,id){
    if(!Number.isInteger(id)||id<0||id>=stages.length)return false;
    const n=profile?.cleared;
    return id<=1||(Number.isInteger(n)&&n>=id-1&&n<stages.length);
  }
  const current=g=>g.mode==='raid'?(allowed({cleared:4},g.sortie)&&g.sortie||1):
    g.mode==='survival'&&Number.isInteger(g.sortie)&&stages[g.sortie]?g.sortie:0;
  const medevac=id=>id===1||id===4;
  const artillery=id=>id===2||id===4;
  function plan(g,legs){
    const id=current(g);
    if(!id)return legs;
    const out=legs.slice();
    // Only replace an optional field assignment. Never overwrite a vote,
    // the chapter's set piece, the first rescue, or the final extraction.
    if(medevac(id)&&!out.some(a=>a.kind==='rescue'))out[1]={kind:'rescue'};
    const priority=artillery(id)?(g.wave%2?'battery':'relay'):id===3?(g.wave%2?'scan':'loot'):null;
    if(priority&&!out.some(a=>a.kind===priority)){
      const i=out[2].kind==='rescue'?1:2;
      out[i]={kind:priority};
    }
    if(g.mode==='raid'){
      // A shorter five-leg expedition leaves time for free scavenging.
      // A voted route and the last-chapter bridge to extraction always stay.
      if(g.wave===1)return [out[0],out[1],out[3]];
      const field=out.slice(1,3);
      const priority=medevac(id)?'rescue':artillery(id)?(g.wave%2?'battery':'relay'):g.wave%2?'scan':'loot';
      const special=field.find(v=>v.kind===priority)||field[0];
      if(g.wave===5)return [out[0],special,...out.slice(4)];
      // Put the armory before the last leg so there's time to pick up the
      // contents and trade equipment before voting or sailing home.
      if(g.wave===2){
        const vault={kind:'loot',vault:true};
        return out[0].kind==='loot'||field[1].kind==='loot'?
          [out[0],field[0],vault,field[1]]:[out[0],vault,...field];
      }
      return [out[0],special,out[3]];
    }
    return out;
  }
  function begin(g){
    const id=current(g);
    if(!id){delete g.scenario;return}
    g.scenario={id,last:g.serial,noise:0,lastShot:-Infinity,ready:0,offline:false,
      wind:g.t+(id===4?12:16),pulse:0};
  }
  function alert(g,s,text){g._event('challenge',s).text=text}
  function open(g,s){
    const q=g.scenario;
    if(!q)return;
    if(medevac(q.id)&&s.civilians){
      const patient=s.civilians[1];
      patient.hp=Math.ceil(patient.maxHp*.5);
      q.patient=patient.name;
    }
    describe(g,s,q);
  }
  function finish(g,s){
    const q=g.scenario;
    if(!q||!medevac(q.id)||s.saved!==2)return;
    if(q.id===1){
      for(const p of g.players)if(p.connected&&p.hp>0)p.skillCd=0;
      alert(g,s,'全员登车，诊所已为全队恢复职业技能');
    }else{
      q.offline=true;q.noise=0;
      alert(g,s,'停机码已确认，炮台本章停火');
    }
  }
  // Count actual rounds once, even if a shot remains in several LAN frames.
  // The emplacement is already a known military position. Automated turrets
  // are also a useful way to cover a quiet courier.
  function listen(g,q,team,dt){
    if(q.offline||q.ready>g.t)return;
    let source;
    for(let i=g.events.length-1;i>=0&&g.events[i].id>q.last;i--){
      const e=g.events[i];
      if(e.type!=='shot'||e.heavy||e.weapon==='turret')continue;
      const p=team.find(p=>p.id===e.by);
      if(!p)continue;
      source=source||p;
      q.lastShot=g.t;
      const loud=e.special==='rail'||e.special==='frag'||e.weapon==='guard'||e.weapon==='engineer';
      q.noise+=(e.pistol?6:loud?23:10)*(e.noise??1)/Math.sqrt(team.length);
    }
    if(g.t-q.lastShot>.45)q.noise=Math.max(0,q.noise-42*dt);
    if(!source||q.noise<100)return;
    // Lock the impact point at the shot. The shooter can deliberately draw
    // fire away from an injured group and roll clear before it lands.
    const duration=1.95;
    g.hazards.push({id:++g.serial,by:0,type:'blast',x:source.x,y:source.y,
      r:116,duration,ttl:duration,damage:24});
    alert(g,g.station,'炮台锁定了'+source.name+'，离开落弹圈！');
    q.noise=0;q.ready=g.t+(q.id===4?7:9);
  }
  function sheltered(g,p){
    return T.roomAt(p.x,p.y)||g._shield(p)||!T.clear({x:p.x-210,y:p.y},p);
  }
  function wind(g,q,team){
    const t=q.wind-g.t;
    if(t>6)return;
    if(!q.warned){
      q.warned=true;
      alert(g,g.station,'西边起风，进仓或躲到掩体右侧！');
    }
    const exposed=[...team,...(g.station.civilians||[]).filter(v=>v.status==='following')]
      .filter(p=>!sheltered(g,p));
    q.exposed=exposed.length;
    if(t+q.pulse*1.8>1e-8)return;
    // Three pulses. Re-evaluate everyone on each impact, including a guard
    // who raised a shield after the warning or an escort leaving a doorway.
    for(const p of exposed){
      if(p.status==='following')Evacuees.hurt(g,p,6,0);
      else g.hurt(p,8,0);
    }
    if(++q.pulse===3){
      q.wind+=q.id===4?23:27;
      q.pulse=0;q.warned=false;
    }
  }
  function describe(g,s,q){
    const hurt=s.civilians?.[1];
    const patient=hurt?.status==='waiting'?q.patient+'带伤 · ':'';
    if(q.id>=3)s.windWarning=!!q.warned;
    if(q.warned){
      const left=q.wind-g.t;
      const tip=left>0?'毒风 '+Math.ceil(left)+' 秒':'毒风中';
      s.challenge=tip+(q.exposed?' · '+q.exposed+' 人暴露，进仓或贴掩体右侧':' · 全员有掩护');
      return;
    }
    if(q.id===1){
      s.challenge=patient+'每章救齐两人，全队职业技能就绪';
      return;
    }
    const status=q.offline?'炮台已停火':q.ready>g.t?'炮台装填 '+Math.ceil(q.ready-g.t)+' 秒':
      '枪声 '+Math.floor(q.noise)+'%';
    if(q.id===2)s.challenge=status+' · 停火降噪，避开落弹圈';
    else if(q.id===3)s.challenge='西风 '+Math.ceil(q.wind-g.t)+' 秒 · 进仓或贴掩体右侧';
    else s.challenge=patient+status+' · '+(s.civilians?'救齐两人停炮':'西风 '+Math.ceil(q.wind-g.t)+' 秒');
  }
  function tick(g,dt,team){
    const q=g.scenario;
    if(!q)return;
    if(artillery(q.id))listen(g,q,team,dt);
    if(q.id>=3)wind(g,q,team);
    q.last=g.serial;
    describe(g,g.station,q);
  }
  const api={stages,allowed,plan,begin,open,tick,finish};
  if(node)module.exports=api;
  else globalThis.Campaign=api;
})();
