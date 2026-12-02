const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const multer = require('multer');
const PLACES = require('./places');
const { signSession, verifySession, safeFetchText } = require('./security');
const TNVED_CHECK = require('./tnved-check');
const RES = require('./resilience');
RES.installProcessGuards();
let compression = null; try { compression = require('compression'); } catch { /* необязательная зависимость */ }
const upload = multer({storage: multer.memoryStorage(), limits:{fileSize: 15*1024*1024}});

const app = RES.catchAsyncRoutes(express()); // ошибки async-маршрутов уходят в общий обработчик, а не роняют процесс
const ENV = RES.logEnv();
const aiBreaker = RES.breaker({ limit: 3, coolMs: 60000 });
const PORT = process.env.PORT || 10000;
const ROOT = __dirname;
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const RATES_FILE = process.env.RATES_FILE || path.join(DATA_DIR, 'rates.json');
const MAX_RATE_RECORDS = 5000;

// За прокси Render без этого все посетители выглядят как один IP, и лимит запросов общий на весь сайт.
// За Cloudflare (CLOUDFLARE=1 в Render) — два прокси: Cloudflare и Render; иначе — один (Render).
app.set('trust proxy', process.env.CLOUDFLARE === '1' ? 2 : 1);
app.use(helmet({ contentSecurityPolicy: false }));
// Политика безопасности контента (CSP) — в силе: скрипты только свои (и cdnjs), встроенный — по разовому nonce;
// встроенные обработчики (onclick=…) запрещены. Нарушения видны в консоли браузера.
const CSP_BASE = "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; connect-src 'self'; media-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'";
app.use((req, res, next) => {
  req.cspNonce = crypto.randomBytes(16).toString('base64');
  res.setHeader(process.env.CSP_REPORT_ONLY === '1' ? 'Content-Security-Policy-Report-Only' : 'Content-Security-Policy', `${CSP_BASE}; script-src 'self' 'nonce-${req.cspNonce}' https://cdnjs.cloudflare.com; script-src-attr 'none'`);
  next();
});
if (compression) app.use(compression());
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
let SENT = null; // «сторож»: перебор, массовый сбор, служебные файлы (sentinel.js), создаётся после portal
// «Цифровой сторож» (watchdog.js): тревоги и ночная сводка в Telegram администратору
const WATCH = require('./watchdog').make({
  repo: process.env.GITHUB_REPO || 'h2hydzjwfj-arch/iomastavki',
  send: t => { const c = process.env.TELEGRAM_CHAT_ID; if (!c || !portal.tg || !portal.tg.ready || !portal.tg.ready()) throw new Error('tg off'); return portal.tg.send(c, t); },
  storage: () => (portal.store.kind === 'supabase' || /supa/i.test(String(portal.store.kind || ''))) ? 'Supabase' : 'локально (' + (portal.store.kind || 'файл') + ')',
  blocked: () => (SENT && SENT.list ? (SENT.list() || []).length : 0)
});
app.use(WATCH.middleware);
// Режим полной конфиденциальности: поисковики сайт не индексируют
app.use((req, res, next) => { if (!req.path.startsWith('/api/')) res.set('X-Robots-Tag', 'noindex, nofollow'); next(); });
app.use((req, res, next) => SENT ? SENT.all(req, res, next) : next());
// Общий лимит — только на API: статика (скрипты, стили, картинки) не считается, а работа в CRM делает много коротких запросов.
app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, max: +process.env.API_RATE_MAX || 1500, standardHeaders: true, legacyHeaders: false }));
let GUARD = null; // охрана входа и аварийная блокировка (guard.js), создаётся после portal
app.use('/api', (req, res, next) => GUARD ? GUARD.middleware(req, res, next) : next());
app.use('/api', (req, res, next) => SENT ? SENT.api(req, res, next) : next());
// Перебор пароля администратора: не более 8 попыток за 15 минут с одного IP.
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'Слишком много попыток входа. Попробуйте позже.' } });
// Эндпоинты, которые тратят деньги на OpenAI: ограничиваем частоту.
const aiLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'Слишком много запросов. Подождите несколько минут.' } });
const importLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 15, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'Слишком много импортов. Попробуйте позже.' } });
app.use(['/api/ai', '/api/tts', '/api/transcribe', '/api/realtime/call', '/api/news/article', '/api/customs/check'], aiLimiter);
app.use(['/api/rates/import', '/api/rates/import-text', '/api/agents/import'], importLimiter);
// подсказки городов и геокодер ходят во внешние сервисы — свой лимит, чтобы их не выкачивали
app.use(['/api/geocode', '/api/cities'], rateLimit({ windowMs: 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'Слишком много запросов. Подождите минуту.' } }));
// Роли: гость / клиент / администратор (portal.js). Всё, что стоит денег или раскрывает
// контакты и ставки агентов, — только администратору.
const cloud = require('./cloud').createCloud();
// Лучшая ставка из базы для КП (тот же подбор, что и в /api/rates/recommend).
function bestRate({ from, to, mode, distance, container }) {
  const db = ensureRateDb();
  const m = db.records.map(r => ({ ...r, _score: routeScore(r, from, to, mode, Number.isFinite(distance) ? distance : null) }))
    .filter(r => r.mode !== 'rail_port' && !(r.sourceType === 'crm_export' && /до порта|доплата/i.test(String(r.kind || r.notes || '').split(':')[0])) && (!container || String(r.container || '').includes(container)) && rateRouteMatches(r, from, to, mode) && r.rate != null && Number.isFinite(Number(r.rate)) && Number(r.rate) > 0)
    .sort((a, b) => b._score - a._score || new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
  return m[0] || null;
}
const AI_CHAIN = require('./ai-providers').make({ openai: async (input, o = {}) => { const out = await responsesRequest({ key: process.env.OPENAI_API_KEY, preferred: o.model || process.env.OPENAI_MODEL, input, max_output_tokens: o.maxTokens || 8000, timeoutMs: o.timeoutMs || 120000 }); if (out.error) throw Object.assign(new Error(out.error.error || 'AI error'), { status: out.error.status }); return responseText(out.d); } });
const portal = require('./portal').setup(app, { disloc: x => OPS ? OPS.applyDisloc(x) : null, guardTelegram: u => GUARD ? GUARD.telegram(u) : false, verifySession, DATA_DIR, upload, rateLimit, cloud, engine: q => bestRate(q), rateList: (f, t, m) => { try { return ensureRateDb().records.filter(r => r.mode !== 'rail_port' && !(r.sourceType === 'crm_export' && /до порта|доплата/i.test(String(r.kind || r.notes || '').split(':')[0])) && Number(r.rate) > 0 && rateRouteMatches(r, f, t, m)); } catch { return []; } }, mergeRates: (recs, src) => mergeRateRecords(recs, src), rates: () => cbrRatesToday(), ratesOn: d => cbrRatesOn(d), ratesSeries: (c, f, t) => cbrSeries(c, f, t), fetchTnved: code => TNVED_CHECK.fetchTnved(code),
  agents: () => { try { const r = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'agents.json'), 'utf8')); return Array.isArray(r) && r.length ? r : BUILTIN_AGENTS; } catch { return BUILTIN_AGENTS; } },
  // ИИ для разбора инвойсов и упаковочных листов (если задан OPENAI_API_KEY)
  // ИИ: цепочка нейросетей (OpenAI → Claude → Gemini → DeepSeek …) — если у одной кончился лимит, отвечает следующая
  ai: AI_CHAIN });
GUARD = require('./guard').make({ portal, signSession, verifySession, site: (process.env.SITE_URL || 'https://iomastavki.onrender.com').replace(/\/$/, '') });
GUARD.install(app);
SENT = require('./sentinel').make({
  store: portal.store, isAdmin: req => isAdminReq(req),
  sessionKey: req => { const c = req.cookies && req.cookies.auth; return c ? crypto.createHash('sha256').update(String(c)).digest('hex').slice(0, 16) : ''; },
  notify: t => { const c = process.env.TELEGRAM_CHAT_ID; if (c && portal.tg && portal.tg.ready && portal.tg.ready()) portal.tg.send(c, t).catch(() => {}); },
  limits: process.env.SENTINEL_LIMITS ? JSON.parse(process.env.SENTINEL_LIMITS) : {}
});
// «Работа» → «Безопасность»: кто ограничен, что замечено; снять блокировку
app.get('/api/security/sentinel', portal.admin, (req, res) => { const d = portal.store.load(); res.json({ ok: true, blocked: SENT.list(), events: ((d.settings || {}).secEvents || []).slice(0, 150) }); });
app.post('/api/security/unblock', portal.admin, (req, res) => { const ip = String((req.body || {}).ip || '').trim(); if (!/^[0-9a-f.:]{3,45}$/i.test(ip)) return res.status(400).json({ ok: false, error: 'Неверный адрес' }); res.json({ ok: true, unblocked: SENT.unblock(ip) }); });
// полный бэкап базы: повторный ввод пароля → одноразовый пропуск на 2 минуты
app.post('/api/ops/backup/pass', portal.admin, (req, res) => {
  if (!portal.adminPasswordOk(String((req.body || {}).password || ''), verifyPassword)) { SENT.event('backup-deny', { ip: SENT.ipOf(req) }); return res.status(403).json({ ok: false, error: 'Пароль неверный' }); }
  res.json({ ok: true, t: SENT.backupPass() });
});
app.get('/api/ops/backup.json.gz', portal.admin, (req, res, next) => SENT.backupGate(req, res, next));
let OPS = null; // дислокация, простой, сравнение ставок, резервные копии (ops.js)
OPS = require('./ops').setup(app, { store: portal.store, admin: portal.admin, tg: portal.tg, mail: portal.mail, tellUser: portal.tellUser, rateDb: () => ensureRateDb(), rateMatch: (r, f, to, m) => rateRouteMatches(r, f, to, m), SITE: (process.env.SITE_URL || 'https://iomastavki.onrender.com').replace(/\/$/, '') });
if (process.env.NODE_ENV !== 'test') OPS.start();
app.use(['/api/agents', '/api/agents/import', '/api/rates/import', '/api/rates/import-text', '/api/rates/import-local',
  '/api/ai', '/api/tts', '/api/transcribe', '/api/realtime/call', '/api/customs/check', '/api/news/article/audio'], portal.admin);
require('./tools-api').setup(app, { rateLimit, admin: portal.admin }); // инструменты логиста — только для сотрудников (администратор)
app.get('/api/rates', portal.admin);
app.put('/api/rates', portal.admin);

// Запасного «зашитого» пароля нет: администратор входит по своему паролю (задаётся на сайте)
// или по ADMIN_PASSWORD / ADMIN_PASSWORD_HASH из настроек Render.

function safeReadRates() {
  // Ставки — только из рабочей базы (DATA_DIR ↔ Supabase). В репозитории ставок нет: это себестоимость.
  try { return JSON.parse(fs.readFileSync(RATES_FILE, 'utf8')); } catch { return {}; }
}

function ensureRateDb() {
  const raw = safeReadRates();
  if (Array.isArray(raw)) return { version: 2, updatedAt: null, records: raw };
  if (raw && Array.isArray(raw.records)) return raw;
  const records = [];
  for (const [company, v] of Object.entries(raw || {})) {
    if (!v || typeof v !== 'object') continue;
    if (v.latestRate && typeof v.latestRate === 'object') records.push({ company, ...v.latestRate, source: 'legacy', updatedAt: new Date().toISOString() });
  }
  return { version: 2, updatedAt: null, records };
}
function normalizeText(s='') { return String(s).toLowerCase().replace(/ё/g,'е').normalize('NFD').replace(/([a-z])[\u0300-\u036f]+/g,'$1').normalize('NFC').trim(); }

