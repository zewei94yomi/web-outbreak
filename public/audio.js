// Field recordings, foley and non-musical effects. See sfx/LICENSE.md for credits.
;(function () {
  'use strict';

  // One decode per bank. Field sprite offsets are frames in the
  // original 32 kHz WAV, independent of the device's AudioContext rate.
  const cues = {
    assault:[0,13121], medic:[13569,9178], engineer:[23195,23938], guard:[47581,26000],
    turret:[74029,5225], rack:[79702,9449], drop:[89599,12731], insert:[102778,10541],
    bolt:[113767,13084], caseA:[127299,15293], caseB:[143040,16157],
    step0:[159645,4683], step1:[164776,5222], step2:[170446,6301], step3:[177195,4683],
    hurt:[182326,9517], hitA:[192291,4871], hitB:[197610,6516], splatter:[204574,11137],
    acid:[216159,22049], plate:[238656,6194], boom:[245298,51715], embers:[297461,50665],
    growl:[348574,34746], groan:[383768,60351], boss:[444567,52246], shield:[497261,27787],
    pulse:[525496,17704], swish:[543648,14614], gear:[558710,10794],
    click:[569952,4712], static:[575112,9440], power:[585000,15055],
    motor:[600503,56640], rotor:[657591,190976], storm:[849015,341440]
  };
  const clamp = (v,lo,hi) => Math.max(lo,Math.min(v,hi));
  const spread = (amount=.05) => 1+(Math.random()*2-1)*amount;
  const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  // Start and duration in seconds in the second, 24 kHz bank.
  const calls={
    site:[85.16,3.14],dusk:[88.46,2.41],night:[91.03,2.67],coreDanger:[93.86,2.69],
    breaker:[96.71,1.97],scavenge:[98.84,2.02],lastStand:[101.02,1.03],
    loot:[0,2.76],battery:[2.96,2.90],socket:[6.06,1.72],escort:[7.98,2.74],
    relay:[10.92,2.96],relayTeam:[14.08,3.04],radio:[17.32,2.25],extract:[19.77,4.04],
    manDown:[24.01,1.13],urgent:[25.34,2.14],rescue:[27.68,2.52],
    acid:[60.60,2.17],drop:[62.93,1.82],casualty:[64.91,2.13],scan:[67.20,2.07],
    beacon:[69.43,1.89],variant:[71.48,1.71],stall:[73.35,2],rush:[75.51,1.79],
    hunt:[77.46,1.89],siege:[79.51,2.11],belt:[81.78,1.49],fog:[83.43,1.57]
  };
  const harbor=[30.40,30];
  function load(name){
    const url=window.SFX_DATA?.[name] || (location.protocol==='file:' ? null : 'sfx/'+name+'?v=14.0.0');
    return url && fetch(url).then(r=>r.ok?r.arrayBuffer():null).catch(()=>null);
  }
  // Avoid a full dialogue download in modes with no scripted scenes.
  // A failed load can be retried without flooding a flaky LAN connection.
  const pending=new Map();
  function soundBank(name,ready){
    if(!ctx||muted||pending.has(name))return;
    const bytes=load(name+'.wav');
    if(!bytes)return;
    pending.set(name,true);
    const retry=()=>setTimeout(()=>pending.delete(name),15000);
    bytes.then(data=>{
      if(!data)return retry();
      if(muted||(!radioOn&&name!=='field')){pending.delete(name);return}
      return ctx.decodeAudioData(data,ready,retry);
    }).catch(retry);
  }
  let drama,onAir;
  const dialogue=[];
  let ctx,bank,dispatch,noise,main,world,mixer,muted=false,prior=null;
  let radioOn=true,transmission=null,queued=null,freeAt=0;
  const voices = new Set(), beds = new Map(), deadlines = new Map(), strides = new Map();
  const enabled = () => !muted && !document.hidden && ctx?.state === 'running';
  function allow(key,seconds) {
    const now = ctx.currentTime;
    if ((deadlines.get(key)||0)>now) return false;
    deadlines.set(key,now+seconds);
    return true;
  }

  function setup() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    ctx = new Audio({latencyHint:'interactive'});
    main = ctx.createGain();
    // Tame squad volleys and simultaneous strikes without ducking individual taps.
    mixer = ctx.createDynamicsCompressor();
    mixer.threshold.value=-15;
    mixer.knee.value=12;
    mixer.ratio.value=5;
    mixer.attack.value=.003;
    mixer.release.value=.19;
    mixer.connect(main);
    main.gain.value=.8;
    main.connect(ctx.destination);
    world=ctx.createGain();
    world.connect(mixer);
    // Reflections between the two rows of buildings. No recirculating feedback.
    for (const [time,level,pan] of [[.069,.116,-.65],[.134,.088,.62],[.215,.05,-.22]]) {
      const delay=ctx.createDelay(.3), lp=ctx.createBiquadFilter(), gain=ctx.createGain();
      delay.delayTime.value=time;
      lp.type='lowpass';lp.frequency.value=3000;
      gain.gain.value=level;
      world.connect(delay);delay.connect(lp);lp.connect(gain);
      output(gain,mixer,pan);
    }
    noise=ctx.createBuffer(1,Math.floor(ctx.sampleRate*.48),ctx.sampleRate);
    const channel=noise.getChannelData(0);
    for (let i=0;i<channel.length;i++) channel[i]=(Math.random()*2-1)*.6;
  }

  function unlock() {
    if (muted) return;
    try {
      if (!ctx) setup();
      if(!bank)soundBank('field',b=>{bank=b});
      if (ctx && ctx.state!=='running') ctx.resume().catch(()=>{});
    } catch { /* A device without an audio output can still play. */ }
  }

  function output(node,bus,pan) {
    if (pan && ctx.createStereoPanner) {
      const spatial=ctx.createStereoPanner();
      spatial.pan.value=clamp(pan,-.92,.92);
      node.connect(spatial);spatial.connect(bus);
    } else node.connect(bus);
  }

  function track(source) {
    voices.add(source);
    source.onended=()=>{voices.delete(source);source.disconnect()};
  }

  function tone(hz,to,duration,volume,delay=0,pan=0) {
    if (!enabled() || voices.size>=34) return;
    const start=ctx.currentTime+delay, osc=ctx.createOscillator(), gain=ctx.createGain();
    osc.frequency.setValueAtTime(hz,start);
    osc.frequency.exponentialRampToValueAtTime(to,start+duration);
    gain.gain.setValueAtTime(.0001,start);
    gain.gain.exponentialRampToValueAtTime(volume,start+.005);
    gain.gain.exponentialRampToValueAtTime(.0001,start+duration);
    osc.connect(gain);output(gain,mixer,pan);
    track(osc);osc.start(start);osc.stop(start+duration+.01);
  }

  function sample(name,volume,pan=0,speed=1,delay=0,far=0,dry=false) {
    if (!enabled() || !cues[name] || volume<.009 || voices.size>=(volume<.12?21:31)) return;
    const src=ctx.createBufferSource(), gain=ctx.createGain(), start=ctx.currentTime+delay;
    const [offset,frames]=cues[name];
    src.buffer=bank||noise;src.playbackRate.value=speed;
    gain.gain.value=volume;
    let chain=src;
    if (!bank || far>.15) {
      const lp=ctx.createBiquadFilter();
      lp.type='lowpass';
      lp.frequency.value=bank?14500/(1+far*6):name==='boom'?400:2700;
      src.connect(lp);chain=lp;
    }
    chain.connect(gain);
    output(gain,dry?mixer:world,pan);
    track(src);
    if (bank) {
      src.start(start,offset/32000,frames/32000);
    } else {
      const length=clamp(frames/80000,.047,.30);
      gain.gain.setValueAtTime(volume*.58,start);
      gain.gain.exponentialRampToValueAtTime(.0001,start+length);
      src.start(start);src.stop(start+length);
    }
  }

  function play(type,quiet=false) {
    if (!enabled()) return;
    const v=quiet ? .37:1;
    switch (type) {
      case 'click':
        sample('click',v*.32,0,1.28*spread(),0,0,true);
        tone(510,204,.046,.043*v);break;
      case 'ready':
        sample('power',v*.16,0,1.46,0,0,true);
        tone(670,1320,.15,.086*v,.06);break;
      case 'alert':
        sample('static',v*.19,0,.81,0,0,true);
        tone(269,92,.48,.18*v);break;
      case 'heal':
        sample('gear',v*.36);
        tone(420,990,.25,.095*v);break;
      default: sample(type,.32*v,0,spread());
    }
  }

  // Give the alarm one dedicated voice so even sustained squad fire can't
  // exhaust the available effect slots just as the trap is triggered.
  function alarm(pan) {
    if(!allow('alarm',.9))return;
    const siren=ctx.createOscillator(),gain=ctx.createGain();
    siren.type='triangle';
    gain.gain.value=0;
    for(const delay of [.19,.42,.65]){
      const t=ctx.currentTime+delay;
      siren.frequency.setValueAtTime(1280,t);
      siren.frequency.exponentialRampToValueAtTime(690,t+.155);
      gain.gain.setValueAtTime(0,t);
      gain.gain.linearRampToValueAtTime(.14,t+.009);
      gain.gain.setValueAtTime(.11,t+.118);
      gain.gain.linearRampToValueAtTime(0,t+.155);
    }
    siren.connect(gain);output(gain,mixer,pan*.63);
    track(siren);siren.start();siren.stop(ctx.currentTime+.82);
  }

  function clearRadio(){
    queued=null;
    onAir=null;
    dialogue.length=0;
    if(transmission){
      transmission.stop();transmission=null;
    }
    freeAt=0;
    if(world){
      world.gain.cancelScheduledValues(ctx.currentTime);
      world.gain.setTargetAtTime(1,ctx.currentTime,.045);
    }
  }
  function radio(on){
    radioOn=!!on;
    if(!radioOn)clearRadio();
  }

  // Gameplay warnings can replace one another. Dialogue runs in order and
  // is invalidated by a new task or an answer to the current ballot.
  function speak(buffer,range,id=null){
    const now=ctx.currentTime;
    const [offset,len]=range,source=ctx.createBufferSource(),gain=ctx.createGain();
    source.buffer=buffer;
    gain.gain.value=buffer===drama?1.32:.79;
    source.connect(gain);gain.connect(mixer);
    source.onended=()=>{
      source.disconnect();gain.disconnect();
      if(transmission===source){transmission=null;onAir=null}
    };
    onAir=id;
    transmission=source;
    freeAt=now+len+.28;
    world.gain.setTargetAtTime(.46,now,.045);
    world.gain.setTargetAtTime(1,now+len,.14);
    if(bank)sample('static',.062,0,1.8,0,0,true);
    source.start(now+.07,offset,len);
  }
  function say(id,kind='brief'){
    if(RadioBank[id])dialogue.push({id,kind,until:ctx.currentTime+14});
  }
  function playLine(){
    while(dialogue.length&&dialogue[0].until<ctx.currentTime)dialogue.shift();
    if(!dialogue.length||!drama||ctx.currentTime<freeAt)return;
    const {id}=dialogue.shift();
    speak(drama,RadioBank[id],id);
  }
  function replay(id){
    if(!radioOn||muted)return '请在菜单中开启音效和战术语音';
    if(!drama)soundBank('radio',b=>{drama=b});
    if(!enabled()||!drama||!RadioBank[id])return '电台尚未就绪，请稍后再试';
    clearRadio();
    speak(drama,RadioBank[id],id);
  }
  function comms(s){
    if(!radioOn)return;
    if(!dispatch&&s.phase==='playing')soundBank('dispatch',b=>{dispatch=b});
    if(!drama&&(s.station?.story?.cues||dialogue.length))soundBank('radio',b=>{drama=b});
    const st=s.station,old=prior?.station,now=ctx.currentTime;
    const outcome=prior&&s.reports?.find(r=>r.cue&&r.id>(prior.reports?.at(-1)?.id||0));
    if(s.phase==='break'){
      if(outcome){dialogue.length=0;say(outcome.cue,'result')}
      queued=null;
      for(let i=dialogue.length-1;i>=0;i--)if(dialogue[i].kind!=='result')dialogue.splice(i,1);
      playLine();
      return;
    }
    if(s.phase!=='playing'||!st||!Number.isFinite(st.deadline)){
      if(transmission||queued||dialogue.length)clearRadio();
      return;
    }
    function queue(line,priority,ttl){
      if(!Object.hasOwn(calls,line))return;
      if(!queued||queued.priority<=priority)queued={line,priority,expires:now+ttl};
    }
    const camp=s.camp,base=camp?.core;
    const changed=old?.serial!==st.serial||old?.kind!==st.kind||s.wave!==prior?.wave||
      camp?.phase!==prior?.camp?.phase;
    if(changed){
      queued=null;
      dialogue.length=0;
      if(outcome)say(outcome.cue,'result');
      if(!st.done&&camp?.phase!=='dusk')for(const cue of st.story?.cues||[])say(cue);
      if(camp){
        if(!st.story&&camp.phase==='day')queue(base?'scavenge':'site',1,5);
        if(camp.phase==='dusk')queue(base?'dusk':'site',2,4);
        if(!st.story&&camp.phase==='night')queue(s.mode!=='endless'&&s.wave===5?'lastStand':'night',2,4);
      }else if(!st.story&&!st.done && !(st.kind==='hunt'&&old?.burrowed)){
        const line=st.kind==='relay'&&st.split?'relayTeam':
          st.kind==='radio'&&st.serial!=null?'beacon':st.kind;
        if(calls[line])queue(line,1,6);
      }
    }else{
      if(outcome)say(outcome.cue,'result');
      if(st.story?.contact&&!old.story?.contact)say(st.story.cues[0]);
      const down=st.civilians?.some(v=>v.status==='down');
      if(down&&!old.civilians?.some(v=>v.status==='down')&&allow('civilianDown',6)){
        say('down','aid');
      }
      if(st.stalled&&!old.stalled)queue('stall',2,3);
      if(st.kind==='siege'&&st.aux&&!old.aux&&allow('beltCall',24))queue('belt',2,4);
      const incident=s.crisis?.type;
      if(incident&&incident!==prior.crisis?.type&&calls[incident]&&allow('incident',15)){
        queue(incident,incident==='acid'?2:1,4);
      }
      if(base&&camp.phase==='night'){
        if(base.hp>0&&base.hp<base.maxHp*.36&&allow('coreDanger',32))queue('coreDanger',3,4);
        else if(!queued&&now>=freeAt&&s.zombies.some(z=>z.variant==='breaker'&&distance(z,base)<380)&&
          allow('breaker',36))queue('breaker',2,2);
      }
      if(!queued&&now>freeAt+6&&st.kind!=='hunt'&&s.zombies.some(z=>z.variant!=='breaker'&&
        z.variant&&s.players.some(p=>p.connected&&p.hp&&distance(p,z)<210))&&allow('variant',65)){
        queue('variant',1,1);
      }
      if(st.kind==='battery'&&st.split&&st.carrier!=null&&st.carrier!==old.carrier&&allow('socket',10)){
        queue('socket',1,4);
      }
      for(const p of s.players){
        if(!p.connected)continue;
        const prev=prior.players.find(q=>q.id===p.id&&q.connected);
        if(!prev)continue;
        if(!p.hp&&prev.hp&&allow('manDown',6))queue('manDown',3,3);
        if(p.hp&&!prev.hp&&st.kind==='extract'&&st.deadline>11&&allow('rescue',15))queue('rescue',1,3);
      }
    }
    const ballot=st.decision,prev=s.wave===prior?.wave?old?.decision:null;
    if(ballot?.selected===null&&(!prev||changed))say(ballot.cue,'ask');
    if(ballot?.reply&&prev?.selected===null)say(ballot.reply,'reply');
    for(let i=dialogue.length-1;i>=0;i--){
      const type=dialogue[i].kind;
      if((type==='ask'&&ballot?.selected!==null)||
         (type==='aid'&&!st.civilians?.some(v=>v.status==='down')))dialogue.splice(i,1);
    }
    if(dialogue.length&&(!queued||queued.priority<3))playLine();
    if(!camp&&st.deadline<=10&&old?.deadline>10)queue('urgent',2,3);
    if(!queued)return;
    const name=queued.line;
    if(now>queued.expires || (queued.priority===1&&st.done) ||
       (name==='site'&&base)||(name==='coreDanger'&&(!base||base.hp>base.maxHp*.45))||
       (name==='stall'&&!st.stalled)||(name==='belt'&&!st.aux)||
       (['acid','drop','rush','fog'].includes(name)&&s.crisis?.type!==name)||
       (name==='manDown'&&!s.players.some(p=>p.connected&&!p.hp)) ||
       (name==='socket'&&(!st.split||st.carrier==null))){
      queued=null;return;
    }
    if(!calls[name]){queued=null;return}
    if(!dispatch||now<freeAt+(freeAt&&queued.priority===1?1.9:0))return;
    queued=null;
    speak(dispatch,calls[name]);
  }

  // The server can repeat recent events in several snapshots. client.js
  // de-duplicates IDs, while these limits tame simultaneous group impacts.
  function event(e,me,s) {
    if (!enabled()) return;
    const p=s.players.find(q=>q.id===me);
    if (!p) return;
    const self=e.by===me, dist=distance(p,e), far=Math.min(1,dist/610);
    const pan=clamp((e.x-p.x)/365,-.86,.86);
    const level=1/(1+dist/265);
    const emit=(name,v,speed=spread(),delay=0)=>sample(name,v*level,pan,speed,delay,far);
    switch(e.type) {
      // Reserve the loudest transients and remaining voice slots for players.
      case 'towerShot':
        if(voices.size<15&&dist<560&&allow('tower',.12)){
          if(e.spec==='specA'){
            emit('engineer',.24,.73);emit('shield',.15,1.6,.044)
          }else if(e.spec==='specB'){
            emit('turret',.16,1.35);emit('plate',.13,1.66,.078)
          }else emit('turret',.17,1.14*spread(.08))
        }
        break;
      case 'trap':
        if(voices.size<16&&allow('spikes',.25)){
          if(e.spec==='specA'){
            emit('swish',.2,.87);emit('shield',.21,1.73,.048)
          }else if(e.spec==='specB'){
            emit('bolt',.27,.65);emit('boom',.22,1.41,.058)
          }else{
            emit('rack',.21,1.28);emit('splatter',.14,1.4,.055)
          }
        }
        break;
      case 'barrier':
        emit('shield',.26,.79);emit('power',.13,.9,.15);break;
      case 'mend':
        emit('motor',.09,1.45);emit('pulse',.16,1.42,.17);break;
      case 'mender':
        if(allow('mender',.8)){emit('groan',.25,1.16);emit('pulse',.16,.74,.09)}
        break;
      case 'jammer':
        if(allow('jammer',1.3)){emit('static',.35,.73);emit('power',.17,.5,.13)}
        break;
      case 'sapper':
        if(allow('sapper',1.1)){emit('acid',.36,1.11);emit('embers',.22,1.5,.19)}
        break;
      case 'research':
        if(allow('research',.4)){
          sample('gear',.15,0,1.38);sample('power',.15,0,1.12,.12)
        }
        break;
      case 'evolve':
        if(allow('evolve',5))sample('growl',.22,.29,.7);
        break;
      case 'gather':
        if(allow('gather',.18))emit('gear',self ? .28 : .14,1.36);
        break;
      case 'construct':
        if(!allow('build',.12))break;
        if(e.action==='reload'){emit('insert',.25);emit('rack',.19,1.4,.16)}
        else if(e.action==='scrap'){emit('drop',.24,.83);emit('gear',.21,.91,.1)}
        else if(e.action==='repair'){emit('plate',.22,1.1);emit('plate',.17,1.27,.12)}
        else{
          emit('bolt',.28,.74);emit('plate',.18,.76,.12);
          if(['core','upgrade','specA','specB'].includes(e.action))emit('power',.23,1.31,.22);
        }
        break;
      case 'damageBase':
        if(voices.size<17&&allow('impactBase',.29))emit('plate',e.kind==='core' ? .25 : .14,.74*spread(.13));
        break;
      case 'demolish':
        if(allow('collapse',.32)){emit('boom',.31,.89);emit('drop',.18,.64,.12)}
        break;
      case 'flank':
        if(allow('flank',6))sample('growl',.18,pan,.86);
        break;
      case 'dusk':sample('static',.12,0,.67);sample('power',.1,0,.75,.12);break;
      case 'night':sample('groan',.16,-.5,.77);sample('growl',.16,.57,.86,.52);break;
      case 'day':sample('swish',.12,-.1,.72);break;
      case 'shot': {
        const gun=e.weapon, local=self && gun!=='turret';
        if (!local && !allow('squadShots',.033)) break;
        if(e.heavy){
          emit('assault',local ? .44 : .28,.71*spread(.04));
          if(allow('feed',.145)){
            emit('turret',.27,.78);emit('rack',.14,1.67,.055);
            tone(115,46,.14,.19*level,0,pan);
          }
          break;
        }
        if(e.pistol){
          emit('medic',local ? .35 : .19,1.24*spread(.03));
          if(local)emit('bolt',.13,1.85,.04);
          break;
        }
        const vol={assault:.41,medic:.35,engineer:.52,guard:.57,turret:.21}[gun]||.3;
        const pitch={saw:.82,rail:.90,frag:.70,nova:.78,lynx:1.13}[e.special]||1;
        emit(gun,local?vol:vol*.49,pitch*spread(.044));
        if(e.special==='rail')emit('shield',.23,1.78);
        if(e.special==='frag')emit('swish',.22,.65,.04);
        if (!local) break;
        if (gun==='guard') emit('rack',.19,(e.special?1:1.35)*spread(),.19);
        if (allow('brass',.27)) {
          sample(e.id%2?'caseB':'caseA',.12,Math.random()*.65-.14,spread(.17),.12+.12*Math.random());
        }
        break;
      }
      case 'deflect':
        if(allow('ricochet',self?.12:.25)){
          emit('plate',self?.46:.24,1.49*spread(.11));
          emit('bolt',.21,1.69,.033);
        }
        break;
      case 'hit': case 'kill': {
        const dead=e.type==='kill',weight=Math.min(1.55,e.force||1);
        // One body landing per volley, even for a point-blank pellet fan.
        if(e.blast>0&&allow('bodyFall',.19)){
          const delay=.19+e.blast*.0019;
          const side=clamp((e.x-p.x+e.blast*Math.cos(e.pushDir??e.dir))/365,-.86,.86);
          sample('drop',.26*level,side,.71*spread(.05),delay,far);
          tone(98,37,.16,.14*level,delay,side);
        }
        if(!allow(e.type+(self?'Local':'World'),self?.059:.135))break;
        // Short transient, body resonance and a delayed, wetter tail. Use
        // separate rate limits so a teammate cannot suppress local feedback.
        const head=e.zone==='head';
        emit(e.id%2?'hitA':'hitB',(self?.43:.24),spread(.13)*(head?1.31:1.26-weight*.23));
        if(dead||weight>1.38)emit('splatter',dead?.38:.2,spread(.18),.029);
        if(self){
          tone(dead?153:197,dead?39:55,.125+.044*weight,.18*weight*level,.006,pan);
          if(head&&allow('headCrack',.105)){
            emit('bolt',.24,1.82*spread(.07),.011);
            tone(2180,720,.064,.054,.017,pan*.4);
          }else if(e.cripple&&allow('knees',.19)){
            emit('gear',.27,.83*spread(.08),.08);
            emit('step3',.31,.66,.161);
          }else if(dead&&allow('confirm',.12))tone(1550,760,.075,.055,.029,pan*.4);
          if(e.weak&&allow('armourCrack',.14))emit('bolt',.3,1.39,.012);
        }
        break;
      }
      case 'hurt':
        if(e.absorbed)emit('plate',.24,1.32*spread());
        if(e.amount===0)break;
        if (e.target===me) { emit('hurt',.53);tone(118,39,.35,.33); }
        else emit('hurt',.19);
        break;
      case 'heal': if(e.target===me) play('heal');break;
      case 'revive':
        emit('power',.29,1.12);
        if(self || e.target===me) play('heal');break;
      case 'dash': emit('swish',self ? .33:.18,1.36*spread());break;
      case 'turret': emit('plate',.37,.86);emit('bolt',.26,1.3,.08);break;
      case 'shield': emit('shield',.21,.87);emit('plate',.24,.75);break;
      case 'pulse': emit('pulse',.16);break;
      case 'boost': sample('power',.26,pan,.84);tone(106,282,.24,.15);break;
      case 'tactic':
        if(e.kind==='medic'){emit('pulse',.34,.76);emit('gear',.22,1.34,.16)}
        else if(e.kind==='engineer'){emit('bolt',.29,.84);emit('shield',.26,1.64,.06)}
        else if(e.kind==='guard'){emit('plate',.31,.62);emit('shield',.29,.68,.07)}
        else{emit('swish',.33,.73);emit('rack',.29,1.2,.12)}
        break;
      case 'repulse':
        emit('boom',.37,.78);emit('plate',.28,.58,.04);break;
      case 'zap':
        if(allow('zap',.17)){emit('static',.32,1.72);emit('shield',.2,2.25,.035)}
        break;
      case 'frenzy':
        if(allow('frenzy',1.5)){emit('boss',.36,1.54);emit('growl',.33,1.2,.32)}
        break;
      case 'interrupt':emit('plate',.3,1.4);emit('hurt',.19,.72,.08);break;
      case 'pounce':
        if(allow('pounce',.32)){emit('swish',.4,1.25);emit('growl',.25,1.49)}
        break;
      case 'windup':
        if(dist<480&&allow('windup',.65)){emit('groan',.32,1.42);tone(160,280,.57,.14*level,0,pan)}
        break;
      case 'workshop':
        if(e.action==='fortify'){emit('plate',.32,.8);emit('plate',.26,1.14,.14)}
        else if(e.action==='support'){sample('static',.15);sample('swish',.31,-.25,.61,.16)}
        else{emit('insert',.31);emit('bolt',.25,1.2,.14)}
        break;
      case 'supply': case 'belt': case 'sample':
        emit('gear',.32,.74);sample('insert',.25,pan,1.13,.1);break;
      case 'gate':emit('plate',.38,.61);emit('rack',.35,.86,.22);break;
      case 'surge':if(e.index>1)sample('growl',.22,pan,.75);break;
      case 'stall':
        emit('motor',.32,.52);emit('plate',.29,.8,.11);emit('embers',.22,1.3,.21);break;
      case 'repaired':emit('bolt',.28);emit('motor',.3,1.21,.11);break;
      case 'crisis':
        if(e.kind==='drop')sample('rotor',.14,-.49,1.3);
        else if(e.kind==='blackout')sample('power',.29,0,.51);
        else if(e.kind==='acid')sample('acid',.17,.25,.65);
        else if(e.kind==='rush')sample('growl',.33,.42,1.1);
        break;
      case 'secured':sample('power',.17,0,1.21);break;
      case 'upgrade': sample('insert',.2);play('ready');break;
      case 'loot':
        emit('bolt',.29,.72);emit('gear',.23,.86,.11);emit('insert',.32,1.11,.26);
        if(self&&e.first)tone(420,920,.18,.075,.27);
        break;
      case 'alarm':alarm(pan);break;
      case 'swap':emit('gear',.28,1.26);emit('bolt',.23,1.38,.07);break;
      case 'empty':emit('drop',.24,.84);emit('rack',.26,1.31,.24);break;
      case 'give':
        emit('gear',.26,1.18);
        if(me===e.target)sample(e.item==='kit'?'gear':'insert',.34,0,1.05,.14);
        break;
      case 'timeout':play('alert');sample('power',.19,0,.58);break;
      case 'ping':
        if (!allow('ping',.13)) break;
        sample('static',self ? .078:.11,pan,1.42,0,0,true);
        if (e.kind==='help') play('alert');
        else tone(e.kind==='focus'?1450:980,570,.14,.09,.01,pan);
        break;
      case 'boss': case 'rage':
        sample('boss',.54,pan*.55,e.type==='rage'?1.12:.85);
        sample('embers',.21,0,.71);
        break;
      case 'blast':
        if (e.effect==='acid') {
          if (allow('acid',.12)) { emit('acid',.44);emit('splatter',.26,.83); }
        }else if(e.effect==='ember'){
          if(allow('ember',.3)){emit('embers',.42,.86);emit('swish',.2,.73)}
        }else if(e.effect==='fuse'){
          if(allow('fuse',.19)){emit('boom',.55,1.16);emit('plate',.27,1.21,.055)}
        }else if (allow('blast',.14)) emit('boom',.63,spread(.16));
        break;
      case 'strike':
        sample('boom',.38+.18*level,pan,.81*spread(),0,far*.5);
        emit('embers',.25,1.17,.14);break;
      case 'chain':
        sample('static',.38,pan,1.39);
        sample('shield',.30,pan,1.88,.03);
        sample('boom',.43+.17*level,pan,.70,.09);
        for (const [i,node] of e.links.entries()) {
          sample('plate',.085,clamp((node.x-p.x)/315,-.85,.85),1.8*spread(.33),.036*i+.045);
        }
        break;
      case 'battery': emit('insert',.36);tone(340,880,.25,.088);break;
      case 'dropBattery': emit('plate',.38,.68);break;
      case 'relay': emit('power',.26);break;
      case 'online': case 'extract': case 'evac':
        if(e.type==='evac') sample('rotor',.34,-.2,1.19);
        sample('static',.18,0,.76);
        sample('power',.23,0,e.type==='evac' ? .76:1.31,.07);
        break;
    }
  }

  // Independent loops, faded and repositioned as objectives move.
  function bed(name,level,pan=0,rate=1) {
    const buffer=name==='harbor'?dispatch:bank;
    if (!buffer) return;
    let b=beds.get(name);
    if (!level) {
      if (b) {
        b.gain.gain.setTargetAtTime(0,ctx.currentTime,.09);
        b.src.stop(ctx.currentTime+.48);
        beds.delete(name);
      }
      return;
    }
    if (!b) {
      const [offset,size]=name==='harbor'?harbor:cues[name];
      const units=name==='harbor'?1:32000;
      const src=ctx.createBufferSource(), gain=ctx.createGain(), spatial=ctx.createStereoPanner?.();
      src.buffer=buffer;
      src.loop=true;src.loopStart=offset/units;src.loopEnd=(offset+size)/units;
      src.playbackRate.value=rate;
      gain.gain.value=0;
      src.connect(gain);
      if (spatial) { gain.connect(spatial);spatial.connect(world); }
      else gain.connect(world);
      src.start(ctx.currentTime,src.loopStart);
      beds.set(name,b={src,gain,spatial});
    }
    const now=ctx.currentTime;
    b.gain.gain.setTargetAtTime(level,now,.3);
    b.spatial?.pan.setTargetAtTime(pan,now,.25);
    b.src.playbackRate.setTargetAtTime(rate,now,.3);
  }

  function update(s,me) {
    if (!enabled()) return;
    const p=s.players.find(q=>q.id===me);
    if (!p) return;
    if (prior && s.t<prior.t) stop();
    const live=s.phase==='playing', station=s.station;
    comms(s);
    if ((s.phase!=='playing' && s.phase!=='break') || allow('beds',.107)) {
      const active=live || s.phase==='break';
      const moving=station?.kind==='escort' && station.crew && !station.done && !station.stalled;
      const evac=station?.kind==='extract' ? .01+station.progress : 0;
      const risk=s.camp?s.camp.phase==='night':station?.deadline<12;
      bed('harbor',!active ? 0 : !live ? .135 : risk ? .29 : .205,.1,.96+Math.min(5,s.wave)*.013);
      bed('storm',!active?0:s.crisis?.type==='acid' ? .112 :s.wave===4 ? .064:live ? .039:.026,-.1,.91);
      bed('motor',moving ? .11/(1+distance(p,station)/290):0,moving?clamp((station.x-p.x)/390,-.83,.83):0,moving?1.04+.05*station.crew:1);
      bed('rotor',evac ? .068+.25*evac:0,.7-.8*evac,.85+.16*evac);
    }
    if (!live) { prior=s;return; }
    if(!s.camp&&station?.deadline<=5&&station.deadline>0&&Math.ceil(station.deadline)!==Math.ceil(prior?.station?.deadline)){
      tone(768,495,.14,.074);
    }
    for (const q of s.players) {
      const prev=prior?.players.find(z=>z.id===q.id);
      if (!q.connected || !q.hp || !prev || !prev.hp) continue;
      const local=q.id===me, d=distance(p,q), pan=clamp((q.x-p.x)/315,-.86,.86);
      if (!local && d>260) continue;
      const moved=distance(q,prev);
      if (moved>0 && moved<32 && !q.dashing) {
        const stride=(strides.get(q.slot)||0)+moved;
        if (stride>=49 && allow('foot'+q.slot,.2)) {
          sample('step'+Math.floor(Math.random()*4),local ? .16:.075/(1+d/250),pan,spread(.11));
          strides.set(q.slot,0);
        } else strides.set(q.slot,stride);
      }
      if (!local || !q.reload) continue;
      // Trigger each mechanical stage on its own server timer crossing, so
      // an interrupted reload or an upgrade can't leave stale queued sounds.
      const t=q.reload/q.reloadMax, before=prev.reload?prev.reload/q.reloadMax:1;
      if (!prev.reload) sample('drop',.29,-.08,1.06*spread());
      if (before>.59 && t<=.59) sample('insert',.32,.07,spread());
      if (before>.28 && t<=.28) sample('bolt',.29,0,spread(0.03)*1.2);
    }
    if (p.hp>0 && p.hp/p.maxHp<.28 && allow('pulse',.77)) {
      tone(92,37,.23,.21);tone(78,42,.18,.15,.17);
    }
    if (p.hp && !p.shielded && s.hazards.some(h=>h.ttl<.64 && distance(p,h)<h.r) && allow('warning',.48)) {
      tone(970,1680,.17,.086);
    }
    if (s.strikes?.some(h=>h.ttl>.45) && allow('incoming',.55)) {
      sample('swish',.22,-.25,.92);tone(1100,170,.61,.06);
    }
    const near=s.zombies.find(z=>distance(p,z)<(z.type==='tank'?185:129));
    if (near && allow('growl',1.8+Math.random()*1.5)) {
      const heavy=near.type==='tank'||near.type==='boss';
      sample(near.id%2?'growl':'groan',heavy ? .22:.15,(near.x-p.x)/209,(heavy ? .68:1)*spread(.18));
    }
    prior=s;
  }

  function stop(pause=false) {
    clearRadio();
    if(pause!==true)prior=null;
    deadlines.clear();strides.clear();
    for (const src of voices) src.stop();
    voices.clear();
    for (const {src} of beds.values()) src.stop();
    beds.clear();
  }

  function mute(value) {
    muted=!!value;
    if (muted) stop();
    if (main) main.gain.setTargetAtTime(muted?0:.8,ctx.currentTime,.012);
  }
  document.addEventListener('visibilitychange',()=>{if (document.hidden) stop()});
  window.addEventListener('pagehide',stop);
  window.OutbreakAudio={unlock,mute,radio,play,event,update,stop,replay,get cue(){return onAir}};
})();
