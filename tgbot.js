'use strict';
// Telegram-бот IOMASTAVKA — меню кнопками (/start, «меню») и обычные сообщения; ответы по ролям.
//  • Администратор и сотрудники (TELEGRAM_CHAT_ID или подключили себя в «Аккаунте»): вся логика сайта, рабочие данные,
//    и только они учат помощника: «Запомни: …», «Учти…», «Возьми на заметку…», файл с такой подписью. Память общая с ботом на сайте.
//  • Клиент (кабинет привязан к Telegram): свои грузы и статусы, вопросы по доставке; учить бота не может.
//  • Гость: общая информация и как создать аккаунт.
const crypto = require('crypto');
const KN = require('./knowledge');
const AS = require('./assistant');

const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const STATUS_RU = { new: 'Принят', pickup: 'Забор у поставщика', transit: 'В пути', border: 'На границе', customs: 'На таможне', delivery: 'Доставка по России', done: 'Доставлен' };
const PHONE = '+7 953 550-56-54';
const NOKB = { reply_markup: { remove_keyboard: true } }; // убираем старые кнопки у тех, кто их видел

const PUBLIC = `Компания IOMASTAVKA: доставка грузов из Китая и Азии в Россию — авто, ЖД, море, авиа, сборные и целые машины/контейнеры.
Работаем «под ключ»: находим и проверяем поставщика, оплачиваем ему по контракту, забираем груз, доставляем, растамаживаем и сертифицируем — клиент принимает груз на своём складе.
Или «только доставка»: клиент сам платит поставщику, мы везём и оформляем.
Работаем с ИП и юрлицами, по договору, с закрывающими документами. Основной погранпереход — Забайкальск.
Точную ставку и срок считает менеджер под конкретный груз; ориентир — калькулятор на сайте.
Телефон менеджера: ${PHONE}.`;

const RX = {
  summary: /^(сводка|итоги|что сегодня|как дела по работе)/i,
  deals: /^(сделки|мои сделки|список сделок|активные сделки)/i,
  tasks: /^(задачи|что по задачам|задачи на сегодня)/i,
  cargo: /(мои грузы|мой груз|где (мой )?груз|статус груза)/i,
  signup: /(создать аккаунт|зарегистр|регистрац|личный кабинет)/i,
  manager: /(менеджер|позвон|связаться|перезвон|живой человек)/i
};

