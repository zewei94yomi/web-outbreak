// Rigid articulated figures. In model space +Z is forward and the soles are at Y=0.
// Parts are cached per loadout. Each shape is drawn in one batch for the whole crowd.
;(function () {
  'use strict';

  globalThis.createActors = function createActors(T, scene) {
    const {sin, cos, max, min, abs, PI} = Math;
    const clamp = (v, lo=0, hi=1) => max(lo,min(v,hi));
    const steel = 0x566778, rubber = 0x101620, carbon = 0x202936, trim = 0x87949d;
    const canvas = 0x394557, seam = 0x191f2b, black = 0x070d13, white = 0xe4e7df;
    const signal = [0xffb442,0x60e0ed,0xdc92ff,0xa5ec61];
    const colors = new Map(), rigs = new Map(), batches = new Map();
    const flashColor = new T.Color(), faceColor = new T.Color();
    const solid = new T.MeshStandardMaterial({vertexColors:true, roughness:.68, metalness:.17, flatShading:true});
    const lit = new T.MeshBasicMaterial({toneMapped:false, fog:false});
    const v = new T.Vector3(), q = new T.Quaternion(), euler = new T.Euler(), scale = new T.Vector3();
    const result = new T.Matrix4();
    const bones = {}, sides = [-1,1];
    const history = new Map(), corpses = [];
    let clock = 0, current, bone;

    // Cross-sections control taper, curvature and the offset of each successive ring.
    // The darker lower edges bake a little contact shade into each piece of kit.
    function loft(profile, n=8, cut=0) {
      const verts = [], tint = [], faces = [];
      const oct = [[cut,1],[1,cut],[1,-cut],[cut,-1],[-cut,-1],[-1,-cut],[-1,cut],[-cut,1]];
      profile.forEach(([y,w,d=w,z=0],j) => {
        for(let i=0;i<n;i++) {
          const a=i*2*PI/n;
          verts.push((cut?oct[i][0]:sin(a))*w*.5,y,(cut?oct[i][1]:cos(a))*d*.5+z);
          const light=.76+.24*clamp(y+.5);
          tint.push(light,light,light);
          if(j) {
            const b=(j-1)*n+i, c=(j-1)*n+(i+1)%n;
            faces.push(b,c,c+n,b,c+n,b+n);
          }
        }
      });
      const top=(profile.length-1)*n;
      for(let i=1;i<n-1;i++) faces.push(0,i+1,i,top,top+i,top+i+1);
      const g = new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(verts,3));
      g.setAttribute('color',new T.Float32BufferAttribute(tint,3));
      g.setIndex(faces);
      g.computeVertexNormals();
      return g;
    }
    const meshTypes = {
      edge: loft([[-.5,.84],[-.38,1],[.41,1],[.5,.88]],8,.69),
      block: new T.BoxGeometry(1,1,1),
      pad: loft([[-.5,.58],[-.31,.93],[.08,1],[.35,.88],[.5,.58]],8,.44),
      torso: loft([[-.5,.73,.68],[-.19,.82,.78],[.17,1,1],[.35,.99,.92],[.5,.62,.66]],8,.51),
      helmet: loft([[-.5,.89,.88],[-.26,1,1],[.12,1,.98,-.02],[.36,.83,.86,-.03],[.5,.47,.56,-.03]],10),
      cylinder: loft([[-.5,1],[.5,1]],8),
      claw: loft([[-.5,.95,.95,-.15],[-.12,.73,.73,-.05],[.25,.42,.42,.15],[.5,.035,.035,.55]],6),
      spike: loft([[-.5,1],[.5,.02]],6),
      joint: loft([[-.5,.73],[-.36,.92],[.28,1],[.5,.73]],6),
      shard: new T.IcosahedronGeometry(.54,0),
      sphere: new T.IcosahedronGeometry(.51,1),
      lamp: new T.BoxGeometry(1,1,1),
      ember: new T.IcosahedronGeometry(.54,0)
    };
    // Box-project the metal finish into the small library of shared shapes.
    // The camera can approach a single character closely in the loadout view.
    for(const [name,source] of Object.entries(meshTypes)) {
      const geometry=meshTypes[name]=source.index?source.toNonIndexed():source;
      geometry.computeVertexNormals();
      const a=geometry.attributes.position,n=geometry.attributes.normal,t=[],uv=[];
      for(let i=0;i<a.count;i++) {
        const shade=.88+a.getY(i)*.23;
        t.push(shade,shade,shade);
        const x=abs(n.getX(i)),y=abs(n.getY(i)),z=abs(n.getZ(i));
        const u=x>y&&x>z?a.getZ(i):a.getX(i);
        const v=y>x&&y>z?a.getZ(i):a.getY(i);
        uv.push(.5+u,.5+v);
      }
      geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      if(!geometry.attributes.color)geometry.setAttribute('color',new T.Float32BufferAttribute(t,3));
    }
    function wornPaint() {
      let seed=48287;
      const random=()=> (seed=seed*16807%2147483647)/2147483647;
      const pixels=new Uint8Array(128*128*4);
      function paint(i,n){
        pixels[i]=pixels[i+1]=pixels[i+2]=n;
        pixels[i+3]=255;
      }
      for(let i=0;i<pixels.length;i+=4) {
        const grain=random()>.985?random()*92:random()*26;
        paint(i,251-grain);
      }
      for(let j=0;j<96;j++){
        const x=random()*128,y=random()*128,dx=random()-.5,dy=random()-.5,len=random()*24;
        for(let k=0;k<len;k++){
          if(random()<.25)continue;
          const i=4*(((x+dx*k)&127)+128*((y+dy*k)&127));
          paint(i,110+random()*100);
          if(i+512<pixels.length)paint(i+512,255);
        }
      }
      const tex=new T.DataTexture(pixels,128,128);
      tex.wrapS=tex.wrapT=T.RepeatWrapping;
      tex.generateMipmaps=true;
      tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
      tex.needsUpdate=true;
      return tex;
    }
    const paint=wornPaint();
    const closeUp=solid.clone();
    closeUp.map=closeUp.roughnessMap=paint;
    closeUp.color.setRGB(1.11,1.11,1.11);
    closeUp.roughness=.61;
    function batch(shape) {
      if(!batches.has(shape)) batches.set(shape,{shape,size:0,count:0,mesh:null});
      return batches.get(shape);
    }
    function reserve(b) {
      const old=b.mesh, glow=b.shape==='lamp'||b.shape==='ember';
      b.size=old ? 2*b.size : 128;
      const mesh = b.mesh = new T.InstancedMesh(meshTypes[b.shape],glow?lit:solid,b.size);
      mesh.name='Squad · '+b.shape;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(3*b.size),3);
      mesh.instanceColor.setUsage(T.DynamicDrawUsage);
      mesh.frustumCulled=false;
      mesh.castShadow=!glow;
      mesh.receiveShadow=!glow;
      if(old) {
        mesh.instanceMatrix.array.set(old.instanceMatrix.array);
        mesh.instanceColor.array.set(old.instanceColor.array);
        scene.remove(old);old.dispose();
      }
      scene.add(mesh);
    }
    function color(hex) {
      if(!colors.has(hex)) colors.set(hex,new T.Color(hex));
      return colors.get(hex);
    }
    function matrix(m,x,y,z,rx,ry,rz,w=1,h=1,d=1) {
      euler.set(rx,ry,rz,'YXZ');
      return m.compose(v.set(x,y,z),q.setFromEuler(euler),scale.set(w,h,d));
    }
    const bind = id => { bone=id; if(!bones[id])bones[id]=new T.Matrix4(); };
    function part(shape,c,x,y,z,w,h,d,rx=0,ry=0,rz=0) {
      current.push({batch:batch(shape),bone:bones[bone],col:color(c),
        m:matrix(new T.Matrix4(),x,y,z,rx,ry,rz,w,h,d)});
    }
    const box = (...p)=>part('block',...p);
    const edge = (...p)=>part('edge',...p);
    const pad = (...p)=>part('pad',...p);
    const light = (...p)=>part('lamp',...p);
    const pipe = (...p)=>part('cylinder',...p);
    function pose(id,parent,x,y,z,rx=0,ry=0,rz=0,size=1) {
      const m=bones[id]||(bones[id]=new T.Matrix4());
      matrix(m,x,y,z,rx,ry,rz,size,size,size);
      if(parent)m.premultiply(bones[parent]);
      return m;
    }
    // Local -Y follows the bone. The radial axes keep their lengths as the joint bends.
    function segment(id,parent,x,y,z,bx,by,bz,unit) {
      const dx=x-bx,dy=y-by,dz=z-bz;
      const length=max(.001,Math.hypot(dx,dy,dz));
      const ax=Math.atan2(dz,dy), az=-Math.asin(clamp(dx/length,-1,1));
      const m=matrix(bones[id],x,y,z,ax,0,az,1,length/unit,1);
      m.premultiply(bones[parent]);
    }
    function submit(rig,flash,dying) {
      for(let i=0;i<rig.length;i++) {
        const {batch:b,bone,col,m}=rig[i];
        if(b.count===b.size) reserve(b);
        const index=b.count++;
        b.mesh.setMatrixAt(index,result.multiplyMatrices(bone,m));
        if(flash||dying) {
          faceColor.copy(col);
          if(flash) faceColor.lerp(flashColor,flash);
          if(dying) faceColor.multiplyScalar(1-dying*.92);
          b.mesh.setColorAt(index,faceColor);
        } else b.mesh.setColorAt(index,col);
      }
    }

    const uniforms={
      assault:{armor:0x414e44,suit:0x32383e,accent:0xff8b1d,panel:0x8c6238,glass:0xffd15a},
      medic:{armor:0xe7ede5,suit:0x1e5051,accent:0x13bd8d,panel:0xb8cecb,glass:0x79ffdc},
      engineer:{armor:0x3d5e78,suit:0x344252,accent:0xffb122,panel:0xac6520,glass:0x42e8ff},
      guard:{armor:0x415064,suit:0x242d3b,accent:0xeb5330,panel:0x647791,glass:0xff6735}
    };
    const lengths={assault:25,medic:19,engineer:32,guard:22};
    function rifle(role,p,inspect,handed,field,mods) {
      const engineer=role==='engineer', guard=role==='guard', medic=role==='medic';
      const tip=lengths[role], hand=medic?7.7:10.7, barrel=guard?2.45:1.72;
      bind('gun');
      if(field==='pistol'){
        edge(carbon,0,0,3,4.2,5,11);
        edge(steel,0,2.8,3.7,4.2,2.6,11);
        edge(rubber,0,-3,0,3.6,7,4,.14);
        light(0xffcd62,0,4,7,1.4,1,1);
        return;
      }
      edge(carbon,0,.25,-4.3,3,3.6,9);
      edge(rubber,0,0,-8,3.5,5.8,2,-.08);
      edge(steel,0,1.7,-4,3.4,.9,6);
      edge(black,0,-2.75,0,2.7,5.1,2.6,.24);
      edge(guard?steel:canvas,0,.4,4.2,guard?5.2:4.1,4.8,12);
      edge(rubber,0,2.8,5.2,3,.85,12.4);
      edge(black,0,-2.8,5.7,3.1,guard?4.7:6.1,4.25,-.17);
      edge(steel,0,-4.1,5.95,3.3,1.1,4.29,-.17);
      edge(rubber,0,0,hand+2,4.5,4.2,medic?4:7);
      edge(p.accent,0,1.35,hand+1,4.7,1.25,medic?3:6);
      for(const s of sides) {
        box(carbon,s*2.07,1,3.1,.3,1.6,6.7);
        light(p.glass,s*2.24,1.1,1.25,.16,.67,2.6);
        for(let j=0;j<3;j++)box(black,s*2.23,1.2,4+j*.91,.2,1,.45);
      }
      if(field==='mounted'){
        // Field tripod, shield plates, belt and a rotating six-barrel cluster.
        edge(carbon,0,.6,9,10.8,10,20);
        edge(steel,0,5.4,11,8,2.5,13);
        box(0xd97d20,0,6.84,15,7,1,3);
        edge(0x67543b,-8,-2,9,9,16,12);
        edge(0xa58048,-8,5.2,9,9.6,2,12.3);
        for(let j=0;j<7;j++)pipe(0xeeba62,-6.5+j*.85,6.7-Math.sin(j*.4),11,1.1,6,1.1,PI/2);
        for(const k of sides){
          edge(canvas,k*10,-1,16,11,17,3,0,k*.28,0);
          light(0xffb23e,k*12,6.6,15,5,1.2,3.4,0,k*.28);
          pipe(steel,k*7,-19,21,2.3,42,2.3,-.39,0,k*.36);
          edge(black,k*14,-38,29,7,2.6,6);
        }
        pipe(carbon,0,-20,7,3,43,3,.34);
        bind('rotor');
        for(let j=0;j<6;j++) {
          const a=j*PI/3;
          pipe(trim,3.7*cos(a),3.7*sin(a),16,2.5,33,2.5,PI/2);
          pipe(black,3.7*cos(a),3.7*sin(a),32.1,1.83,1,1.83,PI/2);
        }
        for(const z of [2,5,15,27,29])pipe(z===27?0xcd692b:carbon,0,0,z,11.7,1.9,11.7,PI/2);
        bind('gun');
      }else if(field==='saw') {
        edge(0x9a6b28,2,-3,5,6,8,7);
        pipe(steel,0,1,22,2,22,2,PI/2);
        for(let j=0;j<6;j++)pipe(0xf0ac40,2.8,1.2,2+j*1.1,1,3,1);
        for(let j=0;j<4;j++)pipe(black,0,1,18+j*3,3.7,1.6,3.7,PI/2);
        light(0xffbd54,0,3.3,12,2,.6,9);
      }else if(field==='frag'){
        pipe(steel,0,.3,17,7.2,17,7.2,PI/2);
        pipe(black,0,.3,25,7.9,5,7.9,PI/2);
        pipe(0xb4411b,0,.3,22,8,2,8,PI/2);
        for(const k of [-1,1])light(0xfe4a12,k*3.67,.3,15,.6,2,10);
      }else if(field==='nova'){
        pipe(steel,0,1.1,17,3.2,14,3.2,PI/2);
        pipe(black,0,-1.5,16,2.6,14,2.6,PI/2);
        for(let j=0;j<4;j++){
          edge(0x8c4728,0,-.7,11+j*1.2,6,5,.9);
          pipe(0xba3927,-2.96,.1,j*1.55+1.24,1.25,3.45,1.25);
        }
        pipe(carbon,0,1.1,24,4.6,4,4.6,PI/2);
        pipe(0xff8051,0,1.1,23,4.9,.8,4.9,PI/2);
      }else if(field==='lynx'){
        edge(0x72654c,0,.9,13.5,4.4,4.5,14);
        edge(carbon,0,3.25,14,4.6,.8,15);
        pipe(black,0,.55,23,2,6,2,PI/2);
        for(const s of sides){
          light(0x85f6c6,2.3*s,1.66,16,.25,.62,5);
          for(let j=0;j<4;j++)box(black,2.23*s,.27,12+j*2,.3,1,1.28);
        }
      }else if(guard) {
        for(const s of sides) {
          pipe(steel,s*1.3,.6,16.1,barrel,11.5,barrel,PI/2);
          pipe(rubber,s*1.3,.6,21.75,2.65,1.45,2.65,PI/2);
          pipe(black,s*1.3,.6,22.5,1.98,.1,1.98,PI/2);
          for(let j=0;j<4;j++) {
            pipe(0xb63322,2.86*s,-.34,j*1.48+.7,1.25,2.8,1.25);
            pipe(0xe8b558,2.86*s,1.17,j*1.48+.7,1.27,.57,1.27);
          }
        }
      } else {
        pipe(steel,0,.55,(tip+11)/2,barrel,tip-11,barrel,PI/2);
        pipe(black,0,.55,tip-1.3,2.45,3.75,2.45,PI/2);
        pipe(steel,0,.55,tip-2.6,2.51,.55,2.51,PI/2);
        if(engineer) {
          for(const s of sides) {
            edge(carbon,s*1.53,.64,19.2,1.5,2.8,16.8);
            light(p.glass,s*2.36,.83,19.2,.22,.77,14.3);
          }
          if(!mods?.includes('scope')&&!mods?.includes('reflex')){
            edge(black,0,5,4.4,2.4,4.2,3);
            pipe(rubber,0,6.7,4.3,3.6,10.8,3.6,PI/2);
            pipe(steel,0,6.7,9,4.36,2.4,4.36,PI/2);
            pipe(p.glass,0,6.7,10.23,3.15,.15,3.15,PI/2);
          }
        }
      }
      if(!engineer&&!mods?.includes('scope')&&!mods?.includes('reflex')) {
        edge(black,0,4.1,3.5,2.4,2.5,2.9);
        light(p.glass,0,4.45,5,1.3,1.2,.22);
      }
      // Use the actual equipped gun and its three attachment slots. The
      // cached rig travels with the weapon when players pass or drop it.
      for(const mod of mods||[]){
        const end=field==='saw'?33:field==='frag'?27:field==='nova'||field==='lynx'?26:tip;
        if(mod==='scope'){
          const y=field==='saw'?9:6.7;
          edge(black,0,y-2,4,3,4,5);
          pipe(carbon,0,y,5,4.5,12,4.5,PI/2);
          pipe(steel,0,y,10,5.6,3,5.6,PI/2);
          pipe(0x3998c6,0,y,11.58,4.2,.2,4.2,PI/2);
        }else if(mod==='reflex'){
          const y=field==='saw'?9.6:7;
          edge(black,0,y-2.2,6,5,2.4,4);
          for(const side of sides)edge(carbon,side*2,y,6,1,4,1);
          edge(carbon,0,y+2,6,5,1,1);
          light(0xff3434,0,y,6,1,1,1);
        }else if(mod==='suppressor'){
          pipe(carbon,0,.75,end+4,4.5,10,4.5,PI/2);
          for(const n of [0,7])pipe(steel,0,.75,end+n,4.7,.65,4.7,PI/2);
        }else if(mod==='brake'){
          edge(0xb6a587,0,.75,end+1.6,5,4.6,5);
          for(const side of sides)for(let n=0;n<3;n++)box(black,side*2.55,.75,end+n*1.32,.31,2.9,.57);
        }else if(mod==='drum'){
          pipe(black,0,-5.25,5,8,7.7,8,0,0,PI/2);
          for(const side of sides)pipe(steel,side*3.9,-5.25,5,6,.7,6,0,0,PI/2);
        }else if(mod==='quick'){
          edge(0xd39737,0,-6.4,5.5,4.2,2.6,5);
        }
      }
      if(inspect) {
        // Rail slots, exposed charging handle, barrel shroud and receiver fasteners.
        for(let i=0;i<9;i++)box(steel,0,3.26,6+i*.72,3.03,.38,.39);
        for(const s of sides) {
          for(const z of [-1,8.8])pipe(trim,2.13*s,-.57,z,.56,.24,.56,0,0,PI/2);
          if(!guard)box(black,2.12*s,-.8,4.3,.28,.71,5.1);
          for(let j=0;j<3;j++)box(black,s*2.28,-.13,hand+1.85+j*.78,.36,1.81,.43);
        }
        if(!guard) {
          edge(trim,-2.74,-.8,2.91,1.48,.44,.74);
          pipe(black,0,.55,tip+.62,1.84,.18,1.84,PI/2);
          for(let i=0;i<3;i++)pipe(carbon,0,.55,tip-2.93-i*.73,2.22,.36,2.22,PI/2);
        }
      }
      for(const s of sides) {
        const front=s*handed>0,z=front?hand:0,x=handed*(front?.85:-.5);
        pad(carbon,x,-2.65,z,front?5.4:4.7,4.3,4.9);
        for(let i=0;i<3;i++)edge(steel,x+s*1.92,-2.3,z+i*1.04-1,.95,2,1);
        pad(seam,x-s*1.77,-1.7,z+1.2,1.85,2.4,2.7,.4);
      }
    }

    function operator(role,slot,inspect,handed,weapon,armored,mods) {
      const p=uniforms[role], medic=role==='medic', guard=role==='guard', eng=role==='engineer';
      const team=slot===4?0xff3425:signal[slot], shell=eng?p.accent:p.armor;
      bind('torso');
      part('torso',p.suit,0,10,0,18.3,20,11.4);
      pad(carbon,0,10.25,.1,18.4,15.9,13.8);
      part('torso',p.armor,0,10.15,3.25,16.5,13.2,9.7);
      edge(steel,0,13.9,7.5,7.6,2.4,.92,-.09);
      light(team,0,14,8.03,5.6,.93,.14);
      // Webbing straps, plate carrier and a modular lumbar pack.
      for(const s of sides) {
        pad(rubber,5.95*s,12.5,3.75,3.35,13,7.6,0,0,s*.13);
        edge(trim,5.83*s,13.15,7.47,2.4,1.47,.7);
        edge(p.panel,5.72*s,16.55,3.42,3.78,3.42,6.84,-.47);
        edge(carbon,s*7.95,6,.55,3.62,6,7.12);
        edge(p.armor,8.56*s,7.9,1.5,2.86,3.6,5.7);
      }
      for(let j=-1;j<=1;j++) {
        edge(0x252f35,j*4.15,7.94,7.35,3.8,6.26,3.81);
        edge(p.panel,j*4.15,9.75,7.9,3.84,2.68,3);
        box(rubber,j*4.15,8.1,9.25,.89,2.55,.4);
        box(trim,j*4.15,7.14,9.52,1.42,.8,.39);
      }
      edge(rubber,0,11.7,-7.28,15.65,17,7.97);
      edge(p.armor,0,11,-9,14.85,14.3,6.61);
      edge(p.panel,0,16.31,-9.12,15.7,4.47,6.55);
      for(const s of sides) {
        edge(carbon,s*5.2,11,-12,1.77,14.83,1.5);
        light(team,s*5.2,14,-12.83,1.08,4.1,.3);
        pipe(black,s*8.21,9.76,-8,3.72,11.4,3.72);
        pipe(medic?p.accent:steel,s*8.21,10,-8,3.78,8.28,3.78);
        pipe(medic?white:p.panel,s*8.21,15.6,-8,2.7,1.53,2.7);
      }
      if(!guard) {
        pipe(black,6.2,22,-9,.61,14,.61);
        pipe(steel,6.2,18,-9,1.17,5.5,1.17);
        pipe(team,6.2,29,-9,.85,1.35,.85);
      }
      if(medic) {
        box(0xe33431,0,10,-12.53,2.4,8,.6);
        box(0xe33431,0,10,-12.57,8,2.4,.6);
      } else {
        for(let j=0;j<3;j++)box(black,0,8+2*j,-12.54,7.84,.98,.45);
        if(eng)light(p.glass,0,14.1,-12.73,7.2,1.48,.44);
      }
      bind('hips');
      pad(p.suit,0,0,0,16.8,9.86,11.4);
      edge(rubber,0,2.72,0,17.93,3.7,13.16);
      edge(trim,0,2.52,6.54,4.53,2.93,1.05);
      box(black,0,2.53,7.15,2.9,1.36,.3);
      for(const s of sides) {
        edge(p.panel,s*8.63,1.96,.62,3.06,4.68,6.6);
        box(black,s*10.14,2.7,.54,.48,.8,4.36);
      }

      for(const s of sides) {
        bind('thigh'+s);
        pad(p.suit,0,-5.7,0,8.27,14.48,8.5);
        edge(rubber,0,-5.2,0,8.61,1.25,8.86);
        edge(carbon,3.29*s,-5.7,.26,3.46,6.61,6.78);
        edge(p.panel,3.9*s,-4.36,.26,3.11,2.89,6.67);
        bind('shin'+s);
        pad(seam,0,-5.4,0,6.84,12.6,7.18);
        edge(steel,0,-2,2.72,6.55,6.42,4.19,.18);
        edge(p.armor,0,-.51,3.54,6.86,5.41,3.78,.19);
        box(p.accent,0,.18,5.46,3.95,.84,.41,.13);
        if(inspect) {
          for(const x of sides)pipe(trim,x*2.18,-1.37,5.34,.56,.33,.56,PI/2);
          box(rubber,0,-1.35,5.44,2.97,.28,.18,.16);
        }
        for(let j=0;j<2;j++)edge(rubber,0,-6.34-j*2.15,0,7.4,1.66,7.44);
        bind('foot'+s);
        edge(rubber,0,.12,1.62,7.5,5.53,11.79);
        edge(black,0,-2.04,1.77,7.86,1.91,12.23);
        edge(steel,0,.1,5.09,7.37,3.18,5.42);
        edge(carbon,0,1.22,1.18,6.95,3.64,6.48);
        if(inspect) {
          for(let i=0;i<4;i++) {
            box(seam,0,-2.98,-2.56+i*2.72,7.21,.4,1.65);
            box(rubber,(i-1.5)*1.35,-2.25,7.87,.49,.82,.26,0,0,.4);
          }
          for(const x of sides) {
            box(steel,3.61*x,-.05,1.24,.36,1.66,3.82);
            for(let i=0;i<4;i++)box(rubber,3.84*x,-2.2,-2.27+2.47*i,.34,.85,.6);
          }
        }

        bind('arm'+s);
        pad(p.suit,0,-5.34,0,7.22,13.9,8.45);
        const wide=guard?10.51:8.11;
        pad(carbon,0,-2,.08,wide,9.84,10.32);
        edge(p.armor,s*1.11,-1.14,.19,wide,guard?10:7.36,10.78,0,0,.08*s);
        edge(guard?steel:p.panel,s*1.47,.74,.2,wide*.97,3.79,10.33);
        edge(p.accent,s*1.34,.6,.15,wide+ .21,.99,10.94);
        light(team,s*1.64,2.74,0,3.8,.29,6.78);
        if(medic) {
          box(0xdb362a,s*5.2,-1.51,0,.6,4.7,1.48);
          box(0xdb362a,s*5.23,-1.51,0,.63,1.48,4.7);
        } else if(guard) {
          edge(p.armor,s*1.6,-5,.49,9.58,4.98,9.45);
          box(rubber,s*6.57,-4.6,.5,.19,.97,5.65);
        } else if(inspect) {
          const x=s*5.27;
          box(rubber,x,-2.61,0,.32,3.16,5.43);
          for(const y of [-2.32,-3.35])for(const z of sides)
            box(y===-2.32?white:p.accent,x*1.039,y,z*.94,.19,.56,2.25,.34*z);
        }
        if(inspect)for(const x of sides)for(const z of sides)
          pipe(trim,x*1.86+s*1.42,2.73,3.45*z,.59,.36,.59);
        bind('forearm'+s);
        pad(eng&&s===1?steel:p.suit,0,-5.2,0,6.41,12.4,6.49);
        edge(guard?p.armor:carbon,0,-7.8,0,6.98,5.68,7.21);
        edge(p.accent,0,-9,0,7.12,1.35,7.35);
        if(s===1){
          edge(rubber,0,-5.89,3.42,4.95,5.08,1.54);
          light(p.glass,0,-5.89,4.28,3.74,3.94,.23);
        }
      }
      // The scarf, helmet, faceplate, comms and each weapon have separate silhouettes.
      bind('torso');
      pad(carbon,0,19,.5,12.47,8.1,11.97);
      if(role==='assault') {
        pad(0xd94c1b,0,18.93,.7,16.47,5.14,14.75,-.08);
        pad(0xee6722,-.7,17.53,2.52,14.93,4.93,11.25,-.12,.18,.17);
        bind('tail');
        edge(0xd84b17,0,0,-6,4.92,1.39,13.95,-.26);
        edge(0xae3218,1,-2.9,-14.53,4.1,1.21,7.86,-.37,-.27);
      }
      bind('head');
      part('helmet',seam,0,5.91,.47,13.62,13.46,13.09);
      edge(rubber,0,5.29,4.86,11.8,7.61,5.3,-.11);
      edge(guard?steel:canvas,0,3.29,6.65,8.81,6.47,4.06,-.09);
      edge(black,0,3.18,8.46,5.41,3.13,.71);
      for(let j=-1;j<=1;j++)box(trim,j*1.28,3.2,8.91,.44,2.5,.22);
      for(const s of sides) {
        pad(steel,s*4.21,3.24,6.28,3.41,4.35,3.01,0,s*.26);
        pipe(black,s*7.03,6.11,.49,7.8,3.04,7.8,0,0,PI/2);
        pipe(p.armor,s*8.23,6.17,.55,6.78,1.81,6.78,0,0,PI/2);
        pipe(p.accent,s*9.1,6.21,.54,4.24,.56,4.24,0,0,PI/2);
        pipe(rubber,s*9.45,6.24,.53,2.5,.41,2.5,0,0,PI/2);
      }
      edge(black,0,8.17,6.69,14.65,5.14,4.08,.12);
      for(const s of sides) {
        const width=eng?5.76:6.7;
        const tilt=s*(guard?.18:-.055);
        edge(eng?steel:carbon,s*3.47,8.39,7.74,width+.9,4.7,2.39,.1,s*.18,tilt);
        light(p.glass,s*3.47,8.36,8.93,width,eng?2.98:2.2,.78,.1,s*.18,tilt);
        light(white,s*3.47,9.06,9.38,width*.91,.46,.15,.1,s*.18,tilt);
      }
      const height=guard?11.32:9.34;
      part('helmet',shell,0,12.08,-.3,16.8,height,17.31);
      edge(eng?shell:carbon,0,11.51,2.62,17.06,1.41,eng?17.98:14.29,-.06);
      for(const s of sides) {
        edge(guard?carbon:p.panel,s*6.71,12.83,-2.36,3.4,3.77,9.1,-.1,0,-.28*s);
        edge(rubber,s*6.86,12.98,-2.19,3.6,1.18,8.67,-.1,0,-.28*s);
        box(steel,s*2.72,15.82,3.48,1.14,1.19,5.33,.34);
      }
      if(inspect) {
        for(const s of sides) {
          // Visor edge seals and angled sunlight reflected in the glass.
          const tilt=s*(guard?.18:-.055);
          box(black,s*6.95,8.25,7.53,.76,3.36,1.27,.14,.22*s,tilt);
          light(0xfffce9,s*3.2,8.54,9.42,.43,1.6,.14,.1,.18*s,-.32);
          for(const y of [2.24,4.55])pipe(trim,s*3.11,y,8.58,.48,.36,.48,PI/2);
          for(let i=0;i<4;i++) {
            const a=i*PI*.5+.64;
            pipe(steel,s*9.14,6.21+2.46*cos(a),.53+2.46*sin(a),.57,.48,.57,0,0,PI/2);
          }
          for(let i=0;i<3;i++)box(seam,s*8.28,12.91,-4.2+2.07*i,.64,1.88,.76,-.15,0,-s*.28);
        }
        pipe(steel,-8.37,4.78,4.32,.65,7.9,.65,1.92);
        pipe(steel,-6.32,3.33,8.08,.62,5.18,.62,.4,.3,1.54);
        edge(black,-4.4,3.36,9.03,2.72,1.85,1.83);
        light(p.glass,-4.56,3.51,9.97,1.13,.41,.18);
      }
      if(medic) {
        box(0xe33731,0,16.98,-.4,2.58,.61,9.42);
        box(0xe33731,0,17.02,-.4,9.43,.61,2.58);
        edge(white,0,13.73,7.17,6.21,5.43,1.77,-.31);
        box(0xe33731,0,13.73,8.13,1.58,4.21,.52,-.31);
        box(0xe33731,0,13.73,8.13,4.2,1.56,.56,-.31);
      } else if(eng) {
        edge(shell,0,16.2,-.87,4.98,2.82,11.9,.04);
        edge(seam,0,13.38,7.62,7.7,4.19,2.17,.18);
        light(0xfff3aa,0,13.63,8.74,5.97,2.1,.67,.18);
      } else if(guard) {
        edge(carbon,0,16.83,-1.42,9.92,3.12,11.73);
        for(const s of sides){
          edge(steel,s*5,14.37,4.73,5.86,5.1,6.31,.31,.1*s,-.28*s);
          box(rubber,s*4.51,15.82,6.37,2.92,.91,4.28,.31,.1*s,-.28*s);
        }
        edge(black,0,13.41,8.21,4.81,3.54,1.23);
        light(p.glass,0,13.42,8.84,3.34,.88,.21);
      } else {
        edge(p.panel,0,15.68,-.86,5.24,2.87,12.16,.03);
        box(p.accent,0,17.09,-.41,2.36,.27,10.36);
        edge(rubber,0,13.28,7.15,6.8,4.88,2.04,.31);
        for(const s of sides) {
          pipe(steel,1.58*s,13.37,8.75,3.14,3.15,3.14,PI/2);
          pipe(black,1.58*s,13.37,10.37,2.72,.39,2.72,PI/2);
          light(p.glass,1.58*s,13.37,10.61,1.44,1.44,.32);
        }
      }
      if(armored){
        bind('torso');
        for(let j=0;j<3;j++)edge(0x6889a5,0,10+j*2.8,6.3,12,2.2,2.3)
      }
      const field=Game.WEAPONS[weapon];
      rifle(field?.model||role,weapon==='rail'?{...p,glass:0x50edff}:p,inspect,handed,weapon,mods);
    }

    const mutation={
      normal:{scale:.9,skin:0x879868,raw:0x963a2b,suit:0x4b5f54,eye:0xff4522},
      fast:{scale:.77,skin:0xce7440,raw:0x982f1c,suit:0x883f24,eye:0xffcd45},
      spitter:{scale:.95,skin:0x80a434,raw:0x486e38,suit:0x31463b,eye:0xcaff28},
      tank:{scale:1.22,skin:0xa39294,raw:0x882d45,suit:0x513955,eye:0xff334f},
      boss:{scale:1.83,skin:0x9f5847,raw:0x972927,suit:0x353442,eye:0xff5424}
    };
    // Distinct dorsal silhouettes matter more than facial detail under
    // the steep camera. Bind the carapace, vents and antennae to the gait.
    function regalia(lord,weak) {
      const glow=weak?0xb5ffde:[0,0xff5279,0xff9c34,0xb5fc3c,0xca7dff][lord];
      bind('torso');
      if(lord===1){
        // Six bent chitinous limbs fan out around a perfused central sac.
        for(const s of sides)for(let j=0;j<3;j++){
          const x=s*(14+j*2),y=23-6*j,z=-11+j*2;
          part('shard',0x684053,x,y,z,11,18,10,-.45,0,-s*(1+.32*j));
          part('claw',0xf3cdbf,x+s*10,y+3-j*4,z-6,6,22,5,-.4,PI,-s*(.42+j*.71));
          part('ember',glow,x+s*3,y+1,z-4,6,6,6);
        }
        part('sphere',0x8e254e,0,18,-17,22,21,17);
        for(let i=0;i<4;i++)light(glow,0,12+i*4,-25,13-i%2*4,1.5,3);
      }else if(lord===2){
        // Industrial plough, segmented shoulder shields and exhaust fins.
        edge(carbon,0,18,-12,32,24,11);
        for(const s of sides){
          edge(0xac5a24,s*17,20,1,17,17,23,.12,0,-s*.17);
          edge(steel,s*18,27,1,18,4,22,.12,0,-s*.17);
          for(let j=0;j<3;j++)box(0x28343a,s*18,29,7-6*j,13,.9,3,.12);
          pipe(0x3f4f57,s*10,25,-14,6,15,6,-.35);
          pipe(glow,s*10,33,-17,5.7,2,5.7,-.35);
          part('spike',0xe8d6b6,s*14,18,17,6,24,6,1.33);
        }
        for(let j=0;j<5;j++)light(glow,0,10+j*4,-18,18,2,4);
        bind('head');
        edge(0x3e4d54,0,8,9,22,12,4,-.09);
        light(glow,0,8,12,17,2,3);
      }else if(lord===3){
        // A crown of translucent green bladders surrounds the spore vent.
        for(const s of sides)for(let i=0;i<3;i++){
          const x=(16-i)*s,y=13+i*6,z=-10+i*5;
          part('sphere',0x3a6a39,x,y,z,15,16,14);
          part('ember',glow,x+3*s,y+2,z-2,12,13,11);
          part('sphere',0xd5fea2,x+5*s,y+6,z-5,4,5,3);
        }
        bind('head');
        for(let i=0;i<8;i++){
          const a=i*PI/4;
          part('shard',i%2?0x5d8829:0x94b636,12*cos(a),12,12*sin(a),8,18,6,
            sin(a)*.75,0,-cos(a)*.75);
        }
        part('ember',glow,0,19,1,12,15,13);
      }else if(lord===4){
        // Relay antennae and a broken satellite dish flare on crossfire.
        edge(0x222039,0,16,-12,30,21,9);
        for(const s of sides){
          edge(0x504264,s*12,26,-11,8,18,10,-.18,0,-s*.22);
          pipe(steel,s*15,40,-13,2.4,27,2.4,-.18,0,-s*.22);
          light(glow,s*18,53,-15,4,6,4);
          for(let i=0;i<3;i++)edge(0x8c8fa4,s*(15+i*3),22-i*4,2,13,6,17,-.18,0,-s*.3);
          for(let i=0;i<5;i++){
            const a=.21+i*.63;
            light(glow,s*22*sin(a),24+21*cos(a),-14,4,12,3,0,0,-s*a);
          }
        }
        bind('head');edge(0x312944,0,6,8,18,13,5);
        for(let i=-1;i<=1;i++)light(glow,i*5,7,11,2,8,2);
      }
    }
    function bloodPod(){
      bind('root');
      pipe(0x46263a,0,4,0,36,8,36);
      part('sphere',0x9d204c,0,17,0,27,30,27);
      part('ember',0xff416e,0,21,0,24,25,24);
      for(let i=0;i<6;i++){
        const a=i*PI/3;
        part('spike',0xebcda4,14*cos(a),13,14*sin(a),6,23,6,sin(a)*.3,0,-cos(a)*.3);
      }
    }
    function infected(type,version,rage,variant,lord,weak) {
      const boss=type==='boss', tank=type==='tank', big=tank||boss;
      const acid=type==='spitter', runner=type==='fast';
      const p=mutation[type], skin=lord?[0,0x9b586a,0x74634e,0x557d41,0x705788][lord]:p.skin;
      const raw=lord?[0,0x9b2643,0x655138,0x304526,0x322439][lord]:p.raw, boneWhite=boss?0xe3ba93:0xc6bda0;
      const garment=type==='normal'?[0x48716b,0x666651,0x405267,0x765645][version]:p.suit;
      const eyes={mender:0x62ffaa,jammer:0xe5acff,sapper:0xeaff54};
      const red=rage?0xffab2d:eyes[variant]||p.eye, width=boss?1.5:tank?1.37:runner?.88:1;
      bind('hips');
      part('joint',seam,0,.8,0,15.3*width,9.5,11);
      bind('torso');
      part('torso',garment,0,9.7,0,18*width,21,13*width);
      part('joint',skin,0,17,3,10.8*width,11,10,.29);
      part('shard',raw,-2,12,6.12*width,9,10,4,0,.15,.29);
      for(let j=0;j<3;j++)
        part('spike',j===1?skin:garment,(j-1)*5,2-j%2,5.2,4,5+j,4,PI,.04*j,.25);
      // A jagged, uneven spine makes the hunch readable even from directly above.
      for(let j=0;j<3;j++)
        part('shard',j===2?raw:skin,1-j*.6,10+j*3.4,-5.12*width,4.8,5,5.2);
      if(variant==='mender'){
        // Stolen medical cylinders and luminous stitches on the rib cage.
        edge(0x183836,0,14,-9,21,18,8);
        for(const s of sides){
          pipe(0x198a68,s*9,17,-9,8.4,21,8.4,-.18,0,-s*.27);
          light(0x65ff96,s*10,21,-10,6,14,8,-.18,0,-s*.27);
          pipe(steel,s*12,28,-11,7.5,4,7.5);
          part('claw',0xa5ffe3,s*12,17,1,6,16,6,.33,PI,-s*.77)
        }
        for(const s of sides){
          light(red,0,15,s===1?8:-14,13,4,3);
          light(red,0,15,s===1?8:-14,4,12,3)
        }
      }else if(variant==='jammer'){
        edge(0x2f1d50,0,14,-9,18,19,10);
        for(const s of sides){
          const x=s*10;
          pipe(black,x,26,-8,3,s===1?31:22,3,-.24,0,-s*.17);
          for(let j=0;j<3;j++)light(j===1?0xf473ff:0x9b5cff,x+s*j,24+4*j,-9-j,8,2.8,7);
          part('ember',red,x+s*3,s===1?41:36,-12,4.6,5,4.6);
          edge(0x7546a1,s*10,17,-1,11,11,13,0,.1,-s*.43)
        }
        light(red,0,15,8,7,8,3);
        light(red,0,14,-14,15,4,3)
      }else if(variant==='sapper'){
        // An asymmetrical pressure sac, corroded shoulder and drip nozzles.
        part('sphere',0x47551a,-5,18,-10,22,24,22);
        part('sphere',0x91ac2d,-5,19,-11,21,21,21);
        for(let j=0;j<4;j++){
          const a=j*1.59;
          part('ember',red,-6+6*sin(a),20+6*cos(a),-16,8,8,8);
          part('spike',0xb3a535,9+1.2*j,19-j*3,-3,6,17,7,-.47,.2,-1.1)
        }
        pipe(0x3d4516,-9,18,1,8,19,8,1.14);
        part('ember',red,-9,22,10,6,8,6)
      }else if(variant==='breaker'){
        // Fractured concrete and exposed rebar silhouette the siege variant.
        for(const s of sides){
          part('shard',0x4b4243,13*s,18,-4,18,16,18,-.28,.12*s,-.46*s);
          part('shard',0x988477,15*s,22,-4,13,14,14,.24,.28*s,-.38*s);
          part('ember',0xffad35,16*s,22,-7,5,6,14,-.3,0,-s*.4);
          for(let j=0;j<2;j++)pipe(0x493133,(13+4*j)*s,26,-5,1.9,16-j*5,1.9,-.29,0,-s*.45);
        }
      }else if(variant==='fuse'){
        // Swollen translucent nodules are readable from both sides.
        for(const s of sides){
          part('sphere',0x982b18,s*7.3,13,-3,17,19,19);
          part('ember',0xfb6718,s*8.1,15,-5.4,14,15,17);
          part('ember',0xffd462,s*10.4,17.7,-7.2,7,9,12);
          edge(0x632821,s*9,10,-5,14,2,15);
        }
      }else if(variant==='lunge'){
        for(const s of sides){
          part('claw',0xb41e34,s*7,16,-9,8,26,8,-.89,PI,-.4*s);
          part('ember',0xff283d,s*7,14,-8,8.2,5,11,-.89,0,-.4*s);
        }
      }else if(variant==='siren'){
        for(let j=-2;j<=2;j++){
          const x=j*5.3*width,y=big?26:21,d=big?21:16;
          part('claw',0x793da1,x,y,-7,7,d,7,-.7,PI,-j*.33);
          part('ember',0xeb7dff,x,y+2,-8,5,d*.87,5,-.7,PI,-j*.33);
        }
        part('ember',0xffa5fc,0,14,9*width,8.6,9,7);
      }
      if(acid) {
        for(const s of sides) {
          part('sphere',0x426823,6*s,15,-6,14,18,15);
          part('sphere',0xb1db25,6*s,16,-7,12.5,16,14);
          part('ember',0xd5ff39,5*s,18,-9,11.4,13.47,11.8);
          part('shard',raw,10*s,20,-6,3,4,4);
          part('shard',0xbdff21,11*s,12,-10,5,6,5);
        }
      }
      if(big) {
        part('torso',skin,0,13,-.9,22*width,17,17*width);
        for(const s of sides) {
          part('shard',raw,s*9,13,8.6,13,11,8,.14,-.2*s,.07);
          pad(garment,s*6.9,15,8.2,11,9.4,8,-.1,.14*s,-.26*s);
          for(let j=0;j<3;j++) {
            const x=s*(6+j*3);
            part('spike',j===2?boneWhite:raw,x,21-j*.31,-6.5,6,8+j*2,5.7,-.64-j*.17,0,-s*(.25+j*.23));
          }
        }
        edge(carbon,0,4.86,1,18*width,6,13*width);
        edge(steel,0,4,6.6*width,10,5,2);
        if(boss) {
          for(let j=0;j<4;j++) {
            const n=j%2?1:-1;
            part('claw',boneWhite,n*5,13.75-j*1.46,12.8,3.89,9.3,2.89,0,-.47*n,n*1.97);
          }
          part('sphere',raw,0,13.3,11.17,8,10,6);
          part('ember',red,0,14,13.23,6.24,8,4.97);
          for(let j=0;j<3;j++) {
            part('shard',0x5e3430,-6+j*6,17,-11,13,14,11);
            part('claw',j===1?red:boneWhite,-6+j*6,23,-15,6.8,j===1?21:16,6.8,-1.1,PI,0);
            part('ember',red,-5+j*5,20,-14.72,2,6,3);
          }
          if(rage)for(const s of sides) {
            for(let j=0;j<5;j++) {
              part('ember',j%2?0xff4b17:0xffc635,s*(5+j*1.74),18+j*.7,-j*2,4.62,9+j,4.86,-.55,.06*j,-s*.74);
              part('spike',0xff3915,s*(6+j*1.74),22+j*.8,-j*2,4.16,14+j,5.31,-.8,.05*j,-s*.67);
            }
          }
        }
      }
      bind('head');
      part('helmet',skin,0,4.58,1,13.94,13.8,13.16,.07);
      part('shard',raw,-3.9,8.58,.4,7.81,6.28,8.83);
      part('joint',skin,0,.7,2,10,10,10,.09);
      box(0x391a21,0,.8,6.7,7.46,3.54,2,-.09);
      box(boneWhite,-.6,1.79,7.85,4.12,1.08,.58);
      for(const s of sides) {
        part('shard',black,s*3.02,5.18,6.94,6.63,4.7,2.85,.17,.26*s,.24*s);
        light(red,s*3.05,5.47,7.68,3.76,1.54,1.38,.03,.25*s,.28*s);
        if(big)part('claw',boneWhite,s*4.82,.27,7,2.72,6.84,2.67,.12,PI,-.21*s);
      }
      if(boss) {
        part('helmet',0x4b3d43,0,9,-.77,17,10,15,-.15);
        for(const s of sides) {
          part('claw',boneWhite,7*s,12,-.5,5.44,16.97,4.36,.51,PI,-s*.62);
          part('ember',red,6.7*s,10.5,1.5,4.8,6.2,4.3);
          part('shard',0x713d36,4.2*s,11.24,4.36,7.64,7,8);
        }
        part('spike',boneWhite,0,9,6.74,4.31,8.13,5.12,.92);
        part('ember',red,0,8.2,8.39,3.1,4.4,2);
      } else if(acid) {
        part('ember',red,0,-.43,6.81,7.1,7.3,4.1);
        part('shard',0xd0f334,4,9,2.1,5,6,7);
      } else if(runner) {
        for(let j=0;j<3;j++)part('spike',0xb52915,-1,10,3-j*4,3,9+j,4,-.54);
      } else if(version===1) {
        part('helmet',seam,.3,9.18,-.3,13.01,6.89,14.15,.09,.3,-.14);
      }
      for(const s of sides) {
        bind('arm'+s);
        const huge=boss&&s===-1;
        const radius=huge?16:big?12:6.37;
        part('joint',skin,0,-6.44,0,radius,15.9,radius);
        part('shard',s===1?garment:raw,0,-1.93,0,radius+3,11.8,radius+3);
        if(big) {
          pad(huge?0x63372d:garment,0,-1.8,0,radius+5,14,radius+6);
          if(huge) {
            for(let j=0;j<6;j++) {
              const a=PI*j/3;
              part('shard',raw,6.5*sin(a),-.7,7*cos(a),9.5,13,9);
              part('spike',j%2?boneWhite:0xe4a368,10*sin(a),4,11*cos(a),5.74,13+j%3,6,.95,a);
              part('ember',red,8.75*sin(a),-.15,10.18*cos(a),4.22,6,4.1);
            }
          } else {
            edge(steel,0,.7,0,radius+6,4.12,radius+7);
            edge(carbon,0,-2,0,radius+5.6,1.98,radius+6.3);
          }
        }
        bind('forearm'+s);
        part('joint',s===1?skin:raw,0,-6,0,radius*.83,14.3,radius*.85);
        if(big) {
          edge(huge?raw:carbon,0,-6.15,0,radius+1.89,11.24,radius+2.29);
          edge(huge?boneWhite:steel,0,-3,0,radius+2,2.36,radius+2.41);
          edge(huge?0xdb8d5e:steel,0,-8.81,0,radius+2.4,2.36,radius+2.83);
        }
        part('shard',skin,0,-13,0,radius+1.44,8.77,radius);
        const fingers=big?4:2;
        for(let j=0;j<fingers;j++) {
          const x=(j/(fingers-1)-.5)*radius*.66;
          part(big?'claw':'spike',big?boneWhite:skin,x,-(huge?21.36:big?19:17),1,
            big?4.24:2.75,huge?15.31:big?10:6,big?4:2.9,PI-.1,PI,.08*(j-1));
        }
        bind('thigh'+s);
        part('joint',seam,0,-5.6,0,7.8*width,14.9,8.5*width);
        bind('shin'+s);
        part('joint',version%2&&s>0?skin:garment,0,-5.3,0,6.39*width,12.92,6.73*width);
        part('shard',big?steel:seam,0,-.72,2.55,6*width,7.1,5*width);
        bind('foot'+s);
        edge(rubber,0,.21,1.64,7.1*width,6.18,10.89*width);
      }
      if(lord)regalia(lord,weak);
    }

    // Soft outerwear, visible faces and empty hands distinguish evacuees
    // from the armoured operators, even at a distance or from behind.
    const clothing={
      nurse: {coat:0x35c2b7,hem:0x12626e,pants:0x224b62,hair:0x35211d,skin:0xffba8d,cap:0xf4efe4},
      driver:{coat:0xef6225,hem:0x79341b,pants:0x283751,hair:0x442812,skin:0xba7050,cap:0x225e94},
      scout: {coat:0xf4ba34,hem:0xb05c1b,pants:0x37425f,hair:0x642314,skin:0xe9a26f,cap:0x8e2245},
      porter:{coat:0x3b7fd2,hem:0x263456,pants:0x504438,hair:0x292426,skin:0xd78c5c,cap:0xfb9133}
    };
    function civilian(profile) {
      const {coat,hem,pants,hair,skin,cap}=clothing[profile];
      const nurse=profile==='nurse',driver=profile==='driver',scout=profile==='scout';
      bind('hips');
      pad(pants,0,-.6,0,15.3,8.6,10.9);
      bind('torso');
      part('torso',coat,0,9.6,0,18.3,20,12.5);
      edge(hem,0,1.6,0,16.2,3.4,11.6);
      box(hem,0,9.4,5.42,1.1,16,1.35);
      edge(coat,0,17,-2.6,15.8,5.5,12.8,.23);
      pipe(skin,0,19,.88,7.6,6,7.6);
      if(scout){
        pad(cap,0,18,0,16.8,5.3,14.7);
        bind('tail');
        pad(cap,0,-6.1,0,5,15,3);
        bind('torso');
      }
      // Retroreflective shoulder strips and a rescue pack.
      for(const d of sides){
        pad(hem,d*5.9,12.8,.5,3.1,13,12.8,-.08,0,-d*.11);
        light(0xfff0bf,d*5.9,14.7,6.96,2.3,3.1,.55);
        edge(hem,d*5,5,5.72,5.1,4.8,2.6,0,d*.12);
      }
      if(driver)light(0xffdc72,0,8.8,0,17.7,2.3,12.7);
      edge(hem,0,9.5,-8.22,15,16.2,7.3);
      edge(nurse?white:coat,0,9.7,-10,13.8,13.5,5.9);
      if(nurse){
        edge(0xcf3044,0,10,-13,8.5,2.5,.9);
        edge(0xcf3044,0,10,-13,2.5,8.6,.9);
      }else{
        edge(hem,0,7.6,-12.7,11.3,5,2.5);
        pipe(scout?0xd9542a:0x86afb4,0,16,-9.7,5.8,17.2,5.8,0,0,PI/2);
      }
      light(0xfeeba4,0,3.8,-13.1,8,1.38,.62);
      bind('head');
      pad(skin,0,5.8,.85,13.8,15,13.8);
      part('helmet',hair,0,9,-.52,15.1,11.8,15.8);
      part('helmet',cap,0,11.3,-.46,15.8,8.1,16);
      if(nurse){
        pad(hair,0,7,-7.7,9.6,9.1,8.9);
        edge(white,0,10,6.6,13,5.4,2.2,-.36);
        box(0xeb4451,0,15.46,0,5.6,.62,2.2);
        box(0xeb4451,0,15.5,0,2.2,.62,5.6);
        edge(0xe1f8ff,0,2.88,6.7,11,5.3,3.2,.17);
      }else if(driver){
        edge(cap,0,9.5,8.1,13.5,1.5,7.7,.14);
        edge(hair,0,1.38,5,10.4,4.8,4.1);
      }else{
        pipe(cap,0,10,-.46,16.1,3.5,16.1);
        part('sphere',white,0,16,-1.2,5,4,5);
      }
      for(const d of sides){
        bind('head');
        pad(skin,d*6.23,5.15,.45,2.5,4.1,3.2);
        edge(black,d*3.19,6.61,7,1.68,2.1,1.58);
        box(hair,d*3.29,8.1,6.96,3.4,.83,1.6,0,0,d*.13);
        bind('thigh'+d);
        pad(pants,0,-5.7,0,7.32,14,8.41);
        bind('shin'+d);
        pad(pants,0,-5.2,0,6.84,12.9,7.75);
        edge(hem,0,-9.6,0,6.84,2.6,7);
        bind('foot'+d);
        edge(rubber,0,0,1.82,6.85,5.7,11.2);
        edge(white,0,-1.96,1.82,6.91,1.33,11.42);
        bind('arm'+d);
        pad(coat,0,-4.65,0,7.4,14,8);
        edge(white,0,-5.22,0,7.53,2.3,8.1);
        bind('forearm'+d);
        pad(coat,0,-4.1,0,6.5,10.8,6.45);
        edge(hem,0,-8.58,0,6.16,2.12,6.51);
        pad(skin,0,-11.29,.33,5.21,5.8,5.4);
      }
    }
    function rig(p,preview=false,handed=1) {
      const version=Math.abs(Number(p.id)||0)%4;
      const mods=p.raid?.gun&&p.weapon&&!p.sidearm&&!p.mounted?
        p.raid.bag?.find(v=>v.id===p.raid.gun&&v.key===p.weapon)?.mods:null;
      const key=p.vessel?'vessel':p.profile?'civilian:'+p.profile:p.type?p.type+(p.variant||'')+(p.enraged?'!':'')+(p.type==='normal'?version:'')+(p.lord?'boss'+p.lord+Number(p.weak):''):
        (p.role||'assault')+(p.mounted?'mounted':p.sidearm?'pistol':p.weapon||'')+(p.plates?'vest':'')+(p.slot||0)+(preview?'preview'+handed:'')+(mods?.join('.')||'');
      if(!rigs.has(key)) {
        current=[];
        if(p.vessel)bloodPod();
        else if(p.profile)civilian(p.profile);
        else if(p.type)infected(p.type,version,p.enraged,p.variant,p.lord,p.weak);
        else operator(p.role||'assault',p.slot||0,preview,handed,p.mounted?'mounted':p.sidearm?'pistol':p.weapon,p.plates,mods);
        rigs.set(key,current);
      }
      return rigs.get(key);
    }

    function escort(p,o,t) {
      const down=o.down,run=o.walk*(1-down),step=o.step,swing=sin(step)*run;
      const tired=1-p.hp/p.maxHp;
      const wave=p.status==='waiting'?(1-down)*(.75+.25*sin(t*4)):0;
      const pain=clamp(1-(clock-o.hit)/260);
      const hip=25.4-2.1*abs(swing)-down*11.2-.73*tired;
      const size=p.profile==='porter'?1.01:p.profile==='scout'?.85:.92;
      pose('root',null,p.x,p.ground||0,p.y,0,o.yaw,0,size);
      legs(.82,hip,step,run,o.dx,o.dz);
      pose('torso','root',0,hip,0,.13+run*.21+tired*.19+down*.65+pain*.18,
        -.17*swing,.085*swing+down*.19);
      pose('head','torso',0,19.8,1.8,-.09-run*.18+down*.32+.054*sin(t*3.1),
        (1-run)*.48*sin(t*2.25),.09*cos(t*1.9));
      pose('tail','torso',-4,17,-9,.3+run*1.12+.22*sin(t*6),.49,-.42);
      for(const d of sides){
        const raised=d===1?wave:0;
        pose('arm'+d,'torso',d*9.2,16,0,.05+.8*swing*d-.65*raised-.5*down,
          0,d*(.19+1.86*raised+.3*down));
        pose('forearm'+d,'arm'+d,0,-10.6,0,-.43-run*.67-.36*swing*d-.58*tired+.7*down,
          -.21*d,d*(raised*.82-.28-.42*tired));
      }
    }

    function legs(width,hip,gait,amount,dx,dz) {
      pose('hips','root',0,hip,0,0,sin(gait)*amount*.12,0);
      for(const s of sides) {
        const lift=max(0,cos(gait)*s)*amount;
        const step=s*sin(gait)*amount;
        const x=s*4.54*width, tx=s*6.23*width+dx*step*7;
        const y=3.04+lift*4.12, z=s*2.39+dz*step*9.52;
        const d=Math.hypot(hip-y,z);
        const bend=Math.sqrt(max(.48,11.76**2-.25*d*d));
        const kx=(x+tx)*.5+s*1.24;
        const ky=(y+hip)*.5+bend*z/d;
        const kz=z*.5+bend*(hip-y)/d;
        segment('thigh'+s,'root',x,hip,0,kx,ky,kz,12);
        segment('shin'+s,'root',kx,ky,kz,tx,y,z,11);
        pose('foot'+s,'root',tx,y,z,lift*.34,s*.18,0);
      }
    }

    function survivor(p,o,t,preview,handed) {
      const down=o.down, dash=!!p.dashing;
      const breath=sin(t*2.26+(p.slot||0))*.39, step=o.step, run=o.walk*(1-down);
      const recoil=clamp(1-(clock-o.shot)/137)**2 * (p.mounted?.42:p.role==='guard'?1.45:1);
      const loading=!p.mounted&&p.reload?sin(PI*clamp(p.reload/(p.reloadMax||1.2))):0;
      const heroScale=p.role==='guard'?1.06:1;
      const hip=26.1+.45*breath-run*(1.5+abs(sin(step))*1.27)-(dash?4:0)-down*8;
      const twist=sin(step)*run;
      const slip=down*21;
      pose('root',null,p.x+sin(o.yaw)*slip,(p.ground||0)+down*6.75,p.y+cos(o.yaw)*slip,down*-1.33,o.yaw,down*-.14,heroScale);
      legs(1,hip,step,run,o.dx,o.dz);
      pose('torso','root',0,hip,0,.064+run*.087+(dash?.47:0)-.031*recoil+.23*down,
        -.108*handed+.075*twist+sin(t*1.6)*.025,.025*twist+.06*loading);
      pose('head','torso',0,19.12,1.3,-.03+loading*.25+breath*.036,.105*handed+sin(t*1.73)*.074,.018*cos(t*1.9),.933);
      pose('tail','torso',-5.11,19.52,-5.34,-.19+.13*sin(5*t)-.3*(1-run),.46+.15*sin(4*t),.12);
      // The trigger hand and support hand stay attached to the receiver through recoil and reloads.
      const lower=preview?1:down;
      const gx=(-3.42-1.04*loading)*handed, gy=hip+15.74+breath+.19*twist-2.4*lower+recoil*.45;
      const gz=10.86-2.56*recoil+2.1*lower;
      const gun=pose('gun','root',gx,gy,gz,.04+.44*lower-recoil*.127-.87*loading+(dash?.58:0),
        (lower*.87+.28*loading)*handed,(-.17*loading-.11*lower)*handed);
      if(p.mounted){
        // Spool down the rotary barrels after releasing the trigger.
        o.spin=(o.spin||0)+Math.min(.8,(clock-(o.lastSpin||clock))*.018)*clamp(1-(clock-o.shot)/410);
        o.lastSpin=clock;
        pose('rotor','gun',0,.64,17,0,0,o.spin);
      }
      invRoot.copy(bones.root).invert();
      for(const s of sides) {
        const front=s*handed>0;
        v.set(s*(p.role==='guard'?11.19:9.74),15.4,1).applyMatrix4(bones.torso);
        const ax=v.x,ay=v.y,az=v.z;
        v.set(handed*(front?.95:-.5),-2.51,front?(p.sidearm?2:(p.weapon||p.role)==='medic'?7.7:10.7):0).applyMatrix4(gun);
        const bx=v.x,by=v.y,bz=v.z;
        v.set(s*(front?10.86:13.31),hip+7.2-2.16*loading,
          front?9.77:3.3).applyMatrix4(bones.root);
        const ex=v.x,ey=v.y,ez=v.z;
        segmentWorld('arm'+s,ax,ay,az,ex,ey,ez,10.3);
        segmentWorld('forearm'+s,ex,ey,ez,bx,by,bz,11.2);
      }
    }
    const invRoot=new T.Matrix4();
    function segmentWorld(id,ax,ay,az,bx,by,bz,unit) {
      v.set(ax,ay,az).applyMatrix4(invRoot);
      const x=v.x,y=v.y,z=v.z;
      v.set(bx,by,bz).applyMatrix4(invRoot);
      segment(id,'root',x,y,z,v.x,v.y,v.z,unit);
    }

    function creature(z,o,t,dying) {
      if(z.vessel){
        pose('root',null,z.x,(z.ground||0)+1,z.y,0,0,0,(1+.05*sin(6*t))*clamp(1-dying));
        return;
      }
      const {type}=z,boss=type==='boss',tank=type==='tank',big=boss||tank;
      const runner=type==='fast',acid=type==='spitter';
      const step=o.step, swing=sin(step),run=o.walk;
      const attack=z.leaping?1:clamp(1-(clock-o.attack)/350);
      const base=mutation[type].scale*(1+.027*(z.id%4-1.5));
      const phase=t*3+z.id;
      const fall=clamp(dying*1.6);
      pose('root',null,z.x,(z.ground||0)+base*(fall*5.62-24*clamp((dying-.62)*2.64)),z.y,
        -1.37*fall,o.yaw,-.42*fall,base);
      const hip=(runner?21.46:big?24.83:23.2)-abs(swing)*run*1.44+sin(phase)*.45;
      legs(boss?1.48:tank?1.34:1,hip,step,run,0,1);
      const lift=z.wind&&z.variant==='breaker'?clamp((1.9-z.wind)*1.6):0;
      const channel=z.wind&&(z.variant==='mender'||z.variant==='jammer');
      const lean=(z.lord===2?.42:z.lord===4?.04:big?.19:runner?.81:acid?.38:.39)+(z.pinned?.38:z.wind?(z.variant==='siren'||channel?-.56:.3):0)-lift*.74;
      pose('torso','root',0,hip,0,lean+.11*cos(phase)+attack*.31,.14*swing,.083*swing);
      pose('head','torso',0,big?17:18,big?11:6.18,-lean-.21+cos(phase)*.09,
        sin(phase)*.13,cos(.61*phase)*.15,boss?1.18:1);
      for(const s of sides) {
        const wind=swing*s;
        const posed=channel?-2.8:z.wind&&z.variant==='siren'?-2.4:big?-.29-lift*2.47:runner?-.75:-1.05;
        const shoulder=boss?17:tank?14.18:8.33;
        pose('arm'+s,'torso',shoulder*s,15.58,0,
          posed+wind*(runner?.94:big?.46:.29)-attack*.72-lean*.48,.12*s,.21*s);
        pose('forearm'+s,'arm'+s,0,-12.88,0,
          -.44-.29*cos(step)*s-.13*attack,-s*.18,-s*.15);
      }
    }

    function state(p,key) {
      let o=history.get(key);
      if(!o) {
        o={x:p.x,y:p.y,yaw:PI/2-(p.a||0),walk:0,dx:0,dz:1,step:(p.slot??(Number(p.id)||0))*2.41,
          shot:-1e4,attack:-1e4,hit:-1e4,down:p.hp===0?1:0,initialSide:cos(p.a||0)<0?-1:1};
        history.set(key,o);
      }
      o.seen=clock;o.p=p;
      return o;
    }
    function animate(p,dt,preview) {
      if(p.connected===false)return;
      const key=p.profile?'c'+p.id:p.type?p.id:'p'+p.id;
      // Keep the weapon in profile on first view. Dragging should never swap hands.
      const o=state(p,key),handed=preview?o.initialSide:1;
      const geometry=rig(p,preview,handed);
      const dx=p.x-o.x,dz=p.y-o.y,d=Math.hypot(dx,dz);
      const damp=1-Math.exp(-dt*19);
      const heading=PI/2-(p.a||0);
      const diff=heading-o.yaw;
      o.yaw+=Math.atan2(sin(diff),cos(diff))*(p.type?damp:1-Math.exp(-dt*40));
      if(!p.type&&clock-o.shot<70)o.yaw=heading;
      const moving=d>.025||p.moving;
      o.walk+=((moving?1:0)-o.walk)*damp;
      if(d>.025) {
        o.dx=(dx*cos(o.yaw)-dz*sin(o.yaw))/d;
        o.dz=(dx*sin(o.yaw)+dz*cos(o.yaw))/d;
      }
      const stride=p.type?mutation[p.type].scale:1;
      o.step+=min(1,d/(stride*7.5))+(moving&&!d?dt*13:0);
      o.x=p.x;o.y=p.y;
      const t=clock*.001;
      if(p.type)creature(p,o,t,0);
      else {
        o.down+=((p.hp===0?1:0)-o.down)*min(1,dt*12);
        if(p.profile){
          if(p.hitAt>0&&p.hitAt!==o.hitAt){o.hit=clock;o.hitAt=p.hitAt}
          escort(p,o,t);
        }else survivor(p,o,t,preview,handed);
      }
      // Keep silhouette colours readable under a four-person volley.
      submit(geometry,clamp(1-(clock-o.hit)/96)*(p.type==='boss'?.23:.43),0);
    }
    function event(e) {
      if(e.type==='kill') {
        const o=history.get(e.target);
        if(o) {
          corpses.push({...o,born:clock});
          if(corpses.length>10)corpses.shift();
          history.delete(e.target);
        }
      } else if(e.type==='hit') {
        const o=history.get(e.target);if(o)o.hit=clock;
      } else if(e.type==='shot'&&e.weapon!=='turret') {
        const o=history.get('p'+e.by);if(o)o.shot=clock;
      } else if(e.type==='hurt') {
        const o=history.get(e.by);if(o)o.attack=clock;
      }
    }
    function upload(attribute,count) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0,count*attribute.itemSize);
      attribute.needsUpdate=true;
    }
    function update(s,id,t,dt) {
      clock=t;
      dt=clamp(dt||.016,.001,.1);
      for(const b of batches.values())b.count=0;
      flashColor.setRGB(2.4,1.23,.65);
      for(const p of s.players)animate(p,dt,s.preview);
      for(const p of s.rivals||[])animate({...p,slot:4},dt,false);
      for(const p of s.station?.civilians||[])if(p.status!=='safe'&&p.status!=='lost')animate(p,dt,false);
      for(const z of s.zombies||[])animate(z,dt,false);
      for(let i=corpses.length-1;i>=0;i--) {
        const o=corpses[i],age=(clock-o.born)/(o.p.type==='boss'?1500:620);
        if(age>=1||age<0){corpses.splice(i,1);continue}
        const parts=rig(o.p);
        creature(o.p,o,t*.001,age);
        submit(parts,clamp(1-age*9),age);
      }
      for(const [key,o] of history)if(clock-o.seen>230)history.delete(key);
      for(const b of batches.values()) {
        const mesh=b.mesh;
        mesh.count=b.count;mesh.visible=!!b.count;
        if(!b.count)continue;
        if(mesh.material!==lit)mesh.material=s.preview?closeUp:solid;
        upload(mesh.instanceMatrix,b.count);
        upload(mesh.instanceColor,b.count);
      }
    }
    function reset() {
      history.clear();corpses.length=0;
      for(const b of batches.values())if(b.mesh)b.mesh.count=0;
    }
    function dispose() {
      reset();
      for(const b of batches.values())if(b.mesh) {scene.remove(b.mesh);b.mesh.dispose()}
      batches.clear();rigs.clear();
      for(const g of Object.values(meshTypes))g.dispose();
      solid.dispose();lit.dispose();closeUp.dispose();paint.dispose();
    }
    return {update,event,reset,dispose};
  };
})();
