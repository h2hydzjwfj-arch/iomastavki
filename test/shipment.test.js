'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, ADMIN_PASS } = require('./helpers');
test('Карточка груза: права двух клиентов, неизменяемые версии, расчёт и отчёты', async (t) => {
  const s = await startServer(3991);
  t.after(() => s.proc.kill());
  const call = (cookie, url, data, method = data ? 'POST' : 'GET') => {
    const file = data instanceof FormData;
    return fetch(s.base + url, {
      method,
      headers: { cookie, ...(file ? {} : { 'Content-Type': 'application/json' }) },
      body: file ? data : JSON.stringify(data),
    });
  };
  async function auth(url, data) {
    const r = await call('', url, data);
    assert.equal(r.status, 200);
    return r.headers.get('set-cookie').split(';')[0];
  }
  const register = (email) => auth('/api/register', { email, name: 'Клиент', password: 'pass-client-1234' });
  const a = await register('first@ioma.test'),
    b = await register('second@ioma.test');
  const admin = await auth('/api/login', { login: 'admin', password: ADMIN_PASS });
  const { items } = await (await call(admin, '/api/clients')).json();
  const clientId = items.find((x) => x.email === 'first@ioma.test').id;
  const { item } = await (
    await call(admin, '/api/shipments', {
      clientId,
      number: '1042',
      from: 'Шанхай',
      to: 'Владивосток',
      cargo: 'Магниты',
      note: 'Служебное',
      weight: 10000,
      volume: 12,
    })
  ).json();
  const path = '/api/shipments/' + item.id;
  const patch = (who, x) => call(who, path, x, 'PATCH');
  const finance = {
    scheme: 'supply',
    waypoint: 'Москва',
    agreed: '1450000',
    received: '1000000',
    logistics: 610000,
    customs: 200000,
    services: 10000,
  };
  const payload = { finance, revision: item.updatedAt, stage: 'ru', nowCity: 'Москва', eta: '5–9 дней' };
  assert.equal((await patch(a, payload)).status, 403);
  assert.equal((await patch(admin, { ...payload, finance: { ...finance, agreed: -1 } })).status, 400);
  assert.equal((await patch(admin, payload)).status, 200);
  assert.equal((await patch(admin, payload)).status, 409);
  const form = (name, text, previousId) => {
    const f = new FormData();
    f.append('file', new Blob([text]), name);
    if (previousId) f.append('previousId', previousId);
    return f;
  };
  const upload = (who, ...args) => call(who, path + '/docs', form(...args));
  assert.equal((await upload(b, 'other.txt', 'test')).status, 404);
  const staff = (await (await upload(admin, 'Invoice.xlsx', 'staff')).json()).item.docs[0];
  assert.equal((await upload(a, 'Invoice.xlsx', 'a', staff.id)).status, 409);
  await upload(a, 'Invoice_v1.xlsx', 'first');
  const r = await (await upload(a, 'Invoice v2.xlsx', 'second')).json();
  assert.ok(!JSON.stringify(r).includes('Служебное'));
  const x = r.item;
  assert.equal(x.finance.spent, 820000);
  assert.equal(x.finance.balance, 450000);
  assert.equal(x.docs.length, 3);
  const [, v1, v2] = x.docs;
  assert.ok(v1.archived && !v2.archived && !x.docs[0].archived);
  assert.equal(v2.version, 2);
  assert.equal(v1.groupId, v2.groupId);
  assert.ok(Date.parse(v2.uploadedAt));
  assert.equal((await upload(a, 'new.xlsx', 'third', v2.id)).status, 200);
  assert.equal((await upload(a, 'other.xlsx', 'fourth', v2.id)).status, 409);
  const doc = path + '/docs/' + v1.id;
  assert.equal(await (await call(a, doc)).text(), 'first');
  assert.equal((await call(a, doc, undefined, 'DELETE')).status, 403);
  assert.equal((await call(admin, doc, undefined, 'DELETE')).status, 409);
  for (const url of [doc, path + '/docs.zip', path + '/report.pdf', path + '/report.xlsx']) {
    assert.equal((await call(b, url)).status, 404);
    const resp = await call(a, url);
    assert.equal(resp.status, 200);
    assert.match(resp.headers.get('cache-control'), /no-store/);
    const body = Buffer.from(await resp.arrayBuffer());
    if (url.endsWith('xlsx')) assert.ok(body.includes('xl/worksheets/sheet1.xml'));
    if (url.endsWith('pdf')) assert.ok(body.toString('ascii', 0, 4) === '%PDF');
  }
  const detail='/api/my/shipments/'+item.id;
  const current=await (await call(a,detail)).json();
  assert.equal(current.item.docs.length,4);
  assert.equal((await (await call(a,detail+'?revision='+current.item.updatedAt)).json()).unchanged,true);
  assert.equal((await call(admin,path,{},'DELETE')).status,400);
  assert.equal((await call(admin,path,{reason:'Выдан клиенту'},'DELETE')).status,200);
  assert.equal((await call(a,detail)).status,404);
  assert.equal((await call(admin,path+'/restore',{reason:'Запрос отчёта'})).status,200);
  assert.equal((await (await call(a,detail)).json()).item.docs.length,4);
  assert.equal((await call(a, '/api/manager/site')).status, 403);
  assert.equal((await call(a, '/api/manager/contacts')).status, 403);
  assert.equal((await call(a, '/api/admin/news/photos', {})).status, 403);
  assert.equal((await call('', '/api/leads', { quick: true, contact: '@demo', consent: true })).status, 200);
  assert.equal((await call('', '/api/leads', { quick: true, contact: '  ', consent: true })).status, 400);
  assert.equal((await call('', '/')).headers.get('x-robots-tag'), null);
  assert.match((await call(a, '/lk')).headers.get('x-robots-tag'), /noindex/);
  assert.match(await (await call('', '/robots.txt')).text(), /Sitemap: /);
  assert.equal(
    (
      await call(
        admin,
        '/api/manager/site',
        { person: 'Роман', phone: '+79535505654', telegram: 'iomasd', counter: '12345678' },
        'PUT',
      )
    ).status,
    200,
  );
  assert.match(await (await call('', '/')).text(), /data-counter="12345678"/);
  for (const url of ['/lk', '/admin', '/'])
    assert.doesNotMatch(await (await call(admin, url)).text(), /data-counter=/);
});
test('Финансы: копейки, переплата и неподтверждённые данные', () => {
  const { summary, parse } = require('../shipment-report');
  assert.equal(summary({}).balance, null);
  const f = summary({
    finance: parse({ scheme: 'freight', agreed: '1,01', received: '1.02', customs: 0.1, services: 0.2 }),
  });
  assert.equal(f.spent, 0.3);
  assert.equal(f.balance, -0.01);
});
