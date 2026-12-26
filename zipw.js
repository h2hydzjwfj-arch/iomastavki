'use strict';
// Мини-ZIP без зависимостей: deflate через zlib, имена в UTF-8 (флаг 0x0800).
const zlib = require('zlib');
let T = null;
function crc32(buf) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0;
  if (!T) { T = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; T[n] = c >>> 0; } }
  let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = T[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0;
}
function dosTime(d) {
  return { t: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), d: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}
function uniq(names) {
  const seen = new Map();
  return names.map(n => { const k = n.toLowerCase(); const i = seen.get(k) || 0; seen.set(k, i + 1); return i ? n.replace(/(\.[^.]*)?$/, m => ` (${i + 1})` + (m || '')) : n; });
}
function zip(files, options = {}) {
  const now = dosTime(new Date()); const locals = []; const central = []; let off = 0;
  const names = uniq(files.map(f => options.paths ? f.name : String(f.name || 'file').replace(/[\\/]/g, '_')));
  files.forEach((f, i) => {
    const data = Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data || '');
    const name = Buffer.from(names[i], 'utf8'); const crc = crc32(data);
    let body = zlib.deflateRawSync(data); let method = 8;
    if (body.length >= data.length) { body = data; method = 0; }
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(method, 8);
    h.writeUInt16LE(now.t, 10); h.writeUInt16LE(now.d, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(data.length, 22);
    h.writeUInt16LE(name.length, 26); h.writeUInt16LE(0, 28);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(method, 10);
    c.writeUInt16LE(now.t, 12); c.writeUInt16LE(now.d, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(name.length, 28); c.writeUInt32LE(off, 42);
    locals.push(h, name, body); central.push(c, name); off += 30 + name.length + body.length;
  });
  const cd = Buffer.concat(central); const e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, e]);
}
module.exports = { zip, crc32 };
