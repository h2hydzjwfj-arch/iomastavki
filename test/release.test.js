'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, ADMIN_PASS } = require('./helpers');
const { titles } = require('../public-site');
const { price } = require('../customer-pricing');
test('Резервный разбор берёт только однозначные итоги с единицами', () => {
  const { packingTotals } = require('../docparse');
  const file = (s) => ({ name:'packing.csv', buf:Buffer.from(s) });
  const good = file('Total gross weight (kg);540\nTotal volume;3.2 CBM');
  assert.deepEqual(packingTotals([good]), { grossKg:540, volumeM3:3.2 });
  assert.equal(packingTotals([good,good]), null);
  for (const value of ['1,500 kg','-4 kg','120 lb','500','540 kg\nTotal gross weight 500 kg']) {
    assert.equal(packingTotals([file('Total gross weight '+value+'\nTotal volume 3 CBM')]), null);
  }
  assert.equal(packingTotals([good,{name:'scan.jpg',buf:Buffer.alloc(0)}]),null);
  const guide = require('../trade-guide');
  assert.match(guide.lookup('Какие документы нужны?'),/упаковочный лист/);
  assert.match(guide.lookup('Чем EXW отличается от FOB?'),/на борт/);
});
function priced(mode, fields = {}, agent = {}, settings) {
  const kind = mode === 'rail' ? 'fcl_rail' : mode;
  const options = [{ price: 1000, mode, kind, days: [10, 20] }];
  return price(
    { ok: true, options, incoterms: fields.incoterms || 'FOB' },
    fields,
    80,
    0,
    { [kind]: agent },
    settings,
  );
}
test('Розничный тариф, терминал и опции', () => {
  assert.equal(priced('air', { incoterms: 'EXW' }).options[0].price, 1150);
  assert.equal(priced('sea').options[0].price, 1325);
  assert.equal(priced('auto', { delivery: true }).options[0].price, 1312.5);
  assert.equal(priced('rail').options[0].price, 1000 + (15000 + 48200) / 80);
  assert.equal(priced('rail', {}, { terminalIncluded: true }).options[0].price, 1187.5);
  const q = priced('sea', { marking: 'first', units: 1000, empty: 'outside', outsideKm: 10, clearance: 'broker' })
    .options[0];
  assert.equal(q.price, Math.round((1325 + (15520 + 31200 + 25625) / 80) * 100) / 100);
  assert.equal(q.maxPrice - q.price, 125);
  assert.equal(
    priced('air', { marking: 'work', units: 100, clearance: 'ecp' }).options[0].price,
    1000 + (8052 + 20000) / 80,
  );
  assert.equal(priced('rail', { equipment: '20DC', transport: 'rail' }).ok, false);
  assert.equal(priced('rail', { equipment: '20DC', paired: true, transport: 'rail' }).ok, true);
  assert.equal(priced('rail', { equipment: 'FR', transport: 'rail' }).ok, false);
  assert.equal(priced('air', { marking: 'first', units: -3 }).ok, false);
  assert.equal(
    priced('air', { clearance: 'broker' }, {}, { declarant: { broker: 32000 } }).options[0].price,
    1400,
  );
});
test('Отдельные документы, актуальный курс, роли и изоляция контактов', async (t) => {
  const s = await startServer(3949, {
    IOMA_MANAGER_CONTACTS: JSON.stringify([['SamplePartner', 'SamplePrivate']]),
  });
  t.after(() => s.proc.kill());
  const req = (path, body, cookie = '') =>
    fetch(s.base + path, {
      method: body ? 'POST' : 'GET',
      headers: { cookie, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
  const seen = new Set();
  for (const path of Object.keys(titles)) {
    const r = await req(path);
    assert.equal(r.status, 200);
    const html = await r.text();
    assert.doesNotMatch(html, /SamplePrivate|SamplePartner|modalRoot|view-layer/);
    if (path === '/') assert.doesNotMatch(html, /<form|<dialog|type="password"|invoicePanel/);
    if (path !== '/zayavka') assert.match(html, /aria-current="page"/);
    seen.add(html.match(/<title>(.*?)<\/title>/)[1]);
  }
  assert.equal(seen.size, Object.keys(titles).length);
  assert.equal((await req('/api/manager/contacts')).status, 401);
  assert.equal((await req('/private-contacts.js')).status, 404);
  const reply = await (await req('/api/logist', { text: 'SamplePrivate' })).json();
  assert.ok(reply.ok);
  assert.doesNotMatch(reply.answer, /SamplePrivate/i);
  const admin = (await req('/api/login', { login: 'admin', password: ADMIN_PASS })).headers
    .get('set-cookie')
    .split(';')[0];
  const agents = await (await req('/api/crm/agents', null, admin)).json();
  assert.ok(agents.items.some((a) => a.contact === 'SamplePrivate'));
  const rates = await (await req('/api/fx')).json();
  assert.ok(rates.rates.CNY && rates.rates.EUR && rates.rates.USD);
  const cargo = { weight: 500, volume: 2, incoterms: 'EXW', transport: 'auto', clearance: 'ecp', delivery: true };
  const r = await (await req('/api/estimate', cargo)).json();
  assert.equal(r.options[0].price, 690 + 900 + 150 + (20000 + 20000 + 5000) / 80);
  assert.equal(r.assumedRoute, true);
  const saved = await (await req('/api/quotes', { ...cargo, kind: r.options[0].kind, price: 1 })).json();
  assert.equal(saved.quote.price, r.options[0].price);
  assert.deepEqual(saved.quote.breakdown, r.options[0].breakdown);
});
