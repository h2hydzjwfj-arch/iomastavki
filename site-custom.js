/* IOMASTAVKA — правки сайта, сделанные роботом-помощником: замена текстов и акцентный цвет.
   Тексты меняются на всех страницах, включая то, что дорисовывается позже (кейсы, услуги, карта);
   рабочее место администратора и поля ввода не трогаем. */
(function () {
  'use strict';
  var S = { texts: [], theme: null, styles: [] }, SKIP = 'script,style,textarea,input,select,code,pre,#workView,.cx-ov,.rb-panel,[contenteditable]';
  var done = new WeakMap(), busy = false, timer = 0;
  function apply(root) {
    if (!S.texts.length || busy) return; busy = true;
    try {
      var w = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT), nd;
      while ((nd = w.nextNode())) {
        var v = nd.nodeValue; if (!v || v.length < 2 || done.get(nd) === v) continue;
        var el = nd.parentElement; if (!el || el.closest(SKIP)) continue;
        var out = v;
        for (var i = 0; i < S.texts.length; i++) { var t = S.texts[i]; if (out.indexOf(t.find) >= 0 && out.indexOf(t.replace) < 0) out = out.split(t.find).join(t.replace); }
        if (out !== v) nd.nodeValue = out;
        done.set(nd, out);
      }
    } finally { busy = false; }
  }
  function later() { clearTimeout(timer); timer = setTimeout(function () { apply(); mark(); }, 90); }
  // вид сайта от робота: по тексту элемента или по простому селектору
  function sel(x) { return x.split(',').map(function (p) { p = p.trim(); return /^(html|body)$/i.test(p) ? 'html:root body' : 'html:root body ' + p; }).join(','); }
  function css(x) { return x.css.split(';').filter(Boolean).map(function (d) { return d + '!important'; }).join(';'); }
  function mark() {
    if (!S.styles.length) return;
    S.styles.forEach(function (x) {
      if (!x.target) return;
      var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), nd;
      while ((nd = w.nextNode())) {
        var v = (nd.nodeValue || '').replace(/\s+/g, ' '); if (v.indexOf(x.target) < 0) continue;
        var el = nd.parentElement; if (!el || el.closest(SKIP)) continue;
        var b = el.closest('a,button,label,li,td,th,h1,h2,h3,h4,p'); if (b && b.textContent.replace(/\s+/g, ' ').trim().length <= x.target.length + 40) el = b;
        var cur = (el.getAttribute('data-ioma-st') || '').split(' ').filter(Boolean); if (cur.indexOf(x.id) < 0) { cur.push(x.id); el.setAttribute('data-ioma-st', cur.join(' ')); }
      }
    });
  }
  function styles() {
    var id = 'iomaSiteCss', st = document.getElementById(id);
    if (!S.styles.length) { if (st) st.remove(); return; }
    var t = S.styles.map(function (x) { return (x.target ? 'html:root body [data-ioma-st~="' + x.id + '"]' : sel(x.selector)) + '{' + css(x) + '}'; }).join('\n');
    if (!st) { st = document.createElement('style'); st.id = id; document.head.appendChild(st); }
    st.textContent = t; mark();
  }
  // цвет: из одного акцента — светлый и тёмный оттенки, во все переменные темы
  function shade(h, k) { var n = parseInt(h.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(function (v) { return Math.max(0, Math.min(255, Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)))); }); return '#' + c.map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join(''); }
  var BRAND = '#2563EB'; // фирменный цвет по умолчанию (19.11: единый стиль по ЭТрН) — королевский синий: всё оранжевое и старое синее приводим к нему
  // оформление, выбранное пользователем в настройках (поверх цвета сайта): классика, синий, оранжевый, фиолетовый, неон, аврора
  var SKINS = { classic: null, glass: '#2B66F0', soft: '#2B66F0', ocean: '#2B5BD7', amber: '#C96442', violet: '#6D4AFF', neon: '#00C9A7', aurora: '#7B5CFF' };
  function skinName() { try { var v = localStorage.getItem('ioma_skin') || 'classic'; return SKINS.hasOwnProperty(v) ? v : 'classic'; } catch (e) { return 'classic'; } }
  function skinClasses() {
    var n = skinName(), h = document.documentElement;
    Object.keys(SKINS).forEach(function (k) { h.classList.toggle('skin-' + k, k === n); });
    if (document.body) { document.body.classList.toggle('skin-dark', n === 'neon'); if (n === 'neon') { document.body.classList.add('manual-dark'); document.body.classList.remove('manual-light'); } }
  }
  function theme() {
    var id = 'iomaSiteTheme', st = document.getElementById(id), sk = SKINS[skinName()];
    var acc = sk || (S.theme && S.theme.accent);
    if (!/^#[0-9a-f]{6}$/i.test(acc || '')) { if (st) st.remove(); try { localStorage.removeItem('iomaAccent'); } catch (e) {} recolor(BRAND); return; }
    if (!sk) try { localStorage.setItem('iomaAccent', acc); } catch (e) {}
    var a = acc, l = shade(a, .2), d = shade(a, -.2), dd = shade(a, -.34);
    var css = ':root,html:root body{--io-acc:' + a + ';--io-acc-d:' + d + ';--ui-o1:' + l + ';--ui-o2:' + a + ';--ui-o3:' + d + ';--c-clay:' + a + ';--c-clayd:' + d + ';--c-claydd:' + dd + ';--c-clayl:' + shade(a, .38) + ';--v-acc:' + d + ';--v-accd:' + dd + ';--v-amber:' + d + ';--v-amberd:' + dd + '}';
    if (!st) { st = document.createElement('style'); st.id = id; document.head.appendChild(st); }
    st.textContent = css;
    recolor(a);
  }
  // по всему сайту: каждый оранжевый оттенок (кнопки, ссылки, подложки, рамки) → в тон нового цвета, с той же яркостью
  function hsl(r, g, b) { r /= 255; g /= 255; b /= 255; var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0; if (mx !== mn) { var d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; } return [h, s, l]; }
  function rgbOf(h, s, l) { var f = function (n) { var k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return [f(0), f(8), f(4)]; }
  function recolor(accent) {
    // вернуть исходные цвета, затем перекрасить заново
    for (var k = CHANGED.length - 1; k >= 0; k--) { var c0 = CHANGED[k]; try { c0.r.style.setProperty(c0.p, c0.v, c0.pr); } catch (e) {} }
    CHANGED = [];
    if (!accent) return;
    var n = parseInt(accent.slice(1), 16), A = hsl(n >> 16, (n >> 8) & 255, n & 255);
    var isBrand = accent.toUpperCase() === '#C96442'; // свой оранжевый не трогаем, только старые синие; кремовые фоны — никогда
    var conv = function (r, g, b, al) {
      var c = hsl(r, g, b); /* голубые подложки и прозрачные пятна не трогаем — фон остаётся белым */ if (!((!isBrand && c[0] >= 11 && c[0] <= 32 && c[1] >= .4 && c[2] < .92) || (c[0] >= 198 && c[0] <= 242 && c[1] >= .45 && c[2] > .2 && (c[2] < .8 || (TINT && c[2] < .96)) && (al == null || +al >= .5 || TINT)))) return null; // оранжевые и старые синие — в один фирменный цвет
      var t = rgbOf(A[0], Math.min(1, A[1] * Math.min(1.25, c[1] / .55)), c[2]);
      return al != null ? 'rgba(' + t.join(',') + ',' + al + ')' : '#' + t.map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join('');
    };
    var fix = function (v) {
      var ch = false;
      v = v.replace(/#([0-9a-f]{6})\b/gi, function (m, h) { var x = parseInt(h, 16), r = conv(x >> 16, (x >> 8) & 255, x & 255); if (r) { ch = true; return r; } return m; })
        .replace(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/gi, function (m, r, g, b, al) { var o = conv(+r, +g, +b, al); if (o) { ch = true; return o; } return m; });
      return ch ? v : null;
    };
    // правим сами правила стилей на месте — порядок и сила правил сохраняются, ничего не «перебивается»
    var walk = function (rules) {
      for (var i = 0; i < rules.length; i++) {
        var r = rules[i];
        if (r.cssRules && !r.style) { walk(r.cssRules); continue; }
        if (!r.style) continue;
        if (r.selectorText && (/io-bg|io-toast|hx-tip|cxr-map|mz-|b2x/.test(r.selectorText) || /^\s*html\s*$/.test(r.selectorText))) continue; /* фон-перелив всегда голубой — не перекрашиваем */
        for (var j = 0; j < r.style.length; j++) {
          var p = r.style[j], v = r.style.getPropertyValue(p); if (!/#|rgb/i.test(v)) continue;
          if (/radial-gradient/i.test(v) && isBrand) continue; /* мягкие фоновые пятна не перекрашиваем */
          TINT = p === 'background-color' || /^--(v-mint|c-sand|sk-ice|gl-focus)$/.test(p); var f = fix(v); TINT = false; if (!f) continue; /* бледные синие подложки чипов — тоже в тон */
          CHANGED.push({ r: r, p: p, v: v, pr: r.style.getPropertyPriority(p) });
          r.style.setProperty(p, f, r.style.getPropertyPriority(p));
        }
      }
    };
    [].forEach.call(document.styleSheets, function (sh) { try { walk(sh.cssRules || []); } catch (e) {} });
  }
  var CHANGED = [], TINT = false;
  function i18n() {
    if (!window.IOMA_T_ADD) return; var add = {};
    S.texts.forEach(function (t) { if (t.en || t.zh) add[t.replace] = [t.en || t.replace, t.zh || t.en || t.replace]; });
    if (Object.keys(add).length) window.IOMA_T_ADD(add);
  }
  function load() {
    // сразу, до ответа сервера: последний известный цвет (без мигания старой палитры)
    var last = null; try { last = localStorage.getItem('iomaAccent'); } catch (e) {}
    var srv = window.__IOMA_ACCENT;
    if (typeof srv === 'string') last = srv || null; // сервер уже прислал цвет вместе со страницей
    recolor(/^#[0-9a-f]{6}$/i.test(last || '') ? last : BRAND);
    if (srv) { S.theme = { accent: srv }; } skinClasses(); if (srv || SKINS[skinName()]) theme();
    return fetch('/api/site/custom', { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
      if (!d || !d.ok) return;
      var had = S.texts.length || S.styles.length; S.texts = (d.texts || []).filter(function (t) { return t && t.find && t.replace; }); S.theme = d.theme || null; S.styles = (d.styles || []).filter(function (x) { return x && x.id && x.css; });
      document.querySelectorAll('[data-ioma-st]').forEach(function (e) { e.removeAttribute('data-ioma-st'); });
      done = new WeakMap(); theme(); i18n(); apply(); styles(); setTimeout(theme, 1500); setTimeout(theme, 6000);
      if (!had && (S.texts.length || S.styles.length)) new MutationObserver(function () { if (!busy) later(); }).observe(document.body, { childList: true, subtree: true, characterData: true });
    }).catch(function () {});
  }
  // сколько раз текст встречается на сайте (робот проверяет, что правка найдёт свой текст)
  function count(find) {
    var n = 0, w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), nd;
    while ((nd = w.nextNode())) { var el = nd.parentElement; if (!el || el.closest(SKIP)) continue; var v = nd.nodeValue || ''; var i = v.indexOf(find); while (i >= 0) { n++; i = v.indexOf(find, i + find.length); } }
    // и в атрибутах-подсказках
    document.querySelectorAll('[placeholder],[title],[aria-label]').forEach(function (e) { if (e.closest(SKIP.replace('input,', ''))) return; ['placeholder', 'title', 'aria-label'].forEach(function (a) { var v = e.getAttribute(a); if (v && v.indexOf(find) >= 0) n++; }); });
    return n;
  }
  window.IOMA_SITE = { reload: load, count: count, get state() { return S; },
    skins: Object.keys(SKINS), skin: function (n) { if (n != null) { try { localStorage.setItem('ioma_skin', SKINS.hasOwnProperty(n) ? n : 'classic'); } catch (e) {} skinClasses(); theme(); } return skinName(); } };
  // без смайликов в интерфейсе: цветные эмодзи убираем из текста страниц (простые знаки ✓ ✕ ✎ → остаются)
  var EMO = /(?:[\u{1F1E6}-\u{1F1FF}]{2}|(?![✓✕✎→←↗↑↓©®™•№])\p{Extended_Pictographic})[️‍]*(?:[\u{1F3FB}-\u{1F3FF}])?\s?/gu;
  var NOEMO = 'textarea,input,script,style,code,pre,[contenteditable],svg';
  function deEmoji(root) {
    if (!root) return;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), n, list = [];
    while ((n = w.nextNode())) { EMO.lastIndex = 0; if (EMO.test(n.nodeValue)) list.push(n); }
    list.forEach(function (t) { var p = t.parentElement; if (!p || p.closest(NOEMO)) return; EMO.lastIndex = 0; var v = t.nodeValue.replace(EMO, ''); if (v !== t.nodeValue) t.nodeValue = v; });
  }
  var emoT = 0;
  function emoWatch() {
    deEmoji(document.body);
    new MutationObserver(function () { clearTimeout(emoT); emoT = setTimeout(function () { deEmoji(document.body); }, 150); }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  // скрипт подключён в <head> сразу после стилей: перекрашиваем до первой отрисовки, чтобы не мелькал чужой цвет
  (function early() {
    var srv = window.__IOMA_ACCENT, last = null; try { last = localStorage.getItem('iomaAccent'); } catch (e) {}
    if (typeof srv === 'string') last = srv || null;
    try { skinClasses(); if (srv) S.theme = { accent: srv }; if (srv || SKINS[skinName()]) theme(); else recolor(/^#[0-9a-f]{6}$/i.test(last || '') ? last : BRAND); } catch (e) {}
    if (skinName() === 'neon') { var un = function () { skinClasses(); document.documentElement.classList.remove('io-pre'); }; if (document.body) un(); else document.addEventListener('DOMContentLoaded', un); }
    else document.documentElement.classList.remove('io-pre');
  })();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', emoWatch); else emoWatch();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load); else load();
})();
