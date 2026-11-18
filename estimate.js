'use strict';
// Ориентировочный расчёт сразу по нескольким видам транспорта.
// Маленький груз не считается как целый контейнер: для него — сборные варианты (авиа, авто, ЖД, море),
// для крупного — контейнер и целая машина. Тарифы — ориентиры по рынку (администратор меняет их
// в «Работа → Тарифы»); ставки из базы агентов, если есть, имеют приоритет для контейнера.

// Ориентиры откалиброваны по ответам агентов 01.05–16.11.2026 (сводная таблица владельца):
// сборное авто Китай → Москва ≈ 250–295 $/м³ (минимум ~690 $), сборное ЖД ≈ 205–265 $/м³ (минимум ~490–510 $),
// авиа «под ключ» 4,5–8 $/кг (минимум для мелких ~500 $), 40' ЖД EXW 10 300–12 300 $, фура из Китая 14 800–15 800 $.
const DEFAULT_TARIFFS = {
  air:      { perKg: 6.5, factor: 167, minUsd: 500, days: [5, 10] },
  ltl_auto: { perM3: 265, perKg: 1.25, minM3: 2.6, days: [18, 28] },
  lcl_rail: { perM3: 235, perKg: 0.9, minM3: 2.1, days: [20, 35] },
  lcl_sea:  { perM3: 130, perKg: 0.55, minM3: 2, days: [40, 60] },
  fcl_rail: { price: 10300, capM3: 67, capKg: 26000, days: [30, 35] },
  ftl_auto: { price: 14000, capM3: 82, capKg: 20000, days: [18, 25] },
  dangerousPct: 35,
};
const MODE = { air: 'air', ltl_auto: 'auto', lcl_rail: 'rail', lcl_sea: 'sea', fcl_rail: 'rail', fcl_sea: 'sea', ftl_auto: 'auto' };
const KINDS = Object.keys(MODE).filter(k => k !== 'fcl_sea'); // fcl_sea — только по КП агентов, своего тарифа нет

function mergeTariffs(saved) {
  const t = JSON.parse(JSON.stringify(DEFAULT_TARIFFS));
  if (saved && typeof saved === 'object') {
    for (const k of KINDS) if (saved[k] && typeof saved[k] === 'object') for (const f of Object.keys(t[k])) {
      if (f === 'days') { const d = saved[k].days; if (Array.isArray(d) && d.length === 2 && d.every(x => Number.isFinite(+x) && +x > 0)) t[k].days = [+d[0], +d[1]]; }
      else if (Number.isFinite(+saved[k][f]) && +saved[k][f] >= 0) t[k][f] = +saved[k][f];
    }
    if (Number.isFinite(+saved.dangerousPct) && +saved.dangerousPct >= 0 && +saved.dangerousPct <= 300) t.dangerousPct = +saved.dangerousPct;
  }
  return t;
}
const r10 = n => Math.max(10, Math.round(n / 10) * 10);
const SEA_ONLY = /магадан|петропавловск|камчат|анадыр|певек|билибино|чукот|охотск|северо-курильск|эгвекинот|провидени/;
// КП на условиях FOB: агент сам пишет, сколько добавить для EXW/FCA («EXW/FCA = FOB + 600 $»)
// доставка по Китаю до пункта из КП, если ставки из города клиента нет: 500–700 $ (берём 600 $); у FOB-ставок её покрывает «FOB + N $»
function inlandCn(b) { return b && b.viaHub && !fobToExw(b) ? 600 : 0; }
function viaNote(b) { return b && b.viaHub ? ` · из ${b.viaHub} (≈${b.viaKm} км), доставка по Китаю ${fobToExw(b) ? 'входит в FOB + ' + fobToExw(b) + ' $' : '≈ 500–700 $'}` : ''; }
function fobToExw(b) { if (!b || String(b.incoterms || '').toUpperCase() !== 'FOB') return 0; const m = String(b.notes || '').match(/FOB\s*\+\s*(\d+)\s*\$/i); return m ? Number(m[1]) : 0; }

/**
 * @param {object} q { from, to, weight (кг), volume (м³), places, dangerous }
 * @param {object} t тарифы (mergeTariffs)
 * @param {function} baseRate (from,to,mode) → запись из базы агентов или null
 */
