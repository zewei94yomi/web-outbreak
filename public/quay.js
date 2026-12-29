// Share the battle WebGL context. A screen-aligned photograph sits behind
// a physical rain volume, drifting cinders and light scattered by the flare.
;(function(){
  'use strict';
  window.createQuay=function(T,renderer,low){
    const image=new Image();image.src=document.getElementById('quay').src;
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(45,1,.1,100);
    const poster=new T.Texture(image);
    poster.colorSpace=T.SRGBColorSpace;
    poster.minFilter=T.LinearFilter;poster.generateMipmaps=false;
    scene.background=poster;
    const root=new T.Group();scene.add(root);
    const torch=new T.PointLight(0xff4c19,18,19,1.5);
    const sky=new T.DirectionalLight(0xa1c6cc,1.65);sky.position.set(2,5,-2);
    root.add(torch,sky,new T.AmbientLight(0x58696a,.7));
    const drops=low?460:1040;
    const water=new T.InstancedMesh(new T.BoxGeometry(.007,1,.007),
      new T.MeshStandardMaterial({transparent:true,opacity:.26,roughness:.29,metalness:.23,depthWrite:false}),drops);
    water.frustumCulled=false;root.add(water);
    const sparkCount=low?86:170;
    const sparks=new T.InstancedMesh(new T.OctahedronGeometry(.014),
      new T.MeshBasicMaterial({color:0xff8330,transparent:true,blending:T.AdditiveBlending,depthWrite:false}),sparkCount);
    sparks.frustumCulled=false;root.add(sparks);
    const haze=new T.Sprite(new T.SpriteMaterial({map:glow(),transparent:true,opacity:.27,color:0xff5b16,
      depthTest:false,blending:T.AdditiveBlending}));
    root.add(haze);
    const dummy=new T.Object3D();
    const rnd=()=>Math.random();
    const pool=Array.from({length:drops},()=>[rnd(),rnd(),rnd(),rnd()]);
    const pointer={x:0,y:0};
    document.getElementById('home').addEventListener('pointermove',e=>{
      pointer.x=e.clientX/innerWidth-.5;pointer.y=e.clientY/innerHeight-.5;
    },{passive:true});
    function glow(){
      const disk=document.createElement('canvas');disk.width=disk.height=128;
      const g=disk.getContext('2d'),light=g.createRadialGradient(64,64,0,64,64,64);
      light.addColorStop(0,'#fffe');light.addColorStop(.25,'#fff7');light.addColorStop(1,'#fff0');
      g.fillStyle=light;g.fillRect(0,0,128,128);
      return new T.CanvasTexture(disk);
    }
    let ready=false;
    return function draw(w,h,time,motion){
      if(!image.complete||!image.naturalWidth)return false;
      if(!ready){poster.needsUpdate=true;ready=true}
      const ratio=w/h,imageRatio=image.naturalWidth/image.naturalHeight;
      camera.aspect=ratio;camera.updateProjectionMatrix();
      const u=Math.min(1,ratio/imageRatio),v=Math.min(1,imageRatio/ratio);
      poster.repeat.set(u,v);poster.offset.set((1-u)*(ratio<1.1?.69:.64),(1-v)*.65);
      const dx=(.397-poster.offset.x)/u,dy=(.404-poster.offset.y)/v;
      const t=motion?time*.001:0;
      const flareX=(dx-.5)*16.57*ratio,flareY=(dy-.5)*16.57;
      torch.position.set(flareX,flareY,-20);haze.position.copy(torch.position);
      haze.scale.set(5,4,1);
      const flicker=.85+.08*Math.sin(t*13)+.045*Math.cos(t*24);
      torch.intensity=20*flicker;haze.material.opacity=.28*flicker;
      root.position.x+=((motion?pointer.x*.41:0)-root.position.x)*.045;
      root.position.y+=((motion?-pointer.y*.15:0)-root.position.y)*.045;
      for(let i=0;i<drops;i++){
        const [a,b,c,d]=pool[i];
        const z=3+22*c;
        const y=(b+t*(.48+.47*d)*23/z)%1;
        dummy.position.set(((a-.5)*1.1*ratio-.085*y)*z,(.47-.94*y)*z,-z);
        dummy.rotation.set(.02,.06,-.097);
        dummy.scale.set(.61,.076+.18*d,.61);dummy.updateMatrix();
        water.setMatrixAt(i,dummy.matrix);
      }
      water.instanceMatrix.needsUpdate=true;
      for(let i=0;i<sparkCount;i++){
        const [a,b,c,d]=pool[i],life=(b+t*(.11+.2*d))%1;
        const height=life*(.5+5.4*c);
        dummy.position.set(flareX+.36*(a-.5)+height*(.25+a*.52)+Math.sin(t*2.1+i)*life*.31,
          flareY+height,-20+life*(a-.4)*7);
        dummy.scale.setScalar((1-life)*(.36+1.2*d));dummy.scale.y*=1.7;
        dummy.rotation.set(t+i,i,a-t*.7);dummy.updateMatrix();sparks.setMatrixAt(i,dummy.matrix);
      }
      sparks.instanceMatrix.needsUpdate=true;
      water.visible=sparks.visible=motion;
      renderer.render(scene,camera);
      return true;
    };
  };
})();
