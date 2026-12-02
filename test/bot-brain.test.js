// Бот: болтовня — мгновенно; курс — в виде, заданном Ромой; указания без «Запомни» учатся; диалог помнит контекст.
const test = require('node:test');
const assert = require('node:assert');
const AS = require('../assistant');
const KNOWLEDGE = require('../knowledge');

function bot(aiReply) {
  const db = { settings: {}, users: [], shipments: [], deals: [] }, calls = [], api = [];
  process.env.TELEGRAM_CHAT_ID = '100';
  const ai = { enabled: () => true, run: async (msgs, o) => { calls.push({ msgs, o }); return aiReply(msgs, o); } };
  const tg = { api: async (m, b) => { api.push(m); return { result: { message_id: 7 } }; } };
  const B = require('../tgbot').make({ store: { load: () => db, save: () => {} }, ai, tg, rates: async () => ({ date: '17.11.2026', rates: { USD: 82.45, CNY: 11.4512, EUR: 95.1 } }) });
  const say = text => B.handle({ chat: { id: 100 }, text });
  return { db, calls, api, say };
}

test('болтовня и рабочие вопросы различаются', () => {
  for (const t of ['Привет', 'как дела?', 'Спасибо!', 'ок', 'Привет, как ты?']) assert.ok(AS.isSmallTalk(t), t);
  for (const t of ['Что такое ТП', '285 USD в руб', 'Как это', 'Привет, сколько стоит контейнер?']) assert.ok(!AS.isSmallTalk(t), t);
  assert.ok(AS.isCue('Снизу хочу видеть курсы на сегодняшнюю дату'));
  assert.ok(AS.isCue('Когда прошу посчитать давай такого вида ответ'));
  assert.ok(!AS.isCue('Что такое ТП'));
  assert.strictEqual(AS.parseTeach('ок {"teach":true,"rule":"Внизу ответа о валюте — курсы ЦБ на сегодня"}'), 'Внизу ответа о валюте — курсы ЦБ на сегодня');
  assert.strictEqual(AS.parseTeach('{"teach":false}'), null);
});

test('«Привет» — быстрый короткий ответ без «Думаю…»', async () => {
  const b = bot(() => 'Привет, Рома! Всё супер, а у тебя как?');
  let r = await b.say('Привет');
  assert.strictEqual(r.text, 'Привет, Рома! 👋'); // не спрашивали «как дела» — не рассказывает
  assert.strictEqual(b.calls.length, 0);
  assert.ok(!b.api.includes('deleteMessage'));
  r = await b.say('Привет, как дела?'); assert.strictEqual(r.text, 'Привет, Рома! Всё отлично, спасибо. А у тебя как?');
  r = await b.say('как дела'); assert.strictEqual(r.text, 'Отлично, спасибо, Рома! А у тебя как?');
  r = await b.say('Добрый вечер'); assert.strictEqual(r.text, 'Добрый вечер, Рома!');
  r = await b.say('спасибо'); assert.strictEqual(r.text, 'Пожалуйста, Рома! 🙌');
});

test('курс — в виде, который задал администратор, с курсами ЦБ внизу', async () => {
  const b = bot(() => '');
  const r = await b.say('285 USD в руб');
  assert.match(r.text, /^Рома, пересчитываю:/);
  assert.match(r.text, /285 USD × 82\.4500 ₽ = 23 498,25 ₽/);
  assert.match(r.text, /Итог: ~23 498 ₽/);
  assert.match(r.text, /💱 Курс ЦБ РФ на 17\.11\.2026: 1 USD = 82\.4500 ₽, 1 CNY = 11\.4512 ₽, 1 EUR = 95\.1000 ₽/);
});

