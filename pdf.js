'use strict';
// Мини-генератор PDF с русскими буквами: встраивает TrueType-шрифт (CIDFontType2, Identity-H) — без внешних библиотек.
// Умеет: страницы A4, текст (с переносом и выравниванием), прямоугольники, линии, цвет. Этого хватает для КП и отчётов.
const zlib = require('zlib');

function parseTTF(buf) {
  const u16 = o => buf.readUInt16BE(o), i16 = o => buf.readInt16BE(o), u32 = o => buf.readUInt32BE(o);
  const n = u16(4), T = {};
  for (let i = 0; i < n; i++) { const r = 12 + i * 16; T[buf.toString('latin1', r, r + 4)] = { off: u32(r + 8), len: u32(r + 12) }; }
  const head = T.head.off, hhea = T.hhea.off, upm = u16(head + 18);
  const asc = i16(hhea + 4), desc = i16(hhea + 6), nHM = u16(hhea + 34);
  const bbox = [i16(head + 36), i16(head + 38), i16(head + 40), i16(head + 42)];
  const hmtx = T.hmtx.off, numGlyphs = u16(T.maxp.off + 4);
  const adv = g => u16(hmtx + 4 * Math.min(g, nHM - 1));
  // cmap: формат 12 (вся Юникод-плоскость) или 4
  const cm = T.cmap.off, nt = u16(cm + 2); let f12 = 0, f4 = 0;
  for (let i = 0; i < nt; i++) { const r = cm + 4 + i * 8, p = u16(r), e = u16(r + 2), o = cm + u32(r + 4), fmt = u16(o); if (p === 3 && e === 10 && fmt === 12) f12 = o; if (p === 3 && e === 1 && fmt === 4) f4 = o; if (p === 0 && fmt === 4 && !f4) f4 = o; }
  const cache = new Map();
  function gid(cp) {
    if (cache.has(cp)) return cache.get(cp); let g = 0;
    if (f12) { const ng = u32(f12 + 12); for (let i = 0; i < ng; i++) { const r = f12 + 16 + i * 12, s = u32(r), e = u32(r + 4); if (cp >= s && cp <= e) { g = u32(r + 8) + cp - s; break; } } }
    else if (f4 && cp <= 0xffff) {
      const segX2 = u16(f4 + 6), ends = f4 + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ranges = deltas + segX2;
      for (let i = 0; i < segX2 / 2; i++) {
        const e = u16(ends + i * 2); if (cp > e) continue; const s = u16(starts + i * 2); if (cp < s) break;
        const ro = u16(ranges + i * 2), d = i16(deltas + i * 2);
        if (!ro) g = (cp + d) & 0xffff; else { const p = ranges + i * 2 + ro + (cp - s) * 2, v = u16(p); g = v ? (v + d) & 0xffff : 0; }
        break;
      }
    }
    if (g >= numGlyphs) g = 0; cache.set(cp, g); return g;
  }
  return { buf, upm, asc, desc, bbox, adv, gid };
}

class PDF {
  constructor() { this.fonts = []; this.pages = []; this.W = 595.28; this.H = 841.89; }
  font(name, buf) { const f = parseTTF(buf); f.name = name; f.used = new Map(); f.id = 'F' + (this.fonts.length + 1); this.fonts.push(f); return f; }
  page() { const p = { ops: [] }; this.pages.push(p); this.cur = p; return p; }
  width(text, f, size) { let w = 0; for (const ch of String(text)) w += f.adv(f.gid(ch.codePointAt(0))); return w * size / f.upm; }
  color(c) { const n = parseInt(String(c || '#000').replace('#', ''), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255].map(v => v.toFixed(3)).join(' '); }
  // y — от верхнего края страницы (так удобнее верстать)
  text(x, y, text, o = {}) {
    const f = o.font || this.fonts[0], size = o.size || 10, s = String(text == null ? '' : text); if (!s) return 0;
    let hex = ''; for (const ch of s) { const cp = ch.codePointAt(0), g = f.gid(cp); if (!f.used.has(g)) f.used.set(g, cp); hex += g.toString(16).padStart(4, '0'); }
    const w = this.width(s, f, size); let X = x; if (o.align === 'right') X = x - w; else if (o.align === 'center') X = x - w / 2;
    this.cur.ops.push(`BT ${this.color(o.color)} rg /${f.id} ${size} Tf 1 0 0 1 ${X.toFixed(2)} ${(this.H - y).toFixed(2)} Tm <${hex}> Tj ET`);
    return w;
  }
  // перенос по словам; возвращает высоту блока
  wrap(text, f, size, maxW) {
    const out = [];
    for (const para of String(text == null ? '' : text).split('\n')) {
      let line = '';
      for (const word of para.split(/\s+/)) { if (!word) continue; const t = line ? line + ' ' + word : word; if (this.width(t, f, size) <= maxW || !line) line = t; else { out.push(line); line = word; } }
      out.push(line);
    }
    return out;
  }
  para(x, y, text, o = {}) { const f = o.font || this.fonts[0], size = o.size || 10, lh = o.lh || size * 1.4; const lines = this.wrap(text, f, size, o.width || 400); lines.forEach((l, i) => this.text(x, y + i * lh, l, o)); return lines.length * lh; }
  rect(x, y, w, h, o = {}) { const ops = []; if (o.fill) ops.push(this.color(o.fill) + ' rg'); if (o.stroke) ops.push(this.color(o.stroke) + ' RG ' + (o.lw || 0.6) + ' w'); ops.push(`${x.toFixed(2)} ${(this.H - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re ${o.fill && o.stroke ? 'B' : o.fill ? 'f' : 'S'}`); this.cur.ops.push(ops.join(' ')); }
  line(x1, y1, x2, y2, o = {}) { this.cur.ops.push(`${this.color(o.color || '#cccccc')} RG ${o.lw || 0.6} w ${x1.toFixed(2)} ${(this.H - y1).toFixed(2)} m ${x2.toFixed(2)} ${(this.H - y2).toFixed(2)} l S`); }

