'use strict';
// docparse.js: объём из габаритов и мест, опасный груз по названию, Инкотермс из списка — кодом после ответа ИИ
const test = require('node:test');
const assert = require('node:assert');
const D = require('../docparse');

test('объём = Д × Ш × В / 1 000 000 × места; мм и см', () => {
  assert.equal(D.enrich({ items: [{ name: 'ААА', dims: '35×48×50', cartons: 51 }], totals: {} }).totals.volumeM3, 4.284);
  assert.equal(D.enrich({ items: [{ name: 'ААА', dims: '1290*350*460 мм' }], totals: { places: 3 } }).totals.volumeM3, 0.623);
  assert.equal(D.enrich({ items: [{ name: 'ААА', dims: '10x10x10' }], totals: { volumeM3: 2 } }).totals.volumeM3, 2, 'указанный объём не трогаем');
});
test('опасный груз по триггерам, Инкотермс — только из списка', () => {
  const d = D.enrich({ incoterms: 'exw, Shenzhen', items: [{ name: 'Аккумулятор для ААА' }, { name: 'Lithium battery' }] });
  assert.ok(d.isDangerous); assert.equal(d.incoterms, 'EXW');
  const s = D.enrich({ incoterms: 'по договорённости', items: [{ name: 'Сумка' }] });
  assert.ok(!s.isDangerous); assert.equal(s.incoterms, 'UNKNOWN');
});
test('ИИ выключен — Excel/Word читаются кодом, без ИИ', async () => {
  const r = await D.analyze([{ name: 'a.txt', mime: 'text/plain', buf: Buffer.from('ААА 10 кг') }], { enabled: () => false });
  assert.equal(r.ok, false); assert.match(r.raw, /ААА 10 кг/);
});
