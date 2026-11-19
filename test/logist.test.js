// ИИ-логист: маршрутные правила, выбор схемы, смета без внутренних строк. Данные выдуманные.
const test = require('node:test');
const assert = require('node:assert');
const LG = require('../logist');

test('маршрут: лёгкий груз — авиа; приграничный Китай → Урал — прямое авто; Новороссийск — без прямого моря', () => {
  let r = LG.route({ from: 'Иу', to: 'Москва', gross: 39 });
  assert.deepStrictEqual(r.prefer.slice(0, 1), ['air']); assert.match(r.notes.join(' '), /лёгкий/);
  r = LG.route({ from: 'Маньчжурия', to: 'Екатеринбург', gross: 8000 });
  assert.ok(r.direct); assert.ok(!r.domestic); assert.ok(r.prefer.includes('ftl_auto')); assert.match(r.notes.join(' '), /прямое авто/);
  r = LG.route({ from: 'Циндао', to: 'Новороссийск', gross: 10000 });
  assert.ok(r.avoid.includes('lcl_sea') && r.avoid.includes('fcl_sea')); assert.ok(r.domestic); assert.match(r.notes.join(' '), /прямое море не предлагаю/);
});

test('смета для клиента: маржа, налоги, ТД и наценки спрятаны внутри доставки, итог сходится', () => {
  const k = { total: 1000, lines: [{ key: 'invoice', amount: 600 }, { key: 'payment', amount: 36 }, { key: 'freight', amount: 200 }, { key: 'markup0', amount: 50 }, { key: 'margin', amount: 40 }, { key: 'taxes', amount: 22 }, { key: 'insurance', amount: 1 }, { key: 'customs', amount: 40 }, { key: 'fee', amount: 11 }] };
  const rows = LG.clientRows(k);
  assert.ok(!rows.some(r => /маржа|налог|наценк|ТД/i.test(r.label)));
  assert.strictEqual(Math.round(rows.reduce((s, r) => s + r.amount, 0) * 100) / 100, 1000);
  assert.strictEqual(rows.find(r => r.label === 'Международная доставка').amount, 312);
});

test('диалог: инвойс → вопрос о схеме с кнопками → «Схема 2» → смета; гостю — ссылка в Telegram', async () => {
  const db = { settings: {}, users: [] };
  const L = LG.make({ store: { load: () => db, save: () => {} },
    ai: { enabled: () => true, run: async () => JSON.stringify({ items: [{ name: 'Рюкзаки', qty: 500, value: 20000, gross: 780, code: '4202929100' }], currency: 'CNY', from: 'Иу', to: 'Москва', places: 6, gross: 780, volume: 3.2, docs: ['invoice', 'packing'] }) },
    rates: async () => ({ date: '18.11.2026', rates: { USD: 81.5, CNY: 11.3, EUR: 94 } }),
    estimate: () => ({ ok: true, recommended: 'lcl_rail', options: [{ kind: 'lcl_rail', mode: 'rail', price: 900, currency: 'USD', days: [20, 35], source: 'tariff' }, { kind: 'air', mode: 'air', price: 5100, currency: 'USD', days: [5, 10], source: 'tariff' }] }),
    dutyOf: async () => '10%', botName: async () => 'iomastavka_bot', tg: null });
  const who = { role: 'guest' };
  let r = await L.message({ who, text: 'посчитайте доставку', files: [{ name: 'invoice.pdf', text: 'INVOICE AAA 9999' }], calcId: '', history: [] });
  assert.match(r.answer, /Что понял:/); assert.match(r.answer, /вид доставки/); assert.doesNotMatch(r.answer, /стоимост\S* товара по инвойсу/i);
  const id = r.calcId;
  r = await L.message({ who, text: 'ЖД', files: [], calcId: id, history: [] });
  assert.match(r.answer, /Предварительно, только доставка/); assert.match(r.answer, /ЖД|ж\/д|поезд/i); assert.doesNotMatch(r.answer, /Авиа/);
  assert.match(r.answer, /По какой схеме/); assert.strictEqual(r.buttons.length, 3);
  assert.match(r.buttons[2].label, /мы выкупим, привезём и растаможим/);
  r = await L.message({ who, text: 'Схема 2', files: [], calcId: id, history: [] });
  assert.match(r.answer, /^Здравствуйте!/);
  assert.match(r.answer, /По вашему запросу:/); assert.match(r.answer, /Вес и габариты: 780 кг, 3,2 м³, 6 мест/);
  assert.match(r.answer, /Могу предложить следующую ставку:/); assert.match(r.answer, /≈ [\d ]+ км/); assert.match(r.answer, /Транзитное время — 20–35 дн\./);
  assert.match(r.answer, /Таможенные платежи: пошлина и НДС/); assert.match(r.answer, /Итого — /);
  assert.match(r.answer, /Ставка валидна до \d\d\.\d\d\.\d{4} г\. Если срок действия истёк, ставку необходимо обновить/);
  assert.match(r.answer, /Необходимые уточнения по ставкам:\n\*Все доп\. расходы/);
  assert.doesNotMatch(r.answer, /Маржа|На налоги|Наценка/);
  assert.match(r.buttons[0].href, /^\/api\/logist\/kp\/[a-z0-9]+\.pdf$/);
  assert.match(r.buttons[1].href, /^https:\/\/t\.me\/iomastavka_bot\?start=calc_[a-z0-9]+$/);
  // под ключ: только итог и что входит, без разбивки
  r = await L.message({ who, text: 'Схема 3', files: [], calcId: id, history: [] });
  assert.match(r.answer, /Стоимость под наш контракт составит — .+ \(покупка самого товара уже входит в эту стоимость\), в ставку включено:/);
  assert.match(r.answer, /- фрахт \+ локальные расходы по Китаю/);
  assert.doesNotMatch(r.answer, /Итого — /);
  // PDF собирается
  const pdf = L.pdfOf(L.find(id), await L.quote(L.find(id), 'turnkey'), { name: 'Петров Игорь Сергеевич' });
  assert.ok(pdf.buffer.slice(0, 5).toString() === '%PDF-');
});

