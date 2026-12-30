'use strict';
// The LAN client remembers summaries and access codes only. Game state
// always travels from the host's private save directory, never from a peer.
function createArchives({offline,show,toast,load,saveNow,requestRecent}){
  const $=id=>document.getElementById(id);
  const key=offline?'outbreak-solo-index-v1':'outbreak-lan-index-v1';
  const slot=code=>'outbreak-campaign-'+code;
  const format=code=>code.match(/.{4}/g).join('-');
  const stage=m=>'第 '+m.day+' 天 · '+({day:'白昼',dusk:'黄昏',night:'守夜'})[m.period];
  const stamp=m=>new Date(m.time).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
  let current=null,local=null,stored=null,failed=false,until=0;
  let list=[];
  function refreshIndex(){
    try{
      list=JSON.parse(localStorage.getItem(key)||'[]').filter(m=>Checkpoint.valid(m?.code)&&m.time&&Array.isArray(m.crew));
    }catch{}
  }
  refreshIndex();
  function status(text){$('archiveMessage').textContent=text}
  function render(){
    $('archivesHome').classList.toggle('populated',!!list.length);
    if(!current||$('archiveSlot').hidden)return;
    $('archiveNumber').textContent=offline?'本机浏览器':format(current.code);
    $('archiveLabel').textContent=offline?'单人存档':'小队存档码';
    $('archiveDetail').textContent=current.time?
      stage(current)+'　核心 '+current.hp+'　工事 '+current.buildings+'　科技 '+current.tech+'\n'+stamp(current)+' 已保存':
      '放置核心后自动保存';
  }
  function remember(meta){
    if(!meta||!Checkpoint.valid(meta.code))return;
    current=meta;
    if(meta.time){
      if(offline)refreshIndex();
      list=[meta,...list.filter(a=>a.code!==meta.code)];
      if(!offline)list=list.slice(0,32);
      try{localStorage.setItem(key,JSON.stringify(list))}
      catch{
        if(offline)throw Error('index full');
        status('浏览器无法记住存档码，请抄下它以便下次继续。');
      }
    }
    render();
  }
  function manual(close){
    const button=$('closeSave');
    if(close&&performance.now()>=until){
      until=performance.now()+5000;
      button.textContent=offline?'确认保存并返回首页':'确认全队保存并返回首页';
      setTimeout(()=>{if(performance.now()>=until)reset()},5100);
      return;
    }
    until=0;
    status('正在写入存档…');
    saveNow(close);
  }
  function reset(){
    until=0;
    $('closeSave').textContent=offline?'保存并返回首页':'保存并结束本次联机';
  }
  function gamePanel(leader,core){
    status('');reset();
    $('archivePicker').hidden=true;
    $('archiveSlot').hidden=false;
    $('closeSave').hidden=!leader;
    $('closeSave').disabled=$('writeSave').disabled=!core;
    $('archiveHelp').textContent=offline?
      '每 30 秒及昼夜交替时自动保存。下次用同一浏览器和文件继续，清除网站数据会丢失进度。':
      '进度保存在开服电脑，每 30 秒及昼夜交替时自动保存。换设备请记下存档码。'+
      (leader?'结束联机会让全队一起返回首页。':'队长可保存并结束本次联机。')+'联机战斗仍在继续。';
    render();show('据点存档');
  }
  function pick(raw){
    const code=Checkpoint.normal(raw);
    if(!Checkpoint.valid(code)){status('请输入 12 位存档码');return}
    status('读取中…');
    const dawn=$('archiveDawn').checked;
    if(!offline){load({code,dawn});return}
    try{
      const bytes=localStorage.getItem(slot(code)),file=JSON.parse(bytes);
      const game=Checkpoint.restore(file,code,dawn);
      if(game.players.length!==1)throw Error();
      local=file;stored=bytes;failed=false;current=(dawn?file.dawn:file).meta;
      load({game});
    }catch{status('未能恢复该进度，请检查存档或尝试另一时间点')}
  }
  function recent(){
    if(offline)refreshIndex();
    status('');
    $('archiveForm').hidden=offline;
    $('archivePicker').hidden=false;
    $('archiveSlot').hidden=true;
    $('archiveInput').value='';$('archiveDawn').checked=false;
    populate();
    show('继续无尽围城');
    if(!offline)requestRecent();
  }
  function populate(){
    $('archiveFallback').hidden=offline&&!list.length;
    $('archiveIntro').textContent=offline?
      (list.length?'选择存档，继续守卫你的据点。':'暂时没有存档。开始无尽围城并建好核心后，将自动存档。'):
      '队长读档后，队友用原设备加入小队，再一起出发。'+(list.length?'也可直接选择最近的存档。':'新存档会在建好核心后出现。');
    $('archiveList').replaceChildren();
    for(const m of list){
      const b=document.createElement('button');
      b.type='button';
      const title=document.createElement('b'),stats=document.createElement('span'),crew=document.createElement('small');
      title.textContent=stage(m)+' · '+(m.difficulty==='nightmare'?'噩梦':'标准');
      stats.textContent='核心 '+m.hp+'　工事 '+m.buildings+'　科技 '+m.tech+'　'+stamp(m);
      crew.textContent=m.crew.join(' · ')+(offline?'':'　'+format(m.code));
      b.append(title,stats,crew);
      b.onclick=()=>pick(m.code);
      $('archiveList').append(b);
    }
  }
  function error(text){
    status(text);reset();toast(text,3600);
  }
  function startSolo(){
    local=stored=null;failed=false;
    const code=Array.from(crypto.getRandomValues(new Uint8Array(6)),n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();
    current={code};
  }
  function soloSave(g,manual=false){
    if(!g||!Checkpoint.live(g)||!current)return false;
    if(!manual&&(failed||!Checkpoint.due(g,local?.meta)))return false;
    try{
      const file=Checkpoint.record(g,current.code,[],local);
      const key=slot(current.code),bytes=JSON.stringify(file);
      // Checkpoint files change independently of the solo career ledger.
      // A stale tab must not roll a different tab's base back to yesterday.
      if(localStorage.getItem(key)!==stored){
        failed=true;error('该据点已由其他页面更新，本页未覆盖存档。请回首页重新载入。');return false;
      }
      localStorage.setItem(key,bytes);
      stored=bytes;
      remember(file.meta);
      local=file;failed=false;
      if(manual)status('进度已保存');
      return true;
    }catch{
      failed=true;
      error('存档未完成，请允许浏览器保存网站数据并检查剩余空间。');
      return false;
    }
  }
  $('archivesHome').onclick=recent;
  $('archiveForm').onsubmit=e=>{e.preventDefault();pick($('archiveInput').value)};
  $('writeSave').onclick=()=>manual(false);
  $('closeSave').onclick=()=>manual(true);
  render();
  return {remember,gamePanel,soloSave,startSolo,error,
    hostList(items){
      list=items;
      render();
      if(!$('archivePicker').hidden)populate();
    },
    saved(meta,notify){remember(meta);if(notify){reset();status('小队进度已保存');toast('小队进度已保存')}},
    clear(){local=current=stored=null;failed=false}};
}
