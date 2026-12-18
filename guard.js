'use strict';
// Охрана входа администратора и аварийная блокировка сайта.
// • О каждом входе администратора — уведомление в Telegram (с кнопкой «Это не я — заблокировать»), на почту ADMIN_EMAIL и в «Безопасность».
// • Кодовое слово спрашивается только при подозрении: новое устройство, подбор пароля, сайт заблокирован.
// • Блокировка: все сеансы (админ, сотрудники, клиенты) завершаются, закрытые данные и бот недоступны.
//   Снять: вход с паролем + кодовым словом, или командой «разблокировать» из Telegram владельца.
const crypto = require('crypto');

function make({ portal, signSession, verifySession, site }) {
  const MIN = 60 * 1000, HOUR = 60 * MIN;
  const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
  const S = () => (portal.store.load().settings || {});
  const owner = () => String(process.env.TELEGRAM_CHAT_ID || '');
  const usedChallenges=new Map();
  const pwFails = [];                         // время неверных паролей администратора
  const code = { fails: 0, until: 0 };         // неверные кодовые слова
  const ipOf = req => String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
  const msk = d => new Date(d || Date.now()).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  function device(ua) {
    ua = String(ua || '');
    const os = /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'другая система';
    const br = /YaBrowser/.test(ua) ? 'Яндекс Браузер' : /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : ua ? 'браузер' : 'неизвестно';
    return br + ', ' + os;
  }
  const locked = () => !!(S().lockdown && S().lockdown.on);
  const codeLocked = () => code.until > Date.now();
  const recentFails = () => { const t = Date.now() - HOUR; while (pwFails.length && pwFails[0] < t) pwFails.shift(); return pwFails.length; };
  function knownDevice(req) {
    const v = req.cookies && req.cookies.adev; if (!v || !/^[a-f0-9]{32}$/.test(v)) return false;
    return (S().adminDevices || []).some(d => d.h === sha(v));
  }
  function rememberDevice(req, res) {
    let v = req.cookies && req.cookies.adev; if (!v || !/^[a-f0-9]{32}$/.test(v)) v = crypto.randomBytes(16).toString('hex');
    res.cookie('adev', v, { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 365 * 24 * HOUR, path: '/' });
    const db = portal.store.load(); db.settings = db.settings || {};
    db.settings.adminDevices = [{ h: sha(v), at: new Date().toISOString(), dev: device(req.headers['user-agent']) }].concat((db.settings.adminDevices || []).filter(d => d.h !== sha(v))).slice(0, 10);
    portal.store.save(db);
  }

  // ---- уведомления «везде»: Telegram владельца (с кнопкой), почта, журнал на сайте ----
  const lockBtn = { reply_markup: { inline_keyboard: [[{ text: '🔒 Это не я — заблокировать сайт', callback_data: 'lockdown' }]] } };
  function lockLink() { return site + '/blokirovka?t=' + encodeURIComponent(signSession({ role: 'lockreq' }, Date.now(), 7 * 24 * HOUR)); }
  function notify(text, withLock) {
    if (owner() && portal.tg.ready()) portal.tg.send(owner(), text + (withLock ? '\n\nЕсли это были не вы — нажмите кнопку: сайт закроется, все сеансы завершатся.' : ''), withLock ? lockBtn : undefined).catch(e => console.warn('guard tg:', e.message));
    const to = String(process.env.ADMIN_EMAIL || '').trim();
    if (to && portal.mail.enabled()) portal.mail.send(to, text.split('\n')[0].replace(/^[^\wА-яЁё]+/, ''), text + (withLock ? '\n\nЕсли это были не вы, откройте ссылку и подтвердите блокировку сайта:\n' + lockLink() + '\nСсылка действует 7 дней.' : '')).catch(e => console.warn('guard mail:', e.message));
  }
  function event(req, kind, extra) {
    const db = portal.store.load(); db.settings = db.settings || {};
    const e = Object.assign({ at: new Date().toISOString(), kind, ip: req ? ipOf(req) : '', dev: req ? device(req.headers['user-agent']) : '' }, extra || {});
    db.settings.adminEvents = [e].concat(db.settings.adminEvents || []).slice(0, 40); portal.store.save(db);
    return e;
  }
  const where = req => 'Когда: ' + msk() + ' (МСК)\nУстройство: ' + device(req.headers['user-agent']) + '\nIP: ' + (ipOf(req) || '—');

  // ---- блокировка ----
  function lock(by, req) {
    const db = portal.store.load(); db.settings = db.settings || {};
    if (db.settings.lockdown && db.settings.lockdown.on) return false;
    db.settings.lockdown = { on: true, at: new Date().toISOString(), by };
    db.settings.adminSv = (db.settings.adminSv || 0) + 1; db.settings.adminSvAt = new Date().toISOString();
    for (const u of db.users || []) u.sv = (u.sv || 0) + 1;
    db.settings.adminEvents = [{ at: new Date().toISOString(), kind: 'lock', by, ip: req ? ipOf(req) : '' }].concat(db.settings.adminEvents || []).slice(0, 40);
    portal.store.save(db);
    notify('🔒 Сайт заблокирован (' + by + ')\n' + msk() + ' (МСК)\n\nВсе сеансы завершены: администратор, сотрудники, клиенты. Закрытые данные и бот недоступны, публичные страницы открыты.\n\nКак снять: войдите на сайт с паролем и кодовым словом — блокировка снимется сама. Или напишите боту «разблокировать».\nПосле этого смените пароль администратора и кодовое слово.');
    return true;
  }
  function unlock(by, req) {
    const db = portal.store.load(); db.settings = db.settings || {};
    if (!db.settings.lockdown || !db.settings.lockdown.on) return false;
    db.settings.lockdown = { on: false, at: new Date().toISOString(), by, was: db.settings.lockdown.at };
    db.settings.adminEvents = [{ at: new Date().toISOString(), kind: 'unlock', by, ip: req ? ipOf(req) : '' }].concat(db.settings.adminEvents || []).slice(0, 40);
    portal.store.save(db);
    notify('🔓 Блокировка сайта снята (' + by + ')\n' + msk() + ' (МСК)\nЕсли это были не вы — снова нажмите «Заблокировать» или напишите боту «заблокировать».', true);
    return true;
  }

  // Пока сайт заблокирован — закрыт весь /api, кроме входа, вебхука бота и блокировки.
  const OPEN = [/^\/api\/login(\/code)?$/, /^\/api\/telegram\/webhook$/, /^\/api\/lockdown$/, /^\/api\/me$/, /^\/api\/health$/];
  function middleware(req, res, next) {
    if (!locked()) return next();
    const p = req.originalUrl.split('?')[0];
    if (OPEN.some(r => r.test(p))) return next();
    return res.status(503).json({ ok: false, locked: true, error: 'Сайт временно закрыт. Попробуйте позже.' });
  }

  // ---- вход администратора ----
  function passwordFail(req) {
    pwFails.push(Date.now()); const n = recentFails();
    event(req, 'pwfail');
    if (n === 3) notify('⚠️ 3 неверных пароля администратора за час\n' + where(req), true);
    if (n === 10) notify('🚨 10 неверных паролей администратора за час. Проверьте журнал входов.\n' + where(req), true);
  }
  // Пароль верный. Решаем: пустить сразу или спросить кодовое слово.
  // Возвращает null — ответ уже отправлен; иначе — пускать.
  function passwordOk(req, res, remember) {
    const st = S(), isLocked = locked(), newDev = !knownDevice(req), attack = recentFails() >= 3;
    const suspicious = isLocked || newDev || attack;
    if (isLocked && !st.adminCodeHash && !st.mfa) { event(req, 'blocked'); notify('🚨 Вход с верным паролем при заблокированном сайте — не пущен\n' + where(req)); res.status(503).json({ ok: false, error: 'Сайт заблокирован. Снять блокировку можно в Telegram: напишите боту «разблокировать».' }); return null; }
    if (st.mfa || (suspicious && st.adminCodeHash)) {
      if (codeLocked()) { res.status(429).json({ ok: false, error: 'Вход администратора временно заблокирован. Попробуйте через 30 минут.' }); return null; }
      const why = isLocked ? 'сайт заблокирован' : attack ? 'перед этим были неверные пароли' : 'новое устройство';
      const t = signSession({ role: 'pending2', nonce:crypto.randomUUID(), sv: st.adminSv || 0, mfa: !!st.mfa, remember: !!remember, why }, Date.now(), 5 * MIN);
      res.cookie('auth2', t, { httpOnly: true, secure: true, sameSite: 'strict', maxAge: 5 * MIN, path: '/api/login' });
      event(req, 'askcode', { why });
      if(!st.mfa) notify('🟠 Верный пароль администратора, ждём кодовое слово (' + why + ')\n' + where(req), true);
      res.json({ ok: true, need: 'code', mfa: !!st.mfa, message: st.mfa ? 'Код приложения или резервный код' : 'Подтвердите вход кодовым словом' });
      return null;
    }
    return { how: 'пароль', newDev };
  }
  function loggedIn(req, res, info) {
    rememberDevice(req, res);
    event(req, 'login', { how: info.how, newDev: !!info.newDev });
    notify('🔐 Вход в админку IOMASTAVKA' + (info.newDev ? ' — НОВОЕ устройство' : '') + '\n' + where(req) + '\nСпособ: ' + info.how, true);
  }
  function checkCode(req, res, issue) {
    if (codeLocked()) return res.status(429).json({ ok: false, error: 'Вход администратора временно заблокирован. Попробуйте через 30 минут.' });
    const t = req.cookies && req.cookies.auth2, s = t ? verifySession(t) : null;
    if (!s || s.role !== 'pending2') return res.status(401).json({ ok: false, error: 'Сначала введите логин и пароль' });
    const st = S(), c = String((req.body || {}).code || '');
    if(usedChallenges.has(s.nonce)||!s.nonce||s.sv!==(st.adminSv||0)||s.mfa!==!!st.mfa)return res.status(401).json({ok:false,error:'Войдите заново'});
    if (st.mfa ? !require('./mfa').consume(st.mfa,c) : !st.adminCodeHash || !portal.verifyHash(c.trim().toLowerCase(), st.adminCodeHash)) {
      code.fails++; portal.log(req, 'login_fail', { contact: 'admin: кодовое слово' }); event(req, 'codefail');
      if (code.fails >= 5) { code.until = Date.now() + 30 * MIN; code.fails = 0; res.clearCookie('auth2', { path: '/api/login' }); notify('🚨 Кто-то знает пароль администратора, но 5 раз ошибся при подтверждении. Вход закрыт на 30 минут.\n' + where(req), true); return res.status(429).json({ ok: false, error: 'Вход администратора заблокирован на 30 минут.' }); }
      if (code.fails === 2) notify('⚠️ Неверный код подтверждения при входе администратора\n' + where(req), true);
      return res.status(401).json({ ok: false, error: 'Неверный код подтверждения' });
    }
    for (const [id,exp] of usedChallenges)if(exp<Date.now())usedChallenges.delete(id);
    usedChallenges.set(s.nonce,s.exp);
    if(st.mfa){const db=portal.store.load();db.settings.mfa=st.mfa;portal.store.save(db)}
    code.fails = 0; pwFails.length = 0; res.clearCookie('auth2', { path: '/api/login' });
    const wasLocked = locked(); if (wasLocked) unlock('вход с паролем и кодовым словом', req);
    issue(!!s.remember);
    loggedIn(req, res, { how: st.mfa ? 'пароль + 2FA' : 'пароль + кодовое слово (' + (s.why || 'проверка') + ')', newDev: !knownDevice(req) });
    res.json({ ok: true, role: 'admin', name: 'Администратор', unlocked: wasLocked || undefined });
  }

  // ---- Telegram: кнопка и команды владельца; при блокировке бот молчит для всех остальных ----
  async function telegram(update) {
    const q = update && update.callback_query;
    if (q) {
      const chat = q.message && q.message.chat && String(q.message.chat.id);
      const isOwner = owner() && chat === owner() && String(q.from && q.from.id) === owner();
      if (q.data !== 'lockdown') return false;
      if (!isOwner) { portal.tg.api('answerCallbackQuery', { callback_query_id: q.id, text: 'Недоступно' }).catch(() => {}); return true; }
      const done = lock('кнопка в Telegram');
      portal.tg.api('answerCallbackQuery', { callback_query_id: q.id, text: done ? 'Сайт заблокирован' : 'Сайт уже заблокирован' }).catch(() => {});
      portal.tg.api('editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
      if (!done) portal.tg.send(chat, 'Сайт уже заблокирован. Снять: войдите с паролем и кодовым словом или напишите «разблокировать».').catch(() => {});
      return true;
    }
    const m = update && update.message; if (!m || !m.chat) return false;
    const chat = String(m.chat.id), text = String(m.text || '').trim().toLowerCase();
    if (owner() && chat === owner()) {
      if (/^\/lock\b|^заблокир(уй|овать)( сайт)?[.!]?$/.test(text)) { if (!lock('команда в Telegram')) portal.tg.send(chat, 'Сайт уже заблокирован.').catch(() => {}); return true; }
      if (/^\/unlock\b|^разблокир(уй|овать)( сайт)?[.!]?$/.test(text)) { if (!unlock('команда в Telegram')) portal.tg.send(chat, 'Сайт не заблокирован.').catch(() => {}); return true; }
      if (/^\/status\b|^статус( сайта)?$/.test(text)) { const l = S().lockdown; portal.tg.send(chat, l && l.on ? '🔒 Сайт заблокирован с ' + msk(l.at) + '. Снять: «разблокировать».' : '🟢 Сайт работает. Заблокировать: «заблокировать».').catch(() => {}); return true; }
      return false;
    }
    if (locked()) { portal.tg.send(chat, 'Сервис временно недоступен. Попробуйте позже.').catch(() => {}); return true; }
    return false;
  }

  function install(app) {
    // страница из письма: подтверждение блокировки (GET ничего не меняет — от предпросмотра ссылок)
    app.get('/blokirovka', (req, res) => {
      const t = String(req.query.t || ''), ok = (verifySession(t) || {}).role === 'lockreq';
      res.set('Cache-Control', 'no-store').type('html').send('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Блокировка сайта</title><link rel="stylesheet" href="/theme-tokens.css?v=20261219-stage3"><script src="/article-theme.js?v=20261219-stage3"></script><body style="font-family:system-ui,-apple-system,sans-serif;background:var(--ui-bg);color:var(--ui-ink);display:grid;place-items:center;min-height:100vh;margin:0;text-align:center"><div style="max-width:420px;padding:24px">'
        + (ok ? '<h1 style="font-weight:400">Заблокировать сайт?</h1><p>Все сеансы завершатся, закрытые данные и бот станут недоступны. Снять блокировку: вход с паролем и кодовым словом или команда «разблокировать» в Telegram.</p><form method="post" action="/api/lockdown"><input type="hidden" name="t" value="' + t.replace(/[^\w.\-~%]/g, '') + '"><button style="background:var(--ui-primary);color:var(--ui-on-primary);border:0;border-radius:999px;padding:14px 28px;font-size:16px;cursor:pointer">Заблокировать сайт</button></form>'
          : '<h1 style="font-weight:400">Ссылка недействительна</h1><p>Заблокируйте сайт из Telegram: напишите боту «заблокировать».</p>') + '</div>');
    });
    let form = (q, s, n) => n(); try { form = require('express').urlencoded({ extended: false, limit: '4kb' }); } catch {}
    app.post('/api/lockdown', form, (req, res) => {
      const s = verifySession(String((req.body || {}).t || ''));
      const isAdmin = portal.roleOf(req).role === 'admin';
      if (!isAdmin && !(s && s.role === 'lockreq')) return res.status(401).json({ ok: false, error: 'Нет доступа' });
      const done = lock(isAdmin ? 'кнопка в панели' : 'ссылка из письма', req);
      if (req.is('application/json')) return res.json({ ok: true, locked: true, already: !done });
      res.type('html').send('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Сайт заблокирован</title><body style="font-family:system-ui,-apple-system,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center"><div style="max-width:420px;padding:24px"><h1 style="font-weight:400">🔒 Сайт заблокирован</h1><p>Все сеансы завершены. Чтобы снять блокировку, войдите с паролем и кодовым словом или напишите боту «разблокировать». Затем смените пароль.</p></div>');
    });
    app.post('/api/security/unlock', (req, res) => {
      if (portal.roleOf(req).role !== 'admin') return res.status(401).json({ ok: false, error: 'Нет доступа' });
      unlock('кнопка в панели', req); res.json({ ok: true });
    });
  }
  function status() { const st = S(); return { lockdown: st.lockdown || { on: false }, events: (st.adminEvents || []).slice(0, 30), devices: (st.adminDevices || []).map(d => ({ at: d.at, dev: d.dev })), email: !!(process.env.ADMIN_EMAIL && portal.mail.enabled()), telegram: !!(owner() && portal.tg.ready()) }; }

  return { middleware, install, passwordFail, passwordOk, loggedIn, checkCode, telegram, lock, unlock, locked, status, device };
}
module.exports = { make };
