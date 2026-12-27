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
  '/': 'Доставка грузов из любой точки мира в Россию под ключ',
  '/calculator': 'Калькулятор доставки',
  '/tnved': 'Проверка ТН ВЭД',
  '/tools': 'Инструменты',
  '/tools/volume': 'Объём и вместимость',
  '/ai-assistant': 'AI-ассистент',
  '/services': 'Услуги',
  '/cases': 'Кейсы',
  '/news': 'Новости ВЭД',
  '/tracking': 'Отследить груз',
  '/knowledge': 'Гид по доставке',
  '/contacts': 'Контакты',
  '/lk': 'Личный кабинет',
  '/privacy': 'Конфиденциальность и обработка данных',
  '/zayavka': 'Заявка на перевозку',
};
const aliases = {
  '/raschet': '/calculator',
  '/calc': '/calculator',
  '/raschet/usloviya': '/calculator',
  '/uslugi': '/services',
  '/vlezet': '/tools/volume',
  '/obem': '/tools/volume',
  '/assistent': '/ai-assistant',
  '/kejsy': '/cases',
  '/novosti': '/news',
  '/otsledit': '/tracking',
  '/akkaunt': '/lk/settings',
  '/kabinet': '/lk',
  '/cabinet': '/lk',
  '/vhod': '/lk',
  '/raschet/sohranennye': '/lk#quotes',
};
const glyphs = [
  'M3 20h18M6 17V9m6 8V9m6 8V9M2 6l10-4 10 4v1H2Z',
  'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6m5-7 8 8m-5 0h5v-5',
  'M12 2 2 7.5v10L12 23l10-5.5v-10ZM2 7.5 12 13l10-5.5M12 13v10M7 5l10 5.5',
  'M19.5 10c0 5-7.5 12-7.5 12S4.5 15 4.5 10a7.5 7.5 0 1 1 15 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  'M3 7h18v13H3ZM8 7V4h8v3M3 11q9 5 18 0M12 12v3',
  'M4 3h14v16a2 2 0 004 0V8h-4M4 3v16q0 2 2 2h14M8 8h6m-6 4h6m-6 4h4',
  'M4 12h16m-6-6 6 6-6 6',
  'M6 18 18 6M6 6h12v12',
  'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21a8 7 0 0 1 16 0',
  'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 4v3',
  'M5 10a7 7 0 1 1 14 0v4l2 3H3l2-3Zm5 10q2 3 4 0',
  'm6 9 6 6 6-6',
  'M10 3H4v18h6m-1-9h12m-5-5 5 5-5 5',
  'M5 2h14v20H5zM8 6h8v3H8zM8 13h1m3 0h1m3 0h.1M8 17h1m3 0h1m3 0h.1',
];
const icon = (i) => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${glyphs[i]}"/></svg>`;
const defaults = {
  person: 'Роман',
  phone: '+7 953 550-56-54',
  telegram: 'iomasd',
  counter: process.env.YANDEX_METRIKA_ID || '',
};
function contacts(settings) {
  const c = { ...defaults, ...settings.site };
  return `<div class="phone-line"><span${c.person === defaults.person ? '' : ' translate="no"'}>${esc(c.person)}</span> · <a href="tel:+${c.phone.replace(/\D/g, '')}">${esc(c.phone)}</a></div><div class="messengers"><a href="https://t.me/${esc(c.telegram)}">Telegram ↗</a> <a href="https://wa.me/${c.phone.replace(/\D/g, '')}">WhatsApp ↗</a></div>`;
}
function footer(settings, p) {
  const groups = [
    [
      'Услуги',
      ['Китай → Россия', 'Европа → Россия', 'Выкуп и оплата', 'Таможенное оформление', 'Под ключ с УПД'].map(
        (title, i) => ['/services#service-' + i, title],
      ),
    ],
    ['Инструменты', ['/calculator', '/tracking', '/tnved', '/tools/volume'].map((url) => [url, titles[url]])],
    [
      'Информация',
      [
        ['/cases', 'Кейсы'],
        ['/news', 'Новости ВЭД'],
        ['/knowledge', 'Гид по доставке'],
        ['/contacts', 'Контакты'],
      ],
    ],
  ];
  const link = ([url, label]) => `<a href="${url}"${url === p ? ' aria-current="page"' : ''}>${label}</a>`;
  return `<footer class="wrap sitemap">
    <nav id="mapLinks" aria-label="Карта сайта">
      <div class="reach"><a class="brand" href="/">iomastavka<span>.</span></a>${contacts(settings)}</div>
      ${groups.map(([title, links]) => `<div><b>${title}</b>${links.map(link).join('')}</div>`).join('')}
      ${link(['/privacy', 'Политика конфиденциальности'])}
    </nav>
  </footer>`;
}
const lead = '<button type="button" data-lead>Оставить заявку</button>';
const calc = '<a class="button primary" href="/calculator">Рассчитать доставку ' + icon(6) + '</a>';
const toolsIndex = [
  ['/tnved', 'Код, пошлина и НДС'],
  ['/tools/volume', 'Габариты, вес и транспорт'],
  ['/knowledge', 'Документы и маршруты'],
];
const tiles = [
  ['/calculator', 'По размерам или инвойсу', 13],
  ...toolsIndex,
  ['/tracking', 'Статус и документы', 3],
  ['/cases', 'Маршруты и примеры грузов', 4],
];
const utilities = {
  '/etrn': ['Электронные накладные', 'etrnRoot'],
  '/terminal': ['Терминальные расходы', 'terminalView'],
  '/po-rossii': ['Доставка по России', 'russiaView'],
  '/telefon': ['Телефон и часовой пояс', 'phoneView'],
  '/propis': ['Сумма прописью', 'propisView'],
};
const crmScripts = [
  'studio',
  'cities-db',
  'track',
  'ved',
  'contract',
  'crm-kit',
  'crm-ui',
  'crm-calc-ui',
  'ops-ui',
  'reminders-ui',
  'crm-tasks-ui',
  'crm-clients-ui',
  'crm-sys-ui',
  'tnved-ui',
  'crm-rates-ui',
  'fact',
  'crm-fact-ui',
  'journal-ui',
  'portal-ui',
  'crm-format',
];
const adminFiles = [
  ...new Set(
    [...crmScripts, 'tools', 'etrn-assist-ui']
      .map((name) => name + '.js')
      .concat(['crm.css', 'book.css', 'tools.css', 'etrn.css', 'workspace.css']),
  ),
];
const crm = require('node:fs').readFileSync(require('node:path').join(__dirname, 'crm.html'), 'utf8');
const workspace = {
  '/admin': 'Заявки и грузы клиентов',
  '/admin/calculator': 'Расчёт логиста',
  '/admin/rates': 'Тарифы, маржа и подрядчики',
  '/admin/news': 'Новости ВЭД и кейсы',
  '/admin/company': 'Настройки сайта',
  '/rabota': 'CRM',
  '/ekspeditory': 'Экспедиторы',
};
const sectionsCRM = {
  CRM: {
    inbox: 'Входящие',
    deals: 'Сделки',
    tasks: 'Задачи',
    clients: 'Клиенты',
    leads: 'Обработка заявок',
    ships: 'Управление перевозками',
    quotes: 'КП',
    wallet: 'Мои средства',
    analytics: 'Аналитика',
  },
  'Настройки CRM': {
    company: 'Компания',
    locked: 'Условия договора',
    timeoff: 'Отгулы',
    holidays: 'Праздники',
    mail: 'Почта',
    bot: 'ИИ-бот',
    security: 'Безопасность',
    journal: 'Журнал',
  },
  Расчёты: { ved: 'Калькулятор ВЭД', tnved: 'Коды ТН ВЭД', tariffs: 'Прайсы и условия агентов', agentrates: 'Ставки агентов' },
};
function tabs(p) {
  const active =
    p === '/ekspeditory'
      ? '/admin/rates'
      : utilities[p]
        ? '/admin/calculator'
        : p === '/rabota'
          ? '/admin'
          : p;
  return `<nav class="workspace" aria-label="Рабочие разделы">${Object.entries(workspace)
    .filter(([url]) => url.startsWith('/admin'))
    .map(([url, label]) => `<a href="${url}"${url === active ? ' aria-current="page"' : ''}>${label}</a>`)
    .join('')}</nav>`;
}
function crmIndex() {
  const groups = { ...sectionsCRM, Инструменты: { knowledge: 'Книга знаний' } };
  return `<details class="panel crm-index"><summary>Разделы CRM</summary><div class="grid">${Object.entries(
    groups,
  )
    .map(
      ([label, links]) =>
        `<div><strong>${label}</strong>${Object.entries(links)
          .map(([id, text]) => `<a href="#${id}">${text}</a>`)
          .join('')}</div>`,
    )
    .join('')}</div></details>`;
}
function portrait(user, initial) {
  return `<span data-initial translate="no"${user.hasAvatar ? ' hidden' : ''}>${initial}</span><img class="avatar-photo" alt="" ${user.hasAvatar ? 'src="/api/account/avatar"' : 'hidden'}>`;
}
function displayUser(user, settings) {
  const name = settings?.adminProfile?.name;
  return user.role === 'admin'
    ? { ...user, name: name || user.name, hasAvatar: !!settings?.adminProfile?.avatar }
    : user;
}
function header(path, user) {
  const admin = user.role === 'admin';
  const link = (url, label = titles[url]) =>
    `<a href="${url}"${path === url || (url === '/tools' && tools.includes(path)) || (url === '/admin' && workspace[path]) ? ' aria-current="page"' : ''}>${esc(label)}</a>`;
  const tools = ['/tnved', '/tools/volume', '/knowledge'];
  const guest = user.role === 'guest';
  const name = user.name || (admin ? 'Администратор' : 'Клиент');
  const chevron = '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>';
  const avatar = esc(Array.from(name.trim())[0]?.toUpperCase() || '•');
  return `<header id="siteHeader"><div class="wrap bar">
    <a class="brand" href="/"${path === '/' ? ' aria-current="page"' : ''}>iomastavka<span>.</span></a>
    <button type="button" id="burger" aria-label="Меню сайта" aria-controls="siteMenu" aria-expanded="false">
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 6h18M3 12h18M3 18h18"/><path d="M5 5l14 14M19 5 5 19"/></svg>
    </button>
    <div id="siteMenu">
      <nav id="publicLinks" aria-label="Разделы сайта">
        ${link('/services')}${link('/calculator', 'Калькулятор')}${link('/tracking')}${link('/cases')}${link('/news')}
        ${link('/tools')}
      </nav>
      <div class="preferences">
        <button id="theme" type="button" aria-pressed="false"><svg viewBox="0 0 24 24"><path/></svg><span>Тёмная тема</span></button>
        <button id="language" aria-controls="languages" aria-label="Язык" aria-expanded="false"><b>RU</b>${chevron}</button>
        <div id="languages" class="flyout" translate="no"><button data-language="ru">RU · Русский</button><button data-language="en">EN · English</button><button data-language="zh">中文 · 简体中文</button><button data-language="tr">TR · Türkçe</button></div>

      </div>
    </div>
    ${
      guest
        ? `<a class="button" id="signIn" href="/lk"${path === '/lk' ? ' aria-current="page"' : ''}>Войти</a>`
        : `<div class="user-menu">
        <button type="button" id="accountLink" aria-expanded="false" aria-controls="accountMenu" aria-label="Личный кабинет">${portrait(user, avatar)}</button>
        <div id="accountMenu" class="flyout">
          <div class="menu-person"><strong translate="no">${esc(name)}</strong>${name === (admin ? 'Администратор' : 'Клиент') ? '' : `<small>${admin ? 'Администратор' : 'Клиент'}</small>`}</div>
          ${link('/lk', 'Мои грузы и заявки')}
          ${link('/lk#settings', 'Настройки профиля')}
          ${admin ? link('/admin', 'Панель администратора') : ''}
          <button type="button" data-logout>Выйти</button>
        </div></div>`
    }
  </div></header>`;
}

