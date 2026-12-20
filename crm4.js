// IOMASTAVKA — после сделки: «Факт» (приходы и расходы по курсам оплаты и ДТ, долг клиента, прибыль компании),
// «Мои средства» (5% от прибыли компании по успешным сделкам) и ЭТрН (сценарий доставки и шаги в Контур.Диадоке).
// Всё — только для администратора; клиенту не показывается никогда.
'use strict';
const FACT = require('./fact');

function setup(app, ctx) {
  const { store, admin, str, newId } = ctx;
  const now = () => new Date().toISOString();
  const bad = (res, error, code = 400) => res.status(code).json({ ok: false, error });
  const who = req => (ctx.who && ctx.who(req)) || 'Менеджер';
  const db = () => { const d = store.load(); d.deals = d.deals || []; d.settings = d.settings || {}; return d; };
  const dealOf = (d, id) => d.deals.find(x => x.id === id);
  const n = v => { const x = Number(String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(x) ? x : 0; };
  const numOrEmpty = v => (v === '' || v == null ? '' : Math.round(n(v) * 1e6) / 1e6);
  const CUR = ['CNY', 'USD', 'EUR', 'RUB'];
  const cur = c => (CUR.includes(String(c || '').toUpperCase()) ? String(c).toUpperCase() : 'RUB');
  const pctOf = d => { const p = n((d.settings.fact || {}).bonusPct); return p > 0 && p <= 100 ? p : FACT.DEFAULT_PCT; };
  const won = x => x.stage === 'Успешно' || x.status === 'won';
  const dateOk = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');

  function clean(b) {
    const rows = (a, f, max) => (Array.isArray(a) ? a.slice(0, max) : []).map(f);
    return {
      currency: cur(b.currency || 'CNY'), contractTotal: numOrEmpty(b.contractTotal), invoice: numOrEmpty(b.invoice), bankPct: numOrEmpty(b.bankPct), tdPct: numOrEmpty(b.tdPct), supplierPaid: numOrEmpty(b.supplierPaid),
      rateSupplier: numOrEmpty(b.rateSupplier), rateDt: numOrEmpty(b.rateDt), dateSupplier: dateOk(b.dateSupplier), dateDt: dateOk(b.dateDt), payment: str(b.payment, 10),
      expenses: rows(b.expenses, e => ({ label: str(e.label, 120) || 'Расход', currency: cur(e.currency), amount: numOrEmpty(e.amount), rate: numOrEmpty(e.rate), plan: e.plan === '' || e.plan == null ? null : n(e.plan), date: dateOk(e.date) }), 40),
      incomes: rows(b.incomes, e => ({ label: str(e.label, 120) || 'Оплата клиента', amount: numOrEmpty(e.amount), date: dateOk(e.date) }), 40),
      extraBilled: rows(b.extraBilled, e => ({ label: str(e.label, 120) || 'Доп. расходы клиенту', amount: numOrEmpty(e.amount) }), 20),
      note: str(b.note, 1000), bonusPaid: !!b.bonusPaid, bonusPaidAt: b.bonusPaid ? (dateOk(b.bonusPaidAt) || now().slice(0, 10)) : '',
    };
  }
  async function draftFor(x) {
    let plan = null; try { plan = ctx.contractFor ? await ctx.contractFor(x.id) : null; } catch { plan = null; }
    return { fact: FACT.draft(plan && plan.contract, plan && plan.doc), calcId: plan && plan.doc ? plan.doc.id : '' };
  }

  app.get('/api/deals/:id/fact', admin, async (req, res) => {
    const d = db(), x = dealOf(d, req.params.id); if (!x) return bad(res, 'Сделка не найдена', 404);
    const pct = pctOf(d);
    if (x.fact) return res.json({ ok: true, saved: true, won: won(x), fact: x.fact, result: FACT.calc(x.fact, { bonusPct: pct }), updatedAt: x.factAt || '', by: x.factBy || '' });
    const dr = await draftFor(x);
    res.json({ ok: true, saved: false, won: won(x), fact: dr.fact, calcId: dr.calcId, result: FACT.calc(dr.fact, { bonusPct: pct }) });
  });
  app.put('/api/deals/:id/fact', admin, (req, res) => {
    const d = db(), x = dealOf(d, req.params.id); if (!x) return bad(res, 'Сделка не найдена', 404);
    const was = x.fact; x.fact = clean(req.body || {}); x.factAt = now(); x.factBy = who(req);
    const r = FACT.calc(x.fact, { bonusPct: pctOf(d) });
    x.activity = x.activity || [];
    if (!was) x.activity.push({ id: newId(4), at: now(), type: 'finance', section: 'finance', internal: true, by: who(req), text: 'Заполнен «Факт» по сделке' });
    if (was && !was.bonusPaid && x.fact.bonusPaid) x.activity.push({ id: newId(4), at: now(), type: 'finance', section: 'finance', internal: true, by: who(req), text: 'Личные средства по сделке отмечены как полученные' });
    store.save(d); res.json({ ok: true, fact: x.fact, result: r });
  });
  app.post('/api/deals/:id/fact/reset', admin, async (req, res) => { // заново взять план из расчёта
    const d = db(), x = dealOf(d, req.params.id); if (!x) return bad(res, 'Сделка не найдена', 404);
    delete x.fact; delete x.factAt; delete x.factBy; store.save(d);
    const dr = await draftFor(x); res.json({ ok: true, saved: false, fact: dr.fact, result: FACT.calc(dr.fact, { bonusPct: pctOf(d) }) });
  });

  app.post('/api/deals/:id/fact/paid', admin, (req, res) => { // отметка «мои средства получены»
    const d = db(), x = dealOf(d, req.params.id); if (!x) return bad(res, 'Сделка не найдена', 404); if (!x.fact) return bad(res, 'Сначала заполните «Факт» по сделке');
    const p = !!(req.body || {}).paid; x.fact.bonusPaid = p; x.fact.bonusPaidAt = p ? now().slice(0, 10) : ''; store.save(d); res.json({ ok: true, paid: p, paidAt: x.fact.bonusPaidAt });
  });
  // «Мои средства»: личные % от прибыли компании по успешным сделкам с заполненным «Фактом»
  app.get('/api/wallet', admin, (req, res) => {
    const d = db(), pct = pctOf(d), items = [];
    for (const x of d.deals) {
      if (x.deletedAt || !won(x)) continue;
      const r = x.fact ? FACT.calc(x.fact, { bonusPct: pct }) : null;
      items.push({ dealId: x.id, number: x.number || '', title: x.title || '', client: x.company || x.contactName || '', closedAt: x.closedAt || x.updatedAt || '', hasFact: !!x.fact,
        profit: r ? r.profit : null, bonus: r ? r.bonus : null, debt: r ? r.debt : null, ready: r ? r.ok : false, paid: !!(x.fact && x.fact.bonusPaid), paidAt: (x.fact && x.fact.bonusPaidAt) || '' });
    }
    items.sort((a, b) => String(b.closedAt).localeCompare(String(a.closedAt)));
    const sum = f => Math.round(items.reduce((s, i) => s + (f(i) || 0), 0) * 100) / 100;
    const months = {};
    for (const i of items) { if (!i.hasFact) continue; const m = String(i.closedAt).slice(0, 7) || '—'; months[m] = months[m] || { month: m, bonus: 0, profit: 0, deals: 0 }; months[m].bonus = Math.round((months[m].bonus + (i.bonus || 0)) * 100) / 100; months[m].profit = Math.round((months[m].profit + (i.profit || 0)) * 100) / 100; months[m].deals++; }
    res.json({ ok: true, bonusPct: pct, items, total: sum(i => i.bonus), received: sum(i => (i.paid ? i.bonus : 0)), pending: sum(i => (i.paid ? 0 : i.bonus)), profit: sum(i => i.profit), debts: sum(i => (i.debt > 0 ? i.debt : 0)), noFact: items.filter(i => !i.hasFact).length, months: Object.values(months).sort((a, b) => b.month.localeCompare(a.month)) });
  });
  app.put('/api/wallet/settings', admin, (req, res) => {
    const d = db(), p = n((req.body || {}).bonusPct); if (!(p > 0 && p <= 100)) return bad(res, 'Процент — от 0 до 100');
    d.settings.fact = { ...(d.settings.fact || {}), bonusPct: p }; store.save(d); res.json({ ok: true, bonusPct: p });
  });

  // ЭТрН: какой сценарий у сделки и какие шаги уже сделаны
  app.put('/api/deals/:id/etrn', admin, (req, res) => {
    const d = db(), x = dealOf(d, req.params.id); if (!x) return bad(res, 'Сделка не найдена', 404);
    const b = req.body || {}, prev = x.etrn || {};
    x.etrn = { contract: b.contract === 'client' ? 'client' : b.contract === 'our' ? 'our' : (prev.contract || ''), dest: b.dest === 'tk' ? 'tk' : b.dest === 'client' ? 'client' : (prev.dest || ''),
      tk: b.tk != null ? str(b.tk, 120) : (prev.tk || ''), selfEmployed: b.selfEmployed != null ? !!b.selfEmployed : !!prev.selfEmployed,
      done: Array.isArray(b.done) ? b.done.map(v => str(v, 40)).filter(Boolean).slice(0, 60) : (prev.done || []), at: now() };
    store.save(d); res.json({ ok: true, etrn: x.etrn });
  });

  // КП в кабинет клиента: менеджер отправляет готовый лист КП (без маржи и налогов) — клиент видит его в «Мои КП»
  const kps = d => (d.clientKps = d.clientKps || []);
  const brief = k => ({ id: k.id, dealId: k.dealId, number: k.number, title: k.title, createdAt: k.createdAt, total: k.total, currency: k.currency, rub: k.rub, route: k.route, cargo: k.cargo, valid: k.valid });
  app.post('/api/deals/:id/kp-share', admin, async (req, res) => {
    const d = db(), x = dealOf(d, req.params.id); if (!x) return bad(res, 'Сделка не найдена', 404);
    const uid = x.clientId; if (!uid || !(d.users || []).some(u => u.id === uid && u.role !== 'admin')) return bad(res, 'У сделки нет кабинета клиента — выберите клиента в поле «Кабинет клиента»');
    const b = req.body || {}, html = String(b.html || '');
    if (!/^<div class="kp[" ]/.test(html) || html.length > 200000 || /<script|javascript:|\son\w+=/i.test(html)) return bad(res, 'Лист КП не распознан');
    if (/Маржа|На налоги|marginFactor/i.test(html + String(b.text || ''))) return bad(res, 'В КП попали внутренние строки — отправка остановлена');
    const k = { id: newId(5), dealId: x.id, uid, number: str(b.number, 40) || x.number || '', title: str(b.title, 80) || 'Коммерческое предложение', createdAt: now(), by: who(req),
      total: n(b.total), currency: cur(b.currency || 'CNY'), rub: b.rub == null || b.rub === '' ? null : n(b.rub), route: str(b.route, 200), cargo: str(b.cargo, 200), valid: str(b.valid, 40), html, text: str(b.text, 8000) };
    kps(d).unshift(k); d.clientKps = d.clientKps.slice(0, 5000);
    x.activity = x.activity || []; x.activity.push({ id: newId(4), at: now(), type: 'kp', section: 'kp', by: who(req), text: 'КП отправлено в кабинет клиента: ' + Math.round(k.total).toLocaleString('ru-RU') + ' ' + k.currency });
    store.save(d);
    // и файлом — во все каналы клиента: Telegram и почта
    let sent = null;
    if (ctx.deliverKp && b.data && typeof b.data === 'object') { try { sent = await ctx.deliverKp((d.users || []).find(u => u.id === uid), Object.assign({}, b.data, { client: b.data.client || x.company || x.contactName || '' })); } catch (e) { sent = { error: String(e.message || e).slice(0, 160) }; } }
    if (sent && (sent.telegram || sent.email)) { x.activity.push({ id: newId(4), at: now(), type: 'kp', section: 'kp', by: who(req), text: 'КП файлом «' + sent.name + '» отправлено клиенту: ' + [sent.telegram && 'Telegram', sent.email && 'почта'].filter(Boolean).join(', ') }); store.save(d); }
    res.json({ ok: true, item: brief(k), sent });
  });
  app.get('/api/deals/:id/kp-shared', admin, (req, res) => { const d = db(); res.json({ ok: true, items: kps(d).filter(k => k.dealId === req.params.id).map(brief) }); });
  app.delete('/api/kp-shared/:id', admin, (req, res) => { const d = db(), i = kps(d).findIndex(k => k.id === req.params.id); if (i < 0) return bad(res, 'Не найдено', 404); d.clientKps.splice(i, 1); store.save(d); res.json({ ok: true }); });
  if (ctx.need) {
    app.get('/api/my/kps', ctx.need('client'), (req, res) => { const d = db(); res.json({ ok: true, items: kps(d).filter(k => k.uid === req.who.uid).slice(0, 200).map(brief) }); });
    app.get('/api/my/kps/:id', ctx.need('client'), (req, res) => { const d = db(), k = kps(d).find(v => v.id === req.params.id && v.uid === req.who.uid); if (!k) return bad(res, 'Не найдено', 404); res.json({ ok: true, item: { ...brief(k), html: k.html, text: k.text } }); });
  }

  // Кейсы для сайта: что и как привезли (без цены доставки клиенту). Смотрят все, добавляет и правит администратор (и робот-помощник).
  const MODES = ['road', 'rail', 'air', 'sea', 'multi'];
  const caseOf = c => ({ id: c.id, goods: c.goods, weight: c.weight, actualWeight: c.actualWeight, volume: c.volume, places: c.places, value: c.value, transport: c.transport, trucks: c.trucks, from: c.from, to: c.to, note: c.note, at: c.at, photo: c.photo ? '/api/cases/' + c.id + '/photo?v=' + (c.photoV || '1') : null });
  function cleanCase(b, prev) {
    const o = { ...(prev || {}) };
    for (const [k, m] of [['goods', 120], ['from', 80], ['to', 80], ['note', 600]]) if (b[k] !== undefined) o[k] = str(b[k], m);
    for (const k of ['weight', 'actualWeight', 'volume', 'places', 'value', 'trucks']) if (b[k] !== undefined) o[k] = b[k] === '' || b[k] == null ? null : Math.max(0, n(b[k]));
    if (b.transport !== undefined) o.transport = MODES.includes(b.transport) ? b.transport : 'road';
    return o;
  }
  const casesOf = d => (Array.isArray(d.settings.cases) ? d.settings.cases : DEFAULT_CASES);
  app.get('/api/cases', (req, res) => { const d = db(); res.set('Cache-Control', 'no-store'); res.json({ ok: true, items: casesOf(d).map(caseOf), goods: d.settings.caseGoods || DEFAULT_GOODS }); });
  app.post('/api/cases', admin, (req, res) => {
    const d = db(), c = cleanCase(req.body || {}); if (!c.goods) return bad(res, 'Укажите груз');
    c.id = newId(4); c.at = now(); d.settings.cases = [c].concat(casesOf(d)).slice(0, 200); store.save(d); res.json({ ok: true, item: caseOf(c) });
  });
  app.patch('/api/cases/:id', admin, (req, res) => {
    const d = db(), list = casesOf(d).slice(), i = list.findIndex(c => c.id === req.params.id); if (i < 0) return bad(res, 'Кейс не найден', 404);
    list[i] = cleanCase(req.body || {}, list[i]); d.settings.cases = list; store.save(d); res.json({ ok: true, item: caseOf(list[i]) });
  });
  app.delete('/api/cases/:id', admin, async (req, res) => {
    const d = db(), gone = casesOf(d).find(c => c.id === req.params.id), list = casesOf(d).filter(c => c.id !== req.params.id); if (!gone) return bad(res, 'Кейс не найден', 404);
    if (gone.photo && store.delDoc) { try { await store.delDoc('cases', gone.id); } catch (e) {} }
    d.settings.cases = list; store.save(d); res.json({ ok: true });
  });
  // фото кейса: загружает администратор (на сайте уже уменьшено до ~1600 px), смотрят все
  const PHOTO_TYPES = { 'image/jpeg': 1, 'image/png': 1, 'image/webp': 1 };
  if (ctx.upload) app.post('/api/cases/:id/photo', admin, ctx.upload.single('file'), async (req, res) => {
    const d = db(), list = casesOf(d).map(c => ({ ...c })), c = list.find(x => x.id === req.params.id); if (!c) return bad(res, 'Кейс не найден', 404);
    const f = req.file; if (!f || !f.buffer || !f.buffer.length) return bad(res, 'Выберите фото');
    if (!PHOTO_TYPES[f.mimetype]) return bad(res, 'Фото — в JPG, PNG или WebP');
    if (f.buffer.length > 6 * 1024 * 1024) return bad(res, 'Фото больше 6 МБ — уменьшите его');
    try { await store.putDoc('cases', c.id, f.buffer, f.mimetype); } catch (e) { return bad(res, 'Не удалось сохранить фото', 502); }
    c.photo = f.mimetype; c.photoV = newId(3); d.settings.cases = list; store.save(d); res.json({ ok: true, item: caseOf(c) });
  });
  app.get('/api/cases/:id/photo', async (req, res) => {
    const c = casesOf(db()).find(x => x.id === req.params.id); if (!c || !c.photo) return res.status(404).end();
    let buf = null; try { buf = await store.getDoc('cases', c.id); } catch (e) {}
    if (!buf) return res.status(404).end();
    res.set('Content-Type', c.photo); res.set('Cache-Control', 'public, max-age=604800, immutable'); res.set('X-Content-Type-Options', 'nosniff'); res.send(buf);
  });
  app.delete('/api/cases/:id/photo', admin, async (req, res) => {
    const d = db(), list = casesOf(d).map(c => ({ ...c })), c = list.find(x => x.id === req.params.id); if (!c) return bad(res, 'Кейс не найден', 404);
    try { if (store.delDoc) await store.delDoc('cases', c.id); } catch (e) {}
    delete c.photo; delete c.photoV; d.settings.cases = list; store.save(d); res.json({ ok: true, item: caseOf(c) });
  });
  return { cleanCase, casesOf };
}
// Реальные перевозки владельца (без цены доставки клиенту)
const DEFAULT_CASES = [
  { id: 'c1', goods: 'Баллистическая ткань', weight: 15000, value: 27000000, transport: 'road', trucks: 5, from: 'Китай', to: 'Россия', note: 'Партия 15 т на 27 млн ₽ — пять фур.', at: '2026-11-07' },
  { id: 'c2', goods: 'Сумки и рюкзаки', weight: 780, actualWeight: 580, transport: 'air', from: 'Синьчжоу', to: 'Москва', note: 'Расчётный вес 780 кг при фактическом 580 кг — груз объёмный, ставка считалась по объёмному весу.', at: '2026-11-07' },
];
const DEFAULT_GOODS = ['Бутылки', 'Арамидная верёвка', 'Гидравлический инструмент', 'Гидроцилиндры', 'Транспаки', 'Термомозаика', 'Инверторы', 'Камеры для банкоматов', 'Капсульный дом', 'Когтеточки', 'Конвейерная лента', 'Косметика', 'Регуляторы скорости', 'Кухонные мойки', 'Лампы', 'Образцы свитеров', 'Пищевое оборудование', 'Токарные пластины', 'Портативные анализаторы', 'Рюкзаки', 'Салфетки', 'Тара', 'Техническое оборудование', 'Баллистическая ткань'];
module.exports = { setup, DEFAULT_CASES };