test('обращение по имени', () => {
  const L = LG.make({ store: { load: () => ({ settings: {} }), save: () => {} } });
  assert.ok(typeof L.letter === 'function');
});
test('КП: обращение «Уважаемый/Уважаемая», валидность авиа 3 дня, остальное 5', () => {
  assert.strictEqual(LG.greeting('Петров Игорь Сергеевич'), 'Уважаемый Игорь Сергеевич, здравствуйте!');
  assert.strictEqual(LG.greeting('Игорь'), 'Уважаемый Игорь, здравствуйте!');
  assert.strictEqual(LG.greeting('Анна Смирнова'), 'Уважаемая Анна, здравствуйте!');
  assert.strictEqual(LG.greeting('Никита'), 'Уважаемый Никита, здравствуйте!');
  assert.strictEqual(LG.greeting('ООО «ААА»'), 'Здравствуйте!');
  assert.strictEqual(LG.greeting(''), 'Здравствуйте!');
  const now = new Date(2026, 10, 18);
  assert.strictEqual(LG.validUntil('air', now), '21.11.2026');
  assert.strictEqual(LG.validUntil('fcl_rail', now), '23.11.2026');
});

test('диалог: «отмена» и «не надо считать» останавливают расчёт; вопрос не превращается в разбор; новый файл заменяет старый', async () => {
  const db = { settings: {}, users: [] }; let calls = 0;
  const L = LG.make({ store: { load: () => db, save: () => {} },
    ai: { enabled: () => true, run: async (m) => { calls++; const sys = String(m[0].content || ''); if (/ИИ-логист IOMASTAVKA на сайте/.test(sys)) return 'Обычно 20–35 дней.'; return JSON.stringify({ items: [{ name: 'ААА', qty: 9999 }], from: 'Иу', places: 99, gross: 9999 }); } },
    rates: async () => ({ date: '18.11.2026', rates: { USD: 81.5, CNY: 11.3, EUR: 94 } }), estimate: () => ({ ok: false }), dutyOf: async () => '', botName: async () => '', tg: null });
  const who = { role: 'guest' };
  let r = await L.message({ who, text: '', files: [{ name: 'packing.pdf', text: 'PACKING AAA 9999' }], calcId: '', history: [] });
  assert.match(r.answer, /подскажите:/); assert.match(r.answer, /отмена/); const id = r.calcId;
  for (const t of ['отмена', 'не надо больше считать спасибо', 'Ой, передумал, можно не считать', 'стоп']) {
    const x = await L.message({ who, text: t, files: [], calcId: id, history: [] });
    assert.ok(x.reset, t); assert.strictEqual(x.calcId, null); assert.match(x.answer, /остановил/); assert.doesNotMatch(x.answer, /Что понял/);
  }
  r = await L.message({ who, text: '', files: [{ name: 'packing.pdf', text: 'PACKING AAA 9999' }], calcId: '', history: [] });
  const before = calls;
  const q = await L.message({ who, text: 'а сколько идёт поезд до Москвы?', files: [], calcId: r.calcId, history: [] });
  assert.doesNotMatch(q.answer, /Что понял/); assert.match(q.answer, /20–35 дней/); assert.match(q.answer, /на паузе/); assert.strictEqual(calls, before + 1);
  const a = await L.message({ who, text: 'в Новосибирск', files: [], calcId: r.calcId, history: [] });
  assert.match(a.answer, /Что понял/);
  const n = await L.message({ who, text: 'ой, не тот файл, вот правильный', files: [{ name: 'invoice2.pdf', text: 'INVOICE AAA 9999' }], calcId: r.calcId, history: [] });
  assert.match(n.answer, /Взял новый файл/); assert.notStrictEqual(n.calcId, r.calcId);
});

