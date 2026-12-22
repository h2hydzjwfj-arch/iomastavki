'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const {moscow,status,effective_tariff,historical_tariff}=require('../tariff-policy');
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
 const quote=async()=> (await request('estimate',{...route,internal:true},admin)).options.find(o=>o.kind==='fcl_rail');
 const publicQuote=async cookie=>(await request('estimate',{...route,internal:true},cookie)).options.find(o=>o.kind==='fcl_rail');
 const write=props=>fs.writeFileSync(file,JSON.stringify({records:[{...r,rate:2345,validFrom:'2019-01-01',approximateAfterValidity:false,...props}]}));
 for(const props of [{validUntil:'2020-01-01'},{validUntil:'2099-01-01',status:'archived'},{status:'draft'},{validFrom:'2099-01-01'}]){
   write(props);assert.notEqual((await quote())?.source,'base');
   const result=await request('rates/recommend?from=Shanghai&to='+encodeURIComponent('Москва')+'&mode=rail',null,admin);
   assert.deepEqual(result.matches,[]);
 }
 write({validUntil:'2020-01-01',approximateAfterValidity:true});
 const hist=(await request('estimate',{...route,internal:true},admin)).options.find(o=>o.kind==='fcl_rail');
 assert.equal(hist.historical,true);assert.equal(hist.price,2350);
 assert.equal((await publicQuote('')).historical,undefined);
 write({validUntil:'2099-01-01'});
 assert.equal((await quote()).price,2350);
 const baseline=(await publicQuote('')).price;
 assert.notEqual(baseline,2350);assert.equal((await publicQuote(user)).price,baseline);
 assert.equal((await request('estimate',route,admin)).options.find(o=>o.kind==='fcl_rail').price,baseline);
 const get=()=>request('knowledge',null,admin),id=(await get()).tariffs[0].id;
 const preview=await request('knowledge/preview',{command:'Обнови ставку '+id+' на 4000'},admin);
 assert.ok(preview.token);assert.equal((await quote()).price,2350);
 const commit=token=>request('knowledge/commit',{token},admin);
 assert.equal((await commit(preview.token)).revision,1);
 assert.equal((await commit(preview.token)).status,409);
 assert.equal((await quote()).price,4000);
 assert.equal((await publicQuote('')).price,baseline);assert.equal((await publicQuote(user)).price,baseline);
 assert.equal((await request('quotes',{...route,mode:'rail'},user)).status,404);
 const customerKp=await request('quotes',{...route,kind:'fcl_rail',internal:true},user);assert.equal(customerKp.quote.price,baseline);assert.equal(customerKp.quote.baseRate,undefined);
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

