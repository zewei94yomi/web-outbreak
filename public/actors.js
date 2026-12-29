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
    const solid = new T.MeshStandardMaterial({vertexColors:true, roughness:.77, metalness:.075, flatShading:false});
    const lit = new T.MeshBasicMaterial({toneMapped:false, fog:false});
    // Veins belong to the moving wound, not to screen space. One shared
    // material covers the eyes, ruptured sacs and exposed boss organs.
    const organ=new T.ShaderMaterial({
      toneMapped:false,uniforms:{pulse:{value:0}},
      vertexShader:`
        varying vec3 localPoint,ink;
        void main(){
          ink=instanceColor;
          localPoint=position;
          gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        varying vec3 localPoint,ink;
        uniform float pulse;
        void main(){
          vec3 n=normalize(localPoint);
          float k=dot(n,vec3(-.48,.69,.53));
          vec3 p=n*5.+sin(n.zxy*3.4+pulse)*.91;
          float web=abs(sin(p.x+p.z)+sin(p.y*1.68)+.56*sin(2.47*p.z));
          float rim=1.-smoothstep(.02,.32,web);
          float lens=pow(max(k,0.),25.);
          float shade=.63+.37*k+.19*sin(pulse*2.+n.y*2.);
          vec3 rgb=ink*max(.14,shade)*(1.26-.82*rim)+vec3(.9,.79,.55)*lens;
          gl_FragColor=vec4(rgb,1.);
          #include <colorspace_fragment>
        }`
    });
    const v = new T.Vector3(), q = new T.Quaternion(), euler = new T.Euler(), scale = new T.Vector3();
    const result = new T.Matrix4();
    const bones = {}, sides = [-1,1];
    const history = new Map(), corpses = [];
    const skins=globalThis.createDockSkins?.(scene);
    let clock = 0, motion=true, current, bone;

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
    // Cross-sectional anatomy, in bone space. The profile keeps offset centres
    // for the brow, calves and metatarsals. Vertices shared around a section
    // carry continuous normals. Only the seams, plates and soles break them.
    function form(rows, sides=10, roundness=1, weave=0) {
      const points=[],shade=[],tri=[],curve=n=>Math.sign(n)*Math.pow(abs(n),roundness);
      for(let k=0;k<rows.length;k++){
        const [y,w,d,z=0,x=0]=rows[k];
        for(let i=0;i<sides;i++){
          const a=i*2*PI/sides;
          const tone=weave*sin(a*3+y*17)*sin(a-y*9);
          points.push(x+w*.5*curve(sin(a))*(1+tone),y,z+d*.5*curve(cos(a))*(1+tone));
          const baked=.89+.18*y+tone*.94;
          shade.push(baked,baked,baked);
          if(k){
            const l=(k-1)*sides+i,r=(k-1)*sides+(i+1)%sides;
            tri.push(l,r,r+sides,l,r+sides,l+sides);
          }
        }
      }
      const top=(rows.length-1)*sides;
      for(let i=1;i<sides-1;i++)tri.push(0,i+1,i,top,top+i,top+i+1);
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(points,3));
      g.setAttribute('color',new T.Float32BufferAttribute(shade,3));
      g.setIndex(tri);
      g.computeVertexNormals();
      g.userData.continuous=true;g.userData.sides=sides;
      return g;
    }
    const roundBody=[[-.5,.08,.1],[-.43,.53,.59],[-.25,.86,.89],[0,1,1],[.29,.85,.82],[.44,.52,.49],[.5,.09,.1]];
    const organic={
      flesh:form(roundBody,9,1,.043),
      skull:form([[-.5,.43,.38,.13],[-.33,.65,.61,.126],[-.16,.89,.8,.066],[-.04,.97,.9,.021],[.11,1,1],[.29,.95,.93,-.027],[.42,.72,.71,-.052],[.5,.28,.29,-.06]],12,.93,.018),
      jaw:form([[-.5,.47,.43,.22],[-.3,.68,.78,.106],[.03,.93,.94,.01],[.32,1,.96],[.5,.86,.69,-.07]],10,.78,.011),
      bicep:form([[-.5,.55,.52],[-.41,.71,.64,-.045],[-.2,.81,.88,-.03],[.01,.92,.92,.04],[.22,1,.99,.014],[.39,.87,.84],[.5,.38,.4]],10,.93,.046),
      forearm:form([[-.5,.51,.44,.034],[-.31,.62,.53,.047],[-.08,.79,.72,.06],[.22,1,.99],[.39,.92,.92,-.036],[.5,.54,.61,-.06]],9,.98,.03),
      thigh:form([[-.5,.56,.51,.045],[-.35,.76,.69,.053],[-.14,.87,.85,.041],[.1,.94,.97],[.29,1,.98,-.049],[.44,.9,.91,-.083],[.5,.51,.48,-.079]],10,.94,.032),
      shin:form([[-.5,.5,.59],[-.33,.54,.62,-.024],[-.09,.74,.76,-.075],[.125,.94,1,-.076],[.23,1,.97,-.02],[.39,.87,.82,.061],[.5,.52,.54,.079]],9,.98,.042),
      boot:form([[-.5,.84,.92,.012],[-.34,1,1],[-.11,.98,.96,.02],[.11,.92,.78,-.068],[.24,.83,.63,-.161],[.5,.72,.55,-.198]],12,.7),
      ribcage:form([[-.5,.6,.62,.008],[-.32,.66,.68],[-.21,.72,.81,-.032],[.06,.94,.99],[.25,1,1,.03],[.37,.99,.86,-.012],[.44,.79,.66,-.05],[.5,.42,.5,-.049]],12,.86,.027),
      pelvis:form([[-.5,.48,.81,.014],[-.24,.92,.97,-.035],[-.05,1,1,-.031],[.33,.92,.91],[.5,.78,.7]],10,.85),
      tendon:form([[-.5,.25,.33],[-.1,.74,.83,.09],[.18,1,1,.044],[.5,.22,.24]],7),
      // Cloth folds, elastic hems and ceramic bevels have their own shapes.
      fabric:form([[-.5,.51,.53],[-.42,.83,.83],[.01,1,1],[.29,.94,.92],[.435,.74,.79],[.5,.54,.56]],12,.58,.044),
      shell:form([[-.5,.67,.68],[-.41,.94,.93],[-.21,1,1],[.15,.98,.96],[.38,.79,.74],[.47,.57,.53],[.5,.25,.23]],14,.74),
      casque:form([[-.5,.85,.84,.025],[-.37,.98,.99],[.02,1,.98,-.02],[.23,.88,.86,-.035],[.39,.72,.65,-.048],[.47,.46,.41,-.05],[.5,.16,.16,-.052]],18,.9),
      lens:form([[-.5,.6,.58],[-.33,.95,.95],[-.08,1,1],[.27,.95,.9,-.045],[.47,.79,.72,-.07],[.5,.52,.53,-.064]],16,.73),
      wrap:form([[-.5,.71,.74],[-.33,1,.95],[-.17,.94,.85],[.02,1,1],[.21,.94,.94],[.38,1,.96],[.5,.7,.68]],12,.86,.036)
    };
    const meshTypes = {
      ...organic,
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
      ember: new T.IcosahedronGeometry(.54,1)
    };
    // Box-project the metal finish into the small library of shared shapes.
    // The camera can approach a single character closely in the loadout view.
    for(const [name,source] of Object.entries(meshTypes)) {
      const geometry=meshTypes[name]=source.index&&!source.userData.continuous?source.toNonIndexed():source;
      if(!source.userData.continuous)geometry.computeVertexNormals();
      const a=geometry.attributes.position,n=geometry.attributes.normal,t=[],uv=[];
      for(let i=0;i<a.count;i++) {
        const shade=.88+a.getY(i)*.23;
        t.push(shade,shade,shade);
        const x=abs(n.getX(i)),y=abs(n.getY(i)),z=abs(n.getZ(i));
        const u=x>y&&x>z?a.getZ(i):a.getX(i);
        const v=y>x&&y>z?a.getZ(i):a.getY(i);
        // Wrap twice around the curved limbs so the textile scale matches
        // the torso. Place the seam on the rear arc, away from the face.
        const sides=source.userData.sides;
        if(sides)uv.push(((Math.floor(sides/2)+i)%sides)*2/sides,.5+a.getY(i));
        else uv.push(.5+u,.5+v);
      }
      geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      if(!geometry.attributes.color)geometry.setAttribute('color',new T.Float32BufferAttribute(t,3));
    }
    // Small, repeatable material swatches. Weave and enamel scratches follow
    // the surface through animation. Never sample the gameplay random stream.
    function swatch(kind) {
      let seed=48287;
      const random=()=> (seed=seed*16807%2147483647)/2147483647;
      const n=128,pixels=new Uint8ClampedArray(n*n*4);
      const value=Float32Array.from({length:n*n},random);
      function noise(x,y,period){
        const i=Math.floor(x/period),j=Math.floor(y/period),mask=n/period-1;
        const a=x/period-i,b=y/period-j;
        const row=k=>value[(k&mask)*n+i]*(1-a)+value[(k&mask)*n+((i+1)&mask)]*a;
        return row(j)*(1-b)+row(j+1)*b;
      }
      for(let y=0;y<n;y++)for(let x=0;x<n;x++){
        const i=4*(y*n+x),grain=random();
        const stain=.54*noise(x,y,16)+.29*noise(x,y,8)+.17*noise(x,y,4);
        const thread=((x+y)%4<2?1:-1)*14+((x&1)?6:-6);
        const weather=clamp((stain-.47)*3.62+grain*.56-.27);
        let base=251-weather*85-grain*27;
        if(kind==='cloth')base+=thread;
        if(kind==='skin')base+=17*sin(stain*42)*weather;
        pixels[i]=base;
        pixels[i+1]=base*(1-(kind==='skin'?.52:.09)*weather);
        pixels[i+2]=base*(1-(kind==='skin'?.49:.14)*weather);
        pixels[i+3]=255;
      }
      if(kind==='plate')for(let j=0;j<176;j++){
        const x=random()*128,y=random()*128,dx=random()-.5,dy=random()-.5,len=random()*26;
        for(let k=0;k<len;k++){
          if(random()<.28)continue;
          const i=4*(((x+dx*k)&127)+128*((y+dy*k)&127));
          for(let c=0;c<3;c++){
            pixels[i+c]=85+random()*81;
            if(i+512<pixels.length)pixels[i+512+c]=255;
          }
        }
      }
      const tex=new T.DataTexture(new Uint8Array(pixels.buffer),n,n);
      tex.wrapS=tex.wrapT=T.RepeatWrapping;
      tex.generateMipmaps=true;
      tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
      tex.needsUpdate=true;
      return tex;
    }
    const paint=swatch('plate'),weave=swatch('cloth'),tissue=swatch('skin');
    solid.map=weave;
    solid.color.setRGB(1.12,1.12,1.12);
    const glass=new T.MeshStandardMaterial({vertexColors:true,roughness:.16,metalness:.36});
    const plate=solid.clone();
    plate.roughness=.66;plate.metalness=.31;
    plate.map=plate.roughnessMap=paint;
    const skin=solid.clone();
    skin.map=skin.roughnessMap=tissue;
    skin.color.setRGB(1.11,1.2,1.21);
    skin.roughness=.82;
    const closeUp=solid.clone();
    closeUp.bumpMap=weave;closeUp.bumpScale=.17;
    closeUp.roughness=.88;
    const metal=new Set(['edge','shell','casque','cylinder','zArmor','block']);
    const soft=new Set(['skull','jaw','flesh','tendon','zSickle','zPetal','claw']);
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
      const m=matrix(bones[id]??=new T.Matrix4(),x,y,z,ax,0,az,1,length/unit,1);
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
      bind('mag');
      edge(black,0,-2.8,5.7,3.1,guard?4.7:6.1,4.25,-.17);
      edge(steel,0,-4.1,5.95,3.3,1.1,4.29,-.17);
      bind('gun');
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
    }
    function gloves(handed){
      for(const s of sides){
        bind('hand'+s);
        const front=s*handed>0;
        part('flesh',rubber,0,0,0,front?5.7:4.76,4.94,5.32);
        part('shell',carbon,s*1.52,.4,-.08,2.56,3.82,4.78,-.13);
        for(let j=0;j<4;j++){
          const width=1.28-.07*j;
          part('flesh',seam,s*1.37,-1.15+j*.32,j*1.03-1.41,width*1.9,2.93,width,-.18,0,s*.45);
          part('flesh',steel,s*2.44,-.45+j*.29,j*1.03-1.38,1.1,1.48,width*.91,-.18);
        }
        part('flesh',carbon,-s*1.74,1.1,1.14,2.02,2.53,3.89,.46,-.29*s);
      }
    }
    // Uniforms share the same armature and hand sockets. The cloth, harness,
    // helmet and equipment carry different curves, roughness and edge wear.
    function operator(role,slot,inspect,handed,weapon,armored,mods) {
      const p=uniforms[role],medic=role==='medic',guard=role==='guard',eng=role==='engineer',scout=role==='assault';
      const team=slot===4?0xff412d:signal[slot],shell=eng?0xc5893e:p.armor;
      const strap=guard?0x252f38:scout?0x544e36:0x303e48;
      const vest=guard?0x394d5c:eng?0x385572:medic?0xbfd0ca:0x515e43;
      const wrap=(...a)=>part('wrap',...a),clothes=(...a)=>part('fabric',...a),plate=(...a)=>part('shell',...a);
      const strapEnd=inspect?3:1;
      bind('hips');
      part('pelvis',p.suit,0,.1,0,14.6,9.6,10.4);
      clothes(rubber,0,2.6,0,16.1,3.6,11.7);
      edge(steel,0,2.4,5.98,3.93,2.47,.81);
      box(black,0,2.5,6.48,2.51,1.12,.26);
      for(const s of sides){
        bind('hips');
        clothes(strap,7.4*s,1.97,-.39,3.41,5.8,5.61,0,s*.22);
        clothes(p.panel,7.9*s,3,-.48,3.1,2.61,5.67,0,s*.22);
        bind('thigh'+s);
        part('thigh',p.suit,0,-5.68,0,7.48,14.5,8.3);
        clothes(seam,0,-5.6,0,7.79,1.94,8.48,-.06,0,.07*s);
        clothes(s<0?rubber:strap,3.72*s,-5.82,.24,2.65,7.33,5.75,0,0,-s*.14);
        if(s<0)edge(steel,-4.21,-2.73,.1,1.88,3.28,3.32,.18);
        else clothes(p.panel,4.24,-4.2,.24,2.18,2.53,5.62);
        if(inspect)for(let j=0;j<3;j++)clothes(p.suit,0,-9.23+j*.98,.13,6.37,1.63,6.91,-.08,0,.15*s*sin(j*3));
        bind('shin'+s);
        part('shin',p.suit,0,-5.59,0,6.39,13.54,7.19);
        clothes(rubber,0,-1,.58,6.73,7.03,6.6);
        plate(guard?shell:carbon,0,-.91,2.82,6.48,6.59,3.43,.18);
        plate(guard?steel:vest,0,-.55,3.68,5.34,4.85,2.27,.29);
        edge(p.accent,0,.33,4.91,2.63,.43,.21,.29);
        if(guard)plate(shell,0,-5.1,2.55,5.1,6.87,1.93,.16);
        wrap(rubber,0,-8.07,-.2,6,3.63,6.4);
        bind('foot'+s);
        part('boot',rubber,0,.4,1.47,6.61,6.42,11.52);
        part('boot',black,0,-1.93,1.58,6.8,2.33,11.66);
        plate(carbon,0,-.41,4.47,6.22,3.21,5.69);
        wrap(carbon,0,2.74,-.56,6.36,4.1,6.67);
        if(inspect)for(let j=0;j<4;j++){
          box(rubber,0,-3.11,-2.25+j*2.6,5.76,.4,1.31);
          pipe(steel,0,.88+j*.6,3.7-j*.49,.41,3.36,.41,0,0,PI/2);
        }
      }
      bind('torso');
      part('ribcage',p.suit,0,10.26,0,18.8,21.9,11.3);
      wrap(p.suit,0,4.9,.27,14.92,7.1,11.12);
      clothes(black,0,10.33,.42,18.19,16.05,12.45);
      part('ribcage',vest,0,11.22,3.25,16.83,14.66,7.02);
      // SAPI carrier, stitched webbing, elastic tabs and magazine pockets.
      plate(guard?steel:vest,0,12.94,5.61,guard?14.9:12.61,9.11,3.41,-.12);
      for(const s of sides){
        clothes(strap,5.98*s,15.66,4.52,3.2,9.8,4.55,-.26,-.11*s,.22*s);
        clothes(strap,s*6.39,18.74,.06,3.69,3.77,11.27,.15,.09*s,.16*s);
        edge(carbon,s*5.4,14.5,6.87,3.24,2.29,1.42,-.05,0,s*.14);
        box(trim,s*5.4,14.5,7.66,1.89,.97,.24,-.08);
        clothes(strap,s*8.05,7.18,.16,2.87,5.52,7.4,.01,0,s*.03);
      }
      for(let j=-1;j<=1;j++){
        const x=j*4,z=7.43-.52*abs(j);
        clothes(strap,x,8.2,z,3.97,6.35,3.65,-.11,j*.16);
        clothes(p.panel,x,9.54,z+.54,3.9,2.31,3.18,-.18,j*.16);
        edge(carbon,x,8.12,z+1.67,.95,2.56,.48,-.11);
        box(trim,x,7.34,z+1.98,1.28,.77,.26);
      }
      for(let j=0;j<strapEnd;j++)clothes(strap,0,12.18+j*.75,7.43,6.89,.46,.27);
      edge(black,0,15.18,7.02,6.93,2.44,.98);
      light(team,0,15.18,7.6,4.62,.72,.17);
      if(armored)for(let j=0;j<3;j++)plate(0x647e91,0,10.9+j*1.73,7.34,10.57-j*.8,2.76,1.12,.21);
      // Separate harness joint gives the pack and antenna secondary motion.
      bind('pack');
      const sack=medic?0xaccaaf:guard?0x415364:eng?0x324657:0x5f5a3e;
      clothes(rubber,0,.36,.84,14.18,16.29,6.42);
      clothes(sack,0,0,-1.38,13.7,14.52,6.62);
      clothes(vest,0,4.32,-2,14.09,5.66,6.34);
      clothes(strap,0,-2.86,-3.93,10.05,6.12,3.2);
      for(const s of sides){
        clothes(carbon,4.4*s,.64,-4.47,1.19,12.15,1.31);
        edge(steel,4.4*s,1.83,-5.15,1.39,1.47,.37);
        light(team,4.4*s,4.42,-5.18,.75,2.48,.14);
        if(eng||medic||s>0){
          pipe(carbon,7.24*s,-.97,-1.59,3.61,10.68,3.61);
          pipe(medic?p.accent:eng?0xd29742:0x747657,7.24*s,-.46,-1.59,3.69,8.67,3.69);
          plate(steel,7.24*s,4.06,-1.59,3.72,2.46,3.71);
          pipe(black,7.24*s,5.52,-1.53,1.6,1.75,1.6);
        }
      }
      if(!guard){
        pipe(carbon,5.21,10.81,-1.49,.43,14,.43,-.16,0,-.05);
        pipe(steel,5.01,6.9,-.91,1.03,5.28,1.03,-.16);
        pipe(team,5.53,17.64,-2.64,.58,1.1,.58);
      }
      if(medic){
        box(0xf33932,0,-2.62,-5.57,1.68,5.32,.46);
        box(0xf33932,0,-2.62,-5.6,5.63,1.64,.43);
      }else if(eng){
        edge(black,0,-1.75,-5.32,6.74,4.14,.61);
        for(let i=0;i<3;i++)light(p.glass,0,-.75-i*.96,-5.69,4.64-i*.84,.47,.12);
      }else if(scout){
        // Rolled field blanket, tied off at both ends.
        pipe(0x655d42,0,5.57,-2.03,4.73,15.14,4.73,0,0,PI/2);
        for(const s of sides)pipe(strap,4.22*s,5.57,-2.03,4.95,1.46,4.95,0,0,PI/2);
      }else{
        for(let i=0;i<4;i++)plate(steel,0,5-i*2.61,-4.64,11.12,3.41,2.23,.15);
      }
      for(const s of sides){
        bind('arm'+s);
        part('bicep',p.suit,0,-5.22,0,6.34,13.89,7.03);
        clothes(p.suit,s*.52,-1.87,0,7.58,10.22,9.16);
        const wide=guard?9.53:7.37;
        plate(carbon,s*.85,-1.57,.24,wide,guard?10.99:7.72,9.81,0,0,s*.17);
        plate(vest,s*1.06,-.72,.21,wide+.17,guard?9.5:6.93,9.84,0,0,s*.12);
        plate(p.accent,s*1.31,.25,.03,wide+.06,1.05,9.87,.14,0,s*.12);
        clothes(strap,s*.33,-6.82,0,6.96,2.02,6.97);
        if(guard)plate(p.armor,s*1.5,-5.19,.45,9.44,5.39,9.7,.17);
        if(medic){
          box(0xea3626,s*4.84,-1.46,0,.46,3.8,1.35);
          box(0xea3626,s*4.86,-1.46,0,.48,1.29,3.85);
        }else light(team,s*1.39,2.01,.02,2.27,.49,4.21,.08);
        bind('forearm'+s);
        part('forearm',p.suit,0,-5.47,0,5.99,13.32,6.36);
        plate(rubber,0,-1.21,-1.92,5.68,4.66,3.37);
        wrap(guard?p.armor:strap,0,-6.85,0,5.65,6.77,5.51);
        clothes(p.accent,0,-8.59,.09,5.88,1.1,5.52);
        part('flesh',rubber,0,-10.98,.19,5.36,5.34,5.36);
        if(s===1){
          plate(carbon,0,-5.5,2.69,4.42,5.34,1.7);
          light(p.glass,0,-5.3,3.53,2.9,2.66,.18);
        }
      }
      // One operator wears a respirator, one has a raised visor. The others
      // keep their faces visible behind the goggles and communications rig.
      bind('torso');
      part('flesh',seam,0,19.68,.39,8.4,8.45,8.6);
      wrap(guard?carbon:scout?0xc0441e:strap,0,19.12,.38,14.3,5.81,12.42,-.06);
      if(scout){
        wrap(0xe05d24,-.51,18.27,1.31,14.68,4.72,12.87,-.18,.16,.23);
        bind('tail');
        clothes(0xc7471e,0,0,-5.14,4.53,1.14,11.89,-.19);
        bind('tailEnd');
        clothes(0xe35f26,0,0,-4.78,3.74,1.16,10.6,.04,.14,.16);
      }
      bind('head');
      const skin=medic?0xc48663:eng?0x8c563f:0xab694a;
      part('skull',skin,0,5.62,.67,11.09,13.83,12.35);
      part('jaw',skin,0,2.05,2.67,8.26,6.04,8.47);
      if(scout||medic){
        // Cheek planes, bridge of the nose and lower lip.
        for(const s of sides){
          part('flesh',skin,s*2.91,4.11,5.04,4.2,3.68,2.67);
          part('flesh',skin,s*5.52,5.35,.28,1.26,3.6,2.21);
        }
        part('tendon',skin,0,4.01,6.54,1.97,4.21,2.17,-.15);
        part('flesh',0x693833,0,2.09,6.99,3.21,.49,.26);
        if(scout)wrap(0xb43a15,-.18,1.07,.64,12.52,5.16,13.46,-.08,0,-.07);
      }else{
        plate(carbon,0,2.58,5.56,9.08,7.21,5.82,-.22);
        for(const s of sides){
          pipe(steel,s*3.86,2.25,7.02,3.46,2.45,3.46,PI/2,s*.66);
          pipe(rubber,s*4.58,2.21,8.07,2.91,.42,2.91,PI/2,s*.66);
        }
        for(let i=0;i<3;i++)edge(black,0,1.74+i*.84,8.52,3.54,.45,.41);
      }
      if(guard){
        plate(carbon,0,6.71,5.34,12.88,7.77,5.83);
        part('lens',0x3e2423,0,6.61,6.33,12.57,5.31,4.95,-.08);
        for(const s of sides)light(p.glass,2.54*s,6.74,8.74,4.69,.74,.19,.06,s*.16,s*.09);
      }else{
        wrap(black,0,6.19,.74,11.63,2.13,12.07,.01);
        for(const s of sides){
          plate(carbon,2.55*s,6.42,5.63,6.43,4.73,4.1,-.18,s*.23,-s*.05);
          part('lens',eng?0x146185:medic?0x21695f:0x90502b,2.57*s,6.53,6.14,5.88,3.72,3.91,-.18,s*.24,-s*.05);
          light(p.glass,2.38*s,7.24,7.9,3.72,.45,.23,.18,s*.28,s*.06);
        }
      }
      for(const s of sides){
        plate(rubber,s*6.03,5.76,.18,2.49,6.52,5.25,-.21,0,s*.14);
        pipe(steel,s*7.21,5.55,-.16,4.32,1.29,4.32,0,0,PI/2);
        pipe(carbon,s*7.84,5.5,-.19,3.2,.46,3.2,0,0,PI/2);
        pipe(p.accent,s*8.09,5.5,-.19,1.2,.33,1.2,0,0,PI/2);
        if(scout||medic){
          pipe(seam,s*5.16,3.49,3.62,.72,6.75,.72,-.96,0,.14*s);
        }
      }
      part('casque',seam,0,9.83,-.14,14.09,6.75,15.75);
      part('casque',shell,0,10.98,-.29,14.41,guard?10.87:8.44,16.05);
      if(medic){
        // Crown marking follows the curved helmet.
        for(const s of sides){
          box(0xd52821,0,14.84,2.18*s-.4,2.17,.46,4.36,.24*s);
          box(0xd52821,2.02*s,14.83,-.34,4.26,.48,2.3,0,0,-.26*s);
        }
        clothes(0xd42825,0,11.21,6.91,1.24,3.77,1.32,.23);
        clothes(0xd42825,0,11.21,7.01,3.75,1.28,1.27,.23);
      }else if(eng){
        plate(shell,0,9.02,4.4,14.72,1.45,11.18,-.02);
        for(const s of sides)plate(0xd59439,s*2.37,14.21,-.54,.83,1.14,8.92,-.01);
        plate(carbon,0,11.52,6.87,7.12,3.2,2.84,.14);
        light(0xfff8cb,0,11.5,8.3,4.82,1.46,.31);
      }else if(guard){
        plate(steel,0,14.13,-1.23,9.72,5.12,12.03);
        plate(carbon,0,10.36,6.84,12.65,2.49,3.91,-.22);
        for(const s of sides)plate(steel,5.92*s,11.64,.6,3.71,6.84,11.4,-.04,0,-s*.33);
      }else{
        // Lifted night sights. Slim rails and leads follow the dome.
        plate(steel,0,11.8,6.43,5.32,4.69,2.62,.16);
        for(const s of sides){
          clothes(strap,s*4.03,13.19,-.17,2.31,2.32,10.84,0,s*.075,-s*.43);
          pipe(carbon,1.91*s,12.37,8.92,3.48,4.77,3.48,PI*.36);
          pipe(black,1.91*s,13.37,11.16,2.84,.42,2.84,PI*.36);
          pipe(p.glass,1.91*s,13.49,11.4,1.61,.21,1.61,PI*.36);
        }
      }
      if(!guard){
        pipe(rubber,-7.71,3.89,2.72,.48,7.1,.48,1.97);
        pipe(rubber,-5.74,2.51,6.97,.51,5.58,.51,.37,.31,1.51);
        clothes(carbon,-3.37,2.36,7.81,2.59,1.42,1.79);
      }
      gloves(handed);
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
    // Sweep an elliptical cross-section around each centreline. The tangent
    // changes direction at a tusk's tip, unlike stretching a cone or a box.
    // These three surfaces cost one additional batch each, only at a boss.
    function zCarve(profile){
      const verts=[],colors=[],uv=[],indices=[],n=10;
      for(let j=0;j<profile.length;j++){
        const [y,z,w,d]=profile[j],a=profile[max(0,j-1)],b=profile[min(j+1,profile.length-1)];
        const tilt=Math.atan2(b[1]-a[1],b[0]-a[0]);
        for(let i=0;i<n;i++){
          const phi=i*2*PI/n,t=j/(profile.length-1),u=cos(phi)*d*.5;
          verts.push(sin(phi)*w*.5,y-sin(tilt)*u,z+cos(tilt)*u);
          uv.push(i/n,t);
          const shade=.62+.39*t+.07*cos(phi*2);
          colors.push(shade,shade,shade);
          const l=j*n+i,r=j*n+(i+1)%n;
          if(j)indices.push(l-n,r-n,r,l-n,r,l);
          else if(i>0&&i<n-1)indices.push(0,i+1,i);
        }
      }
      const g=new T.BufferGeometry();
      for(const [name,array,size] of [['position',verts,3],['color',colors,3],['uv',uv,2]])
        g.setAttribute(name,new T.Float32BufferAttribute(array,size));
      g.setIndex(indices);
      g.computeVertexNormals();
      return g;
    }
    meshTypes.zSickle=zCarve([[0,0,.86,.92],[.12,-.04,1,1],[.32,-.081,.93,.84],[.54,-.064,.81,.66],
      [.72,.02,.63,.49],[.86,.16,.45,.35],[.95,.35,.22,.19],[1,.59,.01,.01]]);
    meshTypes.zPetal=zCarve([[0,0,.28,.64],[.18,-.06,.7,.84],[.43,-.06,1,1],[.7,.02,.79,.61],
      [.87,.16,.46,.31],[1,.41,.01,.01]]);
    meshTypes.zArmor=zCarve([[0,0,.84,.76],[.13,-.14,1,1],[.36,-.25,.98,.78],
      [.57,-.29,.84,.59],[.8,-.26,.65,.41],[.94,-.18,.39,.28],[1,-.14,.01,.01]]);
    function zSpan(shape,c,x,y,z,X,Y,Z,r,d=r) {
      const dx=X-x,dy=Y-y,dz=Z-z,L=max(.001,Math.hypot(dx,dy,dz));
      part(shape,c,(x+X)*.5,(y+Y)*.5,(z+Z)*.5,r,L,d,Math.atan2(dz,dy),0,-Math.asin(clamp(dx/L,-1,1)));
    }
    const zStone=0xe4cb9a,zWine=0x552437,zOak=0x60302b;
    const zHues=[0xff6b35,0xff4976,0xffa034,0xc6fd41,0xbc78ff];
    function regalia(lord,weak) {
      const hue=zHues[lord],core=weak?0xa3ffeb:hue;
      if(lord===1){
        // Jointed dorsal arms articulate independently of the actual claws.
        for(const s of sides){
          bind('brood'+s);
          for(let j=0;j<3;j++){
            const X=(9+3*j)*s,Y=14-10.1*j,Z=-5+j;
            const angle=.28+j*.9;
            zSpan('tendon',0x8d354a,0,3-2*j,0,X,Y,Z,7-j*.48);
            zSpan('tendon',0xcf7970,s*1.7,6-2*j,.6,X,Y+2,Z,3.1);
            part('flesh',zWine,X,Y,Z,8.5,8.5,8.5);
            part('ember',hue,X+s*2.1,Y+1,Z+2,5.4,5.7,5.2);
            part('zSickle',j===1?0xd3a875:zStone,X,Y,Z,6-j*.57,20-j*2.4,7,.33,0,-angle*s);
            part('zSickle',0x822741,X,Y,Z+2.1,2.8,14-j*2,4,.31,0,-angle*s);
          }
        }
        bind('torso');
        // Perfused carapace and an exposed, beating heart in a rib cage.
        part('flesh',0x4c2133,0,17,-11,27,29,23,.32);
        part('flesh',0xbe3f5a,0,19,-13,23,26,21,.22);
        for(const s of sides){
          for(let i=0;i<4;i++){
            part('zSickle',i%2?0xefbe9d:0xd1a17f,s*(10+i*.64),24-i*3.7,-10,4.8,14,8,-1.36,-s*.57,s*.13);
            part('ember',hue,s*3,23-i*3.5,-22,4,2.3,4);
          }
          part('zPetal',0xa23257,s*2,22,-12,11,15,5,-.57,0,-s*.75);
        }
        part('flesh',zWine,0,12,11,17,19,11);
        part('ember',core,0,13,14,weak?13:8,weak?16:11,8);
        for(const s of sides)for(let i=0;i<3;i++){
          const x=s*(8+i*.8),y=8+i*4.4;
          part('zSickle',zStone,x,y,10,3.9,weak?6:9,5,.35,0,s*(i*.19+1.12)+(weak?s*.66:0));
        }
        bind('head');
        for(const s of sides){
          part('zSickle',zStone,4.6*s,7,-1.5,4.6,14,4.4,-.51,.04*s,-s*.49);
          part('zPetal',0x782643,s*2.1,9,-2,7,10,3.4,-.45,.04,-s*.17);
          part('ember',hue,s*3.3,8.6,5.4,2.6,2.7,2);
        }
      }else if(lord===2){
        // The plough's silhouette is low and wide. Opening the rear housing
        // exposes the hot core to the player circling behind the charge.
        bind('torso');
        edge(0x26343a,0,16,-12,30,23,11);
        for(const s of sides){
          const iron=0x384858,ochre=0xc76a21;
          for(let j=0;j<3;j++){
            const z=6-j*7;
            part('zArmor',j===1?ochre:iron,s*7,23,z,11,21,9,-.24,-s*.09,-s*1.72);
            part('zArmor',j===1?0xf8ae44:steel,s*7,23.76,z,11.3,18.5,8,-.24,-s*.09,-s*1.72);
            pipe(0xb4bec0,s*19,25,z,2,2,2);
          }
          part('zSickle',0xefcea0,s*14,13,9,8,24,8,1.35,.18*s,-s*.03);
          pipe(carbon,s*14,14,11,10,8,10,1.35);
          pipe(iron,s*11,25,-14,7.3,18,7.3,-.59);
          for(let i=0;i<3;i++)pipe(i===1?carbon:0x988778,s*11,29+i*1.4,-17-i*.97,8.1,1.5,8.1,-.59);
          part('ember',0xff992e,s*11,33,-19.4,5.9,2.3,6,-.59);
          edge(0x904425,s*(weak?12:7),15,-17,5,24,5,.07,0,s*(weak?.45:.09));
        }
        edge(black,0,16,-18,18,19,4);
        for(let j=0;j<6;j++){
          light(core,0,8+j*3.05,-20,weak?18:11,weak?2.65:1.35,1.4);
          edge(steel,0,8.9+j*3.05,-20.8,18,1.31,2.1,weak?.93:.17);
        }
        bind('head');
        part('helmet',0x535a60,0,7,-1,18,15,16,.24);
        edge(0x202f39,0,5.9,6,19,9,6,.19);
        light(hue,0,6.7,9.2,16.5,1.48,1.4);
        for(let i=-2;i<=2;i++)edge(i%2?0xaa5417:steel,i*2.7,1.9,9,2.45,5.8,2,.19);
        for(const s of sides){
          pipe(0xbd601f,s*8,8,0,6.4,4,6.4,0,0,PI*.5);
          part('zSickle',zStone,s*7,7,1,5.7,12.6,6,.05,0,-s*.91);
        }
      }else if(lord===3){
        // A bell-shaped crown of fronds surrounds the dorsal spore chimney.
        bind('crown');
        for(let i=0;i<9;i++){
          const a=i*2*PI/9;
          const radius=i%2?11:8,q=cos(a),u=sin(a);
          const x=q*radius,z=u*radius;
          const degree=Math.atan2(q,u);
          part('zPetal',i%2?0x6c9d45:0x395349,x,0,z,12,26+6*sin(3*a),7,.52,degree);
          part('zPetal',i%2?0xa9cf58:0x819245,x,0,z,4.1,22+6*sin(3*a),5,.59,degree);
          part('flesh',0x304330,x*1.52,9,z*1.51,10,13,10);
          part('ember',i%3?0xcefa54:core,x*1.72,10,z*1.58,7.8,10,7.3);
        }
        part('flesh',0x47762c,0,14,0,17,27,17);
        part('ember',core,0,20,1,weak?18:12,weak?21:15,weak?18:12);
        for(const s of sides){
          part('zPetal',zStone,s*2,15,0,4,17,4,0,0,-s*(weak?.97:.47));
          bind('torso');
          part('flesh',0x38433a,s*13,12,6,13,18,15);
          for(let i=0;i<3;i++){
            const x=(12+i*2.8)*s,y=10+i*4;
            part('flesh',0x779039,x,y,9,8,10,8);
            part('ember',core,x,y+1,11.6,6,8,5);
            part('flesh',0xd0f8b5,x+1,y+3,14,2.1,3,1.5);
          }
          part('zPetal',0x4e8757,s*11,10,0,10,24,5,PI+.12,.3*s,-s*.17);
          bind('head');
          part('zSickle',0xbbd176,4.3*s,3,4.7,3.7,12,4,PI-.11,0,-s*.11);
          bind('crown');
        }
      }else if(lord===4){
        // The signal array opens like two separated fans during crossfire.
        bind('crown');
        edge(0x423951,0,0,0,21,19,8);
        for(const s of sides){
          for(let i=0;i<6;i++){
            const angle=(.12+i*.47)+(weak?.24:0),X=s*sin(angle),Y=cos(angle);
            const r=weak?27:23;
            zSpan('cylinder',steel,0,-4,0,r*X,r*Y,-1.5,1.64);
            const yaw=-s*angle;
            edge(0x514964,r*X,r*Y,0,10.4,6,4,-.22,0,yaw);
            light(core,r*X,r*Y,2.34,9,1.85,1.72,-.22,0,yaw);
            light(hue,r*X,r*Y,-2.1,9,2.5,1.6,-.22,0,yaw);
            part('zArmor',i%2?0x41435d:0x9890ab,(r+1)*X,(r+1)*Y,0,5,9+(i%2?6:0),4,-.11,0,yaw);
          }
          bind('torso');
          for(let j=0;j<3;j++){
            const pitch=-s*(1.44+.27*j);
            part('zArmor',j===0?0xa5a2b8:0x453c59,9*s,22-j*3,0,17,17,13,-.24,0,pitch);
            part('zArmor',j===0?0xd4ae6f:0x837e90,10*s,22.8-j*3,.2,16,13,12,-.24,0,pitch);
          }
          part('zPetal',0x433657,9*s,6,-7,12,23,2,PI+.2,.1*s,-s*.29);
          edge(0xc9a472,s*6.56,14,11.4,3,15,3,.14,0,-s*.4);
          bind('crown');
        }
        bind('torso');
        part('flesh',black,0,14,11,13,16,9);
        part('ember',core,0,14,13.2,weak?13:8,weak?14.2:8.7,6.5);
        bind('head');
        part('helmet',0x252139,0,7,0,15,14,16,.15);
        for(const s of sides){
          edge(0xc9b183,s*5.9,6,6,4.6,12,5.2,0,s*.35,-s*.13);
          light(hue,s*3.05,6,9,4.6,1.55,1,0,.2*s,.31*s);
        }
        edge(0x423954,0,1,8,8.9,7.5,3.9,.12);
        for(let i=-1;i<=1;i++)light(core,2*i,1,10,1,4,1);
        part('zSickle',0xe7c790,0,10,4,3.4,10.4,4,-.58);
      }
    }
    function bloodPod(){
      bind('root');
      part('flesh',zWine,0,3,0,36,10,36);
      part('flesh',0x9f2949,0,16,0,27,31,27);
      part('ember',0xff4268,0,20,0,25,29,25);
      for(let j=0;j<7;j++){
        const a=2*PI*j/7,x=sin(a),z=cos(a),height=18+6*cos(2*a);
        part('zSickle',j%2?zStone:0xaa6459,x*14,2,z*14,6,height,5,.1,a+PI);
        part('zPetal',0x7e2236,10*x,3,10*z,11,21,4,.08,a);
        zSpan('tendon',0x973547,9*x,5,9*z,21*x,.4,21*z,4.5);
        part('flesh',0xe5868d,x*7,28,z*7,6,7,6);
      }
    }
    // The silhouette and accent remain distinct under the night lights.
    function zVariant(variant,red,big){
      bind('torso');
      if(variant==='mender'){
        // A stolen mountain rescue harness with two oxygen cylinders.
        part('fabric',0x164b41,0,14,-7,17,17,7);
        part('fabric',0x175245,0,13,4,8.5,7.8,3.5);
        for(const s of sides){
          const X=7*s;
          pipe(0x185142,X,15,-9,6.2,16,6.2,-.14,0,-s*.21);
          part('ember',red,X+s*1.5,20,-10,5.9,10,6,-.14,0,-s*.21);
          pipe(steel,X+s*2.1,25,-10.2,4,3,4,-.14,0,-s*.21);
          zSpan('tendon',0x2ec394,s*7,24,-9,s*10,14,0,2.2);
          zSpan('fabric',0x164b41,s*3.8,13,4,s*6,18,-5,2.4);
          light(0xb7ffdc,0,13,s>0?5.8:-11.6,6,1.9,1.1);
          light(0xb7ffdc,0,13,s>0?5.8:-11.6,1.9,6,1.1);
        }
      }else if(variant==='jammer'){
        part('shell',0x2b2637,0,15,-8,19,19,9);
        for(const s of sides){
          const X=s*8,H=s>0?18:12;
          pipe(black,X+s*2.3,21+H*.5,-10,1.8,H+7,1.8,-.18,0,-s*.21);
          for(let j=0;j<3;j++)pipe(j===1?0x733e8f:steel,X+s*(j*.82+1.44),22+j*3,-9.8-j*.55,6-j,.95,6-j,-.18,0,-s*.21);
          part('ember',red,X+4.5*s,H+20,-12,3.6,5,3.6);
          part('flesh',0x9455a7,s*8,17,-1,11,10,12,.18,.1,-s*.43);
        }
        light(red,0,16,-13.3,14,2,1.7);
      }else if(variant==='sapper'){
        // Corroded overpressure tank seeping into the left shoulder.
        part('flesh',0x525325,-6,17,-8,20,22,19);
        part('flesh',0xa9b22e,-6,18,-9,19,21,18);
        for(let j=0;j<4;j++){
          const a=j*1.59;
          part('ember',red,-6+6*sin(a),20+6*cos(a),-15,7,6,7);
          part('claw',0x967528,7+1.2*j,19-j*2.7,-3,4,14,5,-.47,.2,-1.1);
        }
        pipe(0x3d4516,-9,18,1,7,19,7,1.14);
        part('ember',red,-9,22,10,6,8,6);
      }else if(variant==='breaker'){
        for(const s of sides){
          part('shard',0x493f43,13*s,18,-4,18,16,18,-.28,.12*s,-.46*s);
          part('shard',0x988477,15*s,22,-4,13,14,14,.24,.28*s,-.38*s);
          part('ember',0xffad35,16*s,22,-7,5,6,14,-.3,0,-s*.4);
          for(let j=0;j<2;j++)pipe(0x493133,(13+4*j)*s,26,-5,1.9,16-j*5,1.9,-.29,0,-s*.45);
        }
      }else if(variant==='fuse'){
        for(const s of sides){
          part('flesh',0x8e2414,s*6.4,15,-6,16,19,18);
          part('ember',0xe8440f,s*7,17,-8,13,15,15);
          part('ember',0xffc34a,s*9.4,19.7,-10,6,9,8);
          part('flesh',0x742323,s*9,12,-10,7,7,7);
          zSpan('tendon',0x501e19,s*12,8,-6,s*14,19,-11,3.6);
        }
      }else if(variant==='lunge'){
        for(const s of sides){
          part('claw',0x962336,s*5.6,16,-5,6,21,7,-.89,PI,-.4*s);
          part('ember',0xff283d,s*5.1,15,-4.8,6.2,4.6,8,-.89,0,-.4*s);
        }
      }else if(variant==='siren'){
        for(let j=-2;j<=2;j++){
          const x=j*(big?7.1:4.8),y=big?24:20,d=big?23:17;
          part('claw',0x87399d,x,y,-7,7,d,7,-.7,PI,-j*.33);
          part('ember',0xeb7dff,x,y+2,-8,4.6,d*.74,4.6,-.7,PI,-j*.33);
        }
        part('ember',0xffa5fc,0,16,big?11:6,7.5,9,6.5);
      }
    }

    function infected(type,version,rage,variant,lord,weak) {
      const boss=type==='boss',tank=type==='tank',big=tank||boss;
      const acid=type==='spitter',runner=type==='fast',common=type==='normal';
      const p=mutation[type];
      const skin=lord?[0,0xaa7580,0x886955,0x6a8954,0x84748d][lord]:
        common?[0x93a181,0x8b9279,0xa6a580,0x748c75][version]:p.skin;
      const raw=lord?[0,0x9b2643,0x704134,0x304526,0x4c3247][lord]:p.raw;
      const garment=lord?[0,0x5e253b,0x3f3930,0x264941,0x2a2c45][lord]:
        common?[0x335d5b,0x725c44,0x495669,0x71443a][version]:p.suit;
      const eyes={mender:0x62ffaa,jammer:0xe5acff,sapper:0xeaff54};
      const red=rage?0xffb13c:eyes[variant]||(lord?zHues[lord]:p.eye);
      const width=boss?1.5:tank?1.31:runner?.85:1;
      const exposed=runner||acid||common&&version===2;
      const sleeve=common&&version!==2;
      const trousers=common?[0x30373c,0x3f4242,0x444039,0x393947][version]:big?0x302c35:0x3c2e2e;
      bind('hips');
      part('pelvis',trousers,0,.25,0,14.3*width,8.7,10.7*width);
      part('wrap',0x2c2528,0,2.7,0,12.8*width,2.34,10*width);
      bind('torso');
      const coat=big?skin:exposed?raw:garment;
      part('ribcage',coat,0,10.7,0,(big?22:16.5)*width,22,(big?14:11.3)*width);
      // Neck under the projecting skull, seen mainly from the sloped camera.
      zSpan('bicep',skin,0,14,0,0,21,big?11:6,big?11.1:7.1);
      if(common||runner||acid){
        if(!exposed){
          // Ragged collars, irregular skirts and one remaining sleeve.
          part('wrap',garment,0,17,1,14.2,5,10.5,-.24);
          for(let i=-1;i<=1;i++){
            part('claw',i?garment:raw,i*4.7,3+i,3.3,5.4,8+i*1.7,3.3,PI+.2,0,-i*.3);
          }
          part('tendon',raw,2.7,12,5.2,5.35,9,2.3,.04,-.3,.5);
          if(version===0)zSpan('tendon',seam,6,20,2,-5,5,5.3,3.45);
          if(version===1){
            part('fabric',0x624b33,-2,11,-5,11,13,6,.07,.13,.11);
            part('wrap',0xba794a,0,15,-1,15,1.3,14);
          }
          if(version===3)part('wrap',0xca8d57,0,17.4,.6,14,2.6,11,-.4);
        }else{
          // Slender exposed intercostals and the paired muscles down the back.
          for(const s of sides){
            part('flesh',skin,s*4.7,13,3.4,7,6.8,5,0,.15*s,-s*.23);
            part('bicep',skin,s*3.7,15,-3.2,5.2,13,5.2,.07,-s*.25,-s*.41);
            for(let j=0;j<3;j++)part('tendon',j===1?skin:0xd1ae86,s*3.3,11-j*2.1,4.69-j*.36,1.4,6.45,1.6,.27,s*.28,-s*1.17);
          }
        }
        for(let j=0;j<3;j++){
          const back=runner?7.6:4.3;
          part(runner?'claw':'flesh',j===1?raw:skin,.06*j,11+j*3.1,-back,runner?3.8:3,runner?11:4.7,3.96,-.96,0,.07*j);
        }
        if(acid)for(const s of sides){
          const r=s===1?1:.76;
          part('flesh',0x416314,s*6,17,-7,16*r,19*r,18*r);
          part('flesh',0x95b229,s*6.7,18.7,-8,13*r,16.4*r,14*r);
          part('ember',0xcdfd38,s*6.9,20.7,-9,10.1*r,13*r,11*r);
          part('flesh',0xe2f27f,s*9,24,-11.8,2.5,3.1,3.3);
          part('flesh',raw,s*11,15,-6,5,6,5);
        }
      }
      if(big){
        // Broken restraint straps cross the chest of the heavy infected.
        for(const s of sides){
          part('flesh',raw,s*7.3,14,7.6,14,10,8,.15,-.21*s,-.12*s);
          part('bicep',skin,s*7,16,-6,13.5,16.6,10.7,-.4,.1*s,-s*.69);
          part('tendon',0xb48276,s*8.2,13,10.67,3,11,2.9,.07,.26*s,s*1.19);
          zSpan('wrap',garment,s*10,21,6,s*5,3,8,3.1,3);
          if(!lord){
            for(let j=0;j<3;j++){
              part('claw',j===2?zStone:raw,s*(6+3*j),21-j*.47,-8,5,15-j*1.55,5,-.69,0,-s*.52);
            }
          }
        }
        part('pelvis',garment,0,4,.4,16*width,6.4,12*width);
        edge(steel,0,4,6*width,5.6,3.4,1.83);
        if(!lord){
          for(let j=0;j<4;j++)part('flesh',j%2?skin:raw,0,9+j*3,-8.6,6.5,6,7.6);
          part('ember',red,0,14,11.1,6.2,7.5,4.8);
        }
        if(boss&&rage)for(const s of sides){
          for(let j=0;j<4;j++){
            const x=s*(7+j*1.8),y=19+j*.88,z=-j*1.4;
            part('zSickle',0xe34317,x,y,z,5,12+j*1.7,5,-.77,0,-s*.86);
            part('ember',j%2?0xff591b:0xffc356,x+2*s,y+2,z-2,4.6,7.6,4.86,-.55,.06*j,-s*.74);
          }
        }
      }
      if(variant)zVariant(variant,red,big);

      bind('head');
      const headW=big?12.7:runner?9.8:10.55;
      part('skull',skin,0,5.75,.77,headW,big?13.6:11.8,big?12.5:11.15,.12);
      part('flesh',raw,-2.7,9.4,-.21,4.44,4.81,6.11,.18,.28,.24);
      part('tendon',0x3a2d29,0,4.05,5.91,1.51,3.15,1.16,.11);
      part('jaw',0x421d24,0,1.73,4.67,7.6,4.3,4.2,-.18);
      for(const s of sides){
        const X=2.4*s;
        // Recessed sockets inside the brow, a narrow hot lens and exposed bone.
        part('flesh',0x251f1b,X,5.6,5.32,5.35,3.83,2.33,.16,s*.38,s*.16);
        part('ember',red,X,5.54,6.35,3.42,1.53,1.5,.16,s*.37,s*.21);
        part('tendon',skin,X+s*.45,7.17,5.36,1.88,5.22,1.9,.05,.32*s,-s*1.24);
        if(big||s===1)part('claw',zStone,s*1.91,2.63,6.51,1.44,2.06,1.2,PI,.14*s,s*.1);
      }
      if(acid){
        part('ember',red,0,1.04,6.31,6.81,4.3,4.61);
        part('flesh',0xb8cc39,3,9.32,1.9,5,5,6);
      }else if(runner){
        for(let j=0;j<3;j++)part('claw',0xbd3a1c,-.6,11,3-j*3,3.4,8.1+j,4.1,-.65);
      }else if(common&&version===1){
        part('casque',0x383a37,.44,9.71,-.72,11.1,6.7,11.8,.27,.1,-.26);
      }else if(common&&version===3){
        part('casque',0xa65723,.2,9.31,-.13,11.5,6.9,12.56,-.11,.28,-.13);
        part('wrap',0xc77a3d,.2,8.11,1.22,12.2,1.6,15.21,-.11,.28,-.13);
      }else if(big&&!lord){
        for(const s of sides)part('claw',zStone,5*s,10,-1,4.1,13.1,4.65,-.44,.15*s,-s*.67);
      }
      bind('maw');
      part('jaw',skin,0,-2.6,1.37,7.8,big?5.6:4.1,6.3);
      part('tendon',raw,.1,-1.68,2.74,6.8,2.07,4.1);
      if(big)for(const s of sides)part('claw',zStone,s*3.74,.0,3.44,2.57,7.1,2.7,.23,PI,-.25*s);
      if(runner)part('claw',raw,0,-4.8,3.82,2.17,7.41,3.1,PI-.45);

      for(const s of sides){
        const huge=big&&s===-1;
        const r=(boss?13.6:tank?11:runner?5.9:5.61)*(huge?1.18:1);
        bind('arm'+s);
        part('bicep',s===1?skin:raw,0,-5.79,0,r,16.5,r*1.09);
        part('flesh',sleeve&&s===1?skin:garment,0,-1,0,r*1.44,9.74,r*1.41);
        if(big){
          part('tendon',raw,s*r*.44,-7.1,2,4,11.4,4,.21,-.21*s,-.15*s);
          part('flesh',raw,0,-12.11,0,r*.85,8.1,r*.83);
          if(lord===4||lord===2){
            part('shell',lord===4?0x554968:0xb0652a,0,-1.04,0,r+7,15.2,r+7);
            part('wrap',steel,0,-6,0,r+5,4.31,r+4);
          }else{
            for(let i=0;i<(huge?4:2);i++){
              const a=i*1.4;
              const x=s*(r*.46+sin(a)*4),z=(r*.25+2)*cos(a);
              part('flesh',i%2?skin:raw,x,-2,z,8.2,11,8);
              part('claw',zStone,x+s*3,2,z,4.61,9,4.3,.71,a,-s*.61);
              part('ember',red,x+s*1.9,.41,z,3,5,4);
            }
          }
        }
        bind('forearm'+s);
        part('forearm',s===1?skin:raw,0,-5.71,0,r*.89,14.15,r*.94);
        if(big){
          part('forearm',lord===2?steel:garment,0,-5,0,r+3.53,14.1,r+4);
          part('wrap',huge?zStone:steel,0,-2.1,0,r+3.32,3.42,r+4.21);
          part('wrap',huge?zOak:steel,0,-9.32,0,r,3.3,r+.88);
          part('tendon',red,r*.51*s,-5,0,2,9.4,2);
        }else if(s===-1){
          part('wrap',garment,0,-1,0,6.19,4.61,6.42);
        }
        part('flesh',skin,0,-13,0,r*.95,6.14,r*.84);
        const fingers=big?4:3;
        for(let j=0;j<fingers;j++){
          const offset=j/(fingers-1)-.5,x=offset*r*.71;
          const len=big?(huge?13.41:9.13)-abs(offset)*4:6.08-abs(offset)*1.8;
          part('claw',big?zStone:skin,x,-15.12-len*.42,1,big?3.52:1.52,len,big?3.19:1.6,PI-.2,PI,-.34*offset);
          if(boss)part('tendon',raw,x,-15.2,.13,3.45,6.34,3.05,.2,0,.32*offset);
        }
        part('claw',big?zStone:skin,-s*r*.41,-14.2,1.5,big?3.6:1.9,big?7:4,2.3,PI-.34,0,-s*.55);
        bind('thigh'+s);
        part('thigh',trousers,0,-5.51,0,7.63*width,14.7,8.88*width);
        bind('shin'+s);
        const torn=(s<0&&common&&version%2)||runner;
        part('shin',torn?skin:trousers,0,-5.42,0,5.71*width,13.21,6.45*width);
        part('flesh',big?steel:torn?raw:garment,0,-.57,2.36,5.9*width,6.2,4.45*width);
        if(big||torn)part('wrap',garment,0,-1.21,0,7.32*width,3.46,7.31*width);
        bind('foot'+s);
        part('boot',runner?raw:rubber,0,-.04,1.56,6.48*width,6.43,10.82*width);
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
    // The authored equipment stays on its own sockets when a skinned body
    // is available. The old full rig remains available during loading.
    function fittings(p,preview,handed,mods){
      const role=p.role||'assault',team=p.slot===4?0xff5231:signal[p.slot||0];
      if(p.type){
        const big=p.type==='tank'||p.type==='boss';
        if(p.variant)zVariant(p.variant,p.furious?0xff8720:0xef472e,big);
        if(p.lord)regalia(p.lord,p.weak);
        if(p.type==='spitter'){
          bind('torso');
          for(const s of sides)for(let i=0;i<4;i++){
            const r=4.25+i*.91;
            part('flesh',0x425326,s*(i%2?3:6),17-i*2.53,-5-i*.76,r,r*1.13,r);
            part('ember',0xbad427,s*(i%2?3:6),17-i*2.53,-7-i*.76,r*.83,r,r*.83);
          }
        }
        if(big){
          bind('torso');
          for(const s of sides){
            part('tendon',0x602e21,6*s,16,-3,4,17,6,-.18,0,s*.32);
            for(let j=0;j<3;j++)part('zSickle',0xbfa789,s*(7+j*2),17,-4.6,3.8,8+j*2,3.6,-.62,0,-s*.53);
          }
        }
        return;
      }
      const field=p.mounted?'mounted':p.sidearm?'pistol':p.weapon;
      const gear=uniforms[role],model=Game.WEAPONS[field]?.model||role;
      bind('torso');
      if(role==='medic'){
        edge(0xe2e9e1,0,12.7,-9.22,8,8,1);
        for(const axis of [0,1])box(0xbc301a,0,12.7,-9.78,axis?2:6,axis?6:2,.22);
        for(const s of sides){
          bind('arm'+s);
          part('wrap',0xf1e9d4,0,-4.27,0,5.27,2.96,5.68);
          for(const axis of [0,1])box(0xbc2a21,s*2.69,-4.27,0,.27,axis?.68:2.23,axis?2.23:.68);
        }
      }else if(role==='engineer'){
        edge(0x645139,0,12,-6.42,13,15,6);
        edge(0x343b38,0,12,-9.5,9,9,1.24);
        for(let i=0;i<5;i++)edge(0x191f20,0,10+i,-10.16,6,.54,.42);
        pipe(0x25231e,5.42,22,-8,.32,12,.32,-.05);
        for(const s of sides)pipe(0x8d5922,s*6.32,11,-7,3.4,11,3.4);
      }else if(role==='guard'){
        for(const s of sides){
          bind('arm'+s);
          part('shell',0x39434b,s*.76,-1,.3,7.35,8.8,8.6,0,0,s*.09);
          part('shell',0xb9552d,s*.84,-2,.31,7.41,1.13,8.62);
          bind('forearm'+s);
          part('shell',0x424847,.46*s,-4,0,6.13,8.5,6.9);
        }
      }else{
        for(const s of sides){
          bind('arm'+s);
          part('wrap',0x9d3f1a,0,-4.3,0,5.92,2.45,6.62);
          part('wrap',0x2a2723,0,-4.3,0,6,.51,6.73);
        }
        bind('torso');
        part('fabric',0x3c413a,0,11.2,-4.64,11.5,13.27,4.72);
        for(const s of sides)part('wrap',0x222723,s*3.42,11.4,-6.62,1.26,12.5,1.35);
      }
      bind('torso');
      if(p.plates)for(let i=0;i<3;i++)part('shell',steel,0,10+i*1.8,5.07,10.5-i*.48,2.53,1.76,.15);
      const depth=role==='guard'?-15.64:role==='assault'?-7.2:role==='engineer'?-10.49:-9.84;
      edge(rubber,0,16.45,depth,5.06,1.72,1);
      light(team,0,16.48,depth-.56,3.96,.57,.32);
      rifle(model,field==='rail'?{...gear,glass:0x50edff}:gear,preview,handed,field,mods);
    }
    function rig(p,preview=false,handed=1,skin) {
      const version=Math.abs(Number(p.id)||0)%4;
      const mods=p.raid?.gun&&p.weapon&&!p.sidearm&&!p.mounted?
        p.raid.bag?.find(v=>v.id===p.raid.gun&&v.key===p.weapon)?.mods:null;
      const original=p.vessel?'vessel':p.profile?'civilian:'+p.profile:p.type?p.type+(p.variant||'')+(p.enraged?'!':'')+(p.type==='normal'?version:'')+(p.lord?'boss'+p.lord+Number(p.weak):''):
        (p.role||'assault')+(p.mounted?'mounted':p.sidearm?'pistol':p.weapon||'')+(p.plates?'vest':'')+(p.slot||0)+(preview?'preview'+handed:'')+(mods?.join('.')||'');
      const key=skin?skin+original:original;
      if(!rigs.has(key)) {
        current=[];
        if(skin)fittings(p,preview,handed,mods);
        else if(p.vessel)bloodPod();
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

    const smooth=n=>{const k=clamp(n);return k*k*(3-2*k)};
    // One cycle has a planted half and a travelling half. During contact the
    // foot travels backwards at the actor's speed, including when strafing.
    function legs(width,hip,gait,amount,dx,dz,style=0,kneel=0) {
      const hipShift=sin(gait)*amount*.86;
      pose('hips','root',hipShift,hip,0,0,sin(gait)*amount*.16,.063*amount*cos(gait));
      for(const s of sides) {
        const a=((gait/(PI*2)+(s<0?.5:0))%1+1)%1;
        const swing=a>.5;
        const travel=swing?smooth(2*a-1):1-2*a;
        const lift=swing?sin((a-.5)*2*PI)*amount:0;
        const limp=style===1&&s<0?.51:1;
        const stride=(2*travel-1)*amount*limp;
        const spread=style===2?4.45:style===3?5:2.15;
        const x=s*4.17*width+hipShift;
        const tx=s*5.38*width+dx*stride*9.34+lift*.95*s;
        const y=3.14+lift*(style===2?8.56:5.84)*limp;
        const z=s*spread+dz*stride*(style===2?12.8:10.2)-kneel*(s>0?13:6);
        // Knee pole points out of the body on sidesteps. A separate ankle
        // rolls the toe down on take-off and lifts it before the heel lands.
        const d=Math.hypot(hip-y,z);
        const bend=sqrtKnee(d,style?12.21:13.61);
        const kx=(x+tx)*.5+s*(.86+.15*bend);
        const ky=(y+hip)*.5+bend*z/d,kz=z*.5+bend*(hip-y)/d;
        segment('thigh'+s,'root',x,hip,0,kx,ky,kz,12);
        segment('shin'+s,'root',kx,ky,kz,tx,y,z,11);
        pose('foot'+s,'root',tx,y,z,lift*(.47-.82*travel)+.92*kneel,
          s*(style===1?.31:.12)+dx*amount*.34,hipShift*.025);
      }
    }
    const sqrtKnee=(d,l)=>Math.sqrt(max(1.42,l*l-.25*d*d));
    // Captures are metres, with horizontal root travel removed. Advance by
    // distance to keep foot contacts stable across host and render rates.
    const clips=globalThis.DockMotion?.clips;
    const capture=new Float32Array(57);
    function cycle(name,phase){
      const clip=clips?.[name];
      if(!clip)return null;
      const {frames}=clip,n=frames.length,t=((phase%1)+1)%1*n;
      const i=Math.floor(t)%n,a=frames[i],b=frames[(i+1)%n],k=t-Math.floor(t);
      for(let j=0;j<57;j++)capture[j]=a[j]+(b[j]-a[j])*k;
      return capture;
    }
    const blend=(a,b,k)=>a+(b-a)*k;
    // Blend the planted pose with the measured hip-knee-ankle-toe chains.
    // A player can strafe while keeping both hands on the weapon.
    function gait(clip,hip,width,run,dx,dz,knelt=0,flat=0){
      if(!clip||(!run&&!knelt&&!flat))return;
      const weight=flat?1:run;
      const sideways=dx,along=dz===0&&dx===0?1:dz;
      const sc=flat?27:29;
      const twist=clip[35]-clip[47];
      pose('hips','root',clip[0]*sc*weight,hip,0,flat*1.34,twist*weight*.87,0);
      for(const s of sides){
        const i=s===1?33:45;
        const hx=width*4.19*s+clip[0]*sc*weight;
        const w=weight*(1-knelt);
        const kx=blend(width*s*5,(clip[i+3]*sc+sideways*clip[i+5]*sc)*width,w);
        const ky=blend(blend(hip*.58,3.09,knelt),Math.max(2.67,clip[i+4]*sc),w);
        const kz=blend(blend(6.31,s===1?8.42:4,knelt),clip[i+5]*sc*along,w);
        const x=blend(width*s*5.14,(clip[i+6]*sc+sideways*clip[i+8]*sc)*width,w);
        const y=blend(3.2+4.44*knelt,Math.max(flat?6.72:3.1,clip[i+7]*sc),w);
        const z=blend(blend(s*3.65,s>0?-4:-9,knelt),clip[i+8]*sc*along,w);
        segment('thigh'+s,'root',hx,hip,0,kx,ky,kz,12);
        segment('shin'+s,'root',kx,ky,kz,x,y,z,11);
        const toe=Math.atan2(clip[i+7]-clip[i+10],clip[i+11]-clip[i+8]);
        pose('foot'+s,'root',x,y,z,flat?1.68:knelt*1.25+w*clamp(toe,-.46,1.27),s*.15+dx*w*.56,0);
      }
    }
    function crawl(z,o,swipe,t){
      const a=cycle('crawl',o.travel);
      if(!a)return;
      // Reconstruct the prone rig from the elbows-and-knees crawl. Offset
      // the pelvis backwards to keep the collision centre under the ribs.
      const weight=o.walk;
      const hip=7.4+(a[1]-.31)*20*weight;
      const x=a[0]*19*weight,roll=.38*(a[16]-a[25]);
      const shift=-7.7;
      const root=bones.root;
      root.multiply(result.makeTranslation(0,0,shift));
      gait(a,hip,1,1,0,1,0,1);
      pose('hips','root',x,hip,0,1.36,0,roll);
      pose('torso','root',x,hip,-.64,1.48+roll*.32-.21*swipe,-a[9]*weight*.83,roll);
      pose('head','torso',0,19.8,-.16,-1.22+.11*sin(t*4.22)+swipe*.14,.15*sin(t*2.81));
      pose('maw','head',0,2.7,3,.18+swipe*.21);
      const width=z.type==='tank'?1.19:1;
      invRoot.copy(bones.root).invert();
      for(const s of sides){
        const k=s===1?15:24;
        v.set(8.4*s*width,16,0).applyMatrix4(bones.torso).applyMatrix4(invRoot);
        const ex=a[k+3]*27*width,ey=Math.max(2.14,a[k+4]*27),ez=a[k+5]*27;
        const tx=a[k+6]*27,ty=Math.max(2.28,a[k+7]*27)+(s>0?swipe*7:0),tz=a[k+8]*27+swipe*5;
        segment('arm'+s,'root',v.x,v.y,v.z,ex,ey,ez,12.88);
        segment('forearm'+s,'root',ex,ey,ez,tx,ty,tz,12.3);
      }
    }
    function anchors(id){return history.get(id)?.targets}
    function targetPoints(o){
      const a=o.targets??={head:new T.Vector3(),body:new T.Vector3(),legs:new T.Vector3()};
      a.head.set(0,4,1.38).applyMatrix4(bones.head);
      a.body.set(0,10,1.1).applyMatrix4(bones.torso);
      a.legs.set(0,-1.2,0).applyMatrix4(bones.shin1);
      v.set(0,-1.2,0).applyMatrix4(bones['shin-1']);
      a.legs.lerp(v,.5);
    }
    function survivor(p,o,t,preview,handed) {
      const down=o.down,dash=o.dash;
      const breath=sin(t*2.63+(p.slot||0)),step=o.step,run=o.walk*(1-down);
      const shotAge=max(0,(clock-o.shot)*.001);
      const recoil=(1-Math.exp(-shotAge*198))*Math.exp(-shotAge*16)*(o.kick||1);
      const settle=sin(shotAge*37)*Math.exp(-shotAge*12)*(o.kick||1);
      const load=!p.mounted&&p.reload?clamp(1-p.reload/(p.reloadMax||1.2)):0;
      const loading=smooth(load/.22)*smooth((1-load)/.19);
      const grab=smooth((load-.12)/.18)*smooth((.81-load)/.19);
      const extract=smooth((load-.21)/.16)*smooth((.65-load)/.15);
      const search=o.search,cast=o.cast<0?0:sin(PI*clamp((clock-o.cast)/460));
      const twist=sin(step)*run;
      const role=p.role||'assault',heavy=role==='guard';
      const hit=clamp(1-(clock-o.hit)/275)**2*(motion?1:.27);
      const clip=cycle(o.gait,o.travel);
      const stride=clip?run*(1-search)*(1-dash):0;
      const hip=28.84+stride*(clip?(clip[1]-.915)*19:0)+.24*breath-run*(1.42+abs(twist)*1.77)-5.8*dash-down*10-6*search;
      const slip=down*17;
      const heroScale=heavy?1.18:role==='medic'?1.095:1.128;
      pose('root',null,p.x+sin(o.yaw)*slip,(p.ground||0)+down*6.91,p.y+cos(o.yaw)*slip,down*-1.28,o.yaw,down*-.21,heroScale);
      legs(heavy?1.09:.95,hip,step,run*(1-dash*.5),o.dx,o.dz,0,search*.87+dash*.56);
      if(stride>0)gait(clip,hip,heavy?1.09:.95,stride,o.dx,o.dz);
      const lean=.118+.089*run+.34*dash+.56*search+.21*down-.078*recoil-.197*hit;
      pose('torso','root',twist*.71,hip,-1.2*recoil,lean,
        -.207*handed+.129*twist+.189*loading+.08*cast,.075*twist+.09*loading+.196*hit-.15*cast);
      pose('head','torso',0,20.76,1.64,-.035-lean*.47+loading*.324+.035*breath-.07*recoil,
        .19*handed+sin(t*1.71)*.087-.084*twist,.045*cos(t*1.92),heavy?.858:.794);
      pose('pack','torso',-.25*twist,10.94-.49*run*cos(step*2-.6),-6.08-.32*run,.055+twist*.058,.041*twist,.042*twist);
      if(role==='assault'){
        pose('tail','torso',-4.49,19.56,-4.03,-.62+run*.77+.09*sin(t*5.38),.68+.21*sin(t*4.1),.18);
        pose('tailEnd','tail',0,-1.73,-9.39,-.28+.24*sin(t*6.71-.92)+run*.32,.32*cos(t*5.02),.28*sin(t*3));
      }
      const lower=max(preview?.83*smooth((shotAge-.15)*2.8):0,down,search,.44*cast);
      const pitch=(1-lower)*blend((p.zone==='head'?-.051:p.zone==='legs'?.163:0),o.pitch||0,1-smooth((shotAge-.11)*5.5));
      const gx=(-3.22-.88*loading+.33*twist)*handed;
      const gy=hip+13.07+breath*.31-.29*run*cos(2*step)-2.5*lower+.79*recoil-1.93*dash;
      const gz=10.83-3.26*recoil+.82*lower-1.68*loading;
      const gun=pose('gun','root',gx,gy,gz,.017+pitch+.45*lower-recoil*.154-.063*settle-.71*loading+.45*dash,
        (lower*.71+.36*loading+.19*dash)*handed,(-.38*loading-.12*lower-.084*settle)*handed);
      pose('mag','gun',0,-extract*7.1,0,-extract*.32,0,extract*.07);
      if(p.mounted){
        o.spin=(o.spin||0)+Math.min(.8,(clock-(o.lastSpin||clock))*.018)*clamp(1-(clock-o.shot)/410);
        o.lastSpin=clock;
        pose('rotor','gun',0,.64,17,0,0,o.spin);
      }
      invRoot.copy(bones.root).invert();
      const model=Game.WEAPONS[p.weapon]?.model||role;
      for(const s of sides) {
        const front=s*handed>0;
        v.set(s*(heavy?10.21:8.92),16.22,.46).applyMatrix4(bones.torso);
        const ax=v.x,ay=v.y,az=v.z;
        const hand=front?(p.sidearm?1:model==='medic'?7.7:10.7):0;
        const reach=front?grab:0;
        const grip=pose('hand'+s,'gun',handed*(front?1:-.51), (o.skin?(front?.27:-1.71):-2.63)-reach*2.04-extract*6.34*reach,
          hand+(5.78-hand)*reach,reach*-.23,-s*reach*.28,-s*reach*.39);
        v.set(0,0,0).applyMatrix4(grip);
        const bx=v.x,by=v.y,bz=v.z;
        // Two-link IK with an outward elbow pole, solved in world space.
        const L=Math.hypot(bx-ax,by-ay,bz-az)||1,dx=(bx-ax)/L,dy=(by-ay)/L,dz=(bz-az)/L;
        const poleX=cos(o.yaw)*s*.58-sin(o.yaw)*.44,poleZ=-sin(o.yaw)*s*.58-cos(o.yaw)*.44;
        const proj=poleX*dx-dy+poleZ*dz;
        const hx=poleX-proj*dx,hy=-1-proj*dy,hz=poleZ-proj*dz;
        const k=sqrtKnee(L,11.62*heroScale)/max(.1,Math.hypot(hx,hy,hz));
        const ex=(ax+bx)*.5+hx*k,ey=(ay+by)*.5+hy*k,ez=(az+bz)*.5+hz*k;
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

    // A hit never moves the simulation capsule. Resolve its world direction
    // in the pelvis frame so the head, clavicles and feet can lag in sequence.
    function creature(z,o,t,dying) {
      if(z.vessel){
        pose('root',null,z.x,(z.ground||0)+1,z.y,0,0,0,(1+.05*sin(6*t))*clamp(1-dying));
        return;
      }
      const {type,lord,variant}=z,boss=type==='boss',tank=type==='tank',big=boss||tank;
      const runner=type==='fast',acid=type==='spitter',seed=Number(z.id)||0;
      const attack=dying?0:z.leaping?1:clamp(1-(clock-o.attack)/(big?540:340));
      const age=max(0,(clock-o.hit)*.001),power=(o.force||1)*(boss?.31:tank?.59:runner?1.12:1)*(motion?1:.19);
      const snap=age<.55?power*cos(age*18.5)*Math.exp(-age*7.6):0;
      const whip=age<.55?power*sin(age*26+.24)*Math.exp(-age*8.5)*(o.zone==='head'?1.5:1):0;
      const a=z.air?z.pushDir:o.dir??(-o.yaw-PI*.5),dx=cos(a),dz=sin(a);
      const side=dx*cos(o.yaw)-dz*sin(o.yaw),forward=dx*sin(o.yaw)+dz*cos(o.yaw);
      const phase=t*(lord===3?2.28:runner?5.3:big?2.8:3.47)+seed;
      const run=o.walk*(1-smooth(dying*4.6)),step=o.step,swing=sin(step)*run;
      const foot=abs(swing),drag=big||runner?0:max(0,-swing);
      const base=mutation[type].scale*(big?1.055:1.123)*(1+.024*(seed%4-1.5));
      // Buckle, pitch about the hip, then absorb the ground impact. A
      // second, short bounce is deliberately absent on reduced motion.
      const flight=dying&&o.blast>0,air=!!z.air&&!dying;
      const arc=clamp(dying*1.12/(.19+(o.blast||0)*.0019));
      const fold=smooth((dying-.04)*2.33),bounce=motion?sin(PI*clamp((dying-.47)*7))**2:0;
      const fall=(z.crawl&&!flight?0:1.53*fold)-.096*bounce;
      const progress=air?clamp(1-z.air/(z.airMax||.4)):0;
      const toss=air?sin(PI*progress):0;
      // The host clips the pelvis path at cover. Pivot the flying body
      // about the hips so rotating it cannot add another leg length.
      const tilt=fall+toss*.51+(flight?.79*sin(PI*arc):0);
      const pivot=(flight||air||dying&&o.blast===0)?(big?25:22)*base*sin(tilt):0;
      const slide=air?-pivot:dying&&o.blast!=null?o.blast*(1-(1-arc)**2)-pivot:
        (smooth(dying*2.43)*(9+12*power)+snap*2.3)*base;
      const liftOff=dying?(o.lift||0)*(1-arc)+(flight?sin(PI*arc)*min(34,o.blast*.36):0):z.lift||0;
      const height=(z.crawl&&!flight?0:big?12:8)*fold+1.45*bounce-32*smooth((dying-.76)/.24);
      const root=pose('root',null,z.x+dx*slide,(z.ground||0)+base*height+liftOff,z.y+dz*slide,0,o.yaw,0,base);
      if(dying||air){
        q.setFromAxisAngle(v.set(dz,0,-dx),tilt);
        result.makeRotationFromQuaternion(q);
        v.setFromMatrixPosition(root);
        root.premultiply(result).setPosition(v);
      }
      if(z.crawl&&clips&&!flight){
        crawl(z,o,attack,t);
        return;
      }
      const knelt=z.kneel?smooth((.74-z.kneel)*5.4):z.crawl?1:0;
      const forwardDrop=z.kneel?smooth((.33-z.kneel)*3.2):0;
      if(knelt&&!dying&&!air)invRoot.copy(root).invert();
      const clip=cycle(o.gait,o.travel);
      const weight=clip?run*(1-knelt)*(1-toss):0;
      const hip=blend((runner?21.5:big?25.12:23.22)-foot*(runner?2.6:1.38)-drag*2.45+
        sin(phase)*.47-abs(snap)*1.92-6.2*sin(PI*fold)-3.4*attack+
        (clip?weight*(clip[1]-.91)*19:0),12.5-4*forwardDrop,knelt);
      const width=boss?1.48:tank?1.34:1;
      legs(width,hip,step,run,0,1,big?3:runner?2:1,max(knelt,fold*.46));
      gait(clip,hip,width,weight,0,1,knelt);
      const wind=dying?0:z.wind||0;
      const lift=wind&&variant==='breaker'?clamp((1.9-wind)*1.6):0;
      const channel=wind&&(variant==='mender'||variant==='jammer'||variant==='siren'||lord===3);
      const brace=z.pinned?.44:channel?-.49:wind?acid?-.38:.32:0;
      const stance=lord===2?.43:lord===4?.064:lord===3?.09:big?.21:runner?.77:acid?.44:.39;
      const lean=blend(stance+brace-lift*.71+.073*cos(phase)+.14*drag+attack*(acid?.63:.39),.56+forwardDrop*.78,knelt);
      const sway=(runner?.18:big?.135:.22)*swing+(clip?weight*(clip[17]-clip[26])*.86:0);
      const rock=clip?clip[9]*19*weight:0;
      pose('torso','root',sway*4+side*snap*2+rock,hip,forward*snap*2.6,
        lean*(1-fold)+forward*snap*.41-.12*fold,sway+.08*sin(phase)+side*whip*.27+attack*.29,
        .09*swing-.163*drag+.05*sin(phase)-side*snap*.52+fold*.17);
      pose('head','torso',0,o.skin?(runner||big?16.25:19):big?17:18,o.skin?(big?5:runner?4:2.05):big?11:6.18,
        (-lean-.15)*(1-fold)+cos(phase)*.08+whip*.44*forward-.32*fold,
        sin(phase)*.14-.56*sway+side*whip*.41,.11*cos(.67*phase)+.13*drag-side*whip*.37,boss?1.18:1);
      pose('maw','head',0,2.7,3,.1+.085*sin(phase*1.8)+attack*.35+abs(whip)*.19+(channel?.42:0));
      if(lord>=3)pose('crown','torso',0,19,-10,.07*cos(phase),.12*sin(phase),.065*cos(phase*1.2));
      for(const s of sides) {
        if(lord===1)pose('brood'+s,'torso',s*12,16,-8,-.06+.16*sin(phase*1.35+s),s*(.11*sin(phase*1.1)-attack*.56),s*.1*cos(phase));
        const lead=s===(seed%2?1:-1);
        const reach=channel?-2.53:big?-.32-lift*2.47:runner?-.62:lead?-1.22:-.58;
        const lunge=attack*(lead?1.21:.38);
        const swingArm=-s*swing*(runner?1.14:big?.51:.42)-lunge;
        const arm=reach+swingArm-lean*.4+.17*sin(phase*.86+s)+snap*forward*.63-.57*knelt;
        const shoulder=o.skin?big?11:6.74:boss?17:tank?14.18:8.33;
        let upper=arm*(1-fold)-.17*fold;
        let roll=s*(.21+(channel?.63:0)+fold*.67+abs(whip)*.26)-side*snap*.37;
        let elbow=-.42-.24*cos(step)*s*run-.13*attack-.21*whip+fold*.21;
        if(clip&&!big&&!channel&&weight>.01){
          // Ease from the recorded stride into reach, contact and collapse.
          const i=s>0?15:24;
          const angle=Math.atan2(clip[i+2]-clip[i+5],clip[i+1]-clip[i+4]);
          const lower=Math.atan2(clip[i+5]-clip[i+8],clip[i+4]-clip[i+7]);
          const amount=weight*(runner?.66:.84)*(1-clamp(attack*1.6))*(1-fold);
          upper=blend(upper,angle-lean,amount);
          elbow=blend(elbow,Math.atan2(sin(lower-angle),cos(lower-angle)),amount);
          roll=blend(roll,s*.13+(clip[i+3]-clip[i])*2.17,amount);
        }
        if(knelt&&!dying&&!air){
          // Catch the weight on both palms before the first crawl stroke.
          // Work in the root frame so this also follows sloping ground.
          upper=blend(upper,-lean-.21-.64*forwardDrop,knelt);
          elbow=blend(elbow,-.57-.43*forwardDrop,knelt);
        }
        pose('arm'+s,'torso',shoulder*s,15.58,0,upper,s*(.15+.36*lunge),roll);
        pose('forearm'+s,'arm'+s,0,-12.88,0,elbow,-s*.18,-s*.15);
        if(knelt&&!dying&&!air){
          v.setFromMatrixPosition(bones['forearm'+s]).applyMatrix4(invRoot);
          const x=v.x,y=v.y,z=v.z;
          v.set(0,-12.3,0).applyMatrix4(bones['forearm'+s]).applyMatrix4(invRoot);
          if(v.y<3.7)segment('forearm'+s,'root',x,y,z,v.x,3.7,v.z,12.3);
        }
      }
    }

    function state(p,key) {
      let o=history.get(key);
      if(!o) {
        o={x:p.x,y:p.y,yaw:PI/2-(p.a||0),walk:0,dx:0,dz:1,step:(p.slot??(Number(p.id)||0))*2.41,
          shot:-1e4,cast:-1e4,search:0,dash:0,attack:-1e4,hit:-1e4,down:p.hp===0?1:0,initialSide:cos(p.a||0)<0?-1:1};
        history.set(key,o);
      }
      // An event may land during a long frame. Keep the first impact pose
      // visible even when snapshot delivery is slower than the animation.
      if(o.hit===o.seen)o.hit=max(o.hit,clock-24);
      if(o.shot===o.seen)o.shot=max(o.shot,clock-24);
      o.seen=clock;o.p=p;
      return o;
    }
    function animate(p,dt,preview) {
      if(p.connected===false)return;
      const key=p.profile?'c'+p.id:p.type?p.id:'p'+p.id;
      // Keep the weapon in profile on first view. Dragging should never swap hands.
      const o=state(p,key),handed=preview?o.initialSide:1;
      o.skin=skins?.get(p);
      const geometry=rig(p,preview,handed,o.skin);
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
      o.step+=min(1,d*PI/(stride*(p.type==='fast'?26:21)))+(moving&&!d?dt*(p.type?8:13):0);
      o.gait=p.crawl?'crawl':!p.type||p.type==='fast'?'run':p.type==='spitter'?'walk':'zombie';
      const clip=clips?.[o.gait];
      o.travel??=o.step/(2*PI);
      if(clip&&moving&&!p.air){
        const cycleLength=clip.stride*(p.type?30:34)*stride;
        o.travel+=d>.025?min(.21,d/cycleLength):dt*clip.fps/clip.frames.length;
      }
      o.x=p.x;o.y=p.y;
      const t=clock*.001;
      if(p.type)creature(p,o,t,0);
      else {
        o.down+=((p.hp===0?1:0)-o.down)*min(1,dt*12);
        o.dash+=((p.dashing?1:0)-o.dash)*(1-Math.exp(-dt*21));
        o.search+=((p.search?1:0)-o.search)*(1-Math.exp(-dt*8));
        if(p.profile){
          if(p.hitAt>0&&p.hitAt!==o.hitAt){o.hit=clock;o.hitAt=p.hitAt}
          escort(p,o,t);
        }else survivor(p,o,t,preview,handed);
      }
      // Keep silhouette colours readable under a four-person volley.
      const flash=clamp(1-(clock-o.hit)/82)*(p.type==='boss'?.14:.28);
      if(p.type&&!p.vessel)targetPoints(o);
      if(o.skin)skins.submit(o.skin,p,bones,preview,flash);
      submit(geometry,flash,0);
    }
    function event(e) {
      if(e.type==='kill'||e.type==='hit'||e.type==='deflect') {
        const o=history.get(e.target);
        if(!o)return;
        o.hit=clock;o.dir=e.pushDir??e.dir;o.force=e.force||.85;o.zone=e.zone;
        if(e.type==='kill'){
          corpses.push({...o,born:null,blast:e.blast,lift:e.lift});
          if(corpses.length>16)corpses.shift();
          history.delete(e.target);
        }
      } else if(e.type==='shot'&&e.weapon!=='turret') {
        const o=history.get('p'+e.by);
        if(o){
          o.shot=clock;o.kick=(e.force||1)*(motion?1:.35);
          o.pitch=e.h&&e.x2!=null?clamp(Math.atan2(45-e.h,max(60,Math.hypot(e.x2-e.x,e.y2-e.y))),-.27,.45):0;
        }
      } else if(e.type==='hurt') {
        const o=history.get(e.by);if(o)o.attack=clock;
        const victim=history.get('p'+e.target);if(victim)victim.hit=clock;
      } else if(['boost','turret','pulse','shield','tactic'].includes(e.type)){
        const o=history.get('p'+e.by);if(o)o.cast=clock;
      }
    }
    function upload(attribute,count) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0,count*attribute.itemSize);
      attribute.needsUpdate=true;
    }
    // Instanced bodies share one batch per surface. A whole-batch frustum
    // test cannot skip the other side of the port. Cull only the visual rig,
    // keeping a wide margin for extended arms, charge windups and shadows.
    const frustum=new T.Frustum(),bounds=new T.Sphere();
    function visible(z){
      bounds.radius=z.type==='boss'?210:118;
      bounds.center.set(z.x,(z.ground||0)+(z.type==='boss'?58:32),z.y);
      return frustum.intersectsSphere(bounds);
    }
    function update(s,id,t,dt,animateHits=true,camera=null) {
      motion=animateHits;
      organ.uniforms.pulse.value=motion?t*.0024:0;
      clock=t;
      dt=clamp(dt||.016,.001,.1);
      for(const b of batches.values())b.count=0;
      flashColor.setRGB(2.4,1.23,.65);
      for(const p of s.players)animate(p,dt,s.preview);
      for(const p of s.rivals||[])animate({...p,slot:4},dt,false);
      for(const p of s.station?.civilians||[])if(p.status!=='safe'&&p.status!=='lost')animate(p,dt,false);
      if(camera)frustum.setFromProjectionMatrix(result.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      for(const z of s.zombies||[])if(!camera||visible(z))animate(z,dt,s.preview);
      for(let i=corpses.length-1;i>=0;i--) {
        const o=corpses[i];
        if(o.born===null)o.born=o.hit=max(o.hit,clock-24);
        const age=(clock-o.born)/(o.p.type==='boss'?2060:1120);
        if(age>=1||age<0){corpses.splice(i,1);continue}
        const parts=rig(o.p,false,1,o.skin);
        creature(o.p,o,t*.001,age);
        if(o.skin){
          const headshot=motion&&o.zone==='head'&&o.p.type!=='boss'&&o.p.type!=='tank';
          skins.submit(o.skin,o.p,bones,s.preview,clamp(1-age*19)*.36,headshot?smooth(age*17):0);
        }
        submit(parts,clamp(1-age*19)*.36,smooth((age-.44)*1.9));
      }
      skins?.flush();
      for(const [key,o] of history)if(clock-o.seen>230)history.delete(key);
      for(const b of batches.values()) {
        const mesh=b.mesh;
        mesh.count=b.count;mesh.visible=!!b.count;
        if(!b.count)continue;
        mesh.material=b.shape==='ember'?organ:b.shape==='lamp'?lit:b.shape==='lens'?glass:
          metal.has(b.shape)?plate:soft.has(b.shape)?skin:s.preview?closeUp:solid;
        upload(mesh.instanceMatrix,b.count);
        upload(mesh.instanceColor,b.count);
      }
    }
    function reset() {
      history.clear();corpses.length=0;skins?.flush();
      for(const b of batches.values())if(b.mesh)b.mesh.count=0;
    }
    function dispose() {
      reset();
      for(const b of batches.values())if(b.mesh) {scene.remove(b.mesh);b.mesh.dispose()}
      skins?.dispose();batches.clear();rigs.clear();
      for(const g of Object.values(meshTypes))g.dispose();
      solid.dispose();organ.dispose();glass.dispose();plate.dispose();lit.dispose();closeUp.dispose();skin.dispose();
      paint.dispose();weave.dispose();tissue.dispose();
    }
    // The single-operator inspection scene can attach its flash to the live barrel.
    function muzzle(out,role,rotation) {
      rotation?.setFromRotationMatrix(result.extractRotation(bones.gun));
      return out.set(0,.56,lengths[role]+.55).applyMatrix4(bones.gun);
    }
    return {update,event,reset,dispose,muzzle,anchors};
  };
})();
