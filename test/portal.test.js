'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { signSession, verifySession } = require('../security');
const { setup, verifyHash, hashPassword } = require('../portal');

// Минимальная подмена express: собираем обработчики и вызываем их по очереди.
function fakeApp() {
  const routes = [];
  const add = m => (p, ...h) => routes.push({ m, p, h });
  const app = { get: add('GET'), post: add('POST'), patch: add('PATCH'), delete: add('DELETE'), put: add('PUT'), use() {} };
  app.call = async (m, url, { body = {}, cookie, params, files, headers = {} } = {}) => {
    const r = routes.find(x => x.m === m && match(x.p, url));
    if (!r) throw new Error('no route ' + m + ' ' + url);
    const req = { body, files, cookies: cookie ? { auth: cookie } : {}, params: params || match(r.p, url), headers, get(h) { return this.headers[h.toLowerCase()]; } };
    const res = { code: 200, json(o) { this.out = o; return this; }, status(c) { this.code = c; return this; }, setHeader() {}, send(b) { this.body = b; return this; }, end() { return this; }, download(f) { this.file = f; } };
    let i = 0; const next = async () => { const h = r.h[i++]; if (h) await h(req, res, next); };
    await next(); return res;
  };
  return app;
}
function match(pattern, url) {
  const a = pattern.split('/'), b = url.split('/'); if (a.length !== b.length) return null;
  const p = {}; for (let i = 0; i < a.length; i++) { if (a[i].startsWith(':')) p[a[i].slice(1)] = b[i]; else if (a[i] !== b[i]) return null; } return p;
}
function make(o = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'portal-'));
  const sent = [];
  const app = fakeApp();
  const tgSent = [], mailSent = [];
  const tg = { ready: () => true, send: o.tgSend || (async (c, t, x) => tgSent.push([c, t, x])), username: async () => 'iomabot', setWebhook: async () => ({ ok: true }) };
  const mail = { enabled: () => true, send: async (to, sub, t) => mailSent.push([to, sub, t]) };
  const engine = ({ from, to }) => (/шанхай/i.test(from) && /москв/i.test(to) ? { rate: 9600, currency: 'USD', company: 'Ruscargo', notes: 'внутреннее', mode: 'rail', transitDays: '30-35', basis: 'container' } : null);
  const portal = setup(app, { verifySession, DATA_DIR: dir, upload: o.upload||null, rateLimit: null, notify: async t => sent.push(t), tg, mail, engine, ai: o.ai, rates: o.rates || (async () => ({ date: '16.11.2026', rates: { USD: 80, CNY: 11, EUR: 92 } })) });
  portal.setEnvAdminCheck(pw => pw === 'env-admin-pass');
  return { app, portal, sent, tgSent, mailSent, admin: signSession({ role: 'admin' }) };
}

test('пароли: хэш проверяется, чужой пароль нет', () => {
  const h = hashPassword('секрет-123');
  assert.ok(verifyHash('секрет-123', h)); assert.ok(!verifyHash('другой', h));
});

test('гость: роль guest, оставляет заявку, уведомление уходит', async () => {
  const { app, sent } = make();
  assert.strictEqual((await app.call('GET', '/api/me')).out.role, 'guest');
  const bad = await app.call('POST', '/api/leads', { body: { name: 'Иван' } });
  assert.strictEqual(bad.code, 400);
  const ok = await app.call('POST', '/api/leads', { body: { name: 'Иван', contact: '@ivan', from: 'Шанхай', to: 'Москва', consent: true } });
  assert.strictEqual(ok.out.ok, true); assert.strictEqual(sent.length, 1); assert.match(sent[0], /Новая заявка №/); assert.doesNotMatch(sent[0], /Иван|@ivan/);
});

test('гость не видит заявки, клиентов и грузы', async () => {
  const { app } = make();
  for (const u of ['/api/leads', '/api/clients', '/api/shipments']) assert.strictEqual((await app.call('GET', u)).code, 401);
  assert.strictEqual((await app.call('GET', '/api/my/shipments')).code, 401);
});

