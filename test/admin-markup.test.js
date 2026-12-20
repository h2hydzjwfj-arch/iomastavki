'use strict';
const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const path = require('path');
// Разметка CRM не должна попадать гостям: проверяем ту же вырезку, что делает server.js
test('гостевая страница без разделов администратора', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const code = src.slice(src.indexOf('const ADMIN_JS'), src.indexOf('function isAdminReq'));
  const { publicIndex } = new Function(code + '; return { publicIndex };')();
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const pub = publicIndex(html);
  assert.ok(html.includes('id="workView"'));
  for (const s of ['id="workView"', 'id="forwardersView"', 'id="kbView"', 'data-roles="admin"', 'agentImportButton', 'crm-access', 'adminRateBreakdown', 'calcForwarderAdmin', 'forwarderBtn', 'Ставка экспедитора', 'Комиссия перевозчика']) assert.ok(!pub.includes(s), s);
  assert.ok(pub.includes('id="cabinetView"') && pub.includes('id="homeView"'));
  assert.strictEqual((pub.match(/<section\b/g) || []).length, (pub.match(/<\/section>/g) || []).length);
});

test('скрипты рабочего места не попадают в гостевую разметку', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const code = src.slice(src.indexOf('const ADMIN_JS'), src.indexOf('function isAdminReq'));
  const { publicIndex } = new Function(code + '; return { publicIndex };')();
  const pub = publicIndex(fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'));
  for (const f of ['crm-ui.js', 'crm-calc-ui.js', 'fact.js', 'crm-fact-ui.js', 'contract.js', 'site-edit.js', 'kb.js']) assert.ok(!pub.includes('src="/' + f), f);
  for (const f of ['app.js', 'portal-ui.js', 'crm-kit.js', 'robot-ui.js', 'hub.js']) assert.ok(pub.includes('src="/' + f), f);
});

test('калькулятор имеет единственный inline select, детали и таблицу без старой карточки',()=>{
  const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
  const calc=html.slice(html.indexOf('id="calculatorView"'),html.indexOf('id="forwardersView"'));
  assert.match(calc, /class="v3-head"><h1[^>]*>[^<]+<\/h1><p>[^<]+<\/p><\/div>/);
  assert.match(calc, /id="incotermSelect"[^>]*><option>EXW<\/option><option>FCA<\/option><option>FOB<\/option><option>CIF<\/option><option>DAP<\/option><option>DDP<\/option>/);
  const details=calc.slice(calc.indexOf('<details id="calcAdditional"'),calc.indexOf('</details>'));
  for(const id of ['pieces','length','width','height','autoVolumetricWeight','v3dg'])assert.ok(details.includes('id="'+id+'"'),id);
  assert.ok(!calc.includes('id="v3ring"')&&!calc.includes('class="k v3c-hero"'));
  assert.ok(calc.indexOf('id="calcRateUpload"')>calc.indexOf('id="v3opts"'));
  assert.match(calc, /data-roles="admin" data-click-for="rateFileUpload"/);
  const script=fs.readFileSync(path.join(__dirname,'..','pages-ui.js'),'utf8');
  assert.ok(!script.includes('calcTermsPopover'));
  assert.ok(!script.includes('#workView tbody')&&!script.includes('#cabinetView tbody'));
});

test('главная и расчёт используют единственную форму без демонстрационных значений',()=>{
  const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
  const hub=html.slice(html.indexOf('id="homeView"'),html.indexOf('id="servicesView"'));
  for(const id of ['calculatorView','weight','fromCity','toCity','incotermSelect','length','width','height','hubLead','frDocs','frTracking']){
    assert.strictEqual(html.split('id="'+id+'"').length-1,1,id);
    assert.ok(hub.includes('id="'+id+'"'),id);
  }
  assert.ok(!html.includes('id="quickStart"'));
  for(const id of ['weight','length','width','height','fromCity','toCity']){
    const input=html.match(new RegExp('<input[^>]*id="'+id+'"[^>]*>'))[0];
    assert.ok(!/\bvalue=/.test(input),input);
  }
  const ux=fs.readFileSync(path.join(__dirname,'..','calc-ux.js'),'utf8');
  assert.ok(!ux.includes('set("fromCity","Шанхай")'));
  const hubJS=fs.readFileSync(path.join(__dirname,'..','home-quick.js'),'utf8');
  assert.ok(!hubJS.includes("fetch('/api/estimate'"));
  assert.match(hubJS,/IOMA_HUB_LEAD/);
  assert.match(hubJS,/\/api\/leads\/docs/);
  const home=fs.readFileSync(path.join(__dirname,'..','home.js'),'utf8');
  assert.match(home,/\[A-Z\]\{4\}\\d\{7\}/);
  assert.match(home,/\/api\/my\/shipments/);
});

test('калькулятор не перезаписывает API аккаунта и прямые ссылки используют отдельный хаб',()=>{
  const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
  assert.match(read('home-quick.js'),/window\.IOMA_CALC_HUB=\{select\}/);
  assert.doesNotMatch(read('home-quick.js'),/window\.IOMA_HUB=/);
  for(const f of ['app.js','pages.js'])assert.match(read(f),/IOMA_CALC_HUB\?\.select\?\./);
  assert.match(read('hub.js'),/window\.IOMA_HUB=/);
});

test('публичный калькулятор без совета CRM даже при входе администратора',()=>{
 const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
 assert.doesNotMatch(read('app.js'),/showRecommendation|Совет: присмотритесь|api\/rates\/recommend/);
 assert.doesNotMatch(read('index.html'),/id="recommendation"/);
 const ux=read('calc-ux.js');
 assert.match(ux,/phRoutes/);assert.match(ux,/field.placeholder=value/);
 assert.match(read('studio.js'),/aside.inert=true/);
 assert.match(read('concierge.css'),/#knowledgeBook\[open\]/);
});

test('главная — крупный выбор Китай → Россия перед общей формой',()=>{
  const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
  const html=read('index.html'), start=html.slice(html.indexOf('id="routeStart"'),html.indexOf('id="calculatorView"'));
  for(const [key,name] of [['from','Шанхай'],['to','Москва']]){
    assert.match(start,new RegExp('data-city="'+key+'"[^>]*>.*?<strong[^>]*>'+name+'</strong>'));
  }
  assert.match(start,/id="rtMode"/);
  assert.match(start,/id="routeContinue"[^>]+aria-controls="calculatorView"/);
  const js=read('home-quick.js');
  assert.match(js,/geo.search\(input.value,key,50,true\)/);
  assert.match(js,/setCity\(key,city.name,city.id\)/);
  assert.match(js,/\.\.\.cities,\.\.\.locationFields\(\)/);
  assert.match(js,/window.IOMA_PLANNER.update\(patch\)/);
});
