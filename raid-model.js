// Dock 07 quartermaster. One inspectable mesh per material, one on-demand
// renderer while the bench is open. Inventory thumbnails work without GL.
;(function(){
  'use strict';
  const palettes={
    lynx:[0xb49769,0x826342,0xd4bb88],
    saw:[0x74795d,0x464b3e,0x9ca47e],
    rail:[0x697d81,0x35454e,0xb6ced4],
    frag:[0xb77834,0x66462f,0xe9a247],
    nova:[0x8c4231,0x452924,0xcd6245]
  };
  function build(T,item){
    const gun=item.key,mods=item.mods||[];
    const [coat,shade,edge]=palettes[gun]||palettes.lynx;
    const black=0x101519,dark=0x353d43,steel=0x59656d,polished=0x94a1ae,brass=0xe7ae52,blue=0x59ceef;
    const bins=new Map(),object=new T.Group();
    const matrix=new T.Matrix4(),quat=new T.Quaternion(),unit=new T.Vector3(1,1,1),pos=new T.Vector3();
    function apply(mesh,c,x=0,y=0,z=0,rx=0,ry=0,rz=0){
      quat.setFromEuler(new T.Euler(rx,ry,rz));
      mesh.applyMatrix4(matrix.compose(pos.set(x,y,z),quat,unit));
      if(!bins.has(c))bins.set(c,{positions:[],normals:[]});
      const bin=bins.get(c),a=mesh.attributes;
      for(let i=0,n=mesh.index?mesh.index.count:a.position.count;i<n;i++){
        const k=(mesh.index?mesh.index.getX(i):i)*3;
        const p=a.position.array,b=a.normal.array;
        bin.positions.push(p[k],p[k+1],p[k+2]);
        bin.normals.push(b[k],b[k+1],b[k+2]);
      }
      mesh.dispose();
    }
    function plate(c,xy,depth,z=0,b=.02){
      const shape=new T.Shape();
      shape.moveTo(xy[0],xy[1]);
      for(let i=2;i<xy.length;i+=2)shape.lineTo(xy[i],xy[i+1]);
      shape.closePath();
      b=Math.min(b,depth*.22);
      const geo=new T.ExtrudeGeometry(shape,{depth:depth-2*b,bevelEnabled:b>0,bevelThickness:b,bevelSize:b,bevelSegments:1,curveSegments:2});
      apply(geo,c,0,0,z-depth/2+b);
    }
    function block(c,x,y,z,w,h,d,rz=0){
      apply(new T.BoxGeometry(w,h,d),c,x,y,z,0,0,rz);
    }
    const rad=Math.PI/2;
    function tube(c,x,y,z,r,len,dir='x',sides=16){
      apply(new T.CylinderGeometry(r,r,len,sides),c,x,y,z,dir==='z'?rad:0,0,dir==='x'?rad:0);
    }
    function both(fn){fn(1);fn(-1)}
    function bolt(x,y,z,r=.05){
      both(s=>{
        tube(black,x,y,z*s,r*1.14,.02,'z',12);
        tube(polished,x,y,(z+.018)*s,r,.022,'z',10);
        tube(black,x,y,(z+.03)*s,r*.49,.009,'z',6);
      });
    }
    function rail(x,y,n,z=0){
      block(dark,x,y,z,n*.12,.082,.31);
      for(let i=0;i<n;i++)block(i%7===5?dark:steel,x+.12*(i-(n-1)/2),y+.071,z,.081,.07,.39);
    }
    function marking(x,y,z,accent=brass){
      // Embossed ID, witness marks and lamination seams.
      both(s=>{
        block(black,x,y,s*z,.46,.16,.019);
        for(let i=0;i<8;i++)block(i===0?accent:polished,x-.18+i*.046,y,(z+.013)*s,.01+(i%3)*.007,.084,.009);
        block(accent,x-.33,y,s*z,.07,.16,.026);
      });
    }
    function stock(light){
      tube(steel,-2.19,.17,0,.179,1.78);
      for(const x of [-1.5,-1.65,-1.81,-2.47])tube(black,x,.17,0,.194,.074);
      plate(dark,[-3.95,.37,-3.8,.52,-2.05,.42,-1.94,.1,-2.22,-.16,-3.56,-.13,-3.85,-.45],.46);
      plate(black,[-4.1,.42,-3.87,.42,-3.77,-.76,-3.84,-.93,-4.05,-.93],.53);
      plate(light,[-3.87,.49,-2.34,.45,-2.2,.26,-2.35,.01,-3.15,.05,-3.69,-.83,-3.86,-.83],.54);
      plate(shade,[-3.79,.53,-3.45,.6,-2.59,.57,-2.38,.29,-3.78,.31],.58);
      block(shade,-2.99,-.46,0,1.65,.14,.32,.34);
      both(s=>{
        block(dark,-3.6,-.14,.277*s,.19,.46,.02,-.14);
        block(black,-2.9,.17,.276*s,.82,.055,.035);
        for(let i=0;i<4;i++)block(shade,-3.4+i*.072,-.13,.277*s,.036,.27,.025,-.42);
      });
      for(let i=0;i<10;i++)block(dark,-4.09,.28-i*.116,0,.09,.03,.53);
      bolt(-3.63,.16,.28,.062);bolt(-2.44,.182,.284);
    }
    function grip(){
      plate(black,[-1.28,-.26,-.72,-.31,-.83,-.64,-1.15,-1.6,-1.07,-1.7,-1.55,-1.73,-1.69,-1.6,-1.36,-.62],.46);
      both(s=>{
        plate(dark,[-1.25,-.67,-.97,-.69,-1.26,-1.52,-1.55,-1.53],.066,.23*s);
        for(let i=0;i<10;i++)block(black,-1.145-i*.031,-.74-i*.078,.27*s,.25,.033,.02,-.02);
      });
      block(steel,-1.37,-1.7,0,.52,.07,.43);
      block(dark,-.6,-.886,0,.8,.085,.22,-.061);
      block(steel,-.231,-.66,0,.09,.5,.21,.21);
      plate(steel,[-.79,-.39,-.62,-.39,-.65,-.63,-.59,-.76,-.73,-.69],.115);
    }
    function receiver(light){
      plate(dark,[-1.62,.38,-1.49,.54,.92,.54,1.17,.27,1.12,-.29,.83,-.53,.78,-.79,-.17,-.71,-.24,-.49,-1.48,-.44,-1.59,-.31],.64);
      plate(light,[-1.544,.4,-1.356,.528,.97,.528,1.1,.369,1.1,-.021,-1.54,-.05],.77);
      plate(light,[-1.46,-.094,.87,-.094,.77,-.42,.656,-.62,-.1,-.576,-.169,-.362,-1.27,-.34],.696);
      both(s=>{
        block(shade,-.23,.401,s*.39,2.33,.102,.029);
        block(edge,-.264,.476,s*.393,2.3,.019,.034);
        block(black,-.217,.208,.398*s,1.12,.236,.031);
        block(steel,-.307,.221,.423*s,.802,.144,.029);
        block(polished,-.35,.259,.441*s,.607,.023,.012);
        block(brass,.238,.241,.423*s,.06,.097,.029);
        block(dark,-.758,.217,.46*s,.24,.072,.219);
        tube(steel,-.82,.212,.594*s,.068,.194,'x',12);
        block(black,-.481,-.251,.371*s,.344,.067,.06);
        block(dark,-.143,-.237,.377*s,.1,.176,.049);
        block(steel,.33,-.59,.365*s,.831,.046,.054,-.045);
        block(brass,-1.182,-.157,.406*s,.059,.039,.026);
        tube(black,-1.113,-.23,.37*s,.106,.059,'z');
        block(steel,-.98,-.227,.424*s,.324,.054,.04,.046);
      });
      rail(-.307,.595,20);
      bolt(-1.35,.17,.405);bolt(.893,.21,.408);bolt(-.868,-.193,.36);
      bolt(.682,-.263,.366,.061);marking(.347,-.255,.368);
    }
    function magazine(key){
      if(key==='drum'){
        block(black,.318,-.694,0,.72,.52,.43);
        tube(dark,.35,-1.197,0,.59,.974,'z',24);
        both(s=>{
          tube(steel,.35,-1.197,.489*s,.525,.04,'z',24);
          tube(dark,.35,-1.197,.518*s,.412,.029,'z',24);
          tube(shade,.35,-1.197,.556*s,.19,.069,'z',10);
          for(let i=0;i<12;i++){
            const a=i*Math.PI/6;
            block(black,.35+.297*Math.cos(a),-1.197+.297*Math.sin(a),.538*s,.205,.053,.021,a);
          }
        });
        bolt(.35,-1.196,.59,.092);
      }else if(gun==='saw'&&!key){
        plate(shade,[-.21,-.613,.928,-.667,.878,-1.554,-.222,-1.523],.9);
        block(dark,.356,-1.544,0,1.205,.103,.96);
        block(dark,.356,-.722,0,1.205,.102,.96);
        for(let i=-1;i<=1;i++)block(dark,.356+.274*i,-1.173,0,.081,.742,.937);
        for(let i=0;i<8;i++){
          const t=i*.113;
          tube(brass,.87-t,-.586+.34*Math.sin(i*.416),.574,.052,.438,'z',10);
          tube(dark,.87-t,-.586+.34*Math.sin(i*.416),.575,.057,.114,'z',10);
        }
      }else{
        plate(dark,[-.035,-.584,.705,-.612,.78,-1.067,.997,-1.76,.365,-1.929,.073,-1.243],.491);
        both(s=>{
          for(let i=0;i<4;i++)block(steel,.238+i*.128,-1.199,.256*s,.044,.977,.019,.259);
          block(black,.58,-1.511,.263*s,.705,.095,.038,.219);
          if(key==='quick')for(let i=0;i<3;i++)block(brass,.54+i*.103,-1.3,.27*s,.048,.216,.027,-.286);
        });
        block(key==='quick'?brass:steel,.677,-1.841,0,.775,.119,.58,.251);
        if(key==='quick')block(black,.763,-1.986,0,.672,.22,.299,.251);
      }
    }
    function sight(key){
      if(!key){
        block(dark,-1.303,.792,0,.197,.359,.232);
        block(steel,-1.304,.923,0,.184,.205,.37);
        tube(black,-1.314,.96,0,.104,.183);
        return;
      }
      block(black,-.265,.778,0,key==='scope'?1.094:.87,.168,.493);
      for(const x of [-.57,.073])bolt(x,.798,.252,.063);
      if(key==='scope'){
        for(const x of [-.559,.048])block(steel,x,.945,0,.138,.271,.399);
        tube(black,-.219,1.078,0,.191,1.501);
        tube(dark,-.983,1.078,0,.256,.479);
        tube(dark,.494,1.078,0,.31,.557);
        for(const x of [.286,.681,-1.169,-1.058,-.941,-.825])tube(steel,x,1.078,0,x>0?.322:.267,.052);
        tube(brass,.506,1.078,0,.316,.048);
        tube(0x31839a,.776,1.078,0,.222,.018);
        tube(0x447b79,-1.226,1.078,0,.192,.018);
        tube(steel,-.263,1.291,0,.148,.231,'y');
        tube(black,-.263,1.379,0,.197,.089,'y');
        tube(steel,-.263,1.098,.201,.14,.31,'z');
        tube(black,-.263,1.098,.325,.162,.118,'z');
        bolt(-.263,1.098,.391,.099);
      }else{
        plate(dark,[-.6,.821,-.581,1.069,-.405,1.302,.029,1.303,.128,.834],.47);
        block(black,.093,1.112,0,.09,.492,.528,.252);
        block(0x729f9d,.136,1.098,0,.012,.401,.46,.252);
        both(s=>block(0x6a9995,-.156,1.135,s*.24,.285,.218,.024));
        bolt(-.464,.968,.24);
      }
    }
    function tip(x,key){
      const y=.188;
      const r=gun==='frag'?.337:gun==='nova'?.181:.125;
      const len=key==='suppressor'?1.32:key==='brake'?.737:.376;
      const fat=r+(key==='suppressor'?.136:key==='brake'?.063:.027);
      tube(key==='suppressor'?shade:dark,x+len*.5,y,0,fat,len);
      tube(steel,x+.029,y,0,fat+.02,.069);
      tube(steel,x+len-.049,y,0,fat+.019,.084);
      tube(black,x+len+.004,y,0,fat*.716,.01);
      if(key==='suppressor'){
        for(let i=0;i<10;i++)tube(dark,x+.207+i*.086,y,0,fat+.009,.042);
        tube(brass,x+1.163,y,0,fat+.012,.043);
      }else if(key==='brake'){
        both(s=>{
          for(let i=0;i<3;i++)block(black,x+.176+i*.174,y,s*fat*.933,.103,fat*1.231,fat*.205,-.201);
        });
      }
    }
    function fore(light,end){
      const start=1.063,mid=(end+start)/2,len=end-start;
      block(black,mid,.124,0,len,.649,.578);
      block(steel,mid,.434,0,len,.157,.528);
      tube(steel,end+.395,.188,0,.118,.82);
      tube(black,end+.106,.188,0,.17,.222);
      tube(dark,end+.544,.188,0,.129,.084);
      rail(mid,.569,Math.floor(len/.12));
      for(const s of [-1,1]){
        plate(light,[start,.405,end-.105,.405,end,.302,end,-.207,end-.094,-.301,start,-.301],.081,.306*s);
        for(let i=0;i<len/.248-1;i++){
          const x=start+.18+i*.246;
          block(black,x,.212,.355*s,.163,.16,.023,.17);
          block(dark,x,-.132,.356*s,.164,.079,.023);
        }
        block(edge,mid,.059,.351*s,len-.156,.047,.022);
      }
      bolt(start+.069,-.246,.354,.036);
      bolt(end-.139,-.19,.355,.048);
      block(dark,end-.175,.715,0,.114,.432,.148);
    }
    function assemble(){
      const optic=mods.find(k=>k==='scope'||k==='reflex');
      const barrel=mods.find(k=>k==='suppressor'||k==='brake');
      const mag=mods.find(k=>k==='drum'||k==='quick');
      if(!palettes[gun]){
        if(gun==='scope'||gun==='reflex')sight(gun);
        else if(gun==='suppressor'||gun==='brake')tip(0,gun);
        else magazine(gun);
        return;
      }
      stock(gun==='nova'?steel:coat);
      grip();receiver(gun==='nova'?steel:coat);
      sight(optic);
      if(mag||gun!=='nova'&&gun!=='frag')magazine(mag);
      if(gun==='lynx'){
        fore(coat,2.766);
        block(black,1.918,-.354,0,.585,.114,.441);
        plate(dark,[1.687,-.352,2.096,-.392,2.147,-1.333,1.68,-1.31],.352);
        for(let i=0;i<8;i++)block(black,1.898,-.522-i*.093,0,.419,.033,.381);
        tip(3.501,barrel);
      }
      if(gun==='saw'){
        fore(coat,3.268);
        tube(steel,3.957,.188,0,.143,1.244);
        tube(black,3.611,.214,0,.234,.169);
        tube(dark,3.84,-.072,0,.094,1.024);
        block(steel,3.729,.347,0,.133,.726,.252);
        block(black,3.729,.716,0,.13,.178,.195);
        both(s=>{
          block(dark,2.928,-.507,s*.415,1.396,.114,.136,.293);
          block(polished,2.915,-.514,s*.415,.793,.06,.145,.293);
          bolt(3.53,-.292,.465,.104);
          block(black,2.212,-.717,.419*s,.196,.256,.154,.273);
        });
        block(black,1.267,.872,0,.17,.5,.134,-.357);
        block(dark,1.898,1.086,0,1.368,.152,.201);
        tip(4.525,barrel);
      }
      if(gun==='nova'){
        tube(dark,2.682,.191,0,.179,3.619);
        tube(steel,2.523,-.183,0,.167,3.338);
        tube(black,4.115,-.183,0,.181,.168);
        block(dark,3.882,.176,0,.198,.908,.316);
        block(brass,3.882,.654,0,.111,.073,.159);
        plate(coat,[1.147,.096,2.767,.072,3.184,-.108,3.204,-.414,2.927,-.621,1.174,-.613],.762);
        for(let i=0;i<13;i++)block(shade,1.344+i*.123,-.322,0,.05,.501,.796,-.18);
        if(!mag)for(let i=0;i<5;i++){
          const x=.054+i*.151;
          tube(0x872e1c,x,.025,.5,.073,.562,'y');
          tube(brass,x,.241,.5,.075,.124,'y');
        }
        tip(4.455,barrel);
      }
      if(gun==='rail'){
        plate(dark,[.941,.422,3.979,.422,4.124,.197,4.124,-.184,3.816,-.416,1.037,-.348],.617);
        for(const i of [-1,1]){
          block(coat,3.089,.137+i*.376,0,4.01,.227,.669);
          block(polished,3.038,.141+i*.458,0,3.843,.038,.676);
        }
        for(let i=0;i<4;i++){
          const x=1.449+i*.649;
          block(black,x,.12,0,.306,1.074,.773);
          block(edge,x,.112,0,.184,1.083,.783);
          block(blue,x,.091,0,.116,.373,.806);
        }
        block(0x3c838b,2.398,.123,0,2.539,.086,.633);
        block(black,4.762,.145,0,.543,1.049,.643);
        block(blue,4.799,.145,0,.078,.911,.689);
        tube(dark,5.098,.188,0,.166,.549);
        tip(5.317,barrel);
      }
      if(gun==='frag'){
        tube(dark,2.684,.188,0,.362,2.454);
        block(black,2.264,.602,0,2.721,.151,.572);
        tube(steel,1.305,-.096,0,.933,1.364,'x',18);
        for(let i=0;i<10;i++){
          const a=i*.628319;
          tube(shade,1.336,-.096+.71*Math.sin(a),.71*Math.cos(a),.221,1.426);
        }
        for(const x of [.646,1.934])tube(dark,x,-.096,0,.992,.146,'x',18);
        tube(coat,1.687,-.096,0,.989,.192,'x',18);
        block(shade,2.757,-.246,0,1.028,.226,.682);
        block(black,2.874,-.75,0,.409,.928,.428,.163);
        tube(black,3.199,.188,0,.394,.219);
        tube(coat,3.476,.188,0,.396,.29);
        tip(3.859,barrel);
      }
    }
    assemble();
    for(const [c,bin] of bins){
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(bin.positions,3));
      geo.setAttribute('normal',new T.Float32BufferAttribute(bin.normals,3));
      const isMetal=[steel,polished,brass].includes(c);
      const mat=new T.MeshStandardMaterial({color:c,roughness:isMetal?.34:.68,metalness:isMetal?.69:.21,
        emissive:c===blue?0x238da8:0,emissiveIntensity:1.36});
      object.add(new T.Mesh(geo,mat));
    }
    const box=new T.Box3().setFromObject(object),size=box.getSize(pos);
    object.position.sub(box.getCenter(new T.Vector3()));
    const pivot=new T.Group();
    pivot.add(object);
    pivot.userData.dimensions=size;
    return pivot;
  }
  const svgNS='http://www.w3.org/2000/svg';
  const path=(fill,d)=>'<path fill="'+fill+'" d="'+d+'"/>';
  const rect=(x,y,w,h)=>'M'+x+' '+y+'h'+w+'v'+h+'h-'+w+'Z';
  const bars=(c,...boxes)=>path(c,boxes.map(a=>rect(...a)).join(''));
  const rounds=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
  const ink='#101314',dark='#252c30',grey='#555e62',light='#a0a99f',paper='#e7ebdf',yellow='#e0a956',brown='#9e652a';
  const tint=n=>'#'+n.toString(16).padStart(6,'0');
  function miniature(k,mods){
    if(palettes[k]){
      const [main,trim,bright]=palettes[k].map(tint);
      const end={saw:103,lynx:95,frag:99,rail:106,nova:102}[k];
      const colors=k==='nova'?grey:main;
      let m=path(ink,'M4 18h27l3 4v4h-8l-17 8H4Z')+
        path(colors,'M6 17h15l6 3-3 4h-9l-6 8H6Z')+
        path(trim,'M6 19h17l-4-4H6Z')+bars(grey,[4,17,2,17],[21,21,12,2])+
        path(ink,'M32 16h30l5 4v9l-6 2-15-2-4 12h-7l3-12h-5Z')+
        path(colors,'M32 19h30v10H52l-9-2h-9l-2-3Z')+
        bars(light,[32,17,30,1],[34,20,26,1],[35,23,1,1],[58,23,2,2],[37,37,5,1])+
        bars(ink,[43,22,13,3],[45,31,9,1],[52,29,1,2],[43,14,3,4])+
        bars(yellow,[37,25,3,2],[53,23,2,1])+bars(grey,[44,22,8,2],[44,15,1,3]);
      if(mods.includes('drum')){
        m+=path(dark,'M53 28h10l2 9-3 5h-8l-3-5Z')+bars(light,[55,37,6,1],[57,35,2,5]);
      }else if(k==='saw')m+=bars(trim,[52,28,13,11])+rounds(5,i=>bars(yellow,[53+i*2.3,27-i*.4,1.6,6]));
      else if(k!=='nova'&&k!=='frag'||mods.includes('quick'))m+=path(grey,'M52 29h9l2 11-7 2-3-7Z')+bars(mods.includes('quick')?yellow:light,[55,40,8,2]);
      m+=bars(grey,[62,20,end-62,5],[end-4,19,5,7]);
      if(k==='rail'){
        m+=bars('#758797',[63,18,39,2],[63,25,39,2])+bars('#87e1e9',[63,21,39,2])+
          rounds(5,i=>bars(dark,[64+i*8,16,4,13])+bars(light,[64+i*8,16,2,13]));
      }else if(k==='frag'){
        m+=bars(dark,[62,14,14,19],[91,19,3,7],[84,24,4,12])+bars(main,[72,14,3,19],[94,19,4,7])+
          rounds(3,i=>bars(trim,[61,15+i*6,10,4]));
      }else if(k==='nova'){
        m+=path(main,'M61 21h19l6 4-2 4H61Z')+rounds(4,i=>bars(trim,[65+i*4,23,2,6]));
      }else{
        m+=bars(main,[61,18,23,9])+bars(bright,[62,18,22,1])+
          rounds(6,i=>bars(ink,[63+i*3.3,20,2,3],[63+i*3.3,25,2,1]))+
          (k==='saw'?path(grey,'M92 26l-21 7h-3l5-4Z')+bars(dark,[66,13,16,2],[66,14,3,4]):bars(grey,[67,27,5,10]))+
          bars(grey,[84,16,3,10]);
      }
      if(mods.includes('scope'))m+=bars(grey,[41,10,18,5],[41,9,3,7],[55,8,6,8],[48,8,2,9])+bars('#8bd5d3',[60,10,2,4]);
      if(mods.includes('reflex'))m+=bars(light,[45,10,9,7])+bars('#86b9b6',[47,10,5,4]);
      if(mods.includes('brake'))m+=bars(grey,[end+1,18,8,8])+bars(ink,[end+2,18,2,5],[end+5,18,2,5]);
      if(mods.includes('suppressor'))m+=bars(trim,[end,18,14,8])+bars(light,[end+12,18,1,8]);
      return m;
    }
    if(k==='ammo')return bars(ink,[3,13,40,26])+bars('#898663',[4,12,37,21])+bars(yellow,[4,20,37,6])+
      bars(ink,[7,17,30,2],[7,22,16,1])+rounds(3,i=>path(yellow,'M'+(26+i*6)+' 24l2-6 2 6v16h-4Z')+bars(brown,[26+i*6,29,1,10],[26+i*6,37,4,2]));
    if(k==='plates')return path(ink,'M5 5l11-3 3 7h10l3-7 11 4-1 22-5 13H11L6 30Z')+
      path(grey,'M7 10l8-6 3 8h12l4-8 7 6-3 18-3 10H12L8 26Z')+
      bars(light,[12,19,24,4],[14,26,20,4],[16,33,16,3])+bars(dark,[18,12,13,6]);
    if(k==='aid')return bars(ink,[4,8,40,29],[15,4,18,5])+bars('#b6523f',[4,10,40,23])+bars(paper,[21,12,6,18],[15,18,18,6])+
      bars('#623e36',[4,11,4,21],[40,11,4,21])+bars(light,[8,9,32,2]);
    if(k==='brake'||k==='suppressor')return '<g transform="rotate(-32 24 22)">'+
      bars(dark,[3,14,42,17])+bars(grey,[2,13,44,13])+bars(light,[2,14,41,3])+
      bars(yellow,[7,13,3,18])+rounds(k==='brake'?4:8,i=>bars(ink,[14+(k==='brake'?7:3)*i,14,k==='brake'?4:1,k==='brake'?11:17]))+'</g>';
    if(k==='scope')return bars(ink,[15,22,15,10],[3,14,9,16],[32,12,14,20])+
      bars(grey,[2,13,12,14],[11,15,26,9],[33,11,13,17],[20,9,6,9])+bars(light,[3,14,9,2],[12,16,22,2],[32,12,11,2])+
      bars(yellow,[37,11,2,17])+bars('#84d7d8',[44,13,3,13])+bars(ink,[18,9,10,3],[11,31,24,3]);
    if(k==='reflex')return path(grey,'M7 32l5-18 11-8h12l4 26Z')+path('#74a6af','M15 24l3-9 6-5h8l2 14Z')+
      bars(ink,[5,30,36,6],[17,26,13,3])+bars(yellow,[23,18,6,1],[26,15,1,6]);
    if(k==='drum')return bars(light,[13,4,22,11])+'<circle cx="24" cy="25" r="17" fill="'+grey+'"/><circle cx="24" cy="25" r="14" fill="'+dark+'"/><circle cx="24" cy="25" r="7" fill="'+yellow+'"/>'+bars(ink,[22,23,4,4]);
    if(k==='quick')return path(grey,'M7 6h22l3 16 8 13-20 7-10-18Z')+path(ink,'M10 11h16l4 13 5 11-12 3-9-14Z')+
      path(yellow,'M14 29l18-7 2 4-18 8Zm4 7 20-7 2 4-20 7Z')+bars(light,[7,5,22,4]);
    if(k==='gold')return path(brown,'M3 22l12-10 19-3 11 10-12 13-21 4Z')+
      path('#efd07b','M4 22l12-11 19-2 7 8-10 10-20 3Z')+path('#fff0ab','M5 22l11-11 18-2-5 3-14 3Z');
    if(k==='chip'||k==='trophy4')return bars(ink,[5,8,38,29])+bars('#4c725e',[5,7,37,27])+bars(grey,[17,13,14,13])+
      bars(dark,[18,14,12,11])+rounds(8,i=>bars(yellow,[8+i*4,30,2,6],[8+i*4,8,2,3]))+bars(light,[8,15,4,5],[35,21,4,6]);
    const c=k==='trophy1'?'#f99077':k==='trophy2'?yellow:'#75e9d0';
    return bars(ink,[11,7,26,31],[15,3,18,38])+bars(grey,[11,9,26,24],[15,4,18,34])+
      bars(dark,[13,12,22,19],[16,6,16,4],[16,33,16,3])+bars(c,[16,13,16,17],[8,14,3,14],[37,14,3,14])+
      bars(paper,[17,13,3,12],[28,19,1,9]);
  }
  const templates=new Map();
  function icon(root,item){
    const key=typeof item==='string'?item:item.key;
    const mods=item.mods||[],id=[key,...mods].join('/');
    if(!templates.has(id)){
      const svg=document.createElementNS(svgNS,'svg');
      svg.setAttribute('viewBox',palettes[key]?'0 0 122 48':'0 0 48 44');
      svg.setAttribute('aria-hidden','true');
      svg.innerHTML=miniature(key,mods);
      templates.set(id,svg);
    }
    root.replaceChildren(templates.get(id).cloneNode(true));
    return root;
  }

  let canvas,renderer,scene,model,camera,container,stamp,drag,resize,angleX,angleY,failed;
  function draw(){
    if(!renderer||!container||!model)return;
    const w=container.clientWidth,h=container.clientHeight;
    if(!w||!h)return;
    const aspect=w/h,{x,y,z}=model.userData.dimensions;
    const extent=Math.max((x+z*.22)/aspect,y+z*.46)*.56;
    model.rotation.set(angleX,angleY,.026,'YXZ');
    Object.assign(camera,{left:-extent*aspect,right:extent*aspect,top:extent,bottom:-extent});
    camera.updateProjectionMatrix();
    renderer.setSize(w,h,false);
    renderer.render(scene,camera);
  }
  function orbit(){
    if(!drag)return;
    drag=null;canvas.classList.remove('rotating');
  }
  function init(T){
    canvas=document.createElement('canvas');
    const opts={alpha:true,antialias:true,powerPreference:'low-power'};
    const gl=canvas.getContext('webgl2',opts)||canvas.getContext('webgl',opts);
    if(!gl)throw Error('WebGL unavailable');
    renderer=new T.WebGLRenderer({...opts,canvas,context:gl});
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
    scene=new T.Scene();
    camera=new T.OrthographicCamera(-5,5,3,-3,.1,55);
    camera.position.z=21;
    scene.add(new T.HemisphereLight(0xdbe2e7,0xa3a3a5,1.35));
    const light=(color,intensity,x,y,z)=>{
      const l=new T.DirectionalLight(color,intensity);
      l.position.set(x,y,z);scene.add(l);
    };
    light(0xfff0d7,2.39,4,7,4);
    light(0xc7e0f7,1.21,-2,2,3);
    light(0xc1dcf0,3.55,1,4,-3);
    light(0xd5cfc2,.52,0,-3,5);
    canvas.addEventListener('pointerdown',e=>{
      if(drag||e.button!==0)return;
      drag={id:e.pointerId,x:e.clientX,y:e.clientY};
      canvas.setPointerCapture(e.pointerId);
      canvas.classList.add('rotating');
    });
    canvas.addEventListener('pointermove',e=>{
      if(!drag||e.pointerId!==drag.id)return;
      angleY+=.013*(e.clientX-drag.x);
      angleX=Math.max(-1.2,Math.min(1.2,angleX+.009*(e.clientY-drag.y)));
      drag.x=e.clientX;drag.y=e.clientY;
      draw();
    });
    for(const e of ['pointerup','lostpointercapture','pointercancel'])canvas.addEventListener(e,orbit);
    canvas.addEventListener('webglcontextlost',e=>{
      if(e.target!==canvas||!container)return;
      const target=container,backup=model?.userData.item;
      finish();failed=true;
      if(backup)icon(target,backup);
    });
    resize=new ResizeObserver(draw);
  }
  function clearModel(){
    if(model){
      model.traverse(m=>{if(m.isMesh){m.geometry.dispose();m.material.dispose()}});
      scene.remove(model);model=null;stamp='';
    }
  }
  function finish(){
    clearModel();orbit();
    resize?.disconnect();
    if(renderer){renderer.dispose();renderer.forceContextLoss()}
    renderer=null;camera=null;scene=null;container=null;canvas=null;
  }
  function show(target,item){
    const T=window.THREE;
    if(!T||failed)return icon(target,item);
    try{
      if(!renderer)init(T);
      const id=[item.key,...(item.mods||[])].join('/');
      if(!model||stamp!==id){
        const change=model?.userData.item.key!==item.key;
        clearModel();
        model=build(T,item);stamp=id;scene.add(model);model.userData.item=item;
        if(change){angleX=.182;angleY=-.26}
      }
      if(container!==target||canvas.parentElement!==target){
        container=target;
        target.replaceChildren(canvas);resize.disconnect();resize.observe(target);
      }
      draw();
    }catch{
      failed=true;finish();icon(target,item);
    }
  }
  window.RaidModel={show,finish,icon};
})();
