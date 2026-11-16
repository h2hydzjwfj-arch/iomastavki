/* IOMASTAVKA cinematic homepage interactions.
   Quick selectors only prefill the existing calculator; pricing and rate logic remain unchanged. */
(function () {
  'use strict';
  var selectedMode = 'sea';
  var allowed = { sea: true, air: true, rail: true, auto: true };

  function setMode(mode) {
    if (!allowed[mode]) return;
    selectedMode = mode;
    document.querySelectorAll('[data-cine-mode]').forEach(function (button) {
      var active = button.getAttribute('data-cine-mode') === mode;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function openCalculator() {
    var from = document.getElementById('cineFrom');
    var to = document.getElementById('cineTo');
    var origin = from ? from.value : 'Шанхай';
    var destination = to ? to.value : 'Москва';

    if (window.__iomaOpenView) window.__iomaOpenView('calculator');
    else if (window.__v3open) window.__v3open('calculatorView');

    window.setTimeout(function () {
      if (window.IOMA_CALC_PUBLIC && typeof window.IOMA_CALC_PUBLIC.prefill === 'function') {
        window.IOMA_CALC_PUBLIC.prefill({ from: origin, to: destination, mode: selectedMode });
        return;
      }
      var a = document.getElementById('fromCity');
      var b = document.getElementById('toCity');
      if (a) { a.value = origin; a.dispatchEvent(new Event('input', { bubbles: true })); }
      if (b) { b.value = destination; b.dispatchEvent(new Event('input', { bubbles: true })); }
      var chip = document.querySelector('.v3c-chips [data-m="' + selectedMode + '"]');
      if (chip) chip.click();
    }, 180);
  }

  document.addEventListener('click', function (event) {
    var mode = event.target.closest && event.target.closest('[data-cine-mode]');
    if (mode) {
      setMode(mode.getAttribute('data-cine-mode'));
      return;
    }
    var service = event.target.closest && event.target.closest('[data-cine-service]');
    if (service) {
      setMode(service.getAttribute('data-cine-service'));
      openCalculator();
      return;
    }
    if (event.target.closest && event.target.closest('[data-cine-calc]')) {
      openCalculator();
      return;
    }
    var anchor = event.target.closest && event.target.closest('[data-cine-anchor]');
    if (anchor) {
      var target = document.getElementById(anchor.getAttribute('data-cine-anchor'));
      if (target) {
        event.preventDefault();
        target.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      }
    }
  });


  /* Compact mobile navigation. All destinations use the application's existing view handlers. */
  var menuButton = document.querySelector('.cine-mobile-toggle');
  var mobileMenu = document.getElementById('cineMobileMenu');
  function closeMobileMenu() {
    if (!menuButton || !mobileMenu) return;
    menuButton.setAttribute('aria-expanded', 'false');
    mobileMenu.hidden = true;
  }
  if (menuButton && mobileMenu) {
    menuButton.addEventListener('click', function (event) {
      event.preventDefault();
      var open = menuButton.getAttribute('aria-expanded') !== 'true';
      menuButton.setAttribute('aria-expanded', open ? 'true' : 'false');
      mobileMenu.hidden = !open;
    });
    document.addEventListener('click', function (event) {
      if (event.target.closest('.cine-mobile-toggle')) return;
      if (event.target.closest('#cineMobileMenu button')) { closeMobileMenu(); return; }
      if (!mobileMenu.contains(event.target) && !menuButton.contains(event.target)) closeMobileMenu();
    }, true);
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') closeMobileMenu();
    });
  }


  /* Staff dropdown restores the internal routes previously housed in the dense header menu. */
  document.addEventListener('click', function (event) {
    var toggle = event.target.closest && event.target.closest('.cine-staff-toggle');
    if (toggle) {
      var group = toggle.closest('.cine-staff-group');
      if (group) {
        var open = !group.classList.contains('is-open');
        group.classList.toggle('is-open', open);
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      }
      return;
    }
    var proxy = event.target.closest && event.target.closest('[data-cine-proxy]');
    if (proxy) {
      var target = document.getElementById(proxy.getAttribute('data-cine-proxy'));
      if (target) target.click();
    }
    document.querySelectorAll('.cine-staff-group.is-open').forEach(function (group) {
      if (!group.contains(event.target) || event.target.closest('.cine-staff-dropdown button')) {
        group.classList.remove('is-open');
        var button = group.querySelector('.cine-staff-toggle');
        if (button) button.setAttribute('aria-expanded', 'false');
      }
    });
  }, true);

  setMode('sea');
})();