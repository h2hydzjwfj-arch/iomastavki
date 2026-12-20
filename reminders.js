'use strict';
// Напоминания администратору (всплывающее окно на сайте + Telegram) и «Входящие для Claude».
// Входящие — файлы, которые администратор присылал боту или помощнику: хранится только имя и извлечённый текст,
// в базе сайта (не в GitHub). Видят только администратор и Claude, когда Рома попросит посмотреть.
const DAY = 864e5;
const SEED = [{
  id: 'kontur-xml', kind: 'xml',
  title: 'Файл XML из Контура',
  text: 'Мы хотели научить сайт готовить документы для Контура целиком, чтобы не переносить поля вручную. Для этого нужен сам электронный документ — файл XML (обычно в пункте «Скачать документ» или «Скачать архив» в Контур.Логистике или Диадоке). Если найдёшь — пришли его сюда или боту.'
}];

// XML из Контура/Диадока обычно в windows-1251; архив .zip — берём из него все .xml
const zlib = require('zlib');
function decodeXml(buf) {
  const head = buf.slice(0, 200).toString('latin1');
  const enc = (head.match(/encoding=["']([\w-]+)["']/i) || [])[1] || 'utf-8';
  try { return new TextDecoder(/1251/.test(enc) ? 'windows-1251' : enc).decode(buf); } catch { return buf.toString('utf8'); }
}
function zipXml(buf) {
  const out = []; let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return out;
  const count = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count && p + 46 <= buf.length && out.length < 20; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nlen).toString('utf8'); p += 46 + nlen + xlen + clen;
    if (!/\.xml$/i.test(name)) continue;
    const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28), data = buf.slice(start, start + csize);
    try { out.push({ name, text: decodeXml(method === 8 ? zlib.inflateRawSync(data) : data) }); } catch {}
  }
  return out;
}
function xmlText(buf, name) {
  if (/\.xml$/i.test(name)) return decodeXml(buf);
  if (/\.zip$/i.test(name)) return zipXml(buf).map(x => '=== ' + x.name + ' ===\n' + x.text).join('\n\n');
  return null;
}

function make(ctx) {
  const { store } = ctx;
  const db = () => store.load();
  const now = () => Date.now();
  const id = () => Math.random().toString(36).slice(2, 10);
  function list(d) {
    const s = d.settings || (d.settings = {});
    if (!Array.isArray(s.adminReminders)) s.adminReminders = [];
    const seeded = s.remindersSeeded || [];
    let changed = false;
    for (const x of (process.env.IOMA_NO_SEED ? [] : SEED)) if (!seeded.includes(x.id)) { s.adminReminders.push(Object.assign({ status: 'active', nextAt: now(), createdAt: new Date().toISOString() }, x)); seeded.push(x.id); changed = true; }
    if (changed) { s.remindersSeeded = seeded; store.save(d); }
    return s.adminReminders;
  }
  const name = d => ((d.settings || {}).adminName || 'Рома');
  const due = d => list(d).filter(r => r.status === 'active' && r.nextAt <= now());
  function act(rid, body) {
    const d = db(), r = list(d).find(x => x.id === rid); if (!r) return null;
    const a = String(body.action || '');
    if (a === 'snooze') {
      let t = body.until ? Date.parse(body.until) : now() + (Number(body.minutes) || 1440) * 6e4;
      if (!isFinite(t) || t < now() + 6e4) t = now() + 60 * 6e4;
      r.nextAt = Math.min(t, now() + 366 * DAY); r.status = 'active'; r.tgFor = null;
    } else if (a === 'done') { r.status = 'done'; r.doneAt = new Date().toISOString(); }
    else if (a === 'off') { r.status = 'off'; }
    else if (a === 'on') { r.status = 'active'; r.nextAt = now(); r.tgFor = null; }
    else return null;
    store.save(d); return r;
  }
  function add(body) {
    const d = db(), t = String(body.title || '').trim().slice(0, 140); if (!t) return null;
    let at = body.at ? Date.parse(body.at) : now(); if (!isFinite(at)) at = now();
    const r = { id: id(), kind: 'own', title: t, text: String(body.text || '').trim().slice(0, 1500), status: 'active', nextAt: at, createdAt: new Date().toISOString() };
    list(d).push(r); store.save(d); return r;
  }
  function inbox(d) { const s = d.settings || (d.settings = {}); if (!Array.isArray(s.claudeInbox)) s.claudeInbox = []; return s.claudeInbox; }
  // файл → во «Входящие для Claude» (только текст, до 60 000 знаков; храним последние 30)
  function keep(file) {
    try {
      if (!file || !file.name) return null;
      const d = db(), l = inbox(d);
      const it = { id: id(), name: String(file.name).slice(0, 200), size: Number(file.size) || 0, from: file.from || 'site', note: String(file.note || '').slice(0, 500), at: new Date().toISOString(), text: String(file.text || '').slice(0, 60000) };
      l.push(it); d.settings.claudeInbox = l.slice(-30); store.save(d);
      if (file.reminder) { const r = list(d).find(x => x.id === file.reminder); if (r) { r.status = 'done'; r.doneAt = it.at; r.fileId = it.id; store.save(d); } }
      return it;
    } catch { return null; }
  }
  // Telegram: раз в каждый срок напоминания
  async function tgTick() {
    const tg = ctx.tg; if (!tg || !tg.ready || !tg.ready()) return 0;
    const chat = process.env.TELEGRAM_CHAT_ID; if (!chat) return 0;
    const d = db(); let n = 0;
    for (const r of due(d)) {
      if (r.tgFor === r.nextAt) continue;
      r.tgFor = r.nextAt; n++;
      try { await tg.send(chat, '⏰ ' + name(d) + ', напоминаю: ' + r.title + '\n\n' + (r.text || '') + '\n\nОтложить или закрыть — во всплывающем окне на сайте (зайдите как администратор).' + (r.kind === 'xml' ? ' Файл можно прислать сюда, я его сохраню.' : '')); } catch {}
    }
    if (n) store.save(d);
    return n;
  }
  return { list, due, act, add, keep, inbox, name, tgTick };
}