// Синонимы названий городов из ставок. В интерфейсе город выбирают на русском,
// английском или китайском, а ставки могут храниться на другом языке.
const RATE_CITY_ALIASES = Object.freeze({
  'шанхай': 'shanghai', '上海': 'shanghai', 'shanghai': 'shanghai',
  'циндао': 'qingdao', '青岛': 'qingdao', 'qingdao': 'qingdao',
  'нинбо': 'ningbo', '宁波': 'ningbo', 'ningbo': 'ningbo',
  'наньша': 'nansha', '南沙': 'nansha', 'nansha': 'nansha',
  'сямэнь': 'xiamen', '厦门': 'xiamen', 'xiamen': 'xiamen',
  'москва': 'moscow', '莫斯科': 'moscow', 'moscow': 'moscow',
  'санкт-петербург': 'saint petersburg', 'saint petersburg': 'saint petersburg',
  'st petersburg': 'saint petersburg', '圣彼得堡': 'saint petersburg',
  'екатеринбург': 'yekaterinburg', 'yekaterinburg': 'yekaterinburg', '叶卡捷琳堡': 'yekaterinburg',
  'новосибирск': 'novosibirsk', 'novosibirsk': 'novosibirsk', '新西伯利亚': 'novosibirsk',
  'минск': 'minsk', 'minsk': 'minsk', '明斯克': 'minsk',
  'тяньцзинь': 'tianjin', 'синьган (ксинган)': 'xingang', 'синьган': 'xingang', 'синган': 'xingang', 'ксинган': 'xingang', 'ксинганг': 'xingang', 'xingang': 'xingang', 'магадан': 'magadan', 'magadan': 'magadan', 'tianjin': 'tianjin', '天津': 'tianjin',
  'шэньчжэнь': 'shenzhen', 'шеньчжень': 'shenzhen', 'shenzhen': 'shenzhen', '深圳': 'shenzhen',
  'иу': 'yiwu', 'yiwu': 'yiwu', '义乌': 'yiwu', 'чэнду': 'chengdu', 'chengdu': 'chengdu', '成都': 'chengdu',
  'сиань': 'xian', "xi'an": 'xian', 'xian': 'xian', '西安': 'xian', 'чанша': 'changsha', 'changsha': 'changsha', '长沙': 'changsha',
  'шэньян': 'shenyang', 'shenyang': 'shenyang', '沈阳': 'shenyang', 'пекин': 'beijing', 'beijing': 'beijing', '北京': 'beijing',
  'гуанчжоу': 'guangzhou', 'guangzhou': 'guangzhou', '广州': 'guangzhou', 'маньчжурия': 'manzhouli', 'manzhouli': 'manzhouli', '满洲里': 'manzhouli'
});
function canonicalRateCity(value) {
  const s = normalizeText(value).split(/[;,]/, 1)[0].trim().replace(/\s+/g, ' ');
  return RATE_CITY_ALIASES[s] || RATE_CITY_ALIASES[s.replace(/\s*\(.*\)\s*/g, '')] || s;
}
function rateCityMatches(recordCity, requestedCity) {
  const a = canonicalRateCity(recordCity), b = canonicalRateCity(requestedCity);
  return !!a && !!b && a === b;
}
function canonicalRateMode(value) {
  const s = normalizeText(value);
  return s === 'auto' || s === 'road' ? 'road' : s;
}
function rateRouteMatches(record, from, to, mode) {
  return !!String(from || '').trim() && !!String(to || '').trim() &&
    rateCityMatches(record.from, from) && rateCityMatches(record.to, to) &&
    (!mode || canonicalRateMode(record.mode) === canonicalRateMode(mode));
}
function routeScore(record, from, to, mode, distance) {
  const a=canonicalRateCity(from), b=canonicalRateCity(to), rf=canonicalRateCity(record.from), rt=canonicalRateCity(record.to);
  let score=0;
  if (rf && (rf===a || rf.includes(a) || a.includes(rf))) score+=8;
  else if (rf && a && (rf.split(/\s+/)[0]===a.split(/\s+/)[0])) score+=3;
  if (rt && (rt===b || rt.includes(b) || b.includes(rt))) score+=8;
  else if (rt && b && (rt.split(/\s+/)[0]===b.split(/\s+/)[0])) score+=3;
  if (mode && record.mode && canonicalRateMode(record.mode)===canonicalRateMode(mode)) score+=5;
  if (Number.isFinite(distance) && Number(record.distanceKm)) score += Math.max(0,5-Math.abs(distance-Number(record.distanceKm))/1200);
  if (record.validUntil){const t=Date.parse(record.validUntil);if(Number.isFinite(t)&&t>=Date.now())score+=1;} else if(record.approximateAfterValidity) score+=0.25;
  return score;
}
function parseJsonLoose(text) {
  const cleaned=String(text||'').replace(/```json/gi,'').replace(/```/g,'').trim();
  const start=Math.min(...[cleaned.indexOf('{'),cleaned.indexOf('[')].filter(x=>x>=0));
  const end=Math.max(cleaned.lastIndexOf('}'),cleaned.lastIndexOf(']'));
  if(start===Infinity || end<start) throw new Error('No JSON');
  return JSON.parse(cleaned.slice(start,end+1));
}
async function openAIFileUpload(buffer, filename, mimetype, key) {
  const form=new FormData();
  form.append('purpose','user_data');
  form.append('file',new Blob([buffer],{type:mimetype||'application/octet-stream'}),filename||'rate-file');
  const r=await fetch('https://api.openai.com/v1/files',{method:'POST',headers:{Authorization:`Bearer ${key}`},body:form});
  const d=await r.json(); if(!r.ok) throw new Error(d?.error?.message||'OpenAI file upload failed');
  return d.id;
}
async function extractRatesWithAI({key, text, fileId, filename, note='', file=null}) {
  const model=process.env.OPENAI_MODEL || 'gpt-4o';
  if(!key){ // без OpenAI — любая подключённая нейросеть; файл читаем сами (PDF, Excel, Word, текст), сканы — нейросеть со зрением
    const P=`Ты извлекаешь ставки международной логистики из КП, прайса, переписки или текста. Верни ТОЛЬКО JSON-массив объектов без markdown. Поля: company, from, to, mode (auto|rail|sea|air|multimodal), container, incoterms, weightKg, volumeM3, rate (число), currency, basis (container|kg|m3|shipment), validFrom, validTo, transitDays, notes. Не выдумывай: только то, что есть в документе. ${note?'Примечание: '+note:''}`;
    const ft=file?require('./robot').fileText(file):null; const body=String(text||'')+(ft&&ft.text?'\n\n'+ft.text:'');
    const content=[{type:'input_text',text:P+'\n\n'+body.slice(0,120000)}];
    if(ft&&!ft.text&&ft.buf) content.push({type:'input_file',filename:ft.name,file_data:'data:'+(ft.mime||'application/octet-stream')+';base64,'+ft.buf.toString('base64')});
    const parsed=parseJsonLoose(await anyAI([{role:'user',content}],{maxTokens:4000,timeoutMs:120000})); return Array.isArray(parsed)?parsed:[parsed];
  }
  const prompt=`Ты извлекаешь ставки международной логистики из КП, прайса, переписки или текста. Верни ТОЛЬКО JSON-массив объектов без markdown. Поля каждого объекта: company, from, to, mode, incoterms, distanceKm, basis (weight|volume|container|shipment|unknown), weightKg, volumeM3, rate, currency, minCharge, transitDays, validUntil, notes, source. Не выдумывай отсутствующие данные: ставь null. Если в документе несколько ставок — создай несколько объектов. rate должно быть числом только если цена однозначно указана. mode: air|road|rail|sea|multimodal. ${note?`Дополнительная информация пользователя: ${note}`:''}`;
  const content=[{type:'input_text',text:prompt}];
  if(fileId) content.push({type:'input_file',file_id:fileId});
  else content.push({type:'input_text',text:String(text||'')});
  const r=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${key}`},body:JSON.stringify({model,input:[{role:'user',content}],max_output_tokens:2500})});
  const d=await r.json(); if(!r.ok) throw new Error(d?.error?.message||'AI extraction failed');
  const out=typeof d.output_text==='string'?d.output_text:(d.output||[]).flatMap(o=>o.content||[]).map(c=>c.text||c.value||'').filter(Boolean).join('\n');
  const parsed=parseJsonLoose(out); return Array.isArray(parsed)?parsed:[parsed];
}
function mergeRateRecords(records, sourceLabel='manual') {
  const db=ensureRateDb(); const now=new Date().toISOString();
  const incoming=(records||[]).filter(x=>x&&typeof x==='object').map(x=>({...x, source:x.source||sourceLabel, updatedAt:now}));
  // новая выгрузка из CRM заменяет прежнюю целиком (иначе старые сводные записи остаются рядом с новыми)
  if(incoming.length&&incoming.every(x=>x.sourceType==='crm_export')) db.records=db.records.filter(x=>x.sourceType!=='crm_export');
  for(const rec of incoming){
    const key=[normalizeText(rec.kind),normalizeText(rec.company),normalizeText(rec.from),normalizeText(rec.to),normalizeText(rec.mode),normalizeText(rec.incoterms),String(rec.weightKg||''),String(rec.volumeM3||''),normalizeText(rec.container)].join('|');
    const idx=db.records.findIndex(old=>[normalizeText(old.kind),normalizeText(old.company),normalizeText(old.from),normalizeText(old.to),normalizeText(old.mode),normalizeText(old.incoterms),String(old.weightKg||''),String(old.volumeM3||''),normalizeText(old.container)].join('|')===key);
    if(idx>=0) db.records[idx]={...db.records[idx],...rec,updatedAt:now}; else db.records.push(rec);
  }
  db.records=db.records.slice(-MAX_RATE_RECORDS); db.updatedAt=now; saveRates(db); return {db, added:incoming.length};
}

// Пакеты ставок из репозитория (rates-seed/*.json): применяются один раз, отметка — в самой базе ставок.
function applyRateSeeds() {
  const dir = path.join(ROOT, 'rates-seed'); let files = [];
  try { files = fs.readdirSync(dir).filter(f => /\.json$/.test(f)).sort(); } catch { return; }
  for (const f of files) {
    try {
      const pack = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), name = pack.name || f;
      const db = ensureRateDb(); if ((db.appliedSeeds || []).includes(name)) continue;
      const res = mergeRateRecords(pack.records || [], name);
      res.db.appliedSeeds = [...(res.db.appliedSeeds || []), name]; saveRates(res.db);
      console.log('Ставки: добавлен пакет', name, '—', (pack.records || []).length);
    } catch (e) { console.error('Ставки: пакет', f, e.message); }
  }
}
function saveRates(data) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(RATES_FILE, JSON.stringify(data, null, 2), 'utf8');
}
function verifyPassword(password) {
  const raw = process.env.ADMIN_PASSWORD_HASH || ''; if (!raw) return false;
  const p = raw.split('$');
  if (p.length !== 6 || p[0] !== 'scrypt') return false;
  const N = Number(p[1]), r = Number(p[2]), salt = Buffer.from(p[4], 'hex'), expected = p[5];
  try {
    const actual = crypto.scryptSync(String(password), salt, 32, { N, r, p: Number(p[3]), maxmem: 64 * 1024 * 1024 }).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expected, 'hex'));
  } catch { return false; }
}
function auth(req, res, next) {
  // Раньше пропускала любая кука auth=1, которую можно подделать. Теперь нужна подписанная сессия.
  const sess = verifySession(req.cookies?.auth);
  if (sess && sess.role === 'admin') return next();
  return res.status(401).json({ ok: false, error: 'Unauthorized' });
}

// Страница всегда свежая, скрипты и стили кэшируются на час (в index.html они подключаются с ?v=...).
// SEO: у каждого раздела свой заголовок, описание и canonical; коды подтверждения Яндекса и Google — из Render
const PAGE_SEO = {
  '/': ['Доставка грузов из Китая в Россию под ключ — iomastavka', 'Доставка грузов из Китая и Азии в Россию: авто, ЖД, море, авиа. Выкуп и оплата поставщику, растаможка и сертификация, груз на вашем складе. Расчёт ставки онлайн.'],
  '/raschet': ['Расчёт доставки из Китая — калькулятор ставок | iomastavka', 'Посчитайте стоимость и срок доставки груза из Китая в Россию: авто, ЖД, море, авиа, сборные и целые партии.'],
  '/uslugi': ['Услуги: доставка, выкуп, растаможка грузов из Китая | iomastavka', 'Доставка из Китая под ключ, оплата поставщику, таможенное оформление, сертификация, сборные грузы.'],
  '/kejsy': ['Кейсы доставки из Китая | iomastavka', 'Примеры перевозок из Китая в Россию: маршруты, сроки, решения.'],
  '/tnved': ['Проверка кода ТН ВЭД: пошлина, НДС, сертификаты | iomastavka', 'Проверьте код ТН ВЭД: ставка пошлины, НДС, маркировка и разрешительные документы.'],
  '/novosti': ['Новости ВЭД и логистики Китай — Россия | iomastavka', 'Свежие новости ВЭД, таможни и логистики из Китая в Россию.'],
  '/zayavka': ['Оставить заявку на доставку из Китая | iomastavka', 'Опишите груз — менеджер посчитает ставку и срок доставки из Китая.'],
  '/otsledit': ['Отследить груз | iomastavka', 'Статус вашего груза из Китая.']
};
let INDEX_HTML = null;
// Разметка служебных разделов (CRM «Работа», экспедиторы и их ставки, пункты меню администратора)
// отдаётся только с сессией администратора — гости и клиенты не получают её даже в исходном коде страницы.
const ADMIN_JS = new Set(['crm-ui.js', 'crm-calc-ui.js', 'crm-tasks-ui.js', 'crm-clients-ui.js', 'crm-sys-ui.js', 'crm-rates-ui.js', 'crm-fact-ui.js', 'crm-format.js', 'fact.js', 'contract.js', 'tnved-ui.js', 'etrn-assist-ui.js', 'ops-ui.js', 'reminders-ui.js', 'journal-ui.js', 'site-edit.js', 'site-dev.js']);
const ADMIN_SECTIONS = ['workView', 'forwardersView'];
function cutSection(html, id) {
  const start = html.indexOf(`<section id="${id}"`); if (start < 0) return html;
  const re = /<\/?section\b/g; re.lastIndex = start; let depth = 0, m;
  while ((m = re.exec(html))) { depth += m[0][1] === '/' ? -1 : 1; if (!depth) { const end = html.indexOf('>', m.index) + 1; return html.slice(0, start) + html.slice(end); } }
  return html;
}
let PUBLIC_HTML = null;
function publicIndex(html) {
  let out = html; for (const id of ADMIN_SECTIONS) out = cutSection(out, id);
  out = out.replace(/<script src="\/([a-z0-9.-]+\.js)(\?[^"]*)?"[^>]*><\/script>/g, (m, f) => ADMIN_JS.has(f) ? '' : m);
  return out.replace(/<button\b[^>]*\bdata-roles="admin"[^>]*>[\s\S]*?<\/button>/g, '').replace(/<button id="agentImportButton"[^>]*>[\s\S]*?<\/button>/, '');
}
function isAdminReq(req) { const s = req && verifySession(req.cookies && req.cookies.auth); return !!(s && s.role === 'admin'); }
// Скрипты рабочего места (CRM, расчёт маржи, факт, ЭТрН, журнал, правка сайта) — только администратору.
// Гостям и клиентам их нет ни в разметке, ни по прямой ссылке: формулы наценок и маржи — коммерческая тайна.
app.use((req, res, next) => {
  const f = req.path.slice(1); if (!ADMIN_JS.has(f)) return next();
  res.set('Vary', 'Cookie');
  if (!isAdminReq(req)) return res.status(404).type('text').send('Not found');
  const set = res.set.bind(res); res.set = (k, v) => set(k, String(k).toLowerCase() === 'cache-control' ? 'private, max-age=3600' : v);
  next();
});
function renderIndex(p, req) {
  if (!INDEX_HTML) INDEX_HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  if (!PUBLIC_HTML) PUBLIC_HTML = publicIndex(INDEX_HTML);
  const BASE = isAdminReq(req) ? INDEX_HTML : PUBLIC_HTML;
  const site = String(process.env.SITE_URL || 'https://iomastavki.onrender.com').replace(/\/+$/, '');
  const [title, desc] = PAGE_SEO[p] || PAGE_SEO['/'];
  const e = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const ver = [process.env.YANDEX_VERIFICATION && `<meta name="yandex-verification" content="${e(process.env.YANDEX_VERIFICATION)}">`, process.env.GOOGLE_SITE_VERIFICATION && `<meta name="google-site-verification" content="${e(process.env.GOOGLE_SITE_VERIFICATION)}">`].filter(Boolean).join('');
  const noindex = /^\/(vhod|kabinet|rabota|akkaunt)$/.test(p);
  // акцентный цвет сайта — сразу в разметке, чтобы при загрузке не мелькал прежний оранжевый
  let acc = ''; try { const th = ((portal.store.load().settings || {}).siteTheme) || null; if (th && /^#[0-9a-f]{6}$/i.test(th.accent || '')) acc = th.accent; } catch {}
  const pre = `<script nonce="${(req && req.cspNonce) || ''}">window.__IOMA_ACCENT=${JSON.stringify(acc)};(function(){var a=window.__IOMA_ACCENT,s='';try{s=localStorage.getItem('ioma_skin')||''}catch(e){}if((a&&a.toUpperCase()!=='#C96442')||(s&&s!=='classic')){var h=document.documentElement;h.classList.add('io-pre');setTimeout(function(){h.classList.remove('io-pre')},2500)}})()</script><style>html.io-pre body{opacity:0!important}html body{transition:opacity .3s ease}</style>`;
  return BASE.replace('<link rel="preload"', pre + '<link rel="preload"').replace(/<title>[^<]*<\/title>/, `<title>${e(title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${e(desc)}">`)
    .replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${e(site + (p === '/' ? '/' : p))}">` + ver)
    .replace(/<meta name="robots" content="[^"]*">/, `<meta name="robots" content="noindex,nofollow">`)
    .replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${e(title)}">`)
    .replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${e(desc)}"><meta property="og:url" content="${e(site + p)}">`);
}
app.get('/oformlenie', (req, res) => res.redirect(301, '/tnved')); // старый адрес раздела оформления → ТН ВЭД
app.get('/', (req,res) => { res.set('Cache-Control', 'no-cache'); res.set('Vary', 'Cookie'); res.type('html').send(renderIndex('/', req)); });
// Разделы сайта — отдельные адреса (pages.js открывает нужный раздел); остальные пути по-прежнему 404
const PAGE_PATHS = ['/raschet', '/uslugi', '/kejsy', '/tnved', '/ekspeditory', '/novosti', '/gid', '/zayavka', '/vhod', '/kabinet', '/rabota', '/akkaunt', '/vlezet', '/propis', '/obem', '/telefon', '/terminal', '/po-rossii', '/otsledit', '/etrn'];
app.get('/assistent', (req, res) => res.redirect(301, '/')); // ИИ-ассистент убран: вместо него — робот-помощник администратора
app.get(PAGE_PATHS, (req,res) => { res.set('Cache-Control', 'no-cache'); res.set('Vary', 'Cookie'); res.type('html').send(renderIndex(req.path, req)); });
app.get('/app.js', (req,res) => { res.set('Cache-Control', 'public, max-age=3600'); res.sendFile(path.join(ROOT, 'app.js'), { cacheControl: false }); });
app.get('/styles.css', (req,res) => { res.set('Cache-Control', 'public, max-age=3600'); res.sendFile(path.join(ROOT, 'styles.css'), { cacheControl: false }); });
app.get('/theme-v3.js', (req,res) => { res.set('Cache-Control', 'public, max-age=3600'); res.sendFile(path.join(ROOT, 'theme-v3.js'), { cacheControl: false }); });
app.get('/portal-ui.js', (req,res) => { res.set('Cache-Control', 'public, max-age=3600'); res.sendFile(path.join(ROOT, 'portal-ui.js'), { cacheControl: false }); });
app.get('/routes-kb.js', (req,res) => { res.set('Cache-Control', 'public, max-age=3600'); res.sendFile(path.join(ROOT, 'routes-kb.js'), { cacheControl: false }); });
app.get('/i18n-v3.js', (req,res) => { res.set('Cache-Control', 'public, max-age=3600'); res.sendFile(path.join(ROOT, 'i18n-v3.js'), { cacheControl: false }); });
app.get('/crm-ui.js', (req,res) => { res.set('Cache-Control', 'public, max-age=3600'); res.sendFile(path.join(ROOT, 'crm-ui.js'), { cacheControl: false }); });
app.get('/kb.js', (req,res) => { res.set('Cache-Control', 'public, max-age=3600'); res.sendFile(path.join(ROOT, 'kb.js'), { cacheControl: false }); });
app.get('/palettes.css', (req,res) => { res.set('Cache-Control', 'public, max-age=3600'); res.sendFile(path.join(ROOT, 'palettes.css'), { cacheControl: false }); });
app.get('/theme-v3.css', (req,res) => { res.set('Cache-Control', 'public, max-age=3600'); res.sendFile(path.join(ROOT, 'theme-v3.css'), { cacheControl: false }); });
// Новые модули главной и кабинета: карта-калькулятор, трекинг груза, динамика курса, экскурсия, журнал
for (const f of ['i18n-more.js', 'd3-geo.min.js', 'globe-geo.js', 'night.css', 'night.js', 'journal-ui.js', 'geo-asia.js', 'map-calc.js', 'track.js', 'rates-dyn.js', 'tour.js', 'v4.css', 'ved.js', 'contract.js', 'pages.js', 'pages.css', 'crm.css', 'crm-kit.js', 'crm-calc-ui.js', 'crm-tasks-ui.js', 'crm-clients-ui.js', 'crm-sys-ui.js', 'tnved-ui.js', 'crm-rates-ui.js', 'fact.js', 'crm-fact-ui.js', 'ui.js', 'ui.css', 'home.js', 'home.css', 'routes-map.js', 'calc-ux.js', 'calc.css', 'robot-ui.js', 'robot.css', 'site-custom.js', 'account-menu.js', 'crm-format.js', 'page-fit.js', 'route-advice.js', 'tools.js', 'tools.css', 'journey-map.js', 'skin.css','minimal.css','site-edit.js', 'site-dev.js', 'etrn-assist-ui.js', 'ops-ui.js','reminders-ui.js','pages-ui.js', 'hub.js', 'map-zoom.js', 'pw-kit.js', 'b2b-clean.css', 'design-system-2026.css', 'brand-warm-2026.css', 'neon.css','i18n-auto.js','fixes.css','site-edit.css','duties.js', 'cities-db.js', 'calc-assist.js', 'mobile-nav.js', 'home-quick.js', 'etrn.css']) app.get('/' + f, (req,res) => { res.set('Cache-Control', 'public, max-age=3600'); res.sendFile(path.join(ROOT, f), { cacheControl: false }); });
const SITE_URL = process.env.SITE_URL || 'https://iomastavki.onrender.com';
// Шрифт «пишущая машинка» для КП (TT2020, лицензия SIL OFL — fonts/TT2020-OFL.txt)
// Основной шрифт сайта — Onest (SIL OFL, fonts/Onest-OFL.txt)
app.get('/fonts/:f', (req, res) => { const f = String(req.params.f); if (!/^(tt2020-base|tt2020-e)\.woff2$|^Onest\.ttf$/.test(f)) return res.status(404).end(); res.set('Cache-Control', 'public, max-age=31536000, immutable'); res.type(/\.ttf$/.test(f) ? 'font/ttf' : 'font/woff2'); res.sendFile(path.join(ROOT, 'fonts', f), { cacheControl: false }); });
app.get('/robots.txt', (req,res) => { res.type('text/plain').send('User-agent: *\nDisallow: /\n'); });
app.get('/sitemap.xml', (req,res) => { const urls = [...new Set(['/', '/raschet', '/uslugi', '/kejsy', '/tnved', '/novosti', '/gid', '/etrn', '/zayavka'].concat(seoPages ? seoPages.urls() : []))]; res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u => `<url><loc>${SITE_URL}${u === '/' ? '/' : u}</loc><lastmod>2026-11-06</lastmod><changefreq>${u === '/novosti' || u === '/' ? 'daily' : 'monthly'}</changefreq><priority>${u === '/' ? '1.0' : '0.7'}</priority></url>`).join('')}</urlset>`); });
let seoPages = null;
// Почему хранилище не подключилось — без значений ключей, только что не так (видно в проверке сайта и в «Работе»).
let cloudError = '';
function storageIssue() {
  if (cloud) return cloudError ? 'Supabase не отвечает: ' + cloudError.slice(0, 160) : '';
  const C = require('./cloud'), u = C.supabaseUrl(), k = C.supabaseKey(), seen = C.supabaseVarNames();
  const hint = seen.length ? ' (сайт видит переменные: ' + seen.join(', ') + ')' : ' (переменных со словом SUPABASE сайт не видит — проверьте, что они добавлены в Environment именно этого сервиса и сделан Deploy)';
  if (!u && !k) return 'нет адреса и ключа Supabase' + hint;
  if (!u) return 'нет адреса Supabase — добавьте SUPABASE_URL' + hint;
  if (!k) return 'нет секретного ключа Supabase — добавьте SUPABASE_SERVICE_KEY (Supabase → Project Settings → API Keys → Secret key, sb_secret_…; публичный publishable не подходит)' + hint;
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)$/i.test(u)) return 'адрес Supabase в неверном виде — нужно https://<проект>.supabase.co' + hint;
  return 'ключи заданы, но подключение не создано' + hint;
}
// здоровье: гостям — только «работает» и вид хранилища; подробности (текст ошибок, переменные) — администратору
app.get('/api/health', (req,res) => res.json({ ok: true, storage: cloud && !cloudError ? 'supabase' : 'local', storageIssue: isAdminReq(req) ? (storageIssue() || undefined) : undefined, uptime: Math.round(process.uptime()), ai: ENV.flags.ai ? (aiBreaker.state().ok ? 'ok' : 'paused') : 'off', bot: ENV.flags.telegramWebhook ? 'webhook' : ENV.flags.telegram ? 'token-only' : 'off' }));
app.get('/api/version', (req,res) => res.json({ok:true,version:'28',build:'IOMASTAVKA_FILE_28'}));
// Weather without API key: Open-Meteo (fixed URL, cached 10 min).
let weatherCache = { at: 0, data: null };
app.get('/api/weather', async (req,res) => {
  try {
    if (weatherCache.data && Date.now() - weatherCache.at < 10*60*1000) return res.json(weatherCache.data);
    const lat = Number(process.env.WEATHER_LAT || 55.7558), lon = Number(process.env.WEATHER_LON || 37.6173);
    const city = process.env.WEATHER_CITY || 'Москва';
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,cloud_cover,wind_speed_10m,is_day&daily=sunrise,sunset&timezone=auto&timeformat=unixtime&forecast_days=1`;
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 6000);
    const r = await fetch(url, { signal: ctrl.signal }); clearTimeout(t);
    if (!r.ok) throw new Error('weather upstream ' + r.status);
    const j = await r.json(); const c = j.current || {}; const code = Number(c.weather_code);
    const main = code === 0 || code === 1 ? 'Clear' : code <= 3 || code === 45 || code === 48 ? 'Clouds' : code >= 51 && code <= 57 ? 'Drizzle' : (code >= 61 && code <= 67) || (code >= 80 && code <= 82) ? 'Rain' : (code >= 71 && code <= 77) || code === 85 || code === 86 ? 'Snow' : code >= 95 ? 'Thunderstorm' : 'Clouds';
    const data = { city, main, temp: c.temperature_2m, clouds: c.cloud_cover, wind: c.wind_speed_10m, sunrise: j.daily?.sunrise?.[0], sunset: j.daily?.sunset?.[0], updatedAt: new Date().toISOString() };
    weatherCache = { at: Date.now(), data }; res.json(data);
  } catch (e) { res.status(502).json({ error: 'weather unavailable' }); }
});
app.get('/api/config', (req,res) => res.json({ weatherConfigured: true, aiConfigured: Boolean(process.env.OPENAI_API_KEY), ftsConfigured: Boolean(process.env.API_CLOUD_FTS_TOKEN) }));

