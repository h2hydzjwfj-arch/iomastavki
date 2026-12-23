'use strict';
// Защита, этап A: служебные скрипты — только администратору; без «зашитого» пароля; номера КП криптостойкие; здоровье без подробностей гостю.
const test = require('node:test'); const assert = require('node:assert');
const { startServer } = require('./helpers');
test('этап A на живом сервере', async () => {
  const s = await startServer(8931);
  try {
    const B = s.base;
    for (const f of ['crm-ui.js', 'crm-calc-ui.js', 'fact.js', 'contract.js', 'journal-ui.js']) assert.strictEqual((await fetch(B + '/' + f)).status, 404, 'гостю открыт ' + f);
    assert.strictEqual((await fetch(B + '/crm-kit.js')).status, 404);
    const h = await (await fetch(B + '/')).text(); assert.ok(!/crm-calc-ui\.js|fact\.js/.test(h), 'в разметке гостя служебные скрипты');
    const r = await fetch(B + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login: 'admin', password: 'ci-admin-pass-123' }) });
    assert.strictEqual(r.status, 200); const ck = r.headers.get('set-cookie').split(';')[0];
    const a = await fetch(B + '/crm-calc-ui.js', { headers: { cookie: ck } }); assert.strictEqual(a.status, 200); assert.match(a.headers.get('cache-control'), /private/);
    assert.ok(!(await (await fetch(B + '/', {headers:{cookie:ck}})).text()).includes('crm-calc-ui.js'));
    const ha = await (await fetch(B + '/rabota', { headers: { cookie: ck } })).text(); assert.ok(ha.includes('crm-calc-ui.js'));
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
    const n = csp.match(/'nonce-([^']+)'/)[1];
    assert.ok(h.includes('<script nonce="' + n + '">'), 'встроенный скрипт без nonce');
    assert.doesNotMatch(h, /id="(?:workView|kbView|forwarderBtn)"/);
    assert.ok(!/\son(click|load|error|change|submit)=/i.test(h), 'в разметке встроенный обработчик');
    const n2 = (await fetch(s.base + '/raschet')).headers.get('content-security-policy').match(/'nonce-([^']+)'/)[1]; assert.notStrictEqual(n, n2);
  } finally { s.proc.kill(); }
});
