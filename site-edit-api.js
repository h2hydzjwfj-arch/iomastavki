'use strict';
// Правка сайта администратором прямо на страницах: тексты, фото, видео и GIF.
// Правки лежат в общем хранилище (settings.siteEdits), файлы — в Supabase Storage (media/…),
// а без облака — в DATA_DIR/media. Показываются всем посетителям.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };
const KEY = /^[#\w\-:>().\s]{1,400}$/;

function setup(app, ctx) {
  const { store, admin, cloud, DATA_DIR } = ctx;
  let up = ctx.upload;
  try { const multer = require('multer'); up = multer({ storage: multer.memoryStorage(), limits: { fileSize: 40 * 1024 * 1024 } }); } catch { /* в тестах без multer */ }
  const dir = path.join(DATA_DIR || 'data', 'media');
  const bad = (res, error, code = 400) => res.status(code).json({ ok: false, error });
  const load = () => { const d = store.load(); d.settings = d.settings || {}; const e = d.settings.siteEdits || {}; return { d, e: { texts: e.texts || {}, media: Array.isArray(e.media) ? e.media : [], hidden: Array.isArray(e.hidden) ? e.hidden : [] } }; };
  const save = (d, e) => { d.settings.siteEdits = e; store.save(d); };
  const clean = s => String(s == null ? '' : s).replace(/\r/g, '').slice(0, 4000);

  app.get('/api/site/edits', (req, res) => { const { e } = load(); res.set('Cache-Control', 'no-store'); res.json({ ok: true, ...e }); });

  // текст: { key, text } — пустой text возвращает исходный
  app.post('/api/site/edits/text', admin, (req, res) => {
    const key = String((req.body || {}).key || ''); if (!KEY.test(key)) return bad(res, 'Не удалось определить место на странице');
    const { d, e } = load(); const t = clean(req.body.text);
    if (req.body.reset || !t.trim()) delete e.texts[key]; else e.texts[key] = t;
    save(d, e); res.json({ ok: true });
  });

  // скрыть или вернуть блок
  app.post('/api/site/edits/hide', admin, (req, res) => {
    const key = String((req.body || {}).key || ''); if (!KEY.test(key)) return bad(res, 'Не удалось определить место на странице');
    const { d, e } = load(); e.hidden = e.hidden.filter(k => k !== key); if (!req.body.show) e.hidden.push(key);
    save(d, e); res.json({ ok: true });
  });

  // фото, GIF или видео до/после выбранного блока
  app.post('/api/site/edits/media', admin, up ? up.single('file') : (q, r, n) => n(), async (req, res) => {
    const b = req.body || {}, key = String(b.key || ''), pos = b.pos === 'before' ? 'before' : 'after';
    if (!KEY.test(key)) return bad(res, 'Не удалось определить место на странице');
    const f = req.file; if (!f || !f.buffer || !f.buffer.length) return bad(res, 'Выберите файл');
    const ext = TYPES[f.mimetype]; if (!ext) return bad(res, 'Подходят JPG, PNG, WebP, GIF, MP4, WebM и MOV');
    const id = crypto.randomBytes(8).toString('hex') + '.' + ext;
    try {
      if (cloud) await cloud.put('media/' + id, f.buffer, f.mimetype);
      else { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, id), f.buffer); }
    } catch (err) { return bad(res, 'Файл не сохранился: ' + String(err.message || err).slice(0, 120), 502); }
    const { d, e } = load();
    const item = { id, key, pos, type: /^video/.test(f.mimetype) ? 'video' : 'image', alt: clean(b.alt).slice(0, 200), width: Math.min(100, Math.max(20, Number(b.width) || 100)), at: new Date().toISOString() };
    e.media.push(item); save(d, e); res.json({ ok: true, item });
  });

  app.post('/api/site/edits/media/:id', admin, (req, res) => {
    const { d, e } = load(); const m = e.media.find(x => x.id === req.params.id); if (!m) return bad(res, 'Не найдено', 404);
    const b = req.body || {};
    if (b.remove) { e.media = e.media.filter(x => x !== m); save(d, e); if (cloud) cloud.del('media/' + m.id).catch(() => {}); else fs.rm(path.join(dir, m.id), () => {}); return res.json({ ok: true }); }
    if (b.width != null) m.width = Math.min(100, Math.max(20, Number(b.width) || 100));
    if (b.alt != null) m.alt = clean(b.alt).slice(0, 200);
    save(d, e); res.json({ ok: true, item: m });
  });

  app.get('/media/:id', async (req, res) => {
    const id = String(req.params.id); if (!/^[a-f0-9]{16}\.(jpg|png|webp|gif|avif|mp4|webm|mov)$/.test(id)) return res.status(404).end();
    const type = Object.keys(TYPES).find(k => TYPES[k] === id.split('.').pop());
    try {
      const buf = cloud ? await cloud.get('media/' + id) : (fs.existsSync(path.join(dir, id)) ? fs.readFileSync(path.join(dir, id)) : null);
      if (!buf) return res.status(404).end();
      res.set('Content-Type', type); res.set('Cache-Control', 'public, max-age=31536000, immutable'); res.send(buf);
    } catch { res.status(502).end(); }
  });
}

module.exports = { setup };