test('указание без «Запомни» сохраняется в память, вопрос «Как это?» идёт с историей и «Думаю…»', async () => {
  const b = bot((msgs, o) => /Реши: это постоянное указание/.test(msgs[0].content) ? '{"teach":true,"rule":"В ответах о пересчёте валют внизу показывай курсы ЦБ на сегодня"}' : 'ТП — таможенные платежи: пошлина + НДС + сбор.');
  const t = await b.say('Снизу хочу видеть курсы на сегодняшнюю дату');
  assert.match(t.text, /Запомнил, Рома/);
  assert.ok(b.db.settings.aiNotes.some(n => /курсы ЦБ на сегодня/.test(n.text)));
  await b.say('Что такое ТП');
  const last = b.calls[b.calls.length - 1];
  assert.strictEqual(last.o.fast, false);
  assert.ok(b.api.includes('deleteMessage'));
  await b.say('Как это');
  const q = b.calls[b.calls.length - 1].msgs;
  assert.ok(q.some(m => m.role === 'assistant' && /таможенные платежи/.test(m.content)), 'история диалога передаётся');
  assert.match(q[0].content, /Рома/);
  assert.match(q[0].content, /ВЫУЧЕНО ОТ АДМИНИСТРАТОРА[\s\S]*курсы ЦБ на сегодня/);
});

test('курс на прошлую дату: дата не путается с суммой', async () => {
  const db = { settings: {}, users: [], shipments: [], deals: [] }; process.env.TELEGRAM_CHAT_ID = '100';
  const asked = [];
  const B = require('../tgbot').make({ store: { load: () => db, save: () => {} }, ai: { enabled: () => false }, tg: null,
    rates: async () => ({ date: '17.11.2026', rates: { USD: 82, CNY: 12, EUR: 91 } }),
    ratesOn: async d => { asked.push(d.toISOString().slice(0, 10)); return { date: '12.12.2020', rates: { USD: 73.5, CNY: 11.2456, EUR: 89.1 } }; } });
  const say = text => B.handle({ chat: { id: 100 }, text });
  let r = await say('какой курс был 12.12.2020 юаня к рублю');
  assert.deepStrictEqual(asked, ['2020-12-12']);
  assert.match(r.text, /^Рома, курс ЦБ РФ на 12\.12\.2020:/);
  assert.match(r.text, /1 CNY = 11\.2456 ₽/);
  assert.doesNotMatch(r.text, /12,20 CNY/);
  r = await say('200 юаней в рубли по курсу на 12 декабря 2020');
  assert.match(r.text, /200 CNY = 2 249,12 ₽/);
});

test('клиенту — на «вы», администратору — на «ты»; «Кто я» без нейросети', async () => {
  const AS = require('../assistant');
  assert.strictEqual(AS.smallReply('Привет', 'Анна', true), 'Здравствуйте, Анна! Чем могу помочь?');
  assert.strictEqual(AS.smallReply('спасибо', 'Анна', true), 'Пожалуйста, Анна! Обращайтесь.');
  const db = { settings: {}, users: [], shipments: [], deals: [] }; process.env.TELEGRAM_CHAT_ID = '100';
  const B = require('../tgbot').make({ store: { load: () => db, save: () => {} }, ai: { enabled: () => false }, tg: null, rates: async () => ({ date: '18.11.2026', rates: { USD: 81, CNY: 11, EUR: 94 } }) });
  const r = await B.handle({ chat: { id: 100 }, text: 'Кто я' });
  assert.match(r.text, /^Ты Рома — владелец и администратор IOMASTAVKA/);
  const c = await B.handle({ chat: { id: 100 }, text: 'курс юаня' });
  assert.match(c.text, /курс ЦБ РФ на 18\.11\.2026:[\s\S]*1 CNY = 11\.0000 ₽/);
  assert.doesNotMatch(c.text, /действовал/);
});

test('«как менялся юань с этого момента по сегодня» — считает по курсам ЦБ, «а доллар?» — тоже', async () => {
  process.env.TELEGRAM_CHAT_ID = '100';
  const db = { settings: {}, users: [], shipments: [], deals: [] }, asked = [];
  const B = require('../tgbot').make({ store: { load: () => db, save: () => {} }, ai: { enabled: () => false }, tg: null,
    rates: async () => ({ date: '18.11.2026', rates: { USD: 81.5, CNY: 11.32, EUR: 94.1 } }),
    ratesOn: async () => ({ date: '31.12.2025', rates: { USD: 78.2267, CNY: 11.1592, EUR: 92.0938 } }),
    ratesSeries: async (c) => { asked.push(c); return c === 'CNY' ? [{ date: '31.12.2025', value: 11.1592 }, { date: '15.06.2026', value: 10.71 }, { date: '18.11.2026', value: 11.32 }] : [{ date: '31.12.2025', value: 78.2267 }, { date: '18.11.2026', value: 81.5 }]; } });
  const say = text => B.handle({ chat: { id: 100 }, text });
  await say('Какой курс юаня к рублю был 12.01.2026 году');
  let r = await say('Как сильно с этого момента менялся юань по сегодняшний день?');
  assert.match(r.text, /юань с 12\.01\.2026 по 18\.11\.2026/);
  assert.match(r.text, /Изменение: \+0,1608 ₽ \(\+1,44%\) — юань подорожал/);
  assert.match(r.text, /Минимум за период: 10\.7100 ₽ \(15\.06\.2026\)/);
  r = await say('а доллар?');
  assert.match(r.text, /доллар с 12\.01\.2026[\s\S]*Изменение: \+3,2733 ₽/);
  assert.deepStrictEqual(asked, ['CNY', 'USD']);
});

