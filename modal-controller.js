(() => {
  'use strict';

  const aliases = {
    calculator: 'calculatorView',
    assistant: 'assistantView',
    forwarders: 'forwardersView',
    news: 'newsView',
    article: 'articleView'
  };
  const roleManaged = new Set([
    'workView', 'loginView', 'leadView', 'cabinetView', 'accountView',
    'hubView', 'resetView', 'forwardersView'
  ]);
  const views = () => [...document.querySelectorAll('.view-layer')];
  const openDialogs = () => [...document.querySelectorAll('dialog[open]')];

  function syncBodyState() {
    const active = document.querySelector('.view-layer.open') || openDialogs()[0];
    document.body.classList.toggle('view-open', Boolean(active));
    document.documentElement.classList.toggle('ioma-modal-open', Boolean(active));
  }

  function closeOthers(except) {
    views().forEach(view => {
      if (view === except || !view.classList.contains('open')) return;
      view.classList.remove('open');
      view.setAttribute('aria-hidden', 'true');
    });
    openDialogs().forEach(dialog => {
      if (dialog !== except) dialog.close('modal-switch');
    });
    syncBodyState();
  }

  function resolveView(name) {
    const id = aliases[name] || name;
    const target = document.getElementById(id);
    return target?.matches('.view-layer') ? target : null;
  }

  function open(name) {
    const target = resolveView(name);
    if (!target) return false;
    closeOthers(target);
    target.classList.add('open');
    target.setAttribute('aria-hidden', 'false');
    syncBodyState();
    document.dispatchEvent(new CustomEvent('ioma:modal-open', { detail: { name, target } }));
    return true;
  }

  function close(target) {
    if (target?.matches('dialog[open]')) {
      target.close('controller');
      return;
    }
    views().forEach(view => {
      view.classList.remove('open');
      view.setAttribute('aria-hidden', 'true');
    });
    openDialogs().forEach(dialog => dialog.close('controller'));
    syncBodyState();
    document.dispatchEvent(new CustomEvent('ioma:modal-close'));
  }

  function openDialog(dialog) {
    if (!(dialog instanceof HTMLDialogElement)) return false;
    closeOthers(dialog);
    if (!dialog.open) HTMLDialogElement.prototype.__iomaOriginalShowModal.call(dialog);
    syncBodyState();
    return true;
  }

  const dialogProto = HTMLDialogElement.prototype;
  if (!dialogProto.__iomaOriginalShowModal) {
    Object.defineProperty(dialogProto, '__iomaOriginalShowModal', {
      value: dialogProto.showModal,
      configurable: false
    });
    const originalShowModal = dialogProto.showModal;
    dialogProto.showModal = function () {
      closeOthers(this);
      const result = originalShowModal.call(this);
      syncBodyState();
      return result;
    };
  }

  window.IOMA_MODAL = { open, openDialog, close, closeOthers };
  window.__iomaOpenView = open;
  window.__iomaCloseViews = () => close();
  window.__iomaBackdropClick = event => {
    const view = event?.target?.closest?.('.view-layer.open');
    return Boolean(view && event.target === view && window.__iomaDownOn === view);
  };

  let pointerDownTarget = null;
  document.addEventListener('pointerdown', event => {
    pointerDownTarget = event.target;
    window.__iomaDownOn = event.target;
  }, true);

  document.addEventListener('click', event => {
    const trigger = event.target.closest?.('[data-open-view]');
    const name = trigger?.getAttribute('data-open-view');
    if (trigger && !roleManaged.has(aliases[name] || name) && open(name)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }

    const closeButton = event.target.closest?.('[data-close-view],.view-close,[data-modal-close]');
    if (closeButton) {
      close(closeButton.closest('dialog'));
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }

    const view = event.target.closest?.('.view-layer.open');
    if (view && event.target === view && pointerDownTarget === view) close(view);

    const dialog = event.target;
    if (dialog instanceof HTMLDialogElement && dialog.open && pointerDownTarget === dialog) close(dialog);
    pointerDownTarget = null;
  }, true);

  document.addEventListener('click', event => {
    const button = event.target.closest?.('dialog button');
    if (!button) return;
    const dialog = button.closest('dialog');
    const label = `${button.textContent || ''} ${button.getAttribute('aria-label') || ''}`.trim();
    if (dialog?.open && (button.hasAttribute('data-modal-close') || label.startsWith('×') || /закрыть|close/i.test(label))) close(dialog);
  }, true);

  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const dialog = openDialogs().at(-1);
    const view = views().find(item => item.classList.contains('open'));
    if (!dialog && !view) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    close(dialog || view);
  }, true);

  document.addEventListener('close', syncBodyState, true);
  document.addEventListener('ioma:modal-close', syncBodyState);

  new MutationObserver(records => {
    const opened = records
      .map(record => record.target)
      .find(target => target.matches?.('.view-layer.open'));
    const activeViews = views().filter(view => view.classList.contains('open'));
    if (opened && (activeViews.length > 1 || openDialogs().length)) closeOthers(opened);
    else syncBodyState();
  }).observe(document.documentElement, {
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'open']
  });
})();
