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
    if (window.IOMA_MODAL || !v || v.id === 'homeView' || v.id === 'calculatorView' || v.querySelector('.pg-back')) return;
    // кнопка — внутри содержимого страницы, чтобы стоять ровно по его левому краю
    var host = v.querySelector(':scope > :is(.v3p-wide,.tl-shell,.cx-wide,.agent-import-shell,.tarot-shell,div):not(.pg-back)') || v;
    if (host !== v && host.firstElementChild && /^(DIV|SECTION)$/.test(host.firstElementChild.tagName) && host.firstElementChild.children.length > 1 && host.children.length === 1) host = host.firstElementChild;
    var b = document.createElement('button'); b.type = 'button'; b.className = 'pg-back'; b.innerHTML = ARROW + '<span>Назад</span>';
    b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); if(v.classList.contains('cx-subview')) { window.IOMA_RETURN_CALC?.(); return; } back(); });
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
    window.addEventListener(ev, function (e) { if (!window.IOMA_MODAL && e.target && e.target.classList && e.target.classList.contains('view-layer')) e.stopImmediatePropagation(); }, true);
  });

  // Theme colors are inherited from CSS. Never overwrite application styles after paint.
  function start() {
    all();
    let queued = false;
    new MutationObserver(records => {
      if(queued || !records.some(r => r.target.closest?.('.view-layer'))) return;
      queued = true;
      requestAnimationFrame(() => {queued = false; all()});
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
/* Выпадающие списки: после выбора закрываются (даже под курсором), клик вне — закрывает всё.
   Курсы ЦБ в калькуляторе: клик по дате — календарь в стиле сайта, курсы на выбранный день. */
(function () {
  'use strict';
  var DD = '.hover-select, .sg, [data-sg]';
  var MENU = '.hover-menu, .sg-menu';
  document.addEventListener('click', function (e) {
    var t = e.target; if (!t.closest) return;
    var item = t.closest('.hover-item, .sg-menu button, .sg-menu a');
    if (item) {
      var box = item.closest(DD); if (!box) return;
      box.classList.add('ui-shut'); box.classList.remove('open');
      Array.prototype.forEach.call(box.querySelectorAll(MENU), function (m) { m.classList.remove('open'); });
      if (document.activeElement && box.contains(document.activeElement)) document.activeElement.blur();
      var off = function () { box.classList.remove('ui-shut'); box.removeEventListener('pointerleave', off); };
      box.addEventListener('pointerleave', off);
      return;
    }
    var opener = t.closest('.fake-select, .sg-btn'); if (opener) { var b = opener.closest(DD); if (b) b.classList.remove('ui-shut'); }
  }, true);
  document.addEventListener('pointerdown', function (e) {
    var t = e.target; if (!t.closest) return;
    Array.prototype.forEach.call(document.querySelectorAll('.hover-menu.open, .sg.open, .acct-menu.open, .acct.open, .cc-pop'), function (m) {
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
  function L() { return window.safeGetStorage?window.safeGetStorage('iomastavka_lang','ru'):'ru'; }
  function loc() { return { ru: 'ru-RU', en: 'en-GB', zh: 'zh-CN', tr: 'tr-TR', de: 'de-DE', fr: 'fr-FR' }[L()] || 'ru-RU'; }
  function cap(x) { return x.charAt(0).toUpperCase() + x.slice(1); }
  function close() { if (pop) { pop.remove(); pop = null; } }
  function paint(d) {
    var f = function (v) { return (+v).toLocaleString('ru-RU', { minimumFractionDigits: 3, maximumFractionDigits: 3 }); };
    [['CNY', 'cnyRate'], ['USD', 'usdRate'], ['EUR', 'eurRate']].forEach(function (x) { var it = d.items && d.items[x[0]], b = document.getElementById(x[1]); if (it && b) b.textContent = f(it.value); });
    var dt = document.getElementById('currencyDate'); if(dt){dt.dataset.historical=chosen;dt.textContent=d.date;dt.title='Обновлено '+new Date(d.updatedAt||Date.now()).toLocaleString('ru-RU');}
  }
  function load(date) {
    var dt = document.getElementById('currencyDate'); if (dt) dt.classList.add('cc-wait');
    fetch('/api/currency' + (date ? '?date=' + date : ''), { cache: 'no-store' }).then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || 'Нет данных'); return d; }); })
      .then(function (d) { chosen = date || ''; paint(d); })
      .catch(function (e) { if(dt){dt.textContent='Курс временно недоступен';dt.title='';}for(const id of ['cnyRate','usdRate','eurRate'])document.getElementById(id).textContent='—'; })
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
  document.addEventListener('keydown', function (e) { if (e.key !== 'Escape') return; close(); Array.prototype.forEach.call(document.querySelectorAll('.suggestions.open, .hover-menu.open, .sg.open'), function (m) { m.classList.remove('open'); }); });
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
  // The calculator subpages are part of the same draft. Back/Done never discard it.
  window.IOMA_RETURN_CALC = function(){ if(history.state?.view && history.state?.calcParent) history.back(); else window.__v3open?.('calculatorView'); };
  function mk(id, title, sub) {
    var v = document.getElementById(id); if (v) return $('.cx-sub-body', v);
    v = document.createElement('section'); v.id = id; v.className = 'view-layer cx-subview'; v.setAttribute('aria-hidden', 'true');
    v.innerHTML = '<div class="cx-wide cx-sub"><div class="cx-sub-h"><h1></h1><p></p></div><div class="cx-sub-body"></div><div class="cx-sub-f"><button type="button" class="cx-sub-done">Готово — к расчёту</button></div></div>';
    $('h1', v).textContent = title; $('p', v).textContent = sub || '';
    $('.cx-sub-done', v).addEventListener('click', window.IOMA_RETURN_CALC);
    var anchor = document.getElementById('calculatorView'); anchor.parentNode.insertBefore(v, anchor.nextSibling); window.IOMA_WATCH_VIEW?.(v);window.IOMA_ADD_BACK?.(v);
    return $('.cx-sub-body', v);
  }
  function setup() {
    var calc = document.getElementById('calculatorView'); if (!calc || calc.dataset.sub) return; calc.dataset.sub = '1';
    var saved = document.getElementById('v3saved'), head = $('.v3-head', calc);
    var links = document.createElement('div'); links.className = 'cx-links';
    if (saved) {
      var body2 = mk('calcSavedView', 'Сохранённые расчёты', 'Расчёты, которые вы сохранили на этом устройстве. Нажмите, чтобы открыть КП.');
      body2.appendChild(saved);
      var b2 = document.createElement('button'); b2.type = 'button'; b2.className = 'cx-link cx-link-saved'; b2.setAttribute('data-cx-open', 'calcSavedView'); b2.hidden = true;
      b2.innerHTML = '<span>Сохранённые расчёты</span><em></em>'; links.appendChild(b2);
      var upd2 = function () { var n = saved.querySelectorAll('[data-kpopen]').length; b2.hidden = saved.hidden || !n; $('em', b2).textContent = n ? String(n) : ''; };
      upd2(); new MutationObserver(upd2).observe(saved, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
    }
    if (head && links.childElementCount) head.appendChild(links);
    document.addEventListener('click', function (e) { var k = e.target.closest && e.target.closest('[data-cx-open]'); if (!k || k.getAttribute('data-cx-open')==='calcTermsView') return; e.preventDefault(); if (window.__v3open) window.__v3open(k.getAttribute('data-cx-open')); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setup(); }); else setup();
})();
/* Длинные списки остаются в обычном потоке. Серверная пагинация CRM и журнала
   работает независимо; подгонка по высоте больше не прячет загруженные строки. */
/* Кнопка «выбрать файл» без встроенного onclick (строгая политика безопасности запрещает встроенные обработчики) */
document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-click-for]'); if (!b) return; var f = document.getElementById(b.getAttribute('data-click-for')); if (f) f.click(); });

(function(){
  function wrap(root){if(!root?.querySelectorAll)return;const tables=[...(root.matches?.('table')?[root]:[]),...root.querySelectorAll('table')];for(const t of tables){
    if(!t.closest('.view-layer,.cx-ov,dialog')||t.closest('.kp-wrap,#kpPrint,.kp-inc'))continue;
    const parent=t.parentElement;if(parent.matches('.rate-table-scroll,.jrn-wrap,.tl-scroll,.cx-ar-sc,.fx-xl,.directory-table-wrap,.ioma-table-scroll')){parent.classList.add('ioma-table-scroll');continue;}
    const box=document.createElement('div');box.className='ioma-table-scroll';box.tabIndex=0;box.setAttribute('role','region');box.setAttribute('aria-label','Таблица');t.before(box);box.append(t);
  }}
  wrap(document);new MutationObserver(records=>{for(const r of records)for(const n of r.addedNodes)if(n.nodeType===1)wrap(n)}).observe(document.body,{subtree:true,childList:true});
})();
