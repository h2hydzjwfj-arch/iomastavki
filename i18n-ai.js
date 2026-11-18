'use strict';
// Перевод всего, что не покрыто словарями: надписи интерфейса и ответы робота. Переводит подключённая нейросеть,
// переводы кэшируются в базе (settings.i18nCache) — каждая строка переводится один раз и дальше отдаётся мгновенно.
const NAMES = { en: 'English', zh: 'Simplified Chinese', de: 'German', fr: 'French', tr: 'Turkish' };
const MAX_CACHE = 30000;

const PROMPT = lang => `You translate the user interface and messages of a B2B logistics website (freight from China and Asia to Russia: rail, sea, air, truck, customs clearance) from Russian into ${NAMES[lang]}.
Rules:
- Translate every string completely: no Russian words or Cyrillic letters may remain.
- Keep numbers, amounts, dates, currency signs, units (kg, m³, km), codes (HS / ТН ВЭД codes, container and B/L numbers), e-mails, URLs and line breaks exactly as they are.
- Company names in quotes (ООО «…») — transliterate into Latin letters; Russian legal forms: ООО → LLC, ИП → Sole proprietor.
- Russian logistics and customs terms without a direct equivalent: use the term accepted internationally in English (e.g. ЭТрН → e-CMR, УПД → UPD (universal transfer document), ДС/СС → EAEU Declaration/Certificate of Conformity, Честный знак → Chestny ZNAK labelling).
- Short, business tone, same meaning; do not add or omit facts.
Return ONLY a JSON object: {"<original string>": "<translation>", ...} with exactly the keys you were given.`;

function make(store, ai) {
  const cacheOf = lang => { const d = store.load(); d.settings = d.settings || {}; const c = d.settings.i18nCache = d.settings.i18nCache || {}; return c[lang] = c[lang] || {}; };
  function save(lang, map) {
    const d = store.load(); d.settings = d.settings || {}; const all = d.settings.i18nCache = d.settings.i18nCache || {}; const c = all[lang] = all[lang] || {};
    Object.assign(c, map); const keys = Object.keys(c); if (keys.length > MAX_CACHE) for (const k of keys.slice(0, keys.length - MAX_CACHE)) delete c[k];
    store.save(d);
  }
  // items: массив русских строк → { строка: перевод }
  async function translate(lang, items, opt = {}) {
    if (!NAMES[lang]) return {};
    const src = [...new Set((items || []).map(x => String(x || '').trim()).filter(x => x && /[А-Яа-яЁё]/.test(x)))].slice(0, opt.max || 60);
    const c = cacheOf(lang), out = {}, need = [];
    for (const s of src) { if (c[s]) out[s] = c[s]; else need.push(s); }
    if (!need.length) return out;
    if (!ai || !ai.enabled()) return out;
    for (let i = 0; i < need.length; i += 30) {
      const part = need.slice(i, i + 30);
      let raw = '';
      try { raw = await ai.run([{ role: 'system', content: PROMPT(lang) }, { role: 'user', content: JSON.stringify(part) }], { maxTokens: 4000, timeoutMs: opt.timeoutMs || 45000, fast: true }); } catch { continue; }
      const m = String(raw || '').match(/\{[\s\S]*\}/); if (!m) continue;
      let j = null; try { j = JSON.parse(m[0]); } catch { continue; }
      const got = {};
      for (const s of part) { const t = j[s]; if (typeof t === 'string' && t.trim() && !/[А-Яа-яЁё]{3,}/.test(t)) got[s] = t.trim(); }
      Object.assign(out, got); if (Object.keys(got).length) save(lang, got);
    }
    return out;
  }
  // ответ робота: целиком, с сохранением строк; кнопки — отдельно
  async function reply(lang, r) {
    if (!NAMES[lang] || !r) return r;
    const lines = String(r.answer || '').split('\n'), keys = lines.filter(l => /[А-Яа-яЁё]/.test(l));
    const btns = (r.buttons || []).map(b => b.label).filter(Boolean);
    const map = await translate(lang, keys.concat(btns), { max: 200, timeoutMs: 60000 });
    const tr = s => { const k = String(s).trim(); return map[k] ? String(s).replace(k, map[k]) : s; };
    return Object.assign({}, r, { answer: lines.map(tr).join('\n'), buttons: (r.buttons || []).map(b => Object.assign({}, b, { label: tr(b.label) })) });
  }
  return { translate, reply, NAMES };
}

function setup(app, { store, ai }) {
  const T = make(store, ai), hits = new Map();
  app.post('/api/i18n', async (req, res) => {
    const lang = String((req.body || {}).lang || ''), items = Array.isArray((req.body || {}).items) ? req.body.items.slice(0, 60).map(x => String(x).slice(0, 1500)) : [];
    if (!T.NAMES[lang]) return res.status(400).json({ ok: false, error: 'Язык не поддерживается' });
    const ip = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim(), now = Date.now(), h = (hits.get(ip) || []).filter(t => now - t < 600000);
    if (h.length > 120) return res.status(429).json({ ok: false, error: 'Слишком много запросов перевода' });
    h.push(now); hits.set(ip, h);
    try { res.json({ ok: true, map: await T.translate(lang, items) }); } catch (e) { res.status(502).json({ ok: false, error: 'Перевод сейчас недоступен' }); }
  });
  return T;
}
module.exports = { make, setup, NAMES };
