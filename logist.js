'use strict';
// ИИ-логист для клиентов и гостей: «КП за 1 минуту».
//  1) разбор инвойса и упаковочного листа (ИИ: текст / PDF / фото) → позиции, стоимость, валюта, города, места, вес, объём, риски;
//  2) маршрут по правилам ВЭД-логиста: вес и срочность, приграничный Китай, закрытые для прямых судозаходов порты (Новороссийск);
//  3) вопрос о схеме: ваш контракт / ваш контракт + таможня / под ключ на наш контракт;
//  4) смета по тем же формулам, что «Калькулятор ВЭД» (contract.js); клиенту — без внутренних строк (маржа, налоги, ТД, комиссия);
//  5) КП: клиенту — в «Мои КП» + Telegram/почта; гостю — ссылка t.me/<бот>?start=calc_<id>; администратору — заявка в Telegram.
const CONTRACT = require('./contract');
const VED = require('./ved');
const PLACES = require('./places');
const AS = require('./assistant');

const SCHEMES = {
  own: { n: 1, title: 'Ваш контракт (только логистика)', short: 'только логистика' },
  own_customs: { n: 2, title: 'Ваш контракт + таможенное оформление', short: 'логистика и растаможка' },
  turnkey: { n: 3, title: 'Под ключ (наш контракт РФ)', short: 'под ключ' }
};
const SCHEME_Q = 'Подскажите, по какой схеме будем работать?\n\n'
  + '1. Ваш контракт (только логистика): вы сами оплачиваете товар поставщику, от нас нужна только перевозка.\n'
  + '2. Ваш контракт + таможенное оформление: перевозка и наша помощь с растаможкой на ваш контракт.\n'
  + '3. Под ключ (наш контракт РФ): мы сами выкупаем и оплачиваем товар поставщику, привозим и растаможиваем груз в России, а вы покупаете его у нас как у российской компании с полным пакетом закрывающих документов (УПД/НДС).';
const SCHEME_BTNS = [{ label: '1. Ваш контракт', send: 'Схема 1' }, { label: '2. Ваш контракт + таможня', send: 'Схема 2' }, { label: '3. Под ключ', send: 'Схема 3' }];

const EXTRACT = 'Ты — ВЭД-логист. Из документов клиента (инвойс, упаковочный лист, фото) и его сообщения извлеки данные о поставке. '
  + 'Ответь ТОЛЬКО JSON без пояснений:\n'
  + '{"items":[{"name":"","qty":0,"value":0,"gross":0,"net":0,"code":"","codeGuess":""}],"currency":"CNY","invoiceTotal":0,'
  + '"from":"","fromCountry":"","to":"","places":0,"dims":"","volume":0,"gross":0,"net":0,"incoterms":"","urgent":false,'
  + '"risks":{"certification":false,"chestnyZnak":false,"dangerous":false,"batteries":false,"sanctions":false,"notes":""},"docs":[]}\n'
  + 'Правила: from/to — города (по-русски), fromCountry — страна отправления; currency — CNY/USD/EUR/RUB; value — стоимость позиции в валюте инвойса; '
  + 'числа без пробелов; volume — в м³ (посчитай из габаритов мест, если они есть); gross/net — в кг; '
  + 'code — код ТН ВЭД, если он есть в документе; codeGuess — вероятный 10-значный код ТН ВЭД ЕАЭС по описанию, если кода нет; '
  + 'risks: certification — товару нужны сертификаты/декларации ЕАЭС; chestnyZnak — обязательная маркировка «Честный знак» (обувь, одежда, шины, парфюм, электроника и т.п.); '
  + 'dangerous/batteries — опасный груз, литиевые батареи; sanctions — двойное назначение/санкционный товар; '
  + 'docs — какие документы распознаны: "invoice", "packing". Чего нет в данных — 0 или "". Ничего не выдумывай.';

// ---------- маршрутные правила ----------
const BORDER_CN = /маньчжур|manzhouli|суйфэн|suifenhe|эрлян|erenhot|erlian|хоргос|khorgos|урумчи|urumqi|хэйхэ|heihe|кашгар|kashgar|алашанькоу|alashankou|забайкальск|благовещенск|пограничн/i;
const URAL_SIB = /екатеринбург|челябинск|тюмен|курган|перм|уф[аеы]|магнитогорск|новосибирск|омск|томск|барнаул|кемерово|новокузнецк|красноярск|иркутск|улан-удэ|чит[аеы]\b|абакан|сургут|нижневартовск|оренбург/i;
const BLACK_SEA = /новороссийск|туапсе|анап|геленджик|краснодар|сочи|ростов|таганрог|темрюк|крым|севастопол|симферопол|феодоси|керч|ейск|азов/i;
const MOSCOW = /москв|moscow|подольск|химк|балаших|мытищ|люберц|домодедов|красногорск|одинцов/i;
const EUROPE = /герман|germany|польш|poland|итал|italy|франц|france|нидерланд|netherlands|голланд|бельг|belgium|чех|czech|испан|spain|австри|austria|литв|латв|эстон|финлянд|швец|sweden|венгр|hungary|словак|словен|румын|болгар|греци|дани|denmark|португ|ирланд|европ|europe/i;

