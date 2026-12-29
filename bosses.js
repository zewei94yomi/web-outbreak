// The host validates each damage source. Clients receive telegraphs, the
// open weak point and the tactical objective, never a damage multiplier.
;(function(){
  'use strict';
  const node=typeof module!=='undefined'&&module.exports;
  const T=node?require('./terrain.js'):globalThis.Terrain;
  const specs=[
    null,
    {name:'缝合主母',weakness:'两人分头摧毁供血囊，再集火胸腔',solo:'击破两枚供血囊，切断再生',color:'#ff708b'},
    {name:'铁棘冲车',weakness:'一人引开冲锋，队友绕到背后打散热口',solo:'引出冲锋，横移避开后射击',color:'#ffc161'},
    {name:'蚀潮祭司',weakness:'一人守住净化圈，队友在圈外打毒囊',solo:'进入净化圈取得 5 秒破甲',color:'#acfa58'},
    {name:'断港指挥官',weakness:'一人标记，队友从另一侧开火破盾',solo:'靠近后标记并开火击穿屏障',color:'#cb9cff'}
  ];
  const live=p=>p.connected&&p.hp>0;
  const distance=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
  function id(g){
    if(g.mode!=='raid'&&g.mode!=='survival')return 0;
    return Number.isInteger(g.sortie)&&specs[g.sortie]?g.sortie:g.mode==='raid'?1:0;
  }
  function flank(z,a,b){
    const dot=(a.x-z.x)*(b.x-z.x)+(a.y-z.y)*(b.y-z.y);
    return dot<=.5*distance(z,a)*distance(z,b);
  }
  function behind(z,p){
    return (p.x-z.x)*Math.cos(z.facing)+(p.y-z.y)*Math.sin(z.facing)<-.12*distance(z,p);
  }
  const inside=(v,p)=>distance(v,p)<=v.r&&T.clear(v,p);
  function notify(g,text){
    g._event('challenge',g.station).text=text;
  }
  function hint(g,z,text){
    const s=g.station;
    s.lord.weak=!!z.weak;
    s.lord.left=Number.isFinite(z.open)?Math.max(0,Math.ceil(z.open-g.t)):0;
    s.tip=text;
  }
  function open(g,z,duration){
    z.open=g.t+duration;
    if(!z.weak)notify(g,specs[z.lord].name+' · 弱点暴露，集中火力！');
    z.weak=true;
  }

  // Always place organs and cleansing gear on reachable ground, on the
  // same side of a wall as the boss. A corner may require a smaller orbit.
  function socket(z,a,other){
    const spots=[];
    for(let i=0;i<16;i++){
      const turn=(i%2?1:-1)*Math.ceil(i/2)*Math.PI/8;
      for(const r of [167,120,90,72]){
        const p={x:Math.round(z.x+Math.cos(a+turn)*r),y:Math.round(z.y+Math.sin(a+turn)*r)};
        if(!T.walkable(p.x,p.y,25)||!T.clear(z,p,18))continue;
        if(!other||distance(other,p)>112)return p;
        spots.push(p);
      }
    }
    return spots.at(0)||{x:z.x,y:z.y};
  }
  function vessel(g,z,key,side,other){
    const at=socket(z,z.a+side*Math.PI/2,other);
    const hp=Math.ceil((z.enraged?12:8)*Math.sqrt(g.spawnScale));
    const pod={id:++g.serial,type:'tank',r:23,vessel:key,speed:0,a:0,
      hp,maxHp:hp,...at};
    g.zombies.push(pod);
    return pod;
  }
  function bottles(g,z){
    const a=vessel(g,z,'A',1),b=vessel(g,z,'B',-1,a);
    z.first=null;z.weak=false;
    g.station.lord.nodes=[a,b].map(({id,vessel,x,y,r})=>({id,x,y,r,label:'供血囊 '+vessel}));
  }
  function spring(g,z){
    const pos=socket(z,z.a);
    g.station.lord.pad={...pos,r:79,label:'净化圈',crew:0};
    z.open=0;z.weak=false;
  }
  function attach(g,z){
    const k=id(g);
    if(!k||g.station.kind!=='hunt')return;
    z.lord=k;z.open=0;z.weak=false;z.attack=1.3;
    g.station.label=specs[k].name;
    g.station.lord={id:k,name:specs[k].name,weak:false};
    if(k===1)bottles(g,z);
    if(k===3)spring(g,z);
    g.station.tip=g.players.filter(live).length>1?specs[k].weakness:specs[k].solo;
  }

  // The aim assist and the damage resolver share a read-only eligibility
  // check. A lock, by itself, must never open an armor window.
  function source(g,z,p){
    if(p?.type==='turret')p=g.players.find(q=>q.id===p.by);
    const s=g.station,team=g.players.filter(live);
    if(!s?.lord||!p||!live(p)||s.kind!=='hunt')return null;
    if(z.vessel){
      const mother=g.zombies.find(v=>v.lord===1);
      return mother&&(team.length===1||mother.first!==p.id)?mother:null;
    }
    if(z.lord===1)return z.weak?p:null;
    if(z.lord===2){
      if(!(z.open>g.t))return null;
      if(team.length>1&&(z.bait===p.id||!behind(z,p)))return null;
      return p;
    }
    if(z.lord===3){
      const pad=s.lord.pad;
      if(team.length===1)return (g.port?g.purifiedUntil:z.open)>g.t||inside(pad,p)?p:null;
      return !inside(pad,p)&&team.some(q=>inside(pad,q))?p:null;
    }
    if(z.lord!==4)return null;
    if(z.open>g.t)return p;
    return team.find(q=>g.pings.some(m=>m.kind==='focus'&&m.target===z.id&&m.by===q.id)&&
      (team.length===1||q!==p&&flank(z,p,q)));
  }
  const canHit=(g,z,p)=>!!source(g,z,p);
  function damage(g,z,p,amount){
    const partner=source(g,z,p);
    if(!partner)return 0;
    if(z.vessel&&amount>=z.hp&&partner.first==null)partner.first=p.id;
    if(z.lord===4&&z.open<=g.t){
      open(g,z,z.enraged?3.5:4.5);
      z.contributors??=new Map();z.contributors.set(partner.id,g.t);
    }
    return amount;
  }

  function mother(g,z,target,team,d,visible,warn){
    const tactic=g.station.lord;
    tactic.nodes=tactic.nodes.filter(n=>g.zombies.some(v=>v.id===n.id));
    if(!tactic.nodes.length){
      if(!z.weak)open(g,z,Infinity);
      hint(g,z,'供血已断 · 集火胸腔');
    }else{
      const first=team.length>1&&team.find(p=>p.id===z.first);
      tactic.first=first?.id;
      hint(g,z,first?'换人击破 '+tactic.nodes[0].label:team.length>1?'两人分别击破 A、B 供血囊':specs[1].solo);
    }
    if(visible&&d<522&&z.attack<=0){
      // As long as the sacs are alive, the lethal pulse radiates out of
      // each one. Advancing straight at either sac comes at a cost.
      for(const n of tactic.nodes)warn(g,z.id,'acid',n,96,1.65,16);
      warn(g,z.id,'blast',target,z.weak?110:78,1.45,18);
      z.attack=z.enraged?2.7:3.4;
    }
    return z.weak?(z.enraged?1.2:.97):0;
  }

  function ram(g,z,target,team,d,visible,warn){
    const l=g.station.lord;
    // Freeze the facing before the first telegraph. Sidestepping changes
    // who is safe, never who was bait or which side is considered rear.
    if(!l.lane&&visible&&d<510&&z.attack<=0){
      z.facing=Math.atan2(target.y-z.y,target.x-z.x);z.bait=target.id;
      const reach=Math.min(d+96,420),dx=Math.cos(z.facing),dy=Math.sin(z.facing);
      let x=z.x,y=z.y;
      for(let n=8;n<reach;n+=8){
        const u=z.x+dx*n,v=z.y+dy*n;
        if(!T.walkable(u,v,z.r))break;
        x=u;y=v;
      }
      z.ramAt=g.t+1.8;
      l.lane={x,y,sx:z.x,sy:z.y,angle:z.facing,by:z.bait};
      const steps=Math.max(1,Math.ceil(distance(z,l.lane)/76));
      for(let i=1;i<=steps;i++)warn(g,z.id,'blast',{
        x:z.x+(x-z.x)*i/steps,y:z.y+(y-z.y)*i/steps
      },62,1.8+.32*i/steps,18);
      z.open=z.ramAt+(team.length===1?4.8:z.enraged?3.6:4.25);
      z.weak=true;
    }
    if(l.lane){
      const lane=l.lane,f=Math.max(0,Math.min(1,(g.t-z.ramAt)/.32));
      z.x=lane.sx+(lane.x-lane.sx)*f;z.y=lane.sy+(lane.y-lane.sy)*f;
      if(g.t>=z.open){
        delete l.lane;
        z.weak=false;z.attack=z.enraged?1.15:1.65;
      }else{
        const lure=team.find(p=>p.id===lane.by);
        const name=lure?lure.name.slice(0,6):'诱饵';
        hint(g,z,team.length===1?(f<1?'横移躲冲锋 · 射击发热机体':'过热停机 · 全力射击'):
          name+' 引冲锋 · 队友绕后射击');
        return 0;
      }
    }
    hint(g,z,team.length===1?'诱使它冲锋，趁过热射击':'一人靠近引冲锋，队友准备绕后');
    return z.enraged?1.36:1;
  }

  function cleansing(total,holders,until,t){
    const solo=total===1;
    const weak=solo?until>t:holders>0&&holders<total;
    const tip=solo?(weak?'净化生效 · 立即打毒囊':specs[3].solo):
      !holders?'派人守净化圈，队友在圈外开火':
        weak?'净化生效 · 圈外队友打毒囊':'留一人守圈，其他人出圈开火';
    return {weak,tip,left:solo?Math.max(0,Math.ceil(until-t)):0};
  }
  function priest(g,z,target,team,d,visible,warn){
    const l=g.station.lord;
    if(distance(z,l.pad)>390||!T.clear(z,l.pad)&&!l.pad.crew)spring(g,z);
    const pad=l.pad;
    const holders=team.filter(p=>inside(pad,p));
    pad.crew=holders.length;
    if(holders.length)z.open=g.t+5;
    if(team.length>1)z.open=0;
    const {weak,tip}=cleansing(team.length,holders.length,z.open,g.t);
    z.weak=weak;
    hint(g,z,tip);
    if(visible&&d<520&&z.attack<=0){
      warn(g,z.id,'acid',pad,54,1.58,14);
      for(const p of team)if(!inside(pad,p)&&distance(z,p)<480)
        warn(g,z.id,'acid',p,z.enraged?94:76,1.38,16);
      z.attack=z.enraged?2.65:3.75;
    }
    return visible&&d<215?0:.93;
  }

  function captain(g,z,target,team,d,visible,warn){
    const l=g.station.lord;
    z.weak=z.open>g.t;
    const marker=team.find(q=>g.pings.some(m=>m.kind==='focus'&&m.target===z.id&&m.by===q.id));
    l.marker=marker?.id;
    hint(g,z,z.weak?'屏障瓦解 · 集火指挥核心':
      team.length===1?specs[4].solo:
      marker?'队友从另一侧开火 · 夹角至少 60°':'一人标记，另一人绕侧翼射击');
    if(visible&&d<465&&z.attack<=0){
      // Stagger concentric barrages. A group that never changes angles
      // remains in the blast even after backing away from the nearest arc.
      const axis=Math.atan2(target.y-z.y,target.x-z.x);
      for(let i=0;i<6;i++){
        const a=axis+i*Math.PI/3,r=i%2?220:146;
        warn(g,z.id,'blast',{x:z.x+Math.cos(a)*r,y:z.y+Math.sin(a)*r},74,1.42+i%2*.48,18);
      }
      if(z.enraged)warn(g,z.id,'blast',z,108,2.27,20);
      z.attack=z.enraged?2.9:3.65;
    }
    return z.weak?.44:z.enraged?1.18:.92;
  }
  function special(g,z,target,d,visible,warn){
    const team=g.players.filter(p=>live(p)&&(!g.port||p.squad===target.squad));
    return [null,mother,ram,priest,captain][z.lord](g,z,target,team,d,visible,warn);
  }
  const api={id,specs,canHit,damage,attach,special,cleansing};
  if(node)module.exports=api;else globalThis.Bosses=api;
})();
