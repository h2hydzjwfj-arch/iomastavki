/* The standalone article pages share the application preference. */
(function () {
  const root = document.documentElement, key = 'iomastavka_theme3';
  let mode = 'dark';
  try { if (localStorage.getItem(key) === 'light') mode = 'light'; } catch {}
  function apply() {
    root.dataset.iomaTheme = mode;
    const b = document.getElementById('articleTheme');
    if (b) { b.textContent = mode === 'dark' ? 'Светлая' : 'Тёмная'; b.setAttribute('aria-label', 'Включить ' + (mode === 'dark' ? 'светлую' : 'тёмную') + ' тему'); }
  }
  apply();
  document.addEventListener('DOMContentLoaded', () => {
    apply();
    document.getElementById('articleTheme')?.addEventListener('click', () => {
      mode = mode === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(key, mode); } catch {}
      apply();
    });
  });
})();
