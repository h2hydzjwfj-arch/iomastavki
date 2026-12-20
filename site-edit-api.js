'use strict';
// Правка сайта администратором прямо на страницах: тексты, фото, видео и GIF.
// Правки лежат в общем хранилище (settings.siteEdits), файлы — в Supabase Storage (media/…),
// а без облака — в DATA_DIR/media. Показываются всем посетителям.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const fonts=require('./font-catalog.json');
const revision=s=>crypto.createHash('sha256').update(s).digest('hex');
function matches(ext,b){
 const magic={jpg:'ffd8ff',png:'89504e470d0a1a0a',gif:'47494638',webm:'1a45dfa3'};
 if(magic[ext])return b.subarray(0,magic[ext].length/2).toString('hex')===magic[ext];
 if(ext==='webp')return b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP';
 return b.toString('ascii',4,8)==='ftyp'&&(ext==='avif'? /^(avif|avis)$/:/^(iso.|mp4.|qt  |M4V |avc1|dash)/).test(b.toString('ascii',8,12));
}
const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };
const KEY = /^[#\w\-:>().\s]{1,400}$/;

function setup(app, ctx) {
  const { store, admin, cloud, DATA_DIR } = ctx;
  if(app.use)app.use('/api/site/edits',(req,res,next)=>{
    const current=()=>revision(JSON.stringify(store.load().settings?.siteEdits||{}));
    if(req.method==='POST'&&req.headers['x-site-version']!==current())return res.status(409).json({error:'Версия изменилась. Обновите страницу перед сохранением.'});
    const json=res.json.bind(res);
    res.json=body=>{res.set('X-Site-Version',current());return json(body)};
    next();
  });
  let up = ctx.upload;
  try { const multer = require('multer'); up = multer({ storage: multer.memoryStorage(), limits: { fileSize: 40 * 1024 * 1024 } }); } catch { /* в тестах без multer */ }
  const dir = path.join(DATA_DIR || 'data', 'media');
  const bad = (res, error, code = 400) => res.status(code).json({ ok: false, error });
  const load = () => { const d = store.load(); d.settings = d.settings || {}; const e = d.settings.siteEdits || {}; return { d, prev: JSON.stringify(e), e: { companyCard:e.companyCard||null, design:e.design||{}, texts: e.texts || {}, media: Array.isArray(e.media) ? e.media : [], hidden: Array.isArray(e.hidden) ? e.hidden : [], layout: Array.isArray(e.layout) ? e.layout : [] } }; };
  // каждое изменение — новая версия; прежняя уходит в историю (40 последних), к любой можно вернуться
  let curWhat = '', curBy = '';
  const save = (d, e, prev) => {
    if (prev != null && prev !== JSON.stringify(e)) { const h = Array.isArray(d.settings.siteEditsHistory) ? d.settings.siteEditsHistory : []; h.unshift({ id: crypto.randomBytes(5).toString('hex'), at: new Date().toISOString(), by: curBy, what: curWhat || 'Изменение', data: prev }); d.settings.siteEditsHistory = h.slice(0, 40); }
    d.settings.siteEdits = e; store.save(d);
  };
  const mark = (req, what) => { curWhat = what; curBy = (req.who && req.who.name) || 'Администратор'; };
  const clean = s => String(s == null ? '' : s).replace(/\r/g, '').slice(0, 4000);

  app.get('/api/site/edits', (req, res) => { const { e } = load(); res.set('Cache-Control', 'no-store'); res.json({ ok: true, ...e }); });

  app.post('/api/site/edits/company',admin,(req,res)=>{
    const {d,e,prev}=load(), body=req.body||{};
    if(body.remove===true)e.companyCard=null;
    else{
      const name=clean(body.name).trim(),inn=clean(body.inn).trim(),ogrn=clean(body.ogrn).trim();
      if(!name||name.length>160||!/^([0-9]{10}|[0-9]{12})$/.test(inn)||
        (ogrn&&!/^([0-9]{13}|[0-9]{15})$/.test(ogrn)))return bad(res,'Проверьте название, ИНН и ОГРН');
      e.companyCard={name,inn,ogrn};
    }
    mark(req,'Реквизиты на сайте');save(d,e,prev);
    res.json({ok:true,companyCard:e.companyCard});
  });
  app.post('/api/site/edits/design',admin,(req,res)=>{
    const {d,e,prev}=load(),b=req.body||{};
    const key=String(b.key||'');
    if(!KEY.test(key)||['constructor','prototype','__proto__'].includes(key))return bad(res,'Выберите область');
    if(b.reset)delete e.design[key];
    else{
      if(typeof b.font!=='string'||(!['','Onest'].includes(b.font)&&!Object.hasOwn(fonts,b.font)))return bad(res,'Неизвестный шрифт');
      if(![0,300,400,500,600,700,800,900].includes(b.weight)||!['','normal','italic'].includes(b.style)||!['','fade','rise','none'].includes(b.motion)||!['','sea','ink','sky'].includes(b.bg)||![0,12,14,16,18,20,24,28,32,40,48,56,64].includes(b.size))return bad(res,'Проверьте параметры');
      e.design[key]={font:b.font,weight:b.weight,style:b.style,motion:b.motion,bg:b.bg,size:b.size,underline:!!b.underline};
    }
    mark(req,'Оформление');save(d,e,prev);res.json({ok:true});
  });
  // текст: { key, text } — пустой text возвращает исходный
  app.post('/api/site/edits/text', admin, (req, res) => {
    const key = String((req.body || {}).key || ''); if (!KEY.test(key)) return bad(res, 'Не удалось определить место на странице');
    const { d, e, prev } = load(); const t = clean(req.body.text); mark(req, 'Текст');
    if (req.body.reset || !t.trim()) delete e.texts[key]; else e.texts[key] = t;
    save(d, e, prev); res.json({ ok: true });
  });

  // Разработчик: раскладка блоков — упорядоченный список действий (перенос, стиль, новый блок, скрытие), применяется по порядку
  const STYLE = { w: [25, 33, 50, 66, 75, 100], align: ['left', 'center', 'right'], pad: [0, 8, 16, 32, 56, 88], zoom: [0.75, 0.85, 0.9, 1, 1.1, 1.25, 1.5], bg: ['none', 'soft', 'warm', 'dark'], radius: [0, 8, 16, 24], gap: [0, 8, 16, 32, 56] };
  const BLOCK = ['heading', 'text', 'button', 'media', 'spacer', 'divider', 'quote'];
  function cleanOp(o) {
    if (!o || typeof o !== 'object') return null;
    const id = String(o.id || '').replace(/[^\w-]/g, '').slice(0, 24); if (!id) return null;
    const key = String(o.key || ''); if (!KEY.test(key)) return null;
    if (o.t === 'move') { const ref = String(o.ref || ''); if (!KEY.test(ref)) return null; return { id, t: 'move', key, ref, pos: o.pos === 'before' ? 'before' : o.pos === 'inside' ? 'inside' : 'after' }; }
    if (o.t === 'hide') return { id, t: 'hide', key };
    if (o.t === 'style') { const css = {}; for (const [k, list] of Object.entries(STYLE)) if (o.css && o.css[k] != null && list.map(String).includes(String(o.css[k]))) css[k] = list.find(v => String(v) === String(o.css[k])); return { id, t: 'style', key, css }; }
    if (o.t === 'add') {
      const b = o.block || {}; if (!BLOCK.includes(b.type)) return null;
      const block = { type: b.type, text: clean(b.text).slice(0, 2000), href: /^(https?:\/\/|\/|#|tel:|mailto:)/.test(String(b.href || '')) ? String(b.href).slice(0, 400) : '',
        media: /^[a-f0-9]{16}\.(jpg|png|webp|gif|avif|mp4|webm|mov)$/.test(String(b.media || '')) ? b.media : '', level: [1, 2, 3].includes(+b.level) ? +b.level : 2 };
      return { id, t: 'add', key, pos: o.pos === 'before' ? 'before' : o.pos === 'inside' ? 'inside' : 'after', block };
    }
    return null;
  }
  app.post('/api/site/edits/layout', admin, (req, res) => {
    const list = Array.isArray((req.body || {}).ops) ? req.body.ops.slice(0, 3000) : null; if (!list) return bad(res, 'Нет списка действий');
    const ops = list.map(cleanOp).filter(Boolean);
    const { d, e, prev } = load(); mark(req, String((req.body || {}).what || 'Блоки').slice(0, 80)); e.layout = ops; save(d, e, prev); res.json({ ok: true, count: ops.length });
  });
  // загрузка файла для нового блока (без привязки к месту)
  app.post('/api/site/edits/upload', admin, up ? up.single('file') : (q, r, n) => n(), async (req, res) => {
    const f = req.file; if (!f || !f.buffer || !f.buffer.length) return bad(res, 'Выберите файл');
    const ext = TYPES[f.mimetype]; if (!ext || !matches(ext,f.buffer)) return bad(res, 'Подходят JPG, PNG, WebP, GIF, MP4, WebM и MOV');
    const id = crypto.randomBytes(8).toString('hex') + '.' + ext;
    try { if (cloud) await cloud.put('media/' + id, f.buffer, f.mimetype); else { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, id), f.buffer); } }
    catch (err) { return bad(res, 'Файл не сохранился: ' + String(err.message || err).slice(0, 120), 502); }
    res.json({ ok: true, id, type: /^video/.test(f.mimetype) ? 'video' : 'image' });
  });

  // История версий: список, шаг назад, возврат к любой версии (текущая тоже сохраняется — можно вернуться обратно)
  app.get('/api/site/edits/history', admin, (req, res) => {
    const h = (store.load().settings || {}).siteEditsHistory || [];
    res.json({ ok: true, items: h.map(v => ({ id: v.id, at: v.at, by: v.by, what: v.what })) });
  });
  app.post('/api/site/edits/restore', admin, (req, res) => {
    const { d, e, prev } = load(); const h = d.settings.siteEditsHistory || [];
    const id = String((req.body || {}).id || ''), v = id === 'last' ? h[0] : h.find(x => x.id === id);
    if (!v) return bad(res, 'Нет более ранней версии', 404);
    let data; try { data = JSON.parse(v.data); } catch { return bad(res, 'Версия повреждена'); }
    if (id === 'last') { d.settings.siteEditsHistory = h.slice(1); d.settings.siteEdits = data; store.save(d); return res.json({ ok: true }); }
    mark(req, 'Возврат к версии от ' + new Date(v.at).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' })); save(d, data, prev); void e;
    res.json({ ok: true });
  });

  // скрыть или вернуть блок
  app.post('/api/site/edits/hide', admin, (req, res) => {
    const key = String((req.body || {}).key || ''); if (!KEY.test(key)) return bad(res, 'Не удалось определить место на странице');
    const { d, e, prev } = load(); mark(req, req.body.show ? 'Блок показан' : 'Блок скрыт'); e.hidden = e.hidden.filter(k => k !== key); if (!req.body.show) e.hidden.push(key);
    save(d, e, prev); res.json({ ok: true });
  });

  // фото, GIF или видео до/после выбранного блока
  app.post('/api/site/edits/media', admin, up ? up.single('file') : (q, r, n) => n(), async (req, res) => {
    const b = req.body || {}, key = String(b.key || ''), pos = b.pos === 'before' ? 'before' : 'after';
    if (!KEY.test(key)) return bad(res, 'Не удалось определить место на странице');
    const f = req.file; if (!f || !f.buffer || !f.buffer.length) return bad(res, 'Выберите файл');
    const ext = TYPES[f.mimetype]; if (!ext || !matches(ext,f.buffer)) return bad(res, 'Подходят JPG, PNG, WebP, GIF, MP4, WebM и MOV');
    const id = crypto.randomBytes(8).toString('hex') + '.' + ext;
    try {
      if (cloud) await cloud.put('media/' + id, f.buffer, f.mimetype);
      else { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, id), f.buffer); }
    } catch (err) { return bad(res, 'Файл не сохранился: ' + String(err.message || err).slice(0, 120), 502); }
    const { d, e, prev } = load();
    if(req.headers&&req.headers['x-site-version']!==revision(prev))return bad(res,'Версия изменилась, обновите страницу',409);
    mark(req, 'Фото или видео');
    const item = { id, key, pos, type: /^video/.test(f.mimetype) ? 'video' : 'image', alt: clean(b.alt).slice(0, 200), width: Math.min(100, Math.max(20, Number(b.width) || 100)), at: new Date().toISOString() };
    e.media.push(item); save(d, e, prev); res.json({ ok: true, item });
  });

  app.post('/api/site/edits/media/:id', admin, (req, res) => {
    const { d, e, prev } = load(); mark(req, 'Фото или видео'); const m = e.media.find(x => x.id === req.params.id); if (!m) return bad(res, 'Не найдено', 404);
    const b = req.body || {};
    if (b.remove) { e.media = e.media.filter(x => x !== m); save(d, e, prev); /* Файл нужен для восстановления сохранённых версий. */ return res.json({ ok: true }); }
    if (b.width != null) m.width = Math.min(100, Math.max(20, Number(b.width) || 100));
    if (b.alt != null) m.alt = clean(b.alt).slice(0, 200);
    save(d, e, prev); res.json({ ok: true, item: m });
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

