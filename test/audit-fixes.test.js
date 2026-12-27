'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { startServer } = require('./helpers');
const {createStore} = require('../portal');

test('Портал ждёт записи, последовательно сохраняет версии и восстанавливается после сбоя', async t=>{
  let raw, fail=false, pending=0;
  const cloud = {get:async()=>raw,put:async(_,buf)=>{
    if(fail)throw Error();
    assert.equal(++pending,1);
    await new Promise(r=>setTimeout(r,20));
    raw=buf;
    pending--;
  }};
  function connect(){
    const path=fs.mkdtempSync(require('os').tmpdir()+'/store-test-');
    t.after(()=>fs.rmSync(path,{recursive:true,force:true}));
    return createStore(path,cloud);
  }
  const store=connect();
  await store.init();
  const db=store.load();
  db.shipments.push({revision:1});
  const writing=store.commit(db);
  await new Promise(r=>setTimeout(r,3));
  db.shipments[0].revision++;
  await Promise.all([writing,store.commit(db)]);
  assert.equal(JSON.parse(raw).shipments[0].revision,2);
  fail=true;
  db.leads.push({id:'first'});
  await assert.rejects(store.commit(db),{status:503});
  assert.equal(store.ready(),false);
  fail=false;
  await store.flush();
  assert.equal(store.ready(),true);
  const next=connect();
  await next.init();
  assert.equal(next.load().leads.length,1);
});

test('Калькулятор, проверка условий, заявка с документом и повторная отправка', async t=>{
  const s=await startServer(3895);
  t.after(()=>s.proc.kill());
  const post=async(url,data)=>{
    const multipart=data instanceof FormData;
    const res=await fetch(s.base+'/api/'+url,{method:'POST',headers:multipart?{}:{'Content-Type':'application/json'},
      body:multipart?data:JSON.stringify(data)});
    return res.json();
  };
  assert.equal((await fetch(s.base+'/api/ready')).status,200);
  const b={wizard:true,scenario:'freight',incoterms:'FOB',weight:500,count:1,length:100,width:100,height:100,unit:'cm'};
  for(const extra of [{length:1400,width:10,height:10},{equipment:'20DC',paired:'1',transport:'rail',count:15}]){
    const r=await post('estimate',{...b,...extra});
    assert.ok(!r.ok&&r.needsReview,JSON.stringify(r).slice(0,100));
  }
  const r=await post('estimate',b);
  const {kind,version,price}=r.options[0];
  assert.ok(version);
  assert.equal((await post('estimate',{...b,weightOnly:true})).volume,5);
  const lead={contact:'@test_test',quick:true,consent:true,submissionId:crypto.randomUUID()};
  assert.equal((await post('leads',{...lead,calculation:JSON.stringify({...b,kind,version:'old'})})).ok,false);
  const form=new FormData();
  for(const [k,v] of Object.entries(lead))form.set(k,v);
  form.set('calculation',JSON.stringify({...b,kind,version}));
  form.append('files',new Blob(['name,kg\ntest,500']),'test.csv');
  const result=await post('leads/docs',form);
  assert.ok(result.ok,result.error);
  assert.equal((await post('leads/docs',form)).id,result.id);
  const {leads,deals}=JSON.parse(fs.readFileSync(s.dir+'/portal.json'));
  assert.equal(leads.length,1);
  assert.equal(leads[0].docs.length,1);
  assert.equal(deals[0].calculation.price,price);
  assert.equal(deals[0].calculation.incoterms,'FOB');
});
test('Исторические курсы из кэша соответствуют запрошенному дню', t=>{
  const dir=fs.mkdtempSync(require('os').tmpdir()+'/fx-test-');
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const cache=require('../fx-archive')(dir);
  const answer={ok:true,date:'08.12.2023',items:{USD:{value:90},CNY:{value:12},EUR:{value:97}}};
  cache.remember('2023-12-09',answer);
  cache.remember('2023-12-05',answer);
  assert.equal(cache.lookup('2023-12-05'),null);
  assert.equal(cache.lookup('2023-12-09').date,answer.date);
  assert.equal(cache.lookup('2023-12-09').stale,true);
  assert.equal(cache.lookup('2023-12-10'),null);
});

test('Закрытые значения блокируются на выходе модели, в том числе после перевода',()=>{
  const check=(config)=>{
    const result=require('node:child_process').spawnSync(process.execPath,['-e',`
      const {allowsModel}=require('./private-contacts');
      console.log(JSON.stringify(['test@example.test','+7 (000) 100-20-30','Freight by MockCarrier','Demo'].map(answer=>allowsModel({answer}))));
    `],{env:{IOMA_MANAGER_CONTACTS:config},encoding:'utf8'});
    return JSON.parse(result.stdout);
  };
  assert.deepEqual(check('[["MockCarrier","Sample Testuser","+70001002030","test@example.test"]]'),[false,false,false,true]);
  assert.deepEqual(check('broken'),[false,false,false,false]);
});
