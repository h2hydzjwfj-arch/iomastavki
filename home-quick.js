/* IOMASTAVKA — главная: справа живой маршрут (машинка едет из Китая в Россию), ниже — расчёт строкой, как поиск билетов,
   и сразу карточки «Авто / ЖД / Авиа…» с ориентиром цены и срока. «Получить КП» открывает полный расчёт с этими данными. */
(function () {
  'use strict';
  var MODE = { auto: 'Авто', rail: 'ЖД', sea: 'Море', air: 'Авиа', multimodal: 'Море + ЖД' };
  var KIND = { ltl_auto: 'Авто, сборный', ftl_auto: 'Авто, машина целиком', lcl_rail: 'ЖД, сборный', fcl_rail: 'ЖД, контейнер', lcl_sea: 'Море, сборный', fcl_sea: 'Море, контейнер', air: 'Авиа' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmt(n) { return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  function route() {
    return '<figure class="hr2" aria-label="Путь груза из Китая в Россию">'
      + '<svg viewBox="0 0 940 420" role="img" aria-label="Иу — Забайкальск — Москва" preserveAspectRatio="xMidYMid meet">'
      + '<g class="hr2-dots" aria-hidden="true">' + [[160,80],[200,120],[260,90],[320,60],[380,110],[440,70],[560,60],[620,160],[680,200],[740,160],[860,140],[200,360],[300,340],[420,300],[560,260],[700,300],[820,260],[520,350],[640,380],[260,200]].map(function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="2"/>'; }).join('') + '</g>'
      + '<path class="hr2-path" id="hr2p" d="M 120 300 C 260 260, 330 170, 470 150 S 700 120, 820 90" fill="none"/>'
      + '<circle class="hr2-ping" cx="120" cy="300" r="11"/><circle class="hr2-a" cx="120" cy="300" r="6"/>'
      + '<circle class="hr2-b" cx="470" cy="150" r="5"/>'
      + '<circle class="hr2-ping hr2-ping2" cx="820" cy="90" r="11"/><circle class="hr2-c" cx="820" cy="90" r="6"/>'
      + '<g class="hr2-t"><text x="96" y="336" data-hr="from">Иу</text><text x="96" y="356" class="hr2-s">склад в Китае</text>'
      + '<text x="440" y="186">Забайкальск</text><text x="440" y="206" class="hr2-s">граница и таможня</text>'
      + '<text x="790" y="66" data-hr="to">Москва</text><text x="790" y="124" class="hr2-s">ваш склад</text></g>'
      + '<g class="hr2-car"><rect x="-15" y="-10" width="30" height="20" rx="5"/><rect class="hr2-load" x="-9" y="-4" width="18" height="8" rx="2"/>'
      + '<animateMotion dur="7s" repeatCount="indefinite" keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines=".45 .05 .35 1"><mpath href="#hr2p"/></animateMotion></g>'
      + '</svg><figcaption class="hr2-chips" data-hr="chips"><span>Авто</span><span>ЖД</span><span>Море + ЖД</span><span>Авиа</span></figcaption></figure>';
  }
  function bar() {
    return '<form class="hs" autocomplete="off" aria-label="Расчёт доставки">'
      + '<label class="hs-f"><span>Откуда</span><input name="f" list="hqFrom" placeholder="Иу, Китай" data-ph="Иу, Китай|Нинбо, Китай|Шанхай, Китай|Шэньчжэнь, Китай|Гуанчжоу, Китай|Циндао, Китай|Сеул, Корея"></label>'
      + '<label class="hs-f"><span>Куда</span><input name="t" list="hqTo" placeholder="Москва" data-ph="Москва|Санкт-Петербург|Новосибирск|Екатеринбург|Казань|Краснодар|Владивосток"></label>'
      + '<label class="hs-f"><span>Вес, кг</span><input name="w" inputmode="decimal" placeholder="например, 500" data-ph="например, 500|например, 1 200|например, 8 000|например, 350"></label>'
      + '<label class="hs-f"><span>Объём, м³</span><input name="v" inputmode="decimal" placeholder="например, 2" data-ph="например, 2|например, 5,5|например, 12|например, 0,8"></label>'
      + '<button type="submit" class="hs-go">Рассчитать</button>'
      + '<datalist id="hqFrom"></datalist><datalist id="hqTo"></datalist></form>'
      + '<p class="hs-note">Ориентир за секунды по всем видам транспорта. Точную ставку подтвердит менеджер.</p>'
      + '<div class="hs-res" aria-live="polite"></div>';
  }
  function cards(r, q) {
    var list = (r.options || []).slice().sort(function (a, b) { return (a.kind === r.recommended ? -1 : 0) - (b.kind === r.recommended ? -1 : 0); }).slice(0, 3);
    if (!list.length) return '<p class="hs-empty">Для этого маршрута нужен расчёт менеджера — оставьте заявку, ответим быстро.</p>';
    var maxD = Math.max.apply(null, list.map(function (o) { return (o.days || [0, 0])[1] || 0; })) || 1;
    return '<div class="hs-cards">' + list.map(function (o, i) {
      var best = o.kind === r.recommended, tag = best ? 'Оптимально' : (o.tags || []).indexOf('fast') >= 0 || o.mode === 'air' ? 'Быстрее' : (o.tags || []).indexOf('cheap') >= 0 ? 'Дешевле' : '';
      var d = o.days || [], w = Math.max(8, Math.round(((d[1] || 0) / maxD) * 100));
      return '<article class="hs-card' + (best ? ' best' : '') + '" style="animation-delay:' + (i * 70) + 'ms"><div class="hs-ch"><b>' + esc(KIND[o.kind] || MODE[o.mode] || o.kind) + '</b><span>' + esc(tag) + '</span></div>'
        + '<div class="hs-sum">' + fmt(o.price) + ' <small>' + esc(o.currency === 'USD' ? '$' : o.currency) + '</small></div>'
        + '<div class="hs-days"><span>Срок · ' + esc(d.join('–')) + ' дней</span><i><b style="width:' + w + '%"></b></i></div>'
        + '<button type="button" class="hs-kp" data-kind="' + esc(o.kind) + '">Получить КП</button></article>';
    }).join('') + '</div>';
  }
  function openFull(q) {
    var set = function (id, v) { var el = document.getElementById(id); if (el && v) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } };
    var open = document.querySelector('[data-open-view="calculator"]'); if (open) open.click();
    setTimeout(function () {
      set('fromCity', q.from); set('toCity', q.to); set('weight', q.weight);
      ['fromSuggestions', 'toSuggestions'].forEach(function (id) { var b = document.getElementById(id); if (b) { b.classList.remove('open'); b.innerHTML = ''; } });
      if (q.weight) { var c = document.getElementById('calculate'); if (c) c.click(); }
    }, 350);
  }
  function init() {
    var hx = document.querySelector('.hx'), inner = hx && hx.querySelector('.hx-in'); if (!inner || inner.querySelector('.hs')) return; // карта на главной убрана — справа панель «инвойс + отслеживание»
    var row = document.createElement('div'); row.className = 'hs-row'; row.innerHTML = bar(); inner.appendChild(row);
    hx.classList.add('hx2');
    var f = row.querySelector('.hs'), res = row.querySelector('.hs-res'), last = null;
    var label = function () { var a = hx.querySelector('[data-hr=from]'), b = hx.querySelector('[data-hr=to]'); if (a) a.textContent = f.f.value.trim() || 'Китай'; if (b) b.textContent = f.t.value.trim() || 'Россия'; };
    f.f.addEventListener('input', label); f.t.addEventListener('input', label);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var q = { from: f.f.value.trim(), to: f.t.value.trim(), weight: Number(String(f.w.value).replace(',', '.')) || 0, volume: Number(String(f.v.value).replace(',', '.')) || 0, source: 'home' };
      if (!q.from || !q.to) { res.innerHTML = '<p class="hs-empty">Укажите, откуда и куда везём.</p>'; return; }
      if (!q.weight && !q.volume) { f.w.focus(); res.innerHTML = '<p class="hs-empty">Укажите вес или объём — посчитаем.</p>'; return; }
      var go = f.querySelector('.hs-go'); go.disabled = true; go.textContent = 'Считаем…'; last = q;
      fetch('/api/estimate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(q) })
        .then(function (r) { return r.json(); })
        .then(function (r) {
          if (!r || !r.ok) { res.innerHTML = '<p class="hs-empty">' + esc((r && r.error) || 'Не получилось посчитать — попробуйте ещё раз.') + '</p>'; return; }
          res.innerHTML = cards(r, q);
          var ch = hx.querySelector('[data-hr=chips]'); if (ch) ch.innerHTML = (r.options || []).slice(0, 4).map(function (o) { return '<span>' + esc(MODE[o.mode] || o.mode) + ' · ' + esc((o.days || []).join('–')) + ' дн.</span>'; }).join('');
        })
        .catch(function () { res.innerHTML = '<p class="hs-empty">Связь прервалась — нажмите «Рассчитать» ещё раз.</p>'; })
        .then(function () { go.disabled = false; go.textContent = 'Рассчитать'; });
    });
    res.addEventListener('click', function (e) { var b = e.target.closest('.hs-kp'); if (b && last) openFull(last); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
/* подсказки быстрого расчёта — из полного справочника сервера (Китай и Россия, порты, переходы) */
(function () {
  var t = 0;
  function hook(id, list, scope) {
    var i = document.querySelector('input[list="' + list + '"]'), dl = document.getElementById(list); if (!i || !dl || i.dataset.live) return; i.dataset.live = '1';
    i.addEventListener('input', function () {
      var q = i.value.trim(); clearTimeout(t); if (q.length < 2) return;
      t = setTimeout(function () {
        fetch('/api/geocode?q=' + encodeURIComponent(q) + '&scope=' + scope).then(function (r) { return r.json(); }).then(function (d) {
          if (i.value.trim() !== q || !d || !d.results) return;
          dl.innerHTML = d.results.slice(0, 12).map(function (x) { var o = document.createElement('option'); o.value = x.name; o.label = [x.admin1, x.country].filter(Boolean).join(' · '); return o.outerHTML; }).join('');
        }).catch(function () {});
      }, 250);
    });
  }
  function go() { hook('hqFromI', 'hqFrom', 'asia'); hook('hqToI', 'hqTo', 'russia'); }
  go(); setTimeout(go, 1500);
})();
