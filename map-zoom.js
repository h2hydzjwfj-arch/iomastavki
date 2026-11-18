/* IOMASTAVKA — карта маршрута в расчёте ставки: можно приближать (колесо, двойной щелчок, кнопки «+ / −»),
   двигать мышью или пальцем, вернуть как было. На карте подписаны порты, погранпереходы и крупные города —
   чем ближе, тем подробнее; подписи не налезают друг на друга. Координаты — реальные (долгота/широта). */
(function () {
  'use strict';
  // [ключ города из базы маршрутов] или [название, долгота, широта]; тип: c — город, p — порт, b — погранпереход
  var PORTS = ['sh', 'nb', 'qd', 'tj', 'dl', 'gz', 'sz', 'qz', 'xm', 'pus', 'icn', 'tyo', 'osa', 'khh', 'vvo'];
  var BORDERS = ['zab', 'mzl', 'dos', 'ala', 'hor', 'erl', 'nau', 'kya', 'sfh', 'pog', 'hh', 'blg'];
  var MAJOR = { msk: 1, spb: 1, nsk: 1, ekb: 1, kzn: 1, bj: 1, sh: 1, gz: 1, vvo: 1, irk: 1, khb: 1, uba: 1, urc: 1, sel: 1, tyo: 1, krs: 1, omsk: 1, zab: 1, qd: 1, nb: 1, sz: 1, cq: 1, cd: 1 };
  var EXTRA = [
    ['Находка', 132.87, 42.81, 'p'], ['Восточный', 133.07, 42.74, 'p'], ['Новороссийск', 37.77, 44.72, 'p'], ['Ляньюньган', 119.22, 34.6, 'p'],
    ['Фучжоу', 119.3, 26.08, 'p'], ['Зарубино', 131.07, 42.64, 'p'], ['Ванино', 140.25, 49.09, 'p'], ['Санкт-Петербург (порт)', 30.2, 59.88, 'p', 1],
    ['Хуньчунь', 130.37, 42.87, 'b'], ['Махалино', 130.6, 43.0, 'b'], ['Алматы', 76.95, 43.24, 'c'], ['Ташкент', 69.24, 41.3, 'c'], ['Бишкек', 74.59, 42.87, 'c'],
    ['Нур-Султан', 71.45, 51.17, 'c', 1], ['Барнаул', 83.78, 53.35, 'c'], ['Томск', 84.95, 56.49, 'c'], ['Якутск', 129.73, 62.03, 'c'], ['Хух-Хото', 111.75, 40.84, 'c'],
    ['Шицзячжуан', 114.5, 38.04, 'c'], ['Хэфэй', 117.23, 31.82, 'c'], ['Цзинань', 117.0, 36.67, 'c'], ['Чанчунь', 125.32, 43.82, 'c'], ['Мудань­цзян', 129.63, 44.55, 'c']
  ];
  function kind(k) { return PORTS.indexOf(k) >= 0 ? 'p' : BORDERS.indexOf(k) >= 0 ? 'b' : 'c'; }
  function points() {
    var R = window.IOMA_RMAP, G = R && R.geo; if (!G || !G.xyLL) return [];
    var out = [], C = R.cities || {};
    Object.keys(C).forEach(function (k) { if (k.indexOf('__') === 0) return; var t = kind(k); out.push({ n: R.name(k), p: G.xy(k), t: t, pr: MAJOR[k] ? 1 : t === 'c' ? 3 : 2, key: k }); });
    EXTRA.forEach(function (e) { if (e[4]) return; out.push({ n: e[0], p: G.xyLL(e[1], e[2]), t: e[3], pr: e[3] === 'c' ? 3 : 2 }); });
    return out;
  }
  var NS = 'http://www.w3.org/2000/svg';
  function el(n, a) { var e = document.createElementNS(NS, n); for (var k in a) e.setAttribute(k, a[k]); return e; }

  function attach(box) {
    var svg = box.querySelector('svg.rmini'); if (!svg || svg.__mz) return; svg.__mz = 1;
    var vb = svg.viewBox.baseVal, b0 = { x: vb.x, y: vb.y, w: vb.width, h: vb.height }, u0 = parseFloat(svg.style.getPropertyValue('--u')) || (b0.w / (box.clientWidth || 600));
    var st = { z: 1, cx: b0.x + b0.w / 2, cy: b0.y + b0.h / 2 };
    // в маршруте уже подписаны начало, конец и переход — их не дублируем
    var own = Array.prototype.map.call(svg.querySelectorAll('.rmini-t'), function (t) { return t.textContent.trim(); }).join(' · ');
    var g = el('g', { 'class': 'mz-lbl' }); svg.insertBefore(g, svg.querySelector('.rmini-r'));
    var PTS = points().filter(function (q) { return own.indexOf(q.n) < 0; });
    PTS.forEach(function (q) {
      q.g = el('g', { 'class': 'mz-pt mz-' + q.t });
      q.dot = q.t === 'c' ? el('circle', {}) : el('rect', {});
      q.tx = el('text', {}); q.tx.textContent = q.n;
      q.g.appendChild(q.dot); q.g.appendChild(q.tx); g.appendChild(q.g);
    });
    var ui = document.createElement('div'); ui.className = 'mz-ui';
    ui.innerHTML = '<button type="button" data-z="in" aria-label="Приблизить" title="Приблизить">+</button><button type="button" data-z="out" aria-label="Отдалить" title="Отдалить">−</button><button type="button" data-z="reset" aria-label="Показать весь маршрут" title="Показать весь маршрут">⟲</button>';
    box.appendChild(ui);
    var leg = document.createElement('div'); leg.className = 'mz-leg';
    leg.innerHTML = '<span><i class="mz-k-p"></i>порт</span><span><i class="mz-k-b"></i>погранпереход</span><span><i class="mz-k-c"></i>город</span>';
    box.appendChild(leg);

    function clamp() {
      st.z = Math.max(1, Math.min(10, st.z));
      var w = b0.w / st.z, h = b0.h / st.z, mx = b0.w * 1.6, my = b0.h * 1.6; // можно уйти за край маршрута, но не потерять его
      st.cx = Math.max(b0.x + b0.w / 2 - mx, Math.min(b0.x + b0.w / 2 + mx, st.cx));
      st.cy = Math.max(b0.y + b0.h / 2 - my, Math.min(b0.y + b0.h / 2 + my, st.cy));
      return { x: st.cx - w / 2, y: st.cy - h / 2, w: w, h: h };
    }
    function draw() {
      var v = clamp(), cw = svg.clientWidth || box.clientWidth || 600, ch = svg.clientHeight || 300, k = Math.max(v.w / cw, v.h / ch); // единиц карты на пиксель экрана (как в preserveAspectRatio meet)
      var ox = (cw * k - v.w) / 2, oy = (ch * k - v.h) / 2;
      svg.setAttribute('viewBox', [v.x, v.y, v.w, v.h].map(function (n) { return n.toFixed(2); }).join(' '));
      svg.style.setProperty('--u', (u0 / st.z).toFixed(4));
      box.classList.toggle('mz-zoomed', st.z > 1.01);
      // подписи: сначала важные, потом остальные; не налезают; мелкие города — только при приближении
      var taken = [], fs = 11 * k;
      PTS.slice().sort(function (a, b) { return a.pr - b.pr; }).forEach(function (q) {
        var sx = (q.p[0] - v.x + ox) / k, sy = (q.p[1] - v.y + oy) / k, inside = sx > -20 && sx < cw + 20 && sy > -20 && sy < ch + 20;
        var need = q.pr === 1 ? 1 : q.pr === 2 ? 1.6 : 2.6, show = inside && st.z >= need;
        var wpx = q.n.length * 6.4 + 10, box1 = [sx - 4, sy - 7, sx + wpx, sy + 7];
        if (show) for (var i = 0; i < taken.length; i++) { var t = taken[i]; if (box1[0] < t[2] && box1[2] > t[0] && box1[1] < t[3] && box1[3] > t[1]) { show = false; break; } }
        q.g.style.display = show ? '' : 'none'; if (!show) return; taken.push(box1);
        var r = (q.t === 'c' ? 2.4 : 3.2) * k;
        if (q.t === 'c') { q.dot.setAttribute('cx', q.p[0]); q.dot.setAttribute('cy', q.p[1]); q.dot.setAttribute('r', r); }
        else { q.dot.setAttribute('x', q.p[0] - r); q.dot.setAttribute('y', q.p[1] - r); q.dot.setAttribute('width', 2 * r); q.dot.setAttribute('height', 2 * r); q.dot.setAttribute('transform', q.t === 'b' ? 'rotate(45 ' + q.p[0] + ' ' + q.p[1] + ')' : ''); }
        q.tx.setAttribute('x', q.p[0] + 6 * k); q.tx.setAttribute('y', q.p[1] + 3.8 * k); q.tx.setAttribute('font-size', fs);
      });
    }
    function zoomAt(f, px, py) {
      var v = clamp(), cw = svg.clientWidth || 600, ch = svg.clientHeight || 300, k = Math.max(v.w / cw, v.h / ch), ox = (cw * k - v.w) / 2, oy = (ch * k - v.h) / 2;
      var wx = px == null ? st.cx : v.x - ox + px * k, wy = py == null ? st.cy : v.y - oy + py * k;
      var nz = Math.max(1, Math.min(10, st.z * f)), s = st.z / nz;
      st.cx = wx + (st.cx - wx) * s; st.cy = wy + (st.cy - wy) * s; st.z = nz; draw();
    }
    svg.addEventListener('wheel', function (e) { e.preventDefault(); var r = svg.getBoundingClientRect(); zoomAt(e.deltaY < 0 ? 1.25 : 0.8, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    svg.addEventListener('dblclick', function (e) { e.preventDefault(); var r = svg.getBoundingClientRect(); zoomAt(e.shiftKey ? 0.5 : 2, e.clientX - r.left, e.clientY - r.top); });
    var drag = null, pts = {};
    svg.addEventListener('pointerdown', function (e) { pts[e.pointerId] = [e.clientX, e.clientY]; svg.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, cx: st.cx, cy: st.cy, d: null, z: st.z }; box.classList.add('mz-drag'); });
    svg.addEventListener('pointermove', function (e) {
      if (!drag || !pts[e.pointerId]) return; pts[e.pointerId] = [e.clientX, e.clientY];
      var ids = Object.keys(pts), v = clamp(), k = Math.max(v.w / (svg.clientWidth || 600), v.h / (svg.clientHeight || 300));
      if (ids.length === 2) { // щипок двумя пальцами
        var a = pts[ids[0]], b = pts[ids[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (!drag.d) { drag.d = d; drag.z = st.z; return; }
        st.z = Math.max(1, Math.min(10, drag.z * d / drag.d)); draw(); return;
      }
      st.cx = drag.cx - (e.clientX - drag.x) * k; st.cy = drag.cy - (e.clientY - drag.y) * k; draw();
    });
    function up(e) { delete pts[e.pointerId]; if (!Object.keys(pts).length) { drag = null; box.classList.remove('mz-drag'); } }
    svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
    ui.addEventListener('click', function (e) {
      var bt = e.target.closest('button'); if (!bt) return; e.preventDefault(); e.stopPropagation();
      var z = bt.getAttribute('data-z'); if (z === 'in') zoomAt(1.6); else if (z === 'out') zoomAt(1 / 1.6); else { st = { z: 1, cx: b0.x + b0.w / 2, cy: b0.y + b0.h / 2 }; draw(); }
    });
    draw();
    window.addEventListener('resize', function () { if (svg.isConnected) draw(); });
  }
  function scan() { Array.prototype.forEach.call(document.querySelectorAll('#calculatorView .cxr-map'), attach); }
  function start() {
    var host = document.getElementById('calculatorView'); if (!host) return;
    var t = 0; new MutationObserver(function () { clearTimeout(t); t = setTimeout(scan, 120); }).observe(host, { childList: true, subtree: true });
    scan();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
