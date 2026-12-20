/* IOMASTAVKA — перевод всего, что осталось по-русски после словарей.
   Когда выбран не русский язык, страница находит каждую строку с кириллицей (текст, подсказки полей, всплывающие подписи),
   просит сервер перевести её (нейросеть, перевод хранится в базе и в браузере) и подставляет перевод.
   При возврате на русский — всё возвращается как было. Поля ввода, переписка пользователя и код не трогаются. */
(function () {
  'use strict';
  var LANGS = { en: 1, zh: 1, de: 1, fr: 1, tr: 1 }, CY = /[А-Яа-яЁё]/;
  var ATTRS = ['placeholder', 'title', 'aria-label'];
  var origText = new WeakMap(), origAttr = new WeakMap(), touched = new Set();
  var mem = {}, pending = {}, busy = false, t1 = 0;
  function lang() { return document.documentElement.lang || 'ru'; }
  function cache(l) {
    if (mem[l]) return mem[l];
    try { mem[l] = JSON.parse((window.safeGetStorage?window.safeGetStorage('ioma_tr_' + l,'{}'):'{}') || '{}') || {}; } catch (e) { mem[l] = {}; }
    return mem[l];
  }
  function store(l) { try { var c = mem[l], k = Object.keys(c); if (k.length > 6000) { var n = {}; k.slice(-5000).forEach(function (x) { n[x] = c[x]; }); mem[l] = c = n; } if(window.safeSetStorage)window.safeSetStorage('ioma_tr_' + l, JSON.stringify(c)); } catch (e) {} }
  var SKIP = 'script,style,noscript,textarea,code,pre,svg,[hidden],[aria-hidden="true"],[contenteditable="true"],[data-no-tr],.rb-m.me,.io-toast';
  function skip(el) { return !el || (el.closest && el.closest(SKIP)); }

  // готовый словарь всего сайта (переведён заранее и хранится в базе) — одним запросом при выборе языка
  var dict = {}, canTranslate = {}, attempted = {};
  function loadDict(l, done) {
    if (dict[l]) return done();
    dict[l] = 'wait';
    fetch('/api/i18n/dict?lang=' + l).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && d.map) { canTranslate[l] = d.canTranslate === true; var c = cache(l); Object.keys(d.map).forEach(function (k) { c[k] = d.map[k]; }); store(l); } })
      .catch(function () {}).then(function () { dict[l] = 1; done(); });
  }
  function scan() {
    var l = lang();
    if (!LANGS[l]) { restore(); return; }
    if (dict[l] !== 1) { if (!dict[l]) loadDict(l, scan); return; }
    var c = cache(l), want = 0, sent = attempted[l] || (attempted[l] = new Set());
    var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null), n;
    while ((n = w.nextNode())) {
      var v = n.nodeValue; if (!v || !CY.test(v) || skip(n.parentElement)) continue;
      var src = origText.has(n) ? origText.get(n) : v, key = src.trim(); if (!key || key.length > 1500) continue;
      var k2 = key.replace(/\s+/g, ' '); if (!c[key] && c[k2]) c[key] = c[k2];
      if (c[key]) { if (!origText.has(n)) origText.set(n, src); touched.add(n); var nv = src.replace(key, c[key]); if (n.nodeValue !== nv) n.nodeValue = nv; }
      else if (canTranslate[l] && !sent.has(key)) { pending[key] = 1; want++; }
    }
    Array.prototype.forEach.call(document.querySelectorAll('[placeholder],[title],[aria-label]'), function (el) {
      if (skip(el) && !/^(INPUT|TEXTAREA)$/.test(el.tagName)) return;
      ATTRS.forEach(function (a) {
        var v = el.getAttribute(a); if (!v || !CY.test(v)) return;
        var o = origAttr.get(el) || {}; var src = o[a] != null ? o[a] : v, key = src.trim();
        if (c[key]) { o[a] = src; origAttr.set(el, o); touched.add(el); if (v !== c[key]) el.setAttribute(a, c[key]); }
        else if (canTranslate[l] && !sent.has(key)) { pending[key] = 1; want++; }
      });
    });
    if (want) flush();
  }
  function restore() {
    touched.forEach(function (x) {
      if (x.nodeType === 3) { if (origText.has(x)) { x.nodeValue = origText.get(x); origText.delete(x); } }
      else { var o = origAttr.get(x); if (o) { Object.keys(o).forEach(function (a) { x.setAttribute(a, o[a]); }); origAttr.delete(x); } }
    });
    touched.clear();
  }
  function flush() {
    if (busy) return; var l = lang(), keys = Object.keys(pending).slice(0, 60); if (!keys.length || !LANGS[l]) return;
    busy = true; keys.forEach(function (k) { attempted[l].add(k); delete pending[k]; });
    fetch('/api/i18n', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lang: l, items: keys }) })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && d.map) { var c = cache(l); Object.keys(d.map).forEach(function (k) { c[k] = d.map[k]; }); store(l); } })
      .catch(function () {})
      .then(function () { busy = false; if (lang() === l) { scan(); if (Object.keys(pending).length) setTimeout(flush, 300); } });
  }
  function soon() { clearTimeout(t1); t1 = setTimeout(scan, 350); }
  function start() {
    var cur = lang();
    new MutationObserver(function (ms) {
      if (lang() !== cur) { cur = lang(); restore(); pending = {}; setTimeout(scan, 600); return; }
      if (!LANGS[cur]) return;
      for (var i = 0; i < ms.length; i++) { var t = ms[i].target; if (ms[i].type === 'characterData' && touched.has(t)) { if (CY.test(t.nodeValue || '')) { origText.set(t, t.nodeValue); soon(); return; } continue; } soon(); return; }
    }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['lang', 'placeholder', 'title', 'aria-label'] });
    setTimeout(scan, 800);
  }
  window.IOMA_LANG = lang;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
