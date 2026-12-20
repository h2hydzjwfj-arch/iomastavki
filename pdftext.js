'use strict';
// Текст из PDF без внешних библиотек: распаковка потоков (FlateDecode), объектные потоки, шрифты с ToUnicode
// (кириллица из Word, 1С, Excel). Сканы без текстового слоя вернут пустую строку — их читает нейросеть по картинке.
const zlib = require('zlib');

function inflate(buf) {
  try { return zlib.inflateSync(buf); } catch {}
  try { return zlib.inflateRawSync(buf); } catch {}
  try { return zlib.unzipSync(buf); } catch {}
  return null;
}
const latin = b => b.toString('latin1');
function a85(buf) {
  const s = latin(buf).replace(/^<~/, '').replace(/~>[\s\S]*$/, '').replace(/\s/g, ''), out = [];
  for (let i = 0; i < s.length;) {
    if (s[i] === 'z') { out.push(0, 0, 0, 0); i++; continue; }
    const chunk = s.slice(i, i + 5); i += 5; const pad = 5 - chunk.length; let v = 0;
    for (const c of chunk.padEnd(5, 'u')) v = v * 85 + (c.charCodeAt(0) - 33);
    const b = [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]; out.push(...b.slice(0, 4 - pad));
  }
  return Buffer.from(out);
}
// фильтры по порядку: ASCII85, Flate; прочие (картинки и т. п.) нам не нужны
function decodeStream(dict, raw) {
  const fm = dict.match(/\/Filter\s*(\[[^\]]*\]|\/\w+)/); if (!fm) return raw;
  let b = raw;
  for (const f of fm[1].match(/\/\w+/g) || []) {
    if (f === '/ASCII85Decode' || f === '/A85') b = a85(b);
    else if (f === '/FlateDecode' || f === '/Fl') { b = inflate(b); if (!b) return null; }
    else return null;
  }
  return b;
}

// объекты: номер → { dict, stream }
function objects(buf) {
  const s = latin(buf), out = new Map(), re = /(\d+)\s+(\d+)\s+obj\b/g;
  let m;
  while ((m = re.exec(s))) {
    const num = +m[1], start = m.index + m[0].length;
    const end = s.indexOf('endobj', start); if (end < 0) break;
    const body = s.slice(start, end);
    const si = body.search(/stream\r?\n/);
    let dict = body, stream = null;
    if (si >= 0) {
      dict = body.slice(0, si);
      const ds = start + si + body.slice(si).match(/stream\r?\n/)[0].length;
      let de = s.indexOf('endstream', ds); if (de < 0) de = end;
      let raw = buf.subarray(ds, de);
      const lm = dict.match(/\/Length\s+(\d+)(?!\d)(?!\s+\d+\s+R)/); // «/Length 13 0 R» — косвенная длина, берём до endstream if (lm && +lm[1] <= raw.length) raw = raw.subarray(0, +lm[1]);
      stream = decodeStream(dict, raw);
    }
    if (!out.has(num)) out.set(num, { dict, stream });
    re.lastIndex = end;
  }
  // объекты внутри /ObjStm (PDF 1.5+)
  for (const [, o] of [...out]) {
    if (!o.stream || !/\/Type\s*\/ObjStm/.test(o.dict)) continue;
    const n = +((o.dict.match(/\/N\s+(\d+)/) || [])[1] || 0), first = +((o.dict.match(/\/First\s+(\d+)/) || [])[1] || 0);
    const t = latin(o.stream), head = t.slice(0, first).trim().split(/\s+/).map(Number);
    for (let i = 0; i < n; i++) {
      const num = head[i * 2], off = head[i * 2 + 1], next = i + 1 < n ? head[(i + 1) * 2 + 1] : t.length - first;
      if (!out.has(num)) out.set(num, { dict: t.slice(first + off, first + next), stream: null });
    }
  }
  return out;
}

