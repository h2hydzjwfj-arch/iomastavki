'use strict';
// КП клиенту одним PDF: от кого, дата, маршрут, итог и из чего он сложился. Без маржи, налогов и внутренних строк.
const fs = require('fs');
const path = require('path');
const { PDF } = require('./pdf');

let FONTS = null;
const fonts = () => FONTS || (FONTS = { r: fs.readFileSync(path.join(__dirname, 'fonts', 'DejaVuSans.ttf')), b: fs.readFileSync(path.join(__dirname, 'fonts', 'DejaVuSans-Bold.ttf')) });
const ACC = '#C96442', INK = '#1a1a1a', MUT = '#6b6b6b', LINE = '#e3e3e3', SOFT = '#f4f4f4';
const s = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n || 300);
const money = v => { const n = Math.round((Number(v) || 0) * 100) / 100; return n.toLocaleString('ru-RU', Number.isInteger(n) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/[\u00a0\u202f]/g, ' '); };

// данные КП от браузера → только нужные поля
function clean(d) {
  d = d || {};
  const rows = (Array.isArray(d.rows) ? d.rows : []).slice(0, 30).map(r => ({ label: s(r.label, 120), amount: Number(r.amount) || 0 })).filter(r => r.label && r.amount);
  if (rows.some(r => /марж|налог|наценк/i.test(r.label))) throw new Error('В КП попали внутренние строки — отправка остановлена');
  return {
    number: s(d.number, 40), date: s(d.date, 20), title: s(d.title, 60) || 'Стоимость доставки', client: s(d.client, 120),
    from: s(d.from, 80), to: s(d.to, 80), terms: s(d.terms, 20), transport: s(d.transport, 40), cargo: s(d.cargo, 200),
    weight: Number(d.weight) || 0, volume: Number(d.volume) || 0, places: s(d.places, 120), supplier: s(d.supplier, 120), pay: s(d.pay, 200),
    transit: s(d.transit, 60), valid: s(d.valid, 40), total: Number(d.total) || 0, sign: s(d.sign, 4) || '', word: s(d.word, 20),
    rub: d.rub == null || d.rub === '' ? null : Number(d.rub) || null, rateDate: s(d.rateDate, 20), bank: !!d.bank, rows,
    inc: (Array.isArray(d.inc) ? d.inc : []).slice(0, 20).map(t => s(t, 160)).filter(Boolean),
    customsAside: d.customsAside && typeof d.customsAside === 'object' ? { dutyRub: Number(d.customsAside.dutyRub) || 0, vatRub: Number(d.customsAside.vatRub) || 0, feeRub: Number(d.customsAside.feeRub) || 0 } : null,
    extra: s(d.extra, 600), greeting: s(d.greeting, 120), km: s(d.km, 30),
    notes: (Array.isArray(d.notes) ? d.notes : []).slice(0, 8).map(t => s(t, 400)).filter(Boolean), manager: s(d.manager, 60) || 'Роман', phone: s(d.phone, 40) || '+7 953 550-56-54',
  };
}

function fileName(D) {
  const route = [D.from, D.to].filter(Boolean).join(' — ');
  return ('КП от IOMASTAVKA' + (route ? ' ' + route : '') + ' от ' + (D.date || new Date().toLocaleDateString('ru-RU')) + ' года').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() + '.pdf';
}