const transportGrid = require('node:fs').readFileSync(
  require('node:path').join(__dirname, 'transport.html'),
  'utf8',
);
function home() {
  return `<section class="hero"><div class="copy">
    <h1>Доставим груз<br>из любой точки мира<br><span>в Россию под ключ</span></h1>
    <p id="intro">Онлайн-расчёт из Китая. Другие страны — по заявке.</p>
    <div class="actions">${calc}${lead}</div></div>
    <div class="transport-panel">${transportGrid}</div>
    </section><section class="tiles" aria-label="Сервисы">${tiles.map(([url, hint, glyph], i) => `<a href="${url}">${icon(glyph ?? i - 1)}<div><strong>${titles[url]}</strong> <small>${hint}</small></div>${icon(7)}</a>`).join('')}</section>`;
}
const field = (label, name, attrs = '') => `<label>${label}<input name="${name}" ${attrs}></label>`;
const number = (label, name, attrs = '') =>
  field(
    label,
    name,
    'type="number" step="any" inputmode="decimal" ' + (attrs.includes('min=') ? '' : 'min="0" ') + attrs,
  );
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
const terms = {
  EXW: 'Забираем груз у поставщика.',
  FOB: 'От порта отправления. Поставщик грузит товар на судно.',
  FCA: 'От места передачи груза перевозчику. Уточните адрес у поставщика.',
  CIF: 'Продавец оплатит фрахт и страховку до порта. Уточните у логиста цену оставшегося пути.',
  DAP: 'Продавец доставляет до места, импорт оформляет покупатель.',
  DDP: 'Продавец оплачивает доставку и импортные платежи.',
};
const steps = `<ol id="steps">${['Схема работы', 'Маршрут и груз', 'Стоимость'].map((label, i) => `<li><span>${i + 1}</span>${label}</li>`).join('')}</ol>
<section id="schemes" tabindex="-1"><h2>Как будем работать?</h2><p>Выберите формат сотрудничества, чтобы перейти к расчёту</p>
<div class="scenarios">${Object.entries(require('./customer-pricing').scenarios)
  .map(
    ([id, [name, hint]], i) =>
      `<button type="button" aria-pressed="false" name="scenario" data-scheme="${esc(name)}" value="${id}"><span>${icon([1, 0, 4][i])}<i aria-hidden="true"></i></span><strong>${name} <b aria-hidden="true">→</b></strong><small>${hint}</small></button>`,
  )
  .join('')}</div></section>`;
