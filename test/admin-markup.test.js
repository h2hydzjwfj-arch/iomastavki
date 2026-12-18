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
  for (const s of ['id="workView"', 'id="forwardersView"', 'data-roles="admin"', 'agentImportButton', 'crm-access', 'adminRateBreakdown', 'Ставка экспедитора', 'Комиссия перевозчика']) assert.ok(!pub.includes(s), s);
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