function route(f) {
  const notes = [], prefer = [], avoid = [];
  const from = `${f.from || ''} ${f.fromCountry || ''}`, to = String(f.to || ''), gross = +f.gross || 0, vol = +f.volume || 0;
  let direct = false, domestic = !!to && !MOSCOW.test(to), europe = EUROPE.test(from);
  const chargeable = Math.max(gross, vol * 167);
  if (europe) notes.push('Европа → Россия: авто через страны ЕАЭС или Турцию с перегрузом на границе ЕС; санкционные позиции проверяем до отгрузки. Ставку по Европе подтверждает агент — в смете она ориентировочная.');
  if (gross && chargeable <= 150) { prefer.push('air', 'ltl_auto'); notes.push(`Груз лёгкий (${fmtNum(gross)} кг) — быстрее и выгоднее авиа или экспресс-авто; контейнер не нужен.`); }
  else if (f.urgent) { prefer.push('air', 'ltl_auto', 'ftl_auto'); notes.push('Срочно — предлагаю самый быстрый вариант.'); }
  if (BORDER_CN.test(from) && URAL_SIB.test(to)) {
    prefer.unshift('ftl_auto', 'ltl_auto'); avoid.push('lcl_sea', 'fcl_sea'); direct = true; domestic = false;
    notes.push(`Отправка из приграничного Китая (${f.from}) — прямое авто до ${f.to} без перегрузов через Москву: быстрее и без лишних плеч.`);
  }
  if (BLACK_SEA.test(to)) {
    avoid.push('lcl_sea', 'fcl_sea');
    notes.push(`В ${f.to} прямое море не предлагаю: прямые судозаходы в порты Чёрного моря ограничены, акватория в зоне риска. Надёжнее везти ЖД или авто до Москвы (или морем через Владивосток + ЖД до Москвы), дальше — выделенной фурой или сборным авто до места назначения. Так безопаснее, а сроки — реальные.`);
  }
  return { notes, prefer, avoid, direct, domestic, europe };
}

const fmtNum = n => Number(n || 0).toLocaleString('ru-RU', { maximumFractionDigits: 2 }).replace(/ /g, ' ');
const money = (n, c) => (Math.round(Number(n) * 100) / 100).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/ /g, ' ') + ' ' + ({ CNY: '¥', USD: '$', EUR: '€', RUB: '₽' }[c] || c);
const KIND_RU = { air: 'Авиа', ltl_auto: 'Авто, сборный груз', lcl_rail: 'ЖД, сборный груз', lcl_sea: 'Море + ЖД, сборный груз', fcl_rail: "ЖД, контейнер 40'", fcl_sea: "Море + ЖД, контейнер 40'", ftl_auto: 'Авто, машина целиком' };
const MARKUP_OF = { air: 'air', ltl_auto: 'auto', ftl_auto: 'auto', lcl_rail: 'rail', fcl_rail: 'rail', lcl_sea: 'sea', fcl_sea: 'sea' };

// Из чего складывается цена — для клиента (как в «Калькуляторе ВЭД»): внутренние строки спрятаны внутри доставки
function clientRows(k) {
  const R = [], idx = {}, add = (key, label, v) => { if (!v) return; if (idx[key] == null) { idx[key] = R.length; R.push({ label, amount: 0 }); } R[idx[key]].amount += v; };
  let hidden = 0;
  for (const l of k.lines) {
    const key = l.key, a = +l.amount || 0;
    if (key === 'invoice' || key === 'td' || key === 'payment') add('goods', 'Товар по инвойсу, выкуп и оплата поставщику', a);
    else if (/^freight0?$/.test(key) || key === 'freight') add('freight', 'Международная доставка', a);
    else if (/^freight\d/.test(key)) add('dom', 'Доставка по России', a);
    else if (/^markup/.test(key) || key === 'margin' || key === 'taxes') hidden += a;
    else if (key === 'insurance') add('ins', 'Страхование груза', a);
    else if (key === 'customs') add('customs', 'Таможенные платежи: пошлина и НДС', a);
    else if (key === 'fee') add('fee', 'Таможенный сбор', a);
    else if (key === 'declarant') add('decl', 'Таможенное оформление (декларант)', a);
    else if (key === 'chz') add('chz', 'Маркировка «Честный знак»', a);
    else add(key, String(l.label || ''), a);
  }
  if (!R.length) return [];
  const host = idx.freight != null ? idx.freight : idx.decl != null ? idx.decl : 0;
  R[host].amount += hidden;
  R.forEach(r => { r.amount = Math.round(r.amount * 100) / 100; });
  const diff = Math.round((k.total - R.reduce((s, r) => s + r.amount, 0)) * 100) / 100; R[host].amount = Math.round((R[host].amount + diff) * 100) / 100;
  return R.filter(r => r.amount);
}

