/* IOMASTAVKA — рабочие инструменты по контейнерам (только администратор и сотрудники):
   «Грузы» → дислокация от агента; «Тарифы» → сравнение ставок агентов; «Безопасность» → резервная копия. */
(function () {
  'use strict';
  var K = function () { return window.CX; };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var fmt = function (v) { return Number(v || 0).toLocaleString('ru-RU', { maximumFractionDigits: 2 }); };
  var MODES = [['', 'Любой'], ['rail', 'ЖД'], ['auto', 'Авто'], ['sea', 'Море'], ['air', 'Авиа'], ['multimodal', 'Море + ЖД']];
  var BASIS = { container: 'за контейнер', weight: 'за кг', volume: 'за м³', shipment: 'за партию / машину' };

  // ---------- Грузы: дислокация ----------
  function ships() {
    var list = document.getElementById('v3shipsList'); if (!list || document.getElementById('opsDisloc') || !K()) return;
    var box = document.createElement('section'); box.id = 'opsDisloc'; box.className = 'k ops-dl';
    box.innerHTML = '<div class="ops-dlh"><div><b>Дислокация от агента</b><p>Вставьте письмо или таблицу агента. Сайт найдёт контейнеры (по полю «Контейнер или рейс» в грузе), обновит километры и срок прибытия. Клиенту напишет сам: когда контейнер подойдёт и когда прибудет. То же можно переслать боту в Telegram или роботу на сайте.</p></div></div>'
      + '<textarea rows="4" data-dl placeholder="TGHU1234567  ст. Тайшет  17.11.2026  осталось 4 120 км"></textarea>'
      + '<div class="ops-dlb"><button type="button" class="calculate" data-dlgo>Обновить грузы</button><button type="button" class="v3c-link" data-dlst>Проверить хранение сейчас</button><button type="button" class="v3c-link" data-dlcfg>Настройки</button></div>'
      + '<div class="ops-dlr" data-dlr hidden></div><div class="ops-cfg" data-cfg hidden></div>';
    list.parentNode.insertBefore(box, list);
    var out = box.querySelector('[data-dlr]');
    box.querySelector('[data-dlgo]').onclick = function () {
      var t = box.querySelector('[data-dl]').value.trim(); if (!t) return K().toast('Вставьте текст дислокации', 'err');
      var b = this; K().guard(b, function () { return K().api('/api/ops/disloc', { method: 'POST', body: { text: t } }).then(function (r) { out.hidden = false; out.innerHTML = (r.report || []).map(function (l) { return '<p>' + esc(l) + '</p>'; }).join(''); if (r.ok) { box.querySelector('[data-dl]').value = ''; if (window.IOMA_PORTAL && window.IOMA_PORTAL.loadShips) window.IOMA_PORTAL.loadShips(); } }); });
    };
    box.querySelector('[data-dlst]').onclick = function () {
      var b = this; K().guard(b, function () { return K().api('/api/ops/storage/check', { method: 'POST' }).then(function (r) { out.hidden = false; out.innerHTML = r.sent && r.sent.length ? r.sent.map(function (l) { return '<p>' + esc(l) + '</p>'; }).join('') : '<p>Напоминать некому: нет контейнеров, у которых заканчивается бесплатное хранение или идёт простой.</p>'; }); });
    };
    box.querySelector('[data-dlcfg]').onclick = function () {
      var c = box.querySelector('[data-cfg]'); if (!c.hidden) { c.hidden = true; return; }
      K().api('/api/ops/cfg').then(function (r) { var g = r.cfg; c.hidden = false;
        c.innerHTML = '<label class="crm-f"><span>«Подходит» — когда осталось, км</span><input type="number" min="100" name="nearKm" value="' + g.nearKm + '"></label><label class="crm-f"><span>Поезд проходит в сутки, км — от</span><input type="number" min="100" name="kmDayMin" value="' + g.kmDayMin + '"></label><label class="crm-f"><span>до</span><input type="number" min="100" name="kmDayMax" value="' + g.kmDayMax + '"></label><button type="button" class="cx-btn" data-cfgsave>Сохранить</button>';
        c.querySelector('[data-cfgsave]').onclick = function () { var b = {}; ['nearKm', 'kmDayMin', 'kmDayMax'].forEach(function (k) { b[k] = c.querySelector('[name=' + k + ']').value; }); K().api('/api/ops/cfg', { method: 'PUT', body: b }).then(function () { K().toast('Сохранено'); c.hidden = true; }); };
      });
    };
  }

  // ---------- Тарифы: сравнение ставок агентов ----------
  function tariffs(box) {
    if (!box || box.querySelector('.ops-cmp') || !K()) return;
    var el = document.createElement('section'); el.className = 'k ops-cmp';
    el.innerHTML = '<b class="v3c-title">Сравнение ставок агентов</b><p class="v3p-hint">Все ставки из КП агентов по маршруту: лучшая среди действующих выделена, просроченные — серым. За 3 дня до окончания срока ставки придёт напоминание в Telegram.</p>'
      + '<div class="ops-cmpf"><label class="crm-f"><span>Откуда</span><input data-cf="from" placeholder="Шанхай"></label><label class="crm-f"><span>Куда</span><input data-cf="to" placeholder="Москва"></label><label class="crm-f"><span>Транспорт</span><select data-cf="mode">' + MODES.map(function (m) { return '<option value="' + m[0] + '">' + m[1] + '</option>'; }).join('') + '</select></label><button type="button" class="calculate" data-cmpgo>Сравнить</button></div><div data-cmpr></div>';
    box.insertBefore(el, box.firstChild);
    var res = el.querySelector('[data-cmpr]');
    var go = function () {
      var q = ['from', 'to', 'mode'].map(function (k) { return k + '=' + encodeURIComponent(el.querySelector('[data-cf=' + k + ']').value.trim()); }).join('&');
      res.innerHTML = '<p class="v3p-muted">Ищу…</p>';
      K().api('/api/ops/rates/compare?' + q).then(function (r) {
        if (!r.groups.length) { res.innerHTML = '<p class="v3p-muted">По этому маршруту ставок нет. Пришлите КП агента роботу — ставки появятся здесь.</p>'; return; }
        res.innerHTML = r.groups.map(function (g) {
          return '<div class="ops-g"><h4>' + esc(BASIS[g.basis] || g.basis) + (g.container ? ' · ' + esc(g.container) : '') + ' · ' + esc(g.currency) + '</h4><div class="ops-t"><div class="ops-tr ops-th"><span>Агент</span><span>Маршрут</span><span>Ставка</span><span>Срок</span><span>Действует до</span></div>'
            + g.items.map(function (t) { return '<div class="ops-tr' + (t.best ? ' best' : '') + (t.expired ? ' old' : '') + '"><span>' + esc(t.company) + (t.best ? ' <em>лучшая</em>' : '') + '</span><span>' + esc((t.from || '…') + ' → ' + (t.to || '…')) + (t.incoterms ? ' · ' + esc(t.incoterms) : '') + '</span><b>' + fmt(t.rate) + ' ' + esc(t.currency) + '</b><span>' + esc(t.transitDays ? t.transitDays + ' дн.' : '—') + '</span><span>' + (t.validUntil ? esc(t.validUntil.split('-').reverse().join('.')) + (t.expired ? ' · истекла' : t.daysLeft <= 3 ? ' · через ' + t.daysLeft + ' дн.' : '') : 'не указан') + '</span></div>'; }).join('') + '</div></div>';
        }).join('');
      }).catch(function (e) { res.innerHTML = '<p class="v3p-err">' + esc(e.message) + '</p>'; });
    };
    el.querySelector('[data-cmpgo]').onclick = go;
    el.querySelectorAll('[data-cf]').forEach(function (i) { i.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } }); });
  }

  // ---------- Безопасность: резервная копия ----------
  function backup(box) {
    if (!box || box.querySelector('.ops-bk') || !K()) return;
    var el = document.createElement('section'); el.className = 'k cx-2fa ops-bk';
    el.innerHTML = '<h3>Резервная копия</h3><p class="cx-mut">Каждый день около 3:00 по Москве сайт присылает в ваш Telegram файл со всеми данными: сделки, клиенты, грузы, агенты, ставки, настройки (и на почту, если она подключена). Храните эти файлы — из них можно восстановить сайт.</p>'
      + '<div class="cx-2fa-row"><button type="button" class="cx-btn" data-bkdl>Скачать копию сейчас</button><button type="button" class="cx-btn ghost" data-bknow>Отправить в Telegram сейчас</button></div>';
    box.appendChild(el);
    // полная копия базы — после повторного ввода пароля администратора (защита от выгрузки чужими руками)
    el.querySelector('[data-bkdl]').onclick = function () {
      var md = K().modal('Скачать полную копию', '<form class="cx-f" data-bkf><p class="cx-mut">В копии все данные сайта. Подтвердите пароль администратора.</p><label>Пароль<input type="password" name="pw" autocomplete="current-password" required></label><p class="cx-mut" data-bkm></p></form>',
        '<button type="button" class="cx-btn ghost" data-cx="close">Отмена</button><button type="button" class="cx-btn primary" data-bkgo>Скачать</button>');
      var go = function () {
        var pw = md.el.querySelector('[name=pw]').value, m = md.el.querySelector('[data-bkm]');
        K().api('/api/ops/backup/pass', { method: 'POST', body: { password: pw } }).then(function (r) { md.close(); var a = document.createElement('a'); a.href = '/api/ops/backup.json.gz?t=' + encodeURIComponent(r.t); a.download = ''; document.body.appendChild(a); a.click(); a.remove(); })
          .catch(function (x) { m.textContent = x.message || 'Не вышло'; });
      };
      md.el.querySelector('[data-bkgo]').onclick = go;
      md.el.querySelector('[data-bkf]').addEventListener('submit', function (e) { e.preventDefault(); go(); });
    };
    el.querySelector('[data-bknow]').onclick = function () { var b = this; K().guard(b, function () { return K().api('/api/ops/backup', { method: 'POST' }).then(function (r) { var s = r.result || {}; K().toast(s.sent && s.sent.length ? 'Отправлено: ' + s.sent.join(', ') : 'Не отправилось — проверьте, что Telegram администратора подключён', s.sent && s.sent.length ? '' : 'err'); }); }); };
  }

  // ---------- Безопасность: «сторож» — перебор, массовый сбор, служебные файлы ----------
  var KIND = { block: 'Ограничен адрес', unblock: 'Блокировка снята', probe: 'Искали служебные файлы', suspect: 'Похоже на перебор', rate: 'Слишком часто', export: 'Выгрузка', 'backup-deny': 'Неверный пароль при скачивании копии' };
  function sentinel(box) {
    if (!box || box.querySelector('.ops-sent') || !K()) return;
    var el = document.createElement('section'); el.className = 'k cx-2fa ops-sent'; box.appendChild(el);
    function esc(x) { return String(x == null ? '' : x).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function draw() {
      K().api('/api/security/sentinel').then(function (r) {
        var bl = r.blocked || [], ev = (r.events || []).slice(0, 25);
        el.innerHTML = '<h3>Сторож</h3><p class="cx-mut">Замечает перебор номеров, массовый сбор данных и поиск служебных файлов; такие адреса временно ограничиваются, вам приходит сообщение в Telegram. Выгрузки записываются сюда же.</p>'
          + (bl.length ? '<table class="cx-t"><thead><tr><th>Адрес</th><th>Причина</th><th>До</th><th></th></tr></thead><tbody>' + bl.map(function (b) { return '<tr><td>' + esc(b.ip) + '</td><td>' + esc(b.why) + '</td><td>' + new Date(b.until).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) + '</td><td><button type="button" class="cx-btn ghost" data-unb="' + esc(b.ip) + '">Снять</button></td></tr>'; }).join('') + '</tbody></table>' : '<p>Сейчас никто не ограничен.</p>')
          + (ev.length ? '<details><summary>Последние события (' + ev.length + ')</summary><table class="cx-t"><tbody>' + ev.map(function (e) { return '<tr><td>' + new Date(e.at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + '</td><td>' + esc(KIND[e.kind] || e.kind) + '</td><td>' + esc(e.ip || e.who || '') + '</td><td>' + esc(e.why || e.path || '') + (e.kb ? ' · ' + e.kb + ' КБ' : '') + '</td></tr>'; }).join('') + '</tbody></table></details>' : '');
        Array.prototype.forEach.call(el.querySelectorAll('[data-unb]'), function (b) { b.onclick = function () { K().api('/api/security/unblock', { method: 'POST', body: { ip: b.getAttribute('data-unb') } }).then(draw).catch(function (x) { K().toast(x.message); }); }; });
      }).catch(function () { el.innerHTML = '<h3>Сторож</h3><p class="cx-mut">Не удалось загрузить события.</p>'; });
    }
    draw();
  }
  var _bk = backup; backup = function (box) { _bk(box); sentinel(box); };

  window.IOMA_OPS = { ships: ships, tariffs: tariffs, backup: backup, sentinel: sentinel };
})();
