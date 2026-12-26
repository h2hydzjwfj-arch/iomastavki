'use strict';
// Новости ВЭД на своём сайте: у каждой новости — своя страница /news/<адрес> с текстом, написанным
// своими словами (что произошло и что это значит для импортёра), и обязательной ссылкой на первоисточник:
// издание, ссылка, дата публикации. Чужой текст целиком не копируем — это нарушает авторские права
// издания, а поисковики не показывают страницы-копии (дубли) в выдаче. Свой разбор — показывают.
const crypto = require('crypto');

const TR = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'c',
  ч: 'ch',
  ш: 'sh',
  щ: 'sch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};
function slugOf(title, link) {
  const base = String(title || '')
    .toLowerCase()
    .split('')
    .map((ch) => (TR[ch] != null ? TR[ch] : ch))
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70)
    .replace(/-+$/, '');
  return (
    (base || 'novost') +
    '-' +
    crypto
      .createHash('sha1')
      .update(String(link || title))
      .digest('hex')
      .slice(0, 6)
  );
}
// «Заголовок - Издание» из Google News → заголовок и издание отдельно
function splitTitle(t) {
  const m = String(t || '').match(/^(.*\S)\s+[-–—]\s+([^-–—]{2,60})$/);
  return m ? { title: m[1], outlet: m[2].trim() } : { title: String(t || ''), outlet: '' };
}

const PROMPT = `Ты — редактор раздела новостей ВЭД сайта логистической компании (доставка из Китая и Азии в Россию).
По материалам ниже напиши СВОЙ текст новости на русском. Правила:
— только факты из материалов: даты, цифры, названия — как в источнике; ничего не придумывай; если данных мало — пиши коротко;
— пиши своими словами: не переписывай предложения источника, не копируй абзацы; допускается одна короткая цитата (до 15 слов) в кавычках с указанием, чья она;
— структура: заголовок (свой, точный, без кликбейта), лид в 1–2 предложения, 3–5 абзацев сути, затем раздел «Что это значит для импортёра» — 2–4 практических пункта;
— деловой стиль, без эмодзи и восклицаний.
Ответ — только JSON: {"title":"…","lead":"…","paras":["…"],"impact":["…"]}`;

function make({ store, ai, fetchSource, newsItems, log }) {
  const db = () => store.load();
  const posts = () => {
    const d = db();
    d.settings = d.settings || {};
    return d.settings.newsPosts || [];
  };
  function save(list) {
    const d = db();
    d.settings = d.settings || {};
    d.settings.newsPosts = list.slice(0, 400);
    store.save(d);
  }
  const bySlug = (s) => posts().find((p) => p.slug === s);
  const byLink = (l) => posts().find((p) => p.link === l);

  async function write(item) {
    const head = splitTitle(item.title);
    if (!/^https?:\/\//i.test(item.link) || !(head.outlet || item.source)) throw Error('Не указан источник');
    let src = '';
    try {
      src = item.link ? await fetchSource(item.link) : '';
    } catch {}
    if (
      /Before you continue|consent\.google|Прежде чем перейти|cookies? (policy|settings)|enable JavaScript/i.test(
        String(src || '').slice(0, 3000),
      ) ||
      String(src || '').length < 300
    )
      src = ''; // страница согласия Google, а не статья
    const material = `Заголовок: ${head.title}\nИздание: ${head.outlet || item.source || ''}\nДата: ${item.date || ''}\nАнонс: ${String(
      item.description || '',
    )
      .replace(/<[^>]+>/g, ' ')
      .slice(0, 800)}\n\nТекст страницы (может быть пустым):\n${String(src || '').slice(0, 12000)}`;
    const raw = await ai.run(
      [
        { role: 'system', content: PROMPT },
        { role: 'user', content: material },
      ],
      { maxTokens: 2200, timeoutMs: 90000 },
    );
    const m = String(raw || '').match(/\{[\s\S]*\}/);
    if (!m) throw new Error('ИИ не вернул текст');
    const j = JSON.parse(m[0]);
    const paras = (Array.isArray(j.paras) ? j.paras : []).map((x) => String(x).trim()).filter(Boolean);
    if (!j.title || !paras.length) throw new Error('пустой текст');
    return {
      author: 'Редакция iomastavka',
      slug: slugOf(j.title, item.link),
      title: String(j.title).slice(0, 160),
      lead: String(j.lead || '').slice(0, 400),
      paras,
      impact: (Array.isArray(j.impact) ? j.impact : [])
        .map((x) => String(x).trim())
        .filter(Boolean)
        .slice(0, 6),
      outlet: head.outlet || item.source || '',
      srcTitle: head.title.slice(0, 200),
      link: String(item.link || ''),
      pubDate: item.date || '',
      createdAt: new Date().toISOString(),
    };
  }

  // Публикует до max новых материалов (сначала важные). Возвращает, сколько опубликовано и что не вышло.
  async function run(max = 4) {
    if (!ai || !ai.enabled()) return { ok: false, done: 0, error: 'ИИ не подключён' };
    let items = [];
    try {
      items = await newsItems();
    } catch {}
    const fresh = items
      .filter((x) => x && x.link && !byLink(x.link))
      .sort((a, b) => (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0))
      .slice(0, max);
    let done = 0;
    const errors = [];
    for (const it of fresh) {
      try {
        const p = await write(it);
        if (require('./private-contacts').contains(p)) throw Error('Закрытые данные');
        p.photos = await require('./news-art').illustrate(p);
        const list = posts();
        if (list.length < 400 && !list.some((x) => x.link === p.link)) {
          list.unshift(p);
          save(list);
          done++;
        }
      } catch (e) {
        errors.push(splitTitle(it.title).title.slice(0, 60) + ': ' + String(e.message || e).slice(0, 80));
      }
    }
    if (log)
      try {
        log('news_publish', { done, errors: errors.length });
      } catch {}
    return { ok: true, done, errors, total: posts().length };
  }
  return { run, posts, bySlug, slugOf, splitTitle, save };
}

const esc = (s) =>
  String(s == null ? '' : s).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  );
