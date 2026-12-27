'use strict';
// Store only past, confirmed answers. A holiday may use an earlier published date.
const fs=require('node:fs');
const path=require('node:path');
module.exports=function archive(dir){
  const file=path.join(dir,'cbr-history.json');
  function read(){
    try {return JSON.parse(fs.readFileSync(file,'utf8'))||{};}catch{return {};}
  }
  function remember(key,data){
    const end=key.slice(-10);
    if(end>=new Date().toISOString().slice(0,10)||!data?.ok||data.stale)return;
    if(data.items){
      const actual=(data.date||'').split('.').reverse().join('-');
      if(!/^\d{4}-\d\d-\d\d$/.test(actual)||actual>end)return;
    }
    const records=read();
    records[key]={...data,updatedAt:new Date().toISOString()};
    while(Object.keys(records).length>150)delete records[Object.keys(records)[0]];
    try{
      fs.writeFileSync(file+'.tmp',JSON.stringify(records));
      fs.renameSync(file+'.tmp',file);
    }catch{console.warn('История курсов временно недоступна');}
  }
  function lookup(key){
    const saved=read()[key];
    return saved?.ok?{...saved,stale:true,source:'ЦБ РФ · сохранённый архив'}:null;
  }
  return {remember,lookup};
};