test('поддельная или чужая кука не даёт прав администратора', async () => {
  const { app } = make();
  assert.strictEqual((await app.call('GET', '/api/leads', { cookie: 'auth=1' })).code, 401);
  const client = signSession({ role: 'client', uid: 'nope' });
  assert.strictEqual((await app.call('GET', '/api/leads', { cookie: client })).code, 401);
});

test('клиент видит только свои грузы, без внутренних заметок', async () => {
  const { app, portal, admin } = make();
  const a = await app.call('POST', '/api/clients', { cookie: admin, body: { email: 'a@test.ru', name: 'Анна' } });
  const b = await app.call('POST', '/api/clients', { cookie: admin, body: { email: 'b@test.ru', name: 'Борис' } });
  assert.ok(a.out.password && a.out.password.length >= 10);
  await app.call('POST', '/api/shipments', { cookie: admin, body: { clientId: a.out.item.id, from: 'Шанхай', to: 'Москва', note: 'внутреннее', costs: [{ label: 'Фрахт', amount: 2450, currency: 'usd' }] } });
  await app.call('POST', '/api/shipments', { cookie: admin, body: { clientId: b.out.item.id, from: 'Нинбо', to: 'СПб' } });
  assert.ok(portal.findClient('A@test.ru', a.out.password)); assert.ok(!portal.findClient('a@test.ru', 'wrong'));
  const sess = signSession({ role: 'client', uid: a.out.item.id });
  const mine = await app.call('GET', '/api/my/shipments', { cookie: sess });
  assert.strictEqual(mine.out.items.length, 1); assert.strictEqual(mine.out.items[0].from, 'Шанхай');
  assert.strictEqual(mine.out.items[0].note, undefined); assert.strictEqual(mine.out.items[0].costs[0].currency, 'USD');
  assert.strictEqual((await app.call('GET', '/api/leads', { cookie: sess })).code, 403);
});

test('смена статуса пишет историю; отключённый клиент теряет доступ', async () => {
  const { app, admin } = make();
  const c = await app.call('POST', '/api/clients', { cookie: admin, body: { email: 'c@test.ru' } });
  const s = await app.call('POST', '/api/shipments', { cookie: admin, body: { clientId: c.out.item.id } });
  const upd = await app.call('PATCH', '/api/shipments/' + s.out.item.id, { cookie: admin, body: { status: 'transit', eventNote: 'Вышел со станции' } });
  assert.strictEqual(upd.out.item.status, 'transit'); assert.strictEqual(upd.out.item.events.length, 2);
  await app.call('PATCH', '/api/clients/' + c.out.item.id, { cookie: admin, body: { active: false } });
  const sess = signSession({ role: 'client', uid: c.out.item.id });
  assert.strictEqual((await app.call('GET', '/api/my/shipments', { cookie: sess })).code, 401);
});

test('Supabase: без ключей не включается, чужой адрес отклоняется', () => {
  const { createCloud } = require('../cloud');
  assert.strictEqual(createCloud({}), null);
  assert.strictEqual(createCloud({ SUPABASE_URL: 'https://evil.example.com', SUPABASE_SERVICE_KEY: 'x' }), null);
  assert.ok(createCloud({ SUPABASE_URL: 'https://abcd1234.supabase.co', SUPABASE_SERVICE_KEY: 'x' }));
});

