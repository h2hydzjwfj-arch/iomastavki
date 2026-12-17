'use strict';
// estimate.js: объёмный вес по видам транспорта, EXW/FOB, без искусственных ограничений по весу
const test = require('node:test');
const assert = require('node:assert');
const E = require('../estimate');
const t = E.mergeTariffs({ exwChinaUsd: 600 });
const opt = (r, k) => r.options.find(o => o.kind === k);

test('оплачиваемый вес = max(брутто, объём × фактор): авиа 167, авто 400, ЖД 500, море 1000', () => {
  const r = E.estimate({ weight: 600, volume: 3.84, incoterms: 'FOB' }, t);
  assert.equal(opt(r, 'air').chargeableKg, 641); assert.equal(opt(r, 'ltl_auto').chargeableKg, 1536);
  assert.equal(opt(r, 'lcl_rail').chargeableKg, 1920); assert.equal(opt(r, 'lcl_sea').chargeableKg, 3840);
  assert.equal(r.exwApplied, false); assert.ok(r.options.every(o => !o.exwFee));
});
test('нет объёма — плотность 400 кг/м³, флаг assumedVolume', () => {
  const r = E.estimate({ weight: 800 }, t); assert.ok(r.assumedVolume); assert.equal(r.volume, 2);
});
test('EXW или не указано — +600 $ к каждому варианту по тарифу, флаг exwApplied; FOB — без надбавки', () => {
  const a = E.estimate({ weight: 300, volume: 1, incoterms: 'EXW' }, t), b = E.estimate({ weight: 300, volume: 1, incoterms: 'FOB' }, t), c = E.estimate({ weight: 300, volume: 1 }, t);
  assert.ok(a.exwApplied && c.exwApplied); assert.equal(a.exwFee, 600);
  for (const k of ['air', 'ltl_auto', 'lcl_rail', 'lcl_sea']) assert.equal(opt(a, k).price - opt(b, k).price, 600, k);
});
test('без ограничений по весу: тяжёлый груз — все сборные и авиа, плюс контейнер 40\' и фура от 15 м³ / 7 т', () => {
  const r = E.estimate({ weight: 9000, volume: 40, incoterms: 'FOB' }, t);
  for (const k of ['air', 'ltl_auto', 'lcl_rail', 'lcl_sea', 'fcl_rail', 'ftl_auto']) assert.ok(opt(r, k), k);
  const small = E.estimate({ weight: 5, volume: 0.02 }, t); assert.ok(opt(small, 'lcl_sea') && opt(small, 'air'));
});
test('выбор транспорта ограничивает варианты до расчёта рекомендации', () => {
  const cargo = {from:'Шанхай', to:'Москва', weight:500, volume:2};
  const all = E.estimate({...cargo,transport:'all'},t);
  assert.equal(all.options.length,4);
  for (const transport of ['sea','air','auto','rail']) {
    const r=E.estimate({...cargo, transport},t);
    assert.ok(r.ok);
    assert.ok(r.options.every(o=>o.mode===transport));
    assert.equal(r.recommended,r.options[0].kind);
    assert.equal(r.options[0].price,all.options.find(o=>o.mode===transport).price);
  }
  assert.equal(E.estimate({...cargo,to:'Магадан',transport:'rail'},t).ok,false);
  assert.equal(E.estimate({...cargo,transport:'unknown'},t).ok,false);
});
