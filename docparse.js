'use strict';
// Разбор инвойса и упаковочного листа: достаём поставщика, товары, цены, вес, габариты и места.
// Excel и Word читаются здесь же (без сторонних библиотек), PDF и фото отдаются ИИ как есть.
const zlib = require('zlib');

// ---------- минимальное чтение ZIP (xlsx/docx — это zip с XML внутри)
function unzip(buf, wanted) {
  const out = {};
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a zip');
  const count = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count && p + 46 <= buf.length; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nlen).toString('utf8');
    p += 46 + nlen + xlen + clen;
    if (!wanted(name)) continue;
    const lnlen = buf.readUInt16LE(off + 26), lxlen = buf.readUInt16LE(off + 28), start = off + 30 + lnlen + lxlen;
    const data = buf.slice(start, start + csize);
    try { out[name] = (method === 8 ? zlib.inflateRawSync(data) : data).toString('utf8'); } catch {}
    if (Object.keys(out).length > 40) break;
  }
  return out;
}
const unxml = s => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d)).replace(/&amp;/g, '&');

function xlsxText(buf) {
  const f = unzip(buf, n => n === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const shared = []; const ss = f['xl/sharedStrings.xml'] || '';
  for (const si of ss.match(/<si>[\s\S]*?<\/si>/g) || []) shared.push(unxml((si.match(/<t[^>]*>[\s\S]*?<\/t>/g) || []).map(t => t.replace(/<[^>]+>/g, '')).join('')));
  const sheets = Object.keys(f).filter(n => n.startsWith('xl/worksheets/')).sort();
  const lines = [];
  for (const sn of sheets) {
    lines.push(`--- лист ${sn.match(/sheet(\d+)/)[1]} ---`);
    for (const row of (f[sn].match(/<row\b[\s\S]*?<\/row>/g) || []).slice(0, 400)) {
      const cells = [];
      for (const c of row.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) || []) {
        const t = (c.match(/\bt="(\w+)"/) || [])[1]; const v = (c.match(/<v>([\s\S]*?)<\/v>/) || [])[1]; const is = (c.match(/<is>[\s\S]*?<\/is>/) || [])[0];
        let val = '';
        if (t === 's' && v != null) val = shared[+v] || ''; else if (t === 'inlineStr' && is) val = unxml(is.replace(/<[^>]+>/g, '')); else if (v != null) val = unxml(v);
        if (String(val).trim()) cells.push(String(val).trim());
      }
      if (cells.length) lines.push(cells.join(' | '));
    }
  }
  return lines.join('\n').slice(0, 60000);
}
// Таблица с сохранением колонок (для импорта из Excel): первый лист, массив строк.
function xlsxRows(buf) {
  const f = unzip(buf, n => n === 'xl/sharedStrings.xml' || n === 'xl/worksheets/sheet1.xml');
  const shared = []; for (const si of (f['xl/sharedStrings.xml'] || '').match(/<si>[\s\S]*?<\/si>/g) || []) shared.push(unxml((si.match(/<t[^>]*>[\s\S]*?<\/t>/g) || []).map(t => t.replace(/<[^>]+>/g, '')).join('')));
  const col = ref => { let n = 0; for (const ch of String(ref).replace(/\d+/g, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
  const rows = [];
  for (const row of (f['xl/worksheets/sheet1.xml'] || '').match(/<row\b[\s\S]*?<\/row>/g) || []) {
    const r = [];
    for (const c of row.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) || []) {
      const ref = (c.match(/\br="([A-Z]+\d+)"/) || [])[1]; const t = (c.match(/\bt="(\w+)"/) || [])[1]; const v = (c.match(/<v>([\s\S]*?)<\/v>/) || [])[1]; const is = (c.match(/<is>[\s\S]*?<\/is>/) || [])[0];
      const val = t === 's' && v != null ? shared[+v] || '' : t === 'inlineStr' && is ? unxml(is.replace(/<[^>]+>/g, '')) : v != null ? unxml(v) : '';
      r[ref ? col(ref) : r.length] = val;
    }
    rows.push(Array.from(r, x => (x == null ? '' : x)));
    if (rows.length > 20000) break;
  }
  return rows;
}
function docxText(buf) {
  const f = unzip(buf, n => n === 'word/document.xml');
  const x = f['word/document.xml'] || '';
  return unxml(x.replace(/<\/w:p>/g, '\n').replace(/<w:tab\/>/g, '\t').replace(/<[^>]+>/g, '')).replace(/\n{3,}/g, '\n\n').slice(0, 60000);
}
function kindOf(name, mime) {
  const ext = String(name).toLowerCase().split('.').pop();
  if (ext === 'xlsx') return 'xlsx'; if (ext === 'docx') return 'docx'; if (ext === 'pdf' || mime === 'application/pdf') return 'pdf';
  if (['jpg', 'jpeg', 'png', 'webp'].includes(ext) || /^image\/(jpeg|png|webp)$/.test(mime || '')) return 'image';
  if (['csv', 'txt'].includes(ext)) return 'text';
  return 'other';
}
function plainText(file) {
  const k = kindOf(file.name, file.mime);
  try {
    if (k === 'xlsx') return xlsxText(file.buf);
    if (k === 'docx') return docxText(file.buf);
    if (k === 'text') return file.buf.toString('utf8').slice(0, 60000);
    if (k === 'pdf') return require('./pdftext').pdfText(file.buf, { max: 60000 });
  } catch (e) { return ''; }
  return '';
}

const PROMPT = `Ты — помощник логиста. Перед тобой инвойс, упаковочный лист и/или другие документы поставщика из Китая/Азии.
Извлеки данные и верни ТОЛЬКО JSON без markdown со структурой:
{"supplier":{"name":"","address":"","phone":"","email":"","contact":""},
 "buyer":{"name":"","address":""},
 "incoterms":"EXW|FOB|FCA|CIF|CFR|DAP|DDP|UNKNOWN", "loading":"город/порт отгрузки как в документе",
 "loadingCityRu":"город отгрузки в Китае по-русски", "destinationCityRu":"город назначения в России по-русски или пусто",
 "currency":"",
 "items":[{"name":"","model":"","qty":0,"unit":"шт","unitPrice":0,"total":0,"netKg":0,"grossKg":0,"cartons":0,"dims":"Д×Ш×В см одного места","hsHint":""}],
 "totals":{"places":0,"netKg":0,"grossKg":0,"volumeM3":0,"amount":0},
 "packaging":"", "notes":""}
Правила: не придумывай — если данных нет, оставь пустую строку или 0. Числа — числами. Вес в кг, объём в м³, габариты одного места в см (переведи из мм/м).
incoterms — только из списка; если не указаны — UNKNOWN. cartons — число мест (коробок) этой позиции. hsHint — только если код явно указан в документах.`;

function parseJson(text) {
  const t = String(text || '').replace(/```json|```/gi, '').trim();
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('no json');
  return JSON.parse(t.slice(a, b + 1));
}
const n = v => (Number.isFinite(+v) && +v ? +v : 0);

// ---------- проверки кодом после ответа ИИ: объём из габаритов и признаки опасного груза
const INCO = ['EXW', 'FOB', 'FCA', 'CIF', 'CFR', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP', 'FAS'];
const DANGER = /batter|lithium|li-ion|liquid|powder|magnet|chemical|aerosol|flammab|аккумулятор|батаре|литие|жидкост|хими|порош|магнит|аэрозол|горюч|лак|краск/i;
function dimsM3(d) {
  const m = String(d || '').replace(/,/g, '.').match(/(\d+(?:\.\d+)?)\s*[x×х*]\s*(\d+(?:\.\d+)?)\s*[x×х*]\s*(\d+(?:\.\d+)?)\s*(mm|мм|cm|см|m\b|м\b)?/i);
  if (!m) return 0;
  const u = (m[4] || 'cm').toLowerCase(), k = /mm|мм/.test(u) ? 1e-3 : /^(m|м)$/.test(u) ? 1 : 1e-2;
  return +m[1] * k * +m[2] * k * +m[3] * k;
}
function enrich(d) {
  if (!d || typeof d !== 'object') return d;
  const items = Array.isArray(d.items) ? d.items : [], t = d.totals = d.totals || {};
  const inco = String(d.incoterms || '').toUpperCase().match(/[A-Z]{3}/);
  d.incoterms = inco && INCO.includes(inco[0]) ? inco[0] : 'UNKNOWN';
  if (!n(t.volumeM3)) {
    let v = 0, ok = true;
    const per = items.filter(it => dimsM3(it.dims));
    if (per.length && per.every(it => n(it.cartons))) v = per.reduce((s, it) => s + dimsM3(it.dims) * n(it.cartons), 0);
    else if (per.length === 1 && n(t.places)) v = dimsM3(per[0].dims) * n(t.places);
    else ok = false;
    if (ok && v > 0) { t.volumeM3 = Math.round(v * 1000) / 1000; d.volumeCalculated = true; }
  }
  if (!n(t.places)) { const c = items.reduce((s, it) => s + n(it.cartons), 0); if (c) t.places = c; }
  if (!n(t.grossKg)) { const g = items.reduce((s, it) => s + n(it.grossKg), 0); if (g) t.grossKg = Math.round(g * 100) / 100; }
  if (!n(t.amount)) { const a = items.reduce((s, it) => s + n(it.total), 0); if (a) t.amount = Math.round(a * 100) / 100; }
  const hits = [...new Set(items.map(it => [it.name, it.model].join(' ')).concat(d.notes || '', d.packaging || '').join(' ').match(new RegExp(DANGER.source, 'gi')) || [])].map(x => x.toLowerCase());
  d.isDangerous = hits.length > 0; d.dangerHits = hits.slice(0, 6);
  return d;
}
const fmt = v => (Math.round(v * 100) / 100).toLocaleString('ru-RU');

function summary(d) {
  if (!d) return '';
  const L = [];
  const s = d.supplier || {}, cur = d.currency || '';
  if (s.name) L.push(`Поставщик — ${s.name}`);
  if (s.address) L.push(`Адрес поставщика — ${s.address}`);
  if (s.phone) L.push(`Телефон поставщика — ${s.phone}`);
  if (s.email || s.contact) L.push(`Контакт — ${[s.contact, s.email].filter(Boolean).join(', ')}`);
  if (d.buyer && d.buyer.name) L.push(`Покупатель — ${d.buyer.name}`);
  if (d.incoterms || d.loading) L.push(`Условия поставки — ${[d.incoterms, d.loading].filter(Boolean).join(' ')}`);
  const items = Array.isArray(d.items) ? d.items.slice(0, 25) : [];
  if (items.length) {
    L.push('', 'Товары:');
    items.forEach((it, i) => {
      const parts = [];
      if (n(it.qty)) parts.push(`${fmt(n(it.qty))} ${it.unit || 'шт'}`);
      if (n(it.unitPrice)) parts.push(`за 1 ${it.unit || 'шт'} — ${fmt(n(it.unitPrice))} ${cur}`.trim());
      if (n(it.total)) parts.push(`сумма — ${fmt(n(it.total))} ${cur}`.trim());
      if (n(it.grossKg) || n(it.netKg)) parts.push(`вес — ${n(it.grossKg) ? fmt(n(it.grossKg)) + ' кг брутто' : ''}${n(it.grossKg) && n(it.netKg) ? ' / ' : ''}${n(it.netKg) ? fmt(n(it.netKg)) + ' кг нетто' : ''}`);
      if (it.dims) parts.push(`габариты — ${it.dims}`);
      if (it.hsHint) parts.push(`код из документов — ${it.hsHint}`);
      L.push(`${i + 1}) ${[it.name, it.model].filter(Boolean).join(', ') || 'товар'}${parts.length ? ': ' + parts.join('; ') : ''}`);
    });
    if (d.items.length > 25) L.push(`… и ещё ${d.items.length - 25} позиций`);
  }
  const t = d.totals || {};
  const tot = [];
  if (n(t.places)) tot.push(`Количество мест — ${fmt(n(t.places))}`);
  if (n(t.grossKg)) tot.push(`Вес брутто — ${fmt(n(t.grossKg))} кг`);
  if (n(t.netKg)) tot.push(`Вес нетто — ${fmt(n(t.netKg))} кг`);
  if (n(t.volumeM3)) tot.push(`Объём — ${fmt(n(t.volumeM3))} м³`);
  if (n(t.amount)) tot.push(`Сумма инвойса — ${fmt(n(t.amount))} ${cur}`.trim());
  if (tot.length) L.push('', 'Итого:', ...tot);
  if (d.volumeCalculated) L.push('Объём посчитан по габаритам мест');
  if (d.incoterms && d.incoterms !== 'UNKNOWN') L.push(`Инкотермс — ${d.incoterms}`);
  if (d.isDangerous) L.push(`Возможен опасный груз (${(d.dangerHits || []).join(', ')}) — нужны MSDS и проверка перевозчиком`);
  if (d.packaging) L.push(`Упаковка — ${d.packaging}`);
  if (d.notes) L.push(`Примечание — ${d.notes}`);
  return L.join('\n').trim();
}

/**
 * files: [{ name, mime, buf }]
 * ai: { enabled(), run(input) → text } — модель с поддержкой PDF и изображений
 */
// For the editable calculator only. Do not infer cargo totals from line items,
// combine different shipments, or send this partial result to CRM as a full invoice.
function packingTotals(files) {
  const fields = [
    ['grossKg', /^(?:total gross weight|total g\.?w\.?|итого вес брутто|общий вес брутто|总毛重) *(?:(?:kgs?|кг) +([0-9.,]+)|([0-9.,]+) *(?:kgs?|кг))$/i],
    ['volumeM3', /^(?:total volume|общий объ[её]м|итого объ[её]м|总体积) *(?:(?:cbm|m3|м3) +([0-9.,]+)|([0-9.,]+) *(?:cbm|m3|м3))$/i],
  ];
  const totals = {};
  for (const file of files) {
    const text = plainText(file);
    if (!text.trim()) return null;
    for (const line of text.split(/[\r\n]+/)) {
      const value = line.normalize('NFKC').replace(/[\s:;|()]+/g, ' ').trim();
      for (const [key, re] of fields) {
        const m = re.exec(value);
        if (!m) continue;
        const literal = m[1] || m[2];
        if (!/^\d+(?:[.,]\d+)?$/.test(literal) || /^[1-9]\d{0,2}[.,]\d{3}$/.test(literal)) return null;
        const n = Number(literal.replace(',', '.'));
        if (!Number.isFinite(n) || n <= 0 || totals[key] != null) return null;
        totals[key] = n;
      }
    }
  }
  return totals.grossKg && totals.volumeM3 ? totals : null;
}
async function analyze(files, ai) {
  const texts = files.map(f => ({ f, text: plainText(f) }));
  if (!ai || !ai.enabled()) {
    const raw = texts.filter(x => x.text).map(x => `${x.f.name}:\n${x.text.slice(0, 3000)}`).join('\n\n');
    return { ok: false, reason: 'ai-off', summary: '', raw };
  }
  const privacy=require('./private-contacts');
  if(!privacy.allowsModel(texts.map(({f,text})=>[f.name,text])))return {ok:false,reason:'private'};
  const content = [{ type: 'input_text', text: PROMPT }];
  for (const { f, text } of texts) {
    const k = kindOf(f.name, f.mime);
    if (text) content.push({ type: 'input_text', text: `Файл «${f.name}»:\n${text}` });
    else if (k === 'pdf') content.push({ type: 'input_file', filename: f.name, file_data: 'data:application/pdf;base64,' + f.buf.toString('base64') });
    else if (k === 'image') content.push({ type: 'input_image', image_url: `data:${f.mime || 'image/jpeg'};base64,` + f.buf.toString('base64') });
  }
  if (content.length === 1) return { ok: false, reason: 'unsupported', summary: '' };
  try {
    const text = await ai.run([{ role: 'user', content }], { model: process.env.OPENAI_PARSE_MODEL || 'gpt-4o-mini' });
    if(!privacy.allowsModel(text))return {ok:false,reason:'private'};
    const data = enrich(parseJson(text));
    return { ok: true, data, summary: summary(data) };
  } catch (e) {
    return { ok: false, reason: 'ai-error', error: String(e.message || e).slice(0, 200), summary: '' };
  }
}

module.exports = { analyze, packingTotals, summary, enrich, dimsM3, xlsxText, xlsxRows, docxText, kindOf, unzip };
