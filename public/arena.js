/* Quarantine checkpoint. All scenery is baked at half resolution once on load.
   One pixel here equals two world units. The open street spans 600 by 425. */
window.makeArena = function makeArena() {
  const layer = document.createElement('canvas');
  layer.width = 900;
  layer.height = 725;
  const c = layer.getContext('2d', {alpha:false});
  c.translate(150,150);
  let seed=4803;
  const rnd=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  const n=(a,b)=>Math.floor(a+(b-a+1)*rnd());
  const pick=a=>a[n(0,a.length-1)];
  let paint = '';
  function box(x,y,w,h,color) {
    if (paint!==color) c.fillStyle=paint=color;
    c.fillRect(Math.round(x),Math.round(y),w,h);
  }
  function line(x,y,u,v,color,w=1) {
    const steps=Math.max(Math.abs(x-u),Math.abs(y-v),1);
    for(let i=0;i<=steps;i++) box(x+(u-x)*i/steps,y+(v-y)*i/steps,w,w,color);
  }
  function oval(x,y,a,b,color) {
    for(let i=-b;i<=b;i++) {
      const h=Math.round(Math.sqrt(1-i*i/(b*b))*a);
      box(x-h,y+i,h*2+1,1,color);
    }
  }
  function glow(x,y,w,h,color) {
    c.save();
    c.translate(x,y); c.scale(w,h);
    const g=c.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,color);
    g.addColorStop(1,color.slice(0,7)+'00');
    c.fillStyle=g; c.fillRect(-1,-1,2,2);
    c.restore();
  }
  function at(x,y,turns,draw) {
    c.save();
    c.translate(x,y); c.rotate(turns*Math.PI/2);
    draw();
    c.restore(); paint='';
  }
  function scatter(x,y,w,h,count,colors,maxw=3,maxh=1) {
    for(let i=0;i<count;i++)
      box(x+n(0,w),y+n(0,h),n(1,maxw),n(1,maxh),pick(colors));
  }

  // Wet asphalt, patched tarmac and the old loading bays.
  box(-150,-150,900,725,'#13252b');
  const grit=['#08172243','#0c161d38','#4e71752a','#7096981e'];
  for(let i=0;i<1750;i++) {
    const x=n(-125,709),y=n(-109,570);
    box(x,y,n(4,71),n(2,17),pick(['#09151c35','#47596712','#11202728']));
  }
  box(-20,-20,640,465,'#22363e');
  for(const [x,y] of [[0,0],[451,0],[0,304],[451,304]]) {
    box(x,y,149,121,'#283c43');
    for(let j=0;j<=120;j+=30) for(let i=0;i<148;i+=36) {
      box(x+i,y+j,35,29,pick(['#13293438','#44697415','#263d47']));
      box(x+i,y+j,36,1,'#14252f65');
      box(x+i,y+j,1,30,'#12273445');
    }
    for(let j=0;j<3;j++) {
      const yy=y+17+j*42;
      box(x+12,yy,123,2,'#475859');
      box(x+(x?133:12),yy,2,9,'#475859');
    }
  }
  for(let i=0;i<2400;i++) {
    const x=n(0,589), y=n(0,421);
    box(x,y,n(3,46),n(1,10),pick(['#455f640f','#6984860c','#09192716','#0919270d']));
  }
  for(let i=0;i<36;i++) {
    const x=n(2,565),y=n(2,415);
    for(let k=0;k<26;k++) box(x+n(-10,15),y+n(-7,7),n(3,23),n(1,5),'#15273130');
  }
  for(const [x,y,r] of [[92,111,65],[271,390,76],[222,84,40],[395,187,74],[106,256,61],[512,300,55],[562,73,43]]) {
    for(let i=0;i<70;i++) {
      const a=n(-r,r),b=n(-r,r);
      if(a*a+b*b>r*r) continue;
      box(x+a*.63,y+b*.34,n(3,r>>1),n(1,5),'#101e2c48');
      if(n(0,4)===1) box(x+a*.65,y+b*.32,n(1,10),1,'#57819060');
    }
  }

  // Worn markings at a four-way intersection.
  const white='#4b6264', yellow='#8a7446';
  function stripes(x,y,w,h) {
    for(let i=0;i<w;i++) {
      for(let j=0;j<h;j++) if((i+j)%12<5) box(x+i,y+j,1,1,'#937a48');
    }
  }
  for(const x of [147,449]) {
    box(x,0,3,118,white); box(x,305,3,121,white);
  }
  for(const y of [118,302]) {
    box(-2,y,150,3,white); box(451,y,151,3,white);
  }
  for(const x of [295,303]) {
    box(x,0,3,93,yellow); box(x,326,3,102,yellow);
  }
  for(const y of [207,214]) {
    box(-2,y,123,3,yellow); box(475,y,125,3,yellow);
  }
  for(const x of [226,373]) for(const y of [3,44,360,401]) box(x,y,3,19,white);
  for(const x of [131,436]) {
    for(let i=0;i<10;i++) box(x,128+i*17,35,9,white);
  }
  for(const x of [118,479]) box(x,129,4,161,white);
  for(const y of [89,331]) {
    box(158,y,63,4,white); box(376,y,63,4,white);
    stripes(225,y-4,53,12); stripes(319,y-4,53,12);
  }
  function arrow(x,y,angle) {
    at(x,y,angle,()=>{
      box(-3,-5,6,19,'#536665');
      for(let i=0;i<11;i++) box(-i,-15+i,1+2*i,1,'#536665');
    });
  }
  arrow(255,48,2);arrow(343,381,0);arrow(67,167,3);arrow(525,257,1);
  // Faded helipad-style district stencil in the central kill zone.
  for(let i=0;i<300;i++) if(i%25<19) {
    const a=i*Math.PI/150;
    box(299+Math.cos(a)*59,211+Math.sin(a)*52,2,2,'#53605b');
  }
  const digit=['.####. .######','##..## .##..##','##..## .....##','##..## ....##.','##..## ...##..','##..## ..##...','.####. ..##...'];
  digit.forEach((s,j)=>[...s].forEach((d,i)=>{
    if(d==='#') box(265+5*i,193+5*j,5,5,'#4f605e');
  }));
  for(let x=0;x<=600;x+=28) for(const y of [5,418]) if(n(0,5)) box(x,y,15,2,'#8e784c');
  for(let y=0;y<=425;y+=28) for(const x of [5,593]) if(n(0,5)) box(x,y,2,15,'#8e784c');

  // Brake marks. Each pair follows a curving track through the checkpoint.
  function skid(x,y,d,a,len) {
    for(let j=0;j<len;j++) {
      d+=a; x+=Math.cos(d); y+=Math.sin(d);
      for(const side of [-14,14]) {
        if(n(0,9)>0) box(x+Math.sin(d)*side,y-Math.cos(d)*side,4,3,'#0e1b224f');
      }
    }
  }
  skid(203,-12,1.55,.008,239); skid(302,471,-1.43,.008,292);
  skid(533,331,-1.88,-.006,211);
  for(let i=0;i<13500;i++) box(n(0,599),n(0,424),n(1,6),n(1,2),'#22343c5a');
  scatter(-85,-45,790,530,23600,grit,3,2);

  function crack(x,y,d,len,branch=false) {
    for(let i=0;i<len;i++) {
      const f=d+rnd()*1.7-.85, l=n(2,8), u=x+Math.cos(f)*l,v=y+Math.sin(f)*l;
      line(x,y+1,u,v+1,'#9cc2c424');
      line(x,y,u,v,'#08171ea8');
      if(!branch && n(0,6)===0) crack(x,y,d+pick([-1,1]),n(2,6),true);
      x=u; y=v;
    }
  }
  for(let i=0;i<58;i++) crack(n(0,599),n(0,423),rnd()*6.28,n(3,15));
  function manhole(x,y) {
    oval(x,y+1,15,12,'#45565d'); oval(x,y,15,12,'#101e27');
    oval(x,y,13,10,'#354d53'); oval(x,y+1,11,9,'#142932');
    for(let j=-6;j<=6;j+=3) box(x-9+Math.abs(j)*.6,y+j,18-Math.abs(j),1,'#3a5156');
    for(let i=-5;i<=5;i+=5) box(x+i,y-6,1,13,'#324b54');
    for(const i of [-11,10]) box(x+i,y-1,2,2,'#61747a');
  }
  manhole(207,311);manhole(389,64);manhole(554,175);
  for(const [x,y] of [[75,292],[462,316],[158,39],[426,398],[81,107]]) {
    box(x,y,22,10,'#4a5b5f'); box(x,y,22,9,'#13242c');
    for(let i=2;i<22;i+=3) box(x+i,y+1,1,7,'#455860');
  }
  function blood(x,y,d,scale) {
    for(let i=0;i<100;i++) {
      const o=Math.pow(rnd(),2),l=o*scale, a=d+(rnd()-.5)*2.6;
      const xx=x+Math.cos(a)*l+n(-6,6),yy=y+Math.sin(a)*l+n(-4,4);
      box(xx,yy,1+Math.floor((1-o)*rnd()*7),n(1,3),pick(['#401f2bd0','#5f2530c0','#301b27bd','#6c3030ad']));
    }
    for(let i=0;i<10;i++) box(x+n(-7,8),y+n(-6,9),n(1,3),1,'#9b45493d');
  }
  for(const [x,y,d,r] of [[64,57,.96,55],[245,133,-2.2,44],[329,337,1.1,40],[521,288,-2,54],[423,154,-.3,50],[147,372,2,40],[22,198,-1,32],[188,243,-1.5,28],[567,67,.5,41]]) blood(x,y,d,r);
  for(let i=0;i<104;i++) {
    const x=n(4,598),y=n(4,423);
    scatter(x-10,y-8,22,15,n(2,12),['#111f27b0','#65808081','#0b161ead','#52717587']);
    if(n(0,3)===0) {
      box(x-1,y+1,6,4,'#0f2029');
      box(x,y,5,4,'#718786'); box(x+1,y+1,3,1,'#4e6466');
    } else if(n(0,4)===1) scatter(x-7,y-5,12,11,n(4,8),['#a88247','#786242']);
  }

  // Raised curb and worn outside pavement.
  function curb(x,y,length,a) {
    at(x,y,a,()=>{
      box(-7,-61,length+14,62,'#0d1c24');
      for(let i=-5;i<length;i+=22) {
        for(let j=-58;j<-8;j+=17) {
          box(i,j,21,16,pick(['#22363b','#27393d','#24373f']));
          box(i,j,1,15,'#394a4c');
        }
        box(i,-6,21,6,'#31444b'); box(i,-2,21,2,'#526367');
        if(n(0,5)===0) box(i,-6,21,6,'#1a2a2f');
      }
      scatter(0,-55,length,53,1600,grit);
      box(0,1,length,3,'#07141c50');
    });
  }
  curb(0,0,600,0);curb(600,425,600,2);curb(0,425,425,3);curb(600,0,425,1);

  // Dense trees and broken masonry beyond the fence.
  function tree(x,y,s) {
    oval(x-3,y+7,s,s-4,'#09151a');
    box(x-4,y-7,8,20,'#162427');
    for(let i=0;i<35;i++) {
      const a=rnd()*6.28,d=rnd()*s;
      const u=x+Math.cos(a)*d,v=y+Math.sin(a)*d*.74-7;
      const r=n(5,12);
      oval(u,v,r,r-3,pick(['#0e2429','#11292e','#132e30','#0c2026']));
      scatter(u-r*.7,v-r*.7,r,r,12,['#21413e','#194038','#1c3837','#263e37','#0c252a'],4,3);
      for(let j=0;j<3;j++) box(u+n(-5,4),v+n(-6,2),n(1,3),1,'#31534d');
    }
  }
  for(let i=0;i<132;i++) {
    const x=n(-157,756), y=n(-161,600);
    if(x>-78 && x<678 && y>-70 && y<509) continue;
    const w=n(38,96),h=n(29,70);
    box(x-w/2,y-h/2,w,h,'#09171d'); box(x-w/2+3,y-h/2+5,w-6,h-8,'#1a2a31');
    for(let k=0;k<6;k++) box(x-w/2+k*6+5,y-3,3,2,pick(['#111f25','#2b4547','#603f2e']));
    if(n(0,2)) tree(x,y,n(15,32));
  }
  for(const [x,y] of [[12,-65],[103,-75],[136,-60],[229,-94],[372,-67],[530,-60],[581,-60],[643,50],[669,132],[653,270],[647,388],[589,486],[382,501],[222,480],[57,480],[-53,401],[-50,247],[-55,88],[-61,40]]) tree(x,y,n(19,32));

  function fence(x,y,len,dir) {
    at(x,y,dir,()=>{
      box(0,-18,len,21,'#08172066');
      for(let i=-10;i<len-9;i+=6) {
        line(i,1,i+10,-17,'#46596090'); line(i,-17,i+10,1,'#47596090');
      }
      for(const j of [-19,0]) {
        box(0,j,len,3,'#10242c');box(0,j,len,1,'#526466');
      }
      for(let i=0;i<len;i+=29) {
        box(i,-22,4,25,'#102128');box(i,-22,1,23,'#536467');box(i,-22,4,2,'#5d7373');
      }
    });
  }
  fence(0,-37,222,0); fence(370,-35,238,0); fence(-10,470,250,0); fence(320,471,286,0);
  fence(-40,415,400,3);fence(636,-3,453,1);

  function cone(x,y) {
    box(x-4,y,10,3,'#111e24');box(x-3,y-3,7,4,'#b95330');
    box(x-2,y-7,5,5,'#d57441');box(x-1,y-10,3,4,'#df8140');
    box(x-2,y-6,5,2,'#c2bbb0');box(x-2,y-3,1,3,'#fba856');
  }
  function barrier(x,y,dir,len=50) {
    at(x,y,dir,()=>{
      box(-3,-6,len+7,10,'#08181e9f');
      box(0,-12,len,13,'#142229');box(0,-5,len,4,'#38484d');
      box(2,-14,len-4,11,'#26333b');box(2,-14,len-4,3,'#737d75');
      for(let i=2;i<len-10;i+=11) for(let j=0;j<7;j++) box(i+6-j,-11+j,5,1,'#af8040');
      box(1,-3,len-2,1,'#657071');
      for(const i of [5,len-10]) box(i,-2,5,3,'#0f1f28');
      scatter(3,-11,len-7,7,24,grit);
    });
  }
  function crate(x,y) {
    box(x-2,y-15,25,20,'#0a171d');box(x,y-14,21,15,'#443e35');
    box(x,y-23,21,12,'#74674a');box(x+2,y-22,17,10,'#5e5542');
    box(x+2,y-9,17,8,'#302f2d');
    for(let i=0;i<3;i++) {
      box(x+1+i*8,y-22,2,22,'#182328');
      box(x+1+i*8,y-22,1,11,'#445156');
    }
    box(x+12,y-8,4,3,'#9b895c');
  }
  for(const i of [0,51,192,247,303,355,524]) barrier(i,-7,0);
  for(const i of [25,220,271,364,517,569]) barrier(i,447,0);
  for(const i of [112,252,307,409]) barrier(-6,i,3);
  for(const i of [15,189,259,315,371]) barrier(606,i,1);
  for(const [x,y] of [[60,-8],[162,-8],[170,-25],[477,-16],[505,-8],[-30,50],[-25,381],[606,248],[611,232],[317,452],[342,466],[442,457],[464,457],[456,445]]) crate(x,y);
  for(const [x,y] of [[186,-6],[237,-19],[395,-8],[406,-9],[18,438],[187,439],[199,440],[499,442],[-13,55],[-12,211],[-11,321],[613,176],[614,254],[615,9]]) cone(x,y);

  function car(x,y,dir,paint,police) {
    at(x,y,dir,()=>{
      const [low,mid,high]=paint;
      oval(-1,2,47,22,'#0919209a');
      box(-40,-12,80,28,'#0a151c');
      for(const i of [-28,19]) for(const j of [-18,12]) box(i,j,12,8,'#071621');
      box(-42,-12,84,26,low);box(-40,-15,80,28,mid);
      box(-38,-16,75,2,high);box(-37,12,74,3,low);
      box(-40,13,80,2,'#0f1c25');
      box(-25,-14,44,26,'#0b202c');box(19,-12,4,21,'#112330');
      box(18,-12,3,21,'#245361'); box(-25,-11,4,19,'#1e414c');
      box(-20,-15,28,25,low);box(-19,-15,25,22,mid);
      box(-19,-15,24,2,high);box(6,-13,2,19,high);box(10,-12,2,19,'#204454');
      line(11,-10,19,-3,'#37606b',2);line(-24,1,-21,4,'#467482');
      box(-36,-10,7,16,low);box(-36,-10,6,16,mid);
      box(24,-11,13,19,low);box(24,-10,12,17,mid);
      box(25,-10,11,2,high);
      box(-42,-10,3,24,'#435358');box(40,-10,3,23,'#3e5153');
      box(42,-4,2,12,'#13252c');
      for(const j of [-11,6]) {
        box(-42,j,3,6,'#b5422f');box(-42,j,1,4,'#ff8752');
        box(39,j,3,5,'#a5a87f');box(40,j,2,3,'#ffdc8c');
      }
      for(const j of [-17,11]) box(10,j,5,5,low);
      if(police) {
        box(-8,-12,6,17,'#1b2a35');box(-7,-11,5,7,'#ff6850');box(-7,-2,5,6,'#6293bd');
        glow(-6,-9,22,19,'#ff271f9b');glow(-6,1,15,13,'#348cf488');
      } else {
        for(let i=0;i<6;i++) box(n(-16,1),n(-10,5),n(2,4),1,low);
        scatter(23,-9,9,13,25,['#18242f','#26313a','#4d4138']);
      }
      scatter(-38,-12,75,21,37,grit);
    });
  }
  const cop=['#2a3942','#74898b','#a0aa9c'],rust=['#3b292b','#723e33','#9d6950'],blue=['#152531','#2b4a59','#496777'];
  car(119,-20,0,blue,false);car(449,-23,2,cop,true);
  car(-23,155,1,rust,false);car(622,120,3,blue,false);
  car(126,450,2,cop,true);car(388,481,0,rust,false);

  // Lamps, oil drums and sodium light mirrored in wet patches.
  function flame(x,y) {
    oval(x,y,13,5,'#0b161a');box(x-8,y-17,17,17,'#65372f');
    box(x-6,y-17,3,15,'#914633');
    for(const j of [-16,-10,-3]) box(x-9,y+j,19,2,'#34282a');
    oval(x,y-17,9,3,'#be6035');
    for(let i=-7;i<=7;i+=2) {
      const h=n(3,12)+8-Math.abs(i);
      box(x+i,y-17-h,2,h,'#ff6528');box(x+i,y-16-h*.5,2,Math.ceil(h*.5),'#ffba41');
    }
    oval(x,y-17,5,3,'#ffe18a');
    for(let i=0;i<12;i++) box(x+n(-9,8),y-n(26,48),1,n(1,2),'#ff9833');
    glow(x,y-17,40,42,'#ff7c2990');glow(x,y-17,17,17,'#ff8a3180');
  }
  flame(9,-7);flame(608,306);flame(67,452);
  function lamp(x,y,dx) {
    box(x-5,y-4,11,5,'#132126'); box(x-3,y-9,7,8,'#30404a');
    box(x-2,y-48,5,40,'#0a1c24');box(x-1,y-46,1,38,'#596265');
    line(x,y-31,x+dx,y-48,'#28373c',2);
    box(x+Math.min(dx,0),y-48,Math.abs(dx),3,'#48565a');
    box(x+dx-8,y-50,17,6,'#14232a');box(x+dx-7,y-46,15,3,'#eb9f59');
    box(x+dx-6,y-45,13,2,'#fff1bb');
    glow(x+dx,y-44,33,24,'#ffab4259');glow(x+dx,y-44,16,11,'#ffb3329f');
  }
  lamp(-30,277,21);lamp(633,216,-24);lamp(326,-29,-26);lamp(504,486,-18);
  for(const [x,y,w,h,color] of [
    [6,3,199,135,'#f3802d42'],[448,7,117,121,'#ee363623'],[460,3,77,108,'#3455b52b'],
    [-4,230,136,119,'#f3893432'],[600,183,149,137,'#f5af5c38'],[587,292,129,121,'#fc692537'],
    [78,422,115,125,'#ef6e3047'],[489,414,164,146,'#efaa4230'],[326,0,196,175,'#f9ae4427'],
    [303,235,240,226,'#46889b1c'],[142,371,115,152,'#2c769224'],[162,110,178,124,'#32768d1f']
  ]) {
    glow(x,y,w,h,color);
    for(let i=0;i<69;i++) {
      const a=(rnd()-.5)*.88;
      box(x+a*w*(1-Math.abs(a)),y+n(-h*.53,h*.53),n(1,10),1,color.slice(0,7)+'12');
    }
  }
  // Shallow puddles catch broken reflections of the sunset and the lamps
  // around the checkpoint. All the small pixels are baked into the road.
  const pools=[
    [268,90,58,18,'#ffc46a'],[322,161,43,15,'#ff985b'],[199,293,40,13,'#5fdcf8'],
    [311,347,52,22,'#ffae4e'],[96,235,48,14,'#ffad4a'],[505,154,54,16,'#76d6fa'],
    [552,318,35,20,'#ff8235'],[59,374,33,13,'#fc9d51'],[407,249,38,9,'#69c5f8'],
    [432,41,24,14,'#3eacff'],[342,302,29,8,'#ff9942'],[258,386,24,11,'#ff964c']
  ];
  for(const [x,y,w,h,color] of pools){
    for(let i=0;i<115;i++){
      const v=n(-h,h),t=1-v*v/(h*h),u=x+n(-w,w)*t;
      box(u,y+v,n(1,13),n(1,2),pick(['#051a2925','#07152538','#6994a217']));
    }
    for(let i=0;i<42;i++){
      const u=n(-6,6)+n(-8,8)*rnd();
      box(x+u,y+n(-h,h),n(1,9),1,color+pick(['30','1f','17']));
    }
    glow(x,y,36,38,color+'1e');
  }
  // Floodlights raking across the intersection. Keep the centre dark enough
  // to read the four survivors' silhouettes, even on a small screen.
  glow(298,-7,137,158,'#ffc35750');glow(316,418,131,102,'#fa9a452d');
  glow(528,194,143,186,'#477f9943');glow(134,278,152,164,'#287c9d40');
  for(const [x,y,d] of [[6,121,0],[6,302,0],[594,121,2],[594,302,2]]){
    at(x,y,d,()=>{
      for(let i=-2;i<=2;i++){
        box(-5,i*12-1,7,7,'#08171e');box(-4,i*12,5,5,'#774533');
        box(-4,i*12,4,2,'#efb65f');
      }
    });
    glow(x,y,60,70,'#ff813837');
  }
  // Fade non-playable blocks into darkness well beyond the curb.
  for(const [x,y,l,d] of [[0,-12,600,0],[600,437,600,2],[-12,425,425,3],[612,0,425,1]]) {
    at(x,y,d,()=>{
      const g=c.createLinearGradient(0,0,0,-124);
      g.addColorStop(0,'#04101900'); g.addColorStop(.5,'#04101975');g.addColorStop(1,'#041019df');
      c.fillStyle=g; c.fillRect(-150,-150,l+300,150);
    });
  }
  const result = document.createElement('canvas');
  result.width=1800; result.height=1450;
  const screen=result.getContext('2d',{alpha:false});
  screen.imageSmoothingEnabled=false;
  screen.drawImage(layer,0,0,1800,1450);

  function light(rgb) {
    const tile=document.createElement('canvas');
    tile.width=tile.height=96;
    const brush=tile.getContext('2d'),fade=brush.createRadialGradient(48,48,0,48,48,48);
    fade.addColorStop(0,rgb+'95');fade.addColorStop(.38,rgb+'44');fade.addColorStop(1,rgb+'00');
    brush.fillStyle=fade;brush.fillRect(0,0,96,96);
    return tile;
  }
  const amber=light('#ff852c'),red=light('#ff301d'),blueLight=light('#2e9cff');
  const lamps=[
    [18,-48,amber,155], [1216,573,amber,140], [134,870,amber,163],
    [910,-28,red,162], [910,-48,blueLight,171], [266,912,red,141], [266,898,blueLight,145]
  ];
  const wind=Array.from({length:78},()=>({x:n(0,1399),y:n(0,999),speed:n(23,55),size:n(1,3)}));
  const washes=['','#ff983407','#337cdb0d','#b94b310e','#87b22a0b','#ff451614'];
  result.animate=(ctx,t,visible,wave)=>{
    const seconds=t*.001;
    ctx.save();
    ctx.fillStyle=washes[wave]||'#00000000';ctx.fillRect(-300,-300,1800,1450);
    for(const [x,y,light,r] of lamps){
      if(!visible({x,y},r))continue;
      ctx.globalAlpha=light===amber ? .57+.13*Math.sin(seconds*9+x)+.12*Math.cos(seconds*15+y) :
        .43+.37*Math.sin(seconds*6+(light===red?Math.PI:0));
      ctx.drawImage(light,x-r,y-r,2*r,2*r);
    }
    ctx.globalAlpha=1;
    for(const [x,y,,h,color] of pools){
      if(!visible({x:x*2,y:y*2},58))continue;
      const phase=(seconds*.84+x*.02)%1;
      ctx.fillStyle=color+'50';ctx.fillRect(x*2,y*2+(phase-.5)*h*3,8,2);
      ctx.fillStyle=color+'38';ctx.fillRect(x*2-12,y*2+(phase-.5)*h*3+5,15,2);
    }
    // Ash in the first three waves gives way to acid rain, then embers.
    const rain=wave===4,hot=wave===5;
    ctx.fillStyle=rain?'#d0f49642':hot?'#ff8838a0':'#ffc3718a';
    for(let i=0;i<(rain||hot?wind.length:36);i++){
      const p=wind[i],x=(p.x+seconds*p.speed)%1400-100,
        y=(p.y+(rain?seconds*p.speed*9:-seconds*p.speed*.6))%1000;
      const pos={x,y:y<0?y+925:y-75};
      if(visible(pos,10))ctx.fillRect(x,pos.y,p.size,rain?10:p.size);
    }
    ctx.restore();
  };
  return result;
};