test('меню кнопками: администратору — всё, клиенту — своё, гостю — расчёт и аккаунт; кнопки отвечают', async () => {
  const db = { settings: {}, users: [{ id: 'u1', name: 'Иван ААА', tgChatId: 200, active: true }], shipments: [{ number: '9999', clientId: 'u1', status: 'transit', from: 'Иу', to: 'Москва' }], deals: [{ number: '1', title: 'ААА', stage: 'Новая заявка', createdAt: '2026-11-18' }], clientKps: [{ uid: 'u1', number: 'IO-AAA', route: 'Иу — Москва', total: 9999, currency: 'USD' }] };
  process.env.TELEGRAM_CHAT_ID = '100';
  const B = require('../tgbot').make({ store: { load: () => db, save: () => {} }, ai: { enabled: () => false }, tg: { api: async () => ({}) }, SITE: 'https://example.test', rates: async () => ({ date: '18.11.2026', rates: { USD: 99.99, CNY: 9.99, EUR: 99.99 } }) });
  const keys = r => r.extra.reply_markup.inline_keyboard.flat().map(b => b.callback_data || b.url);
  const adm = await B.handle({ chat: { id: 100 }, text: '/start' }); assert.ok(keys(adm).includes('m:sum') && keys(adm).includes('m:leads') && keys(adm).includes('lockdown'));
  const cli = B.menu(200); assert.ok(keys(cli).includes('m:cargo') && !keys(cli).includes('m:sum'));
  const gst = B.menu(300); assert.ok(keys(gst).includes('m:signup') && !keys(gst).includes('m:cargo'));
  const cb = (chat, data) => B.callback({ id: 'x', data, message: { chat: { id: chat } }, from: { id: chat } }, () => {});
  assert.match((await cb(100, 'm:leads')).text, /Новые заявки[\s\S]*ААА/);
  assert.match((await cb(100, 'm:fx')).text, /1 CNY — 9,99 ₽/);
  assert.match((await cb(200, 'm:cargo')).text, /9999/);
  assert.match((await cb(200, 'm:kp')).text, /IO-AAA/);
  assert.doesNotMatch((await cb(200, 'm:sum')).text, /Сводка/); // клиенту сводка администратора недоступна
  assert.match((await cb(300, 'm:signup')).text, /Создать аккаунт/);
  assert.match((await B.handle({ chat: { id: 200 }, text: 'меню' })).text, /Что сделать/);
});


test('служебные заметки администратора не попадают клиенту; публичные заметки доступны', () => {
  const db = { settings: {} };
  const k = KNOWLEDGE.make({ load: () => db, save: () => {} });
  const privateNote = k.remember('Служебное правило LILY-PRIVATE-987654: внутренний коэффициент 175', 'Рома', 'telegram');
  assert.strictEqual(privateNote.pub, false);
  assert.match(k.context('LILY-PRIVATE-987654', { admin: true }), /LILY-PRIVATE-987654/);
  assert.doesNotMatch(k.context('LILY-PRIVATE-987654', { admin: false }), /LILY-PRIVATE-987654/);
  const publicNote = k.remember('Для клиентов: сборное рассчитываем после проверки маршрута', 'Рома', 'telegram');
  assert.strictEqual(publicNote.pub, true);
  assert.match(k.context('сборное', { admin: false }), /рассчитываем после проверки маршрута/);
});
