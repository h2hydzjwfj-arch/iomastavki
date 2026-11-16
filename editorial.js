/* Курсивное слово с засечками в заголовках страниц — последнее слово заголовка.
   Переводы могут заменить текст, поэтому заголовки перепроверяются. */
(function () {
  var SEL = '.pg-h h2, .view-layer h1, .view-layer .pg-h h1';
  function mark(h) {
    if (h.querySelector('.ed-i') || h.children.length) return;
    var t = h.textContent.trim(), i = t.lastIndexOf(' ');
    if (i < 1) return;
    h.textContent = '';
    h.appendChild(document.createTextNode(t.slice(0, i + 1)));
    var em = document.createElement('span'); em.className = 'ed-i'; em.textContent = t.slice(i + 1); h.appendChild(em);
  }
  function run() { document.querySelectorAll(SEL).forEach(mark); }
  var q = 0; new MutationObserver(function () { if (!q) q = requestAnimationFrame(function () { q = 0; run(); }); }).observe(document.body, { childList: true, subtree: true, characterData: true });
  run();
})();