function estimate(q, t, baseRate) {
  const W = Math.max(0, Number(q.weight) || 0);
  let V = Math.max(0, Number(q.volume) || 0);
  const assumedVolume = !V && W > 0;
  if (assumedVolume) V = Math.max(0.05, Math.round(W / 250 * 100) / 100); // нет габаритов: ~250 кг в 1 м³
  if (!W && !V) return { ok: false, error: 'Укажите вес груза' };
  const dg = !!q.dangerous, dgK = dg ? 1 + t.dangerousPct / 100 : 1;
  const out = [];
  const add = (kind, price, extra) => out.push({ kind, mode: MODE[kind], price: r10(price * dgK), currency: 'USD', days: t[kind].days.slice(), source: 'tariff', ...extra });

  if (W <= 3000 && V <= 15) {
    const cw = Math.max(W, V * t.air.factor);
    add('air', Math.max(t.air.minUsd, cw * t.air.perKg), { chargeable: Math.round(cw), note: dg ? 'Опасный груз авиа — только с DGR-упаковкой и декларацией' : '' });
  }
  for (const k of ['ltl_auto', 'lcl_rail', 'lcl_sea']) {
    const tk = t[k];
    if (V > 45 || W > 18000) continue;
    if (k === 'lcl_sea' && V < 3 && W < 1500) continue; // слишком мало для моря: минимум и срок съедают выгоду
    const cv = Math.max(V, tk.minM3);
    add(k, Math.max(cv * tk.perM3, W * tk.perKg), { chargedM3: Math.round(cv * 100) / 100, note: dg ? 'Опасный груз в сборном — берут не все перевозчики, подтвердим' : '' });
  }
  if (V >= 15 || W >= 7000) {
    const n = Math.max(1, Math.ceil(Math.max(V / t.fcl_rail.capM3, W / t.fcl_rail.capKg)));
    let price = t.fcl_rail.price, source = 'tariff', days = t.fcl_rail.days.slice();
    const b = baseRate && baseRate(q.from, q.to, 'rail', '40'); // только 40-футовые: тариф и вместимость считаются под 40'
    if (b && Number.isFinite(Number(b.rate)) && String(b.currency || 'USD').toUpperCase() === 'USD') {
      const chinese = /中国|china|chinese|\.cn$/i.test(`${b.company || ''} ${b.source || ''} ${b.notes || ''}`);
      price = Number(b.rate) * (chinese ? 1.05 : 1); source = 'base';
      const m = String(b.transitDays || '').match(/(\d+)\D+(\d+)/); if (m) days = [+m[1], +m[2]];
      price += fobToExw(b) + inlandCn(b);
    }
    out.push({ kind: 'fcl_rail', mode: 'rail', price: r10(price * n * dgK), currency: 'USD', days, source, units: n, note: (n > 1 ? `${n} контейнера 40'` : 'Контейнер 40\' целиком') + (source === 'base' ? ' · по КП агента' + (b.viaHub ? viaNote(b) : (fobToExw(b) ? ', с забором (FOB + ' + fobToExw(b) + ' $)' : '')) : '') });
    // море до Дальнего Востока + ЖД — только по КП агента (ставка $ + ЖД в ₽ по курсу ЦБ)
    const s = baseRate && q.usdRub > 0 && baseRate(q.from, q.to, 'multimodal', '40');
    if (s && Number(s.rate) > 0 && String(s.currency || 'USD').toUpperCase() === 'USD') {
      const total = Number(s.rate) + fobToExw(s) + inlandCn(s) + (Number(s.plusRub) || 0) / q.usdRub;
      out.push({ kind: 'fcl_sea', mode: 'sea', price: r10(total * n * dgK), currency: 'USD', days: [30, 45], source: 'base', units: n,
        note: `${s.seaLabel || 'Море до ДВ'} ${Math.round(Number(s.rate))} $` + (s.plusRub ? ` + ${s.plusRubLabel || 'ЖД'} ${Math.round(s.plusRub).toLocaleString('ru-RU')} ₽` : '') + (fobToExw(s) && !s.viaHub ? ` + забор ${fobToExw(s)} $` : '') + ' · по КП агента' + viaNote(s) });
    }
  }
  if (V >= 25 || W >= 8000) {
    const n = Math.max(1, Math.ceil(Math.max(V / t.ftl_auto.capM3, W / t.ftl_auto.capKg)));
    // фура целиком: ставка агентов из базы (CRM, КП), если есть; иначе — ориентир из тарифов
    const fb = baseRate && baseRate(q.from, q.to, 'auto', 'FTL');
    const fbOk = fb && Number(fb.rate) > 0 && String(fb.currency || 'USD').toUpperCase() === 'USD';
    if (fbOk) out.push({ kind: 'ftl_auto', mode: 'auto', price: r10((Number(fb.rate) + fobToExw(fb) + inlandCn(fb)) * n * dgK), currency: 'USD', days: t.ftl_auto.days.slice(), source: 'base', units: n, note: (n > 1 ? `${n} машины` : 'Машина целиком') + ' · по КП агента' + viaNote(fb) });
    else add('ftl_auto', t.ftl_auto.price * n, { units: n, note: n > 1 ? `${n} машины` : 'Машина целиком' });
  }
  // Магадан, Камчатка, Чукотка: дорог и ЖД с материка нет — только море из Владивостока (или авиа), дальше авто по городу
  if (SEA_ONLY.test(String(q.to || '').toLowerCase())) {
    for (let i = out.length - 1; i >= 0; i--) if (out[i].mode === 'auto' || out[i].mode === 'rail') out.splice(i, 1);
    out.forEach(o => { if (o.mode === 'sea' && !/Владивосток|Магадан/.test(o.note || '')) o.note = (o.note ? o.note + ' · ' : '') + 'морем через Владивосток, далее авто до адреса'; });
  }
  if (!out.length) return { ok: false, error: 'Для такого груза нужен индивидуальный расчёт — оставьте заявку' };
  // метки: дешевле, быстрее, оптимально (цена с поправкой на срок)
  const cheapest = out.reduce((a, b) => (b.price < a.price ? b : a));
  const fastest = out.reduce((a, b) => (b.days[1] < a.days[1] || (b.days[1] === a.days[1] && b.price < a.price) ? b : a));
  const score = o => o.price * (1 + (o.days[0] + o.days[1]) / 2 / 30);
  const best = out.reduce((a, b) => (score(b) < score(a) ? b : a));
  out.forEach(o => { o.tags = []; if (o === best) o.tags.push('best'); if (o === cheapest) o.tags.push('cheap'); if (o === fastest) o.tags.push('fast'); });
  out.sort((a, b) => (b === best) - (a === best) || a.price - b.price);
  return { ok: true, weight: W, volume: V, assumedVolume, dangerous: dg, recommended: best.kind, options: out };
}

module.exports = { estimate, mergeTariffs, DEFAULT_TARIFFS, KINDS, MODE };
