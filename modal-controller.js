/* One modal state for public views and legacy integrations. Nodes stay mounted so
   file inputs, auth forms and CRM listeners retain their state; inactive views
   are hidden and inert and never participate in layout or keyboard navigation. */
(function () {
  'use strict';
  const aliases = { assistant: 'assistantView', news: 'newsView', article: 'articleView', forwarders: 'forwardersView' };
  let activeModal = null, opener = null, previousOverflow = '', changing = false;
  const root = document.createElement('div'); root.id = 'modalRoot'; document.body.append(root);
  const views = () => [...document.querySelectorAll('.view-layer')];
  const pageIds=new Set(['calculatorView','servicesView','casesView','cabinetView','workView','newsView','customsView','accountView','kbView','privacyView','forwardersView','etrnView','volumeView','fitView','russiaView','propisView','terminalView','phoneView','calcSavedView','trackView']);
  function prepare(v) {
    if (v.parentElement !== root) root.append(v);
    if(pageIds.has(v.id)){
      v.dataset.section='true';v.setAttribute('role','main');v.removeAttribute('aria-modal');
    }else{v.setAttribute('role','dialog');v.setAttribute('aria-modal','true')}
    const heading = v.querySelector('h1,h2,h3');
    if (heading) { if (!heading.id) heading.id = v.id + 'Title'; v.setAttribute('aria-labelledby', heading.id); }
    else if (!v.hasAttribute('aria-label')) v.setAttribute('aria-label', v.id === 'trackView' ? 'Отследить груз' : 'Окно сервиса');
    v.tabIndex = -1;
  }
  function render() {
    changing = true;
    views().forEach(v => {
      prepare(v);
      const on = activeModal === v.id;
      if (v.hidden === on) v.hidden = !on;
      if (v.inert === on) v.inert = !on;
      if (v.classList.contains('open') !== on) v.classList.toggle('open', on);
      if (v.getAttribute('aria-hidden') !== String(!on)) v.setAttribute('aria-hidden', String(!on));
    });
    if (document.body.classList.contains('view-open') !== !!activeModal) document.body.classList.toggle('view-open', !!activeModal);
    document.body.style.overflow = activeModal && !pageIds.has(activeModal) ? 'hidden' : previousOverflow;
    ['homeView', 'siteHeader', 'siteFooter'].forEach(id => { const el = document.getElementById(id); if (el) el.inert = !!activeModal && !(id==='siteHeader'&&pageIds.has(activeModal)); });
    document.body.classList.toggle('section-open',pageIds.has(activeModal));
    changing = false;
  }
  function close() {
    if (!activeModal) return;
    if (pageIds.has(activeModal)) {
      location.assign('/');
      return;
    }
    const externalClose = document.getElementById(activeModal)?.__modalClose;
    if (externalClose) return externalClose();
    activeModal = null; render();
    if (opener && opener.isConnected && !opener.closest('[hidden]')) opener.focus({ preventScroll: true });
    window.dispatchEvent(new CustomEvent('ioma:modal', { detail: { activeModal } }));
  }
  function open(name) {
    if (name === 'calculator' || name === 'calculatorView') name = 'calculatorView';
    const id = aliases[name] || name;
    const v = document.getElementById(id);
    if (!v || !v.classList.contains('view-layer')) return false;
    if (!activeModal) { opener = document.activeElement; previousOverflow = document.body.style.overflow; }
    activeModal = id; render();v.scrollTop=0;
    requestAnimationFrame(() => {
      if (activeModal !== id) return;
      (pageIds.has(id)?v:v.querySelector('input:not([type=hidden]),textarea,button') || v).focus({ preventScroll: true });
    });
    window.dispatchEvent(new CustomEvent('ioma:modal', { detail: { activeModal } }));
    return true;
  }
  window.addEventListener('click', event=>{
    const link=event.target.closest('#siteHeader a[href],.b2b-skip');
    if(!link)return;
    event.stopImmediatePropagation();
  },true);
  window.IOMA_MODAL = { open, close, get activeModal() { return activeModal; } };
  window.__iomaCloseViews = close;
  views().forEach(prepare); render();
  document.addEventListener('click', e => {
    if (e.target.closest('[data-close-view],.view-close')) { e.preventDefault(); e.stopImmediatePropagation(); close(); }
    else if (!pageIds.has(activeModal) && e.target.classList.contains('view-layer') && e.target.id === activeModal) { e.preventDefault(); e.stopImmediatePropagation(); close(); }
  }, true);
  document.addEventListener('keydown', e => {
    if (!activeModal||pageIds.has(activeModal)||document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); return; }
    if (e.key !== 'Tab') return;
    const v = document.getElementById(activeModal);
    const items = [...v.querySelectorAll('button,a[href],input,textarea,select,[tabindex="0"]')].filter(el => !el.disabled && !el.closest('[hidden],[inert]') && el.getClientRects().length);
    const first = items[0], last = items.at(-1);
    if (!first) { e.preventDefault(); v.focus(); }
    else if (e.shiftKey && (document.activeElement === first || !v.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (document.activeElement === last || !v.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
  }, true);
  // Compatibility for modules that still toggle .open directly (tools / admin).
  new MutationObserver(records => {
    if (changing) return;
    const newlyOpen = records.map(r => r.target).filter(el => el.matches?.('.view-layer.open') && el.id !== activeModal);
    if (newlyOpen.length) open(newlyOpen.at(-1).id);
    else if (activeModal && !document.getElementById(activeModal)?.classList.contains('open')) close();
    else if (records.some(r => r.type === 'childList')) render();
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
})();