function setup(app, ctx) {
  const R = make(ctx), { admin, upload } = ctx;
  const db = () => ctx.store.load();
  const pub = r => ({ id: r.id, kind: r.kind, title: r.title, text: r.text, status: r.status, nextAt: r.nextAt ? new Date(r.nextAt).toISOString() : null, createdAt: r.createdAt, doneAt: r.doneAt || null });
  app.get('/api/reminders/due', admin, (req, res) => { const d = db(); res.json({ ok: true, name: R.name(d), items: R.due(d).map(pub) }); });
  app.get('/api/reminders', admin, (req, res) => { const d = db(); res.json({ ok: true, name: R.name(d), items: R.list(d).slice().reverse().map(pub) }); });
  app.post('/api/reminders', admin, (req, res) => { const r = R.add(req.body || {}); if (!r) return res.status(400).json({ ok: false, error: 'Напишите, о чём напомнить' }); res.json({ ok: true, item: pub(r) }); });
  app.post('/api/reminders/:id', admin, (req, res) => { const r = R.act(req.params.id, req.body || {}); if (!r) return res.status(400).json({ ok: false, error: 'Не получилось' }); res.json({ ok: true, item: pub(r) }); });
  app.get('/api/claude/inbox', admin, (req, res) => res.json({ ok: true, items: R.inbox(db()).slice().reverse().map(x => ({ id: x.id, name: x.name, size: x.size, from: x.from, note: x.note, at: x.at, chars: (x.text || '').length })) }));
  app.delete('/api/claude/inbox/:id', admin, (req, res) => { const d = db(), l = R.inbox(d), i = l.findIndex(x => x.id === req.params.id); if (i < 0) return res.status(404).json({ ok: false, error: 'Не найдено' }); l.splice(i, 1); ctx.store.save(d); res.json({ ok: true }); });
  app.post('/api/claude/inbox', admin, upload ? upload.single('file') : (q, r, nx) => nx(), (req, res) => {
    const f = req.file; if (!f) return res.status(400).json({ ok: false, error: 'Выберите файл' });
    const name = Buffer.from(f.originalname || 'файл', 'latin1').toString('utf8');
    let text = '';
    const x = xmlText(f.buffer, name);
    if (x != null) text = x;
    else if (/\.(txt|csv|json)$/i.test(name)) text = f.buffer.toString('utf8');
    else { try { const t = ctx.fileText ? ctx.fileText(f) : null; text = (t && t.text) || ''; } catch {} }
    const it = R.keep({ name, size: f.size, from: 'site', note: (req.body || {}).note, text, reminder: (req.body || {}).reminder });
    res.json({ ok: !!it, item: it ? { id: it.id, name: it.name, chars: it.text.length } : null });
  });
  return R;
}

module.exports = { make, setup, SEED, xmlText };
