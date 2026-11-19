'use strict';
// КП клиенту одним PDF: от кого, дата, маршрут, итог и из чего он сложился. Без маржи, налогов и внутренних строк.
const fs = require('fs');
const path = require('path');
const { PDF } = require('./pdf');

let FONTS = null;
const fonts = () => FONTS || (FONTS = { r: fs.readFileSync(path.join(__dirname, 'fonts', 'DejaVuSans.ttf')), b: fs.readFileSync(path.join(__dirname, 'fonts', 'DejaVuSans-Bold.ttf')) });
const ACC = '#2563EB', INK = '#1E293B', MUT = '#64748B', LINE = '#E2E8F0', SOFT = '#F5F8FC';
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

// эмблема IOMASTAVKA из прямоугольников (PDF без картинок): синий квадрат-контейнер с рёбрами
function emblem(p, x, y, sz) {
  p.rect(x, y, sz, sz, { fill: ACC });
  const g = sz * 0.16, w = (sz - g * 2) / 3 * 0.42;
  for (let i = 0; i < 3; i++) p.rect(x + g + i * (sz - g * 2) / 3 + ((sz - g * 2) / 3 - w) / 2, y + g, w, sz - g * 2, { fill: '#FFFFFF' });
}
const salutation = g => { g = String(g || '').replace(/,\s*здравствуйте!?$/i, '').trim(); return !g || /^здравствуйте/i.test(g) ? 'Добрый день!' : g.replace(/!?$/, '!'); };

