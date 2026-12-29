'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { randomBytes } = require('node:crypto');
const Checkpoint = require('./public/checkpoint.js');

// Only a host-generated key can ever resolve to a file, outside the web root.
// At most one room per campaign owns the write cursor, including its lobby.
module.exports = function campaignStore(dir) {
  const filename = code => {
    if (!Checkpoint.valid(code)) throw Error('invalid save code');
    return path.join(dir,code+'.json');
  };
  function create() {
    let code;
    do { code=randomBytes(6).toString('hex').toUpperCase(); } while(fs.existsSync(filename(code)));
    return {code};
  }
  function read(code,dawn) {
    const file=JSON.parse(fs.readFileSync(filename(code),'utf8'));
    const game=Checkpoint.restore(file,code,dawn);
    return { game, archive:{code, file, meta:(dawn?file.dawn:file).meta} };
  }
  function write(team) {
    const a=team.archive;
    const next=Checkpoint.record(team.game,a.code,team.reserve,a.file);
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    const dest=filename(a.code);
    const temp=dest+'.'+process.pid+'.tmp';
    // Atomic replacement. A failed write leaves the last good save intact.
    fs.writeFileSync(temp,JSON.stringify(next),{mode:0o600});
    fs.renameSync(temp,dest);
    a.file=next;
    a.meta=next.meta;
    return a.meta;
  }
  // On the host itself a changed port or a different browser need not hide
  // campaigns recorded here. This directory is never served over HTTP.
  function recent(){
    if(!fs.existsSync(dir))return [];
    const files=fs.readdirSync(dir,{withFileTypes:true}).filter(f=>f.isFile()&&/^[A-F0-9]{12}\.json$/.test(f.name))
      .map(f=>path.join(dir,f.name)).map(file=>({file,time:fs.statSync(file).mtimeMs}))
      .sort((a,b)=>b.time-a.time).slice(0,32);
    const list=[];
    for(const {file} of files){
      try{
        const {format,meta}=JSON.parse(fs.readFileSync(file,'utf8'));
        if(format===1&&Checkpoint.valid(meta?.code)&&meta.code+'.json'===path.basename(file))list.push(meta);
      }catch{ /* One damaged archive must not hide the others. */ }
    }
    return list;
  }
  return {create,read,write,recent};
};
