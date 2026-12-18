'use strict';
// «Цифровой сторож»: мгновенные тревоги и ночная сводка в Telegram администратору.
// Ничего не блокирует сам (блокировки — sentinel.js), только наблюдает и сообщает.
// В сообщения и логи не попадают пароли, токены, ключи и cookie.

const MIN = 60 * 1000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const COOLDOWN = 15 * MIN;                 // антиспам: одна тревога одного типа — не чаще раза в 15 минут
const LOGIN_FAILS = 3, LOGIN_WINDOW = 15 * MIN;
const DENIED_MAX = 25, DENIED_WINDOW = 5 * MIN;
const GH_EVERY = HOUR, DB_EVERY = 5 * MIN;
const MSK = 3 * HOUR;                      // Москва: UTC+3 круглый год

const mskTime = (t = Date.now()) => new Date(t + MSK).toISOString().replace('T', ' ').slice(0, 19) + ' МСК';
const mskDate = (t = Date.now()) => new Date(t + MSK).toISOString().slice(0, 10).split('-').reverse().join('.');
const clean = s => String(s == null ? '' : s).replace(/eyJ[\w.-]+/g, '***').replace(/(key|token|password|secret)=[^&\s]+/gi, '$1=***').slice(0, 300);
const ipOf = req => String((req && (req.ip || (req.socket && req.socket.remoteAddress))) || '?').replace(/^::ffff:/, '');