function make(ctx) {
  const { store } = ctx;
  const db = () => store.load();
  const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  function calcs(d) { if (!Array.isArray(d.logistCalcs)) d.logistCalcs = []; return d.logistCalcs; }
  const find = id => calcs(db()).find(c => c.id === id);
  function save(c) { const d = db(), l = calcs(d), i = l.findIndex(x => x.id === c.id); if (i >= 0) l[i] = c; else l.unshift(c); d.logistCalcs = l.slice(0, 400); store.save(d); }
  const cfg = () => { const s = db().settings || {}; return Object.assign({ ftlPerKm: 90, ftlMinRub: 30000, ltlRubPerKgKm: 0.009, ltlMinRub: 6000 }, s.logist || {}); };

  // ---------- 1. разбор документов ----------
  async function extract(files, text, history) {
    const parts = [{ type: 'input_text', text: 'Сообщение клиента: ' + (text || '(без текста)') + (history ? '\n\nРанее в диалоге:\n' + history : '') }];
    let big = false;
    for (const f of files) {
      if (f.text) { parts.push({ type: 'input_text', text: `=== ${f.name} ===\n` + f.text.slice(0, 60000) }); if (f.text.length > 20000) big = true; }
      else if (f.buf && f.kind === 'image') parts.push({ type: 'input_image', image_url: 'data:' + (f.mime || 'image/jpeg') + ';base64,' + f.buf.toString('base64') });
      else if (f.buf && f.kind === 'pdf') parts.push({ type: 'input_file', filename: f.name, file_data: 'data:application/pdf;base64,' + f.buf.toString('base64') });
    }
    const raw = await ctx.ai.run([{ role: 'system', content: [{ type: 'input_text', text: EXTRACT }] }, { role: 'user', content: parts }], { maxTokens: 3000, timeoutMs: 90000, complex: big });
    const m = String(raw || '').match(/\{[\s\S]*\}/); if (!m) throw new Error('не удалось разобрать документ');
    return JSON.parse(m[0]);
  }
  function merge(a, b) {
    const o = Object.assign({}, a || {});
    for (const k of ['currency', 'from', 'fromCountry', 'to', 'dims', 'incoterms']) if (b[k]) o[k] = String(b[k]).slice(0, 120);
    for (const k of ['invoiceTotal', 'places', 'volume', 'gross', 'net']) if (+b[k] > 0) o[k] = +b[k];
    if (b.urgent) o.urgent = true;
    const items = (Array.isArray(b.items) ? b.items : []).filter(x => x && (x.name || x.value || x.code)).slice(0, 60).map(x => ({ name: String(x.name || '').slice(0, 160), qty: +x.qty || 0, value: +x.value || 0, gross: +x.gross || 0, net: +x.net || 0, code: String(x.code || '').replace(/\D/g, '').slice(0, 10), codeGuess: String(x.codeGuess || '').replace(/\D/g, '').slice(0, 10) }));
    if (items.length) {
      if (!o.items || !o.items.length || items.some(x => x.value)) o.items = items.map((x, i) => Object.assign({}, (o.items || [])[i] || {}, x, { gross: x.gross || ((o.items || [])[i] || {}).gross || 0 }));
      else o.items = o.items.map((x, i) => Object.assign({}, x, { gross: x.gross || (items[i] || {}).gross || 0, net: x.net || (items[i] || {}).net || 0 }));
    }
    const r = Object.assign({}, o.risks || {}); for (const k of ['certification', 'chestnyZnak', 'dangerous', 'batteries', 'sanctions']) if (b.risks && b.risks[k]) r[k] = true;
    if (b.risks && b.risks.notes) r.notes = String(b.risks.notes).slice(0, 400); o.risks = r;
    o.docs = [...new Set([...(o.docs || []), ...((Array.isArray(b.docs) ? b.docs : []).filter(x => /invoice|packing/.test(x)))])];
    if (!o.invoiceTotal && o.items && o.items.length) o.invoiceTotal = o.items.reduce((s, x) => s + (x.value || 0), 0);
    if (!o.gross && o.items) { const g = o.items.reduce((s, x) => s + (x.gross || 0), 0); if (g) o.gross = g; }
    return o;
  }
  function missing(f) {
    const m = [];
    if (!f.from) m.push('город отправления'); if (!f.to) m.push('город доставки в России');
    if (!(+f.gross > 0)) m.push('вес брутто, кг');
    if (!(+f.invoiceTotal > 0)) m.push('стоимость товара по инвойсу');
    return m;
  }
  function summary(f) {
    const L = [];
    if (f.items && f.items.length) L.push('Товар: ' + f.items.slice(0, 6).map(x => x.name + (x.qty ? ' — ' + fmtNum(x.qty) + ' шт.' : '')).join('; ') + (f.items.length > 6 ? ` и ещё ${f.items.length - 6}` : ''));
    if (f.invoiceTotal) L.push('Стоимость: ' + money(f.invoiceTotal, f.currency || 'CNY'));
    if (f.from || f.to) L.push('Маршрут: ' + (f.from || '?') + ' → ' + (f.to || '?'));
    const w = [f.places && fmtNum(f.places) + ' мест', f.gross && 'брутто ' + fmtNum(f.gross) + ' кг', f.net && 'нетто ' + fmtNum(f.net) + ' кг', f.volume && fmtNum(f.volume) + ' м³'].filter(Boolean);
    if (w.length) L.push('Груз: ' + w.join(', '));
    const r = f.risks || {}, rs = [r.certification && 'нужны сертификаты/декларации ЕАЭС', r.chestnyZnak && 'обязательная маркировка «Честный знак»', (r.dangerous || r.batteries) && 'опасный груз / батареи — особые условия перевозки', r.sanctions && 'возможны санкционные ограничения — проверим до отгрузки'].filter(Boolean);
    if (rs.length) L.push('Риски: ' + rs.join('; '));
    if (!(f.docs || []).includes('packing') && (f.docs || []).includes('invoice')) L.push('Упаковочного листа нет — ' + (f.volume ? 'объём взял из инвойса' : 'объём оценю по весу (≈250 кг в 1 м³); пришлите packing list — расчёт станет точнее'));
    return L.join('\n');
  }

  // ---------- 2–4. маршрут и смета ----------
  async function quote(c, scheme) {
    const f = c.facts, rt = route(f);
    let rates = null; try { rates = await ctx.rates(); } catch {}
    const R = (rates && rates.rates) || {};
    const est = ctx.estimate({ from: f.from, to: rt.direct ? f.to : 'Москва', weight: f.gross, volume: f.volume, places: f.places, dangerous: !!((f.risks || {}).dangerous || (f.risks || {}).batteries) }, +R.USD || 0);
    let opts = est && est.ok ? est.options.filter(o => !rt.avoid.includes(o.kind)) : [];
    let pick = null; for (const k of rt.prefer) { pick = opts.find(o => o.kind === k); if (pick) break; }
    pick = pick || opts.find(o => o.kind === (est || {}).recommended) || opts[0] || null;
    // доставка по России от Москвы (ориентир; ставки — в настройках «logist»)
    let dom = null;
    if (rt.domestic && f.to) {
      const a = PLACES.coords('Москва'), b = PLACES.coords(f.to);
      if (a && b) {
        const km = Math.round(Math.hypot(b.lat - a.lat, (b.lon - a.lon) * Math.cos(a.lat * Math.PI / 180)) * 111 * 1.25);
        const C = cfg(), ftl = pick && /fcl|ftl/.test(pick.kind) || (+f.gross || 0) >= 5000;
        const rub = ftl ? Math.max(C.ftlMinRub, km * C.ftlPerKm) : Math.max(C.ltlMinRub, Math.max(+f.gross || 0, (+f.volume || 0) * 250) * km * C.ltlRubPerKgKm);
        dom = { km, rub: Math.round(rub / 100) * 100, label: (ftl ? 'выделенная машина' : 'сборное авто') + ' Москва → ' + f.to + ' (≈' + fmtNum(km) + ' км)' };
      }
    }
    const S = (() => { const s = db().settings || {}, v = Object.assign({}, VED.DEFAULTS, s.ved || {}); return Object.assign({}, s.contract || {}, { feeScale: v.feeScale, radioFee: v.radioFee, taxPct: v.taxOnExpensesPct }); })();
    const MK = Object.assign({}, CONTRACT.DEFAULTS.markups, S.markups || {});
    const cur = ['CNY', 'USD', 'EUR', 'RUB'].includes(String(f.currency || '').toUpperCase()) ? String(f.currency).toUpperCase() : 'CNY';
    // пошлина по коду ТН ВЭД (из инвойса или подобранному по описанию)
    const items = [];
    for (const it of (f.items && f.items.length ? f.items : [{ name: 'Товар', value: f.invoiceTotal, gross: f.gross }])) {
      const code = it.code || it.codeGuess || ''; let duty = '';
      if (code && ctx.dutyOf) { try { duty = await ctx.dutyOf(code); } catch {} }
      items.push({ name: it.name, code, value: it.value || (f.items && f.items.length ? 0 : f.invoiceTotal), gross: it.gross || 0, duty: duty || undefined, chz: !!(f.risks || {}).chestnyZnak, guessed: !it.code && !!it.codeGuess });
    }
    const freight = [];
    if (pick) freight.push({ label: KIND_RU[pick.kind] || 'Доставка', amount: pick.price, currency: pick.currency || 'USD', inCV: true });
    if (dom) freight.push({ label: 'Доставка по России: ' + dom.label, amount: dom.rub, currency: 'RUB', inCV: false });
    const markups = []; if (pick && MK[MARKUP_OF[pick.kind]]) { const m = MK[MARKUP_OF[pick.kind]]; if (!m.perKg) markups.push({ label: 'Наценка', amount: m.amount, currency: m.currency }); }
    const input = { mode: scheme === 'turnkey' ? 'our' : 'client', currency: cur, items, freight, markups, payment: 'cbr', td: false,
      borderShare: S.borderSplitPercent != null ? S.borderSplitPercent : 30, includeCustoms: scheme === 'own_customs', declarant: scheme === 'own' ? 'none' : scheme === 'own_customs' ? 'ecp' : undefined };
    const k = CONTRACT.calc(input, { rates: R, rateDate: rates && rates.date, settings: S });
    const rows = clientRows(k);
    const rate = cur === 'RUB' ? 1 : +R[cur] || 0;
    const dutyUnknown = scheme !== 'own' && items.some(x => !x.duty);
    return { scheme, route: rt, pick, dom, k, rows, currency: cur, total: k.total, rub: rate ? Math.round(k.total * rate) : null, rateDate: (rates && rates.date) || '', rate,
      guessed: items.some(x => x.guessed), dutyUnknown, missing: k.missing || [], options: opts.slice(0, 4) };
  }

  function quoteText(q, f) {
    const L = [];
    L.push('Маршрут: ' + (q.pick ? KIND_RU[q.pick.kind] + (q.pick.days ? ', ' + q.pick.days.join('–') + ' дн.' : '') : 'ставку подтвердит менеджер') + (q.dom ? ' + ' + q.dom.label : ''));
    for (const n of q.route.notes) L.push('• ' + n);
    L.push('', 'Смета (' + SCHEMES[q.scheme].title + '):');
    for (const r of q.rows) L.push(r.label + ' — ' + money(r.amount, q.currency));
    L.push('Итого: ' + money(q.total, q.currency) + (q.rub && q.currency !== 'RUB' ? ' (≈ ' + money(q.rub, 'RUB') + ' по курсу ЦБ' + (q.rateDate ? ' на ' + q.rateDate : '') + ')' : ''));
    if (q.scheme === 'own' && q.k.customs && q.k.customs.paymentsRub) L.push('Таможенные платежи при растаможке на ваш контракт — справочно ≈ ' + money(q.k.customs.paymentsRub, 'RUB') + ' (оплачиваете сами).');
    const fine = [];
    if (q.guessed) fine.push('код ТН ВЭД подобран по описанию — окончательно его определит декларант');
    if (q.dutyUnknown) fine.push('по части позиций нет ставки пошлины — пришлите коды ТН ВЭД, пересчитаю');
    if (q.pick && q.pick.source !== 'base') fine.push('ставка доставки — ориентир по рынку, подтвердим у перевозчика');
    if (q.dom) fine.push('доставка по России — ориентир');
    if (fine.length) L.push('', 'Расчёт предварительный: ' + fine.join('; ') + '.');
    return L.join('\n');
  }

  function kpData(c, q) {
    const f = c.facts;
    return { client: c.name || '', from: f.from || '', to: f.to || '', cargo: (f.items || []).slice(0, 3).map(x => x.name).filter(Boolean).join(', ').slice(0, 120), weight: f.gross || 0, volume: f.volume || 0, places: f.places || 0,
      mode: q.pick ? KIND_RU[q.pick.kind] : '', transit: q.pick && q.pick.days ? q.pick.days.join('–') + ' дн.' : '', valid: '5 дней',
      total: q.total, sign: ({ CNY: '¥', USD: '$', EUR: '€', RUB: '₽' }[q.currency] || q.currency), word: q.currency, rub: q.rub, rateDate: q.rateDate,
      rows: q.rows.map(r => ({ label: r.label, amount: r.amount })), date: new Date().toLocaleDateString('ru-RU'),
      extra: [SCHEMES[q.scheme].title].concat(q.route.notes).join(' · ').slice(0, 900) };
  }
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  function kpHtml(q, f) {
    return '<div class="kp kp-logist"><h3>' + esc((f.from || '') + ' → ' + (f.to || '')) + '</h3><p>' + esc(SCHEMES[q.scheme].title) + (q.pick ? ' · ' + esc(KIND_RU[q.pick.kind]) + (q.pick.days ? ', ' + q.pick.days.join('–') + ' дн.' : '') : '') + '</p><table>'
      + q.rows.map(r => '<tr><td>' + esc(r.label) + '</td><td>' + esc(money(r.amount, q.currency)) + '</td></tr>').join('')
      + '<tr><th>Итого</th><th>' + esc(money(q.total, q.currency)) + '</th></tr></table>' + (q.rub ? '<p>≈ ' + esc(money(q.rub, 'RUB')) + ' по курсу ЦБ</p>' : '') + '</div>';
  }

  async function deliver(c, q, u) {
    const d = db(), data = kpData(c, q);
    const out = { cabinet: false, telegram: false, email: false };
    if (u) {
      if (!Array.isArray(d.clientKps)) d.clientKps = [];
      d.clientKps.unshift({ id: newId(), dealId: null, uid: u.id, number: 'IO-' + c.id.slice(0, 6).toUpperCase(), title: 'КП: ' + [c.facts.from, c.facts.to].filter(Boolean).join(' → '), createdAt: new Date().toISOString(), by: 'Робот-помощник',
        total: q.total, currency: q.currency, rub: q.rub, route: [c.facts.from, c.facts.to].filter(Boolean).join(' — '), cargo: data.cargo, valid: '5 дней', html: kpHtml(q, c.facts), text: quoteText(q, c.facts).slice(0, 8000) });
      d.clientKps = d.clientKps.slice(0, 5000); store.save(d); out.cabinet = true;
      if (ctx.deliverKp) { try { const s = await ctx.deliverKp(u, data); out.telegram = !!s.telegram; out.email = !!s.email; } catch {} }
    }
    return out;
  }
  async function lead(c, q, via) {
    if (!ctx.tg || !ctx.tg.ready || !ctx.tg.ready() || !process.env.TELEGRAM_CHAT_ID) return;
    const f = c.facts, chat = process.env.TELEGRAM_CHAT_ID;
    const t = '🧾 Заявка от робота-логиста (' + via + ')\n' + (c.name ? 'Клиент: ' + c.name + '\n' : '') + (c.contact ? 'Контакт: ' + c.contact + '\n' : '')
      + summary(f) + '\nСхема: ' + (q ? SCHEMES[q.scheme].title + '\nИтого: ' + money(q.total, q.currency) + (q.rub ? ' (≈ ' + money(q.rub, 'RUB') + ')' : '') : 'не выбрана');
    try { await ctx.tg.send(chat, t.slice(0, 3900)); } catch {}
    if (c.file && c.file.b64 && ctx.tg.sendDocument) { try { await ctx.tg.sendDocument(chat, Buffer.from(c.file.b64, 'base64'), c.file.name, 'Документ клиента'); } catch {} }
  }

  // ---------- диалог ----------
  const SCHEME_RE = [['turnkey', /(^|\b|схем\S*\s*)3\b|под\s*ключ|наш\S* контракт|выкуп/i], ['own_customs', /(^|\b|схем\S*\s*)2\b|растаможк|таможенн\S* оформлен|\+\s*тамож/i], ['own', /(^|\b|схем\S*\s*)1\b|только логистик|ваш контракт|свой контракт|мой контракт/i]];
  function schemeOf(t) { t = String(t || '').trim(); if (t.length > 120) return null; for (const [k, re] of SCHEME_RE) if (re.test(t)) return k; return null; }
  const LOGISTIC = /инвойс|invoice|packing|упаковоч|груз|достав|контейнер|ставк|рассчит|посчитай|сколько стоит|кг\b|м³|м3|из\s+[А-ЯA-Z]|в\s+[А-ЯA-Z]\S+\s*$/i;

  async function message({ req, who, text, files, calcId, history }) {
    let c = calcId && find(calcId); if (c && c.uid && who.uid && c.uid !== who.uid) c = null;
    const hist = (history || []).slice(-6).map(m => (m.role === 'user' ? 'Клиент: ' : 'Робот: ') + String(m.text || m.content || '').slice(0, 600)).join('\n');
    const reply = (o) => Object.assign({ ok: true, calcId: c ? c.id : null }, o);
    if (!files.length && AS.isSmallTalk(text)) { const nm = who.role === 'client' ? String(who.name || '').split(/\s+/)[0] : ''; const t = AS.smallReply(text, nm, who.role !== 'admin'); if (t) return reply({ answer: t + (/помочь\?$/.test(t) ? ' Пришлите инвойс — посчитаю доставку за минуту.' : '') }); }
    // выбор схемы
    const sch = schemeOf(text);
    if (c && c.facts && sch && !files.length && !missing(c.facts).length) {
      let q; try { q = await quote(c, sch); } catch (e) { return reply({ answer: 'Не получилось посчитать: ' + e.message + '. Менеджер свяжется с вами.' }); }
      c.scheme = sch; c.quote = { total: q.total, currency: q.currency, rub: q.rub, rows: q.rows, scheme: sch, kind: q.pick && q.pick.kind }; c.quotedAt = new Date().toISOString(); save(c);
      const body = quoteText(q, c.facts);
      if (who.role === 'client') {
        const u = (db().users || []).find(x => x.id === who.uid); c.name = c.name || (u && (u.company || u.name)) || ''; save(c);
        const s = await deliver(c, q, u); lead(c, q, 'клиент на сайте').catch(() => {});
        return reply({ answer: body + '\n\nКП сохранено в личном кабинете («Мои КП»)' + (s.telegram ? ' и отправлено в Telegram' : '') + (s.email ? (s.telegram ? ' и' : ' и отправлено') + ' на почту' : '') + '.', buttons: [{ label: 'Открыть «Мои КП»', href: '#cabinet' }] });
      }
      const bot = await ctx.botName();
      lead(c, q, who.role === 'admin' ? 'проверка администратором' : 'гость на сайте').catch(() => {});
      if (!bot) return reply({ answer: body + '\n\nОставьте телефон или Telegram — менеджер пришлёт КП файлом.' });
      return reply({ answer: 'Я уже подобрал для вас оптимальный маршрут, рассчитал стоимость и сформировал коммерческое предложение.\n\n' + body + '\n\nЧтобы мгновенно получить готовое КП с расчётом, перейдите в наш Telegram-бот — он сразу пришлёт документ.',
        buttons: [{ label: 'Получить КП в Telegram', href: 'https://t.me/' + bot + '?start=calc_' + c.id }] });
    }
    // документы или данные о грузе → разбор
    if (files.length || (text && (LOGISTIC.test(text) || (c && c.facts && missing(c.facts).length)))) {
      if (!ctx.ai || !ctx.ai.enabled()) return reply({ answer: who.role === 'admin' ? 'Не могу прочитать документ: ни один ИИ-ключ сейчас не отвечает. Проверьте ключи в Render (раздел Environment).' : 'Сейчас не могу разобрать документ автоматически. Оставьте телефон — менеджер посчитает вручную.' });
      let facts;
      try { facts = await extract(files, text, hist); } catch (e) { return reply({ answer: 'Не получилось прочитать документ' + (who.role === 'admin' ? ' (' + String(e.message || e).slice(0, 160) + ')' : '') + '. Пришлите инвойс в PDF, Excel или чётким фото.' }); }
      if (!c) c = { id: newId(), at: new Date().toISOString(), uid: who.uid || null, role: who.role, facts: {} };
      c.facts = merge(c.facts, facts);
      const fdoc = files.find(x => x.buf || x.raw); if (fdoc && !c.file && (fdoc.size || 0) <= 3 * 1024 * 1024 && fdoc.raw) c.file = { name: fdoc.name, b64: fdoc.raw.toString('base64') };
      save(c);
      const miss = missing(c.facts), rt = route(c.facts);
      let ans = 'Разобрал:\n' + summary(c.facts);
      if (miss.length) return reply({ answer: ans + '\n\nЧтобы посчитать, уточните: ' + miss.join(', ') + '.' });
      if (rt.notes.length) ans += '\n\nМаршрут:\n' + rt.notes.map(n => '• ' + n).join('\n');
      return reply({ answer: ans + '\n\n' + SCHEME_Q, buttons: SCHEME_BTNS });
    }
    // обычный вопрос клиента
    if (!ctx.ai || !ctx.ai.enabled()) return reply({ answer: 'Пришлите инвойс (и упаковочный лист, если есть) — посчитаю доставку и пришлю КП.' });
    const sys = AS.persona(who.role === 'admin' ? 'admin' : who.role, who.role === 'client' ? String(who.name || '').split(/\s+/)[0] : '')
      + 'Ты — ИИ-логист IOMASTAVKA на сайте. Если клиент хочет расчёт — попроси прислать инвойс и упаковочный лист (скрепка слева) или написать: товар, вес, откуда и куда. '
      + 'Учитывай реальную обстановку на маршрутах: прямые судозаходы в порты Чёрного моря ограничены; из приграничного Китая на Урал и в Сибирь — прямое авто; лёгкий груз — авиа. '
      + (ctx.context ? '\n\n' + ctx.context(text) : '');
    let a = '';
    try { a = String(await ctx.ai.run([{ role: 'system', content: sys }].concat((history || []).slice(-6).map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.text || m.content || '') }))).concat([{ role: 'user', content: text }]), { maxTokens: 900, timeoutMs: 45000 })).replace(/\*\*/g, '').trim(); } catch {}
    return reply({ answer: a || 'Пришлите инвойс (и упаковочный лист, если есть) — посчитаю доставку и пришлю КП.' });
  }

  // Telegram: /start calc_<id> — прислать КП и сообщить администратору
  async function tgStart(m, id) {
    const c = find(id), chat = m.chat.id, from = m.from || {};
    if (!c || !c.quote) { await ctx.tg.send(chat, 'Расчёт не найден или устарел. Пришлите инвойс сюда или на сайте — посчитаю заново.'); return; }
    c.tgChat = chat; c.contact = (from.username ? '@' + from.username : '') + (from.first_name ? ' ' + from.first_name : ''); c.name = c.name || from.first_name || ''; save(c);
    let q; try { q = await quote(c, c.scheme || c.quote.scheme); } catch { q = null; }
    const data = q ? kpData(c, q) : null;
    if (data) {
      try { const pdf = require('./kp-pdf').build(data); await ctx.tg.sendDocument(chat, pdf.buffer, pdf.name, 'Коммерческое предложение IOMASTAVKA'); }
      catch { await ctx.tg.send(chat, quoteText(q, c.facts)); }
      await ctx.tg.send(chat, 'Готово! Вопросы по расчёту — пишите сюда, менеджер на связи. Чтобы видеть грузы и КП в личном кабинете — зарегистрируйтесь на сайте.');
    }
    lead(c, q, 'Telegram ' + (c.contact || '')).catch(() => {});
  }
  return { message, tgStart, route, schemeOf, quote, clientRows, merge, missing, summary };
}

