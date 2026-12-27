'use strict';
// IOMASTAVKA — роли (гость / клиент / администратор), заявки, клиенты, грузы и документы.
// Данные хранятся в DATA_DIR/portal.json. На Render подключите постоянный диск (Disk)
// и укажите DATA_DIR=/var/data, иначе файл пропадёт при перезапуске сервиса.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const STATUSES = ['new', 'pickup', 'transit', 'border', 'customs', 'delivery', 'done'];
// Этапы перевозки для трекинга (полоса «Где мой груз»). Набор зависит от транспорта;
// таможня — либо на границе / в порту прибытия (тогда отдельного этапа нет), либо в России.
const TRACK = {
  land: ['wh', 'cn', 'border', 'ru', 'customs', 'delivery'],
  sea: ['wh', 'port_cn', 'sea', 'port_ru', 'ru', 'customs', 'delivery'],
  air: ['wh', 'airport_cn', 'flight', 'airport_ru', 'customs', 'delivery'],
};
const STAGE_RU = { wh: 'На складе в Китае', cn: 'В пути по Китаю', port_cn: 'В порту отправки', sea: 'В море', airport_cn: 'В аэропорту вылета', flight: 'В полёте',
  border: 'На границе', port_ru: 'В порту прибытия', airport_ru: 'В аэропорту прибытия', ru: 'В пути по России', customs: 'На таможне', delivery: 'Доставка до вас', done: 'Доставлен' };
const STAGE_STATUS = { wh: 'pickup', cn: 'transit', port_cn: 'transit', sea: 'transit', airport_cn: 'transit', flight: 'transit', border: 'border', port_ru: 'border', airport_ru: 'border', ru: 'delivery', customs: 'customs', delivery: 'delivery', done: 'done' };
const STATUS_STAGE = { pickup: 'wh', transit: 'cn', border: 'border', customs: 'customs', delivery: 'ru', done: 'done' };
function trackKind(mode) { return mode === 'sea' || mode === 'multimodal' ? 'sea' : mode === 'air' ? 'air' : 'land'; }
function trackStages(s) { const list = TRACK[trackKind(s.mode)]; return s.customsAt === 'border' ? list.filter(k => k !== 'customs') : list.slice(); }
const LEAD_STATUSES = ['new', 'work', 'done', 'spam'];
const MODES = ['auto', 'road', 'rail', 'sea', 'air', 'multimodal', ''];

