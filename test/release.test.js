'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, ADMIN_PASS } = require('./helpers');
const { titles } = require('../public-site');
const { price } = require('../customer-pricing');
test('Резервный разбор берёт только однозначные итоги с единицами', () => {
  const { packingTotals } = require('../docparse');
  const file = (s) => ({ name: 'packing.csv', buf: Buffer.from(s) });
  const good = file('Total gross weight (kg);540\nTotal volume;3.2 CBM');
  assert.deepEqual(packingTotals([good]), { grossKg: 540, volumeM3: 3.2 });
  assert.equal(packingTotals([good, good]), null);
  for (const value of ['1,500 kg', '-4 kg', '120 lb', '500', '540 kg\nTotal gross weight 500 kg']) {
    assert.equal(packingTotals([file('Total gross weight ' + value + '\nTotal volume 3 CBM')]), null);
  }
  assert.equal(packingTotals([good, { name: 'scan.jpg', buf: Buffer.alloc(0) }]), null);
  const guide = require('../trade-guide');
  assert.match(guide.lookup('Какие документы нужны?'), /упаковочный лист/);
  assert.match(guide.lookup('Чем EXW отличается от FOB?'), /на борт/);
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
  assert.equal(priced('sea').options[0].price, 1300);
  assert.equal(priced('sea').options[0].maxPrice, 1350);
  const custom = priced('sea', { empty:'outside', outsideKm:4 }, {}, {
    arrival:{ emptyMin:16000, emptyMax:20000, outsideKm:100 },
    markups:{ sea:{amount:280, maxAmount:330} },
  }).options[0];
  assert.equal(custom.price, 1280 + 16400 / 80);
  assert.equal(custom.maxPrice, 1330 + 20400 / 80);
  assert.equal(priced('auto', { delivery: true }).options[0].price, 1312.5);
  assert.equal(priced('rail').options[0].price, 1000 + (15000 + 48200) / 80);
  assert.equal(priced('rail', {}, { terminalIncluded: true }).options[0].price, 1187.5);
  const q = priced('sea', {
    marking: 'first',
    units: 1000,
    empty: 'outside',
    outsideKm: 10,
    clearance: 'broker',
  }).options[0];
  assert.equal(q.price, Math.round((1300 + (15520 + 31200 + 25625) / 80) * 100) / 100);
  assert.equal(q.maxPrice - q.price, 175);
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
    IOMA_MANAGER_CONTACTS: JSON.stringify([
      ['SamplePartner', 'SamplePrivate', '+7 900 345 67 89', 'foreign_staff@example.test'],
    ]),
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
  const item = { company:'Тест сохранения', from:'Иу', to:'Тула', mode:'rail', rate:42 };
  const imported = await req('/api/rates/import-local', { records:[item] }, admin);
  assert.equal(imported.status, 200);
  const data = () => JSON.parse(require('node:fs').readFileSync(require('node:path').join(s.dir, 'rates.json'), 'utf8'));
  assert.ok(data().records.some(row => row.company === item.company && row.rate === item.rate));
  await req('/api/manager/fx', {}, admin);
  assert.ok(data().records.some(row => row.company === item.company && row.rate === item.rate));
  const agents = await (await req('/api/crm/agents', null, admin)).json();
  assert.ok(!agents.items.some((a) => a.contact === 'SamplePrivate'));
  const directory = await (await req('/api/manager/contacts',null,admin)).json();
  assert.ok(directory.items.some(a=>a.includes('SamplePrivate')));
  for (const sample of [
    '8-900-345-67-89',
    'FOREIGN_STAFF@EXAMPLE.TEST',
    'Контакт подрядчика',
    'Ф е с к о',
    'F-a-s-t-r-a-n-s',
  ]) {
    const answer = await (await req('/api/logist', { text: sample })).json();
    assert.match(answer.answer, /закрыты/);
  }
  assert.equal((await req('/api/admin/news')).status, 401);
  assert.equal((await req('/api/admin/news', {}, admin)).status, 400);
  const article = {
    title: 'Морской фрахт',
    body: require('./news-fixture').body+'\n\nФинальный абзац',
    author: 'Тестовый автор',
    outlet: 'Журнал',
    link: 'https://example.test/news',
  };
  for (const key of Object.keys(article)) {
    assert.equal((await req('/api/admin/news', { ...article, [key]: ' ' }, admin)).status, 400);
  }
  assert.equal((await req('/api/admin/news', { ...article, body: 'SamplePrivate' }, admin)).status, 400);
  assert.equal((await req('/api/admin/news', { ...article, link: 'example.test' }, admin)).status, 400);
  assert.equal((await req('/api/admin/news',{...article,body:'Только анонс.'},admin)).status,400);
  const written = await (await req('/api/admin/news', article, admin)).json();
  assert.ok(written.slug);
  assert.equal((await req('/api/manager/fx', {})).status, 401);
  assert.equal((await (await req('/api/manager/fx', {}, admin)).json()).rates.CNY, 11);
  for (let i = 0; i < 9; i++) {
    const title = 'Тест <' + i + '>';
    assert.equal((await req('/api/admin/news', { ...article, title, link: article.link + i }, admin)).status, 200);
    assert.equal((await req('/api/cases', { goods: title, from:'Шанхай', to:'Москва' }, admin)).status, 200);
  }
  for (const url of ['/news', '/cases']) {
    const html = await (await req(url)).text();
    const first = html.split('id="feed">')[1].split('<template id="moreCards">')[0];
    assert.equal((first.match(/<article /g) || []).length, 8);
    assert.match(first, /Тест &lt;8/);
    assert.doesNotMatch(first, /Тест &lt;0|Тест <8/);
    assert.match(html.split('<template id="moreCards">')[1], /Тест &lt;0/);
  }
  const page = await (await req('/news/' + written.slug)).text();
  assert.ok(
    page.includes('Финальный абзац') &&
      page.includes('Тестовый автор') &&
      page.includes('Оригинал материала'),
  );
  const g = await req('/admin');
  assert.match(g.url, /\/lk\?next=admin$/);
  const wizard = {
    wizard: true,
    scenario: 'freight',
    count: 3,
    incoterms: 'FOB',
    weight: 740,
    volume: 987,
    unit: 'cm',
    length: 120,
    width: 80,
    height: 95,
  };
  const computed = await (await req('/api/estimate', wizard)).json();
  for (const incoterms of ['EXW','FOB','FCA','CIF']) {
    const estimate = await (await req('/api/estimate', { ...wizard, incoterms })).json();
    assert.equal(estimate.incoterms, incoterms);
  }
  assert.equal(computed.volume, 2.736);
  assert.equal(computed.assumedRoute, true);
  for (const patch of [
    { count: 0 },
    { width: 0 },
    { height: -1 },
    { from: 'Unknown' },
    { fromId: 'XXX' },
    { weight: 0, weightOnly: true },
  ]) {
    assert.equal((await req('/api/estimate', { ...wizard, ...patch })).status, 400);
  }
  const rough = await (await req('/api/estimate', { ...wizard, weightOnly: true })).json();
  assert.equal(rough.volume, wizard.weight / 100);
  assert.equal(rough.weightOnly, true);
  assert.equal(rough.assumedVolume, true);
  assert.ok(rough.options[0].price > 0);
  const en = await (await req('/api/i18n/dict?lang=en')).json();
  assert.equal(en.map['Войти'], 'Sign in');
  assert.doesNotMatch(JSON.stringify(en), /SamplePrivate|SamplePartner/);
  const rejected = await (
    await req('/api/i18n', { lang: 'zh', items: ['Мой личный документ'] }, admin)
  ).json();
  assert.deepEqual(rejected.map, {});
  const estimate = { weight: 500, volume: 2, professional: true, transport: 'auto', incoterms: 'EXW' };
  const getQuote = async (scenario, cookie) =>
    (await (await req('/api/estimate', { ...estimate, scenario }, cookie)).json()).options[0];
  const freight = await getQuote('freight'),
    customs = await getQuote('customs');
  assert.equal(freight.costUsd, undefined);
  assert.equal(customs.price - freight.price, 250);
  assert.equal(customs.breakdown[1].maxRub, 25625);
  assert.ok((await getQuote('freight', admin)).markupUsd > 0);
  const rates = await (await req('/api/fx')).json();
  assert.ok(rates.rates.CNY && rates.rates.EUR && rates.rates.USD);
  const cargo = {
    weight: 500,
    volume: 2,
    incoterms: 'EXW',
    transport: 'auto',
    clearance: 'ecp',
    delivery: true,
  };
  assert.equal((await req('/api/estimate', cargo)).status, 403);
  const r = await (await req('/api/estimate', cargo, admin)).json();
  assert.equal(r.options[0].price, 690 + 900 + 150 + (20000 + 20000 + 5000) / 80);
  assert.equal(r.assumedRoute, true);
  const saved = await (
    await req('/api/quotes', { ...cargo, kind: r.options[0].kind, price: 1 }, admin)
  ).json();
  assert.equal(saved.quote.price, r.options[0].price);
  assert.deepEqual(saved.quote.breakdown, r.options[0].breakdown);
});

