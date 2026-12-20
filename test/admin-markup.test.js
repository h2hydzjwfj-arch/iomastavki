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
  for (const s of ['id="workView"', 'id="forwardersView"', 'data-roles="admin"', 'agentImportButton', 'crm-access', 'adminRateBreakdown', 'calcForwarderAdmin', 'forwarderBtn', 'Ставка экспедитора', 'Комиссия перевозчика']) assert.ok(!pub.includes(s), s);
  assert.ok(pub.includes('id="cabinetView"') && pub.includes('id="homeView"'));
  assert.strictEqual((pub.match(/<section\b/g) || []).length, (pub.match(/<\/section>/g) || []).length);
});

test('скрипты рабочего места не попадают в гостевую разметку', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const code = src.slice(src.indexOf('const ADMIN_JS'), src.indexOf('function isAdminReq'));
  const { publicIndex } = new Function(code + '; return { publicIndex };')();
  const pub = publicIndex(fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'));
  for (const f of ['crm-ui.js', 'crm-calc-ui.js', 'fact.js', 'crm-fact-ui.js', 'contract.js', 'site-edit.js']) assert.ok(!pub.includes('src="/' + f), f);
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
