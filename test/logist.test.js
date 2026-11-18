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
  assert.match(r.answer, /Разобрал/); assert.match(r.answer, /по какой схеме/); assert.strictEqual(r.buttons.length, 3);
  r = await L.message({ who, text: 'Схема 2', files: [], calcId: r.calcId, history: [] });
  assert.match(r.answer, /Смета \(Ваш контракт \+ таможенное оформление\)/);
  assert.match(r.answer, /Таможенные платежи: пошлина и НДС/);
  assert.doesNotMatch(r.answer, /Маржа|На налоги|Наценка/);
  assert.match(r.buttons[0].href, /^https:\/\/t\.me\/iomastavka_bot\?start=calc_[a-z0-9]+$/);
});