// живой диалог из жалобы: робот не должен требовать стоимость товара для ставки и должен принимать «нет стоимости»
test('диалог: ставка без стоимости товара; «стоимости нет» и «0» принимаются; валюту уточняет; анкета с авиа и авто', async () => {
  const db = { settings: {}, users: [] }; let next = {};
  const L = LG.make({ store: { load: () => db, save: () => {} },
    ai: { enabled: () => true, run: async () => JSON.stringify(next) },
    rates: async () => ({ date: '18.11.2026', rates: { USD: 81.5, CNY: 11.3, EUR: 94 } }),
    estimate: () => ({ ok: true, options: [{ kind: 'lcl_sea', price: 999, currency: 'USD', days: [40, 55] }, { kind: 'lcl_rail', price: 999, currency: 'USD', days: [25, 35] }, { kind: 'ltl_auto', price: 999, currency: 'USD', days: [18, 25] }, { kind: 'air', price: 9999, currency: 'USD', days: [5, 9] }] }),
    dutyOf: async () => '', botName: async () => '', tg: null });
  const who = { role: 'guest' };
  next = { items: [{ name: 'ААА', qty: 4 }], places: 4, gross: 256, volume: 1.43, ack: 'Понял, 4 места.', questions: [] };
  let r = await L.message({ who, text: 'посчитайте: 4 места, 256 кг, 1,43 м3', files: [], calcId: '', history: [] });
  assert.match(r.answer, /откуда/); assert.match(r.answer, /куда/); assert.match(r.answer, /вид доставки/);
  assert.doesNotMatch(r.answer, /стоимост/i); const id = r.calcId;
  next = { from: 'Гуанчжоу', to: 'Москва' };
  r = await L.message({ who, text: 'из Гуанчжоу в Москву, любой', files: [], calcId: id, history: [] });
  assert.match(r.answer, /Предварительно, только доставка/); assert.match(r.answer, /Какой вариант/); assert.doesNotMatch(r.answer, /стоимост\S* товара по инвойсу/i);
  next = {};
  r = await L.message({ who, text: 'Стоимости нет', files: [], calcId: id, history: [] });
  assert.ok(L.find(id).facts.noValue); assert.doesNotMatch(r.answer, /уточните.*стоимост/i);
  r = await L.message({ who, text: 'Схема 2', files: [], calcId: id, history: [] });
  assert.match(r.answer, /стоимость товара по инвойсу и её валюта|выберите схему 1/);
  // анкета: стоимость без явной валюты → один вопрос про валюту; виды — авиа и авто
  next = { items: [{ name: 'ААА модули', qty: 1 }], invoiceTotal: 9999, from: 'Шэньчжэнь', fromAddress: 'ААА', incoterms: 'EXW', gross: 1, volume: 0.006, to: 'Москва', toAddress: 'ААА', customs: 'yes', payVia: 'ours', modes: ['air', 'auto'] };
  r = await L.message({ who, text: 'Товар ААА, 9999, EXW Шэньчжэнь ААА, 1 кг 20х15х20, растаможка да, оплата через ваш контракт, авиа и авто, доставка Москва ААА', files: [], calcId: '', history: [] });
  assert.match(r.answer, /валют/i); assert.match(r.answer, /Авиа/); assert.doesNotMatch(r.answer, /море|Море/);
  const id2 = r.calcId;
  r = await L.message({ who, text: 'USD', files: [], calcId: id2, history: [] });
  assert.strictEqual(L.find(id2).facts.currency, 'USD');
});