  build(meta = {}) {
    const objs = []; const add = s => { objs.push(s); return objs.length; };
    const stream = (dict, data, raw) => { const z = zlib.deflateSync(data); return { dict: `<< ${dict} /Length ${z.length} /Filter /FlateDecode${raw ? ' /Length1 ' + data.length : ''} >>`, data: z }; };
    const catalog = add(null), pagesId = add(null);
    const fontRefs = {};
    for (const f of this.fonts) {
      const s = 1000 / f.upm, gids = [...f.used.keys()].sort((a, b) => a - b);
      const file = add(stream('', f.buf, true));
      const desc = add(`<< /Type /FontDescriptor /FontName /${f.name} /Flags 32 /FontBBox [${f.bbox.map(v => Math.round(v * s)).join(' ')}] /ItalicAngle 0 /Ascent ${Math.round(f.asc * s)} /Descent ${Math.round(f.desc * s)} /CapHeight ${Math.round(f.asc * s * 0.7)} /StemV 80 /FontFile2 ${file} 0 R >>`);
      const W = gids.map(g => `${g} [${Math.round(f.adv(g) * s)}]`).join(' ');
      const cid = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${f.name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${desc} 0 R /CIDToGIDMap /Identity /W [${W}] /DW 600 >>`);
      const u16 = cp => { const s2 = String.fromCodePoint(cp); let h = ''; for (let i = 0; i < s2.length; i++) h += s2.charCodeAt(i).toString(16).padStart(4, '0'); return h; };
      let cmap = '/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def /CMapName /Adobe-Identity-UCS def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange\n';
      for (let i = 0; i < gids.length; i += 100) { const ch = gids.slice(i, i + 100); cmap += ch.length + ' beginbfchar\n' + ch.map(g => `<${g.toString(16).padStart(4, '0')}> <${u16(f.used.get(g))}>`).join('\n') + '\nendbfchar\n'; }
      cmap += 'endcmap CMapName currentdict /CMap defineresource pop end end';
      const tu = add(stream('', Buffer.from(cmap, 'latin1')));
      fontRefs[f.id] = add(`<< /Type /Font /Subtype /Type0 /BaseFont /${f.name} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${tu} 0 R >>`);
    }
    const res = `<< /Font << ${Object.entries(fontRefs).map(([k, v]) => `/${k} ${v} 0 R`).join(' ')} >> >>`;
    const kids = this.pages.map(p => { const c = add(stream('', Buffer.from(p.ops.join('\n'), 'latin1'))); return add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${this.W} ${this.H}] /Resources ${res} /Contents ${c} 0 R >>`); });
    objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    const pdfStr = s => '(' + Buffer.from('﻿' + s, 'utf16le').swap16().toString('latin1').replace(/[\\()]/g, '\\$&') + ')';
    const info = add(`<< /Title ${pdfStr(meta.title || '')} /Author ${pdfStr(meta.author || '')} /Producer (IOMASTAVKA) >>`);
    const chunks = [Buffer.from('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n', 'latin1')], offs = []; let pos = chunks[0].length;
    objs.forEach((o, i) => {
      offs.push(pos); let b;
      if (typeof o === 'string') b = Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`, 'latin1');
      else b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n${o.dict}\nstream\n`, 'latin1'), o.data, Buffer.from('\nendstream\nendobj\n', 'latin1')]);
      chunks.push(b); pos += b.length;
    });
    const xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${pos}\n%%EOF\n`;
    chunks.push(Buffer.from(xref, 'latin1'));
    return Buffer.concat(chunks);
  }
}
module.exports = { PDF, parseTTF };
