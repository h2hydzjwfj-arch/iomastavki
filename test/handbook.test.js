'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const {moscow,status,effective_tariff}=require('../tariff-policy');
const {startServer,ADMIN_PASS}=require('./helpers');
test('Тарифы: граница суток МСК, периоды и статус',()=>{
 assert.equal(moscow(Date.parse('2026-01-01T21:00Z')),'2026-01-02');
 for(const r of [{status:'archived'},{status:' draft '},{validUntil:'2020-01-01'},{validFrom:'2099-01-01'},{validUntil:'31.02.2026'}])assert.equal(effective_tariff(r),false);
 assert.equal(status({validFrom:'01.03.2026',validUntil:'2026-03-01'},'2026-03-01'),'Активна');
 assert.equal(status({validUntil:'2026-03-01T21:00:00Z'},'2026-03-02'),'Активна');
});
test('Стенд: Шанхай → Москва, 20 т, 60 м³, права и журнал',async t=>{
 const s=await startServer(3972);t.after(()=>s.proc.kill());
 const file=path.join(s.dir,'rates.json'),r=JSON.parse(fs.readFileSync(file)).records[0];
 async function request(url,body,cookie=''){
   const res=await fetch(s.base+'/api/'+url,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',cookie},body:body?JSON.stringify(body):undefined});
   return {status:res.status,cookie:res.headers.get('set-cookie')?.split(';')[0],...await res.json()};
 }
 const admin=(await request('login',{login:'admin',password:ADMIN_PASS})).cookie;
 const user=(await request('register',{name:'Иван',email:'catalog@example.test',password:'catalog-test-123'})).cookie;
 assert.ok(admin&&user);
 for(const [who,code] of [['',401],[user,403]])for(const url of ['knowledge','knowledge/preview','knowledge/commit'])assert.equal((await request(url,url==='knowledge'?null:{},who)).status,code);
 const route={from:'Shanghai',to:'Москва',weight:20000,volume:60};
 const quote=async()=> (await request('estimate',route)).options.find(o=>o.kind==='fcl_rail');
 const write=props=>fs.writeFileSync(file,JSON.stringify({records:[{...r,rate:2345,validFrom:'2019-01-01',approximateAfterValidity:false,...props}]}));
 for(const props of [{validUntil:'2020-01-01'},{validUntil:'2099-01-01',status:'archived'},{status:'draft'},{validFrom:'2099-01-01'}]){
   write(props);assert.notEqual((await quote())?.source,'base');
   const result=await request('rates/recommend?from=Shanghai&to='+encodeURIComponent('Москва')+'&mode=rail',null,admin);
   assert.deepEqual(result.matches,[]);
 }
 write({validUntil:'2099-01-01'});
 assert.equal((await quote()).price,2350);
 const get=()=>request('knowledge',null,admin),id=(await get()).tariffs[0].id;
 const preview=await request('knowledge/preview',{command:'Обнови ставку '+id+' на 4000'},admin);
 assert.ok(preview.token);assert.equal((await quote()).price,2350);
 const commit=token=>request('knowledge/commit',{token},admin);
 assert.equal((await commit(preview.token)).revision,1);
 assert.equal((await commit(preview.token)).status,409);
 assert.equal((await quote()).price,4000);
 assert.equal(JSON.parse(fs.readFileSync(file)).records[0].rate,2345);
 const rollback=await request('knowledge/preview',{undo:1},admin);
 assert.equal((await commit(rollback.token)).revision,2);
 assert.equal((await quote()).price,2350);
 const geo=require('../places');
 assert.equal(geo.catalog.filter(x=>['cn','ru'].includes(x.cc)).length,9884);
 const [a,b]=geo.catalog.filter(x=>x.name==='Иу');
 assert.notEqual(a.id,b.id);
 const q=await request('estimate',{...route,fromId:b.id,fromRegion:'Подмена'});
 assert.equal(q.route.fromRegion,b.region);
 assert.equal((await request('estimate',{...route,fromId:'unknown'})).status,400);
});
test('Восстановление снимка при прерывании обновления индекса Storage',async()=>{
 const book=require('../handbook'),remote=new Map(),dir=fs.mkdtempSync('/tmp/booktest-');
 const cloud={get:async k=>remote.get(k),put:async(k,v)=>remote.set(k,v)};
 remote.set('state/knowledge-v1.json',Buffer.from(JSON.stringify({revision:1,changes:{},log:[{revision:1}]})));
 await book.init({cloud,dir});assert.equal(book.version(),1);
 assert.equal(JSON.parse(remote.get('state/change-log.json')).revision,1);
});
