'use strict';
(() => {
  const root = document.documentElement,
    key = 'iomastavka_theme3';
  root.classList.add('js');
  function setup() {
    const $ = (s) => document.querySelector(s),
      theme = $('#theme'),
      menu = $('#menu'),
      nav = $('#nav');
    function apply(dark) {
      const mode = dark ? 'dark' : 'light';
      root.dataset.iomaTheme = mode;
      window.IOMA_THEME?.set(mode);
      theme.setAttribute('aria-pressed', String(dark));
      theme.title = dark ? 'Включить светлую тему' : 'Включить тёмную тему';
      theme
        .querySelector('path')
        .setAttribute(
          'd',
          dark
            ? 'M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5M18.5 18.5L20 20M20 4l-1.5 1.5M5.5 18.5L4 20M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0'
            : 'M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z',
        );
    }
    apply(root.dataset.iomaTheme === 'dark');
    theme.onclick = () => {
      apply(root.dataset.iomaTheme !== 'dark');
      try {
        localStorage.setItem(key, root.dataset.iomaTheme);
      } catch {}
    };
    window.addEventListener('storage', (ev) => {
      if (ev.key === key) apply(ev.newValue === 'dark');
    });
    function expand(on) {
      nav.classList.toggle('expanded', on);
      menu.setAttribute('aria-expanded', String(on));
    }
    menu.onclick = () => expand(menu.getAttribute('aria-expanded') !== 'true');
    document.addEventListener('click', (ev) => {
      if (!menu.contains(ev.target)) expand(false);
    });
    document.addEventListener('focusin', (ev) => {
      if (!menu.contains(ev.target) && !nav.contains(ev.target)) expand(false);
    });
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && nav.classList.contains('expanded')) {
        expand(false);
        menu.focus();
      }
    });
    if (root.dataset.shell) {
      const logout = nav.querySelector('[data-logout]');
      if (logout)
        logout.onclick = async () => {
          try {
            if ((await fetch('/api/logout', { method: 'POST' })).ok) {
              location.replace('/');
              return;
            }
          } catch {}
          logout.textContent = 'Повторить выход';
        };
    }
    document.addEventListener(
      'error',
      (ev) => {
        const img = ev.target;
        if (img.matches?.('img[data-cover]')) {
          img.removeAttribute('data-cover');
          img.src = '/route-art.svg';
          img.alt = '';
        }
      },
      true,
    );
    // Keep the underlying select for labels, validation and the HTML form data.
    let popup;
    function open(select) {
      popup?.remove();
      const rect = select.getBoundingClientRect();
      const list = (popup = document.createElement('div'));
      list.className = 'choice-list';
      list.setAttribute('role', 'listbox');
      list.setAttribute(
        'aria-label',
        select.getAttribute('aria-label') || select.labels?.[0]?.firstChild?.textContent || 'Варианты',
      );
      const opts = Array.from(select.options);
      const close = () => {
        list.remove();
        if (popup === list) popup = null;
      };
      for (const opt of opts) {
        if (opt.hidden) continue;
        const item = document.createElement('button');
        item.type = 'button';
        item.textContent = opt.text;
        item.disabled = opt.disabled || opt.parentElement.disabled === true;
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', String(opt.selected));
        item.onclick = () => {
          select.selectedIndex = opt.index;
          close();
          select.focus({ preventScroll: true });
          for (const type of ['input', 'change']) select.dispatchEvent(new Event(type, { bubbles: true }));
        };
        list.append(item);
      }
      const above = innerHeight - rect.bottom < 180 && rect.top > innerHeight - rect.bottom;
      Object.assign(list.style, {
        left: Math.max(6, Math.min(rect.left, innerWidth - Math.max(185, rect.width) - 6)) + 'px',
        width: Math.min(innerWidth - 12, Math.max(185, rect.width)) + 'px',
        maxHeight: Math.min(320, Math.max(90, (above ? rect.top : innerHeight - rect.bottom) - 12)) + 'px',
        [above ? 'bottom' : 'top']: (above ? innerHeight - rect.top : rect.bottom) + 4 + 'px',
      });
      (select.closest('dialog') || document.body).append(list);
      const buttons = Array.from(list.querySelectorAll('button:not(:disabled)'));
      const current = buttons.find((x) => x.getAttribute('aria-selected') === 'true') || buttons[0];
      current?.focus({ preventScroll: true });
      if (current) list.scrollTop = current.offsetTop - list.clientHeight / 2;
      list.onkeydown = (ev) => {
        const step = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
        if (step) {
          ev.preventDefault();
          buttons[(buttons.indexOf(ev.target) + step + buttons.length) % buttons.length].focus();
        }
        if (['Escape', 'Tab'].includes(ev.key)) {
          ev.preventDefault();
          close();
          select.focus();
        }
      };
      list.onfocusout = (ev) => {
        if (!list.contains(ev.relatedTarget)) close();
      };
    }
    for (const event of ['pointerdown', 'keydown']) {
      document.addEventListener(event, (ev) => {
        const s = ev.target;
        if (!s.matches?.('select:not(:disabled):not([multiple])') || s.size > 1) return;
        if (
          event === 'keydown'
            ? !['Enter', ' ', 'F4', 'ArrowUp', 'ArrowDown'].includes(ev.key)
            : ev.button !== 0
        )
          return;
        ev.preventDefault();
        open(s);
      });
    }
    window.addEventListener('resize', () => popup?.remove());
    document.addEventListener(
      'scroll',
      (ev) => {
        if (popup && !popup.contains(ev.target)) popup.remove();
      },
      true,
    );
    document.addEventListener('dragover', (ev) => {
      if (ev.target.closest('label:has(input[type=file])')) ev.preventDefault();
    });
    document.addEventListener('drop', (ev) => {
      const box = ev.target.closest('label:has(input[type=file])');
      if (!box || box.classList.contains('drop')) return;
      ev.preventDefault();
      const f = box.querySelector('input[type=file]');
      if (!f.disabled && (f.multiple || ev.dataTransfer.files.length === 1)) {
        f.files = ev.dataTransfer.files;
        f.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
  }
  document.addEventListener('DOMContentLoaded', setup);
})();
