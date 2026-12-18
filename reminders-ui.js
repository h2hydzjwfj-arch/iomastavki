/* IOMASTAVKA — напоминания администратору: всплывающее окно на сайте.
   Плюс раздел «Напоминания и входящие для Claude» во вкладке «Безопасность». Видно только администратору. */
(function () {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function isAdmin() { return /\brole-admin\b/.test(document.body.className); }
  function api(url, opt) {
    opt = opt || {}; var o = { method: opt.method || 'GET', credentials: 'same-origin', headers: {} };
    if (opt.body instanceof FormData) o.body = opt.body; else if (opt.body) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(opt.body); }
    return fetch(url, o).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok || d.ok === false) throw new Error(d.error || 'Ошибка ' + r.status); return d; }); });
  }
  function toast(m) { if (window.CX && window.CX.toast) window.CX.toast(m); else if (window.__v3toast) window.__v3toast(m); }
  var css = '.rm-wrap{position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.28);display:flex;align-items:flex-end;justify-content:flex-end;padding:20px}'
    + '.rm-box{background:var(--ui-panel);color:var(--ui-ink);width:min(420px,100%);border-radius:14px;padding:22px 22px 16px;box-shadow:0 12px 40px rgba(0,0,0,.18);border-top:4px solid var(--ui-action,#1946a0);font:15px/1.45 inherit}'
    + '.rm-box *{box-sizing:border-box}.rm-btn.rm-main{background:var(--ui-action,#1946a0);color:#fff;border-color:var(--ui-action,#1946a0);border-radius:10px;padding:8px 14px}.rm-hi{margin:0 0 4px;color:var(--ui-accent);font-weight:600}.rm-box h3{margin:0 0 8px;font-size:19px;line-height:1.25}.rm-tx{margin:0 0 16px;color:var(--ui-muted)}'
    + '.rm-file{display:block;cursor:pointer;margin-bottom:12px}.rm-file input{position:absolute;opacity:0;width:1px;height:1px}'
    + '.rm-file span,.rm-main{display:block;width:100%;text-align:center;background:var(--ui-action,#1946a0);color:#fff;border:0;border-radius:10px;padding:11px 14px;font:600 15px inherit;cursor:pointer}'
    + '.rm-file:focus-within span{outline:2px solid var(--ui-focus);outline-offset:2px}'
    + '.rm-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:4px 0 10px}.rm-row>span{width:100%;color:var(--ui-muted);font-size:13px}'
    + '.rm-btn{background:var(--ui-panel);color:var(--ui-ink);border:1px solid var(--ui-line);border-radius:999px;padding:6px 12px;font:14px inherit;cursor:pointer}.rm-btn:hover{border-color:var(--ui-action,#1946a0)}'
    + '.rm-pick[hidden]{display:none!important}.rm-pick{display:flex;gap:8px;margin-bottom:10px}.rm-pick input{flex:1;border:1px solid var(--ui-line);border-radius:10px;padding:8px}.rm-pick .rm-main{width:auto}'
    + '.rm-off{background:none;border:0;color:var(--ui-muted);font:13px inherit;cursor:pointer;padding:4px 0;text-decoration:underline}'
    + '.rm-add{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0 12px}.rm-add input{flex:1 1 200px;border:1px solid var(--ui-line);border-radius:10px;padding:8px 10px}'
    + '.rm-it{display:flex;align-items:center;gap:8px;padding:8px 0;border-top:1px solid var(--ui-line)}.rm-it>div{flex:1;min-width:0}.rm-it b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rm-it .cx-mut{font-size:13px}'
    + '@media(max-width:560px){.rm-wrap{padding:10px;align-items:flex-end;justify-content:center}}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  var shown = {}, open = false;
  function when(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); }
  function localInput(ms) { var d = new Date(ms), p = function (n) { return String(n).padStart(2, '0'); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()); }

  function popup(name, r) {
    open = true; shown[r.id] = 1;
    var w = document.createElement('div'); w.className = 'rm-wrap';
    var xml = r.kind === 'xml';
    w.innerHTML = '<div class="rm-box" role="dialog" aria-modal="true" aria-labelledby="rmT">'
      + '<p class="rm-hi">' + esc(name) + ', напоминаю</p>'
      + '<h3 id="rmT">' + esc(r.title) + '</h3>'
      + (r.text ? '<p class="rm-tx">' + esc(r.text) + '</p>' : '')
      + (xml ? '<label class="rm-file"><input type="file" accept=".xml,.zip,.pdf,application/xml,application/zip"><span>Нашёл файл — прислать</span></label>' : '<button type="button" class="rm-btn rm-main" data-a="done">Готово</button>')
      + '<div class="rm-row"><span>Напомнить</span>'
      + '<button type="button" class="rm-btn" data-m="180">через 3 часа</button>'
      + '<button type="button" class="rm-btn" data-m="1440">завтра</button>'
      + '<button type="button" class="rm-btn" data-m="10080">через неделю</button>'
      + '<button type="button" class="rm-btn" data-pick>в другое время…</button></div>'
      + '<div class="rm-pick" hidden><input type="datetime-local"><button type="button" class="rm-btn rm-main" data-set>Напомнить</button></div>'
      + '<button type="button" class="rm-off" data-a="off">Больше не напоминать</button>'
      + '</div>';
    document.body.appendChild(w);
    var close = function () { w.remove(); open = false; setTimeout(check, 800); };
    var send = function (body, msg) { api('/api/reminders/' + encodeURIComponent(r.id), { method: 'POST', body: body }).then(function () { toast(msg); close(); }).catch(function (e) { toast(e.message); }); };
    w.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) { if (e.target === w) send({ action: 'snooze', minutes: 180 }, 'Напомню через 3 часа'); return; }
      if (b.dataset.m) send({ action: 'snooze', minutes: +b.dataset.m }, 'Напомню ' + b.textContent);
      else if (b.dataset.a === 'done') send({ action: 'done' }, 'Отмечено как сделанное');
      else if (b.dataset.a === 'off') send({ action: 'off' }, 'Больше не напомню. Включить снова — во вкладке «Безопасность»');
      else if ('pick' in b.dataset) { var p = w.querySelector('.rm-pick'); p.hidden = false; var i = p.querySelector('input'); i.value = localInput(Date.now() + 864e5); i.min = localInput(Date.now()); i.focus(); }
      else if ('set' in b.dataset) { var v = w.querySelector('.rm-pick input').value; if (!v) return; send({ action: 'snooze', until: new Date(v).toISOString() }, 'Напомню ' + when(new Date(v).toISOString())); }
    });
    var fi = w.querySelector('input[type=file]');
    if (fi) fi.addEventListener('change', function () {
      var f = fi.files[0]; if (!f) return; var fd = new FormData(); fd.append('file', f); fd.append('reminder', r.id);
      api('/api/claude/inbox', { method: 'POST', body: fd }).then(function () { toast('Файл сохранён. Напиши Claude «посмотри входящие» — разберём вместе'); close(); }).catch(function (e) { toast(e.message); });
    });
    var first = w.querySelector('.rm-file span, .rm-main'); if (first && first.focus) first.focus();
  }

  function check() {
    if (open || !isAdmin() || document.hidden) return;
    api('/api/reminders/due').then(function (d) { var r = (d.items || []).filter(function (x) { return !shown[x.id]; })[0]; if (r) popup(d.name || 'Рома', r); }).catch(function () {});
  }

  // ---------- раздел во вкладке «Безопасность» ----------
  function panel(box) {
    if (!box || box.querySelector('#rmPanel')) return;
    var s = document.createElement('section'); s.className = 'k'; s.id = 'rmPanel';
    s.innerHTML = '<h3>Напоминания</h3><p class="cx-mut">Всплывают на сайте и приходят в Telegram в назначенное время.</p>'
      + '<form class="rm-add"><input name="title" maxlength="140" placeholder="О чём напомнить" required><input name="at" type="datetime-local" required><button class="cx-btn primary">Добавить</button></form>'
      + '<div class="rm-list"></div>'
      + '<h3>Входящие для Claude</h3><p class="cx-mut">Файлы, которые ты присылал боту и помощнику. Хранится только текст, в базе сайта, не в GitHub. Чтобы разобрать, напиши Claude: «посмотри входящие».</p><div class="rm-in"></div>';
    box.appendChild(s);
    var f = s.querySelector('form'); f.at.value = localInput(Date.now() + 864e5);
    f.addEventListener('submit', function (e) { e.preventDefault(); api('/api/reminders', { method: 'POST', body: { title: f.title.value, at: new Date(f.at.value).toISOString() } }).then(function () { f.title.value = ''; toast('Напоминание добавлено'); load(); }).catch(function (x) { toast(x.message); }); });
    var ST = { active: 'ждёт', done: 'сделано', off: 'выключено' };
    function load() {
      api('/api/reminders').then(function (d) {
        s.querySelector('.rm-list').innerHTML = (d.items || []).length ? d.items.map(function (r) {
          return '<div class="rm-it" data-id="' + esc(r.id) + '"><div><b>' + esc(r.title) + '</b><span class="cx-mut">' + (r.status === 'active' ? 'напомню ' + when(r.nextAt) : ST[r.status] || r.status) + '</span></div>'
            + (r.status === 'active' ? '<button type="button" class="cx-btn" data-x="done">Готово</button><button type="button" class="cx-btn" data-x="off">Выключить</button>' : '<button type="button" class="cx-btn" data-x="on">Напомнить сейчас</button>') + '</div>';
        }).join('') : '<p class="cx-mut">Напоминаний нет.</p>';
      }).catch(function () {});
      api('/api/claude/inbox').then(function (d) {
        s.querySelector('.rm-in').innerHTML = (d.items || []).length ? d.items.map(function (x) {
          return '<div class="rm-it" data-in="' + esc(x.id) + '"><div><b>' + esc(x.name) + '</b><span class="cx-mut">' + when(x.at) + ' · ' + (x.from === 'telegram' ? 'из бота' : 'с сайта') + (x.chars ? '' : ' · текст не прочитан') + '</span></div><button type="button" class="cx-btn" data-del>Удалить</button></div>';
        }).join('') : '<p class="cx-mut">Пока пусто.</p>';
      }).catch(function () {});
    }
    s.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return; var it = b.closest('.rm-it'); if (!it) return;
      if (b.dataset.x) api('/api/reminders/' + encodeURIComponent(it.dataset.id), { method: 'POST', body: { action: b.dataset.x } }).then(function () { if (b.dataset.x === 'on') { shown = {}; setTimeout(check, 300); } load(); });
      if ('del' in b.dataset) api('/api/claude/inbox/' + encodeURIComponent(it.dataset.in), { method: 'DELETE' }).then(load);
    });
    load();
  }
  window.IOMA_REM = { panel: panel, check: check };

  setTimeout(check, 4000);
  setInterval(check, 10 * 60e3);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
  var wasAdmin = false;
  new MutationObserver(function () { var a = isAdmin(); if (a && !wasAdmin) setTimeout(check, 1500); wasAdmin = a; }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
})();
