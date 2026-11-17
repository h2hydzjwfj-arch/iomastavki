'use strict';
// IOMASTAVKA — операционка по контейнерам и ежедневные задачи:
// • дислокация от агента → груз (по номеру контейнера в поле «Контейнер или рейс»): сколько км осталось, когда прибудет,
//   на подходе и по прибытии — сообщение клиенту во все его каналы;
// • простой на станции: бесплатные дни хранения, напоминания клиенту и вам до того, как пойдут деньги;
// • ставки агентов: сравнение по маршруту и напоминания об истекающих;
// • резервная копия всех данных — каждый день в Telegram администратора (и на почту, если она настроена).
const zlib = require('zlib');

const DAY = 864e5;
const CONT = /\b([A-Z]{3}[UJZ]\s?\d{6}\s?\d)\b/g;
const norm = s => String(s || '').toUpperCase().replace(/\s+/g, '');
const ymd = d => new Date(d).toISOString().slice(0, 10);
const msk = () => new Date(Date.now() + 3 * 3600e3); // часы и дата по Москве
const todayMsk = () => msk().toISOString().slice(0, 10);
const ru = d => { const x = new Date(d + (String(d).length === 10 ? 'T12:00:00Z' : '')); return x.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Europe/Moscow' }); };
const ruShort = d => new Date(d + 'T12:00:00Z').toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', timeZone: 'Europe/Moscow' });
const money = v => Math.round(Number(v) || 0).toLocaleString('ru-RU').replace(/[\u00a0\u202f]/g, ' ');
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const range = (a, b) => { const A = new Date(a + 'T12:00:00Z'), Bd = new Date(b + 'T12:00:00Z'); if (a === b) return ru(a); return A.getUTCMonth() === Bd.getUTCMonth() ? A.getUTCDate() + '–' + Bd.getUTCDate() + ' ' + MONTHS[Bd.getUTCMonth()] : ru(a) + ' – ' + ru(b); };

// ---------- дислокация ----------
// Понимает текст письма/сообщения и строки Excel: в строке с номером контейнера ищем «… км», станцию и дату.
function parseDisloc(text) {
  const lines = String(text || '').split(/\r?\n/), out = new Map();
  const NUM = /(\d{1,2}[\s\u00a0]\d{3}|\d{1,5})(?:[.,]\d+)?\s*(?:км|km)(?![а-яёa-z])/i;
  lines.forEach((line, i) => {
    const conts = [...line.matchAll(CONT)].map(m => norm(m[1])); if (!conts.length) return;
    const tail = []; for (let j = i + 1; j < Math.min(lines.length, i + 3); j++) { if (CONT.test(lines[j])) { CONT.lastIndex = 0; break; } CONT.lastIndex = 0; tail.push(lines[j]); }
    const ctx = [line].concat(tail).join(' ');
    const mk = ctx.match(NUM) || ctx.match(/(?:осталось|расстояние|до (?:станции )?назначения|остаток)[^\d]{0,30}(\d[\d\s ]{0,6})/i);
    const km = mk ? Number(String(mk[1]).replace(/[\s ]/g, '')) : null;
    const ms = ctx.match(/(?:ст\.|станци[яи]|станция операции)\s*[:\-]?\s*([А-ЯЁA-Z][А-ЯЁа-яёA-Za-z\-\s]{2,40}?)(?=[,;|\t]|\s{2}|\s\d|$)/);
    const md = ctx.match(/\b(\d{2})[.\/](\d{2})[.\/](\d{2,4})\b/);
    const arrived = /прибыл|на станции назначения|выгружен|раскредит/i.test(ctx) && !/не прибыл/i.test(ctx);
    for (const c of conts) if (!out.has(c)) out.set(c, { container: c, km: Number.isFinite(km) ? km : null, station: ms ? ms[1].trim() : '', date: md ? (md[3].length === 2 ? '20' + md[3] : md[3]) + '-' + md[2] + '-' + md[1] : '', arrived: arrived || km === 0 });
  });
  return [...out.values()];
}

function storage(s, today) {
  if (!s.arrivedAt || !/^\d{4}-\d\d-\d\d$/.test(s.arrivedAt)) return null;
  const free = Number(s.freeDays), end = s.pickedAt && /^\d{4}-\d\d-\d\d$/.test(s.pickedAt) ? s.pickedAt : (today || todayMsk());
  const days = Math.round((new Date(end + 'T12:00:00Z') - new Date(s.arrivedAt + 'T12:00:00Z')) / DAY) + 1; // день прибытия — первый
  if (!Number.isFinite(free) || free < 0) return { arrivedAt: s.arrivedAt, days, freeUntil: null, left: null, overdue: 0, cost: 0, picked: !!s.pickedAt };
  const freeUntil = ymd(new Date(s.arrivedAt + 'T12:00:00Z').getTime() + (free - 1) * DAY);
  const overdue = Math.max(0, days - free), left = s.pickedAt ? null : Math.max(0, free - days);
  return { arrivedAt: s.arrivedAt, days, freeUntil, left, overdue, cost: overdue * (Number(s.storageRate) || 0), rate: Number(s.storageRate) || 0, picked: !!s.pickedAt };
}

function make(ctx) {
  const { store, tg, mail, tellUser, rateDb, rateMatch, SITE } = ctx;
  const S = () => { const d = store.load(); d.settings = d.settings || {}; return d; };
  const cfg = d => Object.assign({ nearKm: 4000, kmDayMin: 550, kmDayMax: 800 }, d.settings.opsCfg || {});
  const owner = () => process.env.TELEGRAM_CHAT_ID || '';
  const toAdmin = async (text, doc) => { const out = []; if (owner() && tg.ready()) { try { doc ? await tg.sendDocument(owner(), doc.buf, doc.name, text) : await tg.send(owner(), text); out.push('telegram'); } catch (e) { console.warn('ops tg:', e.message); } } return out; };

  async function applyDisloc(text, by) {
    const items = parseDisloc(text), d = S(), c = cfg(d), today = todayMsk(), report = [], notices = [];
    if (!items.length) return { ok: false, report: ['Не нашёл номеров контейнеров (формат: 4 буквы и 7 цифр, например TGHU1234567).'] };
    for (const it of items) {
      const s = d.shipments.find(x => norm(x.trackNo).includes(it.container));
      if (!s) { report.push(`❔ ${it.container}: нет груза с этим контейнером — впишите номер в карточку груза («Контейнер или рейс»)`); continue; }
      const cu = d.users.find(u => u.id === s.clientId);
      s.events = s.events || [];
      if (it.km != null) {
        s.kmLeft = it.km; s.dislocAt = it.date || today; if (it.station) s.dislocStation = it.station;
        const base = new Date((it.date || today) + 'T12:00:00Z').getTime();
        s.etaFrom = ymd(base + Math.ceil(it.km / c.kmDayMax) * DAY); s.etaTo = ymd(base + Math.ceil(it.km / c.kmDayMin) * DAY);
        if (it.km > 0) s.events.push({ status: s.status, note: `Дислокация${it.station ? ': ст. ' + it.station : ''}, до станции назначения ~${money(it.km)} км, прибытие ориентировочно ${range(s.etaFrom, s.etaTo)}`, date: new Date().toISOString() });
      }
      let line = `✅ ${it.container} → груз № ${s.number}${cu ? ' (' + cu.name + ')' : ''}: ` + (it.km != null ? `~${money(it.km)} км${it.station ? ', ст. ' + it.station : ''}, прибытие ${s.etaFrom ? range(s.etaFrom, s.etaTo) : '—'}` : 'обновлено');
      if (it.arrived && !s.arrivedAt) {
        s.arrivedAt = it.date || today; s.kmLeft = 0; const st = storage(s, today);
        s.events.push({ status: s.status, note: `Контейнер прибыл на станцию назначения${it.station ? ' ' + it.station : ''}` + (st && st.freeUntil ? `. Бесплатное хранение по ${ru(st.freeUntil)}` : ''), date: new Date().toISOString() });
        notices.push({ u: cu, subject: `Контейнер ${it.container} прибыл`, text: `Контейнер ${it.container} (груз № ${s.number}) прибыл на станцию назначения${it.station ? ' ' + it.station : ''}.` + (st && st.freeUntil ? ` Бесплатное хранение — по ${ru(st.freeUntil)} включительно, дальше начисляется простой.` : '') + ` Пожалуйста, завершите таможенное оформление — машину на вывоз подадим мы.\n\nIOMASTAVKA · ${SITE}/kabinet` });
        line += ' · прибыл, отсчёт хранения пошёл';
      } else if (it.km != null && it.km > 0 && it.km <= c.nearKm && !s.nearSent) {
        s.nearSent = today;
        notices.push({ u: cu, subject: `Контейнер ${it.container} подходит`, text: `Контейнер ${it.container} (груз № ${s.number}) подходит: до станции назначения осталось около ${money(it.km)} км, прибытие ориентировочно ${range(s.etaFrom, s.etaTo)}.\n\nПожалуйста, запланируйте таможенное оформление, чтобы контейнер не простаивал. Машину на вывоз подадим мы — пришлите адрес выгрузки и контакт на складе.\n\nIOMASTAVKA · ${SITE}/kabinet` });
        line += ' · клиенту отправлено «подходит»';
      }
      s.updatedAt = new Date().toISOString(); report.push(line);
    }
    store.save(d);
    for (const n of notices) { const r = n.u && tellUser ? await tellUser(n.u, n.subject, n.text) : {}; const idx = report.findIndex(l => l.includes(n.subject.split(' ')[1])); if (idx >= 0 && !(r.telegram || r.email)) report[idx] += ' (у клиента не подключены Telegram и почта — сообщите сами)'; }
    return { ok: true, items, report };
  }

  // ---------- ежедневные задачи ----------
  async function storageReminders(force) {
    const d = S(), today = todayMsk(), admin = [];
    for (const s of d.shipments) {
      if (s.stage === 'done' || s.pickedAt) continue; const st = storage(s, today); if (!st || st.freeUntil == null) continue;
      s.storageSent = s.storageSent || {}; if (s.storageSent[today] && !force) continue;
      const cu = d.users.find(u => u.id === s.clientId), c = norm(s.trackNo) || '№ ' + s.number;
      let text = '';
      if (st.left === 1) text = `Завтра (${ru(st.freeUntil)}) заканчивается бесплатное хранение контейнера ${c}. С ${ru(ymd(new Date(st.freeUntil + 'T12:00:00Z').getTime() + DAY))} начнётся простой${st.rate ? ' — ' + money(st.rate) + ' ₽ в сутки' : ''}. Пожалуйста, завершите оформление, чтобы мы успели вывезти.`;
      else if (st.left === 0 && !st.overdue) text = `Сегодня последний день бесплатного хранения контейнера ${c}. С завтрашнего дня начнётся простой${st.rate ? ' — ' + money(st.rate) + ' ₽ в сутки' : ''}.`;
      else if (st.overdue > 0) text = `Контейнер ${c} простаивает на станции ${st.overdue} ${st.overdue === 1 ? 'сутки' : 'суток'}${st.rate ? ' — уже около ' + money(st.cost) + ' ₽' : ''}. Каждый день добавляет расходы — давайте вывезем как можно скорее.`;
      if (!text) continue;
      s.storageSent[today] = true;
      const r = cu && tellUser ? await tellUser(cu, 'Хранение контейнера ' + c, text + `\n\nIOMASTAVKA · ${SITE}/kabinet`) : {};
      admin.push(`• ${c} (${cu ? cu.name : 'клиент'}): ${st.overdue ? 'простой ' + st.overdue + ' сут.' + (st.rate ? ', ~' + money(st.cost) + ' ₽' : '') : st.left === 0 ? 'сегодня последний бесплатный день' : 'завтра конец бесплатного хранения'}${r.telegram || r.email ? '' : ' — клиенту не ушло, нет каналов'}`);
    }
    store.save(d);
    if (admin.length) await toAdmin('⏱ Хранение на станции\n\n' + admin.join('\n'));
    return admin;
  }
  function rateCompare(from, to, mode) {
    const db = rateDb(), today = todayMsk();
    const list = db.records.filter(r => r.rate != null && Number.isFinite(Number(r.rate)) && (!from && !to ? true : rateMatch(r, from, to, mode || '')) && (!mode || !r.mode || r.mode === mode))
      .map(r => { const vu = /^\d{4}-\d\d-\d\d/.test(String(r.validUntil || '')) ? String(r.validUntil).slice(0, 10) : ''; return { company: r.company, from: r.from, to: r.to, mode: r.mode, basis: r.basis || 'shipment', container: r.container || '', rate: Number(r.rate), currency: r.currency || 'USD', transitDays: r.transitDays || '', validUntil: vu, expired: !!(vu && vu < today), daysLeft: vu ? Math.round((new Date(vu + 'T12:00:00Z') - new Date(today + 'T12:00:00Z')) / DAY) : null, incoterms: r.incoterms || '', notes: r.notes || '' }; });
    const groups = {};
    for (const r of list) { const k = r.basis + '|' + (r.basis === 'container' ? (r.container || '').replace(/\s+(COC|SOC)\b/i, ' $1').toUpperCase() : '') + '|' + r.currency; (groups[k] = groups[k] || []).push(r); }
    const out = Object.entries(groups).map(([k, rs]) => { rs.sort((a, b) => (a.expired - b.expired) || a.rate - b.rate); const best = rs.find(r => !r.expired); if (best) best.best = true; const [basis, cont, currency] = k.split('|'); return { basis, container: cont, currency, items: rs }; });
    return out.sort((a, b) => b.items.length - a.items.length);
  }
  async function rateExpiry(force) {
    const d = S(), today = todayMsk(); d.settings.jobs = d.settings.jobs || {};
    if (d.settings.jobs.rates === today && !force) return [];
    const soon = rateDb().records.filter(r => /^\d{4}-\d\d-\d\d/.test(String(r.validUntil || ''))).map(r => ({ r, left: Math.round((new Date(String(r.validUntil).slice(0, 10) + 'T12:00:00Z') - new Date(today + 'T12:00:00Z')) / DAY) })).filter(x => x.left >= 0 && x.left <= 3);
    d.settings.jobs.rates = today; store.save(d);
    if (soon.length) await toAdmin('📉 Скоро истекают ставки агентов\n\n' + soon.slice(0, 30).map(x => `• ${x.r.company}: ${x.r.from || '…'} → ${x.r.to || '…'}, ${money(x.r.rate)} ${x.r.currency || ''}${x.r.container ? ' (' + x.r.container + ')' : ''} — ${x.left === 0 ? 'сегодня последний день' : 'ещё ' + x.left + ' дн.'}`).join('\n') + '\n\nЗапросите новые ставки у агентов.');
    return soon;
  }
  function backupFile() {
    const d = store.load(), day = todayMsk();
    const buf = zlib.gzipSync(Buffer.from(JSON.stringify({ app: 'iomastavka', at: new Date().toISOString(), data: d }), 'utf8'));
    return { buf, name: `iomastavka-backup-${day}.json.gz`, size: buf.length };
  }
  async function backup(force) {
    const d = S(), today = todayMsk(); d.settings.jobs = d.settings.jobs || {};
    if (d.settings.jobs.backup === today && !force) return null;
    const f = backupFile(), sent = await toAdmin(`💾 Резервная копия данных сайта за ${ru(today)} (${Math.round(f.size / 1024)} КБ). Сделки, клиенты, грузы, агенты, настройки — всё в одном файле. Храните его: из него можно восстановить данные.`, f);
    const to = String(process.env.ADMIN_EMAIL || '').trim();
    if (to && mail.enabled()) { try { await mail.send(to, 'Резервная копия IOMASTAVKA ' + today, 'Резервная копия данных сайта во вложении.', [{ filename: f.name, content: f.buf }]); sent.push('email'); } catch (e) { console.warn('backup mail:', e.message); } }
    d.settings.jobs.backup = today; d.settings.jobs.backupSent = sent; store.save(d);
    return { name: f.name, size: f.size, sent };
  }
  // раз в 10 минут: что пора сделать по московскому времени
  function tick() {
    const h = msk().getUTCHours();
    if (h >= 3) backup().catch(e => console.warn('backup:', e.message));
    if (h >= 9) { const d = S(), t = todayMsk(); d.settings.jobs = d.settings.jobs || {}; if (d.settings.jobs.storage !== t) { d.settings.jobs.storage = t; store.save(d); storageReminders().catch(e => console.warn('storage:', e.message)); } rateExpiry().catch(e => console.warn('rates:', e.message)); }
  }
  function start() { setTimeout(tick, 60e3); setInterval(tick, 10 * 60e3); }
  return { parseDisloc, applyDisloc, storage, storageReminders, rateCompare, rateExpiry, backup, backupFile, start, tick };
}

function setup(app, ctx) {
  const O = make(ctx), { admin } = ctx;
  app.post('/api/ops/disloc', admin, async (req, res) => { try { const r = await O.applyDisloc(String((req.body || {}).text || '').slice(0, 200000)); res.json(Object.assign({ ok: true }, r)); } catch (e) { res.status(500).json({ ok: false, error: e.message }); } });
  app.get('/api/ops/rates/compare', admin, (req, res) => res.json({ ok: true, groups: O.rateCompare(String(req.query.from || ''), String(req.query.to || ''), String(req.query.mode || '')) }));
  app.post('/api/ops/backup', admin, async (req, res) => { try { res.json({ ok: true, result: await O.backup(true) }); } catch (e) { res.status(500).json({ ok: false, error: e.message }); } });
  app.get('/api/ops/backup.json.gz', admin, (req, res) => { const f = O.backupFile(); res.set('Content-Disposition', 'attachment; filename="' + f.name + '"'); res.type('application/gzip').send(f.buf); });
  app.post('/api/ops/storage/check', admin, async (req, res) => res.json({ ok: true, sent: await O.storageReminders(true) }));
  app.get('/api/ops/cfg', admin, (req, res) => res.json({ ok: true, cfg: Object.assign({ nearKm: 4000, kmDayMin: 550, kmDayMax: 800 }, (store => (store.load().settings || {}).opsCfg)(ctx.store) || {}) }));
  app.put('/api/ops/cfg', admin, (req, res) => {
    const b = req.body || {}, d = ctx.store.load(); d.settings = d.settings || {}; const c = Object.assign({ nearKm: 4000, kmDayMin: 550, kmDayMax: 800 }, d.settings.opsCfg || {});
    for (const k of ['nearKm', 'kmDayMin', 'kmDayMax']) if (b[k] != null && Number(b[k]) > 0) c[k] = Math.round(Number(b[k]));
    if (c.kmDayMin > c.kmDayMax) [c.kmDayMin, c.kmDayMax] = [c.kmDayMax, c.kmDayMin];
    d.settings.opsCfg = c; ctx.store.save(d); res.json({ ok: true, cfg: c });
  });
  return O;
}

module.exports = { setup, make, parseDisloc, storage };