test('облачное хранилище: данные и документы переживают перезапуск', async () => {
  const { createStore } = require('../portal');
  const mem = new Map();
  const cloud = { put: async (k, v) => { mem.set(k, Buffer.from(v)); }, get: async k => mem.get(k) || null, del: async k => { mem.delete(k); } };
  const dir1 = fs.mkdtempSync(path.join(os.tmpdir(), 'p1-'));
  const s1 = createStore(dir1, cloud); await s1.init();
  const db = s1.load(); db.leads.push({ id: 'x', name: 'Тест' }); s1.save(db); await s1.flush();
  await s1.putDoc('ship1', 'abc', Buffer.from('PDF'), 'application/pdf');
  // «перезапуск»: новая пустая папка, данные должны прийти из облака
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'p2-'));
  const s2 = createStore(dir2, cloud); await s2.init();
  assert.strictEqual(s2.load().leads[0].name, 'Тест');
  assert.strictEqual((await s2.getDoc('ship1', 'abc')).toString(), 'PDF');
  await s2.delDoc('ship1', 'abc'); assert.strictEqual(await s2.getDoc('ship1', 'abc'), null);
});

async function clientWith(app, admin) {
  const c = await app.call('POST', '/api/clients', { cookie: admin, body: { email: 'q@test.ru', name: 'Кира' } });
  return { id: c.out.item.id, pw: c.out.password, sess: signSession({ role: 'client', uid: c.out.item.id }) };
}

test('профиль клиента: имя, компания, телефон и дата рождения сохраняются', async () => {
  const { app, admin, portal } = make();
  const c = await clientWith(app, admin);
  const saved = await app.call('PATCH', '/api/account', { cookie: c.sess, body: {
    name: 'Кира Тестова', company: 'ООО Тест', phone: '+7 900 000-00-00', birthday: '2004-08-21'
  } });
  assert.strictEqual(saved.code, 200);
  assert.strictEqual(saved.out.item.name, 'Кира Тестова');
  assert.strictEqual(saved.out.item.company, 'ООО Тест');
  assert.strictEqual(saved.out.item.phone, '+7 900 000-00-00');
  assert.strictEqual(saved.out.item.birthday, '2004-08-21');
  const refreshed = await app.call('GET', '/api/account', { cookie: c.sess });
  assert.strictEqual(refreshed.out.company, 'ООО Тест');
  assert.strictEqual(portal.store.load().users.find(u => u.id === c.id).birthday, '2004-08-21');
  const invalid = await app.call('PATCH', '/api/account', { cookie: c.sess, body: { birthday: '2004-02-31' } });
  assert.strictEqual(invalid.code, 400);
});

test('смена пароля клиента и администратора', async () => {
  const { app, portal, admin } = make();
  const c = await clientWith(app, admin);
  assert.strictEqual((await app.call('POST', '/api/account/password', { cookie: c.sess, body: { current: 'wrong', next: 'новыйпароль1' } })).code, 403);
  assert.strictEqual((await app.call('POST', '/api/account/password', { cookie: c.sess, body: { current: c.pw, next: 'short' } })).code, 400);
  assert.ok((await app.call('POST', '/api/account/password', { cookie: c.sess, body: { current: c.pw, next: 'новыйпароль1' } })).out.ok);
  assert.ok(portal.findClient('q@test.ru', 'новыйпароль1')); assert.ok(!portal.findClient('q@test.ru', c.pw));
  assert.ok(portal.adminPasswordOk('env-admin-pass'));
  assert.ok((await app.call('POST', '/api/account/password', { cookie: admin, body: { current: 'env-admin-pass', next: 'admin-new-pass' } })).out.ok);
  assert.ok(portal.adminPasswordOk('admin-new-pass')); assert.ok(!portal.adminPasswordOk('env-admin-pass'));
});

test('смена логина требует текущий пароль', async () => {
  const { app, admin } = make();
  const c = await clientWith(app, admin);
  assert.strictEqual((await app.call('PATCH', '/api/account', { cookie: c.sess, body: { email: 'new@test.ru' } })).code, 403);
  const ok = await app.call('PATCH', '/api/account', { cookie: c.sess, body: { email: 'new@test.ru', currentPassword: c.pw } });
  assert.strictEqual(ok.out.item.email, 'new@test.ru');
});

