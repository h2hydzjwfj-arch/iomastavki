/* IOMASTAVKA — робот-помощник администратора: плавающая кнопка, которую можно перетащить куда удобно (место запоминается).
   Принимает текст и файлы, показывает, что понял (агент, КП со ставками, груз, текст сайта, цвет), — поля можно поправить —
   и раскладывает по местам только после «Применить». Закрывается только крестиком. */
(function () {
  'use strict';
  var KEY = 'iomaRobotPos', SIZE = 58;
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function isAdmin() { return document.body.classList.contains('role-admin'); }
  function api(url, opt) {
    opt = opt || {}; var o = { method: opt.method || 'GET', credentials: 'same-origin', headers: {} };
    if (opt.form) o.body = opt.form; else if (opt.body) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(opt.body); }
    return fetch(url, o).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (r.status === 401 || r.status === 403) throw new Error('Вы вышли из аккаунта — войдите снова'); if (!r.ok || d.ok === false) throw new Error(d.error || 'Ошибка ' + r.status); return d; }); });
  }
  var ROBOT = '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="4" y="7.5" width="24" height="17" rx="8"/><path d="M11 24.5 8 28v-4.8M16 7V4"/><circle cx="16" cy="3" r="1.25" fill="currentColor"/><path class="rm-eyes" d="M12 14v3m8-3v3"/></svg>';
  var CLIP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.5l-8.2 8.2a5 5 0 01-7.1-7.1l8.6-8.6a3.4 3.4 0 014.8 4.8l-8.5 8.5a1.7 1.7 0 01-2.4-2.4l7.7-7.7"/></svg>';
  var SEND = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5.5 11.5L12 5l6.5 6.5"/></svg>';
  var MODES = [['', '—'], ['auto', 'Авто'], ['rail', 'ЖД'], ['sea', 'Море + ЖД'], ['air', 'Авиа']];
  var BASIS = [['weight', 'за кг'], ['volume', 'за м³'], ['container', 'за контейнер'], ['shipment', 'за партию / машину']];
  var EX = ['Добавь агента ООО «Восток Карго», Иван Петров, ivan@vostok.ru, +7 914 555-12-34, авто и ЖД', 'Груз: сумки и рюкзаки, 780 кг, 6 мест, из Синьчжоу в Москву, авиа', 'Замени «Купим и привезём» на «Купим, проверим и привезём»', 'Проанализируй сайт, какие есть ошибки?'];
  var hist = [];
  // ответ ИИ: абзацы, списки, **жирный** — без лишней разметки
  function fmt(t) { return String(t || '').split(/\n{2,}/).map(function (b) { var L = b.split('\n'); var li = L.every(function (x) { return /^\s*([-•*]|\d+[.)])\s+/.test(x); }); var h = function (x) { return esc(x).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>'); }; return li ? '<ul class="rb-ul">' + L.map(function (x) { return '<li>' + h(x.replace(/^\s*([-•*]|\d+[.)])\s+/, '')) + '</li>'; }).join('') + '</ul>' : '<p>' + L.map(h).join('<br>') + '</p>'; }).join(''); }
  var btn, panel, log, ta, fileIn, file = null, aiOn = null, suppress = false, drag = null;

  function pos() { try { var p=JSON.parse((window.safeGetStorage?window.safeGetStorage(KEY,'null'):'null')||'null'); if(p&&isFinite(p.x)&&isFinite(p.y))return p; } catch(e) {} return null; }
  function clamp(x, y) { var z = (btn && btn.offsetWidth) || SIZE; return { x: Math.max(8, Math.min(window.innerWidth - z - 8, x)), y: Math.max(8, Math.min(window.innerHeight - z - 8, y)) }; }
  function setPos(x, y) { var p = clamp(x, y); btn.style.left = p.x + 'px'; btn.style.top = p.y + 'px'; btn.style.right = 'auto'; btn.style.bottom = 'auto'; return p; }
  function placeDefault() { var p = pos(); if (p) setPos(p.rx != null ? window.innerWidth * p.rx : p.x, p.ry != null ? window.innerHeight * p.ry : p.y); else { var mob = window.innerWidth < 640, sz = btn.offsetWidth || SIZE, m = mob ? 14 : 24; setPos(window.innerWidth - sz - m, window.innerHeight - sz - m); } }
  function save() { var r=btn.getBoundingClientRect(); if(window.safeSetStorage)window.safeSetStorage(KEY,JSON.stringify({x:r.left,y:r.top,rx:r.left/window.innerWidth,ry:r.top/window.innerHeight})); }

  function build() {
    btn = document.createElement('button'); btn.type = 'button'; btn.className = 'rb-btn'; btn.setAttribute('aria-label','Роман — открыть чат с помощником');btn.setAttribute('aria-haspopup','dialog');btn.setAttribute('aria-expanded','false');
    btn.title='Роман · помощник по сайту и доставке';
    const face=$('.rm-face', $('#rtChat')); if(face)face.innerHTML=ROBOT;
    btn.innerHTML = ROBOT;
    document.body.appendChild(btn); placeDefault();
    btn.addEventListener('pointerdown', function (e) { if (e.button !== 0) return; var r = btn.getBoundingClientRect(); drag = { x: e.clientX, y: e.clientY, bx: r.left, by: r.top, moved: false }; try { btn.setPointerCapture(e.pointerId); } catch (er) {} });
    btn.addEventListener('pointermove', function (e) { if (!drag) return; var dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!drag.moved && Math.hypot(dx, dy) > 6) { drag.moved = true; btn.classList.add('drag'); } if (drag.moved) { setPos(drag.bx + dx, drag.by + dy); if (panel && !panel.hidden) placePanel(); } });
    btn.addEventListener('pointerup', function () { if (!drag) return; if (drag.moved) { suppress = true; save(); btn.classList.remove('drag'); } drag = null; });
    btn.addEventListener('pointercancel', function () { if (drag && drag.moved) save(); btn.classList.remove('drag'); drag = null; });
    btn.addEventListener('click', function () { if (suppress) { suppress = false; return; } toggle(); });
    window.addEventListener('resize', function () { placeDefault(); if (panel && !panel.hidden) placePanel(); });
  }

  var UP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5.5 11.5L12 5l6.5 6.5"/></svg>';
  function buildPanel() {
    panel = document.createElement('div'); panel.className = 'rb-panel'; panel.hidden = true; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label','Роман — помощник по логистике');panel.id='romanPanel';panel.dataset.seSkip='1';
    panel.innerHTML = '<div class="rb-h"><span class="rb-ava">' + ROBOT + '</span><div class="rb-ht"><b>Роман</b><small>Помощник по логистике</small></div>' + (isAdmin() ? '<button type="button" class="rb-memory-open" data-memory-open title="Память, правила и шаблоны">Память</button><button type="button" class="rb-exp" title="Экспорт чата — скачать и скопировать переписку" aria-label="Экспорт чата"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg></button>' : '') + '<button type="button" class="rb-x" aria-label="Закрыть">×</button></div>'
      + '<div class="rb-log" aria-live="polite"></div>'
      // внизу одна строка: скрепка · поле · круглая кнопка ↑
      + '<form class="rb-in"><div class="rb-file" hidden></div><div class="rb-row"><label class="rb-att" title="Приложить инвойс, упаковочный лист, фото или скриншот" aria-label="Приложить файл">' + CLIP + '<input type="file" hidden accept=".xlsx,.xls,.xlsm,.docx,.txt,.csv,.eml,.md,.pdf,.png,.jpg,.jpeg,.webp,.json"></label>'
      + '<textarea rows="1" aria-label="Сообщение Роману" placeholder="Напишите Роману…"></textarea><button type="submit" class="rb-send" aria-label="Отправить">' + UP + '</button></div></form>'
      + '<div class="rb-drop" aria-hidden="true">Отпустите файл — разберу</div><span class="rb-grip tl" title="Потяните, чтобы изменить размер"></span><span class="rb-grip br" title="Потяните, чтобы изменить размер"></span>';
    if(window.IOMA_MODAL){var wrapper=document.createElement('section');wrapper.id='romanView';wrapper.className='view-layer';wrapper.hidden=true;wrapper.inert=true;wrapper.append(panel);document.body.append(wrapper);}else document.body.appendChild(panel);
    log = $('.rb-log', panel);log.dataset.noTr='';log.dataset.noI18n=''; ta = $('textarea', panel); fileIn = $('input[type=file]', panel);
    $('.rb-x', panel).addEventListener('click', dismiss);
    var ex = $('.rb-exp', panel); if (ex) ex.addEventListener('click', exportChat);
    var mem = $('.rb-memory-open', panel); if (mem) mem.addEventListener('click', function () { memoryPanel(); });
    $$('.rb-grip', panel).forEach(function (g) { g.addEventListener('pointerdown', function (e) { startResize(e, g.classList.contains('tl')); }); });
    $('.rb-in', panel).addEventListener('submit', function (e) { e.preventDefault(); send(); });
    ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
    ta.addEventListener('input', grow);
    fileIn.addEventListener('change', function () { if (fileIn.files[0]) setFile(fileIn.files[0]); fileIn.value = ''; });
    ['dragenter', 'dragover'].forEach(function (ev) { panel.addEventListener(ev, function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0) { e.preventDefault(); panel.classList.add('dropping'); } }); });
    ['dragleave', 'drop'].forEach(function (ev) { panel.addEventListener(ev, function (e) { if (ev === 'dragleave' && panel.contains(e.relatedTarget)) return; panel.classList.remove('dropping'); }); });
    panel.addEventListener('drop', function (e) { e.preventDefault(); var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) setFile(f); });
    log.addEventListener('click', onLog);
    hello();
  }
  function grow() { ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight) + 'px'; }
  function setFile(f) { file = f; var box = $('.rb-file', panel); box.hidden = false; box.innerHTML = CLIP + '<span>' + esc(f.name) + '</span><button type="button" aria-label="Убрать файл">×</button>'; $('button', box).onclick = function () { file = null; box.hidden = true; box.innerHTML = ''; }; ta.focus(); }
  // размер окна робота: тянется за угол, запоминается в браузере
  var SZ = 'ioma-robot-size';
  function size() { try { var z=JSON.parse((window.safeGetStorage?window.safeGetStorage(SZ,'null'):'null')||'null'); if(z&&z.w>0&&z.h>0)return z; } catch(e) {} return null; }
  function startResize(e, tl) {
    if (e.button !== 0 || window.innerWidth < 560) return; e.preventDefault();
    var r0 = panel.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY; panel.classList.add('sizing');
    panel.style.cssText = 'left:' + r0.left + 'px;top:' + r0.top + 'px;right:auto;bottom:auto;width:' + r0.width + 'px;height:' + r0.height + 'px;max-height:none';
    function mv(ev) {
      var dx = ev.clientX - x0, dy = ev.clientY - y0, vw = window.innerWidth, vh = window.innerHeight;
      var w = Math.max(320, Math.min(vw - 16, tl ? r0.width - dx : r0.width + dx)), h = Math.max(360, Math.min(vh - 16, tl ? r0.height - dy : r0.height + dy));
      var L = tl ? Math.max(8, r0.right - w) : r0.left, T = tl ? Math.max(8, r0.bottom - h) : r0.top;
      w = tl ? r0.right - L : Math.min(w, vw - 8 - L); h = tl ? r0.bottom - T : Math.min(h, vh - 8 - T);
      panel.style.left = L + 'px'; panel.style.top = T + 'px'; panel.style.width = w + 'px'; panel.style.height = h + 'px';
    }
    function up() { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); panel.classList.remove('sizing'); var r=panel.getBoundingClientRect(); if(window.safeSetStorage)window.safeSetStorage(SZ,JSON.stringify({w:Math.round(r.width),h:Math.round(r.height)})); }
    document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
  }
  // экспорт переписки (только администратору): файл .txt и копия в буфер — удобно переслать Claude
  // где пользователь сейчас: адрес, раздел, открытая вкладка
  function where() {
    var v = document.querySelector('.view-layer.open'), h = v && v.querySelector('h1,h2'), tab = v && v.querySelector('[role=tab].on,[role=tab][aria-selected=true],.chip.on'), sub = v && v.querySelector('[data-arv].on,.cx-subnav button.on');
    var pg = v && v.querySelector('.io-pager span');
    return ['Адрес: ' + location.pathname, h ? 'Раздел: ' + h.textContent.trim() : '', tab ? 'Вкладка: ' + tab.textContent.trim() : '', sub ? 'Подраздел: ' + sub.textContent.trim() : '', pg ? 'Список разбит на страницы: ' + pg.textContent.trim() : ''].filter(Boolean).join('; ').slice(0, 400);
  }
  function exportChat() {
    var L = ['Роман · переписка на сайте IOMASTAVKA', 'Страница: ' + location.pathname, 'Время: ' + new Date().toLocaleString('ru-RU'), ''];
    $$('.rb-m', log).forEach(function (m) { if (m.querySelector('.rb-typing') || m.classList.contains('took')) return; var t = (m.innerText || '').trim(); if (!t) return; L.push((m.classList.contains('me') ? 'Я' : 'Робот') + ':'); L.push(t); L.push(''); });
    if (L.length <= 4) { say('<p>Переписка пока пустая — экспортировать нечего.</p>'); return; }
    var txt = L.join('\n'), a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain;charset=utf-8' }));
    a.download = 'robot-chat-' + new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-') + '.txt'; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    try { navigator.clipboard.writeText(txt).then(function () { flash('Переписка скачана и скопирована'); }, function () { flash('Переписка скачана'); }); } catch (er) { flash('Переписка скачана'); }
  }
  function flash(t) { var b = $('.rb-exp', panel); if (!b) return; b.setAttribute('data-done', t); b.classList.add('done'); setTimeout(function () { b.classList.remove('done'); }, 1800); }
  function placePanel() {
    var z = size(), r = (btn.offsetWidth ? btn : document.getElementById("rtChat") || btn).getBoundingClientRect(), W = Math.min(z ? z.w : 410, window.innerWidth - 16), vw = window.innerWidth, vh = window.innerHeight;
    if (vw <= 560 || vh < 440) {
      const vv=window.visualViewport;
      const h=Math.min((vv?.height||vh)-16,600);
      const top=(vv?.offsetTop||0)+(vv?.height||vh)-h-8;
      panel.style.cssText='--win-h:'+h+'px;--win-y:'+top+'px;left:8px;right:8px;width:auto;bottom:auto;top:'+top+'px;height:'+h+'px;max-height:'+h+'px';
      return;
    }
    var up = r.top - 18, down = vh - r.bottom - 18, onRight = r.left + r.width / 2 > vw / 2, side = onRight ? r.left - 12 : vw - r.right - 12;
    // мало места сверху и снизу, но есть сбоку — окно рядом с кнопкой, во всю высоту
    if (Math.max(up, down) < 560 && side >= W + 8) {
      var H = Math.min(z ? z.h : 680, vh - 16), top = Math.max(8, Math.min(vh - H - 8, r.top + r.height / 2 - H / 2));
      panel.style.cssText = 'width:' + W + 'px;left:' + (onRight ? r.left - 12 - W : r.right + 12) + 'px;right:auto;top:' + top + 'px;bottom:auto;max-height:' + H + 'px' + (z ? ';height:' + H + 'px' : '');
      return;
    }
    var left = Math.max(8, Math.min(vw - W - 8, onRight ? r.right - W : r.left)), below = down > up;
    var maxH = Math.max(320, Math.min(z ? z.h : 680, z ? vh - 16 : (below ? down : up)));
    panel.style.cssText = 'width:' + W + 'px;left:' + left + 'px;right:auto;max-height:' + maxH + 'px;' + (z ? 'height:' + maxH + 'px;' : '') + (below ? 'top:' + Math.min(vh - maxH - 8, r.bottom + 10) + 'px;bottom:auto' : 'bottom:' + Math.max(8, vh - r.top + 10) + 'px;top:auto');
  }
  function dismiss(){
    if(!panel||panel.hidden)return;
    toggle();
    (btn.offsetWidth?btn:$('#rtChat')||btn).focus({preventScroll:true});
  }
  function toggle() {
    if (!panel) buildPanel();
    if(window.IOMA_MODAL){
      var opening=panel.hidden, wrapper=document.getElementById('romanView');
      if(opening){
        var previousView=window.IOMA_MODAL.activeModal;
        panel.hidden=false;
        wrapper.__modalClose=function(){wrapper.__modalClose=null;panel.hidden=true;btn.classList.remove('on');window.IOMA_MODAL.close();if(previousView)window.IOMA_MODAL.open(previousView);};
        window.IOMA_MODAL.open('romanView');status();setTimeout(function(){ta.focus()},60);
      }else if(wrapper.__modalClose){wrapper.__modalClose();}else{panel.hidden=true;window.IOMA_MODAL.close();}
      btn.classList.toggle('on',opening);btn.setAttribute('aria-expanded',String(opening));return;
    }
    var open = panel.hidden; panel.hidden = !open; btn.classList.toggle('on', open);
    [btn,$('#rtChat')].filter(Boolean).forEach(b=>{b.setAttribute('aria-expanded',String(open));b.setAttribute('aria-controls',panel.id)});
    var dim = document.querySelector('.rb-dim'); if (!dim) { dim = document.createElement('div'); dim.className = 'rb-dim'; dim.addEventListener('click', function () { if (panel && !panel.hidden) toggle(); }); document.body.appendChild(dim); }
    dim.classList.toggle('on',open);document.documentElement.classList.toggle('rm-open',open);
    if(open){
      placePanel();status();
      requestAnimationFrame(()=>{
        if(panel.hidden)return;
        log.scrollTop=log.scrollHeight;
        if(matchMedia('(pointer:fine)').matches)ta.focus({preventScroll:true});
        else $('.rb-x',panel).focus({preventScroll:true});
      });
    }
  }
  function status() {
    if (!isAdmin()) { aiOn = true; return; } api('/api/robot').then(function (d) { aiOn = !!d.ai; }).catch(function () {});
  }
  function say(html, who) { var d = document.createElement('div'); d.className = 'rb-m ' + (who || 'bot'); d.innerHTML = html; log.appendChild(d); log.scrollTop = log.scrollHeight; return d; }
  // живой статус: робот показывает, что делает, чтобы было видно — он не завис
  function progress(f, admin) {
    var big = f && f.size > 1500000, steps = f ? [[0, 'Открываю файл'], [2500, big ? 'Файл тяжёлый — читаю внимательно, нужно немного времени' : 'Читаю документ'], [8000, 'Сверяю позиции, вес и объём'], [16000, 'Подбираю маршрут и считаю'], [28000, 'Ещё чуть-чуть — почти готово'], [48000, 'Документ большой, заканчиваю — не закрывайте окно']]
      : [[0, admin ? 'Разбираю' : 'Думаю'], [3500, 'Собираю ответ'], [10000, 'Ещё чуть-чуть']];
    var el = say('<span class="rb-typing"><i></i><i></i><i></i></span><span class="rb-pg"></span><span class="rb-sec">0 с</span>'), t = el.querySelector('.rb-pg'), sec = el.querySelector('.rb-sec'), timers = [], t0 = Date.now();
    steps.forEach(function (st) { timers.push(setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.textContent = st[1] + '…'; t.classList.remove('out'); log.scrollTop = log.scrollHeight; }, st[0] ? 180 : 0); }, st[0])); });
    // секундомер, как у Claude: сколько робот уже думает
    var tick = setInterval(function () { sec.textContent = dur(Date.now() - t0); }, 1000);
    return { remove: function () { timers.forEach(clearTimeout); clearInterval(tick); el.remove(); var ms = Date.now() - t0; if (ms >= 1000) say('<span class="rb-took">Думал ' + dur(ms) + '</span>', 'took'); } };
  }
  function dur(ms) { var x = Math.round(ms / 1000), m = Math.floor(x / 60); return m ? m + ' мин ' + (x % 60) + ' с' : x + ' с'; }
  function reply(text,choices){
    const box=say(fmt(text));
    if(choices?.length){
      const actions=document.createElement('div');actions.className='rm-choices';
      choices.forEach(label=>{
        const b=document.createElement('button');b.type='button';b.textContent=label;
        b.onclick=()=>runCommand(label);
        actions.append(b);
      });
      box.append(actions);
    }
    log.scrollTop=log.scrollHeight;return box;
  }
  function hello(){
    const m=reply('Здравствуйте! Я Роман, виртуальный помощник. Открою нужный раздел, помогу с доставкой или изменю параметры расчёта.',
      ['Открой проверку кода','Покажи маршрут','Покажи команды']);
    m.classList.add('rm-hello');
  }
  function runCommand(text){
    const me=say(esc(text),'me');
    const handled=window.IOMA_ROMAN.command(text,{reply,close:()=>{if(!panel.hidden)toggle()}},logistOn);
    if(!handled)me.remove();
    return handled;
  }

  let lookupBusy=false;
  async function send(serverChoice=false) {
    var text = ta.value.trim(); if (!text && !file) { ta.focus(); return; }
    // The live glossary must win over generic hard-coded hints (including HS-code questions).
    if(lookupBusy)return;
    if(!file&&!serverChoice&&!/^(?:роман[,! ]+)?(?:открой|покажи|перейди|замени|измени|обнови|поставь|включи|выключи|добавь|удали|архивируй|подтвердить|отмена|запомни|создай|посчитай|рассчитай)(?:\s|$)/iu.test(text)&&!/\d\s*(?:кг|kg|м³|м3|тонн)/iu.test(text)){
      lookupBusy=true;
      let answer='';
      try{answer=(await api('/api/glossary/lookup',{method:'POST',body:{text}})).answer}catch{}
      finally{lookupBusy=false}
      if(file||ta.value.trim()!==text)return;
      if(answer){say(esc(text),'me');hist.push({role:'user',text},{role:'assistant',text:answer});ta.value='';grow();reply(answer);return}
    }
    if(!file&&!serverChoice&&runCommand(text)){ta.value='';grow();return}
    if(!file&&!serverChoice)text=text.replace(/^роман[,! ]+\s*/i,'');
    // бывшие кнопки — теперь команды администратора
    if (isAdmin() && !file && /^(правки сайта|покажи правки|история правок|отменить правку|мои правки)[.!?]?$/i.test(text)) { ta.value = ''; grow(); say(esc(text), 'me'); siteEdits(); return; }
    if (isAdmin() && !file && /^(для claude|список для claude|очередь для claude|пожелания)[.!?]?$/i.test(text)) { ta.value = ''; grow(); say(esc(text), 'me'); wishes(); return; }
    say(esc(text || '').replace(/\n/g, '<br>') + (file ? '<span class="rb-fchip">' + CLIP + esc(file.name) + '</span>' : ''), 'me');
    var sent = { text: text, file: file };
    var fd = new FormData(); fd.append('text', text); if (file) fd.append('file', file); fd.append('history', JSON.stringify(hist.slice(-6))); fd.append('page', where()); fd.append('lang', document.documentElement.lang || 'ru');
    hist.push({ role: 'user', text: text || (file ? 'Файл: ' + file.name : '') });
    ta.value = ''; grow(); var fb = $('.rb-file', panel); fb.hidden = true; fb.innerHTML = ''; file = null;
    var wait = progress(sent.file, isAdmin() && !sent.file);
    // клиент и гость — всегда ИИ-логист; администратор — когда прислал инвойс/упаковочный, просит расчёт или выбирает схему
    var DOCS = /invoice|packing|инвойс|упаковоч|\bpl\b|\bci\b|спецификац|proforma|проформ/i, CALC = /посчит|рассчит|расч[её]т|смет|сколько (будет )?стоит|под ключ|схем/i;
    var isJson = sent.file && /\.json$/i.test(sent.file.name); // выгрузка ставок из CRM — в базу ставок, не в расчёт
    // данные о грузе (вес/объём + маршрут, тендер, заявка) — всегда расчёт ставки; сделку в CRM создаём, только если об этом прямо попросили
    var CARGO = /(\d[\d\s.,]*\s*(кг|kg)|вес\s*\(?кг)[\s\S]*(м³|м3|cbm|объ[её]м)|(м³|м3|объ[её]м)[\s\S]*\d[\d\s.,]*\s*(кг|kg)/i, ROUTEW = /откуда|куда|пункт (отправ|назнач)|адрес (отправ|назнач)|страна (отправ|назнач)|exw|fob|fca|cif|dap|ddp|инкотермс|incoterms|тендер|из\s+[А-ЯЁA-Z]|в\s+[А-ЯЁA-Z]/i, TOCRM = /сделк|в crm|в црм|в срм|в работу|заведи|создай|добавь (груз|в)/i;
    var cargoText = !sent.file && CARGO.test(sent.text) && ROUTEW.test(sent.text) && !TOCRM.test(sent.text);
    var explicitEdit=/^(замени|измени текст|добавь агента|исправь текст|поменяй текст|запомни|создай сделку)/i.test(sent.text);
    var toLogist = !isAdmin() || cargoText || (logistOn && !isJson && !explicitEdit) || (sent.file && !isJson && (DOCS.test(sent.file.name) || !sent.text || CALC.test(sent.text))) || (!sent.file && CALC.test(sent.text) && /кг|м³|м3|инвойс|груз/i.test(sent.text));
    if (toLogist) { logist(sent, wait); return; }
    api('/api/robot/parse', { method: 'POST', form: fd }).then(function (d) {
      if (d.redirect === 'logist') { logist(sent, wait); return; }
      if (!d.items.length && !d.answer && sent.file && !isJson) { logist(sent, wait); return; } // файл не про правки сайта — значит, груз: считаем
      wait.remove();
      if (d.answer) { hist.push({ role: 'assistant', text: d.answer }); say(fmt(d.answer)); }
      if (!d.items.length) { if (!d.answer) say('<p>' + esc(d.note || 'Не понял, что сделать.') + '</p>'); return; }
      var m = say('<p>Вот что я понял — поправьте, если нужно, и нажмите «Применить»:</p>');
      d.items.forEach(function (it) { m.appendChild(card(it)); });
      log.scrollTop = log.scrollHeight;
    }).catch(function (e) { if (sent.file && !isJson) { logist(sent, wait); return; } wait.remove(); say('<p class="rb-err">' + esc(e.message) + '</p>'); });
  }
  var logistOn = false;
  function logist(sent, wait) {
    var fd = new FormData(); fd.append('text', sent.text); if (sent.file) fd.append('file', sent.file); fd.append('history', JSON.stringify(hist.slice(-6))); fd.append('page', where()); fd.append('lang', document.documentElement.lang || 'ru');
    var cid=window.safeGetSession?window.safeGetSession('iomaCalc',''):'';
    fd.append('calcId', cid);
    api('/api/logist', { method: 'POST', form: fd }).then(function (d) {
      wait.remove();
      if (d.calcId && window.safeSetSession) window.safeSetSession('iomaCalc',d.calcId);
      if (d.reset && window.safeRemoveSession) window.safeRemoveSession('iomaCalc');
      logistOn = !d.reset && (!!(d.buttons && d.buttons.some(function (b) { return !b.href; })) || /уточните:/.test(d.answer || ''));
      if (d.answer) { hist.push({ role: 'assistant', text: d.answer }); var m = say(fmt(d.answer)); if (d.buttons && d.buttons.length) m.appendChild(quick(d.buttons)); }
    }).catch(function (e) { wait.remove(); logistOn = false; say('<p class="rb-err">' + esc(e.message) + '</p>'); });
  }

  /* ---------- карточки «что понял» ---------- */
  function inp(k, label, v, o) {
    o = o || {}; var id = 'rb' + Math.random().toString(36).slice(2, 8);
    var ctl = o.opts ? '<select id="' + id + '" data-k="' + k + '">' + o.opts.map(function (p) { return '<option value="' + p[0] + '"' + (String(v || '') === p[0] ? ' selected' : '') + '>' + p[1] + '</option>'; }).join('') + '</select>'
      : o.area ? '<textarea id="' + id + '" data-k="' + k + '" rows="2">' + esc(v) + '</textarea>'
      : '<input id="' + id + '" data-k="' + k + '" value="' + esc(v == null ? '' : v) + '"' + (o.num ? ' inputmode="decimal"' : '') + '>';
    return '<label class="rb-f' + (o.wide ? ' w' : '') + '" for="' + id + '"><span>' + label + '</span>' + ctl + '</label>';
  }
  var TITLE = { agent: 'Новый агент', agents: 'Список агентов', rates: 'КП агента → ставки', cargo: 'Груз → сделка в CRM', text: 'Текст на сайте', theme: 'Цвет сайта', style: 'Вид сайта', wish: 'Пожелание для Claude', disloc: 'Дислокация контейнеров' };
  var ICON2 = { style: '<path d="M4 20l4-1 11-11-3-3L5 16l-1 4zM14 6l3 3"/>', wish: '<path d="M6 4h12v16l-6-4-6 4z"/>', disloc: '<path d="M7 3h10a3 3 0 013 3v8a3 3 0 01-3 3H7a3 3 0 01-3-3V6a3 3 0 013-3zM4 10h16M8 21l2-4M16 21l-2-4"/>' };
  var ICON = { agent: '<path d="M12 12a4 4 0 100-8 4 4 0 000 8zM4 20a8 8 0 0116 0"/>', agents: '<path d="M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 19a6.5 6.5 0 0113 0M16 4.5a3.5 3.5 0 010 6.5M18 13.5a6.5 6.5 0 013.5 5.5"/>', rates: '<path d="M4 19V5M4 19h16M8 15l4-4 3 3 5-6"/>', cargo: '<path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"/>', text: '<path d="M4 6h16M4 12h10M4 18h7M17 14l3 3-3 3"/>', theme: '<path d="M12 3a9 9 0 100 18c1.1 0 1.6-.9 1.2-1.8-.5-1.1.2-2.2 1.4-2.2H17a4 4 0 004-4c0-5-4-10-9-10z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10.5" cy="7.5" r="1.2"/><circle cx="15" cy="7.5" r="1.2"/>' };
  function card(it) {
    var d = it.data || {}, c = document.createElement('div'), h = '';
    c.className = 'rb-card'; c.dataset.kind = it.kind; c._it = it;
    var title = TITLE[it.kind] || it.kind; if (it.kind === 'agent' && it.exists) title = 'Агент уже есть — дополню контакты';
    h += '<div class="rb-ch"><svg viewBox="0 0 24 24" aria-hidden="true">' + (ICON[it.kind] || ICON2[it.kind] || '') + '</svg><b>' + title + '</b></div><div class="rb-fs">';
    if (it.kind === 'style') h += inp('target', 'Элемент — его текст на сайте', d.target, { wide: true }) + (d.selector ? inp('selector', 'Часть сайта', d.selector, { wide: true }) : '') + inp('css', 'Что поменять', d.css, { wide: true, area: 1 }) + (d.note ? '<p class="rb-small w">' + esc(d.note) + '</p>' : '') + '<p class="rb-found w" data-found></p>';
    if (it.kind === 'disloc') h += '<p class="rb-small w">Контейнеров в тексте: <b>' + (d.count || 0) + '</b>. Сопоставлю с грузами по полю «Контейнер или рейс», обновлю километры и срок прибытия. Клиенту напишу, когда контейнер подойдёт и когда прибудет.</p>' + inp('text', 'Дислокация', d.text, { wide: true, area: 1 });
    if (it.kind === 'wish') h += inp('text', 'Что доработать', d.text, { wide: true, area: 1 }) + '<p class="rb-small w">' + esc(d.why ? d.why + ' ' : '') + 'Сам это сделать не могу — запишу в список для Claude. Он заберёт весь список разом.</p>';
    if (it.kind === 'agent') h += inp('company', 'Компания', d.company, { wide: true }) + inp('contact', 'Контакт', d.contact) + inp('phone', 'Телефон', d.phone) + inp('email', 'Почта', d.email) + inp('wechat', 'WeChat', d.wechat) + inp('transport', 'Виды транспорта', d.transport, { wide: true }) + inp('notes', 'Заметка', d.notes, { wide: true });
    if (it.kind === 'cargo' && d.summary) h += '<div class="rb-sum w"><pre>' + esc(d.summary) + '</pre><button type="button" class="rb-copy" data-copy>Скопировать</button></div>';
    if (it.kind === 'cargo') h += inp('cargo', 'Груз', d.cargo, { wide: true }) + inp('from', 'Откуда', d.from) + inp('to', 'Куда', d.to) + inp('weight', 'Вес, кг', d.weight, { num: 1 }) + inp('volume', 'Объём, м³', d.volume, { num: 1 }) + inp('places', 'Мест', d.places, { num: 1 }) + inp('mode', 'Транспорт', d.mode || '', { opts: MODES }) + inp('dims', 'Габариты', d.dims, { wide: true }) + inp('note', 'Заметка', d.note, { wide: true });
    if (it.kind === 'rates') {
      h += inp('company', 'Агент', d.company, { wide: true }) + inp('from', 'Откуда', d.from) + inp('to', 'Куда', d.to) + inp('mode', 'Транспорт', d.mode || '', { opts: MODES, wide: true }) + '</div><div class="rb-rates">'
        + (d.rates || []).map(function (r, i) { return '<div class="rb-rate" data-i="' + i + '"><label class="rb-chk"><input type="checkbox" checked data-use><i></i></label><input data-r="rate" value="' + esc(r.rate) + '" inputmode="decimal" aria-label="Сумма"><select data-r="currency" aria-label="Валюта">' + ['USD', 'CNY', 'EUR', 'RUB'].map(function (x) { return '<option' + (x === r.currency ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select><select data-r="basis" aria-label="За что">' + BASIS.map(function (b) { return '<option value="' + b[0] + '"' + (b[0] === r.basis ? ' selected' : '') + '>' + b[1] + '</option>'; }).join('') + '</select>'
          + '<small>' + esc([r.container, r.transitDays && 'срок ' + r.transitDays, r.validUntil && 'до ' + String(r.validUntil).split('-').reverse().join('.')].filter(Boolean).join(' · ')) + '</small></div>'; }).join('') + '</div><div class="rb-fs">'
        + (it.exists ? '' : '<label class="rb-chk2"><input type="checkbox" data-k="addAgent" checked><i></i>Добавить агента в базу</label>');
    }
    if (it.kind === 'text') h += inp('find', 'Сейчас на сайте', d.find, { wide: true, area: 1 }) + inp('replace', 'Станет', d.replace, { wide: true, area: 1 }) + '<p class="rb-found w" data-found></p>';
    if (it.kind === 'theme') h += d.reset ? '<p class="rb-small w">Верну исходные цвета сайта.</p>' : '<label class="rb-f w rb-color"><span>Акцентный цвет</span><span class="rb-cw"><input type="color" data-k="accent" value="' + esc(d.accent || '#2B66F0') + '"><input data-hex value="' + esc(d.accent || '#2B66F0') + '" maxlength="7"></span></label><div class="rb-sw w" data-sw></div>';
    if (it.kind === 'agents') h += '<p class="rb-small w">В файле агентов: <b>' + (d.items || []).length + '</b>. Новые добавлю, у известных дополню пустые поля.</p><ul class="rb-list w">' + (d.items || []).slice(0, 8).map(function (a) { return '<li><b>' + esc(a.company) + '</b>' + esc([a.contact, a.email, a.transport].filter(Boolean).join(' · ')) + '</li>'; }).join('') + ((d.items || []).length > 8 ? '<li>…и ещё ' + ((d.items || []).length - 8) + '</li>' : '') + '</ul>';
    h += '</div><div class="rb-cb"><button type="button" class="rb-go" data-go>Применить</button><button type="button" class="rb-no" data-no>Убрать</button></div>';
    c.innerHTML = h;
    if (it.kind === 'style') { var upd2 = function () { var tg = $('[data-k=target]', c), f = tg ? tg.value.trim() : '', n = f && window.IOMA_SITE ? window.IOMA_SITE.count(f) : 0, p = $('[data-found]', c); if (!f) { p.textContent = ''; return; } p.className = 'rb-found w ' + (n ? 'ok' : 'warn'); p.textContent = n ? 'Нашёл на этой странице: ' + n : 'На этой странице такого текста нет — возможно, он на другой странице'; }; upd2(); var tg2 = $('[data-k=target]', c); if (tg2) tg2.addEventListener('input', upd2); }
    if (it.kind === 'text') { var upd = function () { var f = $('[data-k=find]', c).value.trim(), n = f && window.IOMA_SITE ? window.IOMA_SITE.count(f) : 0, p = $('[data-found]', c); p.className = 'rb-found w ' + (n ? 'ok' : 'warn'); p.textContent = !f ? '' : n ? 'Нашёл на сайте: ' + n + ' ' + plural(n, 'место', 'места', 'мест') : 'Такого текста на сайте не вижу — проверьте написание (буквы, кавычки, ё).'; }; $('[data-k=find]', c).addEventListener('input', upd); upd(); }
    if (it.kind === 'theme' && !d.reset) { var col = $('[data-k=accent]', c), hx = $('[data-hex]', c), sw = function () { var a = col.value; $('[data-sw]', c).innerHTML = '<i style="background:' + a + '"></i><span>Кнопки, акценты, выделения</span>'; }; col.addEventListener('input', function () { hx.value = col.value.toUpperCase(); sw(); }); hx.addEventListener('input', function () { if (/^#[0-9a-f]{6}$/i.test(hx.value)) { col.value = hx.value; sw(); } }); sw(); }
    return c;
  }
  function plural(n, a, b, c) { var m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 12 || h > 14) ? b : c; }
  function collect(c) {
    var it = c._it, d = JSON.parse(JSON.stringify(it.data || {}));
    $$('[data-k]', c).forEach(function (e) { d[e.dataset.k] = e.type === 'checkbox' ? e.checked : e.value.trim(); });
    if (it.kind === 'rates') d.rates = $$('.rb-rate', c).map(function (row) { var r = JSON.parse(JSON.stringify((it.data.rates || [])[row.dataset.i] || {})); $$('[data-r]', row).forEach(function (e) { r[e.dataset.r] = e.value.trim(); }); r.use = $('[data-use]', row).checked; return r; });
    return d;
  }
  // кнопки быстрого ответа («Схема 1/2/3») и ссылки («Получить КП в Telegram»)
  function quick(btns) {
    var w = document.createElement('div'); w.className = 'rb-quick';
    btns.forEach(function (b) {
      var el;
      if (b.href) { el = document.createElement('a'); el.href = b.href; if (/^https?:/.test(b.href)) { el.target = '_blank'; el.rel = 'noopener'; } if (/\.pdf$/.test(b.href)) el.setAttribute('download', ''); }
      if (b.href === '#cabinet') el.addEventListener('click', function (ev) { ev.preventDefault(); if (window.__v3open) window.__v3open('cabinetView'); if (panel && !panel.hidden) toggle(); });
      if (!b.href) { el = document.createElement('button'); el.type = 'button'; el.dataset.send = b.send || b.label; }
      el.className = 'rb-q' + (b.href ? ' rb-q-link' : ''); el.textContent = b.label; w.appendChild(el);
    });
    return w;
  }

  function memoryPanel(target) {
    var m = target || say('<p>Открываю память IOMASTAVKA…</p>');
    m.classList.add('rb-memory');
    m.innerHTML = '<p class="rb-mem-loading">Загружаю знания, версии и статус бесплатного ИИ…</p>';
    api('/api/robot/memory').then(function (d) {
      var items = Array.isArray(d.items) ? d.items : [], providers = Array.isArray(d.aiProviders) ? d.aiProviders : [];
      var typeNames = { preference: 'Предпочтение', rule: 'Правило', workflow: 'Процесс', template: 'Шаблон', reference: 'Справка' };
      var ready = providers.filter(function (p) { return p.available; });
      var aiRows = providers.map(function (p) {
        var state = p.available ? 'Настроена · бесплатный тариф' : p.state === 'quota_wait' ? 'Квота временно исчерпана' : p.info ? 'Не активна: ' + p.info : 'Временно недоступна';
        return '<div class="rb-mem-provider"><span>' + esc(p.label) + '</span><small class="' + (p.available ? 'ok' : 'off') + '">' + esc(state) + '</small></div>';
      }).join('');
      var aiPanel = '<div class="rb-mem-ai"><div class="rb-mem-ai-head"><b>ИИ · только бесплатные модели</b><span class="' + (ready.length ? 'ok' : 'off') + '">' +
        (ready.length ? ready.length + ' настроено' : 'сейчас не подключён') + '</span></div><p>' +
        (ready.length ? 'При исчерпании квоты помощник попробует следующий доступный бесплатный маршрут.' : 'Команды сайта и справка работают локально. Для ответов модели нужен серверный ключ OpenRouter, Groq или Gemini. Для Groq и Gemini также нужно подтвердить бесплатный тариф.') +
        '</p><details><summary>Состояние провайдеров</summary><div class="rb-mem-providers">' + (aiRows || '<small>Статусы не получены</small>') + '</div></details></div>';
      var typeOptions = '<option value="rule">Правило</option><option value="preference">Предпочтение</option><option value="workflow">Рабочий процесс</option><option value="template">Шаблон</option><option value="reference">Справочная информация</option>';
      var visibilityOptions = '<option value="owner">Только мне</option><option value="team">Команде</option><option value="client">Клиентам</option>';
      var form = '<div class="rb-mem-create"><b>Добавить знание</b><div class="rb-mem-grid"><select data-mem-type aria-label="Тип знания">' + typeOptions + '</select><select data-mem-visibility aria-label="Кому доступно">' + visibilityOptions + '</select></div><input data-mem-title maxlength="180" placeholder="Название правила или шаблона"><textarea data-mem-content maxlength="12000" rows="4" placeholder="Содержание. Новая запись сохранится черновиком."></textarea><button type="button" class="rb-mem-primary" data-memory-create>Сохранить черновик</button></div>';
      var statusNames = { draft: 'Черновик', approved: 'Утверждено', archived: 'Архив' };
      var visibilityNames = { owner: 'Личное', team: 'Команде', client: 'Клиентам' };
      var list = items.length ? items.map(function (x) {
        var controls = x.status === 'archived' ? '' : (x.status === 'draft' ? '<button type="button" data-memory-action="approve" data-memory-id="' + esc(x.id) + '">Утвердить</button>' : '<button type="button" data-memory-action="archive" data-memory-id="' + esc(x.id) + '">В архив</button>') +
          '<button type="button" data-memory-action="edit" data-memory-id="' + esc(x.id) + '">Изменить</button>';
        var versions = Array.isArray(x.history) ? x.history.slice(-10).reverse() : [];
        var history = versions.length ? '<details class="rb-mem-history"><summary>История · ' + versions.length + ' верс.</summary>' +
          versions.map(function (v) { return '<div class="rb-mem-version"><b>Версия ' + esc(v.revision || 1) + ' · ' + esc(statusNames[v.status] || v.status || '') + '</b><small>' + esc(v.changedBy || 'Администратор') +
            ' · ' + esc(v.changedAt ? new Date(v.changedAt).toLocaleString('ru-RU') : '') + '</small><p>' + esc(v.content || '').replace(/\n/g, '<br>') + '</p></div>'; }).join('') + '</details>' : '';
        return '<article class="rb-mem-item" data-memory-card data-memory-id="' + esc(x.id) + '" data-memory-type="' + esc(x.type) + '" data-memory-visibility="' + esc(x.visibility) + '">' +
          '<div class="rb-mem-meta"><span>' + esc(typeNames[x.type] || x.type) + '</span><span>' + esc(visibilityNames[x.visibility] || x.visibility) +
          '</span><span class="rb-mem-status ' + esc(x.status) + '">' + esc(statusNames[x.status] || x.status || '—') +
          '</span></div><b data-memory-title-view>' + esc(x.title || 'Без названия') + '</b><p data-memory-content-view>' + esc(x.content || x.text || '').replace(/\n/g, '<br>') +
          '</p><small>Версия ' + esc(x.revision || 1) + ' · ' + esc(x.by || 'Администратор') + ' · ' + esc(x.at ? new Date(x.at).toLocaleDateString('ru-RU') : '') +
          '</small>' + history + '<div class="rb-mem-actions">' + controls + '</div></article>';
      }).join('') : '<p class="rb-mem-empty">Память пока пуста. Добавь первое правило, рабочий процесс или шаблон.</p>';
      var approved = items.filter(function (x) { return x.status === 'approved'; }).length, drafts = items.filter(function (x) { return x.status === 'draft'; }).length;
      m.innerHTML = '<div class="rb-mem-head"><div><b>Память IOMASTAVKA</b><small>' + approved + ' активных знаний · ' + drafts +
        ' черновиков</small></div><button type="button" data-memory-refresh>Обновить</button></div>' + aiPanel + form +
        '<div class="rb-mem-list">' + list + '</div><p class="rb-mem-foot">Черновики не влияют на ответы. После утверждения помощник начнёт учитывать их на сайте и в Telegram. Изменённое утверждённое знание становится черновиком до повторного утверждения.</p>';
    }).catch(function (e) { m.innerHTML = '<p class="rb-err">' + esc(e.message) + '</p>'; });
  }
  function typeOptionsForEdit() {
    return '<option value="rule">Правило</option><option value="preference">Предпочтение</option><option value="workflow">Рабочий процесс</option><option value="template">Шаблон</option><option value="reference">Справочная информация</option>';
  }
  function memoryAction(e) {
    var refresh = e.target.closest('[data-memory-refresh]');
    if (refresh) { memoryPanel(refresh.closest('.rb-m')); return true; }
    var create = e.target.closest('[data-memory-create]');
    if (create) {
      var root = create.closest('.rb-m'), title = $('[data-mem-title]', root), content = $('[data-mem-content]', root);
      if (!title.value.trim() || !content.value.trim()) { say('<p class="rb-err">Заполни название и содержание знания.</p>'); return true; }
      create.disabled = true; create.textContent = 'Сохраняю…';
      api('/api/robot/memory', { method: 'POST', body: { type: $('[data-mem-type]', root).value, visibility: $('[data-mem-visibility]', root).value, title: title.value, content: content.value } })
        .then(function () { memoryPanel(root); }).catch(function (er) { create.disabled = false; create.textContent = 'Сохранить черновик'; say('<p class="rb-err">' + esc(er.message) + '</p>'); });
      return true;
    }
    var action = e.target.closest('[data-memory-action]');
    if (!action) return false;
    var root = action.closest('.rb-m'), card = action.closest('[data-memory-card]');
    if (action.dataset.memoryAction === 'edit') {
      if (!card) return false;
      var id = action.dataset.memoryId, titleText = $('[data-memory-title-view]', card).textContent;
      var contentText = $('[data-memory-content-view]', card).innerText, kind = card.dataset.memoryType, visibility = card.dataset.memoryVisibility;
      card.innerHTML = '<div class="rb-mem-edit"><b>Редактирование знания</b><input data-mem-edit-title maxlength="180" aria-label="Название"><div class="rb-mem-grid"><select data-mem-edit-type aria-label="Тип знания">' +
        typeOptionsForEdit() + '</select><select data-mem-edit-visibility aria-label="Кому доступно"><option value="owner">Только мне</option><option value="team">Команде</option><option value="client">Клиентам</option></select></div>' +
        '<textarea data-mem-edit-content maxlength="12000" rows="5" aria-label="Содержание"></textarea><div class="rb-mem-actions"><button type="button" data-memory-action="revise" data-memory-id="' + esc(id) +
        '">Сохранить как черновик</button><button type="button" data-memory-action="cancel">Отмена</button></div></div>';
      $('[data-mem-edit-title]', card).value = titleText; $('[data-mem-edit-content]', card).value = contentText;
      $('[data-mem-edit-type]', card).value = kind; $('[data-mem-edit-visibility]', card).value = visibility;
      return true;
    }
    if (action.dataset.memoryAction === 'cancel') { memoryPanel(root); return true; }
    if (action.dataset.memoryAction === 'revise') {
      var title = $('[data-mem-edit-title]', card), content = $('[data-mem-edit-content]', card);
      if (!title || !content || !title.value.trim() || !content.value.trim()) { say('<p class="rb-err">Название и содержание не могут быть пустыми.</p>'); return true; }
      action.disabled = true; action.textContent = 'Сохраняю…';
      api('/api/robot/memory/' + encodeURIComponent(action.dataset.memoryId), { method: 'PATCH', body: {
        action: 'revise', title: title.value, content: content.value, type: $('[data-mem-edit-type]', card).value, visibility: $('[data-mem-edit-visibility]', card).value
      } }).then(function () { memoryPanel(root); }).catch(function (er) { action.disabled = false; action.textContent = 'Сохранить как черновик'; say('<p class="rb-err">' + esc(er.message) + '</p>'); });
      return true;
    }
    if (action.dataset.memoryAction === 'approve' || action.dataset.memoryAction === 'archive') {
      action.disabled = true;
      api('/api/robot/memory/' + encodeURIComponent(action.dataset.memoryId), { method: 'PATCH', body: { action: action.dataset.memoryAction } })
        .then(function () { memoryPanel(root); }).catch(function (er) { action.disabled = false; say('<p class="rb-err">' + esc(er.message) + '</p>'); });
      return true;
    }
    return false;
  }

  function onLog(e) {
    if (memoryAction(e)) return;
    var qs = e.target.closest('[data-send]'); if (qs) { var box = qs.closest('.rb-quick'); if (box) box.querySelectorAll('button').forEach(function (b) { b.disabled = true; }); qs.classList.add('on'); ta.value = qs.dataset.send; send(true); return; }
    var cp = e.target.closest('[data-copy]'); if (cp) { var pre = cp.parentNode.querySelector('pre'); try { navigator.clipboard.writeText(pre.textContent); cp.textContent = 'Скопировано'; setTimeout(function () { cp.textContent = 'Скопировать'; }, 1500); } catch (er) {} return; }
    var ex = e.target.closest('[data-ex]'); if (ex) { ta.value = ex.dataset.ex; grow(); ta.focus(); return; }
    var c = e.target.closest('.rb-card'); if (!c) return;
    if (e.target.closest('[data-no]')) { c.classList.add('gone'); setTimeout(function () { c.remove(); }, 250); return; }
    var go = e.target.closest('[data-go]'); if (go) {
      if(!isAdmin()||go.disabled)return;
      const cancel=c.querySelector('[data-no]');
      if(cancel)cancel.disabled=true;
      go.disabled = true; go.textContent = 'Применяю…';
      api('/api/robot/apply', { method: 'POST', body: { kind: c.dataset.kind, data: collect(c) } }).then(function (d) {
        c.classList.add('done'); c.innerHTML = '<div class="rb-ok"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg><span>' + esc(d.message).replace(/\n/g, '<br>') + '</span>' + (d.dealId ? '<button type="button" data-deal="' + esc(d.dealId) + '">Открыть</button>' : '') + '</div>';
        if (d.open === 'site' && window.IOMA_SITE) window.IOMA_SITE.reload();
      }).catch(function (er) { if(cancel)cancel.disabled=false; go.disabled = false; go.textContent = 'Применить'; var p = $('.rb-cerr', c) || c.appendChild(Object.assign(document.createElement('p'), { className: 'rb-cerr' })); p.textContent = er.message; });
      return;
    }
    var dl = e.target.closest('[data-deal]'); if (dl) openDeal(dl.dataset.deal);
  }
  function openDeal(id) {
    if (window.__v3open) window.__v3open('workView'); else if (window.__iomaOpenView) window.__iomaOpenView('workView');
    setTimeout(function () { var t = $('#workView .cx-nav [data-tab="deals"]'); if (t) t.click(); setTimeout(function () { if (window.IOMA_CRM && window.IOMA_CRM.openDeal) window.IOMA_CRM.openDeal(id); }, 450); }, 350);
  }
  // список правок сайта: вернуть текст, вернуть цвета
  function siteEdits() {
    var m = say('<p>Загружаю правки сайта…</p>');
    api('/api/robot').then(function (d) {
      var h = '<p><b>Правки сайта</b></p>';
      if (!d.texts.length && !d.theme && !(d.styles || []).length) h += '<p class="rb-small">Пока правок нет.</p>';
      h += (d.styles || []).slice().reverse().map(function (t) { return '<div class="rb-edit"><span><b>' + esc(t.note || t.target || t.selector) + '</b><small>' + esc(t.css) + '</small></span><button type="button" data-unstyle="' + esc(t.id) + '">Вернуть</button></div>'; }).join('');
      h += d.texts.slice().reverse().map(function (t) { return '<div class="rb-edit" data-id="' + esc(t.id) + '"><span><s>' + esc(t.find) + '</s><b>' + esc(t.replace) + '</b></span><button type="button" data-undo="' + esc(t.id) + '">Вернуть</button></div>'; }).join('');
      if (d.theme) h += '<div class="rb-edit"><span><i class="rb-swc" style="background:' + esc(d.theme.accent) + '"></i><b>Акцент ' + esc(d.theme.accent) + '</b></span><button type="button" data-untheme>Вернуть цвета</button></div>';
      m.innerHTML = h;
      $$('[data-undo]', m).forEach(function (b) { b.onclick = function () { api('/api/robot/texts/' + encodeURIComponent(b.dataset.undo), { method: 'DELETE' }).then(function () { b.closest('.rb-edit').remove(); say('<p>Текст вернул как был. Обновите страницу, чтобы увидеть исходный текст везде.</p>'); if (window.IOMA_SITE) window.IOMA_SITE.reload(); }).catch(function (e) { say('<p class="rb-err">' + esc(e.message) + '</p>'); }); }; });
      $$('[data-unstyle]', m).forEach(function (b) { b.onclick = function () { api('/api/robot/styles/' + encodeURIComponent(b.dataset.unstyle), { method: 'DELETE' }).then(function () { b.closest('.rb-edit').remove(); say('<p>Вид вернул как был.</p>'); if (window.IOMA_SITE) window.IOMA_SITE.reload(); }).catch(function (e) { say('<p class="rb-err">' + esc(e.message) + '</p>'); }); }; });
      var ut = $('[data-untheme]', m); if (ut) ut.onclick = function () { api('/api/robot/apply', { method: 'POST', body: { kind: 'theme', data: { reset: true } } }).then(function (r) { ut.closest('.rb-edit').remove(); say('<p>' + esc(r.message) + '</p>'); if (window.IOMA_SITE) window.IOMA_SITE.reload(); }).catch(function (e) { say('<p class="rb-err">' + esc(e.message) + '</p>'); }); };
    }).catch(function (e) { m.innerHTML = '<p class="rb-err">' + esc(e.message) + '</p>'; });
  }

  // пожелания по доработке — список для Claude
  function wishes() {
    var m = say('<p>Загружаю список…</p>');
    api('/api/robot/wishes').then(function (d) {
      var open = d.items.filter(function (w) { return w.status !== 'done'; }), done = d.items.filter(function (w) { return w.status === 'done'; });
      var row = function (w) { return '<div class="rb-edit' + (w.status === 'done' ? ' done' : '') + '" data-w="' + esc(w.id) + '"><span><b>' + esc(w.text) + '</b><small>' + esc(new Date(w.at).toLocaleDateString('ru-RU')) + (w.by ? ' · ' + esc(w.by) : '') + '</small></span><button type="button" data-wst="' + (w.status === 'done' ? 'new' : 'done') + '">' + (w.status === 'done' ? 'Вернуть' : 'Сделано') + '</button><button type="button" data-wdel aria-label="Удалить">×</button></div>'; };
      m.innerHTML = '<p><b>Для Claude</b> — ' + (open.length ? 'в очереди ' + open.length : 'очередь пуста') + '</p>'
        + (open.length ? open.map(row).join('') + '<div class="rb-ex"><button type="button" data-wcopy>Скопировать список для Claude</button></div><p class="rb-small">Откройте Claude и вставьте: он увидит весь список и сделает разом. Claude может и сам прочитать список с сайта — просто напишите ему «забери пожелания с сайта».</p>' : '<p class="rb-small">Напишите «Пожелание: …» или просто опишите, что доработать, — если это нельзя сделать текстом или видом, я запишу сюда.</p>')
        + (done.length ? '<details class="rb-small"><summary>Сделано: ' + done.length + '</summary>' + done.map(row).join('') + '</details>' : '');
      var cp = $('[data-wcopy]', m); if (cp) cp.onclick = function () { var t = 'Пожелания по сайту IOMASTAVKA:\n' + open.map(function (w, i) { return (i + 1) + ') ' + w.text; }).join('\n'); try { navigator.clipboard.writeText(t); cp.textContent = 'Скопировано'; } catch (e) { say('<pre>' + esc(t) + '</pre>'); } };
      $$('[data-w]', m).forEach(function (r) {
        $('[data-wst]', r).onclick = function () { api('/api/robot/wishes/' + encodeURIComponent(r.dataset.w), { method: 'POST', body: { status: this.dataset.wst } }).then(function () { m.remove(); wishes(); }); };
        $('[data-wdel]', r).onclick = function () { api('/api/robot/wishes/' + encodeURIComponent(r.dataset.w), { method: 'DELETE' }).then(function () { r.remove(); }); };
      });
    }).catch(function (e) { m.innerHTML = '<p class="rb-err">' + esc(e.message) + '</p>'; });
  }

  function sync() {
    var on = true; // робот виден всем: администратору — управление сайтом, клиенту и гостю — ИИ-логист
    if (on && !btn) build();
    if (btn) btn.hidden = !on;
    if(btn && btn.offsetWidth && !btn.dataset.placed){placeDefault();btn.dataset.placed='1'}
    if (!on && panel && !panel.hidden) toggle();
  }
  function init() { sync(); new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] }); }
  // клик вне окна робота — окно прячется, переписка остаётся
  document.addEventListener('pointerdown', function (e) {
    if (!panel || panel.hidden || !btn) return; var t = e.target;
    if (!t || !t.isConnected || panel.contains(t) || btn.contains(t) || $('#rtChat')?.contains(t) || (t.closest && t.closest('.io-toast,.rb-keep'))) return;
    toggle();
  }, true);
  window.addEventListener('keydown',function(e){
    if(!panel||panel.hidden)return;
    if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();dismiss()}
    if(e.key==='Tab'&&innerWidth<560){
      const controls=$$('button:not(:disabled),textarea,input,a[href],select',panel).filter(el=>el.offsetWidth);
      const edge=e.shiftKey?controls[0]:controls.at(-1);
      if(document.activeElement===edge){e.preventDefault();(e.shiftKey?controls.at(-1):controls[0]).focus()}
    }
  },true);
  function fit(){if(panel&&!panel.hidden)placePanel()}
  window.visualViewport?.addEventListener('resize',fit);
  window.visualViewport?.addEventListener('scroll',fit);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.IOMA_ROBOT = { toggle, open: function () { if (!btn) return; if (!panel || panel.hidden) toggle(); }, rules: null,
    // главная: «Рассчитать по инвойсу» — открыть робота с файлом и сразу отправить
    attach: function (f, text) { if (!btn) build(); if (!panel || panel.hidden) toggle(); setFile(f); if (text && !ta.value) ta.value = text; send(); } };
})();
