/* IOMASTAVKA — поля пароля: «глазик» у каждого пароля, а у нового пароля — повтор, оценка надёжности и генератор.
   Работает на всех формах сайта сам: находит input[type=password]; новый пароль — autocomplete="new-password". */
(function () {
  'use strict';
  var EYE = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  var EYE_OFF = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18M10.6 5.1A10.4 10.4 0 0112 5c6.5 0 10 7 10 7a17 17 0 01-3.2 4.1M6.6 6.6A17 17 0 002 12s3.5 7 10 7c1.6 0 3-.4 4.3-1M9.9 9.9a3 3 0 004.2 4.2"/></svg>';
  var COMMON = /^(.)\1+$|123|234|345|456|567|678|789|890|qwer|wert|asdf|йцук|пароль|password|passw|admin|qwerty|111|000|abc/i;

  // надёжность: длина + разнообразие символов, штраф за очевидные последовательности
  function strength(p) {
    p = String(p || ''); if (!p) return null;
    var cls = [/[a-zа-яё]/, /[A-ZА-ЯЁ]/, /\d/, /[^A-Za-zА-Яа-яЁё\d]/].filter(function (r) { return r.test(p); }).length;
    var s = 0;
    if (p.length >= 8) s++; if (p.length >= 12) s++; if (p.length >= 16) s++;
    if (cls >= 2) s++; if (cls >= 3) s++; if (cls >= 4) s++;
    if (COMMON.test(p)) s -= 2;
    if (new Set(p.split('')).size < p.length / 2) s--;
    if (p.length < 8) return { lv: 0, t: 'Слишком короткий — нужно от 8 символов' };
    if (s <= 2) return { lv: 1, t: 'Слабый пароль' };
    if (s <= 3) return { lv: 2, t: 'Средний пароль' };
    if (s <= 4) return { lv: 3, t: 'Хороший пароль' };
    return { lv: 4, t: 'Надёжный пароль' };
  }
  // генератор: 16 символов, есть строчные, заглавные, цифры и знаки; без похожих (0/O, 1/l/I)
  function generate() {
    var sets = ['abcdefghijkmnpqrstuvwxyz', 'ABCDEFGHJKLMNPQRSTUVWXYZ', '23456789', '!@#$%*-_=+?'], all = sets.join(''), n = 16;
    var r = new Uint32Array(n + 8); crypto.getRandomValues(r);
    var out = sets.map(function (s, i) { return s[r[i] % s.length]; });
    for (var i = out.length; i < n; i++) out.push(all[r[i] % all.length]);
    for (var j = out.length - 1; j > 0; j--) { var k = r[n + (j % 8)] % (j + 1); var t = out[j]; out[j] = out[k]; out[k] = t; }
    return out.join('');
  }
  function eye(input) {
    var host = input.parentNode; if (!host || host.querySelector('.v3p-eye,.pwk-eye')) return;
    host.classList.add('pwk-host');
    var b = document.createElement('button'); b.type = 'button'; b.className = 'pwk-eye'; b.innerHTML = EYE; b.setAttribute('aria-label', 'Показать пароль'); b.title = 'Показать пароль';
    b.addEventListener('click', function () { var show = input.type === 'password'; input.type = show ? 'text' : 'password'; b.innerHTML = show ? EYE_OFF : EYE; b.setAttribute('aria-label', show ? 'Скрыть пароль' : 'Показать пароль'); b.title = b.getAttribute('aria-label'); input.focus(); });
    host.appendChild(b);
  }
  function setVis(input, show) { input.type = show ? 'text' : 'password'; var b = input.parentNode && input.parentNode.querySelector('.pwk-eye,.v3p-eye'); if (b) { if (b.classList.contains('pwk-eye')) b.innerHTML = show ? EYE_OFF : EYE; else b.classList.toggle('on', show); } }
  function enhanceNew(main) {
    var lab = main.closest('label') || main.parentNode; if (!lab || !lab.parentNode) return;
    main.setAttribute('data-pwk-main', '');
    // повтор пароля — такая же подпись и поле, сразу после основного
    var rep = document.createElement(lab.tagName === 'LABEL' ? 'label' : 'div'); rep.className = lab.className + ' pwk-rep';
    rep.innerHTML = '<span>Повторите пароль</span><input type="password" autocomplete="new-password" data-pwk="1" data-pwk-rep="" aria-label="Повторите пароль">';
    var ri = rep.querySelector('input'); if (main.maxLength > 0) ri.maxLength = main.maxLength;
    var info = document.createElement('div'); info.className = 'pwk-info';
    info.innerHTML = '<div class="pwk-bar" aria-hidden="true"><i></i><i></i><i></i><i></i></div><span class="pwk-txt" role="status"></span><button type="button" class="pwk-gen">Сгенерировать надёжный пароль</button><span class="pwk-match" role="status"></span>';
    lab.parentNode.insertBefore(rep, lab.nextSibling); rep.parentNode.insertBefore(info, rep.nextSibling);
    if (lab.querySelector('.v3p-eye')) { var vb = document.createElement('button'); vb.type = 'button'; vb.className = 'v3p-eye'; vb.setAttribute('aria-label', 'Показать пароль'); vb.title = 'Показать пароль'; rep.appendChild(vb); } else eye(ri);
    function upd() {
      var s = strength(main.value), txt = info.querySelector('.pwk-txt');
      info.setAttribute('data-lv', s ? s.lv : ''); txt.textContent = s ? s.t : '';
      var m = info.querySelector('.pwk-match');
      if (!ri.value) { m.textContent = ''; m.className = 'pwk-match'; }
      else if (ri.value === main.value) { m.textContent = 'Пароли совпадают'; m.className = 'pwk-match ok'; }
      else { m.textContent = main.value.indexOf(ri.value) === 0 ? '' : 'Пароли не совпадают'; m.className = 'pwk-match bad'; }
    }
    main.addEventListener('input', upd); ri.addEventListener('input', upd);
    info.querySelector('.pwk-gen').addEventListener('click', function () {
      var p = generate(); main.value = p; ri.value = p; setVis(main, true); setVis(ri, true);
      main.dispatchEvent(new Event('input', { bubbles: true })); upd();
      var t = info.querySelector('.pwk-txt'), done = function (copied) { t.textContent = 'Надёжный пароль' + (copied ? ' скопирован в буфер' : '') + '. Сохраните его, прежде чем нажать «Сохранить».'; };
      try { navigator.clipboard.writeText(p).then(function () { done(true); }, function () { done(false); }); } catch (e) { done(false); }
    });
  }
  function scan(root) {
    Array.prototype.forEach.call((root || document).querySelectorAll('input[type=password]:not([data-pwk])'), function (i) {
      i.setAttribute('data-pwk', '1'); eye(i);
      if (i.getAttribute('autocomplete') === 'new-password') enhanceNew(i);
    });
  }
  // отправка формы: если новый пароль введён, повтор обязан совпасть — иначе не отправляем
  document.addEventListener('submit', function (e) {
    var f = e.target; if (!f || !f.querySelectorAll) return;
    var bad = Array.prototype.filter.call(f.querySelectorAll('[data-pwk-main]'), function (m) { var r = f.querySelector('[data-pwk-rep]'); return m.value && r && r.value !== m.value; })[0];
    if (!bad) return;
    e.preventDefault(); e.stopImmediatePropagation();
    var r = f.querySelector('[data-pwk-rep]'), m = f.querySelector('.pwk-match'); if (m) { m.textContent = r.value ? 'Пароли не совпадают — проверьте повтор' : 'Повторите пароль'; m.className = 'pwk-match bad'; }
    r.focus();
  }, true);
  function start() { scan(document); new MutationObserver(function (ms) { for (var i = 0; i < ms.length; i++) if (ms[i].addedNodes.length) { scan(document); return; } }).observe(document.body, { childList: true, subtree: true }); }
  window.IOMA_PW = { strength: strength, generate: generate };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
