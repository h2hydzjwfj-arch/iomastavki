/* IOMASTAVKA — разделы как страницы, а не окна.
   • Вместо крестика — «← Назад» слева сверху: возвращает на предыдущую страницу сайта (или на главную).
   • Логотип всегда ведёт на главную.
   • Страница не закрывается кликом по пустому месту.
   • Тёмная тема — везде: светлые подложки и тёмный текст, которые остались в старых модулях, приводятся к тёмной гамме. */
(function () {
  'use strict';
  var depth = 0; // сколько раз внутри сайта переходили со страницы на страницу
  var ps = history.pushState;
  history.pushState = function () { depth++; return ps.apply(history, arguments); };
  window.addEventListener('popstate', function () { if (depth > 0) depth--; });

  function home() {
    if (window.__iomaCloseViews) window.__iomaCloseViews();
    if (location.pathname !== '/') ps.call(history, { view: '' }, '', '/');
    document.title = 'Доставка грузов из Китая в Россию под ключ — iomastavka';
    window.scrollTo(0, 0);
  }
  function back() { if (depth > 0) history.back(); else home(); }

  var ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"/></svg>';
  function addBack(v) {
    if (!v || v.id === 'homeView' || v.querySelector('.pg-back')) return;
    // кнопка — внутри содержимого страницы, чтобы стоять ровно по его левому краю
    var host = v.querySelector(':scope > :is(.v3p-wide,.tl-shell,.cx-wide,.agent-import-shell,.tarot-shell,div):not(.pg-back)') || v;
    if (host !== v && host.firstElementChild && /^(DIV|SECTION)$/.test(host.firstElementChild.tagName) && host.firstElementChild.children.length > 1 && host.children.length === 1) host = host.firstElementChild;
    var b = document.createElement('button'); b.type = 'button'; b.className = 'pg-back'; b.innerHTML = ARROW + '<span>Назад</span>';
    b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); back(); });
    host.insertBefore(b, host.firstChild);
  }
  function all() { Array.prototype.forEach.call(document.querySelectorAll('.view-layer'), addBack); }


  // ---------- сообщения об ошибках: на любой странице, если что-то не получилось ----------
  var shown = {};
  function isAdmin() { return /\brole-admin\b/.test(document.body.className); }
  function toast(text, kind) {
    text = String(text || '').trim(); if (!text) return;
    var k = text.slice(0, 120); if (shown[k] && Date.now() - shown[k] < 60000) return; shown[k] = Date.now();
    var box = document.querySelector('.io-toasts'); if (!box) { box = document.createElement('div'); box.className = 'io-toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
    while (box.children.length >= 3) box.firstChild.remove();
    var t = document.createElement('div'); t.className = 'io-toast' + (kind === 'ok' ? ' ok' : '');
    t.innerHTML = '<div><b></b><span></span></div><button type="button" aria-label="Закрыть">✕</button>';
    t.querySelector('b').textContent = kind === 'ok' ? 'Готово' : 'Не получилось';
    t.querySelector('span').textContent = text;
    t.querySelector('button').onclick = function () { t.remove(); };
    box.appendChild(t); requestAnimationFrame(function () { t.classList.add('on'); });
    setTimeout(function () { t.classList.remove('on'); setTimeout(function () { t.remove(); }, 250); }, kind === 'ok' ? 4000 : 9000);
  }
  window.IOMA_TOAST = toast;
  var QUIET = /\/api\/(session|me|login|logout|reminders\/due|ping|health|presence|track-visit|visit|rates\/recommend|news\/article\/audio)\b/;
  var HUMAN = { 400: 'Проверьте заполненные поля.', 401: 'Нужно войти в аккаунт.', 403: 'Нет доступа к этому действию.', 404: 'Не найдено.', 408: 'Сервер не ответил вовремя.', 413: 'Файл слишком большой.', 429: 'Слишком много запросов — подождите минуту.', 500: 'Сбой на сервере.', 502: 'Внешний сервис не ответил.', 503: 'Сервис временно недоступен.', 504: 'Сервер не ответил вовремя.' };
  var of = window.fetch;
  if (of) window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '', method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    var mine = !/^https?:/i.test(url) || url.indexOf(location.origin) === 0;
    return of.apply(this, arguments).then(function (r) {
      if (mine && !r.ok && !QUIET.test(url) && (method !== 'GET' || r.status >= 500)) {
        r.clone().json().then(function (d) { toast((d && (d.error || d.message)) || HUMAN[r.status] || 'Ошибка ' + r.status); }, function () { toast(HUMAN[r.status] || 'Ошибка ' + r.status); });
      }
      return r;
    }, function (e) {
      if (mine && !QUIET.test(url) && !(e && e.name === 'AbortError')) toast(navigator.onLine === false ? 'Нет интернета — проверьте подключение.' : 'Нет связи с сервером. Попробуйте ещё раз через минуту.');
      throw e;
    });
  };
  window.addEventListener('error', function (e) { if (!e || !e.message || /ResizeObserver|Script error/i.test(e.message)) return; toast(isAdmin() ? 'Ошибка на странице: ' + e.message : 'На странице что-то пошло не так. Обновите её; если повторится — напишите нам.'); });
  window.addEventListener('unhandledrejection', function (e) { var m = e && e.reason && (e.reason.message || String(e.reason)); if (!m || /AbortError|aborted|Failed to fetch|Load failed|NetworkError/i.test(m)) return; toast(isAdmin() ? 'Сбой: ' + m : 'На странице что-то пошло не так. Обновите её; если повторится — напишите нам.'); });

  // логотип → главная (в любой момент, из любой страницы)
  document.addEventListener('click', function (e) {
    var br = e.target.closest && e.target.closest('.topbar .brand, [data-nav="home"]');
    if (br) { e.preventDefault(); home(); }
  }, true);
  document.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('brand')) { e.preventDefault(); home(); } });
  // страница не закрывается кликом по пустому месту вокруг содержимого
  ['mousedown', 'mouseup', 'click'].forEach(function (ev) {
    window.addEventListener(ev, function (e) { if (e.target && e.target.classList && e.target.classList.contains('view-layer')) e.stopImmediatePropagation(); }, true);
  });

  // ---------- тёмная тема: всё, что осталось светлым, — в тёмную гамму ----------
  function rgb(s) { var m = String(s || '').match(/rgba?\(([^)]+)\)/); if (!m) return null; var p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; }
  function lum(c) { return (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255; }
  function isDark() { var t = document.querySelector('.topbar'); var c = t && rgb(getComputedStyle(t).backgroundColor); if (c && c.a > 0.5) return lum(c) < 0.35; c = rgb(getComputedStyle(document.body).backgroundColor); return !!(c && c.a > 0.5 && lum(c) < 0.35); }
  var marked = [];
  function undo() { marked.forEach(function (el) { el.style.removeProperty('background-color'); el.style.removeProperty('background-image'); el.style.removeProperty('color'); el.style.removeProperty('-webkit-text-fill-color'); el.style.removeProperty('border-color'); el.removeAttribute('data-dk'); }); marked = []; }
  var SKIP = 'img,svg,svg *,video,canvas,iframe,.hx-pick3 button,.hx-steps,.hx-steps li,.rb-btn,.hx-steps b,.cx-badge,[class*="avatar"],.hx-av,.status-dot,.trk-dot';
  function darken() {
    if (!isDark()) { if (marked.length) undo(); return; }
    var roots = [document.querySelector('.view-layer.open'), document.querySelector('#homeView'), document.querySelector('.rb-panel:not([hidden])'), document.querySelector('.cx-ov'), document.querySelector('.topbar')].filter(Boolean);
    roots.forEach(function (root) {
      var list = [root].concat(Array.prototype.slice.call(root.querySelectorAll('*')));
      for (var i = 0; i < list.length; i++) {
        var el = list[i]; if (el.matches(SKIP) || el.hasAttribute('data-dk')) continue;
        var cs = getComputedStyle(el), bg = rgb(cs.backgroundColor), fg = rgb(cs.color), hit = false;
        var accent = bg && bg.a > 0.5 && (Math.max(bg.r, bg.g, bg.b) - Math.min(bg.r, bg.g, bg.b)) > 60; // кнопки цвета действия не трогаем
        if (bg && bg.a > 0.5 && !accent && lum(bg) > 0.82) {
          var field = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
          el.style.setProperty('background-color', field ? 'var(--m-field, #3E3E42)' : 'var(--m-surf, #333336)', 'important');
          el.style.setProperty('background-image', 'none', 'important');
          el.style.setProperty('border-color', 'var(--m-line, #47474C)', 'important'); hit = true;
        }
        var fill = rgb(cs.webkitTextFillColor || cs.getPropertyValue('-webkit-text-fill-color'));
        if ((fg && lum(fg) < 0.3 || fill && fill.a > 0.5 && lum(fill) < 0.3) && !accent) { el.style.setProperty('color', 'var(--m-ink, #F1F1F2)', 'important'); el.style.setProperty('-webkit-text-fill-color', 'var(--m-ink, #F1F1F2)', 'important'); hit = true; }
        if (hit) { el.setAttribute('data-dk', ''); marked.push(el); }
      }
    });
  }
  var t = 0; function soon() { clearTimeout(t); t = setTimeout(function () { all(); darken(); }, 160); }
  function start() {
    if (!document.querySelector('.io-bg')) { var bg = document.createElement('div'); bg.className = 'io-bg'; bg.setAttribute('aria-hidden', 'true'); document.body.insertBefore(bg, document.body.firstChild); } // мягкий фон-перелив
    all(); darken();
    new MutationObserver(function (ms) { for (var i = 0; i < ms.length; i++) if (!ms[i].target.closest || !ms[i].target.closest('[data-dk]') || ms[i].type === 'childList') { soon(); return; } })
      .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('#themeToggleButton, [data-theme], .theme-toggle')) { undo(); setTimeout(darken, 250); } }, true);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
