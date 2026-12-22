'use strict';
const { chapters } = require('./trade-guide');
const { DEFAULT_CASES } = require('./crm4');
const { rules } = require('./customer-pricing');
const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('"', '&quot;');
const titles = {
  '/': 'Доставка грузов из Китая в Россию под ключ',
  '/calculator': 'Расчёт доставки',
  '/tnved': 'Таможенные платежи',
  '/tools/volume': 'Объём и вместимость',
  '/ai-assistant': 'AI-ассистент ВЭД',
  '/services': 'Услуги ВЭД',
  '/cases': 'Примеры перевозок',
  '/news': 'Новости ВЭД',
  '/tracking': 'Отследить груз',
  '/knowledge': 'Гид по доставке',
  '/contacts': 'Контакты и реквизиты',
  '/lk': 'Личный кабинет',
  '/privacy': 'Конфиденциальность и обработка данных',
  '/zayavka': 'Заявка на перевозку',
};
const aliases = {
  '/raschet': '/calculator',
  '/calc': '/calculator',
  '/raschet/usloviya': '/calculator#terms',
  '/uslugi': '/services',
  '/vlezet': '/tools/volume#fit',
  '/obem': '/tools/volume',
  '/tools': '/tools/volume',
  '/assistent': '/ai-assistant',
  '/kejsy': '/cases',
  '/novosti': '/news',
  '/otsledit': '/tracking',
  '/kabinet': '/lk',
  '/cabinet': '/lk',
  '/vhod': '/lk',
  '/raschet/sohranennye': '/lk#quotes',
};
const glyphs = [
  'M3 20h18M6 17V9m6 8V9m6 8V9M2 6l10-4 10 4v1H2Z',
  'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6m5-7 8 8m-5 0h5v-5',
  'M12 2 2 7.5v10L12 23l10-5.5v-10ZM2 7.5 12 13l10-5.5M12 13v10M7 5l10 5.5',
  'M10 3Q11 11 19 12Q11 13 10 21Q9 13 1 12Q9 11 10 3ZM19 1v6m-3-3h6m-2 13v4m-2-2h4',
  'M3 7h18v13H3ZM8 7V4h8v3M3 11q9 5 18 0M12 12v3',
  'M4 3h14v16a2 2 0 004 0V8h-4M4 3v16q0 2 2 2h14M8 8h6m-6 4h6m-6 4h4',
  'M4 12h16m-6-6 6 6-6 6',
  'M6 18 18 6M6 6h12v12',
];
const icon = (i) => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${glyphs[i]}"/></svg>`;
const tel = '<a href="tel:+79535505654">+7 953 550-56-54</a>';
const channels =
  tel + '<a href="https://t.me/iomasd">Telegram ↗</a><a href="https://wa.me/79535505654">WhatsApp ↗</a>';
