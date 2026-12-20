'use strict';
// Страницы для поисковиков: статьи о доставке из Китая и подборка новостей ВЭД.
// В меню сайта их нет — они в sitemap.xml, чтобы люди находили сайт через поиск.
const ARTICLES = [
  {
    slug: 'dostavka-iz-kitaya-2026',
    title: 'Доставка грузов из Китая в Россию в 2026 году: маршруты, сроки, риски',
    desc: 'Какие маршруты из Китая в Россию работают в 2026 году, сколько идёт груз, где очереди и почему Чёрное море сейчас почти не используют.',
    body: [
      ['h2', 'Обстановка на маршрутах'],
      ['p', 'Главный коридор для Москвы и центра России — железная дорога через Забайкальск — Маньчжурию: 18–35 дней от двери до двери. Хорошая альтернатива — транзит через Монголию (Эрлянь — Замын-Ууд), он разгружает Забайкальск в пиковые месяцы.'],
      ['p', 'Через Казахстан путь короче из Западного Китая, но с осени 2025 года там строгие досмотры, а с 11.02.2026 обязательны СНТ и электронные навигационные пломбы. В октябре 2025 переходы КНР — Казахстан закрывались, на границе стояли тысячи фур.'],
      ['p', 'Морской путь через порты Дальнего Востока с дальнейшей отправкой по ЖД стал заметно медленнее: импорт через порты ДВ за 7 месяцев 2026 года вырос на 38%, ожидание судна летом доходило до двух недель, вывоз из порта Владивостока — тоже до двух недель. Срок до Москвы вырос примерно с 45 до 60 дней.'],
      ['p', 'Черноморский маршрут через Новороссийск сейчас связан с высоким риском: после гибели контейнеровоза FESCO «Янина» 1 августа 2026 года часть линий остановила рейсы, оставшиеся берут надбавку за военный риск около $1000 за контейнер.'],
      ['h2', 'Что выбрать'],
      ['ul', ['Москва и центр — ЖД через Забайкальск; полный контейнер дешевле морем до Владивостока + ЖД, но с запасом по сроку.', 'Урал и Поволжье — через Казахстан, с учётом досмотров.', 'Сибирь — Забайкальск или Монголия.', 'Дальний Восток — авто через Пограничный, Благовещенск или море напрямую во Владивосток.', 'Срочный и дорогой груз — авиа, 2–7 дней.']],
    ],
    src: [['The Moscow Times, 13.08.2026', 'https://ru.themoscowtimes.com/2026/08/13/u-importerov-nachalis-problemi-s-dostavkoi-tovarov-cherez-vladivostok-posle-zakritiya-chernomorskogo-marshruta-a203374'], ['Lenta.ru, 12.02.2026', 'https://lenta.ru/news/2026/02/12/cargo/']],
  },
  {
    slug: 'sbornyj-gruz-iz-kitaya',
    title: 'Сборный груз из Китая: авиа, авто или ЖД — что выгоднее для небольшой партии',
    desc: 'Как довезти из Китая 100–3000 кг и не платить за целый контейнер: сравнение авиа, авто и ЖД для сборного груза, расчётный вес и плотность.',
    body: [
      ['p', 'Если груз весит несколько сотен килограммов или занимает пару кубометров, выкупать целый контейнер или машину невыгодно. Такой груз едет сборным: вместе с грузами других клиентов, а платите вы только за свой вес или объём.'],
      ['h2', 'Как считается цена'],
      ['p', 'Перевозчик берёт большее из двух: плату за вес или за объём. В авиа объём переводят в «объёмный вес» по коэффициенту 167 кг на 1 м³, поэтому лёгкий объёмный груз в самолёте дорогой. В сборном авто и ЖД цену чаще считают за кубометр, а для тяжёлого груза — за килограмм.'],
      ['h2', 'Что выбрать'],
      ['ul', ['Авиа — 5–10 дней с оформлением. Для срочного, лёгкого и дорогого: электроника, запчасти, образцы.', 'Авто, сборный груз — 18–28 дней. Универсальный вариант для партий от 100 кг до нескольких тонн.', 'ЖД, сборный груз — 25–35 дней. Обычно дешевле авто, если сроки не горят.', 'Море + ЖД — от 3 м³ и больше, самый дешёвый, но 40–60 дней.']],
      ['p', 'Опасные грузы (аккумуляторы, жидкости, химия) в сборных отправках берут не все перевозчики, а в авиа нужна специальная упаковка и декларация — такой груз считаем отдельно.'],
    ],
    src: [],
  },
  {
    slug: 'dostavka-cherez-zabaikalsk',
    title: 'Доставка из Китая через Забайкальск: сроки и особенности',
    desc: 'Погранпереход Забайкальск — Маньчжурия: главный коридор на Москву и Сибирь, сроки ЖД и авто, когда бывают очереди.',
    body: [
      ['p', 'Забайкальск — Маньчжурия — главный сухопутный переход между Китаем и Россией. Через него идут контейнерные поезда на Москву и Сибирь, а также автомобили: вместе с Уссурийском — Суйфэньхэ переходы пропускают до ~2000 грузовиков в сутки.'],
      ['h2', 'Сроки'],
      ['p', 'ЖД до Москвы — обычно 18–35 дней от двери до двери. В пиковые месяцы (декабрь, период перед Китайским Новым годом) возможны очереди на перегруз, которые добавляют 5–10 дней.'],
      ['h2', 'Когда выбирать'],
      ['ul', ['Груз в Москву, центр России, Сибирь.', 'Полный контейнер или сборный ЖД-груз.', 'Нужен предсказуемый срок без морского плеча.']],
      ['p', 'Если Забайкальск перегружен, разгрузить поток помогает транзит через Монголию: Эрлянь — Замын-Ууд и далее Наушки.'],
    ],
    src: [['Lenta.ru, 12.02.2026', 'https://lenta.ru/news/2026/02/12/cargo/'], ['TKS.RU, 03.09.2026', 'https://www.tks.ru/logistics/2026/09/03/0002/rzhd-prognoziruyut-istoricheskij-maksimum-perevozok-gruzov-s-kitaem-v-2026-godu/']],
  },
  {
    slug: 'dostavka-cherez-kazahstan',
    title: 'Доставка из Китая через Казахстан: досмотры, СНТ и электронные пломбы',
    desc: 'Что нужно знать о транзите через Казахстан в 2026 году: Хоргос, Алтынколь, Достык, СНТ, электронные навигационные пломбы и очереди.',
    body: [
      ['p', 'Путь через Казахстан короче для грузов из Западного Китая (Урумчи, Сиань, Чунцин) и удобен для Урала, Поволжья и юга России. Основные переходы — Хоргос / Алтынколь и Достык — Алашанькоу.'],
      ['h2', 'Что изменилось'],
      ['ul', ['С осени 2025 года досмотры на границе стали строже; в октябре 2025 переходы закрывались, на границе стояли тысячи фур.', 'С 11.02.2026 для транзита обязательны сопроводительная накладная (СНТ) и электронные навигационные пломбы.', 'Часть импортёров перевела потоки на Дальний Восток.']],
      ['h2', 'Как не застрять'],
      ['p', 'Заранее согласуйте с перевозчиком оформление СНТ и пломб, проверьте, что вес и количество в инвойсе и упаковочном листе совпадают с фактом, и закладывайте запас по сроку.'],
    ],
    src: [['mybuh.kz, 2026', 'https://mybuh.kz/useful/dostavka-iz-kitaya-v-rf-cherez-kazakhstan-2026.html'], ['Lenta.ru, 12.02.2026', 'https://lenta.ru/news/2026/02/12/cargo/']],
  },
  {
    slug: 'more-cherez-vladivostok',
    title: 'Морем через Владивосток + ЖД: сроки и очереди в портах в 2026 году',
    desc: 'Почему морской путь из Китая через порты Дальнего Востока стал дольше, сколько ждать судно и вывоз по ЖД, когда этот вариант всё равно выгоден.',
    body: [
      ['p', 'Морем до Владивостока или Восточного и дальше по железной дороге — традиционно самый дешёвый способ привезти полный контейнер в центр России.'],
      ['h2', 'Что происходит сейчас'],
      ['p', 'После закрытия черноморского маршрута грузы ушли на Дальний Восток: импорт контейнеров через порты ДВ за 7 месяцев 2026 года вырос на 38%. Летом ожидание судна доходило до двух недель, вывоз по ЖД из порта Владивостока — до двух недель (из Восточного — около недели). В итоге срок до Москвы вырос с ~45 до ~60 дней.'],
      ['h2', 'Когда выбирать'],
      ['ul', ['Полный контейнер и груз не срочный.', 'Получатель на Дальнем Востоке — море напрямую быстро и дёшево.', 'Нужно сэкономить и есть запас по сроку 1,5–2 месяца.']],
    ],
    src: [['The Moscow Times, 13.08.2026', 'https://ru.themoscowtimes.com/2026/08/13/u-importerov-nachalis-problemi-s-dostavkoi-tovarov-cherez-vladivostok-posle-zakritiya-chernomorskogo-marshruta-a203374']],
  },
  {
    slug: 'dokumenty-dlya-importa-iz-kitaya',
    title: 'Документы для импорта из Китая: чек-лист перед отправкой',
    desc: 'Контракт, инвойс, упаковочный лист, транспортные документы, сертификаты ЕАЭС и код ТН ВЭД — что подготовить до отправки груза из Китая.',
    body: [
      ['ul', ['Внешнеторговый контракт с базисом поставки по Инкотермс 2020.', 'Инвойс и упаковочный лист — вес и количество должны совпадать с фактом.', 'Транспортный документ: ЖД — СМГС, авто — CMR, море — коносамент, авиа — AWB.', 'Разрешительные документы ЕАЭС: сертификат или декларация соответствия; где нужно — маркировка «Честный знак».', 'Точный код ТН ВЭД: от него зависят пошлина, НДС и обязательные разрешения.', 'Транзит через Казахстан: СНТ и электронные навигационные пломбы.', 'Перевозки по России: электронная транспортная накладная (ЭТрН).']],
      ['h2', 'Почему важен код ТН ВЭД'],
      ['p', 'Код определяет ставку пошлины, НДС и нужные разрешения. Ошибка в коде — это и переплата, и риск остановки груза на таможне. Подбирать код лучше специалисту по описанию товара, фото и характеристикам.'],
      ['h2', 'Новые правила Китая'],
      ['p', 'С 1 октября 2025 года все участники экспортной цепочки в Китае должны быть зарегистрированы в налоговой; использовать чужие экспортные лицензии и платить через личные счета и платёжные сервисы (WeChat, Alipay) запрещено.'],
    ],
    src: [['Alta.ru', 'https://www.alta.ru/logistics_news/125626/']],
  },
  {
    slug: 'sroki-dostavki-iz-kitaya',
    title: 'Сколько идёт груз из Китая в Россию: сроки авиа, авто, ЖД и морем',
    desc: 'Средние сроки доставки из Китая в Россию от двери до двери в 2026 году по каждому виду транспорта.',
    body: [
      ['ul', ['Авиа — 2–7 дней в пути, 5–10 дней с оформлением.', 'Авто — 15–25 дней.', 'ЖД — 15–35 дней.', 'ЖД-экспресс Хуньчунь — Москва — около 12 дней.', 'Море через порты Дальнего Востока + ЖД — 35–45 дней, летом 2026 до ~60.', 'Море через Новороссийск или Петербург — 45–60 дней.']],
      ['p', 'Сроки зависят от загрузки погранпереходов и сезона: перед Китайским Новым годом (февраль) и в декабре ставки растут в 1,5–2 раза, а очереди удлиняются. Бронируйте заранее.'],
    ],
    src: [['Lenta.ru, 12.02.2026', 'https://lenta.ru/news/2026/02/12/cargo/'], ['Профиль, 12.11.2025', 'https://profile.ru/news/economy/rzhd-i-pochta-rossii-zapustili-kontejnernyj-gruzovoj-ekspress-iz-kitaya-v-moskvu-1779064/']],
  },
  {
    slug: 'pogranperehody-rossiya-kitaj',
    title: 'Погранпереходы Россия — Китай: какой выбрать для вашего груза',
    desc: 'Список основных пунктов пропуска между Россией и Китаем (и транзит через Монголию и Казахстан) с видами транспорта и особенностями.',
    body: [
      ['ul', ['Забайкальск — Маньчжурия (ЖД, авто): главный переход на Москву и Сибирь.', 'Наушки — Сухэ-Батор, Эрлянь — Замын-Ууд (ЖД, Монголия): транзит, разгружает Забайкальск.', 'Гродеково / Пограничный — Суйфэньхэ (ЖД, авто): Приморье и Дальний Восток.', 'Камышовая — Хуньчунь (ЖД): контейнерный экспресс до Москвы около 12 дней.', 'Благовещенск — Хэйхэ (авто, мост): Амурская область и Хабаровский край.', 'Нижнеленинское — Тунцзян (ЖД, мост): в основном сырьё и навалочные грузы.', 'Хоргос / Алтынколь, Достык — Алашанькоу (Казахстан): короче из Западного Китая, строгие досмотры.']],
    ],
    src: [['Lenta.ru, 12.02.2026', 'https://lenta.ru/news/2026/02/12/cargo/']],
  },
];

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CSS = `@font-face{font-family:Onest;src:url(/fonts/Onest.ttf) format("truetype");font-weight:100 900;font-display:swap}
:root{--ink:var(--ui-ink);--mut:var(--ui-muted);--acc:var(--ui-accent);--line:var(--ui-line);color-scheme:var(--ui-scheme)}
*{box-sizing:border-box}body{margin:0;background:var(--ui-bg);color:var(--ink);font:17px/1.65 Onest,system-ui,-apple-system,Segoe UI,sans-serif}
a{color:var(--acc)}header,main,footer{max-width:820px;margin:0 auto;padding:0 20px}
header{display:flex;justify-content:space-between;align-items:center;padding-top:18px;padding-bottom:18px;border-bottom:1px solid var(--line);max-width:none}
.logo{font-weight:600;font-size:20px;color:var(--ink);text-decoration:none}
.cta{display:inline-block;background:var(--ui-primary);color:var(--ui-on-primary);font-weight:600;text-decoration:none;padding:10px 18px;border-radius:var(--control-radius);font-size:15px}
main{padding-top:28px}
h1{font-size:clamp(28px,4.5vw,40px);line-height:1.15;font-weight:600;letter-spacing:-.01em;margin:8px 0 14px}h2{font-size:22px;font-weight:600;margin:30px 0 8px}
.lead{color:var(--ui-muted);font-size:19px}.card{background:var(--ui-panel);border-radius:var(--panel-radius);border:1px solid var(--line);padding:18px 20px;margin:12px 0 0;display:block;text-decoration:none;color:inherit}
a.card:hover{border-color:var(--ink);position:relative}
.card b{display:block;font-size:18px;font-weight:600;line-height:1.35;color:var(--ink);margin-bottom:4px}.card span{color:var(--mut);font-size:15px}
ul{padding-left:20px}li{margin:6px 0}.src{font-size:14px;color:var(--mut);margin-top:32px;padding:16px 18px;border:1px solid var(--line);background:var(--ui-panel);overflow-wrap:anywhere}.src b{color:var(--ink)}
.box{background:var(--ui-panel);border-radius:var(--panel-radius);border:1px solid var(--line);padding:22px;margin:36px 0}.box p{margin:0 0 14px}.box a{color:var(--acc)}
footer{color:var(--mut);font-size:14px;padding-top:30px;padding-bottom:40px;border-top:1px solid var(--line);margin-top:40px}.meta{color:var(--mut);font-size:14px}
.article-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:flex-end}#articleTheme{background:var(--ui-field);color:var(--ui-ink);border:1px solid var(--ui-line);border-radius:var(--control-radius);min-height:44px;padding:8px 12px;cursor:pointer;font:inherit}a:focus-visible,button:focus-visible{outline:2px solid var(--ui-focus);outline-offset:3px}
h3.sec{font-size:15px;font-weight:600;margin:28px 0 10px;color:var(--mut)}`;

