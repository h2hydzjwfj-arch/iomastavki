/* IOMASTAVKA — страница «Расчёт ставки».
   1) В пустых полях — серые подсказки, которые плавно сменяют друг друга (города Китая, Тайваня, Японии, Кореи; вес; места).
   2) Пока груз не введён и ставка не посчитана, блока «— $» и «срок уточнить» нет: справа — маршрут, он строится по мере ввода.
      После расчёта ставка плавно появляется, маршрут уходит ниже на всю ширину.
   3) Маршрут — четыре этапа перевозки без недостоверных расстояний.
   4) «Из чего складывается» убран: клиенту нужна ставка, а не её устройство.
   5) window.IOMA_CALC_PUBLIC.prefill({ from, to, weight, pieces, mode }) — заполнить расчёт с главной и из кейсов. */
(function () {
  'use strict';
  var LI = { ru: 0, en: 1, zh: 2 };
  // язык сайта; своих текстов здесь три языка — на остальных показываем русский, его переводит общий словарь (i18n-v3 + i18n-more)
  function lang() { var l=window.safeGetStorage?window.safeGetStorage('iomastavka_lang',''):''; return ['ru','en','zh','de','fr','tr'].indexOf(l)>=0?l:'ru'; }
  function T(a) { var l = lang(); if (LI.hasOwnProperty(l)) return a[LI[l]] || a[0]; return window.IOMA_T ? window.IOMA_T(a[0], l) : a[0]; }
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function val(id) { var e = document.getElementById(id); return e ? String(e.value || '').trim() : ''; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmt(n) { return Math.round(n).toLocaleString(({ ru: 'ru-RU', zh: 'zh-CN', de: 'de-DE', fr: 'fr-FR', tr: 'tr-TR' })[lang()] || 'en-US'); }
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var REQ = ['fromCity', 'toCity', 'weight'];
  function filled(id) { var v = val(id); return id === 'weight' || id === 'pieces' ? Number(String(v).replace(',', '.')) > 0 : !!v; }
  function isOpen() { var v = document.getElementById('calculatorView'); return !!(v && v.classList.contains('open')); }

  var W = {
    route: ['Маршрут', 'Route', '路线'], all: ['Всего', 'Total', '合计'], km: ['км', 'km', '公里'],
    china: ['по Китаю', 'in China', '中国境内'], transit: ['через Монголию', 'via Mongolia', '经蒙古'], ru: ['по России', 'in Russia', '俄罗斯境内'], kzru: ['Казахстан и Россия', 'Kazakhstan and Russia', '哈萨克斯坦和俄罗斯'],
    sea: ['морем', 'by sea', '海运'], rail: ['по ЖД', 'by rail', '铁路'], air: ['перелёт', 'flight', '航程'], via: ['через', 'via', '经'], direct: ['прямой рейс', 'direct flight', '直飞'],
    empty: ['Укажите, откуда и куда — построим маршрут и посчитаем километры', 'Enter origin and destination — we will draw the route and count the kilometres', '填写起运地和目的地，即可显示路线和公里数'],
    unknownFrom: ['пока нет на нашей карте — маршрут и километры уточнит менеджер', 'is not on our map yet — a manager will confirm the route and distance', '暂不在地图上，经理会确认路线和距离'],
    unknownTo: ['маршрут до этого города уточним — пока показываем до Москвы', 'we will confirm the route to this city — showing the route to Moscow for now', '至该城市的路线待确认，暂显示至莫斯科'],
    oversea: ['Из Тайваня, Японии и Кореи — морем до Владивостока, дальше по ЖД', 'From Taiwan, Japan and Korea — by sea to Vladivostok, then by rail', '台湾、日本、韩国：海运至符拉迪沃斯托克，再转铁路'],
    approx: ['Расстояния ориентировочные — по основным путям', 'Distances are approximate, along the main routes', '距离为主要线路的估算值'],
    more: ['Другие варианты маршрута и риски', 'Other route options and risks', '其他路线与风险'],
    s_from: ['Откуда', 'From', '起运地'], s_to: ['Куда', 'To', '目的地'], s_w: ['Вес', 'Weight', '重量'], s_p: ['Места', 'Packages', '件数'],
    ready: ['Всё готово — нажмите «Рассчитать»', 'All set — press “Get a rate”', '已填好，点击“计算运费”'],
    left: ['Осталось указать:', 'Still needed:', '还需填写：'],
    stale: ['Параметры изменились — нажмите «Рассчитать», чтобы обновить ставку', 'Details changed — press “Get a rate” to update', '参数已更改，请重新计算'],
    moreT: ['Габариты и условия поставки', 'Dimensions and delivery terms', '尺寸和交货条件'], moreS: ['необязательно — для точного объёма', 'optional — for an exact volume', '可选，用于准确计算体积']
  };

  /* ---------------- 1. подсказки в пустых полях ---------------- */
  // A single native placeholder remains aligned at all text sizes and on focus.
  function phLang() {
    const placeholders={fromCity:T(['Шанхай','Shanghai','上海']),toCity:T(['Москва','Moscow','莫斯科']),weight:'500',pieces:'1'};
    for (const [id,value] of Object.entries(placeholders)) {
      const field=document.getElementById(id);
      if(field)field.placeholder=value;
    }
  }

  /* ---------------- 2. маршрут ---------------- */
  var CHIP2MAP = { auto: 'road', rail: 'rail', sea: 'sea', air: 'air' };
  function mode() { var c = $('.v3c-chips .chip.on'); return c ? CHIP2MAP[c.dataset.m] || 'road' : 'road'; } // по умолчанию — Авто
  // фактор объёмного веса на экране — по выбранному виду транспорта: авиа 167, авто 400, ЖД 500, море 1000 кг/м³
  var FACTOR = { air: 167, auto: 400, rail: 500, sea: 1000 };
  function factorShow() {
    var c = $('.v3c-chips .chip.on'), f = FACTOR[c ? c.dataset.m : 'auto'] || 400, fe = document.getElementById('autoFactor'), ve = document.getElementById('autoVolume'), we = document.getElementById('autoVolumetricWeight');
    if (fe) fe.textContent = f + ' kg/m³';
    var v = ve ? parseFloat(String(ve.textContent).replace(/\s/g, '').replace(',', '.')) || 0 : 0;
    if (we) we.textContent = v ? (Math.round(v * f * 100) / 100).toLocaleString('ru-RU') + ' kg' : '0 kg';
  }
  // при открытии — фактор для «Авто» (400); дальше меняется по кнопкам транспорта
  function autoDefault() { if (!$('.v3c-chips .chip.on')) { var a = $('.v3c-chips .chip[data-m="auto"]'); if (a) { a.classList.add('on'); a.setAttribute('aria-pressed', 'true'); } } factorShow(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoDefault); else autoDefault();
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('.v3c-chips .chip')) setTimeout(factorShow, 0); });
  document.addEventListener('input', function (e) { if (e.target.closest && e.target.closest('.dimensions, #pieces')) setTimeout(factorShow, 0); });
  var vo = document.getElementById('autoVolume'); if (vo && window.MutationObserver) new MutationObserver(function () { var fe = document.getElementById('autoFactor'), c = $('.v3c-chips .chip.on'); if (fe && c && fe.textContent !== (FACTOR[c.dataset.m] || 400) + ' kg/m³') factorShow(); }).observe(vo, { childList: true, characterData: true, subtree: true });
  var card, lastKey='', grid, res, hero;
  function point(id,side){
    const el=document.getElementById(id);
    return el&&window.IOMA_CATALOG?.exact(el.value,side,el.dataset.place);
  }
  function routeKey(){return JSON.stringify([val('fromCity'),val('toCity'),document.getElementById('fromCity')?.dataset.place,document.getElementById('toCity')?.dataset.place,mode(),lang()]);}
  function draw(force){
    if(!card)return;
    const key=routeKey();
    if(!force&&key===lastKey){steps();return;}
    const from=val('fromCity'),to=val('toCity'),f=point('fromCity','from'),t=point('toCity','to'),m=mode();
    const cn=f?.cc==='cn',ru=t?.cc==='ru',port=/порт/i.test(f?.kind||'')||/шанхай|циндао|нинбо|тяньцзинь|шэньчжэнь|гуанчжоу|далянь|сямэнь|шанхай/i.test(f?.name||from);
    const border=cn&&ru&&/маньчжур|хайлар|внутренняя монголия|хэйлунцзян/i.test([f?.name,f?.region].join(' '));
    const inland=f?.cc==='ru'&&t?.cc==='ru';
    const international=!!(from&&to&&!inland);
    let crossing=T(['Уточняется по направлению','Depends on route','按线路确认']),hint=T(['Выберите города и транспорт, чтобы увидеть логику перевозки.','Select cities and transport to see the route stages.','请选择城市与运输方式。']);
    if(from&&to){
      if(inland){crossing=T(['Транзитный терминал','Transit terminal','中转站']);hint=T(['Внутрироссийский маршрут: международная таможня не требуется.','Domestic route: international customs not required.','国内运输无需国际清关。'])}
      else if(m==='sea'){crossing=cn&&ru?T(['Порт отправления → порт РФ','Origin port → Russian port','起运港 → 俄罗斯港口']):T(['Порт отправления / прибытия','Port of origin / arrival','起运港 / 到港']);hint=port?T(['Портовый пункт: стоит сравнить морскую доставку. Сокращение наземного плеча может снизить расходы.','A port origin may reduce inland costs; compare sea freight.','港口起运地可能降低内陆运输费用。']):T(['Море: сначала доставка до порта, затем морской участок и перевозка до адреса.','Sea: inland pickup, sea leg, then final delivery.','海运：先到港口，再海运及末端配送。'])}
      else if(m==='air'){crossing=T(['Аэропорт прибытия','Arrival airport','到达机场']);hint=T(['Авиа подходит для срочных и небольших партий. Стоимость зависит от фактического и объёмного веса.','Air suits urgent or small shipments; chargeable weight matters.','空运适用于紧急小批量货物，按计费重量。'])}
      else if(cn&&ru){crossing=T(['Маньчжурия — Забайкальск (вариант)','Manzhouli — Zabaikalsk (option)','满洲里—后贝加尔斯克（备选）']);hint=border?T(['Близость к сухопутной границе: сравните авто и ЖД через Маньчжурию — Забайкальск.','Near the land border: compare road and rail via Manzhouli–Zabaikalsk.','靠近陆路边境，可比较公路和铁路。']):T(['Сравните сухопутные коридоры и морской маршрут; пункт пропуска зависит от перевозчика и груза.','Compare land and sea corridors; the crossing depends on carrier and cargo.','比较陆路和海运线路，口岸取决于承运人与货物。'])}
      else hint=T(['Транзитный коридор и пункт прибытия необходимо подтвердить у перевозчика.','Confirm the transit corridor and arrival point with the carrier.','请与承运人确认中转线路。']);
    }
    const items=[
      [T(['Пункт отправления','Origin','起运地']),from||T(['Выберите город','Select city','选择城市'])],
      [T(['Погранпереход / Порт','Border / Port','口岸 / 港口']),crossing],
      [T(['Таможня','Customs','清关']),inland?T(['Не требуется','Not required','无需']):international?T(['По согласованной схеме','As agreed','按约定方案']):T(['Уточняется','To be confirmed','待确认'])],
      [T(['Пункт назначения','Destination','目的地']),to||T(['Выберите город','Select city','选择城市'])]
    ];
    card.innerHTML='<div class="cx-timeline-head"><b>'+T(['Логика и этапы маршрута','Route stages','运输线路阶段'])+'</b></div><div class="cxr-od"><b>'+esc(from||'—')+'</b><i aria-hidden="true"></i><b>'+esc(to||'—')+'</b></div><ol class="cx-timeline">'+items.map((x,i)=>'<li><div class="cx-dot" aria-hidden="true">'+(i+1)+'</div><div class="cx-stage-copy"><small>'+esc(x[0])+'</small><strong>'+esc(x[1])+'</strong></div></li>').join('')+'</ol><p class="cx-route-hint">'+esc(hint)+'</p><div class="cxr-steps" aria-live="polite"></div>';
    lastKey=key;steps();
  }

  /* шаги: что уже заполнено */
  function steps() {
    if (!card) return; var box = $('.cxr-steps', card); if (!box) return;
    var S = [['fromCity', W.s_from], ['toCity', W.s_to], ['weight', W.s_w], ['pieces', W.s_p]], miss = [];
    var h = '<div class="cxr-pills">' + S.map(function (s) { var on = filled(s[0]); if (!on && REQ.indexOf(s[0]) >= 0) miss.push(T(s[1])); return '<span class="' + (on ? 'on' : '') + '"><i aria-hidden="true"></i>' + T(s[1]) + '</span>'; }).join('') + '</div>';
    h += '<p>' + (miss.length ? T(W.left) + ' ' + miss.join(', ').toLowerCase() : T(W.ready)) + '</p>';
    if (box.innerHTML !== h) box.innerHTML = h;
    var btn = document.getElementById('calculate'); if (btn) btn.classList.toggle('cx-go', !miss.length && (!grid.classList.contains('cx-res') || hero.classList.contains('cx-stale')));
  }

  /* ---------------- 3. ставка появляется только после расчёта ---------------- */
  function hasRes() { return !!(res && !res.classList.contains('hidden') && res.innerHTML.trim()); }
  var snap = '';
  function params() { return ['fromCity', 'toCity', 'weight', 'pieces'].map(val).join('|') + '|' + mode() + '|' + (($('#v3dg') || {}).className || ''); }
  function state() {
    var on = hasRes(), was = grid.classList.contains('cx-res');
    if (on !== was) {
      grid.classList.toggle('cx-res', on); grid.classList.toggle('cx-pre', !on);
      if (on && !reduce) { hero.classList.remove('cx-in'); void hero.offsetWidth; hero.classList.add('cx-in'); }
      draw(true);
    }
    if (on && !$('.result-loading', res)) { snap = params(); hero.classList.remove('cx-stale'); }
    steps();
  }
  function staleCheck() { if(!grid)return; if (grid.classList.contains('cx-res') && snap) { hero.dataset.stale = T(W.stale); hero.classList.toggle('cx-stale', params() !== snap); } steps(); }

  /* ---------------- 4. «Габариты и условия» — свёрнуто ---------------- */
  function more() {
    var mc = $('.v3c-morecard'); if (!mc || mc.dataset.cx) return; mc.dataset.cx = '1';
    var t = $('.v3c-title', mc), b = document.createElement('button');
    b.type = 'button'; b.className = 'cx-more-b'; b.setAttribute('aria-expanded', 'false');
    function lbl() { b.innerHTML = '<span><b>' + T(W.moreT) + '</b><small>' + T(W.moreS) + '</small></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>'; }
    lbl(); b._lbl = lbl;
    if (t) t.insertAdjacentElement('afterend', b); else mc.insertBefore(b, mc.firstChild);
    b.addEventListener('click', function () { var o = !mc.classList.contains('cx-open'); mc.classList.toggle('cx-open', o); b.setAttribute('aria-expanded', o); });
  }

  /* ---------------- 5. заполнить расчёт снаружи ---------------- */
  function set(id, v) { if (v == null || v === '') return; var e = document.getElementById(id); if (!e) return; if(e.value!==String(v))delete e.dataset.place; e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }
  function prefill(o) {
    o = o || {};
    set('fromCity', o.from); set('toCity', o.to || (val('toCity') ? null : 'Москва')); set('weight', o.weight); set('pieces', o.pieces);
    ['fromSuggestions', 'toSuggestions'].forEach(function (id) { var s = document.getElementById(id); if (s) { s.innerHTML = ''; s.classList.remove('show', 'open', 'visible'); if(s.matches(':popover-open'))s.hidePopover(); } });
    var m = { road: 'auto', auto: 'auto', truck: 'auto', rail: 'rail', sea: 'sea', multi: 'sea', air: 'air' }[o.mode];
    if (m && window.__v3setMode) window.__v3setMode(m, true);
    draw(true);
    var miss = REQ.filter(function (id) { return !filled(id); })[0]; var f = miss && document.getElementById(miss);
    if (f) setTimeout(function () { try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); } }, 120);
  }
  window.IOMA_CALC_PH = true; clearInterval(window.cityPlaceholderTimer);
  window.IOMA_CALC_PUBLIC = window.IOMA_CALC_PUBLIC || {};
  window.IOMA_CALC_PUBLIC.prefill = prefill;
  window.IOMA_CALC_PUBLIC.refresh = function(){draw();staleCheck();};

  /* ---------------- запуск ---------------- */
  function init() {
    grid = $('.v3-calc-grid'); res = document.getElementById('result'); hero = $('.v3c-hero');
    if (!grid || !res || !hero || grid.dataset.cx) return; grid.dataset.cx = '1';
    grid.classList.add('cx-pre');
    card = document.createElement('div'); card.className = 'k cx-route'; card.id = 'cxRoute'; card.dataset.noI18n='';card.dataset.noTr='';
    grid.appendChild(card);
    more();
    phLang();
    if(!val("fromCity"))set("fromCity","Шанхай");if(!val("toCity"))set("toCity","Москва");
    // пустые обязательные поля — подсвечиваем вместо пустого «нужно ещё чуть-чуть»
    document.addEventListener('click', function (e) {
      if (!(e.target.closest && e.target.closest('#calculate'))) return;
      var miss = REQ.filter(function (id) { return !filled(id); }); if (!miss.length) return;
      e.preventDefault(); e.stopImmediatePropagation(); e.stopPropagation();
      miss.forEach(function (id) { var f = document.getElementById(id).closest('.field'); if (!f) return; f.classList.remove('cx-need'); void f.offsetWidth; f.classList.add('cx-need'); setTimeout(function () { f.classList.remove('cx-need'); }, 1500); });
      var first = document.getElementById(miss[0]); first && first.focus();
    }, true);
    new MutationObserver(state).observe(res, { attributes: true, attributeFilter: ['class'], childList: true });
    var chips = $('.v3c-chips'); if (chips) new MutationObserver(function () { draw(); staleCheck(); }).observe(chips, { subtree: true, attributes: true, attributeFilter: ['class'] });
    ['fromCity','toCity','weight','pieces'].forEach(function(id){var el=document.getElementById(id);if(!el)return;['input','change'].forEach(function(event){el.addEventListener(event,window.IOMA_CALC_PUBLIC.refresh);});});
    var dg = $('#v3dg'); dg && dg.addEventListener('click', function () { setTimeout(staleCheck, 0); });
    // Programmatic field updates do not necessarily dispatch an input event.
    // Check the cheap form signature before each repaint, only while the calculator is open.
    let frame=0, lastParams='';
    function tick(){frame=0;if(!isOpen())return;const next=params();if(routeKey()!==lastKey||next!==lastParams){lastParams=next;window.IOMA_CALC_PUBLIC.refresh();}frame=requestAnimationFrame(tick);}
    function opened(){if(isOpen()){draw();state();if(!frame)frame=requestAnimationFrame(tick);}else if(frame){cancelAnimationFrame(frame);frame=0;}}
    window.addEventListener('places-changed',function(){draw(true);});
    var drawnLang = lang(); new MutationObserver(function () { if (lang() === drawnLang) return; drawnLang = lang(); lastKey = ''; draw(true); phLang(); var b = $('.cx-more-b'); b && b._lbl && b._lbl(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    var view = document.getElementById('calculatorView'); if (view) new MutationObserver(opened).observe(view, { attributes: true, attributeFilter: ['class'] });
    state(); draw(true);opened();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
