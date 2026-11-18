'use strict';
const test = require('node:test'); const assert = require('node:assert');
const I = require('../i18n-ai');
function mem() { let d = { settings: {} }; return { load: () => d, save: x => { d = x; } }; }
test('перевод: нейросеть один раз, дальше — из кэша; ответ робота переводится построчно, числа на месте', async () => {
  let calls = 0;
  const ai = { enabled: () => true, run: async (m) => { calls++; const items = JSON.parse(m[1].content); const o = {}; items.forEach(s => { o[s] = 'EN(' + s.replace(/[А-Яа-яЁё]+/g, 'w') + ')'; }); return JSON.stringify(o); } };
  const T = I.make(mem(), ai);
  const a = await T.translate('en', ['Отследить груз', 'Отследить груз', 'ABC 123']);
  assert.deepStrictEqual(Object.keys(a), ['Отследить груз']); assert.strictEqual(calls, 1);
  await T.translate('en', ['Отследить груз']); assert.strictEqual(calls, 1);
  const r = await T.reply('en', { answer: 'Итого — 9 999,00 ¥\n\nСтавка валидна до 23.11.2026 г.', buttons: [{ label: 'Скачать КП (PDF)', href: '/x.pdf' }] });
  assert.ok(!/[А-Яа-яЁё]/.test(r.answer)); assert.ok(r.answer.includes('9 999,00 ¥')); assert.strictEqual(r.buttons[0].href, '/x.pdf'); assert.ok(r.buttons[0].label.startsWith('EN('));
  assert.deepStrictEqual(await T.translate('ru', ['Привет']), {});
});
test('словарь сайта: строки из разметки и скриптов, без кода; в выдаче только строки сайта, а не ответы робота', async () => {
  const html = '<nav><button title="Язык сайта">Услуги</button></nav><script>var x="Секрет";</script><li data-tip="Поставщик: условия Инкотермс">Поставщик</li>';
  const js = ["say('<b>Расчёт</b> готов'); var n = \"ААА 9999\"; if(a){return 'Ошибка сети'}"];
  const s = I.siteStrings(html, js);
  for (const k of ['Услуги', 'Язык сайта', 'Поставщик', 'Поставщик: условия Инкотермс', 'Расчёт', 'готов', 'ААА 9999', 'Ошибка сети']) assert.ok(s.includes(k), k);
  assert.ok(!s.includes('Секрет'));
  const routes = {}, app = { get: (p, f) => { routes['GET ' + p] = f; }, post: (p, f) => { routes['POST ' + p] = f; } };
  const st = mem(); st.load().settings.i18nCache = { en: { 'Услуги': 'Services', 'Ответ клиенту ААА': 'Reply AAA' } };
  I.setup(app, { store: st, ai: null, siteText: () => ({ html, js }) });
  let out = null; const res = { set() {}, status() { return this; }, json(x) { out = x; } };
  routes['GET /api/i18n/dict']({ query: { lang: 'en' } }, res);
  assert.deepStrictEqual(out.map, { 'Услуги': 'Services' });
});
