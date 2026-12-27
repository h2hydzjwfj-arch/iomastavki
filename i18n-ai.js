'use strict';
// Перевод всего, что не покрыто словарями: надписи интерфейса и ответы робота. Переводит подключённая нейросеть,
// переводы кэшируются в базе (settings.i18nCache) — каждая строка переводится один раз и дальше отдаётся мгновенно.
const NAMES = { en: 'English', zh: 'Simplified Chinese', de: 'German', fr: 'French', tr: 'Turkish' };
const transport = require('./transport-text.json');
const turkish = require('./ui-tr.json');
const MAX_CACHE = 30000;

const PROMPT = (
  lang,
) => `You translate the user interface and messages of a B2B logistics website (freight from China and Asia to Russia: rail, sea, air, truck, customs clearance) from Russian into ${NAMES[lang]}.
Rules:
- Translate every string completely: no Russian words or Cyrillic letters may remain.
- Keep numbers, amounts, dates, currency signs, units (kg, m³, km), codes (HS / ТН ВЭД codes, container and B/L numbers), e-mails, URLs and line breaks exactly as they are.
- Company names in quotes (ООО «…») — transliterate into Latin letters; Russian legal forms: ООО → LLC, ИП → Sole proprietor.
- Russian logistics and customs terms without a direct equivalent: use the term accepted internationally in English (e.g. ЭТрН → e-CMR, УПД → UPD (universal transfer document), ДС/СС → EAEU Declaration/Certificate of Conformity, Честный знак → Chestny ZNAK labelling).
- Short, business tone, same meaning; do not add or omit facts.
Return ONLY a JSON object: {"<original string>": "<translation>", ...} with exactly the keys you were given.`;

function make(store, ai) {
  const cacheOf = (lang) => {
    const d = store.load();
    d.settings = d.settings || {};
    const c = (d.settings.i18nCache = d.settings.i18nCache || {});
    return (c[lang] = c[lang] || {});
  };
  function save(lang, map) {
    const d = store.load();
    d.settings = d.settings || {};
    const all = (d.settings.i18nCache = d.settings.i18nCache || {});
    const c = (all[lang] = all[lang] || {});
    Object.assign(c, map);
    const keys = Object.keys(c);
    if (keys.length > MAX_CACHE) for (const k of keys.slice(0, keys.length - MAX_CACHE)) delete c[k];
    store.save(d);
  }
  // items: массив русских строк → { строка: перевод }
  async function translate(lang, items, opt = {}) {
    if (!Object.hasOwn(NAMES, lang)) return {};
    const src = [
      ...new Set((items || []).map((x) => String(x || '').trim()).filter((x) => x && /[А-Яа-яЁё]/.test(x))),
    ].slice(0, opt.max || 60);
    const c = cacheOf(lang),
      out = {},
      need = [];
    for (const s of src) {
      if (c[s]) out[s] = c[s];
      else need.push(s);
    }
    if (!need.length) return out;
    if (!ai || !ai.enabled()) return out;
    for (let i = 0; i < need.length; i += 30) {
      const part = need.slice(i, i + 30);
      let raw = '';
      try {
        raw = await ai.run(
          [
            { role: 'system', content: PROMPT(lang) },
            { role: 'user', content: JSON.stringify(part) },
          ],
          { maxTokens: 4000, timeoutMs: opt.timeoutMs || 45000, fast: true },
        );
      } catch {
        continue;
      }
      const m = String(raw || '').match(/\{[\s\S]*\}/);
      if (!m) continue;
      let j = null;
      try {
        j = JSON.parse(m[0]);
      } catch {
        continue;
      }
      const got = {};
      for (const s of part) {
        const t = j[s];
        if (typeof t === 'string' && t.trim() && !/[А-Яа-яЁё]{3,}/.test(t)) got[s] = t.trim();
      }
      Object.assign(out, got);
      // в общий кэш базы — только то, что разрешено (строки сайта); переписка робота и прочее чужое не сохраняется
      const keep = {};
      for (const k of Object.keys(got)) if (!opt.keep || opt.keep(k)) keep[k] = got[k];
      if (Object.keys(keep).length) save(lang, keep);
    }
    return out;
  }
  // ответ робота: целиком, с сохранением строк; кнопки — отдельно
  async function reply(lang, r) {
    if (!Object.hasOwn(NAMES, lang) || !r) return r;
    const lines = String(r.answer || '').split('\n'),
      keys = lines.filter((l) => /[А-Яа-яЁё]/.test(l));
    const btns = (r.buttons || []).map((b) => b.label).filter(Boolean);
    const map = await translate(lang, keys.concat(btns), { max: 200, timeoutMs: 60000, keep: () => false });
    const tr = (s) => {
      const k = String(s).trim();
      return map[k] ? String(s).replace(k, map[k]) : s;
    };
    return Object.assign({}, r, {
      answer: lines.map(tr).join('\n'),
      buttons: (r.buttons || []).map((b) => Object.assign({}, b, { label: tr(b.label) })),
    });
  }
  return { translate, reply, NAMES };
}

