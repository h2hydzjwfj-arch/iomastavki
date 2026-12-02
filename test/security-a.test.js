'use strict';
// Защита, этап A: служебные скрипты — только администратору; без «зашитого» пароля; номера КП криптостойкие; здоровье без подробностей гостю.
const test = require('node:test'); const assert = require('node:assert');
const { startServer } = require('./helpers');
test('этап A на живом сервере', async () => {
  const s = await startServer(8931);
  try {
    const B = s.base;
    const protectedScripts = ['crm-ui.js', 'crm-calc-ui.js', 'crm-tasks-ui.js', 'crm-clients-ui.js', 'crm-sys-ui.js', 'crm-rates-ui.js', 'crm-fact-ui.js', 'crm-format.js', 'fact.js', 'contract.js', 'tnved-ui.js', 'etrn-assist-ui.js', 'ops-ui.js', 'reminders-ui.js', 'journal-ui.js', 'site-edit.js', 'site-dev.js'];
    for (const file of protectedScripts) {
      const response = await fetch(B + '/' + file);
      assert.strictEqual(response.status, 404, 'гостю открыт ' + file);
      assert.match(response.headers.get('vary') || '', /cookie/i, 'нет Vary: Cookie у ' + file);
    }
    assert.strictEqual((await fetch(B + '/crm-kit.js')).status, 200);
    const guestIndex = await fetch(B + '/');
    assert.match(guestIndex.headers.get('vary') || '', /cookie/i, 'нет Vary: Cookie у гостевой страницы');
    const h = await guestIndex.text();
    for (const file of protectedScripts) assert.ok(!h.includes('src="/' + file), 'в разметке гостя подключён ' + file);
    for (const id of ['workView', 'forwardersView']) assert.ok(!h.includes('id="' + id + '"'), 'гостю отдан служебный раздел ' + id);
    const reg = await fetch(B + '/api/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Тестовый клиент', email: 'asset-guard@ci.test', password: 'client-pass-123' }) });
    assert.strictEqual(reg.status, 200, 'не удалось создать тестового клиента');
    const clientCookie = reg.headers.get('set-cookie').split(';')[0];
    const clientIndex = await fetch(B + '/', { headers: { cookie: clientCookie } });
    assert.match(clientIndex.headers.get('vary') || '', /cookie/i, 'нет Vary: Cookie у страницы клиента');
    const clientHtml = await clientIndex.text();
    for (const id of ['workView', 'forwardersView']) assert.ok(!clientHtml.includes('id="' + id + '"'), 'клиенту отдан служебный раздел ' + id);
    for (const file of protectedScripts) {
      const response = await fetch(B + '/' + file, { headers: { cookie: clientCookie } });
      assert.strictEqual(response.status, 404, 'клиент получил служебный скрипт ' + file);
      assert.match(response.headers.get('vary') || '', /cookie/i, 'нет Vary: Cookie у ' + file);
      assert.ok(!clientHtml.includes('src="/' + file), 'в разметке клиента подключён ' + file);
    }
    const r = await fetch(B + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login: 'admin', password: 'ci-admin-pass-123' }) });
    assert.strictEqual(r.status, 200); const ck = r.headers.get('set-cookie').split(';')[0];
    for (const file of protectedScripts) {
      const a = await fetch(B + '/' + file, { headers: { cookie: ck } });
      assert.strictEqual(a.status, 200, 'администратор не получил ' + file);
      assert.match(a.headers.get('cache-control'), /private/, 'не private cache для ' + file);
      assert.match(a.headers.get('vary') || '', /cookie/i, 'нет Vary: Cookie у ' + file);
    }
    const adminIndex = await fetch(B + '/', { headers: { cookie: ck } });
    assert.match(adminIndex.headers.get('vary') || '', /cookie/i, 'нет Vary: Cookie у страницы администратора');
    const ha = await adminIndex.text();
    for (const id of ['workView', 'forwardersView']) assert.ok(ha.includes('id="' + id + '"'), 'администратору не отдан раздел ' + id);
    for (const file of protectedScripts) assert.ok(ha.includes('src="/' + file), 'в разметке администратора отсутствует ' + file);
    const hg = await (await fetch(B + '/api/health')).json(); assert.ok(hg.ok && !('storageIssue' in hg));
    assert.strictEqual((await fetch(B + '/api/tools/sources')).status, 401);
  } finally { s.proc.kill(); }
});
test('без ADMIN_PASSWORD_HASH и своего пароля «зашитый» пароль не пускает', async () => {
  const s = await startServer(8932, { ADMIN_PASSWORD_HASH: '' });
  try {
    for (const pw of ['admin', 'password', 'iomastavka', '123456']) {
      const r = await fetch(s.base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login: 'admin', password: pw }) });
      assert.strictEqual(r.status, 401);
    }
  } finally { s.proc.kill(); }
});
test('CSP в силе: свой nonce на каждую страницу, встроенные обработчики запрещены', async () => {
  const s = await startServer(8933);
  try {
    const r = await fetch(s.base + '/raschet'), csp = r.headers.get('content-security-policy'), h = await r.text();
    assert.ok(csp && /script-src 'self' 'nonce-[A-Za-z0-9+/=]+'/.test(csp) && /script-src-attr 'none'/.test(csp) && /object-src 'none'/.test(csp));
    const n = csp.match(/'nonce-([^']+)'/)[1]; assert.ok(h.includes('<script nonce="' + n + '">'), 'встроенный скрипт без nonce');
    assert.ok(!/\son(click|load|error|change|submit)=/i.test(h), 'в разметке встроенный обработчик');
    const n2 = (await fetch(s.base + '/raschet')).headers.get('content-security-policy').match(/'nonce-([^']+)'/)[1]; assert.notStrictEqual(n, n2);
  } finally { s.proc.kill(); }
});