function make(opts = {}) {
  const env = opts.env || process.env;
  const now = opts.now || (() => Date.now());
  const fetchFn = opts.fetch || ((...a) => fetch(...a));
  const started = now();
  const lastAlert = new Map();               // тип угрозы → время последней тревоги
  const fails = new Map();                   // ip → [время неудачного входа]
  const limited = new Map(); const denied = new Map();                  // ip → [время 401/403]
  const timers = [];
  let day = fresh();
  let dbDown = false, githubStatus='unknown';

  function fresh() { return { calcs: 0, invoices: 0, logins: 0, loginFails: 0, limited: 0, denied: 0, alerts: 0, errors: new Map(), suspects: new Set() }; }

  // ---------- отправка ----------
  async function send(text) {
    try { if (opts.send) return await opts.send(text); } catch {}
    const token = env.TELEGRAM_BOT_TOKEN, chat = env.TELEGRAM_CHAT_ID;
    if (!token || !chat) return false;
    try {
      const r = await fetchFn('https://api.telegram.org/bot' + token + '/sendMessage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text: String(text).slice(0, 3900), disable_web_page_preview: true }) });
      return !!(r && r.ok);
    } catch { return false; }
  }
  function alert(type, text) {
    const t = now(), prev = lastAlert.get(type) || 0;
    if (t - prev < COOLDOWN) return false;
    lastAlert.set(type, t); day.alerts++;
    const title = {ratelimit:'Лимит запросов',scan:'Отклонённые запросы',bruteforce:'Проверка входа',error500:'Ошибка сайта'}[type] || 'Внимание';
    send('IOMASTAVKA · ' + title + '\n' + text + '\n\n' + mskTime(t)).catch(() => {});
    return true;
  }
  const push = (map, key, t, win) => { const a = (map.get(key) || []).filter(x => t - x < win); a.push(t); map.set(key, a); if (map.size > 5000) map.delete(map.keys().next().value); return a.length; };

  // ---------- 1. подбор пароля ----------
  function loginFail(req, login, admin = false) {
    const ip = ipOf(req), t = now(); day.loginFails++;
    // Guard already records admin failures and sends the owner a lock action at thresholds.
    if (admin) return;
    const n = push(fails, ip, t, LOGIN_WINDOW);
    if (n >= LOGIN_FAILS) { day.suspects.add(ip); alert('bruteforce', `За последние 15 минут с одного адреса не удалось войти ${n} раз.\nIP: ${ip}\nЛогин: ${clean(login) || '(пусто)'}`); }
  }
  function loginOk(req) { day.logins++; fails.delete(ipOf(req)); }

  // ---------- 2, 4. парсинг, сканирование, ошибки 500; счётчики расчётов ----------
  const CALC = /^\/api\/(estimate|quotes|logist|ai|rates\/recommend|calc)(\/|$)/;
  const INVOICE = /^\/api\/(logist|ai|docparse|invoice)/;
  function middleware(req, res, next) {
    const isUpload = /multipart\/form-data/i.test(String(req.headers && req.headers['content-type'] || ''));
    res.on('finish', () => {
      try {
        const p = String(req.originalUrl || req.url || '').split('?')[0], s = res.statusCode, ip = ipOf(req), t = now();
        if (req.method === 'POST' && s < 400) { if (CALC.test(p)) day.calcs++; if (isUpload && INVOICE.test(p)) day.invoices++; }
        // Sentinel сообщает о блокировках сам. Повторы запросов после истечения сессии не являются признаком атаки.
        const routineAdmin=res.locals?.verifiedAdmin===true&&req.method==='GET'&&
          /^\/api\/(me|account|reminders|rates|agents|journal|tasks|deals|crm\/[a-z-]+)$/.test(p);
        if (s === 429) {
          day.limited++;
          if (p.startsWith('/api/') && !p.startsWith('/api/login') && !res.locals?.sentinelLimited && !routineAdmin) {
            const n = push(limited, ip, t, DENIED_WINDOW);
            if (n >= DENIED_MAX) alert('ratelimit', 'За 5 минут получено ' + n + ' ответов 429 с одного адреса. Проверьте частоту запросов. IP: ' + ip);
          }
        }
        if ((s === 401 || s === 403) && p.startsWith('/api/') && !/^\/api\/(login|me)(\/|$)/.test(p)) {
          day.denied++;
          if(s===403 && !routineAdmin && !req.cookies?.auth){
            const n = push(denied, ip, t, DENIED_WINDOW);
            if(n>=DENIED_MAX){day.suspects.add(ip);alert('scan','За 5 минут отклонено ' + n + ' запросов без сессии (403). IP: '+ip)}
          }
        }
        if (s >= 500) error(`${req.method} ${p} → ${s}`, res.locals && res.locals.errorMessage,s);
      } catch {}
    });
    next();
  }
  function error(where, msg,status=500) {
    const k = clean(where).slice(0, 120); day.errors.set(k, (day.errors.get(k) || 0) + 1);
    alert('error500', `Ошибка сервера (${status}).\n${k}${msg ? '\n' + clean(msg) : ''}`);
  }

  // ---------- 3. приватность репозитория GitHub ----------
  async function checkGithub() {
    const repo = String(env.GITHUB_REPO || opts.repo || '').replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '');
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return null;
    try {
      // без токена: 200 — репозиторий виден всем, 404 — не виден без авторизации
      const r = await fetchFn('https://api.github.com/repos/' + repo, { headers: { 'User-Agent': 'iomastavka-watchdog', Accept: 'application/vnd.github+json' } });
      if (!r || ![200,404].includes(r.status))return 'unknown';
      const visibility=r.status===200?'public':'unlisted';
      const previous=opts.visibility?.()||githubStatus;
      githubStatus=visibility;
      if(previous!==visibility){
        opts.visibility?.(visibility);
        if(visibility==='public'&&previous==='unlisted')alert('github','Репозиторий снова доступен без авторизации. Проверьте настройки GitHub: https://github.com/'+repo+'/settings');
      }
      return visibility;
    } catch { return 'unknown'; }
  }

  // ---------- 4. база Supabase ----------
  async function checkDb() {
    const url = String(env.SUPABASE_URL || '').replace(/\/+$/, ''), key = env.SUPABASE_SERVICE_KEY || env.SUPABASE_KEY;
    if (!url || !key) return null;
    let ok = false, why = '';
    try {
      const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 10000);
      try { const r = await fetchFn(url + '/rest/v1/', { headers: { apikey: key, Authorization: 'Bearer ' + key }, signal: ctrl.signal }); ok = !!r && r.status < 500; why = r ? 'HTTP ' + r.status : 'нет ответа'; }
      finally { clearTimeout(to); }
    } catch (e) { why = e.name === 'AbortError' ? 'нет ответа 10 с' : clean(e.message); }
    if (!ok) { if (!dbDown) day.errors.set('Supabase недоступна', (day.errors.get('Supabase недоступна') || 0) + 1); dbDown = true; alert('supabase', 'База Supabase не отвечает: ' + why + '.\nДанные пишутся в локальную копию, проверьте проект в Supabase.'); }
    else if (dbDown) { dbDown = false; send('✅ База Supabase снова на связи.\n' + mskTime()).catch(() => {}); }
    return ok;
  }

  // ---------- ночная сводка в 00:00 МСК ----------
  function uptime(t = now()) { const s = Math.floor((t - started) / 1000), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return (d ? d + ' д ' : '') + h + ' ч ' + m + ' мин'; }
  function report() {
    const d = day, t = now();
    const store = opts.storage ? clean(opts.storage()) : '';
    const blocked = opts.blocked ? Number(opts.blocked()) || 0 : 0;
    const errs = [...d.errors.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => '• ' + k + (n > 1 ? ' × ' + n : ''));
    return ['🌙 Сводка за ' + mskDate(t - HOUR),
      '',
      'Сервер: работает ' + uptime(t),
      'Хранилище: ' + (store || '—') + (dbDown ? ' (Supabase сейчас недоступна)' : ''),
      '',
      'GitHub: ' + ({public:'репозиторий публичный',unlisted:'не виден без авторизации'}[githubStatus] || 'нет данных'),
      'Расчётов: ' + d.calcs,
      'Разобрано инвойсов: ' + d.invoices,
      'Входов: ' + d.logins + ', неудачных: ' + d.loginFails,
      '',
      'Подозрительных IP за сутки: ' + d.suspects.size + ', заблокировано сейчас: ' + blocked,
      'Срабатываний лимита (429): ' + d.limited + ', отказов без входа (401/403): ' + d.denied,
      'Тревог отправлено: ' + d.alerts,
      '',
      errs.length ? 'Ошибки:\n' + errs.join('\n') : 'Ошибок не было.'].join('\n');
  }
  function msToMidnightMsk(t = now()) { const m = new Date(t + MSK); const next = Date.UTC(m.getUTCFullYear(), m.getUTCMonth(), m.getUTCDate() + 1) - MSK; return Math.max(1000, next - t); }
  function nightly() { const text = report(); day = fresh(); send(text).catch(() => {}); }

  function start() {
    if (opts.autostart === false) return api;
    const later = (fn, ms) => { const h = setTimeout(fn, ms); if (h.unref) h.unref(); timers.push(h); };
    const every = (fn, ms) => { const h = setInterval(fn, ms); if (h.unref) h.unref(); timers.push(h); };
    later(() => { checkGithub(); every(checkGithub, GH_EVERY); }, 60 * 1000);
    later(() => { checkDb(); every(checkDb, DB_EVERY); }, 90 * 1000);
    const plan = () => later(() => { nightly(); plan(); }, msToMidnightMsk());
    plan();
    return api;
  }
  function stop() { timers.splice(0).forEach(h => { clearTimeout(h); clearInterval(h); }); }

  const api = { middleware, loginFail, loginOk, error, alert, checkGithub, checkDb, report, nightly, msToMidnightMsk, start, stop, stats: () => day };
  return api;
}

module.exports = { make, mskTime };