// Курсы ЦБ РФ: на сегодня или на выбранную дату (?date=YYYY-MM-DD) + динамика за 30 дней для мини-графиков.
const CBR_IDS = { USD: 'R01235', EUR: 'R01239', CNY: 'R01375' };
const curCache = new Map();
const pad2 = n => String(n).padStart(2, '0');
const cbrDate = d => `${pad2(d.getUTCDate())}/${pad2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
const numRu = v => Number(String(v || '').replace(/\s/g, '').replace(',', '.'));
function parseCbrDaily(xml) {
  const items = {};
  for (const block of xml.match(/<Valute\b[\s\S]*?<\/Valute>/gi) || []) {
    const code = (block.match(/<CharCode>([^<]+)<\/CharCode>/i) || [])[1];
    if (!CBR_IDS[code]) continue;
    const nominal = numRu((block.match(/<Nominal>([^<]+)<\/Nominal>/i) || [])[1]) || 1;
    const value = numRu((block.match(/<Value>([^<]+)<\/Value>/i) || [])[1]);
    if (value) items[code] = { nominal: 1, value: +(value / nominal).toFixed(4) };
  }
  const date = (xml.match(/<ValCurs[^>]*Date="([^"]+)"/i) || [])[1] || '';
  return { date, items };
}
function parseCbrDynamic(xml) {
  const out = [];
  for (const rec of xml.match(/<Record\b[\s\S]*?<\/Record>/gi) || []) {
    const date = (rec.match(/Date="([^"]+)"/) || [])[1];
    const nominal = numRu((rec.match(/<Nominal>([^<]+)<\/Nominal>/i) || [])[1]) || 1;
    const value = numRu((rec.match(/<Value>([^<]+)<\/Value>/i) || [])[1]);
    if (date && value) out.push({ date, value: +(value / nominal).toFixed(4) });
  }
  return out;
}
async function fetchText(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'iomastavka/2.0' }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('upstream ' + r.status);
  return r.text();
}
// Курсы ЦБ на сегодня для калькулятора ВЭД и финансов сделки (кеш 30 минут). IOMA_FIXED_RATES — только для автотестов.
let cbrToday = { at: 0, data: null };
async function cbrRatesToday() {
  if (process.env.IOMA_FIXED_RATES) { try { return { date: 'тест', rates: JSON.parse(process.env.IOMA_FIXED_RATES) }; } catch {} }
  if (cbrToday.data && Date.now() - cbrToday.at < 30 * 60 * 1000) return cbrToday.data;
  let data = null;
  // курс, действующий СЕГОДНЯ по Москве (вечером ЦБ уже публикует завтрашний — его не берём)
  const msk = new Date(Date.now() + 3 * 3600e3), today = `${pad2(msk.getUTCDate())}/${pad2(msk.getUTCMonth() + 1)}/${msk.getUTCFullYear()}`;
  try { const p = parseCbrDaily(await fetchText('https://www.cbr.ru/scripts/XML_daily.asp?date_req=' + today)); if (p.items.USD) { const rates = {}; for (const k of Object.keys(p.items)) rates[k] = p.items[k].value; data = { date: p.date, rates }; } } catch {}
  if (!data) { try { const j = JSON.parse(await fetchText('https://www.cbr-xml-daily.ru/daily_json.js')); const rates = {}; for (const k of Object.keys(CBR_IDS)) { const x = j.Valute && j.Valute[k]; const ahead = String(j.Date).slice(0, 10) > new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10); if (x && (ahead ? x.Previous : x.Value)) rates[k] = +((ahead ? x.Previous : x.Value) / (x.Nominal || 1)).toFixed(4); } if (rates.USD) { const d = new Date(String(j.Date).slice(0, 10) > new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10) ? j.PreviousDate : j.Date); data = { date: `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}`, rates }; } } catch {} }
  if (data) cbrToday = { at: Date.now(), data };
  return data || (cbrToday.data || { date: '', rates: {} });
}
// Ряд курсов ЦБ за период по одной валюте (для бота: «как менялся юань с … по сегодня»)
async function cbrSeries(code, from, to) {
  if (!CBR_IDS[code]) return null;
  try { const xml = await fetchText(`https://www.cbr.ru/scripts/XML_dynamic.asp?date_req1=${cbrDate(from)}&date_req2=${cbrDate(to)}&VAL_NM_RQ=${CBR_IDS[code]}`); const r = parseCbrDynamic(xml); return r.length ? r : null; } catch { return null; }
}
// Курс ЦБ на любую прошедшую дату (для бота: «какой курс был 12.12.2020»). ЦБ отдаёт последний установленный на эту дату.
const cbrPast = new Map();
async function cbrRatesOn(day) {
  const key = cbrDate(day); if (cbrPast.has(key)) return cbrPast.get(key);
  try {
    const xml = await fetchText('https://www.cbr.ru/scripts/XML_daily.asp?date_req=' + key), p = parseCbrDaily(xml);
    if (!p.items.USD) return null;
    const rates = {}; for (const k of Object.keys(p.items)) rates[k] = p.items[k].value;
    const dm = xml.match(/Date="(\d{2})\.(\d{2})\.(\d{4})"/), data = { date: dm ? dm[1] + '.' + dm[2] + '.' + dm[3] : key.replace(/\//g, '.'), rates };
    if (cbrPast.size > 500) cbrPast.clear(); cbrPast.set(key, data); return data;
  } catch { return null; }
}
app.get('/api/currency', async (req,res) => {
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  let day = today;
  if (req.query.date) {
    const m = String(req.query.date).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return res.status(400).json({ ok: false, error: 'Дата в формате ГГГГ-ММ-ДД' });
    day = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (isNaN(day) || day < new Date(Date.UTC(1993, 0, 1)) || day > new Date(today.getTime() + 864e5)) return res.status(400).json({ ok: false, error: 'Выберите дату с 1993 года по завтрашний день' });
  }
  const key = day.toISOString().slice(0, 10), isToday = key === today.toISOString().slice(0, 10);
  const hit = curCache.get(key);
  if (hit && (Date.now() - hit.at < (isToday ? 30 * 60 * 1000 : 7 * 864e5))) return res.json(hit.data);
  let data = null;
  try {
    const parsed = parseCbrDaily(await fetchText('https://www.cbr.ru/scripts/XML_daily.asp' + (req.query.date ? '?date_req=' + cbrDate(day) : '')));
    if (parsed.items.USD && parsed.items.EUR && parsed.items.CNY) data = { ok: true, source: 'cbr.ru', date: parsed.date, items: parsed.items };
  } catch {}
  if (!data) {
    try {
      const url = req.query.date ? `https://www.cbr-xml-daily.ru/archive/${day.getUTCFullYear()}/${pad2(day.getUTCMonth() + 1)}/${pad2(day.getUTCDate())}/daily_json.js` : 'https://www.cbr-xml-daily.ru/daily_json.js';
      const j = JSON.parse(await fetchText(url)), items = {};
      for (const code of Object.keys(CBR_IDS)) { const x = j.Valute && j.Valute[code]; if (x && x.Value) items[code] = { nominal: 1, value: +(x.Value / (x.Nominal || 1)).toFixed(4), prev: x.Previous ? +(x.Previous / (x.Nominal || 1)).toFixed(4) : undefined }; }
      if (items.USD && items.EUR && items.CNY) { const d = new Date(j.Date); data = { ok: true, source: 'cbr-xml-daily.ru', date: `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}`, items }; }
    } catch {}
  }
  if (!data) return res.status(502).json({ ok: false, error: req.query.date ? 'Нет курса ЦБ на эту дату — попробуйте другую' : 'CBR unavailable' });
  // Динамика за 30 дней до выбранной даты (для мини-графиков и изменения за день).
  try {
    const from = new Date(day.getTime() - 30 * 864e5);
    const series = await Promise.all(Object.entries(CBR_IDS).map(async ([code, id]) => [code, parseCbrDynamic(await fetchText(`https://www.cbr.ru/scripts/XML_dynamic.asp?date_req1=${cbrDate(from)}&date_req2=${cbrDate(day)}&VAL_NM_RQ=${id}`))]));
    data.series = {};
    for (const [code, list] of series) if (list.length > 1) {
      data.series[code] = list.map(x => x.value);
      const it = data.items[code]; if (it && it.prev == null) { const i = list.findIndex(x => Math.abs(x.value - it.value) < 1e-4); const p = i > 0 ? list[i - 1] : list[list.length - 2]; if (p) it.prev = p.value; }
    }
  } catch {}
  curCache.set(key, { at: Date.now(), data });
  if (curCache.size > 200) curCache.delete(curCache.keys().next().value);
  res.json(data);
});

// Динамика курса за период: /api/currency/dynamics?code=CNY&from=2026-01-01&to=2026-11-06
// (ЦБ РФ, XML_dynamic). KZT и KRW показываем за 100 тенге и 1000 вон — как в официальной таблице ЦБ.
const DYN_IDS = { ...CBR_IDS, KZT: 'R01335', KRW: 'R01815' };
const DYN_NOMINAL = { KZT: 100, KRW: 1000 };
const dynCache = new Map();
app.get('/api/currency/dynamics', async (req, res) => {
  const code = String(req.query.code || 'CNY').toUpperCase();
  if (!DYN_IDS[code]) return res.status(400).json({ ok: false, error: 'Валюта: ' + Object.keys(DYN_IDS).join(', ') });
  const parse = v => { const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null; };
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  const to = parse(req.query.to) || today, from = parse(req.query.from) || new Date(to.getTime() - 30 * 864e5);
  if (isNaN(from) || isNaN(to) || from >= to) return res.status(400).json({ ok: false, error: 'Начало периода должно быть раньше конца' });
  if (from < new Date(Date.UTC(1993, 0, 1)) || to > new Date(today.getTime() + 864e5)) return res.status(400).json({ ok: false, error: 'Выберите даты с 1993 года по завтрашний день' });
  if (to - from > 30 * 366 * 864e5) return res.status(400).json({ ok: false, error: 'Слишком длинный период: не больше 30 лет' });
  const key = code + from.toISOString().slice(0, 10) + to.toISOString().slice(0, 10);
  const fresh = to >= today ? 30 * 60 * 1000 : 7 * 864e5, hit = dynCache.get(key);
  if (hit && Date.now() - hit.at < fresh) return res.json(hit.data);
  let list;
  try { list = parseCbrDynamic(await fetchText(`https://www.cbr.ru/scripts/XML_dynamic.asp?date_req1=${cbrDate(from)}&date_req2=${cbrDate(to)}&VAL_NM_RQ=${DYN_IDS[code]}`)); }
  catch { return res.status(502).json({ ok: false, error: 'ЦБ сейчас не отвечает — попробуйте через минуту' }); }
  if (!list.length) return res.status(404).json({ ok: false, error: 'За этот период у ЦБ нет курса ' + code });
  const nom = DYN_NOMINAL[code] || 1;
  const points = list.map(x => { const [d, m, y] = x.date.split('.'); return { d: `${y}-${m}-${d}`, v: +(x.value * nom).toFixed(4) }; });
  const vals = points.map(p => p.v), first = vals[0], last = vals[vals.length - 1];
  const data = { ok: true, code, nominal: nom, from: points[0].d, to: points[points.length - 1].d, points, min: Math.min(...vals), max: Math.max(...vals), first, last, change: +(last - first).toFixed(4), changePct: +((last - first) / first * 100).toFixed(2) };
  dynCache.set(key, { at: Date.now(), data }); if (dynCache.size > 300) dynCache.delete(dynCache.keys().next().value);
  res.json(data);
});

const CITY_ALIASES = {
 'аньян':['Anyang','CN','Хэнань','安阳'],'anyang':['Anyang','CN','Хэнань','安阳'],
 'ханьдань':['Handan','CN','Хэбэй','邯郸'],'handan':['Handan','CN','Хэбэй','邯郸'],
 'пиндиншань':['Pingdingshan','CN','Хэнань','平顶山'],'хэфэй':['Hefei','CN','Аньхой','合肥'],
 'нантонг':['Nantong','CN','Цзянсу','南通'],'наньтун':['Nantong','CN','Цзянсу','南通'],
 'чжэнчжоу':['Zhengzhou','CN','Хэнань','郑州'],'циндао':['Qingdao','CN','Шаньдун','青岛'],
 'сучжоу':['Suzhou','CN','Цзянсу','苏州'],'suzhou':['Suzhou','CN','Цзянсу','苏州'],
 'гуанчжоу':['Guangzhou','CN','Гуандун','广州'],'шанхай':['Shanghai','CN','Шанхай','上海'],
 'пекин':['Beijing','CN','Пекин','北京'],'шэньчжэнь':['Shenzhen','CN','Гуандун','深圳'],
 'тяньцзинь':['Tianjin','CN','Тяньцзинь','天津'],'чэнду':['Chengdu','CN','Сычуань','成都'],
 'чунцин':['Chongqing','CN','Чунцин','重庆'],'ухань':['Wuhan','CN','Хубэй','武汉'],
 'нанкин':['Nanjing','CN','Цзянсу','南京'],'сямэнь':['Xiamen','CN','Фуцзянь','厦门'],
 'фошань':['Foshan','CN','Гуандун','佛山'],'дунгуань':['Dongguan','CN','Гуандун','东莞'],
 'нинбо':['Ningbo','CN','Чжэцзян','宁波'],'ханчжоу':['Hangzhou','CN','Чжэцзян','杭州'],
 'чжуншань':['Zhongshan','CN','Гуандун','中山'],'сучжо́у':['Suzhou','CN','Цзянсу','苏州']
};
app.get('/api/cities', async (req,res) => {
  const q=String(req.query.q||'').trim(), country=String(req.query.country||'CN').toUpperCase(), limit=Math.min(100,Math.max(1,Number(req.query.limit)||30));
  const ASIA_CODES_SERVER=new Set(['CN','KR','IN']);
  const isAsiaScope=country==='ASIA';
  const allowedCodes=isAsiaScope?ASIA_CODES_SERVER:new Set([country]);
  if(!q) return res.json({ok:true,results:[]});
  const local=PLACES.search(q, isAsiaScope||country==='CN'?'asia':'russia', 12).filter(x=>allowedCodes.has(x.country_code));
  try{
    const alias=CITY_ALIASES[normalizeText(q)]; const searchName=alias?.[0]||q; const results=[];
    const add=(x)=>{if(!x)return;const name=x.name||x.city||x.town||x.village||x.municipality||x.display_name?.split(',')[0];if(!name)return;results.push({name,nameEn:x.nameEn||x.name||name,nameZh:x.nameZh||x.name||name,admin1:x.admin1||x.state||x.province||'',country:x.country||'China',country_code:x.country_code||country,latitude:Number(x.latitude??x.lat),longitude:Number(x.longitude??x.lon)})};
    try{const u=`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(searchName)}&count=100&language=en&format=json`;const r=await fetch(u,{headers:{'User-Agent':'iomastavastka/1.0'}});if(r.ok){const d=await r.json();for(const x of d.results||[]){if((isAsiaScope&&ASIA_CODES_SERVER.has(String(x.country_code||'').toUpperCase()))||(!isAsiaScope&&x.country_code===country))add({name:x.name,nameEn:x.name,admin1:x.admin1,country:x.country,country_code:x.country_code,latitude:x.latitude,longitude:x.longitude})}}}catch{}
    if(q.length>=1){try{const cc=isAsiaScope?[...ASIA_CODES_SERVER].map(x=>x.toLowerCase()).join(','):country.toLowerCase(); const u=`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=100&countrycodes=${cc}&q=${encodeURIComponent(q)}`;const r=await fetch(u,{headers:{'User-Agent':'iomastavka/1.1'}});if(r.ok){const d=await r.json();for(const x of d)add(x)}}catch{}}
    if(alias && (isAsiaScope||country===alias[1])) add({name:alias[0],nameEn:alias[0],nameZh:alias[3],admin1:alias[2],country:'China',country_code:'CN',latitude:null,longitude:null});
    const seen=new Set(); const clean=results.filter(x=>{if(x.country_code&&((isAsiaScope&&!ASIA_CODES_SERVER.has(String(x.country_code).toUpperCase()))||(!isAsiaScope&&x.country_code!==country)))return false;const k=normalizeText(`${x.name}|${x.admin1}|${x.country_code}`);if(seen.has(k))return false;seen.add(k);return true});
    clean.sort((a,b)=>{const aa=normalizeText(`${a.name} ${a.nameEn} ${a.nameZh}`),bb=normalizeText(`${b.name} ${b.nameEn} ${b.nameZh}`),qq=normalizeText(q);const sa=aa.startsWith(qq)?0:aa.includes(qq)?1:2,sb=bb.startsWith(qq)?0:bb.includes(qq)?1:2;const rank={CN:0,KR:1,IN:2};return sa-sb||(rank[a.country_code]??9)-(rank[b.country_code]??9)});
    const seenL=new Set(local.map(x=>PLACES.norm(x.name)));
    res.json({ok:true,results:[...local,...clean.filter(x=>!seenL.has(PLACES.norm(x.name)))].slice(0,limit)});
  }catch{ if(local.length) return res.json({ok:true,results:local.slice(0,limit)}); res.status(502).json({ok:false,error:'city search unavailable',results:[]});}
});

app.get('/api/geocode', async (req,res) => {
  const q=String(req.query.q||'').trim(), country=String(req.query.country||'').toLowerCase(), scope=String(req.query.scope||'').toLowerCase();
  const asiaCodes=new Set(['cn','kr','in']);
  if(!q)return res.json({ok:true,results:[]});
  const local=PLACES.search(q, scope==='asia'||scope==='china'?'asia':'russia', 12).filter(x=>scope==='asia'||scope==='china'?x.country_code==='CN':x.country_code==='RU');
  try{
    const cc=scope==='asia'||scope==='china'?'cn,kr,in':country;
    const url=`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&accept-language=ru&limit=20${cc?`&countrycodes=${encodeURIComponent(cc)}`:''}&q=${encodeURIComponent(q)}`;
    const r=await fetch(url,{headers:{'User-Agent':'iomastavka/1.3 (logistics calculator)'}}); if(!r.ok)throw new Error('geocode unavailable');
    const data=await r.json();
    const results=(data||[]).map(x=>({name:x.name||x.display_name?.split(',')[0]||q,nameEn:x.name||x.display_name?.split(',')[0]||q,nameZh:x.name||x.display_name?.split(',')[0]||q,admin1:x.address?.state||x.address?.province||'',country:x.address?.country||'',country_code:x.address?.country_code||'',latitude:Number(x.lat),longitude:Number(x.lon),display_name:x.display_name||''})).filter(x=>Number.isFinite(x.latitude)&&Number.isFinite(x.longitude)).filter(x=>scope==='asia'||scope==='china'?asiaCodes.has(String(x.country_code).toLowerCase()):(!country||String(x.country_code).toLowerCase()===country));
    const seen=new Set(local.map(x=>PLACES.norm(x.name)));
    res.json({ok:true,results:[...local,...results.filter(x=>!seen.has(PLACES.norm(x.name)))]});
  }catch{ if(local.length) return res.json({ok:true,results:local}); res.status(502).json({ok:false,error:'geocode unavailable',results:[]});}
});


function stripHtml(html='') {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi,' ')
    .replace(/<style[\s\S]*?<\/style>/gi,' ')
    .replace(/<[^>]+>/g,' ')
    .replace(/&nbsp;/gi,' ')
    .replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;/gi,"'")
    .replace(/&lt;/gi,'<').replace(/&gt;/gi,'>')
    .replace(/\s+/g,' ').trim();
}
function xmlUnescape(s=''){return stripHtml(String(s)).replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16)));}
function newsIsUrgent(item={}) {
  const text=String(item.title||'')+' '+String(item.description||'');
  return /(обязательн|вступ(ает|ил).*сил|запрет|ограничен|пошлин|тариф|таможенн|маркиров|санкц|лиценз|сертификат|электронн.*транспортн|транспортн.*накладн|law|mandatory|ban|restriction|customs|duty|tariff|sanction|licen[cs]|certificate)/i.test(text);
}
async function fetchRss(url, sourceName){
  try{
    const r=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0 iomastavka news/28'},signal:AbortSignal.timeout(9000)});
    if(!r.ok)return [];
    const xml=await r.text(); const items=[];
    const blocks=xml.match(/<item[\s\S]*?<\/item>/gi)||[];
    for(const block of blocks.slice(0,20)){
      const title=(block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)||[])[1]||'';
      const link=(block.match(/<link[^>]*>([\s\S]*?)<\/link>/i)||[])[1]||'';
      const desc=(block.match(/<description[^>]*>([\s\S]*?)<\/description>/i)||[])[1]||'';
      const pub=(block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i)||[])[1]||'';
      const t=xmlUnescape(title), l=xmlUnescape(link).trim(), d=xmlUnescape(desc);
      if(!t)continue;
      const date=Date.parse(pub); items.push({title:t,link:l,date:Number.isFinite(date)?new Date(date).toISOString():new Date().toISOString(),source:sourceName,description:d.slice(0,500)});
    }
    return items;
  }catch{return []}
}
async function fetchNews(){
  const queries=[
    ['https://news.google.com/rss/search?q='+encodeURIComponent('логистика Китай Россия таможня')+'&hl=ru&gl=RU&ceid=RU:ru','Логистика · Китай / Россия'],
    ['https://news.google.com/rss/search?q='+encodeURIComponent('таможня ЕАЭС пошлина маркировка')+'&hl=ru&gl=RU&ceid=RU:ru','Таможня · ЕАЭС'],
    ['https://news.google.com/rss/search?q='+encodeURIComponent('электронная транспортная накладная Россия')+'&hl=ru&gl=RU&ceid=RU:ru','Транспортные документы · Россия'],
    ['https://news.google.com/rss/search?q='+encodeURIComponent('China Russia freight rail sea air logistics')+'&hl=en&gl=US&ceid=US:en','Asia logistics'],
    ['https://news.google.com/rss/search?q='+encodeURIComponent('контейнерные перевозки Китай ставки')+'&hl=ru&gl=RU&ceid=RU:ru','Ставки и контейнеры'],
    ['https://news.google.com/rss/search?q='+encodeURIComponent('Забайкальск OR Владивосток порт контейнеры')+'&hl=ru&gl=RU&ceid=RU:ru','Погранпереходы и порты'],
    ['https://news.google.com/rss/search?q='+encodeURIComponent('ФТС импорт изменения правил')+'&hl=ru&gl=RU&ceid=RU:ru','Таможня · ФТС']
  ];
  const lists=await Promise.all(queries.map(([u,s])=>fetchRss(u,s)));
  let all=lists.flat();
  // Keep recent items first and remove duplicate headlines.
  const seen=new Set();
  all=all.filter(x=>{const k=normalizeText(x.title);if(!k||seen.has(k))return false;seen.add(k);return true});
  all.sort((a,b)=>new Date(b.date)-new Date(a.date));
  // Сначала свежие (2 недели), затем добираем до 18 материалов за 2 месяца — лента не бывает пустой.
  const age=x=>Date.now()-new Date(x.date).getTime();
  const recent=all.filter(x=>age(x)<=14*864e5), older=all.filter(x=>age(x)>14*864e5&&age(x)<=60*864e5);
  const selected=recent.concat(recent.length<18?older.slice(0,18-recent.length):[]).slice(0,30).map(x=>({...x,urgent:newsIsUrgent(x)}));
  if(!selected.length){
    // запасной вариант: свежие правила ВЭД через Tavily (ФТС, ЕЭК, Альта), без платного поиска OpenAI
    try{ const TV=require('./tavily'); const found=await TV.search('ФТС таможня ЕАЭС изменения правил импорт пошлины маркировка',{domains:TV.VED_DOMAINS,max:10,days:14});
      selected.push(...found.map(x=>({title:x.title,link:x.url,date:x.date?new Date(x.date).toISOString():new Date().toISOString(),source:(x.url.match(/^https?:\/\/([^/]+)/)||[])[1]||'Tavily',description:x.content.slice(0,500)})).map(x=>({...x,urgent:newsIsUrgent(x)})).slice(0,24)); }catch{}
  }
  newsCache.at=Date.now(); newsCache.items=selected;
  return selected;
}
const newsCache={at:0,items:[]};

