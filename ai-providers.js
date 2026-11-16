'use strict';
// Цепочка нейросетей: если у первой кончился лимит/баланс или она не отвечает — запрос уходит следующей.
// Ключи задаются только в Render → Environment (в коде и в браузере их нет). Порядок можно задать AI_ORDER=openai,anthropic,gemini,…
// Вход — в формате OpenAI Responses: [{ role, content: [{type:'input_text'|'input_image'|'input_file', …}] }].

const RES = require('./resilience');

const PROVIDERS = {
  gemini: { env: ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_AI_API_KEY'], files: true, label: 'Gemini' },
  openai: { env: ['OPENAI_API_KEY'], files: true, label: 'OpenAI' },
  anthropic: { env: ['ANTHROPIC_API_KEY', 'CLAUDE_API_KEY'], files: true, label: 'Claude' },
  groq: { env: ['GROQ_API_KEY'], files: false, label: 'Groq', url: 'https://api.groq.com/openai/v1/chat/completions', model: 'GROQ_MODEL', def: ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile'], images: true, vision: 'GROQ_VISION_MODEL', visionDef: ['qwen/qwen3.8-27b', 'qwen/qwen3.6-27b', 'meta-llama/llama-4-scout-17b-16e-instruct'] },
  deepseek: { env: ['DEEPSEEK_API_KEY', 'DEEPSEAK_API_KEY'], files: false, label: 'DeepSeek', url: 'https://api.deepseek.com/chat/completions', model: 'DEEPSEEK_MODEL', def: 'deepseek-chat' },
  openrouter: { env: ['OPENROUTER_API_KEY'], files: false, label: 'OpenRouter', url: 'https://openrouter.ai/api/v1/chat/completions', model: 'OPENROUTER_MODEL', def: 'openrouter/auto' },
  mistral: { env: ['MISTRAL_API_KEY'], files: false, label: 'Mistral', url: 'https://api.mistral.ai/v1/chat/completions', model: 'MISTRAL_MODEL', def: 'mistral-large-latest' },
  yandex: { env: ['YANDEX_API_KEY'], files: false, label: 'YandexGPT' },
  gigachat: { env: ['GIGACHAT_API_KEY'], files: false, label: 'GigaChat' }
};
const breakers = {};
const keyOf = id => { for (const e of PROVIDERS[id].env) if (process.env[e]) return process.env[e]; return ''; };
function order() {
  const custom = String(process.env.AI_ORDER || '').split(/[,\s]+/).map(s => s.trim().toLowerCase()).filter(id => PROVIDERS[id]);
  const all = [...new Set([...custom, ...Object.keys(PROVIDERS)])];
  return all.filter(id => keyOf(id) && !(id === 'yandex' && !process.env.YANDEX_FOLDER_ID) && id !== 'gigachat');
}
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
    const models = [...new Set([process.env.GEMINI_MODEL, 'gemini-flash-latest', 'gemini-flash-lite-latest'].filter(Boolean))];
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
  const models = [...new Set(img ? [process.env[P.vision]].concat(P.visionDef) : [process.env[P.model]].concat(P.def))].filter(Boolean); let last;
  const messages = img ? parts(input).map(m => ({ role: m.role, content: m.role === 'system' ? m.content.map(c => c.text || '').join('\n') : m.content.map(c => c.type === 'input_image' ? { type: 'image_url', image_url: { url: c.image_url } } : { type: 'text', text: String(c.text || '') }) })) : textOnly(input);
  for (const model of models) {
    try {
      const d = await post(P.url, { Authorization: 'Bearer ' + key }, { model, max_tokens: o.maxTokens || 4000, messages }, o.ms);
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
    const deadline = Date.now() + (opt.timeoutMs || 120000), bin = hasBinary(input), tried = [];
    for (const id of order()) {
      const b = br(id); if (!b.allow()) { tried.push(PROVIDERS[id].label + ': отдыхает после ошибок'); continue; }
      if (bin && !PROVIDERS[id].files && !(PROVIDERS[id].images && !hasPdf(input))) { tried.push(PROVIDERS[id].label + ': не читает ' + (hasPdf(input) ? 'PDF' : 'файлы')); continue; }
      const left = deadline - Date.now(); if (left < 2000) break;
      try {
        let text;
        if (id === 'openai') { if (!openai) continue; text = await openai(input, { maxTokens: opt.maxTokens, timeoutMs: Math.min(left, 90000) }); }
        else if (CALL[id]) text = await CALL[id](keyOf(id), input, { maxTokens: opt.maxTokens, ms: Math.min(left, 90000) });
        else text = await compat(id, keyOf(id), input, { maxTokens: opt.maxTokens, ms: Math.min(left, 90000) });
        if (!text) throw new Error('пустой ответ');
        b.success(); run.last = PROVIDERS[id].label; return text;
      } catch (e) { b.failure({ status: e.status, error: String(e.message || e).slice(0, 200) }); tried.push(PROVIDERS[id].label + ': ' + String(e.message || e).slice(0, 120)); }
    }
    throw Object.assign(new Error(tried.length ? 'Ни одна нейросеть не ответила — ' + tried.join('; ') : 'Нет ключей ИИ в Render'), { status: 503 });
  }
  return { enabled, providers, run, state: () => ({ providers: providers() }) };
}

module.exports = { make, PROVIDERS, order, hasBinary };