const ruDate = (iso) => {
  const d = new Date(iso);
  return isNaN(d)
    ? ''
    : d.toLocaleDateString('ru-RU', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'Europe/Moscow',
      });
};

function articleDate(value) {
  const label = ruDate(value);
  return label ? `<time datetime="${new Date(value).toISOString()}">${esc(label)}</time>` : '';
}

function figure(photo) {
  if (!photo) return '';
  return `<figure><img data-cover loading="lazy" referrerpolicy="no-referrer" src="${esc(photo.url)}" alt="${esc(photo.alt)}"><figcaption><a href="${esc(photo.source)}" rel="noopener nofollow" target="_blank">Фото · ${esc(photo.author)} · ${esc(photo.license)}</a></figcaption></figure>`;
}
function articleBody(p) {
  const source = /^https?:\/\//i.test(p.link || '') ? p.link : '';
  const author = p.author || 'Редакция iomastavka';
  const [cover, inside] = p.photos || [];
  return (
    `<a href="/news">← Новости ВЭД</a><p class="meta">${articleDate(p.createdAt)}</p><h1>${esc(p.title)}</h1><button type="button" id="listen" hidden>Слушать статью</button>
    ${cover ? figure(cover) : '<figure><img src="/route-art.svg" alt=""></figure>'}
    ${p.lead ? '<p class="lead">' + esc(p.lead) + '</p>' : ''}` +
    p.paras
      .map(
        (x, i) =>
          '<p>' + esc(x) + '</p>' + (i === Math.floor((p.paras.length - 1) / 2) ? figure(inside) : ''),
      )
      .join('') +
    (p.impact?.length
      ? '<h2>Что это значит для импортёра</h2><ul>' +
        p.impact.map((x) => '<li>' + esc(x) + '</li>').join('') +
        '</ul>'
      : '') +
    `<div class="src"><p><span>Источник</span>: ${esc(p.outlet || 'Редакция iomastavka')}, <span>автор</span>: <span translate="no">${esc(author)}</span> ${source ? `— <a href="${esc(source)}" rel="noopener nofollow" target="_blank">Оригинал материала</a>` : ''} ${p.pubDate ? ' · ' + articleDate(p.pubDate) : ''}</p></div>`
  );
}
function setup(app, opts) {
  const N = make(opts);
  const { page, site, admin, store, roleOf } = opts;
  const safe = (p) => !require('./private-contacts').contains(p);
  const archive = {
    slug: 'zhd-kitay-rossiya',
    title: 'Перевозки по железной дороге между Китаем и Россией',
    author: 'Редакция iomastavka',
    outlet: 'TKS',
    createdAt: '2026-09-03T00:00:00Z',
    link: 'https://www.tks.ru/logistics/2026/09/03/0002/rzhd-prognoziruyut-istoricheskij-maksimum-perevozok-gruzov-s-kitaem-v-2026-godu/',
    paras: [
      'В сентябре 2026 года РЖД прогнозировали рекордный годовой объём грузоперевозок с Китаем. Прогноз касается общего грузопотока. Срок конкретной отправки зависит от станции и наличия мест на поезде.',
      'При запросе ставки укажите дату готовности груза и адрес поставщика. Попросите отдельно подтвердить ближайший выход поезда, время на консолидацию и условия хранения на станции прибытия.',
    ],
  };
  const publicList = () => N.posts().filter(safe);
  let refreshing = false;
  async function fillArchive() {
    if (refreshing) return;
    refreshing = true;
    try {
      const queue = publicList()
        .filter((p) => !p.photos?.length)
        .slice(0, 12);
      if (!queue.length) return;
      for (const p of queue) await enrich(p);
      const latest = publicList().find((p) => p.photos?.length);
      console.log('News imagery:', latest?.photos[0]?.license || 'fallback');
    } catch {
      console.warn('News imagery: fallback');
    } finally {
      refreshing = false;
    }
  }
  app.get('/novosti/:slug', (req, res) => res.redirect(301, '/news/' + encodeURIComponent(req.params.slug)));
  app.get('/news/:slug', (req, res, next) => {
    const p = N.bySlug(req.params.slug) || (req.params.slug === archive.slug ? archive : null);
    if (!p || !safe(p)) return next();
    const path = '/news/' + p.slug;
    const jsonld = {
      '@context': 'https://schema.org',
      '@type': 'NewsArticle',
      headline: p.title,
      datePublished: p.createdAt,
      author: { '@type': 'Person', name: p.author || 'Редакция iomastavka' },
      inLanguage: 'ru',
      isBasedOn: p.link,
    };
    res
      .set('Cache-Control', 'private, no-store')
      .vary('Cookie')
      .type('html')
      .send(
        page({
          req,
          user: roleOf(req),
          settings: store.load().settings,
          site: site(),
          path,
          title: p.title,
          desc: p.lead || p.title,
          body: articleBody(p),
          jsonld,
        }),
      );
    if (!p.photos?.length) void fillArchive();
  });
  async function enrich(p) {
    const photos = await require('./news-art').illustrate(p);
    const list = N.posts(),
      found = list.find((x) => x.slug === p.slug);
    if (photos.length && found && found.updatedAt === p.updatedAt) {
      found.photos = photos;
      N.save(list);
      return true;
    }
  }
  app.get('/api/news/posts', (req, res) =>
    res.json({
      ok: true,
      items: publicList().map((p) => ({
        slug: p.slug,
        title: p.title,
        lead: p.lead,
        outlet: p.outlet,
        author: p.author,
        link: p.link,
        pubDate: p.pubDate,
        createdAt: p.createdAt,
        cover: p.photos?.[0]?.url,
      })),
    }),
  );
  app.get('/api/admin/news', admin, (req, res) =>
    res.set('Cache-Control', 'no-store').json({ ok: true, items: N.posts() }),
  );
  app.post('/api/admin/news/photos', admin, async (req, res) => {
    const p = N.posts().find((x) => x.slug === req.body?.slug);
    if (!p) return res.status(404).json({ ok: false, error: 'Статья не найдена' });
    try {
      if (await enrich(p)) return res.json({ ok: true });
    } catch {}
    res.status(503).json({ ok: false, error: 'Подходящих фото пока нет. Повторите позже.' });
  });
  app.post('/api/admin/news', admin, (req, res) => {
    const b = req.body || {},
      fail = (error) => res.status(400).json({ ok: false, error });
    const post = {};
    for (const [key, max] of Object.entries({
      title: 180,
      author: 120,
      outlet: 150,
      link: 2000,
      body: 90000,
    })) {
      const v = typeof b[key] === 'string' ? b[key].trim() : '';
      if (!v || v.length > max)
        return fail('Заполните заголовок, текст, автора, издание и ссылку на оригинал.');
      post[key] = v;
    }
    let url;
    try {
      url = new URL(post.link);
    } catch {}
    if (!url || !['https:', 'http:'].includes(url.protocol) || url.username || url.password)
      return fail('Нужна прямая ссылка на источник по HTTP или HTTPS.');
    if (!safe(post)) return fail('Удалите закрытые данные из текста.');
    const existing = b.slug ? N.bySlug(b.slug) : null;
    if (b.slug && !existing) return fail('Статья не найдена');
    const slug = existing?.slug || slugOf(post.title, post.link);
    if (!existing && N.bySlug(slug)) return fail('Статья уже есть. Выберите её в списке.');
    const paras = post.body.split(/\r?\n\s*\r?\n/).filter(Boolean);
    delete post.body;
    const when = new Date().toISOString();
    const p = {
      ...post,
      slug,
      paras,
      lead: '',
      impact: [],
      createdAt: existing?.createdAt || when,
      updatedAt: when,
    };
    const list = N.posts().filter((x) => x.slug !== slug);
    if (list.length >= 400) return fail('Архив заполнен. Освободите место перед публикацией.');
    N.save([p, ...list]);
    void enrich(p).catch(() => console.warn('News imagery: fallback'));
    res.json({ ok: true, slug });
  });
  if (admin)
    app.post('/api/news/publish', admin, async (req, res) => {
      try {
        res.json(await N.run(Math.min(10, +(req.body || {}).max || 4)));
      } catch (e) {
        res.status(500).json({ ok: false, error: String(e.message || e) });
      }
    });
  if (process.env.NODE_ENV !== 'test') {
    setTimeout(fillArchive, 10000).unref();
    setInterval(fillArchive, 6 * 3600e3).unref();
    setTimeout(() => N.run(4).catch(() => {}), 5 * 60e3).unref();
    setInterval(() => N.run(4).catch(() => {}), 6 * 3600e3).unref();
  }
  return N;
}

module.exports = { make, setup, slugOf, splitTitle, articleBody };
