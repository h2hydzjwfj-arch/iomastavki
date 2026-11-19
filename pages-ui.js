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
  window.IOMA_ADD_BACK = addBack;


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
  function undo() { marked.forEach(function (el) { el.style.removeProperty('background-color'); el.style.removeProperty('background-image'); el.style.removeProperty('color'); el.style.removeProperty('-webkit-text-fill-color'); el.style.removeProperty('border-color'); el.style.removeProperty('stroke'); el.removeAttribute('data-dk'); }); marked = []; }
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
  // иконки: тёмная обводка в тёмной теме → светлая
  function icons() {
    if (!isDark()) return;
    Array.prototype.forEach.call(document.querySelectorAll('.view-layer.open svg, #homeView svg, .topbar svg'), function (sv) {
      if (sv.closest('.hx-steps,.rb-btn') || sv.hasAttribute('data-dk')) return;
      var c = rgb(getComputedStyle(sv).stroke); if (c && c.a > 0.5 && lum(c) < 0.3) { sv.style.setProperty('stroke', 'currentColor', 'important'); sv.style.setProperty('color', 'var(--m-ink, #F1F1F2)', 'important'); sv.setAttribute('data-dk', ''); marked.push(sv); }
    });
  }
  var t = 0; function soon() { clearTimeout(t); t = setTimeout(function () { all(); darken(); icons(); }, 160); }
  function start() {
    if (!document.querySelector('.io-bg')) { var bg = document.createElement('div'); bg.className = 'io-bg'; bg.setAttribute('aria-hidden', 'true'); document.body.insertBefore(bg, document.body.firstChild); } // мягкий фон-перелив
    all(); darken();
    new MutationObserver(function (ms) { for (var i = 0; i < ms.length; i++) if (!ms[i].target.closest || !ms[i].target.closest('[data-dk]') || ms[i].type === 'childList') { soon(); return; } })
      .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('#themeToggleButton, [data-theme], .theme-toggle')) { undo(); setTimeout(darken, 250); } }, true);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
/* Выпадающие списки: после выбора закрываются (даже под курсором), клик вне — закрывает всё.
   Курсы ЦБ в калькуляторе: клик по дате — календарь в стиле сайта, курсы на выбранный день. */
