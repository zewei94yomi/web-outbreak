// Armoury miniatures. The same 44-unit drawing is used on the small inventory
// buttons and the enlarged blueprint. All parts have a transparent surround.
;(function(){
  'use strict';
  const ns='http://www.w3.org/2000/svg';
  const ink='#06121e',shadow='#122435',dark='#24394d',mid='#48647b',
    steel='#7793a1',silver='#bad4d8',white='#f3fff4',gold='#ffbc49',pale='#ffed9e',
    rust='#9b4320',copper='#df7426',teal='#20e6ca',mint='#baffe3';
  const shape=(fill,d)=>'<path fill="'+fill+'" d="'+d+'"/>';
  const rect=(x,y,w,h)=>'M'+x+' '+y+'h'+w+'v'+h+'h-'+w+'Z';
  const bars=(fill,...blocks)=>shape(fill,blocks.map(b=>rect(...b)).join(''));
  const repeat=(values,draw)=>values.map(draw).join('');
  const rotate=(degrees,parts)=>'<g transform="rotate('+degrees+' 22 22)">'+parts+'</g>';
  const mirror=parts=>parts+'<g transform="translate(44 0) scale(-1 1)">'+parts+'</g>';
  // Chamfered edges keep round hardware legible on the pixel grid.
  function bevel(col,x,y,w,h,r=1){
    return shape(col,'M'+(x+r)+' '+y+'h'+(w-2*r)+'l'+r+' '+r+'v'+(h-2*r)+
      'l-'+r+' '+r+'h-'+(w-2*r)+'l-'+r+' -'+r+'v-'+(h-2*r)+'Z');
  }
  function stud(x,y){
    return bars(ink,[x-1,y-1,3,3])+bars(silver,[x-1,y-1,2,2])+bars(mid,[x,y,1,1]);
  }
  function falcon(){
    // Forward objective at the left, adjustable windage and a rail clamp.
    const body=rotate(-29,
      shape(ink,'M15 23H32V31H35V35H17V32H15Z')+
      bars(mid,[17,26,13,5],[19,32,14,2])+bars(silver,[20,32,8,1])+
      bevel(ink,13,14,28,14,3)+bevel(ink,32,12,12,18,3)+
      bars(mid,[15,16,26,10])+bars(silver,[16,16,22,3])+bars(shadow,[18,23,23,4])+
      bevel(dark,33,13,10,16,2)+bars(steel,[34,14,8,5])+bars(silver,[35,14,6,2])+
      repeat([35,38,41],x=>bars(shadow,[x,16,1,11]))+
      bars(gold,[31,15,2,12])+bars(pale,[31,15,2,3])+bars(rust,[31,24,2,3])+
      bevel(ink,20,7,10,11,2)+bevel(mid,21,8,8,8)+bars(silver,[22,8,6,2],[21,12,2,3])+
      bars(ink,[21,10,8,2],[26,12,2,4])+
      bevel(ink,19,15,12,13,3)+bevel(steel,20,16,10,10,3)+bevel(dark,21,17,9,9,2)+
      bars(gold,[23,19,4,2],[24,18,2,1])+bars(shadow,[22,23,6,2])+
      shape(ink,'M8 8H15L22 15V27L15 34H8Z')+
      shape(mid,'M9 10H15L20 15V26L14 32H9Z')+
      shape(silver,'M10 10H15L20 15V18L10 14Z')+shape(dark,'M10 27L20 23V26L14 32H10Z')+
      bevel(ink,0,8,18,27,6)+bevel(steel,1,9,16,25,5)+
      shape(white,'M1 14L6 9H12L14 11H6L1 17Z')+
      shape(shadow,'M1 25L7 31H12L17 26V29L12 34H6L1 29Z')+
      bevel(ink,2,11,14,21,5)+bevel('#11536c',3,12,12,19,4)+
      shape('#148f9b','M3 16L7 12H11L15 16V23L10 29H7L3 26Z')+
      shape(teal,'M3 17L7 13H11L13 15L4 25L3 24Z')+
      shape('#76f8e7','M8 30L15 22V26L11 30Z')+
      bars(white,[5,16,2,3],[7,15,3,2]));
    return body+bars(ink,[10,21,1,5],[10,30,1,5],[5,27,4,1],[12,27,4,1])+
      bars(pale,[10,27,2,2])+bars(mint,[1,16,5,1],[3,14,1,5]);
  }

  function plating(){
    // Exposed collar, layered ceramic insert and webbed side panels.
    const side=shape(ink,'M10 3H18V6L22 9V42H10L8 40H4V37H2V20H6L8 16V6Z')+
      shape(dark,'M11 4H16V8L21 12V40H11V38H5V20L10 16V6Z')+
      shape(steel,'M10 15V6L12 4H16V8H13V14Z')+
      bars(silver,[11,5,4,1],[10,6,1,6])+bars(shadow,[14,9,2,6])+
      bevel(ink,7,11,10,7)+bars(steel,[8,12,8,5])+bars(silver,[8,12,8,1])+
      bars(dark,[9,14,6,2])+bars(gold,[10,14,4,2])+
      repeat([21,27,33],y=>bars(ink,[3,y-1,10,6])+bars(mid,[4,y,8,4])+
        bars(steel,[4,y,7,1])+bars(dark,[5,y+2,7,2]))+
      bars(silver,[4,21,2,2],[4,33,2,1]);
    return mirror(side)+
      shape(ink,'M14 13L22 15L30 13L36 21V35L31 40H13L8 35V21Z')+
      shape('#3386a9','M15 14L22 16L29 14L35 21V34L30 39H14L9 34V21Z')+
      shape('#8ddfed','M15 14L22 16L29 14L33 19L22 22L11 19Z')+
      shape(white,'M15 14L22 16L29 14V16L22 18L14 16Z')+
      shape('#155173','M22 21L34 18L35 21V34L30 39H22Z')+
      shape('#226184','M11 21L22 25V38H14L10 34Z')+
      shape('#438cb3','M12 22L21 25V36H15L12 33Z')+
      shape('#122c48','M33 21L35 21V34L30 39H14L10 35V31L15 36H29L33 32Z')+
      repeat([20,27],y=>shape(ink,'M10 '+y+'l12 3 12 -3v2l-12 3 -12 -3Z')+
        shape('#6ac4de','M11 '+(y+2)+'l11 3 10 -3v1l-10 3 -11 -3Z'))+
      bars('#96ecff',[21,24,1,5],[21,32,1,5])+bars(gold,[18,18,8,2])+
      bars(pale,[18,18,3,1])+bars(silver,[14,25,1,1],[15,26,2,1],[27,32,1,1])+
      stud(14,33)+stud(30,33);
  }
  function loader(){
    // Offset magazine tops, twin fabric pouches, retaining straps and snaps.
    return rotate(-10,
      bevel(ink,3,13,38,23,3)+bevel('#694329',4,14,36,21,2)+
      repeat([5,23],(x,i)=>{
        const y=i?3:6;
        return bevel(ink,x,y+3,16,23,2)+bars(dark,[x+1,y+4,14,16])+
          repeat([x+2,x+6,x+10],a=>bevel(ink,a-1,y,6,10,2)+
            bars(copper,[a,y+2,4,7])+bars(gold,[a,y+4,4,5])+bars(pale,[a+1,y+1,2,2],[a,y+4,1,5]))+
          bars(ink,[x+1,y+8,14,2])+bars(steel,[x+2,y+10,12,1])+
          bevel(ink,x-1,17,18,22,2)+bevel('#8e3921',x,18,16,20,2)+
          bars('#d36228',[x+1,18,13,17])+bars('#ff9e41',[x+1,19,2,14],[x+1,34,12,2])+
          bevel(ink,x,17,16,10,1)+bevel('#eb8035',x+1,18,14,7)+
          bars('#ffc264',[x+2,18,12,2])+bars('#944023',[x+2,23,12,2])+
          bars(ink,[x+5,17,6,18])+bars(mid,[x+6,17,4,17])+bars(steel,[x+6,18,1,13])+
          bevel(ink,x+3,23,10,8)+bars(silver,[x+4,24,8,6])+bars(dark,[x+5,26,6,3])+
          bars(gold,[x+6,26,4,2])+bars(pale,[x+2,30,1,2],[x+13,20,1,2])
      }));
  }
  function medic(){
    const rails=bevel(ink,8,2,5,39,2)+bars(steel,[9,4,3,35])+bars(white,[9,4,1,35])+
      bevel(ink,2,15,9,22,2)+bevel('#18816f',3,16,7,20,1)+
      bars('#61d6ad',[3,17,2,15])+bars(shadow,[3,20,7,3],[3,30,7,3])+
      bars(silver,[3,20,4,1],[3,30,4,1]);
    return mirror(rails)+bevel(ink,13,1,18,10,2)+bevel(mid,14,2,16,8)+
      bars(silver,[15,2,14,2])+bars(ink,[17,5,10,5])+
      bevel(ink,8,7,28,35,4)+bevel('#116054',9,8,26,32,3)+
      bevel('#299b7f',10,10,22,27,2)+bars('#66e4af',[10,11,2,22],[12,9,18,2])+
      bevel(ink,9,6,26,11,3)+bevel('#459d75',10,7,24,9,2)+
      bars('#8de2a8',[12,7,20,2])+bars('#124c48',[10,13,24,2])+
      repeat([13,27],x=>bars(shadow,[x,6,4,12],[x,34,4,7])+bars(steel,[x,8,3,3])+
        bars(silver,[x,8,3,1],[x,36,3,2]))+
      bevel(ink,12,15,20,20,3)+bevel('#ae2d30',13,16,18,18,2)+
      bevel('#f24b3c',13,16,17,15,2)+bars('#ff9567',[15,16,13,2],[13,18,2,11])+
      shape(white,'M20 18H24V22H28V27H24V31H20V27H16V22H20Z')+
      bars(silver,[16,26,4,1],[20,30,4,1],[24,26,4,1])+bars(mint,[18,37,8,1]);
  }
  function coil(){
    // Insulated terminals, a stack of charge rings and a bright pulse core.
    const head=bevel(ink,8,6,28,10,3)+bevel(mid,9,7,26,8,2)+
      bars(silver,[11,7,21,2])+bars(dark,[9,11,26,3])+
      repeat([12,25],x=>bevel(ink,x,1,7,9)+bars(copper,[x+1,2,5,7])+
        bars(pale,[x+1,2,4,2])+bars(gold,[x+1,4,2,4]));
    return rotate(12,
      bevel(ink,8,9,28,33,4)+bevel('#3d2669',9,11,26,29,3)+
      repeat([12,18,24,30],y=>bevel(ink,5,y,34,7,2)+bevel('#7532c8',6,y+1,32,5)+
        bars('#c488ff',[7,y+1,30,2])+bars('#f3d9ff',[9,y+1,8,2],[33,y+1,3,1])+
        bars('#9143ff',[8,y+4,25,1]))+
      head+bevel(ink,8,34,28,8,3)+bevel(mid,9,35,26,6,2)+
      bars(steel,[10,35,24,2],[12,39,4,1])+bars(shadow,[16,38,15,3])+
      repeat([10,30],x=>bevel(ink,x,10,4,27)+bars(steel,[x+1,11,2,24])+
        bars(silver,[x+1,11,1,21])+stud(x+2,13)+stud(x+2,33))+
      bevel(ink,13,12,18,23,4)+bevel('#763cc6',14,13,16,21,3)+
      bevel('#271847',15,14,14,19,3)+
      shape('#c786ff','M22 15H28L24 21H29L18 32L20 25H15Z')+
      shape(white,'M22 15H26L23 22H28L19 30L22 24H17Z'))+
      bars('#be9aff',[1,15,5,1],[3,13,1,5],[38,27,5,1],[40,25,1,5]);
  }
  function bore(){
    // A cutaway receiver with a brass round in the ejection port, exposed
    // locking lugs, reinforced magazine well and a short split accessory rail.
    return rotate(-28,
      bevel(ink,0,16,43,13,3)+bars(dark,[1,18,41,9])+bars(silver,[1,18,40,2])+
      bars(ink,[1,23,42,2])+
      shape(ink,'M5 24H34L33 38H21L19 34H13L11 38H3L7 27Z')+
      shape(mid,'M9 27H20V32H13L10 36H6Z')+
      shape(dark,'M10 29H14L10 36H6Z')+
      bars(ink,[12,26,8,5])+bars(steel,[15,27,2,3],[16,29,2,1])+
      shape('#8e4130','M20 25H33L32 36H22Z')+
      shape('#ee8233','M22 26H30V35H23Z')+
      bars(pale,[22,28,1,5],[24,34,6,1])+bars(ink,[25,29,2,4],[28,29,2,4])+
      bevel(ink,4,11,33,18,3)+bevel(mid,5,12,31,15,2)+
      bars(steel,[6,13,29,3])+bars(silver,[7,13,23,1])+
      bars(dark,[5,24,31,3])+bars('#a34523',[6,17,28,6])+
      bars(copper,[5,16,30,5])+bars(gold,[6,16,20,2])+
      repeat([7,11,15,19,23,27,31],x=>bars(ink,[x,9,3,4])+bars(steel,[x,9,3,2])+
        bars(silver,[x,9,2,1]))+
      bevel(ink,11,15,20,9,2)+bars('#483339',[12,16,17,6])+
      shape(gold,'M14 17H24L29 19L24 21H14Z')+
      bars(pale,[14,17,10,2])+bars(rust,[15,17,1,4],[23,18,2,3])+
      bars(white,[26,18,2,1])+stud(8,23)+stud(32,24)+
      bevel(ink,35,14,7,14)+bars(steel,[36,15,5,12])+bars(silver,[36,15,5,2])+
      bars(shadow,[36,21,5,5])+bars(gold,[37,15,2,11])+bars(pale,[37,15,2,3])+
      bars(pale,[7,16,3,1],[30,16,3,1])+bars(silver,[7,35,3,1],[11,29,1,2])+
      repeat([10,14,18],x=>bars(silver,[x,25,2,1])));
  }

  const designs={falcon,plating,loader,medic,coil,bore};
  const templates=new Map();
  function icon(node,key){
    node.className='icon';
    node.setAttribute('aria-hidden','true');
    if(!Object.hasOwn(designs,key)){node.replaceChildren();return}
    if(!templates.has(key)){
      const svg=document.createElementNS(ns,'svg');
      svg.setAttribute('viewBox','0 0 44 44');
      svg.setAttribute('width','100%');svg.setAttribute('height','100%');
      svg.setAttribute('shape-rendering','crispEdges');
      svg.setAttribute('stroke','none');
      svg.style.cssText='display:block;overflow:visible;pointer-events:none';
      // Only the drawing functions above supply markup. The caller selects
      // a known template and can mount multiple copies without SVG id clashes.
      svg.innerHTML=designs[key]();
      templates.set(key,svg);
    }
    node.replaceChildren(templates.get(key).cloneNode(true));
  }
  window.GearArt={icon};
})();
