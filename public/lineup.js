// An isolated field guide. Nothing here joins a room or changes a loadout.
;(function(){
  'use strict';
  const open=document.getElementById('inspect');
  const two=n=>String(n).padStart(2,'0');
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const icon=id=>'<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><use href="#i-'+id+'"/></svg>';
  const groups=['干员','感染者','首领'];
  const roster=[
    Object.entries(Game.ROLES).map(([role,r],i)=>{
      const skill=Abilities.tactics[role];
      return {role,name:r.name,slot:i,label:r.weapon+'　/　'+r.hp+' HP',
        intel:[[r.skill,r.desc],[skill.name,skill.desc]]};
    }),
    [
      ['normal','普通感染者','清出一条退路再换弹，别让尸群从两侧包抄。'],
      ['fast','疾行者','会快速贴近目标。后撤时优先清除，掩护队友换弹。'],
      ['spitter','喷吐者','远距离喷吐酸液。离开落点，利用掩体靠近。'],
      ['tank','重型感染者','近身威胁大。留出射界，在它靠近前集中火力。'],
      ['boss','暴君','不会被扫腿或轰飞。守住据点，从侧翼清掉杂兵。']
    ].map(([type,name,tip])=>({type,name,label:'基础型',intel:[['应对',tip]]})).concat(
      Object.entries(Abilities.variants).map(([variant,v])=>({
        type:variant==='lunge'?'fast':['siren','breaker'].includes(variant)?'tank':'normal',
        variant,name:v.name,label:'变异型　/　蓄力 '+v.duration+' 秒',intel:[['应对',v.tip]],color:v.color
      }))
    ),
    Bosses.specs.slice(1).map((b,i)=>({
      type:'boss',lord:i+1,name:b.name,label:['再生组织','背部散热口','毒囊','屏障核心'][i],
      intel:[['小队',b.weakness],['单人',b.solo]]
    }))
  ];
  const home=document.getElementById('home');
  const dialog=document.createElement('dialog');
  dialog.id='lineup';
  dialog.setAttribute('aria-labelledby','guideTitle');
  dialog.innerHTML=`
    <div class="lg-head">
      <h2 id="guideTitle"><span>07</span>作战图鉴</h2>
      <div class="lg-tabs" role="group" aria-label="档案类别">
        ${groups.map(s=>'<button>'+s+'</button>').join('')}
      </div>
      <button class="lg-close" aria-label="关闭图鉴" autofocus>${icon('x')}</button>
    </div>
    <div class="lg-list" role="group" aria-label="选择档案"></div>
    <div class="lg-info" aria-live="polite" aria-atomic="true">
      <div class="lg-code"></div><h3></h3><strong></strong><dl></dl>
    </div>
    <div class="lg-view">
      <div class="lg-stage"></div>
      <div class="lg-flat" hidden><i></i>${icon('skull')}<span>当前设备无法显示 3D，已切换至图文档案</span></div>
      <div class="lg-lens">
        <button aria-label="放大">+</button><button title="重置视角" aria-label="重置视角">${icon('aim')}</button><button aria-label="缩小">−</button>
      </div>
      <span class="lg-tip">拖动旋转　·　双指或滚轮缩放</span>
    </div>
    <div class="lg-actions" role="group" aria-label="动作演示">
      <button>${icon('arrow')}行进</button><button>${icon('aim')}<span></span></button>
      <button>${icon('danger')}受击</button><button>${icon('dna')}弱点</button>
      <div class="lg-range" role="group" aria-label="部位伤害演示" hidden>
        <button data-impact="head">${icon('skull')}爆头</button>
        <button data-impact="legs">${icon('aim')}扫腿</button>
        <button data-impact="blast" title="近距离霰弹击飞">${icon('ammo')}霰弹</button>
        <button data-impact="reset">${icon('back')}复位</button>
      </div>
    </div>`;
  document.body.append(dialog);
  const find=sel=>dialog.querySelector(sel);
  const tabs=[...find('.lg-tabs').children],list=find('.lg-list'),stage=find('.lg-stage');
  const [walk,attack,hit,special]=find('.lg-actions').children;
  const range=find('.lg-range'),tip=find('.lg-tip'),tipText=tip.textContent;
  function markDemo(mode,text=tipText){
    for(const b of range.querySelectorAll('button:not([data-impact=reset])'))press(b,b.dataset.impact===mode);
    tip.textContent=text;
    tip.classList.toggle('lg-feedback',!!mode);
  }
  const [plus,reset,minus]=find('.lg-lens').children;
  const fallback=find('.lg-flat');
  const press=(el,v)=>el.setAttribute('aria-pressed',v);
  let section=0,index=0,viewer=null;
  function portrait(el,i){
    el.className='mug';
    el.style.setProperty('--col',i*100/3+'%');
    el.style.setProperty('--row',section===2?'100%':'0%');
  }
  function select(n){
    index=n;
    const group=roster[section],item=group[n];
    [...list.children].forEach((el,i)=>press(el,i===n));
    find('.lg-code').textContent=['OPERATOR','INFECTED','BOSS'][section]+'   /   '+two(n+1);
    find('.lg-info h3').textContent=item.name;
    find('.lg-info strong').textContent=item.label;
    find('.lg-info dl').replaceChildren(...item.intel.flatMap(([key,entry])=>
      [Object.assign(document.createElement('dt'),{textContent:key}),
       Object.assign(document.createElement('dd'),{textContent:entry})]));
    attack.lastElementChild.textContent=item.role?'开火':'扑击';
    special.hidden=!item.lord&&!item.role&&!item.variant;
    range.hidden=section!==1||item.type==='boss';
    dialog.toggleAttribute('data-range',!range.hidden);
    markDemo(null);
    special.innerHTML=item.lord?icon('dna')+'弱点':item.role?icon('ammo')+'换弹':icon('hour')+'蓄力';
    press(walk,false);press(special,false);
    portrait(fallback.firstElementChild,n);
    viewer?.load(item);
  }
  function change(k,n=0){
    section=k;
    tabs.forEach((tab,i)=>press(tab,i===k));
    dialog.dataset.kind=['crew','mob','boss'][k];
    list.replaceChildren(...roster[k].map((entry,i)=>{
      const b=document.createElement('button');
      if(k!==1){
        const img=document.createElement('i');
        portrait(img,i);
        b.append(img);
      }else b.style.setProperty('--tag',entry.color||'#c4d5cd');
      b.append(Object.assign(document.createElement('span'),{textContent:entry.name}));
      b.onclick=()=>select(i);
      return b;
    }));
    select(n);
  }
  tabs.forEach((tab,i)=>tab.onclick=()=>change(i));
  function release(){
    viewer?.dispose();viewer=null;
    stage.replaceChildren();
  }
  function flat(){
    release();
    dialog.classList.add('lg-idle');
    fallback.hidden=false;
  }
  function close(){
    release();
    if(dialog.open)dialog.close();
  }
  find('.lg-close').onclick=close;
  dialog.addEventListener('cancel',close);
  dialog.addEventListener('close',()=>{if(!dialog.open)release()});
  dialog.addEventListener('keydown',e=>{
    e.stopPropagation();
    if(e.key==='Escape'){e.preventDefault();close()}
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();
      const total=list.childElementCount;
      select((index+(e.key==='ArrowLeft'?total-1:1))%total);
      list.children[index].focus({preventScroll:true});
    }
  });
  window.addEventListener('pagehide',close);
  new MutationObserver(()=>{
    if(dialog.open&&home.hidden)close();
  }).observe(home,{attributes:true,attributeFilter:['hidden']});
  open.onclick=()=>{
    if(dialog.open||home.hidden)return;
    const current=home.querySelector('#roles [aria-pressed=true]')?.dataset.role;
    change(0,Math.max(0,roster[0].findIndex(entry=>entry.role===current)));
    dialog.classList.remove('lg-idle');
    fallback.hidden=true;
    dialog.showModal();
    try{
      const canvas=document.createElement('canvas');
      stage.append(canvas);
      const gl=window.THREE&&window.createActors&&
        (canvas.getContext('webgl2',{antialias:true,alpha:true})||canvas.getContext('webgl',{antialias:true,alpha:true}));
      if(!gl)return flat();
      canvas.addEventListener('webglcontextlost',()=>{if(canvas.isConnected)flat()},{once:true});
      viewer=studio(THREE,canvas,gl);
      viewer.load(roster[0][index]);
    }catch(error){
      console.warn('作战图鉴使用图文模式',error);
      flat();
    }
  };
  plus.onclick=()=>viewer?.zoom(1.2);
  minus.onclick=()=>viewer?.zoom(1/1.2);
  reset.onclick=()=>viewer?.reset();
  walk.onclick=()=>press(walk,viewer?.walk());
  attack.onclick=()=>viewer?.attack();
  hit.onclick=()=>viewer?.hit();
  special.onclick=()=>press(special,viewer?.special());
  for(const b of range.children)b.onclick=()=>viewer?.demo(b.dataset.impact);

  // The turntable is painted once per visit. Its etched scale, inlaid rim and
  // contact shadow share a single texture and a single draw call.
  function deck(T){
    const c=document.createElement('canvas');
    c.width=c.height=1024;
    const g=c.getContext('2d');
    g.translate(512,512);
    g.fillStyle='#344349';g.fillRect(-512,-512,1024,1024);
    const ring=(r,w,col)=>{
      g.beginPath();g.arc(0,0,r,0,Math.PI*2);g.strokeStyle=col;g.lineWidth=w;g.stroke();
    };
    for(let j=0;j<700;j++)ring(Math.random()*512,Math.random()*3,Math.random()<.5?'#c1fcff08':'#050a0e10');
    ring(471,84,'#172328');ring(490,2,'#648084');ring(434,4,'#6b898c');
    ring(405,5,'#142023');ring(396,2,'#66767a');ring(277,3,'#202f32');
    for(let j=0;j<144;j++){
      g.rotate(Math.PI/72);
      g.fillStyle=j%6?'#758989':'#f6904f';
      g.fillRect(-2,447,j%6?2:7,j%6?11:27);
      if(j%12===0){
        g.fillStyle='#1b2c33';g.fillRect(-2,277,4,128);
        g.fillStyle='#080f14';g.fillRect(-7,413,14,9);
      }
    }
    const shade=g.createRadialGradient(0,0,24,0,0,240);
    shade.addColorStop(0,'#02060aef');shade.addColorStop(.42,'#020608aa');shade.addColorStop(1,'#06090e00');
    g.fillStyle=shade;g.fillRect(-240,-240,480,480);
    const map=new T.CanvasTexture(c);
    map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
    return map;
  }

  function studio(T,canvas,gl){
    const renderer=new T.WebGLRenderer({canvas,context:gl,alpha:true,antialias:true});
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.75));
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.08;
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=T.PCFSoftShadowMap;
    const scene=new T.Scene(),model=new T.Group();
    scene.add(model);
    const actors=createActors(T,model);
    const camera=new T.PerspectiveCamera(27,1,.5,650);
    const extra=new T.Group();scene.add(extra);
    const add=(mesh,x=0,y=0,z=0)=>{
      extra.add(mesh);mesh.position.set(x,y,z);return mesh;
    };
    add(new T.HemisphereLight(0xcdedff,0x877460,1.52));
    const key=add(new T.DirectionalLight(0xffdfbd,3.5),-65,118,70);
    key.castShadow=true;
    key.shadow.mapSize.set(1024,1024);
    Object.assign(key.shadow.camera,{left:-59,right:59,top:70,bottom:-37,near:30,far:265});
    key.shadow.normalBias=.15;key.shadow.bias=-.00015;
    add(new T.DirectionalLight(0x7be0ff,6.1),42,32,-36);
    add(new T.DirectionalLight(0xff8355,3.5),-25,8,-48);
    const plinth=add(new T.Group());
    const floor=new T.Mesh(new T.CircleGeometry(31,96),
      new T.MeshLambertMaterial({map:deck(T),color:0xa8bdc2}));
    plinth.add(floor);floor.position.y=-.25;
    floor.rotation.x=-Math.PI*.5;floor.receiveShadow=true;
    const base=new T.Mesh(new T.CylinderGeometry(31,30,1.81,96),new T.MeshStandardMaterial({color:0x172026}));
    const rim=new T.Mesh(new T.CylinderGeometry(30.24,30.24,.22,96),new T.MeshBasicMaterial({color:0xff7024}));
    base.position.y=-1.18;rim.position.y=-1.96;plinth.add(base,rim);
    // Flash and actor batches are siblings. Both inherit the display scale
    // once, while muzzle() supplies a position in unscaled actor coordinates.
    const spark=new T.Group();
    model.add(spark);
    const burst=new T.Mesh(new T.OctahedronGeometry(),
      new T.MeshBasicMaterial({color:0xffebaa,transparent:true,blending:T.AdditiveBlending}));
    burst.position.z=4;
    spark.add(burst,new T.PointLight(0xff8c36,680,36));
    const feedback=add(new T.PointLight(0xff4928,0,70),0,43,35);
    // Share the combat impact renderer. The isolated studio has one local
    // light instead of the port's ground illumination atlas.
    const effects=new T.Group();
    model.add(effects);
    const kinetics=createKinetics(T,effects,{glow:{point(x,y,z,r,c,k){
      feedback.color.setHex(c);
      feedback.intensity=Math.max(feedback.intensity,1200*k);
    }}});
    // Add the light to a transparent canvas without stamping the alpha of
    // the whole billboard over the CSS backdrop at the edges of a flash.
    for(const {material} of effects.children)if(material.blending===T.AdditiveBlending){
      material.blending=T.CustomBlending;
      material.blendSrc=material.blendDst=T.OneFactor;
      material.blendSrcAlpha=T.ZeroFactor;material.blendDstAlpha=T.OneFactor;
    }
    const floorAt=()=>0;
    let drill=null,clip=0,actorRow;
    let subject,world,heading,yaw,pitch,distance,zoom;
    let raf=0,last=0,time=0,fired=-1e4,taken=-1e4,rounds=0;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const resetView=()=>{
      zoom=1;
      yaw=heading=subject.role?-.49:.43;
      pitch=subject.type==='fast'?.17:.135;
    };
    function load(row){
      actors.reset();
      kinetics.reset();actorRow=row;drill=null;
      plinth.scale.set(1,1,1);
      plinth.position.z=0;feedback.position.set(0,43,35);feedback.color.setHex(0xff4928);
      const {role,slot,type,lord,variant}=row;
      subject={id:type==='normal'?3+index%3:2,x:0,y:0,a:Math.PI/2,hp:100,maxHp:100,slot,role,type,lord,variant,weak:false};
      world={preview:true,players:role?[subject]:[],zombies:role?[]:[subject]};
      // Resting heights including the highest silhouette features, such as
      // antennae and the commander's crown. Keep the lens fixed while walking.
      const height=role?(role==='guard'?75:70):lord?[0,148,128,151,156][lord]:
        ({jammer:70,sapper:59,breaker:79,siren:80})[variant]||
        ({normal:53,fast:42,spitter:60,tank:75,boss:119})[type];
      model.scale.setScalar((lord===1?59:62)/height);
      fired=taken=-1e4;rounds=0;
      resetView();
      actors.update(world,subject.id,time,.016);
    }
    function restore(){
      if(!drill)return;
      load(actorRow);press(walk,false);press(special,false);markDemo(null);
    }
    // Keep time and coordinates in snapshot units. Only the studio camera
    // and the plinth change scale. No command is ever sent to a live game.
    function demo(mode){
      if(mode==='reset'){select(index);return}
      if(range.hidden)return;
      restore();
      subject.wind=0;subject.moving=false;press(walk,false);press(special,false);
      const distance=mode==='blast'?(subject.type==='tank'?35:53)/model.scale.x:0;
      drill={mode,distance,start:time+(reduced?0:210),launched:false};
      const angle=mode==='head'?.46:mode==='blast'?1.27:1.04;
      heading=yaw+Math.atan2(Math.sin(angle-yaw),Math.cos(angle-yaw));
      pitch=mode==='legs'?.3:.17;
      zoom=1;
      markDemo(mode,mode==='head'?'头部命中':mode==='legs'?'腿部命中':'近距离霰弹');
    }
    function playDemo(){
      if(!drill)return;
      const {mode,distance:range,start}=drill;
      const elapsed=(time-start)*.001;
      const high=mode==='head',low=mode==='legs';
      const k=clamp(1+elapsed/.21,0,1);
      drill.reframe=k*k*(3-2*k);
      if(elapsed<0)return;
      if(!drill.launched){
        drill.launched=true;taken=time;
        const zone=high?'head':low?'legs':'body';
        const event={id:++clip,t:time*.001,target:subject.id,type:high?'kill':'hit',
          dir:-Math.PI/2,force:range?1.68:1.5,zone,h:Game.impactHeight(subject,zone),
          x:subject.x,y:subject.y,cripple:low,blast:range};
        // Sample the posed skeleton before a fatal event removes it.
        const a=actors.anchors(subject.id)?.[zone];
        const impact=a?{...event,x:a.x,y:a.z,h:Math.max(1,a.y),fromX:event.x,fromY:event.y}:event;
        actors.event(event);kinetics.event(impact);
        feedback.position.set(impact.x,impact.h,impact.y+17).multiplyScalar(model.scale.x);
        if(high)world.zombies=[];
        if(range){
          subject.pushDir=event.dir;
          subject.airMax=.19+range*.0019;
          markDemo(mode,subject.type==='tank'?'重型目标 · 击退距离缩短':'近距离轰飞');
        }
      }
      if(low){
        subject.kneel=Math.max(0,.72-elapsed);
        if(!subject.kneel&&!subject.crawl){
          subject.crawl=subject.moving=true;
          markDemo(mode,'双腿失能 · 匍匐追击');
        }
      }else if(range){
        subject.air=Math.max(0,subject.airMax-elapsed);
        const left=subject.air/subject.airMax;
        subject.y=-range*(1-left*left);
        subject.lift=4*left*(1-left)*(7+range*.21);
      }
      if(high&&elapsed>=1.04||range&&elapsed>=1.4)restore();
    }
    function resize(){
      const w=Math.max(1,stage.clientWidth),h=Math.max(1,stage.clientHeight);
      renderer.setSize(w,h,false);
      camera.aspect=w/h;
      camera.updateProjectionMatrix();
      distance=184/Math.min(1,camera.aspect/.95);
    }
    const observer=new ResizeObserver(resize);
    observer.observe(stage);resize();
    const magnify=factor=>zoom=clamp(zoom*factor,.8,2.65);
    const pointers=new Map();
    const span=()=>{
      const [a,b]=pointers.values();
      return Math.max(3,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY));
    };
    canvas.onpointerdown=e=>{
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId,e);
    };
    canvas.onpointermove=e=>{
      const old=pointers.get(e.pointerId);
      if(!old)return;
      const before=pointers.size===2?span():0;
      pointers.set(e.pointerId,e);
      if(before)magnify(span()/before);
      else{
        heading=yaw- (e.clientX-old.clientX)*.013;
        yaw=heading;
        pitch=clamp(pitch+(e.clientY-old.clientY)*.009,-.03,1.12);
      }
    };
    canvas.onpointercancel=canvas.onpointerup=canvas.onlostpointercapture=e=>pointers.delete(e.pointerId);
    canvas.onwheel=e=>{e.preventDefault();magnify(Math.exp(-clamp(e.deltaY,-120,120)*.002))};
    function frame(now){
      if(!dialog.open)return;
      const dt=clamp((now-last)*.001,.001,.066);
      last=now;time+=dt*1000;
      playDemo();
      if(subject.reload||subject.wind){
        subject.reload=Math.max(0,(subject.reload||0)-dt);
        subject.wind=Math.max(0,(subject.wind||0)-dt);
        if(!subject.reload&&!subject.wind)press(special,false);
      }
      if(rounds&&time-fired>=Game.ROLES[subject.role].interval*1000){
        actors.event({type:'shot',by:subject.id,force:1.38});
        fired=time;rounds--;
      }
      actors.update(world,subject.id,time,dt,!reduced);
      const pulse=1-(time-fired)/105;
      spark.visible=pulse>0&&!reduced;
      if(spark.visible){
        actors.muzzle(spark.position,subject.role,spark.quaternion);
        burst.scale.set(1.6,1.6,5.6*pulse);
        burst.material.opacity=pulse;
        spark.children[1].intensity=950*pulse;
      }
      feedback.intensity=reduced?0:1400*Math.max(0,1-(time-taken)/155);
      if(drill)kinetics.update(world,null,time*.001,dt,floorAt,!reduced,false);
      yaw+=(heading-yaw)*(reduced?1:1-Math.exp(-dt*9));
      const spread=(drill?.distance||0)*model.scale.x*(drill?.reframe||0);
      const lower=drill?.mode==='legs'?clamp((time-drill.start)/720,0,1):0;
      const follow=-spread*.5;
      const wide=1+spread/124+lower*.1;
      const r=distance*wide/zoom,target=28+(zoom-1)*8.8-12*lower;
      const size=1+spread/60+lower*.3;
      plinth.scale.set(size,1,size);
      plinth.position.z=follow;
      camera.position.set(Math.sin(yaw)*Math.cos(pitch)*r,target+Math.sin(pitch)*r,follow+Math.cos(yaw)*Math.cos(pitch)*r);
      camera.lookAt(0,target,follow);
      renderer.render(scene,camera);
      raf=requestAnimationFrame(frame);
    }
    raf=requestAnimationFrame(frame);
    return {
      load,demo,reset(){restore();resetView()},zoom:magnify,
      walk(){restore();return subject.moving=!subject.moving},
      attack(){
        restore();
        if(subject.reload||subject.wind){subject.reload=subject.wind=0;press(special,false)}
        if(subject.role)rounds=Game.ROLES[subject.role].interval<.2?4:1;
        else actors.event({type:'hurt',by:subject.id});
      },
      hit(){
        restore();
        taken=time;
        actors.event({type:'hit',target:subject.role?'p'+subject.id:subject.id,dir:-Math.PI/2-yaw+.36,force:1.35});
      },
      special(){
        restore();
        if(subject.role){
          rounds=0;
          subject.reloadMax=Game.ROLES[subject.role].reload;
          subject.reload=subject.reload?0:subject.reloadMax;
          return !!subject.reload;
        }
        if(subject.variant){
          subject.wind=subject.wind?0:Abilities.variants[subject.variant].duration;
          return !!subject.wind;
        }
        subject.weak=!subject.weak;
        const angle=subject.weak&&[2,3].includes(subject.lord)?Math.PI-.26:.25;
        heading=yaw+Math.atan2(Math.sin(angle-yaw),Math.cos(angle-yaw));
        pitch=subject.weak&&subject.lord===3?.49:.18;
        return subject.weak;
      },
      dispose(){
        cancelAnimationFrame(raf);observer.disconnect();
        actors.dispose();key.shadow.dispose();
        const maps=new Set(effects.children.map(o=>o.material.uniforms?.noiseMap?.value));
        for(const map of maps)map?.dispose();
        scene.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.map?.dispose();o.material.dispose()}});
        renderer.dispose();renderer.forceContextLoss();
      }
    };
  }
})();
