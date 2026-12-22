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
const SCHEME_Q = 'По какой схеме будем работать?\n\n'
  + '1. Ваш контракт — товар вы покупаете и оплачиваете поставщику сами, от нас нужна только доставка.\n'
  + '2. Ваш контракт + растаможка — товар покупаете сами, от нас доставка и таможенное оформление.\n'
  + '3. Под ключ (наш контракт) — мы сами выкупим и оплатим товар поставщику, привезём и растаможим. От вас — только оплата нам в рублях, вы получаете товар от российской компании с документами.';
// если клиент сам сказал про растаможку и оплату — предлагаем подходящую схему первой, но выбирает он
function suggestedScheme(f) { f = f || {}; if (f.payVia === 'ours') return 'turnkey'; if (f.customs === 'yes') return 'own_customs'; if (f.customs === 'no' && f.payVia === 'client') return 'own'; return ''; }
function schemeQ(f) { const s = suggestedScheme(f); return (s ? 'Судя по вашим словам, подходит схема ' + SCHEMES[s].n + ' — ' + SCHEMES[s].short + '. Подтвердите или выберите другую.\n\n' : '') + SCHEME_Q; }
function schemeBtns(f) { const s = suggestedScheme(f); return s ? [SCHEME_BTNS[SCHEMES[s].n - 1]].concat(SCHEME_BTNS.filter((x, i) => i !== SCHEMES[s].n - 1)) : SCHEME_BTNS; }
const SCHEME_BTNS = [
  { label: '1. Ваш контракт (покупаете сами, от нас — доставка)', send: 'Схема 1' },
  { label: '2. Ваш контракт + растаможка (покупаете сами, от нас — доставка и таможня)', send: 'Схема 2' },
  { label: '3. Под ключ (мы выкупим, привезём и растаможим — от вас только оплата)', send: 'Схема 3' }];
// обязательные уточнения в конце каждого КП (можно заменить в настройках: settings.logist.kpNotes)
const KP_NOTES = [
  'Все доп. расходы (ИДК, взвешивание, осмотр, досмотр и т. д.), если возникнут, оплачиваются по факту.',
  'Возможно изменение стоимости при изменении веса, объёма, условий поставки.',
  'Перед отправкой ставку необходимо подтвердить.',
  'Дополнительные расходы (оплачиваются по факту возникновения): досмотр, ИДК, ПРР, хранение, использование контейнера, простои, штрафы (отмена/перенос брони), документальное оформление, индексация тарифа.'];

const EXTRACT = 'Ты — ВЭД-логист. Из документов клиента (инвойс, упаковочный лист, фото, анкета) и его сообщения извлеки данные о поставке. '
  + 'Сообщение может быть в любом виде: анкета «вопрос — ответ», список мест, свободный текст, адрес на китайском. Учитывай и то, что было ранее в диалоге.\n'
  + 'Ответь ТОЛЬКО JSON без пояснений:\n'
  + '{"items":[{"name":"","qty":0,"value":0,"gross":0,"net":0,"code":"","codeGuess":""}],"currency":"","invoiceTotal":0,"noValue":false,'
  + '"from":"","fromCountry":"","fromAddress":"","to":"","toAddress":"","places":0,"dims":"","volume":0,"gross":0,"net":0,"incoterms":"",'
  + '"modes":[],"urgent":false,"customs":"","payVia":"","paid":"","contactName":"","phone":"","comment":"",'
  + '"risks":{"certification":false,"chestnyZnak":false,"dangerous":false,"batteries":false,"sanctions":false,"notes":""},"docs":[],'
  + '"ack":"","questions":[]}\n'
  + 'Правила:\n'
  + '— НИЧЕГО НЕ ДОДУМЫВАЙ за клиента. Чего нет в данных — 0, "", false или []. Неясное — не заполняй, а спроси в questions.\n'
  + '— from/to — города по-русски (адрес в Китае → город: 济宁市 → Цзинин, 深圳 → Шэньчжэнь); fromAddress/toAddress — адрес как написан, если он дан.\n'
  + '— currency — CNY/USD/EUR/RUB ТОЛЬКО если валюта названа явно ($, дол., долларов, USD, ¥, юаней, RMB, €, евро, руб.). Сумма без валюты → currency "" и вопрос о валюте.\n'
  + '— noValue=true, если клиент сказал, что стоимости нет, она не важна, не знает её, или написал 0 в ответ на вопрос о стоимости.\n'
  + '— modes — только явно названные виды доставки: "air" (авиа, самолёт), "auto" (авто, машина, фура), "rail" (ЖД, поезд), "sea" (море); «любой», «все варианты», «посчитай всё» → ["any"].\n'
  + '— incoterms — EXW/FOB/FCA/CIF/DAP и т. п., если названы. urgent — только если сказано «срочно».\n'
  + '— customs: "yes" — нужна растаможка, "no" — растаможат сами; payVia: "ours" — нужна наша оплата поставщику / наш контракт, "client" — платят сами; paid: "yes"/"no" — оплачен ли товар.\n'
  + '— Список мест: places — сколько мест; gross — сумма весов брутто всех мест, кг; volume — сумма объёмов, м³ (из габаритов, если объёма нет; мм/см переведи сам). Числа без пробелов.\n'
  + '— value — стоимость позиции в валюте инвойса; code — код ТН ВЭД из документа; codeGuess — вероятный 10-значный код ТН ВЭД ЕАЭС по описанию.\n'
  + '— items: реальные товары; если товар не назван — items пустой (не пиши «Груз»).\n'
  + '— risks: certification — нужны сертификаты/декларации ЕАЭС; chestnyZnak — обязательная маркировка; dangerous/batteries — опасный груз, литиевые батареи; sanctions — двойное назначение/санкции.\n'
  + '— docs — распознанные документы: "invoice", "packing".\n'
  + '— ack — одна короткая живая фраза по-русски: что ты понял из ПОСЛЕДНЕГО сообщения клиента (например: «Понял, стоимость не важна — считаю только доставку.»). Без приветствий.\n'
  + '— questions — до 3 коротких уточнений о том, что в данных неоднозначно или противоречит (не спрашивай то, что уже известно). Например: «1710 — это доллары?», «Вес 1 кг — на всё место или на одну единицу?».';

// ---------- маршрутные правила ----------
const BORDER_CN = /маньчжур|manzhouli|суйфэн|suifenhe|эрлян|erenhot|erlian|хоргос|khorgos|урумчи|urumqi|хэйхэ|heihe|кашгар|kashgar|алашанькоу|alashankou|забайкальск|благовещенск|пограничн/i;
const URAL_SIB = /екатеринбург|челябинск|тюмен|курган|перм|уф[аеы]|магнитогорск|новосибирск|омск|томск|барнаул|кемерово|новокузнецк|красноярск|иркутск|улан-удэ|чит[аеы]\b|абакан|сургут|нижневартовск|оренбург/i;
const BLACK_SEA = /новороссийск|туапсе|анап|геленджик|краснодар|сочи|ростов|таганрог|темрюк|крым|севастопол|симферопол|феодоси|керч|ейск|азов/i;
const FAR_EAST = /владивосток|находк|уссурийск|арт[её]м|хабаровск|благовещенск|биробиджан|комсомольск-на-амуре|спасск-дальн|партизанск|большой камень|пограничн/i;
const MOSCOW = /москв|moscow|подольск|химк|балаших|мытищ|люберц|домодедов|красногорск|одинцов/i;
const EUROPE = /герман|germany|польш|poland|итал|italy|франц|france|нидерланд|netherlands|голланд|бельг|belgium|чех|czech|испан|spain|австри|austria|литв|латв|эстон|финлянд|швец|sweden|венгр|hungary|словак|словен|румын|болгар|греци|дани|denmark|португ|ирланд|европ|europe/i;

