// Instanced mission equipment, rescue aircraft and combat effects.
;(function(){
'use strict';
globalThis.createEquipment=(T,scene,port)=>{
  const tau=2*Math.PI,root=new T.Object3D(),part=new T.Object3D(),matrix=new T.Matrix4(),tint=new T.Color();
  const gray=0x495760,steel=0x7d8a91,dark=0x141d28,jet=0x10151a,orange=0xe8772b,
    white=0xc3d3d6,glass=0x183c4d,cyan=0x65ebff,green=0x6affb0;
  const armor=new T.MeshStandardMaterial({roughness:.52,metalness:.24,flatShading:true});
  const on=new T.MeshBasicMaterial({toneMapped:false});
  const batches={};
  function batch(key,count,geom,material,lit=true){
    const mesh=new T.InstancedMesh(geom,material,count);
    mesh.count=0;mesh.visible=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.castShadow=lit;mesh.receiveShadow=lit;mesh.frustumCulled=false;
    scene.add(mesh);batches[key]=mesh;
  }
  const cube=new T.BoxGeometry();
  batch('box',660,cube,armor);batch('line',420,cube,on,false);
  batch('pipe',380,new T.CylinderGeometry(.5,.5,1,12),armor);
  batch('shadow',172,new T.PlaneGeometry(),new T.MeshBasicMaterial({
    map:port.halo,color:0x000307,transparent:true,depthWrite:false,opacity:.98,polygonOffset:true,polygonOffsetFactor:-2
  }),false);
  batches.shadow.renderOrder=1;
  batch('wash',100,new T.PlaneGeometry(),new T.MeshBasicMaterial({
    map:port.halo,transparent:true,blending:T.AdditiveBlending,depthWrite:false,opacity:.72
  }),false);
  // All deployables share one chamfered armour batch. The narrow top bevel
  // catches the key light, the lower one stays in shadow even on low settings.
  function casing(){
    const corners=[[.32,.5],[.5,.32],[.5,-.32],[.32,-.5],[-.32,-.5],[-.5,-.32],[-.5,.32],[-.32,.5]];
    const points=[],color=[],faces=[];
    let n=0;
    for(const [y,r,shade] of [[-.5,.85,.42],[-.3,1,.78],[.3,1,1],[.5,.88,1.18]]){
      for(const [x,z] of corners){
        points.push(x*r,y,z*r);color.push(shade,shade,shade);
        if(n>=8){
          const i=n-8,j=n%8===7?i-7:i+1;
          faces.push(i,j,j+8,i,j+8,n)
        }
        n++
      }
    }
    for(let i=1;i<7;i++)faces.push(0,i+1,i,24,i+24,i+25);
    const geom=new T.BufferGeometry();
    geom.setAttribute('position',new T.Float32BufferAttribute(points,3));
    geom.setAttribute('color',new T.Float32BufferAttribute(color,3));
    geom.setIndex(faces);geom.computeVertexNormals();
    return geom
  }
  batch('case',240,casing(),new T.MeshStandardMaterial({
    vertexColors:true,flatShading:true,roughness:.55,metalness:.31
  }));
  function start(x,y,z,a=0,rx=0,rz=0,scale=1){
    root.position.set(x,y,z);root.rotation.set(rx,a,rz,'YXZ');root.scale.setScalar(scale);root.updateMatrix()
  }
  const flat=()=>0;
  let surface=flat;
  function onGround(x,z,a=0){
    // Orient the contact plane to the tangent of the local ramp.
    const dx=(surface(x+5,z)-surface(x-5,z))*.1,dz=(surface(x,z+5)-surface(x,z-5))*.1;
    const c=Math.cos(a),s=Math.sin(a);
    start(x,surface(x,z),z,a,-Math.atan(dz*c+dx*s),Math.atan(dx*c-dz*s))
  }
  function shape(kind,x,y,z,w,h,d,c,ry=0,rz=0,rx=0){
    const mesh=batches[kind],i=mesh.count;
    if(i>=mesh.instanceMatrix.count)return;
    part.position.set(x,y,z);part.rotation.set(rx,ry,rz,'YXZ');part.scale.set(w,h,d);part.updateMatrix();
    mesh.setMatrixAt(i,matrix.multiplyMatrices(root.matrix,part.matrix));mesh.setColorAt(i,tint.setHex(c));mesh.count++
  }
  const box=(...a)=>shape('box',...a),light=(...a)=>shape('line',...a),pipe=(...a)=>shape('pipe',...a);
  const shadow=(x,z,w,d)=>shape('shadow',x,.55,z,w,d,1,0xffffff,0,0,-Math.PI/2);
  const spill=(x,z,w,d,col)=>shape('wash',x,.8,z,w,d,1,col,0,0,-Math.PI/2);
  // The shell, glazing, handrails and engine nacelles share a single draw.
  // Cross sections run from the tail to the nose in the aircraft's local +Z.
  function rescueHull(){
    const pos=[],col=[],axis=new T.Vector3(0,1,0),v=new T.Vector3();
    const amber=0xff8022,paint=0xe1ddd1,navy=0x213041,lip=0x9bacb5,red=0xbb361d;
    const face=(c,...points)=>{
      tint.setHex(c);
      for(let i=1;i<points.length-1;i++){
        pos.push(...points[0],...points[i],...points[i+1]);
        for(let j=0;j<3;j++)col.push(tint.r,tint.g,tint.b);
      }
    };
    function stamp(geo,c){
      part.updateMatrix();tint.setHex(c);
      const p=geo.attributes.position,ind=geo.index;
      for(let i=0;i<(ind?ind.count:p.count);i++){
        v.fromBufferAttribute(p,ind?ind.getX(i):i).applyMatrix4(part.matrix);
        pos.push(v.x,v.y,v.z);col.push(tint.r,tint.g,tint.b)
      }
    }
    function plate(x,y,z,w,h,d,c,ry=0,rz=0,rx=0){
      part.position.set(x,y,z);part.rotation.set(rx,ry,rz,'YXZ');
      part.scale.set(w,h,d);stamp(cube,c)
    }
    const tube=new T.CylinderGeometry(.5,.5,1,10);
    function rod(a,b,w,c){
      const d=v.fromArray(a).sub(part.position.fromArray(b));
      part.position.addScaledVector(d,.5);
      part.scale.set(w,d.length(),w);part.quaternion.setFromUnitVectors(axis,d.normalize());
      stamp(tube,c)
    }
    // A bevelled body with broad, sloping windshields and a dark keel.
    const sections=[
      [-39,7,14,-5],[-26,21,17,-15],[-16,24,18,-18],[19,24,18,-18],
      [33,22,16,-17],[50,16,3,-15],[57,9,-3,-11]
    ];
    const rings=sections.map(([z,r,top,base])=>{
      const h=top-base;
      return [[-r*.68,top,z],[r*.68,top,z],[r,top-h*.21,z],[r,base+h*.16,z],
        [r*.68,base,z],[-r*.68,base,z],[-r,base+h*.16,z],[-r,top-h*.21,z]]
    });
    for(let i=1;i<rings.length;i++){
      const a=rings[i-1],b=rings[i];
      for(let j=0;j<8;j++){
        const k=(j+1)%8;
        let c=[paint,paint,orange,navy,dark,navy,orange,paint][j];
        if(i===5&&[0,1,7].includes(j))c=glass;
        if(i===6)c=j===4?dark:amber;
        face(c,a[j],a[k],b[k],b[j])
      }
    }
    face(dark,...rings[0]);face(orange,...rings.at(-1));
    for(const s of [-1,1]){
      // Cockpit frame, window reflections, wiper, steps and side hatch.
      const side=(x,...points)=>points.map(([y,z])=>[s*x,y,z]);
      face(0x2f7187,[s*.51,16.24,33],[s*14.64,16.24,33],[s*10.72,3.32,50],[s*.51,3.32,50]);
      face(0x87b5bb,[s*8,16.38,33],[s*14.5,16.38,33],[s*11.9,7.13,45],[s*11.2,7.13,45]);
      rod([s*15,16,33],[s*11,3,50],1.32,navy);
      rod([s*15,16,33],[s*22,9.3,33],1.2,navy);
      rod([s*11,3,50],[s*16,-.8,50],1.32,navy);
      rod([s*16,-.8,50],[s*22,9.3,33],1.32,navy);
      rod([s*2,3.6,50],[s*9.6,10.7,41],.52,jet);
      rod([s*8,8.88,43.8],[s*11.8,13.36,37.8],.72,jet);
      face(jet,[s*24.2,10.5,19],[s*22.3,9.3,33],[s*16.3,-.53,50],
        [s*17.92,-5.77,45],[s*22.3,-6,33],[s*24.2,-6,19]);
      face(0x315669,[s*24.38,9.6,20],[s*22.54,8.51,32],[s*22.54,-4.9,32],[s*24.38,-4.9,20]);
      face(0x284e61,[s*22.42,8.7,33],[s*16.52,-.68,49],[s*18.24,-4.71,44.84],[s*22.42,-4.71,33]);
      rod([s*22.45,9.3,33],[s*22.45,-5.76,33],1.12,navy);
      rod([s*24.17,10.3,19],[s*24.17,-11,19],.86,navy);
      rod([s*23.35,-8.31,24],[s*23.86,-8.31,20.4],1.03,steel);
      rod([s*22,-8.15,33],[s*17.25,-8.15,46.7],.71,red);
      rod([s*24,-6.17,19],[s*22,-6.17,33],.82,paint);
      plate(s*24.1,-1.82,1.34,1.14,25.44,34.4,dark);
      plate(s*24.77,-1.87,1.34,.67,24.08,33.05,paint);
      plate(s*25.17,-9.81,1.34,.42,7.41,33.08,orange);
      plate(s*25.57,-11.2,1.34,.34,1.1,33.08,amber);
      plate(s*25.64,-4.67,13,.81,1.4,4.9,navy);
      plate(s*25.82,11.12,.37,1.4,1.33,41.25,steel);
      for(const z of [-6.6,8]){
        plate(s*25.36,3.2,z,.76,11.81,13.2,jet);
        plate(s*25.81,3.2,z,.41,10.22,11.54,glass);
        face(0x356d86,...side(26.07,[8.31,z-5.44],[8.31,z+5.6],[5.24,z+5.6],[.81,z-5.44]));
        face(0x6796a7,...side(26.15,[8.31,z-4.56],[8.31,z-.89],[6.58,z+.21],[6.1,z-3.36]));
      }
      // The aircraft number is actual paint geometry so it survives offline builds.
      const numeral=(y,z,h,d)=>plate(s*25.58,y,z,.37,h,d,dark);
      numeral(-6.21,s*8.2,1.26,4.55);numeral(-12.08,s*8.2,1.26,4.55);
      for(const j of [-1,1])numeral(-9.18,s*(8.2+j*1.85),6.91,1.31);
      numeral(-6.21,s*2,1.26,4.55);numeral(-9.14,s*.38,6.87,1.45);
      for(let i=0;i<3;i++)plate(s*25.62,-9.1,-s*(5+i*3.1),.46,5.56,1.5,paint,0,0,s*.34);
      for(const z of [-15.7,18])for(const y of [-11.6,-4.2,2.8,9])
        plate(s*25.4,y,z,.49,.58,.58,lip);
      // Recessed engine intakes, turbine cowls and discoloured exhaust rims.
      const x=s*12;
      rod([x,18.09,-26],[x,18.09,14],16.26,navy);
      rod([x,18.09,-20],[x,18.09,11],16.65,steel);
      rod([x,18.09,-18],[x,18.09,8],16.87,paint);
      rod([x,18.09,14],[x,18.09,15.5],14.08,lip);
      rod([x,18.09,15.5],[x,18.09,15.85],12,jet);
      for(let j=-2;j<=2;j++)plate(x+j*1.92,18,16,.64,10.14,.65,gray);
      rod([x,18,-25],[x,18,-34],13.32,dark);
      rod([x,18,-31],[x,18,-35],13.62,0x937357);
      rod([x,18,-35],[x,18,-35.56],11.75,jet);
      for(let i=0;i<5;i++)plate(s*20.32,19,-15.6+i*2.68,.74,5.45,1.61,dark,0,0,.16);
      // Skid shoes, tie rods, grab handles and side navigation pylons.
      for(const z of [-17,20]){
        rod([s*12,-14,z],[s*19,-29,z],2.34,steel);
        rod([s*17.4,-26,z],[s*19,-29,z],2.8,jet);
        rod([s*23.74,-12,z],[s*27,-17,z],1.18,steel)
      }
      rod([s*27,-17,-17],[s*27,-17,20],1.54,gray);
      rod([s*19,-29,-33],[s*19,-29,31],3.25,dark);
      rod([s*19,-29,31],[s*19,-26,39],3.25,dark);
      rod([s*19,-26,39],[s*19,-24,41],3.25,amber);
      plate(s*25,-5.32,-22,19,3.56,8,navy);
      plate(s*32.7,-5.11,-22,3.6,4.21,8.2,amber);
      plate(s*23.78,-2,-20,1.18,14.5,5,red);
      // The tapering tail boom carries high-contrast hazard bands.
      face(navy,[s*11,13,-30],[s*4,21,-110],[s*4,13,-110],[s*11,-7,-30]);
      face(orange,[s*11.12,6,-30],[s*4.11,18.7,-110],[s*4.11,16.3,-110],[s*11.12,.85,-30]);
      for(let j=0;j<3;j++){
        const z=-77+j*5;
        const stripe=(d,f)=>[s*(11.32+(30+d)*.0875),-7-.25*(30+d)+f*(20+.15*(30+d)),d];
        face(paint,stripe(z,0),stripe(z+2.31,0),stripe(z-.62,1),stripe(z-2.93,1));
      }
      face(orange,...side(3,[14,-119],[44,-126],[44,-114],[19,-101],[8,-108]));
      face(paint,...side(3.21,[33,-124],[37,-125],[37,-110.27],[33,-108.15]));
      plate(s*12,15.5,-97,24,2,10,steel);
      plate(s*24.5,15.5,-97,3,2.23,10.1,amber)
    }
    rod([0,16.1,33],[0,3.1,50],1.68,navy);
    rod([-15,16.1,33],[15,16.1,33],1.3,navy);
    rod([-11,3.25,50],[11,3.25,50],1.32,navy);
    plate(0,-6,57.3,15,3.78,1.6,dark);
    for(let i=-2;i<=2;i++)plate(i*2.6,-6,58.21,.89,3.8,.41,steel);
    plate(0,-16,40,12,7,8,navy);
    rod([0,-17,40],[0,-20,44],7.34,gray);
    rod([0,-20,44],[0,-20.5,44.5],6.33,jet);
    for(const x of [-7,7]){
      plate(x,-18.52,-2,8,1.6,27,navy);
      for(let j=0;j<5;j++)plate(x,-19.39,-12+j*2.41,6.22,.58,1.48,jet);
      rod([x,-18,15],[x,-21,15],2.4,steel)
    }
    rod([0,17,8],[0,30,8],8,steel);rod([0,28,8],[0,37,8],5,dark);
    rod([0,35,8],[0,38,8],13,steel);rod([0,38,8],[0,40,8],7.5,amber);
    for(const s of [-1,1]){
      rod([s*3,27,8],[s*5,35,8],1.14,lip);
      rod([0,27,8+3*s],[0,35,8+5*s],1.14,lip)
    }
    face(steel,[-11,13,-30],[11,13,-30],[4,21,-110],[-4,21,-110]);
    face(dark,[-11,-7,-30],[11,-7,-30],[4,13,-110],[-4,13,-110]);
    plate(0,29,-114,5.94,32,11,orange,0,0,-.47);
    plate(0,44,-120,6.13,1.88,12,navy);
    rod([-4,27,-114],[7,27,-114],5,gray);
    tube.dispose();
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(col,3));
    geometry.computeVertexNormals();
    const hull=new T.Mesh(geometry,new T.MeshStandardMaterial({
      vertexColors:true,side:T.DoubleSide,roughness:.58,metalness:.21,flatShading:true
    }));
    hull.castShadow=hull.receiveShadow=true;
    hull.matrixAutoUpdate=false;hull.visible=false;hull.name='Rescue 07';
    scene.add(hull);return hull
  }
  const hull=rescueHull(),point=new T.Vector3(),ground=new T.Vector3(),up=new T.Vector3(0,1,0);
  batch('blur',12,new T.RingGeometry(.13,1,20,1,-.49,.53),new T.MeshBasicMaterial({
    color:0x17232b,side:T.DoubleSide,transparent:true,depthWrite:false,opacity:.17
  }),false);
  batch('dust',80,new T.PlaneGeometry(),new T.MeshBasicMaterial({
    map:port.halo,side:T.DoubleSide,transparent:true,depthWrite:false,opacity:.54
  }),false);
  // A tapered, translucent shaft aims from the gimbal at a point on the apron.
  const cone=new T.CylinderGeometry(2.3,1,1,20,1,true),rgba=[];
  const vertices=cone.attributes.position;
  for(let i=0;i<vertices.count;i++){
    const top=vertices.getY(i)>0;
    if(!top)vertices.setXYZ(i,vertices.getX(i)*36,-.5,vertices.getZ(i)*36);
    rgba.push(1,.82,.57,top?.15:.025)
  }
  cone.setAttribute('color',new T.Float32BufferAttribute(rgba,4));
  const beam=new T.Mesh(cone,new T.MeshBasicMaterial({
    transparent:true,vertexColors:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide
  }));
  beam.visible=false;scene.add(beam);
  function downwash(x,z,y,t,cinema){
    const strength=Math.min(1,Math.max(0,(180-y)/95));
    if(!strength)return;
    const count=cinema?80:42;
    batches.dust.material.opacity=strength*(cinema?.61:.39);
    for(let i=0;i<count;i++){
      const f=(t*(.73+.09*(i%5))+i*.731)%1,a=i*2.4+f*f*.46;
      const r=38+f*116+8*Math.sin(i*1.74),life=Math.sin(f*Math.PI);
      const px=x+r*Math.sin(a),pz=z+r*Math.cos(a);
      const rise=life*(9+i%11*2.8),radius=(65+i%4*13)*life;
      shape('dust',px,rise,pz,radius*1.42,radius*.8,1,i%3?0xa79c90:0xd5b795,a,-.13,.36);
      if(i%2===1){
        const k=life*strength;
        box(px,rise*1.34,pz,2.8*k,.43*k,1.72*k,i%7?0xc3b6a1:orange,a,t*9+i,t*7)
      }
    }
  }
  function helicopter(x,y,z,angle,t,scale,pitch=.04+.03*Math.cos(t*1.8),bank=-.035,cinema=false){
    start(x,y,z,angle,pitch,bank,scale);
    hull.matrix.copy(root.matrix);hull.matrixWorldNeedsUpdate=true;hull.visible=true;
    const lamp=(lx,ly,lz,r,col,intensity)=>{
      point.set(lx,ly,lz).applyMatrix4(root.matrix);
      port.glow.point(point.x,point.y,point.z,r*scale,col,intensity)
    };
    const flash=Math.pow(Math.max(0,Math.cos(t*6.2)),12);
    light(0,45,-120,4.12,2.94,4.41,0xff462d);
    lamp(0,46,-120,31+52*flash,0xff3f22,.9+flash);
    for(const s of [-1,1]){
      const color=s===1?0xff3825:0x4dff99;
      light(s*34.46,-4.8,-22,2.8,2.6,5.4,color);
      lamp(s*35,-4.8,-22,38,color,1);
      light(s*24.3,16.7,-97,3,1.41,6.2,0xffcb61);
      light(s*12,-6.6,54.8,4.5,1.52,1.68,0xffe8bb,s*.63);
      lamp(s*12,-6.6,55.7,21,0xffd397,.71);
      light(s*12,18,-35.7,4.7,4.7,.34,0xff8333);
      lamp(s*12,18,-36.3,19,0xff7d32,.68+.16*Math.sin(t*34))
    }
    // Blurred sectors follow the actual blade angles on both rotor axes.
    for(let i=0;i<4;i++){
      const a=t*19+i*tau/4,sa=Math.sin(a),ca=Math.cos(a);
      shape('blur',0,36,8,103,103,1,white,a-Math.PI/2,0,-Math.PI/2);
      box(sa*9,36,8+ca*9,2.6,2.2,11,steel,a);
      box(sa*57.5,36,8+ca*57.5,6.24,1.07,91,jet,a);
      box(sa*95,36,8+ca*95,6.31,1.15,3.53,orange,a);
      box(sa*102,36,8+ca*102,6.32,1.16,2.26,white,a);
      const b=t*33+i*tau/4;
      shape('blur',7,27,-114,18,18,1,white,Math.PI/2,b+Math.PI/2);
      box(7,27+Math.cos(b)*9,-114+Math.sin(b)*9,1.51,18,3.11,jet,0,0,b);
      box(7,27+Math.cos(b)*16.5,-114+Math.sin(b)*16.5,1.63,3,3.19,orange,0,0,b)
    }
    pipe(8,27,-114,4,3,4,steel,0,Math.PI/2);
    light(0,-20.7,45,5.88,1.2,5.5,0xfff7de,0,0,.74);
    lamp(0,-21,45.75,54,0xffdda5,1.25);
    ground.set(x+Math.sin(angle)*(.46*y+52),1,z+Math.cos(angle)*(.46*y+52));
    beam.visible=true;
    beam.position.lerpVectors(point,ground,.5);
    beam.scale.set(scale,point.distanceTo(ground),scale);
    beam.quaternion.setFromUnitVectors(up,point.sub(ground).normalize());
    beam.material.opacity=cinema?Math.min(1,Math.max(0,(220-y)/94)):.67;
    start(0,0,0);
    if(beam.material.opacity>0)spill(ground.x,ground.z,179,163,0xffce91);
    if(cinema)shadow(x,z,258,215);
    if(cinema||scale>1)downwash(x,z,y,t,cinema)
  }
  function ambulance(exit,t){
    // Open the rear towards the approach chevrons. Keep the landing point clear.
    const x=exit.x,z=exit.y-50,paint=0xe9e5ce,red=0xcf3a24;
    onGround(x,z);
    shadow(0,0,105,160);
    box(0,10,0,47,10,91,dark);
    box(0,16,-30,46,13,35,paint);
    box(0,25,-25,43,18,18,glass,0,0,-.27);
    box(0,35,-22,45,3,17,paint);
    box(0,14,-48,24,7,2,dark);
    for(let i=0;i<3;i++)box(0,12+2*i,-49,22,1,1,steel);
    // Interior bay and boarding step.
    box(0,14,14,51,4,62,steel);
    box(0,10,48,39,3,9,dark);
    light(0,11,52,35,1,1,green);
    box(0,27,-14,49,26,4,dark);
    box(0,28,-11,17,12,3,glass);
    box(0,41,14,52,5,63,paint);
    box(0,43,14,37,2,58,0xeff1de);
    box(0,44.3,13,25,1,9,red);box(0,44.4,13,9,1,25,red);
    for(const side of [-1,1]){
      for(const axle of [-32,30]){
        pipe(side*23,9,axle,18,7,18,jet,0,Math.PI/2);
        pipe(side*27,9,axle,10,1,10,steel,0,Math.PI/2)
      }
      light(side*18,16,-48,9,4,2,0xffeca4);
      box(side*25,26,-26,6,6,3,dark);
      box(side*23,27,14,5,27,62,paint);
      box(side*23,22,14,6,7,62,red);
      box(side*23,32,5,6,8,24,glass);
      box(side*16,19,10,9,6,40,0x46958a);
      light(side*23,18,45,4,6,2,0xff381e);
      // Reflective stripes and the narrow panes of the swung-out doors.
      for(const [y,h,w,col] of [[27,25,3,paint],[22,6,3.5,red],[33,8,4,glass]]){
        box(side*33,y,50,w,h,h===8?13:20,col,side*1.1)
      }
      const pulse=Math.sin(t*8)*side>.1,beacon=side===1?0x5affff:0xff432a;
      for(const end of [-13,40]){
        box(side*15,44,end,18,2,6,dark);
        light(side*15,46,end,16,3,5,pulse?beacon:0x304d5a);
      }
      if(pulse)port.glow.point(x+side*15,47+surface(x,z),z+40,71,beacon,.84)
    }
    light(0,39,45,32,2,3,green);
    spill(0,58,100,104,0x35dc8b);
    port.glow.point(x,27+surface(x,z),z+47,68,green,.9)
  }
  function cache(chest,t){
    const {x,y,tier,progress=0}=chest,brass=0xffb635,trim=0x352323;
    const glint=tier===3?0xe3a5ff:tier===2?0x75efff:0xffd37f;
    onGround(x,y);
    shadow(0,0,85,60);spill(0,0,93,83,0xff9307);
    box(0,10,0,45,17,28,brass);box(0,3,0,46,5,29,dark);
    box(0,17,0,45,5,29,trim);
    light(0,18,0,44,3,28,glint);
    const angle=progress*1.25,dy=Math.sin(angle),dz=Math.cos(angle);
    function lid(dx,height,w,h,depth,col){
      box(dx,21+14*dy+height*dz,-14+14*dz-height*dy,w,h,depth,col,0,0,-angle)
    }
    lid(0,0,46,6,30,brass);
    lid(0,3,19,1.6,19,trim);
    for(let i=1;i<=tier;i++){
      light((i-(tier+1)/2)*5,21+14*dy+4*dz,-14+14*dz-4*dy,3,1,11,glint,0,0,-angle)
    }
    for(const side of [-1,1]){
      box(side*16,9,0,5,15,30,dark);box(side*23,10,0,3,9,13,dark);
      box(side*16,13,16,5,7,2,steel);lid(side*16,0,5,7,31,dark)
    }
    box(0,12,15,15,10,3,jet);light(0,12,17,9,3,1,glint);
    port.glow.point(x,27+surface(x,y),y,57,0xffb419,.86+Math.sin(4*t)*.15)
  }
  function quayLights(b,t){
    // The rescue craft and floating pontoons are permanent district meshes.
    // Light the gangway and animate the muster lane only while boarding.
    const x=b.x,z=Terrain.H;
    onGround(x,z);
    for(const side of [-1,1]){
      box(54*side,13,-18,9,26,9,dark);
      light(54*side,23,-18,10,8,10,green);
      for(let i=0;i<6;i++){
        const lamp=1+(i+Math.floor(t*5))%6;
        light(side*47,1,-42-i*19,4,2,11,lamp>4?green:0x287459);
      }
      port.glow.point(x+side*54,surface(x,z)+27,z-18,58,green,.76);
    }
    for(let i=0;i<8;i++){
      light(i*10-35,1.3,-25,7,2,8,i<Math.ceil(b.progress*8)?green:0x405859);
    }
    start(x-78,-62,z+25,.12,.36);
    box(0,0,0,42,5,80,dark);
    for(let i=0;i<9;i++)box(0,3,i*8-32,38,2,6,steel);
    for(const side of [-1,1])light(side*20,4,0,1,2,79,green);
    port.glow.point(x+52,10,z+98,97,green,.73+.37*Math.sin(t*5));
  }
  function fieldCase(d,t){
    const {x,y,item}=d,{type,tier}=Raid.items[item.key];
    const gun=type==='gun',w=gun?39:tier===4?30:23;
    const col=[0,0xbed6d4,0x75edb0,0x80c5ff,0xffb832][tier];
    onGround(x,y,Math.sin(x+y)*.42);
    shadow(0,0,1.7*w,31);
    spill(0,0,w*1.37,33,col);
    box(0,4,0,w,8,16,tier===4?0x8a581f:dark);
    box(0,9,0,w+1,4,16,tier===1?0x466057:gray);
    for(const side of [-1,1]){
      box(side*(w/2-4),6,0,3,12,17,jet);
      light(side*(w/2-4),7,9,3,4,1,col);
    }
    light(0,11.5,0,w*.45,1,2,col);
    if(type==='supply')light(0,11.5,0,2,1,9,col);
    if(tier===4)port.glow.point(x,surface(x,y)+16,y,52,col,.84+.18*Math.sin(t*4));
  }
  function beacon(obj,kind,t){
    const {x,y:z,label}=obj;
    onGround(x,z);
    shadow(0,0,85,55);
    const color=obj.contested?0xff4c39:obj.cooldown?0x838383:obj.done||obj.calling?green:cyan;
    spill(0,0,84,84,color);
    if(kind==='battery'&&label==='电池'){
      const y=12+Math.sin(t*3)*3;
      box(0,y,0,24,18,15,orange);box(0,y+10,0,15,3,5,dark);
      for(const i of [-1,1])box(9*i,y,0,4,20,16,dark);
      light(0,y,0,9,20,16,0xfbe565);port.glow.point(x,surface(x,z)+y+9,z,44,0xffd145);return
    }
    if(kind==='rescue'){
      // Red rescue stretcher, silver rails and a wounded worker in hazard gear.
      box(0,8,0,31,6,58,orange);
      for(const a of [-1,1])box(17*a,10,0,3,4,72,steel);
      box(0,16,-19,16,14,16,gray);box(0,19,-21,18,11,14,orange);
      box(0,16,1,23,12,23,cyan);
      for(const a of [-1,1])box(6*a,14,21,9,10,15,dark);
      const dy=45+Math.sin(t*3)*3;light(0,dy,0,20,6,7,green);light(0,dy,0,6,20,7,green);
      return;
    }
    if(kind==='scan'){
      for(const i of [-1,0,1]){
        pipe(i*16,13,0,13,26,13,dark);light(i*16,23,0,11,13,11,i<obj.samples-1?green:orange)
      }
      box(0,4,0,58,6,23,steel);light(0,34,0,52,3,6,green,t*3);return
    }
    if(kind==='escort'&&label==='无人车'){
      box(0,12,0,44,16,38,gray);box(0,20,0,33,6,33,orange);
      for(const i of [-1,1]){
        box(0,7,19*i,51,15,10,dark);
        for(let j=-2;j<=2;j++)pipe(j*9,7,24*i,8,2,8,steel,0,0,Math.PI/2);
        light(20*i,15,0,6,3,27,cyan)
      }
      pipe(0,25,0,17,7,17,steel);light(0,29,0,4,3,15,green,t*6);
      box(-13,34,7,2,29,2,dark);
    }else if(kind==='extract'||label==='终点'){
      for(let j=0;j<8;j++){
        const a=j*tau/8,u=Math.cos(a)*obj.r,v=Math.sin(a)*obj.r;
        onGround(x+u,z+v);box(0,2,0,10,5,10,dark);light(0,6,0,7,4,7,color);port.glow.point(x+u,9+surface(x+u,z+v),z+v,38,color)
      }
    }else{
      box(0,11,0,35,22,25,steel);box(0,14,0,30,14,27,dark);
      light(0,15,0,21,6,28,color);box(-9,31,0,4,42,4,dark);
      for(let i=0;i<3;i++)box(-9,47+i*6,0,28-i*6,2,2,steel,-.42);
      light(-9,60,0,5,4,5,color);
      port.glow.point(x-9,60+surface(x,z),z,45,color,.82+.18*Math.sin(t*6))
    }
  }
  // +X is forward. Feet follow the local ramp. Telescopic heads stay plumb,
  // keeping emitter coordinates identical to those used by the effect passes.
  const panel=(...a)=>shape('case',...a),sides=[-1,1];
  const brass=0xd18a39,alloy=0xa6b5ba,slate=0x344958,ink=0x101923,yellow=0xffab34;
  const ease=(t,d)=>{
    const u=Math.max(0,Math.min(1,t/d));
    return u*u*(3-2*u)
  };
  const stand=new T.Matrix4(),spin=new T.Matrix4();
  function footplate(f,w,d,col){
    onGround(f.x,f.y);
    shadow(0,0,w,d);spill(0,0,w*.75,d*.75,col);
    stand.copy(root.matrix);
    return root.position.y
  }
  function pivot(a){
    root.matrix.multiplyMatrices(stand,spin.makeRotationY(a))
  }
  function sentry(s,f,t){
    const age=8-f.ttl,y=footplate(f,101,89,0x134047);
    let shot;
    for(let i=(s.events?.length||0)-1;i>=0;i--){
      const e=s.events[i];
      if(e.weapon==='turret'&&!e.remote&&e.by===f.by&&e.id>f.id){shot=e;break}
    }
    // Use the actual projectile event to kick the breech. Track only the
    // target acquired by the simulation until it fires its next round.
    const dt=shot?Math.max(0,s.t-shot.t):1;
    const kick=t?5*ease(dt,.038)*Math.exp(-Math.max(0,dt-.038)*20):0;
    let a=f.a;
    if(t&&shot){
      const q=s.zombies.find(o=>o.id===shot.target);
      if(q){
        const d=Math.atan2(q.y-f.y,q.x-f.x)-a;
        a+=Math.atan2(Math.sin(d),Math.cos(d))*ease(dt-.04,.12)
      }
    }
    const legs=t?ease(age,.28)*ease(f.ttl,.23):1;
    const reach=16+16*legs;
    for(let j=0;j<4;j++){
      pivot(.68+tau*j/4);
      const tilt=Math.atan2(-10,reach-7);
      panel((reach+7)/2,10,0,Math.hypot(10,reach-7),7,8,slate,0,tilt);
      pipe((reach+7)/2,13.4,0,2.5,Math.hypot(10,reach-7),2.5,alloy,0,tilt-Math.PI/2);
      panel(reach,3,0,12,6,11,ink);
      panel(reach,6,0,10,3,9,brass);
      pipe(reach-1,7,0,4,10,4,gray,0,0,Math.PI/2);
      shadow(reach,0,28,19)
    }
    // The cannon can fire on its first and last deployed tick. Never lower it
    // mid-shot, even when the rest of the chassis is still unfolding.
    const lift=t&&!shot?ease(age,.3)*ease(f.ttl,.2):1;
    const h=20+15*lift;
    start(f.x,y,f.y,-a);
    pipe(0,5,0,27,10,27,ink);
    pipe(0,10,0,29,4,29,slate);
    pipe(0,12,0,24,2,24,brass);
    pipe(0,(h-6)/2+5,0,15,h-14,15,steel);
    pipe(0,h-11,0,27,6,27,jet);
    pipe(0,h-7,0,25,3,25,steel);
    // A coaxial rail rides on a bearing. The muzzle is 43 ahead and 35 up.
    panel(-3,h,0,29,15,20,slate);
    panel(-2-kick,h+6,0,26,4,15,steel);
    panel(12,h,0,10,12,14,jet);
    pipe(26-kick,h,0,5.5,30,5.5,ink,0,Math.PI/2);
    pipe(20-kick,h,0,8,15,8,steel,0,Math.PI/2);
    for(let j=0;j<4;j++)pipe(17.5-kick+j*2.6,h,0,8.6,1.4,8.6,jet,0,Math.PI/2);
    pipe(38-kick,h,0,8,8,8,gray,0,Math.PI/2);
    pipe(41-kick,h,0,8.5,2,8.5,brass,0,Math.PI/2);
    pipe(42-kick,h,0,6,2,6,jet,0,Math.PI/2);
    for(const sign of sides){
      panel(2,h,sign*11,19,15,4,0x7b919b,0,0,sign*.22);
      box(3,h+1,sign*13,8,3,1,ink);
      light(4,h+1,sign*13.6,5,1.35,1,cyan);
      box(-3,h+7,sign*9,5,2,4,yellow);
    }
    // Belt box, visible brass links and a stabilised rangefinder.
    panel(-11,h-1,12,15,17,10,0x716149);
    panel(-11,h+7,12,16,4,11,0xc79442);
    for(let j=0;j<5;j++)pipe(-16+j*2.5,h+9.3,10,1.75,8,1.75,0xffc063,0,0,Math.PI/2);
    panel(-8,h+11,0,13,7,13,ink);
    panel(-8,h+14,0,15,2.5,14,alloy);
    light(-1.3,h+11,0,1,3.6,8,cyan);
    light(-8,h+15.4,0,6,.65,3,cyan);
    for(let j=0;j<3;j++)box(1+j*2.7-kick,h+8,0,1.5,1,9,jet);
    pipe(-12,h+8,-9,1.3,21,1.3,jet);
    light(-12,h+19,-9,2,2,2,shot?yellow:cyan);
    port.glow.point(f.x,y+h+12,f.y,26,0x5cd9ff,.5)
  }
  function arcTrap(f,t){
    const y=footplate(f,93,68,0x00457b),age=8-f.ttl;
    const open=t?ease(age,.26)*ease(f.ttl,.28):1;
    panel(0,5,0,46,10,21,ink);
    panel(0,10,0,48,5,19,steel);
    panel(0,14,0,18,9,19,slate);
    for(let j=-1;j<=1;j++)light(j*4,18.6,0,2,.7,9,cyan);
    for(const k of sides){
      panel(0,5,k*(10+8*open),25,7,6,slate);
      for(let j=-1;j<=1;j++)box(j*7,5,k*(10+8*open),2.5,7.5,6.45,brass,0,-.32);
      panel(0,4,k*10,14,5,17,jet);
      shadow(0,k*15,39,22);
    }
    start(f.x,y,f.y);
    for(const k of sides){
      // Ribbed ceramic insulators with a conducting cap at (±17,43,0).
      const x=17*k,h=29+14*open;
      pipe(x,13,0,17,9,17,ink);
      pipe(x,17,0,18,4,18,brass);
      pipe(x,(h+17)/2,0,8,h-17,8,steel);
      for(let j=0;j<4;j++){
        const q=19+(h-23)*j/4;
        pipe(x,q,0,14-j*.5,1.9,14-j*.5,0x154870);
        light(x,q+1.1,0,8.4,1.2,8.4,cyan)
      }
      pipe(x,h-4,0,14,4,14,jet);
      pipe(x,h-1,0,11,3,11,alloy);
      pipe(x,h+1,0,6,2,6,brass);
      light(x,h+2.2,0,4,.8,4,0xe5ffff);
      panel(x+k*6,16,0,4,18,15,slate,0,k*.23*open);
      box(x+k*4,24,0,4,2,12,yellow);
      port.glow.point(f.x+x,y+h,f.y,35,0x42dcff,.82+.14*Math.sin(t*12))
    }
  }
  function relay(f,t){
    const y=footplate(f,78,72,0x155542),age=6-f.ttl;
    const open=t?ease(age,.31)*ease(f.ttl,.22):1;
    for(let j=0;j<3;j++){
      pivot(tau*j/3+.22);
      const r=12+10*open;
      panel(r/2,8,0,r,6,6,slate,0,-.42);
      panel(r,3,0,12,5,9,ink);
      panel(r,6,0,7,3,7,alloy);
      shadow(r,0,20,21)
    }
    start(f.x,y,f.y);
    pipe(0,9,0,25,13,25,0x1c433f);
    pipe(0,14,0,26,4,26,alloy);
    pipe(0,17,0,22,3,22,jet);
    const h=30+18*open;
    pipe(0,(h+11)/2,0,8,h-17,8,steel);
    pipe(0,21,0,16,6,16,0x177868);
    pipe(0,25,0,13,3,13,brass);
    for(let k=0;k<4;k++){
      const a=k*tau/4;
      light(Math.cos(a)*5,(h+16)/2,Math.sin(a)*5,2,h-26,2,green)
    }
    // A rising split waveguide rotates about the stationary +48 lens.
    const yaw=t?age*3:0;
    start(f.x,y,f.y,yaw);
    pipe(0,h-7,0,14,8,14,jet);
    pipe(0,h-3,0,17,3,17,alloy);
    pipe(0,h-1,0,13,2,13,0x259577);
    light(0,h,0,8,1,8,0xacffdf);
    for(const k of sides){
      const dx=k*(8+10*open);
      panel(dx*.5,h-9,0,Math.abs(dx),4,5,gray);
      panel(dx,h-6,0,6,17,13,0x367b6c,0,-k*.24);
      for(const sign of sides)light(dx,h-6,sign*6.5,2,10,1,green,0,-k*.24);
      panel(dx+k*2,h+1.5,0,7,4,14,alloy,0,-k*.24);
      light(dx+k*2,h+3.6,0,4,1,8,green,0,-k*.24);
      port.glow.point(f.x+Math.cos(yaw)*dx,y+h,f.y-Math.sin(yaw)*dx,17,green,.65);
    }
    port.glow.point(f.x,y+h,f.y,49,0x56ffbb,.79+.16*Math.cos(t*6))
  }
  function ram(f,t){
    const y=footplate(f,104,104,0x7d330a),age=6-f.ttl;
    const open=t?ease(age,.24)*ease(f.ttl,.23):1;
    // Impacts at elapsed times 0, 2 and 4 s. Charge the next stroke only
    // when the simulation will actually send another repulse.
    const phase=age%2,impact=t?1-ease(phase,.28):0;
    const charge=t&&age<4?ease(phase-1.46,.54):0;
    for(let j=0;j<4;j++){
      pivot(j*tau/4+.57);
      const r=22+13*open+4*impact;
      panel(r/2,8,0,r,8,9,jet,0,-.19);
      panel(r*.5,12,0,r*.78,4,7,steel,0,-.16);
      pipe(r-4,8,0,8,16,8,ink,0,0,Math.PI/2);
      panel(r,5,0,15,9,19,slate);
      panel(r-1,10,0,13,6,20,brass,0,-.26);
      for(const k of sides)box(r-1,13,k*4,11,1,3,ink,.18,-.26);
      const top=11+5*open;
      panel(r+4,top,0,5,16+5*open,15,slate,0,-.24);
      panel(r+6,top+6,0,7,4,17,ink,0,-.24);
      light(r+6,top+8+3*open,0,3,1.6,12,yellow,0,-.24);
      for(const k of sides)box(r+4.5,top,k*7.5,3,10,1.5,brass,0,-.24);
      shadow(r,0,34,28)
    }
    start(f.x,y,f.y);
    const h=23+10*charge-7*impact;
    pipe(0,8,0,34,16,34,ink);
    pipe(0,12,0,35,6,35,brass);
    pipe(0,(h+12)/2,0,21,h-12,21,alloy);
    pipe(0,h-4,0,26,5,26,jet);
    pipe(0,h,0,30,5,30,steel);
    pipe(0,h+3,0,23,2,23,ink);
    pipe(0,h+5,0,15,3,15,brass);
    light(0,h+7,0,10,1,10,yellow);
    port.glow.point(f.x,y+h+7,f.y,51,0xff9023,.48+charge*.61+impact*.85)
  }
  let lastTime=0;
  function begin(){
    hull.visible=beam.visible=false;
    for(const mesh of Object.values(batches))mesh.count=0;
  }
  function finish(){
    for(const mesh of Object.values(batches)){
      mesh.visible=mesh.count>0;
      if(!mesh.visible)continue;
      for(const attr of [mesh.instanceMatrix,mesh.instanceColor]){
        attr.clearUpdateRanges();attr.addUpdateRange(0,mesh.count*attr.itemSize);
        attr.needsUpdate=true
      }
    }
  }
  function update(s,t,preview){
    lastTime=t;begin();
    surface=!preview&&Charts.large(s)?Terrain.height:flat;
    for(const p of s.players)if(p.connected!==false){onGround(p.x,p.y);shadow(0,0,82,62)}
    for(const p of s.rivals||[]){onGround(p.x,p.y);shadow(0,0,82,62)}
    for(const z of s.zombies){onGround(z.x,z.y);shadow(0,0,z.r*4.8,z.r*3.2)}
    if(preview){
      helicopter(420+Math.sin(t*.35)*81,126+Math.sin(t)*12,8,-1.32,t,.82);
      for(const [x,z] of [[522,698],[682,711],[728,658],[513,611],[655,553]]){
        start(x,0,z,.21);box(0,10,0,39,20,25,gray);box(0,19,0,40,4,26,steel);
        for(const h of [-1,1])box(12*h,11,0,4,22,27,dark);
        light(0,15,13,9,2,1,orange);shadow(0,0,85,55)
      }
    }else{
      for(const d of s.drops){
        onGround(d.x,d.y,.13);
        const y=9+Math.sin(t*3+d.id)*2;
        shadow(0,0,48,40);spill(0,0,64,56,green);
        box(0,y,0,24,14,18,0x20705d);box(0,y+5,0,25,4,19,0x47b58c);
        light(0,y+7.4,0,13,1,4,white);light(0,y+7.5,0,4,1,13,white);
        light(0,y,9,4,12,1,white);light(0,y,9,13,4,1,white);
        port.glow.point(d.x,11+surface(d.x,d.y),d.y,39,green,.56)
      }
      for(const f of s.fields)if(f.type==='turret')sentry(s,f,t);
      for(const f of s.gadgets||[]){
        if(f.type==='arc')arcTrap(f,t);
        else if(f.type==='decoy')relay(f,t);
        else if(f.type==='shock')ram(f,t)
      }
      const node=s.station;
      for(const chest of s.chests||[])cache(chest,t);
      if(s.boat)quayLights(s.boat,t);
      if(s.port){
        for(const e of s.port.exits){
          if(!s.players.some(p=>Math.abs(p.x-e.x)<1100&&Math.abs(p.y-e.y)<745))continue;
          beacon(e,'extract',t);
          if(e.id===2)quayLights(e,t);
          else if(e.id===1&&e.calling){
            const x=e.x-62,z=e.y-140,alt=229-e.progress*143+Math.sin(t*2)*3;
            onGround(x,z);shadow(0,0,250,188);helicopter(x,alt,z,-.98,t,1.12);
          }else if(e.id===3){
            // Freight platform, counterweight rails and a pulsing cage light.
            onGround(e.x+145,e.y);
            box(0,3,0,69,7,114,steel);
            for(let i=-4;i<=4;i++)box(0,7,i*11,66,1.4,4,gray);
            for(const sign of [-1,1]){
              box(20,52,55*sign,11,106,11,dark);
              box(20,46,55*sign,13,6,13,orange);
              light(20,107,55*sign,10,4,10,e.contested?0xff4c39:green);
              for(const h of [20,47])box(0,h,55*sign,67,4,4,orange);
            }
            box(20,95,0,11,8,114,dark);
            light(20,89,0,7,3,53,white);
          }
        }
      }else if(node?.civilians&&node.exit){
        ambulance(node.exit,t);
        for(const p of node.civilians)if(p.status!=='lost'&&p.status!=='safe'){
          onGround(p.x,p.y);shadow(0,0,64,48)
        }
      }else if(node&&!node.early&&!['loot','siege','hunt','camp'].includes(node.kind)){
        beacon(node,node.kind,t);
        if(node.aux)beacon(node.aux,node.kind,t);
        if(node.carrier!=null){
          const p=s.players.find(q=>q.id===node.carrier);
          if(p){start(p.x-9,42+surface(p.x,p.y),p.y+4);box(0,0,0,13,16,12,orange);light(0,0,0,14,8,13,0xffe359)}
        }
        if(node.kind==='extract'){
          const arrival=Math.min(1,node.progress*2),x=node.x-75+(1-arrival)*680,
            z=node.y-162,alt=245-163*node.progress+Math.sin(t*1.6)*5;
          onGround(x,z);shadow(0,0,250,188);
          helicopter(x,alt,z,-.98,t,1.12)
        }
      }
      // Keep mission equipment first in the instance pool. Remote items have
      // map markers and only need a physical case when a player is close.
      for(const d of s.raidDrops||[])if(s.players.some(p=>p.connected&&
        Math.abs(p.x-d.x)<850&&Math.abs(p.y-d.y)<680))fieldCase(d,t);
    }
    finish()
  }
  // Start at the same hover point as the end of extraction. The final bank
  // clears the floodlights and carries the aircraft over the dock cranes.
  const departure=new T.CatmullRomCurve3([
    new T.Vector3(525,82,263),new T.Vector3(501,125,280),new T.Vector3(388,194,322),
    new T.Vector3(203,248,246),new T.Vector3(57,325,-140)
  ]);
  const center=new T.Vector3();
  function finale(seconds){
    surface=flat;begin();
    const u=Math.max(0,Math.min(1,seconds/3.6)),arc=Math.sin(Math.PI*u);
    const turn=u*u*(3-2*u);
    departure.getPoint(u,center);
    const heading=-.98-1.82*turn*turn;
    const pitch=.04+.129*arc,bank=-.035+.37*arc*arc;
    helicopter(center.x,center.y,center.z,heading,lastTime+seconds,1.12,pitch,bank,true);
    finish();
    return center
  }
  return {update,finale}
};
})();
