'use strict';
// Цепочка нейросетей: если у первой кончился лимит/баланс или она не отвечает — запрос уходит следующей.
// Ключи задаются только в Render → Environment (в коде и в браузере их нет). Порядок можно задать AI_ORDER=openai,anthropic,gemini,…
// Вход — в формате OpenAI Responses: [{ role, content: [{type:'input_text'|'input_image'|'input_file', …}] }].

const RES = require('./resilience');

const PROVIDERS = {
  gemini: { env: ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_AI_API_KEY'], files: true, label: 'Gemini' },
  openai: { env: ['OPENAI_API_KEY'], files: true, label: 'OpenAI' },
  anthropic: { env: ['ANTHROPIC_API_KEY', 'CLAUDE_API_KEY'], files: true, label: 'Claude' },
  groq: { env: ['GROQ_API_KEY'], files: false, label: 'Groq', url: 'https://api.groq.com/openai/v1/chat/completions', model: 'GROQ_MODEL', def: ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b'], images: true, vision: 'GROQ_VISION_MODEL', visionDef: ['qwen/qwen3.8-27b', 'qwen/qwen3.6-27b', 'meta-llama/llama-4-scout-17b-16e-instruct'] },
  deepseek: { env: ['DEEPSEEK_API_KEY', 'DEEPSEAK_API_KEY'], files: false, label: 'DeepSeek', url: 'https://api.deepseek.com/chat/completions', model: 'DEEPSEEK_MODEL', def: 'deepseek-chat', deep: 'deepseek-reasoner' },
  // бесплатный пул OpenRouter (работает из РФ): модели «:free»; фото — бесплатные модели со зрением
  openrouter: { env: ['OPENROUTER_API_KEY'], files: false, label: 'OpenRouter', url: 'https://openrouter.ai/api/v1/chat/completions', model: 'OPENROUTER_MODEL', def: ['openrouter/free', 'deepseek/deepseek-chat-v3-0324:free', 'qwen/qwen3-235b-a22b:free', 'meta-llama/llama-3.3-70b-instruct:free'], images: true, vision: 'OPENROUTER_VISION_MODEL', visionDef: ['qwen/qwen2.5-vl-72b-instruct:free', 'google/gemini-2.0-flash-exp:free', 'meta-llama/llama-4-maverick:free'] },
  mistral: { env: ['MISTRAL_API_KEY'], files: false, label: 'Mistral', url: 'https://api.mistral.ai/v1/chat/completions', model: 'MISTRAL_MODEL', def: ['mistral-small-latest', 'mistral-large-latest'] },
  cerebras: { env: ['CEREBRAS_API_KEY'], files: false, label: 'Cerebras', url: 'https://api.cerebras.ai/v1/chat/completions', model: 'CEREBRAS_MODEL', def: ['gpt-oss-120b', 'llama-3.3-70b'] },
  zai: { env: ['ZAI_API_KEY', 'GLM_API_KEY'], files: false, label: 'GLM', url: 'https://api.z.ai/api/paas/v4/chat/completions', model: 'ZAI_MODEL', def: ['glm-4-flash', 'glm-4.7-flash', 'glm-4.5-flash'] },
  cohere: { env: ['COHERE_API_KEY'], files: false, label: 'Cohere', url: 'https://api.cohere.ai/compatibility/v1/chat/completions', model: 'COHERE_MODEL', def: ['command-a-03-2025'] },
  nvidia: { env: ['NVIDIA_API_KEY'], files: false, label: 'NVIDIA', url: 'https://integrate.api.nvidia.com/v1/chat/completions', model: 'NVIDIA_MODEL', def: ['meta/llama-3.3-70b-instruct'] },
  cloudflare: { env: ['CLOUDFLARE_API_TOKEN'], files: false, label: 'Cloudflare AI', model: 'CLOUDFLARE_MODEL', def: ['@cf/meta/llama-3.3-70b-instruct-fp8-fast'] },
  yandex: { env: ['YANDEX_API_KEY'], files: false, label: 'YandexGPT' },
  gigachat: { env: ['GIGACHAT_API_KEY'], files: false, label: 'GigaChat' }
};
const breakers = {};
const keyOf = id => { for (const e of PROVIDERS[id].env) if (process.env[e]) return process.env[e]; return ''; };
// Порядок по умолчанию (ТЗ): сначала бесплатные, работающие из РФ без VPN; затем бесплатные зарубежные; DeepSeek — платный резерв, последним.
const DEFAULT_ORDER = ['gemini', 'groq', 'openai', 'deepseek', 'openrouter', 'cloudflare', 'zai', 'mistral', 'cerebras', 'nvidia', 'cohere', 'yandex', 'anthropic']; // ТЗ 19.11.2026: Gemini → Groq → DeepSeek → прочие бесплатные; OpenAI — финальный резерв
// Фото и сканы: модели со зрением
const VISION_ORDER = ['gemini', 'groq', 'openrouter', 'anthropic', 'openai'];
function order() {
  const custom = String(process.env.AI_ORDER || '').split(/[,\s]+/).map(s => s.trim().toLowerCase()).filter(id => PROVIDERS[id]);
  const all = [...new Set([...custom, ...DEFAULT_ORDER, ...Object.keys(PROVIDERS)])];
  return all.filter(id => keyOf(id) && !(id === 'yandex' && !process.env.YANDEX_FOLDER_ID) && !(id === 'cloudflare' && !process.env.CLOUDFLARE_ACCOUNT_ID) && id !== 'gigachat');
}
// быстрый режим (бот в Telegram): сначала самые быстрые, без «размышлений», короткие таймауты на каждую
const FAST = ['groq', 'cerebras', 'zai', 'mistral', 'cloudflare', 'gemini', 'openrouter', 'nvidia', 'cohere', 'openai', 'deepseek', 'anthropic', 'yandex'];
const FAST_MODELS = { groq: ['llama-3.3-70b-versatile', 'openai/gpt-oss-20b', 'openai/gpt-oss-120b'], cerebras: ['llama-3.3-70b', 'gpt-oss-120b'], mistral: ['mistral-small-latest'], zai: ['glm-4.5-flash', 'glm-4.7-flash'] };
const PARKED = {}, NO_MONEY = /insufficient[ _]balance|insufficient_quota|no credits|billing|payment required|exceeded your current quota|credit balance/i;
const br = id => breakers[id] || (breakers[id] = RES.breaker({ limit: 3, coolMs: 120000 }));

// ---- перевод входа в форматы разных API
const parts = input => (Array.isArray(input) ? input : [{ role: 'user', content: String(input || '') }]).map(m => ({ role: m.role === 'assistant' ? 'assistant' : m.role === 'system' ? 'system' : 'user',
  content: typeof m.content === 'string' ? [{ type: 'input_text', text: m.content }] : (m.content || []) }));
const hasPdf = input => parts(input).some(m => m.content.some(c => c.type === 'input_file'));
const hasBinary = input => parts(input).some(m => m.content.some(c => c.type === 'input_image' || c.type === 'input_file'));
const dataUrl = u => { const m = /^data:([^;]+);base64,(.*)$/s.exec(String(u || '')); return m ? { mime: m[1], b64: m[2] } : null; };
const textOnly = input => parts(input).map(m => ({ role: m.role, content: m.content.filter(c => c.type === 'input_text' || c.type === 'output_text').map(c => c.text).join('\n\n') }));

async function post(url, headers, body, ms) {
  const r = await fetch(url, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers), body: JSON.stringify(body), signal: AbortSignal.timeout(ms) });
  const raw = await r.text(); let d = {}; try { d = JSON.parse(raw); } catch {}
  if (!r.ok) throw Object.assign(new Error((d.error && (d.error.message || d.error)) || raw.slice(0, 300) || 'HTTP ' + r.status), { status: r.status });
  return d;
}