function str(v, max = 200) { return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max); }
function num(v) { if (v == null || String(v).trim() === '') return null; const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) && n >= 0 && n < 1e9 ? n : null; }
function newId(n = 6) { return crypto.randomBytes(n).toString('hex'); }

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(String(pw), salt, 32, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$16384$8$1$${salt.toString('hex')}$${h.toString('hex')}`;
}
function verifyHash(pw, stored) {
  const p = String(stored || '').split('$');
  if (p.length !== 6 || p[0] !== 'scrypt') return false;
  try {
    const h = crypto.scryptSync(String(pw), Buffer.from(p[4], 'hex'), 32, { N: Number(p[1]), r: Number(p[2]), p: Number(p[3]), maxmem: 64 * 1024 * 1024 });
    return crypto.timingSafeEqual(h, Buffer.from(p[5], 'hex'));
  } catch { return false; }
}
function tempPassword() {
  const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = ''; const b = crypto.randomBytes(12);
  for (let i = 0; i < 12; i++) s += abc[b[i] % abc.length];
  return s;
}

function createStore(dataDir, cloud) {
  const file = path.join(dataDir, 'portal.json');
  const docsDir = path.join(dataDir, 'docs');
  const empty = () => ({ users: [], shipments: [], leads: [], quotes: [], settings: {} });
  let cache = null, timer = null, dirty = false;
  function readLocal() { try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); return { ...empty(), ...d }; } catch { return empty(); } }
  function writeLocal(db) {
    try { fs.mkdirSync(dataDir, { recursive: true }); const tmp = file + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(db, null, 1)); fs.renameSync(tmp, file); }
    catch (e) { if (!cloud) throw e; }
  }
  // One writer per object. A slow earlier upload must never overwrite a later revision.
  let writer = Promise.resolve(), fault = false, initialized = !cloud;
  function schedule(delay) {
    clearTimeout(timer);
    timer = setTimeout(() => { timer=null; flush().catch(() => {}); },delay);
    timer.unref?.();
  }
  function flush() {
    if (!cloud) return Promise.resolve();
    const task = writer.then(async () => {
      if (!dirty || !initialized) return;
      dirty=false;
      try {
        await cloud.put('state/portal.json', Buffer.from(JSON.stringify(cache)), 'application/json');
        fault=false;
      } catch {
        if(!fault)console.error('Portal storage unavailable. Writes suspended until recovery.');
        fault=dirty=true;
        schedule(5000);
        throw Object.assign(Error('Сохранение пока не подтверждено. Проверьте данные перед повтором.'),{status:503,expose:true});
      }
    });
    writer=task.catch(()=>{});
    return task;
  }
  async function commit(db) {
    if(!initialized)throw Object.assign(Error('Хранилище ещё недоступно'),{status:503});
    save(db);
    await flush();
  }
  async function init() {
    if (cloud) { const buf = await cloud.get('state/portal.json'); if (buf) { cache = { ...empty(), ...JSON.parse(buf.toString('utf8')) }; writeLocal(cache); initialized=true; return; } }
    if(cloud && process.env.RENDER && process.env.NODE_ENV!=='test')
      throw Error('Нет подтверждённого снимка портала');
    cache = readLocal(); initialized=true; if (cloud && (cache.users.length || cache.shipments.length || cache.leads.length)) { dirty = true; await flush(); }
  }
  function load() { if (!cache) cache = readLocal(); return cache; }
  function save(db) { cache = db; writeLocal(db); if (cloud && initialized) { dirty = true; if (!fault && !timer) schedule(300); } }
  async function putDoc(shipId, id, buf, mime) {
    if (cloud) return cloud.put(`docs/${shipId}/${id}`, buf, mime || 'application/octet-stream');
    const dir = path.join(docsDir, shipId); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, id), buf);
  }
  async function getDoc(shipId, id) {
    if (cloud) return cloud.get(`docs/${shipId}/${id}`);
    try { return fs.readFileSync(path.join(docsDir, shipId, id)); } catch { return null; }
  }
  async function delDoc(shipId, id) {
    if (cloud) return cloud.del(`docs/${shipId}/${id}`);
    try { fs.unlinkSync(path.join(docsDir, shipId, id)); } catch {}
  }
  return { init, load, save, flush, commit, ready:()=>initialized&&!fault, putDoc, getDoc, delDoc, file, kind: cloud ? 'supabase' : 'local' };
}

// Что видит клиент о своём грузе (без внутренних заметок).
const reports = require('./shipment-report');
const profiles = require('./account-profile');
function publicShipment(s) {
  return {
    id: s.id, number: s.number, status: s.status, from: s.from, to: s.to, mode: s.mode,
    stageName: STAGE_RU[s.stage || STATUS_STAGE[s.status]] || 'Груз оформлен', stage: s.stage || (s.status && STATUS_STAGE[s.status]) || '', customsAt: s.customsAt || 'inland', crossing: s.crossing || '', whCity: s.whCity || '',
    nowCity: s.nowCity || '', customsPlace: s.customsPlace || '', address: s.address || '', stageAt: s.stageAt || {}, trackNo: s.trackNo || '',
    cargo: s.cargo, weight: s.weight, volume: s.volume, places: s.places, dims: s.dims, equipment: s.equipment || '',
    eta: s.eta, costs: s.costs || [], events: s.events || [],
    kmLeft: s.kmLeft == null ? null : s.kmLeft, dislocAt: s.dislocAt || '', dislocStation: s.dislocStation || '', etaFrom: s.etaFrom || '', etaTo: s.etaTo || '',
    arrivedAt: s.arrivedAt || '', pickedAt: s.pickedAt || '', freeDays: s.freeDays == null ? null : s.freeDays, storageRate: s.storageRate == null ? null : s.storageRate, storage: require('./ops').storage(s),
    finance: reports.summary(s), stages: trackStages(s).concat('done').map(key => ({key,label:STAGE_RU[key]})),
    docs: (s.docs || []).map(d => ({ id:d.id, name:d.name, size:d.size, uploadedAt:d.uploadedAt, owner:d.owner||'staff', groupId:d.groupId||d.id, version:d.version||1, archived:!!d.archived })),
    createdAt: s.createdAt, updatedAt: s.updatedAt,
  };
}
const SKINS = ['classic', 'neon', 'ocean', 'amber', 'violet', 'aurora']; // клиент всегда показывает «Неон»; старые значения принимаем для совместимости
function publicUser(u) { return { id: u.id, name: u.name, email: u.email, company: u.company, phone: u.phone, birthday: u.birthday || '', skin: u.skin || 'classic', active: u.active !== false, createdAt: u.createdAt }; }

function cleanCosts(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 30).map(c => ({ label: str(c.label, 80), amount: num(c.amount), currency: str(c.currency || 'USD', 5).toUpperCase() }))
    .filter(c => c.label && c.amount != null);
}

function setup(app, opts) {
  const { verifySession, DATA_DIR, upload, rateLimit } = opts;
  const store = opts.store || createStore(DATA_DIR, opts.cloud || null);
  const persist = async db => {
    if(store.commit) return store.commit(db);
    store.save(db);
    await store.flush?.();
  };
  const notify = opts.notify || telegramNotify;

  function session(req) { return verifySession(req.cookies && req.cookies.auth); }
  function roleOf(req) {
    const s = session(req);
    if (!s) return { role: 'guest' };
    if (s.role === 'admin') { const sv = (store.load().settings || {}).adminSv || 0; return (s.sv || 0) === sv ? { role: 'admin', name: s.name || 'Администратор' } : { role: 'guest' }; }
    if (s.role === 'client') {
      const u = store.load().users.find(x => x.id === s.uid && x.active !== false);
      return u && (s.sv || 0) === (u.sv || 0) ? { role: 'client', uid: u.id, name: u.name, hasAvatar: !!u.avatar } : { role: 'guest' };
    }
    return { role: 'guest' };
  }
  const need = role => (req, res, next) => {
    const r = roleOf(req);
    if (r.role === role || r.role === 'admin') { req.who = r; return next(); }
    return res.status(r.role === 'guest' ? 401 : 403).json({ ok: false, error: 'Нет доступа' });
  };
  const admin = need('admin');

  // ---------- журнал для администратора: всё, что вводят на сайте ----------
  const journal = opts.journal || require('./journal').createJournal(DATA_DIR, opts.cloud || null);
  function log(req, type, fields) {
    try {
      const r = roleOf(req), f = { role: r.role };
      if (r.role === 'client') { const u = store.load().users.find(x => x.id === r.uid); if (u) Object.assign(f, { uid: u.id, name: u.name, email: u.email, phone: u.phone, company: u.company }); }
      if (r.role === 'admin') f.name = r.name || 'Администратор';
      const vis = String(req.get('x-ioma-visitor') || ''); if (/^[a-z0-9]{8,32}$/.test(vis)) f.visitor = vis;
      const lang = String(req.get('x-ioma-lang') || ''); if (/^(ru|en|zh|tr)$/.test(lang)) f.lang = lang;
      return journal.add(type, Object.assign(f, fields || {}));
    } catch (e) { console.error('journal', e.message); return null; }
  }
  app.get('/api/journal', admin, async (req, res) => {
    const m = /^\d{4}-\d{2}$/.test(String(req.query.month || '')) ? String(req.query.month) : new Date().toISOString().slice(0, 7);
    const items = (await journal.list(m)).map(journal.view);
    res.json({ ok: true, month: m, months: await journal.monthsList(), columns: journal.COLUMNS, types: journal.TYPES, items });
  });
  app.get('/api/journal/export', admin, async (req, res) => {
    const m = /^\d{4}-\d{2}$/.test(String(req.query.month || '')) ? String(req.query.month) : new Date().toISOString().slice(0, 7);
    let items = await journal.list(m); const t = String(req.query.type || '');
    if (t) { const set = t.split(',').filter(x => journal.TYPES[x]); if (set.length) items = items.filter(x => set.includes(x.type)); }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="iomastavka-journal-${m}.csv"`);
    res.send(journal.csv(items));
  });
  const leadLimiter = rateLimit ? rateLimit({ windowMs: 60 * 60 * 1000, max: 6, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'Слишком много заявок. Попробуйте позже.' } }) : (q, s, n) => n();

  app.get('/api/me', (req, res) => { const r = roleOf(req); res.json({ ok: true, role: r.role, name: r.name || '', storage: r.role === 'admin' ? store.kind : undefined }); });

  const crm = require('./crm').setup(app, { store, admin, upload, str, num, newId });
  // CRM, часть 2 (задачи, финансы, калькулятор ВЭД, аналитика, отгулы, компания, безопасность, почта, бот) и справочник ТН ВЭД.
  // mail и tg объявлены ниже — передаём обёртки, которые обращаются к ним в момент вызова.
  const crm2 = require('./crm2').setup(app, { store, admin, upload, str, num, newId, crm, journal, ai: opts.ai,
    rates: opts.rates || (async () => ({ rates: {} })),
    mail: { enabled: () => mail.enabled(), kind: () => mail.kind(), send: (...a) => mail.send(...a) }, tg: { ready: () => tg.ready() } });
  const tnved = require('./tnved').setup(app, { admin, upload, DATA_DIR, cloud: opts.cloud || null, vedSettings: crm2.vedSettings, affected: crm2.tnvedAffected, who: req => roleOf(req).name || 'Администратор', fetchTnved: opts.fetchTnved || null });
  // Проверка кода ТН ВЭД по справочнику alta.ru: дерево позиции, пошлина с суммой в ₽, НДС и таможенный сбор.
  // Тот же расчёт, что в tools/tnved_check.py; на сайте — раздел «ТН ВЭД», в Telegram — команда /tnved.
  const TNV = require('./tnved-check');
  const tnvedDeps = { rates: opts.rates || (async () => ({ rates: {} })), settings: () => crm2.vedSettings(), local: code => tnved.get(code), certPrices: () => crm2.certPrices() };
  // Проверка кода открыта всем (решение владельца): администратору — полный ответ с ценами сертификации,
  // клиентам и гостям — с пометкой «данные примерные» и строже лимит
  const tnvedLimiter = rateLimit ? rateLimit({ windowMs: 10 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'Слишком много проверок. Подождите несколько минут.' } }) : (q, s, n) => n();
  const tnvedGuestLimiter = rateLimit ? rateLimit({ windowMs: 10 * 60 * 1000, max: 15, standardHeaders: true, legacyHeaders: false, skip: req => roleOf(req).role === 'admin', message: { ok: false, error: 'Слишком много проверок. Подождите несколько минут или войдите в кабинет.' } }) : (q, s, n) => n();
  const dutyChecks=new Map();
  const dutyKey=b=>offer.hash([b.code,b.value,b.currency,b.freight,b.net??b.weight,b.qty].map(x=>String(x??'').trim()));
  const tnvedOut = r => ({ ok: true, source:r.source, code: r.code, report: r.report, url: r.url, levels: r.levels, duty: r.duty, dutyAmount: r.dutyCalc.amount == null ? null : Math.round(r.dutyCalc.amount),
    dutyDetail: r.dutyCalc.detail, missing: r.dutyCalc.missing, vat: r.vat, vatRate: r.vatRate, vatAmount: r.vatAmount, excise: r.excise, value: r.value, fee: r.fee, feeSource: r.feeSource, radio: r.radio,
    permits: r.permits, ratesDate: r.ratesDate, levels: r.levels, money: r.money, freight: r.freight, freightMoney: r.freightMoney, insurance: r.insurance, insuranceMoney: r.insuranceMoney, cv: r.cv,
    dutyExact: r.dutyCalc.amount, rates: r.rates ? { USD: r.rates.USD, CNY: r.rates.CNY, EUR: r.rates.EUR } : null });
  app.post('/api/tnved/check', tnvedLimiter, tnvedGuestLimiter, async (req, res) => {
    const b = req.body || {}; const isAdmin = roleOf(req).role === 'admin';
    try { const output=tnvedOut(await TNV.check({ code: b.code, value: b.value, currency: b.currency, freight: b.freight, freightCurrency: b.freightCurrency, insurance: b.insurance, insuranceCurrency: b.insuranceCurrency, weight: b.weight, qty: b.qty, withRates: !!b.withRates }, { ...tnvedDeps, forClient: !isAdmin }));
      const note=require('./handbook').glossaryReply(String(b.code).replace(/\D/g,''),isAdmin);
      if(note){output.bookNote=note;output.report=[output.report,note].filter(Boolean).join('\n\n')}
      if(isAdmin && [output.dutyAmount,output.vatAmount,output.fee].every(x=>Number.isFinite(x)&&x>=0) && !output.missing){
        const id=newId(18);
        const {code,dutyAmount,vatAmount,fee,ratesDate,source}=output;
        const payments={code,dutyAmount,vatAmount,fee,ratesDate,source,totalRub:Math.round((dutyAmount+vatAmount+fee)*100)/100};
        dutyChecks.set(id,{scope:analysisScope(req),key:dutyKey(b),payments,rates:output.rates,until:Date.now()+900000});
        while(dutyChecks.size>100)dutyChecks.delete(dutyChecks.keys().next().value);
        Object.assign(output,{checkId:id,payments});
      }
      res.json(output);
    }
    catch (e) {
      if (e instanceof TNV.TnvedError) return res.status(e.status).json({ ok: false, error: e.message, kind: e.kind });
      console.error('tnved check', e.message); res.status(500).json({ ok: false, error: 'Не удалось проверить код. Попробуйте позже.' });
    }
  });
  const tnvedBotHits = new Map(); // не больше 10 проверок в минуту из одного чата
  const tnvedBotBusy = chat => { const t = Date.now(), a = (tnvedBotHits.get(chat) || []).filter(x => t - x < 60000); a.push(t); tnvedBotHits.set(chat, a); if (tnvedBotHits.size > 2000) tnvedBotHits.delete(tnvedBotHits.keys().next().value); return a.length > 10; };
  // агенты и запросы ставок из сделки (модуль запросов ставок)
  const crm3 = require('./crm3').setup(app, { store, admin, upload, str, newId, ai: opts.ai, rates: opts.rates || (async () => ({ rates: {} })),
    mail: { enabled: () => mail.enabled(), kind: () => mail.kind(), send: (...a) => mail.send(...a) }, who: req => roleOf(req).name || 'Менеджер', publicAgents: opts.agents || null, newCalcDoc: (d, o) => crm2.newCalcDoc(d, o) });
  // после сделки: «Факт», «Мои средства», ЭТрН
  require('./crm4').setup(app, { store, admin, need, upload, str, newId, who: req => roleOf(req).name || 'Менеджер', contractFor: id => crm2.contractFor(id), deliverKp: (u, data) => deliverKp(u, data) });
  // «Помощник ЭТрН»: перевозка → документы → анализ → пошаговый план с объяснениями (только админ и сотрудники)
  require('./etrn-assist').setup(app, { store, admin, upload, ai: opts.ai });
  // робот-помощник администратора: агенты, КП → ставки, груз → сделка, тексты и цвет сайта
  require('./site-edit-api').setup(app, { store, admin, upload, cloud: opts.cloud || null, DATA_DIR });
  let REM = null; const keepFile = f => REM ? REM.keep(f) : null;
  require('./robot').setup(app, { store, admin, upload, str, newId, ai: opts.ai, crm, who: req => roleOf(req).name || 'Администратор', mergeRates: opts.mergeRates || null, disloc: t => opts.disloc ? opts.disloc(t) : null, keepFile });
  const splitContact = c => require('./offer').contact(c)||{};
  function dealFromLead(lead, extraText) {
    const text = ['Новая заявка с сайта', `Имя: ${lead.name}`, `Контакт: ${lead.contact}`, `Маршрут: ${lead.from || '—'} → ${lead.to || '—'}`, lead.cargo ? `Груз: ${lead.cargo}` : '', lead.weight != null ? `Вес: ${lead.weight} кг` : '', lead.volume != null ? `Объём: ${lead.volume} м³` : '', lead.estimate ? `Оценка с сайта: ${lead.estimate}` : '', lead.comment ? `Комментарий: ${lead.comment}` : '', extraText || ''].filter(Boolean).join('\n');
    return crm.create({ contactName: lead.name, ...splitContact(lead.contact), from: lead.from, to: lead.to, cargo: lead.cargo, weight: lead.weight, volume: lead.volume, mode: lead.mode === 'road' ? 'auto' : lead.mode, leadId: lead.id, source: 'Сайт', funnel: 'Входящие', stage: 'Новая заявка', activityText: text, activityType: 'lead' }, 'Сайт');
  }

  // ---------- заявки ----------
  // Снимок хранится на сервере. Перед отправкой из мастера цена проверяется заново.
  const offer=require('./offer');
  const DOC_EXT = /\.(pdf|xlsx|xls|docx|doc|csv|txt|jpe?g|png|webp)$/i;
  const docParse = require('./docparse');
  const submissions=new Set(), analyses=new Map();
  function fileKey(f) {
    return crypto.createHash('sha256').update(f.name).update('\0').update(f.buf).digest('hex');
  }
  const analysisScope=req=>offer.hash([roleOf(req).uid||roleOf(req).role,req.cookies?.auth||'',req.ip]);
  function remember(req,files,d) {
    for (const [id,v] of analyses) if(v.until<=Date.now()) analyses.delete(id);
    if(analyses.size>=100) analyses.delete(analyses.keys().next().value);
    const id=newId(20);
    analyses.set(id,{until:Date.now()+900000,scope:analysisScope(req),keys:files.map(fileKey).join(),data:{
      totals:d.totals,items:d.items?.slice(0,3).map(i=>({name:str(i.name,130)})),loading:d.loading
    }});
    return id;
  }
  async function recalculate(req,res,raw) {
    let b;
    try {b=JSON.parse(raw);} catch {}
    if(!b || typeof b!=='object'||Array.isArray(b)||!b.version||!b.kind){
      res.status(400).json({ok:false,error:'Обновите расчёт.'});return;
    }
    const request={body:b,cookies:req.cookies};
    let valid=false;
    validateCargo(request,res,()=>{valid=true;});
    if(!valid)return;
    const points=PLACES.route(b);
    if(!points){res.status(400).json({ok:false,error:'Проверьте маршрут'});return;}
    const rt=await cbr();
    const result=runEstimate({...b,...points},rt.rates?.USD);
    const o=result.options?.find(item=>item.kind===b.kind);
    if(!o){res.status(409).json({ok:false,error:result.error||'Тариф изменился. Повторите расчёт.'});return;}
    const snap=offer.snapshot(b,o,rt);
    if(snap.version!==b.version){offer.changed(res,snap);return;}
    return {...snap,assumedRoute:!!request.assumedRoute,ruleRevision:require('./handbook').stamp()};
  }
  async function submitLead(req,res) {
    const b=req.body||{}, owner=roleOf(req), quick=b.quick===true||b.quick==='true';
    const invalid=error=>res.status(400).json({ok:false,error});
    if(str(b.website))return res.json({ok:true});
    const files=(req.files||[]).map(f=>({name:Buffer.from(f.originalname,'latin1').toString('utf8').slice(0,160),mime:f.mimetype,buf:f.buffer}));
    if(req.files && !files.length)return invalid('Прикрепите инвойс, упаковочный лист или фото');
    if(files.some(f=>!DOC_EXT.test(f.name)||!f.buf.length))return invalid('Нужен непустой PDF, Excel, Word, CSV, TXT или фото.');
    if(files.reduce((n,f)=>n+f.buf.length,0)>40*1024*1024)return invalid('Максимум 40 МБ вместе.');
    const contact=str(b.contact,120), name=quick?owner.name||'Заявка с сайта':str(b.name,80);
    if(!name||!contact)return invalid('Укажите имя и контакт для связи');
    if(quick&&!offer.contact(contact))return invalid('Проверьте телефон или имя в мессенджере.');
    if(![true,'true'].includes(b.consent))return invalid('Нужно согласие на обработку данных');
    const key=b.submissionId && /^[a-f0-9-]{32,64}$/i.test(b.submissionId)?
      offer.hash([owner.uid||owner.role,b.submissionId,contact]):newId(16);
    if(submissions.has(key))return res.status(409).json({ok:false,error:'Заявка уже обрабатывается.'});
    submissions.add(key);
    try {
      const db=store.load();
      let lead=db.leads.find(l=>l.requestKey===key);
      if(lead?.complete){await store.flush?.();return res.json({ok:true,id:lead.id});}
      let deal=lead&&db.deals?.find(d=>d.id===lead.dealId);
      if(!lead){
        const calculation=b.calculation?await recalculate(req,res,b.calculation):null;
        if(b.calculation&&!calculation)return;
        const points=PLACES.route(b);
        if(!points)return invalid('Проверьте пункт маршрута');
        const c=calculation||b;
        lead={id:newId(),requestKey:key,createdAt:new Date().toISOString(),status:'new',name,contact,
          service:str(b.service,140),from:str(c.from,120),to:str(c.to,120),cargo:str(b.cargo,200),weight:num(c.weight),volume:num(c.volume),
          mode:MODES.includes(c.mode)?c.mode:'',comment:str(b.comment,1000),calculation,dimensions:offer.dimensions(c.dimensions||b),
          equipment:str(c.equipment,20),paired:[true,'1','on'].includes(c.paired),scenario:str(c.scenario,20),incoterms:str(c.incoterms,10),
          estimate:calculation?c.price+(c.price!==c.maxPrice?'–'+c.maxPrice:'')+' USD':str(b.estimate,120),...points};
        if(owner.role==='client')lead.ownerUid=owner.uid;
        let extra='';
        if(files.length){
          const receipt=analyses.get(b.analysisId);
          const reused=receipt&&receipt.scope===analysisScope(req)&&receipt.until>Date.now()&&receipt.keys===files.map(fileKey).join();
          // При отсутствии квитанции разбираем локально. Внешний AI вызывается только при явном запросе разбора.
          const an=reused?{ok:true,data:receipt.data}:await docParse.analyze(files,null);
          const t=an.data?.totals||docParse.packingTotals(files)||{};
          if(lead.weight==null&&+t.grossKg)lead.weight=+t.grossKg;
          if(lead.volume==null&&+t.volumeM3)lead.volume=+t.volumeM3;
          if(!lead.cargo&&an.data?.items)lead.cargo=str(an.data.items.map(i=>i.name).join(', '),200);
          if(!lead.from&&an.data?.loading)lead.from=str(an.data.loading,120);
          lead.docs=[]; lead.expectedFiles=files.map(f=>({key:fileKey(f),name:f.name}));
          extra=an.raw?'Содержимое таблиц (локально)\n'+an.raw.slice(0,3000):'';
        }
        deal=dealFromLead(lead,[lead.service,lead.scenario,lead.incoterms,lead.equipment,extra].filter(Boolean).join('\n'));
        lead.dealId=deal.id;
        deal.calculation=calculation; deal.service=lead.service;
        if(offer.contact(contact)?.contactMessenger)deal.contactMessenger=contact;
        db.leads.unshift(lead);
        await persist(db);
      }
      if(!deal)return res.status(409).json({ok:false,error:'Проверьте статус заявки с логистом.'});
      if(lead.expectedFiles){
        for(const file of files){
          const digest=fileKey(file);
          if(!lead.expectedFiles.some(x=>x.key===digest)||lead.docs.some(x=>x.key===digest))continue;
          try{
            const id=await crm.attach(deal,file);
            lead.docs.push({id,key:digest,name:file.name,size:file.buf.length});
            await persist(db);
          }catch{break;}
        }
        const pending=lead.expectedFiles.filter(f=>!lead.docs.some(x=>x.key===f.key));
        if(pending.length)return res.status(503).json({ok:false,id:lead.id,error:'Заявка № '+lead.id+' создана. Повторите отправку в этой форме. Остались файлы — '+pending.map(f=>f.name).join(', ')});
      }
      lead.complete=true;
      await persist(db);
      analyses.delete(b.analysisId);
      log(req,lead.docs?'lead_docs':'lead',{number:lead.id,result:'Заявка сохранена'});
      const notice='Новая заявка № '+lead.id+(lead.docs?' · документов '+lead.docs.length:'')+'\n'+SITE0+'/admin';
      Promise.resolve().then(()=>notify(notice)).catch(()=>{});
      if(lead.docs&&process.env.ADMIN_EMAIL&&mail.enabled())Promise.resolve().then(()=>mail.send(process.env.ADMIN_EMAIL,'Новая заявка',notice)).catch(()=>{});
      res.json({ok:true,id:lead.id});
    }finally{submissions.delete(key);}
  }
  app.post('/api/leads',leadLimiter,submitLead);
  if(upload)app.post('/api/leads/docs',leadLimiter,upload.array('files',6),submitLead);
  app.get('/api/my/leads', need('client'), (req, res) => {
    const items = store.load().leads
      .filter(l => req.who.uid && l.ownerUid === req.who.uid && l.status !== 'spam')
      .map(({id,createdAt,from,to,cargo,status,service,calculation:c,docs,expectedFiles})=>({
        id,createdAt,from,to,cargo,status,service,files:docs?.length||0,pending:Math.max(0,(expectedFiles?.length||0)-(docs?.length||0)),
        offer:c&&{kind:c.kind,price:c.price,maxPrice:c.maxPrice,scenario:c.scenario,incoterms:c.incoterms,calculatedAt:c.calculatedAt}
      }));
    res.set('Cache-Control','private, no-store').json({ok:true,items});
  });
  app.get('/api/leads', admin, (req, res) => res.json({ ok: true, items: store.load().leads }));
  app.patch('/api/leads/:id', admin, (req, res) => {
    const db = store.load(); const l = db.leads.find(x => x.id === req.params.id);
    if (!l) return res.status(404).json({ ok: false, error: 'Заявка не найдена' });
    if (LEAD_STATUSES.includes(req.body?.status)) l.status = req.body.status;
    if (req.body?.note != null) l.note = str(req.body.note, 1000);
    l.updatedAt = new Date().toISOString(); store.save(db); res.json({ ok: true, item: l });
  });

  // ---------- клиенты ----------
  app.get('/api/clients', admin, (req, res) => res.json({ ok: true, items: store.load().users.map(publicUser) }));
  app.post('/api/clients', admin, (req, res) => {
    const b = req.body || {}; const email = str(b.email, 120).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ ok: false, error: 'Укажите корректную почту клиента' });
    const db = store.load();
    if (db.users.some(u => u.email === email)) return res.status(409).json({ ok: false, error: 'Клиент с такой почтой уже есть' });
    const password = tempPassword();
    const u = { id: newId(), email, name: str(b.name, 80) || email, company: str(b.company, 120), phone: str(b.phone, 40), hash: hashPassword(password), active: true, createdAt: new Date().toISOString() };
    db.users.push(u); store.save(db);
    res.json({ ok: true, item: publicUser(u), password }); // пароль показывается один раз
  });
  app.post('/api/clients/:id/reset', admin, (req, res) => {
    const db = store.load(); const u = db.users.find(x => x.id === req.params.id);
    if (!u) return res.status(404).json({ ok: false, error: 'Клиент не найден' });
    const password = tempPassword(); u.hash = hashPassword(password); store.save(db);
    res.json({ ok: true, password });
  });
  app.patch('/api/clients/:id', admin, (req, res) => {
    const db = store.load(); const u = db.users.find(x => x.id === req.params.id);
    if (!u) return res.status(404).json({ ok: false, error: 'Клиент не найден' });
    const b = req.body || {};
    if (b.name != null) u.name = str(b.name, 80); if (b.company != null) u.company = str(b.company, 120);
    if (b.phone != null) u.phone = str(b.phone, 40); if (typeof b.active === 'boolean') u.active = b.active;
    store.save(db); res.json({ ok: true, item: publicUser(u) });
  });

  // ---------- грузы ----------
  function readShipment(b, s) {
    const out = s || {};
    for (const k of ['arrivedAt', 'pickedAt']) if (b[k] != null) { const v = String(b[k]).slice(0, 10); if (!v) delete out[k]; else if (/^\d{4}-\d\d-\d\d$/.test(v)) out[k] = v; }
    for (const k of ['freeDays', 'storageRate']) if (b[k] != null) { if (b[k] === '') delete out[k]; else out[k] = num(b[k]); }
    for (const [k, m] of [['number', 40], ['from', 120], ['to', 120], ['cargo', 200], ['equipment', 80], ['dims', 120], ['eta', 40], ['note', 1000], ['crossing', 80], ['whCity', 80], ['nowCity', 80], ['customsPlace', 120], ['address', 300], ['trackNo', 40]]) if (b[k] != null) out[k] = str(b[k], m);
    if (b.customsAt === 'border' || b.customsAt === 'inland') out.customsAt = b.customsAt;
    for (const k of ['weight', 'volume', 'places']) if (b[k] != null) out[k] = num(b[k]);
    if (b.mode != null && MODES.includes(b.mode)) out.mode = b.mode;
    if (b.costs != null) out.costs = cleanCosts(b.costs);
    return out;
  }
  const cbr = async () => { try { const r = await (opts.rates ? opts.rates() : null); return r && r.rates ? { date: r.date || '', stale:!!r.stale, rates: { USD: r.rates.USD, EUR: r.rates.EUR, CNY: r.rates.CNY } } : {}; } catch { return {}; } };
  app.get('/api/shipments', admin, async (req, res) => { res.setHeader('Cache-Control','private, no-store'); const db = store.load(); res.json({ ok: true, cbr: await cbr(), items: db.shipments.map(s => ({ ...publicShipment(s), archivedAt:s.archivedAt, archiveReason:s.archiveReason, clientId: s.clientId, note: s.note || '' })) }); });
  function validArrival(b,s,res) {
    for(const k of ['etaFrom','etaTo']){
      if(b[k]===undefined)continue;
      const v=b[k];
      if(v!==''&&!(typeof v==='string' && /^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v)){
        res.status(400).json({ok:false,error:'Проверьте дату прибытия'});return false;
      }
      s[k]=v;
    }
    if(s.etaFrom && s.etaTo && s.etaFrom>s.etaTo && (b.etaFrom!==undefined||b.etaTo!==undefined)){
      res.status(400).json({ok:false,error:'Конец интервала раньше начала'});return false;
    }
    return true;
  }
  app.post('/api/shipments', admin, async (req, res) => {
    const b = req.body || {}; const db = store.load();
    if (!db.users.some(u => u.id === b.clientId)) return res.status(400).json({ ok: false, error: 'Выберите клиента' });
    const now = new Date().toISOString();
    const s = readShipment(b, { id: newId(), clientId: b.clientId, status: 'new', stage: '', stageAt: {}, docs: [], events: [{ status: 'new', note: 'Груз оформлен', date: now }], createdAt: now, updatedAt: now });
    if(!validArrival(b,s,res))return;
    if (b.stage && (trackStages(s).includes(b.stage) || b.stage === 'done')) { s.stage = b.stage; s.status = STAGE_STATUS[b.stage]; s.stageAt[b.stage] = now; s.events.push({ stage: b.stage, status: s.status, note: '', date: now }); }
    if (!s.number) s.number = 'IO-' + now.slice(2, 10).replace(/-/g, '') + '-' + s.id.slice(0, 4).toUpperCase();
    db.shipments.unshift(s); await persist(db);
    const cu = db.users.find(u => u.id === s.clientId);
    log(req, 'ship', { number: s.number, from: s.from, to: s.to, mode: s.mode, cargo: s.cargo, weight: s.weight, volume: s.volume, places: s.places, comment: cu ? 'Клиент: ' + cu.name + ' (' + cu.email + ')' : '' });
    res.json({ ok: true, item: s });
  });
  app.patch('/api/shipments/:id', admin, async (req, res) => {
    const db = store.load(); const original = db.shipments.find(x => x.id === req.params.id); const s=original && !original.archivedAt && structuredClone(original);
    if (!s) return res.status(404).json({ ok: false, error: 'Груз не найден' });
    const b = req.body || {}; const before = { stage: s.stage || STATUS_STAGE[s.status] || '', nowCity: s.nowCity || '' }; readShipment(b, s);
    if(!validArrival(b,s,res))return;
    const now = new Date().toISOString(); s.stageAt = s.stageAt || {}; s.events = s.events || [];
    if (b.finance!==undefined) {
      if(b.revision!==original.updatedAt) return res.status(409).json({ok:false,error:'Данные изменились. Обновите карточку перед сохранением.'});
      s.finance=reports.parse(b.finance);
      if(!s.finance) return res.status(400).json({ok:false,error:'Проверьте схему и суммы. Укажите рубли с точностью до копеек.'});
    }
    const valid = trackStages(s).concat(['done']);
    if (b.stage != null && b.stage !== '' && !valid.includes(b.stage)) return res.status(400).json({ ok: false, error: 'Такого этапа нет для этого вида транспорта' });
    const cityNote = st => st === 'ru' && s.nowCity ? `сейчас — ${s.nowCity}` : st === 'border' && s.crossing ? s.crossing : st === 'customs' && s.customsPlace ? s.customsPlace : st === 'delivery' && s.address ? s.address : '';
    let notice;
    if (b.stage && b.stage !== before.stage) {
      s.stage = b.stage; s.status = STAGE_STATUS[b.stage] || s.status; s.stageAt[b.stage] = now;
      const note = [cityNote(b.stage), str(b.eventNote, 300)].filter(Boolean).join('. ');
      s.events.push({ stage: b.stage, status: s.status, note, date: now });
      notice=(`${STAGE_RU[b.stage]}${note ? ': ' + note : ''}`);
      log(req, 'ship_update', { number: s.number, from: s.from, to: s.to, mode: s.mode, result: STAGE_RU[b.stage] + (note ? ': ' + note : '') });
    } else if ((s.stage || before.stage) === 'ru' && s.nowCity && s.nowCity !== before.nowCity) {
      const note = [`сейчас — ${s.nowCity}`, str(b.eventNote, 300)].filter(Boolean).join('. ');
      s.events.push({ stage: 'ru', status: s.status, note, date: now }); notice=(`В пути по России: ${note}`);
      log(req, 'ship_update', { number: s.number, from: s.from, to: s.to, mode: s.mode, result: 'В пути по России: ' + note });
    } else if (STATUSES.includes(b.status) && b.status !== s.status) {
      s.stage = STATUS_STAGE[b.status] || '';
      s.status = b.status; s.events = s.events || [];
      s.events.push({ status: b.status, note: str(b.eventNote, 300), date: new Date().toISOString() });
      notice=(`Новый статус: ${ST_RU[s.status] || s.status}${b.eventNote ? ' — ' + str(b.eventNote, 300) : ''}`);
    } else if (b.eventNote) { s.events = s.events || []; s.events.push({ status: s.status, note: str(b.eventNote, 300), date: new Date().toISOString() }); notice=(str(b.eventNote, 300)); }
    s.updatedAt = new Date().toISOString(); Object.assign(original,s); await persist(db); if(notice)shipmentNotice(s,notice); res.json({ ok: true, item: s });
  });
  async function archiveShipment(req,res) {
    const db=store.load(), s=db.shipments.find(x=>x.id===req.params.id);
    if(!s)return res.status(404).json({ok:false,error:'Груз не найден'});
    const restore=req.method==='POST';
    const reason=str(req.body?.reason,240);
    if(req.body?.revision && req.body.revision!==s.updatedAt)return res.status(409).json({ok:false,error:'Карточка изменилась. Обновите страницу.'});
    if(!reason)return res.status(400).json({ok:false,error:'Укажите причину'});
    if(!!s.archivedAt!==restore)return res.status(409).json({ok:false,error:'Обновите карточку'});
    const now=new Date().toISOString();
    (s.archiveLog||=[]).push({at:now,by:roleOf(req).name,restore,reason});
    s.archivedAt=restore?'':now; s.archiveReason=restore?'':reason; s.updatedAt=now;
    await persist(db);
    res.json({ok:true});
  }
  app.delete('/api/shipments/:id',admin,archiveShipment);
  app.post('/api/shipments/:id/restore',admin,archiveShipment);
  const cabSeen = new Map();
  app.get('/api/my/shipments', need('client'), async (req, res) => {
    res.setHeader('Cache-Control','private, no-store');
    const last = cabSeen.get(req.who.uid) || 0; if (Date.now() - last > 30 * 60 * 1000) { cabSeen.set(req.who.uid, Date.now()); log(req, 'cabinet', {}); }
    const db = store.load(); res.json({ ok: true, cbr: await cbr(), items: db.shipments.filter(s => !s.archivedAt && s.clientId === req.who.uid).map(publicShipment) });
  });

  app.get('/api/my/shipments/:id',need('client'),requireShipment,(req,res)=>{
    const s=own(req);
    if(!s)return res.status(404).json({ok:false,error:'Груз не найден'});
    if(req.query.revision===s.updatedAt)return res.json({ok:true,unchanged:true});
    res.json({ok:true,item:publicShipment(s)});
  });
  // ---------- документы ----------
  const ALLOWED = /\.(pdf|jpe?g|png|webp|xlsx?|docx?|csv|txt|zip)$/i;

  function own(req) {
    const who=roleOf(req);
    return store.load().shipments.find(x=>x.id===req.params.id && !x.archivedAt && (who.role==='admin'||who.role==='client' && x.clientId===who.uid));
  }
  function requireShipment(req,res,next){
    res.setHeader('Cache-Control','private, no-store');
    if(!own(req))return res.status(404).json({ok:false,error:'Груз не найден'});
    next();
  }
  app.get('/api/shipments/:id/report.:format',need('client'),requireShipment,(req,res)=>{
    const type=req.params.format;
    if(type!=='pdf'&&type!=='xlsx')return res.sendStatus(404);
    const item=publicShipment(own(req));
    res.attachment('shipment-'+item.id+'.'+type).send(reports[type](item));
  });
  const docKey=name=>name.normalize('NFC').toLowerCase().replace(/[\s_.-]+(?:v|версия\s*)\d+(?=\.[^.]+$)/u,'').replace(/[_\s]+/g,' ');
  if (upload) app.post('/api/shipments/:id/docs', need('client'), requireShipment, upload.single('file'), async (req, res) => {
    const db = store.load(); const s = db.shipments.find(x => x.id === req.params.id);
    if (!s) return res.status(404).json({ ok: false, error: 'Груз не найден' });
    const f = req.file; if (!f) return res.status(400).json({ ok: false, error: 'Файл не получен' });
    const name = str(Buffer.from(f.originalname || 'file', 'latin1').toString('utf8'), 120).replace(/[\\/:*?"<>|]/g, '_') || 'file';
    if (!ALLOWED.test(name)) return res.status(400).json({ ok: false, error: 'Можно загрузить PDF, фото, Excel, Word, CSV, TXT или ZIP' });
    const digest=crypto.createHash('sha256').update(f.buffer).digest('hex');
    const id = newId(8), owner=req.who.role==='admin'?'staff':'client';
    const previous=req.body.previousId;
    const docs=s.docs||[];
    const current=()=>docs.find(d=>(d.owner||'staff')===owner&&!d.archived&&(previous?d.id===previous:docKey(d.name)===docKey(name)));
    const repeat=()=>docs.find(d=>d.owner===owner&&!d.archived&&d.name===name&&d.digest===digest);
    if(repeat()){await store.flush?.();return res.json({ok:true,item:publicShipment(s),previousRevision:s.updatedAt});}
    const priorId=current()?.id;
    const available=()=>docs.length<60 && f.size>0 && docs.reduce((a,d)=>a+d.size,f.size)<=64*1024*1024;
    if(!available())return res.status(413).json({ok:false,error:'Проверьте размер файла. В архиве допускается до 60 файлов и 64 МБ.'});
    if(previous&&!current())return res.status(409).json({ok:false,error:'Выберите актуальную версию своего документа'});
    try { await store.putDoc(s.id, id, f.buffer, 'application/octet-stream'); } catch {
      return res.status(502).json({ ok:false, error:'Не удалось сохранить файл, попробуйте ещё раз' });
    }
    const prior=current();
    const previousRevision=s.updatedAt;
    if(own(req)!==s || prior?.id!==priorId || (s.docs && s.docs!==docs) || !available() || (previous&&!prior)){
      await store.delDoc(s.id,id).catch(()=>{});
      return res.status(409).json({ok:false,error:'Карточка изменилась. Обновите страницу.'});
    }
    if(prior)prior.archived=true;
    s.docs=docs;
    s.updatedAt=new Date().toISOString();
    docs.push({id,name,digest,size:f.size,mime:str(f.mimetype,80),uploadedAt:s.updatedAt,owner,
      groupId:prior?.groupId||prior?.id||id,version:prior?(prior.version||1)+1:1});
    await persist(db);
    if(owner==='client')Promise.resolve().then(()=>notify('Клиент загрузил документ по грузу '+s.number+' · версия '+docs.at(-1).version+'\n'+SITE0+'/admin#shipment='+s.id)).catch(()=>console.error('Telegram: документ не отправлен'));
    else shipmentNotice(s,'Добавлен документ: '+name);
    res.json({ok:true,item:publicShipment(s),previousRevision});
  });
  app.get('/api/shipments/:id/docs/:docId', async (req, res) => {
    res.setHeader('Cache-Control','private, no-store');
    const who = roleOf(req); const db = store.load(); const s = db.shipments.find(x => x.id === req.params.id);
    if (!s || s.archivedAt || !(who.role === 'admin' || (who.role === 'client' && s.clientId === who.uid))) return res.status(404).json({ ok: false, error: 'Не найдено' });
    const d = (s.docs || []).find(x => x.id === req.params.docId);
    if (!d || !/^[a-f0-9]{16}$/.test(d.id)) return res.status(404).json({ ok: false, error: 'Не найдено' });
    let buf = null; try { buf = await store.getDoc(s.id, d.id); } catch {}
    if (!buf) return res.status(404).json({ ok: false, error: 'Файл не найден' });
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(d.name));
    res.setHeader('Content-Type', 'application/octet-stream');
    res.send(buf);
  });
  // все документы по грузу одним архивом
  app.get('/api/shipments/:id/docs.zip', async (req, res) => {
    res.setHeader('Cache-Control','private, no-store');
    const who = roleOf(req); const db = store.load(); const s = db.shipments.find(x => x.id === req.params.id);
    if (!s || s.archivedAt || !(who.role === 'admin' || (who.role === 'client' && s.clientId === who.uid))) return res.status(404).json({ ok: false, error: 'Не найдено' });
    const files = [];
    for (const d of (s.docs || []).slice(0, 60)) { if (!/^[a-f0-9]{16}$/.test(d.id)) continue; let buf = null; try { buf = await store.getDoc(s.id, d.id); } catch {} if (buf) files.push({ name: d.name, data: buf }); }
    if (!files.length) return res.status(404).json({ ok: false, error: 'Документов пока нет' });
    const fname = ('Документы ' + (s.number || s.id)).replace(/[\\/:*?"<>|]/g, '_') + '.zip';
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(fname));
    res.setHeader('Content-Type', 'application/zip');
    res.send(require('./zipw').zip(files));
  });
  app.delete('/api/shipments/:id/docs/:docId', admin, async (req, res) => {
    const db = store.load(); const s = db.shipments.find(x => x.id === req.params.id);
    const i = s && !s.archivedAt ? (s.docs || []).findIndex(x => x.id === req.params.docId) : -1;
    if (i < 0) return res.status(404).json({ ok: false, error: 'Не найдено' });
    if(s.docs[i].owner==='client'||s.docs[i].archived||s.docs[i].version>1)return res.status(409).json({ok:false,error:'Документ защищён историей версий'});
    try { await store.delDoc(s.id, s.docs[i].id); } catch {}
    s.docs.splice(i, 1); store.save(db); res.json({ ok: true });
  });

  // =====================================================================
  //  Аккаунт: смена пароля и логина, «запомнить меня», восстановление
  // =====================================================================
  const tg = opts.tg || telegram();
  const SITE0 = String(process.env.SITE_URL || 'https://iomastavki.onrender.com').replace(/\/+$/, '');
  REM = require('./reminders').setup(app, { store, admin, upload, tg, fileText: require('./robot').fileText });
  // ИИ-логист для клиентов и гостей: инвойс → маршрут → схема → смета → КП (кабинет, Telegram) + заявка администратору
  let botUser = process.env.TELEGRAM_BOT_USERNAME || '';
  const botName = async () => { if (botUser) return botUser.replace(/^@/, ''); try { const r = tg.ready() ? await tg.api('getMe', {}) : null; botUser = (r && r.result && r.result.username) || ''; } catch {} return botUser; };
  const LOGIST = require('./logist').setup(app, { store, upload, roleOf, tg, botName, deliverKp, sendMail: async (to, subj, text, att) => { if (!mail.enabled()) return false; await mail.send(to, subj, text, att); return true; }, ai: opts.ai, rates: opts.rates || (async () => null),
    fileText: require('./robot').fileText, estimate: (b, usd, internal=false) => runEstimate(b, usd, internal), rateList: (f, t, m) => (opts.rateList ? opts.rateList(f, t, m) : []),
    dutyOf: async code => { const info = await TNV.fetchTnved(code, tnvedDeps.get); return info && info.duty && info.duty.text; },
    context: t => require('./knowledge').make(store).context(t, { admin: false }) });
  if (process.env.NODE_ENV !== 'test') { setTimeout(() => REM.tgTick().catch(() => {}), 90e3).unref(); setInterval(() => REM.tgTick().catch(() => {}), 15 * 60e3).unref(); }
  const tgBot = require('./tgbot').make({ store, ai: opts.ai, crm2, SITE: SITE0, publicShipment, tg, docText: require('./robot').fileText, keepFile, rates: opts.rates, ratesOn: opts.ratesOn, ratesSeries: opts.ratesSeries, disloc: t => opts.disloc ? opts.disloc(t) : null });

  const mail = opts.mail || mailer();
  const SITE = String(process.env.SITE_URL || 'https://iomastavki.onrender.com').replace(/\/+$/, '');
  
  const sha = v => crypto.createHash('sha256').update(String(v)).digest('hex');
  const okPw = pw => typeof pw === 'string' && pw.length >= 8 && pw.length <= 128;

  function adminPasswordOk(pw, envCheck) {
    // ADMIN_PASSWORD в Render — запасной вход: работает всегда, даже если пароль меняли на сайте и забыли.
    const plain = process.env.ADMIN_PASSWORD;
    if (plain && pw && crypto.timingSafeEqual(Buffer.from(sha(pw)), Buffer.from(sha(plain)))) return true;
    const h = store.load().settings && store.load().settings.adminHash;
    return h ? verifyHash(pw, h) : envCheck(pw);
  }
  // КП клиенту файлом: Telegram (если подключён) и почта (если настроена и указана), кабинет — всегда
  async function deliverKp(u, data, text) {
    const out = { telegram: false, email: false, name: '', tgLinked: !!(u && u.tgChatId), hasEmail: !!(u && u.email), mailOn: mail.enabled() };
    let pdf; try { pdf = require('./kp-pdf').build(data); } catch (e) { out.error = e.message; return out; }
    out.name = pdf.name;
    const D = pdf.data, line = 'Коммерческое предложение от IOMASTAVKA' + (D.from || D.to ? ': ' + [D.from, D.to].filter(Boolean).join(' — ') : '') + ', от ' + (D.date || '') + '. Итог — ' + Math.round(D.total).toLocaleString('ru-RU') + ' ' + (D.sign || D.word) + '.';
    if (u && u.tgChatId && tg.ready()) { try { await tg.sendDocument(u.tgChatId, pdf.buffer, pdf.name, line + '\nТакже оно есть в вашем личном кабинете.'); if (text) for (let i = 0; i < text.length; i += 3900) await tg.send(u.tgChatId, text.slice(i, i + 3900)); out.telegram = true; } catch (e) { out.tgError = String(e.message || e).slice(0, 120); } }
    if (u && u.email && mail.enabled()) { try { await mail.send(u.email, pdf.name.replace(/\.pdf$/, ''), (text ? text + '\n\n' : line + '\n\n') + 'КП во вложении (PDF), а также в вашем личном кабинете: ' + SITE0 + '/kabinet\n\nIOMASTAVKA', [{ filename: pdf.name, content: pdf.buffer }]); out.email = true; } catch (e) { out.mailError = String(e.message || e).slice(0, 120); } }
    return out;
  }
  async function tellUser(u, subject, text) {
    const out = { telegram: false, email: false };
    if (u && u.tgChatId) { try { await tg.send(u.tgChatId, text); out.telegram = true; } catch {} }
    if (u && u.email && mail.enabled()) { try { await mail.send(u.email, subject, text); out.email = true; } catch {} }
    return out;
  }

  profiles.avatars(app,need,store,newId);
  app.get('/api/account', (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const r = roleOf(req);
    if (r.role === 'guest') return res.status(401).json({ ok: false, error: 'Войдите' });
    if (r.role === 'admin') { const st = store.load().settings || {}; return res.json({ ok: true, role: 'admin', ...profiles.details(st.adminProfile), name: st.adminProfile?.name||r.name, birthday:st.adminProfile?.birthday||'', storage: store.kind, telegram: !!process.env.TELEGRAM_CHAT_ID, botReady: tg.ready(), mail: mail.enabled(), customPassword: !!st.adminHash, skin: st.adminSkin || 'classic' }); }
    const u = store.load().users.find(x => x.id === r.uid);
    res.json({ ok: true, role: 'client', ...publicUser(u), ...profiles.details(u), telegramLinked: !!u.tgChatId, botReady: tg.ready(), mail: mail.enabled() });
  });
  app.patch('/api/account', (req, res) => {
    const r = roleOf(req); const b = req.body || {};
    if (b.skin != null && !SKINS.includes(String(b.skin))) return res.status(400).json({ ok: false, error: 'Нет такого оформления' });
    if(r.role==='guest')return res.status(401).json({ok:false,error:'Войдите'});
    if(b.name!=null&&(!str(b.name,80)||typeof b.name!=='string'||b.name.trim().length>80))
      return res.status(400).json({ok:false,error:'Укажите имя и фамилию до 80 символов'});
    if(b.birthday!=null&&b.birthday!==''){
      const bd=String(b.birthday),d=new Date(bd+'T00:00:00Z'),now=new Date().getUTCFullYear();
      if(!/^\d{4}-\d{2}-\d{2}$/.test(bd)||isNaN(d)||d.getUTCFullYear()<now-110||d.getUTCFullYear()>now-14||d.toISOString().slice(0,10)!==bd)
        return res.status(400).json({ok:false,error:'Проверьте дату рождения'});
    }
    if(r.role==='admin'){
      const db=store.load(),st=db.settings||={};
      const profile=st.adminProfile||={};
      try {Object.assign(profile,profiles.changes(b,profile,true))}catch(e){return res.status(400).json({ok:false,error:e.message})}
      if(b.birthday!=null)profile.birthday=String(b.birthday);
      if(b.skin!=null)st.adminSkin=String(b.skin);
      store.save(db);
      return res.json({ok:true,item:{name:profile.name||r.name,birthday:profile.birthday||'',skin:st.adminSkin||'classic'}});
    }
    if (r.role !== 'client') return res.status(401).json({ ok: false, error: 'Войдите' });
    const db = store.load(); const u = {...db.users.find(x => x.id === r.uid)};
    try {Object.assign(u,profiles.changes(b,u,false))}catch(e){return res.status(400).json({ok:false,error:e.message})}
    if (b.skin != null) u.skin = String(b.skin);
    if (b.birthday != null) u.birthday=String(b.birthday);
    if (b.email != null && str(b.email, 120).toLowerCase() !== u.email) {
      const email = str(b.email, 120).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ ok: false, error: 'Некорректная почта' });
      if (!verifyHash(String(b.currentPassword || ''), u.hash)) return res.status(403).json({ ok: false, error: 'Для смены логина введите текущий пароль' });
      if (db.users.some(x => x.email === email)) return res.status(409).json({ ok: false, error: 'Эта почта уже занята' });
      u.email = email;
    }
    Object.assign(db.users.find(x=>x.id===r.uid),u);
    store.save(db); log(req,'profile',{uid:r.uid,result:'Профиль обновлён'});
    res.json({ ok: true, item: publicUser(u) });
  });
  // поздравление с днём рождения: один раз в год, в Telegram (если привязан), после 10:00 по Москве
  function birthdays() {
    try {
      const msk = new Date(Date.now() + 3 * 3600 * 1000), md = msk.toISOString().slice(5, 10), year = msk.getUTCFullYear();
      if (msk.getUTCHours() < 10 || !tg.ready()) return;
      const db = store.load(); let changed = false;
      for (const u of db.users || []) {
        if (!u.birthday || u.birthday.slice(5) !== md || u.bdGreeted === year || !u.tgChatId || u.active === false) continue;
        u.bdGreeted = year; changed = true;
        const first = String(u.name || '').trim().split(/\s+/)[0];
        tg.send(u.tgChatId, (first ? first + ', с' : 'С') + ' днём рождения! Команда IOMASTAVKA желает здоровья, удачных сделок и чтобы все грузы приходили вовремя.').catch(() => {});
      }
      if (changed) store.save(db);
    } catch {}
  }
  if (!process.env.IOMA_NO_SEED) { const t = setInterval(birthdays, 60 * 60 * 1000); if (t.unref) t.unref(); setTimeout(birthdays, 60 * 1000).unref?.(); }
  // envAdminCheck подставляет server.js (пароль из ADMIN_PASSWORD_HASH)
  let envAdminCheck = () => false;
  app.post('/api/account/password', (req, res) => {
    const r = roleOf(req); const b = req.body || {};
    if (!okPw(b.next)) return res.status(400).json({ ok: false, error: 'Новый пароль — от 8 символов' });
    const db = store.load(); db.settings = db.settings || {};
    if (r.role === 'admin') {
      if (!adminPasswordOk(String(b.current || ''), envAdminCheck)) return res.status(403).json({ ok: false, error: 'Текущий пароль неверный' });
      db.settings.adminSv=(db.settings.adminSv||0)+1; db.settings.adminHash = hashPassword(b.next); store.save(db); opts.renewAdmin?.(res,db.settings.adminSv); return res.json({ ok: true });
    }
    if (r.role !== 'client') return res.status(401).json({ ok: false, error: 'Войдите' });
    const u = db.users.find(x => x.id === r.uid);
    if (!verifyHash(String(b.current || ''), u.hash)) return res.status(403).json({ ok: false, error: 'Текущий пароль неверный' });
    u.hash = hashPassword(b.next); u.pwChangedAt = Date.now(); store.save(db); res.json({ ok: true });
  });
  const forgotLimiter = rateLimit ? rateLimit({ windowMs: 60 * 60 * 1000, max: 5, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'Слишком много попыток. Попробуйте позже.' } }) : (q, s, n) => n();
  // Адрес сайта для ссылок в письмах: тот, с которого пришёл запрос (превью или основной сайт),
  // но только если это наш домен — иначе подставной Host мог бы увести ссылку на чужой сайт.
  function siteOf(req) {
    const host = String(req.get('host') || '').toLowerCase();
    const allowed = /^[a-z0-9-]+\.onrender\.com$/.test(host) || /^localhost(:\d+)?$|^127\.0\.0\.1(:\d+)?$/.test(host) || (SITE && host === SITE.replace(/^https?:\/\//, ''));
    return allowed ? `${req.protocol}://${host}` : SITE;
  }
  function maskEmail(e) { const [u, d] = String(e).split('@'); return d ? (u.slice(0, 2) + '•••@' + d) : e; }
  async function adminTelegram(text) {
    const token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT_ID;
    if (!token || !chat) return false;
    try { const r = await fetch(`${tgBase()}/bot${token}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }), signal: AbortSignal.timeout(8000) }); return r.ok; } catch { return false; }
  }
  app.post('/api/password/forgot', forgotLimiter, async (req, res) => {
    const login = str(req.body && (req.body.email || req.body.login), 120).toLowerCase();
    if (!login) return res.status(400).json({ ok: false, error: 'Укажите почту, с которой входите' });
    log(req, 'forgot', { contact: login });
    const adminEmail = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const site = siteOf(req);
    // --- администратор: ссылка уходит в Telegram-бот (TELEGRAM_CHAT_ID) и на почту ADMIN_EMAIL
    if (login === 'admin' || (adminEmail && login === adminEmail)) {
      const token = crypto.randomBytes(24).toString('base64url');
      const db = store.load(); db.settings = db.settings || {}; db.settings.adminReset = { h: sha(token), exp: Date.now() + 30 * 60 * 1000 }; store.save(db);
      const text = `Восстановление пароля администратора iomastavka.\nНовый пароль можно задать по ссылке (действует 30 минут):\n${site}/#reset=${token}\n\nЕсли это были не вы — ничего не делайте, старый пароль продолжит работать.`;
      const tgOk = await adminTelegram(text);
      let mailOk = false; if (adminEmail && mail.enabled()) { try { await mail.send(adminEmail, 'Восстановление пароля администратора — iomastavka', text); mailOk = true; } catch (e) { console.error('admin reset mail:', e.message); } }
      if (!tgOk && !mailOk) {
        const miss = [!process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_CHAT_ID ? 'TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID' : 'Telegram не ответил', !adminEmail ? 'ADMIN_EMAIL' : (!mail.enabled() ? 'RESEND_API_KEY (или SMTP_URL)' : 'почтовый сервис не принял письмо')];
        return res.status(503).json({ ok: false, error: `Ссылку некуда отправить: в Render не хватает ${miss.join('; ')}. Запасной вход: добавьте в Render переменную ADMIN_PASSWORD — это и будет пароль администратора.` });
      }
      const where = [tgOk ? 'в Telegram-бот' : '', mailOk ? 'на почту ' + maskEmail(adminEmail) : ''].filter(Boolean).join(' и ');
      return res.json({ ok: true, message: `Ссылка для нового пароля отправлена ${where}. Она действует 30 минут.` });
    }
    // --- клиент
    const db = store.load(); const u = db.users.find(x => x.email === login && x.active !== false);
    if (!u) return res.status(404).json({ ok: false, error: 'Кабинет с такой почтой не найден. Проверьте почту или создайте кабинет.' });
    const token = crypto.randomBytes(24).toString('base64url');
    u.reset = { h: sha(token), exp: Date.now() + 30 * 60 * 1000 }; store.save(db);
    const sent = await tellUser(u, 'Восстановление пароля — iomastavka', `Ссылка для нового пароля (действует 30 минут):\n${site}/#reset=${token}\n\nЕсли вы не запрашивали восстановление, просто проигнорируйте это сообщение.`);
    if (sent.telegram || sent.email) {
      const where = [sent.telegram ? 'в Telegram' : '', sent.email ? 'на почту ' + maskEmail(u.email) : ''].filter(Boolean).join(' и ');
      return res.json({ ok: true, message: `Ссылка для нового пароля отправлена ${where}. Она действует 30 минут.` });
    }
    try { await notify(`Клиент ${u.name} (${u.email}) просит восстановить пароль. Выдайте новый в разделе «Работа → Клиенты».`); } catch {}
    res.json({ ok: true, message: 'Отправка писем пока не подключена, поэтому запрос передан менеджеру — он пришлёт вам новый пароль.' });
  });
  app.post('/api/password/reset', forgotLimiter, (req, res) => {
    const b = req.body || {}; if (!okPw(b.password)) return res.status(400).json({ ok: false, error: 'Новый пароль — от 8 символов' });
    const db = store.load(); const h = sha(String(b.token || ''));
    const ar = db.settings && db.settings.adminReset;
    if (ar && ar.h === h && ar.exp > Date.now()) { db.settings.adminSv=(db.settings.adminSv||0)+1; db.settings.adminHash = hashPassword(b.password); delete db.settings.adminReset; store.save(db); return res.json({ ok: true, role: 'admin' }); }
    const u = db.users.find(x => x.reset && x.reset.h === h && x.reset.exp > Date.now());
    if (!u) return res.status(400).json({ ok: false, error: 'Ссылка устарела. Запросите восстановление ещё раз.' });
    u.hash = hashPassword(b.password); delete u.reset; u.pwChangedAt = Date.now(); store.save(db); res.json({ ok: true });
  });

  // =====================================================================
  //  Telegram: привязка клиента к боту и уведомления
  // =====================================================================
  app.post('/api/account/telegram', async (req, res) => {
    const r = roleOf(req); if (r.role === 'guest') return res.status(401).json({ ok: false, error: 'Войдите' });
    if (!tg.ready()) return res.status(503).json({ ok: false, error: 'Telegram-бот ещё не подключён администратором' });
    if (r.role === 'admin') {
      const db = store.load(); db.settings = db.settings || {}; const code = crypto.randomBytes(12).toString('hex');
      db.settings.tgAdminLink = { h: sha(code), exp: Date.now() + 15 * 60 * 1000, name: r.name || 'Администратор' }; store.save(db);
      return res.json({ ok: true, url: `https://t.me/${await tg.username()}?start=${code}` });
    }
    const db = store.load(); const u = db.users.find(x => x.id === r.uid);
    const code = crypto.randomBytes(12).toString('hex'); u.tgLink = { h: sha(code), exp: Date.now() + 15 * 60 * 1000 }; store.save(db);
    res.json({ ok: true, url: `https://t.me/${await tg.username()}?start=${code}` });
  });
  // кабинет, созданный по ссылке из бота, сам подключается к чату
  // Кодовое слово — второй ключ администратора. Задаётся только здесь (не в чате с ИИ): нужен текущий пароль, хранится хэшем.
  app.post('/api/account/admin-code', need('admin'), (req, res) => {
    const b = req.body || {};
    if (!adminPasswordOk(String(b.password || ''), envAdminCheck)) return res.status(403).json({ ok: false, error: 'Текущий пароль неверный' });
    const db = store.load(); db.settings = db.settings || {};
    const code = String(b.code || '').trim().toLowerCase();
    if (b.remove) { delete db.settings.adminCodeHash; store.save(db); return res.json({ ok: true, code: false }); }
    if (code.length < 6) return res.status(400).json({ ok: false, error: 'Кодовое слово — не короче 6 символов' });
    if (code === String(b.password || '').trim().toLowerCase()) return res.status(400).json({ ok: false, error: 'Кодовое слово не должно совпадать с паролем' });
    db.settings.adminCodeHash = hashPassword(code); db.settings.adminSv = (db.settings.adminSv || 0) + 1; store.save(db);
    res.json({ ok: true, code: true, relogin: true });
  });
  app.post('/api/account/telegram/claim', need('client'), (req, res) => {
    const code = String((req.body || {}).code || '').toLowerCase(); if (!/^[a-f0-9]{24}$/.test(code)) return res.status(400).json({ ok: false, error: 'Неверная ссылка' });
    const c = tgBot.claim(code, req.who.uid); if (!c) return res.status(400).json({ ok: false, error: 'Ссылка устарела — нажмите «Создать аккаунт» в боте ещё раз' });
    tg.send(c.chat, `Готово, ${c.name}! Кабинет подключён: здесь ваши грузы, КП и статусы.`, tgBot.kb('client')).catch(() => {});
    res.json({ ok: true });
  });
  app.delete('/api/account/telegram', (req, res) => {
    const r = roleOf(req); if (r.role !== 'client') return res.status(401).json({ ok: false, error: 'Войдите' });
    const db = store.load(); const u = db.users.find(x => x.id === r.uid); delete u.tgChatId; store.save(db); res.json({ ok: true });
  });
  app.post('/api/telegram/webhook', async (req, res) => {
    const secret = tgSecret();
    if (!secret || req.get('x-telegram-bot-api-secret-token') !== secret) return res.status(401).end();
    res.json({ ok: true }); // Telegram ждёт быстрый ответ
    try { if (opts.guardTelegram && await opts.guardTelegram(req.body)) return; } catch (e) { console.error('guard tg', e.message); }
    // Отправка без исключений: заблокированный бот, сбой сети или 5xx Telegram не роняют процесс.
    const send = (chat, text, extra) => tg.send(chat, text, extra).catch(e => console.warn('telegram send:', String(e.message || e).slice(0, 200)));
    const notifyAll = t => { for (const c of [process.env.TELEGRAM_CHAT_ID].concat(((store.load().settings || {}).tgAdmins || []).map(a => a.chat)).filter(Boolean)) send(c, t); };
    // кнопки меню бота (callback «m:…»)
    try {
      const q = req.body && req.body.callback_query;
      if (q && /^m:/.test(String(q.data || '')) && q.message && q.message.chat) {
        tg.api('answerCallbackQuery', { callback_query_id: q.id }).catch(() => {});
        const pseudo = { chat: q.message.chat, from: q.from, text: '' };
        if (tgBot.who(q.message.chat.id).role !== 'admin' && crm2 && crm2.telegramAccess && !crm2.telegramAccess(pseudo)) return;
        const r = await tgBot.callback(q, notifyAll); if (r) await send(q.message.chat.id, r.text, r.extra);
        return;
      }
    } catch (e) { console.error('telegram menu', e.message); return; }
    try {
      const m = req.body && req.body.message; if (!m || !m.chat || (typeof m.text !== 'string' && !m.document && !(m.photo && m.photo.length))) return;
      const chat = m.chat.id, text = String(m.text || m.caption || '').trim();
      const db = store.load();
      const calcStart = text.match(/^\/start\s+calc_([a-z0-9]{6,24})$/i); // КП, рассчитанное роботом на сайте для гостя
      if (calcStart) { await LOGIST.tgStart(m, calcStart[1].toLowerCase()); return; }
      const start = text.match(/^\/start\s+([a-f0-9]{24})$/i);
      if (start) {
        // сотрудник или администратор подключает себя: полный доступ в боте
        const al = db.settings && db.settings.tgAdminLink;
        if (al && al.h === sha(start[1].toLowerCase()) && al.exp > Date.now()) {
          db.settings.tgAdmins = (db.settings.tgAdmins || []).filter(a => String(a.chat) !== String(chat)).concat([{ chat, name: al.name || 'Сотрудник', at: new Date().toISOString() }]);
          delete db.settings.tgAdminLink; store.save(db);
          return send(chat, `Готово, ${al.name || 'администратор'}! У вас полный доступ: сводка, сделки, задачи и любые вопросы по работе.`, tgBot.kb('admin'));
        }
        const u = db.users.find(x => x.tgLink && x.tgLink.h === sha(start[1].toLowerCase()) && x.tgLink.exp > Date.now());
        if (!u) return send(chat, 'Ссылка устарела. Откройте «Аккаунт» на сайте и нажмите «Подключить Telegram» ещё раз.');
        u.tgChatId = chat; delete u.tgLink; store.save(db);
        return send(chat, `Готово, ${u.name}! Сюда будут приходить ваши КП, статусы грузов и документы.\nОтключить: /stop`, tgBot.kb('client'));
      }
      const tnCmd = m.text ? TNV.parseCommand(text) : null;
      if (tnCmd) {
        const acc = crm2.telegramAccess(m); if (!acc) return;
        if (tnCmd.code.length !== 10) return send(chat, TNV.HELP);
        if (tnvedBotBusy(chat)) return send(chat, 'Слишком много проверок подряд — подождите минуту.');
        const t0 = Date.now(); let ans;
        try { ans = (await TNV.check(tnCmd, tnvedDeps)).report + '\n\nСправочно: ставки зависят от страны происхождения и условий поставки.'; }
        catch (e) { ans = '❌ ' + (e instanceof TNV.TnvedError ? e.message : 'Не удалось проверить код. Попробуйте позже.'); if (!(e instanceof TNV.TnvedError)) console.error('bot tnved', e.message); }
        try { crm2.botLog({ channel: 'telegram', user_id: acc.uid, username: acc.u.display_name || acc.u.username, q: text, a: ans, ms: Date.now() - t0 }); } catch {}
        return send(chat, ans);
      }
      if (/^\/stop/.test(text)) { const u = db.users.find(x => x.tgChatId === chat); if (u) { delete u.tgChatId; store.save(db); } return send(chat, 'Уведомления отключены.'); }
      // ответы по ролям: гость / клиент / администратор
      const notify = t => { for (const c of [process.env.TELEGRAM_CHAT_ID].concat(((store.load().settings || {}).tgAdmins || []).map(a => a.chat)).filter(Boolean)) send(c, t); };
      const rb = await tgBot.handle(m, notify);
      if (rb) return send(chat, rb.text, rb.extra);
      if (!/^\//.test(text)) {
        let ans = null;
        try { ans = await crm2.telegramMessage(m); } catch (e) { console.error('bot', e.message); ans = crm2.botFallback(); }
        if (ans === null) return; // бот выключен, пользователь заблокирован или не в белом списке
        if (ans) return send(chat, ans);
      }
      if (/^\/stop/.test(text)) { const u = db.users.find(x => x.tgChatId === chat); if (u) { delete u.tgChatId; store.save(db); } return send(chat, 'Уведомления отключены.'); }
      return send(chat, `Это бот iomastavka. Чтобы получать КП и статусы грузов, войдите на сайте ${SITE} → «Аккаунт» → «Подключить Telegram».\n\n${TNV.HELP}`);
    } catch (e) { console.error('telegram webhook', e.message); }
  });

  // Кнопка «Проверить уведомления» для администратора: шлёт тестовое сообщение и показывает результат.
  app.post('/api/account/test-notify', admin, async (req, res) => {
    const out = { telegram: { ok: false, info: '' }, bot: { ok: tg.ready(), info: '' }, email: { ok: false, info: '' } };
    const chat = process.env.TELEGRAM_CHAT_ID;
    if (!process.env.TELEGRAM_BOT_TOKEN) out.telegram.info = 'Нет TELEGRAM_BOT_TOKEN в Render';
    else if (!chat) out.telegram.info = 'Нет TELEGRAM_CHAT_ID в Render';
    else { try { await tg.send(chat, '✅ Проверка iomastavka: уведомления о заявках работают. ' + new Date().toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' })); out.telegram = { ok: true, info: 'Сообщение отправлено — проверьте Telegram' }; } catch (e) { out.telegram.info = 'Telegram ответил ошибкой: ' + e.message; } }
    if (tg.ready()) { try { out.bot.info = '@' + (await tg.username()); out.bot.ok = !!out.bot.info.slice(1); } catch (e) { out.bot = { ok: false, info: e.message }; } } else out.bot.info = 'Нет TELEGRAM_BOT_TOKEN';
    if (!process.env.TELEGRAM_WEBHOOK_SECRET) { out.bot.ok = false; out.bot.info += ' · нет TELEGRAM_WEBHOOK_SECRET — клиенты не смогут подключить бота'; }
    const to = str(req.body && req.body.email, 120) || process.env.ADMIN_EMAIL || '';
    if (!mail.enabled()) out.email.info = String(process.env.ENABLE_OUTBOUND_MAIL || '').trim().toLowerCase() !== 'true' ? 'Отправка выключена: добавьте ENABLE_OUTBOUND_MAIL=true в Render' : 'Нет RESEND_API_KEY (или SMTP_URL) в Render';
    else if (!to) out.email.info = 'Укажите почту для проверки';
    else { try { await mail.send(to, 'Проверка iomastavka', 'Письма с сайта работают.'); out.email = { ok: true, info: 'Письмо отправлено на ' + to + (mail.kind ? ' через ' + mail.kind() : '') }; } catch (e) { out.email.info = 'Ошибка почты: ' + e.message; } }
    res.json({ ok: true, ...out });
  });

  // =====================================================================
  //  Коммерческие предложения (КП): считаются на сервере, хранятся, по ссылке
  // =====================================================================
  const engine = opts.engine || (() => null);
  const quoteLimiter = rateLimit ? rateLimit({ windowMs: 60 * 60 * 1000, max: 40, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'Слишком много расчётов. Попробуйте позже.' } }) : (q, s, n) => n();
  const MODE_RU = { road: 'Авто', auto: 'Авто', rail: 'ЖД', sea: 'Море', air: 'Авиа', multimodal: 'Море + ЖД' };
  function publicQuote(q) {
    const { company, notes, source, ownerUid, guestEmail, baseRate, commission, historical, dealId, revision, ruleRevision, ...pub } = q; return pub;
  }
  function quoteText(q) {
    return `${q.number} · iomastavka\n${q.weightOnly?"Расчёт очень приблизительный (выполнен только по весу без учёта габаритов).\n":""}${q.assumedRoute?"Ставка ориентировочная, так как не указаны точные данные.\n":""}${q.scenario==="supply"?"Под ключ. Указана только перевозка. Итог согласует логист.\n":""}${q.from} → ${q.to}${q.mode ? ' · ' + (MODE_RU[q.mode] || q.mode) : ''}\n` +
      `${q.weight != null ? 'Вес ' + q.weight + ' кг' : ''}${q.volume ? ' · объём ' + q.volume + ' м³' : ''}\n` +
      `Ставка: ${Number(q.price).toLocaleString('ru-RU')}${q.maxPrice>q.price?'–'+q.maxPrice.toLocaleString('ru-RU'):''} ${q.currency}${q.transitDays ? ' · срок ' + q.transitDays + ' дн.' : ''}\n` +
      (q.calculation?.payments ? 'Пошлина, НДС и сбор по коду '+q.calculation.payments.code+' · '+q.calculation.payments.totalRub+' ₽ сверх ставки.\n' : 'Таможенные платежи не включены.\n') +
      (q.calculation?.currencySnapshot ? 'Курс ЦБ РФ на '+q.calculation.currencySnapshot.date+' · '+q.calculation.currencySnapshot.rates.USD+' ₽ за доллар.\n':'')+
      `${q.historical?'Предварительная стоимость, подтверждается менеджером.':'Действует до '+new Date(q.validUntil).toLocaleDateString('ru-RU')+'.'} Терминальные расходы в пункте прибытия уточняются.\n${SITE}/#kp=${q.id}`;
  }
  // ---------- сравнение видов транспорта (ориентир) ----------
  const EST = require('./estimate');
  const tariffs = () => EST.mergeTariffs((store.load().settings || {}).tariffs);
  const baseRate0 = (from, to, mode, container, points, historical=false) => { try { const b = engine({ from, to, mode, container, historical, ...points }); return b && b.mode === mode && (b._score || 0) >= 13 && /container/i.test(b.basis || 'container') ? b : null; } catch { return null; } };
  // Нет ставки из этого города Китая — берём ставку ближайшего пункта отправки из КП, доставка по Китаю до него ~500–700 $ (правило владельца)
  const PLACES = require('./places');
  const HUB_RU = Object.fromEntries(PLACES.catalog.filter(p=>p.hub).map(p=>[p.en,p.hub]));
  const HUBS = Object.keys(HUB_RU);
  const baseRate = (from, to, mode, container, points, historical=false) => {
    const point=PLACES.byId.get(points.fromId);
    const b = baseRate0(from, to, mode, container,points,historical); if (b) return b;
    if(point&&(point.lat==null||point.lon==null))return null;
    const c = point||PLACES.coords(from); if (!c || c.cc !== 'cn') return null;
    const km = h => { const x = PLACES.coords(h); return x ? Math.hypot(x.lat - c.lat, (x.lon - c.lon) * Math.cos(c.lat * Math.PI / 180)) * 111 : 1e9; };
    for (const h of HUBS.map(h => [h, km(h)]).filter(x => x[1] < 1800).sort((a, b) => a[1] - b[1])) {
      const r = baseRate0(h[0], to, mode, container,{toId:points.toId},historical);
      if (r) return { ...r, viaHub: HUB_RU[h[0]] || h[0], viaKm: Math.round(h[1]) };
    }
    return null;
  };
  function cargoErrors(b){
    const positive=v=>['number','string'].includes(typeof v)&&Number.isFinite(Number(v))&&Number(v)>0;
    const errors={};
    for(const key of ['from','to'])if(typeof b[key]!=='string'||!b[key].trim())errors[key]='Укажите город';
    if(!errors.from&&!errors.to&&b.from.trim().toLowerCase()===b.to.trim().toLowerCase())errors.to='Укажите другой город доставки';
    if(!positive(b.weight))errors.weight='Укажите вес в кг больше нуля';
    if(!(b.wizard===true&&b.weightOnly===true)&&!positive(b.volume))errors.volume='Укажите объём в м³ больше нуля';
    return errors;
  }
  function validateCargo(req,res,next){
    const b=req.body ||= {};
    if(Array.isArray(b)||typeof b!=='object'||['from','to'].some(k=>b[k]!=null&&typeof b[k]!=='string'))
      return res.status(400).json({ok:false,error:'Проверьте маршрут'});
    if (b.scenario!=null && (typeof b.scenario!=='string'||!Object.hasOwn(require('./customer-pricing').scenarios,b.scenario)))
      return res.status(400).json({ok:false,error:'Выберите вариант сотрудничества'});
    if(roleOf(req).role!=='admin'){delete b.internal;delete b.professional;}
    if (roleOf(req).role!=='admin' && ['delivery','clearance','marking','empty','outsideKm','terminalRub','margin'].some(k=>b[k]))
      return res.status(403).json({ok:false,error:'Эти параметры доступны логисту'});
    if (b.wizard === true) {
      const invalid = error => res.status(400).json({ok:false,error});
      if (!b.scenario || !['EXW','FCA','FOB','CIF','DAP','DDP'].includes(b.incoterms))
        return invalid('Проверьте схему работы и условия поставки');
      for (const key of ['from','to']) {
        if (!b[key]?.trim() && !b[key+'Id']) continue;
        const point = PLACES.byId.get(b[key+'Id']);
        if (point?.cc !== (key === 'from' ? 'cn' : 'ru')) return invalid('Выберите город из списка');
        b[key] = point.name;
      }
      if (b.weightOnly === true) {
        b.volume = Number(b.weight)/EST.DEFAULT_TARIFFS.assumedDensity;
        delete b.count;
        delete b.places;
        for (const key of ['length','width','height','unit']) delete b[key];
      } else {
        if (!Number.isSafeInteger(+b.count) || +b.count < 1) return invalid('Проверьте количество мест');
        b.places = +b.count;
      }
      if (['length','width','height'].some(k => b[k] != null)) {
        const dims = [b.length,b.width,b.height].map(Number);
        const scale = {mm:0.001,cm:0.01,m:1}[b.unit];
        if (!Number.isFinite(scale) || !dims.every(x => Number.isFinite(x) && x>0))
          return invalid('Проверьте габариты');
        b.volume = +(dims.reduce((v,x)=>v*x*scale,b.places)).toFixed(9);
      }
    } else {
      delete b.weightOnly;
      if(b.professional && [b.length,b.width,b.height].some(Boolean)){
        const scale={mm:0.001,cm:0.01,m:1}[b.unit], n=Number(b.count||b.places);
        if(!Number.isSafeInteger(n)||n<1||!scale||![b.length,b.width,b.height].every(x=>Number.isFinite(+x)&&+x>0))
          return res.status(400).json({ok:false,error:'Проверьте количество мест и все три размера.'});
        b.volume=+(n*b.length*b.width*b.height*scale**3).toFixed(9);b.places=n;
      }
    }
    if(b.scenario && !b.incoterms) b.incoterms='EXW';
    if(!b.from?.trim?.() || !b.to?.trim?.()){
      req.assumedRoute=true;
      if(!b.from?.trim?.()) b.from='Шанхай';
      if(!b.to?.trim?.()) b.to='Москва';
    }
    const errors=cargoErrors(b);
    if(Object.keys(errors).length)return res.status(400).json({ok:false,error:Object.values(errors).join('. '),errors});
    return next();
  }
  function runEstimate(b, usdRub, internal=false) {
    const errors=cargoErrors(b);
    if(Object.keys(errors).length)return {ok:false,error:Object.values(errors).join('. '),errors};
    const limits=tariffs();
    const review=require('./capacity').check(b,limits);
    if(review)return {ok:false,needsReview:true,error:review};
    const agents={};
    const lookup=(from,to,mode,container)=>{
      const ids={fromId:b.fromId,toId:b.toId};
      const rate=baseRate(from,to,mode,container,ids) || (internal && baseRate(from,to,mode,container,ids,true));
      if(!internal && b.professional!==true && rate?.publicTariff!==true)return null;
      if(rate) agents[{rail:'fcl_rail',auto:'ftl_auto',multimodal:'fcl_sea'}[mode]]=rate;
      return rate;
    };
    const result=EST.estimate({ explain:b.professional===true, equipment:b.equipment, weightOnly:b.weightOnly===true, transport: str(b.transport, 16), usdRub: usdRub || 0, incoterms: str(b.incoterms, 20), from: str(b.from, 120), to: str(b.to, 120), weight: num(b.weight), volume: num(b.volume), places: num(b.places), dangerClass: str(b.dangerClass,3), dangerous: b.dangerous === true || b.dangerous === 'true' || b.dangerous === '1' }, tariffs(), lookup);
    for(const o of result.options||[]) o.routeBasis=o.source!=='base'?'general':agents[o.kind]?.viaHub?'hub':'agent';
    if(internal) return result;
    const base=new Map((result.options||[]).map(x=>[x.kind,x.price]));
    const priced=require('./customer-pricing').price(result,b,usdRub,require('./handbook').commission(),agents,store.load().settings?.contract);
    if(b.professional===true && priced.ok)for(const o of priced.options){
      o.costUsd=base.get(o.kind);
      o.costFactors={commission:require('./handbook').commission(),terminalIncluded:!!agents[o.kind]?.terminalIncluded,
        agentPct:o.kind==='fcl_rail' && o.source==='base' && o.agentPct || 0,exw:o.exwFee||0};
      o.markupUsd=Math.round((o.breakdown[0].amount-o.costUsd)*100)/100;
      o.maxMarkupUsd=Math.round((o.breakdown[0].maxAmount-o.costUsd)*100)/100;
    }
    return priced;
  }
  const KIND_RU = { air: 'Авиа', ltl_auto: 'Авто, сборный', lcl_rail: 'ЖД, сборный', lcl_sea: 'Море + ЖД, сборный', fcl_rail: "ЖД, контейнер 40'", fcl_sea: "Море + ЖД, контейнер 40'", ftl_auto: 'Авто, машина целиком' };
  // Read-only document analysis for the public calculator. Never creates a lead
  // or sends documents to a manager before the user submits the universal form.
  if (upload) app.post('/api/documents/analyze', quoteLimiter, upload.array('files', 6), async (req, res) => {
    const files = (req.files || []).map(f => ({ name: Buffer.from(f.originalname, 'latin1').toString('utf8').slice(0, 160), mime: f.mimetype, buf: f.buffer }));
    if (!files.length || files.some(f => !DOC_EXT.test(f.name))) return res.status(400).json({ ok: false, error: 'Прикрепите PDF, Excel, Word или фото.' });
    if (files.reduce((n, f) => n + f.buf.length, 0) > 40 * 1024 * 1024) return res.status(413).json({ ok: false, error: 'Общий размер файлов — не более 40 МБ.' });
    let timer;
    try {
      const parsed = await Promise.race([docParse.analyze(files, opts.ai), new Promise(resolve => { timer = setTimeout(() => resolve({ ok: false, reason: 'timeout' }), 65000); })]);
      if(parsed.reason==='private')return res.status(422).json({ok:false,error:'Документ требует ручной проверки логистом.'});
      if (!parsed.ok || !parsed.data) {
        const totals = docParse.packingTotals(files);
        if (totals) return res.json({ok:true,analysisId:remember(req,files,{totals}),data:{totals,items:[],partial:true}});
        return res.status(422).json({ ok: false, error: parsed.reason === 'ai-off' ? 'Автоматический разбор временно недоступен. Введите параметры вручную или отправьте документы логисту.' : 'Не удалось надёжно разобрать документы. Введите параметры вручную или отправьте документы логисту.' });
      }
      const d = parsed.data;
      if(roleOf(req).role!=='admin' && require('./private-contacts').contains([d,parsed.summary]))return res.status(422).json({ok:false,error:'Проверьте документ вместе с логистом.'});
      res.json({ ok: true, analysisId:remember(req,files,d), data: { from: d.loadingCityRu || d.loading || '', to: d.destinationCityRu || '', incoterms: d.incoterms || '', currency: d.currency || '', dangerous: !!d.isDangerous, totals: d.totals || {}, items: (d.items || []).slice(0, 100).map(i => ({ name: i.name, qty: i.qty, total: i.total, hsHint: i.hsHint || '' })) }, summary: parsed.summary || '' });
    } finally { clearTimeout(timer); }
  });
  app.post('/api/estimate', quoteLimiter, validateCargo, async (req, res) => {
    let usd = 0, currencySnapshot = null; try { const rt = opts.rates ? await Promise.race([opts.rates(), new Promise(ok => setTimeout(() => ok(null), 2500))]) : null; usd = Number(rt && rt.rates && rt.rates.USD) || 0; if(rt && rt.date && usd>0)currencySnapshot={date:rt.date,rates:rt.rates,stale:!!rt.stale}; } catch {}
    const b = req.body || {}, points=PLACES.route(b);
    if(!points)return res.status(400).json({ok:false,error:'Проверьте пункт маршрута'});
    const isAdmin=roleOf(req).role==='admin';
    const r = runEstimate({...b,...points}, usd, isAdmin && b.internal===true);
    if(!b.internal)for(const o of r.options||[])o.version=offer.snapshot(b,o,currencySnapshot).version;
    Object.assign(r,{route:{from:b.from,to:b.to,...points},assumedRoute:!!req.assumedRoute,currencySnapshot,calculatedAt:new Date().toISOString()});if(isAdmin && b.internal===true)r.revision=require('./handbook').stamp();
    const src = { map: 'Карта на главной', calc: 'Калькулятор', home: 'Главная' }[String(b.source || '')] || 'Калькулятор';
    if (!r.ok) { log(req, 'calc', { from: str(b.from, 120), to: str(b.to, 120), weight: num(b.weight), volume: num(b.volume), places: num(b.places), result: 'Не посчитано: ' + (r.error || ''), source: src }); return res.status(400).json(r); }
    const best = r.options.find(o => o.kind === r.recommended) || r.options[0];
    const stats=store.load();stats.settings.estimates=(stats.settings.estimates||0)+1;store.save(stats);
    log(req, 'calc', { from: str(b.from, 120), to: str(b.to, 120), weight: r.weight, volume: r.volume, places: num(b.places), dangerous: !!r.dangerous,
      mode: best && best.mode, option: best && KIND_RU[best.kind], price: best && best.price, currency: 'USD', days: best && best.days.join('–'),
      result: r.options.map(o => `${KIND_RU[o.kind] || o.kind}: ${o.price} $ (${o.days.join('–')} дн.)`).join('; '), source: src });
    if(!isAdmin || b.internal!==true)for(const o of r.options){delete o.historical; if(o.source==='base')o.note='Предварительный расчёт перевозки';}
    for(const o of r.options){if(o.breakdown)continue;const local=Math.min(o.price,Math.max(0,Number(o.exwFee)||0));o.breakdown=[{label:'Перевозка (суммарный тариф)',amount:o.price-local}];if(local)o.breakdown.push({label:'Локальные расходы в Китае (EXW)',amount:local});}
    res.json(r);
  });
  app.get('/api/tariffs', admin, (req, res) => res.json({ ok: true, tariffs: tariffs(), defaults: EST.DEFAULT_TARIFFS }));
  app.put('/api/tariffs', admin, async (req, res) => {
    const input = req.body?.tariffs;
    if (!input || typeof input !== 'object' || Array.isArray(input)) return res.status(400).json({ok:false,error:'Проверьте тарифы'});
    const next = EST.mergeTariffs(input);
    for (const key of ['dc20','fcl_rail']) {
      for (const field of ['lengthMm','widthMm','heightMm','capM3','capKg']) {
        if (input[key]?.[field] != null && next[key][field] !== Number(input[key][field]))
          return res.status(400).json({ok:false,error:'Проверьте габариты и вместимость контейнера'});
      }
    }
    const db = store.load(); db.settings = db.settings || {}; db.settings.tariffs = next; await persist(db);
    res.json({ ok: true, tariffs: db.settings.tariffs });
  });

  app.post('/api/quotes', quoteLimiter, validateCargo, async (req, res) => {
    const b = req.body || {}; const who = roleOf(req);
    const points=PLACES.route(b);
    if(!points)return res.status(400).json({ok:false,error:'Проверьте пункт маршрута'});
    Object.assign(b,points);
    const from = str(b.from, 120), to = str(b.to, 120);
    if (!from || !to) return res.status(400).json({ ok: false, error: 'Укажите откуда и куда' });
    if((req.assumedRoute||b.wizard===true)&&!Object.hasOwn(EST.MODE,String(b.kind)))return res.status(400).json({ok:false,error:'Выберите вариант перевозки'});
    let best = null, calculation=null;
    if (b.kind && Object.hasOwn(EST.MODE,String(b.kind))) {
      // КП по выбранному варианту из сравнения — цена считается здесь же, на сервере
      const rt=await cbr(), usd=rt.rates?.USD||0;
      const e = runEstimate(b,usd,who.role==='admin' && b.internal===true);
      if(e.needsReview)return res.status(422).json(e);
      const o = e.ok && e.options.find(x => x.kind === b.kind);
      if (!o) return res.status(400).json({ ok: false, error: 'Этот вариант не подходит для такого груза — пересчитайте' });
      calculation=offer.snapshot(b,o,rt);
      if(b.version&&b.version!==calculation.version)return offer.changed(res,calculation);
      if(b.checkId){
        const dc=dutyChecks.get(b.checkId);
        if(who.role!=='admin'||!b.professional||!dc||dc.until<Date.now()||dc.scope!==analysisScope(req)||
          dc.key!==dutyKey({...b,net:b.net||''})||!usd||
          (dc.payments.ratesDate && dc.payments.ratesDate!==rt.date)||
          ['USD','CNY','EUR'].some(k=>dc.rates?.[k] && dc.rates[k]!==rt.rates[k]))
            return res.status(409).json({ok:false,error:'Повторите проверку таможенных платежей и курса перед сохранением.'});
        calculation.payments=dc.payments;
      }
      const NAMES = { air: 'Авиа', ltl_auto: 'Авто, сборный груз', lcl_rail: 'ЖД, сборный груз', lcl_sea: 'Море + ЖД, сборный груз', fcl_rail: 'ЖД, контейнер 40\'', ftl_auto: 'Авто, машина целиком', fcl_sea:'Море + ЖД, контейнер 40′' };
      best = { rate: o.price, maxPrice:o.maxPrice, breakdown:o.breakdown, currency: 'USD', mode: o.mode, transitDays: o.days.join('–'), basis: NAMES[o.kind], container: o.kind.startsWith('fcl_') ? '40HC' : o.kind==='ftl_auto'?'Фура':'', company: o.source === 'base' ? 'база ставок' : 'ориентир по рынку', historical:!!o.historical, notes: [o.historical?'Ориентировочно по прошлому периоду':'',o.note, e.assumedVolume ? 'Объём не указан, расчётный объём ' + e.volume + ' м³.' : '', e.dangerous ? 'Опасный груз — с надбавкой.' : ''].filter(Boolean).join(' '), _noCommission: true };
    } else if(who.role==='admin') best = await engine({ ...points,from, to, mode: str(b.mode, 20), distance: num(b.distance) });
    if (!best || !Number.isFinite(Number(best.rate))) return res.status(404).json({ ok: false, error: 'В базе нет ставки для этого маршрута — оставьте заявку, посчитаем вручную' });
    const now = Date.now(); const id = newId(8);
    const chinese = !best._noCommission && /中国|china|chinese|\.cn$/i.test(`${best.company || ''} ${best.source || ''} ${best.notes || ''}`);
    const base = Number(best.rate), commission = chinese ? Math.round(base * 0.05 * 100) / 100 : 0;
    const q = {
      ...points, calculation,ruleRevision:require('./handbook').stamp(),revision:require('./handbook').version(),id, number: 'КП-' + new Date(now).toISOString().slice(2, 10).replace(/-/g, '') + '-' + id.slice(0, 4).toUpperCase(),
      createdAt: new Date(now).toISOString(), validUntil: new Date(now + 7 * 864e5).toISOString(),
      from, to, mode: best.mode || str(b.mode, 20), weight: num(b.weight), volume: num(b.volume), places: num(b.places), incoterms: str(b.incoterms, 10),
      weightOnly:b.weightOnly===true, scenario:b.scenario||'freight', maxPrice:best.maxPrice, breakdown:best.breakdown, assumedRoute:!!req.assumedRoute, price: Math.round((base + commission) * 100) / 100, baseRate: base, commission, currency: str(best.currency || 'USD', 5).toUpperCase(),
      transitDays: str(best.transitDays, 20), basis: str(best.basis, 40), container: str(best.container, 40),
      historical:!!best.historical, company: str(best.company, 120), notes: str(best.notes, 600), ownerUid: who.role === 'client' ? who.uid : null,
    };
    const db = store.load(); db.quotes = db.quotes || []; db.quotes.unshift(q); db.quotes = db.quotes.slice(0, 5000);
    if (who.role === 'admin' && b.dealId) { const deal = (db.deals || []).find(x => x.id === str(b.dealId, 40)); if (deal) { q.dealId = deal.id; deal.activity = deal.activity || []; deal.activity.push({ id: newId(4), at: q.createdAt, type: 'quote', by: 'Администратор', text: `${q.number}: ${q.price} ${q.currency}${q.basis ? ' · ' + q.basis : ''}${q.transitDays ? ' · ' + q.transitDays + ' дн.' : ''}` }); deal.updatedAt = q.createdAt; if (['Новая заявка', 'Запрос', 'Расчёт'].includes(deal.stage)) deal.stage = 'КП отправлено'; } }
    if(q.dealId){const deal=db.deals.find(x=>x.id===q.dealId);if(deal)require('./workflow').advance(db,deal)}
    await persist(db);
    let delivered = { telegram: false, email: false };
    if (who.role === 'client') {
      const u = db.users.find(x => x.id === who.uid);
      delivered = await tellUser(u, `${q.number} — коммерческое предложение iomastavka`, quoteText(q));
      try { await notify(`Клиент ${u.name} посчитал ${q.number}: ${q.from} → ${q.to}, ${q.price} ${q.currency}`); } catch {}
    } else if (b.email && mail.enabled() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str(b.email, 120))) {
      q.guestEmail = str(b.email, 120).toLowerCase();
      try { await mail.send(q.guestEmail, `${q.number} — расчёт доставки iomastavka`, quoteText(q)); delivered.email = true; } catch {}
    }
    store.save(db);
    log(req, 'quote', { number: q.number, from: q.from, to: q.to, mode: q.mode, weight: q.weight, volume: q.volume, places: q.places, option: q.basis, price: q.price, currency: q.currency, days: q.transitDays, email: q.guestEmail || undefined, result: [delivered.telegram ? 'отправлено в Telegram' : '', delivered.email ? 'отправлено на почту' : ''].filter(Boolean).join(', ') });
    res.json({ ok: true, quote: publicQuote(q), delivered });
  });
  app.get('/api/quotes/:id', (req, res) => {
    if (!/^[a-f0-9]{16}$/.test(req.params.id)) return res.status(404).json({ ok: false, error: 'КП не найдено' });
    const q = (store.load().quotes || []).find(x => x.id === req.params.id);
    if (!q) return res.status(404).json({ ok: false, error: 'КП не найдено' });
    const who = roleOf(req);
    res.json({ ok: true, quote: who.role === 'admin' ? q : publicQuote(q) });
  });
  app.get('/api/my/quotes', need('client'), (req, res) => res.json({ ok: true, items: (store.load().quotes || []).filter(q => q.ownerUid === req.who.uid).slice(0, 200).map(publicQuote) }));
  app.get('/api/quotes', admin, (req, res) => { const db = store.load(); const by = {}; db.users.forEach(u => { by[u.id] = u.name; }); res.json({ ok: true, items: (db.quotes || []).slice(0, 500).map(q => ({ ...q, ownerName: q.ownerUid ? by[q.ownerUid] || 'клиент удалён' : 'гость' })) }); });

  // Клиенту — уведомление при смене статуса и новых документах
  const ST_RU = { new: 'Оформлен', pickup: 'Забран у поставщика', transit: 'В пути', border: 'На границе', customs: 'Таможня', delivery: 'Доставка по РФ', done: 'Доставлен' };
  function shipmentNotice(s, what) {
    const u = store.load().users.find(x => x.id === s.clientId); if (!u) return;
    if(u?.shipmentAlerts===false)return;
    tellUser(u, `Груз ${s.number}: ${what}`, `Груз ${s.number} (${s.from || '—'} → ${s.to || '—'})\n${what}\n${SITE}/#cabinet`).catch(() => {});
  }


  function findClient(email, password) {
    const u = store.load().users.find(x => x.email === String(email || '').trim().toLowerCase() && x.active !== false);
    if (!u) { hashPassword('timing-equaliser'); return null; }
    return verifyHash(password, u.hash) ? u : null;
  }

  // Самостоятельная регистрация клиента (кабинет создаётся сразу, менеджер получает уведомление).
  async function registerClient(b) {
    const email = str(b.email, 120).toLowerCase(), name = str(b.name, 80), company = str(b.company, 120), phone = str(b.phone, 40);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Укажите корректную почту', status: 400 };
    if (!name) return { error: 'Укажите имя', status: 400 };
    if (!okPw(b.password)) return { error: 'Пароль — от 8 символов', status: 400 };
    const db = store.load();
    if (db.users.some(u => u.email === email)) return { error: 'Кабинет с этой почтой уже есть. Войдите или восстановите пароль.', status: 409 };
    const u = { id: newId(), email, name, company, phone, hash: hashPassword(b.password), active: true, self: true, createdAt: new Date().toISOString() };
    db.users.push(u); store.save(db);
    try { await notify(`Новый клиент зарегистрировался на сайте\n${name} · ${email}${company ? '\n' + company : ''}${phone ? '\n' + phone : ''}`); } catch {}
    return { user: u };
  }
  return { runEstimate: (b, usd) => runEstimate(b, usd, true), verifyHash, roleOf, need, admin, findClient, registerClient, store, journal, log, crm, crm2, tnved, adminPasswordOk: pw => adminPasswordOk(pw, envAdminCheck), setEnvAdminCheck: f => { envAdminCheck = f; }, tg, mail, tellUser: (u, s2, t) => tellUser(u, s2, t) };
}


// Адрес Telegram API. Подменяется только в автопроверке (тестовый Telegram на localhost).
function tgBase() {
  const b = String(process.env.TELEGRAM_API_BASE || '').replace(/\/+$/, '');
  return /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(b) ? b : 'https://api.telegram.org';
}
// Секрет вебхука: из TELEGRAM_WEBHOOK_SECRET, а если его нет — выводится из токена бота (вручную задавать не нужно)
function tgSecret() {
  if (process.env.TELEGRAM_WEBHOOK_SECRET) return process.env.TELEGRAM_WEBHOOK_SECRET;
  const t = process.env.TELEGRAM_BOT_TOKEN; return t ? crypto.createHash('sha256').update('tgwh:' + t + ':' + (process.env.SESSION_SECRET || '')).digest('hex').slice(0, 48) : '';
}
function telegram() {
  const token = process.env.TELEGRAM_BOT_TOKEN; let name = process.env.TELEGRAM_BOT_USERNAME || '';
  async function call(method, body) {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 8000);
    try { const r = await fetch(`${tgBase()}/bot${token}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}), signal: ctrl.signal }); return r.json(); }
    finally { clearTimeout(t); }
  }
  return {
    ready: () => !!token,
    send: async (chat, text, extra) => { if (!token) throw new Error('no bot'); const r = await call('sendMessage', Object.assign({ chat_id: chat, text: String(text).slice(0, 3900), disable_web_page_preview: true }, extra || {})); if (!r.ok) throw new Error(r.description || 'telegram'); },
    username: async () => { if (!name && token) { const r = await call('getMe'); name = r.result && r.result.username || ''; } return name; },
    setWebhook: async (url, secret) => call('setWebhook', { url, secret_token: secret, allowed_updates: ['message', 'callback_query'] }),
    api: (method, body) => call(method, body),
    // файл в чат: КП, резервная копия и т. п. (до 50 МБ)
    sendDocument: async (chat, buf, filename, caption) => {
      if (!token) throw new Error('no bot');
      const fd = new FormData(); fd.append('chat_id', String(chat)); if (caption) fd.append('caption', String(caption).slice(0, 1000));
      fd.append('document', new Blob([buf]), filename);
      const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 60000);
      try { const r = await fetch(`${tgBase()}/bot${token}/sendDocument`, { method: 'POST', body: fd, signal: ctrl.signal }); const d = await r.json().catch(() => ({})); if (!d.ok) throw new Error(d.description || 'Telegram не принял файл'); return d; }
      finally { clearTimeout(t); }
    },
    // файл из чата (до 20 МБ — ограничение Telegram для ботов)
    download: async (fileId) => {
      const r = await call('getFile', { file_id: fileId }); if (!r.ok || !r.result || !r.result.file_path) throw new Error((r && r.description) || 'Файл не получен');
      const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 30000);
      try { const f = await fetch(`${tgBase()}/file/bot${token}/${r.result.file_path}`, { signal: ctrl.signal }); if (!f.ok) throw new Error('Файл не скачался'); return Buffer.from(await f.arrayBuffer()); }
      finally { clearTimeout(t); }
    },
  };
}
function mailer() {
  // Письма: Resend (RESEND_API_KEY + RESEND_FROM) или любой SMTP (SMTP_URL + MAIL_FROM).
  let tr = null;
  const resendKey = () => process.env.RESEND_API_KEY;
  function transport() {
    if (tr || !process.env.SMTP_URL) return tr;
    try { tr = require('nodemailer').createTransport(process.env.SMTP_URL); } catch (e) { console.error('nodemailer:', e.message); }
    return tr;
  }
  // Внешняя почта выключена, пока в Render не задано ENABLE_OUTBOUND_MAIL=true (даже при наличии RESEND_API_KEY / SMTP_URL):
  // запросы ставок и КП формируются черновиками, наружу ничего не уходит.
  const allowed = () => String(process.env.ENABLE_OUTBOUND_MAIL || '').trim().toLowerCase() === 'true';
  return {
    enabled: () => allowed() && !!(resendKey() || transport()),
    kind: () => (!allowed() ? '' : resendKey() ? 'Resend' : transport() ? 'SMTP' : ''),
    send: async (to, subject, text, attachments) => {
      if (!allowed()) throw new Error('Отправка писем выключена: нет ENABLE_OUTBOUND_MAIL=true в Render');
      if (resendKey()) {
        const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 10000);
        try {
          const r = await fetch('https://api.resend.com/emails', { method: 'POST', signal: ctrl.signal, headers: { Authorization: 'Bearer ' + resendKey(), 'Content-Type': 'application/json' },
            body: JSON.stringify({ from: process.env.RESEND_FROM || process.env.MAIL_FROM || 'iomastavka <onboarding@resend.dev>', to: [to], subject, text, ...(attachments && attachments.length ? { attachments: attachments.map(a => ({ filename: a.filename, content: Buffer.from(a.content).toString('base64') })) } : {}) }) });
          if (!r.ok) throw new Error('Resend ' + r.status + ' ' + (await r.text().catch(() => '')).slice(0, 200));
          return;
        } finally { clearTimeout(t); }
      }
      const t = transport(); if (!t) throw new Error('mail off');
      await t.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_FROM, to, subject, text, attachments: (attachments || []).map(a => ({ filename: a.filename, content: a.content })) });
    },
  };
}

async function telegramNotify(text) {
  const token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return;
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 5000);
  try {
    const response = await fetch(`${tgBase()}/bot${token}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text: text.slice(0, 3900), disable_web_page_preview: true }), signal: ctrl.signal });
    if (!response.ok) console.warn('Telegram: уведомление не принято, HTTP',response.status);
  } finally { clearTimeout(t); }
}

module.exports = { tgSecret, setup, createStore, hashPassword, verifyHash, publicShipment, STATUSES, telegram, mailer };