// Строки сайта для заранее готового словаря: только из публичной разметки и клиентских скриптов (без CRM и служебного),
// чтобы в общий словарь не попадали ответы робота и данные клиентов.
const PUBLIC_JS = ['site.js', 'shell.js'];
const CY = /[А-Яа-яЁё]/;
function clean(x) {
  return String(x)
    .replace(/\\n/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&laquo;/g, '«')
    .replace(/&raquo;/g, '»')
    .replace(/&mdash;/g, '—')
    .replace(/\s+/g, ' ')
    .trim();
}
function siteStrings(html, jsTexts) {
  const out = new Set(),
    add = (x) => {
      const t = clean(x);
      if (t && CY.test(t) && t.length <= 400 && !/[{}`$;=]|\b(function|return|var)\b/.test(t)) out.add(t);
    };
  const h = String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '');
  for (const m of h.matchAll(/>([^<>]+)</g)) add(m[1]);
  for (const m of h.matchAll(/\s(?:placeholder|title|aria-label|data-tip|data-tip-t)="([^"]+)"/g)) add(m[1]);
  for (const js of jsTexts || [])
    for (const m of String(js).matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g)) {
      const lit = (m[1] != null ? m[1] : m[2]) || '';
      if (!CY.test(lit)) continue;
      for (const part of lit.replace(/\\'/g, "'").split(/<[^>]*>/)) add(part);
    }
  return [...out];
}

function setup(app, { store, ai, siteText, seed = {}, staffSeed = {}, isStaff, published }) {
  const T = make(store, ai),
    hits = new Map();
  const safe = (k) => typeof k === 'string' && CY.test(k) && !require('./private-contacts').contains(k);
  let warming = false;
  // Only versioned interface copy is seeded. User values never become dictionary keys.
  T.seed = () => {
    const db = store.load();
    db.settings ||= {};
    const cache = (db.settings.i18nCache ||= {});
    let changed = false;
    for (const [key, translations] of Object.entries({ ...seed, ...staffSeed })) {
      for (const [i, lang] of ['en', 'zh'].entries()) {
        const map = (cache[lang] ||= {});
        if (map[key] === translations[i]) continue;
        map[key] = translations[i];
        changed = true;
      }
    }
    for (const [i, lang] of ['ru', 'en', 'zh', 'tr'].entries()) {
      const map = (cache[lang] ||= {});
      const entries = Object.fromEntries(Object.entries(transport).map(([k, v]) => [k, v[i]]));
      if (lang === 'tr') Object.assign(entries, turkish);
      for (const [k, v] of Object.entries(entries)) {
        if (map[k] === v) continue;
        map[k] = v;
        changed = true;
      }
    }
    if (changed) store.save(db);
  };
  const staticCopy = new Map();
  function site(staff = false) {
    if (!staticCopy.has(staff)) {
      const t = siteText?.(staff) || {};
      const copy = siteStrings(t.html, t.js).filter((k) => safe(k) && !/https?:|@|[<>]/i.test(k));
      const labels = staff ? staffSeed : seed;
      staticCopy.set(staff, [
        ...new Set([
          ...Object.keys(transport),
          ...Object.keys(turkish),
          ...Object.keys(labels),
          ...copy.filter((k) => staff || !Object.hasOwn(staffSeed, k)),
        ]),
      ]);
    }
    return staticCopy.get(staff);
  }
  function allowed(req) {
    const path = String(req.query?.path || '').slice(0, 250);
    const articles = (published?.(path) || []).filter((k) => safe(k) && k.length <= 1500);
    return new Set([...site(), ...(isStaff?.(req) ? site(true) : []), ...articles]);
  }
  app.get('/api/i18n/dict', (req, res) => {
    const lang = String(req.query.lang || '');
    if (!Object.hasOwn(T.NAMES, lang))
      return res.status(400).json({ ok: false, error: 'Язык не поддерживается' });
    const c = store.load().settings?.i18nCache?.[lang] || {},
      map = {},
      missing = [];
    for (const k of allowed(req)) {
      if (c[k] && !require('./private-contacts').contains(c[k])) map[k] = c[k];
      else missing.push(k);
    }
    res.set('Cache-Control', 'private, no-store');
    res.json({
      ok: true,
      lang,
      total: Object.keys(map).length + missing.length,
      canTranslate: !!ai?.enabled(),
      map,
      missing: ai?.enabled() ? missing : [],
    });
  });
  // фоновой прогрев: переводим весь сайт заранее, порциями, и храним в базе
  async function warm() {
    if (warming || !ai || !ai.enabled()) return;
    warming = true;
    try {
      for (const lang of ['en', 'zh', 'tr']) {
        const d = store.load(),
          c = ((d.settings || {}).i18nCache || {})[lang] || {},
          need = site().filter((k) => !c[k]);
        for (let i = 0; i < need.length; i += 60) {
          await T.translate(lang, need.slice(i, i + 60), { max: 60, timeoutMs: 60000 });
          await new Promise((r) => setTimeout(r, 1500));
        }
      }
    } catch {
    } finally {
      warming = false;
    }
  }
  if (!process.env.IOMA_NO_SEED) {
    setTimeout(warm, 90 * 1000).unref?.();
    setInterval(warm, 12 * 3600 * 1000).unref?.();
  }
  T.warm = warm;
  T.site = site;
  app.post('/api/i18n', async (req, res) => {
    const lang = String((req.body || {}).lang || ''),
      items = Array.isArray((req.body || {}).items)
        ? req.body.items.slice(0, 60).map((x) => String(x).slice(0, 1500))
        : [];
    if (!Object.hasOwn(T.NAMES, lang))
      return res.status(400).json({ ok: false, error: 'Язык не поддерживается' });
    const ip = String(req.headers['x-forwarded-for'] || req.ip || '')
        .split(',')[0]
        .trim(),
      now = Date.now(),
      h = (hits.get(ip) || []).filter((t) => now - t < 600000);
    if (h.length > 120) return res.status(429).json({ ok: false, error: 'Слишком много запросов перевода' });
    h.push(now);
    hits.set(ip, h);
    const keys = allowed(req);
    try {
      const map = await T.translate(
        lang,
        items.filter((key) => keys.has(key)),
        { timeoutMs: 20000 },
      );
      for (const [k, v] of Object.entries(map)) if (require('./private-contacts').contains(v)) delete map[k];
      res.json({ ok: true, map });
    } catch {
      res.status(503).json({ ok: false, error: 'Перевод временно недоступен' });
    }
  });
  return T;
}
module.exports = { make, setup, NAMES, siteStrings, PUBLIC_JS };