const newsItemsCached = async () => (Date.now()-newsCache.at < 6*60*60*1000 && newsCache.items.length) ? newsCache.items : await fetchNews();
// Новости на своих страницах: свой текст + первоисточник (издание, ссылка, дата). Публикует сам раз в 6 часов.
// перевод всего, что не покрыто словарями (интерфейс и ответы робота) — нейросеть + кэш в базе
const I18N = require('./i18n-ai').setup(app, { store: portal.store, ai: AI_CHAIN, signedIn: req => portal.roleOf(req).role !== 'guest', siteText: () => {
  if (!INDEX_HTML) INDEX_HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  return { html: publicIndex(INDEX_HTML), js: require('./i18n-ai').PUBLIC_JS.map(f => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch { return ''; } }) };
} }); require('./hooks').i18n = I18N;
const NEWS = require('./news-pub').setup(app, { store: portal.store, ai: AI_CHAIN, admin: portal.admin, site: () => SITE_URL, page: require('./seo').page, newsItems: newsItemsCached, fetchSource: u => fetchArticleSource(u) });
seoPages = require('./seo').setup(app, { site: () => SITE_URL, newsItems: newsItemsCached, posts: () => NEWS.posts() });
// Самопроверка: ИИ, курсы, новости, загрузка документов, Telegram, почта, страницы — каждый день в Telegram и по команде «проверь сайт»
const SELF = require('./selfcheck').make({ ai: AI_CHAIN, rates: () => cbrRatesToday(), newsItems: newsItemsCached, posts: () => NEWS.posts(), store: portal.store, tg: portal.tg, port: PORT });
require('./hooks').selfcheck = SELF;
app.get('/api/selfcheck', auth, async (req, res) => { try { res.json({ ok: true, items: await SELF.run() }); } catch (e) { res.status(500).json({ ok: false, error: String(e.message || e) }); } });
if (process.env.NODE_ENV !== 'test') setInterval(() => SELF.daily().catch(() => {}), 30 * 60e3).unref();
app.get('/api/news', async (req,res) => {
  try {
    let items = [];
    try { items = (Date.now()-newsCache.at < 6*60*60*1000 && newsCache.items.length) ? newsCache.items : await fetchNews(); } catch {}
    // свои статьи (текст своими словами + источник) — первыми и со ссылкой на страницу сайта; лента изданий — следом
    const posts = (typeof NEWS !== 'undefined' && NEWS) ? NEWS.posts() : [];
    const byLink = new Map(posts.map(p => [p.link, p]));
    const own = posts.slice(0, 40).map(p => ({ title: p.title, description: p.lead, link: p.link, source: p.outlet, date: p.pubDate || p.createdAt, post: '/novosti/' + p.slug, urgent: false }));
    const rest = items.filter(x => !byLink.has(x.link));
    const all = own.concat(rest);
    if (!all.length) return res.json({ok:true,updatedAt:newsCache.at,items:[],note:'Источники новостей сейчас не ответили — лента обновится автоматически.'});
    res.json({ok:true, updatedAt:newsCache.at, items: all});
  } catch { res.status(502).json({ok:false,error:'Лента новостей сейчас недоступна',items:[]}); }
});


