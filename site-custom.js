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
    if (document.documentElement.dataset.shell === 'b2b') return;
    var id = 'iomaSiteCss', st = document.getElementById(id);
    if (!S.styles.length) { if (st) st.remove(); return; }
    var t = S.styles.map(function (x) { return (x.target ? 'html:root body [data-ioma-st~="' + x.id + '"]' : sel(x.selector)) + '{' + css(x) + '}'; }).join('\n');
    if (!st) { st = document.createElement('style'); st.id = id; document.head.appendChild(st); }
    st.textContent = t; mark();
  }
  // Preserve intentional accent edits without recolouring every rule or semantic colour.
  var SKINS = { neon: '#3265B2' };
  function skinName() { return 'neon'; }
  function skinClasses() { if(document.documentElement.dataset.shell !== 'b2b') document.documentElement.classList.add('skin-neon'); }
  function theme() {
    if (document.documentElement.dataset.shell === 'b2b') return;
    skinClasses();
    var id = 'iomaSiteTheme', st = document.getElementById(id);
    var a = S.theme && S.theme.accent;
    // Retire stored legacy warm accents; the shared blue palette is the default.
    if (/^#[0-9a-f]{6}$/i.test(a || '')) {
      var n = parseInt(a.slice(1),16), r=n>>16, g=(n>>8)&255, b=n&255;
      if (r>b && r>g && g>b && (r-b)>35) a=null;
    } else a=null;
    if (!a) { if(st) st.remove(); return; }
    if (!st) { st=document.createElement('style');st.id=id;document.head.appendChild(st); }
    st.textContent=':root{--ui-action:color-mix(in srgb,'+a+' 65%,#10224a)}';
  }
  function i18n() {
    if (!window.IOMA_T_ADD) return; var add = {};
    S.texts.forEach(function (t) { if (t.en || t.zh) add[t.replace] = [t.en || t.replace, t.zh || t.en || t.replace]; });
    if (Object.keys(add).length) window.IOMA_T_ADD(add);
  }
  function load() {
    if (window.__IOMA_ACCENT) S.theme = {accent:window.__IOMA_ACCENT};
    theme();
    return fetch('/api/site/custom', { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
      if (!d || !d.ok) return;
      var had = S.texts.length || S.styles.length; S.texts = (d.texts || []).filter(function (t) { return t && t.find && t.replace; }); S.theme = d.theme || null; S.styles = (d.styles || []).filter(function (x) { return x && x.id && x.css; });
      document.querySelectorAll('[data-ioma-st]').forEach(function (e) { e.removeAttribute('data-ioma-st'); });
      done = new WeakMap(); theme(); i18n(); apply(); styles();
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
    skins: Object.keys(SKINS), skin: function (n) { if (n != null) { if(window.safeSetStorage)window.safeSetStorage('ioma_skin','neon'); skinClasses(); theme(); } return skinName(); } };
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
  // Apply the chosen theme before the first paint.
  if (window.__IOMA_ACCENT) S.theme={accent:window.__IOMA_ACCENT};
  theme();
  document.documentElement.classList.remove('io-pre');
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', emoWatch); else emoWatch();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load); else load();
})();
