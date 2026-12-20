'use strict';
// Новости ВЭД на своём сайте: у каждой новости — своя страница /novosti/<адрес> с текстом, написанным
// своими словами (что произошло и что это значит для импортёра), и обязательной ссылкой на первоисточник:
// издание, ссылка, дата публикации. Чужой текст целиком не копируем — это нарушает авторские права
// издания, а поисковики не показывают страницы-копии (дубли) в выдаче. Свой разбор — показывают.
const crypto = require('crypto');

const TR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
function slugOf(title, link) {
  const base = String(title || '').toLowerCase().split('').map(ch => TR[ch] != null ? TR[ch] : ch).join('')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '');
  return (base || 'novost') + '-' + crypto.createHash('sha1').update(String(link || title)).digest('hex').slice(0, 6);
}
// «Заголовок - Издание» из Google News → заголовок и издание отдельно
function splitTitle(t) { const m = String(t || '').match(/^(.*\S)\s+[-–—]\s+([^-–—]{2,60})$/); return m ? { title: m[1], outlet: m[2].trim() } : { title: String(t || ''), outlet: '' }; }

const PROMPT = `Ты — редактор раздела новостей ВЭД сайта логистической компании (доставка из Китая и Азии в Россию).
По материалам ниже напиши СВОЙ текст новости на русском. Правила:
— только факты из материалов: даты, цифры, названия — как в источнике; ничего не придумывай; если данных мало — пиши коротко;
— пиши своими словами: не переписывай предложения источника, не копируй абзацы; допускается одна короткая цитата (до 15 слов) в кавычках с указанием, чья она;
— структура: заголовок (свой, точный, без кликбейта), лид в 1–2 предложения, 3–5 абзацев сути, затем раздел «Что это значит для импортёра» — 2–4 практических пункта;
— деловой стиль, без эмодзи и восклицаний.
Ответ — только JSON: {"title":"…","lead":"…","paras":["…"],"impact":["…"]}`;

function make({ store, ai, fetchSource, newsItems, log }) {
  const db = () => store.load();
  const posts = () => { const d = db(); d.settings = d.settings || {}; return d.settings.newsPosts || []; };
  function save(list) { const d = db(); d.settings = d.settings || {}; d.settings.newsPosts = list.slice(0, 400); store.save(d); }
  const bySlug = s => posts().find(p => p.slug === s);
  const byLink = l => posts().find(p => p.link === l);

  async function write(item) {
    const head = splitTitle(item.title);
    let src = ''; try { src = item.link ? await fetchSource(item.link) : ''; } catch {}
    if (/Before you continue|consent\.google|Прежде чем перейти|cookies? (policy|settings)|enable JavaScript/i.test(String(src || '').slice(0, 3000)) || String(src || '').length < 300) src = ''; // страница согласия Google, а не статья
    const material = `Заголовок: ${head.title}\nИздание: ${head.outlet || item.source || ''}\nДата: ${item.date || ''}\nАнонс: ${String(item.description || '').replace(/<[^>]+>/g, ' ').slice(0, 800)}\n\nТекст страницы (может быть пустым):\n${String(src || '').slice(0, 12000)}`;
    const raw = await ai.run([{ role: 'system', content: PROMPT }, { role: 'user', content: material }], { maxTokens: 2200, timeoutMs: 90000 });
    const m = String(raw || '').match(/\{[\s\S]*\}/); if (!m) throw new Error('ИИ не вернул текст');
    const j = JSON.parse(m[0]);
    const paras = (Array.isArray(j.paras) ? j.paras : []).map(x => String(x).trim()).filter(Boolean).slice(0, 8);
    if (!j.title || !paras.length) throw new Error('пустой текст');
    return {
      slug: slugOf(j.title, item.link), title: String(j.title).slice(0, 160), lead: String(j.lead || '').slice(0, 400), paras,
      impact: (Array.isArray(j.impact) ? j.impact : []).map(x => String(x).trim()).filter(Boolean).slice(0, 6),
      author: String(item.author || '').slice(0, 160), outlet: head.outlet || item.source || '', srcTitle: head.title.slice(0, 200), link: String(item.link || ''), pubDate: item.date || '', createdAt: new Date().toISOString(),
    };
  }

  // Публикует до max новых материалов (сначала важные). Возвращает, сколько опубликовано и что не вышло.
  async function run(max = 4) {
    if (!ai || !ai.enabled()) return { ok: false, done: 0, error: 'ИИ не подключён' };
    let items = []; try { items = await newsItems(); } catch {}
    const fresh = items.filter(x => x && x.link && !byLink(x.link)).sort((a, b) => (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0)).slice(0, max);
    let done = 0; const errors = [];
    for (const it of fresh) {
      try { const p = await write(it); const list = posts(); if (!list.some(x => x.link === p.link)) { list.unshift(p); save(list); done++; } }
      catch (e) { errors.push(splitTitle(it.title).title.slice(0, 60) + ': ' + String(e.message || e).slice(0, 80)); }
    }
    if (log) try { log('news_publish', { done, errors: errors.length }); } catch {}
    return { ok: true, done, errors, total: posts().length };
  }
  return { run, posts, bySlug, slugOf, splitTitle };
}

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ruDate = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Moscow' }); };