function langName(code){return ({zh:'Chinese',en:'English',tr:'Turkish',de:'German',fr:'French'})[code]||'Russian';}

// Модель по умолчанию — gpt-4o (OPENAI_MODEL в Render переопределяет); разбор документов — gpt-4o-mini (OPENAI_PARSE_MODEL).
// Если модель недоступна, запрос сам переходит к следующей из списка.
function openAIModel(preferred){
  const m=String(preferred||'').trim();
  if(m && !/mini-test|local|chatgpt/i.test(m)) return m;
  return 'gpt-4o';
}
function aiModelCandidates(preferred){
  const first=openAIModel(preferred);
  return [...new Set([first,'gpt-4o','gpt-4o-mini','gpt-4.1-mini'])];
}
// Запрос к ИИ: перебор моделей, общий лимит времени и «предохранитель» — при серии ошибок ИИ отдыхает,
// и ответы сразу уходят в запасной вариант вместо ожидания таймаута. Никогда не бросает исключение.
async function responsesRequest({key,preferred,input,tools,max_output_tokens=1000,timeoutMs=90000}){
  if(!key) return {error:{status:503,error:'OPENAI_API_KEY не задан'}};
  if(!aiBreaker.allow()) return {error:{status:503,error:'ИИ временно недоступен: '+(aiBreaker.state().lastError||'серия ошибок')}};
  let last={status:502,error:'OpenAI request failed'}; const deadline=Date.now()+timeoutMs;
  for(const model of aiModelCandidates(preferred)){
    const left=deadline-Date.now(); if(left<1500){last={status:504,error:'ИИ не ответил вовремя'};break;}
    const body={model,input,max_output_tokens};
    if(tools) body.tools=tools;
    try{
      const r=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{'Content-Type':'application/json','Authorization':`Bearer ${key}`},body:JSON.stringify(body),signal:AbortSignal.timeout(left)});
      const raw=await r.text(); let d={}; try{d=JSON.parse(raw)}catch{}
      if(r.ok){aiBreaker.success();return {r,d};}
      last={status:r.status,error:d?.error?.message||raw.slice(0,300)||`Model ${model} failed`};
      if(r.status===401||r.status===403||(r.status===429&&/quota|billing|insufficient/i.test(last.error)))break; // ключ или баланс — другие модели не помогут
    }catch(e){last={status:e.name==='TimeoutError'||e.name==='AbortError'?504:502,error:e.name==='TimeoutError'?'ИИ не ответил вовремя':(e.message||'OpenAI unavailable')};}
  }
  aiBreaker.failure(last);
  return {error:last};
}
// Любая подключённая нейросеть (каскад ai-providers), если ключа OpenAI нет или он не ответил. Возвращает текст или бросает ошибку с понятным текстом.
async function anyAI(messages, o={}){
  if(!AI_CHAIN.enabled()) throw Object.assign(new Error('Не подключён ни один ИИ-ключ. Добавьте ключ любой нейросети в Render → Environment (см. .env.example).'),{status:503});
  return String(await AI_CHAIN.run(messages,{maxTokens:o.maxTokens||2500,timeoutMs:o.timeoutMs||90000})||'').replace(/^```(?:json)?\s*/,'').replace(/\s*```$/,'').trim();
}
function responseText(d){
  let text=typeof d?.output_text==='string'?d.output_text:'';
  if(!text&&Array.isArray(d?.output)) text=d.output.flatMap(o=>Array.isArray(o.content)?o.content:[]).map(c=>c.text||c.value||'').filter(Boolean).join('\n');
  return String(text||'').trim();
}

app.post('/api/realtime/call', async (req,res)=>{
  const key=process.env.OPENAI_API_KEY; if(!key)return res.status(503).json({ok:false,error:'AI key not configured'});
  const sdp=String(req.body?.sdp||''); if(!sdp)return res.status(400).json({ok:false,error:'SDP offer required'});
  const language=String(req.body?.language||'ru'); const context=req.body?.context||{};
  const instructions=`You are iomastavka, a calm expert logistics assistant for China/Asia to Russia. Speak naturally like a premium OpenAI voice assistant. Respond in ${langName(language)} unless the user asks for another language. Keep answers concise but useful. You can discuss logistics, Incoterms, customs, transport, rates, cities and the calculator context. Never invent rates. Current calculator context: ${JSON.stringify(context)}`;
  try{
    const model=process.env.OPENAI_REALTIME_MODEL||'gpt-realtime-2.1';
    const form=new FormData(); form.append('sdp',sdp); form.append('session',new Blob([JSON.stringify({type:'realtime',model,instructions,output_modalities:['audio'],audio:{input:{turn_detection:{type:'server_vad',create_response:true,interrupt_response:true}},output:{voice:process.env.OPENAI_REALTIME_VOICE||'marin'}}})],{type:'application/json'}),'session.json');
    const r=await fetch(`https://api.openai.com/v1/realtime/calls?model=${encodeURIComponent(model)}`,{method:'POST',headers:{Authorization:`Bearer ${key}`},body:form});
    const text=await r.text();
    if(!r.ok) {
      let message=text||'Realtime call failed';
      try { const parsed=JSON.parse(text); message=parsed?.error?.message||parsed?.error||message; } catch {}
      return res.status(r.status).json({ok:false,error:message});
    }
    // The Realtime WebRTC endpoint returns the SDP answer as plain text.
    res.status(200).type('application/sdp').send(text);
  }catch(e){res.status(502).json({ok:false,error:e.message||'Realtime unavailable'});}
});