const hexToStr = h => { let s = ''; for (let i = 0; i + 3 < h.length + 1; i += 4) s += String.fromCharCode(parseInt(h.slice(i, i + 4).padEnd(4, '0'), 16)); return s; };
function cmap(text) {
  const map = new Map(); let bytes = 1;
  const cs = text.match(/begincodespacerange\s*<([0-9a-fA-F]+)>/); if (cs) bytes = cs[1].length / 2;
  for (const blk of text.match(/beginbfchar([\s\S]*?)endbfchar/g) || [])
    for (const m of blk.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) map.set(parseInt(m[1], 16), hexToStr(m[2]));
  for (const blk of text.match(/beginbfrange([\s\S]*?)endbfrange/g) || []) {
    for (const m of blk.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<([0-9a-fA-F]+)>|\[([^\]]*)\])/g)) {
      const a = parseInt(m[1], 16), b = parseInt(m[2], 16);
      if (m[4]) { const base = parseInt(m[4], 16); for (let c = a; c <= b && c - a < 65536; c++) map.set(c, String.fromCharCode(base + c - a)); }
      else { const list = [...m[5].matchAll(/<([0-9a-fA-F]+)>/g)]; list.forEach((x, i) => map.set(a + i, hexToStr(x[1]))); }
    }
  }
  return { map, bytes };
}
// WinAnsi + Windows-1251 для простых шрифтов без ToUnicode
const CP1251 = 'ЂЃ‚ѓ„…†‡€‰Љ‹ЊЌЋЏђ‘’“”•–—\u0098™љ›њќћџ ЎўЈ¤Ґ¦§Ё©Є«¬­®Ї°±Ііґµ¶·ё№є»јЅѕї' + 'АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдежзийклмнопрстуфхцчшщъыьэюя';
const decode1 = (code, cyr) => code < 128 ? String.fromCharCode(code) : cyr ? CP1251[code - 128] || '' : String.fromCharCode(code);

function fonts(objs) {
  const byObj = new Map(), names = new Map();
  for (const [num, o] of objs) {
    if (/\/Type\s*\/Font/.test(o.dict)) {
      const tu = o.dict.match(/\/ToUnicode\s+(\d+)\s+\d+\s+R/);
      const t = tu && objs.get(+tu[1]); const cm = t && t.stream ? cmap(latin(t.stream)) : null;
      const cyr = /1251|Cyrillic|RU/i.test(o.dict) || /Identity-H/.test(o.dict);
      byObj.set(num, { cm, two: /Identity-H|Identity-V/.test(o.dict) || (cm && cm.bytes === 2), cyr });
    }
  }
  for (const [, o] of objs) {
    let fd = o.dict.match(/\/Font\s*<<([\s\S]*?)>>/);
    if (!fd) { const r = o.dict.match(/\/Font\s+(\d+)\s+\d+\s+R/); const t = r && objs.get(+r[1]); if (t) fd = [null, t.dict]; }
    if (!fd) continue;
    for (const m of fd[1].matchAll(/\/([^\s/<>\[\]()]+)\s+(\d+)\s+\d+\s+R/g)) if (byObj.has(+m[2]) && !names.has(m[1])) names.set(m[1], byObj.get(+m[2]));
  }
  return names;
}

function readStr(s, i) { // литеральная строка ( … ) с экранированием
  let depth = 1, out = []; i++;
  while (i < s.length && depth) {
    const c = s[i];
    if (c === '\\') {
      const n = s[i + 1];
      if (/[0-7]/.test(n)) { let o = n, j = i + 2; while (o.length < 3 && /[0-7]/.test(s[j])) o += s[j++]; out.push(parseInt(o, 8) & 255); i = j; continue; }
      const esc = { n: 10, r: 13, t: 9, b: 8, f: 12 }[n]; if (esc != null) out.push(esc); else if (n === '\r' || n === '\n') { /* перенос строки внутри строки */ } else out.push(n.charCodeAt(0) & 255);
      i += 2; continue;
    }
    if (c === '(') depth++; else if (c === ')') { depth--; if (!depth) { i++; break; } }
    out.push(c.charCodeAt(0) & 255); i++;
  }
  return [Buffer.from(out), i];
}
function show(bytes, f) {
  if (!f) return latin(bytes);
  let s = '';
  if (f.two) { for (let i = 0; i + 1 < bytes.length; i += 2) { const c = (bytes[i] << 8) | bytes[i + 1]; s += f.cm && f.cm.map.has(c) ? f.cm.map.get(c) : ''; } return s; }
  for (const b of bytes) s += f.cm && f.cm.map.has(b) ? f.cm.map.get(b) : decode1(b, f.cyr);
  return s;
}

