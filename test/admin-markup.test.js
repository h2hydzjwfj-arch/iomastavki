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

test('главная использует единый B2B-виджет и одну универсальную заявку',()=>{
 const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
 for(const id of ['invoiceTab','parametersTab','mainCalculator','mainQuote','mainCabinet','mainLanguage','v3leadForm','fromCity','toCity','incotermSelect'])assert.strictEqual(html.split('id="'+id+'"').length-1,1,id);
 assert.match(html, /id="invoiceTab"[^>]*aria-selected="true"/);
 assert.match(html, /id="parametersPanel"[^>]*hidden/);
 assert.ok(!html.includes('id="hubLeadForm"'));
 for(const id of ['mainFrom','mainTo']){
  const input=html.match(new RegExp('<input[^>]*id="'+id+'"[^>]*>'))[0];
  assert.ok(!/\bvalue=/.test(input),input);
 }
 const shell=fs.readFileSync(path.join(__dirname,'..','b2b-home.js'),'utf8');
 assert.match(shell,/api\/documents\/analyze/);assert.match(shell,/api\/estimate/);
 assert.match(shell,/IOMA_MAIN_CALC/);assert.doesNotMatch(shell,/window\.IOMA_HUB=/);
});

test('калькулятор не перезаписывает API аккаунта и прямые ссылки используют отдельный хаб',()=>{
  const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
  assert.match(read('home-quick.js'),/window\.IOMA_CALC_HUB=\{select\}/);
  assert.doesNotMatch(read('home-quick.js'),/window\.IOMA_HUB=/);
  assert.match(read('app.js'),/IOMA_MODAL\.open/);
  assert.match(read('pages.js'),/IOMA_CALC_HUB\?\.select\?\./);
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

test('главная содержит понятный ввод маршрута, метрики и отдельный трекинг',()=>{
 const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
 const main=html.slice(html.indexOf('id="homeView"'),html.indexOf('id="calculatorView"'));
 assert.match(main,/id="mainFrom"[^>]+placeholder="Город или порт в Китае"/);
 assert.match(main,/id="mainTo"[^>]+placeholder="Город в России"/);
 assert.match(main,/class="b2b-facts"/);
 assert.match(html,/data-open-view="trackView"/);
 assert.ok(!html.includes('id="routeStart"'));
});