async function fetchArticleSource(url){
  if(!/^https?:\/\//i.test(url))return '';
  // Защита от SSRF: адрес приходит от посетителя, поэтому закрытые и внутренние адреса запрещены.
  try{const html=await safeFetchText(url,{headers:{'User-Agent':'Mozilla/5.0 iomastavka/1.0'},timeoutMs:7000,maxBytes:1000000});return stripHtml(html).slice(0,18000);}catch{return '';}
}
function parseLooseJson(text){try{return JSON.parse(text)}catch{const a=text.indexOf('{'),b=text.lastIndexOf('}');if(a>=0&&b>a)return JSON.parse(text.slice(a,b+1));throw new Error('Invalid article JSON')}}
app.post('/api/news/article', async(req,res)=>{
  if(!AI_CHAIN.enabled())return res.status(503).json({ok:false,error:'AI key not configured'});
  const title=String(req.body?.title||'').trim(); if(!title)return res.status(400).json({ok:false,error:'Article title required'});
  const language=String(req.body?.language||'ru'); const sourceText=await fetchArticleSource(String(req.body?.link||''));
  const model=openAIModel(process.env.OPENAI_MODEL);
  const prompt=`Create a beautiful, self-contained study article from the supplied news item. If the source page text is empty or inaccessible, use the supplied title and description only and clearly avoid unsupported specifics; still produce a useful explanatory article rather than an error. Language: ${langName(language)}. Do not tell the reader to visit another site. Explain the event, logistics/customs implications, key terms, practical takeaways and a short "what to watch next" section. Make it useful for someone learning international logistics. 700-1000 words. Return ONLY JSON with keys title, subtitle, content, podcast. content must be markdown text with headings; podcast is a natural spoken script under 3500 characters. Preserve factual uncertainty and never invent numbers not supported by the source. News title: ${title}. Source: ${String(req.body?.source||'')}. Description: ${String(req.body?.description||'')}. Source page text (may be empty): ${sourceText}`;
  try{
    const out=await AI_CHAIN.run([{role:'user',content:prompt}],{maxTokens:2200,model});
    const a=parseLooseJson(out); a.source=String(req.body?.source||''); a.image=String(req.body?.image||''); res.json({ok:true,article:a});
  }catch(e){res.status(502).json({ok:false,error:e.message||'Article unavailable'});}
});
app.post('/api/news/article/audio', async(req,res)=>{
  const key=process.env.OPENAI_API_KEY;if(!key)return res.status(503).json({ok:false,error:'AI key not configured'});
  const input=String(req.body?.text||'').trim().slice(0,4096);if(!input)return res.status(400).json({ok:false,error:'Text required'});
  const language=String(req.body?.language||'ru');
  try{const r=await fetch('https://api.openai.com/v1/audio/speech',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${key}`},body:JSON.stringify({model:'gpt-4o-mini-tts',voice:process.env.OPENAI_TTS_VOICE||'onyx',input,response_format:'mp3',speed:.94,instructions:`Professional male narrator. Warm, confident, cinematic documentary style. Speak clearly in ${langName(language)}, with natural pauses and calm authority.`})});if(!r.ok)return res.status(r.status).json({ok:false,error:await r.text()||'TTS failed'});res.set('Content-Type','audio/mpeg');res.set('Cache-Control','no-store');res.send(Buffer.from(await r.arrayBuffer()));}catch(e){res.status(502).json({ok:false,error:e.message||'TTS unavailable'});}
});

// в журнал неудачных входов — замаскированный логин; если это не почта и не телефон (например, пароль ввели не в то поле) — не пишем его вовсе
function maskLogin(l) {
  l = String(l || '').trim(); if (!l || l === 'admin') return l;
  const m = l.match(/^([^@\s]{1,64})@([^@\s]{1,120})$/); if (m) return m[1].slice(0, 2) + '***@' + m[2];
  const d = l.replace(/\D/g, ''); if (/^[+\d\s()-]{7,20}$/.test(l) && d.length >= 7) return '***' + d.slice(-4);
  return '(не почта и не телефон)';
}
app.post('/api/login', loginLimiter, (req,res) => {
  const login = String(req.body?.login || '').trim().toLowerCase(), password = String(req.body?.password || '');
  let payload = null;
  // Администратор входит по логину «admin» или по почте из ADMIN_EMAIL (как в прежней версии сайта).
  const adminEmail = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const asAdmin = !login || login === 'admin' || (adminEmail && login === adminEmail);
  if (asAdmin) { if (portal.adminPasswordOk(password)) payload = { role: 'admin', name: 'Администратор', sv: (portal.store.load().settings || {}).adminSv || 0 }; }
  else { const u = portal.findClient(login, password); if (u) payload = { role: 'client', uid: u.id, name: u.name, sv: u.sv || 0 }; }
  if (!payload) { portal.log(req, 'login_fail', { contact: maskLogin(login) }); WATCH.loginFail(req, maskLogin(login)); if (asAdmin) GUARD.passwordFail(req); return res.status(401).json({ ok:false, error:'Неверный логин или пароль' }); }
  if (payload.role !== 'admin' && GUARD.locked()) return res.status(503).json({ ok: false, error: 'Сайт временно закрыт. Попробуйте позже.' });
  // Администратор: кодовое слово спрашиваем только при подозрении (новое устройство, подбор пароля, блокировка).
  let info = null;
  if (payload.role === 'admin') { info = GUARD.passwordOk(req, res, req.body?.remember); if (!info) return; }
  { const u = payload.role === 'client' ? portal.store.load().users.find(x => x.id === payload.uid) : null;
    portal.log(req, 'login', { role: payload.role, uid: payload.uid, name: payload.name, result: req.body?.remember ? 'с «Запомнить меня»' : '' }); } // в журнал — только кто вошёл, без почты и телефона
  // «Запомнить меня»: клиент — 30 дней, администратор — 7 дней; иначе 8 часов.
  const ttl = req.body?.remember ? (payload.role === 'admin' ? 7 : 30) * 24 * 60 * 60 * 1000 : 8 * 60 * 60 * 1000;
  res.cookie('auth', signSession(payload, Date.now(), ttl), { httpOnly:true, secure:true, sameSite:'lax', maxAge:ttl, path:'/' });
  if (info) GUARD.loggedIn(req, res, info); WATCH.loginOk(req);
  res.json({ ok:true, role: payload.role, name: payload.name });
});
const codeLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'Слишком много попыток. Попробуйте позже.' } });
app.post('/api/login/code', codeLimiter, (req, res) => GUARD.checkCode(req, res, remember => {
  const payload = { role: 'admin', name: 'Администратор', sv: (portal.store.load().settings || {}).adminSv || 0 };
  const ttl = remember ? 7 * 24 * 60 * 60 * 1000 : 8 * 60 * 60 * 1000;
  res.cookie('auth', signSession(payload, Date.now(), ttl), { httpOnly: true, secure: true, sameSite: 'lax', maxAge: ttl, path: '/' });
  portal.log(req, 'login', { role: 'admin', name: 'Администратор', result: 'с кодовым словом' });
}));
app.get('/api/security/guard', (req, res) => { if (portal.roleOf(req).role !== 'admin') return res.status(401).json({ ok: false }); res.json(Object.assign({ ok: true }, GUARD.status())); });
const registerLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 5, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'Слишком много регистраций. Попробуйте позже.' } });
app.post('/api/register', registerLimiter, async (req,res) => {
  const b = req.body || {};
  if (b.website) return res.json({ ok: true, role: 'guest' }); // ловушка для ботов
  const r = await portal.registerClient(b);
  if (r.error) return res.status(r.status || 400).json({ ok: false, error: r.error });
  portal.log(req, 'register', { role: 'client', uid: r.user.id, name: r.user.name, email: r.user.email, phone: r.user.phone, company: r.user.company });
  const ttl = 30 * 24 * 60 * 60 * 1000;
  res.cookie('auth', signSession({ role: 'client', uid: r.user.id, name: r.user.name }, Date.now(), ttl), { httpOnly:true, secure:true, sameSite:'lax', maxAge:ttl, path:'/' });
  res.json({ ok: true, role: 'client', name: r.user.name });
});
app.post('/api/logout', (req,res) => {
  res.clearCookie('auth', { httpOnly:true, secure:true, sameSite:'lax', path:'/' });
  res.json({ ok:true });
});
// Справочник агентов хранится в базе (Supabase, state/agents.json), не в коде и не в репозитории.
const BUILTIN_AGENTS = [];
app.get('/api/agents', (req,res) => { try { const file=path.join(DATA_DIR,'agents.json'); const records=JSON.parse(fs.readFileSync(file,'utf8')); const out=Array.isArray(records)&&records.length?records:BUILTIN_AGENTS; res.json({ok:true,records:out}); } catch { res.json({ok:true,records:BUILTIN_AGENTS}); } });
app.get('/api/rates', (req,res) => res.json(ensureRateDb()));
// «Ставки агентов» (только админ): одно направление + вид + контейнер = одна строка, внутри — все предложения: кто, сколько, когда.
// Источники: КП агентов (база ставок), сводка из CRM (имена агентов в выгрузке есть не всегда — тогда так и пишем), ответы на запросы по сделкам.
// Ничего не придумываем: нет данных — пустой список.
app.get('/api/agent-rates', portal.admin, (req,res) => {
  const today = new Date().toISOString().slice(0,10), offers = [];
  const iso = v => { const s = String(v||''); let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[0]; m = s.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/); return m ? m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0') : ''; };
  const num = t => Number(String(t).replace(/[\s  ]/g,'').replace(',','.'));
  const UNIT = { container: '', m3: 'за м³', kg: 'за кг', shipment: 'за отправку' };
  for (const r of (ensureRateDb().records||[])) { const rate = Number(r.rate); if (!(rate > 0)) continue;
    const crm = r.sourceType === 'crm_export' || /^Сводка агентов/.test(String(r.company||''));
    const notes = String(r.notes||''), pre = notes.split(/:\s*лучшая/)[0], kind = r.kind ? String(r.kind) : crm ? (/,/.test(pre) && /\d|кг|фур|конт/i.test(pre.split(',').pop()) ? pre.replace(/,[^,]*$/, '') : pre).trim() : '';
    const base = { from: String(r.from||''), to: String(r.to||''), mode: String(r.mode||''), container: String(r.container||'') + (r.weightKg ? ' +' + r.weightKg + ' кг' : ''), unit: UNIT[r.basis] != null ? UNIT[r.basis] : String(r.basis||''), kind, currency: String(r.currency||'USD').toUpperCase(),
      transit: r.transitDays ? String(r.transitDays) : '', validUntil: iso(r.validUntil), at: iso(r.updatedAt||r.validFrom), source: String(r.source||'') };
    if (crm) {
      // «все предложения: 3 500, 3 700 ×2 USD» — каждая цена отдельным предложением; имя агента — если оно есть в выгрузке
      const named = Array.isArray(r.byAgent) ? r.byAgent.filter(x => x && Number(x.price) > 0) : [];
      if (named.length) for (const x of named) offers.push({ ...base, agent: String(x.agent||'агент не указан'), rate: Number(x.price), count: Number(x.offers)||1, src: 'crm' });
      else { const m = notes.match(/все предложения:\s*([^A-ZА-Я]*?)\s*[A-Z]{3}\b/); const list = m ? m[1].split(/,\s*(?=\d)/).map(t => { const k = t.match(/×\s*(\d+)/); return { price: num(t.replace(/×\s*\d+/, '')), n: k ? +k[1] : 1 }; }).filter(x => x.price > 0) : [];
        for (const x of (list.length ? list : [{ price: rate, n: Number(r.offers)||1 }])) offers.push({ ...base, agent: '', rate: x.price, count: x.n, src: 'crm' }); }
    } else offers.push({ ...base, agent: String(r.company||''), rate, count: 1, src: 'base', note: notes.slice(0,200) });
  }
  try { const d = portal.store.load(); const deals = new Map((d.deals||[]).map(x => [x.id, x]));
    for (const q of (d.rq||[])) { const deal = deals.get(q.dealId); for (const t of (q.rates||[])) { if (!(Number(t.amount) > 0)) continue;
      offers.push({ from: String((deal&&deal.from)||''), to: String(t.route_to||(deal&&deal.to)||''), mode: String((deal&&deal.mode)||''), container: String(t.container||''), unit: String(t.unit||''), kind: '', currency: String(t.currency||'USD').toUpperCase(),
        transit: String(t.transit||''), validUntil: iso(t.validUntil), at: iso(q.createdAt), source: 'Запрос ' + q.id + (deal ? ' · ' + String(deal.title||deal.id).slice(0,80) : ''), agent: String(t.agent||''), rate: Number(t.amount), count: 1, src: 'rq', status: String(t.status||'') }); } } } catch {}
  for (const x of offers) { x.state = x.validUntil ? (x.validUntil >= today ? 'valid' : 'expired') : 'unknown'; x.age = x.at ? Math.round((Date.parse(today) - Date.parse(x.at)) / 864e5) : null; }
  res.json({ ok: true, today, offers });
});
app.get('/api/rates/recommend', (req,res) => {
  const db=ensureRateDb(); const from=String(req.query.from||''), to=String(req.query.to||''), mode=String(req.query.mode||''); const distance=Number(req.query.distance);
  const matches=db.records.map(r=>({...r,_score:routeScore(r,from,to,mode,Number.isFinite(distance)?distance:null)})).filter(r=>rateRouteMatches(r,from,to,mode)&&r.rate!=null&&Number.isFinite(Number(r.rate))&&Number(r.rate)>0).sort((a,b)=>b._score-a._score||new Date(b.updatedAt||0)-new Date(a.updatedAt||0)).slice(0,8);
  const prices=matches.filter(r=>Number.isFinite(Number(r.rate))).map(r=>Number(r.rate));
  const isAdmin = portal.roleOf(req).role === 'admin';
  // Гостям и клиентам — только ориентир: без названий агентов, контактов и внутренних заметок.
  // Гостям и клиентам ставки агентов (себестоимость) не отдаём совсем — цену для них считает /api/estimate
  if (!isAdmin) return res.json({ ok: true, matches: [], range: null });
  const shown = matches;
  res.json({ok:true,matches:shown,range:prices.length?{min:Math.min(...prices),max:Math.max(...prices),currency:matches.find(r=>Number.isFinite(Number(r.rate)))?.currency||'RUB'}:null});
});
app.put('/api/rates', auth, (req,res) => {
  const data=req.body;
  if(!data || typeof data!=='object' || Array.isArray(data)) return res.status(400).json({ok:false,error:'Некорректные данные'});
  saveRates(data); res.json({ok:true});
});

app.post('/api/agents/import', auth, async (req,res) => {
  const key=process.env.OPENAI_API_KEY;
  if(!key && !AI_CHAIN.enabled()) return res.status(503).json({ok:false,error:'Не подключён ни один ИИ-ключ. Добавьте ключ любой нейросети в Render → Environment.'});
  const text=String(req.body?.text||'').trim();
  if(!text) return res.status(400).json({ok:false,error:'Пустой текст'});
  const system=`Ты извлекаешь данные экспедиторов из текста КП, писем, прайс-листов и контактных листов. Верни ТОЛЬКО валидный JSON-массив объектов без markdown. Поля каждого объекта: company, contact, phone, email, site, modes, transport, notes. modes допускаются только rail, road, air, sea, multimodal. transport — массив строк на языке исходного текста. Не придумывай данные. Если один и тот же человек/компания встречается несколько раз, объедини очевидные дубли. Если данных нет, оставь пустую строку/массив.`;
  try{
    let raw='';
    if(!raw) raw=await anyAI([{role:'system',content:system},{role:'user',content:text.slice(0,60000)}],{maxTokens:3000});
    raw=raw.replace(/^```json\s*/,'').replace(/\s*```$/,'').trim(); const parsed=parseJsonLoose(raw); const incoming=Array.isArray(parsed)?parsed:[];
    const file=path.join(DATA_DIR,'agents.json'); let existing=[]; try{existing=JSON.parse(fs.readFileSync(file,'utf8'))}catch{}
    const norm=x=>String(x||'').toLowerCase().replace(/[^a-zа-яё0-9]+/gi,''); const keyOf=x=>[norm(x.company),norm(x.contact),norm(x.email),norm(x.phone)].filter(Boolean).join('|');
    let added=0; for(const a of incoming){if(!a||!String(a.company||'').trim())continue;const rec={company:String(a.company||'').trim(),contact:String(a.contact||'').trim(),phone:String(a.phone||'').trim(),email:String(a.email||'').trim(),site:String(a.site||'').trim(),modes:Array.isArray(a.modes)?a.modes.filter(Boolean):[],transport:Array.isArray(a.transport)?a.transport.filter(Boolean):[],notes:String(a.notes||'').trim()};const k=keyOf(rec);const idx=existing.findIndex(x=>keyOf(x)===k);if(idx>=0){existing[idx]={...existing[idx],...Object.fromEntries(Object.entries(rec).filter(([_,v])=>v!==''&&!(Array.isArray(v)&&!v.length)))}}else{existing.push({id:existing.reduce((m,x)=>Math.max(m,Number(x.id)||0),0)+1,...rec});added++}}
    fs.writeFileSync(file,JSON.stringify(existing,null,2)); res.json({ok:true,added,records:existing.slice(-Math.max(added,1))});
  }catch(e){res.status(e.status||502).json({ok:false,error:e.message||'Не удалось разобрать контакты'})}
});

app.post('/api/rates/import-local', auth, (req,res) => {
  const records=Array.isArray(req.body?.records)?req.body.records:[];
  if(!records.length)return res.status(400).json({ok:false,error:'Нет ставок'});
  try{const result=mergeRateRecords(records,'browser-local');res.json({ok:true,added:result.added,records:result.db.records.slice(-result.added)})}catch(e){res.status(500).json({ok:false,error:e.message||'Не удалось сохранить ставки'})}
});

app.post('/api/rates/import', upload.single('file'), async (req,res) => {
  if(!req.file?.buffer && !String(req.body?.text||'').trim()) return res.status(400).json({ok:false,error:'Нужен файл или текст'});
  const key=process.env.OPENAI_API_KEY; let records=null, err=null;
  // каскад: сначала бесплатные (Gemini → Groq → DeepSeek …), OpenAI — только резерв
  try{ records=(await extractRatesWithAI({key:null,text:req.body?.text,file:req.file,note:req.body?.note})).filter(Boolean); }catch(e){ err=e; }
  if((!records||!records.length)&&key){ try{
    const fileId=req.file?.buffer?await openAIFileUpload(req.file.buffer,req.file.originalname,req.file.mimetype,key):null;
    records=(await extractRatesWithAI({key,text:req.body?.text,fileId,filename:req.file?.originalname,note:req.body?.note})).filter(Boolean); err=null;
  }catch(e){ err=e; } }
  if(!records||!records.length) return res.status(err?(err.status||502):422).json({ok:false,error:err?(err.message||'Не удалось обработать ставку'):'В документе не найдено ставок'});
  try{ const result=mergeRateRecords(records,req.file?.originalname||'manual'); res.json({ok:true,added:result.added,records:result.db.records.slice(-result.added)}); }
  catch(e){ res.status(500).json({ok:false,error:e.message||'Не удалось сохранить ставки'}); }
});
app.post('/api/rates/import-text', async (req,res) => {
  const key=process.env.OPENAI_API_KEY||null;
  if(!key && !AI_CHAIN.enabled()) return res.status(503).json({ok:false,error:'Не подключён ни один ИИ-ключ'});
  const text=String(req.body?.text||'').trim(); if(!text) return res.status(400).json({ok:false,error:'Пустой текст'});
  try { let records; try{ records=(await extractRatesWithAI({key:null,text,note:req.body?.note})).filter(Boolean); }catch(e){ if(!key) throw e; } if((!records||!records.length)&&key) records=await extractRatesWithAI({key,text,note:req.body?.note}); const result=mergeRateRecords(records,'chat-text'); res.json({ok:true,added:result.added,records:result.db.records.slice(-result.added)}); }
  catch(e){res.status(502).json({ok:false,error:e.message||'Не удалось обработать текст'});}
});

app.post('/api/transcribe', upload.single('file'), async (req,res) => {
  const key=process.env.OPENAI_API_KEY;
  if(!key) return res.status(503).json({ok:false,error:'AI key not configured'});
  if(!req.file?.buffer) return res.status(400).json({ok:false,error:'Audio file is required'});
  try{
    const form=new FormData();
    form.append('file',new Blob([req.file.buffer],{type:req.file.mimetype||'audio/webm'}),req.file.originalname||'voice.webm');
    form.append('model',process.env.OPENAI_TRANSCRIBE_MODEL||'gpt-4o-mini-transcribe');
    if(req.body?.language) form.append('language',String(req.body.language));
    const r=await fetch('https://api.openai.com/v1/audio/transcriptions',{method:'POST',headers:{'Authorization':`Bearer ${key}`},body:form});
    const d=await r.json(); if(!r.ok)return res.status(r.status).json({ok:false,error:d?.error?.message||'Transcription failed'});
    res.json({ok:true,text:d.text||''});
  }catch{res.status(502).json({ok:false,error:'Transcription unavailable'});}
});

app.post('/api/tts', async (req,res) => {
  const key=process.env.OPENAI_API_KEY;
  if(!key) return res.status(503).json({ok:false,error:'AI key not configured'});
  const input=String(req.body?.input||'').trim();
  if(!input) return res.status(400).json({ok:false,error:'Empty input'});
  try{
    const r=await fetch('https://api.openai.com/v1/audio/speech',{method:'POST',headers:{'Content-Type':'application/json','Authorization':`Bearer ${key}`},body:JSON.stringify({model:'gpt-4o-mini-tts',voice:process.env.OPENAI_TTS_VOICE||'marin',input,response_format:'mp3',instructions:'Natural, calm, warm professional voice. Speak clearly and not too quickly.'})});
    if(!r.ok){const d=await r.text();return res.status(r.status).json({ok:false,error:d||'TTS request failed'});}
    const buf=Buffer.from(await r.arrayBuffer());
    res.set('Content-Type','audio/mpeg');res.set('Cache-Control','no-store');res.send(buf);
  }catch{res.status(502).json({ok:false,error:'TTS unavailable'});}
});

function relevantRateRecords(db, context){
 const from=String(context.from||''),to=String(context.to||''),mode=String(context.transport||'').toLowerCase(),distance=Number(context.distanceKm);
 return db.records.map(r=>({...r,_score:routeScore(r,from,to,mode,Number.isFinite(distance)?distance:null)})).sort((a,b)=>b._score-a._score||new Date(b.updatedAt||0)-new Date(a.updatedAt||0)).slice(0,40);
}


// Страница кода в справочнике Альта-Софт (разбор — tnved-check.js, общий с разделом «ТН ВЭД» и ботом).
async function fetchAltaTnved(code){
  const info=await TNVED_CHECK.fetchTnved(code);
  const [vatHead,vatExtra]=TNVED_CHECK.vatLines(info.vat);
  return {
    source:'Alta-Soft',url:info.url,code,
    title:info.levels.map(l=>l.text).join(' → ')||`ТН ВЭД ЕАЭС ${code}`,
    duty:info.duty.text+(info.duty.note?` (${info.duty.note})`:''),
    vat:[vatHead,...vatExtra].join('; '),
    excise:info.excise||'Не указан в справочнике'
  };
}

app.post('/api/customs/check', async (req,res) => {
  const code=String(req.body?.code||'').replace(/\D/g,'').slice(0,10);
  if(code.length!==10) return res.status(400).json({ok:false,error:'Введите полный 10-значный код ТН ВЭД ЕАЭС'});
  const key=AI_CHAIN.enabled(); // бесплатные модели (Gemini → Groq → DeepSeek), OpenAI — только в резерве
  // Сначала — собственный справочник ТН ВЭД (без внешних сервисов). Если код в нём есть, сторонние страницы не запрашиваем.
  let local=null; try{ local=portal.tnved.get(code); }catch{}
  const localFacts=local?`Собственный справочник компании${local.exact?'':' (ближайшая позиция '+local.code+')'}: наименование=${local.name||'—'}; пошлина=${local.duty||'—'}; НДС=${local.vat||'—'}; акциз=${local.excise||'—'}; разрешительные документы=${local.cert||'—'}; техрегламенты=${local.reglament||'—'}; маркировка «Честный знак»=${local.marking||'—'}; единица=${local.unit||'—'}${local.radio?'; товар из Приложения №1 к ПП №1637 — сбор 73 860 ₽':''}.`:'';
  const localCard=local?{code:local.code,exact:local.exact,name:local.name||'',duty:local.duty||'',vat:local.vat||'',excise:local.excise||'',cert:local.cert||'',reglament:local.reglament||'',marking:local.marking||'',unit:local.unit||'',note:local.note||'',radio:!!local.radio}:null;
  if(!key&&local){
    return res.json({ok:true,code,title:local.name||`ТН ВЭД ЕАЭС ${code}`,local:localCard,analysis:`КОД: ${code}\nОПИСАНИЕ: ${local.name||'—'}${local.exact?'':' (ближайшая позиция '+local.code+')'}\nИМПОРТНАЯ ПОШЛИНА: ${local.duty||'нет в справочнике'}\nНДС: ${local.vat||'общая ставка 22%'}\nАКЦИЗ: ${local.excise||'—'}\nТАМОЖЕННЫЙ СБОР: ${local.radio?'73 860 ₽ (товар из Приложения №1 к ПП №1637)':'по шкале от таможенной стоимости декларации — посчитает «Калькулятор ВЭД»'}\nЧЕСТНЫЙ ЗНАК: ${local.marking||'нет данных в справочнике'}\nРАЗРЕШИТЕЛЬНЫЕ ДОКУМЕНТЫ: ${local.cert||'нет данных в справочнике'}${local.reglament?' ('+local.reglament+')':''}\nЕДИНИЦА ИЗМЕРЕНИЯ: ${local.unit||'—'}\nДОПОЛНИТЕЛЬНАЯ ИНФОРМАЦИЯ: ${local.note||'—'}\nИСТОЧНИКИ: собственный справочник ТН ВЭД\nПРИМЕЧАНИЕ: окончательная классификация и применяемые меры зависят от точных характеристик товара и документов.`});
  }
  let alta=null;
  if(!(local&&local.exact)){ try{ alta=await fetchAltaTnved(code); }catch{} }
  const baseFacts=(localFacts?localFacts+' ':'')+(alta?`Публичная справочная страница Альта-Софт для кода ${code}: название=${alta.title}; импортная пошлина=${alta.duty}; НДС=${alta.vat}; акциз=${alta.excise}; источник=${alta.url}.`:'Публичную страницу Альта-Софт получить не удалось.');
  if(!key){
    if(!alta) return res.status(503).json({ok:false,error:'Нейросеть не подключена на сервере и справочная страница ТН ВЭД недоступна'});
    return res.json({ok:true,code,title:alta.title,analysis:`КОД: ${code}\nОПИСАНИЕ: ${alta.title}\nИМПОРТНАЯ ПОШЛИНА: ${alta.duty}\nНДС: ${alta.vat}\nАКЦИЗ: ${alta.excise}\nТАМОЖЕННЫЙ СБОР: требуется рассчитать по таможенной стоимости; ставка зависит от вида декларации и действующих правил\nЧЕСТНЫЙ ЗНАК: зависит от конкретного товара и его характеристик — требуется отдельная проверка\nРАЗРЕШИТЕЛЬНЫЕ ДОКУМЕНТЫ: зависят от товара\nЗАПРЕТЫ И ОГРАНИЧЕНИЯ: требуется отдельная проверка\nЕДИНИЦА ИЗМЕРЕНИЯ: требуется уточнение по полной тарифной позиции\nДОПОЛНИТЕЛЬНАЯ ИНФОРМАЦИЯ: ${baseFacts}\nИСТОЧНИКИ: ${alta.url}\nПРИМЕЧАНИЕ: окончательная классификация и применяемые меры зависят от точных характеристик товара и документов.`,apiCloudConfigured:Boolean(process.env.API_CLOUD_FTS_TOKEN)});
  }
  const prompt=`Ты — специалист по ВЭД и таможенному оформлению РФ/ЕАЭС. Проверь РОВНО код ТН ВЭД ${code}. Не заменяй его похожим кодом. Пользователь специально просит проверить код через официальный сайт ФТС России customs.gov.ru.

ПОРЯДОК ПРОВЕРКИ:
1) Опирайся на найденные страницы customs.gov.ru, ЕЭК и Альта-Софт (список ниже) — ищи сведения именно по коду ${code}. Это главный источник для ответа. Ищи ставки/меры таможенно-тарифного и нетарифного регулирования, платежи, ограничения и связанные материалы ФТС.
2) Затем проверь ЕЭК и официальные нормативные акты ЕАЭС/РФ, если на customs.gov.ru недостаточно данных или требуется подтвердить актуальность ставки.
3) Альта-Софт используй только как дополнительный справочный источник, а не вместо ФТС.
4) Не выдумывай данные. Если официальный сайт не содержит конкретной ставки или она зависит от условий, так и напиши.
5) Таможенный сбор нельзя назвать одной фиксированной суммой без таможенной стоимости и применимого вида декларации — укажи правило и что нужно для расчёта.
6) Отдельно проверь Честный ЗНАК, разрешительные документы, запреты/ограничения и единицу измерения.

