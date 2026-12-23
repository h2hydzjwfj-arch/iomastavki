/* IOMASTAVKA — «Помощник ЭТрН» в «Инструменты ВЭД → ЭТрН»: перевозка → документы → анализ → один текущий шаг с объяснением
   «почему сейчас, зачем, где найти». Ничего не отправляет и не подписывает — готовит и проверяет комплект. */
(function () {
  'use strict';
  var K = window.CX; if (!K) return;
  var $ = K.$, $$ = K.$$, esc = K.esc, api = K.api, toast = K.toast;
  var MODES = [['auto', 'Авто'], ['rail', 'ЖД'], ['sea', 'Море'], ['air', 'Авиа'], ['multimodal', 'Мультимодальная'], ['', 'Пока не знаю']];
  var DOCT = { teo: 'Договор ТЭО', carriage: 'Договор перевозки', request: 'Заявка на перевозку', epe: 'Поручение экспедитору', invoice: 'Инвойс', packing: 'Упаковочный лист', cmr: 'CMR', upd: 'УПД / накладная', specification: 'Спецификация', power: 'Доверенность', driver: 'Водитель / ТС', act: 'Акт', other: 'Другой документ' };
  var ST = { todo: ['Не начат', ''], progress: ['В процессе', 'b'], review: ['Ожидает проверки', 'w'], done: ['Выполнен', 'g'], skipped: ['Пропущен', ''], fix: ['Требуется исправление', 'r'] };
  var WE = [['forwarder', 'Экспедитор', 'клиент поручает груз нам'], ['client', 'Заказчик', 'мы поручаем груз экспедитору'], ['shipper', 'Отправитель', 'сами нанимаем перевозчика'], ['consignee', 'Получатель', 'груз везут нам'], ['carrier', 'Перевозчик', 'везём своей машиной']];
  var root = null, cur = null, filter = 'active', helpText = '', COS = [];
  function lsGet(k) { return window.safeGetStorage?window.safeGetStorage(k,''):''; }
  function lsSet(k, v) { if(window.safeSetStorage)window.safeSetStorage(k,v); }
  function myCo() { var n = lsGet('ioma.etrnOrg'); return COS.find(function (c) { return c.name === n; }) || COS[0] || { name: '', inn: '' }; }
  function loadCos() { return api('/api/etrn/companies').then(function (r) { COS = r.items || []; }).catch(function () { COS = []; }); }
  function load() { root = document.getElementById('etrnRoot'); if (!root) return; loadCos().then(function () { if (cur) return open(cur.case.id); list(); }); }
  window.IOMA_ETRNA = { render: load };
  function coChips(sel, attr) {
    return '<div class="ea-chips" role="radiogroup" aria-label="Наша компания">' + COS.map(function (c) { var on = c.name === sel; return '<button type="button" role="radio" aria-checked="' + on + '" class="ea-chipbtn' + (on ? ' on' : '') + '" ' + attr + '="' + esc(c.name) + '">' + esc(c.name) + '</button>'; }).join('') + '<button type="button" class="cx-link" data-a="cos">Изменить список</button></div>';
  }
  function weChips(sel, attr) {
    return '<div class="ea-chips" role="radiogroup" aria-label="Кто мы">' + WE.map(function (w) { var on = w[0] === sel; return '<button type="button" role="radio" aria-checked="' + on + '" class="ea-chipbtn' + (on ? ' on' : '') + '" ' + attr + '="' + w[0] + '" title="' + esc(w[2]) + '">' + w[1] + '</button>'; }).join('') + '</div>';
  }
  function editCos() {
    var rows = (COS.length ? COS : [{ name: '', inn: '' }]).concat([{ name: '', inn: '' }]);
    var m = K.modal('Мои компании', '<p class="cx-mut">От имени этих компаний вы оформляете документы. Выбираете одной кнопкой — вводить название каждый раз не нужно.</p><div class="ea-cos" data-cos>' + rows.map(function (c) { return '<div class="ea-co"><label class="cx-f"><span>Название</span><input data-cn value="' + esc(c.name) + '" placeholder="ООО «…»"></label><label class="cx-f"><span>ИНН</span><input data-ci value="' + esc(c.inn) + '" inputmode="numeric" maxlength="12"></label></div>'; }).join('') + '</div>',
      '<button type="button" class="cx-btn ghost" data-cx="close">Отмена</button><button type="button" class="cx-btn primary" data-ok>Сохранить</button>');
    $('[data-ok]', m.el).addEventListener('click', function () {
      var items = $$('.ea-co', m.el).map(function (r) { return { name: $('[data-cn]', r).value.trim(), inn: $('[data-ci]', r).value.trim() }; }).filter(function (x) { return x.name; });
      K.guard(this, function () { return api('/api/etrn/companies', { method: 'PUT', body: { items: items } }).then(function (r) { COS = r.items; m.close(); toast('Сохранено'); cur ? draw() : list(); }); });
    });
  }

  // ---------- список ----------
  function list() {
    cur = null; root.innerHTML = '<p class="cx-load">Загружаю…</p>';
    api('/api/etrn/cases').then(function (r) {
      var items = r.items.filter(function (c) { return filter === 'done' ? c.status === 'done' : c.status !== 'done'; });
      root.innerHTML = '<div class="ea">'
        + '<div class="ea-top"><div><h2>ЭТрН</h2><p class="cx-mut">Сначала ПЭ от клиента. Затем проверка сторон, документов и последовательности действий. Письма и сообщения можно добавить обычным текстом.</p></div><button type="button" class="cx-btn primary" data-a="new">+ Новая перевозка</button></div>'
        + '<div class="ea-bar"><span>Работаю от</span>' + coChips(myCo().name, 'data-myco') + '</div>'
        + '<div class="ea-seg" role="tablist"><button type="button" data-f="active" class="' + (filter === 'active' ? 'on' : '') + '">В работе</button><button type="button" data-f="done" class="' + (filter === 'done' ? 'on' : '') + '">Завершённые</button></div>'
        + (items.length ? '<div class="ea-list">' + items.map(function (c) {
          var p = c.progress || { done: 0, total: 1 };
          return '<button type="button" class="ea-row" data-open="' + esc(c.id) + '"><span class="ea-n">' + esc(c.number) + '</span><span class="ea-t"><b>' + esc(c.title) + '</b><small>' + esc([c.org, (WE.find(function (w) { return w[0] === (c.answers || {}).we; }) || [0, ''])[1].toLowerCase(), [c.from, c.to].filter(Boolean).join(' → ')].filter(Boolean).join(' · ') || 'маршрут не указан') + '</small></span>'
            + '<span class="ea-p"><i><b style="width:' + Math.round(p.done / p.total * 100) + '%"></b></i><small>' + p.done + ' из ' + p.total + '</small></span><span class="ea-nx">' + (c.status === 'done' ? 'Завершено' : esc(c.next || 'Итоговая проверка')) + '</span><span class="ea-d">' + esc(K.d(c.updatedAt)) + '</span></button>';
        }).join('') + '</div>' : '<div class="ea-empty"><b>' + (filter === 'done' ? 'Завершённых оформлений пока нет' : 'Нет перевозок в работе') + '</b><span>Создайте карточку, вставьте входящее сообщение или приложите ПЭ клиента. Именно ПЭ — первый обязательный документ.</span></div>')
        + '</div>';
    }).catch(function (e) { root.innerHTML = '<p class="cx-mut">' + esc(e.message) + '</p>'; });
  }

  // ---------- новая перевозка ----------
  function create() {
    var m = K.modal('Новая перевозка', '<form class="ea-new ea-intake" data-new>'
      + '<div class="ea-intake-note ea-w"><b>Начинаем с поручения экспедитору от клиента</b><span>Сначала получаем и проверяем ПЭ. Заказ-заявку партнёру не начинаем оформлять, пока исходное поручение не проверено. Письмо коллеги — дополнительный источник, а не замена ПЭ.</span></div>'
      + '<label class="cx-f ea-w"><span>Название перевозки <small>необязательно</small></span><input name="title" placeholder="Например, Сибримов — Химки → Домодедово"></label>'
      + '<div class="cx-f ea-w"><span>Работаем от</span>' + coChips(myCo().name, 'data-nco') + '</div>'
      + '<label class="ea-drop ea-w" data-drop><input type="file" multiple hidden data-files><b>Прикрепить ПЭ клиента и другие документы</b><span>PDF, Word, Excel или фото. Можно выбрать несколько файлов сразу.</span><em data-picked></em></label>'
      + '<label class="cx-f ea-w"><span>Или вставить текст письма / сообщения</span><select name="textKind" data-text-kind><option value="note">Сообщение коллеги или клиента</option><option value="epe">Текст поручения экспедитору от клиента</option><option value="other">Дополнительные сведения</option></select><textarea name="rawText" data-raw-text rows="6" placeholder="Вставь сюда письмо, сообщение из Telegram или текст поручения. Помощник сохранит его как отдельный источник и сравнит с другими документами."></textarea></label>'
      + '<p class="ea-hint ea-w">Ничего не нужно заранее переносить по полям. Сначала соберём исходные материалы, затем помощник покажет найденные сведения, источники и расхождения.</p>'
      + '</form>', '<button type="button" class="cx-btn ghost" data-cx="close">Отмена</button><button type="button" class="cx-btn primary" data-ok>Создать карточку и разобрать материалы</button>');
    var f = $('[data-new]', m.el), inp = $('[data-files]', m.el), picked = [], sel = { co: myCo() };
    m.el.addEventListener('click', function (e) {
      if (e.target.closest('[data-a="cos"]')) return editCos();
      var b = e.target.closest('[data-nco]'); if (!b) return;
      $('[data-nco]', m.el).forEach(function (x) { var on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); });
      sel.co = COS.find(function (c) { return c.name === b.getAttribute('data-nco'); }) || sel.co;
    });
    var show = function () { $('[data-picked]', m.el).textContent = picked.length ? 'Выбрано: ' + picked.map(function (x) { return x.name; }).join(', ') : ''; };
    inp.addEventListener('change', function () { picked = picked.concat(Array.prototype.slice.call(inp.files)); show(); });
    K.dropzone($('[data-drop]', m.el), function (fl) { picked = picked.concat(Array.prototype.slice.call(fl)); show(); });
    $('[data-ok]', m.el).addEventListener('click', function () {
      var raw = f.rawText.value.trim();
      if (!picked.length && !raw) { toast('Прикрепи документ или вставь текст входящего сообщения', 'err'); return; }
      var b = { title: f.title.value.trim() || 'Новая перевозка', from: '', to: '', mode: '', org: sel.co.name, orgInn: sel.co.inn, we: 'forwarder', contract: 'teo' };
      var textKind = f.textKind.value;
      if (raw) {
        var fname = textKind === 'epe' ? 'Поручение экспедитору от клиента.txt' : (textKind === 'other' ? 'Дополнительные сведения.txt' : 'Сообщение коллеги или клиента.txt');
        picked.push(new File([raw], fname, { type: 'text/plain' }));
      }
      lsSet('ioma.etrnOrg', sel.co.name);
      K.guard(this, function () {
        return api('/api/etrn/cases', { method: 'POST', body: b }).then(function (r) {
          m.close(); cur = r; draw(); if (picked.length) return addFiles(picked);
        });
      });
    });
  }
  function addFiles(files) {
    if (!cur || !files.length) return;
    var id = cur.case.id, box = $('[data-busy]', root); if (box) { box.hidden = false; box.textContent = 'Читаю документы: ' + files.length + '…'; }
    return K.upload('/api/etrn/cases/' + id + '/files', files).then(function () { return open(id); });
  }

  // ---------- перевозка ----------
  function open(id) { return api('/api/etrn/cases/' + encodeURIComponent(id)).then(function (r) { cur = r; draw(); }).catch(function (e) { toast(e.message, 'err'); list(); }); }
  function factRow(k, f) {
    var src = f.source || {}, srcTxt = (src.file || '') + (src.page ? ', стр. ' + src.page : '');
    var st = f.status === 'auto' ? '<em class="ea-chip w">проверьте</em>' : '<em class="ea-chip g">' + (f.status === 'edited' ? 'исправлено' : 'подтверждено') + '</em>';
    return '<div class="ea-fact"><span class="ea-fl">' + esc(f.label) + '</span><span class="ea-fv">' + esc(f.value) + (f.conflicts && f.conflicts.length ? '<small class="ea-conf">в других файлах: ' + f.conflicts.map(function (c) { return '«' + esc(c.value) + '» (' + esc(c.file) + ')'; }).join(', ') + '</small>' : '') + (f.prev && f.status === 'auto' ? '<small class="ea-conf">было «' + esc(f.prev.value) + '»</small>' : '') + '</span><span class="ea-fs" title="' + esc(src.quote || '') + '">' + esc(srcTxt) + '</span><span class="ea-fa">' + st
      + (f.status === 'auto' ? '<button type="button" class="cx-link" data-confirm="' + k + '">Верно</button>' : '') + '<button type="button" class="cx-link" data-edit="' + k + '">Изменить</button></span></div>';
  }
  function stepCard(s, v) {
    var c = v.case, st = ST[s.status] || ST.todo, intro = v.intro;
    var why = (intro.got.length ? 'Ты уже предоставил: ' + intro.got.join(', ').toLowerCase() + '. ' : 'Документов пока нет. ') + (intro.known.length ? 'Мы определили: ' + intro.known.join('; ') + '.' : '');
    var miss = s.missing, facts = miss.filter(function (m) { return m.kind === 'fact'; }), checks = miss.filter(function (m) { return m.kind === 'check'; });
    return '<article class="ea-step" data-step="' + s.id + '">'
      + '<div class="ea-sh"><div><small>Текущий шаг' + (s.critical ? ' · обязательный' : ' · можно пропустить с причиной') + '</small><h3>' + esc(s.title) + '</h3></div><em class="ea-chip ' + st[1] + '">' + st[0] + '</em></div>'
      + (s.id !== 'docs' ? '<section><h4>Почему сейчас</h4><p>' + esc(why) + '</p></section>' : '')
      + '<section><h4>Зачем это нужно</h4><p>' + esc(s.why) + '</p></section>'
      + (s.answers.length ? '<section><h4>Ответьте</h4>' + s.answers.map(function (a) { return '<fieldset class="ea-q"><legend>' + esc(a.q) + '</legend>' + a.opts.map(function (o) { return '<label class="ea-opt"><input type="radio" name="q_' + a.key + '" value="' + esc(o[0]) + '" data-ans="' + a.key + '"' + (a.value === o[0] ? ' checked' : '') + '><span>' + esc(o[1]) + '</span></label>'; }).join('') + '</fieldset>'; }).join('') + '</section>' : '')
      + (s.found.length ? '<section><h4>Что уже найдено</h4><div class="ea-facts">' + s.found.map(function (f) { return factRow(f.key, Object.assign({ label: f.label }, c.facts[f.key])); }).join('') + '</div></section>' : '')
      + (facts.length ? '<section><h4>Чего не хватает</h4><div class="ea-miss">' + facts.map(function (m) { return '<label class="cx-f"><span>' + esc(m.label) + '</span><input data-fill="' + m.key + '" placeholder="Введите, если знаете"></label>'; }).join('') + '</div><p class="ea-hint">Или загрузите документ — помощник найдёт сам.</p></section>' : '')
      + (checks.length ? '<section class="ea-warn">' + checks.map(function (m) { return '<p>' + esc(m.label) + '</p>'; }).join('') + '</section>' : '')
      + (s.template ? '<section><h4>Письмо клиенту</h4><pre class="ea-tpl">' + esc(s.template) + '</pre><button type="button" class="cx-btn ghost" data-tplcopy>Копировать</button></section>' : '')
      + (s.where.length ? '<section><h4>Где найти</h4><ul>' + s.where.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul></section>' : '')
      + (s.docs.length ? '<section><h4>Что можно приложить</h4><p class="ea-docs">' + s.docs.map(esc).join(' · ') + '</p></section>' : '')
      + '<div class="ea-act"><button type="button" class="cx-btn primary" data-done>Выполнено</button><button type="button" class="cx-btn ghost" data-help>Нужна помощь</button>' + (!s.critical ? '<button type="button" class="cx-link" data-skip>Пропустить с причиной</button>' : '') + '</div>'
      + (helpText ? '<div class="ea-help"><b>Помощник объясняет</b>' + esc(helpText).split(/\n+/).map(function (l) { var m = l.match(/^\s*«?(Почему сейчас|Зачем|Где найти|Что сделать)»?\s*[:—-]\s*(.*)$/); return m ? '<p><i>' + m[1] + '</i>' + m[2] + '</p>' : '<p>' + l + '</p>'; }).join('') + '</div>' : '')
      + '</article>';
  }
  function draw() {
    var v = cur, c = v.case, cs = v.steps.find(function (s) { return s.current; }), p = v.progress;
    var last = (c.chat || []).filter(function (m) { return m.from === 'bot'; }).slice(-1)[0];
    var conf = { 'высокая': 'g', 'средняя': 'b', 'низкая': 'w' };
    root.innerHTML = '<div class="ea">'
      + '<div class="ea-top"><div><button type="button" class="cx-link" data-a="back">← Все перевозки</button><h2>' + esc(c.number) + ' · ' + esc(c.title) + '</h2><p class="cx-mut">' + esc([c.from, c.to].filter(Boolean).join(' → ') || 'Маршрут не указан') + (c.mode ? ' · ' + esc((MODES.find(function (m) { return m[0] === c.mode; }) || [0, ''])[1]) : '') + '</p></div>'
      + '<div class="ea-tb"><span class="ea-p"><i><b style="width:' + Math.round(p.done / p.total * 100) + '%"></b></i><small>' + p.done + ' из ' + p.total + '</small></span><button type="button" class="cx-btn ghost" data-a="final">Итог</button><a class="cx-btn ghost" href="/api/etrn/cases/' + esc(c.id) + '/export.docx">Word</a><a class="cx-btn ghost" href="/api/etrn/cases/' + esc(c.id) + '/export.xlsx">Excel</a>'
      + (c.status === 'done' ? '<button type="button" class="cx-btn ghost" data-a="reopen">Открыть снова</button>' : '<button type="button" class="cx-btn ghost" data-a="finish">Завершить</button>') + '</div></div>'
      + '<div class="ea-bar"><span>Работаю от</span>' + coChips(c.org, 'data-cco') + '</div>'
      + '<div class="ea-bar"><span>Кто мы</span>' + weChips((c.answers || {}).we || '', 'data-cwe') + '</div>'
      + whoHtml(v.who)
      + '<div class="ea-grid"><div class="ea-main">'
      + (last ? '<div class="ea-bot"><span class="ea-av" aria-hidden="true">Э</span><p>' + esc(last.text) + '</p></div>' : '')
      + '<label class="ea-drop" data-drop2><input type="file" multiple hidden data-files2><b>Добавить документ</b><span>ПЭ клиента, договор, письмо, заявка, документы на груз — помощник сопоставит материалы</span></label><details class="ea-text-entry"><summary>Вставить письмо или сообщение текстом</summary><div class="ea-text-entry-body"><select data-case-text-kind aria-label="Тип текста"><option value="note">Сообщение коллеги или клиента</option><option value="epe">Текст поручения экспедитору от клиента</option><option value="other">Дополнительные сведения</option></select><textarea data-case-text rows="5" placeholder="Вставь сюда текст. Он сохранится отдельным источником в материалах перевозки."></textarea><button type="button" class="cx-btn ghost" data-add-text>Добавить текст в материалы</button></div></details><p class="ea-busy" data-busy hidden></p>'
      + (cs ? stepCard(cs, v) : finalHtml(v))
      + '<details class="ea-all"><summary>Все шаги</summary><ol>' + v.steps.map(function (s) { var st = ST[s.status] || ST.todo; return '<li class="' + (s.current ? 'cur' : '') + '"><span>' + esc(s.title) + (s.critical ? '' : ' <small>необязательный</small>') + (s.reason ? '<small> — ' + esc(s.reason) + '</small>' : '') + '</span><em class="ea-chip ' + st[1] + '">' + (s.locked && !s.current && s.status === 'todo' ? 'Ждёт предыдущих' : st[0]) + '</em>' + (['done', 'skipped', 'fix', 'review'].indexOf(s.status) >= 0 ? '<button type="button" class="cx-link" data-reopen="' + s.id + '">Вернуть в работу</button>' : '') + '</li>'; }).join('') + '</ol></details>'
      + '<form class="ea-ask" data-ask><label class="cx-f"><span>Спросить помощника</span><textarea name="q" rows="2" placeholder="Например: почему грузоотправитель — мы, а не поставщик?"></textarea></label><button type="submit" class="cx-btn ghost">Спросить</button></form>'
      + ((c.chat || []).length > 1 ? '<details class="ea-all"><summary>Переписка с помощником</summary>' + c.chat.slice(-20).map(function (m) { return '<div class="ea-msg ' + (m.from === 'bot' ? 'bot' : 'me') + '"><p>' + esc(m.text).replace(/\n/g, '<br>') + '</p></div>'; }).join('') + '</details>' : '')
      + '</div><aside class="ea-side">'
      + '<section class="ea-card"><h4>Решения</h4>' + (v.decisions.length ? v.decisions.map(function (x) { return '<div class="ea-dec"><div><b>' + esc(x.title) + '</b><em class="ea-chip ' + (x.review ? 'w' : conf[x.confidence] || '') + '">' + (x.review ? 'Требуется проверка' : 'уверенность ' + esc(x.confidence)) + '</em></div><p>' + esc(x.value) + '</p><small>Основание: ' + esc(x.basis) + '</small></div>'; }).join('') : '<p class="cx-mut">Появятся, когда станет понятна схема перевозки.</p>') + '</section>'
      + '<section class="ea-card"><h4>Документы</h4>' + (c.files.length ? c.files.map(function (f) { return '<div class="ea-file"><a href="/api/etrn/cases/' + esc(c.id) + '/files/' + esc(f.id) + '" target="_blank" rel="noopener">' + esc(f.name) + '</a><select data-ftype="' + esc(f.id) + '" aria-label="Тип документа">' + Object.keys(DOCT).map(function (t) { return '<option value="' + t + '"' + (t === f.type ? ' selected' : '') + '>' + DOCT[t] + '</option>'; }).join('') + '</select><label class="ea-chk"><input type="checkbox" data-fchk="' + esc(f.id) + '"' + (f.checked ? ' checked' : '') + '> проверен</label>' + (f.via === 'none' ? '<small class="ea-conf">текст не прочитан — скан?</small>' : '') + '</div>'; }).join('') : '<p class="cx-mut">Пока нет.</p>') + '</section>'
      + konturHtml(c)
      + '<section class="ea-card"><h4>Все сведения</h4>' + (Object.keys(c.facts).length ? '<div class="ea-facts sm">' + Object.keys(c.facts).map(function (k) { return factRow(k, c.facts[k]); }).join('') + '</div>' : '<p class="cx-mut">Появятся после загрузки документов.</p>') + '</section>'
      + '<details class="ea-card ea-hist"><summary>История</summary>' + c.history.slice().reverse().map(function (h) { return '<p><small>' + esc(K.dt(h.at)) + ' · ' + esc(h.by || '') + '</small>' + esc(h.text) + '</p>'; }).join('') + '</details>'
      + '</aside></div></div>';
    var dz = $('[data-drop2]', root); if (dz) K.dropzone(dz, function (fl) { addFiles(Array.prototype.slice.call(fl)); });
  }
  // Сведения в порядке разделов редактора Контур.Логистики — копировать в нужное поле одной кнопкой
  var KONTUR = [
    ['Общие данные', [['carrier_contract', 'Номер и дата заказа (заявки)']]],
    ['Грузоотправитель', [['shipper_name', 'Организация'], ['shipper_inn', 'ИНН']]],
    ['Заказчик (если «Является экспедитором»)', [['client_name', 'Организация — владелец груза'], ['client_inn', 'ИНН'], ['teo_contract', 'Договор на организацию перевозки']]],
    ['Грузополучатель', [['consignee_name', 'Организация'], ['consignee_inn', 'ИНН'], ['unloading_address', 'Адрес доставки']]],
    ['Список грузов', [['cargo_name', 'Наименование груза'], ['cargo_packaging', 'Способ упаковки'], ['cargo_places', 'Количество грузовых мест, шт'], ['gross_kg', 'Масса брутто, кг'], ['volume_m3', 'Объём груза, м³'], ['cargo_value', 'Ценность'], ['un_number', 'Номер ООН'], ['hazard_class', 'Класс и группа упаковки']]],
    ['Указания грузоотправителя', [['temperature', 'Температурный режим']]],
    ['Перевозчик', [['carrier_name', 'Организация'], ['carrier_inn', 'ИНН']]],
    ['Водитель', [['driver_phone', 'Телефон (с 7, +7 или 8)'], ['driver_name', 'ФИО'], ['driver_license', 'Водительское удостоверение']]],
    ['Сведения о ТС', [['vehicle_plate', 'Госномер'], ['vehicle_model', 'Марка'], ['trailer_plate', 'Прицеп: госномер']]],
    ['Приём груза', [['loading_address', 'Адрес погрузки'], ['loading_date', 'Заявленные дата и время подачи ТС']]]
  ];
  function konturHtml(c) {
    var f = c.facts || {}, any = false;
    var h = KONTUR.map(function (sec) {
      var rows = sec[1].filter(function (x) { return f[x[0]] && f[x[0]].value; }); if (!rows.length) return '';
      any = true; return '<div class="ea-kt"><b>' + esc(sec[0]) + '</b>' + rows.map(function (x) { var v = String(f[x[0]].value); return '<div class="ea-kr"><span>' + esc(x[1]) + '</span><code>' + esc(v) + '</code><button type="button" class="ea-kc" data-kcopy="' + esc(v) + '" aria-label="Скопировать">Копировать</button></div>'; }).join('') + '</div>';
    }).join('');
    return '<section class="ea-card ea-kontur"><h4>Для Контур.Логистики</h4>' + (any ? '<p class="cx-mut cx-small">По разделам редактора Контура — нажмите «Копировать» и вставьте в нужное поле.</p>' + h : '<p class="cx-mut cx-small">Загрузите документы — здесь появятся данные по разделам редактора Контура, чтобы не набирать их вручную.</p>') + '<p class="cx-mut cx-small">Чтобы сайт собирал готовый XML для кнопки «Загрузить XML» в Контуре, пришлите Claude по одному XML-файлу заявки, поручения и накладной, выгруженному из Контура.</p></section>';
  }
  function whoHtml(w) {
    if (!w || !w.we) return '<section class="ea-who empty"><p>Выберите выше, кто вы в этой перевозке, — покажу, кто есть кто и кто кому что отправляет.</p></section>';
    return '<section class="ea-who"><div class="ea-wh"><h3>Кто есть кто</h3>' + (w.role && w.role !== '—' ? '<p class="ea-kontur">В Контур.Логистике слева: роль <b>' + esc(w.role) + '</b>, компания <b>' + esc(w.company || '—') + '</b></p>' : '<p class="ea-kontur">В ЭТрН вы не участвуете — только подписываете поручение клиента</p>') + '</div>'
      + '<div class="ea-parties">' + w.parties.map(function (p) { return '<div class="ea-party' + (p.mine ? ' mine' : '') + (p.empty ? ' none' : '') + '"><small>' + esc(p.role) + (p.mine ? ' · вы' : '') + '</small><b>' + esc(p.name) + '</b></div>'; }).join('') + '</div>'
      + '<div class="ea-flows">' + w.flows.map(function (f) { return '<div class="ea-flow' + (f.mine ? ' mine' : '') + '"><b>' + esc(f.doc) + '</b><span class="ea-path">' + esc(f.from) + '<i aria-hidden="true">→</i>' + esc(f.to) + '</span><small>' + esc(f.how) + '</small><em class="ea-chip ' + (f.mine ? 'g' : '') + '">' + (f.mine ? 'делаете вы' : 'не вы') + '</em></div>'; }).join('') + '</div></section>';
  }
  function finalHtml(v) {
    var f = v.final, li = function (a, fn) { return a.length ? '<ul>' + a.map(fn).join('') + '</ul>' : '<p class="cx-mut">—</p>'; };
    return '<article class="ea-step ea-final"><div class="ea-sh"><div><small>Итоговая проверка</small><h3>Комплект документов</h3></div></div>'
      + '<div class="ea-fgrid"><section><h4>Нужны</h4>' + li(f.required, function (x) { return '<li>' + esc(x) + '</li>'; }) + '</section>'
      + '<section><h4>Получены</h4>' + li(f.received, function (x) { return '<li>' + esc(x.type) + ': ' + esc(x.name) + (x.checked ? ' <em class="ea-chip g">проверен</em>' : '') + '</li>'; }) + '</section>'
      + '<section><h4>Подтверждённые сведения</h4>' + li(f.confirmed, function (x) { return '<li>' + esc(x.label) + ': ' + esc(x.value) + '</li>'; }) + '</section>'
      + '<section><h4>Не хватает</h4>' + li(f.missing, function (x) { return '<li>' + esc(x.label) + '</li>'; }) + '</section>'
      + '<section><h4>Юридические вопросы на проверку</h4>' + li(f.legal, function (x) { return '<li><b>' + esc(x.title) + '</b> — ' + esc(x.basis) + '</li>'; }) + '</section>'
      + '<section><h4>Не выполнено</h4>' + li(f.open, function (x) { return '<li>' + esc(x) + '</li>'; }) + '</section>'
      + (f.conflicts.length ? '<section><h4>Расхождения между файлами</h4>' + li(f.conflicts, function (x) { return '<li>' + esc(x.label) + ': ' + esc(x.value) + ' — в других: ' + x.others.map(function (o) { return esc(o.value) + ' (' + esc(o.file) + ')'; }).join(', ') + '</li>'; }) + '</section>' : '') + '</div>'
      + '<p class="ea-hint">Это рабочий чек-лист для подготовки. Он не является электронным перевозочным документом: ЭТрН, ЭЗЗ, ЭПЭ и ЭЭР оформляются и подписываются у оператора ЭПД.</p>'
      + '<div class="ea-act"><button type="button" class="cx-btn ghost" data-a="print">Печать / PDF</button><a class="cx-btn ghost" href="/api/etrn/cases/' + esc(v.case.id) + '/export.docx">Скачать Word</a><a class="cx-btn ghost" href="/api/etrn/cases/' + esc(v.case.id) + '/export.xlsx">Скачать Excel</a></div></article>';
  }

  // ---------- действия ----------
  function step(action, extra) {
    var s = cur.steps.find(function (x) { return x.current; }); if (!s) return;
    return api('/api/etrn/cases/' + cur.case.id + '/steps/' + s.id, { method: 'POST', body: Object.assign({ action: action }, extra || {}) })
      .then(function (r) { cur = r; helpText = ''; draw(); })
      .catch(function (e) {
        if (/Закрыть всё равно/.test(e.message)) return K.confirm(e.message, 'Закрыть').then(function (ok) { if (ok) step(action, Object.assign({}, extra, { force: true })); });
        toast(e.message, 'err');
      });
  }
  function saveFills() {
    var items = $$('[data-fill]', root).filter(function (i) { return i.value.trim(); }).map(function (i) { return { key: i.dataset.fill, value: i.value.trim() }; });
    return items.length ? api('/api/etrn/cases/' + cur.case.id + '/facts', { method: 'PUT', body: { items: items } }).then(function (r) { cur = r; }) : Promise.resolve();
  }
  document.addEventListener('click', function (e) {
    if (!root || !root.contains(e.target)) return;
    var kc = e.target.closest('[data-kcopy]'); if (kc) { try { navigator.clipboard.writeText(kc.getAttribute('data-kcopy')).then(function () { kc.textContent = 'Скопировано'; setTimeout(function () { kc.textContent = 'Копировать'; }, 1400); }); } catch (er) { toast('Выделите и скопируйте вручную', 'err'); } return; }
    var cp = e.target.closest('[data-tplcopy]'); if (cp) { var pre = cp.parentNode.querySelector('.ea-tpl'); try { navigator.clipboard.writeText(pre.textContent).then(function () { toast('Письмо скопировано'); }); } catch (er) { toast('Выделите текст и скопируйте', 'err'); } return; }
    var cb = e.target.closest('[data-myco],[data-cco],[data-cwe]');
    if (cb) {
      if (cb.hasAttribute('data-myco')) { lsSet('ioma.etrnOrg', cb.getAttribute('data-myco')); return list(); }
      if (cb.hasAttribute('data-cco')) { var co = COS.find(function (x) { return x.name === cb.getAttribute('data-cco'); }); if (!co) return; lsSet('ioma.etrnOrg', co.name); return api('/api/etrn/cases/' + cur.case.id, { method: 'PATCH', body: { org: co.name, orgInn: co.inn } }).then(function (r) { cur = r; draw(); }); }
      return api('/api/etrn/cases/' + cur.case.id + '/answers', { method: 'PUT', body: { we: cb.getAttribute('data-cwe') } }).then(function (r) { cur = r; draw(); }).catch(function (er) { toast(er.message, 'err'); });
    }
    var t = e.target.closest('[data-a],[data-open],[data-f],[data-done],[data-help],[data-skip],[data-confirm],[data-edit],[data-reopen],[data-add-text]'); if (!t) return;
    if (t.hasAttribute('data-add-text')) { var area = $('[data-case-text]', root), kind = $('[data-case-text-kind]', root), value = area && area.value.trim(); if (!value) { toast('Вставь текст сообщения', 'err'); return; } var knd = kind ? kind.value : 'note'; var fname = knd === 'epe' ? 'Поручение экспедитору от клиента.txt' : (knd === 'other' ? 'Дополнительные сведения.txt' : 'Сообщение коллеги или клиента.txt'); return addFiles([new File([value], fname, { type: 'text/plain' })]).then(function () { if (area) area.value = ''; }); }
    var a = t.dataset.a;
    if (a === 'cos') return editCos();
    if (a === 'new') return create();
    if (a === 'back') { cur = null; return list(); }
    if (t.dataset.f) { filter = t.dataset.f; return list(); }
    if (t.dataset.open) { helpText = ''; return open(t.dataset.open); }
    if (a === 'final') { var w = window.open('', '_blank'); if (!w) return; w.document.write('<!doctype html><meta charset="utf-8"><title>' + esc(cur.case.number) + '</title><link rel="stylesheet" href="/crm.css"><body class="ea-print"><div class="ea">' + finalHtml(cur) + '</div></body>'); w.document.close(); return; }
    if (a === 'print') return window.print();
    if (a === 'finish' || a === 'reopen') return api('/api/etrn/cases/' + cur.case.id, { method: 'PATCH', body: { status: a === 'finish' ? 'done' : 'active' } }).then(function (r) { cur = r; draw(); toast(a === 'finish' ? 'Оформление завершено' : 'Снова в работе'); });
    if (t.hasAttribute('data-done')) return K.guard(t, function () { return saveFills().then(function () { return step('done'); }); });
    if (t.hasAttribute('data-help')) return K.guard(t, function () { var s = cur.steps.find(function (x) { return x.current; }); return api('/api/etrn/cases/' + cur.case.id + '/ask', { method: 'POST', body: { step: s && s.id } }).then(function (r) { cur = r; helpText = r.answer; draw(); var h = $('.ea-help', root); if (h) h.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }); });
    if (t.hasAttribute('data-skip')) return K.prompt('Пропустить шаг', 'Почему пропускаем?', '').then(function (r) { if (r) step('skip', { reason: r }); });
    if (t.dataset.confirm) return api('/api/etrn/cases/' + cur.case.id + '/facts', { method: 'PUT', body: { key: t.dataset.confirm, confirm: true } }).then(function (r) { cur = r; draw(); });
    if (t.dataset.edit) { var k = t.dataset.edit, f = cur.case.facts[k] || {}; return K.prompt('Исправить', f.label || k, String(f.value || '')).then(function (v) { if (v == null) return; return api('/api/etrn/cases/' + cur.case.id + '/facts', { method: 'PUT', body: { key: k, value: v } }).then(function (r) { cur = r; draw(); }); }); }
    if (t.dataset.reopen) return api('/api/etrn/cases/' + cur.case.id + '/steps/' + t.dataset.reopen, { method: 'POST', body: { action: 'reopen' } }).then(function (r) { cur = r; draw(); });
  });
  document.addEventListener('change', function (e) {
    if (!root || !root.contains(e.target) || !cur) return;
    var t = e.target;
    if (t.dataset.ans) { var b = {}; b[t.dataset.ans] = t.value; return api('/api/etrn/cases/' + cur.case.id + '/answers', { method: 'PUT', body: b }).then(function (r) { cur = r; draw(); }).catch(function (er) { toast(er.message, 'err'); }); }
    if (t.dataset.ftype) return api('/api/etrn/cases/' + cur.case.id + '/files/' + t.dataset.ftype, { method: 'PATCH', body: { type: t.value } }).then(function (r) { cur = r; draw(); });
    if (t.dataset.fchk) return api('/api/etrn/cases/' + cur.case.id + '/files/' + t.dataset.fchk, { method: 'PATCH', body: { checked: t.checked } }).then(function (r) { cur = r; draw(); });
    if (t.hasAttribute('data-files2')) return addFiles(Array.prototype.slice.call(t.files));
  });
  document.addEventListener('submit', function (e) {
    if (!root || !root.contains(e.target) || !e.target.hasAttribute('data-ask')) return;
    e.preventDefault(); var q = e.target.q.value.trim(); if (!q) return;
    var btn = e.target.querySelector('button'); K.guard(btn, function () { return api('/api/etrn/cases/' + cur.case.id + '/ask', { method: 'POST', body: { q: q } }).then(function (r) { cur = r; helpText = r.answer; draw(); }); });
  });
})();

window.IOMA_ETRNA.render();
