'use strict';
const test = require('node:test'); const assert = require('node:assert');
const NP = require('../news-pub');
function mem() { let d = { settings: {} }; return { load: () => d, save: x => { d = x; } }; }
test('новость: свой текст, источник, дата, без повторной публикации', async () => {
  const store = mem();
  const ai = { enabled: () => true, run: async () => JSON.stringify({ title: 'ААА: новые правила', lead: 'Коротко ААА.', paras: ['Абзац 9999.'], impact: ['Проверьте ААА'] }) };
  const items = [{ title: 'ААА ввела правила - Издание ААА', link: 'https://example.com/a', date: '2026-11-10T09:00:00Z', description: 'ААА' }];
  const N = NP.make({ store, ai, fetchSource: async () => '', newsItems: async () => items });
  const r = await N.run(3); assert.strictEqual(r.done, 1);
  const p = N.posts()[0];
  assert.strictEqual(p.outlet, 'Издание ААА'); assert.strictEqual(p.link, 'https://example.com/a'); assert.ok(/^aaa-novye-pravila-[0-9a-f]{6}$/.test(p.slug));
  const html = NP.articleBody(p);
  assert.ok(html.includes('Источник') && html.includes('https://example.com/a') && html.includes('10 ноября 2026'));
  assert.strictEqual((await N.run(3)).done, 0);
});