function content(s, names) {
  let out = '', font = null, i = 0, stack = [], lastY = null, fs = 10, lastLen = 0;
  const nl = () => { if (out && !out.endsWith('\n')) out += '\n'; };
  while (i < s.length) {
    const c = s[i];
    if (c === '(') { const [b, j] = readStr(s, i); stack.push({ b }); i = j; continue; }
    if (c === '<' && s[i + 1] !== '<') { const j = s.indexOf('>', i); const h = s.slice(i + 1, j).replace(/\s/g, ''); stack.push({ b: Buffer.from(h.length % 2 ? h + '0' : h, 'hex') }); i = j + 1; continue; }
    if (c === '[') { stack.push('['); i++; continue; }
    if (c === ']') { const arr = []; while (stack.length && stack[stack.length - 1] !== '[') arr.unshift(stack.pop()); stack.pop(); stack.push({ arr }); i++; continue; }
    if (c === '/') { const m = s.slice(i).match(/^\/([^\s/<>\[\]()%]+)/); stack.push({ name: m ? m[1] : '' }); i += m ? m[0].length : 1; continue; }
    if (c === '%') { const j = s.indexOf('\n', i); i = j < 0 ? s.length : j; continue; }
    if (/\s/.test(c)) { i++; continue; }
    const m = s.slice(i, i + 40).match(/^[-+]?(\d+\.?\d*|\.\d+)|^[A-Za-z'"*]+[0-9]?/);
    if (!m) { i++; continue; }
    const tok = m[0]; i += tok.length;
    if (/^[-+.\d]/.test(tok)) { stack.push(+tok); continue; }
    switch (tok) {
      case 'Tf': { const n = stack[stack.length - 2], z = stack[stack.length - 1]; font = n && n.name ? names.get(n.name) || null : null; if (typeof z === 'number' && z > 0) fs = z; break; }
      case 'Tj': case "'": case '"': { if (tok !== 'Tj') nl(); const t = stack[stack.length - 1]; if (t && t.b) { const x = show(t.b, font); out += x; lastLen = x.length; } break; }
      case 'TJ': { const t = stack[stack.length - 1]; lastLen = 0; if (t && t.arr) for (const x of t.arr) { if (x && x.b) { const y = show(x.b, font); out += y; lastLen += y.length; } else if (typeof x === 'number' && x < -180) out += ' '; } break; }
      case 'Td': case 'TD': { const ty = stack[stack.length - 1], tx = stack[stack.length - 2];
        if (typeof ty === 'number' && Math.abs(ty) > 0.5) nl();
        // Apache FOP (Контур) ставит каждую букву отдельно: «7.4 0 Td <..> Tj» — это сдвиг на ширину буквы, не пробел
        else if (out && !/\s$/.test(out) && !(typeof tx === 'number' && tx >= 0 && tx - lastLen * fs * 0.62 < fs * 0.25)) out += ' ';
        break; }
      case 'Tm': { const y = stack[stack.length - 1]; if (typeof y === 'number') { if (lastY != null && Math.abs(y - lastY) > 0.5) nl(); else if (out && !/\s$/.test(out)) out += ' '; lastY = y; } break; }
      case 'T*': nl(); break;
      case 'ET': if (out && !/\s$/.test(out)) out += ' '; break;
    }
    stack.length = 0;
  }
  return out;
}

function pdfText(buf, opt = {}) {
  try {
    const objs = objects(buf), names = fonts(objs), max = opt.max || 120000;
    let out = '';
    for (const [, o] of objs) {
      if (!o.stream || /\/(Type\s*\/(XObject|ObjStm|XRef|Metadata|EmbeddedFile)|Subtype\s*\/(Image|Type1C|CIDFontType0C|OpenType)|Length1)/.test(o.dict)) continue;
      const s = latin(o.stream); if (!/\bBT\b/.test(s) || !/T[jJ]\b/.test(s)) continue;
      out += content(s, names) + '\n';
      if (out.length > max) break;
    }
    return out.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
  } catch { return ''; }
}

module.exports = { pdfText };
