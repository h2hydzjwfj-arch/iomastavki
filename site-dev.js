/* IOMASTAVKA — «Разработчик»: раскладка блоков прямо на сайте (только администратор и сотрудники).
   Меню аккаунта → «Разработчик: блоки». Нажмите на блок — его можно поднять, опустить, перетащить,
   сделать уже или шире, поменять отступы, размер, фон, скрыть; «+» сверху и снизу — новый блок
   (заголовок, текст, кнопка, фото или видео, отступ, линия, цитата). «Просмотр» — обычная работа с сайтом,
   чтобы перейти в другое окно или вкладку. Все правки — по порядку в одном списке; видят все посетители. */
(function () {
  'use strict';
  var OPS = [], on = false, pick = true, sel = null, hov = null, bar = null, panel = null, plusT = null, plusB = null, menu = null, drag = null, applying = false, timer = 0;
  var SKIP = '.se-ui,.sd-ui,.rb-panel,.rb-btn,.am-menu,.cx-ov,script,style,svg,path,br';
  var STYLE_NAMES = { w: 'Ширина', align: 'Выравнивание', pad: 'Отступы', zoom: 'Размер', bg: 'Фон', radius: 'Скругление', gap: 'Поля' };

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function isAdmin() { return document.body.classList.contains('role-admin'); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  const api=window.Publication.request;
  var ours = function (el) { return el.classList && (el.classList.contains('se-media') || el.classList.contains('se-block') || el.classList.contains('sd-ui') || el.classList.contains('se-ui')); };

  // ---------- адрес блока: от ближайшего id; новые блоки — blk:<id> ----------
  function keyOf(el) {
    if (el.classList && el.classList.contains('se-block')) return 'blk:' + el.dataset.id;
    var parts = [];
    while (el && el !== document.body) {
      if (el.id && !/^(se|sd)-/.test(el.id) && /^[\w-]+$/.test(el.id)) { parts.unshift('#' + el.id); return parts.join('>'); }
      var i = 1, s = el; while ((s = s.previousElementSibling)) if (s.tagName === el.tagName && !ours(s)) i++;
      parts.unshift(el.tagName.toLowerCase() + ':nth-of-type(' + i + ')');
      el = el.parentElement;
    }
    return parts.length ? 'body>' + parts.join('>') : '';
  }
  function find(key) {
    if (!key) return null;
    if (key.indexOf('blk:') === 0) return document.querySelector('.se-block[data-id="' + key.slice(4) + '"]');
    var p = key.split('>'), el = p[0] === 'body' ? document.body : document.getElementById(p[0].slice(1));
    for (var i = 1; el && i < p.length; i++) {
      var m = p[i].match(/^([a-z0-9]+):nth-of-type\((\d+)\)$/); if (!m) return null;
      var n = +m[2], c = null;
      for (var ch = el.firstElementChild; ch; ch = ch.nextElementSibling) if (ch.tagName.toLowerCase() === m[1] && !ours(ch) && --n === 0) { c = ch; break; }
      el = c;
    }
    return el;
  }
  function stamp(el, id) { var s = (el.dataset.seOps || '').split(' ').filter(Boolean); if (s.indexOf(id) < 0) s.push(id); el.dataset.seOps = s.join(' '); }
  function applied(o) { return o.t === 'add' ? !!document.querySelector('.se-block[data-id="' + o.id + '"]') : !!document.querySelector('[data-se-ops~="' + o.id + '"]'); }

  // ---------- стиль блока ----------
  var BG = { soft: ['#F6F6F7', ''], warm: ['#FBF1EC', ''], dark: ['#151515', '#F5F5F5'] };
  function css(el, add) {
    if (el.dataset.seStyle0 == null) el.dataset.seStyle0 = el.getAttribute('style') || '';
    var c = {}; try { c = JSON.parse(el.dataset.seCss || '{}'); } catch (e) {}
    for (var k in add) c[k] = add[k];
    el.dataset.seCss = JSON.stringify(c);
    el.setAttribute('style', el.dataset.seStyle0);
    var st = el.style;
    if (c.w != null && c.w !== 100) { st.maxWidth = c.w + '%'; st.marginLeft = 'auto'; st.marginRight = 'auto'; } else if (c.w === 100) { st.maxWidth = '100%'; }
    if (c.align) st.textAlign = c.align;
    if (c.pad != null) { st.paddingTop = c.pad + 'px'; st.paddingBottom = c.pad + 'px'; }
    if (c.gap != null) { st.marginTop = c.gap + 'px'; st.marginBottom = c.gap + 'px'; }
    if (c.zoom != null && c.zoom !== 1) st.zoom = c.zoom;
    if (c.bg && c.bg !== 'none' && BG[c.bg]) { st.background = BG[c.bg][0]; if (BG[c.bg][1]) st.color = BG[c.bg][1]; if (c.pad == null) { st.paddingLeft = st.paddingRight = '20px'; } }
    if (c.radius != null) st.borderRadius = c.radius + 'px';
  }

  // ---------- новые блоки ----------
  function blockEl(o) {
    var b = o.block || {}, el;
    if (b.type === 'heading') { el = document.createElement('h' + (b.level || 2)); el.textContent = b.text || 'Заголовок'; }
    else if (b.type === 'text') { el = document.createElement('p'); el.textContent = b.text || 'Текст'; }
    else if (b.type === 'quote') { el = document.createElement('blockquote'); el.textContent = b.text || 'Цитата'; }
    else if (b.type === 'button') { el = document.createElement('a'); el.textContent = b.text || 'Кнопка'; el.href = b.href || '#'; if (/^https?:/.test(b.href || '')) { el.target = '_blank'; el.rel = 'noopener'; } }
    else if (b.type === 'media') {
      el = document.createElement('figure');
      var v = /\.(mp4|webm|mov)$/.test(b.media) ? document.createElement('video') : document.createElement('img');
      v.src = '/media/' + b.media; if (v.tagName === 'VIDEO') { v.muted = true; v.loop = true; v.autoplay = true; v.playsInline = true; v.setAttribute('playsinline', ''); } else { v.alt = b.text || ''; v.loading = 'lazy'; }
      el.appendChild(v);
    }
    else if (b.type === 'divider') el = document.createElement('hr');
    else el = document.createElement('div');
    el.className = 'se-block se-b-' + b.type; el.dataset.id = o.id;
    return el;
  }
  function place(el, ref, pos) {
    if (pos === 'inside') ref.appendChild(el);
    else if (pos === 'before') ref.parentElement.insertBefore(el, ref);
    else ref.parentElement.insertBefore(el, ref.nextSibling);
  }

  // ---------- применение для всех посетителей ----------
  function apply() {
    if (applying) return; applying = true;
    try {
      OPS.forEach(function (o) {
        if (applied(o)) return;
        var el = find(o.key); if (!el || (o.pos !== 'inside' && !el.parentElement)) return;
        if (o.t === 'move') { var ref = find(o.ref); if (!ref || ref === el || el.contains(ref) || (o.pos !== 'inside' && !ref.parentElement)) return; place(el, ref, o.pos); stamp(el, o.id); }
        else if (o.t === 'hide') { el.classList.add('se-hid'); stamp(el, o.id); }
        else if (o.t === 'style') { css(el, o.css || {}); stamp(el, o.id); }
        else if (o.t === 'add') { place(blockEl(o), el, o.pos); }
      });
      $$('.se-block').forEach(function (b) { if (!OPS.some(function (o) { return o.t === 'add' && o.id === b.dataset.id; })) b.remove(); });
    } finally { applying = false; }
    if (sel && !document.body.contains(sel)) select(null);
  }
  function later() { clearTimeout(timer); timer = setTimeout(apply, 150); }
  function load() { return api('/api/site/edits').then(function (d) { OPS = Array.isArray(d.layout) ? d.layout : []; apply(); }).catch(function () {}); }
  let dirty=false;
  function save(){dirty=true;say('Черновик • нажмите «Сохранить» для публикации');return Promise.resolve()}
  function publish(){
    if(!dirty)return say('Нет изменений');
    const snapshot=JSON.stringify(OPS);
    api('/api/site/edits/layout',{ops:OPS,what:'Изменения блоков'}).then(()=>{
      dirty=JSON.stringify(OPS)!==snapshot;say(dirty?'Есть новые изменения':'Опубликовано')
    }).catch(e=>say(e.message))
  }
  window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue=''}});
  function push(o, msg) { OPS.push(o); return save(msg); }

  // ---------- интерфейс ----------
  function ui(tag, cls, html) { var e = document.createElement(tag); e.className = 'sd-ui ' + cls; if (html != null) e.innerHTML = html; return e; }
  function btn(label, fn, cls, title) { var b = document.createElement('button'); b.type = 'button'; b.className = 'sd-b' + (cls ? ' ' + cls : ''); b.innerHTML = label; if (title) b.title = title; b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); fn(b); }); return b; }
  function say(t) { if (!bar) return; var s = $('.sd-msg', bar); s.textContent = t; clearTimeout(s._t); s._t = setTimeout(function () { s.textContent = hint(); }, 3500); }
  function hint() { return pick ? 'Нажмите на блок, чтобы переставить, изменить размер или добавить рядом новый' : 'Просмотр: ходите по окнам и вкладкам как обычно, потом вернитесь в «Блоки»'; }

  function start() {
    if (on || !isAdmin()) return; on = true; pick = true; document.body.classList.add('sd-on', 'sd-pick'); document.documentElement.classList.add('sd-dock');
    if (window.IOMA_EDIT && document.body.classList.contains('se-on')) window.IOMA_EDIT.stop();
    bar = ui('aside', 'sd-dockp', '<div class="sd-dh"><b class="sd-t">Разработчик</b><span class="sd-seg"></span></div><div class="sd-tools"></div><div class="sd-body"></div><p class="sd-msg"></p>');
    var seg = $('.sd-seg', bar);
    var bB = btn('Блоки', function () { setPick(true); }, 'on'), bV = btn('Просмотр', function () { setPick(false); });
    seg.appendChild(bB); seg.appendChild(bV); bar._seg = [bB, bV];
    var tl = $('.sd-tools', bar);
    tl.appendChild(btn('↶ Назад', undo, '', 'Отменить последнее изменение сайта'));
    tl.appendChild(btn('История', function () { history('dev'); }, '', 'Все версии сайта — можно вернуть любую'));
    tl.appendChild(btn('Сохранить',publish,'sd-main'));
    tl.appendChild(btn('Шрифт',()=>window.Studio.open('studio',sel)));
    tl.appendChild(btn('Готово', stop, 'sd-main'));
    document.body.appendChild(bar); empty(); say(hint());
    document.addEventListener('mousemove', onMove, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKey, true);
    if(window.safeRemoveSession)window.safeRemoveSession('iomaDevOn')
  }
  function empty() { var b = bar && $('.sd-body', bar); if (b) b.innerHTML = '<div class="sd-empty"><b>Выберите блок на странице</b><span>Наведите — блок подсветится, нажмите — здесь появятся настройки. «+» над и под блоком — новый блок.</span></div>'; }
  async function stop() {
    if (!on) return;
    if(dirty){if(await window.IOMA_CONFIRM('Сбросить неопубликованные изменения блоков?')){dirty=false;location.reload()}return}
    select(null); on = false; document.body.classList.remove('sd-on', 'sd-pick'); document.documentElement.classList.remove('sd-dock');
    document.removeEventListener('mousemove', onMove, true); document.removeEventListener('click', onClick, true); document.removeEventListener('keydown', onKey, true);
    if (hov) hov.classList.remove('sd-hov'); hov = null; bar && bar.remove(); bar = null;
  }
  function setPick(v) { pick = v; document.body.classList.toggle('sd-pick', v); bar._seg[0].classList.toggle('on', v); bar._seg[1].classList.toggle('on', !v); if (!v) select(null); if (hov) { hov.classList.remove('sd-hov'); hov = null; } say(hint()); }
  // «Назад» — сайт возвращается к версии до последнего изменения (тексты, фото и блоки)
  async function undo() {
    if(dirty){if(await window.IOMA_CONFIRM('Сбросить черновик блоков?')){dirty=false;location.reload()}return}
    if (!await window.IOMA_CONFIRM('Вернуть сайт к версии до последнего изменения?')) return;
    api('/api/site/edits/restore', { id: 'last' }).then(function () { reopen(); }).catch(function (e) { say(e.message); });
  }
  function reopen() { if(window.safeSetSession)window.safeSetSession('iomaDevOn',on?'dev':(document.body.classList.contains('se-on')?'edit':'')); location.reload(); }
  // История версий: список изменений, «Вернуть» — к состоянию до него
  function history(from) {
    var ov = ui('div', 'sd-ov', '<div class="sd-modal" role="dialog" aria-label="История изменений"><div class="sd-mh"><b>История изменений</b><button type="button" class="sd-x" aria-label="Закрыть">×</button></div><div class="sd-ml"><p class="sd-mut">Загружаю…</p></div></div>');
    document.body.appendChild(ov);
    var close = function () { ov.remove(); };
    ov.addEventListener('click', function (e) { if (e.target === ov || e.target.closest('.sd-x')) close(); });
    api('/api/site/edits/history').then(function (d) {
      var l = $('.sd-ml', ov);
      if (!d.items.length) { l.innerHTML = '<p class="sd-mut">Изменений пока нет.</p>'; return; }
      l.innerHTML = '<p class="sd-mut">«Вернуть» — сайт станет таким, каким был до этого изменения. Текущая версия тоже останется в истории.</p>' + d.items.map(function (v) {
        var dt = new Date(v.at); return '<div class="sd-hr"><div><b>' + esc(v.what) + '</b><small>' + dt.toLocaleDateString('ru-RU') + ' ' + dt.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) + (v.by ? ' · ' + esc(v.by) : '') + '</small></div><button type="button" class="sd-b" data-v="' + esc(v.id) + '">Вернуть</button></div>'; }).join('');
      l.addEventListener('click', function (e) { var b = e.target.closest('[data-v]'); if (!b) return; b.disabled = true; b.textContent = '…';
        api('/api/site/edits/restore', { id: b.dataset.v }).then(function () { if(window.safeSetSession)window.safeSetSession('iomaDevOn',from||'dev'); location.reload(); }).catch(function (er) { b.disabled = false; b.textContent = 'Вернуть'; alert(er.message); }); });
    }).catch(function (e) { $('.sd-ml', ov).innerHTML = '<p class="sd-mut">' + esc(e.message) + '</p>'; });
  }

  // блок под курсором: не строчный, заметного размера, не наш интерфейс
  function blockFrom(t) {
    for (var el = t; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      if (el.closest && el.closest(SKIP)) return null;
      if (el.classList.contains('se-block')) return el;
      var cs = getComputedStyle(el); if (/^inline/.test(cs.display) && el.tagName !== 'IMG' && el.tagName !== 'BUTTON' && el.tagName !== 'A') continue;
      var r = el.getBoundingClientRect(); if (r.width < 40 || r.height < 16) continue;
      return el;
    }
    return null;
  }
  function onMove(e) {
    if (!pick || drag) return;
    var b = blockFrom(e.target); if (b === hov) return;
    if (hov) hov.classList.remove('sd-hov'); hov = b && b !== sel ? b : null; if (hov) hov.classList.add('sd-hov');
  }
  function onClick(e) {
    if (e.target.closest('.sd-ui')) return;
    if (!pick) return;
    var b = blockFrom(e.target); e.preventDefault(); e.stopPropagation();
    if (b && b.classList.contains('se-block') && b === sel && /heading|text|quote|button/.test(b.className)) return editText(b);
    select(b);
  }
  function onKey(e) {
    if (e.key === 'Escape') { if (menu) return closeMenu(); select(null); }
    if (!sel || e.target.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (e.key === 'ArrowUp' && e.altKey) { e.preventDefault(); step(-1); }
    if (e.key === 'ArrowDown' && e.altKey) { e.preventDefault(); step(1); }
  }

  function label(el) {
    if (el.classList.contains('se-block')) return 'Новый блок: ' + ({ heading: 'заголовок', text: 'текст', button: 'кнопка', media: 'фото или видео', spacer: 'отступ', divider: 'линия', quote: 'цитата' }[el.className.match(/se-b-(\w+)/)[1]] || '');
    var h = el.querySelector('h1,h2,h3,h4'), t = (h ? h.textContent : el.textContent || '').trim().replace(/\s+/g, ' ');
    var tag = { SECTION: 'Раздел', HEADER: 'Шапка', FOOTER: 'Подвал', NAV: 'Меню', FORM: 'Форма', TABLE: 'Таблица', IMG: 'Картинка', BUTTON: 'Кнопка', A: 'Ссылка', UL: 'Список', H1: 'Заголовок', H2: 'Заголовок', H3: 'Заголовок', P: 'Текст', LABEL: 'Поле' }[el.tagName] || 'Блок';
    return tag + (t ? ': ' + (t.length > 38 ? t.slice(0, 38) + '…' : t) : '');
  }
  function select(el) {
    if (sel) sel.classList.remove('sd-sel'); [panel, plusT, plusB].forEach(function (x) { x && x.remove(); }); panel = plusT = plusB = null; closeMenu();
    sel = el; if (!el) { empty(); return; }
    el.classList.remove('sd-hov'); el.classList.add('sd-sel');
    var c = {}; try { c = JSON.parse(el.dataset.seCss || '{}'); } catch (e) {}
    panel = ui('div', 'sd-panel');
    var addRow = ui('div', 'sd-row');
    addRow.appendChild(btn('+ Блок выше', function (b) { openMenu(b, 'before'); }));
    addRow.appendChild(btn('+ Блок ниже', function (b) { openMenu(b, 'after'); }));
    var head = ui('div', 'sd-ph', '<b>' + esc(label(el)) + '</b>');
    var nav = ui('span', 'sd-nav');
    var par = el.parentElement && el.parentElement !== document.body ? el.parentElement : null;
    if (par) nav.appendChild(btn('↖ Весь раздел', function () { select(blockFrom(par) || par); }, '', 'Выбрать блок, в котором лежит этот'));
    var kid = Array.prototype.find ? Array.prototype.slice.call(el.children).find(function (k) { return !ours(k) && k.getBoundingClientRect().height > 16; }) : null;
    if (kid) nav.appendChild(btn('↘ Внутрь', function () { select(kid); }, '', 'Выбрать первый блок внутри'));
    head.appendChild(nav); panel.appendChild(head);

    var r1 = ui('div', 'sd-row');
    r1.appendChild(btn('↑ Выше', function () { step(-1); }, '', 'Alt + ↑'));
    r1.appendChild(btn('↓ Ниже', function () { step(1); }, '', 'Alt + ↓'));
    var h = btn('⠿ Перетащить', function () {}, 'sd-drag', 'Зажмите и перенесите в нужное место'); h.addEventListener('pointerdown', dragStart); r1.appendChild(h);
    var hidden = el.classList.contains('se-hid');
    r1.appendChild(btn(hidden ? 'Показать' : 'Скрыть', function () { toggleHide(el); }));
    if (el.classList.contains('se-block')) {
      if (/heading|text|quote|button/.test(el.className)) r1.appendChild(btn('Изменить текст', function () { editText(el); }));
      if (/se-b-button/.test(el.className)) r1.appendChild(btn('Ссылка', function () { editHref(el); }));
      r1.appendChild(btn('Удалить', function () { removeBlock(el); }, 'sd-danger'));
    } else r1.appendChild(btn('Править текст', function () { stop(); if (window.IOMA_EDIT) window.IOMA_EDIT.start(); }, '', 'Перейти в правку текстов и фото'));
    panel.appendChild(r1); panel.appendChild(addRow);

    var opt = function (k, vals, names) {
      var row = ui('div', 'sd-opt', '<span>' + STYLE_NAMES[k] + '</span>');
      vals.forEach(function (v, i) { row.appendChild(btn(names[i], function () { setStyle(k, v); }, String(c[k]) === String(v) ? 'on' : '')); });
      return row;
    };
    panel.appendChild(opt('w', [33, 50, 75, 100], ['⅓', '½', '¾', 'вся']));
    panel.appendChild(opt('align', ['left', 'center', 'right'], ['слева', 'по центру', 'справа']));
    panel.appendChild(opt('zoom', [0.85, 1, 1.1, 1.25], ['меньше', 'обычный', 'крупнее', 'крупно']));
    panel.appendChild(opt('pad', [0, 16, 32, 56], ['нет', 'S', 'M', 'L']));
    panel.appendChild(opt('gap', [0, 16, 32, 56], ['нет', 'S', 'M', 'L']));
    panel.appendChild(opt('bg', ['none', 'soft', 'warm', 'dark'], ['нет', 'серый', 'тёплый', 'тёмный']));
    panel.appendChild(opt('radius', [0, 8, 16, 24], ['0', '8', '16', '24']));
    if (el.dataset.seCss) panel.appendChild(ui('div', 'sd-row')).appendChild(btn('Сбросить оформление', function () { resetStyle(el); }));
    var body = $('.sd-body', bar); body.innerHTML = ''; body.appendChild(panel);
    plusT = ui('button', 'sd-plus', '+'); plusT.type = 'button'; plusT.title = 'Новый блок выше'; plusT.addEventListener('click', function (e) { e.stopPropagation(); openMenu(plusT, 'before'); });
    plusB = ui('button', 'sd-plus', '+'); plusB.type = 'button'; plusB.title = 'Новый блок ниже'; plusB.addEventListener('click', function (e) { e.stopPropagation(); openMenu(plusB, 'after'); });
    document.body.appendChild(plusT); document.body.appendChild(plusB);
    pos();
  }
  function pos() {
    if (!sel || !plusT) return;
    var r = sel.getBoundingClientRect(), cx = Math.max(16, Math.min(innerWidth - 16, r.left + r.width / 2));
    plusT.style.left = plusB.style.left = cx + 'px';
    plusT.style.top = Math.max(6, r.top) + 'px'; plusB.style.top = Math.min(innerHeight - 6, r.bottom) + 'px';
  }

  // ---------- действия ----------
  function sib(el, dir) { var s = el; do { s = dir < 0 ? s.previousElementSibling : s.nextElementSibling; } while (s && (s.classList.contains('sd-ui') || s.classList.contains('se-ui') || /^(SCRIPT|STYLE|TEMPLATE)$/.test(s.tagName) || (s.getBoundingClientRect().height === 0 && !s.classList.contains('se-hid')))); return s; }
  function step(dir) {
    var el = sel; if (!el) return; var s = sib(el, dir);
    if (!s) return say(dir < 0 ? 'Выше некуда — выберите «Весь раздел», чтобы двигать раздел целиком' : 'Ниже некуда — выберите «Весь раздел», чтобы двигать раздел целиком');
    move(el, s, dir < 0 ? 'before' : 'after');
  }
  function move(el, ref, where) {
    var o = { id: uid(), t: 'move', key: keyOf(el), ref: keyOf(ref), pos: where };
    if (!o.key || !o.ref) return say('Этот блок нельзя переносить');
    place(el, ref, where); stamp(el, o.id); push(o, 'Перенесено'); select(el); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); setTimeout(pos, 260);
  }
  function setStyle(k, v) {
    var el = sel; var key = keyOf(el); if (!key) return;
    var add = {}; add[k] = v; css(el, add);
    var last = OPS[OPS.length - 1], ids = (el.dataset.seOps || '').split(' ');
    if (last && last.t === 'style' && ids.indexOf(last.id) >= 0) { last.css[k] = v; save('Оформление сохранено'); }
    else { var o = { id: uid(), t: 'style', key: key, css: add }; stamp(el, o.id); push(o, 'Оформление сохранено'); }
    select(el);
  }
  function resetStyle(el) {
    var ids = (el.dataset.seOps || '').split(' ');
    OPS = OPS.filter(function (o) { return !(o.t === 'style' && ids.indexOf(o.id) >= 0); });
    el.setAttribute('style', el.dataset.seStyle0 || ''); if (!el.getAttribute('style')) el.removeAttribute('style'); delete el.dataset.seCss;
    save('Оформление как было'); select(el);
  }
  function toggleHide(el) {
    if (el.classList.contains('se-hid')) {
      var ids = (el.dataset.seOps || '').split(' ');
      var before = OPS.length;
      OPS = OPS.filter(function (o) { return !(o.t === 'hide' && ids.indexOf(o.id) >= 0); });
      if (OPS.length === before) return say('Этот блок скрыт в режиме правки текстов — откройте «Редактировать сайт»');
      el.classList.remove('se-hid'); save('Блок снова виден'); return select(el);
    }
    var o = { id: uid(), t: 'hide', key: keyOf(el) }; el.classList.add('se-hid'); stamp(el, o.id); push(o, 'Блок скрыт для посетителей — здесь он полупрозрачный'); select(el);
  }
  async function removeBlock(el) {
    if (!await window.IOMA_CONFIRM('Удалить этот блок?')) return;
    var id = el.dataset.id; 
    OPS = OPS.filter(function (o) { return o.id !== id && o.key !== 'blk:' + id && o.ref !== 'blk:' + id; });
    select(null); el.remove(); save('Блок удалён');
  }
  function editText(el) {
    var o = OPS.filter(function (x) { return x.id === el.dataset.id; })[0]; if (!o) return;
    el.setAttribute('contenteditable', 'plaintext-only'); if (el.contentEditable !== 'plaintext-only') el.setAttribute('contenteditable', 'true');
    el.classList.add('sd-editing'); el.focus();
    try { var rg = document.createRange(); rg.selectNodeContents(el); var s = getSelection(); s.removeAllRanges(); s.addRange(rg); } catch (e) {}
    say('Пишите прямо в блоке. Enter или клик мимо — сохранить, Esc — отмена');
    var before = el.textContent;
    var done = function (ok) {
      el.removeEventListener('blur', blur); el.removeEventListener('keydown', key);
      el.removeAttribute('contenteditable'); el.classList.remove('sd-editing');
      var t = el.textContent.trim(); if (!ok || !t) { el.textContent = before; return; }
      if (t === before) return; o.block.text = t; save('Текст сохранён');
    };
    var blur = function () { done(true); };
    var key = function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); el.blur && el.removeEventListener('blur', blur); done(false); } else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); el.blur(); } };
    el.addEventListener('blur', blur); el.addEventListener('keydown', key);
  }
  function editHref(el) {
    var o = OPS.filter(function (x) { return x.id === el.dataset.id; })[0]; if (!o) return;
    var h = prompt('Куда ведёт кнопка: адрес сайта (https://…), телефон (tel:+7…) или раздел (#calculator)', o.block.href || ''); if (h == null) return;
    h = h.trim(); if (h && !/^(https?:\/\/|\/|#|tel:|mailto:)/.test(h)) h = 'https://' + h;
    o.block.href = h; el.href = h || '#'; save('Ссылка сохранена');
  }

  // ---------- «+» новый блок ----------
  var TYPES = [['heading', 'Заголовок'], ['text', 'Текст'], ['button', 'Кнопка'], ['media', 'Фото или видео'], ['quote', 'Цитата'], ['divider', 'Линия'], ['spacer', 'Отступ']];
  function openMenu(anchor, where) {
    closeMenu(); menu = ui('div', 'sd-menu');
    TYPES.forEach(function (t) { menu.appendChild(btn(t[1], function () { closeMenu(); addBlock(t[0], where); })); });
    document.body.appendChild(menu);
    var r = anchor.getBoundingClientRect(); menu.style.left = Math.max(10, Math.min(innerWidth - menu.offsetWidth - 10, r.left - menu.offsetWidth / 2)) + 'px';
    menu.style.top = Math.max(10, Math.min(innerHeight - menu.offsetHeight - 10, r.bottom + 6)) + 'px';
  }
  function closeMenu() { if (menu) { menu.remove(); menu = null; } }
  function addBlock(type, where) {
    var ref = sel; if (!ref) return; var key = keyOf(ref); if (!key) return say('Сюда добавить нельзя');
    var make = function (extra) {
      var o = { id: uid(), t: 'add', key: key, pos: where, block: Object.assign({ type: type, text: { heading: 'Новый заголовок', text: 'Новый текст — нажмите, чтобы изменить', button: 'Оставить заявку', quote: 'Цитата' }[type] || '', level: 2 }, extra || {}) };
      var el = blockEl(o); place(el, ref, where); push(o, 'Блок добавлен'); select(el);
      if (/heading|text|quote|button/.test(type)) editText(el);
      if (type === 'button') setTimeout(function () { editHref(el); }, 50);
    };
    if (type !== 'media') return make();
    var f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*,video/mp4,video/webm,video/quicktime';
    f.onchange = function () {
      var file = f.files[0]; if (!file) return; if (file.size > 40 * 1024 * 1024) return say('Файл больше 40 МБ — сожмите его');
      var fd = new FormData(); fd.append('file', file); say('Загружаем ' + file.name + '…');
      api('/api/site/edits/upload', fd, true).then(function (d) { make({ media: d.id, text: '' }); }).catch(function (e) { say('Не загрузилось: ' + e.message); });
    };
    f.click();
  }

  // ---------- перетаскивание ----------
  var line = null;
  function dragStart(e) {
    if (!sel) return; e.preventDefault(); drag = { el: sel, ref: null, where: 'after' };
    line = ui('div', 'sd-line'); document.body.appendChild(line); document.body.classList.add('sd-dragging');
    document.addEventListener('pointermove', dragMove, true); document.addEventListener('pointerup', dragEnd, true);
    say('Отпустите там, где блок должен стоять');
  }
  function dragMove(e) {
    var el = drag.el; el.style.pointerEvents = 'none';
    var t = document.elementFromPoint(e.clientX, e.clientY); el.style.pointerEvents = '';
    var b = t && blockFrom(t); if (b && (b === el || el.contains(b))) b = null;
    // цель — блок того же уровня, что и переносимый, если можно
    if (b) { var up = b; while (up.parentElement && up.parentElement !== el.parentElement && up.parentElement !== document.body && !up.parentElement.contains(el)) up = up.parentElement; if (up.parentElement === el.parentElement) b = up; }
    drag.ref = b; if (!b) { line.style.display = 'none'; return; }
    var r = b.getBoundingClientRect(); drag.where = e.clientY < r.top + r.height / 2 ? 'before' : 'after';
    line.style.display = 'block'; line.style.left = r.left + 'px'; line.style.width = r.width + 'px'; line.style.top = (drag.where === 'before' ? r.top - 2 : r.bottom - 1) + 'px';
  }
  function dragEnd() {
    document.removeEventListener('pointermove', dragMove, true); document.removeEventListener('pointerup', dragEnd, true);
    document.body.classList.remove('sd-dragging'); line && line.remove(); line = null;
    var d = drag; drag = null; if (d && d.ref) move(d.el, d.ref, d.where); else say('Не поняли, куда поставить — попробуйте ещё раз');
  }

  window.IOMA_DEV = { start: start, stop: stop, toggle: function () { on ? stop() : start(); }, reload: load, history: history, undo: async function (from) { if (!await window.IOMA_CONFIRM('Вернуть сайт к версии до последнего изменения?')) return; api('/api/site/edits/restore', { id: 'last' }).then(function () { if(window.safeSetSession)window.safeSetSession('iomaDevOn',from||'edit'); location.reload(); }).catch(function (e) { alert(e.message); }); } };
  addEventListener('scroll', function () { pos(); }, true); addEventListener('resize', function () { pos(); });
  new MutationObserver(function (list) { if (applying) return; for (var i = 0; i < list.length; i++) { var t = list[i].target; if (t.nodeType === 1 && t.closest && t.closest('.sd-ui,.se-ui')) continue; later(); return; } }).observe(document.body, { childList: true, subtree: true });
  new MutationObserver(function () { if (on && !isAdmin()) stop(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  load().then(function () { var again = ''; again=window.safeGetSession?window.safeGetSession('iomaDevOn',''):'';if(window.safeRemoveSession)window.safeRemoveSession('iomaDevOn'); if (again === 'dev' || again === '1' || again === 'edit') { var t = setInterval(function () { if (isAdmin()) { clearInterval(t); if (again === 'edit') { if (window.IOMA_EDIT) window.IOMA_EDIT.start(); } else start(); } }, 300); setTimeout(function () { clearInterval(t); }, 8000); } });
})();
