'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  { EventEmitter } = require('node:events');
const { startServer, ADMIN_PASS } = require('./helpers'),
  OTP = require('otpauth');
test('Сигналы не дублируют блокировки и проверки публичного репозитория', async () => {
  const sent = [];
  let status = 200;
  const w = require('../watchdog').make({
    repo: 'example/test',
    send: (s) => sent.push(s),
    fetch: async () => ({ status }),
  });
  const event = (statusCode, sentinelLimited = false) => {
    const res = Object.assign(new EventEmitter(), { statusCode, locals: { sentinelLimited } });
    w.middleware({ method: 'GET', url: '/api/foo', ip: 'test' }, res, () => {});
    res.emit('finish');
  };
  for (let i = 0; i < 50; i++) {
    event(401);
    event(429, true);
  }
  event(429);
  await w.checkGithub();
  await w.checkGithub();
  assert.equal(sent.length, 0);
  status = 404;
  await w.checkGithub();
  status = 200;
  await w.checkGithub();
  assert.equal(sent.length, 1);
  for (let i = 0; i < 30; i++) event(403);
  assert.equal(sent.length, 2);
});
test('Автозадачи не дублируются, старые закрываются, архив не влияет на конверсию', () => {
  const w = require('../workflow'),
    x = { id: 'a', stage: 'Расчёт' },
    d = {
      deals: [x, { deletedAt: 'now', stage: 'Успешно' }],
      leads: [{ contact: 'a@test.ru' }, { contact: 'A@test.ru' }],
    };
  w.advance(d, x);
  w.advance(d, x);
  assert.equal(d.tasks.length, 1);
  x.stage = 'КП отправлено';
  w.advance(d, x);
  assert.equal(d.tasks[1].status, 'done');
  assert.equal(w.summary(d).metrics['Повторные контакты (2+ заявки)'], 1);
  assert.equal(w.summary(d).metrics['Успешные сделки'], 0);
});
test('Публикация, контроль версий, права доступа, подключение и повторный вход с 2FA', async (t) => {
  const s = await startServer(3986);
  t.after(() => s.proc.kill());
  let jar = {};
  async function api(url, body, headers = {}) {
    const r = await fetch(s.base + url, {
      method: body ? 'POST' : 'GET',
      headers: {
        cookie: Object.entries(jar)
          .map((x) => x.join('='))
          .join('; '),
        'Content-Type': 'application/json',
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    for (const c of r.headers.getSetCookie()) {
      const [k, v] = c.split(';')[0].split('=');
      jar[k] = v;
    }
    return {
      status: r.status,
      data: await r.json().catch(() => ({})),
      version: r.headers.get('x-site-version'),
    };
  }
  const login = () => api('/api/login', { login: 'admin', password: ADMIN_PASS }),
    mfa = (action, code) => api('/api/security/mfa', { action, code, password: ADMIN_PASS }),
    check = (code) => api('/api/login/code', { code });
  assert.equal((await api('/studio.js')).status, 404);
  assert.equal((await api('/api/studio/analytics')).status, 401);
  assert.equal((await login()).data.role, 'admin');
  const path = '/api/site/edits',
    v = (await api(path)).version;
  const body = { key: 'body', font: 'Roboto', size: 0, weight: 700, style: 'italic', motion: '', bg: '' };
  const save = () => api(path + '/design', body, { 'x-site-version': v });
  assert.equal((await save()).status, 200);
  assert.equal((await save()).status, 409);
  assert.equal((await api(path)).data.design.body.font, 'Roboto');
  assert.equal((await api('/library-fonts.css?family=Roboto')).status, 200);
  const start = await mfa('start');
  assert.ok(start.data.qr);
  const otp = new OTP.TOTP({ secret: OTP.Secret.fromBase32(start.data.secret) });
  const token = otp.generate(),
    old = jar.auth,
    enabled = await mfa('confirm', token);
  assert.equal(enabled.data.recovery.length, 8);
  jar.auth = old;
  assert.equal((await api('/api/studio/analytics')).status, 401);
  assert.equal((await login()).data.mfa, true);
  assert.equal((await check(token)).status, 401);
  const ch = jar.auth2;
  assert.equal((await check(enabled.data.recovery[0])).data.role, 'admin');
  jar.auth2 = ch;
  assert.equal((await check(enabled.data.recovery[1])).status, 401);
  assert.equal((await login()).data.need, 'code');
  assert.equal((await check(enabled.data.recovery[0])).status, 401);
  assert.equal((await check(enabled.data.recovery[1])).status, 200);
  assert.equal((await mfa('disable', enabled.data.recovery[2])).status, 200);
  assert.equal((await login()).data.role, 'admin');
});
test('Вход администратора отслеживает Guard, повторные уведомления клиентского монитора исключены', () => {
  const messages=[];
  const w=require('../watchdog').make({send: text=>messages.push(text)});
  const req={ip:'local'};
  for(let i=0;i<3;i++)w.loginFail(req,'admin',true);
  assert.equal(messages.length,0);
  for(let i=0;i<3;i++)w.loginFail(req,'client');
  assert.equal(messages.length,1);
  assert.match(messages[0],/Проверка входа/);
});
test('Сводка учитывает обычные запросы админа без повторных тревог, массовые отказы гостям не теряются',()=>{
  const messages=[],w=require('../watchdog').make({send:s=>messages.push(s)});
  function event(statusCode,verifiedAdmin,url='/api/tasks'){
    const res=Object.assign(new EventEmitter(),{statusCode,locals:{verifiedAdmin}});
    w.middleware({method:'GET',url,ip:'local'},res,()=>{});res.emit('finish');
  }
  for(let i=0;i<30;i++){event(429,true);event(403,true)}
  assert.equal(messages.length,0);
  for(let i=0;i<30;i++)event(429,false);
  assert.equal(messages.length,1);
  event(502,false,'/api/currency');assert.match(messages[1],/502/);
});