const lead = '<button type="button" data-lead>Оставить заявку</button>';
const calc = '<a class="button primary" href="/calculator">Рассчитать доставку ' + icon(6) + '</a>';
const tiles = [
  ['/tnved', 'Таможенные платежи', 'Код ТН ВЭД, пошлина и НДС'],
  ['/tools/volume#fit', 'Влезет ли груз', 'Подбор контейнера или фуры'],
  ['/tools/volume', 'Объём груза', 'Габариты, вес и плотность'],
  ['/ai-assistant', 'AI-ассистент', 'Задать вопрос по ВЭД'],
  ['/cases', 'Кейсы', 'Маршруты и примеры грузов'],
  ['/news', 'Новости ВЭД', 'Что меняется в логистике'],
];
function header(path, user) {
  const current = (url) => (path === url ? ' aria-current="page"' : '');
  const link = (url, text) => `<a href="${url}"${current(url)}>${esc(text)}</a>`;
  const tools = ['/tnved', '/tools/volume', '/ai-assistant', '/knowledge'];
  return `<header><div class="wrap bar"><a class="brand" href="/"${current('/')}>iomastavka<span>.</span></a>
    <button id="menu" aria-controls="nav" aria-expanded="false">Меню</button>
    <nav id="nav">${link('/services', 'Услуги')}${link('/calculator', 'Калькулятор')}
    <details class="dropdown"><summary class="${tools.includes(path) ? 'selected' : ''}">Инструменты ВЭД</summary><div>${tools.map((u) => link(u, titles[u])).join('')}</div></details>
    ${link('/cases', 'Кейсы')}${link('/news', 'Новости')}${link('/tracking', 'Трекинг')}${link('/contacts', 'Контакты')}</nav>
    ${
      user.role === 'guest'
        ? `<a class="button sign" href="/lk"${current('/lk')}>Войти ${icon(7)}</a>`
        : `<details class="dropdown account"><summary${current('/lk')}>${esc(user.name || 'Кабинет')}</summary><div><small>${user.role === 'admin' ? 'Администратор' : 'Клиент'}</small>${link('/lk', 'Личный кабинет')}${user.role === 'admin' ? link('/rabota', 'Работа и CRM') : link('/lk#quotes', 'Мои КП')}${link('/lk#profile', 'Профиль')}<button data-logout>Выйти</button></div></details>`
    }
    </div></header>`;
}
function home() {
  return `<section class="hero"><div class="copy">
    <div class="directions">${['Китай → Россия', 'Европа → Россия', 'Выкуп и оплата'].map((x, i) => `<button data-dir="${i}" aria-pressed="${i === 0}">${x}</button>`).join('')}</div>
    <h1>Из Китая — в Россию.<br><span>Под ключ.</span></h1>
    <p id="intro">Заберём груз у поставщика, оформим документы и доставим до вашего склада. Сравните сроки и стоимость перевозки.</p>
    <div class="actions">${calc}${lead}</div></div>
    <div class="art" aria-hidden="true"><img src="/route-art.svg" alt=""><span id="origin">Шанхай</span><span id="destination">Москва</span></div>
    </section><section class="tiles" aria-label="Сервисы">${tiles.map(([url, name, hint], i) => `<a href="${url}">${icon(i)}<div><strong>${name}</strong><small>${hint}</small></div>${icon(7)}</a>`).join('')}</section>`;
}
const field = (label, name, attrs = '') => `<label>${label}<input name="${name}" ${attrs}></label>`;
const number = (label, name, attrs = '') =>
  field(label, name, 'type="number" step="any" min="0" inputmode="decimal" ' + attrs);
const positive = 'required min="0.000001"';
const choice = (label, name, items) =>
  `<label>${label}<select name="${name}">${Object.entries(items)
    .map(([k, v]) => `<option value="${k}">${v}</option>`)
    .join('')}</select></label>`;
const check = (name, label) => `<label class="check"><input type="checkbox" name="${name}">${label}</label>`;
const status = '<p role="status"></p>';
const submit = (text) => `<button class="primary">${text}</button>${status}`;
const currency = choice('Валюта', 'currency', { RUB: '₽', USD: 'USD', CNY: 'CNY', EUR: 'EUR' });
const transport = choice('Транспорт', 'transport', {
  all: 'Сравнить все',
  auto: 'Авто',
  rail: 'Ж/Д',
  sea: 'Море',
  air: 'Авиа',
});
const dimensions = `<div class="grid">${['Длина', 'Ширина', 'Высота'].map((l, i) => number(l, ['length', 'width', 'height'][i])).join('')}
  ${choice('Единицы', 'unit', { cm: 'см', mm: 'мм', m: 'м' })}${field('Мест', 'count', 'type="number" min="1" value="1" required')}</div>`;
const customs = `<div class="grid">${field('Код ТН ВЭД', 'code', 'inputmode="numeric" placeholder="10 цифр"')}
  ${number('Стоимость товара', 'value')}${currency}${number('До границы, USD', 'freight')}${number('Вес нетто, кг', 'net')}${number('Количество / площадь', 'qty')}</div>`;