function page({ site, path, title, desc, body, jsonld }) {
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} — iomastavka</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(site + path)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="article"><meta property="og:url" content="${esc(site + path)}">
<link rel="stylesheet" href="/theme-tokens.css?v=20261220-b2b1"><script src="/article-theme.js?v=20261220-b2b2"></script><style>${CSS}</style>${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>` : ''}</head>
<body><header><a class="logo" href="/">iomastavka</a><div class="article-actions"><button type="button" id="articleTheme" aria-label="Переключить тему">Тема</button> <a class="cta" href="/#calc">Рассчитать доставку</a></div></header><main>${body}
<div class="box"><p><b>Посчитаем доставку вашего груза</b><br>Цена и срок сразу для всех подходящих видов транспорта — авиа, авто, ЖД и море.</p><a class="cta" href="/#calc">Рассчитать онлайн</a></div></main>
<footer>iomastavka — логистика и ВЭД Китай → Россия · <a href="/stati">Статьи</a> · <a href="/novosti">Новости ВЭД</a></footer></body></html>`;
}
function renderBlock([t, v]) {
  if (t === 'h2') return `<h2>${esc(v)}</h2>`;
  if (t === 'ul') return `<ul>${v.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  return `<p>${esc(v)}</p>`;
}

function setup(app, { site, newsItems, posts }) {
  const SITE = () => site().replace(/\/+$/, '');
  app.get('/stati', (req, res) => {
    const body = `<h1>Статьи о доставке из Китая</h1><p class="lead">Маршруты, сроки, погранпереходы и документы для импорта из Китая в Россию.</p>${ARTICLES.map(a => `<a class="card" href="/stati/${a.slug}"><b>${esc(a.title)}</b><span>${esc(a.desc)}</span></a>`).join('')}`;
    res.set('Cache-Control', 'public, max-age=3600').type('html').send(page({ site: SITE(), path: '/stati', title: 'Статьи о доставке из Китая', desc: 'Маршруты, сроки, погранпереходы и документы для импорта из Китая в Россию в 2026 году.', body }));
  });
  app.get('/stati/:slug', (req, res, next) => {
    const a = ARTICLES.find(x => x.slug === req.params.slug); if (!a) return next();
    const body = `<p class="meta"><a href="/stati">Статьи</a> · обновлено в ноябре 2026</p><h1>${esc(a.title)}</h1><p class="lead">${esc(a.desc)}</p>${a.body.map(renderBlock).join('')}${a.src.length ? `<p class="src">Источники: ${a.src.map(s => `<a href="${esc(s[1])}" rel="noopener nofollow" target="_blank">${esc(s[0])}</a>`).join(' · ')}</p>` : ''}<p class="src">Автор / публикация: редакция iomastavka. Материал носит информационный характер.</p>`;
    const jsonld = { '@context': 'https://schema.org', '@type': 'Article', headline: a.title, description: a.desc, dateModified: '2026-11-06', inLanguage: 'ru', publisher: { '@type': 'Organization', name: 'iomastavka' }, mainEntityOfPage: SITE() + '/stati/' + a.slug };
    res.set('Cache-Control', 'public, max-age=3600').type('html').send(page({ site: SITE(), path: '/stati/' + a.slug, title: a.title, desc: a.desc, body, jsonld }));
  });
  app.get('/novosti', async (req, res) => {
    let items = []; try { items = await newsItems(); } catch {}
    const clean = t => String(t || '').replace(/\s+[-–—]\s+[^-–—]{2,60}$/, '');
    const own = posts ? posts() : [], ownLinks = new Set(own.map(p => p.link));
    const feed = items.filter(n => !ownLinks.has(n.link)).slice(0, 20);
    const body = `<h1>Новости ВЭД: Китай, логистика, таможня</h1><p class="lead">Главное для импортёров: таможня, правила, ставки и погранпереходы. У каждой новости — ссылка на первоисточник и дата публикации.</p>`
      + own.slice(0, 40).map(p => `<a class="card" href="/novosti/${esc(p.slug)}"><b>${esc(p.title)}</b>${p.lead ? `<span>${esc(p.lead)}</span><br>` : ''}<span class="meta">${esc(p.outlet || '')}${p.pubDate ? ' · ' + new Date(p.pubDate).toLocaleDateString('ru-RU') : ''}</span></a>`).join('')
      + (feed.length ? `<h3 class="sec">Ещё в лентах изданий</h3>` + feed.map(n => `<article class="card"><b>${esc(clean(n.title))}</b><span class="meta">${esc(n.source || '')} · ${n.date ? new Date(n.date).toLocaleDateString('ru-RU') : ''} · <a href="${esc(n.link || '#')}" rel="noopener nofollow" target="_blank">читать в источнике</a></span></article>`).join('') : '')
      + (own.length || feed.length ? '' : '<p>Новости обновляются.</p>');
    res.set('Cache-Control', 'public, max-age=1800').type('html').send(page({ site: SITE(), path: '/novosti', title: 'Новости ВЭД: Китай, логистика, таможня', desc: 'Свежие новости для импортёров из Китая: таможня ЕАЭС, правила, ставки и погранпереходы.', body }));
  });
  return { urls: () => ['/stati', '/novosti', ...ARTICLES.map(a => '/stati/' + a.slug), ...(posts ? posts().slice(0, 300).map(p => '/novosti/' + p.slug) : [])] };
}
module.exports = { setup, ARTICLES, page };