function setup(app, ctx) {
  const L = make(ctx);
  const hits = new Map();
  const limit = (req, res, next) => { // гости — не больше 30 сообщений за 10 минут с одного адреса
    const who = ctx.roleOf(req); if (who.role !== 'guest') return next();
    const k = req.ip || 'x', now = Date.now(), h = (hits.get(k) || []).filter(t => now - t < 600000); h.push(now); hits.set(k, h);
    if (hits.size > 5000) hits.clear();
    if (h.length > 30) return res.status(429).json({ ok: false, error: 'Слишком много сообщений — подождите несколько минут' });
    next();
  };
  const files = ctx.upload ? ctx.upload.array('file', 3) : (q, r, n) => n();
  app.post('/api/logist', limit, files, async (req, res) => {
    try {
      const who = ctx.roleOf(req), b = req.body || {};
      const fs = (req.files || []).map(f => { const t = ctx.fileText(f) || {}; return Object.assign({}, t, { raw: f.buffer, size: f.size, name: t.name || Buffer.from(f.originalname || 'файл', 'latin1').toString('utf8') }); });
      let history = []; try { history = typeof b.history === 'string' ? JSON.parse(b.history) : (b.history || []); } catch {}
      const text = String(b.text || '').slice(0, 4000);
      if (!text && !fs.length) return res.status(400).json({ ok: false, error: 'Напишите сообщение или приложите инвойс' });
      res.json(await L.message({ req, who, text, files: fs, calcId: String(b.calcId || ''), history }));
    } catch (e) { res.status(500).json({ ok: false, error: 'Не получилось: ' + String(e.message || e).slice(0, 160) }); }
  });
  return L;
}

module.exports = { make, setup, route, clientRows, SCHEMES };
