'use strict';
// Поиск по официальным источникам ВЭД через Tavily (TAVILY_API_KEY в Render): ФТС, ЕЭК, Альта-Софт.
// Вместо платного встроенного поиска OpenAI. Ключ только на сервере. Без ключа — пустой результат, без ошибок.
const VED_DOMAINS = ['customs.gov.ru', 'eec.eaeunion.org', 'alta.ru'];
const enabled = () => !!process.env.TAVILY_API_KEY && process.env.TAVILY_FREE_TIER_CONFIRMED === '1';

async function search(query, opt = {}) {
  const key = process.env.TAVILY_API_KEY; if (!enabled() || !key || !String(query || '').trim()) return [];
  const body = { query: String(query).slice(0, 400), search_depth: opt.depth || 'basic', max_results: Math.min(10, opt.max || 6), include_answer: false,
    include_domains: opt.domains === null ? undefined : (opt.domains || VED_DOMAINS) };
  if (opt.days) { body.topic = 'news'; body.days = opt.days; }
  try {
    const r = await fetch('https://api.tavily.com/search', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify(body), signal: AbortSignal.timeout(opt.ms || 12000) });
    if (!r.ok) return [];
    const d = await r.json();
    return (d.results || []).map(x => ({ title: String(x.title || '').slice(0, 300), url: String(x.url || ''), content: String(x.content || '').slice(0, 1500), date: x.published_date || '' })).filter(x => x.url);
  } catch { return []; }
}
// текст для промпта: источники с адресами
const asContext = list => list.map((x, i) => `[${i + 1}] ${x.title}\n${x.url}\n${x.content}`).join('\n\n');

module.exports = { search, asContext, enabled, VED_DOMAINS };
