/* IOMASTAVKA — помощник расчёта.
   1) Подсказки городов: все города Китая, Кореи, Индии и России; в «Откуда» первым идёт Китай, в «Куда» — Россия.
   2) Габариты — сразу под весом; объём считается сам и не редактируется.
   3) Подсказка вида транспорта по весу, объёму и опасности груза.
   4) Проверка маршрута: что невозможно или рискованно по странам и видам транспорта. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  if (typeof cities === 'undefined') return;

  /* ---------- 1. города ---------- */
  var ORDER = { from: { cn: 0, kr: 1, in: 2, ru: 3 }, to: { ru: 0, cn: 1, kr: 2, in: 3 } };
  var norm = function (s) { return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[\s\-–—().,]+/g, ''); };
  function rank(c, side) { var o = ORDER[side][String(c[5] || '').toLowerCase()]; return o == null ? 9 : o; }
  function matches(q, target) {
    var side = /^(asia|china)$/i.test(String(target || '')) ? 'from' : 'to', x = norm(q);
    var list = cities.filter(function (c) { return c && c[0] && ORDER[side][String(c[5] || '').toLowerCase()] != null; });
    if (!x) return list.slice().sort(function (a, b) { return rank(a, side) - rank(b, side) || a[0].localeCompare(b[0], 'ru'); });
    return list.map(function (c) {
      var s = 99; [c[0], c[1], c[2]].forEach(function (f, i) { var n = norm(f); if (!n) return; if (n === x) s = Math.min(s, 0); else if (n.indexOf(x) === 0) s = Math.min(s, 1 + i * .1); else if (n.indexOf(x) > 0) s = Math.min(s, 3 + i * .1); });
      return { c: c, s: s };
    }).filter(function (o) { return o.s < 99; }).sort(function (a, b) { return a.s - b.s || rank(a.c, side) - rank(b.c, side) || a.c[0].localeCompare(b.c[0], 'ru'); }).slice(0, 40).map(function (o) { return o.c; });
  }
  window.cityMatches = matches;
  [['fromCity', 'fromSuggestions', 'asia'], ['toCity', 'toSuggestions', 'russia']].forEach(function (t) {
    var inp = document.getElementById(t[0]), box = document.getElementById(t[1]);
    if (!inp || !box || typeof renderSuggestions !== 'function') return;
    inp.addEventListener('focus', function () { if (!inp.value.trim()) renderSuggestions(box, matches('', t[2]), inp, t[2]); });
    // выбор города закрывает список
    box.addEventListener('click', function (e) { if (e.target.closest('button')) setTimeout(function () { box.classList.remove('open', 'show', 'visible'); box.innerHTML = ''; check(); }, 0); });
  });
  document.addEventListener('click', function (e) {
    $$('#fromSuggestions,#toSuggestions').forEach(function (b) { if (!b.contains(e.target) && e.target !== b.previousElementSibling) b.classList.remove('open', 'show', 'visible'); });
  });

  /* ---------- 2. габариты под весом ---------- */
  function moveDims() {
    var params = $('.v3c-params'), dims = $('.v3c-morecard .dimensions'), strip = $('.v3c-morecard .auto-calc-strip'), two = $('.v3c-params .v3c-two');
    if (!params || !dims || !two || params.querySelector('.dimensions')) return;
    var wrap = document.createElement('div'); wrap.className = 'ca-dims';
    wrap.innerHTML = '<div class="ca-dims-h"><b>Габариты одного места</b><small>Объём посчитается сам</small></div>';
    wrap.appendChild(dims); if (strip) { strip.classList.add('ca-strip'); wrap.appendChild(strip); }
    two.insertAdjacentElement('afterend', wrap);
    $$('#length,#width,#height').forEach(function (i) { i.setAttribute('inputmode', 'decimal'); });
  }

  /* ---------- 3–4. подсказка транспорта и проверка маршрута ---------- */
  function cityOf(id) {
    var v = norm((document.getElementById(id) || {}).value); if (!v) return null;
    for (var i = 0; i < cities.length; i++) { var c = cities[i]; if (norm(c[0]) === v || norm(c[1]) === v || norm(c[2]) === v) return c; }
    return null;
  }
  var BLACK_SEA = /геленджик|новороссийск|анапа|сочи|туапсе|краснодар|севастопол|симферопол|керч|ейск|темрюк|тамань|ростов|таганрог|азов/;
  function num(id) { var v = Number(String((document.getElementById(id) || {}).value || '').replace(',', '.')); return isFinite(v) ? v : 0; }
  function volume() { var t = ($('#autoVolume') || {}).textContent || ''; var v = parseFloat(t.replace(',', '.')); return isFinite(v) ? v : 0; }
  function dangerous() { var b = $('#v3dg'); return !!b && (b.getAttribute('aria-pressed') === 'true' || b.classList.contains('on')); }

  function rules(from, to) {
    var out = { no: {}, warn: [] }, fc = from && String(from[5] || '').toLowerCase(), tc = to && String(to[5] || '').toLowerCase(), tn = to ? norm(to[0]) : '';
    if (fc === 'kr' && tc === 'ru') {
      out.no.auto = out.no.rail = 'Из Южной Кореи в Россию нет сухопутного пути: дорога шла бы через КНДР, граница закрыта. Везём морем до Владивостока, дальше ЖД или авто.';
    }
    if (fc === 'in' && tc === 'ru') {
      out.no.auto = out.no.rail = 'Прямого сухопутного пути из Индии в Россию нет. Наземная часть возможна только по коридору «Север — Юг»: морем до Ирана (Бандар-Аббас), дальше ЖД или авто через Иран и Азербайджан либо по Каспию.';
      out.warn.push('Из Индии чаще всего морем: через Суэц в Санкт-Петербург или через Малаккский пролив во Владивосток, либо коридор «Север — Юг» через Иран.');
    }
    if (tc === 'ru' && BLACK_SEA.test(tn)) out.warn.push('Порты Чёрного и Азовского морей сейчас высокого риска. Надёжнее морем до Владивостока, а оттуда ЖД или авто.');
    if (tc === 'ru' && /калининград/.test(tn)) { out.no.auto = 'Автотранзит в Калининград через Литву и Польшу для большинства товаров закрыт. Везём морем из Санкт-Петербурга или Усть-Луги.'; }
    if (tc === 'ru' && /магадан|петропавловск|камчат|анадыр|певек|чукот|охотск|северо-курильск/.test(tn)) { out.no.auto = out.no.rail = 'Сюда нет дорог и ЖД с материка. Везём морем: порт Китая — Владивосток — ' + to[0] + ', дальше авто до адреса.'; out.warn.push('Только морем через Владивосток (или авиа). Например, Ксинганг — Владивосток — Магадан по ставке FESCO.'); }
    if (fc === 'ru' && tc === 'ru') out.warn.push('Оба города в России — это перевозка по РФ. Посчитаем в «Доставке по России».');
    return out;
  }
  function advise(w, v, dg) {
    if (!(w > 0) && !(v > 0)) return null;
    var dens = v > 0 ? w / v : 0;
    if (dg) {
      if (w <= 300 && v <= 1.5) return { mode: 'air', text: 'Опасный груз небольшого объёма обычно везут авиа. Сборным грузом опасный не берут — только авиа или машина и контейнер целиком.' };
      return { mode: 'rail', text: 'Опасный груз сборным не возят. Для такого объёма — контейнер целиком по ЖД или машина целиком. Менеджер подтвердит класс опасности и перевозчика.' };
    }
    if (w > 0 && w <= 100 && (!v || v <= .5)) return { mode: 'air', text: 'Лёгкий и небольшой груз выгоднее и быстрее авиа.' };
    if (v >= 20 || w >= 10000) return { mode: 'rail', text: 'Большой объём — выгоднее машина или контейнер целиком. Посчитаем оба варианта.' };
    if (v > 0 && dens < 120) return { mode: 'auto', text: 'Груз лёгкий, но объёмный: дешевле наземным сборным грузом, авиа выйдет дорого из‑за объёмного веса.' };
    return { mode: 'auto', text: 'Для такого груза оптимален сборный груз: авто быстрее, ЖД дешевле.' };
  }
  var NAMES = { auto: 'Авто', rail: 'ЖД', sea: 'Море', air: 'Авиа' };
  function check() {
    var box = $('#caAdvice'); if (!box) return;
    var pseudo = function (id, cc) { var v = String((document.getElementById(id) || {}).value || '').trim(); return v ? [v, v, v, '', '', cc] : null; }, from = cityOf('fromCity') || pseudo('fromCity', 'cn'), to = cityOf('toCity') || pseudo('toCity', 'ru'), r = rules(from, to), a = advise(num('weight'), volume(), dangerous()), h = '';
    $$('.v3c-chips .chip').forEach(function (c) {
      var m = c.dataset.m, why = r.no[m] || (dangerous() && false);
      c.classList.toggle('ca-no', !!why); c.classList.toggle('ca-rec', !!a && a.mode === m && !why);
      if (why) c.title = why; else c.removeAttribute('title');
    });
    var on = $('.v3c-chips .chip.on'); if (on && r.no[on.dataset.m]) h += '<p class="ca-stop">' + r.no[on.dataset.m] + '</p>';
    r.warn.forEach(function (t) { h += '<p class="ca-warn">' + t + '</p>'; });
    if (a && !r.no[a.mode]) h += '<p class="ca-tip"><b>Советуем: ' + NAMES[a.mode] + '.</b> ' + a.text + '</p>';
    else if (a && r.no[a.mode]) h += '<p class="ca-tip"><b>Советуем: Море.</b> ' + a.text.split('.')[0] + ', но по этому направлению только через порт.</p>';
    box.innerHTML = h; box.hidden = !h;
  }
  function init() {
    moveDims();
    var chips = $('.v3c-chips');
    if (chips && !$('#caAdvice')) { var d = document.createElement('div'); d.id = 'caAdvice'; d.className = 'ca-advice'; d.hidden = true; chips.insertAdjacentElement('afterend', d); }
    ['fromCity', 'toCity', 'weight', 'pieces', 'length', 'width', 'height'].forEach(function (id) { var el = document.getElementById(id); if (el) { el.addEventListener('input', check); el.addEventListener('change', check); } });
    var dg = $('#v3dg'); if (dg) dg.addEventListener('click', function () { setTimeout(check, 30); });
    if (chips) chips.addEventListener('click', function () { setTimeout(check, 30); });
    var av = $('#autoVolume'); if (av) new MutationObserver(check).observe(av, { childList: true, characterData: true, subtree: true });
    check();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.iomaCalcCheck = function () { try { check(); } catch (e) {} };
})();