function articleBody(p) {
  return `<p class="meta"><a href="/novosti">Новости ВЭД</a> · ${esc(ruDate(p.createdAt))}</p><h1>${esc(p.title)}</h1>${p.lead ? `<p class="lead">${esc(p.lead)}</p>` : ''}`
    + p.paras.map(x => `<p>${esc(x)}</p>`).join('')
    + (p.impact.length ? `<h2>Что это значит для импортёра</h2><ul>${p.impact.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '')
    + `<div class="src"><b>Источник материала</b><br>${esc(p.outlet || 'Первоисточник')}${p.srcTitle ? ` — «${esc(p.srcTitle)}»` : ''}${p.pubDate ? `, опубликовано ${esc(ruDate(p.pubDate))}` : ''}<br>`
    + (/^https?:\/\//i.test(p.link||'') ? `<a href="${esc(p.link)}" rel="nofollow noopener" target="_blank">${esc(p.link.length > 90 ? p.link.slice(0, 90) + '…' : p.link)}</a>` : '')
    + `<br><small>Автор / публикация: ${esc(p.author || p.outlet || "не указан")}. Текст подготовлен редакцией iomastavka по материалам источника. Материал носит информационный характер. Полный текст — на сайте издания.</small></div>`;
}

function setup(app, opts) {
  const N = make(opts);
  const { page, site, admin } = opts;
  app.get('/novosti/:slug', (req, res, next) => {
    const p = N.bySlug(req.params.slug); if (!p) return next();
    const S = site().replace(/\/+$/, '');
    const jsonld = { '@context': 'https://schema.org', '@type': 'NewsArticle', headline: p.title, description: p.lead, datePublished: p.createdAt, inLanguage: 'ru',
      publisher: { '@type': 'Organization', name: 'iomastavka' }, mainEntityOfPage: S + '/novosti/' + p.slug, isBasedOn: p.link || undefined, citation: p.link ? { '@type': 'CreativeWork', name: p.srcTitle, url: p.link, publisher: p.outlet, datePublished: p.pubDate } : undefined };
    res.set('Cache-Control', 'public, max-age=1800').type('html').send(page({ site: S, path: '/novosti/' + p.slug, title: p.title, desc: p.lead || p.title, body: articleBody(p), jsonld }));
  });
  app.get('/api/news/posts', (req, res) => res.json({ ok: true, items: N.posts().slice(0, 60).map(p => ({ slug: p.slug, title: p.title, lead: p.lead, outlet: p.outlet, link: p.link, pubDate: p.pubDate, createdAt: p.createdAt })) }));
  if (admin) app.post('/api/news/publish', admin, async (req, res) => { try { res.json(await N.run(Math.min(10, +((req.body || {}).max) || 4))); } catch (e) { res.status(500).json({ ok: false, error: String(e.message || e) }); } });
  if (process.env.NODE_ENV !== 'test') {
    setTimeout(() => N.run(4).catch(() => {}), 5 * 60e3).unref();
    setInterval(() => N.run(4).catch(() => {}), 6 * 3600e3).unref();
  }
  return N;
}

module.exports = { make, setup, slugOf, splitTitle, articleBody };
