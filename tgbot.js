'use strict';
// Telegram-бот IOMASTAVKA: отвечает по ролям.
//  • гость — общая информация, расчёт на сайте, создать аккаунт (кабинет сразу привязывается к этому чату);
//  • клиент (кабинет привязан к Telegram) — его грузы и статусы, вопросы по доставке; без внутренних цифр;
//  • администратор и сотрудники (TELEGRAM_CHAT_ID или подключили себя в «Аккаунте») — вся логика сайта и рабочие данные.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

let BRAIN = ''; try { BRAIN = fs.readFileSync(path.join(__dirname, 'ai-brain.md'), 'utf8'); } catch {}
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const STATUS_RU = { new: 'Принят', pickup: 'Забор у поставщика', transit: 'В пути', border: 'На границе', customs: 'На таможне', delivery: 'Доставка по России', done: 'Доставлен' };
const PHONE = '+7 953 550-56-54';

const BTN = {
  calc: '🧮 Рассчитать доставку', signup: '👤 Создать аккаунт', manager: '📞 Связаться с менеджером', how: '❓ Как мы работаем',
  mine: '📦 Мои грузы', help: '❓ Помощь', summary: '📊 Сводка', deals: '📋 Сделки', tasks: '✅ Задачи на сегодня'
};
const KEYBOARD = {
  guest: [[BTN.calc, BTN.signup], [BTN.manager, BTN.how]],
  client: [[BTN.mine, BTN.calc], [BTN.manager, BTN.help]],
  admin: [[BTN.summary, BTN.deals], [BTN.tasks, BTN.calc]]
};
const kb = role => ({ reply_markup: { keyboard: KEYBOARD[role].map(r => r.map(text => ({ text }))), resize_keyboard: true, is_persistent: true } });

const PUBLIC = `Компания IOMASTAVKA: доставка грузов из Китая и Азии в Россию — авто, ЖД, море, авиа, сборные и целые машины/контейнеры.
Работаем «под ключ»: находим и проверяем поставщика, оплачиваем ему по контракту, забираем груз, доставляем, растамаживаем и сертифицируем — клиент принимает груз на своём складе.
Или «только доставка»: клиент сам платит поставщику, мы везём и оформляем.
Работаем с ИП и юрлицами, по договору, с закрывающими документами. Основной погранпереход — Забайкальск.
Точную ставку и срок считает менеджер под конкретный груз; ориентир — калькулятор на сайте.
Телефон менеджера: ${PHONE}.`;