/* Терминальные в Шереметьево рядом с расчётом авиадоставки */
(function () {
  var res = document.getElementById('result'); if (!res) return;
  var busy = false, lastKey = '';
  function num(s) { return Number(String(s || '').replace(/[^\d,.-]/g, '').replace(',', '.')) || 0; }
  function money(n) { return Math.round(n).toLocaleString('ru-RU') + ' ₽'; }
  function isAir() { try { if (typeof selectedMode !== 'undefined' && selectedMode) return selectedMode === 'air'; } catch (e) {} var on = document.querySelector('.mode-chip.on,.mode-chip.active,[data-mode].on,[data-mode].active'); return !!(on && /air|авиа/i.test((on.dataset.mode || '') + on.textContent)); }
  function weights() {
    var w = num((document.getElementById('weight') || {}).value), v = 0;
    var av = document.getElementById('autoVolume'); if (av) v = num(av.textContent);
    return { w: w, ch: Math.max(w, v * 167) };
  }
  function render() {
    if (busy || !res.querySelector('.result-price-window') || res.querySelector('.tq-box')) return;
    if (!isAir()) return;
    var k = weights(); if (!k.w) return;
    var dang = document.querySelector('#v3dg[aria-pressed="true"],#v3dg.on,#dangerous:checked,[data-k="dangerous"]:checked,.ca-danger:checked');
    var key = k.w + '|' + k.ch + '|' + !!dang + '|' + res.textContent.length; if (key === lastKey && res.querySelector('.tq-box')) return; lastKey = key;
    busy = true;
    var box = document.createElement('div'); box.className = 'tq-box'; box.innerHTML = '<p class="tq-load">Считаем терминальные в Шереметьево…</p>';
    res.querySelector('.result-price-window').appendChild(box);
    fetch('/api/tools/terminal-estimate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ weight: k.w, chargeable: k.ch, category: dang ? 'dangerous' : 'general' }) })
      .then(function (r) { return r.json(); }).then(function (d) {
        busy = false;
        if (!d.ok || !d.terminals) { box.innerHTML = '<p class="tq-note">Терминальные не посчитались — откройте «Инструменты → Терминальные в Шереметьево».</p>'; return; }
        var rubEl = res.querySelector('.v3c-rub'), freight = rubEl ? num((rubEl.textContent.match(/≈\s*([\d\s ,.]+)₽/) || [])[1]) : 0;
        var rows = d.terminals.map(function (t) {
          return '<tr><td>' + t.name + '</td><td data-l="Терминальные, с НДС">' + money(t.total) + '</td>' + (freight ? '<td data-l="Итого с перевозкой"><b>' + money(freight + t.total) + '</b></td>' : '') + '</tr>';
        }).join('');
        box.innerHTML = '<div class="tq-h">Терминальные в аэропорту прибытия</div>' +
          '<table class="tq-t"><thead><tr><th>Терминал</th><th>Терминальные, с НДС</th>' + (freight ? '<th>Итого с перевозкой</th>' : '') + '</tr></thead><tbody>' + rows + '</tbody></table>' +
          '<p class="tq-note">При выдаче в бесплатный срок хранения. Терминал определяет авиакомпания.</p>';
      }).catch(function () { busy = false; box.remove(); });
  }
  new MutationObserver(function () { setTimeout(render, 150); }).observe(res, { childList: true, subtree: true });
})();

/* Габариты по местам: сколько мест — столько строк, либо галочка «все места одинаковые».
   Объём — сумма по местам; проверка «влезет ли» — по самому большому месту. Без габаритов расчёт не запускается. */
(function () {
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var same = true, rows = [], forFit = false, MAX = 40;
  function scale() { try { return UNIT_SCALE[dimensionUnit] || 1; } catch (e) { return 1; } }
  function unitTxt() { try { return { mm: 'мм', cm: 'см', m: 'м' }[dimensionUnit] || ''; } catch (e) { return ''; } }
  function n(v) { var x = Number(String(v || '').replace(',', '.')); return isFinite(x) && x > 0 ? x : 0; }
  function pieces() { return Math.max(1, Math.round(n(($('#pieces') || {}).value)) || 1); }
  function first() { return ['length', 'width', 'height'].map(function (id) { return n((document.getElementById(id) || {}).value) * scale(); }); }
  function all() {
    var p = pieces(), f = first();
    if (same || p === 1) return Array.from({ length: p }, function () { return f; });
    var out = [f]; for (var i = 1; i < p; i++) { var r = rows[i - 1] || ['', '', '']; out.push(r.map(function (v) { return n(v) * scale(); })); }
    return out;
  }
  function totalMm3() { return all().reduce(function (s, d) { return s + d[0] * d[1] * d[2]; }, 0); }
  function missing() { return all().some(function (d) { return !(d[0] && d[1] && d[2]); }); }
  // калькулятор считает объём как «одно место × количество мест»: отдаём такое место, чтобы сумма совпала
  var orig = window.dimensionsMm;
  window.dimensionsMm = function () {
    var A = all(); if (same || A.length === 1) return orig ? orig() : A[0];
    if (forFit) return [0, 1, 2].map(function (k) { return Math.max.apply(null, A.map(function (d) { return d[k]; })); });
    var big = A.reduce(function (a, d) { return d[0] * d[1] >= a[0] * a[1] ? d : a; }, A[0]), p = A.length;
    return big[0] && big[1] ? [big[0], big[1], totalMm3() / (p * big[0] * big[1])] : [0, 0, 0];
  };
  var fit = window.containerFitWarning;
  if (fit) window.containerFitWarning = function () { forFit = true; try { return fit.apply(this, arguments); } finally { forFit = false; } };

  function draw() {
    var host = $('.ca-dims'); if (!host) return;
    var box = $('#caPlaces'); if (!box) { box = document.createElement('div'); box.id = 'caPlaces'; box.className = 'ca-places'; var strip = $('.ca-dims .auto-calc-strip'); strip ? host.insertBefore(box, strip) : host.appendChild(box); }
    var p = pieces(), h = $('.ca-dims-h b');
    if (h) h.textContent = p > 1 && !same ? 'Габариты мест' : p > 1 ? 'Габариты одного места × ' + p : 'Габариты места';
    var g = $('.ca-dims .grid.three'), l1 = $('#caP1');
    if (p > 1 && !same) { if (!l1 && g) { l1 = document.createElement('span'); l1.id = 'caP1'; l1.className = 'ca-plabel'; g.parentNode.insertBefore(l1, g); } if (l1) l1.textContent = 'Место 1'; } else if (l1) l1.remove();
    if (p < 2) { box.innerHTML = ''; var s0 = $('#caSameWrap'); if (s0) s0.innerHTML = ''; return; }
    var sw = $('#caSameWrap'); if (!sw) { sw = document.createElement('div'); sw.id = 'caSameWrap'; var dimsEl = $('.ca-dims .dimensions'); dimsEl && dimsEl.parentNode.insertBefore(sw, dimsEl); }
    sw.innerHTML = '<label class="ca-same"><input type="checkbox" id="caSame"' + (same ? ' checked' : '') + '> Все места одинаковые</label>';
    var html = '';
    if (!same) {
      if (p - 1 > MAX) html += '<p class="ca-hint">Мест больше ' + (MAX + 1) + ' — отметьте «одинаковые» или приложите упаковочный лист в заявке.</p>';
      else {

        for (var i = 1; i < p; i++) {
          var r = rows[i - 1] || (rows[i - 1] = ['', '', '']);
          html += '<div class="ca-row"><span>Место ' + (i + 1) + '</span>' + ['Длина', 'Ширина', 'Высота'].map(function (t, k) { return '<label class="ca-cell"><small>' + t + '</small><input inputmode="decimal" data-r="' + (i - 1) + '" data-k="' + k + '" placeholder="0" value="' + (r[k] || '') + '"></label>'; }).join('') + '</div>';
        }
      }
    }
    box.innerHTML = html;
  }
  function refresh() { try { updateAutoVolume(); } catch (e) {} try { containerFitWarning(); } catch (e) {} if (window.iomaCalcCheck) window.iomaCalcCheck(); }
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t.id === 'pieces') { draw(); refresh(); }
    if (t.dataset && t.dataset.r != null && t.closest('#caPlaces')) { rows[+t.dataset.r][+t.dataset.k] = t.value; refresh(); }
    if (/^(length|width|height)$/.test(t.id)) t.closest('.ca-dims') && t.closest('.ca-dims').classList.remove('ca-need');
  });
  document.addEventListener('change', function (e) { if (e.target.id === 'caSame') { same = e.target.checked; draw(); refresh(); } });
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('.unit-choice')) setTimeout(function () { draw(); refresh(); }, 30); }, true);
  // Габариты можно пропустить целиком. Если ввод начат, проверяем заполнение.
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#calculate'); if (!b || !all().some(function (d) { return d.some(Boolean); }) || !missing()) return;
    e.preventDefault(); e.stopImmediatePropagation();
    var host = $('.ca-dims'); if (host) { host.classList.add('ca-need'); host.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    var msg = $('#caNeed'); if (!msg && host) { msg = document.createElement('p'); msg.id = 'caNeed'; msg.className = 'ca-warn'; host.appendChild(msg); }
    if (msg) msg.textContent = pieces() > 1 && !same ? 'Укажите габариты каждого места — или отметьте «Все места одинаковые».' : 'Укажите длину, ширину и высоту места — без них объём и ставка будут неточными.';
    var empty = ['length', 'width', 'height'].map(function (id) { return document.getElementById(id); }).find(function (x) { return x && !n(x.value); }) || $('#caPlaces input:placeholder-shown');
    if (empty) setTimeout(function () { empty.focus(); }, 300);
  }, true);
  document.addEventListener('input', function () { var m = $('#caNeed'); if (m && !missing()) m.remove(); });
  function start() { if ($('.ca-dims')) { draw(); } else setTimeout(start, 300); }
  start();
})();
