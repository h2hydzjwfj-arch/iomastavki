'use strict';
// «Сторож»: перебор, частые запросы, служебные файлы, выгрузки, пропуск на бэкап.
const test = require('node:test'); const assert = require('node:assert');
const SN = require('../sentinel');
function mk(lim) {
  const db = { settings: {} }, sent = []; let t = 1e12;
  const S = SN.make({ store: { load: () => db, save: () => {} }, notify: m => sent.push(m), isAdmin: r => !!r.admin, sessionKey: r => r.sess || '', now: () => t, limits: lim || {} });
  const run = (mw, req) => new Promise(done => {
    const handlers = {}; const res = { statusCode: 200, headers: {}, set(k, v) { this.headers[k] = v; return this; }, status(c) { this.statusCode = c; return this; }, type() { return this; },
      json(b) { this.body = b; done({ res: this, next: false }); return this; }, send(b) { this.body = b; done({ res: this, next: false }); return this; }, on(e, f) { handlers[e] = f; }, write() {}, end() {} };
    req = Object.assign({ method: 'GET', headers: {}, query: {}, ip: '9.9.9.9', path: '/api/x' }, req);
    mw(req, res, () => { done({ res, next: true, finish: code => { res.statusCode = code; handlers.finish && handlers.finish(); } }); });
  });
  return { S, db, sent, run, tick: ms => { t += ms; } };
}
test('перебор номеров: после серии 404 адрес ограничивается (429), приходит сообщение, админ снимает', async () => {
  const k = mk({ failMax: 10 });
  for (let i = 0; i < 10; i++) { const r = await k.run(k.S.api, { path: '/api/quotes/' + (1000 + i).toString(16).padStart(16, '0') }); assert.ok(r.next); r.finish(404); }
  const b = await k.run(k.S.all, { path: '/api/news' }); assert.strictEqual(b.res.statusCode, 429); assert.ok(b.res.headers['Retry-After']);
  assert.match(k.sent[0], /ограничен адрес 9\.9\.9\.9/); assert.ok(k.db.settings.secEvents.some(e => e.kind === 'block'));
  const adm = await k.run(k.S.all, { path: '/api/deals', admin: true }); assert.ok(adm.next, 'администратора не блокируем');
  assert.ok(k.S.unblock('9.9.9.9')); assert.ok((await k.run(k.S.all, { path: '/api/news' })).next);
});
test('обычная работа не блокируется; частые открытия карточек — 429; служебные файлы — 404 и блок', async () => {
  const k = mk({ perRouteMin: 5, probeMax: 3 });
  for (let i = 0; i < 30; i++) { const r = await k.run(k.S.api, { path: '/api/news' }); assert.ok(r.next); r.finish(200); }
  for (let i = 0; i < 5; i++) assert.ok((await k.run(k.S.api, { path: '/api/my/kps/' + 'a'.repeat(12) + i })).next);
  assert.strictEqual((await k.run(k.S.api, { path: '/api/my/kps/' + 'b'.repeat(12) })).res.statusCode, 429);
  for (const p of ['/.env', '/.git/config', '/wp-login.php']) assert.strictEqual((await k.run(k.S.all, { path: p, ip: '7.7.7.7' })).res.statusCode, 404);
  assert.strictEqual((await k.run(k.S.all, { path: '/', ip: '7.7.7.7' })).res.statusCode, 429);
});
test('полная копия — только по одноразовому пропуску; выгрузка пишется в журнал', async () => {
  const k = mk();
  assert.strictEqual((await k.run(k.S.backupGate, { path: '/api/ops/backup.json.gz' })).res.statusCode, 403);
  const t = k.S.backupPass(); assert.ok((await k.run(k.S.backupGate, { path: '/api/ops/backup.json.gz', query: { t } })).next);
  assert.strictEqual((await k.run(k.S.backupGate, { path: '/api/ops/backup.json.gz', query: { t } })).res.statusCode, 403, 'пропуск одноразовый');
  const r = await k.run(k.S.api, { path: '/api/ops/backup.json.gz', admin: true }); r.finish(200);
  assert.ok(k.db.settings.secEvents.some(e => e.kind === 'export' && e.who === 'admin'));
});
test('Express /api: после истечения сессии фоновые GET не вызывают блокировку, отказы по карточкам учитываются',async()=>{
  const k=mk({failMax:4});
  for(const path of ['/rates','/agents','/me','/account','/my/ships','/tasks','/deals','/reminders']){
    const r=await k.run(k.S.api,{baseUrl:'/api',path});assert.ok(r.next);r.finish(401);
  }
  assert.equal(k.sent.length,0);assert.equal(k.S.list().length,0);
  for(let i=0;i<4;i++)(await k.run(k.S.api,{baseUrl:'/api',path:'/deals/'+(100000+i)})).finish(403);
  assert.equal(k.sent.length,1);assert.equal(k.S.list().length,1);
});
test('Express /api: выгрузка из сессии администратора остаётся в журнале',async()=>{
  const k=mk();(await k.run(k.S.api,{baseUrl:'/api',path:'/journal/export',admin:true})).finish(200);
  assert.equal(k.db.settings.secEvents[0].path,'/api/journal/export');
});
