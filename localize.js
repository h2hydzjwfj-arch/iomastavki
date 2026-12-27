'use strict';
(() => {
  const key = 'iomastavka_lang';
  const root = document.documentElement;
  const labels = { ru: 'RU', en: 'EN', zh: '中文', tr: 'TR' };
  const originals = new WeakMap();
  const attrs = ['title', 'aria-label', 'placeholder', 'alt'];
  const cy = /[а-яё]/i;
  let lang = 'ru',
    map = {},
    request = 0,
    missing = new Set(),
    queued = new Set(),
    timer;
  const endpoint = () => '/api/i18n?lang=' + lang + '&path=' + encodeURIComponent(location.pathname);
  const units = {
    'м³': 'm³',
    кг: 'kg',
    мм: 'mm',
    'дн.': 'days',
    'шт.': 'pcs',
    мест: 'packages',
    'ТН ВЭД': 'HS',
  };
  const unitsTr = {
    'м³': 'm³',
    кг: 'kg',
    мм: 'mm',
    'дн.': 'gün',
    'шт.': 'adet',
    мест: 'koli',
    'ТН ВЭД': 'GTİP',
  };
  const unitsZh = {
    'м³': '立方米',
    кг: '千克',
    мм: '毫米',
    'дн.': '天',
    'шт.': '件',
    мест: '件',
    'ТН ВЭД': '海关编码',
  };
  function lookup(raw) {
    if (lang === 'ru' || !cy.test(raw)) return raw;
    const k = raw.trim();
    if (map[k]) return raw.replace(k, () => map[k]);
    // Only previously approved, server-provided UI keys may be requested.
    if (missing.has(k)) {
      queued.add(k);
      if (!timer) timer = setTimeout(fill, 180);
    }
    let text = k;
    if(map['раб. дн.'])text=text.replace(/раб\. дн\./g,map['раб. дн.']);
    if(map['при'])text=text.replace(/ при 100 /g,' '+map['при']+' 100 ');
    if(map['Логист свяжется с вами по указанному контакту.'])text=text.replace('Логист свяжется с вами по указанному контакту.',map['Логист свяжется с вами по указанному контакту.']);
    if (text.endsWith(' — iomastavka'))
      text = lookup(text.slice(0, -' — iomastavka'.length)) + ' — iomastavka';
    else {
      const parts = text.replace(/\.\s+/g, '.\n').split(/( · | → | ↗|\n)/);
      text = parts
        .map((s) => map[s] || s)
        .join('')
        .replace(/\.\n/g, '. ');
      text = text.replace(/сохранено →$/, () => map['сохранено →'] || 'сохранено →');
      const dictionary = lang === 'zh' ? unitsZh : lang === 'tr' ? unitsTr : units;
      text = text.replace(
        /(^|[^а-яё])(кг|м³|мм|дн\.|шт\.|мест|ТН ВЭД)(?![а-яё])/gi,
        (_, prefix, s) => prefix + (dictionary[s] || s),
      );
    }
    return raw.replace(k, () => text);
  }
  window.iomaText = lookup;
  async function fill() {
    const version = request;
    timer = null;
    const items = Array.from(queued).slice(0, 25);
    if (!items.length) return;
    for (const item of items) {
      queued.delete(item);
      missing.delete(item);
    }
    try {
      const response = await fetch(endpoint(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lang, items }),
      });
      const data = await response.json();
      if (version !== request || !data.ok) return;
      Object.assign(map, data.map);
      markOriginals();
      render(document.documentElement);
    } catch {}
    if (version === request && queued.size && !timer) timer = setTimeout(fill, 500);
  }
  function update(node, attr) {
    const current = attr ? node.getAttribute(attr) : node.nodeValue;
    if (!current) return;
    if (!attr && node.parentElement?.matches('option:not([value])'))
      node.parentElement.value = node.parentElement.textContent;

    const cache = originals.get(node) || {};
    const original = cache[attr]?.shown === current ? cache[attr].source : current;
    if (!cy.test(original)) return;
    const key = !attr && node.parentElement?.dataset.i18n;
    const shown = (key && map[key]) || lookup(original);
    cache[attr] = { source: original, shown };
    originals.set(node, cache);
    if (shown !== current) {
      if (attr) node.setAttribute(attr, shown);
      else node.nodeValue = shown;
    }
  }
  // Either display a complete translated article or keep its original together.
  // The dictionary is keyed by source text and locale. Changes invalidate the corresponding entry.
  function markOriginals(){
    const labels={en:'Article in Russian',tr:'Makale Rusça',zh:'俄文原文'};
    for(const el of document.querySelectorAll('main.reading a.card,#feed.news-grid article,main.reading')){
      if(el.matches('main.reading') && !/^\/(news|stati)\/.+/.test(location.pathname))continue;
      const selector=el.matches('main')?'h1,h2,h3,p:not(.meta),li':el.matches('article')?'h2,p':'b,span';
      const blocks=Array.from(el.querySelectorAll(selector)).filter(b=>!b.closest('.src'));
      let badge=el.querySelector('[data-original]');
      const pending=lang!=='ru' && blocks.some(b=>{
        const text=b.textContent.trim();
        return cy.test(text)&&!map[text];
      });
      if(pending&&!badge){
        badge=document.createElement('small');
        badge.dataset.original='';badge.setAttribute('translate','no');
        el.prepend(badge);
      }
      if(badge){badge.textContent=labels[lang]||'';badge.hidden=!pending;}
      for(const b of blocks) {
        if(pending){
          b.dataset.russian='';b.setAttribute('lang','ru');b.setAttribute('translate','no');
          const t=b.textContent.trim();
          if(missing.has(t))lookup(t);
        }else if('russian' in b.dataset){
          delete b.dataset.russian;b.removeAttribute('translate');b.removeAttribute('lang');
        }
      }
    }
  }
  function render(node) {
    if (node.nodeType === 3) {
      update(node, '');
      return;
    }
    if(node.nodeType===1 && node.matches('textarea[placeholder],textarea[aria-label]'))
      for(const attr of attrs)if(node.hasAttribute(attr))update(node,attr);
    if (node.nodeType !== 1 || node.matches('script,style,textarea,[contenteditable], [translate=no],.mine'))
      return;
    if (node.matches('time[datetime]')) {
      const date = new Date(node.dateTime);
      if (!Number.isNaN(+date)) {
        const text = date.toLocaleDateString(lang, {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          timeZone: 'Europe/Moscow',
        });
        if (node.textContent !== text) node.textContent = text;
        return;
      }
    }
    for (const attr of attrs) if (node.hasAttribute(attr)) update(node, attr);
    for (const child of node.childNodes) render(child);
  }
  const observer = new MutationObserver((records) => {
    for (const ev of records) {
      const el = ev.target.nodeType === 1 ? ev.target : ev.target.parentElement;
      if (!el || el.closest('script,style,textarea,[contenteditable],[translate=no],.mine')) continue;
      if (ev.type === 'childList') {
        if(el.matches('#feed') && ev.addedNodes.length)markOriginals();
        for(const n of ev.addedNodes)render(n);
      }
      else if (ev.type === 'attributes') update(ev.target, ev.attributeName);
      else update(ev.target, '');
    }
  });
  const button = document.querySelector('#language');
  async function apply(next) {
    if (!Object.hasOwn(labels, next)) next = 'ru';
    button.removeAttribute('aria-busy');
    const version = ++request;
    queued.clear();
    let data;
    if (next !== 'ru') {
      button.setAttribute('aria-busy', 'true');
      try {
        const url = '/api/i18n/dict?lang=' + next + '&path=' + encodeURIComponent(location.pathname);
        const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
        data = await response.json();
        if (!data.ok) throw Error();
      } catch {
        if (version === request) button.title = 'Перевод недоступен / Translation unavailable / 翻译暂不可用';
        return;
      } finally {
        if (version === request) button.removeAttribute('aria-busy');
      }
    }
    if (version !== request) return;
    observer.disconnect();
    lang = next;
    map = data?.map || {};
    missing = new Set(data?.missing || []);
    root.lang = next;
    button.querySelector('b').textContent = labels[lang];
    button.removeAttribute('title');
    for (const option of document.querySelectorAll('[data-language]'))
      option.setAttribute('aria-pressed', String(option.dataset.language === lang));
    try {
      localStorage.setItem(key, lang);
    } catch {}
    if(lang!=='ru'){const nextLang=lang;lang='ru';render(root);lang=nextLang;}
    markOriginals();
    render(root);
    if (lang !== 'ru')
      observer.observe(root, {
        subtree: true,
        characterData: true,
        childList: true,
        attributes: true,
        attributeFilter: attrs,
      });
    document.dispatchEvent(new Event('ioma-language'));
  }
  for (const option of document.querySelectorAll('[data-language]'))
    option.onclick = () => {
      button.click();
      button.focus();
      apply(option.dataset.language);
    };
  let saved;
  try {
    saved = localStorage.getItem(key);
  } catch {}
  apply(saved);
})();
