// Public renderer. Editing controls are served to administrators separately.
(() => {
  'use strict';
  let OPS = [],
    E = {},
    applying = false,
    cur = null,
    on = false;
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  var ours = function (el) {
    return (
      el.classList &&
      (el.classList.contains('se-media') ||
        el.classList.contains('se-block') ||
        el.classList.contains('sd-ui') ||
        el.classList.contains('se-ui'))
    );
  };

  // ---------- адрес блока: от ближайшего id; новые блоки — blk:<id> ----------
  function keyOf(el) {
    if (el.classList && el.classList.contains('se-block')) return 'blk:' + el.dataset.id;
    var parts = [];
    while (el && el !== document.body) {
      if (el.id && !/^(se|sd)-/.test(el.id) && /^[\w-]+$/.test(el.id)) {
        parts.unshift('#' + el.id);
        return parts.join('>');
      }
      var i = 1,
        s = el;
      while ((s = s.previousElementSibling)) if (s.tagName === el.tagName && !ours(s)) i++;
      parts.unshift(el.tagName.toLowerCase() + ':nth-of-type(' + i + ')');
      el = el.parentElement;
    }
    return parts.length ? 'body>' + parts.join('>') : '';
  }
  function find(key) {
    if (!key) return null;
    if (key.indexOf('blk:') === 0) return document.querySelector('.se-block[data-id="' + key.slice(4) + '"]');
    var p = key.split('>'),
      el = p[0] === 'body' ? document.body : document.getElementById(p[0].slice(1));
    for (var i = 1; el && i < p.length; i++) {
      var m = p[i].match(/^([a-z0-9]+):nth-of-type\((\d+)\)$/);
      if (!m) return null;
      var n = +m[2],
        c = null;
      for (var ch = el.firstElementChild; ch; ch = ch.nextElementSibling)
        if (ch.tagName.toLowerCase() === m[1] && !ours(ch) && --n === 0) {
          c = ch;
          break;
        }
      el = c;
    }
    return el;
  }
  function stamp(el, id) {
    var s = (el.dataset.seOps || '').split(' ').filter(Boolean);
    if (s.indexOf(id) < 0) s.push(id);
    el.dataset.seOps = s.join(' ');
  }
  function applied(o) {
    return o.t === 'add'
      ? !!document.querySelector('.se-block[data-id="' + o.id + '"]')
      : !!document.querySelector('[data-se-ops~="' + o.id + '"]');
  }

  // ---------- стиль блока ----------
  var BG = { soft: ['#F6F6F7', ''], warm: ['#FBF1EC', ''], dark: ['#151515', '#F5F5F5'] };
  function css(el, add) {
    if (el.dataset.seStyle0 == null) el.dataset.seStyle0 = el.getAttribute('style') || '';
    var c = {};
    try {
      c = JSON.parse(el.dataset.seCss || '{}');
    } catch (e) {}
    for (var k in add) c[k] = add[k];
    el.dataset.seCss = JSON.stringify(c);
    el.setAttribute('style', el.dataset.seStyle0);
    var st = el.style;
    if (c.w != null && c.w !== 100) {
      st.maxWidth = c.w + '%';
      st.marginLeft = 'auto';
      st.marginRight = 'auto';
    } else if (c.w === 100) {
      st.maxWidth = '100%';
    }
    if (c.align) st.textAlign = c.align;
    if (c.pad != null) {
      st.paddingTop = c.pad + 'px';
      st.paddingBottom = c.pad + 'px';
    }
    if (c.gap != null) {
      st.marginTop = c.gap + 'px';
      st.marginBottom = c.gap + 'px';
    }
    if (c.zoom != null && c.zoom !== 1) st.zoom = c.zoom;
    if (c.bg && c.bg !== 'none' && BG[c.bg]) {
      st.background = BG[c.bg][0];
      if (BG[c.bg][1]) st.color = BG[c.bg][1];
      if (c.pad == null) {
        st.paddingLeft = st.paddingRight = '20px';
      }
    }
    if (c.radius != null) st.borderRadius = c.radius + 'px';
  }

  // ---------- новые блоки ----------
  function blockEl(o) {
    var b = o.block || {},
      el;
    if (b.type === 'heading') {
      el = document.createElement('h' + (b.level || 2));
      el.textContent = b.text || 'Заголовок';
    } else if (b.type === 'text') {
      el = document.createElement('p');
      el.textContent = b.text || 'Текст';
    } else if (b.type === 'quote') {
      el = document.createElement('blockquote');
      el.textContent = b.text || 'Цитата';
    } else if (b.type === 'button') {
      el = document.createElement('a');
      el.textContent = b.text || 'Кнопка';
      el.href = b.href || '#';
      if (/^https?:/.test(b.href || '')) {
        el.target = '_blank';
        el.rel = 'noopener';
      }
    } else if (b.type === 'media') {
      el = document.createElement('figure');
      var v = /\.(mp4|webm|mov)$/.test(b.media)
        ? document.createElement('video')
        : document.createElement('img');
      v.src = '/media/' + b.media;
      if (v.tagName === 'VIDEO') {
        v.muted = true;
        v.loop = true;
        v.autoplay = true;
        v.playsInline = true;
        v.setAttribute('playsinline', '');
      } else {
        v.alt = b.text || '';
        v.loading = 'lazy';
      }
      el.appendChild(v);
    } else if (b.type === 'divider') el = document.createElement('hr');
    else el = document.createElement('div');
    el.className = 'se-block se-b-' + b.type;
    el.dataset.id = o.id;
    return el;
  }
  function place(el, ref, pos) {
    if (pos === 'inside') ref.appendChild(el);
    else if (pos === 'before') ref.parentElement.insertBefore(el, ref);
    else ref.parentElement.insertBefore(el, ref.nextSibling);
  }

  // ---------- применение для всех посетителей ----------
  function layout() {
    if (applying) return;
    applying = true;
    try {
      OPS.forEach(function (o) {
        if (applied(o)) return;
        var el = find(o.key);
        if (!el || (o.pos !== 'inside' && !el.parentElement)) return;
        if (o.t === 'move') {
          var ref = find(o.ref);
          if (!ref || ref === el || el.contains(ref) || (o.pos !== 'inside' && !ref.parentElement)) return;
          place(el, ref, o.pos);
          stamp(el, o.id);
        } else if (o.t === 'hide') {
          el.classList.add('se-hid');
          stamp(el, o.id);
        } else if (o.t === 'style') {
          css(el, o.css || {});
          stamp(el, o.id);
        } else if (o.t === 'add') {
          place(blockEl(o), el, o.pos);
        }
      });
      $$('.se-block').forEach(function (b) {
        if (
          !OPS.some(function (o) {
            return o.t === 'add' && o.id === b.dataset.id;
          })
        )
          b.remove();
      });
    } finally {
      applying = false;
    }
  }
  function setText(el, t) {
    if (el.dataset.seOrig == null) el.dataset.seOrig = el.innerText;
    if (el.innerText !== t) el.innerText = t;
  }
  function mediaEl(m) {
    var f = document.createElement('figure');
    f.className = 'se-media';
    f.dataset.id = m.id;
    f.dataset.key = m.key;
    f.style.maxWidth = (m.width || 100) + '%';
    var v = m.type === 'video' ? document.createElement('video') : document.createElement('img');
    v.src = '/media/' + m.id;
    if (m.type === 'video') {
      v.muted = true;
      v.loop = true;
      v.autoplay = true;
      v.playsInline = true;
      v.setAttribute('playsinline', '');
      v.preload = 'metadata';
    } else {
      v.alt = m.alt || '';
      v.loading = 'lazy';
      v.decoding = 'async';
    }
    f.appendChild(v);

    return f;
  }
  function apply() {
    if (applying) return;
    applying = true;
    try {
      Object.keys(E.texts).forEach(function (k) {
        var el = find(k);
        if (el && el !== cur) setText(el, E.texts[k]);
      });
      document.querySelectorAll('.se-hid').forEach(function (el) {
        if (el.dataset.seKey && E.hidden.indexOf(el.dataset.seKey) < 0) el.classList.remove('se-hid');
      });
      E.hidden.forEach(function (k) {
        var el = find(k);
        if (el) {
          el.dataset.seKey = k;
          el.classList.add('se-hid');
        }
      });
      var seen = {};
      E.media.forEach(function (m) {
        seen[m.id] = 1;
        if (document.querySelector('.se-media[data-id="' + m.id + '"]')) return;
        var el = find(m.key);
        if (!el || !el.parentElement) return;
        var f = mediaEl(m);
        if (m.pos === 'before') el.parentElement.insertBefore(f, el);
        else el.parentElement.insertBefore(f, el.nextSibling);
      });
      document.querySelectorAll('.se-media').forEach(function (f) {
        if (!seen[f.dataset.id]) f.remove();
      });
    } finally {
      applying = false;
    }
  }
  let version,
    chain = Promise.resolve(),
    published = {},
    current = {},
    timer;
  const url = '/api/site/edits',
    sheet = document.createElement('style');
  sheet.id = 'publishedStyle';
  document.head.append(sheet);
  const fonts = new Set(['Lora', 'Manrope', 'Onest', '']);
  function style(design) {
    current = design;
    // Layout keys from the retired homepage must not recolour or resize the new shell.
    const protectedShell = el => document.documentElement.dataset.shell === 'b2b' && (el === document.body || !!el.closest('#homeView,#siteHeader,#siteFooter'));
    const marked = new Set(),
      rules = [];
    const order = Object.keys(design).sort((a, b) => a.split('>').length - b.split('>').length);
    order.sort((a, b) => rank(a) - rank(b));
    function rank(k) {
      return k === 'body' ? 0 : k.endsWith('View') ? 1 : 2;
    }
    order.forEach((key, i) => {
      const el = find(key);
      if (!el || protectedShell(el)) return;
      const d = design[key],
        font = d.font || '';
      if (!/^[a-zA-Z0-9 ._-]*$/.test(font)) return;
      if (!fonts.has(font)) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = '/library-fonts.css?family=' + encodeURIComponent(font);
        document.head.append(link);
        fonts.add(font);
      }
      const token = 's' + i;
      marked.add(el);
      if (el.dataset.iomaType !== token) el.dataset.iomaType = token;
      const scope = 'html:root body' + (el === document.body ? '' : ' ') + '[data-ioma-type="' + token + '"]';
      const props = [];
      if (font) props.push('font-family:"' + font + '",Manrope,sans-serif');
      if (d.weight) props.push('font-weight:' + Number(d.weight));
      if (d.size) props.push('font-size:' + Number(d.size) + 'px');
      if (d.style) props.push('font-style:' + d.style);
      if (d.underline) props.push('text-decoration:underline');
      const rule = scope + ':where(:not(.studio)),' + scope + ' :where(:not(.studio,.studio *,svg,svg *))';
      if (props.length) rules.push(rule + '{' + props.join('!important;') + '!important}');
      const bg = { ink: '#0d1b3c', sky: '#24478b', sea: 'linear-gradient(#0d1b3c,#213e86)' }[d.bg];
      if (bg) rules.push(scope + '{background:' + bg + '!important}');
      if (d.motion)
        rules.push(
          '@media(prefers-reduced-motion:no-preference){' +
            scope +
            '{animation:' +
            (d.motion === 'none' ? 'none' : 'studio-' + d.motion + ' .48s ease-out') +
            '!important}}',
        );
    });
    document.querySelectorAll('[data-ioma-type]').forEach((x) => {
      if (!marked.has(x)) delete x.dataset.iomaType;
    });
    const css = '@layer studio{' + rules.join('\n') + '}';
    if (sheet.textContent !== css) sheet.textContent = css;
  }
  async function send(path, body, form) {
    const headers = {};
    if (body) {
      headers['X-Site-Version'] = version;
      if (!form) headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers,
      body: body ? (form ? body : JSON.stringify(body)) : undefined,
    });
    const data = await res.json().catch(() => ({ error: 'Ошибка сервера' }));
    if (!res.ok || data.error) throw Error(data.error || 'Ошибка ' + res.status);
    if (body || (path === url && !version)) version = res.headers.get('X-Site-Version');
    return data;
  }
  const ready = send(url).then((data) => {
    const legal=document.querySelector('#frLegal');
    if(legal && data.companyCard){
      for(const [key,label] of [['name','Наименование'],['inn','ИНН'],['ogrn','ОГРН / ОГРНИП']]){
        if(!data.companyCard[key])continue;
        const dt=document.createElement('dt'),dd=document.createElement('dd');
        dt.textContent=label;dd.textContent=data.companyCard[key];dd.dataset.noI18n='';
        legal.querySelector('dl').append(dt,dd);
      }
      legal.hidden=false;
    }
    published = data.design || {};
    E = data;
    OPS = data.layout || [];
    const guest = !document.querySelector('script[src^="/site-dev.js"]');
    function render() {
      if (guest) {
        apply();
        layout();
      }
      style(current);
    }
    current = published;
    setTimeout(render, 0);
    new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(render, 100);
    }).observe(document.body, { subtree: true, childList: true });
    return data;
  });
  function request(path, body, form) {
    if (!body && path === url) return ready;
    const work = chain.then(() => ready).then(() => send(path, body, form));
    chain = work.catch(() => {});
    return work;
  }
  window.Publication = {
    ready,
    request,
    keyOf,
    find,
    style,
    get design() {
      return published;
    },
    commit(d) {
      published = d;
      style(d);
    },
  };
})();