(function () {
  'use strict';
  var DD = '.hover-select, .sg, .lx, [data-sg], [data-lx]';
  var MENU = '.hover-menu, .sg-menu, .lx-menu';
  document.addEventListener('click', function (e) {
    var t = e.target; if (!t.closest) return;
    var item = t.closest('.hover-item, .sg-menu button, .sg-menu a, .lx-menu button, .lx-menu .lang');
    if (item) {
      var box = item.closest(DD); if (!box) return;
      box.classList.add('ui-shut'); box.classList.remove('open');
      Array.prototype.forEach.call(box.querySelectorAll(MENU), function (m) { m.classList.remove('open'); });
      if (document.activeElement && box.contains(document.activeElement)) document.activeElement.blur();
      var off = function () { box.classList.remove('ui-shut'); box.removeEventListener('pointerleave', off); };
      box.addEventListener('pointerleave', off);
      return;
    }
    var opener = t.closest('.fake-select, .sg-btn, .lx-btn'); if (opener) { var b = opener.closest(DD); if (b) b.classList.remove('ui-shut'); }
  }, true);
  document.addEventListener('pointerdown', function (e) {
    var t = e.target; if (!t.closest) return;
    Array.prototype.forEach.call(document.querySelectorAll('.hover-menu.open, .sg.open, .lx.open, .acct-menu.open, .acct.open, .cc-pop'), function (m) {
      var host = m.classList.contains('cc-pop') ? m : (m.closest(DD) || m);
      if (host.contains(t) || (m.classList.contains('cc-pop') && t.closest('#currencyDate, .cc-trig'))) return;
      if (m.classList.contains('cc-pop')) { m.remove(); return; }
      m.classList.remove('open');
    });
  }, true);

  // ---- календарь курсов ЦБ ----
  var pop = null, vy, vm, chosen = '';
  function pad(n) { return ('0' + n).slice(-2); }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function L() { try { return localStorage.getItem('iomastavka_lang') || 'ru'; } catch (e) { return 'ru'; } }
  function loc() { return { ru: 'ru-RU', en: 'en-GB', zh: 'zh-CN', tr: 'tr-TR', de: 'de-DE', fr: 'fr-FR' }[L()] || 'ru-RU'; }
  function cap(x) { return x.charAt(0).toUpperCase() + x.slice(1); }
  function close() { if (pop) { pop.remove(); pop = null; } }
  function paint(d) {
    var f = function (v) { return (+v).toLocaleString('ru-RU', { minimumFractionDigits: 3, maximumFractionDigits: 3 }); };
    [['CNY', 'cnyRate'], ['USD', 'usdRate'], ['EUR', 'eurRate']].forEach(function (x) { var it = d.items && d.items[x[0]], b = document.getElementById(x[1]); if (it && b) b.textContent = f(it.value); });
    var dt = document.getElementById('currencyDate'); if (dt) dt.textContent = d.date || '';
  }
  function load(date) {
    var dt = document.getElementById('currencyDate'); if (dt) dt.classList.add('cc-wait');
    fetch('/api/currency' + (date ? '?date=' + date : ''), { cache: 'no-store' }).then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || 'Нет данных'); return d; }); })
      .then(function (d) { chosen = date || ''; paint(d); })
      .catch(function (e) { if (window.IOMA_TOAST) window.IOMA_TOAST(e.message || 'Нет курса на эту дату'); })
      .then(function () { if (dt) dt.classList.remove('cc-wait'); });
  }
  function draw() {
    var now = new Date(), tY = now.getFullYear(), tM = now.getMonth(), tD = now.getDate();
    var sel = chosen ? new Date(chosen + 'T00:00:00') : now;
    var first = new Date(vy, vm, 1), shift = (first.getDay() + 6) % 7, dim = new Date(vy, vm + 1, 0).getDate(), wd = [], h = '';
    for (var i = 0; i < 7; i++) wd.push(cap(new Date(2024, 0, 1 + i).toLocaleDateString(loc(), { weekday: 'short' }).replace('.', '')).slice(0, 2));
    var futM = vy > tY || (vy === tY && vm >= tM);
    h += '<div class="cc-h"><button type="button" data-n="-12" aria-label="Год назад">«</button><button type="button" data-n="-1" aria-label="Месяц назад">‹</button><b>' + cap(first.toLocaleDateString(loc(), { month: 'long', year: 'numeric' }).replace(' г.', '')) + '</b><button type="button" data-n="1" aria-label="Месяц вперёд"' + (futM ? ' disabled' : '') + '>›</button><button type="button" data-n="12" aria-label="Год вперёд"' + (vy >= tY ? ' disabled' : '') + '>»</button></div><div class="cc-g">';
    h += wd.map(function (w) { return '<i>' + w + '</i>'; }).join('');
    for (var k = 0; k < shift; k++) h += '<span></span>';
    for (var d = 1; d <= dim; d++) {
      var fut = vy > tY || (vy === tY && (vm > tM || (vm === tM && d > tD)));
      var isT = vy === tY && vm === tM && d === tD, isS = sel.getFullYear() === vy && sel.getMonth() === vm && sel.getDate() === d;
      h += '<button type="button" data-d="' + d + '" class="' + (isT ? 't ' : '') + (isS ? 's' : '') + '"' + (fut ? ' disabled' : '') + '>' + d + '</button>';
    }
    h += '</div><div class="cc-f"><button type="button" data-today>' + ({ ru: 'Сегодня', en: 'Today', zh: '今天', tr: 'Bugün', de: 'Heute', fr: "Aujourd'hui" }[L()] || 'Сегодня') + '</button><small>' + ({ ru: 'Курсы ЦБ РФ на выбранную дату', en: 'Bank of Russia rates on the chosen date' }[L()] || 'Курсы ЦБ РФ на выбранную дату') + '</small></div>';
    pop.innerHTML = h;
  }
  function open(anchor) {
    close();
    var base = chosen ? new Date(chosen + 'T00:00:00') : new Date(); vy = base.getFullYear(); vm = base.getMonth();
    pop = document.createElement('div'); pop.className = 'cc-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Курсы ЦБ на дату');
    document.body.appendChild(pop); draw();
    var r = anchor.getBoundingClientRect(), w = pop.offsetWidth;
    pop.style.top = Math.round(r.bottom + 8) + 'px'; pop.style.left = Math.round(Math.max(8, Math.min(innerWidth - w - 8, r.left))) + 'px';
    pop.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || b.disabled) return; e.stopPropagation();
      if (b.hasAttribute('data-n')) { var n = +b.getAttribute('data-n'); vm += n; while (vm < 0) { vm += 12; vy--; } while (vm > 11) { vm -= 12; vy++; } var now = new Date(); if (vy > now.getFullYear() || (vy === now.getFullYear() && vm > now.getMonth())) { vy = now.getFullYear(); vm = now.getMonth(); } draw(); return; }
      if (b.hasAttribute('data-today')) { close(); load(''); return; }
      if (b.hasAttribute('data-d')) { var day = iso(new Date(vy, vm, +b.getAttribute('data-d'))); close(); load(day === iso(new Date()) ? '' : day); }
    });
  }
  function bind() {
    var bar = document.getElementById('currencyBar'); if (!bar || bar.__cc) return; bar.__cc = 1;
    bar.classList.add('cc-trig'); bar.setAttribute('role', 'button'); bar.setAttribute('tabindex', '0'); bar.title = 'Курсы ЦБ на другую дату';
    var go = function (e) { e.preventDefault(); e.stopPropagation(); if (pop) close(); else open(bar); };
    bar.addEventListener('click', go);
    bar.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') go(e); });
  }
  document.addEventListener('keydown', function (e) { if (e.key !== 'Escape') return; close(); Array.prototype.forEach.call(document.querySelectorAll('.suggestions.open, .hover-menu.open, .sg.open, .lx.open'), function (m) { m.classList.remove('open'); }); });
  window.addEventListener('resize', close);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind); else bind();
})();
/* Примеры в полях (data-ph="a|b|c"): все поля меняются одновременно раз в 3 секунды, текст плавно перетекает */
(function () {
  'use strict';
  var i = 0;
  setInterval(function () {
    if (document.hidden) return; i++;
    var list = Array.prototype.filter.call(document.querySelectorAll('input[data-ph]'), function (x) { return !x.value && x.offsetParent && document.activeElement !== x; });
    if (!list.length) return;
    list.forEach(function (x) { x.classList.add('ph-out'); });
    setTimeout(function () {
      list.forEach(function (x) { var v = (x.getAttribute('data-ph') || '').split('|'); if (v.length) x.placeholder = v[i % v.length]; });
      requestAnimationFrame(function () { list.forEach(function (x) { x.classList.remove('ph-out'); }); });
    }, 700);
  }, 3000);
})();
/* Калькулятор: что не помещается на экран — на отдельных страницах.
   «Условия поставки» (Incoterms, экспедитор, расстояние) и «Сохранённые расчёты» открываются своей страницей с «Назад». */