${baseFacts}

Ответ строго:
КОД: ${code}
ОПИСАНИЕ: ...
ИМПОРТНАЯ ПОШЛИНА: ...
НДС: ...
АКЦИЗ: ...
ТАМОЖЕННЫЙ СБОР: ...
ЧЕСТНЫЙ ЗНАК: ТРЕБУЕТСЯ / НЕ ТРЕБУЕТСЯ / ЗАВИСИТ ОТ ХАРАКТЕРИСТИК — почему
РАЗРЕШИТЕЛЬНЫЕ ДОКУМЕНТЫ: ...
ЗАПРЕТЫ И ОГРАНИЧЕНИЯ: ...
ЕДИНИЦА ИЗМЕРЕНИЯ: ...
ДОПОЛНИТЕЛЬНАЯ ИНФОРМАЦИЯ: ...
ИСТОЧНИКИ: ...
ПРИМЕЧАНИЕ: окончательная классификация и применяемые меры зависят от точных характеристик товара и документов.`;
  try{
    // поиск по ФТС, ЕЭК и Альта-Софт — Tavily (бесплатно), без встроенного поиска OpenAI
    const TV=require('./tavily'); const found=await TV.search(`ТН ВЭД ${code} пошлина НДС маркировка разрешительные документы`,{domains:TV.VED_DOMAINS,max:6});
    const input=[{role:'user',content:prompt+(found.length?'\n\nНАЙДЕННЫЕ СТРАНИЦЫ (используй как источники, ссылки укажи в ИСТОЧНИКИ):\n'+TV.asContext(found):'\n\nПоиск по официальным сайтам ничего не дал — опирайся на справочники выше и прямо напиши, чего не хватает.')}];
    let text=''; try{ text=String(await AI_CHAIN.run(input,{maxTokens:3000,timeoutMs:60000})).trim(); }catch(e){ text=''; }
    if(!text){
      if(alta) return res.json({ok:true,code,title:alta.title,analysis:`КОД: ${code}\nОПИСАНИЕ: ${alta.title}\nИМПОРТНАЯ ПОШЛИНА: ${alta.duty}\nНДС: ${alta.vat}\nАКЦИЗ: ${alta.excise}\nТАМОЖЕННЫЙ СБОР: требуется рассчитать по таможенной стоимости и виду декларации\nЧЕСТНЫЙ ЗНАК: требуется отдельная проверка по характеристикам товара\nРАЗРЕШИТЕЛЬНЫЕ ДОКУМЕНТЫ: требуется отдельная проверка\nЗАПРЕТЫ И ОГРАНИЧЕНИЯ: требуется отдельная проверка\nЕДИНИЦА ИЗМЕРЕНИЯ: уточнить по тарифной позиции\nДОПОЛНИТЕЛЬНАЯ ИНФОРМАЦИЯ: ${baseFacts}\nИСТОЧНИКИ: ${alta.url}\nПРИМЕЧАНИЕ: ответ сформирован из доступной справочной страницы; для юридически значимых решений проверьте первоисточник.`,apiCloudConfigured:Boolean(process.env.API_CLOUD_FTS_TOKEN)});
      return res.status(502).json({ok:false,error:'Не удалось проверить код ТН ВЭД — нейросети не ответили'});
    }
    res.json({ok:true,code,title:local&&local.name?local.name:`ТН ВЭД ЕАЭС ${code}`,local:localCard,analysis:text,apiCloudConfigured:Boolean(process.env.API_CLOUD_FTS_TOKEN)});
  }catch(e){
    if(alta) return res.json({ok:true,code,title:alta.title,analysis:`КОД: ${code}\nОПИСАНИЕ: ${alta.title}\nИМПОРТНАЯ ПОШЛИНА: ${alta.duty}\nНДС: ${alta.vat}\nАКЦИЗ: ${alta.excise}\nТАМОЖЕННЫЙ СБОР: требуется рассчитать по таможенной стоимости и виду декларации\nЧЕСТНЫЙ ЗНАК: требуется отдельная проверка по характеристикам товара\nРАЗРЕШИТЕЛЬНЫЕ ДОКУМЕНТЫ: требуется отдельная проверка\nЗАПРЕТЫ И ОГРАНИЧЕНИЯ: требуется отдельная проверка\nЕДИНИЦА ИЗМЕРЕНИЯ: уточнить по тарифной позиции\nДОПОЛНИТЕЛЬНАЯ ИНФОРМАЦИЯ: ${baseFacts}\nИСТОЧНИКИ: ${alta.url}\nПРИМЕЧАНИЕ: ${e.message}`,apiCloudConfigured:Boolean(process.env.API_CLOUD_FTS_TOKEN)});
    res.status(502).json({ok:false,error:e.message||'Ошибка проверки ТН ВЭД'});
  }
});

let SITE_K=null;
// Ассистент: текст + до 6 файлов (инвойс, упаковочный лист). Файлы → docparse.js, затем estimate.js по всем видам транспорта;
// готовый JSON-расчёт идёт в системный промпт — цифры ассистент берёт только оттуда.
const aiFiles=(req,res,next)=>/multipart\/form-data/i.test(req.headers['content-type']||'')?upload.array('files',6)(req,res,next):next();
const jsonish=v=>{ if(v&&typeof v==='object') return v; try{ return JSON.parse(String(v||'')); }catch{ return null; } };
// краткая сводка администратору в Telegram (TELEGRAM_CHAT_ID через TELEGRAM_BOT_TOKEN); тихо, если не настроено
const notifyTg=t=>{ try{ const c=process.env.TELEGRAM_CHAT_ID; if(c&&portal.tg&&portal.tg.ready&&portal.tg.ready()) portal.tg.send(c,String(t).slice(0,3900)).catch(()=>{}); }catch{} };
const SENIOR_LOGIST=`Ты — старший логист-практик компании iomastavka (ВЭД, Китай/Азия → Россия). Говоришь живо и уверенно, как опытный коллега: без канцелярита, без фраз «как AI-ассистент», без воды.
Пиши короткими абзацами по 2–3 предложения и чёткими списками. Никогда не считай в уме: все цифры (вес, объём, оплачиваемый вес, сроки, ставки) бери строго из JSON-отчёта ниже; если цифры нет — так и скажи.
Если пришли документы, отвечай по структуре:
1) коротко, что увидел: товар, вес, объём, город в Китае, Инкотермс;
2) сравнение вариантов доставки (авиа / авто / ЖД / море, при большом грузе — контейнер 40' и фура): оплачиваемый вес, срок, итоговая ставка;
3) экспертный комментарий: если в отчёте exwApplied — объясни, что в ставку уже включены локальные расходы по Китаю (сумма — exwFee в отчёте, обычно около 600 $) (вывоз с фабрики, экспортная декларация); если isDangerous — нужны MSDS, для авиа DGR, для авто ADR, берут не все перевозчики;
4) в конце 1–2 конкретных вопроса по делу (что важнее — срок или бюджет; город доставки в РФ, если не указан).
Ставки — ориентиры по тарифам и ставкам агентов, их подтверждает менеджер. Не раскрывай себестоимость, маржу и имена агентов.`;
app.post('/api/ai', aiFiles, async (req,res) => {
  const key=process.env.OPENAI_API_KEY;
  if(!key&&!AI_CHAIN.enabled()) return res.status(503).json({ok:false,error:'Нейросеть не подключена на сервере'});
  const files=(req.files||[]).slice(0,6).map(f=>({name:Buffer.from(f.originalname||'file','latin1').toString('utf8'),mime:f.mimetype,buf:f.buffer}));
  let message=String(req.body?.message||'').trim();
  const history=(Array.isArray(req.body?.history)?req.body.history:(jsonish(req.body?.history)||[])).slice(-10);
  const context=jsonish(req.body?.context)||{};
  if(!message&&!files.length) return res.status(400).json({ok:false,error:'Empty message'});
  let docReport='';
  if(files.length){
    try{
      const DP=require('./docparse'); const r=await DP.analyze(files,{enabled:()=>AI_CHAIN.enabled()||!!key,run:(input,o)=>AI_CHAIN.run(input,{...(o||{}),maxTokens:4000,timeoutMs:90000})});
      const d=r.ok?r.data:null, t=(d&&d.totals)||{};
      let est=null; if(d){ let usd=0; try{ usd=Number((await cbrRatesToday()).rates.USD)||0; }catch{}
        est=portal.runEstimate({from:d.loadingCityRu||d.loading||'',to:d.destinationCityRu||context.to||'Москва',weight:t.grossKg,volume:t.volumeM3,places:t.places,dangerous:!!d.isDangerous,incoterms:d.incoterms==='UNKNOWN'?'':d.incoterms},usd); }
      const pub=d?{supplierCity:d.loadingCityRu||d.loading||'',destination:d.destinationCityRu||'',incoterms:d.incoterms,currency:d.currency,items:(d.items||[]).slice(0,25).map(it=>({name:it.name,qty:it.qty,unit:it.unit,total:it.total,grossKg:it.grossKg,cartons:it.cartons,dims:it.dims})),totals:t,volumeCalculated:!!d.volumeCalculated,isDangerous:!!d.isDangerous,dangerHits:d.dangerHits||[]}:{error:r.reason||'не удалось прочитать документы'};
      const estPub=est&&est.ok?{incoterms:est.incoterms,exwApplied:est.exwApplied,exwFee:est.exwFee,assumedVolume:est.assumedVolume,options:est.options.map(o=>({kind:o.kind,mode:o.mode,priceUsd:o.price,days:o.days,chargeableKg:o.chargeableKg||null,chargedM3:o.chargedM3||null,note:o.note||''}))}:(est?{error:est.error}:null);
      docReport='\n\n=== JSON-ОТЧЁТ ПО ДОКУМЕНТАМ (docparse.js) ===\n'+JSON.stringify(pub)+'\n\n=== JSON-РАСЧЁТ (estimate.js, USD) ===\n'+JSON.stringify(estPub);
      if(!message) message='Посмотри документы и посчитай доставку.';
    }catch(e){ docReport='\n\nДокументы прочитать не удалось: '+String(e.message||e).slice(0,160); if(!message) message='Посмотри документы.'; }
  }
  const db=ensureRateDb();
  const relevantRates=relevantRateRecords(db,context);
  const modeFactor={Авиа:167,Air:167,авиа:167,Авто:400,Road:400,авто:400,ЖД:500,Rail:500,жд:500,Море:1000,Sea:1000,море:1000,'Море + ЖД':1000,'Sea + Rail':1000,multimodal:1000};
  const factor=modeFactor[String(context.transport||'')]||167;
  const volume=Number(context.lengthMm||0)*Number(context.widthMm||0)*Number(context.heightMm||0)/1e9*Number(context.pieces||1);
  const chargeableKg=Math.max(Number(context.weightKg||0),volume*factor);
  const system=SENIOR_LOGIST+docReport+'\n\n'+`Справка: ты работаешь на сайте iomastavka — специализированный помощник по международной логистике, ВЭД, Китай/Азия → Россия, ставкам, маршрутам, Incoterms, таможне, документам и анализу КП. Отвечай на языке интерфейса пользователя, если он не попросил другой язык. Для tr используй естественный турецкий язык. Не превращай короткие запросы вроде «курс» в случайный ответ: уточни, какой курс нужен. Для свежих фактов используй web search. Не выдумывай ставки и таможенные данные. Исторические ставки из базы ниже помечай как исторические/ориентировочные, если срок не подтверждён. Текущий расчётный вес: ${chargeableKg.toFixed(1)} кг. Фактор: ${factor} кг/м³. База ставок: ${JSON.stringify(relevantRates)}. Контекст калькулятора: ${JSON.stringify(context)}.`;
  let kbExtra=''; try{ if(portal.crm2.siteBotEnabled()) kbExtra=portal.crm2.botContext(message); }catch{}
  // те же «мозги», что у бота в Telegram: логика сайта и всё, чему научил администратор
  const who=portal.roleOf(req), isAdm=who.role==='admin', AS=require('./assistant');
  if(!SITE_K) SITE_K=require('./knowledge').make(portal.store);
  const admName=(portal.store.load().settings||{}).adminName||'Рома';
  if(AS.isSmallTalk(message)&&AS.smallReply(message,isAdm?admName:'',!isAdm)) return res.json({ok:true,text:AS.smallReply(message,isAdm?admName:'',!isAdm)});
  if(AS.isSmallTalk(message)){ let a=''; try{ a=String(await AI_CHAIN.run([{role:'system',content:AS.SMALL_SYS(isAdm?admName:'')},{role:'user',content:message}],{maxTokens:120,timeoutMs:8000,fast:true})).trim(); }catch{} return res.json({ok:true,text:a&&a.length<400?a:AS.smallFallback(message,isAdm?admName:'')}); }
  try{ kbExtra='\n\n'+AS.persona(isAdm?'admin':who.role,isAdm?admName:'')+SITE_K.context(history.slice(-4).map(x=>String(x.content||'')).join('\n')+'\n'+message,{admin:isAdm,brainChars:isAdm?16000:0,notesChars:8000})+kbExtra; }catch{}
  const t0=Date.now();
  const input=[{role:'system',content:system+kbExtra},...history.map(x=>({role:x.role==='assistant'?'assistant':'user',content:String(x.content||'')})),{role:'user',content:message}];
  // свежие правила, пошлины, запреты — сначала поиск Tavily по ФТС/ЕЭК/Альте, найденное идёт в промпт
  if(/пошлин|ндс|акциз|маркировк|честн\S* знак|запрет|санкц|правил|закон|постановлен|ФТС|ЕЭК|сертификат|декларац\S* соответств|ТН ВЭД|\b\d{10}\b/i.test(message)){
    try{ const TV=require('./tavily'); const found=await TV.search(message.slice(0,300),{max:5}); if(found.length) input[0].content+='\n\n=== НАЙДЕНО НА customs.gov.ru / eec.eaeunion.org / alta.ru (ссылайся на источник) ===\n'+TV.asContext(found); }catch{}
  }
  // каскад: Gemini → Groq → DeepSeek → прочие бесплатные; OpenAI — финальный резерв
  try{ const text=String(await AI_CHAIN.run(input,{maxTokens:1800,timeoutMs:75000,fast:false})).replace(/\*\*/g,'').trim(); if(!text) throw new Error('Нейросеть не ответила');
    try{ portal.crm2.botLog({channel:'site',username:who.name||'Гость',visitor:String(req.get('x-ioma-visitor')||'').slice(0,40),q:message,a:text,ms:Date.now()-t0}); }catch{}
    if(files.length) notifyTg('Расчёт по инвойсу в чате ('+(who.name||'гость')+'):\n'+files.map(f=>'📎 '+f.name).join('\n')+'\n\n'+text.slice(0,1500));
    return res.json({ok:true,text}); }
  catch(e){ return res.status(502).json({ok:false,error:e.message||'AI unavailable'}); }
});

app.use('/api', (req,res) => res.status(404).json({ error: 'not found' }));
app.use((req,res) => res.status(404).type('html').send('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>404 — iomastavka</title><body style="font-family:system-ui;background:#F7F5EF;color:#1B2B26;display:grid;place-items:center;height:100vh;margin:0;text-align:center"><div><h1 style="font-size:64px;margin:0;color:#2E7D5B">404</h1><p>Такой страницы нет.</p><a href="/" style="background:#E8A33D;color:#1B2B26;padding:12px 22px;border-radius:14px;text-decoration:none;font-weight:700">На главную</a></div>'));
(async () => {
  // Сначала поднимаем данные из Supabase (если подключён), потом принимаем запросы.
  try {
    if (cloud) {
      await cloud.ensureBucket();
      await cloud.syncFiles(DATA_DIR, ['rates.json', 'agents.json']);
      // справочник агентов живёт в базе (Supabase), а не в репозитории: если в базе его ещё нет — переносим один раз
      try { const af = path.join(DATA_DIR, 'agents.json'); if (!fs.existsSync(af)) { let seed = []; try { seed = JSON.parse(fs.readFileSync(path.join(ROOT, 'agents.json'), 'utf8')); } catch {} if (!Array.isArray(seed) || !seed.length) seed = BUILTIN_AGENTS; if (seed.length) { fs.writeFileSync(af, JSON.stringify(seed, null, 2)); await cloud.put('state/agents.json', fs.readFileSync(af), 'application/json'); console.log('Агенты: справочник перенесён в базу —', seed.length); } } } catch (e) { console.error('Агенты: перенос в базу', e.message); }
      console.log('Хранилище: Supabase (' + cloud.bucket + ')');
      // Бесплатный Supabase ставит проект на паузу после недели тишины — раз в 12 часов обращаемся к нему.
      setInterval(() => { cloud.get('state/portal.json').catch(() => {}); }, 12 * 60 * 60 * 1000).unref();
    } else console.warn('Хранилище: локальные файлы. На бесплатном Render они стираются при перезапуске — подключите Supabase.');
    applyRateSeeds();
    await portal.store.init();
    await portal.tnved.init();
    portal.setEnvAdminCheck(verifyPassword);
    // Telegram-бот: принимаем сообщения клиентов (привязка /start) через webhook.
    // секрет можно не задавать — он выводится из токена; вебхук будит сайт, даже если Render его усыпил
    if (process.env.TELEGRAM_BOT_TOKEN) {
      const site = String(process.env.SITE_URL || 'https://iomastavki.onrender.com').replace(/\/+$/, '');
      portal.tg.setWebhook(site + '/api/telegram/webhook', require('./portal').tgSecret())
        .then(r => console.log('Telegram webhook:', r && r.ok ? 'ok' : (r && r.description)))
        .catch(e => console.error('Telegram webhook:', e.message));
      // команда «Меню» в Telegram — все функции кнопками
      portal.tg.api('setMyCommands', { commands: [{ command: 'menu', description: 'Меню — все функции кнопками' }, { command: 'start', description: 'Начать' }] }).catch(() => {});
    }
  } catch (e) { console.error('Ошибка подключения хранилища:', e.message); if (cloud) cloudError = String(e.message || e).replace(/eyJ[\w.-]+/g, '***'); }
  app.use(RES.errorHandler()); // последним: любая ошибка маршрута — вменяемый ответ, процесс живёт
  app.listen(PORT, () => { console.log(`iomastavka listening on ${PORT}`); setTimeout(() => { AI_CHAIN.probe().then(r => { const t = r.map(x => (x.ok ? '✅ ' : '❌ ') + x.label + ' — ' + x.info).join('\n'); console.log('Проверка ключей ИИ:\n' + t); }).catch(e => console.error('Проверка ключей ИИ:', e.message)); }, 5000); try { WATCH.start(); } catch (e) { console.error('watchdog:', e.message); } try { const st = portal.store.load().settings || {}; console.log('Безопасность: пароль администратора — ' + (st.adminHash ? 'свой (изменён на сайте)' : process.env.ADMIN_PASSWORD_HASH ? 'свой (Render, хэш)' : 'ПО УМОЛЧАНИЮ ИЗ КОДА — смените') + (process.env.ADMIN_PASSWORD ? '; запасной ADMIN_PASSWORD задан' : '') + '; кодовое слово — ' + (st.adminCodeHash ? 'включено' : 'не задано')); } catch {} RES.startKeepAlive({ site: 'https://iomastavki.onrender.com' }); });
})();
// Перед остановкой сохраняем несохранённое.
process.on('SIGTERM', async () => { try { await portal.store.flush(); } catch {} try { await portal.journal.flush(); } catch {} try { await portal.tnved.flush(); } catch {} process.exit(0); });
