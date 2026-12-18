'use strict';
// «Сторож» IOMASTAVKA: замечает перебор и массовый сбор данных, ограничивает их и сообщает администратору.
// • Лимиты по IP, по сессии и по маршруту (ID в пути считаются одним маршрутом): превышение — 429 с паузой.
// • Перебор: много ответов 404/403/401 подряд (подбор номеров, чужие записи, закрытые разделы) — временная блокировка.
// • Попытки открыть служебные файлы (.env, .git, бэкапы, wp-admin…) — блокировка быстрее.
// • Журнал событий (без паролей, токенов и личных данных) и сообщение в Telegram; администратор может снять блокировку.
// • Выгрузки (бэкап, архивы документов, экспорт журнала и ЭТрН) — в журнал; полный бэкап — только после повторного ввода пароля.
// Нормальную работу не трогает: лимиты с запасом, администратор не блокируется, статика не считается.
const crypto = require('crypto');

function make({ store, notify, isAdmin, sessionKey, now = () => Date.now(), limits = {} }) {
  const MIN = 60 * 1000;
  const L = Object.assign({
    perIpMin: 240,        // запросов к API в минуту с одного IP
    perSessMin: 300,      // запросов к API в минуту в одной сессии (клиент)
    perRouteMin: 90,      // запросов в минуту к одному маршруту (карточки /…/:id) с одного IP
    heavyMin: 20,         // архивы и файлы в минуту
    failWin: 10 * MIN, failMax: 40,      // ответов 404/403/401 за окно — признак перебора
    probeMax: 5,                          // обращений к служебным файлам
    blockMs: 15 * MIN, probeBlockMs: 60 * MIN
  }, limits);
  const hits = new Map();   // ключ → [время…]
  const blocked = new Map(); // ip → { until, why }
  const ALERT = new Map();   // ip → время последнего сообщения
  const PROBE = /(^|\/)\.(env|git|svn|hg|ds_store|htaccess|htpasswd)|\/(wp-admin|wp-login|wp-content|phpmyadmin|xmlrpc|cgi-bin|server-status|actuator|vendor\/phpunit)|\.(php|asp|aspx|jsp|sql|bak|old|swp|tar|tgz|7z|rar|map)(\?|$)|\/(backup|dump|db)\.(zip|gz|sql)/i;
  const HEAVY = /\/(docs\.zip|zip|export(\.\w+)?|backup\.json\.gz)$|\/docs\/[^/]+$|\/files\/[^/]+$/;
  const SOFT = /^\/api\/(rates|agents|account|me|my\/[a-z]+|crm\/[a-z-]+|journal|deals|tasks|reminders[a-z/]*)$/;
  const EXPORT = /\/api\/(ops\/backup\.json\.gz|shipments\/[^/]+\/docs\.zip|deals\/[^/]+\/folders\/[^/]+\/zip|journal\/export|etrn\/cases\/[^/]+\/export\.(docx|xlsx))$/;

  const S = () => { const d = store.load(); d.settings = d.settings || {}; return d; };
  function event(kind, data) {
    try {
      const d = S(); const l = d.settings.secEvents || [];
      l.unshift(Object.assign({ at: new Date(now()).toISOString(), kind }, data)); d.settings.secEvents = l.slice(0, 400); store.save(d);
    } catch {}
  }
  function count(key, win) {
    const t = now(), a = (hits.get(key) || []).filter(x => x > t - win); a.push(t); hits.set(key, a);
    if (hits.size > 20000) { for (const [k, v] of hits) if (!v.length || v[v.length - 1] < t - 2 * L.failWin) hits.delete(k); }
    return a.length;
  }
  const route = p => p.replace(/\/[0-9a-f]{6,}(?=\/|$)|\/\d+(?=\/|$)|\/[A-Za-z0-9_-]{16,}(?=\/|$)/g, '/:id').replace(/\/[^/]+\.(pdf|zip|docx|xlsx)$/, '/:file');
  function block(ip, why, ms, info) {
    blocked.set(ip, { until: now() + ms, why });
    event('block', Object.assign({ ip, why, minutes: Math.round(ms / MIN) }, info || {}));
    for(const [key,at] of ALERT)if(now()-at>30*MIN)ALERT.delete(key);
    const last = ALERT.get(ip) || 0;
    if (now() - last > 30 * MIN && notify) { ALERT.set(ip, now()); notify(`🛡 Сторож: временно ограничен адрес ${ip} на ${Math.round(ms / MIN)} мин.\nПричина: ${why}${info && info.path ? '\nПуть: ' + info.path : ''}\nСнять блокировку: «Работа» → «Безопасность».`); }
  }
  function isBlocked(ip) { const b = blocked.get(ip); if (!b) return null; if (b.until < now()) { blocked.delete(ip); return null; } return b; }
  function tooMany(res, sec, why) {
    res.set('Retry-After', String(Math.max(1, Math.round(sec))));
    if(res.locals)res.locals.sentinelLimited=true;
    return res.status(429).json({ ok: false, error: 'Слишком много запросов. Подождите немного и попробуйте снова.', why });
  }

  // на весь сайт: служебные файлы и заблокированные адреса
  function all(req, res, next) {
    const ip = ipOf(req), p = req.path;
    if (PROBE.test(p)) {
      const n = count('probe:' + ip, 60 * MIN);
      if (n === 1 || n === L.probeMax) event('probe', { ip, path: p.slice(0, 120) });
      if (n >= L.probeMax && !isBlocked(ip)) block(ip, 'поиск служебных файлов', L.probeBlockMs, { path: p.slice(0, 120) });
      return res.status(404).type('text').send('Not found');
    }
    const b = isBlocked(ip); if (b && !isAdmin(req)) return tooMany(res, (b.until - now()) / 1000, b.why);
    next();
  }
  // на /api: лимиты и счёт отказов
  function api(req, res, next) {
    // Express removes the mount prefix inside app.use('/api', ...); capture it before finish.
    const path=(req.baseUrl||'')+req.path;
    if (isAdmin(req)) {
      if(res.locals)res.locals.verifiedAdmin=true;
      watchExport(req,res,'admin',path);
      return next();
    }
    const ip = ipOf(req), sk = sessionKey(req), r = req.method + ' ' + route(path);
    if (count('ip:' + ip, MIN) > L.perIpMin) { block(ip, 'слишком частые запросы', 5 * MIN, { path: r }); return tooMany(res, 300, 'частые запросы'); }
    if (sk && count('s:' + sk, MIN) > L.perSessMin) return tooMany(res, 60, 'частые запросы');
    if (/:id|:file/.test(r) && count('r:' + ip + ':' + r, MIN) > L.perRouteMin) { event('rate', { ip, path: r }); return tooMany(res, 60, 'частые открытия карточек'); }
    if (HEAVY.test(path) && count('h:' + ip, MIN) > L.heavyMin) { event('rate', { ip, path: r }); return tooMany(res, 60, 'много файлов подряд'); }
    res.on('finish', () => {
      // 401 на «пробных» запросах страницы (кто я, ставки и агенты для администратора) — норма для гостя, не считаем
      if (res.statusCode === 404 || res.statusCode === 403 || (res.statusCode === 401 && !(req.method==='GET'&&SOFT.test(path)))) {
        const n = count('f:' + ip, L.failWin);
        if (n === Math.ceil(L.failMax / 2)) event('suspect', { ip, path: r, fails: n });
        if (n >= L.failMax && !isBlocked(ip)) block(ip, 'повторные ответы 401, 403 или 404 (' + n + ' за ' + Math.round(L.failWin / MIN) + ' мин)', L.blockMs, { path: r });
      }
    });
    watchExport(req, res, sk ? 'client' : 'guest',path);
    next();
  }
  function watchExport(req, res, who,path) {
    if (req.method !== 'GET' || !EXPORT.test(path)) return;
    let bytes = 0; const w = res.write, e = res.end;
    res.write = function (c, ...a) { if (c) bytes += c.length || 0; return w.call(this, c, ...a); };
    res.end = function (c, ...a) { if (c && typeof c !== 'function') bytes += c.length || 0; return e.call(this, c, ...a); };
    res.on('finish', () => { if (res.statusCode === 200) event('export', { who, ip: ipOf(req), path: route(path), kb: Math.round(bytes / 1024) }); });
  }

  // полный бэкап — только по одноразовому пропуску после повторного ввода пароля (2 минуты)
  const passes = new Map();
  function backupPass() { const t = crypto.randomBytes(18).toString('hex'); passes.set(t, now() + 2 * MIN); return t; }
  function backupGate(req, res, next) {
    const t = String(req.query.t || ''), exp = passes.get(t);
    if (!exp || exp < now()) return res.status(403).json({ ok: false, error: 'Для скачивания полной копии подтвердите пароль администратора' });
    passes.delete(t); next();
  }

  function unblock(ip) { const had = blocked.delete(ip); hits.forEach((v, k) => { if (k.indexOf(ip) >= 0) hits.delete(k); }); if (had) event('unblock', { ip }); return had; }
  function list() { const out = []; blocked.forEach((b, ip) => { if (b.until > now()) out.push({ ip, why: b.why, until: new Date(b.until).toISOString() }); }); return out; }
  return { all, api, event, unblock, list, backupPass, backupGate, route, isBlocked, ipOf };
}

// IP посетителя. За Cloudflare (CLOUDFLARE=1) — из CF-Connecting-IP; иначе — как видит прокси Render (trust proxy 1).
function ipOf(req) {
  if (process.env.CLOUDFLARE === '1') { const c = String(req.headers['cf-connecting-ip'] || '').trim(); if (/^[0-9a-f.:]{3,45}$/i.test(c)) return c; }
  return String(req.ip || (req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
}

module.exports = { make, ipOf };
