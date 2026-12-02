/* IOMASTAVKA — личный кабинет страницей (без всплывающих меню) и страница «Настройки».
   Кабинет: плитки с разделами. Настройки: аккаунт (имя, дата рождения, телефон, почта), пароль, оформление сайта.
   В день рождения клиента — поздравление на странице кабинета. */
(function () {
  'use strict';
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function T(s) { return window.IOMA_T ? window.IOMA_T(s) : s; }
  function role() { var c = document.body.className; return /role-admin/.test(c) ? 'admin' : /role-client/.test(c) ? 'client' : 'guest'; }
  function api(url, opt) {
    opt = opt || {}; var o = { method: opt.method || 'GET', credentials: 'same-origin', headers: {} };
    if (opt.body) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(opt.body); }
    return fetch(url, o).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok || d.ok === false) throw new Error(d.error || 'Ошибка ' + r.status); return d; }); });
  }
  function go(id, then) { if (window.__v3open) window.__v3open(id); if (then) setTimeout(then, 380); }
  function toast(t, k) { if (window.IOMA_TOAST) window.IOMA_TOAST(t, k); }
  var I = {
    box: '<path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"/>', doc: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7"/>',
    calc: '<path d="M5 3h14v18H5zM8 7h8M8 11h2M12 11h2M16 11v6M8 15h2M12 15h2M8 18.5h6"/>', send: '<path d="M4 12l16-8-6 16-2-7z"/>',
    gear: '<path d="M12 15a3 3 0 100-6 3 3 0 000 6z"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
    bell: '<path d="M6 9a6 6 0 0112 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20a2 2 0 004 0"/>', out: '<path d="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3M10 16l-4-4 4-4M6 12h10"/>',
    work: '<path d="M4 7h16v13H4zM9 7V4h6v3M4 12h16"/>', wallet: '<path d="M3 7a2 2 0 012-2h13v4M3 7v11a2 2 0 002 2h15V9H5a2 2 0 01-2-2zM16 14.5h.01"/>',
    pen: '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>', bot: '<path d="M12 3v3M5 8h14v11H5zM9 13h.01M15 13h.01M9 16.5h6"/>', company: '<path d="M4 21V5h10v16M14 9h6v12M7 9h4M7 13h4M7 17h4"/>',
    palette: '<path d="M12 3a9 9 0 100 18c1 0 1.6-.8 1.6-1.6 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.7-1.6 1.6-1.6H16a5 5 0 005-5C21 6.6 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="14.5" cy="7" r="1"/>',
    user: '<path d="M12 12a4 4 0 100-8 4 4 0 000 8zM4.5 20a7.5 7.5 0 0115 0"/>', lock: '<path d="M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 017 0v3"/>'
  };
  function ic(n) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + (I[n] || '') + '</svg>'; }
  var me = null;
  var pending = null, pendingRole = '', loadedRole = '', loadVersion = 0;
  function load() {
    var r = role();
    if (me && loadedRole === r) return Promise.resolve(me);
    if (pending && pendingRole === r) return pending;
    var version = ++loadVersion;
    pendingRole = r;
    pending = api('/api/account').then(function (a) {
      // Не позволяем позднему ответу предыдущей сессии перезаписать профиль нового пользователя.
      if (version === loadVersion && role() === r) { me = a; loadedRole = r; }
      return a;
    }).finally(function () {
      if (version === loadVersion) { pending = null; pendingRole = ''; }
    });
    return pending;
  }

  function section(id, html) {
    var v = document.getElementById(id); if (v) return v;
    v = document.createElement('section'); v.id = id; v.className = 'view-layer io-page'; v.setAttribute('aria-hidden', 'true');
    v.innerHTML = '<div class="cx-wide io-pg-in">' + html + '</div>';
    var a = document.getElementById('calculatorView'); (a ? a.parentNode : document.body).insertBefore(v, a ? a.nextSibling : null);
    if (window.IOMA_ADD_BACK) window.IOMA_ADD_BACK(v);
    return v;
  }

  /* ---------- личный кабинет: плитки ---------- */
  function tiles() {
    if (role() === 'admin') return [
      ['work', 'work', 'Работа', 'Заявки, сделки, грузы, клиенты'], ['settings', 'gear', 'Настройки', 'Пароль и безопасность'],
      ['company', 'company', 'Настройки компании', 'Реквизиты, подпись, контакты'], ['wallet', 'wallet', 'Мои средства', 'Доходы и расходы'],
      ['edit', 'pen', 'Редактировать сайт', 'Тексты и вид страниц'], ['robot', 'bot', 'Робот-помощник', 'Расчёты, правки, ставки'], ['out', 'out', 'Выйти', '']];
    return [
      ['ships', 'box', 'Мои грузы', 'Где груз сейчас, документы'], ['kp', 'doc', 'Мои КП', 'Коммерческие предложения'],
      ['calc', 'calc', 'Новый расчёт', 'Ставка за минуту'], ['lead', 'send', 'Заявка на перевозку', 'Менеджер пришлёт точную ставку'],
      ['settings', 'gear', 'Настройки', 'Аккаунт, пароль, оформление'], ['notify', 'bell', 'Уведомления', 'Telegram и почта'], ['out', 'out', 'Выйти', '']];
  }
  function drawHub() {
    var v = section('hubView', '<header class="pg-h io-hub-h"><div class="io-hub-user"><span class="io-hub-avatar" aria-hidden="true"></span><div><h1></h1><p></p></div></div><button type="button" class="io-hub-edit" data-hub="profile">Редактировать профиль</button></header><div class="io-bday" hidden></div><div class="io-tiles"></div>');
    var r = role(), nm = me ? (r === 'admin' ? (me.name || 'Администратор') : (me.name || '')) : '';
    $('h1', v).textContent = T('Личный кабинет');
    $('.io-hub-h p', v).textContent = r === 'admin' ? (nm && nm !== 'Администратор' ? T('Администратор') + ' · ' + nm : T('Администратор')) : [me && me.company, me && me.email].filter(Boolean).join(' · ');
    var avatar = $('.io-hub-avatar', v); if (avatar) avatar.textContent = (String(nm || 'К').trim()[0] || 'К').toUpperCase();
    $('.io-tiles', v).innerHTML = tiles().map(function (t) { return '<button type="button" class="io-tile' + (t[0] === 'out' ? ' io-tile-out' : '') + '" data-hub="' + t[0] + '">' + ic(t[1]) + '<b>' + esc(T(t[2])) + '</b>' + (t[3] ? '<small>' + esc(T(t[3])) + '</small>' : '') + '</button>'; }).join('');
    bday(v);
    return v;
  }
  function bday(v) {
    var box = $('.io-bday', v); if (!box) return; box.hidden = true;
    if (!me || me.role !== 'client' || !me.birthday) return;
    var now = new Date(), md = ('0' + (now.getMonth() + 1)).slice(-2) + '-' + ('0' + now.getDate()).slice(-2);
    if (me.birthday.slice(5) !== md) return;
    var first = String(me.name || '').trim().split(/\s+/)[0];
    box.innerHTML = '<b>' + esc((first ? first + ', с' : 'С') + ' днём рождения!') + '</b><span>' + esc(T('Команда IOMASTAVKA желает здоровья, удачных сделок и чтобы все грузы приходили вовремя.')) + '</span>';
    box.hidden = false;
    var k = 'ioma_bd_' + now.getFullYear(); try { if (!localStorage.getItem(k)) { localStorage.setItem(k, '1'); toast((first ? first + ', с' : 'С') + ' днём рождения!', 'ok'); } } catch (e) {}
  }
  function openHub() {
    if (role() === 'guest') { go('loginView'); return; }
    drawHub(); go('hubView');
    load().then(drawHub).catch(function () {});
  }
  function hubPick(k) {
    if (k === 'out') { var lo = document.getElementById('logoutButton'); if (lo) lo.click(); else fetch('/api/logout', { method: 'POST' }).finally(function () { location.href = '/'; }); return; }
    if (k === 'profile') return openSettings('acc');
    if (k === 'settings') return openSettings();
    if (k === 'ships' || k === 'kp') return go('cabinetView', k === 'kp' ? function () { var t = $('#v3cabTabs [data-ctab=quotes]'); t && t.click(); } : null);
    if (k === 'calc') return go('calculatorView');
    if (k === 'lead') return go('leadView');
    if (k === 'notify') return go('accountView');
    if (k === 'work') return go('workView');
    if (k === 'edit') { if (window.IOMA_EDIT) window.IOMA_EDIT.toggle(); return; }
    if (k === 'robot') { if (window.IOMA_ROBOT) window.IOMA_ROBOT.open(); return; }
    if (k === 'company') return go('workView', function () { var t = $('#workView .cx-nav [data-tab="settings"]'); t && t.click(); setTimeout(function () { var s = $('#cxSetBar [data-sub="company"]'); s && s.click(); }, 250); });
    if (k === 'wallet') return go('workView', function () { var t = $('#workView .cx-nav [data-tab="wallet"]'); t && t.click(); });
  }

  /* ---------- настройки ---------- */
  var SK = [
    ['classic', 'Классика', 'Цвет сайта — как задумано', ['#F3F6FB', '#DDEEF3', '#2B5BD7']],
    ['glass', 'Жидкое стекло', 'Белый и голубой свет, стеклянные панели', ['#FFFFFF', '#DAEFFF', '#2B66F0']],
    ['soft', 'Мягкое', 'Светлые плитки с тонкой рамкой, без теней', ['#FFFFFF', '#F3F8FE', '#2B66F0']],
    ['ocean', 'Синий', 'Спокойный деловой', ['#F3F6FB', '#E3ECF8', '#2B5BD7']],
    ['amber', 'Оранжевый', 'Тёплый, фирменный', ['#FBF6F1', '#F6E8DC', '#C96442']],
    ['violet', 'Фиолетовый', 'Мягкий и современный', ['#F6F4FC', '#E9E3FA', '#6D4AFF']],
    ['aurora', 'Аврора', 'Живой переливающийся фон', ['#EDE7FF', '#D9F3F1', '#FCE3F1']],
    ['neon', 'Неон', 'Тёмный, со свечением', ['#0B0F17', '#123A3A', '#00C9A7']]
  ];
  function curSkin() { return window.IOMA_SITE && window.IOMA_SITE.skin ? window.IOMA_SITE.skin() : 'classic'; }
  function drawSettings(tab) {
    var v = section('settingsView', '<header class="pg-h"><h1></h1></header><div class="io-set"><nav class="io-set-nav"></nav><div class="io-set-body"></div></div>');
    $('h1', v).textContent = T('Настройки');
    var client = role() === 'client';
    var tabs = client
      ? [['acc', 'user', 'Профиль'], ['pw', 'lock', 'Безопасность'], ['look', 'palette', 'Внешний вид'], ['notify', 'bell', 'Уведомления']]
      : [['pw', 'lock', 'Безопасность']];
    tab = tab || v.dataset.tab || tabs[0][0]; if (!tabs.some(function (t) { return t[0] === tab; })) tab = tabs[0][0]; v.dataset.tab = tab;
    $('.io-set-nav', v).innerHTML = tabs.map(function (t) { return '<button type="button" class="' + (t[0] === tab ? 'on' : '') + '" data-set="' + t[0] + '">' + ic(t[1]) + '<span>' + esc(T(t[2])) + '</span></button>'; }).join('');
    var a = me || {}, b = $('.io-set-body', v), h = '';
    if (tab === 'acc') {
      h = '<form class="io-form" data-f="acc" novalidate><div class="io-grid">'
        + '<label><span>' + T('Имя и фамилия') + '</span><input name="name" autocomplete="name" value="' + esc(a.name || '') + '"></label>'
        + '<label><span>' + T('Дата рождения') + '</span><input name="birthday" type="date" value="' + esc(a.birthday || '') + '"><em>' + T('Поздравим вас в этот день') + '</em></label>'
        + '<label><span>' + T('Компания') + '</span><input name="company" autocomplete="organization" maxlength="120" value="' + esc(a.company || '') + '"></label>'
        + '<label><span>' + T('Телефон') + '</span><input name="phone" type="tel" autocomplete="tel" value="' + esc(a.phone || '') + '"></label>'
        + '<label><span>' + T('Почта — логин для входа') + '</span><input name="email" type="email" autocomplete="email" value="' + esc(a.email || '') + '"></label>'
        + '<label class="io-cur" hidden><span>' + T('Текущий пароль — нужен для смены почты') + '</span><input name="currentPassword" type="password" autocomplete="current-password"></label>'
        + '</div><p class="io-msg" role="status"></p><button type="submit" class="io-save">' + T('Сохранить') + '</button></form>';
    } else if (tab === 'pw') {
      h = '<form class="io-form" data-f="pw" novalidate><div class="io-grid">'
        + '<label><span>' + T('Текущий пароль') + '</span><input name="current" type="password" autocomplete="current-password"></label>'
        + '<label><span>' + T('Новый пароль — от 8 символов') + '</span><input name="next" type="password" autocomplete="new-password" minlength="8" required></label>'
        + '</div><p class="io-msg" role="status"></p><button type="submit" class="io-save">' + T('Сменить пароль') + '</button></form>';
    } else if (tab === 'look') {
      var dark = document.body.classList.contains('manual-dark');
      h = '<p class="io-hint">' + T('Выберите светлую или тёмную тему. Настройка применяется сразу на этом устройстве.') + '</p>'
        + '<div class="io-theme-options" role="group" aria-label="Тема сайта">'
        + '<button type="button" class="io-theme-option' + (!dark ? ' on' : '') + '" data-theme-mode="light" aria-pressed="' + (!dark ? 'true' : 'false') + '"><span class="io-theme-preview io-theme-light"></span><b>Светлая</b><small>Светлые поверхности</small></button>'
        + '<button type="button" class="io-theme-option' + (dark ? ' on' : '') + '" data-theme-mode="dark" aria-pressed="' + (dark ? 'true' : 'false') + '"><span class="io-theme-preview io-theme-dark"></span><b>Тёмная</b><small>Глубокие синие оттенки</small></button></div>';
    } else if (tab === 'notify') {
      h = '<p class="io-hint">' + T('Параметры связи и уведомлений о ваших перевозках.') + '</p>'
        + '<div class="io-notify-card"><span class="io-notify-icon">' + ic('bell') + '</span><div><b>Уведомления и связь</b><small>' + T('Настройте Telegram и электронную почту в разделе уведомлений.') + '</small></div>'
        + '<button type="button" class="io-save" data-hub="notify">Открыть настройки</button></div>';
    }
    b.innerHTML = h;
    var f = $('form', b);
    if (f && f.dataset.f === 'acc') {
      var orig = String(a.email || '').toLowerCase();
      f.email.addEventListener('input', function () { $('.io-cur', f).hidden = f.email.value.trim().toLowerCase() === orig; });
      f.addEventListener('submit', function (e) {
        e.preventDefault(); var m = $('.io-msg', f); m.className = 'io-msg'; m.textContent = '';
        var body = { name: f.name.value, company: f.company.value, phone: f.phone.value, birthday: f.birthday.value };
        if (f.email.value.trim().toLowerCase() !== orig) { body.email = f.email.value; body.currentPassword = f.currentPassword.value; }
        api('/api/account', { method: 'PATCH', body: body }).then(function (d) { me = Object.assign(me || {}, d.item); orig = String(d.item.email || '').toLowerCase(); $('.io-cur', f).hidden = true; f.currentPassword.value = ''; m.className = 'io-msg ok'; m.textContent = T('Сохранено'); })
          .catch(function (x) { m.className = 'io-msg err'; m.textContent = x.message; });
      });
    }
    if (f && f.dataset.f === 'pw') {
      f.addEventListener('submit', function (e) {
        e.preventDefault(); var m = $('.io-msg', f); m.className = 'io-msg'; m.textContent = '';
        api('/api/account/password', { method: 'POST', body: { current: f.current.value, next: f.next.value } }).then(function () { f.reset(); m.className = 'io-msg ok'; m.textContent = T('Пароль изменён'); })
          .catch(function (x) { m.className = 'io-msg err'; m.textContent = x.message; });
      });
    }
    return v;
  }
  function openSettings(tab) {
    if (role() === 'guest') { go('loginView'); return; }
    drawSettings(tab); go('settingsView');
    load().then(function () { var v = document.getElementById('settingsView'); if (!v.contains(document.activeElement) || !v.querySelector('form')) drawSettings(v.dataset.tab); syncSkin(); }).catch(function () {});
  }
  // оформление, сохранённое в аккаунте, — на любом устройстве
  function syncSkin() { if (me && me.skin && window.IOMA_SITE && window.IOMA_SITE.skin && me.skin !== curSkin()) window.IOMA_SITE.skin(me.skin); }

  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-hub],[data-set],[data-skin],[data-theme-mode],[data-open-view="hubView"],[data-open-view="settingsView"]'); if (!t) return;
    if (t.hasAttribute('data-theme-mode')) {
      e.preventDefault();
      var desired = t.getAttribute('data-theme-mode'), current = document.body.classList.contains('manual-dark') ? 'dark' : 'light';
      if (desired !== current) { var themeButton = document.getElementById('themeToggleButton'); if (themeButton) themeButton.click(); }
      drawSettings('look');
      return;
    }
    if (t.hasAttribute('data-hub')) { e.preventDefault(); hubPick(t.getAttribute('data-hub')); return; }
    if (t.hasAttribute('data-set')) { e.preventDefault(); drawSettings(t.getAttribute('data-set')); return; }
    if (t.hasAttribute('data-skin')) {
      e.preventDefault(); var n = t.getAttribute('data-skin');
      if (window.IOMA_SITE && window.IOMA_SITE.skin) window.IOMA_SITE.skin(n);
      $$('.io-skin').forEach(function (x) { x.classList.toggle('on', x === t); });
      api('/api/account', { method: 'PATCH', body: { skin: n } }).then(function () { if (me) me.skin = n; }).catch(function (x) { toast(x.message); });
      return;
    }
    var id = t.getAttribute('data-open-view'); e.preventDefault(); e.stopImmediatePropagation();
    if (id === 'hubView') openHub(); else openSettings();
  }, true);

  window.IOMA_HUB = { open: openHub, settings: openSettings, profile: load };
  function init() {
    if (role() !== 'guest') load().then(function () { syncSkin(); if (me && me.role === 'client') { var v = drawHub(); bday(v); } }).catch(function () {});
    new MutationObserver(function () {
      var r = role();
      if (r === loadedRole && (r === 'guest' || me)) return;
      // Другой модуль уже начал загрузку профиля для новой роли — не инвалидируем её и не создаём второй GET.
      if (pending && pendingRole === r) return;
      // Смена роли означает новую сессию: сбрасываем кэш и инвалидируем старый запрос.
      loadVersion++; pending = null; pendingRole = ''; me = null; loadedRole = '';
      if (r === 'guest') { loadedRole = 'guest'; return; }
      load().then(syncSkin).catch(function () {});
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
