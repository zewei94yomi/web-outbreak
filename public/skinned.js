// Only the local, preprocessed GLBs in models/ use this layout. Each shape
// draws an entire crowd in one call, including an identical shadow pass.
// Loading is asynchronous. Actors keep a complete procedural fallback.
;(function(){
  'use strict';
  const T=globalThis.THREE;
  if(!T||typeof document==='undefined')return;
  const loaded=new Map();
  const names=['assault','walker','medic','guard','engineer','clerk','carrier','fiend'];
  async function texture(bytes,srgb){
    const image=new Image();
    const url=URL.createObjectURL(new Blob([bytes],{type:'image/jpeg'}));
    try{
      image.src=url;await image.decode();
      const t=new T.Texture(image);
      if(srgb)t.colorSpace=T.SRGBColorSpace;
      t.flipY=false;t.needsUpdate=true;
      return t;
    }finally{URL.revokeObjectURL(url)}
  }
  async function read(name){
    let data;
    const encoded=globalThis.DOCK_MODELS?.[name];
    if(encoded){
      const bin=atob(encoded),bytes=new Uint8Array(bin.length);
      for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
      data=bytes.buffer;
    }else{
      const response=await fetch('models/'+name+'.glb?v=14.0.0',{priority:['assault','walker'].includes(name)?'high':'low'});
      if(!response.ok)throw Error(response.status);
      data=await response.arrayBuffer();
    }
    const head=new DataView(data),size=head.getUint32(12,true),offset=28+size;
    if(head.getUint32(0,true)!==0x46546c67||head.getUint32(8,true)!==data.byteLength)throw Error('Incomplete GLB');
    const g=JSON.parse(new TextDecoder().decode(new Uint8Array(data,20,size)));
    const mesh=g.meshes[0],prim=mesh.primitives[0];
    function view(i){
      const v=g.bufferViews[i];return new Uint8Array(data,offset+v.byteOffset,v.byteLength);
    }
    function accessor(i){
      const a=g.accessors[i],v=view(a.bufferView);
      const type=({5126:Float32Array,5123:Uint16Array,5121:Uint8Array})[a.componentType];
      return new type(data,v.byteOffset,v.byteLength/type.BYTES_PER_ELEMENT);
    }
    const attrs={};
    for(const [source,key] of Object.entries({POSITION:'position',NORMAL:'normal',TEXCOORD_0:'uv',JOINTS_0:'dockJoints',WEIGHTS_0:'dockWeights'})){
      const i=prim.attributes[source],a=g.accessors[i];
      attrs[key]=[accessor(i),Number(a.type.at(-1)),!!a.normalized];
    }
    const inverse=accessor(g.skins[0].inverseBindMatrices);
    const bind=g.skins[0].joints.map((_,i)=>new T.Vector3().fromArray(inverse,i*16+12).negate());
    const aim=new T.Vector3(0,-1,0);
    const align=bind.map((point,i)=>{
      if(![5,6,8,9,11,12,14,15].includes(i))return;
      const dir=bind[i+1].clone().sub(point),length=dir.length();
      const rotation=new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromUnitVectors(dir.normalize(),aim));
      return {length,rotation};
    });
    const [map,orm,normal]=await Promise.all(g.images.map((m,i)=>texture(view(m.bufferView),i===0)));
    loaded.set(name,{attrs,bind,align,indices:accessor(prim.indices),crowd:accessor(mesh.extras.crowd),map,orm,normal});
  }
  for(const name of names)read(name).catch(err=>console.warn('3D 资源暂不可用，已启用备用模型',name,err));
  const skinHeader=`
    uniform sampler2D dockPose;
    attribute float dockRow;
    attribute vec4 dockJoints, dockWeights;
    mat4 dockBone(float id){
      float u=(id*4.+.5)/68.;
      return mat4(texture2D(dockPose,vec2(u,dockRow)),
        texture2D(dockPose,vec2(u+1./68.,dockRow)),
        texture2D(dockPose,vec2(u+2./68.,dockRow)),
        texture2D(dockPose,vec2(u+3./68.,dockRow)));
    }
    mat4 dockBlend(){
      mat4 m=dockBone(dockJoints.x)*dockWeights.x;
      if(dockWeights.y>.0)m+=dockBone(dockJoints.y)*dockWeights.y;
      if(dockWeights.z>.0)m+=dockBone(dockJoints.z)*dockWeights.z;
      if(dockWeights.w>.0)m+=dockBone(dockJoints.w)*dockWeights.w;
      return m;
    }
  `;
  // Dirt is sampled in bind space. It cannot swim across a moving body.
  const surface=`
    vec3 p=dockRest;
    float stain=texture2D(roughnessMap,p.xy*1.35+p.z*.65).g;
    float grain=texture2D(roughnessMap,p.yz*2.76+p.x).g;
    float grit=clamp(.81-stain*.35+grain*.47,.35,1.18);
    diffuseColor.rgb*=grit*mix(.55,1.,smoothstep(.0,.28,p.y));
    #ifdef DOCK_INFECTED
      float cell=fract(sin(dot(floor(p.xy*200.+p.z*128.),vec2(7.132,25.777)))*1102.);
      float mottled=sin(43.*p.y+sin(47.*p.x+6.*grain)+54.*p.z+3.*stain)+sin(27.*p.x+55.*p.y+7.*grain);
      mottled+=cell*.86-.57+.29*sin(p.z*233.+p.x*450.);
      float damage=smoothstep(.87,1.73,mottled+grain*.21);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.21,.014,.013)*(.3+.53*grain),damage*.86);
    #endif
    #ifdef DOCK_MEDIC
      if(p.y>.85||p.y<.79){
        vec3 snow=vec3(dot(diffuseColor.rgb,vec3(.27,.62,.11)))*vec3(1.23,1.53,1.61);
        diffuseColor.rgb=mix(diffuseColor.rgb,snow,.86);
      }
    #endif
    #ifdef DOCK_INFECTED
      float neck=smoothstep(.786,.897,p.y+grain*.033);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.105,.0035,.008)*(.41+grain),neck*dockHit.w);
    #endif
    diffuseColor.rgb+=dockHit.rgb;
  `;
  function createBatch(scene,name,source,close,capacity){
    const geometry=new T.InstancedBufferGeometry();
    for(const [key,params] of Object.entries(source.attrs))geometry.setAttribute(key,new T.BufferAttribute(...params));
    geometry.setIndex(new T.BufferAttribute(close?source.indices:source.crowd,1));
    const rows=new Float32Array(capacity),impact=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4);
    for(let i=0;i<capacity;i++)rows[i]=(i+.5)/capacity;
    geometry.setAttribute('dockRow',new T.InstancedBufferAttribute(rows,1));
    geometry.setAttribute('dockImpact',impact.setUsage(T.DynamicDrawUsage));
    const array=new Float32Array(17*16*capacity);
    const tex=new T.DataTexture(array,68,capacity,T.RGBAFormat,T.FloatType);
    tex.magFilter=tex.minFilter=T.NearestFilter;
    tex.generateMipmaps=false;tex.needsUpdate=true;
    const infected=['walker','clerk','carrier','fiend'].includes(name);
    const mat=new T.MeshStandardMaterial({map:source.map,normalMap:source.normal,
      roughnessMap:source.orm,metalnessMap:source.orm,roughness:.95,metalness:.28});
    const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking});
    mat.normalScale.setScalar(close?.9:.65);
    mat.color.setScalar(infected?.93:1.2);
    mat.defines={...(infected?{DOCK_INFECTED:1}:{}),...(name==='medic'?{DOCK_MEDIC:1}:{})};
    const vary='varying vec3 dockRest; varying vec4 dockHit;\n';
    for(const material of [mat,depth]){
      material.onBeforeCompile=shader=>{
        shader.uniforms.dockPose={value:tex};
        const lit=material===mat;
        shader.vertexShader=skinHeader+(lit?vary+'attribute vec4 dockImpact;\n':'')+shader.vertexShader
          .replace('void main() {','void main() {\nmat4 dockTransform=dockBlend();')
          .replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\nobjectNormal=mat3(dockTransform)*objectNormal;')
          .replace('#include <begin_vertex>', 'vec3 transformed=(dockTransform*vec4(position,1.)).xyz;'+
            (lit?'dockRest=position;dockHit=dockImpact;':''));
        if(lit)shader.fragmentShader=vary+shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\n'+surface);
      };
      material.customProgramCacheKey=()=>material===mat?'dockBody':'dockDepth';
    }
    const mesh=new T.Mesh(geometry,mat);
    mesh.name='Dock · '+name;mesh.customDepthMaterial=depth;
    mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;
    scene.add(mesh);
    return {geometry,mesh,impact,tex,array,capacity,n:0,dispose(){
      scene.remove(mesh);geometry.dispose();mat.dispose();tex.dispose();depth.dispose();
    }};
  }
  const choose=p=>p.profile||p.vessel?null:!p.type?p.role||'assault':p.type==='normal'?
    ['walker','clerk','carrier'][Math.abs(Number(p.id)||0)%3]:p.type==='spitter'?'carrier':'fiend';
  globalThis.createDockSkins=function(scene){
    const batches=new Map(),a=new T.Matrix4(),b=new T.Matrix4(),scale=new T.Vector3(),shift=new T.Vector3();
    function submit(name,p,bones,preview,flash,rupture=0){
      const rig=loaded.get(name);
      const close=preview||p.type==='boss'||(!p.type&&p.slot!==4),key=name+Number(close);
      let batch=batches.get(key);
      if(!batch||batch.n===batch.capacity){
        const old=batch;
        batch=createBatch(scene,name,rig,close,old?old.capacity*2:close?2:16);
        batches.set(key,batch);
        if(old){
          batch.array.set(old.array);batch.impact.array.set(old.impact.array);
          batch.n=old.n;old.dispose();
        }
      }
      const row=batch.n++,unit=p.type?54:59;
      const wide=p.type==='boss'?1.55:p.type==='tank'?1.39:p.role==='guard'?1.09:1;
      const bulk=p.type==='boss'?1.43:p.type==='tank'?1.28:1;
      function emit(i,matrix){
        shift.copy(rig.bind[i]).negate();
        a.makeTranslation(shift.x,shift.y,shift.z).premultiply(matrix);
        a.toArray(batch.array,(row*17+i)*16);
      }
      // Joint transforms are world space. The hip and thorax have separate
      // bases, so equipment, exposed wounds and weapon sockets remain rigid.
      for(let i=0;i<5;i++){
        const root=i<2?bones.hips:i<4?bones.torso:bones.head;
        const rest=i===4?rig.bind[4]:rig.bind[0];
        b.copy(root);
        if(i===4){
          // Keep the base of the neck closed as the upper profile collapses.
          if(rupture)b.multiply(a.makeTranslation(0,-1.86*rupture,-1.2*rupture));
          b.scale(scale.setScalar(p.type?1-.89*rupture:p.role==='guard'?1.28:1.31));
        }
        b.scale(scale.set(unit*wide,unit,unit*wide));
        if(i!==4)shift.copy(rig.bind[i]).sub(rest).applyMatrix4(b);
        else shift.setFromMatrixPosition(b);
        b.setPosition(shift);
        emit(i,b);
      }
      for(const s of [1,-1]){
        const i=s>0?5:11;
        function limb(index,m,length){
          const {rotation,length:rest}=rig.align[index];
          const breadth=unit*wide*bulk;
          b.copy(m).scale(scale.set(breadth,length/rest,breadth)).multiply(rotation);
          emit(index,b);
        }
        limb(i,bones['arm'+s],p.type?12.88:10.3);
        const fore=bones['forearm'+s],reach=p.type?12.3:11.2;
        limb(i+1,fore,reach);
        shift.set(0,-reach,0).applyMatrix4(fore);
        b.setPosition(shift);emit(i+2,b);
        limb(i+3,bones['thigh'+s],12);
        limb(i+4,bones['shin'+s],11);
        b.copy(bones['foot'+s]).scale(scale.set(unit*wide,unit,unit));
        emit(i+5,b);
      }
      batch.impact.setXYZW(row,flash,flash*.32,flash*.11,rupture);
    }
    function flush(){
      for(const batch of batches.values()){
        batch.mesh.visible=batch.n>0;batch.geometry.instanceCount=batch.n;
        if(batch.n){batch.tex.needsUpdate=true;batch.impact.needsUpdate=true}
        batch.n=0;
      }
    }
    return {get(p){const n=choose(p);return loaded.has(n)?n:null},submit,flush,
      dispose(){for(const b of batches.values())b.dispose();batches.clear()}};
  };
})();