function build(raw) {
  const D = clean(raw), F = fonts(), p = new PDF(), R = p.font('DejaVuSans', F.r), B = p.font('DejaVuSans-Bold', F.b);
  const L = 56, RT = p.W - 56, W = RT - L; let y = 0, pageNo = 0;
  const footer = () => { const fy = p.H - 34; p.line(L, fy - 12, RT, fy - 12, { color: LINE }); p.text(L, fy, 'IOMASTAVKA · Китай → Россия: выкуп, доставка, растаможка', { font: R, size: 8, color: MUT }); p.text(RT, fy, 'стр. ' + pageNo, { font: R, size: 8, color: MUT, align: 'right' }); };
  const newPage = () => { if (pageNo) footer(); p.page(); pageNo++; p.rect(0, 0, p.W, 4, { fill: ACC }); y = pageNo > 1 ? 56 : 44; };
  const need = h => { if (y + h > p.H - 58) newPage(); };
  const section = (n, t) => { need(40); y += 8; p.rect(L, y - 10, 3, 14, { fill: ACC }); p.text(L + 10, y + 1, n + '. ' + t, { font: B, size: 11.5, color: INK }); y += 16; };
  newPage();

  // бланк: эмблема, название, контакты
  emblem(p, L, y, 30);
  p.text(L + 40, y + 13, 'IOMASTAVKA', { font: B, size: 17, color: INK });
  p.text(L + 40, y + 27, 'Логистика и ВЭД · Китай и Азия → Россия', { font: R, size: 8.5, color: MUT });
  p.text(RT, y + 11, D.manager + ', логист', { font: B, size: 9.5, color: INK, align: 'right' });
  p.text(RT, y + 25, D.phone, { font: R, size: 9, color: MUT, align: 'right' });
  y += 40; p.line(L, y, RT, y, { color: ACC, lw: 1.1 }); y += 22;

  // исходящий номер и адресат
  p.text(L, y, 'Исх. № ' + (D.number || '—'), { font: R, size: 9.5, color: INK });
  p.text(L, y + 14, 'от ' + (D.date || new Date().toLocaleDateString('ru-RU')) + ' г.', { font: R, size: 9.5, color: MUT });
  if (D.client) { p.text(RT, y, 'Кому:', { font: R, size: 9, color: MUT, align: 'right' }); p.text(RT, y + 14, D.client, { font: B, size: 10, color: INK, align: 'right' }); }
  y += 34;

  // заголовок письма
  p.text(p.W / 2, y, 'КОММЕРЧЕСКОЕ ПРЕДЛОЖЕНИЕ', { font: B, size: 15, color: INK, align: 'center' }); y += 18;
  const sub = 'на организацию доставки груза' + (D.from || D.to ? ' по маршруту ' + [D.from, D.to].filter(Boolean).join(' — ') : '');
  p.wrap(sub, R, 10, W - 40).forEach(l => { p.text(p.W / 2, y, l, { font: R, size: 10, color: MUT, align: 'center' }); y += 14; });
  y += 12;

  // обращение и вступление
  p.text(p.W / 2, y, salutation(D.greeting), { font: B, size: 12, color: INK, align: 'center' }); y += 22;
  y += p.para(L, y, 'Благодарим Вас за обращение в IOMASTAVKA. По Вашему запросу направляем коммерческое предложение: ниже — параметры перевозки, стоимость и условия.', { font: R, size: 10.5, color: INK, width: W, lh: 15.5 });
  y += 2;

  // 1. маршрут и груз
  section(1, 'Маршрут и груз');
  const cells = [['Откуда', [D.from].filter(Boolean).join('')], ['Куда', D.to], ['Груз', D.cargo], ['Вес брутто', D.weight ? money(D.weight) + ' кг' : ''],
    ['Объём', D.volume ? String(Math.round(D.volume * 100) / 100).replace('.', ',') + ' м³' : ''], ['Места', D.places], ['Транспорт', D.transport],
    ['Расстояние', D.km], ['Транзит', D.transit], ['Поставщик', D.supplier]].filter(c => c[1]);
  // две колонки «название — значение», чтобы письмо помещалось на один лист
  const cw = (W - 12) / 2, kw = 74;
  for (let i = 0; i < cells.length; i += 2) {
    const pair = cells.slice(i, i + 2), h = Math.max(...pair.map(c => p.wrap(c[1], B, 9.5, cw - kw - 10).length)) * 13 + 11; need(h);
    if ((i / 2) % 2 === 0) p.rect(L, y, W, h, { fill: SOFT });
    pair.forEach((c, j) => { const x = L + j * (cw + 12); p.text(x + 8, y + 15, c[0], { font: R, size: 8.5, color: MUT }); p.wrap(c[1], B, 9.5, cw - kw - 10).forEach((l, k) => p.text(x + kw, y + 15 + k * 13, l, { font: B, size: 9.5, color: INK })); });
    y += h;
  }
  y += 4;

  // 2. стоимость
  section(2, 'Стоимость');
  if (D.title) { y += p.para(L, y, D.title, { font: R, size: 9.5, color: MUT, width: W }) + 2; }
  if (D.rows.length) {
    need(24); p.rect(L, y, W, 22, { fill: SOFT }); p.text(L + 10, y + 15, 'Статья', { font: B, size: 9, color: MUT }); p.text(RT - 10, y + 15, 'Сумма, ' + (D.word || ''), { font: B, size: 9, color: MUT, align: 'right' }); y += 22;
    D.rows.forEach(r => { const lines = p.wrap(r.label, R, 10, W - 160), h = lines.length * 14 + 8; need(h); lines.forEach((l, i) => p.text(L + 10, y + 15 + i * 14, l, { font: R, size: 10, color: INK })); p.text(RT - 10, y + 15, money(r.amount) + ' ' + D.sign, { font: R, size: 10, color: INK, align: 'right' }); y += h; p.line(L, y, RT, y, { color: LINE }); });
  } else if (D.inc.length) {
    need(20); p.text(L, y + 12, 'В стоимость включено:', { font: B, size: 10, color: INK }); y += 18;
    D.inc.forEach(t => { need(16); y += p.para(L + 12, y + 10, '— ' + t.charAt(0).toUpperCase() + t.slice(1), { font: R, size: 10, color: INK, width: W - 12, lh: 14 }); });
    y += 6;
  }
  need(56); y += 8;
  p.rect(L, y, W, 40, { fill: '#EFF4FF' }); p.rect(L, y, 3, 40, { fill: ACC });
  p.text(L + 14, y + 25, 'Итого к оплате', { font: B, size: 11.5, color: INK });
  p.text(RT - 14, y + 26, money(D.total) + ' ' + (D.sign || D.word), { font: B, size: 16, color: INK, align: 'right' });
  y += 40;
  if (D.rub) { y += 6; y += p.para(L, y + 8, '≈ ' + money(D.rub) + ' ₽ по курсу ЦБ РФ' + (D.rateDate ? ' на ' + D.rateDate : '') + ' — ориентировочно' + (D.bank ? '; оплата по курсу банка' : '') + '.', { font: R, size: 9, color: MUT, width: W }); }
  y += 6;

  // 3. условия
  const cond = [D.pay && 'Оплата: ' + D.pay.charAt(0).toLowerCase() + D.pay.slice(1) + '.', D.valid && 'Предложение действительно до ' + D.valid.replace(/\s*г\.?$/, '') + ' г. По истечении срока ставка подлежит обновлению.'].filter(Boolean);
  if (D.customsAside) { const c = D.customsAside; cond.push('Таможенные платежи оплачиваются отдельно (справочно): пошлина ' + money(c.dutyRub) + ' ₽, НДС ' + money(c.vatRub) + ' ₽, сбор ' + money(c.feeRub) + ' ₽.'); }
  if (D.extra) cond.push(D.extra.replace(/\s*Ставка валидна до\s*[\d.]*\d\s*(г\.)?\.?/i, '').trim());
  const condF = cond.filter(Boolean);
  if (condF.length) { section(3, 'Условия'); condF.forEach(t => { need(18); y += p.para(L + 12, y + 8, '— ' + t, { font: R, size: 9.5, color: INK, width: W - 12, lh: 13.5 }) + 1; }); y += 2; }
  if (D.notes.length) { if (!condF.length) section(3, 'Условия'); D.notes.forEach(t => { need(16); y += p.para(L + 12, y + 8, '— ' + t, { font: R, size: 9, color: MUT, width: W - 12, lh: 12.5 }) + 1; }); y += 2; }
  // заключение и подпись
  need(76); y += 8;
  y += p.para(L, y, 'Будем рады сотрудничеству. Если нужно уточнить детали или рассмотреть другой вариант доставки — свяжитесь со мной любым удобным способом.', { font: R, size: 10, color: INK, width: W, lh: 14.5 });
  y += 14;
  p.text(L, y, 'С уважением,', { font: R, size: 10, color: INK });
  p.text(L, y + 16, D.manager, { font: B, size: 11, color: INK });
  p.text(L + p.width(D.manager, B, 11) + 8, y + 16, '· логист IOMASTAVKA · ' + D.phone, { font: R, size: 9.5, color: MUT });
  y += 22;
  footer();
  return { buffer: p.build({ title: fileName(D).replace(/\.pdf$/, ''), author: 'IOMASTAVKA' }), name: fileName(D), data: D };
}

module.exports = { build, clean, fileName };