test('восстановление пароля: понятный ответ, ссылка приходит на почту', async () => {
  const { app, portal, admin, mailSent } = make();
  const c = await clientWith(app, admin);
  const a = await app.call('POST', '/api/password/forgot', { body: { email: 'nobody@test.ru' } });
  assert.strictEqual(a.code, 404); assert.match(a.out.error, /не найден/);
  const b = await app.call('POST', '/api/password/forgot', { body: { email: 'q@test.ru' } });
  assert.match(b.out.message, /отправлена на почту q/);
  const token = mailSent[0][2].match(/#reset=([\w-]+)/)[1];
  assert.strictEqual((await app.call('POST', '/api/password/reset', { body: { token: 'bad', password: 'abcdefgh1' } })).code, 400);
  assert.ok((await app.call('POST', '/api/password/reset', { body: { token, password: 'восстановлен1' } })).out.ok);
  assert.ok(portal.findClient('q@test.ru', 'восстановлен1'));
  assert.strictEqual((await app.call('POST', '/api/password/reset', { body: { token, password: 'ещё-раз-123' } })).code, 400);
});

test('КП: считается на сервере, сохраняется, без названия агента, уходит клиенту', async () => {
  const { app, admin, tgSent, mailSent } = make();
  const c = await clientWith(app, admin);
  assert.strictEqual((await app.call('POST', '/api/quotes', { body: { from: 'Урюпинск', to: 'Москва', weight: 100, volume: 1 } })).code, 404);
  const q = await app.call('POST', '/api/quotes', { cookie: c.sess, body: { from: 'Шанхай', to: 'Москва', weight: 1200, volume: 3, kind: 'air', price: 1, internal:true } });
  assert.strictEqual(q.out.quote.price, 8700); assert.strictEqual(q.out.quote.company, undefined); assert.strictEqual(q.out.quote.notes, undefined); assert.strictEqual(q.out.quote.baseRate, undefined); assert.strictEqual(q.out.quote.commission, undefined);
  assert.match(q.out.quote.number, /^КП-\d{6}-[A-F0-9]{4}$/);
  assert.ok(q.out.delivered.email); assert.match(mailSent[0][2], /8[\s\u00a0]?700 USD/);
  const pub = await app.call('GET', '/api/quotes/' + q.out.quote.id);
  assert.strictEqual(pub.out.quote.company, undefined);
  assert.strictEqual(pub.out.quote.baseRate, undefined);
  const adminQuote = (await app.call('GET', '/api/quotes/' + q.out.quote.id, { cookie: admin })).out.quote;
  assert.strictEqual(adminQuote.company, 'ориентир по рынку'); assert.strictEqual(adminQuote.baseRate, 8700);
  const mine = await app.call('GET', '/api/my/quotes', { cookie: c.sess });
  assert.strictEqual(mine.out.items.length, 1); assert.strictEqual(mine.out.items[0].baseRate, undefined);
  assert.strictEqual((await app.call('GET', '/api/quotes/zzz')).code, 404);
});

test('Telegram: привязка через /start, проверка секрета, уведомление о статусе', async () => {
  process.env.TELEGRAM_WEBHOOK_SECRET = 'whsec';
  const { app, admin, tgSent } = make();
  const c = await clientWith(app, admin);
  const link = await app.call('POST', '/api/account/telegram', { cookie: c.sess });
  const code = link.out.url.match(/start=([a-f0-9]+)/)[1];
  assert.strictEqual((await app.call('POST', '/api/telegram/webhook', { body: { message: { chat: { id: 55 }, text: '/start ' + code } } })).code, 401);
  await app.call('POST', '/api/telegram/webhook', { body: { message: { chat: { id: 55 }, text: '/start ' + code } }, headers: { 'x-telegram-bot-api-secret-token': 'whsec' } });
  await new Promise(r => setTimeout(r, 20));
  assert.ok((await app.call('GET', '/api/account', { cookie: c.sess })).out.telegramLinked);
  const s = await app.call('POST', '/api/shipments', { cookie: admin, body: { clientId: c.id, from: 'Шанхай', to: 'Москва' } });
  await app.call('PATCH', '/api/shipments/' + s.out.item.id, { cookie: admin, body: { status: 'transit', eventNote: 'Поезд вышел' } });
  await new Promise(r => setTimeout(r, 20));
  assert.ok(tgSent.some(([chat, t]) => chat === 55 && /В пути/.test(t) && /Поезд вышел/.test(t)));
  delete process.env.TELEGRAM_WEBHOOK_SECRET;
});

test('бот: ИИ упал — вменяемый ответ; Telegram отказал — процесс жив', async () => {
  process.env.TELEGRAM_WEBHOOK_SECRET = 'whsec';
  const crashes = []; const onRej = r => crashes.push(r); process.on('unhandledRejection', onRej);
  try {
    const ai = { enabled: () => true, run: async () => { throw Object.assign(new Error('You exceeded your current quota'), { status: 429 }); } };
    const { app, tgSent } = make({ ai });
    const hook = (a, text) => a.call('POST', '/api/telegram/webhook', { body: { message: { chat: { id: 501 }, from: { id: 501, first_name: 'Анна' }, text } }, headers: { 'x-telegram-bot-api-secret-token': 'whsec' } });
    await hook(app, 'Сколько идёт ЖД из Иу в Москву?'); await new Promise(ok => setTimeout(ok, 30));
    const ans = tgSent.find(([c]) => c === 501);
    assert.ok(ans, 'бот ответил, несмотря на ошибку ИИ');
    assert.match(ans[1], /Сейчас не могу ответить подробно/); assert.match(ans[1], /\/tnved/);
    // Telegram отвечает ошибкой (бот заблокирован пользователем) — вебхук не роняет процесс
    const broken = make({ ai, tgSend: async () => { throw new Error('Forbidden: bot was blocked by the user'); } });
    await hook(broken.app, 'привет'); await hook(broken.app, '/stop'); await hook(broken.app, '/tnved');
    await new Promise(ok => setTimeout(ok, 50));
    assert.deepStrictEqual(crashes, [], 'нет необработанных отклонённых промисов');
  } finally { process.off('unhandledRejection', onRej); delete process.env.TELEGRAM_WEBHOOK_SECRET; }
});

test('ТН ВЭД: /api/tnved/check — всем (гостю с пометкой «примерно»), бот отвечает на /tnved', async () => {
  process.env.TELEGRAM_WEBHOOK_SECRET = 'whsec';
  const realFetch = global.fetch; const urls = [];
  global.fetch = async (url) => {
    urls.push(String(url));
    const m = String(url).match(/alta\.ru\/tnved\/code\/(\d+)\//);
    const f = m && path.join(__dirname, '..', 'tools', 'tnved_fixtures', `alta_${m[1]}.html`);
    if (f && fs.existsSync(f)) return new Response(fs.readFileSync(f), { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
    return new Response('', { status: 404 });
  };
  try {
    require('../tnved-check')._cache.clear();
    const { app, admin, tgSent } = make();
    const g = await app.call('POST', '/api/tnved/check', { body: { code: '0401101000', value: '1 250 000' } });
    assert.strictEqual(g.out.ok, true); assert.match(g.out.report, /Данные примерные/);
    const r = await app.call('POST', '/api/tnved/check', { cookie: admin, body: { code: '0401 10 100 0', value: '1 250 000' } });
    assert.ok(r.out.checkId);
    const body={professional:true,weight:500,volume:1,from:'Шанхай',to:'Москва',incoterms:'EXW',
      kind:'lcl_rail',code:'0401 10 100 0',value:'1 250 000',checkId:r.out.checkId};
    const saved=await app.call('POST','/api/quotes',{cookie:admin,body:{...body}});
    assert.equal(saved.code,200,JSON.stringify(saved.out.error));
    assert.deepEqual(saved.out.quote.calculation.payments,r.out.payments);
    assert.equal((await app.call('POST','/api/quotes',{cookie:admin,body:{...body,value:'1000'}})).code,409);
    assert.strictEqual(r.out.ok, true); assert.strictEqual(r.out.fee, 13541); assert.strictEqual(r.out.dutyAmount, 187500);
    assert.match(r.out.report, /^📋 Код: 0401 10 100 0 — /); assert.ok(!/Данные примерные/.test(r.out.report));
    assert.match(r.out.report, /💰 Пошлина: 15% ≈ 187 500 ₽/);
    assert.strictEqual((await app.call('POST', '/api/tnved/check', { cookie: admin, body: { code: '12345' } })).code, 400);
    const hook = text => app.call('POST', '/api/telegram/webhook', { body: { message: { chat: { id: 77 }, from: { id: 77, first_name: 'Иван' }, text } }, headers: { 'x-telegram-bot-api-secret-token': 'whsec' } });
    await hook('/tnved 0401101000 1 250 000'); await new Promise(ok => setTimeout(ok, 30));
    const ans = tgSent.find(([c]) => c === 77);
    assert.ok(ans, 'бот ответил'); assert.match(ans[1], /📋 Код: 0401 10 100 0/); assert.match(ans[1], /⚡ Сбор: 13 541 ₽ \(от стоимости товара 1 250 000 ₽\)/);
    assert.strictEqual(urls.filter(u => u.includes('alta.ru')).length, 1); // следующие проверки — из кеша
    await hook('/tnved'); await new Promise(ok => setTimeout(ok, 30));
    assert.match(tgSent.at(-1)[1], /\/tnved <код> \[стоимость в любой валюте\]/);
    await hook('/tnved 0000000000 1000'); await new Promise(ok => setTimeout(ok, 30));
    assert.match(tgSent.at(-1)[1], /^❌ Код 0000000000 не найден/);
  } finally { global.fetch = realFetch; delete process.env.TELEGRAM_WEBHOOK_SECRET; }
});

test('почта через Resend: правильный запрос', async () => {
  const { mailer } = require('../portal');
  const calls = []; const realFetch = global.fetch;
  global.fetch = async (url, o) => { calls.push([url, o]); return { ok: true, text: async () => '' }; };
  process.env.RESEND_API_KEY = 're_test'; process.env.RESEND_FROM = 'iomastavka <kp@iomastavka.ru>';
  try {
    // без ENABLE_OUTBOUND_MAIL=true почта выключена, даже если ключ Resend задан; наружу ничего не уходит
    const off = mailer(); assert.strictEqual(off.enabled(), false); assert.strictEqual(off.kind(), '');
    await assert.rejects(off.send('client@test.ru', 'КП', 'текст'), /ENABLE_OUTBOUND_MAIL/); assert.strictEqual(calls.length, 0);
    process.env.ENABLE_OUTBOUND_MAIL = 'true';
    const m = mailer(); assert.ok(m.enabled()); assert.strictEqual(m.kind(), 'Resend');
    await m.send('client@test.ru', 'КП', 'текст');
    assert.strictEqual(calls[0][0], 'https://api.resend.com/emails');
    const body = JSON.parse(calls[0][1].body); assert.deepStrictEqual(body.to, ['client@test.ru']); assert.strictEqual(body.from, 'iomastavka <kp@iomastavka.ru>');
    assert.strictEqual(calls[0][1].headers.Authorization, 'Bearer re_test');
  } finally { global.fetch = realFetch; delete process.env.RESEND_API_KEY; delete process.env.RESEND_FROM; delete process.env.ENABLE_OUTBOUND_MAIL; }
});

test('восстановление пароля администратора: ссылка на почту ADMIN_EMAIL, новый пароль работает', async () => {
  process.env.ADMIN_EMAIL = 'boss@test.ru';
  try {
    const { app, portal, mailSent } = make();
    const r = await app.call('POST', '/api/password/forgot', { body: { email: 'admin' } });
    assert.ok(r.out.ok, JSON.stringify(r.out)); assert.match(r.out.message, /на почту bo•••@test\.ru/);
    const m = mailSent.find(x => x[0] === 'boss@test.ru'); assert.ok(m, 'письмо админу не ушло');
    const token = m[2].match(/#reset=([\w-]+)/)[1];
    const ok = await app.call('POST', '/api/password/reset', { body: { token, password: 'admin-reset-77' } });
    assert.strictEqual(ok.out.role, 'admin');
    assert.ok(portal.adminPasswordOk('admin-reset-77'));
  } finally { delete process.env.ADMIN_EMAIL; }
});

test('ADMIN_PASSWORD в окружении — запасной вход администратора', async () => {
  process.env.ADMIN_PASSWORD = 'zapasnoy-vhod-1';
  try { const { portal } = make(); assert.ok(portal.adminPasswordOk('zapasnoy-vhod-1')); assert.ok(!portal.adminPasswordOk('drugoy')); }
  finally { delete process.env.ADMIN_PASSWORD; }
});

test('Nodemailer 10: CommonJS transport и отправка письма совместимы', async () => {
  const nodemailer = require('nodemailer');
  assert.strictEqual(typeof nodemailer.createTransport, 'function');
  const transport = nodemailer.createTransport({ jsonTransport: true });
  const info = await transport.sendMail({
    from: 'noreply@example.com', to: 'client@example.com',
    subject: 'IOMASTAVKA test', text: 'Compatibility check',
  });
  assert.ok(info.messageId);
  assert.ok(info.message);
});

test('Telegram-бот по ролям, с меню кнопками: гость → аккаунт → кабинет; клиент видит свои грузы и не может учить; админ учит, память общая с сайтом', async () => {
  process.env.TELEGRAM_WEBHOOK_SECRET = 'whsec'; process.env.TELEGRAM_CHAT_ID = '900';
  try {
    const seenPrompts = [];
    const ai = { enabled: () => true, run: async (msgs) => { seenPrompts.push(JSON.stringify(msgs)); return 'ответ ИИ'; } };
    const { app, admin, tgSent, portal } = make({ ai });
    const hook = (chat, text) => app.call('POST', '/api/telegram/webhook', { body: { message: { chat: { id: chat }, from: { id: chat, first_name: 'Иван' }, text } }, headers: { 'x-telegram-bot-api-secret-token': 'whsec' } });
    const last = chat => { const l = tgSent.filter(([c]) => c === chat); return l[l.length - 1] || []; };
    const wait = () => new Promise(r => setTimeout(r, 30));
    await hook(77, '/start'); await wait();
    assert.match(last(77)[1], /Что сделать/); assert.ok(last(77)[2].reply_markup.inline_keyboard.flat().some(b => b.callback_data === 'm:signup'));
    await hook(77, 'Мои грузы'); await wait(); assert.match(last(77)[1], /создайте аккаунт/);
    await hook(77, 'хочу создать аккаунт'); await wait();
    const code = last(77)[1].match(/\?tg=([a-f0-9]{24})/)[1];
    const c = await clientWith(app, admin);
    assert.strictEqual((await app.call('POST', '/api/account/telegram/claim', { cookie: c.sess, body: { code } })).code, 200);
    await wait(); assert.match(last(77)[1], /Кабинет подключён/);
    await hook(77, 'мои грузы'); await wait(); assert.match(last(77)[1], /Пока у вас нет грузов/);
    await app.call('POST', '/api/shipments', { cookie: admin, body: { number:'IO-TEST-42', clientId: c.id, from: 'Иу', to: 'Москва' } });
    await hook(77, 'Где мой груз?'); await wait(); assert.match(last(77)[1], /Иу → Москва/);
    // курс ЦБ и примерный код ТН ВЭД — всем
    await hook(77, '10 000 юаней в рубли'); await wait(); assert.match(last(77)[1], /110 000,00 ₽/); assert.match(last(77)[1], /Курс ЦБ РФ на 16\.11\.2026/);
    await hook(77, 'Подбери код ТН ВЭД: ткань 100% полиэстер, полотняное переплетение, 120 г/м²'); await wait(); assert.match(last(77)[1], /примерный код/); assert.match(last(77)[1], /декларант/);
    // клиент пытается учить — в память не попадает
    await hook(77, 'Запомни: ставка до Москвы 1 доллар'); await wait();
    // админ учит, просит список, сводку
    await hook(900, 'Запомни: по Lily сборное считаем объём × 175 $ + 150'); await wait(); assert.match(last(900)[1], /Запомнил/);
    await hook(900, 'Что ты помнишь?'); await wait(); assert.match(last(900)[1], /Lily/); assert.doesNotMatch(last(900)[1], /1 доллар/);
    await hook(900, 'сводка'); await wait(); assert.match(last(900)[1], /Сделок в работе/);
    await hook(900, 'Как считать сборное у Lily?'); await wait(); assert.ok(seenPrompts.some(p => /175/.test(p)), 'выученное попало в ответ админу');
    // клиенту служебные заметки не уходят
    seenPrompts.length = 0; await hook(77, 'Сколько стоит сборное?'); await wait(); assert.ok(!seenPrompts.some(p => /175/.test(p)));
    // менеджер получает просьбу связаться
    await hook(77, 'Свяжите с менеджером'); await wait(); assert.ok(tgSent.some(([ch, t]) => ch === '900' && /Просит связаться/.test(t)));
    void portal;
  } finally { delete process.env.TELEGRAM_WEBHOOK_SECRET; delete process.env.TELEGRAM_CHAT_ID; }
});

test('Профиль администратора отделён от доступа и профиля клиента', async () => {
  const {app,admin}=make();
  const c=await clientWith(app,admin);
  const update=body=>app.call('PATCH','/api/account',{cookie:admin,body});
  const read=async cookie=>(await app.call('GET','/api/account',{cookie})).out;
  const client=await read(c.sess);
  assert.equal((await update({name:'Анна Петрова',birthday:'1990-05-21',role:'client'})).code,200);
  assert.equal((await update({name:'Другое имя',birthday:'1990-02-30'})).code,400);
  const a=await read(admin);
  assert.equal(a.name,'Анна Петрова');
  assert.equal(a.birthday,'1990-05-21');
  assert.equal(a.role,'admin');
  assert.deepEqual(await read(c.sess),client);
  assert.equal((await app.call('GET','/api/account')).code,401);
});

test('Сбой второго вложения оставляет одну заявку и допускает досылку без дублей',async()=>{
  const pass=()=>async(req,res,next)=>next();
  const {portal,app,sent}=make({upload:{single:pass,array:pass,any:pass,fields:pass}});
  const put=portal.store.putDoc;
  let calls=0;
  portal.store.putDoc=(...args)=>{if(++calls===2)throw Error('test');return put(...args);};
  const files=['packing.csv','invoice.csv'].map(originalname=>({originalname,mimetype:'text/csv',buffer:Buffer.from('one,1')}));
  const send=()=>app.call('POST','/api/leads/docs',{body,files});
  const body={contact:'@ioma_test',name:'Тест',consent:'true',submissionId:crypto.randomUUID()};
  const first=await send();
  assert.equal(first.code,503);
  assert.ok(first.out.error.includes(files[1].originalname));
  assert.equal(sent.length,0);
  const second=await send();
  assert.equal(second.code,200);
  assert.equal(first.out.id,second.out.id);
  assert.equal((await send()).out.id,first.out.id);
  assert.equal(calls,3);
  assert.equal(sent.length,1);
  const db=portal.store.load();
  assert.equal(db.leads.length,1);
  assert.equal(db.deals[0].files.length,2);
});
