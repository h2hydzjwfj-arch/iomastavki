const test = require('node:test');
const assert = require('node:assert');
const { signSession, verifySession } = require('../security');
const { hashPassword, verifyHash } = require('../portal');
const { make } = require('../guard');

function env() {
  const db = { settings: { adminSv: 0 }, users: [{ id: 'u1', sv: 0 }] }, sent = [], mails = [];
  const portal = { store: { load: () => db, save: () => {} }, verifyHash, log: () => {}, roleOf: () => ({ role: 'guest' }),
    tg: { ready: () => true, send: async (c, t, x) => { sent.push({ c, t, x }); }, api: async () => ({}) },
    mail: { enabled: () => true, send: async (to, s, t) => { mails.push(t); } } };
  process.env.TELEGRAM_CHAT_ID = '777'; process.env.ADMIN_EMAIL = 'a@b.c';
  const g = make({ portal, signSession, verifySession, site: 'https://x' });
  return { db, sent, mails, g };
}
function rr(cookies, body) {
  const out = { cookies: {}, status: 200, body: null };
  const req = { headers: { 'user-agent': 'Mozilla Windows Chrome/120', 'x-forwarded-for': '1.2.3.4' }, cookies: cookies || {}, body: body || {}, originalUrl: '/api/deals', is: () => true };
  const res = { cookie: (n, v) => { out.cookies[n] = v; }, clearCookie: () => {}, status(c) { out.status = c; return this; }, json(b) { out.body = b; return this; } };
  return { req, res, out };
}

test('guard: без кодового слова — вход сразу, уведомление в Telegram с кнопкой и на почту', () => {
  const { g, sent, mails } = env(); const { req, res, out } = rr();
  const info = g.passwordOk(req, res); assert.ok(info && info.newDev);
  g.loggedIn(req, res, info);
  assert.match(sent[0].t, /Вход в админку.*НОВОЕ/); assert.equal(sent[0].x.reply_markup.inline_keyboard[0][0].callback_data, 'lockdown');
  assert.match(mails[0], /blokirovka\?t=/); assert.ok(out.cookies.adev);
});

test('guard: кодовое слово только при подозрении — знакомое устройство пускает, новое просит код', () => {
  const { g, db } = env(); db.settings.adminCodeHash = hashPassword('лиса-123');
  const a = rr(); g.loggedIn(a.req, a.res, { how: 'x' }); const dev = a.out.cookies.adev;
  const same = rr({ adev: dev }); assert.ok(g.passwordOk(same.req, same.res));
  const fresh = rr(); assert.equal(g.passwordOk(fresh.req, fresh.res), null); assert.equal(fresh.out.body.need, 'code');
  // три неверных пароля подряд — даже знакомое устройство просит код
  for (let i = 0; i < 3; i++) g.passwordFail(rr().req);
  const s2 = rr({ adev: dev }); assert.equal(g.passwordOk(s2.req, s2.res), null);
});

test('guard: кнопка «Это не я» блокирует сайт, закрывает /api и сеансы; код снимает блокировку', async () => {
  const { g, db, sent } = env(); db.settings.adminCodeHash = hashPassword('лиса-123');
  // чужой чат не может нажать
  assert.equal(await g.telegram({ callback_query: { id: '1', data: 'lockdown', from: { id: 5 }, message: { chat: { id: 5 }, message_id: 1 } } }), true);
  assert.equal(g.locked(), false);
  await g.telegram({ callback_query: { id: '2', data: 'lockdown', from: { id: 777 }, message: { chat: { id: 777 }, message_id: 1 } } });
  assert.equal(g.locked(), true); assert.equal(db.settings.adminSv, 1); assert.equal(db.users[0].sv, 1);
  const m = rr(); let passed = false; g.middleware(m.req, m.res, () => { passed = true; }); assert.equal(passed, false); assert.equal(m.out.status, 503);
  // бот молчит для остальных
  assert.equal(await g.telegram({ message: { chat: { id: 9 }, text: 'привет' } }), true);
  assert.match(sent[sent.length - 1].t, /недоступен/);
  // вход: пароль → код → разблокировано
  const p = rr(); assert.equal(g.passwordOk(p.req, p.res), null);
  const c = rr({ auth2: p.out.cookies.auth2 }, { code: 'ЛИСА-123' }); let issued = false;
  g.checkCode(c.req, c.res, () => { issued = true; });
  assert.ok(issued); assert.equal(c.out.body.unlocked, true); assert.equal(g.locked(), false);
});

test('guard: без кодового слова заблокированный сайт не пускает по паролю; «разблокировать» из Telegram владельца', async () => {
  const { g } = env(); g.lock('тест');
  const p = rr(); assert.equal(g.passwordOk(p.req, p.res), null); assert.equal(p.out.status, 503);
  await g.telegram({ message: { chat: { id: 777 }, text: 'Разблокировать' } }); assert.equal(g.locked(), false);
  await g.telegram({ message: { chat: { id: 777 }, text: 'заблокировать сайт' } }); assert.equal(g.locked(), true);
});