function service(name, text, options) {
  return `<div>${check(name + 'On', text)}<fieldset class="grid" disabled hidden>${options}</fieldset></div>`;
}
function calculator(settings) {
  const { declarant, chz, markups } = rules(settings);
  const rub = (n) => Number(n).toLocaleString('ru-RU') + ' ₽';
  return `<div class="panel"><div class="tabs"><button data-tab="manual" aria-pressed="true">Ввести параметры вручную</button><button data-tab="upload" aria-pressed="false">Загрузить инвойс / упаковочный лист (AI-разбор)</button></div>
  <form id="invoice" hidden><label class="drop">Перетащите файлы или выберите на устройстве<input type="file" multiple name="files" required accept=".pdf,.xls,.xlsx,.doc,.docx,.png,.jpg,.jpeg,.webp,.csv"><small>PDF, Excel, Word или фото · до 6 файлов по 15 МБ, всего до 40 МБ</small></label>
  <small>Для разбора документы передаются AI-провайдеру. Уберите лишние персональные данные.</small>${submit('Разобрать документы')}</form>
  <form id="estimate"><div id="parsed"></div><div class="grid">
  ${field('Откуда', 'from', 'placeholder="Шанхай" list="departures" maxlength="120"')}${field('Куда', 'to', 'placeholder="Москва" list="arrivals" maxlength="120"')}
  ${number('Вес брутто, кг *', 'weight', positive)}${number('Объём, м³ *', 'volume', positive)}
  ${transport}${choice('Условия поставки', 'incoterms', { EXW: 'EXW', FOB: 'FOB', FCA: 'FCA', CIF: 'CIF', DAP: 'DAP', DDP: 'DDP' })}
  </div><datalist id="departures"></datalist><datalist id="arrivals"></datalist>
  <small>* Обязательные поля. Если пропустить города, используем Шанхай и Москву.</small>
  <details id="terms"><summary>Габариты и особые условия</summary><p>Габариты одного места. Объём посчитается автоматически.</p>${dimensions}
  ${choice('Класс опасности по MSDS', 'dangerClass', { '': 'Неопасный', ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 1, 'Класс ' + (i + 1)])) })}</details>
  <details><summary>Оформление, маркировка и автовывоз</summary>
  ${service('clearance', 'Таможенное оформление', choice('Вариант', 'clearance', { ecp: 'ЭЦП клиента · ' + rub(declarant.ecp), broker: 'Печать брокера · ' + rub(declarant.broker) }))}
  ${service('marking', 'Маркировка «Честный знак»', choice('Вариант', 'marking', { first: 'Первый раз · ' + rub(chz.first) + ' + ' + rub(chz.perUnit) + '/шт.', work: 'Повторно · ' + rub(chz.work) + ' + ' + rub(chz.perUnit) + '/шт.' }) + field('Штук', 'units', 'type="number" min="1" required'))}
  ${check('delivery', 'Автовывоз по РФ · +' + rub(markups.delivery.amount) + ' к базовой ставке')}
  ${service('empty', 'Сдача порожнего контейнера в Москве и МО', choice('Место сдачи', 'empty', { inside: 'Внутри МКАД · 30 000–40 000 ₽', outside: 'За МКАД · +120 ₽/км' }) + number('За МКАД, км', 'outsideKm', positive + ' disabled'))}</details>
  <details><summary>Пошлина и НДС по коду ТН ВЭД</summary>${customs}</details>
  <div class="actions">${submit('Рассчитать стоимость')}<a href="/tools/volume">Проверить вместимость ↗</a></div></form></div>
  <section id="results" tabindex="-1" hidden class="panel"></section>`;
}
function volume() {
  return `<form class="panel" id="volume"><h2>Габариты одного места</h2><p>Укажите размеры одинаковых мест и вес одной упаковки.</p>${dimensions}
  <div class="grid">${number('Вес места, кг', 'kg', positive)}
  ${choice('Оборудование', 'equipment', { auto: 'Сравнить все', '20DC': '20DC', '40HC': '40HC', truck: 'Фуры', FR: 'Flat Rack · спецзапрос' })}
  ${choice('Доставка', 'transport', { all: 'Все варианты', sea: 'Море', rail: 'Ж/Д', auto: 'Авто' })}</div>
  <div id="pair" hidden>${check('paired', 'Есть второй 20DC для отправки в паре')}</div><p id="rule"></p>
  ${submit('Проверить вместимость')}</form><div id="results" class="panel" hidden></div>`;
}
function account(role) {
  if (role === 'guest')
    return `<section class="panel narrow"><div class="tabs"><a href="/lk">Войти</a><a href="#register">Регистрация</a></div>
    <form id="login">${field('Почта или логин', 'login', 'autocomplete="username" required')}${field('Пароль', 'password', 'type="password" required autocomplete="current-password"')}${check('remember', 'Запомнить меня')}${submit('Войти')}<a href="#forgot">Забыли пароль?</a></form>
    <form id="register" hidden>${field('Имя и фамилия', 'name', 'required')}${field('Почта', 'email', 'type="email" required')}${field('Компания', 'company')}${field('Телефон', 'phone', 'type="tel"')}${field('Пароль', 'password', 'type="password" minlength="8" autocomplete="new-password" required')}${submit('Создать аккаунт')}</form>
    <form id="forgot" hidden>${field('Почта', 'email', 'type="email" required')}${submit('Восстановить пароль')}</form></section>`;
  return `<div class="panel"><div class="tabs">${role === 'admin' ? '<a href="/rabota">Работа и CRM ↗</a><a href="/ekspeditory">Экспедиторы ↗</a>' : '<a href="#shipments">Мои грузы</a><a href="#quotes">Мои КП</a>'}<a href="#profile">Профиль</a></div>
  <div id="accountContent"></div><div class="actions"><a href="/akkaunt">Расширенные настройки ↗</a><button data-logout>Выйти</button></div></div>`;
}
function contents(p, role, settings) {
  switch (p) {
    case '/':
      return home();
    case '/calculator':
      return calculator(settings);
    case '/tools/volume':
      return volume();
    case '/tnved':
      return `<form class="panel" id="customs"><p>Введите код товара. Для расчёта в рублях добавьте стоимость, фрахт и вес.</p>${customs}${submit('Проверить код')}</form><div class="panel" hidden id="results"></div>`;
    case '/services':
      return `<section class="cards">${[
        ['Китай → Россия', 'Сборные партии, контейнеры и фуры. Сравним авто, Ж/Д, море и авиа.'],
        ['Европа → Россия', 'Проверим ограничения на товар и маршрут. Согласуем доступную схему перевозки.'],
        ['Выкуп и оплата', 'Проверим инвойс, согласуем условия выкупа и документы для оплаты поставщику.'],
        [
          'Сертификация и маркировка',
          'Уточним требования к ДС, СС, РУ для медизделий и маркировке «Честный знак».',
        ],
      ]
        .map(
          ([h, t]) =>
            `<article class="panel"><h2>${h}</h2><p>${t}</p><button data-lead="${h}">Запросить условия ↗</button></article>`,
        )
        .join('')}</section>
    <h2>Как проходит доставка</h2><ol class="steps">${['Поставщик в Китае', 'Склад консолидации', 'Таможенное оформление', 'Ваш склад в РФ'].map((x, i) => `<li><small>0${i + 1}</small>${x}</li>`).join('')}</ol>${calc}`;
    case '/knowledge':
      return `<div class="panel">${chapters.map(([h, t], i) => `<details id="chapter${i}" ${i === 0 ? 'open' : ''}><summary>${h}</summary><p>${t}</p></details>`).join('')}<a href="/stati">Все статьи →</a></div>`;
    case '/news':
    case '/cases':
      return `<div aria-label="Загрузка" class="cards" id="feed"><div class="skeleton"></div><div class="skeleton"></div></div><template id="fallback">${p === '/cases' ? DEFAULT_CASES.map((c) => `<article class="panel"><h2>${esc(c.goods)}</h2><b>${esc(c.from)} → ${esc(c.to)}</b><p>${esc(c.note)}</p></article>`).join('') : `<article class="panel"><small>Из архива · 03.09.2026</small><h2>Перевозки по железной дороге между Китаем и Россией</h2><a href="https://www.tks.ru/logistics/2026/09/03/0002/rzhd-prognoziruyut-istoricheskij-maksimum-perevozok-gruzov-s-kitaem-v-2026-godu/">Прогноз РЖД на TKS ↗</a></article><article class="panel"><small>Гид</small><h2>Погранпереходы России и Китая</h2><a href="/stati/pogranperehody-rossiya-kitaj">Читать статью →</a></article>`}</template>`;
    case '/contacts':
      return `<div class="cards"><article class="panel"><h2>Связаться с логистом</h2><div class="contact">${channels}${lead}</div></article><article class="panel"><h2>Реквизиты</h2><div id="legal" class="skeleton"></div></article></div>`;
    case '/privacy':
      return `<article class="panel"><p>Для расчёта используются маршрут, параметры груза и загруженные документы. При автоматическом разборе документы передаются настроенному провайдеру AI. Не загружайте лишние данные.</p><p>Расчёт по документам сам по себе не создаёт заявку. При отправке заявки с вашего согласия контакты и параметры поставки передаются компании для подготовки предложения и связи с вами.</p><p>Кабинет использует cookie для авторизации. По вопросам обработки или удаления данных обратитесь к логисту.</p><div class="actions">${channels}</div></article>`;
    case '/ai-assistant':
      return `<section class="panel chat"><div id="messages" role="log"><p>Что вы хотите перевезти? Расскажите про груз или прикрепите инвойс.</p></div><div class="actions"><button data-ask>Какие документы нужны?</button><button data-ask>Чем EXW отличается от FOB?</button></div><form id="chat"><label>Сообщение<textarea name="text" rows="2" maxlength="4000"></textarea></label><div class="actions"><input type="file" name="file" multiple aria-label="Документы">${submit('Отправить')}</div></form></section>`;
    case '/tracking':
      return role === 'admin'
        ? '<section id="trackView" class="open"><div class="tl"></div></section>'
        : `<div class="panel"><p>Статус доступен владельцу груза в личном кабинете.</p>${role === 'client' ? '<label>Номер груза или накладной<input id="trackFilter" type="search"></label><div id="shipments"></div>' : '<a class="button primary" href="/lk?next=tracking">Войти и отследить</a>'}</div>`;
    case '/lk':
      return account(role);
    case '/zayavka':
      return '<div id="directLead" class="panel narrow"></div>';
  }
}
function mount(app, portal) {
  app.get('/api/manager/contacts', portal.admin, (req, res) =>
    res
      .set('Cache-Control', 'private, no-store')
      .json({ ok: true, items: require('./private-contacts').contacts }),
  );
  for (const file of ['site.css', 'site.js', 'route-art.svg'])
    app.get('/' + file, (req, res) =>
      res.sendFile(require('path').join(__dirname, file), { cacheControl: false }),
    );
  for (const [old, path] of Object.entries(aliases)) app.get(old, (req, res) => res.redirect(302, path));
  app.get(Object.keys(titles), (req, res) => {
    const p = req.path.replace(/\/$/, '').toLowerCase() || '/';
    const user = portal.roleOf(req);
    const settings = portal.store.load().settings || {};
    if (user.role === 'admin' && settings.adminProfile?.name) user.name = settings.adminProfile.name;
    const title = titles[p],
      track = p === '/tracking' && user.role === 'admin';
    const site = esc((process.env.SITE_URL || 'https://iomastavki.onrender.com').replace(/\/$/, ''));
    res.set('Cache-Control', 'private, no-store').vary('Cookie').type('html')
      .send(`<!doctype html><html lang="ru"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${title} — iomastavka</title><link rel="canonical" href="${site}${p}">
    <meta name="description" content="${title}. Международная логистика, таможенное оформление и доставка до склада.">
    <script nonce="${req.cspNonce}">document.documentElement.classList.add("js")</script>
    ${track ? '<link rel="stylesheet" href="/tools.css"><script defer src="/tools.js"></script>' : ''}
    <link rel="stylesheet" href="/site.css"><script defer src="/site.js"></script></head>
    <body class="role-${user.role} ${p === '/' ? 'home' : ''}">${header(p, user)}
    <main class="wrap">${p === '/' || track ? '' : `<h1>${title}</h1>`}${contents(p, user.role, settings.contract)}</main>
    <footer class="wrap">${channels}<a href="/privacy"${p === '/privacy' ? ' aria-current="page"' : ''}>Политика конфиденциальности</a></footer></body></html>`);
  });
}
module.exports = { mount, titles };
