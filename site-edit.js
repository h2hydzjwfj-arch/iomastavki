/* IOMASTAVKA — правка сайта прямо на странице (только администратор).
   Меню аккаунта → «Редактировать сайт»: нажмите на любой текст, чтобы изменить его,
   добавить рядом фото, GIF или видео, или скрыть. Правки видят все посетители. */
(function () {
  'use strict';
  var E = { texts: {}, media: [], hidden: [] }, on = false, cur = null, bar = null, panel = null, file = null, timer = 0, applying = false;
  var LEAF_SKIP = 'script,style,input,select,textarea,svg,canvas,iframe,video,img';
  var ZONE_SKIP = '.se-ui,.sd-ui,.se-media,.se-block,#workView,.cx-ov,.rb-panel,.am-menu,[data-se-skip]';
  var INLINE = /^(B|I|EM|STRONG|SPAN|BR|SMALL|U|MARK|SUB|SUP)$/;

  function $(s, r) { return (r || document).querySelector(s); }
  function isAdmin() { return document.body.classList.contains('role-admin'); }
  function api(url, body, isForm) {
    return fetch(url, { method: body ? 'POST' : 'GET', credentials: 'same-origin', headers: body && !isForm ? { 'Content-Type': 'application/json' } : {}, body: body ? (isForm ? body : JSON.stringify(body)) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok || d.ok === false) throw new Error(d.error || 'Ошибка ' + r.status); return d; }); });
  }

  // ---------- адрес элемента: от ближайшего блока с id ----------
  function keyOf(el) {
    var parts = [];
    while (el && el !== document.body) {
      if (el.id && !/^se-/.test(el.id) && /^[\w-]+$/.test(el.id)) { parts.unshift('#' + el.id); return parts.join('>'); }
      var i = 1, s = el; while ((s = s.previousElementSibling)) if (s.tagName === el.tagName && !s.classList.contains('se-media') && !s.classList.contains('se-block')) i++;
      parts.unshift(el.tagName.toLowerCase() + ':nth-of-type(' + i + ')');
      el = el.parentElement;
    }
    return parts.length ? 'body>' + parts.join('>') : '';
  }
  function find(key) {
    // nth-of-type считает и вставленные фото, поэтому ищем по своему счёту
    var p = key.split('>'), el = p[0] === 'body' ? document.body : document.getElementById(p[0].slice(1));
    for (var i = 1; el && i < p.length; i++) {
      var m = p[i].match(/^([a-z0-9]+):nth-of-type\((\d+)\)$/); if (!m) return null;
      var n = +m[2], c = null;
      for (var ch = el.firstElementChild; ch; ch = ch.nextElementSibling) if (ch.tagName.toLowerCase() === m[1] && !ch.classList.contains('se-media') && !ch.classList.contains('se-block') && --n === 0) { c = ch; break; }
      el = c;
    }
    return el;
  }
  function isLeaf(el) {
    if (!el || el.matches(LEAF_SKIP) || el.closest(ZONE_SKIP)) return false;
    if (!el.textContent.trim()) return false;
    for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (!INLINE.test(c.tagName) || c.firstElementChild && c.tagName !== 'SPAN') return false;
    return true;
  }
  function leafFrom(t) { for (var el = t; el && el !== document.body; el = el.parentElement) if (isLeaf(el)) return el; return null; }

  // ---------- показ правок всем ----------
  function setText(el, t) { if (el.dataset.seOrig == null) el.dataset.seOrig = el.innerText; if (el.innerText !== t) el.innerText = t; }
  function mediaEl(m) {
    var f = document.createElement('figure'); f.className = 'se-media'; f.dataset.id = m.id; f.dataset.key = m.key; f.style.maxWidth = (m.width || 100) + '%';
    var v = m.type === 'video' ? document.createElement('video') : document.createElement('img');
    v.src = '/media/' + m.id;
    if (m.type === 'video') { v.muted = true; v.loop = true; v.autoplay = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'metadata'; }
    else { v.alt = m.alt || ''; v.loading = 'lazy'; v.decoding = 'async'; }
    f.appendChild(v);
    if (on) f.appendChild(mediaTools(m));
    return f;
  }
  function apply() {
    if (applying) return; applying = true;
    try {
      Object.keys(E.texts).forEach(function (k) { var el = find(k); if (el && el !== cur) setText(el, E.texts[k]); });
      document.querySelectorAll('.se-hid').forEach(function (el) { if (E.hidden.indexOf(el.dataset.seKey) < 0) el.classList.remove('se-hid'); });
      E.hidden.forEach(function (k) { var el = find(k); if (el) { el.dataset.seKey = k; el.classList.add('se-hid'); } });
      var seen = {};
      E.media.forEach(function (m) {
        seen[m.id] = 1; if (document.querySelector('.se-media[data-id="' + m.id + '"]')) return;
        var el = find(m.key); if (!el || !el.parentElement) return;
        var f = mediaEl(m); if (m.pos === 'before') el.parentElement.insertBefore(f, el); else el.parentElement.insertBefore(f, el.nextSibling);
      });
      document.querySelectorAll('.se-media').forEach(function (f) { if (!seen[f.dataset.id]) f.remove(); });
    } finally { applying = false; }
  }
  function later() { clearTimeout(timer); timer = setTimeout(apply, 120); }
  function load() { return api('/api/site/edits').then(function (d) { E = { texts: d.texts || {}, media: d.media || [], hidden: d.hidden || [] }; apply(); }).catch(function () {}); }

  // ---------- режим правки ----------
  function ui(tag, cls, html) { var e = document.createElement(tag); e.className = 'se-ui ' + cls; if (html) e.innerHTML = html; return e; }
  function link(label, fn, extra) { var b = document.createElement('button'); b.type = 'button'; b.className = 'se-a' + (extra ? ' ' + extra : ''); b.textContent = label; b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); fn(); }); return b; }
  function toast(t) { if (!bar) return; var s = $('.se-msg', bar); s.textContent = t; clearTimeout(s._t); s._t = setTimeout(function () { s.textContent = 'Нажмите на текст, чтобы изменить его или добавить рядом фото и видео'; }, 3200); }

  function start() {
    if (on || !isAdmin()) return; on = true; document.body.classList.add('se-on');
    bar = ui('div', 'se-bar', '<span class="se-t">Правка сайта</span><span class="se-msg">Нажмите на текст, чтобы изменить его или добавить рядом фото и видео</span>');
    bar.appendChild(link('↶ Назад', function () { if (window.IOMA_DEV) window.IOMA_DEV.undo('edit'); }));
    bar.appendChild(link('История', function () { if (window.IOMA_DEV) window.IOMA_DEV.history('edit'); }));
    bar.appendChild(link('Готово', stop, 'se-strong'));
    document.body.appendChild(bar);
    file = document.createElement('input'); file.type = 'file'; file.accept = 'image/*,video/mp4,video/webm,video/quicktime'; file.className = 'se-ui'; file.hidden = true; document.body.appendChild(file);
    document.querySelectorAll('.se-media').forEach(function (f) { var m = E.media.find(function (x) { return x.id === f.dataset.id; }); if (m && !f.querySelector('.se-mt')) f.appendChild(mediaTools(m)); });
    document.addEventListener('click', onClick, true);
  }
  function stop() {
    finish(false); on = false; document.body.classList.remove('se-on');
    document.removeEventListener('click', onClick, true);
    [bar, file].forEach(function (x) { x && x.remove(); }); bar = file = null;
    document.querySelectorAll('.se-mt').forEach(function (x) { x.remove(); });
  }
  function onClick(e) {
    if (e.target.closest('.se-ui')) return;
    var media = e.target.closest('.se-media'); if (media) { e.preventDefault(); e.stopPropagation(); return; }
    var el = leafFrom(e.target);
    e.preventDefault(); e.stopPropagation();
    if (!el) { finish(false); toast('Здесь нет текста для правки — выберите заголовок, абзац или подпись'); return; }
    if (el === cur) return;
    finish(false); edit(el);
  }
  function edit(el) {
    cur = el; if (el.dataset.seOrig == null) el.dataset.seOrig = el.innerText;
    el.dataset.seBefore = el.innerText;
    el.setAttribute('contenteditable', 'plaintext-only'); if (el.contentEditable !== 'plaintext-only') el.setAttribute('contenteditable', 'true');
    el.classList.add('se-cur'); el.focus();
    var k = keyOf(el);
    panel = ui('div', 'se-panel');
    panel.appendChild(link('Сохранить', function () { finish(true); }, 'se-strong'));
    panel.appendChild(link('Отмена', function () { finish(false); }));
    if (E.texts[k] != null) panel.appendChild(link('Вернуть исходный текст', function () { reset(el, k); }));
    panel.appendChild(link('Фото или видео выше', function () { pick(el, 'before'); }));
    panel.appendChild(link('Фото или видео ниже', function () { pick(el, 'after'); }));
    panel.appendChild(link(E.hidden.indexOf(k) >= 0 ? 'Показать на сайте' : 'Скрыть на сайте', function () { hide(el, k); }));
    document.body.appendChild(panel); place();
    el.addEventListener('keydown', keys);
  }
  function keys(e) { if (e.key === 'Escape') { e.preventDefault(); finish(false); } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); finish(true); } }
  // панель — внизу экрана над строкой режима; правимый текст прокручиваем выше, чтобы панель его не закрывала
  function place() {
    if (!panel || !cur || !bar) return;
    var br = bar.getBoundingClientRect();
    panel.style.left = '50%'; panel.style.transform = 'translateX(-50%)'; panel.style.top = 'auto'; panel.style.bottom = (innerHeight - br.top + 10) + 'px';
    var r = cur.getBoundingClientRect(), pr = panel.getBoundingClientRect();
    if (r.bottom > pr.top - 12 && !place._s) { place._s = 1; scrollBy({ top: r.bottom - pr.top + 40, behavior: 'smooth' }); setTimeout(function () { place._s = 0; }, 500); }
  }
  function finish(saveIt) {
    if (!cur) return; var el = cur, k = keyOf(el), t = el.innerText.replace(/ /g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    el.removeAttribute('contenteditable'); el.classList.remove('se-cur'); el.removeEventListener('keydown', keys);
    cur = null; panel && panel.remove(); panel = null;
    if (!saveIt) { el.innerText = el.dataset.seBefore; return; }
    if (t === el.dataset.seBefore) return;
    if (!t) { el.innerText = el.dataset.seBefore; toast('Пустой текст не сохраняем — скройте блок, если он не нужен'); return; }
    api('/api/site/edits/text', { key: k, text: t }).then(function () { E.texts[k] = t; el.innerText = t; toast('Сохранено — изменения уже на сайте'); })
      .catch(function (e) { el.innerText = el.dataset.seBefore; toast('Не сохранилось: ' + e.message); });
  }
  function reset(el, k) {
    var orig = el.dataset.seOrig; finish(false);
    api('/api/site/edits/text', { key: k, reset: true }).then(function () { delete E.texts[k]; if (orig != null) el.innerText = orig; toast('Вернули исходный текст'); }).catch(function (e) { toast('Не получилось: ' + e.message); });
  }
  function hide(el, k) {
    var show = E.hidden.indexOf(k) >= 0; finish(false);
    api('/api/site/edits/hide', { key: k, show: show }).then(function () { E.hidden = E.hidden.filter(function (x) { return x !== k; }); if (!show) E.hidden.push(k); apply(); toast(show ? 'Блок снова виден' : 'Блок скрыт для посетителей — в режиме правки он полупрозрачный'); }).catch(function (e) { toast('Не получилось: ' + e.message); });
  }
  function pick(el, pos) {
    // фото ставим рядом с блоком, а не внутрь строки заголовка
    while (el.parentElement && el.parentElement !== document.body && (getComputedStyle(el).display.indexOf('inline') === 0 || /^(H[1-6]|P|LABEL|BUTTON|A|LI)$/.test(el.parentElement.tagName))) el = el.parentElement;
    var k = keyOf(el); finish(false);
    file.value = ''; file.onchange = function () {
      var f = file.files[0]; if (!f) return;
      if (f.size > 40 * 1024 * 1024) { toast('Файл больше 40 МБ — сожмите его и попробуйте снова'); return; }
      var fd = new FormData(); fd.append('file', f); fd.append('key', k); fd.append('pos', pos);
      toast('Загружаем ' + f.name + '…');
      api('/api/site/edits/media', fd, true).then(function (d) { E.media.push(d.item); apply(); toast('Добавлено'); }).catch(function (e) { toast('Не загрузилось: ' + e.message); });
    };
    file.click();
  }
  function mediaTools(m) {
    var t = ui('div', 'se-mt');
    [[50, 'Половина'], [75, 'Три четверти'], [100, 'Во всю ширину']].forEach(function (w) {
      t.appendChild(link(w[1], function () { api('/api/site/edits/media/' + m.id, { width: w[0] }).then(function () { m.width = w[0]; var f = $('.se-media[data-id="' + m.id + '"]'); if (f) f.style.maxWidth = w[0] + '%'; }).catch(function (e) { toast(e.message); }); }));
    });
    t.appendChild(link('Удалить', function () { if (!confirm('Удалить этот файл с сайта?')) return; api('/api/site/edits/media/' + m.id, { remove: true }).then(function () { E.media = E.media.filter(function (x) { return x.id !== m.id; }); apply(); toast('Удалено'); }).catch(function (e) { toast(e.message); }); }, 'se-danger'));
    return t;
  }

  window.IOMA_EDIT = { start: start, stop: stop, toggle: function () { on ? stop() : start(); }, reload: load };
  addEventListener('scroll', place, true); addEventListener('resize', place);
  new MutationObserver(function (list) { if (applying) return; for (var i = 0; i < list.length; i++) { var t = list[i].target; if (t.nodeType === 1 && t.closest && t.closest('.se-ui')) continue; later(); return; } }).observe(document.body, { childList: true, subtree: true });
  // выйти из режима, если администратор вышел
  new MutationObserver(function () { if (on && !isAdmin()) stop(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  load();
})();