function make(o) {
  const { store, ai, crm2, SITE, publicShipment } = o;
  const db = () => { const d = store.load(); d.settings = d.settings || {}; d.users = d.users || []; d.shipments = d.shipments || []; d.deals = d.deals || []; return d; };
  const adminChats = d => [String(process.env.TELEGRAM_CHAT_ID || '')].concat((d.settings.tgAdmins || []).map(a => String(a.chat))).filter(Boolean);

  function who(chat) {
    const d = db(), c = String(chat);
    const adm = (d.settings.tgAdmins || []).find(a => String(a.chat) === c);
    if (adminChats(d).includes(c)) return { role: 'admin', name: adm ? adm.name : 'Администратор' };
    const u = d.users.find(x => String(x.tgChatId) === c && x.active !== false);
    if (u) return { role: 'client', u, name: u.name };
    return { role: 'guest' };
  }

  // ссылка «Создать аккаунт»: после регистрации на сайте кабинет сам привяжется к этому чату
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
    if (!list.length) return '📭 Пока у вас нет грузов.\n\nОставьте заявку на сайте или напишите сюда, что и откуда везём — менеджер посчитает.\n' + SITE;
    return '📦 Ваши грузы\n\n' + list.slice(0, 15).map(s => `№ ${s.number || '—'} · ${s.from || '…'} → ${s.to || '…'}\n${STATUS_RU[s.status] || s.status || '—'}${s.nowCity ? ' · сейчас: ' + s.nowCity : ''}${s.eta ? ' · прибытие ' + s.eta : ''}`).join('\n\n')
      + '\n\nВсе документы и история — в кабинете: ' + SITE + '/kabinet';
  }
  const active = x => !x.deletedAt && !x.closedAt;
  function summary() {
    const d = db(), today = new Date().toISOString().slice(0, 10);
    const deals = d.deals.filter(active), fresh = d.deals.filter(x => String(x.createdAt || '').slice(0, 10) === today);
    const due = (d.tasks || []).filter(t => t.status !== 'done' && t.deadline && String(t.deadline).slice(0, 10) <= today);
    const moving = d.shipments.filter(s => s.status !== 'done');
    return `📊 Сводка на ${new Date().toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' })}\n\nСделок в работе: ${deals.length}\nНовых сегодня: ${fresh.length}\nЗадач на сегодня и просроченных: ${due.length}\nГрузов в пути: ${moving.length}`;
  }
  function dealsList() {
    const deals = db().deals.filter(active).sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt))).slice(0, 12);
    if (!deals.length) return '📋 Активных сделок нет.';
    return '📋 Последние сделки\n\n' + deals.map(x => `№ ${x.number || '—'} · ${x.title || x.cargo || 'без названия'}\n${x.stage || ''}${x.from || x.to ? ' · ' + (x.from || '…') + ' → ' + (x.to || '…') : ''}${x.manager ? ' · ' + x.manager : ''}`).join('\n\n');
  }
  function tasksToday() {
    const today = new Date().toISOString().slice(0, 10);
    const t = (db().tasks || []).filter(x => x.status !== 'done' && x.deadline && String(x.deadline).slice(0, 10) <= today).slice(0, 15);
    return t.length ? '✅ Задачи на сегодня\n\n' + t.map(x => '• ' + (x.title || x.text || 'задача') + (String(x.deadline).slice(0, 10) < today ? ' — просрочена' : '') + (x.assignee || x.manager ? ' · ' + (x.assignee || x.manager) : '')).join('\n') : '✅ На сегодня задач нет.';
  }
  // снимок рабочих данных для ответа администратору
  function snapshot() {
    const d = db();
    const deals = d.deals.filter(active).slice(-60).map(x => ({ n: x.number, t: x.title, st: x.stage, from: x.from, to: x.to, m: x.manager, cargo: x.cargo, w: x.weight, v: x.volume, upd: String(x.updatedAt || '').slice(0, 10), done: x.checklist ? Object.keys(x.checklist).filter(k => x.checklist[k]) : [] }));
    const ships = d.shipments.slice(-40).map(s => ({ n: s.number, st: s.status, from: s.from, to: s.to, client: (d.users.find(u => u.id === s.clientId) || {}).name || '' }));
    return JSON.stringify({ сделки: deals, грузы: ships, агентов: (d.crmAgents || []).length }).slice(0, 24000);
  }

  async function ask(role, text, extra) {
    if (!ai || !ai.enabled()) return '';
    const sys = role === 'admin'
      ? 'Ты — помощник администратора IOMASTAVKA в Telegram. Знаешь всю логику сайта и работы (ниже) и видишь рабочие данные. Отвечай по-русски, коротко и по делу, без markdown-разметки. Цифры — только из логики и данных; не выдумывай тарифы, сроки и статусы.\n\n=== ЛОГИКА ===\n' + BRAIN + '\n\n=== ДАННЫЕ СЕЙЧАС ===\n' + snapshot()
      : 'Ты — помощник компании IOMASTAVKA в Telegram. Отвечай вежливо, коротко, по-русски, без markdown-разметки. Не называй себестоимость, наценки, маржу, ставки агентов и внутренние заметки. Не выдумывай цены, сроки и статусы: точную ставку считает менеджер, ориентир — калькулятор на сайте ' + SITE + '.\n\n' + PUBLIC
        + (crm2 && crm2.botContext ? crm2.botContext(text) : '') + (extra ? '\n\n' + extra : '')
        + (role === 'guest' ? '\n\nСобеседник ещё не зарегистрирован: про его грузы ничего не говори, предложи создать аккаунт (кнопка «Создать аккаунт»).' : '');
    try { return String(await ai.run([{ role: 'system', content: sys }, { role: 'user', content: text }], { maxTokens: 1200, timeoutMs: 25000 })).replace(/\*\*/g, '').trim(); }
    catch (e) { console.warn('tg ai:', String(e.message || e).slice(0, 160)); return ''; }
  }

  // ответ на сообщение: { text, extra } или null — не отвечать
  async function handle(m, notifyAdmin) {
    const chat = m.chat.id, text = String(m.text || '').trim(), w = who(chat), role = w.role;
    if (role !== 'admin' && crm2 && crm2.telegramAccess && !crm2.telegramAccess(m)) return null; // бот выключен, блок, белый список
    const R = t => ({ text: t, extra: kb(role) });
    if (/^\/(start|menu|help)$/i.test(text) || text === BTN.help) {
      if (role === 'admin') return R(`Здравствуйте, ${w.name}! Полный доступ: сводка, сделки, задачи — кнопками ниже. Любой вопрос по работе и сайту — просто напишите.`);
      if (role === 'client') return R(`Здравствуйте, ${w.name}! Здесь ваши грузы и статусы. Вопрос по доставке — просто напишите.`);
      return R('Здравствуйте! Это IOMASTAVKA — доставка грузов из Китая и Азии в Россию.\n\nМогу рассказать, как мы работаем, и подсказать по доставке. Чтобы видеть свои грузы, КП и документы — создайте аккаунт.');
    }
    if (text === BTN.calc) return R('🧮 Ориентир по ставке и сроку — в калькуляторе:\n' + SITE + '\n\nИли напишите сюда: что везём, вес, объём, откуда и куда — подскажу.');
    if (text === BTN.signup || /^\/register$/i.test(text)) {
      if (role !== 'guest') return R('Аккаунт уже подключён ✅');
      return R('👤 Создать аккаунт — по ссылке, займёт минуту. После регистрации кабинет сам подключится к этому чату:\n' + signupLink(chat));
    }
    if (text === BTN.manager) {
      const fromName = [m.from && m.from.first_name, m.from && m.from.last_name].filter(Boolean).join(' ') || w.name || 'Гость';
      if (notifyAdmin) notifyAdmin(`📞 Просит связаться: ${fromName}${m.from && m.from.username ? ' (@' + m.from.username + ')' : ''}${role === 'client' ? ' — клиент' : ' — гость'}`);
      return R('Передал менеджеру — он напишет вам здесь. Позвонить: ' + PHONE);
    }
    if (text === BTN.how) return R('Как мы работаем\n\n1. Вы присылаете, что и откуда везём.\n2. Считаем ставку и срок, присылаем КП.\n3. Под ключ: находим поставщика и платим ему по контракту — или только доставка.\n4. Забираем груз, везём, растамаживаем.\n5. Вы принимаете груз на своём складе, документы — в кабинете.\n\nТелефон: ' + PHONE);
    if (text === BTN.mine) return R(role === 'client' ? myCargo(w.u) : 'Чтобы видеть свои грузы, создайте аккаунт — кнопка «Создать аккаунт».');
    if (role === 'admin' && text === BTN.summary) return R(summary());
    if (role === 'admin' && text === BTN.deals) return R(dealsList());
    if (role === 'admin' && text === BTN.tasks) return R(tasksToday());
    if (/^\//.test(text)) return null; // остальные команды — дальше по старой логике
    const extra = role === 'client' ? 'Грузы этого клиента:\n' + myCargo(w.u) : '';
    const a = await ask(role, text, extra);
    if (a) { try { crm2 && crm2.botLog && crm2.botLog({ channel: 'telegram', user_id: String(chat), username: w.name || (m.from && m.from.first_name) || '', q: text, a, ms: 0, src: 'ai-' + role }); } catch {} return R(a); }
    return R(role === 'admin' ? 'ИИ сейчас не ответил. Кнопки «Сводка», «Сделки», «Задачи» работают без него.' : (crm2 && crm2.botFallback ? crm2.botFallback() : 'Менеджер ответит вам в ближайшее время. Телефон: ' + PHONE));
  }

  return { handle, who, claim, signupLink, kb, BTN };
}

module.exports = { make, STATUS_RU };
