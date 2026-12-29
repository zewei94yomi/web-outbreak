// Canvas counterpart to the field equipment and abilities in the 3D renderer.
// Spawn timing and damage stay entirely with the host. Particle motion is
// analytical, seeded by event ID so it survives low / irregular frame rates.
;(function(){
'use strict';
window.createFlatSkills=function(c,{box,line,ring,circle,plus,sprite}){
  const tau=Math.PI*2,{sin,cos,exp}=Math;
  const sat=x=>Math.min(1,Math.max(0,x));
  const phase=x=>x-Math.floor(x);
  const rand=x=>phase(sin(17.9*x+1.1)*9847.83);
  const gold='#ff9b47',fire='#ff5316',ice='#48bfff',mint='#4dffc4',bolt='#51e6ff';
  const metallic='#14212b',trim='#8096a2',white='#f3ffff';
  const textures=new Map();
  let motion=true,time=0,ceiling=0;
  function begin(t,animate,top){
    motion=animate;time=motion?t*.001:0;ceiling=top;
  }
  function start(x,y,alpha=1){
    c.save();c.translate(x,y);c.lineJoin='round';c.lineCap='round';
    c.imageSmoothingEnabled=true;c.globalAlpha=sat(alpha);
  }
  function paint(key,width,fn){
    if(!textures.has(key))textures.set(key,sprite(width,width,(_,__,g)=>{
      g.translate(width/2,width/2);
      fn(g,width/2);
    }));
    return textures.get(key);
  }
  function radial(g,r,stops){
    const grad=g.createRadialGradient(0,0,0,0,0,r);
    for(const [k,color] of stops)grad.addColorStop(k,color);
    g.fillStyle=grad;g.beginPath();g.arc(0,0,r,0,tau);g.fill()
  }
  function bloom(x,y,w,h,col,power=1){
    const texture=textures.get(col)||paint(col,96,(g,r)=>radial(g,r,[
      [0,col],[.12,col+'bb'],[.37,col+'53'],[.7,col+'17'],[1,col+'00']
    ]));
    const a=c.globalAlpha;
    c.globalAlpha=a*sat(power);
    c.drawImage(texture,x-w,y-h,2*w,2*h);c.globalAlpha=a
  }
  function glint(x,y,r,col,power){
    bloom(x,y,r,r,col,power);bloom(x,y,r*1.32,r*.084,white,power);
    bloom(x,y,r*.21,r*.21,white,power)
  }
  // Broad light inside the moving front, a sharp leading edge, then a falloff
  // into the dark. Reuse the gradient rather than repainting hundreds of arcs.
  function front(r,col,ah){
    if(r<1||ah<=0)return;
    const img=paint('wave'+col,448,(g,d)=>radial(g,d,[
      [0,col+'00'],[.56,col+'00'],[.8,col+'2b'],[.884,col+'8a'],
      [.895,'#efffffcd'],[.902,col+'83'],[.926,col+'26'],[1,col+'00']
    ]));
    const a=c.globalAlpha;c.globalAlpha=a*sat(ah);
    const b=r/.895;
    c.drawImage(img,-b,-b,b*2,b*2);c.globalAlpha=a
  }
  function sector(angle,r,half,col,alpha){
    c.save();c.rotate(angle);
    const tex=paint('sweep'+col+half,320,(g,w)=>{
      g.beginPath();g.moveTo(0,0);g.arc(0,0,w,-half,0);g.closePath();g.clip();
      const grad=g.createLinearGradient(0,-w*sin(half),0,0);
      grad.addColorStop(0,col+'00');grad.addColorStop(.8,col+'3c');grad.addColorStop(1,col+'a0');
      g.fillStyle=grad;g.fillRect(0,-w,w,w)
    });
    c.globalAlpha*=alpha;c.drawImage(tex,-r,-r,r*2,r*2);
    line(0,0,r,0,col,1.2);glint(r,0,13,col,.8);c.restore()
  }
  function duration(r,frac,col){
    const k=sat(frac);
    c.save();c.lineCap='butt';
    ring(0,0,r,'#08131fd4',4);ring(0,0,r,col,2.4,k);
    for(let i=0;i<8;i++)ring(0,0,r,metallic,3,.013,tau*i/8);
    c.restore()
  }
  // Bend a hex sheet onto a hemisphere. The cells compress near the rim,
  // where the grazing light is the brightest. Only this glass pass sits over
  // the actors. The contact light, connectors and duration sit on the ground.
  function glass({x,y,r,ttl}){
    const tex=paint('glass',576,(g,d)=>{
      radial(g,d,[[0,'#308efe00'],[.55,'#148cff05'],[.83,'#268bff18'],
        [.94,'#3eaaff40'],[.989,'#90e5ff82'],[1,'#d0ffffa0']]);
      const side=.097;
      g.strokeStyle='#85e6ff';g.lineWidth=1.4;g.fillStyle='#5ecaff';
      for(let i=-7;i<=7;i++)for(let j=-6;j<=6;j++){
        const u=i*1.5*side,v=(j+(i&1)*.5)*1.732*side;
        const edge=Math.hypot(u,v);
        if(edge>1.01||edge<.3)continue;
        const seed=rand(i*31+j);
        g.beginPath();
        for(let k=0;k<6;k++){
          const a=k*tau/6,bx=u+cos(a)*side*.965,by=v+sin(a)*side*.965;
          const len=Math.hypot(bx,by),bend=sin(Math.PI*.5*Math.min(1,len))*d/len;
          g.lineTo(bx*bend,by*bend)
        }
        g.closePath();g.globalAlpha=(.1+seed*.31)*edge;g.stroke();
        if(seed>.56){g.globalAlpha=edge*(seed-.56)*.31;g.fill()}
      }
      g.globalAlpha=1;
      // Broad softbox reflection along the upper left shoulder.
      g.rotate(-.61);g.translate(0,-d*.86);g.scale(1,.18);
      radial(g,d*.51,[[0,'#d5fbff72'],[.45,'#74ccff30'],[1,'#86eaff00']])
    });
    const age=4-ttl,k=motion?sat(.23+age*5)*sat(.22+ttl*4):1;
    start(x,y,k);c.globalCompositeOperation='lighter';
    c.drawImage(tex,-r,-r,r*2,r*2);
    if(motion){
      for(let i=0;i<2;i++){
        const phaseAngle=time*.83+i*Math.PI*.96;
        ring(0,0,r-.7,'#b9faff99',1.7,.046,phaseAngle-.23);
        glint(r*cos(phaseAngle),r*sin(phaseAngle),25,ice,.7);
      }
    }
    c.restore()
  }
  function shield(f){
    start(f.x,f.y);
    const r=f.r,progress=sat(f.ttl/4);
    circle(0,0,r,'#092e542e');
    front(r,ice,.52);
    for(let j=0;j<8;j++){
      c.rotate(tau/8);
      box(r-8,-10,10,20,metallic);box(r-7,-9,7,18,'#34516b');
      box(r-6,-6,3,12,'#a4f5ff');
      line(r-9,-6,r-15,0,ice,1.5);line(r-9,6,r-15,0,ice,1.5);
      bloom(r-6,0,31,20,ice,.58)
    }
    ring(0,0,r+4,'#152e45bb',3);
    ring(0,0,r+4,'#aaffff',1.7,progress);
    c.restore()
  }
  // Branch positions follow a stable main channel, with small fluctuations
  // in the return stroke, shared by the trap and the squad lightning strike.
  function lightning(x,y,u,v,seed,size,tick){
    const dx=u-x,dy=v-y,len=Math.hypot(dx,dy);
    if(len<2)return;
    const n=Math.min(65,Math.max(5,Math.ceil(len/9))),swing=Math.min(22,len*.11);
    const path=new Path2D(),forks=new Path2D();
    path.moveTo(x,y);
    for(let i=1;i<n;i++){
      const t=i/n,h=swing*sin(t*Math.PI);
      const q=(sin(t*19+seed)*.52+rand(i+seed)-.5+.49*(rand(i*32+tick+seed)-.5))*h/len;
      const a=x+t*dx-q*dy,b=y+t*dy+q*dx;
      path.lineTo(a,b);
      if(i%5===2&&motion){
        const j=(i%2?1:-1)*swing*.89/len,k=.06+rand(seed-i)*.093;
        forks.moveTo(a,b);
        forks.lineTo(a+dx*k*.58+dy*j*.28,b+dy*k*.58-dx*j*.28);
        forks.lineTo(a+dx*k*.46+dy*j*.74,b+dy*k*.46-dx*j*.74);
        forks.lineTo(a+dx*k+dy*j,b+dy*k-dx*j)
      }
    }
    path.lineTo(u,v);
    c.strokeStyle='#126eff35';c.lineWidth=11*size;c.stroke(path);
    c.strokeStyle='#21afffc5';c.lineWidth=3.3*size;c.stroke(path);
    c.strokeStyle='#acffffcf';c.lineWidth=.86*size;c.stroke(forks);
    c.strokeStyle=white;c.lineWidth=1.45*size;c.stroke(path)
  }
  function device(f){
    if(f.type==='shield')return shield(f);
    const {x,y,r,type,ttl}=f;
    const turret=type==='turret',arc=type==='arc',beacon=type==='decoy';
    const col=arc?bolt:beacon?mint:turret?'#6bffe3':gold;
    const age=(arc||turret?8:6)-ttl;
    start(x,y);c.lineCap='butt';
    // Discrete stakes show the exact perimeter without obscuring hazards.
    const div=beacon||turret?32:16;
    for(let j=0;j<div;j++){
      c.rotate(tau/div);
      ring(0,0,r,col+(turret?'42':'8c'),1.3,.48/div,-tau*.24/div);
      line(r,0,r-(j%4?4:9),0,col+(turret?'76':'be'),1.45);
    }
    if(beacon){
      sector(time*3,r,.89,col,.5);sector(time*3+Math.PI,r,.89,col,.25);
      front(r*(motion?phase(age*.88):.75),col,.31)
    }else if(arc){
      const charge=motion?phase(age/1.15):.5;
      for(let i=0;i<4;i++){
        c.rotate(Math.PI*.5);
        const p=r*(.44+charge*.47);
        line(p,-11,p+6,0,col+'98',1.25);line(p+6,0,p,11,col+'98',1.25);
        bloom(r,0,15,21,col,.65);
        line(r-16,0,r-23,0,col,2);
      }
      front(r,bolt,.26+.15*charge)
    }else if(turret)sector(f.a,r,.15,col,.2);
    else front(r,col,.27);
    circle(0,7,24,'#02091094',.58);
    duration(29,ttl/(turret||arc?8:6),col);
    const scale=motion ? .77+sat(age*5)*.23 : 1;
    c.scale(scale,scale);
    c.save();
    for(let i=0;i<3;i++){
      c.rotate(tau/3);
      box(9,-4,15,8,metallic);box(17,-5,6,10,trim);
      box(21,-3,2,6,col);box(9,-2,10,4,'#485664')
    }
    c.restore();
    box(-14,-8,28,17,metallic);box(-13,-6,26,9,'#385268');box(-11,-6,22,3,trim);
    if(turret){
      c.rotate(f.a);box(-13,-11,23,22,metallic);
      for(const k of [-9,2]){
        box(7,k,21,7,metallic);box(10,k+1,17,2,'#9cb8c7');box(23,k,4,5,trim)
      }
      box(-11,-9,18,18,'#697f8b');box(-10,-9,5,18,'#ef9644');box(-5,-8,9,3,'#b7cad2');
      box(1,-3,10,6,metallic);box(5,-1,4,2,col);glint(8,0,12,col,.74);
    }else if(arc){
      for(const k of [-10,10]){
        box(k-4,-24,8,25,metallic);box(k-2,-26,4,19,trim);
        for(let j=0;j<3;j++)box(k-4,-11-5*j,8,2,j===0?trim:col);
        box(k-3,-27,6,5,white);glint(k,-26,17,col,.8)
      }
      c.globalCompositeOperation='lighter';
      lightning(-10,-26,10,-26,5,.82,Math.floor(time*12));
    }else if(beacon){
      box(-3,-27,6,27,metallic);box(-1,-25,2,19,trim);
      box(-6,-19,12,6,metallic);box(-6,-18,12,2,col);
      const d=cos(time*3)*12,b=sin(time*3)*4;
      line(d,-27+b,-d,-27-b,metallic,6);
      line(d,-28+b,-d,-28-b,trim,2);
      glint(d,-27+b,22,col,1);glint(-d,-27-b,16,col,.75)
    }else{
      const shift=motion?6*sat(1-phase(age/2)*9):0;
      box(-10,-15+shift,20,14,metallic);box(-8,-14+shift,16,9,trim);
      box(-8,-8+shift,16,3,gold);box(-10,-15+shift,20,3,'#ffdc8e');
      bloom(0,-5+shift,28,14,col,.8)
    }
    c.restore()
  }
  function player(p,barrel){
    // Called in local coordinates after the sprite. The weapon flare stays
    // attached as the player turns, even when firing in another direction.
    start(0,0);c.globalCompositeOperation='lighter';
    if(p.shielded){
      for(const sign of [-1,1]){
        ring(0,-3,27,'#72cdffcc',1.5,.12,sign>0?-.4:Math.PI-.4);
        bloom(sign*24,-3,12,28,ice,.56)
      }
    }
    if(p.boost){
      const life=motion?phase(time*1.55):.33;
      for(const dir of [-1,1]){
        bloom(23*dir,0,11,30,fire,.58);
        for(let i=0;i<2;i++){
          const x=24*dir,y=7-life*16-i*7;
          line(x-4,y,x,y-5,gold,2.5);line(x,y-5,x+4,y,'#ffbb64',2.5)
        }
        if(motion)for(let i=0;i<4;i++){
          const k=phase(life+rand(i)*2),x=dir*(18+rand(i+4)*11),y=13-46*k;
          line(x,y,x+1,y-3,'#ff9c6097',1)
        }
      }
    }
    if(p.burst){
      c.rotate(p.a);glint(barrel,0,26,fire,.77);
      line(11,-4,barrel-3,-4,'#ff6617a8',1.6);
      if(motion)for(let i=0;i<5;i++){
        const k=phase(time*2+i*.39);
        bloom(barrel+10*k,-9*k+sin(i*3)*8,2,2,gold,1-k)
      }
    }
    c.restore()
  }
  function eject(seed,d,r,col,count,duration,gravity){
    if(!motion)return;
    for(let i=0;i<count;i++){
      const age=d/(duration*(.54+rand(i+seed)*.46));
      if(age>1)continue;
      const q=i*2.39996+seed,k=r*(.51+rand(i+11)*.54),dx=k*cos(q),dy=k*sin(q);
      const move=1-(1-age)**2,x=dx*move,y=dy*move-4*age*(1-age)*gravity*rand(i+43);
      const length=.072*(1-age);
      line(x,y,x+dx*length,y+dy*length,i%3?col:'#ffedd3',.6+1.3*(1-age));
      if(!(i%4))bloom(x,y,9,9,col,.58)
    }
  }
  function surge(e,d,mend){
    const col=mend?mint:gold,r=mend?175:125;
    const k=motion?1-(1-sat(d/.52))**3:1;
    front(r*k,col,.79*sat(1.45-1.75*d));
    if(motion&&mend&&k>.1){
      // Two short cardiac traces travel along the medical pulse.
      const points=[-26,0,-11,0,-7,4,-4,-11,0,8,4,-21,7,5,10,0,26,0];
      c.save();c.rotate(.45+d*1.2);
      for(let j=0;j<2;j++){
        c.rotate(Math.PI);c.beginPath();
        for(let i=0;i<points.length;i+=2)c.lineTo(points[i],r*k-5+points[i+1]);
        c.strokeStyle='#84ffcd';c.lineWidth=1.6;c.stroke();
        bloom(4,r*k-12,18,24,mint,.54)
      }
      c.restore()
    }
    if(mend){
      for(let i=0;i<11;i++){
        const q=i*2.4,u=r*(.35+.48*rand(i+1)),t=motion?sat((d-u*.00086)*1.25):.5;
        const x=u*cos(q),y=u*sin(q)-t*30;
        if(t===0)continue;
        const size=sin(t*Math.PI);
        bloom(x,y,16,40,mint,.52*size);plus(x,y,5.5*size,'#8affcd')
      }
    }else eject(e.id,d,r,gold,29,.72,38);
    if(d<.3)glint(0,0,64,col,sat(1-d*4)*.49)
  }
  function electric(e,d,chain){
    const tick=motion?Math.floor(d*15):0;
    if(chain){
      front(e.r*(motion?sat(d*3.6):1),ice,.43);
      if(motion&&d<.28)lightning(65,ceiling-e.y-20,0,0,e.id,1.8,tick)
    }
    glint(0,chain?0:-26,chain?69:30,bolt,.83);
    for(let i=0;i<e.links.length;i++){
      const hit=e.links[i],x=hit.x-e.x,y=hit.y-e.y;
      if(motion&&d<i*.014)continue;
      lightning(chain?0:i%2?10:-10,chain?0:-26,x,y-6,e.id+i,chain?1.22:1,tick);
      glint(x,y-6,29,bolt,.75);
      c.save();c.translate(x,y-6);eject(e.id+i,d,35,bolt,7,.33,9);c.restore()
    }
  }
  function detonate(e,d){
    const shock=e.type==='repulse',ember=e.effect==='ember',acid=e.effect==='acid';
    const col=shock?gold:acid?'#adf847':fire;
    const r=e.r||98,k=motion?1-exp(-8*d):1;
    front(k*r,col,ember ? .36 : .83);
    if(motion){
      for(let i=0;i<(ember?7:15);i++){
        const q=i*2.4+e.id,spread=k*r*(shock ? .86+.1*rand(i) : .25+.58*rand(i));
        const x=spread*cos(q),y=spread*sin(q)-d*(shock?20:48)*rand(i+7);
        const size=r*(.094+.185*rand(i+9));
        if(shock)bloom(x,y,size,size*.75,'#f3c489',.5);
        else{
          bloom(x,y,size,size*1.4,col,.81);
          bloom(x,y,size*.65,size*.78,acid?mint:gold,sat(1-d*2))
        }
      }
      eject(e.id,d,r*1.1,acid?col:gold,ember?13:29,.59,shock?9:39)
    }
    glint(0,0,r*.94,col,.62*sat(1-d*4))
  }
  function dash(e,d){
    const dx=e.x2-e.x,dy=e.y2-e.y,len=Math.hypot(dx,dy);
    if(len<1)return;
    c.rotate(Math.atan2(dy,dx));
    const lead=motion?len*sat(d/.18):len,tail=motion?len*sat((d-.1)/.29):0;
    if(motion){
      for(let i=0;i<15;i++){
        const u=rand(i+e.id),v=rand(i+7),q=lead-(lead-tail)*u;
        const y=(i%2?1:-1)*(5+19*v);
        line(q,y,q+Math.min(lead-q,v*15),y,'#9cdfff8e',1)
      }
    }
    for(const side of [-1,1]){
      c.beginPath();c.moveTo(tail,side*3);
      c.quadraticCurveTo((lead+tail)*.5,side*25,lead,side*11);
      c.quadraticCurveTo((lead+tail)*.5,side*17,tail,side*3);
      c.fillStyle='#99e0ff83';c.fill();
      bloom((lead+tail)*.5,side*12,(lead-tail)*.64+1,14,ice,.41)
    }
  }
  function tracer(e,d){
    const dx=e.x2-e.x,dy=e.y2-e.y,len=Math.hypot(dx,dy),ember=e.ember;
    const col=ember?fire:mint,offset=Math.min(len,ember?34:25);
    c.rotate(Math.atan2(dy,dx));
    const tip=motion?offset+(len-offset)*sat(.43+d*13):len;
    line(offset,0,tip,0,col+'72',4.5);
    line(Math.max(offset,tip-42),0,tip,0,ember?'#ffd38f':white,1.6);
    glint(offset,0,ember?37:24,col,.9);
    bloom(tip,0,29,7,col,.78)
  }
  function draw(e,d){
    let life=.65;
    switch(e.type){
      case 'pulse':life=.91;break;
      case 'chain':life=.46;break;
      case 'zap':life=.34;break;
      case 'dash':life=.39;break;
      case 'shot':if(!e.ember&&e.weapon!=='turret')return false;life=.149;break;
      case 'tactic':case 'turret':case 'shield':case 'heal':case 'revive':
      case 'strike':case 'blast':case 'repulse':case 'boost':break;
      default:return false;
    }
    if(d<life){
      const fade=sat(1-(d/life)**1.35);
      start(e.x,e.y,fade*(motion?1:.48));c.globalCompositeOperation='lighter';
      if(e.type==='pulse'||e.type==='boost')surge(e,d,e.type==='pulse');
      else if(e.type==='zap'||e.type==='chain')electric(e,d,e.type==='chain');
      else if(e.type==='dash')dash(e,d);
      else if(e.type==='shot')tracer(e,d);
      else if(e.type==='blast'||e.type==='strike'||e.type==='repulse')detonate(e,d);
      else if(e.type==='heal'||e.type==='revive'){
        for(const sign of [-1,1]){
          const y=motion?8-d*73:-12;
          bloom(sign*20,y,13,33,mint,.45);
          plus(sign*20,y,4.6,'#acfada')
        }
      }else{
        const col=e.type==='shield'?ice:e.type==='turret'?mint:e.kind==='medic'?mint:e.kind==='engineer'?bolt:gold;
        const r=e.type==='shield'?145:e.type==='turret'?86:53;
        front(r*(motion?sat(d*3.8):1),col,.63);
        eject(e.id,d,r,col,16,.49,12)
      }
      c.restore()
    }
    // Let Art draw the team-facing labels over the corresponding effects.
    return e.type!=='tactic'&&e.type!=='heal'&&e.type!=='revive'&&e.type!=='chain'
  }
  return {begin,device,glass,draw,player}
};
})();