const shipmentFields = `
  <input type="hidden" name="volume">
  <div class="route-fields">
    ${field('Откуда', 'from', 'placeholder="Шанхай" maxlength="120"')}
    ${field('Куда', 'to', 'placeholder="Москва" maxlength="120"')}
    <label class="incoterm">Инкотермс<select name="incoterms">${Object.entries(terms)
      .filter(([code]) => ['EXW', 'FOB', 'FCA', 'CIF'].includes(code))
      .map(([code, hint]) => `<option title="${hint}" data-hint="${hint}" value="${code}">${code}</option>`)
      .join('')}</select></label>
  </div>
  <div class="route-note"><small id="defaultRoute">Если пропустить города, используем Шанхай и Москву.</small><small id="termHint"></small></div>
  <div class="route-fields cargo-fields">
  ${number('Общий вес, кг *', 'weight', positive)}
  ${field('Мест, шт. *', 'count', 'type="number" min="1" step="1" required value="1" inputmode="numeric"')}
  ${check('weightOnly', 'Нет габаритов')}
  </div>
  <fieldset id="sizeFields"><legend>Габариты одного места</legend>${['Длина', 'Ширина', 'Высота'].map((l, i) => number(l + ' *', ['length', 'width', 'height'][i], positive)).join('')}
  ${choice('Единицы', 'unit', { cm: 'см', mm: 'мм', m: 'м' })}</fieldset>
  <div class="volume-total"><span>Общий объём</span><output id="totalVolume"></output></div>
  <small id="weightNote" class="notice" hidden></small>`;
