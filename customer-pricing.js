'use strict';
const { DEFAULTS } = require('./contract');
const scenarios = {
  freight: ['Только логистика', 'Доставим груз в Россию. Оформление на вашей стороне.'],
  customs: ['Логистика + растаможка', 'Перевезём и оформим товар по вашему контракту.'],
  supply: [
    'Полный цикл «Под ключ»',
    'Выкупим товар, ввезём на нашу компанию и продадим вам в РФ по договору поставки с УПД. Пошлины и валютный контроль берём на себя.',
  ],
};
const round = (v) => Math.round(v * 100) / 100;
const single20 = 'Одиночный 20DC отправляется морем либо в паре на Ж/Д';
function rules(settings = {}) {
  const markups = {};
  for (const [name, item] of Object.entries(DEFAULTS.markups)) {
    const saved = settings.markups?.[name]?.amount;
    // Previous terminal fees were specified per kg.
    markups[name] = {
      ...item,
      amount: name === 'terminal' && saved <= 100 ? item.amount : (saved ?? item.amount),
    };
  }
  markups.sea.maxAmount = Math.max(
    markups.sea.amount,
    settings.markups?.sea?.maxAmount ?? DEFAULTS.markups.sea.maxAmount,
  );
  return {
    markups,
    arrival: { ...DEFAULTS.arrival, ...settings.arrival },
    declarant: { ...DEFAULTS.declarant, ...settings.declarant },
    chz: { ...DEFAULTS.chz, ...settings.chz },
  };
}
function price(result, b, usd, percent, agentRates = {}, settings) {
  const feesConfig = rules(settings);
  if (!result.ok) return result;
  const fail = (error) => ({ ok: false, error });
  const blocked =
    b.equipment === 'FR'
      ? 'Flat Rack не отправляется по Ж/Д'
      : b.equipment === '20DC' && ![true, '1'].includes(b.paired)
        ? single20
        : '';
  if (blocked && b.transport === 'rail') return fail(blocked);
  if (
    b.marking &&
    (!['first', 'work'].includes(b.marking) ||
      !Number.isSafeInteger(+b.units) ||
      +b.units < 1 ||
      +b.units > 1e9)
  )
    return fail('Укажите количество единиц для маркировки');
  if (b.clearance && !['ecp', 'broker'].includes(b.clearance)) return fail('Выберите способ оформления');
  if (
    b.empty &&
    (!['inside', 'outside'].includes(b.empty) ||
      (b.empty === 'outside' && !(+b.outsideKm > 0 && +b.outsideKm <= 1000)))
  )
    return fail('Укажите километры за МКАД для сдачи контейнера');
  const options = [];
  for (const o of result.options) {
    if (blocked && o.mode === 'rail') continue;
    const n = o.units || 1;
    const whole = /^(fcl|ftl)/.test(o.kind);
    const rate = agentRates[o.kind] || {};
    const fees = [];
    const add = (label, rub, maxRub = rub) => fees.push({ label, rub: round(rub), maxRub: round(maxRub) });
    const { markups: m, arrival } = feesConfig;
    const marginUsd =
      ((o.mode === 'sea' ? m.sea.amount : 0) + (result.incoterms === 'EXW' ? m.exw.amount : 0)) * n;
    const marginRub = (['rail', 'auto'].includes(o.mode) ? m[o.mode].amount : 0) * n;
    if (!rate.terminalIncluded && (whole || rate.terminalRub > 0))
      add('Терминал прибытия', ((+rate.terminalRub || arrival.terminalBase) + m.terminal.amount) * n);
    if (b.delivery) add('Автовывоз по РФ · доплата к тарифу', m.delivery.amount * n);
    if (b.scenario === 'customs')
      add('Таможенное оформление', feesConfig.declarant.ecp, feesConfig.declarant.broker);
    else if (b.clearance) add('Таможенное оформление', feesConfig.declarant[b.clearance]);
    if (b.marking) add('Честный знак', feesConfig.chz[b.marking] + feesConfig.chz.perUnit * Number(b.units));
    if (b.empty) {
      if (!['rail', 'sea'].includes(o.mode) || o.kind.startsWith('lcl_')) continue;
      const extra = b.empty === 'outside' ? arrival.outsideKm * Number(b.outsideKm) : 0;
      add('Сдача порожнего контейнера', (arrival.emptyMin + extra) * n, (arrival.emptyMax + extra) * n);
    }
    if (!(usd > 0) && (marginRub || fees.length)) {
      result.missingRate = true;
      continue;
    }
    if(b.professional===true)o.surcharge={units:n,marginRub,marginUsd,maxUsd:marginUsd+(o.mode==='sea'?(m.sea.maxAmount-m.sea.amount)*n:0)};
    const freight = (extraUsd) =>
      round(((o.price + marginUsd + extraUsd + (marginRub ? marginRub / usd : 0)) * (100 + percent)) / 100);
    const shipping = freight(0);
    const shippingMax = o.mode === 'sea' ? freight((m.sea.maxAmount - m.sea.amount) * n) : shipping;
    const sum = (base, key) => round(base + (fees.length ? fees.reduce((s, x) => s + x[key], 0) / usd : 0));
    // Allocate rounding to each successive line so totals reconcile to cents.
    let accumulated = 0;
    for (const fee of fees) {
      fee.amount = round(round((accumulated + fee.rub) / usd) - round(accumulated / usd));
      accumulated += fee.rub;
    }
    o.price = sum(shipping, 'rub');
    o.maxPrice = sum(shippingMax, 'maxRub');
    o.breakdown = [
      {
        label: 'Перевозка' + (result.incoterms === 'EXW' ? ' с забором у поставщика' : ''),
        amount: shipping,
        maxAmount: shippingMax,
      },
      ...fees,
    ];
    if (!Number.isFinite(o.maxPrice)) return fail('Проверьте параметры груза');
    options.push(o);
  }
  if (!options.length)
    return fail(
      result.missingRate
        ? 'Для пересчёта нужен курс USD. Повторите позже или оставьте заявку.'
        : blocked || 'Для сдачи контейнера выберите полный контейнер на море или Ж/Д.',
    );
  const lowest = (f) => options.reduce((x, y) => (f(x) <= f(y) ? x : y));
  const best = lowest((o) => o.price * (1 + (o.days[0] + o.days[1]) / 60));
  const cheap = lowest((o) => o.price),
    fast = lowest((o) => o.days[1]);
  for (const o of options)
    o.tags = [o === best && 'best', o === cheap && 'cheap', o === fast && 'fast'].filter(Boolean);
  options.sort((x, y) => Number(y === best) - Number(x === best) || x.price - y.price);
  return { ...result, options, recommended: best.kind };
}
module.exports = { price, rules, scenarios };
