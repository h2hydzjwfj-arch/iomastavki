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
  function theme() {
    var id = 'iomaSiteTheme', st = document.getElementById(id);
    if (!S.theme || !/^#[0-9a-f]{6}$/i.test(S.theme.accent || '')) { if (st) st.remove(); recolor(null); return; }
    var a = S.theme.accent, l = shade(a, .2), d = shade(a, -.2), dd = shade(a, -.34);
    var css = ':root,html:root body{--ui-o1:' + l + ';--ui-o2:' + a + ';--ui-o3:' + d + ';--c-clay:' + a + ';--c-clayd:' + d + ';--c-claydd:' + dd + ';--c-clayl:' + shade(a, .38) + ';--v-acc:' + d + ';--v-accd:' + dd + ';--v-amber:' + d + ';--v-amberd:' + dd + '}'
      + 'html:root body .calculate,html:root body #calculate,html:root body .hx-btn-o,html:root body .rmap-go{background:linear-gradient(120deg,' + l + ',' + a + ' 55%,' + d + ')!important}';
    if (!st) { st = document.createElement('style'); st.id = id; document.head.appendChild(st); }
    st.textContent = css;
    recolor(a);
  }
  // по всему сайту: каждый оранжевый оттенок (кнопки, ссылки, подложки, рамки) → в тон нового цвета, с той же яркостью
  function hsl(r, g, b) { r /= 255; g /= 255; b /= 255; var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0; if (mx !== mn) { var d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; } return [h, s, l]; }
  function rgbOf(h, s, l) { var f = function (n) { var k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return [f(0), f(8), f(4)]; }
  function recolor(accent) {
    var id = 'iomaSiteRecolor', st = document.getElementById(id);
    if (!accent) { if (st) st.remove(); return; }
    var n = parseInt(accent.slice(1), 16), A = hsl(n >> 16, (n >> 8) & 255, n & 255);
    var conv = function (r, g, b, al) {
      var c = hsl(r, g, b); if (!(c[0] >= 11 && c[0] <= 32 && c[1] >= .3)) return null; // только оранжевые/терракотовые
      var t = rgbOf(A[0], Math.min(1, A[1] * (c[1] / .55)), c[2]);
      return al != null ? 'rgba(' + t.join(',') + ',' + al + ')' : '#' + t.map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join('');
    };
    var fix = function (v) {
      var ch = false;
      v = v.replace(/#([0-9a-f]{6})\b/gi, function (m, h) { var x = parseInt(h, 16), r = conv(x >> 16, (x >> 8) & 255, x & 255); if (r) { ch = true; return r; } return m; })
        .replace(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/gi, function (m, r, g, b, al) { var o = conv(+r, +g, +b, al); if (o) { ch = true; return o; } return m; });
      return ch ? v : null;
    };
    var out = [];
    var walk = function (rules) {
      for (var i = 0; i < rules.length; i++) {
        var r = rules[i];
        if (r.cssRules && !r.selectorText) { var inner = []; var save = out; out = inner; walk(r.cssRules); out = save; if (inner.length && r.media) out.push('@media ' + r.media.mediaText + '{' + inner.join('') + '}'); continue; }
        if (!r.style || !r.selectorText) continue;
        var decl = [];
        for (var j = 0; j < r.style.length; j++) { var p = r.style[j], v = r.style.getPropertyValue(p); if (!/#|rgb/i.test(v)) continue; var f = fix(v); if (f) decl.push(p + ':' + f + (r.style.getPropertyPriority(p) ? ' !important' : '')); } // важность как у исходного правила — каскад не ломаем
        if (decl.length) out.push(r.selectorText + '{' + decl.join(';') + '}');
      }
    };
    [].forEach.call(document.styleSheets, function (sh) { if (sh.ownerNode && sh.ownerNode.id === id) return; try { walk(sh.cssRules || []); } catch (e) {} });
    if (!st) { st = document.createElement('style'); st.id = id; }
    document.head.appendChild(st); // всегда последним
    st.textContent = out.join('\n');
  }
  function i18n() {
    if (!window.IOMA_T_ADD) return; var add = {};
    S.texts.forEach(function (t) { if (t.en || t.zh) add[t.replace] = [t.en || t.replace, t.zh || t.en || t.replace]; });
    if (Object.keys(add).length) window.IOMA_T_ADD(add);
  }
  function load() {
    return fetch('/api/site/custom', { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
      if (!d || !d.ok) return;
      var had = S.texts.length || S.styles.length; S.texts = (d.texts || []).filter(function (t) { return t && t.find && t.replace; }); S.theme = d.theme || null; S.styles = (d.styles || []).filter(function (x) { return x && x.id && x.css; });
      document.querySelectorAll('[data-ioma-st]').forEach(function (e) { e.removeAttribute('data-ioma-st'); });
      done = new WeakMap(); theme(); i18n(); apply(); styles(); if (S.theme) { setTimeout(theme, 1500); setTimeout(theme, 6000); }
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
  window.IOMA_SITE = { reload: load, count: count, get state() { return S; } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load); else load();
})();