function make(o) {
  const { store, ai, crm2, SITE, publicShipment, tg, docText, rates, ratesOn, ratesSeries } = o;
  const K = KN.make(store);
  // вид ответа по таможенным платежам — Рома задал образцом в чате; кладём в память один раз (при первом сообщении, когда база уже загружена)
  let seededOnce = false;
  function seed() {
  if (seededOnce) return; seededOnce = true;
  try {
    const d0 = store.load(); d0.settings = d0.settings || {}; const seeded = d0.settings.botSeeds || [];
    if (!seeded.includes('fmt-customs')) {
      K.remember('Вид ответа, когда считаю таможенные платежи (числа — только пример):\n📋 Код: 7616991008\n🔧 Наименование позиции по ТН ВЭД (цепочка через 🠺)\n💰 Пошлина: 9% — адвалорная\n🧾 НДС: 22% (базовая)\n⚡ Сбор: 1 231 ₽ (по шкале ПП РФ №1637)\n\n🔄 Конвертация в валюту инвойса (CNY):\n• Инвойс: 7 980.00 CNY — уже в валюте инвойса\n• Фрахт: 177.0 USD → 15 074.12 ₽ → 1 194.08 CNY\n\n📊 Итоговый расчёт\nТамож.стоимость 9 174.08 CNY\nПошлина (адвал.) 825.67 CNY\nНДС 22% 2 199.94 CNY\nСбор (1 231 ₽) 97.51 CNY\n------------------------\nИТОГО 3 123 CNY (≈39 426 ₽)\n\n📌 Точную информацию уточняйте у декларанта.\n\n💱 Курс ЦБ РФ на ДД.ММ.ГГГГ: 1 USD = …, 1 CNY = …, 1 EUR = …', 'Рома', 'seed', { title: 'Формат: таможенные платежи' });
      const d1 = store.load(); d1.settings.botSeeds = seeded.concat('fmt-customs'); store.save(d1);
    }
  } catch {}
  }
  const db = () => { const d = store.load(); d.settings = d.settings || {}; d.users = d.users || []; d.shipments = d.shipments || []; d.deals = d.deals || []; return d; };
  const adminChats = d => [String(process.env.TELEGRAM_CHAT_ID || '')].concat((d.settings.tgAdmins || []).map(a => String(a.chat))).filter(Boolean);

  function who(chat) {
    const d = db(), c = String(chat);
    const adm = (d.settings.tgAdmins || []).find(a => String(a.chat) === c);
    if (adminChats(d).includes(c)) return { role: 'admin', name: adm ? adm.name : (c === String(process.env.TELEGRAM_CHAT_ID || '') ? d.settings.adminName || 'Рома' : 'Администратор') };
    const u = d.users.find(x => String(x.tgChatId) === c && x.active !== false);
    if (u) return { role: 'client', u, name: u.name };
    return { role: 'guest' };
  }
  function signupLink(chat) {
    const d = db(), code = crypto.randomBytes(12).toString('hex');
    const pend = (d.settings.tgPending || []).filter(p => p.exp > Date.now() && String(p.chat) !== String(chat));
    pend.push({ h: sha(code), chat, exp: Date.now() + 24 * 3600e3 }); d.settings.tgPending = pend.slice(-500); store.save(d);
    return SITE + '/?tg=' + code;
  }
  function claim(code, uid) {
    const d = db(), p = (d.settings.tgPending || []).find(x => x.h === sha(code) && x.exp > Date.now()); if (!p) return null;
    const u = d.users.find(x => x.id === uid); if (!u) return null;
    u.tgChatId = p.chat; d.settings.tgPending = d.settings.tgPending.filter(x => x !== p); store.save(d);
    return { chat: p.chat, name: u.name };
  }
  function myCargo(u) {
    const list = db().shipments.filter(s => s.clientId === u.id).map(publicShipment || (s => s));
    if (!list.length) return '📭 Пока у вас нет грузов.\n\nНапишите, что и откуда везём, — менеджер посчитает. Или оставьте заявку на сайте: ' + SITE;
    return '📦 Ваши грузы\n\n' + list.slice(0, 15).map(s => `№ ${s.number || '—'} · ${s.from || '…'} → ${s.to || '…'}\n${STATUS_RU[s.status] || s.status || '—'}${s.nowCity ? ' · сейчас: ' + s.nowCity : ''}${s.eta ? ' · прибытие ' + s.eta : ''}`).join('\n\n')
      + '\n\nДокументы и история — в кабинете: ' + SITE + '/kabinet';
  }
  const active = x => !x.deletedAt && !x.closedAt;
  const today = () => new Date().toISOString().slice(0, 10);
  function summary() {
    const d = db(), t = today();
    const due = (d.tasks || []).filter(x => x.status !== 'done' && x.deadline && String(x.deadline).slice(0, 10) <= t);
    return `📊 Сводка на ${new Date().toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' })}\n\nСделок в работе: ${d.deals.filter(active).length}\nНовых сегодня: ${d.deals.filter(x => String(x.createdAt || '').slice(0, 10) === t).length}\nЗадач на сегодня и просроченных: ${due.length}\nГрузов в пути: ${d.shipments.filter(s => s.status !== 'done').length}`;
  }
  function dealsList() {
    const deals = db().deals.filter(active).sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt))).slice(0, 12);
    if (!deals.length) return '📋 Активных сделок нет.';
    return '📋 Последние сделки\n\n' + deals.map(x => `№ ${x.number || '—'} · ${x.title || x.cargo || 'без названия'}\n${x.stage || ''}${x.from || x.to ? ' · ' + (x.from || '…') + ' → ' + (x.to || '…') : ''}${x.manager ? ' · ' + x.manager : ''}`).join('\n\n');
  }
  function tasksToday() {
    const t = today(), l = (db().tasks || []).filter(x => x.status !== 'done' && x.deadline && String(x.deadline).slice(0, 10) <= t).slice(0, 15);
    return l.length ? '✅ Задачи на сегодня\n\n' + l.map(x => '• ' + (x.title || x.text || 'задача') + (String(x.deadline).slice(0, 10) < t ? ' — просрочена' : '') + (x.assignee || x.manager ? ' · ' + (x.assignee || x.manager) : '')).join('\n') : '✅ На сегодня задач нет.';
  }
  function snapshot() {
    const d = db();
    const deals = d.deals.filter(active).slice(-30).map(x => ({ n: x.number, t: x.title, st: x.stage, from: x.from, to: x.to, m: x.manager, cargo: x.cargo, w: x.weight, v: x.volume }));
    const ships = d.shipments.slice(-20).map(s => ({ n: s.number, st: s.status, from: s.from, to: s.to, client: (d.users.find(u => u.id === s.clientId) || {}).name || '' }));
    return JSON.stringify({ сделки: deals, грузы: ships, агентов: (d.crmAgents || []).length }).slice(0, 3500);
  }

  const restricted = require('./private-contacts').contains;
  const privateReply = 'Контакты подрядчиков закрыты. Обратитесь к логисту iomastavka.';
  async function run(messages, ms, opt = {}) {
    if (restricted(messages)) return privateReply;
    if (!ai || !ai.enabled()) return '';
    try { return String(await ai.run(messages, { maxTokens: opt.maxTokens || 900, timeoutMs: ms || 30000, fast: opt.fast !== false })).replace(/\*\*/g, '').replace(/^#+\s*/gm, '').trim(); }
    catch (e) { console.warn('tg ai:', String(e.message || e).slice(0, 200)); return ''; }
  }
  function system(role, text, extra, deep, name) {
    if (role === 'admin') return AS.persona('admin', name || 'Рома')
      + K.context(text, { admin: true, brainChars: deep ? 16000 : 6000, notesChars: 8000 }) + '\n\n=== ДАННЫЕ СЕЙЧАС ===\n' + snapshot();
    return AS.persona(role, name) + PUBLIC + '\n\n' + K.context(text, { admin: false }) + (crm2 && crm2.botContext ? crm2.botContext(text) : '') + (extra ? '\n\n' + extra : '')
      + (role === 'guest' ? '\n\nСобеседник ещё не зарегистрирован: про его грузы ничего не говори; если уместно — предложи создать аккаунт (написать «создать аккаунт»).' : '');
  }
  // «Думаю над вопросом…» → убираем, когда готов ответ; «печатает…» не гаснет, пока думает
  async function thinking(chat) {
    let mid = null, timer = null;
    if (tg && tg.api) {
      try { const r = await tg.api('sendMessage', { chat_id: chat, text: '🤔 Думаю над вопросом…' }); mid = r && r.result && r.result.message_id; } catch {}
      timer = setInterval(() => tg.api('sendChatAction', { chat_id: chat, action: 'typing' }).catch(() => {}), 4500);
    }
    return () => { if (timer) clearInterval(timer); if (mid) tg.api('deleteMessage', { chat_id: chat, message_id: mid }).catch(() => {}); };
  }
  // серьёзный ответ: сильная модель и вся логика; не успела — быстрая
  async function deep(messages, file) {
    let a = await run(messages, file ? 90000 : 75000, { fast: false, maxTokens: 1800 });
    if (!a) a = await run(messages, 30000, { fast: true, maxTokens: 1200 });
    return a;
  }

  // файл от администратора: текст из Excel/Word/CSV/TXT, фото и PDF — нейросети целиком
  async function fileInput(m) {
    const doc = m.document, ph = Array.isArray(m.photo) && m.photo.length ? m.photo[m.photo.length - 1] : null;
    const id = doc ? doc.file_id : ph && ph.file_id; if (!id || !tg || !tg.download) return null;
    const size = doc ? doc.file_size : ph.file_size; if (size > 20 * 1024 * 1024) throw new Error('файл больше 20 МБ — Telegram не отдаёт его боту');
    const buf = await tg.download(id), name = doc ? doc.file_name || 'файл' : 'фото.jpg', mime = doc ? doc.mime_type || '' : 'image/jpeg';
    const xt = require('./reminders').xmlText(buf, name);
    let f = xt != null ? { text: xt } : null;
    if (!f) try { f = docText ? docText({ buffer: buf, originalname: Buffer.from(name, 'utf8').toString('latin1'), mimetype: mime }) : null; } catch {}
    if (!f && /pdf/.test(mime + name)) try { const t = require('./pdftext').pdfText(buf); if (t.length > 50) f = { text: t }; } catch {}
    // всё, что администратор присылает боту, — во «Входящие для Claude» (только текст, в базе сайта)
    if (o.keepFile) try { o.keepFile({ name, size, from: 'telegram', text: f && f.text ? f.text : '', reminder: /\.(xml|zip)$/i.test(name) ? 'kontur-xml' : null }); } catch {}
    if (f && f.text) return { name, parts: [{ type: 'input_text', text: 'Файл «' + name + '»:\n' + f.text.slice(0, 20000) }], text: f.text };
    if (/^image\//.test(mime)) return { name, parts: [{ type: 'input_image', image_url: 'data:' + mime + ';base64,' + buf.toString('base64') }] };
    if (/pdf/.test(mime) || /\.pdf$/i.test(name)) return { name, parts: [{ type: 'input_file', filename: name, file_data: 'data:application/pdf;base64,' + buf.toString('base64') }] };
    throw new Error('такой файл пока не читаю — пришлите Excel, Word, PDF, фото или текст');
  }
  const log = (chat, name, q, a, src) => { try { crm2 && crm2.botLog && crm2.botLog({ channel: 'telegram', user_id: String(chat), username: name || '', q, a, ms: 0, src }); } catch {} };

  // ---------- курс ЦБ: «10 000 юаней в рубли», «500 долларов», «150 000 рублей в юани» ----------
  const CUR = [['CNY', /^(юан\S*|¥|cny|rmb|жэньминь\S*)$/i, '¥'], ['USD', /^(доллар\S*|\$|usd|бакс\S*)$/i, '$'], ['EUR', /^(евро|€|eur)$/i, '€'], ['RUB', /^(руб\S*|₽|rub|р\.?)$/i, '₽']];
  const curOf = w => { const c = CUR.find(x => x[1].test(String(w || '').trim())); return c ? c[0] : null; };
  const SIGN = { CNY: '¥', USD: '$', EUR: '€', RUB: '₽' };
  const money = (v, c) => Number(v).toLocaleString('ru-RU', { minimumFractionDigits: c === 'RUB' ? 2 : 0, maximumFractionDigits: 2 }).replace(/\u00a0/g, ' ') + ' ' + SIGN[c];
  function parseFx(text) {
    const t = String(text || '').toLowerCase().replace(/ё/g, 'е');
    const m = t.match(/(\d[\d\s]*(?:[.,]\d+)?)\s*(тыс\.?|тысяч[аи]?|к|k|млн|миллион\S*)?\s*(юан\S*|¥|cny|rmb|доллар\S*|\$|usd|бакс\S*|евро|€|eur|руб\S*|₽|rub)(?:\s*(?:в|во|на|to|->|→|=)\s*(юан\S*|cny|доллар\S*|usd|евро|eur|руб\S*|rub))?/i);
    if (!m) return null;
    let amount = Number(m[1].replace(/\s/g, '').replace(',', '.')); if (!amount) return null;
    if (m[2]) amount *= /млн|миллион/.test(m[2]) ? 1e6 : 1000;
    const from = curOf(m[3]); let to = m[4] ? curOf(m[4]) : null;
    if (!from) return null; if (!to) to = from === 'RUB' ? null : 'RUB';
    return { amount, from, to };
  }
  // дата в вопросе: «12.12.2020», «12/12/20», «12 декабря 2020», «вчера», «позавчера»
  const MONTHS = ['январ', 'феврал', 'март', 'апрел', 'ма[йя]', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];
  function parseDate(text) {
    const t = String(text || '').toLowerCase(), msk = new Date(Date.now() + 3 * 3600e3);
    const mk = (d, m, y) => { if (y < 100) y += 2000; const x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCDate() === d && x.getUTCMonth() === m - 1 && y >= 1992 ? x : null; };
    let m = t.match(/(?<![\d.])(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?![\d.])/); if (m) return { day: mk(+m[1], +m[2], +m[3]), raw: m[0] };
    m = t.match(new RegExp('(\\d{1,2})\\s+(' + MONTHS.join('|') + ')\\S*\\s+(\\d{4})')); if (m) return { day: mk(+m[1], MONTHS.findIndex(x => new RegExp('^' + x).test(m[2])) + 1, +m[3]), raw: m[0] };
    if (/позавчера/.test(t)) return { day: new Date(Date.UTC(msk.getUTCFullYear(), msk.getUTCMonth(), msk.getUTCDate() - 2)), raw: 'позавчера' };
    if (/вчера/.test(t)) return { day: new Date(Date.UTC(msk.getUTCFullYear(), msk.getUTCMonth(), msk.getUTCDate() - 1)), raw: 'вчера' };
    return null;
  }
  const RATE_Q = /курс|сколько стоил|почём|почем|стоимость (доллар|юан|евро)/i;
  async function rateOn(dt, amountQ, name, role) {
    const head = name ? name + ', ' : '';
    if (!dt.day) return head + 'не понял дату. Напиши так: 12.12.2020.';
    if (dt.day.getTime() > Date.now() + 864e5) return head + 'на будущую дату курса ещё нет — ЦБ устанавливает его накануне.';
    let r = null; try { const src = dt.today && rates ? rates() : ratesOn ? ratesOn(dt.day) : null; r = src ? await Promise.race([src, new Promise(ok => setTimeout(() => ok(null), 8000))]) : null; } catch {}
    const R = r && r.rates || {}; if (!R.USD) return head + 'не получилось взять курс ЦБ на эту дату — попробуй через минуту.';
    const rub = c => c === 'RUB' ? 1 : Number(R[c]) || 0;
    const p2 = n => String(n).padStart(2, '0'), asked = p2(dt.day.getUTCDate()) + '.' + p2(dt.day.getUTCMonth() + 1) + '.' + dt.day.getUTCFullYear();
    const note = !dt.today && r.date && r.date !== asked ? ' (действовал на ' + asked + ' — в тот день ЦБ новый курс не устанавливал)' : '';
    let out = (name ? name + ', курс' : 'Курс') + ' ЦБ РФ на ' + r.date + note + ':\n\n' + ['CNY', 'USD', 'EUR'].filter(c => rub(c)).map(c => '1 ' + c + ' = ' + r4(rub(c)) + ' ₽').join('\n');
    if (amountQ && rub(amountQ.from)) {
      const targets = amountQ.to ? [amountQ.to] : ['RUB'];
      out += '\n\n' + targets.map(c => whole(amountQ.amount, amountQ.from) + ' = ' + amt(amountQ.amount * rub(amountQ.from) / rub(c), c)).join('\n');
    }
    return out;
  }
  // «Как менялся юань с 12.01.2026 по сегодня?» — курс ЦБ на начало, сейчас, изменение, минимум и максимум за период
  const DCUR = [['CNY', /юан|cny|¥/i, 'юань'], ['USD', /доллар|usd|\$/i, 'доллар'], ['EUR', /евро|eur|€/i, 'евро']];
  const DYN = /(как (сильно )?(менял|изменил|вырос|упал|колебал)|насколько (вырос|упал|подорожал|подешевел|изменил)|динамик|разниц[аеу] (курс|с тех)|с (того|этого) (момента|дня|времени)|по сегодня|до сегодня|за (этот|то|весь) период)/i;
  async function rateDynamics(text, past, name) {
    const hist = past.filter(m => m.role === 'user').map(m => m.content).reverse();
    let dt = parseDate(text); for (const h of hist) { if (dt && dt.day) break; dt = parseDate(h); }
    if (!dt || !dt.day) return null;
    let cur = DCUR.find(c => c[1].test(text)); for (const h of hist) { if (cur) break; cur = DCUR.find(c => c[1].test(h)); } cur = cur || DCUR[0];
    const to = parseDate(text.replace(dt.raw, ' ')); const end = to && to.day && to.day > dt.day ? to.day : new Date();
    const head = name ? name + ', ' : '';
    let series = null; try { series = ratesSeries ? await Promise.race([ratesSeries(cur[0], new Date(dt.day.getTime() - 20 * 864e5), end), new Promise(ok => setTimeout(() => ok(null), 9000))]) : null; } catch {}
    if (!series || !series.length) {
      // запасной путь: две точки — на дату и сегодня
      let a = null, b = null; try { a = ratesOn ? await ratesOn(dt.day) : null; b = rates ? await rates() : null; } catch {}
      if (!a || !b || !a.rates[cur[0]] || !b.rates[cur[0]]) return head + 'не получилось взять курсы ЦБ за этот период — попробуй через минуту.';
      series = [{ date: a.date, value: a.rates[cur[0]] }, { date: b.date, value: b.rates[cur[0]] }];
    }
    const p2 = n => String(n).padStart(2, '0'), dstr = d => p2(d.getUTCDate()) + '.' + p2(d.getUTCMonth() + 1) + '.' + d.getUTCFullYear();
    const toDate = s => { const m = String(s).match(/(\d{2})\.(\d{2})\.(\d{4})/); return m ? Date.UTC(+m[3], +m[2] - 1, +m[1]) : 0; };
    const startT = dt.day.getTime(), inPeriod = series.filter(x => toDate(x.date) >= startT);
    const first = series.filter(x => toDate(x.date) <= startT).pop() || series[0], last = series[series.length - 1];
    const span = [first].concat(inPeriod.filter(x => x !== first));
    const lo = span.reduce((m, x) => x.value < m.value ? x : m), hi = span.reduce((m, x) => x.value > m.value ? x : m);
    const diff = last.value - first.value, pct = diff / first.value * 100, sign = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(4).replace('.', ',');
    const word = Math.abs(pct) < 0.05 ? 'почти не изменился' : diff > 0 ? (cur[0] === 'EUR' ? 'подорожало' : 'подорожал') : (cur[0] === 'EUR' ? 'подешевело' : 'подешевел');
    return head + cur[2] + ' с ' + dstr(dt.day) + ' по ' + last.date + ':\n\n'
      + 'Было: 1 ' + cur[0] + ' = ' + r4(first.value) + ' ₽' + (first.date !== dstr(dt.day) ? ' (курс ЦБ от ' + first.date + ', действовал на ' + dstr(dt.day) + ')' : '') + '\n'
      + 'Сейчас: 1 ' + cur[0] + ' = ' + r4(last.value) + ' ₽ (' + last.date + ')\n\n'
      + 'Изменение: ' + sign(diff) + ' ₽ (' + (pct > 0 ? '+' : pct < 0 ? '−' : '') + Math.abs(pct).toFixed(2).replace('.', ',') + '%) — ' + cur[2] + ' ' + word + '\n'
      + (span.length > 2 ? 'Минимум за период: ' + r4(lo.value) + ' ₽ (' + lo.date + ')\nМаксимум: ' + r4(hi.value) + ' ₽ (' + hi.date + ')\n' : '')
      + '\nКурсы — ЦБ РФ.';
  }
  // вид ответа задал администратор: «Рома, пересчитываю: 285 USD × 77.2264 ₽ = …  Итог: ~…  💱 Курс ЦБ РФ на …»
  const r4 = v => Number(v).toFixed(4);
  const amt = (v, c) => Number(v).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\u00a0/g, ' ') + ' ' + (c === 'RUB' ? '₽' : c);
  const whole = (v, c) => Math.round(v).toLocaleString('ru-RU').replace(/\u00a0/g, ' ') + ' ' + (c === 'RUB' ? '₽' : c);
  async function fxAnswer(q, name, role) {
    let r = null; try { r = rates ? await Promise.race([rates(), new Promise(ok => setTimeout(() => ok(null), 5000))]) : null; } catch {}
    const R = r && r.rates || {}; const rub = c => c === 'RUB' ? 1 : Number(R[c]) || 0;
    const targets = q.to ? [q.to] : ['CNY', 'USD', 'EUR'];
    if (!rub(q.from) || targets.some(c => !rub(c))) return 'Не получилось взять курс ЦБ прямо сейчас — попробуй через пару минут.';
    const lines = [], totals = [];
    for (const c of targets) {
      const v = q.amount * rub(q.from) / rub(c);
      const src = (q.amount % 1 ? amt(q.amount, q.from) : whole(q.amount, q.from)).replace(/ ₽$/, ' ₽');
      if (q.from === 'RUB') lines.push(src + ' ÷ ' + r4(rub(c)) + ' ₽ = ' + amt(v, c));
      else if (c === 'RUB') lines.push(src + ' × ' + r4(rub(q.from)) + ' ₽ = ' + amt(v, c));
      else lines.push(src + ' × ' + r4(rub(q.from)) + ' ₽ ÷ ' + r4(rub(c)) + ' ₽ = ' + amt(v, c));
      totals.push('~' + whole(v, c));
    }
    const head = name ? name + ', пересчитываю:' : 'Пересчитываю:';
    const foot = '💱 Курс ЦБ РФ на ' + (r.date || 'сегодня') + ': ' + ['USD', 'CNY', 'EUR'].filter(c => rub(c)).map(c => '1 ' + c + ' = ' + r4(rub(c)) + ' ₽').join(', ');
    return head + '\n\n' + lines.join('\n') + '\n\nИтог: ' + totals.join(' · ') + '\n\n' + foot
      + (role === 'admin' ? '' : '\n\nПри оплате поставщику курс банка или платёжного агента будет другим — точную сумму подскажет менеджер.');
  }

  // ---------- примерный код ТН ВЭД по описанию товара ----------
  const TNVED_RX = /(тн\s?вэд|тнвэд|код\s+(товара|тн)|подбери\s+код|какой\s+код|подобрать\s+код|классифиц)/i;
  async function tnvedAnswer(text, role) {
    const sys = 'Ты помогаешь подобрать ПРИМЕРНЫЙ код ТН ВЭД ЕАЭС по описанию товара (состав, материал, переплетение, плотность, назначение). Ответь по-русски, обычным текстом без markdown, кратко:\n'
      + '1) 1–3 наиболее вероятных кода (10 знаков, если уверен; иначе 4–6 знаков) с наименованием позиции;\n2) от чего зависит выбор между ними (каких данных не хватает);\n3) какие разрешительные документы вероятно нужны: декларация (ДС), сертификат (СС), СГР, маркировка «Честный знак» — если применимо.\n'
      + 'Не называй ставки пошлин наизусть. Не выдумывай. Если описания мало — спроси, чего не хватает.';
    const a = await run([{ role: 'system', content: sys }, { role: 'user', content: text }], 40000);
    if (!a) return 'Сейчас не получилось подобрать код — напишите менеджеру, он поможет.';
    return a + '\n\n⚠️ Это примерный код для ориентира по пошлинам и разрешительным документам. Окончательный код определяет декларант — обязательно уточните у декларанта или у менеджера по логистике.'
      + (role !== 'guest' ? '\nСтавки по конкретному коду: /tnved 0000000000' : '');
  }

  // ответ: { text, extra } или null — не отвечать. История диалога пишется здесь, для всех ролей.
  async function handle(m, notifyAdmin) {
    if (restricted([m.text,m.caption,m.document?.file_name])) return {text:privateReply,extra:NOKB};
    const r = await handle0(m, notifyAdmin);
    if (r && restricted(r)) return {text:privateReply,extra:NOKB};
    const t = String(m.text || m.caption || '').trim();
    if (r && r.text && !/^\//.test(t)) { AS.remember(m.chat.id, 'user', t || '[файл]'); AS.remember(m.chat.id, 'assistant', r.text); }
    return r;
  }
  async function handle0(m, notifyAdmin) {
    seed();
    const chat = m.chat.id, w = who(chat), role = w.role;
    const text = String(m.text || m.caption || '').trim();
    if (tg && tg.api && !/^\//.test(text)) tg.api('sendChatAction', { chat_id: chat, action: 'typing' }).catch(() => {}); // «печатает…» сразу
    if (role !== 'admin' && crm2 && crm2.telegramAccess && !crm2.telegramAccess(m)) return null; // бот выключен, блок, белый список
    const R = t => ({ text: t, extra: NOKB });
    const hasFile = !!(m.document || (m.photo && m.photo.length));

    if (/^\/(start|menu|help)$/i.test(text) || /^(меню|menu|кнопки|что ты умеешь\??)$/i.test(text)) return menu(chat);
    if (false) {
      if (role === 'admin') return R(`Здравствуйте, ${w.name}! Я ваш помощник: знаю логику сайта и работы, вижу сделки и грузы.\n\nПишите обычным текстом: «сводка», «сделки», «задачи» или любой вопрос.\nУчить меня: «Запомни: …» (можно с файлом). «Что ты помнишь?» — список. «Забудь 3» — убрать.\nВсё, что выучу здесь, знает и помощник на сайте — и наоборот.`);
      if (role === 'client') return R(`Здравствуйте, ${w.name}! Напишите «мои грузы» — покажу статусы. Любой вопрос по доставке — просто напишите.`);
      return R('Здравствуйте! Это IOMASTAVKA — доставка грузов из Китая и Азии в Россию.\n\nСпросите что угодно о доставке. Чтобы видеть свои грузы, КП и документы, напишите «создать аккаунт».');
    }
    if (/^\//.test(text)) return null; // прочие команды — старой логикой (/tnved, /stop)
    const isTeach = role === 'admin' && KN.intent(text);
    const nm = role === 'admin' ? w.name : role === 'client' ? String(w.name || '').split(/\s+/)[0] : ((m.from && m.from.first_name) || '');
    const past = AS.history(chat);
    const askedBack = past.length && /\?\s*$/.test(past[past.length - 1].content || ''); // «да/ок» в ответ на вопрос бота — не болтовня
    if (!isTeach && !hasFile && !(askedBack && /^(да|нет)/i.test(text)) && AS.isSmallTalk(text)) {
      const fixed = AS.smallReply(text, nm, role !== 'admin'); if (fixed) return R(fixed);
      const a = await run([{ role: 'system', content: AS.SMALL_SYS(nm) }].concat(past.slice(-4), [{ role: 'user', content: text }]), 8000, { fast: true, maxTokens: 120 });
      return R(a && a.length < 400 ? a : AS.smallFallback(text, nm, role !== 'admin'));
    }
    if (!isTeach && !hasFile) {
      const lastA = (past.filter(m => m.role === 'assistant').pop() || {}).content || '';
      if (/^\s*(а|и)?\s*(доллар|евро|юан|usd|eur|cny)\S*\s*\??\s*$/i.test(text) && /Изменение:/.test(lastA)) { const dy = await rateDynamics(text, past, nm); if (dy) return R(dy); }
      if (DYN.test(text) && (DCUR.some(c => c[1].test(text)) || /курс/i.test(text) || past.some(m => m.role === 'user' && /курс|юан|доллар|евро/i.test(m.content)))) { const dy = await rateDynamics(text, past, nm); if (dy) return R(dy); }
      const dt = parseDate(text);
      if (dt && (RATE_Q.test(text) || parseFx(text.replace(dt.raw, ' ')))) return R(await rateOn(dt, parseFx(text.replace(dt.raw, ' ')), nm, role));
      // «курс юаня», «какой сейчас курс доллара» — без суммы и даты: курсы ЦБ на сегодня
      if (/^(\S+\s+){0,4}курс\S*(\s+\S+){0,4}\??$/i.test(text) && /(юан|cny|доллар|usd|евро|eur|цб|валют|сегодня|сейчас)/i.test(text) && !parseFx(text) && !(role === 'admin' && AS.isCue(text))) { const ms = new Date(Date.now() + 3 * 3600e3); return R(await rateOn({ day: new Date(Date.UTC(ms.getUTCFullYear(), ms.getUTCMonth(), ms.getUTCDate())), raw: '', today: true }, null, nm, role)); }
      const fx = parseFx(text); if (fx && /(курс|в рубл|в руб|в юан|в доллар|в евро|перевед|сколько|=|→|->)/i.test(text) || (fx && text.length < 40)) return R(await fxAnswer(fx, nm, role));
      if (TNVED_RX.test(text) && !/^\s*\d{10}\s*$/.test(text)) return R(await tnvedAnswer(text, role));
    }

    // ---------- администратор и сотрудники ----------
    if (role === 'admin') {
      const it = KN.intent(text);
      if (it === 'list') return R(K.listText(true));
      if (it === 'forget') { const h = K.forget(text); return R(h.length ? 'Забыл: ' + h.map(n => '«' + n.text.slice(0, 60) + '»').join(', ') : 'Не нашёл такой заметки. «Что ты помнишь?» — список с номерами.'); }
      let file = null;
      if (hasFile) { try { file = await fileInput(m); } catch (e) { return R('Не смог прочитать файл: ' + e.message); } }
      // дислокация от агента: номера контейнеров + км/станции → обновить грузы и предупредить клиентов
      const dlx = [text, file && file.text].filter(Boolean).join('\n');
      if (it !== 'teach' && o.disloc && /\b[A-Z]{3}[UJZ]\s?\d{6}\s?\d\b/.test(dlx) && /дислок|км\b|km\b|расстоян|осталось|станци|прибыл/i.test(dlx) && !(/ТРАНСПОРТНАЯ НАКЛАДНАЯ \(ФОРМА\)|поручение\s+экспедитору|Заявка на перевозку грузов/i.test(dlx) && !/дислок/i.test(dlx))) {
        const r = await o.disloc(dlx); if (r) return R('🚂 Дислокация\n\n' + (r.report || []).join('\n'));
      }
      if (!file && /^(а )?(кто я|я кто|ты знаешь,? кто я|как меня зовут)[\s?!.]*$/i.test(text)) return R('Ты ' + w.name + ' — владелец и администратор IOMASTAVKA. Учить меня и менять сайт можешь только ты (и сотрудники, которым ты разрешишь).');
      if (!file && require('./site-audit').isAudit(text)) { const SC = require('./hooks').selfcheck; let live = ''; if (SC) try { live = await SC.report(w.name); } catch {} return R((live ? live + '\n\nНастройки и данные:\n' : '') + require('./site-audit').audit(store.load(), { name: w.name }).text); }
      // «сделай сайт #2055DA вместо оранжевого», «верни оранжевый» — меняет основной цвет всего сайта сразу
      if (!file && /(сделай|поменяй|смени|замени|верни|перекрась|преобразуй|измени|поставь|давай)/i.test(text)) {
        const RB = require('./robot'), th = RB.themeEdit(text, (store.load().settings || {}).siteTheme);
        if (th) {
          const d = store.load(); d.settings = d.settings || {};
          if (th.reset) { delete d.settings.siteTheme; store.save(d); return R('Готово, ' + w.name + ': сайт снова в исходных цветах (оранжевый). Обнови страницу.'); }
          d.settings.siteTheme = { accent: th.accent, at: new Date().toISOString(), by: w.name }; store.save(d);
          return R('Готово, ' + w.name + ': основной цвет сайта теперь ' + th.accent + ' — кнопки, ссылки, подсветка и оттенки во всех разделах. Обнови страницу, чтобы увидеть.\n\nВернуть как было: «верни оранжевый».');
        }
      }
      // учит без слова «Запомни»: «давай такой вид ответа», «снизу хочу видеть…», «отвечай так…»
      if (it !== 'teach' && !file && AS.isCue(text)) {
        const j = await run([{ role: 'system', content: AS.teachPrompt(w.name) }].concat(past.slice(-6), [{ role: 'user', content: text }]), 20000, { fast: true, maxTokens: 1500 });
        const rule = AS.parseTeach(j);
        if (rule) { K.suggest(rule, w.name, 'telegram'); return R('💡 Предложил новое правило:\n«' + rule.slice(0, 700) + (rule.length > 700 ? '…' : '') + '»\n\nСохранил как черновик. Оно начнёт действовать после утверждения в разделе «Память» на сайте.'); }
      }
      if (it === 'teach') {
        let body = text;
        if (file) {
          const sum = await run([{ role: 'system', content: 'Сделай из присланного памятку для логиста IOMASTAVKA: ставки, формулы, условия, контакты, сроки — всё важное, кратко, по пунктам, обычным текстом. Ничего не выдумывай.' }, { role: 'user', content: [{ type: 'input_text', text: text || 'Запомни файл' }].concat(file.parts) }], 60000);
          if (!sum && !file.text) return R('Файл получил, но прочитать его сейчас не смог — пришлите текстом, Excel или Word.');
          body = text.replace(KN.TEACH, '').trim() + '\n' + (sum || file.text.slice(0, 6000));
        }
        const n = K.remember(body, w.name, 'telegram', { title: file ? file.name : '' });
        return R(n ? '✅ Запомнил' + (n.pub ? ' (можно говорить клиентам)' : '') + '. Помощник на сайте тоже это знает.' : 'Что запомнить? Напишите после «Запомни:».');
      }
      if (!file && RX.summary.test(text)) return R(summary());
      if (!file && RX.deals.test(text)) return R(dealsList());
      if (!file && RX.tasks.test(text)) return R(tasksToday());
      const q = text || 'Разбери этот документ: что это, ключевые данные. Если инвойс, упаковочный или спецификация — сводка по грузу: Груз, Вес, Объём, Места, Габариты, Сумма инвойса, Коды ТН ВЭД.';
      const qctx = past.slice(-4).map(x => x.content).join('\n') + '\n' + q; // логику подбираем и по предыдущим репликам
      const done = await thinking(chat);
      let a; try { a = await deep([{ role: 'system', content: system('admin', qctx, '', true, w.name) }].concat(past, [{ role: 'user', content: file ? [{ type: 'input_text', text: q }].concat(file.parts) : q }]), !!file); } finally { done(); }
      if (a) { log(chat, w.name, q, a, 'ai-admin'); return R(a); }
      return R(file ? 'Нейросеть сейчас не прочитала файл. Фото и Excel/Word читаются всегда; PDF — только если подключена нейросеть, которая их понимает.' : 'Нейросеть сейчас не ответила — попробуйте через минуту. «Сводка», «сделки» и «задачи» работают и без неё.');
    }

    // ---------- клиент и гость: учить бота нельзя ----------
    if (hasFile) { if (notifyAdmin) notifyAdmin(`📎 ${role === 'client' ? 'Клиент ' + w.name : 'Гость ' + ((m.from && m.from.first_name) || '')} прислал файл в бот${text ? ': «' + text.slice(0, 200) + '»' : ''}`); return R('Спасибо, получили! Менеджер посмотрит и ответит здесь.'); }
    if (role === 'guest' && RX.signup.test(text)) return R('👤 Создать аккаунт — по ссылке, займёт минуту. После регистрации кабинет сам подключится к этому чату:\n' + signupLink(chat));
    if (RX.cargo.test(text)) return R(role === 'client' ? myCargo(w.u) : 'Чтобы видеть свои грузы, создайте аккаунт — напишите «создать аккаунт».');
    if (RX.manager.test(text)) {
      const fromName = [m.from && m.from.first_name, m.from && m.from.last_name].filter(Boolean).join(' ') || w.name || 'Гость';
      if (notifyAdmin) notifyAdmin(`📞 Просит связаться: ${fromName}${m.from && m.from.username ? ' (@' + m.from.username + ')' : ''}${role === 'client' ? ' — клиент' : ' — гость'}\n«${text.slice(0, 300)}»`);
      return R('Передал менеджеру — он напишет вам здесь. Позвонить: ' + PHONE);
    }
    const extra = role === 'client' ? 'Грузы этого клиента:\n' + myCargo(w.u) : '';
    const done = await thinking(chat);
    let a; try { a = await deep([{ role: 'system', content: system(role, past.slice(-4).map(x => x.content).join('\n') + '\n' + text, extra, true, nm) }].concat(past, [{ role: 'user', content: text }])); } finally { done(); }
    if (a) { log(chat, w.name || (m.from && m.from.first_name), text, a, 'ai-' + role); return R(a); }
    return R(crm2 && crm2.botFallback ? crm2.botFallback() : 'Менеджер ответит вам в ближайшее время. Телефон: ' + PHONE);
  }

  // ---------- меню кнопками: все функции сайта; администратору — полный набор, клиенту и гостю — свои ----------
  const B = (text, data) => ({ text, callback_data: 'm:' + data });
  const U = (text, url) => ({ text, url });
  const BACK = [[B('« Меню', 'menu')]];
  function menuRows(role) {
    if (role === 'admin') return [
      [B('📊 Сводка', 'sum'), B('📥 Новые заявки', 'leads')],
      [B('💼 Сделки', 'deals'), B('✅ Задачи', 'tasks')],
      [B('🚚 Грузы в пути', 'ships'), B('👥 Клиенты', 'clients')],
      [B('🧮 Рассчитать ставку', 'calc'), B('🔎 Код ТН ВЭД', 'tn')],
      [B('💱 Курсы ЦБ', 'fx'), B('📰 Новости', 'news')],
      [B('🩺 Проверить сайт', 'check'), B('🧠 Что ты помнишь', 'mem')],
      [B('🎨 Цвет сайта', 'color'), U('🌐 Открыть «Работу»', SITE + '/rabota')],
      [{ text: '🔒 Заблокировать сайт', callback_data: 'lockdown' }]];
    if (role === 'client') return [
      [B('📦 Мои грузы', 'cargo'), B('📄 Мои КП', 'kp')],
      [B('🧮 Новый расчёт', 'calc'), B('💱 Курсы ЦБ', 'fx')],
      [B('📞 Связаться с менеджером', 'mgr')],
      [U('🌐 Личный кабинет', SITE + '/kabinet')]];
    return [
      [B('🧮 Рассчитать доставку', 'calc'), B('💱 Курсы ЦБ', 'fx')],
      [B('👤 Создать аккаунт', 'signup'), B('📞 Менеджер', 'mgr')],
      [U('🌐 Сайт IOMASTAVKA', SITE)]];
  }
  function menu(chat) {
    const w = who(chat);
    const hello = w.role === 'admin' ? `Здравствуйте, ${w.name}! Все функции сайта — кнопками ниже. Можно и просто писать текстом: «сводка», «где груз 12», вопрос, файл.`
      : w.role === 'client' ? `Здравствуйте, ${String(w.name || '').split(/\s+/)[0]}! Что сделать?` : 'Здравствуйте! Это IOMASTAVKA — доставка грузов из Китая и Азии в Россию. Что сделать?';
    return { text: hello, extra: { reply_markup: { inline_keyboard: menuRows(w.role) } } };
  }
  const fmtR = v => (+v).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  async function fxToday() {
    let r = null; try { r = rates ? await rates() : null; } catch {}
    if (!r || !r.rates) return 'Курсы ЦБ сейчас недоступны — попробуйте чуть позже.';
    return '💱 Курсы ЦБ РФ' + (r.date ? ' на ' + r.date : '') + '\n\n' + ['CNY', 'USD', 'EUR'].filter(k => r.rates[k]).map(k => `1 ${k} — ${fmtR(r.rates[k])} ₽`).join('\n') + '\n\nКурс на любую дату: напишите, например, «курс юаня 12.03.2025».';
  }
  async function callback(q, notifyAdmin) {
    const chat = q.message && q.message.chat && q.message.chat.id; if (chat == null) return null;
    const w = who(chat), role = w.role, k = String(q.data || '').slice(2), d = db();
    const R = (text, rows) => ({ text, extra: { reply_markup: { inline_keyboard: (rows || []).concat(BACK) } } });
    if (k === 'menu') return menu(chat);
    // общие
    if (k === 'fx') return R(await fxToday());
    if (k === 'calc') return R('🧮 Пришлите сюда инвойс или упаковочный лист (PDF, Excel, фото) — посчитаю доставку.\nИли напишите одной строкой: что везём, откуда, куда, вес и объём. Например: «рюкзаки, Иу → Москва, 500 кг, 3 м³».', [[U('Открыть калькулятор на сайте', SITE + '/raschet')]]);
    if (k === 'mgr') {
      const nm = [q.from && q.from.first_name, q.from && q.from.last_name].filter(Boolean).join(' ') || w.name || 'Гость';
      if (notifyAdmin && role !== 'admin') notifyAdmin(`📞 Просит связаться (кнопка в боте): ${nm}${q.from && q.from.username ? ' (@' + q.from.username + ')' : ''}${role === 'client' ? ' — клиент' : ' — гость'}`);
      return R('Передал менеджеру — он напишет вам здесь. Позвонить: ' + PHONE);
    }
    if (role === 'guest') {
      if (k === 'signup') return R('👤 Создать аккаунт — по ссылке, займёт минуту. После регистрации кабинет сам подключится к этому чату:\n' + signupLink(chat));
      return menu(chat);
    }
    if (role === 'client') {
      if (k === 'cargo') return R(myCargo(w.u));
      if (k === 'kp') {
        const l = (d.clientKps || []).filter(x => x.uid === w.u.id).slice(0, 8);
        return R(l.length ? '📄 Ваши КП\n\n' + l.map(x => `${x.number || '—'} · ${x.route || x.title || ''}${x.total ? ' · ' + (+x.total).toLocaleString('ru-RU') + ' ' + (x.currency || '') : ''}${x.valid ? ' · до ' + x.valid : ''}`).join('\n') : '📄 Пока нет КП. Нажмите «Новый расчёт» или пришлите инвойс.', [[U('Открыть «Мои КП»', SITE + '/kabinet')]]);
      }
      return menu(chat);
    }
    // администратор
    if (k === 'sum') return R(summary());
    if (k === 'deals') return R(dealsList());
    if (k === 'tasks') return R(tasksToday());
    if (k === 'leads') {
      const l = d.deals.filter(x => active(x) && /нов|входящ/i.test(String(x.stage || ''))).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 10);
      return R(l.length ? '📥 Новые заявки\n\n' + l.map(x => `№ ${x.number || '—'} · ${x.title || x.cargo || 'заявка'}${x.from || x.to ? '\n' + (x.from || '…') + ' → ' + (x.to || '…') : ''}${x.contact ? ' · ' + x.contact : ''}`).join('\n\n') : '📥 Новых заявок нет.');
    }
    if (k === 'ships') {
      const l = d.shipments.filter(s => s.status !== 'done').slice(-15).reverse();
      return R(l.length ? '🚚 Грузы в пути\n\n' + l.map(s => `№ ${s.number || '—'} · ${(d.users.find(u => u.id === s.clientId) || {}).name || 'клиент'}\n${s.from || '…'} → ${s.to || '…'} · ${STATUS_RU[s.status] || s.status || '—'}${s.nowCity ? ' · сейчас: ' + s.nowCity : ''}`).join('\n\n') : '🚚 Сейчас грузов в пути нет.');
    }
    if (k === 'clients') {
      const l = d.users.filter(u => u.active !== false).slice(-12).reverse();
      return R(l.length ? '👥 Клиенты (последние)\n\n' + l.map(u => `${u.name || '—'}${u.company ? ' · ' + u.company : ''}${u.tgChatId ? ' · Telegram ✓' : ''}`).join('\n') + '\n\nВсего: ' + d.users.length : '👥 Клиентов пока нет.');
    }
    if (k === 'tn') return R('🔎 Напишите код из 10 цифр — проверю пошлину, НДС и требования. Например: /tnved 4202929100\nИли опишите товар словами — подберу код.');
    if (k === 'news') {
      const l = ((d.settings || {}).newsPosts || []).slice(0, 6);
      return R(l.length ? '📰 Последние новости\n\n' + l.map(x => '• ' + (x.title || '') + (x.slug ? '\n' + SITE + '/novosti/' + x.slug : '')).join('\n\n') : '📰 Свежих новостей пока нет.');
    }
    if (k === 'check') { const SC = require('./hooks').selfcheck; let t = ''; if (SC) try { t = await SC.report(w.name); } catch {} return R(t || 'Проверка сейчас недоступна.'); }
    if (k === 'mem') return R(K.listText(true));
    if (k === 'color') return R('🎨 Напишите, например: «сделай сайт синим #2B5BD7» или «верни оранжевый» — цвет поменяется на всём сайте сразу.');
    return menu(chat);
  }

  return { handle, who, claim, signupLink, kb: () => NOKB, knowledge: K, menu, callback };
}

module.exports = { make, STATUS_RU };