test('Книга знаний: ручное редактирование, глоссарий, инвойс, роли и откат',async t=>{
 const s=await startServer(3973);t.after(()=>s.proc.kill());
 async function req(url,body,cookie=''){
   const r=await fetch(s.base+'/api/'+url,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',cookie},body:body?JSON.stringify(body):undefined});
   return {status:r.status,cookie:r.headers.get('set-cookie')?.split(';')[0],...await r.json()};
 }
 const admin=(await req('login',{login:'admin',password:ADMIN_PASS})).cookie;
 const query=async(text,cookie='')=>req('logist',{text},cookie);
 const edit={kind:'glossary',action:'add',fields:{term:'КВТ-РЕГ',definition:'Контроль версии теста',procedure:'Сверить паспорт партии',cost:'Ориентир 123 ₽',keywords:'контроль тестовой партии',codes:'987654',visibility:'public'}};
 assert.equal((await req('knowledge/preview',{edit})).status,401);
 const p=await req('knowledge/preview',{edit},admin);assert.ok(p.token,p.error);
 assert.doesNotMatch((await query('Что такое КВТ-РЕГ?')).answer||'',/Сверить паспорт партии/);
 assert.equal((await req('knowledge/commit',{token:p.token},admin)).revision,1);
 const answer=(await query('Что такое КВТ-РЕГ?')).answer;
 assert.match(answer,/Контроль версии теста/);assert.match(answer,/Сверить паспорт партии/);assert.match(answer,/123 ₽/);
 assert.match((await req('robot/parse',{text:'Что такое КВТ-РЕГ?'},admin)).answer,/Книга знаний v1/);
 assert.match((await query('Код 9876543210')).answer,/Контроль версии теста/);
 assert.match((await query('Код 9876 54 32 10')).answer,/Контроль версии теста/);
 const form=new FormData();form.append('text','Проверьте инвойс');form.append('file',new Blob(['Инвойс: контроль тестовой партии'],{type:'text/plain'}),'invoice.txt');
 const file=await fetch(s.base+'/api/logist',{method:'POST',body:form});
 assert.match((await file.json()).answer||'',/Сверить паспорт партии/);
 const book=await req('knowledge',null,admin),term=book.glossary.find(r=>r.term===edit.fields.term);
 assert.equal(term.id,p.id);assert.equal(book.log[0].revision,1);
 const change=await req('knowledge/preview',{edit:{...edit,action:'edit',id:term.id,fields:{...edit.fields,visibility:'admin',cost:'Новая сумма 456 ₽'}}},admin);
 assert.equal((await req('knowledge/commit',{token:change.token},admin)).revision,2);
 assert.doesNotMatch((await query('Что такое КВТ-РЕГ?')).answer||'',/456 ₽/);
 assert.match((await query('Что такое КВТ-РЕГ?',admin)).answer,/456 ₽/);
 const undo=await req('knowledge/preview',{undo:2},admin);
 assert.equal((await req('knowledge/commit',{token:undo.token},admin)).revision,3);
 assert.match((await query('КВТ-РЕГ')).answer,/123 ₽/);
 const city=book.catalog.find(r=>r.name==='Тангу');
 const remove=await req('knowledge/preview',{edit:{kind:'place',action:'archive',id:city.id}},admin);
 assert.ok(remove.token,remove.error);assert.equal((await req('knowledge/commit',{token:remove.token},admin)).revision,4);
 assert.ok(!(await req('knowledge',null,admin)).catalog.some(r=>r.id===city.id));
 assert.equal((await req('estimate',{fromId:city.id,to:'Москва',weight:100,volume:1})).status,400);
 const rate=(await req('knowledge',null,admin)).tariffs[0];
 const manual=await req('knowledge/preview',{edit:{kind:'rate',action:'edit',id:rate.id,fields:{...rate.record,rate:4321,status:'active'}}},admin);
 assert.ok(manual.token,manual.error);
 assert.equal((await req('knowledge/commit',{token:manual.token},admin)).revision,5);
 const rec=(await req('knowledge',null,admin)).tariffs.find(r=>r.id===rate.id);
 assert.equal(rec.record.rate,4321);
 const newRule=await req('knowledge/preview',{edit:{kind:'rule',action:'add',fields:{title:'Тест абзаца',text:'Ручной параграф'}}},admin);
 assert.equal((await req('knowledge/commit',{token:newRule.token},admin)).revision,6);
 assert.ok((await req('knowledge',null,admin)).rules.some(r=>r.text==='Ручной параграф'));

});

test('Исторические ориентиры и опасные грузы: строгие исключения и классы',()=>{
 const day='2026-12-19',past={validUntil:'2026-12-18'};
 assert.equal(historical_tariff(past,day),true);
 for(const r of [{status:'archived'},{status:'draft'},{approximateAfterValidity:false},{validFrom:'2026-12-20'},{validUntil:'2026-12-20'}])assert.equal(historical_tariff({...past,...r},day),false);
 const E=require('../estimate'),q={weight:1000,volume:1,incoterms:'FOB'},t=E.mergeTariffs();
 const price=(dangerClass,mode)=>E.estimate({...q,dangerous:!!dangerClass,dangerClass},t).options.find(o=>o.mode===mode).price;
 assert.equal(price(9,'air'),Math.round(price(0,'air')*1.45/10)*10);
 assert.equal(E.estimate({...q,dangerous:true,dangerClass:7},t).ok,false);
 assert.equal(E.estimate({...q,dangerous:true,dangerClass:1},t).ok,false);
});

test('Логистика — обязательные поля, комиссия и откат',async t=>{
 const s=await startServer(3954);t.after(()=>s.proc.kill());
 async function post(route,body,cookie=''){
   const res=await fetch(s.base+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json',cookie},body:JSON.stringify(body)});
   return {status:res.status,cookie:res.headers.get('set-cookie')?.split(';')[0],...await res.json()};
 }
 const admin=(await post('login',{login:'admin',password:ADMIN_PASS})).cookie;
 const cargo={from:'Шанхай',to:'Москва',weight:500,volume:2};
 for(const key of Object.keys(cargo)){
   for(const path of ['estimate','quotes']){
     const bad=await post(path,{...cargo,[key]:''});
     if(key==='from'||key==='to'){
       if(path==='estimate'){assert.equal(bad.status,200);assert.equal(bad.assumedRoute,true);assert.equal(bad.route[key],cargo[key]);}
       else assert.equal(bad.status,400); // no selected quote kind
     }else{assert.equal(bad.status,400);assert.ok(bad.errors[key]);assert.equal(bad.options,undefined);}
   }
 }
 const preview=percent=>post('knowledge/preview',{edit:{kind:'commission',action:'edit',fields:{percent}}},admin);
 const commit=token=>post('knowledge/commit',{token},admin);
 const first=(await post('estimate',cargo)).options[0];
 assert.equal((await preview('-3')).status,400);
 const changed=await commit((await preview('7,5')).token);
 assert.equal(changed.ok,true);
 const next=(await post('estimate',cargo)).options.find(o=>o.kind===first.kind);
 assert.equal(next.price,Math.round(first.price*107.5)/100);
 const quote=await post('quotes',{...cargo,kind:first.kind});
 assert.equal(quote.quote.price,next.price);
 const undo=await post('knowledge/preview',{undo:changed.revision},admin);
 assert.equal((await commit(undo.token)).ok,true);
 assert.equal((await post('estimate',cargo)).options[0].price,first.price);
});

test('Книга — текст главы, неоднозначная комиссия и устаревшая правка',async t=>{
 const server=await startServer(3969);t.after(()=>server.proc.kill());
 let cookie='';
 async function post(path,body){
   const r=await fetch(server.base+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',cookie},body:JSON.stringify(body)});
   if(path==='login')cookie=r.headers.get('set-cookie').split(';')[0];
   return r.json();
 }
 await post('login',{login:'admin',password:ADMIN_PASS});
 const preview=(chapter,revision=0)=>post('knowledge/preview',{revision,chapter});
 const fee=text=>preview({id:'company-fee',text});
 for(const text of ['5 % или 8 %','-5 %','Согласовать','101 %'])assert.equal((await fee(text)).ok,false);
 const p=await fee('Комиссия составляет 2,75 % от фрахта.');
 assert.equal(p.after,'2.75 %');
 assert.equal((await post('knowledge/commit',{token:p.token})).revision,1);
 const chapter={title:'Доставка',text:'Первый абзац.\n\nВторой абзац.\n'};
 assert.equal((await preview(chapter)).ok,false);
 const edit=await preview(chapter,1);
 assert.equal((await post('knowledge/commit',{token:edit.token})).revision,2);
 const book=await (await fetch(server.base+'/api/knowledge',{headers:{cookie}})).json();
 assert.equal(book.rules.at(-1).text,chapter.text);
 assert.equal(book.commission,2.75);
});