function route(f,airFactor=require('./estimate').DEFAULT_TARIFFS.air.factor) {
  const notes = [], prefer = [], avoid = [];
  const from = `${f.from || ''} ${f.fromCountry || ''}`, to = String(f.to || ''), gross = +f.gross || 0, vol = +f.volume || 0;
  let direct = false, domestic = !!to && !MOSCOW.test(to), europe = EUROPE.test(from);
  const chargeable = Math.max(gross, vol * airFactor);
  if (europe) notes.push('Европа → Россия: авто через страны ЕАЭС или Турцию с перегрузом на границе ЕС; санкционные позиции проверяем до отгрузки. Ставку по Европе подтверждает агент — в смете она ориентировочная.');
  if (gross && chargeable <= 150) { prefer.push('air', 'ltl_auto'); notes.push(`Груз лёгкий (${fmtNum(gross)} кг) — быстрее и выгоднее авиа или экспресс-авто; контейнер не нужен.`); }
  else if (f.urgent) { prefer.push('air', 'ltl_auto', 'ftl_auto'); notes.push('Срочно — предлагаю самый быстрый вариант.'); }
  if (BORDER_CN.test(from) && URAL_SIB.test(to)) {
    prefer.unshift('ftl_auto', 'ltl_auto'); avoid.push('lcl_sea', 'fcl_sea'); direct = true; domestic = false;
    notes.push(`Отправка из приграничного Китая (${f.from}) — прямое авто до ${f.to} без перегрузов через Москву: быстрее и без лишних плеч.`);
  }
  // Дальний Восток: из Китая напрямую через Пограничный / Суйфэньхэ (или морем), не через Москву
  let farEast = false;
  if (FAR_EAST.test(to)) {
    farEast = true; domestic = false;
    notes.push(`До ${f.to} из Китая везут напрямую — через погранпереход Пограничный / Суйфэньхэ или морем, не через Москву. Наши тарифы считаются до Москвы, поэтому цена ниже — ориентир сверху; ставку до ${f.to} подтвердит менеджер.`);
  }
  if (BLACK_SEA.test(to)) {
    avoid.push('lcl_sea', 'fcl_sea');
    notes.push(`В ${f.to} прямое море не предлагаю: прямые судозаходы в порты Чёрного моря ограничены, акватория в зоне риска. Надёжнее везти ЖД или авто до Москвы (или морем через Владивосток + ЖД до Москвы), дальше — выделенной фурой или сборным авто до места назначения. Так безопаснее, а сроки — реальные.`);
  }
  return { notes, prefer, avoid, direct, domestic, europe, farEast };
}