(function () {
  'use strict';
  function $(s, r) { return (r || document).querySelector(s); }
  function mk(id, title, sub) {
    var v = document.getElementById(id); if (v) return $('.cx-sub-body', v);
    v = document.createElement('section'); v.id = id; v.className = 'view-layer cx-subview'; v.setAttribute('aria-hidden', 'true');
    v.innerHTML = '<div class="cx-wide cx-sub"><div class="cx-sub-h"><h1></h1><p></p></div><div class="cx-sub-body"></div><div class="cx-sub-f"><button type="button" class="cx-sub-done">Готово — к расчёту</button></div></div>';
    $('h1', v).textContent = title; $('p', v).textContent = sub || '';
    $('.cx-sub-done', v).addEventListener('click', function () { if (window.__v3open) window.__v3open('calculatorView'); });
    var anchor = document.getElementById('calculatorView'); anchor.parentNode.insertBefore(v, anchor.nextSibling);
    return $('.cx-sub-body', v);
  }
  function setup() {
    var calc = document.getElementById('calculatorView'); if (!calc || calc.dataset.sub) return; calc.dataset.sub = '1';
    var more = $('.v3c-morecard', calc), saved = document.getElementById('v3saved'), head = $('.v3-head', calc);
    var links = document.createElement('div'); links.className = 'cx-links';
    if (more) {
      var body = mk('calcTermsView', 'Условия поставки', 'Необязательно: Incoterms, экспедитор и расстояние — для более точного расчёта');
      body.appendChild(more); more.classList.add('cx-open');
      var b1 = document.createElement('button'); b1.type = 'button'; b1.className = 'cx-link'; b1.setAttribute('data-cx-open', 'calcTermsView');
      b1.innerHTML = '<span>Условия поставки</span><em id="cxTermsVal"></em>'; links.appendChild(b1);
      var upd = function () { var s = $('#incotermBtn span'); var e = document.getElementById('cxTermsVal'); if (e) e.textContent = s ? s.textContent.trim() : ''; };
      upd(); new MutationObserver(upd).observe(more, { subtree: true, childList: true, characterData: true });
    }
    if (saved) {
      var body2 = mk('calcSavedView', 'Сохранённые расчёты', 'Расчёты, которые вы сохранили на этом устройстве. Нажмите, чтобы открыть КП.');
      body2.appendChild(saved);
      var b2 = document.createElement('button'); b2.type = 'button'; b2.className = 'cx-link cx-link-saved'; b2.setAttribute('data-cx-open', 'calcSavedView'); b2.hidden = true;
      b2.innerHTML = '<span>Сохранённые расчёты</span><em></em>'; links.appendChild(b2);
      var upd2 = function () { var n = saved.querySelectorAll('[data-kpopen]').length; b2.hidden = saved.hidden || !n; $('em', b2).textContent = n ? String(n) : ''; };
      upd2(); new MutationObserver(upd2).observe(saved, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
    }
    var upl = $('.v3c-upl', calc); if (upl) { upl.classList.add('cx-link'); links.appendChild(upl); }
    if (head) head.appendChild(links);
    document.addEventListener('click', function (e) { var k = e.target.closest && e.target.closest('[data-cx-open]'); if (!k) return; e.preventDefault(); if (window.__v3open) window.__v3open(k.getAttribute('data-cx-open')); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(setup, 300); }); else setTimeout(setup, 300);
})();
/* Списки, которые не помещаются на экран (новости, кейсы, справочники): вместо прокрутки — страницы «‹ 1 / 3 ›».
   На экране остаётся столько карточек, сколько влезает; остальное — на следующих страницах. */
(function () {
  'use strict';
  var SEL = '.news-list, .kb-news, .kb-cross, .kb-times, .kb-docs, .tl-hist, #directoryGrid, #workView tbody:not([data-no-page]), #cabinetView tbody:not([data-no-page]), [data-io-page]';
  var busy = false, T = 0;
  function over(v) { return document.documentElement.scrollHeight - innerHeight > 1 || (v && v.scrollHeight - v.clientHeight > 1); }
  function kids(c) { return Array.prototype.filter.call(c.children, function (x) { return !x.classList.contains('io-pager'); }); }
  function anchor(c) { if (c.tagName !== 'TBODY') return c; var t = c.closest('table'); return t.parentNode && t.parentNode.children.length === 1 ? t.parentNode : t; }
  function pager(c) { var p = c.__ioPager; return p && p.isConnected ? p : null; }
  function show(c, page) {
    var per = +c.dataset.ioPer || 1, list = kids(c), pages = Math.max(1, Math.ceil(list.length / per));
    page = Math.max(0, Math.min(pages - 1, page)); c.dataset.ioPage = page;
    list.forEach(function (x, i) { x.classList.toggle('io-pg-hide', i < page * per || i >= (page + 1) * per); });
    var p = pager(c); if (p) { p.querySelector('span').textContent = (page + 1) + ' / ' + pages; p.querySelector('[data-d="-1"]').disabled = page === 0; p.querySelector('[data-d="1"]').disabled = page >= pages - 1; }
  }
  // несколько списков на одной странице урезаются по очереди — у кого сейчас больше строк, тот и отдаёт строку
  function fitAll(v, cs) {
    if (window.innerWidth <= 900) { cs.forEach(unfit); return; }
    var st = cs.map(function (c) { var list = kids(c); list.forEach(function (x) { x.classList.remove('io-pg-hide'); }); var p = pager(c); if (p) p.remove(); delete c.dataset.ioPer; return { c: c, list: list, k: list.length, p: null }; });
    if (!over(v)) return;
    st.forEach(function (o) { if (o.list.length < 2) return; var p = document.createElement('div'); p.className = 'io-pager';
      p.innerHTML = '<button type="button" data-d="-1" aria-label="Предыдущая страница">‹</button><span></span><button type="button" data-d="1" aria-label="Следующая страница">›</button>';
      var an = anchor(o.c); an.parentNode.insertBefore(p, an.nextSibling); o.c.__ioPager = p; o.p = p;
      p.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b || b.disabled) return; show(o.c, (+o.c.dataset.ioPage || 0) + (+b.dataset.d)); }); });
    var guard = 5000;
    while (over(v) && guard--) { var top = null; st.forEach(function (o) { if (o.p && o.k > 1 && (!top || o.k > top.k)) top = o; }); if (!top) break; top.k--; top.list[top.k].classList.add('io-pg-hide'); }
    st.forEach(function (o) { if (!o.p) return; if (o.k >= o.list.length) { o.p.remove(); return; } o.c.dataset.ioPer = o.k; show(o.c, 0); });
  }
  function unfit(c) { kids(c).forEach(function (x) { x.classList.remove('io-pg-hide'); }); var p = pager(c); if (p) p.remove(); delete c.dataset.ioPer; }
  function run() {
    if (busy) return; busy = true;
    try { Array.prototype.forEach.call(document.querySelectorAll('.view-layer.open'), function (v) { var cs = Array.prototype.filter.call(v.querySelectorAll(SEL), function (c) { return c.offsetParent; }); if (cs.length) fitAll(v, cs); }); }
    finally { setTimeout(function () { busy = false; }, 50); }
  }
  function soon() { clearTimeout(T); T = setTimeout(run, 250); }
  window.IOMA_PAGER = { run: run };
  function start() {
    new MutationObserver(function (ms) {
      for (var i = 0; i < ms.length; i++) { var m = ms[i], t = m.target;
        if (m.type === 'attributes' && t.classList && t.classList.contains('view-layer')) { soon(); return; }
        if (m.type === 'childList' && t.nodeType === 1 && !(t.classList && t.classList.contains('io-pager')) && !busy && (t.matches(SEL) || t.querySelector(SEL) || t.closest(SEL))) { soon(); return; } }
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', soon); soon();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
/* Кнопка «выбрать файл» без встроенного onclick (строгая политика безопасности запрещает встроенные обработчики) */
document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-click-for]'); if (!b) return; var f = document.getElementById(b.getAttribute('data-click-for')); if (f) f.click(); });