test('заявка до Находки: ставка агента за м³ из базы, иначе ориентир по тарифу с честной пометкой', async () => {
  const db = { settings: {}, users: [] }; let base = [];
  const L = LG.make({ store: { load: () => db, save: () => {} },
    ai: { enabled: () => true, run: async () => JSON.stringify({ items: [{ name: 'ААА', qty: 4 }], from: 'Цзинин', to: 'Находка', places: 4, gross: 256, volume: 1.43, modes: ['auto'], incoterms: 'EXW' }) },
    rates: async () => null, estimate: () => ({ ok: true, options: [{ kind: 'ltl_auto', price: 999, currency: 'USD', days: [18, 25] }, { kind: 'air', price: 9999, currency: 'USD', days: [5, 9] }] }),
    rateList: (f, t, m) => base.filter(r => r.mode === m), dutyOf: async () => '', botName: async () => '', tg: null });
  const who = { role: 'admin' };
  let r = await L.message({ who, text: 'Тендер №58, EXW, АВТО сборное, 4 места, 256 кг, 1,43 м³, Цзинин → Находка', files: [], calcId: '', history: [] });
  assert.match(r.answer, /ориентир до Москвы/); assert.match(r.answer, /до Находка цена может отличаться/); assert.doesNotMatch(r.answer, /Авиа/);
  base = [{ mode: 'auto', basis: 'm3', rate: 100, currency: 'USD' }];
  r = await L.message({ who, text: 'Тендер №58, EXW, АВТО сборное, 4 места, 256 кг, 1,43 м³, Цзинин → Находка', files: [], calcId: '', history: [] });
  assert.match(r.answer, /по ставкам агентов — 143,00 \$/); assert.match(r.answer, /до Находка/);
});

test('после КП новый груз — новый расчёт; Находка без «через Москву»; без стоимости нет справочных ТП; валюта — коротким вопросом', async () => {
  const db = { settings: {}, users: [] }; let next = {};
  const L = LG.make({ store: { load: () => db, save: () => {} },
    ai: { enabled: () => true, run: async () => JSON.stringify(next) },
    rates: async () => ({ date: '19.11.2026', rates: { USD: 81.5, CNY: 11.3, EUR: 94 } }),
    estimate: () => ({ ok: true, options: [{ kind: 'ltl_auto', price: 999, currency: 'USD', days: [18, 25] }, { kind: 'air', price: 9999, currency: 'USD', days: [5, 9] }] }),
    dutyOf: async () => '10%', botName: async () => '', tg: null });
  const who = { role: 'admin' };
  next = { items: [{ name: 'ААА', qty: 4 }], from: 'Цзинин', fromAddress: 'ААА', to: 'Находка', toAddress: 'ААА', places: 4, gross: 256, volume: 1.43, modes: ['auto'] };
  let r = await L.message({ who, text: 'Тендер, 4 места, 256 кг, 1,43 м³, EXW Цзинин → Находка, авто сборное', files: [], calcId: '', history: [] });
  const id = r.calcId;
  r = await L.message({ who, text: 'Схема 1', files: [], calcId: id, history: [] });
  assert.doesNotMatch(r.answer, /Москва — Находка|Забайкальск/); assert.doesNotMatch(r.answer, /справочно/); assert.match(r.answer, /по тарифу до Москвы/);
  next = { from: 'Цюаньчжоу', to: 'Москва', places: 51, gross: 714, volume: 4.284, modes: ['air'] };
  r = await L.message({ who, text: 'посчитай: 714 кг, 4,284 м³, 51 место, авиа, Цюаньчжоу', files: [], calcId: id, history: [] });
  assert.notStrictEqual(r.calcId, id); assert.match(r.answer, /новый запрос/); assert.doesNotMatch(r.answer, /Цзинин|ААА/);
  const id2 = r.calcId;
  next = {};
  r = await L.message({ who, text: 'Схема 3', files: [], calcId: id2, history: [] });
  next = { invoiceTotal: 9999 };
  r = await L.message({ who, text: '9999', files: [], calcId: id2, history: [] });
  assert.match(r.answer, /^Стоимость 9 999 — в какой валюте\?$/); assert.strictEqual(r.buttons.length, 3);
  next = {};
  r = await L.message({ who, text: 'CNY', files: [], calcId: id2, history: [] });
  assert.match(r.answer, /Стоимость под наш контракт составит/);
});
