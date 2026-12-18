/* IOMASTAVKA — окно «Таможенные платежи»: код ТН ВЭД + инвойс, фрахт и страхование в своих валютах → итог.
   Формула владельца: ТС = инвойс + фрахт + страхование; пошлина X = ТС × ставка; НДС Y = (ТС + X) × НДС; сбор Z — по шкале от инвойса.
   Таможенные платежи = X + Y + Z, в валюте инвойса и в рублях по курсу ЦБ. Ставки — из справочника ТН ВЭД (сервер). */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var root = $('#customsView'); if (!root) return;
  var CUR = [['CNY', '¥ CNY'], ['USD', '$ USD'], ['EUR', '€ EUR'], ['RUB', '₽ RUB']];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function num(v) { var x = Number(String(v == null ? '' : v).replace(/[\s ]/g, '').replace(',', '.')); return isFinite(x) ? x : 0; }
  function fmt(n, d) { d = d == null ? 2 : d; return Number(n).toLocaleString('ru-RU', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function sel(id, v) { return '<select id="' + id + '" aria-label="Валюта">' + CUR.map(function (c) { return '<option value="' + c[0] + '"' + (c[0] === v ? ' selected' : '') + '>' + c[1] + '</option>'; }).join('') + '</select>'; }
  function money(id, label, hint, cur) { return '<label class="dt-f"><span>' + label + (hint ? ' <small>' + hint + '</small>' : '') + '</span><span class="dt-pair"><input id="' + id + '" inputmode="decimal" autocomplete="off" placeholder="0">' + sel(id + 'Cur', cur) + '</span></label>'; }
  function plain(id, label, ph) { return '<label class="dt-f"><span>' + label + '</span><input id="' + id + '" inputmode="decimal" autocomplete="off" placeholder="' + ph + '"></label>'; }

  // ---------- форма: ровная сетка, у каждой суммы — своя валюта
  var shell = $('.customs-shell', root);
  ['.customs-head :is(h1,h2)', '.customs-head p', '.customs-head .eyebrow'].forEach(function (q) { var e = $(q, root); if (e) e.removeAttribute('data-i18n'); });
  $('.customs-head :is(h1,h2)', root).textContent = 'Таможенные платежи';
  $('.customs-head p', root).textContent = 'Код ТН ВЭД, инвойс, фрахт и страхование — в любых валютах. Пошлину, НДС и сбор посчитаю сам, итог — в валюте инвойса и в рублях.';
  var oldCalc = $('.customs-calc', root); if (oldCalc) oldCalc.remove();
  var form = $('.customs-form', root);
  form.innerHTML = '<label class="dt-f dt-code"><span>Код ТН ВЭД</span><input id="customsCode" inputmode="numeric" maxlength="13" placeholder="10 цифр, например 9021101000"></label>' +
    '<div class="dt-grid">' + money('customsValue', 'Инвойс', '', 'CNY') + money('customsFreight', 'Фрахт', '', 'USD') + money('customsIns', 'Страхование', 'если есть', 'CNY') +
    plain('customsWeight', 'Вес нетто, кг', 'для ставок «€/кг»') + plain('customsQty', 'Количество / площадь', 'шт, пары, л, м²') + '</div>' +
    '<button id="customsCheck" class="calculate" type="button">Рассчитать</button>';
  var out = $('#customsReport', root), status = $('#customsStatus', root);
  var seq = 0, timer = 0;

  function shortName(levels) {
    var lv = (levels || []).filter(function (l) { return l && l.text; }); if (!lv.length) return '';
    var t = String(lv[lv.length - 1].text).replace(/\(с \d{2}\.\d{2}\.\d{4}\)/g, '').replace(/^[\s–—-]+/, '').replace(/[:;\s]+$/, '').replace(/\s+/g, ' ').trim();
    var parent = lv.length > 1 ? String(lv[lv.length - 2].text).replace(/\(с \d{2}\.\d{2}\.\d{4}\)/g, '').replace(/^[\s–—-]+/, '').replace(/[:;\s]+$/, '').trim() : '';
    if (t.length < 40 && parent) t = parent + ' — ' + t;
    t = t.charAt(0).toUpperCase() + t.slice(1);
    return t.length > 150 ? t.slice(0, 147).replace(/\s+\S*$/, '') + '…' : t;
  }
  function kind(d) { if (!d || !d.parts || !d.parts.length) return ''; if (d.parts.length > 1) return 'комбинированная'; return d.parts[0].kind === 'specific' ? 'специфическая' : 'адвалорная'; }
  function codeFmt(c) { c = String(c || '').replace(/\D/g, ''); return c.length === 10 ? c.slice(0, 4) + ' ' + c.slice(4, 6) + ' ' + c.slice(6, 9) + ' ' + c.slice(9) : c; }

  function render(d, cur) {
    var R = d.rates || {}, rate = cur === 'RUB' ? 1 : num(R[cur]);
    var inCur = function (rub) { return rate ? rub / rate : null; };
    var C = function (rub) { var v = inCur(rub); return v == null ? '—' : fmt(v) + ' ' + cur; };
    var name = shortName(d.levels), vat = d.vatRate != null ? d.vatRate : 22, fee = d.fee || 0;
    var duty = d.dutyExact != null ? d.dutyExact : d.dutyAmount, vatSum = d.vatAmount;
    var have = d.cv != null && duty != null && vatSum != null;
    var total = have ? duty + vatSum + fee : null;
    var h = '<div class="dt-out">';
    h += '<div class="dt-head"><b>' + esc(codeFmt(d.code)) + '</b>' + (name ? '<p>' + esc(name) + '</p>' : '') + '</div>';
    h += '<dl class="dt-rates"><div><dt>Пошлина</dt><dd>' + esc(d.duty && d.duty.text || '—') + (kind(d.duty) ? ' — ' + kind(d.duty) : '') + '</dd></div>' +
      '<div><dt>НДС</dt><dd>' + fmt(vat, 0) + '%' + (vat === 22 ? ' (базовая, проверьте код ТН ВЭД и право на льготу)' : '') + '</dd></div>' +
      '<div><dt>Сбор</dt><dd>' + (d.fee != null ? fmt(fee, 0) + ' ₽ ' + (d.radio ? '(радиоэлектроника, ПП РФ № 1637)' : '(по шкале ПП РФ № 1637)') : 'посчитаю, когда будет инвойс') + '</dd></div></dl>';
    if (d.value == null) { h += '<p class="dt-note">Укажите сумму инвойса — посчитаю платежи.</p></div>'; return h; }
    if (duty == null) { h += '<p class="dt-note">Для пошлины ' + esc(d.duty && d.duty.text || '') + ' укажите ' + esc(d.missing || 'вес или количество') + '.</p></div>'; return h; }
    // конвертация
    var conv = [];
    var line = function (label, m, rub) {
      if (!m) return;
      if (m.currency === cur) conv.push('<li><span>' + label + '</span><b>' + fmt(m.amount) + ' ' + cur + '</b><small>уже в валюте инвойса</small></li>');
      else conv.push('<li><span>' + label + '</span><b>' + fmt(m.amount) + ' ' + m.currency + (m.currency !== 'RUB' ? ' → ' + fmt(rub) + ' ₽' : '') + ' → ' + C(rub) + '</b></li>');
    };
    line('Инвойс', d.money, d.value); line('Фрахт', d.freightMoney, d.freight); line('Страхование', d.insuranceMoney, d.insurance);
    h += '<h4>Конвертация в валюту инвойса (' + cur + ')</h4><ul class="dt-conv">' + conv.join('') + '</ul>';
    h += '<h4>Итоговый расчёт</h4><table class="dt-t"><tbody>' +
      '<tr><td>Таможенная стоимость</td><td>' + C(d.cv) + '</td></tr>' +
      '<tr><td>Пошлина' + (kind(d.duty) === 'адвалорная' ? ' (адвал.)' : '') + '</td><td>' + C(duty) + '</td></tr>' +
      '<tr><td>НДС ' + fmt(vat, 0) + '%</td><td>' + C(vatSum) + '</td></tr>' +
      '<tr><td>Сбор (' + fmt(fee, 0) + ' ₽)</td><td>' + C(fee) + '</td></tr>' +
      '<tr class="dt-sum"><td>Итого платежи</td><td>' + (rate ? fmt(Math.ceil(inCur(total)), 0) + ' ' + cur : '—') + '<small>≈ ' + fmt(Math.round(total), 0) + ' ₽</small></td></tr></tbody></table>';
    h += '<p class="dt-note">Точную сумму уточняйте у декларанта.</p>';
    if (R.USD || R.CNY || R.EUR) h += '<p class="dt-cbr">Курс ЦБ РФ' + (d.ratesDate ? ' на ' + esc(d.ratesDate) : '') + ': ' + ['USD', 'CNY', 'EUR'].filter(function (k) { return R[k]; }).map(function (k) { return '1 ' + k + ' = ' + fmt(R[k], 4) + ' ₽'; }).join(', ') + '</p>';
    if (d.permits && d.permits.docs) h += '<p class="dt-cbr">Разрешительные: ' + esc(d.permits.docs) + (d.permits.chz ? '. Честный знак: ' + esc(d.permits.chz) : '') + '</p>';
    h += '<div class="dt-foot"><button type="button" class="dt-copy nbtn">Скопировать расчёт</button><a href="' + esc(d.url || 'https://www.alta.ru/tnved/') + '" target="_blank" rel="noopener">Справочник ↗</a></div></div>';
    out.dataset.report = text(d, cur, name, vat, fee, duty, vatSum, total, rate);
    return h;
  }
  function pad(a, b) { var n = Math.max(1, 30 - a.length - b.length); return a + new Array(n + 1).join(' ') + b; }
  function text(d, cur, name, vat, fee, duty, vatSum, total, rate) {
    var R = d.rates || {}, C = function (rub) { return rate ? fmt(rub / rate) + ' ' + cur : '—'; }, L = [];
    L.push('📋 Код: ' + d.code); if (name) L.push('🔧 ' + name);
    L.push('💰 Пошлина: ' + (d.duty && d.duty.text || '—') + (kind(d.duty) ? ' — ' + kind(d.duty) : ''));
    L.push('🧾 НДС: ' + fmt(vat, 0) + '%' + (vat === 22 ? ' (базовая, проверьте код ТН ВЭД и право на льготу)' : ''));
    L.push('⚡️ Сбор: ' + fmt(fee, 0) + ' ₽ (по шкале ПП РФ №1637)', '', '🔄 Конвертация в валюту инвойса (' + cur + '):');
    [['Инвойс', d.money, d.value], ['Фрахт', d.freightMoney, d.freight], ['Страхование', d.insuranceMoney, d.insurance]].forEach(function (x) {
      if (!x[1]) return; L.push('• ' + x[0] + ': ' + fmt(x[1].amount) + ' ' + x[1].currency + (x[1].currency === cur ? ' — уже в валюте инвойса' : (x[1].currency !== 'RUB' ? ' → ' + fmt(x[2]) + ' ₽' : '') + ' → ' + C(x[2])));
    });
    L.push('', '📊 Итоговый расчёт', '', pad('Тамож.стоимость', C(d.cv)), pad('Пошлина', C(duty)), pad('НДС ' + fmt(vat, 0) + '%', C(vatSum)), pad('Сбор (' + fmt(fee, 0) + ' ₽)', C(fee)), '------------------------',
      'ИТОГО ' + (rate ? fmt(Math.ceil(total / rate), 0) + ' ' + cur : '') + ' (≈' + fmt(Math.round(total), 0) + ' ₽)', '', '📌 Точную информацию уточняйте у декларанта.');
    if (R.USD || R.CNY || R.EUR) L.push('', '💱 Курс ЦБ РФ' + (d.ratesDate ? ' на ' + d.ratesDate : '') + ': ' + ['USD', 'CNY', 'EUR'].filter(function (k) { return R[k]; }).map(function (k) { return '1 ' + k + ' = ' + fmt(R[k], 4) + ' ₽'; }).join(', '));
    return L.join('\n');
  }

  function run() {
    var code = String($('#customsCode').value || '').replace(/\D/g, '');
    if (code.length !== 10) { status.textContent = code ? 'Нужно 10 цифр кода ТН ВЭД.' : ''; return; }
    status.textContent = '';
    var cur = $('#customsValueCur').value, my = ++seq;
    out.classList.remove('hidden'); if (!out.querySelector('.dt-out')) out.innerHTML = '<p class="dt-note">Смотрю справочник ТН ВЭД…</p>';
    out.classList.add('loading');
    fetch('/api/tnved/check', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      code: code, value: $('#customsValue').value, currency: cur, freight: $('#customsFreight').value, freightCurrency: $('#customsFreightCur').value,
      insurance: $('#customsIns').value, insuranceCurrency: $('#customsInsCur').value, weight: $('#customsWeight').value, qty: $('#customsQty').value, withRates: true }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok || !d.ok) throw new Error(d.error || 'Не удалось проверить код'); return d; }); })
      .then(function (d) { if (my === seq) out.innerHTML = render(d, cur); })
      .catch(function (e) { if (my === seq) { out.dataset.report = ''; out.innerHTML = '<p class="dt-err">' + esc(e.message) + '</p>'; } })
      .finally(function () { if (my === seq) out.classList.remove('loading'); });
  }
  window.checkTnvedReport = run; window.checkCustomsCode = run;
  $('#customsCheck').addEventListener('click', run);
  form.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(run, 500); });
  form.addEventListener('change', function (e) { if (e.target.tagName === 'SELECT') run(); });
  form.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); run(); } });
  out.addEventListener('click', function (e) {
    var b = e.target.closest('.dt-copy'); if (!b) return; var t = out.dataset.report || '';
    var done = function () { b.textContent = 'Скопировано'; setTimeout(function () { b.textContent = 'Скопировать расчёт'; }, 1600); };
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(done, done); else done();
  });
  if (shell) shell.classList.add('dt-shell');
})();