const fmtNum = n => Number(n || 0).toLocaleString('ru-RU', { maximumFractionDigits: 2 }).replace(/ /g, ' ');
const money = (n, c) => (Math.round(Number(n) * 100) / 100).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/ /g, ' ') + ' ' + ({ CNY: '¥', USD: '$', EUR: '€', RUB: '₽' }[c] || c);
const KIND_RU = { air: 'Авиа', ltl_auto: 'Авто, сборный груз', lcl_rail: 'ЖД, сборный груз', lcl_sea: 'Море + ЖД, сборный груз', fcl_rail: "ЖД, контейнер 40'", fcl_sea: "Море + ЖД, контейнер 40'", ftl_auto: 'Авто, машина целиком' };
// обращение: «Уважаемый Игорь, здравствуйте!» — по имени из ФИО; у компаний и без имени — «Здравствуйте!»
const MALE_A = /^(илья|никита|кузьма|фома|лука|савва|данила|гаврила|миша|саша|женя|валера|дима|паша|коля|ваня|вова|сережа|серёжа|лёша|леша|костя|гоша|юра)$/i;
function firstName(name) {
  const w = String(name || '').replace(/[«»"]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!w.length || /^(ооо|ип|ао|пао|зао|оао|llc|ltd|co\.?)$/i.test(w[0]) || w.some(x => /^[A-ZА-ЯЁ]{2,}$/.test(x) && x.length > 3)) return '';
  if (w.length >= 3 && /(вич|вна|ична|оглы|кызы)$/i.test(w[2])) return w[1] + ' ' + w[2];
  if (w.length === 2 && /(вич|вна|ична)$/i.test(w[1])) return w[0] + ' ' + w[1];
  return /^[А-ЯЁA-Z][а-яёa-z-]+$/.test(w[0]) ? w[0] : '';
}
function greeting(name) {
  const n = firstName(name); if (!n) return 'Здравствуйте!';
  const first = n.split(' ')[0], fem = /[ая]$/i.test(first) && !MALE_A.test(first) || /вна$/i.test(n);
  return (fem ? 'Уважаемая ' : 'Уважаемый ') + n + ', здравствуйте!';
}
const isAir = kind => kind === 'air';
const ddmmyyyy = d => String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear();
// валидность: авиа — 3 дня, остальные виды — 5 дней
function validUntil(kind, now) { const d = new Date(now || Date.now()); d.setDate(d.getDate() + (isAir(kind) ? 3 : 5)); return ddmmyyyy(d); }
// километраж по маршруту (оценка): авиа — по прямой; ЖД/авто — через Забайкальск и Москву; море — до Владивостока и ЖД
function routeKm(f, kind, rt) {
  const C = n => PLACES.coords(n), hv = (a, b) => { if (!a || !b) return null; const R = 6371, t = x => x * Math.PI / 180, dl = t(b.lat - a.lat), dn = t(b.lon - a.lon), h = Math.sin(dl / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
  const A = C(f.from), Z = C(f.to), M = C('Москва'); if (!A || !Z) return null;
  const leg = (a, b, k) => { const v = hv(a, b); return v == null ? null : v * k; };
  let parts;
  if (isAir(kind)) parts = [leg(A, Z, 1.05)];
  else if (/sea/.test(kind || '')) parts = [leg(A, C('Владивосток'), 1.35), leg(C('Владивосток'), M, 1.45), rt && rt.domestic ? leg(M, Z, 1.25) : 0];
  else if (rt && (rt.direct || rt.farEast)) parts = [leg(A, Z, 1.25)];
  else parts = [leg(A, C('Забайкальск'), 1.25), leg(C('Забайкальск'), M, 1.3), rt && rt.domestic ? leg(M, Z, 1.25) : 0];
  if (parts.some(x => x == null)) return null;
  return Math.round(parts.reduce((x, y) => x + y, 0) / 50) * 50;
}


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
  const airFactor=()=>require('./estimate').mergeTariffs(ctx.store.load().settings?.tariffs).air.factor;
  const { store } = ctx;
  const db = () => store.load();
  // номер расчёта — криптостойкий (128 бит): по нему открывается КП, угадать или перебрать нельзя
  const newId = () => require('crypto').randomBytes(16).toString('hex');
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
    for (const k of ['from', 'fromCountry', 'to', 'dims', 'incoterms', 'contactName', 'phone']) if (b[k]) o[k] = String(b[k]).slice(0, 120);
    for (const k of ['fromAddress', 'toAddress', 'comment']) if (b[k]) o[k] = String(b[k]).slice(0, 400);
    if (b.currency && /^(CNY|USD|EUR|RUB)$/i.test(String(b.currency).trim())) o.currency = String(b.currency).trim().toUpperCase();
    for (const k of ['invoiceTotal', 'places', 'volume', 'gross', 'net']) if (+b[k] > 0) o[k] = +b[k];
    if (+b.invoiceTotal > 0) o.noValue = false; else if (b.noValue) { o.noValue = true; o.invoiceTotal = 0; }
    if (b.urgent) o.urgent = true;
    for (const k of ['customs', 'payVia', 'paid']) if (b[k]) o[k] = String(b[k]).toLowerCase().slice(0, 10);
    const MODES = ['air', 'auto', 'rail', 'sea', 'any'];
    const md = (Array.isArray(b.modes) ? b.modes : []).map(x => String(x).toLowerCase()).filter(x => MODES.includes(x));
    if (md.length) o.modes = md.includes('any') ? ['any'] : [...new Set(md)];
    const items = (Array.isArray(b.items) ? b.items : []).filter(x => x && (x.name || x.value || x.code)).slice(0, 60).map(x => ({ name: String(x.name || '').slice(0, 160), qty: +x.qty || 0, value: +x.value || 0, gross: +x.gross || 0, net: +x.net || 0, code: String(x.code || '').replace(/\D/g, '').slice(0, 10), codeGuess: String(x.codeGuess || '').replace(/\D/g, '').slice(0, 10) }));
    if (items.length) {
      if (!o.items || !o.items.length || items.some(x => x.value)) o.items = items.map((x, i) => Object.assign({}, (o.items || [])[i] || {}, x, { gross: x.gross || ((o.items || [])[i] || {}).gross || 0 }));
      else o.items = o.items.map((x, i) => Object.assign({}, x, { gross: x.gross || (items[i] || {}).gross || 0, net: x.net || (items[i] || {}).net || 0 }));
    }
    const r = Object.assign({}, o.risks || {}); for (const k of ['certification', 'chestnyZnak', 'dangerous', 'batteries', 'sanctions']) if (b.risks && b.risks[k]) r[k] = true;
    if (b.risks && b.risks.notes) r.notes = String(b.risks.notes).slice(0, 400); o.risks = r;
    o.docs = [...new Set([...(o.docs || []), ...((Array.isArray(b.docs) ? b.docs : []).filter(x => /invoice|packing/.test(x)))])];
    if (!o.invoiceTotal && !o.noValue && o.items && o.items.length) o.invoiceTotal = o.items.reduce((s, x) => s + (x.value || 0), 0);
    if (!o.gross && o.items) { const g = o.items.reduce((s, x) => s + (x.gross || 0), 0); if (g) o.gross = g; }
    return o;
  }
  // без чего ставку не посчитать: откуда, куда, вес и объём, вид доставки (стоимость товара нужна только для растаможки и «под ключ»)
  function missing(f) {
    const m = [];
    if (!f.from) m.push('откуда везём (город или адрес поставщика)'); if (!f.to || /^(росси[яи]|рф|russia|россию)$/i.test(String(f.to).trim())) m.push('куда доставить (город в России)');
    if (!(+f.gross > 0)) m.push('вес брутто, кг');
    if (!(+f.volume > 0)) m.push('объём, м³');
    if (!(f.modes && f.modes.length)) m.push('вид доставки: авиа, авто, ЖД или море (можно несколько — сравню)');
    return m;
  }
  // уточнения, без которых расчёт неточный, но возможен
  function clarify(f) {
    const q = [];
    if (+f.invoiceTotal > 0 && !f.currency) q.push('Стоимость ' + fmtNum(f.invoiceTotal) + ' — в какой валюте: доллары, юани или евро?');
    return q;
  }
  const MODE_RU = { air: 'авиа', auto: 'авто', rail: 'ЖД', sea: 'море', any: 'любой — сравню варианты' };
  function summary(f) {
    const L = [];
    const goods = (f.items || []).filter(x => x.name && !/^(груз|товар|cargo|goods)$/i.test(String(x.name).trim()));
    if (goods.length) L.push('Товар: ' + goods.slice(0, 6).map(x => x.name + (x.qty ? ' — ' + fmtNum(x.qty) + ' шт.' : '')).join('; ') + (goods.length > 6 ? ` и ещё ${goods.length - 6}` : ''));
    if (f.from || f.to) L.push('Маршрут: ' + [f.incoterms, f.from || '?'].filter(Boolean).join(' ') + ' → ' + (f.to || '?'));
    if (f.fromAddress) L.push('Забор: ' + f.fromAddress);
    if (f.toAddress) L.push('Доставка: ' + f.toAddress);
    const w = [f.places && fmtNum(f.places) + ' мест', f.gross && 'брутто ' + fmtNum(f.gross) + ' кг', f.net && 'нетто ' + fmtNum(f.net) + ' кг', f.volume && fmtNum(f.volume) + ' м³'].filter(Boolean);
    if (w.length) L.push('Груз: ' + w.join(', '));
    if (f.modes && f.modes.length) L.push('Вид доставки: ' + f.modes.map(x => MODE_RU[x] || x).join(', ') + (f.urgent ? ' (срочно)' : ''));
    if (+f.invoiceTotal > 0) L.push('Стоимость товара: ' + (f.currency ? money(f.invoiceTotal, f.currency) : fmtNum(f.invoiceTotal) + ' (валюта не указана)'));
    else if (f.noValue) L.push('Стоимость товара: не указана — считаю только доставку');
    const extra = [f.customs === 'yes' && 'нужна растаможка', f.customs === 'no' && 'растаможка своя', f.payVia === 'ours' && 'нужна оплата поставщику через нас', f.payVia === 'client' && 'поставщику платите сами', f.paid === 'yes' && 'товар оплачен', f.paid === 'no' && 'товар ещё не оплачен'].filter(Boolean);
    if (extra.length) L.push('Условия: ' + extra.join(', '));
    if (f.contactName || f.phone) L.push('Контакт: ' + [f.contactName, f.phone].filter(Boolean).join(', '));
    if (f.comment) L.push('Комментарий: ' + f.comment);
    const r = f.risks || {}, rs = [r.certification && 'нужны сертификаты/декларации ЕАЭС', r.chestnyZnak && 'обязательная маркировка «Честный знак»', (r.dangerous || r.batteries) && 'опасный груз / батареи — особые условия перевозки', r.sanctions && 'возможны санкционные ограничения — проверим до отгрузки'].filter(Boolean);
    if (rs.length) L.push('Риски: ' + rs.join('; '));
    if (!(f.docs || []).includes('packing') && (f.docs || []).includes('invoice') && !f.volume) L.push('Упаковочного листа нет — уточните объём в м³; пришлите packing list, расчёт станет точнее');
    return L.join('\n');
  }
  // ставка без точного адреса — ориентировочная
  const approxNote = f => !f.fromAddress ? 'Ставка ориентировочная: точного адреса поставщика нет — считаю от города ' + (f.from || 'отправления') + '.' : '';

  // ---------- 2–4. маршрут и смета ----------
  async function quote(c, scheme) {
    const f = c.facts, rt = route(f, airFactor());
    let rates = null; try { rates = await ctx.rates(); } catch {}
    const R = (rates && rates.rates) || {};
    const est = ctx.estimate({ incoterms: f.incoterms || '', from: f.from, to: rt.direct ? f.to : 'Москва', weight: f.gross, volume: f.volume, places: f.places, dangerous: !!((f.risks || {}).dangerous || (f.risks || {}).batteries) }, +R.USD || 0);
    let opts = est && est.ok ? est.options.filter(o => !rt.avoid.includes(o.kind)) : [];
    // только те виды доставки, о которых просил клиент
    const want = (f.modes || []).filter(x => x !== 'any');
    if (want.length) { const ok = o => want.some(m => (m === 'air' && o.kind === 'air') || (m === 'auto' && /auto/.test(o.kind)) || (m === 'rail' && /rail/.test(o.kind)) || (m === 'sea' && /sea/.test(o.kind))); const only = (est && est.ok ? est.options : []).filter(ok); if (only.length) opts = only; }
    let pick = null; if (c.mode) pick = opts.find(o => o.kind === c.mode) || null; if (!pick) for (const k of rt.prefer) { pick = opts.find(o => o.kind === k); if (pick) break; }
    pick = pick || opts.find(o => o.kind === (est || {}).recommended) || opts[0] || null;
    // доставка по России от Москвы (ориентир; ставки — в настройках «logist»)
    let dom = null;
    if (rt.domestic && f.to) {
      const a = PLACES.coords('Москва'), b = PLACES.coords(f.to);
      if (a && b) {
        const km = Math.round(Math.hypot(b.lat - a.lat, (b.lon - a.lon) * Math.cos(a.lat * Math.PI / 180)) * 111 * 1.25);
        const C = cfg(), ftl = pick && /fcl|ftl/.test(pick.kind) || (+f.gross || 0) >= 5000;
        const rub = ftl ? Math.max(C.ftlMinRub, km * C.ftlPerKm) : Math.max(C.ltlMinRub, Math.max(+f.gross || 0, (+f.volume || 0) * 250) * km * C.ltlRubPerKgKm);
        dom = { km, rub: Math.round(rub / 100) * 100 + CONTRACT.DEFAULTS.markups.delivery.amount, label: (ftl ? 'выделенная машина' : 'сборное авто') + ' Москва → ' + f.to + ' (≈' + fmtNum(km) + ' км)' };
      }
    }
    const S = (() => { const s = db().settings || {}, v = Object.assign({}, VED.DEFAULTS, s.ved || {}); return Object.assign({}, s.contract || {}, { feeScale: v.feeScale, radioFee: v.radioFee, taxPct: v.taxOnExpensesPct }); })();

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
    const markups = []; // runEstimate includes customer margins.
    const input = { mode: scheme === 'turnkey' ? 'our' : 'client', currency: cur, items, freight, markups, payment: 'cbr', td: false,
      borderShare: S.borderSplitPercent != null ? S.borderSplitPercent : 30, includeCustoms: scheme === 'own_customs', declarant: scheme === 'own' ? 'none' : scheme === 'own_customs' ? 'ecp' : undefined };
    const k = CONTRACT.calc(input, { rates: R, rateDate: rates && rates.date, settings: S });
    const rows = clientRows(k);
    const rate = cur === 'RUB' ? 1 : +R[cur] || 0;
    const dutyUnknown = scheme !== 'own' && items.some(x => !x.duty);
    return { scheme, route: rt, pick, dom, k, rows, currency: cur, total: k.total, rub: rate ? Math.round(k.total * rate) : null, rateDate: (rates && rates.date) || '', rate,
      guessed: items.some(x => x.guessed), dutyUnknown, missing: k.missing || [], options: opts.slice(0, 4) };
  }

  // что входит в ставку «под ключ» — только то, что действительно посчитано
  function included(q, f) {
    const keys = new Set(q.k.lines.map(l => l.key)), inc = [];
    if (keys.has('invoice')) inc.push('инвойс');
    if (keys.has('invoice') || keys.has('payment')) inc.push('оплата инвойса поставщику');
    if (q.k.lines.some(l => /^freight0?$/.test(l.key))) inc.push('фрахт + локальные расходы по Китаю');
    if (keys.has('customs')) inc.push('таможенные платежи (пошлина и НДС)');
    if (keys.has('fee')) inc.push('таможенный сбор');
    if (keys.has('declarant')) inc.push('таможенное оформление');
    if (keys.has('insurance')) inc.push('страхование груза');
    if (keys.has('chz')) inc.push('ЧЗ (Честный знак)');
    if (q.dom) inc.push('доставка по России до места назначения (' + f.to + ')');
    return inc;
  }
  function transit(q) {
    if (!q.pick || !q.pick.days) return '';
    const add = q.dom ? Math.max(1, Math.ceil(q.dom.km / 500)) : 0, d = q.pick.days.map(x => x + add);
    return d[0] === d[d.length - 1] ? d[0] + ' дн.' : d[0] + '–' + d[d.length - 1] + ' дн.';
  }
  const notes = () => { const n = (db().settings || {}).logist; return n && Array.isArray(n.kpNotes) && n.kpNotes.length ? n.kpNotes : KP_NOTES; };
  // КП письмом: обращение → «по вашему запросу» → ставка (маршрут, км, срок) → стоимость → валидность → уточнения
  function letter(c, q, o) {
    o = o || {}; const f = c.facts, L = [];
    const kind = q.pick && q.pick.kind, km = routeKm(f, kind, q.route), valid = validUntil(kind, o.now);
    L.push(greeting(o.name || c.name), '', 'По вашему запросу:');
    const goods = (f.items || []).map(x => x.name).filter(Boolean);
    if (goods.length) L.push('Груз: ' + goods.slice(0, 4).join('; ') + (goods.length > 4 ? ' и ещё ' + (goods.length - 4) + ' поз.' : ''));
    const w = [f.gross && fmtNum(f.gross) + ' кг', f.volume && fmtNum(f.volume) + ' м³', f.places && fmtNum(f.places) + ' мест'].filter(Boolean);
    if (w.length) L.push('Вес и габариты: ' + w.join(', '));
    L.push('Маршрут: ' + [f.incoterms, f.from].filter(Boolean).join(' ') + (f.fromCountry && !String(f.from || '').includes(f.fromCountry) ? ', ' + f.fromCountry : '') + ' — ' + (f.to || ''));
    if (f.invoiceTotal) L.push('Стоимость товара по инвойсу: ' + money(f.invoiceTotal, q.currency));
    L.push('Оплата: ' + (q.scheme === 'turnkey' ? 'через наш контракт — поставщику платим мы' : 'напрямую поставщику, по вашему контракту'));
    L.push('', 'Могу предложить следующую ставку:');
    L.push('Маршрут: ' + (kind ? KIND_RU[kind] + (q.pick.units > 1 ? ' (' + q.pick.note.split(' · ')[0] + ')' : '') + ', ' : '') + (f.from || '') + (kind && !isAir(kind) && !q.route.direct && !q.route.farEast ? (/sea/.test(kind) ? ' — Владивосток' : ' — Забайкальск') + (q.dom ? ' — Москва' : '') : '') + ' — ' + (f.to || '') + (km ? ' (≈ ' + fmtNum(km) + ' км)' : ''));
    const tr = transit(q); if (tr) L.push('Транзитное время — ' + tr);
    for (const n of q.route.notes.slice(0, 2)) L.push('• ' + n);
    L.push('');
    if (q.scheme === 'turnkey') {
      L.push('Стоимость под наш контракт составит — ' + money(q.total, q.currency) + ' (покупка самого товара уже входит в эту стоимость), в ставку включено:');
      for (const x of included(q, f)) L.push('- ' + x);
      if ((f.risks || {}).certification) L.push('ДС / СС (декларация или сертификат соответствия) для этого товара нужны — стоимость оформления уточню отдельно.');
      L.push('Дополнительные расходы (ИДК, взвешивание и т. д.) в ставку не включены, при их возникновении они оплачиваются по факту.');
    } else {
      L.push('Стоимость (' + SCHEMES[q.scheme].title.toLowerCase() + '):');
      for (const r of q.rows) L.push('- ' + r.label + ' — ' + money(r.amount, q.currency));
      L.push('Итого — ' + money(q.total, q.currency));
      if (q.scheme === 'own' && +f.invoiceTotal > 0 && !f.noValue && q.k.customs && q.k.customs.paymentsRub) L.push('Таможенные платежи при растаможке на ваш контракт — справочно ≈ ' + money(q.k.customs.paymentsRub, 'RUB') + ' (оплачиваете сами).');
    }
    if (q.rub && q.currency !== 'RUB') L.push('≈ ' + money(q.rub, 'RUB') + ' по курсу ЦБ РФ' + (q.rateDate ? ' на ' + q.rateDate : '') + '.');
    L.push('', 'Ставка валидна до ' + valid + ' г. Если срок действия истёк, ставку необходимо обновить.');
    const fine = [];
    if (!f.fromAddress) fine.push('точного адреса поставщика нет — ставка посчитана от города ' + (f.from || 'отправления'));
    if (q.guessed) fine.push('код ТН ВЭД подобран по описанию — окончательно его определит декларант');
    if (q.dutyUnknown) fine.push('по части позиций нет ставки пошлины — пришлите коды ТН ВЭД, пересчитаю');
    if (q.pick && q.pick.source !== 'base') fine.push(q.route && q.route.farEast ? 'ставка доставки посчитана по тарифу до Москвы — до ' + (f.to || 'вашего города') + ' напрямую обычно дешевле, подтвердим у перевозчика' : 'ставка доставки — ориентир по рынку, подтвердим у перевозчика');
    if (fine.length) L.push('Расчёт предварительный: ' + fine.join('; ') + '.');
    L.push('', 'Необходимые уточнения по ставкам:'); for (const n of notes()) L.push('*' + n);
    return { text: L.join('\n'), valid, km, transit: tr };
  }
  // совместимость: краткий текст (заявка администратору, старые места)
  function quoteText(q, f) { return letter({ facts: f, name: '' }, q).text; }

  function kpData(c, q, o) {
    const f = c.facts, lt = letter(c, q, o), turnkey = q.scheme === 'turnkey', kind = q.pick && q.pick.kind;
    return { client: c.name || '', greeting: greeting((o && o.name) || c.name), from: [f.incoterms, f.from].filter(Boolean).join(' '), to: f.to || '',
      cargo: (f.items || []).slice(0, 3).map(x => x.name).filter(Boolean).join(', ').slice(0, 200), weight: f.gross || 0, volume: f.volume || 0, places: f.places ? fmtNum(f.places) + ' мест' : '',
      transport: kind ? KIND_RU[kind] : '', transit: lt.transit, valid: lt.valid + ' г.', km: lt.km ? '≈ ' + fmtNum(lt.km) + ' км' : '',
      pay: turnkey ? 'Через наш контракт — поставщику платим мы' : 'Напрямую поставщику, по вашему контракту',
      title: turnkey ? 'Стоимость под наш контракт (покупка товара уже входит)' : 'Стоимость: ' + SCHEMES[q.scheme].title.toLowerCase(),
      total: q.total, sign: ({ CNY: '¥', USD: '$', EUR: '€', RUB: '₽' }[q.currency] || q.currency), word: q.currency, rub: q.rub, rateDate: q.rateDate,
      rows: turnkey ? [] : q.rows.map(r => ({ label: r.label, amount: r.amount })), inc: turnkey ? included(q, f) : [],
      date: new Date().toLocaleDateString('ru-RU'), number: 'IO-' + String(c.id || '').slice(0, 6).toUpperCase(),
      extra: (turnkey ? 'Дополнительные расходы (ИДК, взвешивание и т. д.) в ставку не включены, при их возникновении они оплачиваются по факту. ' : '') + 'Ставка валидна до ' + lt.valid + ' г. Если срок действия истёк, ставку необходимо обновить.',
      notes: notes() };
  }
  function pdfOf(c, q, o) { return require('./kp-pdf').build(kpData(c, q, o)); }
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  function kpHtml(q, f, text) { return '<div class="kp kp-logist"><pre style="white-space:pre-wrap;font:inherit;margin:0">' + esc(text || quoteText(q, f)) + '</pre></div>'; }

  // клиенту: «Мои КП» + Telegram (PDF и текст) + почта (PDF и текст)
  async function deliver(c, q, u, lt) {
    const d = db(), data = kpData(c, q, { name: u && u.name });
    const out = { cabinet: false, telegram: false, email: false };
    if (u) {
      if (!Array.isArray(d.clientKps)) d.clientKps = [];
      d.clientKps.unshift({ id: newId(), dealId: null, uid: u.id, number: data.number, title: 'КП: ' + [c.facts.from, c.facts.to].filter(Boolean).join(' → '), createdAt: new Date().toISOString(), by: 'Робот-помощник',
        total: q.total, currency: q.currency, rub: q.rub, route: [c.facts.from, c.facts.to].filter(Boolean).join(' — '), cargo: data.cargo, valid: data.valid, html: kpHtml(q, c.facts, lt.text), text: lt.text.slice(0, 8000) });
      d.clientKps = d.clientKps.slice(0, 5000); store.save(d); out.cabinet = true;
      if (ctx.deliverKp) { try { const s = await ctx.deliverKp(u, data, lt.text); out.telegram = !!s.telegram; out.email = !!s.email; } catch {} }
    }
    return out;
  }
  // гость оставил почту — PDF и текст на почту
  async function mailGuest(c, q, lt) {
    if (!c.email || !ctx.sendMail) return false;
    try { const pdf = pdfOf(c, q); return !!(await ctx.sendMail(c.email, 'Коммерческое предложение IOMASTAVKA ' + kpData(c, q).number, lt.text + '\n\nIOMASTAVKA', [{ filename: pdf.name, content: pdf.buffer }])); } catch { return false; }
  }
  // администратору в Telegram: само КП (PDF + полный текст), затем короткая шапка заявки и документ клиента
  async function lead(c, q, via) {
    if (!ctx.tg || !ctx.tg.ready || !ctx.tg.ready() || !process.env.TELEGRAM_CHAT_ID) return;
    const chat = process.env.TELEGRAM_CHAT_ID;
    const head = 'КП подготовлено роботом (' + via + ')' + (c.name ? '\nКлиент: ' + c.name : '') + (c.contact ? '\nКонтакт: ' + c.contact : '') + (c.email ? '\nПочта: ' + c.email : '') + (q ? '\nСхема: ' + SCHEMES[q.scheme].title : '');
    if (q) {
      try { const pdf = pdfOf(c, q); if (ctx.tg.sendDocument) await ctx.tg.sendDocument(chat, pdf.buffer, pdf.name, head.slice(0, 1000)); else await ctx.tg.send(chat, head); } catch { try { await ctx.tg.send(chat, head); } catch {} }
      const text = letter(c, q).text; for (let i = 0; i < text.length; i += 3900) { try { await ctx.tg.send(chat, text.slice(i, i + 3900)); } catch {} }
    } else { try { await ctx.tg.send(chat, (head + '\n' + summary(c.facts)).slice(0, 3900)); } catch {} }
    if (c.file && c.file.b64 && ctx.tg.sendDocument) { try { await ctx.tg.sendDocument(chat, Buffer.from(c.file.b64, 'base64'), c.file.name, 'Документ клиента'); } catch {} }
  }

  // ---------- диалог ----------
  const SCHEME_RE = [['turnkey', /(^|\b|схем\S*\s*)3\b|под\s*ключ|наш\S* контракт|выкуп/i], ['own_customs', /(^|\b|схем\S*\s*)2\b|растаможк|таможенн\S* оформлен|\+\s*тамож/i], ['own', /(^|\b|схем\S*\s*)1\b|только логистик|ваш контракт|свой контракт|мой контракт/i]];
  function schemeOf(t) { t = String(t || '').trim(); if (t.length > 120) return null; for (const [k, re] of SCHEME_RE) if (re.test(t)) return k; return null; }
  const LOGISTIC = /инвойс|invoice|packing|упаковоч|груз|достав|контейнер|ставк|рассчит|посчитай|сколько стоит|кг\b|м³|м3|из\s+[А-ЯA-Z]|в\s+[А-ЯA-Z]\S+\s*$/i;

  // намерения клиента посреди расчёта: отмена, «передумал», новый файл вместо старого
  const CANCEL_RE = /^\s*(отмен\S*|стоп|хватит|не надо\S*|не нужно\S*|передумал\S*|cancel|stop)(?=[\s.,!?)]|$)|не\s+(надо|нужно|стоит)\s+(больше\s+)?(счита|рассчит|посчит)|не\s+(считай|считайте|рассчитывай)|больше не (надо|нужно|считай)|передумал|отбой|забудь|не актуально|неактуально/i;
  const REPLACE_RE = /не тот (файл|документ|инвойс)|другой (файл|инвойс|документ)|обновл\S* (файл|инвойс|документ|версия)|вместо (этого|предыдущ)|замени|новый (файл|инвойс)|по новой|заново|сначала/i;
  const ADD_RE = /дополн|ещё (один|файл|документ)|упаковочн|packing|к (этому|тому же) (инвойсу|расчёту)/i;
  function isCancel(t) { t = String(t || '').trim(); return !!t && t.length <= 160 && CANCEL_RE.test(t); }
  // похоже ли сообщение на ответ на вопрос «уточните …» (город, вес, сумма), а не на новую тему
  function looksLikeAnswer(t, c) {
    t = String(t || '').trim(); if (!t) return false;
    if (/\d/.test(t)) return true;
    if (t.length <= 60 && /(^|[\s,.;:—-])[А-ЯЁA-Z][а-яёa-z-]{2,}/.test(t) && !/\?\s*$/.test(t)) return true;
    return /^(в|до|из)\s+\S+/i.test(t) && t.length <= 60;
  }

  async function message({ req, who, text, files, calcId, history, onExtract }) {
    let c = calcId && find(calcId); if (c && who.role!=='admin' && (c.role==='admin' || (c.uid && c.uid !== who.uid))) c = null;
    if (c && c.closed) c = null;
    // «отмена», «не надо считать», «передумал» — сразу останавливаемся
    if (!files.length && isCancel(text)) {
      if (c) { c.closed = true; c.closedAt = new Date().toISOString(); save(c); }
      return { ok: true, calcId: null, reset: true, answer: 'Хорошо, расчёт остановил. Если передумаете — пришлите инвойс или напишите, что и куда везём. Могу ответить на любой другой вопрос.' };
    }
    // прислали новый файл вместо предыдущего — начинаем расчёт заново
    let replaced = false;
    if (c && files.length && (REPLACE_RE.test(text || '') || (c.file && !ADD_RE.test(text || '')))) { c.closed = true; save(c); c = null; replaced = true; }
    const hist = (history || []).slice(-6).map(m => (m.role === 'user' ? 'Клиент: ' : 'Робот: ') + String(m.text || m.content || '').slice(0, 600)).join('\n');
    const reply = (o) => Object.assign({ ok: true, calcId: c ? c.id : null }, o);
    if (!files.length && AS.isSmallTalk(text)) { const nm = who.role === 'client' ? String(who.name || '').split(/\s+/)[0] : ''; const t = AS.smallReply(text, nm, who.role !== 'admin'); if (t) return reply({ answer: t + (/помочь\?$/.test(t) ? ' Пришлите инвойс — посчитаю доставку за минуту.' : '') }); }
    // гость оставил почту — запомним и, если КП уже готово, отправим
    const em = String(text || '').match(/[\w.+-]+@[\w-]+\.[\w.-]+/);
    if (c && em && !files.length) {
      c.email = em[0].toLowerCase(); save(c);
      if (c.quote) { let q = null; try { q = await quote(c, c.scheme); } catch {} if (q) { const lt = letter(c, q); const ok = await mailGuest(c, q, lt); return reply({ answer: ok ? 'Отправил КП на ' + c.email + ' — PDF и текст.' : 'Почту записал. Отправить письмо сейчас не получилось — менеджер пришлёт КП вручную.', buttons: [{ label: 'Скачать КП (PDF)', href: '/api/logist/kp/' + c.id + '.pdf' }] }); } }
    }
    // выбор схемы → КП: текст здесь + PDF; клиенту — в кабинет, Telegram и на почту; гостю — Telegram или почта
    // выбор варианта доставки: «Вариант 2» или название («авиа»)
    const vm = String(text || '').trim().match(/^вариант\s*(\d)/i);
    if(c?.variants?.length && !files.length && (vm||schemeOf(text)||c.variants.some(v=>String(text).toLowerCase()===v.label.split(',')[0].toLowerCase())) &&
       c.tariffStamp!==require('./handbook').stamp())return reply({answer:'Тарифы изменились или наступил новый день. Пересчитайте доставку перед выбором варианта.'});
    if (c && c.facts && c.variants && c.variants.length && !files.length && (vm || (String(text || '').length < 40 && c.variants.some(v => new RegExp('^' + v.label.split(',')[0].replace(/[+()]/g, '.'), 'i').test(String(text).trim()))))) {
      const v = vm ? c.variants[+vm[1] - 1] : c.variants.find(v => new RegExp('^' + v.label.split(',')[0].replace(/[+()]/g, '.'), 'i').test(String(text).trim()));
      if (v) { c.mode = v.kind; save(c); return reply({ answer: 'Беру ' + v.label.toLowerCase() + ' — ' + money(v.price, v.currency || 'USD') + ', ' + v.days + '.\n\n' + schemeQ(c.facts), buttons: schemeBtns(c.facts) }); }
    }
    const sch = schemeOf(text);
    if (c && c.facts && sch && !files.length && !missing(c.facts).length) {
      // растаможка и «под ключ» без стоимости товара и её валюты не считаются — спрашиваем, а не додумываем
      if (sch !== 'own' && !(+c.facts.invoiceTotal > 0 && c.facts.currency)) {
        c.pendingScheme = sch; save(c);
        const why = +c.facts.invoiceTotal > 0 ? 'Уточните валюту стоимости ' + fmtNum(c.facts.invoiceTotal) + ': доллары, юани или евро?' : 'Для этого нужна стоимость товара по инвойсу и её валюта — например, «1710 USD».';
        return reply({ answer: (sch === 'turnkey' ? 'Схема «под ключ»' : 'Схема с растаможкой') + ' считает пошлину и НДС от стоимости товара. ' + why + '\nЕсли стоимости пока нет — выберите схему 1, посчитаю только доставку.', buttons: [{ label: '1. Только доставка', send: 'Схема 1' }, { label: 'Отменить расчёт', send: 'отмена' }] });
      }
      let q; try { q = await quote(c, sch); } catch (e) { return reply({ answer: 'Не получилось посчитать: ' + e.message + '. Менеджер свяжется с вами.' }); }
      const u = who.role === 'client' ? (db().users || []).find(x => x.id === who.uid) : null;
      if (u) c.name = c.name || u.name || u.company || '';
      c.scheme = sch; c.quote = { total: q.total, currency: q.currency, rub: q.rub, rows: q.rows, scheme: sch, kind: q.pick && q.pick.kind }; c.quotedAt = new Date().toISOString(); save(c);
      const lt = letter(c, q, { name: u && u.name }), pdfBtn = { label: 'Скачать КП (PDF)', href: '/api/logist/kp/' + c.id + '.pdf' };
      if (u) {
        const s = await deliver(c, q, u, lt); lead(c, q, 'клиент на сайте').catch(() => {});
        const where = ['в личном кабинете («Мои КП»)', s.telegram && 'в Telegram', s.email && 'на почту ' + u.email].filter(Boolean);
        return reply({ answer: lt.text + '\n\nКП (PDF и текст) — ' + where.join(', ') + '.' + (!s.telegram ? ' Чтобы получать КП в Telegram, привяжите его в личном кабинете.' : ''), buttons: [pdfBtn, { label: 'Открыть «Мои КП»', href: '#cabinet' }] });
      }
      lead(c, q, who.role === 'admin' ? 'проверка администратором' : 'гость на сайте').catch(() => {});
      const btns = [pdfBtn]; const bot = await ctx.botName(); if (bot && who.role !== 'admin') btns.push({ label: 'Получить КП в Telegram', href: 'https://t.me/' + bot + '?start=calc_' + c.id });
      let tail = '';
      if (who.role !== 'admin') { if (c.email) tail = (await mailGuest(c, q, lt)) ? '\n\nКП отправлено на ' + c.email + '.' : ''; else tail = '\n\nОтправлю КП в Telegram (кнопка ниже) или на почту — просто напишите адрес.'; }
      return reply({ answer: lt.text + tail, buttons: btns });
    }
    // документы или данные о грузе → разбор (в разговоре о расчёте любое не-вопросительное сообщение — уточнение)
    const CARGO_DATA = /\d[\d\s.,]*\s*(кг|kg|т\b|тонн|м³|м3|cbm|шт|pcs|мест|паллет|¥|юан|\$|usd|cny|€|eur|руб)|посчита|рассчита|смет|инвойс|упаковоч|ставк/i;
    const plainQuestion = !files.length && /\?\s*$|^(сколько (идёт|идет|едет|дней|времени)|как |что |почему|какие|какой|какая|можно ли|есть ли|где )/i.test(text || '') && !CARGO_DATA.test(text || '');
    const pendingAnswer = !!(c && c.facts && !plainQuestion && String(text || '').trim());
    if (!plainQuestion && (files.length || (text && ((LOGISTIC.test(text) && CARGO_DATA.test(text)) || pendingAnswer)))) {
      if (!ctx.ai || !ctx.ai.enabled()) return reply({ answer: who.role === 'admin' ? 'Не могу прочитать данные: ни один ИИ-ключ сейчас не отвечает. Проверьте ключи в Render (раздел Environment).' : 'Сейчас не могу разобрать данные автоматически. Оставьте телефон — менеджер посчитает вручную.' });
      let facts;
      const known = c && c.facts ? '\n\nУже известно по расчёту: ' + JSON.stringify(Object.assign({}, c.facts, { items: (c.facts.items || []).slice(0, 5) })).slice(0, 2500) : '';
      try { facts = await extract(files, text, hist + known); } catch (e) { return reply({ answer: 'Не получилось прочитать' + (files.length ? ' документ' : ' сообщение') + (who.role === 'admin' ? ' (' + String(e.message || e).slice(0, 160) + ')' : '') + '. ' + (files.length ? 'Пришлите инвойс в PDF, Excel или чётким фото.' : 'Напишите, пожалуйста, иначе: откуда, куда, вес и объём и как везти.') }); }
      if(onExtract&&files.length)onExtract((facts.items||[]).map(x=>[x.name,x.code].filter(Boolean).join(' ')).join('\n'));
      // явные ответы — без ИИ: «нет стоимости», «0», «не важна»
      const tt = String(text || '').trim();
      if (c && c.facts && !files.length && /^(0|0[.,]0+)$|нет\s+стоимост|без\s+стоимост|стоимост\S*\s+(нет|не\s+важн|не\s+знаю|неизвестн)|не\s+важн/i.test(tt)) facts.noValue = true;
      const cm = tt.match(/^(usd|доллар\S*|\$|cny|rmb|юан\S*|¥|eur|евро|€|rub|руб\S*)$/i);
      if (cm && c && c.facts && +c.facts.invoiceTotal > 0) facts.currency = /usd|дол|\$/i.test(cm[1]) ? 'USD' : /cny|rmb|юан|¥/i.test(cm[1]) ? 'CNY' : /eur|евро|€/i.test(cm[1]) ? 'EUR' : 'RUB';
      // вид доставки словами клиента — без ИИ
      const tm = []; if (/авиа|самол[её]т|air/i.test(tt)) tm.push('air'); if (/(^|[^а-яё])авто|машин|фур|truck/i.test(tt)) tm.push('auto'); if (/(^|[^а-яё])жд|ж\/д|ж\.д|поезд|желез/i.test(tt)) tm.push('rail'); if (/мор[еяю]|морск|sea/i.test(tt)) tm.push('sea'); if (/люб(ой|ым|ая)|без разниц|не важно как|все вариант|сравни/i.test(tt)) tm.push('any');
      if (tm.length) facts.modes = [...new Set((Array.isArray(facts.modes) ? facts.modes : []).concat(tm))];
      // новый запрос в том же чате: по прошлому уже выдано КП или пришёл другой груз (другой вес и объём/места) — начинаем новый расчёт, старые данные не тянем
      let fresh = false;
      if (c && c.facts && !files.length && +facts.gross > 0 && (+facts.volume > 0 || +facts.places > 0) && (c.quote || c.scheme || (+c.facts.gross > 0 && Math.abs(+facts.gross - +c.facts.gross) / +c.facts.gross > 0.05))) {
        c.closed = true; save(c); c = null; fresh = true;
        try { facts = await extract(files, text, ''); } catch {}
        if (tm.length) facts.modes = [...new Set((Array.isArray(facts.modes) ? facts.modes : []).concat(tm))];
      }
      if (!c) c = { id: newId(), at: new Date().toISOString(), uid: who.uid || null, role: who.role, facts: {} };
      const before = JSON.stringify(c.facts);
      c.facts = merge(c.facts, facts);
      if (facts.contactName && !c.name) c.name = String(facts.contactName).slice(0, 80);
      if (facts.phone && !c.contact) c.contact = String(facts.phone).slice(0, 40);
      const fdoc = files.find(x => x.buf || x.raw); if (fdoc && !c.file && (fdoc.size || 0) <= 3 * 1024 * 1024 && fdoc.raw) c.file = { name: fdoc.name, b64: fdoc.raw.toString('base64') };
      if (JSON.stringify(c.facts) !== before) { c.variants = null; c.mode = c.mode && (c.facts.modes || []).length ? c.mode : null; }
      // сводка в Telegram администратору — один раз на расчёт, когда робот разобрал документ клиента
      if (files.length && !c.tgSent && ctx.tg && ctx.tg.ready && ctx.tg.ready() && process.env.TELEGRAM_CHAT_ID) { c.tgSent = 1; try { Promise.resolve(ctx.tg.send(process.env.TELEGRAM_CHAT_ID, ('Робот разобрал документ' + (who.role === 'client' && who.name ? ' клиента ' + who.name : who.role === 'admin' ? ' (администратор)' : ' гостя') + (fdoc ? ': ' + fdoc.name : '') + '\n' + summary(c.facts)).slice(0, 3900))).catch(() => {}); } catch {} }
      save(c);
      const miss = missing(c.facts), rt = route(c.facts,airFactor());
      const cl = clarify(c.facts), askCur = cl.some(x => /валют/i.test(x));
      const qs = [...new Set(cl.concat((Array.isArray(facts.questions) ? facts.questions : []).map(x => String(x).trim()).filter(x => x && x.length < 220)
        .filter(x => !(askCur && /валют|usd|юан|доллар/i.test(x)) && !((c.facts.noValue || +c.facts.invoiceTotal > 0) && /стоимост|инвойс/i.test(x) && !/валют/i.test(x)) && !(c.facts.currency && /валют/i.test(x)))))].slice(0, 3);
      // ждём схему «растаможка / под ключ», не хватает только валюты — спрашиваем коротко, без повторения всего расчёта
      if (c.pendingScheme && +c.facts.invoiceTotal > 0 && !c.facts.currency && !missing(c.facts).length) return reply({ answer: 'Стоимость ' + fmtNum(c.facts.invoiceTotal) + ' — в какой валюте?', buttons: [{ label: 'Юани (CNY)', send: 'CNY' }, { label: 'Доллары (USD)', send: 'USD' }, { label: 'Евро (EUR)', send: 'EUR' }] });
      const ack = String(facts.ack || '').replace(/^(здравствуйте|привет)[!,.\s]*/i, '').trim().slice(0, 240);
      let ans = (replaced ? 'Взял новый файл, предыдущий расчёт отменил.\n\n' : fresh ? 'Это новый запрос — считаю его отдельно, прошлый расчёт закрыл.\n\n' : '') + (ack ? ack + '\n\n' : '') + 'Что понял:\n' + summary(c.facts);
      if (miss.length) {
        const ask = miss.concat(qs);
        return reply({ answer: ans + '\n\n' + (ask.length === 1 ? 'Чтобы посчитать, подскажите: ' + ask[0] + '.' : 'Чтобы посчитать, подскажите:\n' + ask.map((x, i) => (i + 1) + '. ' + x.replace(/[.?]$/, '') + (/\?/.test(x) ? '?' : '')).join('\n')) + '\n\nЕсли что-то понял неверно — поправьте. Передумали — «отмена».', buttons: [{ label: 'Отменить расчёт', send: 'отмена' }] });
      }
      // всё для доставки есть: предварительные варианты по выбранным видам доставки
      let vars = [], exwNote = '';
      try { const est = ctx.estimate({ incoterms: c.facts.incoterms || '', from: c.facts.from, to: rt.direct ? c.facts.to : 'Москва', weight: c.facts.gross, volume: c.facts.volume, places: c.facts.places, dangerous: !!((c.facts.risks || {}).dangerous || (c.facts.risks || {}).batteries) }, Number((await ctx.rates?.())?.rates?.USD)||0);
        const want = (c.facts.modes || []).filter(x => x !== 'any');
        if (est && est.exwApplied) exwNote = 'В цены по тарифу включены ~' + est.exwFee + ' $ локальных расходов в Китае: условия ' + (c.facts.incoterms ? c.facts.incoterms.toUpperCase() : 'поставки не указаны — считаю как EXW') + ' (вывоз с фабрики, экспортная декларация). Если поставщик довезёт до порта (FOB) — эта сумма уходит.';
        vars = (est && est.ok ? est.options : []).filter(o => !rt.avoid.includes(o.kind)).filter(o => !want.length || want.some(m => (m === 'air' && o.kind === 'air') || (m === 'auto' && /auto/.test(o.kind)) || (m === 'rail' && /rail/.test(o.kind)) || (m === 'sea' && /sea/.test(o.kind))))
          .slice(0, 4).map(o => ({ kind: o.kind, label: (KIND_RU[o.kind] || o.kind)+(who.role==='admin'&&o.historical?' · Ориентировочно по прошлому периоду':''), price: o.price, currency: o.currency || 'USD', days: (o.days || []).join('–') + ' дн.' }));
      } catch {}
      // ставки агентов из базы до самого города (сборный авто/ЖД за м³ или кг, авиа за кг) — точнее тарифа; тариф остаётся ориентиром
      let fromBase = 0;
      try { if (who.role === "admin" && ctx.rateList) { const W = +c.facts.gross || 0, V = +c.facts.volume || 0, want = (c.facts.modes || []).filter(x => x !== 'any');
        const tryMode = (m, kind, label, days) => { if (want.length && !want.includes(m)) return;
          const recs = (ctx.rateList(c.facts.from, c.facts.to, m) || []).filter(r => /m3|kg/.test(String(r.basis || '')));
          const priced = recs.map(r => { const k = String(r.basis) === 'kg' ? (m === 'air' ? Math.max(W, V * airFactor()) : W) : Math.max(V, 1); return { r, price: Math.round(k * Number(r.rate) + (+r.minCharge > k * Number(r.rate) ? +r.minCharge - k * Number(r.rate) : 0)) }; }).filter(x => x.price > 0).sort((a, b) => a.price - b.price);
          if (!priced.length) return; const b = priced[0], cur = String(b.r.currency || 'USD').toUpperCase();
          vars = vars.filter(v => !(m === 'air' ? v.kind === 'air' : m === 'auto' ? v.kind === 'ltl_auto' : v.kind === 'lcl_rail'));
          vars.unshift({ kind, label: label + ' — по ставкам агентов', price: b.price, currency: cur, days: (String(b.r.transitDays || '').match(/\d+\D+\d+/) ? String(b.r.transitDays).replace(/[^\d–-]+/g, '').replace('-', '–') : days) + ' дн.', base: true }); fromBase++; };
        if (W + V > 0) { tryMode('auto', 'ltl_auto', KIND_RU.ltl_auto, '18–25'); tryMode('rail', 'lcl_rail', KIND_RU.lcl_rail, '25–35'); tryMode('air', 'air', KIND_RU.air, '5–9'); } } } catch {}
      const toCity = String(c.facts.to || '').trim();
      if (rt.notes.length) ans += '\n\nПо маршруту:\n' + rt.notes.map(n => '• ' + n).join('\n');
      const ap = approxNote(c.facts); if (ap) ans += '\n\n' + ap;
      if (!vars.length) return reply({ answer: ans + '\n\nРобот не может посчитать этот вариант: по таким видам доставки на этом маршруте нет ни ставок агентов, ни наших тарифов. Свяжитесь с менеджером — он пришлёт ставку по вашему запросу. Или выберите другой вид доставки.' + (qs.length ? '\n\nИ уточните, пожалуйста:\n' + qs.map((x, i) => (i + 1) + '. ' + x).join('\n') : '') });
      c.tariffStamp=require('./handbook').stamp();
      ans+='\n\nИсточник — Справочник v'+c.tariffStamp;
      c.variants = vars; if (vars.length === 1) c.mode = vars[0].kind; save(c);
      const tariffOnly = vars.filter(v => !v.base).length, farTo = !rt.direct && toCity && !/москв/i.test(toCity);
      ans += '\n\nПредварительно, только доставка' + (farTo && !fromBase ? ' (ориентир до Москвы)' : rt.direct || fromBase ? ' до ' + toCity : ' до Москвы') + ':\n' + vars.map((v, i) => (vars.length > 1 ? (i + 1) + '. ' : '') + v.label + ' — ' + money(v.price, v.currency) + ', ' + v.days).join('\n');
      if (exwNote && tariffOnly) ans += '\n\n' + exwNote;
      if (tariffOnly) ans += '\n\n' + (fromBase ? 'Варианты без пометки — ' : 'Это ') + 'ориентир по нашим тарифам' + (farTo ? ' до Москвы: ставок агентов до ' + toCity + ' в базе нет, до ' + toCity + ' цена может отличаться' : '') + '. Если вариант подходит — менеджер подтвердит актуальную ставку у перевозчика.';
      if (qs.length) ans += '\n\nУточните, пожалуйста:\n' + qs.map((x, i) => (i + 1) + '. ' + x).join('\n');
      if (vars.length > 1 && !c.mode) return reply({ answer: ans + '\n\nКакой вариант оформить в КП?', buttons: vars.map((v, i) => ({ label: (i + 1) + '. ' + v.label, send: 'Вариант ' + (i + 1) })).concat([{ label: 'Отменить расчёт', send: 'отмена' }]) });
      if (c.pendingScheme && !(c.pendingScheme !== 'own' && !(+c.facts.invoiceTotal > 0 && c.facts.currency))) { const ps = c.pendingScheme; c.pendingScheme = null; save(c); return message({ req, who, text: 'Схема ' + SCHEMES[ps].n, files: [], calcId: c.id, history }); }
      return reply({ answer: ans + '\n\n' + schemeQ(c.facts), buttons: schemeBtns(c.facts) });
    }
    // обычный вопрос клиента
    if (!ctx.ai || !ctx.ai.enabled()) return reply({ answer: 'Пока не могу ответить на этот вопрос. Для расчёта пришлите инвойс или укажите маршрут, вес и объём груза. Для консультации откройте «Связаться с логистом» на главной.' });
    const sys = AS.persona(who.role === 'admin' ? 'admin' : who.role, who.role === 'client' ? String(who.name || '').split(/\s+/)[0] : '')
      + 'Ты — ИИ-логист IOMASTAVKA на сайте. Если клиент хочет расчёт — попроси прислать инвойс и упаковочный лист (скрепка слева) или написать: товар, вес, откуда и куда. '
      + 'Учитывай реальную обстановку на маршрутах: прямые судозаходы в порты Чёрного моря ограничены; из приграничного Китая на Урал и в Сибирь — прямое авто; лёгкий груз — авиа. '
      + (ctx.context ? '\n\n' + ctx.context(text) : '');
    let a = '';
    try { a = String(await ctx.ai.run([{ role: 'system', content: sys }].concat((history || []).slice(-6).map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.text || m.content || '') }))).concat([{ role: 'user', content: text }]), { maxTokens: 900, timeoutMs: 30000, fast: true })).replace(/\*\*/g, '').trim(); } catch {}
    const pend = c && c.facts && missing(c.facts).length ? '\n\nРасчёт по вашему грузу пока на паузе — когда будет удобно, допишите: ' + missing(c.facts).join(', ') + '. Или «отмена».' : '';
    return reply({ answer: (a || 'Пришлите инвойс (и упаковочный лист, если есть) — посчитаю доставку и пришлю КП.') + pend });
  }

  // Telegram: /start calc_<id> — прислать КП и сообщить администратору
  async function tgStart(m, id) {
    const c = find(id), chat = m.chat.id, from = m.from || {};
    if (!c || !c.quote) { await ctx.tg.send(chat, 'Расчёт не найден или устарел. Пришлите инвойс сюда или на сайте — посчитаю заново.'); return; }
    c.tgChat = chat; c.contact = (from.username ? '@' + from.username : '') + (from.first_name ? ' ' + from.first_name : ''); c.name = c.name || from.first_name || ''; save(c);
    let q; try { q = await quote(c, c.scheme || c.quote.scheme); } catch { q = null; }
    if (q) {
      const lt = letter(c, q, { name: from.first_name && ((from.first_name || '') + (from.last_name ? ' ' + from.last_name : '')) });
      try { const pdf = pdfOf(c, q, { name: from.first_name }); await ctx.tg.sendDocument(chat, pdf.buffer, pdf.name, 'Коммерческое предложение IOMASTAVKA'); } catch {}
      for (let i = 0; i < lt.text.length; i += 3900) await ctx.tg.send(chat, lt.text.slice(i, i + 3900));
      await ctx.tg.send(chat, 'Вопросы по расчёту — пишите сюда, менеджер на связи.');
    }
    lead(c, q, 'Telegram ' + (c.contact || '')).catch(() => {});
  }
  return { message, isCancel, looksLikeAnswer, tgStart, route, schemeOf, quote, clientRows, merge, missing, summary, letter, kpData, pdfOf, find };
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
  // КП файлом: ссылку знает только тот, кому её выдали (номер расчёта случайный); клиент — только свои, администратор — все
  app.get('/api/logist/kp/:id.pdf', async (req, res) => {
    const who = ctx.roleOf(req), c = L.find(String(req.params.id || ''));
    if (!c || !c.quote || (c.uid && who.role !== 'admin' && c.uid !== who.uid)) return res.status(404).json({ ok: false, error: 'КП не найдено' });
    try {
      const q = await L.quote(c, c.scheme || c.quote.scheme), u = c.uid ? (ctx.store.load().users || []).find(x => x.id === c.uid) : null;
      const pdf = L.pdfOf(c, q, { name: u && u.name });
      res.setHeader('Content-Type', 'application/pdf'); res.setHeader('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(pdf.name)); res.send(pdf.buffer);
    } catch (e) { res.status(500).json({ ok: false, error: 'Не получилось собрать PDF: ' + String(e.message || e).slice(0, 120) }); }
  });
  app.post('/api/logist', limit, files, async (req, res) => {
    try {
      const who = ctx.roleOf(req), b = req.body || {};
      if(who.role!=='admin'){
        const send=res.json.bind(res);
        const refuse=()=>send({ok:true,answer:'Контакты подрядчиков закрыты. Свяжитесь с нашим логистом по телефону +7 953 550-56-54.'});
        const privateData = require('./private-contacts').contains;
        if(privateData([b.text,b.history]) || /(?:контакт|телефон|почт|адрес).{0,45}(?:подрядчик|экспедитор|агент|перевозчик)/iu.test(b.text))return refuse();
        res.json=data=>privateData(data)?refuse():send(data);
      }
      const fs = (req.files || []).map(f => { const t = ctx.fileText(f) || {}; return Object.assign({}, t, { raw: f.buffer, size: f.size, name: t.name || Buffer.from(f.originalname || 'файл', 'latin1').toString('utf8') }); });
      let history = []; try { history = typeof b.history === 'string' ? JSON.parse(b.history) : (b.history || []); } catch {}
      const text = String(b.text || '').slice(0, 4000);
      if (!text && !fs.length) return res.status(400).json({ ok: false, error: 'Напишите сообщение или приложите инвойс' });
      const terms=[text,...fs.map(f=>f.text)];
      if(who.role!=='admin'&&/себестоимост|закупочн[а-яё]*\s+ставк|марж[ауиеиы]|наценк[ауеи]|cost price|profit margin/iu.test(text))return res.json({ok:true,answer:'Могу рассчитать ориентировочную стоимость доставки для клиента. Внутренние закупочные ставки и маржа недоступны.'});
      let g=require('./handbook').glossaryReply(terms.filter(Boolean).join('\n'),who.role==='admin');
      if(g&&!fs.length&&!/рассчитай|посчитай|груз.*(?:кг|тонн)|достав.*(?:кг|тонн)/iu.test(text))return res.json({ok:true,calcId:b.calcId||null,answer:g});
      let out = await L.message({ req, who, text, files: fs, calcId: String(b.calcId || ''), history, onExtract: extracted=>terms.push(extracted) });
      g=require('./handbook').glossaryReply(terms.filter(Boolean).join('\n'),who.role==='admin');
      if(g)out.answer=[out.answer,g].filter(Boolean).join('\n\n');
      // клиент выбрал другой язык сайта — робот отвечает на нём (числа, суммы и коды не меняются)
      const lang = String(b.lang || ''), I = require('./hooks').i18n;
      if (I && lang && lang !== 'ru') { try { out = await I.reply(lang, out); } catch {} }
      res.json(out);
    } catch (e) { res.status(500).json({ ok: false, error: 'Не удалось обработать запрос. Попробуйте ещё раз.' }); }
  });
  return L;
}

module.exports = { make, setup, route, clientRows, SCHEMES, greeting, validUntil, routeKm };