function calculator(settings, professional = false) {
  const { declarant, chz, markups, arrival } = rules(settings);
  const rub = (n) => Number(n).toLocaleString('ru-RU') + ' ₽';
  return `${professional ? '' : steps}<div class="panel" id="inputs" ${professional ? '' : 'hidden'}>${professional ? '' : '<button id="backScheme" type="button">← <span></span></button>'}<div class="tabs"><button data-tab="manual" aria-pressed="true">${professional ? 'Ввести параметры вручную' : 'Вручную'}</button><button data-tab="upload" aria-pressed="false">${professional ? 'Загрузить инвойс / упаковочный лист (AI-разбор)' : 'Инвойс или упаковочный лист'}</button></div>
  <form id="invoice" hidden><label class="drop">Перетащите файлы или выберите на устройстве<input type="file" multiple name="files" required accept=".pdf,.xls,.xlsx,.doc,.docx,.png,.jpg,.jpeg,.webp,.csv"><small>PDF, Excel, Word или фото · до 6 файлов по 15 МБ, всего до 40 МБ</small></label>
  <small>Для разбора документы передаются AI-провайдеру. Уберите лишние персональные данные. Можно выбрать ручной ввод и приложить документы только для логиста.</small>${submit('Разобрать документы')}</form>
  <form id="estimate"><div id="parsed"></div>
  ${
    professional
      ? `
  <div class="grid">
  ${field('Откуда', 'from', 'placeholder="Шанхай" maxlength="120"')}${field('Куда', 'to', 'placeholder="Москва" maxlength="120"')}
  ${number('Вес брутто, кг *', 'weight', positive)}${number('Объём, м³ *', 'volume', positive)}
  ${transport + choice('Условия поставки', 'incoterms', Object.fromEntries(Object.keys(terms).map((k) => [k, k])))}
  </div>
  <small>* Обязательные поля. Если пропустить города, используем Шанхай и Москву.</small>`
      : shipmentFields
  }
  ${
    professional
      ? `<details id="terms"><summary>Габариты и особые условия</summary><p>Габариты одного места. Объём посчитается автоматически.</p>${dimensions}
  ${choice('Класс опасности по MSDS', 'dangerClass', { '': 'Неопасный', ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 1, 'Класс ' + (i + 1)])) })}</details>
  <details><summary>Оформление, маркировка и автовывоз</summary>
  ${service('clearance', 'Таможенное оформление · за заказ', choice('Вариант', 'clearance', { ecp: 'ЭЦП клиента · ' + rub(declarant.ecp), broker: 'Печать брокера · ' + rub(declarant.broker) }))}
  ${service('marking', 'Маркировка «Честный знак»', choice('Вариант', 'marking', { first: 'Первый раз · ' + rub(chz.first) + ' за заказ + ' + rub(chz.perUnit) + '/шт.', work: 'Повторно · ' + rub(chz.work) + ' за заказ + ' + rub(chz.perUnit) + '/шт.' }) + field('Штук', 'units', 'type="number" min="1" required'))}
  ${check('delivery', 'Автовывоз по РФ · +' + rub(markups.delivery.amount) + ' за единицу транспорта')}
  ${service('empty', 'Нужно вернуть порожний контейнер · за контейнер', choice('Место сдачи', 'empty', { inside: 'Внутри МКАД · ' + rub(arrival.emptyMin) + '–' + rub(arrival.emptyMax), outside: 'За МКАД · +' + rub(arrival.outsideKm) + '/км' }) + number('За МКАД, км', 'outsideKm', positive + ' disabled'))}</details>
  <details><summary>Пошлина и НДС по коду ТН ВЭД</summary>${customs}</details>`
      : ''
  }
  <div class="actions">${submit('Рассчитать стоимость')}${professional ? '<a href="/tools/volume">Проверить вместимость ↗</a>' : ''}</div></form></div>
  <section id="results" tabindex="-1" hidden class="panel"></section>`;
}
function volume(saved) {
  const { dc20, fcl_rail } = require('./estimate').mergeTariffs(saved);
  const equipment = [
    ['20DC', dc20, 2280],
    ['40HC', fcl_rail, 2585],
  ].map(([name, c, door]) => [name, c.lengthMm, c.widthMm, c.heightMm, c.capM3, door, c.capKg]);
  return `<form class="panel" id="volume" data-equipment="${esc(JSON.stringify(equipment))}"><h2>Габариты одного места</h2><p>Укажите размеры одинаковых мест и вес одной упаковки.</p>${dimensions}
  <div class="grid">${number('Вес места, кг', 'kg', positive)}
  ${choice('Оборудование', 'equipment', { auto: 'Сравнить все', '20DC': '20DC', '40HC': '40HC', truck: 'Фуры', FR: 'Flat Rack · спецзапрос' })}
  ${choice('Доставка', 'transport', { all: 'Все варианты', sea: 'Море', rail: 'Ж/Д', auto: 'Авто' })}</div>
  <div id="pair" hidden>${check('paired', 'Есть второй 20DC для отправки в паре')}</div><p id="rule"></p>
  ${submit('Проверить вместимость')}</form><div id="results" class="panel" hidden></div>`;
}
function account(role, user = {}) {
  if (role === 'guest')
    return `<section class="panel narrow"><div class="tabs"><a href="/lk">Войти</a><a href="#register">Регистрация</a></div>
    <form id="login">${field('Почта или логин', 'login', 'autocomplete="username" required')}${field('Пароль', 'password', 'type="password" required autocomplete="current-password"')}${check('remember', 'Запомнить меня')}${submit('Войти')}<a href="#forgot">Забыли пароль?</a></form>
    <form id="register" hidden>${field('Имя и фамилия', 'name', 'required')}${field('Почта', 'email', 'type="email" required')}${field('Компания', 'company')}${field('Телефон', 'phone', 'type="tel"')}${field('Пароль', 'password', 'type="password" minlength="8" autocomplete="new-password" required')}${submit('Создать аккаунт')}</form>
    <form id="forgot" hidden>${field('Почта', 'email', 'type="email" required')}${submit('Восстановить пароль')}</form></section>`;
  const admin = role === 'admin';
  const label = admin ? 'Администратор' : 'Клиент';
  const name = user.name && user.name !== label ? user.name : '';
  const sections = [
    ['shipments', 'Мои грузы'],
    ['settings', 'Настройки профиля'],
    ['notifications', 'Уведомления и безопасность'],
  ];
  return `<section class="panel account-shell">
    <div class="account-person"><span class="initial">${portrait(user, esc(Array.from(name || label)[0].toUpperCase()))}</span>
      <div><strong id="identity" translate="no">${esc(name)}</strong><small>${label}</small></div>
    </div>
    <nav class="account-tabs" aria-label="Разделы кабинета">${sections.map(([key, title]) => `<button type="button" data-section="${key}" aria-expanded="false" aria-controls="section-${key}">${title}</button>`).join('')}</nav>
    ${sections.map(([key]) => `<div class="account-body" id="section-${key}" hidden></div>`).join('')}
    <button class="account-row" data-logout>${icon(12)}<span>Выйти</span></button>
  </section>`;
}
function feed(path, config) {
  const news = path === '/news';
  const rows = news ? config.newsPosts : config.cases;
  const safe = news
    ? require('./news-pub').readyForIndex
    : (item) => item && !require('./private-contacts').contains(item);
  const items = (Array.isArray(rows) ? rows : news ? [] : DEFAULT_CASES).filter(safe);
  const cards = items.slice(0, 60).map((item) => {
    if (news) {
      const date = new Date(item.pubDate || item.createdAt);
      const photo = item.photos?.[0]?.url;
      const cover = /^https:\/\//i.test(photo) ? photo : '/route-art.svg';
      return `<article class="panel"><img alt="" data-cover loading="lazy" referrerpolicy="no-referrer" src="${esc(cover)}"><small>${esc(item.outlet)}${isNaN(date) ? '' : ' · ' + date.toLocaleDateString('ru-RU')}</small><h2>${esc(item.title)}</h2><p>${esc(item.lead)}</p><a href="/news/${encodeURIComponent(item.slug)}">Читать статью →</a></article>`;
    }
    const photo = item.photo
      ? `<img loading="lazy" alt="" src="/api/cases/${encodeURIComponent(item.id)}/photo?v=${encodeURIComponent(item.photoV || '1')}">`
      : '';
    const stats = [
      item.weight && Number(item.weight).toLocaleString('ru-RU') + ' кг',
      item.volume && Number(item.volume).toLocaleString('ru-RU') + ' м³',
      item.places && item.places + ' мест',
    ]
      .filter(Boolean)
      .map(esc)
      .join(' · ');
    return `<article class="panel">${photo}<h2>${esc(item.goods)}</h2><b>${esc(item.from)} → ${esc(item.to)}</b><small>${stats}</small><p>${esc(item.note)}</p><a href="/calculator?weight=${+item.weight || ''}&amp;volume=${+item.volume || ''}">Рассчитать похожий груз →</a></article>`;
  });
  const first =
    cards.slice(0, 8).join('') ||
    (news
      ? `<article class="panel"><div class="rail-cover" aria-hidden="true"><svg viewBox="0 0 440 195" preserveAspectRatio="xMidYMid slice"><g fill="none" stroke="currentColor">${Array.from({ length: 14 }, (_, i) => `<path opacity="${0.3 + i / 24}" d="M-10 ${15 + i * 9}H76 Q120 ${15 + i * 9} 175 ${95 + i * 6} T290 ${80 + i * 6} T460 ${35 + i * 7}"/>`).join('')}</g><circle cx="76" cy="87" r="8"/><circle cx="290" cy="128" r="8"/></svg></div><small>Из архива · 03.09.2026</small><h2>Перевозки по железной дороге между Китаем и Россией</h2><a href="/news/zhd-kitay-rossiya">Читать статью →</a></article><article class="panel"><img src="/route-art.svg" alt=""><small>Гид</small><h2>Погранпереходы России и Китая</h2><a href="/stati/pogranperehody-rossiya-kitaj">Читать статью →</a></article>`
      : '<p>Пока нет опубликованных кейсов.</p>');
  const more = cards.length > 8 ? `<template id="moreCards">${cards.slice(8).join('')}</template>` : '';
  return `<div class="cards ${news ? 'news-grid' : ''}" id="feed">${first}</div>${more}`;
}
function contents(p, role, settings, config = {}, user = {}) {
  const channels = contacts(config);
  if (utilities[p]) return `<section id="${utilities[p][1]}" class="tl"></section>`;
  switch (p) {
    case '/rabota':
      return crmIndex() + crm;
    case '/ekspeditory':
      return `<form class="panel" id="importRates">
      <h2>Ставки экспедиторов</h2>
      <label>Коммерческое предложение<input type="file" name="file" accept=".pdf,.csv,.xlsx,.xls,.doc,.docx,.txt,.png,.jpg,.jpeg"></label>
      <label>Или текст письма<textarea name="text" rows="3"></textarea></label>
      ${submit('Импортировать ставки')}</form>
      <div class="panel"><h2>Справочник</h2><label>Поиск<input type="search" id="findAgent" placeholder="Компания, контакт или направление"></label><div id="directory" class="directory"></div></div>`;

    case '/':
      return home();
    case '/tools':
      return `<section class="tiles tools-index">${toolsIndex
        .map(
          ([url, hint], i) =>
            `<a href="${url}">${icon(i)}<div><strong>${titles[url]}</strong><small>${hint}</small></div>${icon(7)}</a>`,
        )
        .join('')}</section>`;
    case '/calculator':
      return calculator(settings, false);
    case '/admin':
      return '<section id="dispatch"><div class="skeleton"></div></section>';
    case '/admin/calculator':
      return (
        calculator(settings, true) +
        `<details class="panel"><summary>Инструменты логиста</summary><div class="actions">${Object.entries(
          utilities,
        )
          .map(([url, [label]]) => `<a href="${url}">${label}</a>`)
          .join('')}</div></details>`
      );
    case '/admin/rates':
      return '<section class="panel" id="contractors"></section><div class="actions"><a href="/rabota#tariffs">Прайсы и условия агентов →</a><a href="/ekspeditory">Ставки экспедиторов →</a><a href="/rabota#knowledge">Книга знаний →</a></div><form id="tariffs" class="panel"><div class="skeleton"></div></form><form id="baseRates" class="panel"><div class="skeleton"></div></form>';
    case '/admin/company':
      return '<form id="siteSettings" class="panel"></form><section class="panel"><h2>Курсы валют ЦБ РФ</h2><p id="fxSnapshot" role="status"></p><button type="button" id="refreshFx">Обновить курсы</button></section><form id="company" class="panel"><div class="skeleton"></div></form>';
    case '/admin/news':
      return `<form id="editor" class="panel">
      ${field('Ссылка на оригинал', 'link', 'required type="url" maxlength="2000"')}
      <button type="button" id="draftArticle">Подготовить разбор по ссылке</button>
      <small id="draftNote" aria-live="polite"></small><section id="draftPreview" hidden></section>
      ${field('Заголовок', 'title', 'required maxlength="180"')}
      <label>Текст статьи<textarea name="body" rows="12" required maxlength="90000"></textarea></label>
      <div class="grid">${field('Автор статьи', 'author', 'required maxlength="120"')}${field('Источник — издание', 'outlet', 'required maxlength="150"')}</div>
      ${field('Автор оригинала, если указан', 'originalAuthor', 'maxlength="150"')}
      <small>От 900 знаков и 4 абзацев. Перед публикацией сверьте цифры, имена и выводы с оригиналом.</small>
      <small>Публикуйте собственные тексты или материалы с разрешением правообладателя. Указание источника само по себе не даёт права на перепечатку.</small>
      ${submit('Опубликовать')}</form><section id="publications"></section><section class="panel" id="caseEditor"></section>`;
    case '/tools/volume':
      return volume(config.tariffs);
    case '/tnved':
      return `<form class="panel" id="customs"><p>Введите код товара. Для расчёта в рублях добавьте стоимость, фрахт и вес.</p>${customs}${submit('Проверить код')}</form><div class="panel" hidden id="results"></div>`;
    case '/services':
      return `<section class="cards">${[
        ['Китай → Россия', 'Сборные партии, контейнеры и фуры. Сравним авто, Ж/Д, море и авиа.'],
        ['Европа → Россия', 'Проверим ограничения на товар и маршрут. Согласуем доступную схему перевозки.'],
        ['Выкуп и оплата', 'Проверим инвойс, согласуем условия выкупа и документы для оплаты поставщику.'],
        [
          'Таможенное оформление',
          'Проверим коды ТН ВЭД и документы, рассчитаем платежи и подготовим декларацию.',
        ],
        [
          'Поставка под ключ (УПД)',
          'Выкупим товар и оформим импорт на нашу компанию. Вы получите товар в России по договору поставки с УПД.',
        ],
        [
          'Сертификация и маркировка',
          'Уточним требования к ДС, СС, РУ для медизделий и маркировке «Честный знак».',
        ],
      ]
        .map(
          ([h, t], i) =>
            `<article id="service-${i}" class="panel"><h2>${h}</h2><p>${t}</p><button data-lead="${h}">Запросить условия ↗</button></article>`,
        )
        .join('')}</section>
    <h2>Как проходит доставка из Китая</h2><ol class="steps">${['Поставщик в Китае', 'Склад консолидации', 'Таможенное оформление', 'Ваш склад в РФ'].map((x, i) => `<li><small>0${i + 1}</small>${x}</li>`).join('')}</ol>${calc}`;
    case '/knowledge':
      const sections=['route','borders','incoterms','documents','hazards','medical','purchase','consolidation','density','leasing'];
      const links=['/calculator','/services','/calculator','/tnved','/tnved','/services','/services#service-2','/tools/volume','/tools/volume','/services'];
      return `<div class="panel guide">${chapters.map(([h, t], i) => `<details id="chapter${i}" ${i === 0 ? 'open' : ''}><summary id="${sections[i]}">${h}</summary><p>${t}</p><div class="actions"><a href="${links[i]}">${titles[links[i].split('#')[0]]} →</a><a href="#${sections[i]}">Ссылка на главу</a></div></details>`).join('')}<a href="/stati">Все статьи →</a></div>`;
    case '/news':
    case '/cases':
      return feed(p, config);
    case '/contacts':
      return `<article class="panel narrow"><h2>Связаться с логистом</h2><div class="contact">${channels}${lead}</div></article>`;
    case '/privacy':
      return `<article class="panel"><p>Для расчёта используются маршрут, параметры груза и загруженные документы. При выборе автоматического разбора содержимое документа может быть отправлено внешнему AI-провайдеру (Groq, Gemini или OpenRouter). Уберите лишние персональные данные. При ручном вводе файлы заявки обрабатываются локально и сохраняются для логиста. Уведомление о заявке содержит её номер и ссылку на кабинет.</p><p>Расчёт по документам сам по себе не создаёт заявку. При отправке заявки с вашего согласия контакты и параметры поставки передаются компании для подготовки предложения и связи с вами.</p><p>При вашем согласии Яндекс Метрика получает данные о посещении открытых страниц, переходах и кликах, включая запись действий Вебвизором. Вы можете отозвать согласие, очистив данные сайта в браузере.</p><p>Кабинет использует cookie для авторизации. По вопросам обработки или удаления данных обратитесь к логисту.</p><div class="actions">${channels}</div></article>`;
    case '/ai-assistant':
      return '<div class="panel narrow"><p>Задайте вопрос о маршруте, документах или стоимости доставки.</p><button class="primary" data-chat>Открыть чат</button></div>';
    case '/tracking':
      return role === 'admin'
        ? '<section id="trackView" class="tl"><div class="skeleton"></div></section>'
        : `<div class="panel track-card"><div class="track-line">${icon(1)}<span></span>${icon(4)}</div>
        <h2>Маршрут, статус и документы</h2>
        <p>${role === 'client' ? 'В кабинете доступны маршрут, статус и документы по вашим отправлениям.' : 'Войдите в кабинет, чтобы проверить отправление по номеру груза или накладной.'}</p>
        <form id="trackSearch"><label>Номер груза или накладной<input id="trackFilter" type="search" autocomplete="off" spellcheck="false" placeholder="Например: FESU5011022" maxlength="120" required></label>
        ${submit('Найти отправление')}</form>
        <div id="shipments" aria-live="polite" hidden></div></div>`;
    case '/lk':
    case '/lk/settings':
      return account(role, displayUser(user, config));
    case '/zayavka':
      return '<div id="directLead" class="panel narrow"></div>';
  }
}
function layout({
  req,
  p,
  title,
  body,
  user = { role: 'guest' },
  settings = {},
  desc,
  metadata = '',
  article = false,
  hideTitle = false,
}) {
  const track = p === '/tracking' && user.role === 'admin';
  const styles =
    p === '/rabota'
      ? ['crm', 'workspace', 'book']
      : p === '/etrn'
        ? ['crm', 'workspace', 'etrn']
        : track || utilities[p]
          ? ['tools']
          : [];
  const scripts =
    p === '/rabota'
      ? ['geo-data', ...crmScripts]
      : p === '/etrn'
        ? ['crm-kit', 'etrn-assist-ui']
        : track || utilities[p]
          ? ['tools']
          : [];

  const site = esc((process.env.SITE_URL || 'https://iomastavki.onrender.com').replace(/\/$/, ''));
  user = displayUser(user, settings);
  const counter = settings.site?.counter ?? defaults.counter;
  const analytics =
    user.role === 'guest' &&
    /^[1-9]\d{4,11}$/.test(counter) &&
    !['/lk', '/zayavka', '/ai-assistant'].includes(p);
  const active = article ? (p.startsWith('/news/') ? '/news' : '/knowledge') : p;
  return `<!doctype html><html lang="ru"><head>
    <meta charset="utf-8"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${esc(title)} — iomastavka</title><link rel="canonical" href="${site}${esc(p)}">
    <meta name="description" content="${esc(desc || title + '. Международная логистика, таможенное оформление и доставка до склада.')}">
    <script nonce="${req?.cspNonce || ''}">try{document.documentElement.dataset.iomaTheme=localStorage.getItem('iomastavka_theme3')==='dark'?'dark':'light'}catch{}</script>
    <script src="/localize.js" defer></script><script src="/shell.js" defer></script>${metadata}
    <link rel="stylesheet" href="/site.css">${['/tools/volume','/calculator','/admin/calculator'].includes(p)?'<script defer src="/capacity.js"></script>':''}<script defer src="/site.js"></script>
    ${styles.map((f) => `<link rel="stylesheet" href="/${f}.css">`).join('')}
    ${scripts.map((f) => `<script defer src="/${f}.js"></script>`).join('')}</head>
    <body class="role-${user.role} ${p === '/' ? 'home' : ''}">${header(active, user)}
    <main class="wrap ym-disable-keys ${['/calculator', '/tracking', '/tnved', '/tools/volume'].includes(p) ? 'ym-hide-content' : ''}${article ? ' reading' : ''}">${workspace[p] || utilities[p] ? tabs(p) : ''}${p === '/' || hideTitle ? '' : '<h1>' + esc(title) + '</h1>'}${body}</main>
    ${footer(settings, p)}
    ${analytics ? `<aside id="metrics" hidden data-counter="${counter}"><span>Разрешить Яндекс Метрике анализировать посещения и записывать действия на открытых страницах?</span> <a href="/privacy">Подробнее</a><button data-choice="yes">Разрешить</button><button data-choice="no">Отказаться</button></aside>` : ''}
    <aside id="assistantHint" hidden><span>Я AI-ассистент, могу подсказать по доставке и расчёту</span><button type="button" aria-label="Больше не показывать">×</button></aside>
    <button id="assistant"${p === '/ai-assistant' ? ' aria-current="page"' : ''} aria-label="AI-ассистент" aria-haspopup="dialog"><svg viewBox="0 0 24 24"><path d="M6 18l-3 3V8a5 5 0 0 1 5-5h8a5 5 0 0 1 5 5v5a5 5 0 0 1-5 5H6Z"/><path d="M8 10.5h.1m3.9 0h.1m3.9 0h.1" stroke-width="2.5"/></svg></button></body></html>`;
}
function mount(app, portal) {
  app.get('/api/manager/site', portal.admin, (req, res) =>
    res.json({ ok: true, site: { ...defaults, ...portal.store.load().settings.site } }),
  );
  app.put('/api/manager/site', portal.admin, (req, res) => {
    const site = Object.fromEntries(
      Object.keys(defaults).map((k) => [k, String(req.body?.[k] ?? '').trim()]),
    );
    if (
      !site.person ||
      site.person.length > 45 ||
      !/^\+?[\d ()-]{7,28}$/.test(site.phone) ||
      !/^\d{7,15}$/.test(site.phone.replace(/\D/g, '')) ||
      !/^\w{4,32}$/.test(site.telegram) ||
      (site.counter && !/^[1-9]\d{4,11}$/.test(site.counter))
    )
      return res.status(400).json({ ok: false, error: 'Проверьте имя, телефон, Telegram и номер счётчика' });
    const db = portal.store.load();
    db.settings.site = site;
    portal.store.save(db);
    res.json({ ok: true });
  });
  app.put('/api/company/public', portal.admin, (req, res) => {
    const d = portal.store.load(),
      id = req.body?.id;
    const item = d.settings.entities?.find((x) => x.id === id);
    if (id !== '' && (!item || !/^\d{10}(\d{2})?$/.test(item.inn) || !/^\d{13}(\d{2})?$/.test(item.ogrn)))
      return res.status(400).json({ ok: false, error: 'Сначала заполните ИНН и ОГРН в CRM.' });
    d.settings.publicEntityId = id;
    portal.store.save(d);
    res.json({ ok: true });
  });
  app.get('/api/manager/contacts', portal.admin, (req, res) =>
    res
      .set('Cache-Control', 'private, no-store')
      .json({ ok: true, items: require('./private-contacts').contacts }),
  );
  for (const file of [
    'favicon.svg',
    'site.css',
    'site.js',
    'capacity.js',
    'localize.js',
    'route-art.svg',
    'shell.js',
    'controls.css',
  ])
    app.get('/' + file, (req, res) =>
      res.sendFile(require('path').join(__dirname, file), { cacheControl: false }),
    );
  for (const [old, path] of Object.entries(aliases)) app.get(old, (req, res) => res.redirect(302, path));
  app.get(
    ['/lk/settings', ...Object.keys(titles), ...Object.keys(workspace), ...Object.keys(utilities)],
    (req, res) => {
      const p = req.path.replace(/\/$/, '').toLowerCase() || '/';
      const user = portal.roleOf(req);
      const settings = portal.store.load().settings || {};
      if ((workspace[p] || utilities[p]) && user.role !== 'admin') return res.redirect(302, '/lk?next=admin');
      if (p === '/lk/settings' && user.role === 'guest') return res.redirect(302, '/lk?next=settings');
      const title = p === '/lk/settings' ? titles['/lk'] : titles[p] || workspace[p] || utilities[p][0];
      res
        .set('Cache-Control', 'private, no-store')
        .vary('Cookie')
        .type('html')
        .send(
          layout({
            req,
            p,
            title,
            body: contents(p, user.role, settings.contract, settings, user),
            user,
            settings,
          }),
        );
    },
  );
}
function staticInterface(staff) {
  const role = staff ? 'admin' : 'guest';
  const paths = staff ? [...Object.keys(workspace), ...Object.keys(utilities)] : Object.keys(titles);
  return (
    header('/', { role }) +
    paths.map((p) => contents(p, role, {})).join('') +
    (staff ? tabs('/rabota') : account('client'))
  );
}
module.exports = { staticInterface, adminFiles, mount, titles, layout, header, tabs };