test('Сток получает только тему и возвращает две разные иллюстрации с авторами', async (t) => {
  const prev = process.env.PEXELS_API_KEY;
  process.env.PEXELS_API_KEY = 'test';
  t.after(() => {
    if (prev == null) delete process.env.PEXELS_API_KEY;
    else process.env.PEXELS_API_KEY = prev;
  });
  const mock = t.mock.method(global, 'fetch', async (url) => {
    assert.equal(url.searchParams.get('query'), 'cargo airplane');
    return {
      ok: true,
      json: async () => ({
        photos: [1, 2].map((i) => ({
          src: { large: 'https://images.pexels.com/photos/' + i },
          url: 'https://www.pexels.com/photo/' + i,
          photographer: 'Автор',
        })),
      }),
    };
  });
  const art = require('../news-art');
  const photos = await art.illustrate({
    slug: 'air-abc123',
    title: 'Авиация',
    paras: ['Закрытое сообщение'],
  });
  assert.equal(mock.mock.callCount(), 1);
  assert.equal(photos.length, 2);
  assert.notEqual(photos[0].url, photos[1].url);
  assert.equal(photos[0].author, 'Автор');
});

test('Заявки привязаны к клиенту, в ответе нет внутренних данных', async (t) => {
  const s = await startServer(3939);
  t.after(() => s.proc.kill());
  async function request(path, body, cookie = '') {
    const r = await fetch(s.base + path, {
      method: body ? 'POST' : 'GET',
      headers: { cookie, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    assert.equal(r.status, 200, path);
    return r;
  }
  const signup = async (email) =>
    (await request('/api/register', { name: 'Клиент', email, password: 'test-only-1234' })).headers
      .get('set-cookie')
      .split(';')[0];
  const a = await signup('client1@ioma.test'),
    b = await signup('client2@ioma.test');
  for (const [cookie, cargo] of [
    [a, 'Кресла'],
    [b, 'Столы'],
    ['', 'Лампы'],
  ]) {
    await request(
      '/api/leads',
      { name: 'Клиент', contact: '@samename', consent: true, cargo, ownerUid: 'fake' },
      cookie,
    );
  }
  for (const [cookie, name] of [
    [a, 'Кресла'],
    [b, 'Столы'],
  ]) {
    const { items } = await (await request('/api/my/leads', null, cookie)).json();
    assert.deepEqual(
      items.map((x) => x.cargo),
      [name],
    );
    assert.ok(items.every((x) => !x.ownerUid && !x.contact && !x.dealId && !x.comment));
  }
});