const CALL = {
  async anthropic(key, input, o) {
    const ms = parts(input), system = ms.filter(m => m.role === 'system').map(m => m.content.map(c => c.text).join('\n')).join('\n\n');
    const messages = ms.filter(m => m.role !== 'system').map(m => ({ role: m.role, content: m.content.map(c => {
      if (c.type === 'input_image') { const d = dataUrl(c.image_url); return d ? { type: 'image', source: { type: 'base64', media_type: d.mime, data: d.b64 } } : null; }
      if (c.type === 'input_file') { const d = dataUrl(c.file_data); return d ? { type: 'document', source: { type: 'base64', media_type: d.mime, data: d.b64 } } : null; }
      return { type: 'text', text: String(c.text || '') };
    }).filter(Boolean) }));
    const d = await post('https://api.anthropic.com/v1/messages', { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      Object.assign({ model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5', max_tokens: o.maxTokens || 4000, messages }, system ? { system } : {}), o.ms);
    return (d.content || []).map(c => c.text || '').join('').trim();
  },
  async gemini(key, input, o) {
    const ms = parts(input), sys = ms.filter(m => m.role === 'system').map(m => m.content.map(c => c.text).join('\n')).join('\n\n');
    const contents = ms.filter(m => m.role !== 'system').map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: m.content.map(c => {
      const d = c.type === 'input_image' ? dataUrl(c.image_url) : c.type === 'input_file' ? dataUrl(c.file_data) : null;
      return d ? { inline_data: { mime_type: d.mime, data: d.b64 } } : { text: String(c.text || '') };
    }) }));
    // бесплатный уровень Google: модели Flash; «-latest» — всегда актуальная, без ручной смены названий
    const models = [...new Set((o.fast ? [process.env.GEMINI_MODEL, 'gemini-2.5-flash', 'gemini-flash-lite-latest', 'gemini-flash-latest'] : [process.env.GEMINI_MODEL, 'gemini-2.5-flash', 'gemini-flash-latest', 'gemini-flash-lite-latest']).filter(Boolean))];
    let last;
    for (const model of models) {
      try {
        const d = await post('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', { 'x-goog-api-key': key },
          Object.assign({ contents, generationConfig: { maxOutputTokens: o.maxTokens || 4000 } }, sys ? { systemInstruction: { parts: [{ text: sys }] } } : {}), o.ms);
        const t = ((((d.candidates || [])[0] || {}).content || {}).parts || []).map(p => p.text || '').join('').trim();
        if (t) return t; last = new Error('пустой ответ');
      } catch (e) { last = e; if (e.status === 401 || e.status === 403 || e.status === 402) break; }
    }
    throw last;
  },
  async yandex(key, input, o) {
    const d = await post('https://llm.api.cloud.yandex.net/foundationModels/v1/completion', { Authorization: 'Api-Key ' + key },
      { modelUri: 'gpt://' + process.env.YANDEX_FOLDER_ID + '/' + (process.env.YANDEX_MODEL || 'yandexgpt/latest'), completionOptions: { maxTokens: String(o.maxTokens || 4000), temperature: 0.2 },
        messages: textOnly(input).map(m => ({ role: m.role, text: m.content })) }, o.ms);
    return (((((d.result || {}).alternatives || [])[0] || {}).message || {}).text || '').trim();
  }
};
async function compat(id, key, input, o) {
  const P = PROVIDERS[id];
  // фото — модели со зрением (у Groq есть бесплатные), текст — обычные
  const img = P.images && hasBinary(input);
  const models = [...new Set(img ? [process.env[P.vision]].concat(P.visionDef) : o.fast && FAST_MODELS[id] ? FAST_MODELS[id] : (o.complex && P.deep ? [process.env.DEEPSEEK_REASONER_MODEL || P.deep] : []).concat([process.env[P.model]], P.def))].filter(Boolean); let last;
  const url = id === 'cloudflare' ? 'https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(process.env.CLOUDFLARE_ACCOUNT_ID || '') + '/ai/v1/chat/completions' : P.url;
  const messages = img ? parts(input).map(m => ({ role: m.role, content: m.role === 'system' ? m.content.map(c => c.text || '').join('\n') : m.content.map(c => c.type === 'input_image' ? { type: 'image_url', image_url: { url: c.image_url } } : { type: 'text', text: String(c.text || '') }) })) : textOnly(input);
  for (const model of models) {
    try {
      const d = await post(url, { Authorization: 'Bearer ' + key }, { model, max_tokens: o.maxTokens || 4000, messages }, o.ms);
      const t = String((((d.choices || [])[0] || {}).message || {}).content || '').trim(); if (t) return t; last = new Error('пустой ответ');
    } catch (e) { last = e; if (e.status === 401 || e.status === 403 || e.status === 402 || (e.status === 429 && /quota|billing|insufficient|balance/i.test(e.message))) break; } // лимит в минуту у одной модели — пробуем следующую
  }
  throw last;
}

// openai — функция сервера (responsesRequest с перебором моделей), чтобы не дублировать её логику
function make({ openai } = {}) {
  const enabled = () => order().some(id => br(id).allow());
  const providers = () => order().map(id => ({ id, label: PROVIDERS[id].label, files: PROVIDERS[id].files, state: br(id).state() }));
  async function run(input, opt = {}) {
    const deadline = Date.now() + (opt.timeoutMs || 120000), bin = hasBinary(input), tried = [], fast = !!opt.fast, cap = fast ? 12000 : 90000;
    let ids = fast ? order().slice().sort((a, b) => (FAST.indexOf(a) + 1 || 99) - (FAST.indexOf(b) + 1 || 99)) : order();
    if (bin && !hasPdf(input)) { const v = String(process.env.AI_VISION_ORDER || '').split(/[,\s]+/).filter(id => PROVIDERS[id]); const vo = v.length ? v : VISION_ORDER; ids = ids.slice().sort((a, b) => (vo.indexOf(a) + 1 || 99) - (vo.indexOf(b) + 1 || 99)); }
    // сложный многостраничный документ — сразу платному резерву (если ключ вставлен), затем остальным
    if (opt.complex && ids.includes('deepseek') && !bin && !((PARKED.deepseek || 0) > Date.now()) && !keyOf('gemini') && !keyOf('groq')) ids = ['deepseek'].concat(ids.filter(x => x !== 'deepseek')); // DeepSeek первым — только если нет бесплатных ключей
    for (const id of ids) {
      if ((PARKED[id] || 0) > Date.now()) { tried.push(PROVIDERS[id].label + ': нет баланса или лимита, пропускаю'); continue; }
      const b = br(id); if (!b.allow()) { tried.push(PROVIDERS[id].label + ': отдыхает после ошибок'); continue; }
      if (bin && !PROVIDERS[id].files && !(PROVIDERS[id].images && !hasPdf(input))) { tried.push(PROVIDERS[id].label + ': не читает ' + (hasPdf(input) ? 'PDF' : 'файлы')); continue; }
      const left = deadline - Date.now(); if (left < 2000) break;
      try {
        let text;
        if (id === 'openai') { if (!openai) continue; text = await openai(input, { model: opt.model, maxTokens: opt.maxTokens, timeoutMs: Math.min(left, cap) }); }
        else if (CALL[id]) text = await CALL[id](keyOf(id), input, { maxTokens: opt.maxTokens, ms: Math.min(left, cap), fast });
        else text = await compat(id, keyOf(id), input, { maxTokens: opt.maxTokens, ms: Math.min(left, cap), fast, complex: !!opt.complex });
        if (!text) throw new Error('пустой ответ');
        b.success(); run.last = PROVIDERS[id].label; return text;
      } catch (e) { if (NO_MONEY.test(String(e.message || e)) || e.status === 402) PARKED[id] = Date.now() + 6 * 3600 * 1000; /* нулевой баланс — сразу к следующему, повтор через 6 часов */ b.failure({ status: e.status, error: String(e.message || e).slice(0, 200) }); tried.push(PROVIDERS[id].label + ': ' + String(e.message || e).slice(0, 120)); }
    }
    throw Object.assign(new Error(tried.length ? 'Ни одна нейросеть не ответила — ' + tried.join('; ') : 'Нет ключей ИИ в Render'), { status: 503 });
  }
  // самопроверка ключей: крошечный запрос к каждой нейросети с ключом; в ответе только «ок» или причина, без ключей
  async function probe(ids = ['gemini', 'groq', 'openai', 'deepseek']) {
    const out = [];
    for (const id of ids) {
      const P = PROVIDERS[id]; if (!P) continue;
      if (id === 'openai' ? !process.env.OPENAI_API_KEY : !keyOf(id)) { out.push({ id, label: P.label, ok: false, info: 'ключ не задан' }); continue; }
      const t0 = Date.now();
      try {
        const input = [{ role: 'user', content: 'Ответь одним словом: ок' }];
        let text;
        if (id === 'openai') text = openai ? await openai(input, { maxTokens: 200, timeoutMs: 20000 }) : '';
        else if (CALL[id]) text = await CALL[id](keyOf(id), input, { maxTokens: 200, ms: 20000 });
        else text = await compat(id, keyOf(id), input, { maxTokens: 200, ms: 20000 });
        out.push({ id, label: P.label, ok: !!text, info: text ? 'отвечает, ' + (Date.now() - t0) + ' мс' : 'пустой ответ' });
      } catch (e) { const m = String(e.message || e).replace(/(key|token)=[^&\s]+/gi, '$1=***').replace(/AIza[\w-]{10,}|gsk_[\w]{10,}|sk-[\w-]{10,}/g, '***').slice(0, 160); if (NO_MONEY.test(m) || e.status === 402) PARKED[id] = Date.now() + 6 * 3600 * 1000; out.push({ id, label: P.label, ok: false, info: (e.status ? 'HTTP ' + e.status + ': ' : '') + m }); }
    }
    return out;
  }
  return { enabled, providers, run, probe, state: () => ({ providers: providers() }) };
}

module.exports = { make, PROVIDERS, order, hasBinary, DEFAULT_ORDER, VISION_ORDER };
