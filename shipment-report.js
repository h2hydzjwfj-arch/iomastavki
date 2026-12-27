'use strict';
const { PDF } = require('./pdf');
const { zip } = require('./zipw');
const schemes = { freight: 'Только логистика', customs: 'Логистика и растаможка', supply: 'Под ключ с УПД' };
const fields = ['agreed', 'received', 'logistics', 'customs', 'services'];
function parse(input) {
  if (!input || (!Object.hasOwn(schemes, input.scheme) && input.scheme !== '')) return null;
  const out = {
    scheme: input.scheme,
    waypoint: String(input.waypoint || '')
      .trim()
      .slice(0, 100),
  };
  for (const key of fields) {
    const raw = String(input[key] ?? '')
      .trim()
      .replace(',', '.');
    if (raw && !/^\d{1,12}(\.\d{1,2})?$/.test(raw)) return null;
    out[key] = raw ? Number(raw) : null;
  }
  return out;
}
function summary(s) {
  const data = s.finance || {},
    out = {
      scheme: data.scheme || '',
      schemeName: schemes[data.scheme] || '',
      waypoint: data.waypoint || '',
    };
  for (const k of fields) out[k] = data[k] ?? null;
  const cents = (k) => Math.round(out[k] * 100);
  const expenses = fields.slice(2);
  out.partial=expenses.some(k=>out[k]==null);
  out.spent = expenses.some((k) => out[k] != null) ? expenses.reduce((a, k) => a + cents(k), 0) / 100 : null;
  out.balance =
    out.agreed != null && out.received != null ? (cents('agreed') - cents('received')) / 100 : null;
  return out;
}
function rows(s) {
  const f = s.finance;
  return [
    ['Груз', s.number],
    ['Наименование', s.cargo],
    ['Схема', f.schemeName],
    ['Маршрут', [s.from, f.waypoint, s.to].filter(Boolean).join(' → ')],
    ['Вес, кг', s.weight],
    ['Объём, м³', s.volume],
    ['Количество мест', s.places],
    ['Контейнер или фура', s.equipment],
    ['Этап', s.stageName],
    ['Местоположение', s.nowCity || s.dislocStation],
    ['Номер перевозчика',s.trackNo],
    ['Прибытие', [[s.etaFrom,s.etaTo].filter(Boolean).join(' – '),s.eta].filter(Boolean).join(' · ')],
    ['Согласовано, ₽', f.agreed],
    ['Получено, ₽', f.received],
    ['Логистика, ₽', f.logistics],
    ['Таможня, ₽', f.customs],
    ['Услуги, ₽', f.services],
    [f.partial?'Учтено на текущий момент, ₽':'Израсходовано, ₽', f.spent],
    [f.balance < 0 ? 'Переплата, ₽' : 'Остаток к оплате, ₽', f.balance == null ? null : Math.abs(f.balance)],
    ['Обновлено, UTC', s.updatedAt],
  ];
}
function pdf(s) {
  const d = new PDF(),
    font = d.font('DejaVuSans', require('fs').readFileSync(__dirname + '/fonts/DejaVuSans.ttf'));
  d.page();
  d.text(42, 55, 'iomastavka.    /    Отчёт по грузу', { size: 19, color: '#1d4ed8' });
  let y = 98;
  for (const [k, v] of rows(s)) {
    const lines = d.wrap(
      typeof v === 'number'
        ? v.toLocaleString('ru-RU', { maximumFractionDigits: 6 })
        : String(v || '—').replace(/(\S{25})/gu, '$1 '),
      font,
      11,
      305,
    );
    if (y + lines.length * 16 > 795) {
      d.page();
      y = 52;
    }
    d.text(42, y, k, { size: 11, color: '#475569' });
    for (const l of lines) {
      d.text(550, y, l, { size: 11, color: '#0f172a', align: 'right' });
      y += 16;
    }
    y += 14;
  }
  return d.build();
}
function xlsx(s) {
  const ns = 'http://schemas.openxmlformats.org/',
    rel = ns + 'officeDocument/2006/relationships',
    sheet = ns + 'spreadsheetml/2006/main';
  const links = (type, target) =>
    '<Relationships xmlns="' +
    ns +
    'package/2006/relationships"><Relationship Id="rId1" Type="' +
    rel +
    '/' +
    type +
    '" Target="' +
    target +
    '"/></Relationships>';
  const cell = (v) =>
    typeof v === 'number'
      ? '<c><v>' + v + '</v></c>'
      : '<c t="inlineStr"><is><t>' +
        String(v ?? '')
          .replace(/[\x00-\x1f]/g, ' ')
          .replaceAll('&', '&amp;')
          .replaceAll('<', '&lt;')
          .replaceAll('>', '&gt;') +
        '</t></is></c>';
  return zip(
    [
      {
        name: '[Content_Types].xml',
        data:
          '<Types xmlns="' +
          ns +
          'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
      },
      { name: '_rels/.rels', data: links('officeDocument', 'xl/workbook.xml') },
      {
        name: 'xl/workbook.xml',
        data:
          '<workbook xmlns="' +
          sheet +
          '" xmlns:r="' +
          rel +
          '"><sheets><sheet name="Груз" sheetId="1" r:id="rId1"/></sheets></workbook>',
      },
      { name: 'xl/_rels/workbook.xml.rels', data: links('worksheet', 'worksheets/sheet1.xml') },
      {
        name: 'xl/worksheets/sheet1.xml',
        data:
          '<worksheet xmlns="' +
          sheet +
          '"><cols><col min="1" max="1" width="30" customWidth="1"/><col min="2" max="2" width="60" customWidth="1"/></cols><sheetData>' +
          rows(s)
            .map((row) => '<row>' + row.map(cell).join('') + '</row>')
            .join('') +
          '</sheetData></worksheet>',
      },
    ],
    { paths: true },
  );
}
module.exports = { parse, summary, pdf, xlsx };
