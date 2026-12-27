'use strict';
(() => {
  const root = document.documentElement,
    key = 'iomastavka_theme3';
  root.classList.add('js');
  function setup() {
    const $ = (s) => document.querySelector(s),
      theme = $('#theme');
    function apply(dark) {
      const mode = dark ? 'dark' : 'light';
      root.dataset.iomaTheme = mode;
      theme.querySelector('span').textContent = dark ? 'Светлая тема' : 'Тёмная тема';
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
    const activeTab = $('.workspace [aria-current=page]');
    if (activeTab)
      activeTab.parentElement.scrollLeft = Math.max(
        0,
        activeTab.offsetLeft - activeTab.parentElement.offsetLeft - 12,
      );
    const compact = matchMedia('(max-width:1080px)');
    const burger = $('#burger'),
      drawer = $('#siteMenu');
    const controls = [$('#language'), $('#accountLink'), burger].filter(Boolean);
    function show(trigger, on) {
      const panel = document.getElementById(trigger.getAttribute('aria-controls'));
      panel.classList.toggle('expanded', on);
      trigger.setAttribute('aria-expanded', String(on));
      if (trigger === burger) {
        document.body.classList.toggle('menu-open', on);
        if (on) drawer.scrollTop = 0;
        if (!on) for (const child of controls) if (drawer.contains(child)) show(child, false);
      }
    }
    function closeOutside(target) {
      for (const trigger of controls) {
        const panel = document.getElementById(trigger.getAttribute('aria-controls'));
        if (
          trigger.getAttribute('aria-expanded') === 'true' &&
          !panel.contains(target) &&
          !trigger.contains(target)
        )
          show(trigger, false);
      }
    }
    for (const trigger of controls) {
      const panel = document.getElementById(trigger.getAttribute('aria-controls'));
      trigger.onclick = () => {
        closeOutside(trigger);
        const on = !panel.classList.contains('expanded');
        show(trigger, on);
        if (on && trigger === burger) panel.querySelector('a').focus({ preventScroll: true });
      };
      panel.addEventListener('click', (ev) => {
        if (ev.target.closest('a')) show(trigger, false);
      });
    }
    document.addEventListener('click', (ev) => closeOutside(ev.target));
    document.addEventListener('focusin', (ev) => closeOutside(ev.target));
    document.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape') return;
      const trigger = controls.find((el) => el.getAttribute('aria-expanded') === 'true');
      if (trigger) {
        show(trigger, false);
        trigger.focus({ preventScroll: true });
      }
    });
    compact.addEventListener('change', () => show(burger, false));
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
    function attachFiles(root) {
      for (const input of root.querySelectorAll('input[type=file]:not([hidden])')) {
        if (input.closest('.file-control') || input.style.display === 'none') continue;
        const holder = document.createElement('span');
        holder.className = 'file-control';
        const action = document.createElement('span'),
          status = document.createElement('span');
        action.textContent = input.multiple ? 'Выбрать файлы' : 'Выбрать файл';
        status.setAttribute('aria-live', 'polite');
        input.before(holder);
        holder.append(input, action, status);
        const sync = () => {
          status.translate = input.files.length === 0;
          status.textContent = Array.from(input.files, (f) => f.name).join(', ') || 'Файлы не выбраны';
        };
        input.addEventListener('change', sync);
        sync();
      }
    }
    attachFiles(document);
    new MutationObserver((changes) => {
      for (const change of changes)
        for (const node of change.addedNodes) {
          if (node.nodeType === 1)
            attachFiles(node.matches('input[type=file]') ? node.parentElement || node : node);
        }
    }).observe(document.body, { childList: true, subtree: true });
    document.addEventListener('reset', (ev) =>
      setTimeout(() => {
        for (const input of ev.target.querySelectorAll('.file-control input')) {
          input.closest('.file-control').lastChild.translate = true;
          input.closest('.file-control').lastChild.textContent = 'Файлы не выбраны';
        }
      }),
    );
    // Keep the underlying select for labels, validation and the HTML form data.
    let popup, closePopup, reposition;
    const nav = $('#workSwitch');
    if (nav) {
      const narrow = matchMedia('(max-width: 1250px)');
      const update = () => {
        const pane = $('#workView')?.dataset.cur;
        const url = pane ? '/rabota#' + pane : location.pathname;
        nav.querySelector('optgroup').hidden = !narrow.matches;
        nav.value = !narrow.matches && url.startsWith('/admin') ? '' : url;
        if (nav.selectedIndex < 0) nav.value = '';
      };
      nav.onchange = () => {
        const url = nav.value;
        if (!url) return update();
        if (url === '/rabota#knowledge' && window.Studio) {
          window.Studio.handbook();
          update();
          return;
        }
        location.assign(url);
      };
      if ($('#workView'))
        new MutationObserver(update).observe($('#workView'), {
          attributes: true,
          attributeFilter: ['data-cur'],
        });
      narrow.addEventListener('change', update);
      update();
    }
    document.addEventListener(
      'pointerdown',
      (ev) => {
        if (popup && !popup.contains(ev.target)) closePopup();
      },
      true,
    );
    document.addEventListener('focusin', (ev) => {
      if (popup && !popup.contains(ev.target)) closePopup();
    });
    function open(select) {
      closePopup?.();
      const list = (popup = document.createElement('div'));
      list.className = 'choice-list';
      list.setAttribute('role', 'listbox');
      list.setAttribute(
        'aria-label',
        select.getAttribute('aria-label') || select.labels?.[0]?.firstChild?.textContent || 'Варианты',
      );
      const opts = Array.from(select.options);
      const close = (closePopup = () => {
        reposition = closePopup = null;
        list.remove();
        if (popup === list) popup = null;
      });
      let group;
      for (const opt of opts) {
        if (opt.hidden || opt.parentElement.hidden) continue;
        if (opt.parentElement.tagName === 'OPTGROUP' && opt.parentElement !== group) {
          group = opt.parentElement;
          const title = document.createElement('small');
          title.textContent = group.label;
          list.append(title);
        }
        const item = document.createElement('button');
        item.type = 'button';
        item.textContent = opt.text;
        if (opt.title) item.title = opt.title;
        item.disabled = opt.disabled || opt.parentElement.disabled === true;
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', String(opt.selected));
        // Safari can blur the focused option before dispatching click.
        item.onmousedown = (ev) => ev.preventDefault();
        item.onclick = () => {
          select.selectedIndex = opt.index;
          close();
          select.focus({ preventScroll: true });
          for (const type of ['input', 'change']) select.dispatchEvent(new Event(type, { bubbles: true }));
        };
        list.append(item);
      }
      reposition = () => {
        const rect = select.getBoundingClientRect();
        const width = Math.min(innerWidth - 12, Math.max(select === nav ? 275 : 185, rect.width));
        const above = innerHeight - rect.bottom < 180 && rect.top > innerHeight - rect.bottom;
        Object.assign(list.style, {
          left: Math.max(6, Math.min(rect.left, innerWidth - width - 6)) + 'px',
          width: width + 'px',
          maxHeight: Math.min(320, Math.max(90, (above ? rect.top : innerHeight - rect.bottom) - 12)) + 'px',
          [above ? 'top' : 'bottom']: 'auto',
          [above ? 'bottom' : 'top']: (above ? innerHeight - rect.top : rect.bottom) + 4 + 'px',
        });
      };
      reposition();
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
    window.addEventListener('resize', () => reposition?.());
    document.addEventListener(
      'scroll',
      (ev) => {
        if (popup && !popup.contains(ev.target)) reposition?.();
      },
      true,
    );
    document.addEventListener('dragover', (ev) => {
      if (ev.target.closest('label:has(input[type=file])')) ev.preventDefault();
    });
    document.addEventListener('drop', (ev) => {
      const box = ev.target.closest('label:has(input[type=file])');
      if (!box || box.classList.contains('drop') || ev.defaultPrevented) return;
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
