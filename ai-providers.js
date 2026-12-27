'use strict';
const RES = require('./resilience');

// Единственный режим: бесплатные модели. Все платные API, даже если их ключи
// случайно остались в Environment, полностью исключены из allowlist.
const PROVIDERS = {
  openrouter: { env: ['OPENROUTER_API_KEY'], label: 'OpenRouter Free', url: 'https://openrouter.ai/api/v1/chat/completions', model: 'openrouter/free', files: false, images: true },
  groq: { env: ['GROQ_API_KEY'], label: 'Groq Free', freeFlag: 'GROQ_FREE_TIER_CONFIRMED', url: 'https://api.groq.com/openai/v1/chat/completions', model: 'qwen/qwen3.8-27b', files: false, images: true },
  gemini: { env: ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_AI_API_KEY'], label: 'Gemini Free', freeFlag: 'GEMINI_FREE_TIER_CONFIRMED', model: 'gemini-3.5-flash-lite', files: true, images: true },
};
const DEFAULT_ORDER = ['openrouter', 'groq', 'gemini'];
const VISION_ORDER = ['openrouter', 'groq', 'gemini'];
const breakers = Object.create(null), PARKED = Object.create(null);
const br = id => breakers[id] || (breakers[id] = RES.breaker({ limit: 3, coolMs: 120000 }));
const keyOf = id => { const p = PROVIDERS[id]; if (!p) return ''; for (const e of p.env) if (process.env[e]?.trim()) return process.env[e].trim(); return ''; };
const confirmed = id => !PROVIDERS[id].freeFlag || process.env[PROVIDERS[id].freeFlag] === '1';
const configured = id => !!keyOf(id) && confirmed(id);
const unavailableReason = id => !keyOf(id) ? 'ключ не задан' : !confirmed(id) ? 'тариф Free не подтверждён' : '';
function order() {
  const custom = String(process.env.AI_FREE_ORDER || '').split(/[,;\s]+/).map(x => x.trim().toLowerCase()).filter(x => PROVIDERS[x]);
  return [...new Set([...custom, ...DEFAULT_ORDER])].filter(configured);
}
function providers() {
  return Object.keys(PROVIDERS).map(id => {
    const parked = Number(PARKED[id] || 0);
    return { id, label: PROVIDERS[id].label, files: PROVIDERS[id].files, images: PROVIDERS[id].images,
      configured: configured(id), available: configured(id) && parked <= Date.now() && br(id).allow(),
      state: parked > Date.now() ? 'quota_wait' : br(id).state(),
      parkedUntil: parked > Date.now() ? new Date(parked).toISOString() : '', info: unavailableReason(id) };
  });
}
const parts = input => (Array.isArray(input) ? input : [{ role: 'user', content: String(input || '') }]).map(m => ({
  role: m.role === 'assistant' ? 'assistant' : m.role === 'system' ? 'system' : 'user',
  content: typeof m.content === 'string' ? [{ type: 'input_text', text: m.content }] : (m.content || [])
}));
const hasFiles = input => parts(input).some(m => m.content.some(c => c.type === 'input_file'));
const hasImages = input => parts(input).some(m => m.content.some(c => c.type === 'input_image'));
const hasBinary = input => hasFiles(input) || hasImages(input);
const dataUrl = u => { const m = /^data:([^;]+);base64,(.*)$/s.exec(String(u || '')); return m ? { mime: m[1], b64: m[2] } : null; };
function seconds(value) {
  const s = String(value || '').trim(); if (!s) return 0;
  if (/^\d+(?:\.\d+)?$/.test(s)) return Number(s);
  const d = Date.parse(s); if (Number.isFinite(d)) return Math.max(0, (d - Date.now()) / 1000);
  let total = 0, m, found = false; const re = /(\d+(?:\.\d+)?)\s*(h|hr|hours?|m|min|minutes?|s|sec|seconds?)/gi;
  while ((m = re.exec(s))) { found = true; const u = m[2].toLowerCase(); total += Number(m[1]) * (u[0] === 'h' ? 3600 : u[0] === 'm' ? 60 : 1); }
  return found ? total : 0;
}
function utcReset() { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 30); }
function cooldownMs(id, e) {
  const h = name => e && e.headers && typeof e.headers.get === 'function' ? e.headers.get(name) : '';
  const wait = seconds(h('retry-after')) || (e.status===429 ? seconds(h('x-ratelimit-reset-requests')) || seconds(h('x-ratelimit-reset-tokens')) : 0);
  if (wait > 0) return Math.min(Math.max(wait * 1000, 15000), 86400000);
  const msg = String(e && e.message || '').toLowerCase();
  if (/per[_ -]?day|daily|requestsperday|requests_per_day|free[_ -]?tier[_ -]?(requests|quota)|day limit|daily quota|free.*(usage|quota|limit)/i.test(msg) ||
      (id === 'openrouter' && (e.status === 402 || e.status === 429))) return Math.max(60000, utcReset() - Date.now());
  if (e.status === 429) return 120000;
  if (e.status === 402) return Math.max(60000, utcReset() - Date.now());
  if (e.status === 503 || e.status === 529) return 60000;
  return 0;
}
async function post(url, headers, body, ms) {
  const r = await fetch(url, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers), body: JSON.stringify(body), signal: AbortSignal.timeout(ms) });
  const raw = await r.text(); let d = {}; try { d = JSON.parse(raw)||{}; } catch {}
  if (!r.ok) {
    const message = d.error?.message || d.message || 'HTTP ' + r.status;
    throw Object.assign(new Error(String(message).slice(0, 500)), { status: r.status, headers: r.headers, payload: d });
  }
  return d;
}
async function gemini(key, input, opt) {
  const ms = parts(input), system = ms.filter(m => m.role === 'system').map(m => m.content.map(c => c.text || '').join('\n')).join('\n\n');
  const contents = ms.filter(m => m.role !== 'system').map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: m.content.map(c => {
      const raw = c.type === 'input_image' ? c.image_url : c.type === 'input_file' ? c.file_data : '';
      const data = raw ? dataUrl(raw) : null;
      return data ? { inline_data: { mime_type: data.mime, data: data.b64 } } : { text: String(c.text || '') };
    })
  }));
  const d = await post('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(PROVIDERS.gemini.model) + ':generateContent',
    { 'x-goog-api-key': key }, Object.assign({ contents, generationConfig: { maxOutputTokens: opt.maxTokens || 3000 } },
      system ? { systemInstruction: { parts: [{ text: system }] } } : {}), opt.ms);
  return ((((d.candidates || [])[0] || {}).content || {}).parts || []).map(p => p.text || '').join('').trim();
}
function compatMessages(input, imageAllowed) {
  return parts(input).map(m => ({
    role: m.role,
    content: m.role === 'system' ? m.content.map(c => c.text || '').join('\n\n') : m.content.map(c => {
      if (c.type === 'input_image' && imageAllowed) return { type: 'image_url', image_url: { url: c.image_url } };
      return { type: 'text', text: String(c.text || '') };
    })
  }));
}
async function compatible(id, key, input, opt) {
  const p = PROVIDERS[id], url = p.url;
  const body = { model: p.model, max_tokens: opt.maxTokens || 3000, messages: compatMessages(input, p.images) };
  const d = await post(url, { Authorization: 'Bearer ' + key }, body, opt.ms);
  return String((((d.choices || [])[0] || {}).message || {}).content || '').trim();
}
function make() {
  const enabled = () => order().length > 0;
  const run = async (input, opt = {}) => {
    const privacy=require('./private-contacts');
    const visible=JSON.stringify(input,(key,value)=>['image_url','file_data','data'].includes(key)&&typeof value==='string'&&value.startsWith('data:')?'':value);
    if(!privacy.allowsModel(visible))throw Error('Закрытые сведения исключены из обработки.');
    const deadline = Date.now() + (opt.timeoutMs || 90000), image = hasImages(input), file = hasFiles(input), binary = image || file;
    const tried = [], ids = order().slice();
    if (binary) {
      const rank = image && !file ? VISION_ORDER : ['gemini'];
      ids.sort((a, b) => (rank.indexOf(a) < 0 ? 99 : rank.indexOf(a)) - (rank.indexOf(b) < 0 ? 99 : rank.indexOf(b)));
    }
    for (const id of ids) {
      if (!configured(id)) continue;
      const p = PROVIDERS[id], parked = Number(PARKED[id] || 0);
      if (parked > Date.now()) { tried.push(p.label + ': бесплатная квота ожидает сброса'); continue; }
      if (!br(id).allow()) { tried.push(p.label + ': временно недоступен после ошибок'); continue; }
      if (file && !p.files) { tried.push(p.label + ': не принимает этот тип файла'); continue; }
      if (image && !p.images) { tried.push(p.label + ': не поддерживает изображения'); continue; }
      const left = deadline - Date.now(); if (left < 1500) break;
      try {
        const answer = id === 'gemini'
          ? await gemini(keyOf(id), input, { maxTokens: opt.maxTokens, ms: Math.min(left, 45000) })
          : await compatible(id, keyOf(id), input, { maxTokens: opt.maxTokens, ms: Math.min(left, opt.fast ? 12000 : 45000) });
        if (!privacy.allowsModel(answer)) throw Error('Закрытые сведения исключены из ответа.');
        if (!answer) throw new Error('пустой ответ');
        br(id).success(); run.last = p.label; return answer;
      } catch (e) {
        const pause = cooldownMs(id, e); if (pause) PARKED[id] = Date.now() + pause;
        const reason=({401:'проверьте ключ',403:'нет доступа к модели',404:'модель недоступна',429:'лимит запросов',402:'исчерпана бесплатная квота'})[e.status]||
          (e.name==='TimeoutError'?'истекло время ожидания':'не удалось получить ответ');
        br(id).failure({status:e.status,error:reason});
        tried.push(p.label+' — '+reason);
      }
    }
    const message = binary
      ? 'Нет доступной бесплатной модели, которая принимает этот файл. ' + (tried.length ? tried.join('; ') + '. ' : '') + 'Для PDF требуется активный Gemini Free; для фото также доступен OpenRouter Free.'
      : tried.length ? 'Сейчас нет доступной бесплатной нейросети: ' + tried.join('; ')
        : 'Не подключён ни один бесплатный ИИ-провайдер. Платные API IOMASTAVKA не использует.';
    throw Object.assign(new Error(message), { status: 503 });
  };
  const probe = async () => providers().map(p => ({ id: p.id, label: p.label, ok: p.configured && p.available,
    info: p.info || (p.available ? 'ключ задан, соединение не проверялось' : p.state === 'quota_wait' ? 'ожидает сброса бесплатной квоты' : 'временно недоступен') }));
  return { enabled, providers, run, probe, state: () => ({ providers: providers() }) };
}
module.exports = { make, PROVIDERS, order, hasBinary, DEFAULT_ORDER, VISION_ORDER };