function build(raw) {
  const D = clean(raw), F = fonts(), p = new PDF(), R = p.font('DejaVuSans', F.r), B = p.font('DejaVuSans-Bold', F.b);
  const L = 48, RT = p.W - 48, W = RT - L; let y = 0;
  const newPage = () => { p.page(); p.rect(0, 0, p.W, 6, { fill: ACC }); y = 54; };
  const need = h => { if (y + h > p.H - 70) newPage(); };
  newPage();
  // шапка
  p.text(L, y, 'IOMASTAVKA', { font: B, size: 20, color: ACC });
  p.text(L, y + 16, 'Китай → Россия · логистика и ВЭД', { font: R, size: 9, color: MUT });
  p.text(RT, y - 2, 'Коммерческое предложение', { font: B, size: 12, align: 'right', color: INK });
  p.text(RT, y + 14, [D.number ? '№ ' + D.number : '', 'от ' + (D.date || '')].filter(Boolean).join(' · '), { font: R, size: 9.5, align: 'right', color: MUT });
  y += 34; p.line(L, y, RT, y, { color: LINE }); y += 26;
  if (D.greeting) { p.text(L, y, D.greeting, { font: B, size: 11.5, color: INK }); y += 18; y += p.para(L, y, 'По вашему запросу могу предложить следующую ставку.', { font: R, size: 10, color: INK, width: W }) + 12; }
  else if (D.client) { p.text(L, y, 'Для: ' + D.client, { font: R, size: 10, color: MUT }); y += 20; }
  // итог
  p.text(L, y, D.title, { font: R, size: 10, color: MUT }); y += 30;
  const tw = p.text(L, y, money(D.total), { font: B, size: 30, color: INK });
  p.text(L + tw + 8, y, D.sign || D.word, { font: B, size: 16, color: INK }); y += 18;
  if (D.rub) { y += p.para(L, y, '≈ ' + money(D.rub) + ' ₽ по курсу ЦБ' + (D.rateDate ? ' на ' + D.rateDate : '') + ' — ориентировочно' + (D.bank ? '; оплата по курсу банка' : ''), { font: R, size: 9.5, color: MUT, width: W }); }
  y += 16;
  // маршрут
  if (D.from || D.to) {
    p.rect(L, y, W, 58, { fill: SOFT }); const mid = L + W / 2;
    p.text(L + 16, y + 20, 'Откуда', { font: R, size: 8.5, color: MUT }); p.text(L + 16, y + 38, D.from || '—', { font: B, size: 13, color: INK });
    if (D.terms) p.text(L + 16, y + 51, D.terms, { font: R, size: 8, color: MUT });
    p.text(mid, y + 36, '→', { font: B, size: 18, color: ACC, align: 'center' });
    p.text(RT - 16, y + 20, 'Куда', { font: R, size: 8.5, color: MUT, align: 'right' }); p.text(RT - 16, y + 38, D.to || '—', { font: B, size: 13, color: INK, align: 'right' });
    y += 76;
  }
  // параметры
  const cells = [['Груз', D.cargo], ['Вес брутто', D.weight ? money(D.weight) + ' кг' : ''], ['Объём', D.volume ? String(Math.round(D.volume * 100) / 100).replace('.', ',') + ' м³' : ''], ['Места и габариты', D.places],
    ['Транспорт', D.transport], ['Расстояние по маршруту', D.km], ['Транзитное время', D.transit], ['Ставка валидна до', D.valid], ['Поставщик', D.supplier], ['Оплата поставщику', D.pay]].filter(c => c[1]);
  const cw = (W - 16) / 2;
  for (let i = 0; i < cells.length; i += 2) {
    const pair = cells.slice(i, i + 2), hs = pair.map(c => p.wrap(c[1], B, 10.5, cw).length * 14 + 18), h = Math.max(...hs);
    need(h + 6);
    pair.forEach((c, j) => { const x = L + j * (cw + 16); p.text(x, y + 10, c[0], { font: R, size: 8.5, color: MUT }); p.para(x, y + 26, c[1], { font: B, size: 10.5, color: INK, width: cw, lh: 14 }); });
    y += h + 8; p.line(L, y - 4, RT, y - 4, { color: LINE });
  }
  y += 12;
  // из чего складывается
  if (D.rows.length) {
    need(40 + D.rows.length * 22); p.text(L, y, 'Из чего складывается стоимость', { font: B, size: 12, color: INK }); y += 18;
    D.rows.forEach(r => { const lines = p.wrap(r.label, R, 10, W - 140); need(lines.length * 14 + 10); lines.forEach((l, i) => p.text(L, y + 12 + i * 14, l, { font: R, size: 10, color: INK })); p.text(RT, y + 12, money(r.amount) + ' ' + D.sign, { font: R, size: 10, align: 'right', color: INK }); y += lines.length * 14 + 10; p.line(L, y, RT, y, { color: LINE }); });
    p.rect(L, y + 4, W, 26, { fill: SOFT }); p.text(L + 10, y + 21, 'Итого', { font: B, size: 11, color: INK }); p.text(RT - 10, y + 21, money(D.total) + ' ' + D.sign, { font: B, size: 11, align: 'right', color: INK }); y += 44;
  } else if (D.inc.length) {
    need(30 + D.inc.length * 15); p.text(L, y, 'В стоимость включено', { font: B, size: 12, color: INK }); y += 18;
    D.inc.forEach(t => { y += p.para(L + 12, y + 10, '— ' + t.charAt(0).toUpperCase() + t.slice(1), { font: R, size: 10, color: INK, width: W - 12 }); }); y += 14;
  }
  if (D.customsAside) { const c = D.customsAside, t = 'Таможенные платежи оплачиваются отдельно (справочно): пошлина ' + money(c.dutyRub) + ' ₽, НДС ' + money(c.vatRub) + ' ₽' + (c.feeRub ? ', сбор ' + money(c.feeRub) + ' ₽' : '') + '.'; need(40); y += p.para(L, y + 10, t, { font: R, size: 9.5, color: MUT, width: W }) + 8; }
  if (D.extra) { need(60); y += p.para(L, y + 10, D.extra, { font: R, size: 8.5, color: MUT, width: W, lh: 12 }) + 10; }
  if (D.notes.length) {
    need(30 + D.notes.length * 26); y += 6; p.text(L, y, 'Необходимые уточнения по ставкам', { font: B, size: 10.5, color: INK }); y += 8;
    D.notes.forEach(t => { need(28); y += p.para(L, y + 10, '* ' + t, { font: R, size: 9, color: INK, width: W, lh: 12.5 }) + 2; }); y += 6;
  }
  // подпись и подвал
  need(70); y += 16;
  p.text(L, y, 'Логист', { font: R, size: 9, color: MUT }); p.line(L + 44, y + 2, L + 180, y + 2, { color: '#bbbbbb' }); p.text(L + 188, y, D.manager, { font: B, size: 10, color: INK });
  const fy = p.H - 40; p.line(L, fy - 14, RT, fy - 14, { color: LINE });
  p.text(L, fy, 'IOMASTAVKA · Китай → Россия: выкуп, доставка, растаможка', { font: R, size: 8.5, color: MUT });
  p.text(RT, fy, D.phone, { font: R, size: 8.5, color: MUT, align: 'right' });
  return { buffer: p.build({ title: fileName(D).replace(/\.pdf$/, ''), author: 'IOMASTAVKA' }), name: fileName(D), data: D };
}

module.exports = { build, clean, fileName };
