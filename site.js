'use strict';
(() => {
  const $ = (s) => document.querySelector(s);
  const all = (s) => Array.from(document.querySelectorAll(s));
  const e = (s) =>
    String(s ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('"', '&quot;');
  const val = (f, k) => f.elements.namedItem(k);
  const num = (n, d = 2) =>
    Number(n).toLocaleString(document.documentElement.lang, { maximumFractionDigits: d });
  const range = (a, b) => num(a) + (b > a ? '–' + num(b) : '');
  const data = (f) => Object.fromEntries(new FormData(f));
  const rub = (n) => (n == null ? 'Уточняется' : num(n) + ' ₽');
  const params = new URLSearchParams(location.search);
  const client = document.body.classList.contains('role-client');
  const admin = document.body.classList.contains('role-admin');
  const row = (k, v) => `<div><dt>${e(k)}</dt><dd>${e(v)}</dd></div>`;
  function read(key, fallback = '') {
    try {
      return localStorage.getItem(key) || fallback;
    } catch {
      return fallback;
    }
  }
  function save(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {}
  }
  async function api(url, body, timeout = 16000, method = body ? 'POST' : 'GET') {
    const ac = new AbortController(),
      timer = setTimeout(() => ac.abort(), timeout);
    const file = body instanceof FormData;
    try {
      const response = await fetch(url, {
        method,
        signal: ac.signal,
        headers: file ? {} : { 'Content-Type': 'application/json' },
        body: file ? body : JSON.stringify(body),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result || result.ok === false)
        throw Object.assign(Error(result?.error || 'Сервис временно недоступен. Повторите позже.'), {response:result});
      return result;
    } catch (err) {
      if (ac.signal.aborted) throw Error('Сервер долго отвечает. Попробуйте ещё раз.');
      if (err instanceof TypeError) throw Error('Нет связи с сервером. Проверьте подключение.');
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
  function report(target, text, error = false) {
    target.textContent = text;
    target.classList.toggle('error', error);
  }
  function handle(f, loading, task) {
    if (!f) return;
    f.addEventListener(
      'invalid',
      (ev) => {
        const target = ev.target;
        const msg = f.querySelector('[role=status]');
        if (!msg || !target.labels?.length) return;
        ev.preventDefault();
        if (f.matches('.lead-form')) {
          msg.replaceChildren();
          target.setAttribute('aria-invalid', 'true');
          if (target === f.querySelector(':invalid')) target.focus({ preventScroll: true });
          return;
        }
        if (f.dataset.invalid) return;
        f.dataset.invalid = 'true';
        setTimeout(() => delete f.dataset.invalid, 0);
        const label = (target.labels[0].firstChild?.textContent || target.labels[0].textContent)
          .trim()
          .replace(/\s*\*$/, '');
        const why = target.validity.customError
          ? target.validationMessage
          : target.validity.valueMissing
            ? 'Обязательное поле'
            : 'Проверьте значение';
        msg.replaceChildren(document.createTextNode(label + ' · '), document.createTextNode(why));
        msg.classList.add('error');
        target.setAttribute('aria-invalid', 'true');
        target.focus();
      },
      true,
    );
    f.addEventListener('input', (ev) => ev.target.removeAttribute('aria-invalid'));
    f.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (f.ariaBusy === 'true') return;
      const msg = f.querySelector('[role=status]'),
        btn = f.querySelector('.primary');
      report(msg, loading);
      f.setAttribute('aria-busy', 'true');
      const saved = Array.from(btn.childNodes);
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
      btn.textContent = loading;
      try {
        const result = await task(data(f), f);
        report(msg, result || '');
      } catch (err) {
        report(msg, err.message, true);
      } finally {
        if (btn.textContent === loading || btn.textContent === window.iomaText(loading))
          btn.replaceChildren(...saved);
        btn.removeAttribute('aria-busy');
        btn.disabled = false;
        f.removeAttribute('aria-busy');
      }
    });
  }
  const metrics = $('#metrics');
  function goal(key) {
    if (metrics && window.ym) window.ym(+metrics.dataset.counter, 'reachGoal', key);
  }
  if (metrics && !location.hash && !params.has('tg') && !params.has('token')) {
    const choice = 'ioma-metrics-' + metrics.dataset.counter;
    function analytics() {
      metrics.hidden = true;
      if (read(choice) !== 'yes' || window.ym) return;
      const ym = (window.ym = function () {
        (ym.a = ym.a || []).push(arguments);
      });
      ym.l = Date.now();
      const script = document.createElement('script');
      script.src = 'https://mc.yandex.ru/metrika/tag.js';
      script.async = true;
      document.head.append(script);
      ym(+metrics.dataset.counter, 'init', {
        webvisor: true,
        clickmap: true,
        trackLinks: false,
        accurateTrackBounce: true,
        sendTitle: false,
        params: {},
        url: location.origin + location.pathname,
        referer: '',
      });
    }
    if (read(choice)) analytics();
    else metrics.hidden = false;
    metrics.onclick = (ev) => {
      if (ev.target.dataset.choice) {
        save(choice, ev.target.dataset.choice);
        analytics();
      }
    };
    document.addEventListener('click', (ev) => {
      const a = ev.target.closest('a');
      if (!a) return;
      if (a.classList.contains('primary') && a.pathname === '/calculator') goal('calculate_click');
      if (a.hostname === 't.me') goal('telegram_click');
      if (a.hostname === 'wa.me') goal('whatsapp_click');
    });
  }
  if ($('#siteSettings'))
    load($('#siteSettings'), async (form) => {
      const { site } = await api('/api/manager/site');
      form.innerHTML = `<h2>Контакты и аналитика</h2><div class="grid">${Object.entries({
        person: 'Контактное лицо',
        phone: 'Телефон и WhatsApp',
        telegram: 'Telegram без @',
        counter: 'Номер счётчика Яндекс Метрики',
      })
        .map(
          ([k, title]) =>
            `<label>${title}<input ${k === 'counter' ? 'inputmode="numeric"' : 'required'} name="${k}" value="${e(site[k])}"></label>`,
        )
        .join('')}</div>
      <small>Оставьте номер пустым, чтобы отключить аналитику. В Метрике включите Вебвизор и карты. Идентификаторы целей JavaScript</small>
      <code translate="no">calculate_click · quick_lead · estimate_complete · assistant_open · telegram_click · whatsapp_click</code><button class="primary">Сохранить настройки</button><p role="status"></p>`;
      handle(form, 'Сохраняем…', async (b) => {
        await api('/api/manager/site', b, 16000, 'PUT');
        location.reload();
      });
    });
  if ($('#caseEditor'))
    load($('#caseEditor'), async (box) => {
      const { items } = await api('/api/cases');
      box.innerHTML = `<h2>Кейсы</h2><label>Перевозка<select id="caseChoice"><option value="">Новый кейс</option>${items.map((x, i) => `<option value="${i}">${e(x.goods)} · ${e(x.from)} → ${e(x.to)}</option>`).join('')}</select></label>
    <form><div class="grid">${Object.entries({
      goods: 'Груз',
      from: 'Откуда',
      to: 'Куда',
      weight: 'Вес, кг',
      volume: 'Объём, м³',
    })
      .map(
        ([k, title]) =>
          `<label>${title}<input name="${k}" ${['weight', 'volume'].includes(k) ? 'type="number" step="any" min="0"' : 'required'}></label>`,
      )
      .join('')}
    <label>Транспорт<select name="transport"><option value="road">Авто</option><option value="rail">Ж/Д</option><option value="air">Авиа</option><option value="sea">Море</option><option value="multi">Мультимодальная</option></select></label></div>
    <label>Описание<textarea name="note" required maxlength="600"></textarea></label><button class="primary">Опубликовать кейс</button><p role="status"></p></form>`;
      const choice = $('#caseChoice'),
        form = box.querySelector('form');
      choice.onchange = () => {
        form.reset();
        const item = items[choice.value];
        if (item) for (const k of Object.keys(data(form))) val(form, k).value = item[k] ?? '';
      };
      handle(form, 'Публикуем…', async (b) => {
        const item = items[choice.value];
        await api('/api/cases' + (item ? '/' + item.id : ''), b, 16000, item ? 'PATCH' : 'POST');
        location.reload();
      });
    });

  function logout(b) {
    b.onclick = async () => {
      try {
        await api('/api/logout', {});
        location.replace('/');
      } catch (err) {
        b.textContent = err.message;
      }
    };
  }
  all('[data-logout]').forEach(logout);
  window.addEventListener('pageshow', (ev) => {
    if (ev.persisted) location.reload();
  });
  function lead(container, comment = '', q = {}) {
    const submissionId=crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
    const quick = !q.weight && !q.documents?.length;
    const dialog = !container;
    if (dialog) {
      container = document.createElement('dialog');
      container.setAttribute('aria-label', 'Заявка на перевозку');
      container.onclose = () => container.remove();
      container.onclick = (ev) => {
        const box = container.getBoundingClientRect();
        if (
          ev.target.closest('.close') ||
          ev.clientX < box.left ||
          ev.clientX > box.right ||
          ev.clientY < box.top ||
          ev.clientY > box.bottom
        )
          container.close();
      };
      document.body.append(container);
    }
    container.innerHTML = `${dialog ? '<button class="close" aria-label="Закрыть">×</button><h2>Заявка на перевозку</h2>' : ''}
  <form class="lead-form ym-hide-content">${quick ? '' : '<label>Имя<input name="name" required autocomplete="name" maxlength="80" autofocus></label>'}
  <label>${quick ? 'Телефон, Telegram или WhatsApp' : 'Телефон, почта или Telegram'} *<input name="contact" ${quick ? 'autofocus' : ''} required minlength="4" pattern=".*\\S.*" maxlength="120"></label>
  <label hidden>Сайт<input name="website" tabindex="-1" autocomplete="off"></label>
  <label>${quick ? 'Что и откуда везём (необязательно)' : 'Маршрут и груз'}<textarea rows="3" name="comment" maxlength="1000">${e(comment)}</textarea></label>
  ${quick ? '' : '<label>Документы, если есть<input name="files" type="file" multiple></label>'}
  <label class="check"><input type="checkbox" required name="consent" value="true"><span>Согласен на <a href="/privacy" target="_blank">обработку данных</a></span></label>
  <button class="primary">Отправить заявку</button><p role="status"></p></form>`;
    const f = container.querySelector('form');
    if(quick){
      const input=f.elements.contact;
      const hint=document.createElement('small');
      hint.className='error';
      hint.setAttribute('aria-live','polite');
      input.after(hint);
      const validate=()=>{
        const v=input.value.trim();
        const ok=/^@[a-z0-9_]{3,32}$/i.test(v)||/^(?:https?:\/\/)?(?:t\.me|wa\.me|api\.whatsapp\.com)\/[a-z0-9_+?=&.-]+$/i.test(v)
          || (/^\+?[\d\s().-]+$/.test(v)&&/^\d{7,15}$/.test(v.replace(/\D/g,'')))||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
        input.setCustomValidity(ok||!input.value?'':window.iomaText('Укажите телефон, @имя или ссылку на мессенджер.'));
        hint.textContent='';
      };
      input.addEventListener('input',validate);
      input.addEventListener('invalid',()=>{hint.textContent=input.validity.customError?input.validationMessage:'';});
    }
    if (q.documents?.length) {
      const input = f.elements.files;
      input.files = q.documents;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Убрать вложения';
      remove.onclick = () => {
        input.value = '';
        input.dispatchEvent(new Event('change', { bubbles: true }));
        remove.remove();
      };
      input.closest('label').after(remove);
    }

    handle(f, 'Отправляем заявку…', async (b) => {
      const fd = new FormData(f);
      for (const k of ['from', 'to', 'weight', 'volume', 'mode', 'estimate']) if (q[k]) fd.set(k, q[k]);
      fd.set('submissionId',submissionId);
      if(q.calculation) fd.set('calculation',JSON.stringify(q.calculation));
      for(const k of ['service','analysisId','length','width','height','count','unit','equipment','paired','scenario','incoterms']) if(q[k])fd.set(k,q[k]);
      const answer=f.elements.files?.files.length?await api('/api/leads/docs',fd,75000):
        await api('/api/leads',{...Object.fromEntries(fd),quick,consent:true,files:undefined},45000);
      if (quick) goal('quick_lead');
      f.innerHTML = '<p role="status"><span>Заявка принята.</span> '+(answer.id?'№ '+e(answer.id)+' · ':'')+'<span>Логист свяжется с вами по указанному контакту.</span></p>';
    });
    if (dialog) container.showModal();
  }
  if ($('#directLead')) lead($('#directLead'), params.get('service') || '');
  all('[data-lead]').forEach((b) => (b.onclick = () => lead(null,b.dataset.lead,{service:b.dataset.lead})));

  document.querySelectorAll('.ioma-transport').forEach((el) => {
    if ('IntersectionObserver' in window)
      new IntersectionObserver(([e]) => el.classList.toggle('is-paused', !e.isIntersecting)).observe(el);
  });

  function show(box, html) {
    box.innerHTML = html;
    box.hidden = false;
    box.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  const result = $('#results');
  const modes = {
    air: 'Авиа',
    ltl_auto: 'Сборное авто',
    lcl_rail: 'Сборная Ж/Д',
    lcl_sea: 'Сборное море',
    fcl_rail: 'Ж/Д · 40HC',
    ftl_auto: 'Фура',
    fcl_sea: 'Море · 40HC',
  };
  function dims(b) {
    return [b.length, b.width, b.height].map((x) => +x * { mm: 1, cm: 10, m: 1000 }[b.unit]);
  }
  const cb = (s) =>
    s?.date
      ? (s.stale ? 'Сохранённый курс ЦБ РФ · ' : 'ЦБ РФ · ') +
        s.date +
        ' · ' +
        ['USD', 'CNY', 'EUR']
          .filter((k) => s.rates[k])
          .map((k) => k + ' ' + num(s.rates[k], 4) + ' ₽')
          .join(' · ')
      : 'Курс ЦБ пока недоступен';
  if ($('#refreshFx')) {
    const refresh = $('#refreshFx');
    async function rates(force) {
      refresh.disabled = true;
      refresh.setAttribute('aria-busy', 'true');
      try {
        const snapshot = await api(force ? '/api/manager/fx' : '/api/fx', force ? {} : undefined, 30000);
        report($('#fxSnapshot'), cb(snapshot));
      } catch (err) {
        report($('#fxSnapshot'), err.message, true);
      } finally {
        refresh.disabled = false;
        refresh.removeAttribute('aria-busy');
      }
    }
    refresh.onclick = () => rates(true);
    rates(false);
  }
  function duties(p){
    if(!p)return '';
    return `<h3>Платежи сверх ставки · ${e(p.code)}</h3><dl>${row('Пошлина',rub(p.dutyAmount))}${row('НДС',rub(p.vatAmount))}${row('Сбор',rub(p.fee))}</dl><strong>Всего платежей · ${rub(p.totalRub)}</strong>`;
  }
  function combined(item,p,usd){
    return p && usd?`<p>Ориентир с платежами · ${range(Math.round(item.price*usd+p.totalRub),Math.round((item.maxPrice??item.price)*usd+p.totalRub))} ₽</p>`:'';
  }
  async function customs(b,accept) {
    if (!/^\d{10}$/.test(b.code.replace(/[.\s]/g, ''))) throw Error('Укажите 10 цифр кода ТН ВЭД.');
    const v = await api(
      '/api/tnved/check',
      {
        ...Object.fromEntries(['code', 'value', 'currency', 'qty', 'freight'].map((k) => [k, b[k]])),
        freightCurrency: 'USD',
        weight: b.net,
        withRates: true,
      },
      40000,
    );
    const missing=v.missing||(!v.value?'стоимость товара':'');
    const key=/кг|вес|масс/i.test(missing)?'net':/стоим|руб|₽/i.test(missing)?'value':'qty';
    const meta=`<small>${v.source==='local'?'Справочник сайта':'alta.ru'} · ${e(b.currency)} · ${e(v.ratesDate?'Курс ЦБ на '+v.ratesDate:'Дата курса не подтверждена')}</small>`;
    if(v.checkId && accept) {accept(v.checkId,v.payments);return meta;}
    return meta+`<h2>ТН ВЭД · ${e(v.code)}</h2><dl>${row('Пошлина', rub(v.dutyAmount))}${row('НДС', rub(v.vatAmount))}${row('Сбор', rub(v.fee))}</dl>${missing?'<button type="button" data-needed="'+key+'">Уточнить · '+e(missing)+'</button>':''}<p>${e(v.report)}</p>`;
  }
  document.addEventListener('click',ev=>{
    const node=ev.target.closest('[data-needed]');
    if(!node)return;
    const input=document.querySelector('#customs [name="'+node.dataset.needed+'"], #estimate [name="'+node.dataset.needed+'"]');
    if(input?.closest('details'))input.closest('details').open=true;
    input?.focus();
  });
  if ($('#customs')) {
    $('#customs [name=code]').required = true;
    if (/^\d{10}$/.test(params.get('code'))) val($('#customs'), 'code').value = params.get('code');
    handle($('#customs'), 'Проверяем код и платежи…', async (b) => {
      result.hidden = true;
      show(result, await customs(b));
    });
  }
  const professional = admin && location.pathname.replace(/\/$/, '') === '/admin/calculator';
  const weightWarning = 'Расчёт очень приблизительный (выполнен только по весу без учёта габаритов)';
  const calc = $('#estimate');
  if (calc) {
    const invoice = $('#invoice');
    let selected,
      importedVolume = 0,
      documents;
    function cityName(x) {
      return document.documentElement.lang === 'zh'
        ? x.nameZh
        : ['en', 'tr'].includes(document.documentElement.lang)
          ? x.nameEn
          : x.name;
    }
    const eu = params.get('direction') === 'eu';
    function step(n) {
      $('#schemes').hidden = n !== 1;
      $('#inputs').hidden = n !== 2;
      result.hidden = n !== 3;
      all('#steps li').forEach((item, i) => {
        if (i + 1 === n) item.setAttribute('aria-current', 'step');
        else item.removeAttribute('aria-current');
        item.classList.toggle('done', i + 1 < n);
      });
      window.scrollTo(0, 0);
      [null, $('#schemes'), $('#backScheme'), result][n].focus({ preventScroll: true });
    }
    function cargo() {
      if (professional) return;
      const unknown = val(calc, 'weightOnly').checked;
      const sizes = $('#sizeFields');
      sizes.hidden = sizes.disabled = unknown;
      const count = val(calc, 'count');
      count.closest('label').hidden = count.disabled = unknown;
      const measures = ['length', 'width', 'height'].map((key) => val(calc, key));
      const useImported = importedVolume > 0 && measures.every((input) => !input.value);
      measures.forEach((input) => (input.required = !useImported));
      const b = data(calc);
      const mm = dims(b);
      const v =
        (useImported && importedVolume) ||
        (mm.every((x) => x > 0) && +b.count > 0
          ? +(mm.reduce((a, v) => a * v, +b.count) / 1e9).toFixed(9)
          : 0);
      val(calc, 'volume').value = unknown || !v ? '' : v;
      $('#totalVolume').textContent = (v ? num(v, 9) : '—') + ' м³';
      $('.volume-total').hidden = unknown;
      $('#weightNote').hidden = !unknown;
      if (useImported && !unknown) {
        const label = document.createElement('small');
        label.textContent = 'Объём из документа или расчёта';
        $('#totalVolume').prepend(label, ' · ');
      }
      const t = val(calc, 'incoterms');
      $('#termHint').textContent = t.title = t.selectedOptions[0]?.dataset.hint || '';
    }
    let revision = 0;
    function tab(upload) {
      revision++;
      calc.hidden = upload;
      invoice.hidden = !upload;
      result.hidden = true;
      all('[data-tab]').forEach((x) =>
        x.setAttribute('aria-pressed', (x.dataset.tab === 'upload') === upload),
      );
    }
    all('[data-tab]').forEach((x) => (x.onclick = () => tab(x.dataset.tab === 'upload')));
    if ($('#terms') && location.hash === '#terms') $('#terms').open = true;
    tab(location.hash === '#upload');
    function invalidate() {
      revision++;
      result.hidden = true;
      calc.querySelector('[role=status]').textContent = '';
    }
    calc.oninput = (ev) => {
      invalidate();
      if (professional && ['length', 'height', 'width', 'count', 'unit'].includes(ev.target.name)) {
        const b = data(calc),
          mm = dims(b);
        val(calc, 'volume').value = mm.every((x) => x > 0)
          ? +(mm.reduce((a, v) => a * v, +b.count) / 1e9).toFixed(9)
          : '';
      }
    };
    for (const k of ['weight','volume','length','width','height','count']) if (val(calc,k) && +params.get(k)>0) val(calc, k).value = params.get(k);
    if (['cm','mm','m'].includes(params.get('unit'))) val(calc,'unit').value=params.get('unit');
    if (!professional) {
      step(1);
      all('.scenarios button').forEach(
        (card) =>
          (card.onclick = () => {
            selected = card;
            for (const el of all('.scenarios button')) el.setAttribute('aria-pressed', String(el === card));
            $('#backScheme span').textContent = card.dataset.scheme;
            invalidate();
            step(2);
          }),
      );
      $('#backScheme').onclick = () => {
        invalidate();
        step(1);
      };
      $('#weightNote').textContent = weightWarning;
      importedVolume = +val(calc, 'volume').value;
      calc.addEventListener('input', cargo);
      calc.addEventListener('change', cargo);
      cargo();
    }
    for (const k of ['from', 'to']) {
      const input = val(calc, k);
      if (professional && params.get(k)) input.value = params.get(k).slice(0, 120);
      const field = input.closest('label');
      field.classList.add('location-field');
      const list = document.createElement('div');
      list.setAttribute('role', 'listbox');
      list.id = 'places-' + k;
      list.className = 'place-options';
      list.hidden = true;
      input.setAttribute('role', 'combobox');
      input.setAttribute('aria-autocomplete', 'list');
      input.setAttribute('aria-controls', list.id);
      input.autocomplete = 'off';
      field.append(list);
      let timer,
        active = -1;
      function close() {
        clearTimeout(timer);
        active = -1;
        list.hidden = true;
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
      }
      close();
      const strict = !professional && !(k === 'from' && eu);
      const hint = document.createElement('small');
      hint.className = 'city-state';
      hint.setAttribute('aria-live', 'polite');
      field.append(hint);
      const message = 'Выберите город из списка';
      let place;
      document.addEventListener('ioma-language', () => {
        if (place && input.dataset.id) {
          input.value = cityName(place);
          accept(place);
        } else if (input.validity.customError) input.setCustomValidity(window.iomaText(message));
      });
      function accept(x) {
        place = x;
        input.dataset.id = x.id || '';
        input.dataset.label = cityName(x);

        input.setCustomValidity('');
        input.removeAttribute('aria-invalid');
        hint.textContent =
          '✓ ' +
          (document.documentElement.lang === 'ru'
            ? x.region || x.country || x.name
            : window.iomaText(x.country));
        field.classList.add('confirmed');
      }
      input.onblur = () => {
        list.hidden = true;
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
        if (!input.validity.valid && input.value) hint.textContent = message;
      };
      input.onkeydown = (ev) => {
        if (list.hidden) return;
        if (ev.key === 'Escape') {
          ev.preventDefault();
          close();
          return;
        }
        if (ev.key === 'Enter' && active >= 0) {
          ev.preventDefault();
          list.children[active].click();
          return;
        }
        if (!['ArrowDown', 'ArrowUp'].includes(ev.key)) return;
        ev.preventDefault();
        active =
          ev.key === 'ArrowDown'
            ? (active + 1) % list.childElementCount
            : active <= 0
              ? list.childElementCount - 1
              : active - 1;
        Array.from(list.children).forEach((x, i) => x.setAttribute('aria-selected', String(i === active)));
        const item = list.children[active];
        input.setAttribute('aria-activedescendant', item.id);
        item.scrollIntoView({ block: 'nearest' });
      };
      input.onfocus = () => {
        if (input.value && !input.dataset.id) input.oninput();
      };
      input.oninput = () => {
        const q = input.value.trim();
        close();
        delete input.dataset.id;
        delete input.dataset.label;
        field.classList.remove('confirmed');
        input.setCustomValidity(strict && q ? window.iomaText(message) : '');
        hint.textContent = q && strict ? 'Проверяем…' : '';
        if (!professional)
          $('#defaultRoute').hidden = ['from', 'to'].every((key) => val(calc, key).value.trim()) || eu;
        if (q.length < 1) return;
        timer = setTimeout(async () => {
          try {
            const d = await api(
              '/api/geocode?' +
                (strict ? 'local=1&' : '') +
                'q=' +
                encodeURIComponent(q) +
                '&scope=' +
                (k === 'from' ? 'asia' : 'russia'),
            );
            if (input.value.trim() !== q) return;
            if (!d.results?.length) {
              if(strict){
                hint.textContent='Город не найден. ';
                const ask=document.createElement('button');
                ask.type='button';ask.textContent='Передать маршрут Роману';
                ask.onclick=()=>{const b=data(calc);lead(null,[b.from,b.to].filter(Boolean).join(' → '),{...b,documents,analysisId});};
                hint.append(ask);
              }
              return;
            }
            const exact = d.results.filter((x) =>
              [x.name, x.nameEn, x.nameZh].some((v) => v?.toLowerCase() === q.toLowerCase()),
            );
            if (exact.length === 1) accept(exact[0]);
            else if (strict) hint.textContent = message;
            if (document.activeElement !== input) return;
            list.replaceChildren(
              ...d.results.slice(0, 10).map((x, i) => {
                const option = document.createElement('div');
                option.setAttribute('role', 'option');
                option.id = list.id + '-' + i;
                const label =
                  document.documentElement.lang !== 'ru'
                    ? [cityName(x), cityName(x) !== x.nameEn ? x.nameEn : '', window.iomaText(x.country)]
                        .filter(Boolean)
                        .join(' · ')
                    : [
                        x.name,
                        x.region !== x.name ? x.region : '',
                        x.nameEn && !/[а-яё]/i.test(q) ? x.nameEn : '',
                      ]
                        .filter(Boolean)
                        .join(' · ');
                const start = label.toLowerCase().indexOf(q.toLowerCase());
                if (start === -1) option.textContent = label;
                else {
                  const mark = document.createElement('mark');
                  mark.textContent = label.slice(start, start + q.length);
                  option.append(label.slice(0, start), mark, label.slice(start + q.length));
                }
                option.onmousedown = (ev) => ev.preventDefault();
                option.onclick = (ev) => {
                  ev.preventDefault();
                  input.value = cityName(x);
                  accept(x);
                  close();
                  invalidate();
                  input.focus();
                };
                return option;
              }),
            );
            list.hidden = false;
            input.setAttribute('aria-expanded', 'true');
          } catch {
            if (strict && input.value.trim() === q)
              hint.textContent = 'Не удалось проверить город. Повторите ввод.';
          }
        }, 120);
      };
    }
    if (params.get('direction') === 'eu') {
      $('#parsed').textContent =
        'Европа → Россия. Для расчёта логист проверит товар и ограничения на перевозку.';
      calc.querySelector('.primary').textContent = 'Запросить ставку';
      val(calc, 'from').placeholder = 'Город отправления';
      val(calc, 'from').required = true;
      if (!professional) $('#defaultRoute').hidden = true;
    }
    let parsedDanger = false, analysisId='';
    if (professional) val(calc, 'dangerClass').value = '';
    for (const check of all('#estimate input[type=checkbox]')) {
      const group = check.parentElement.nextElementSibling;
      if (group?.tagName === 'FIELDSET')
        check.onchange = () => (group.hidden = group.disabled = !check.checked);
    }
    if (professional)
      val(calc, 'empty').onchange = () =>
        (val(calc, 'outsideKm').disabled = val(calc, 'empty').value !== 'outside');
    calc.addEventListener(
      'invalid',
      (ev) => {
        const details = ev.target.closest('details');
        if (details) details.open = true;
      },
      true,
    );
    val(invoice, 'files').addEventListener('change', () => {
      documents = undefined;
      invalidate();
    });
    const drop = $('.drop');
    drop.ondragover = (ev) => {
      ev.preventDefault();
      drop.classList.add('hover');
    };
    drop.ondragleave = () => drop.classList.remove('hover');
    drop.ondrop = (ev) => {
      ev.preventDefault();
      drop.classList.remove('hover');
      val(invoice, 'files').files = ev.dataTransfer.files;
      val(invoice, 'files').dispatchEvent(new Event('change', { bubbles: true }));
      invoice.requestSubmit();
    };
    handle(invoice, 'Читаем позиции и параметры груза…', async () => {
      const files = Array.from(val(invoice, 'files').files);
      if (
        files.length > 6 ||
        files.some((x) => x.size > 15 * 1048576) ||
        files.reduce((n, x) => n + x.size, 0) > 40 * 1048576
      )
        throw Error('До 6 файлов по 15 МБ, суммарно до 40 МБ.');
      const pending = ++revision;
      const uploaded = val(invoice, 'files').files;
      const analysis=await api('/api/documents/analyze',new FormData(invoice),72000);
      const d=analysis.data;
      if (pending !== revision || val(invoice, 'files').files !== uploaded) return;
      analysisId=analysis.analysisId;
      const first = d.items?.length === 1 ? d.items[0] : {};
      const fields = {
        from: d.from,
        to: d.to,
        weight: d.totals.grossKg,
        volume: d.totals.volumeM3,
        incoterms: d.incoterms || 'EXW',
        currency: d.currency || 'USD',
        value: first.total,
        code: first.hsHint,
        net: d.totals.netKg,
        qty: first.qty,
      };
      for (const [k, v] of Object.entries(fields)) if (val(calc, k)) val(calc, k).value = v ?? '';
      parsedDanger = !!d.dangerous;
      documents = uploaded;
      if (!professional) {
        importedVolume = +fields.volume || 0;
        for (const k of ['length', 'width', 'height']) val(calc, k).value = '';
        val(calc, 'count').value = d.totals.places || 1;
        val(calc, 'weightOnly').checked = false;
        if (!val(calc, 'incoterms').value) val(calc, 'incoterms').value = 'EXW';
        for (const k of ['from', 'to']) val(calc, k).oninput();
        cargo();
      }
      if (professional) {
        if (!val(calc, 'incoterms').value) val(calc, 'incoterms').value = 'EXW';
        val(calc, 'dangerClass').value = '';
        val(calc, 'dangerClass').required = !!d.dangerous;
        if (d.dangerous) $('#terms').open = true;
      }
      $('#parsed').innerHTML = d.partial
        ? '<p>Нашли только общий вес брутто и объём. Сверьте их с документом. Добавьте маршрут. Об особых условиях сообщите логисту.</p>'
        : `<p>Проверьте данные из инвойса. ${d.dangerous ? (professional ? 'Укажите класс опасности по MSDS.' : 'Потребуется проверка MSDS логистом.') : ''}</p><details><summary>Позиции · ${d.items.length}</summary>${d.items.map((x) => `<p>${e(x.name)} · ${e(x.qty)} шт. · ${e(x.total)} ${e(d.currency)} · ${e(x.hsHint || 'Код нужно уточнить')}</p>`).join('')}</details>`;
      if (professional && first.hsHint) val(calc, 'code').closest('details').open = true;
      invalidate();
      tab(false);
    });
    handle(calc, 'Сравниваем тарифы…', async (b) => {
      const mine = ++revision;
      result.hidden = true;
      const scenario = selected?.dataset.scheme || '';

      if (!professional) {
        b.scenario = selected.value;
        b.wizard = true;
        if (importedVolume && !b.length && !b.width && !b.height)
          for (const key of ['length', 'width', 'height']) delete b[key];
        b.places = b.count;
        b.weightOnly = !!b.weightOnly;
        if (!b.weightOnly && !(+b.volume > 0)) throw Error('Укажите габариты или выберите «Нет габаритов».');
        for (const key of ['from', 'to'])
          if (val(calc, key).dataset.id) b[key + 'Id'] = val(calc, key).dataset.id;
      } else {
        b.professional = true;
        if (params.has('deal')) b.dealId = params.get('deal');
      }
      if (params.get('direction') === 'eu' || (!professional && parsedDanger)) {
        lead(
          null,
          scenario +
            ' · ' +
            (parsedDanger ? 'Проверить MSDS · ' : 'Европа → Россия · ') +
            (b.from || 'Шанхай') +
            ' → ' +
            (b.to || 'Москва') +
            ' · ' +
            b.weight +
            ' кг · ' +
            (b.weightOnly ? 'без габаритов' : b.volume + ' м³'),
          { ...b, documents, analysisId },
        );
        return;
      }
      b.dangerous = !!b.dangerClass;
      let r;
      try { r=await api('/api/estimate', b); }
      catch (err) {
        if (!err.response?.needsReview) throw err;
        if(mine!==revision)return;
        lead(null,[err.message,b.from||'Шанхай','→',b.to||'Москва',b.weight+' кг',b.equipment].filter(Boolean).join(' '),{...b,documents,analysisId});
        return;
      }
      if (mine !== revision) return;
      const place = ['from', 'to'].map((k) => val(calc, k).dataset.label || r.route[k]).join(' → ');
      let extra = '',checkId,payments,chosen;
      const pendingDuties=!!b.code;
      const display = (o) => range(o.price, o.maxPrice) + ' USD';
      function draw(item) {
        chosen=item;
        const summary =
          (scenario ? scenario + (b.scenario === 'supply' ? ' · (только перевозка)' : '') + ' · ' : '') +
          place +
          ' · ' +
          b.weight +
          ' кг · ' +
          (b.weightOnly ? 'без габаритов' : num(b.volume, 9) + ' м³') +
          ' · ' +
          (b.count ? b.count + ' мест · ' : '') +
          (b.length && !b.weightOnly
            ? [b.length, b.width, b.height].join(' × ') + ' ' + b.unit + ' · '
            : '') +
          b.incoterms +
          ' · ' +
          modes[item.kind] +
          ' · ' +
          display(item) +
          ' · ' +
          item.days.join('–') +
          ' раб. дн.' +
          (b.weightOnly ? ' · ' + weightWarning : '') +
          (r.assumedRoute ? ' · Маршрут ориентировочный' : '');
        const lines = item.breakdown
          .map((x) =>
            row(
              x.label,
              x.rub == null ? range(x.amount, x.maxAmount) + ' USD' : range(x.rub, x.maxRub) + ' ₽',
            ),
          )
          .join('');
        const usd = r.currencySnapshot?.rates.USD;
        result.innerHTML = `<small>Предварительное предложение · iomastavka</small><h2>${e(place)}</h2>
      ${item.routeBasis==='general'?'<p class="notice">Базовый ориентир. Маршрут, срок и довоз подтвердит логист.</p>':item.routeBasis==='hub'?'<p>Предварительно через ближайший узел. Довоз нужно подтвердить.</p>':''}
      ${b.weightOnly?'<p>Оценка объёма · '+num(r.volume,4)+' м³ при 100 кг/м³</p>':''}
      <p>${e(b.weight)} кг${b.weightOnly ? '' : ' · ' + num(b.volume, 9) + ' м³'} · ${e(scenario || b.incoterms)}${scenario ? ' · ' + e(b.incoterms) : ''}</p>
      ${b.weightOnly ? '<small class="notice">' + weightWarning + '</small>' : ''}
      ${r.assumedRoute ? '<p>Ставка ориентировочная, так как не указаны точные данные. Точную ставку подтвердит логист.</p>' : ''}
      ${b.scenario === 'supply' ? '<p><strong>Пока показана только перевозка.</strong> Для полной цены поставки логист проверит инвойс, выкуп, оформление и налоги.</p>' : ''}
      <div class="grid options">${r.options.map((o, i) => `<button data-option="${i}" aria-pressed="${o === item}">${modes[o.kind]}<b>${display(o)}</b><small>${o.days.join('–')} раб. дн.</small></button>`).join('')}</div>
      ${professional && item.costUsd != null ? `<div class="staff-cost"><small>Только для логиста · ${item.source === 'base' ? 'ставка агента' : 'базовый тариф'}</small><dl>${row('Единиц транспорта',item.surcharge?.units||1)}${row('Корректировка ставки агента',num(item.costFactors.agentPct)+' %')}${row('Забор в базе',num(item.costFactors.exw)+' USD')}${row('Терминал',item.costFactors.terminalIncluded?'Включён агентом':item.breakdown.some(x=>x.label.startsWith('Терминал'))?'Отдельной строкой':'Требует проверки')}${row('Маржа на партию',range(item.surcharge.marginUsd,item.surcharge.maxUsd)+' USD + '+rub(item.surcharge.marginRub))}${row('Комиссия по книге',num(item.costFactors.commission)+' %')}${row('До наценки', num(item.costUsd) + ' USD')}${row('Наценка и комиссия за перевозку', range(item.markupUsd, item.maxMarkupUsd) + ' USD')}</dl></div>` : ''}
      <dl>${lines}</dl><strong>${display(item)} ${usd ? ' · ' + range(Math.round(item.price * usd), Math.round(item.maxPrice * usd)) + ' ₽' : ''}</strong>
      <small>${e(cb(r.currencySnapshot))}${r.missingRate ? ' · Часть вариантов недоступна без курса.' : ''}</small>
      ${b.incoterms==='CIF'?'<p>При CIF фрахт и страховку до порта оплачивает продавец. До согласования участка с логистом этот ориентир не прибавляйте к инвойсу.</p>':''}
      <p>${b.scenario === 'supply' ? '' : 'Пошлина, НДС, таможенные сборы и страхование в ставку не входят.'} ${item.kind === 'ltl_auto' ? 'Терминал для сборного авто уточнит логист.' : ''} ${b.delivery ? 'Базовый тариф до двери зависит от адреса.' : ''}</p>
      <div id="duties">${duties(payments)}${combined(item,payments,usd)}${extra}</div>
      <div class="actions"><button class="primary" id="order">Оформить заявку</button><button id="print">Печать / PDF</button><button id="save">Сохранить КП${client ? ' и отправить себе' : ''}</button><a target="_blank" rel="noopener" href="https://t.me/share/url?url=${encodeURIComponent(location.origin + '/calculator')}&amp;text=${encodeURIComponent(window.iomaText(summary))}">Telegram ↗</a><a href="mailto:?body=${encodeURIComponent(window.iomaText(summary))}">Почта ↗</a></div><p role="status"></p>`;
        if(professional && pendingDuties && !checkId)$('#save').textContent='Сохранить только перевозку';
        if (!professional) {
          const actions = result.querySelector('.actions');
          const total = document.createElement('div');
          total.className = 'offer';
          total.innerHTML = `<div><strong>${display(item)}</strong> <span>${modes[item.kind]} · ${item.days.join('–')} раб. дн.</span></div><button type="button" id="edit">Изменить данные</button>`;
          $('#order').textContent = b.scenario==='supply'?'Запросить цену с выкупом и УПД':'Оставить заявку';
          total.append($('#order'));
          const options = result.querySelector('.options');
          options.before(total);
          if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
            const amount = total.querySelector('strong'),
              start = performance.now();
            requestAnimationFrame(function count(now) {
              if (!amount.isConnected) return;
              const t = Math.min(1, Math.max(0, (now - start) / 320));
              amount.textContent =
                t === 1 ? display(item) : num(Math.round(item.price * (1 - (1 - t) ** 3))) + ' USD';
              if (t < 1) requestAnimationFrame(count);
            });
          }
          const details = document.createElement('details');
          details.innerHTML = '<summary>Из чего складывается стоимость</summary>';
          while (options.nextElementSibling !== actions) details.append(options.nextElementSibling);
          options.after(details);
          const compare = document.createElement('details');
          compare.className = 'compare-modes';
          compare.open = matchMedia('(min-width:901px) and (min-height:710px)').matches;
          compare.innerHTML = '<summary>Сравнить варианты доставки</summary>';
          options.before(compare);
          compare.append(options);
          $('#edit').onclick = () => {
            invalidate();
            step(2);
          };
          $('#print').onclick = () => {
            details.open = true;
            compare.open = true;
            window.print();
          };
        }
        all('[data-option]').forEach((x) => (x.onclick = () => draw(r.options[+x.dataset.option])));
        $('#order').onclick = () =>
          lead(null, window.iomaText(summary), {
            ...b,
            documents,
            ...r.route,
            mode: item.mode,
            estimate: display(item),
            calculation:{...b,kind:item.kind,version:item.version},analysisId,
          });
        if (professional) $('#print').onclick = () => window.print();
        $('#save').onclick = async (ev) => {
          const btn = ev.currentTarget,
            msg = result.querySelector('[role=status]');
          const original = btn.textContent;
          btn.ariaBusy = 'true';
          btn.disabled = true;
          msg.textContent = btn.textContent = 'Сохраняем…';
          try {
            const { quote } = await api('/api/quotes', { ...b, kind: item.kind, version:item.version,checkId }, 45000);
            save('iomaRecent', JSON.stringify([quote.id, ...recent()].slice(0, 15)));
            msg.innerHTML = `<a href="/lk#kp=${quote.id}">${e(quote.number)} сохранено →</a>`;
          } catch (err) {
            report(msg, err.message, true);
            btn.disabled = false;
          } finally {
            btn.ariaBusy = 'false';
            btn.textContent = btn.disabled ? 'КП сохранено' : original;
          }
        };
      }
      draw(r.options[0]);
      if (!professional) goal('estimate_complete');
      if (!professional) step(3);
      else {
        result.hidden = false;
        result.focus();
      }
      if (b.code) {
        extra='Проверяем таможенные платежи…';
        $('#duties').textContent=extra;
        try {
          extra = await customs(b,(id,p)=>{if(r.currencySnapshot?.rates.USD){checkId=id;payments=p;}});
        } catch (err) {
          extra = '<p>' + e(err.message) + '</p>';
        }
        if (mine === revision) {
          if($('#save').disabled){
            checkId=payments=undefined;
            $('#duties').textContent='В сохранённое КП вошла только перевозка. Для добавления платежей повторите расчёт.';
            return;
          }
          draw(chosen);
        }
      }
    });
    const note = document.createElement('small');
    calc.append(note);
    api('/api/fx', undefined, 20000)
      .then((r) => {
        note.textContent = cb(r);
      })
      .catch(() => {
        note.textContent = 'Курс ЦБ временно недоступен. Часть вариантов может быть недоступна.';
      });
  }
  const volume = $('#volume');
  if (volume) {
    for (const k of ['length', 'width', 'height']) {
      val(volume, k).required = true;
      val(volume, k).min = '0.000001';
    }
    const equip = val(volume, 'equipment'),
      mode = val(volume, 'transport');
    function guard() {
      result.hidden = true;
      const small = equip.value === '20DC';
      $('#pair').hidden = !small;
      const text =
        small && !val(volume, 'paired').checked
          ? 'Одиночный 20DC отправляется морем либо в паре на Ж/Д'
          : equip.value === 'FR'
            ? 'Flat Rack не отправляется по Ж/Д. Нужна проверка негабарита.'
            : '';
      $('#rule').textContent = text;
      mode.querySelector('[value=rail]').disabled = !!text;
      if (text && mode.value === 'rail') mode.value = 'sea';
      if (equip.value === 'truck') mode.value = 'auto';
      const container = ['20DC', '40HC', 'FR'].includes(equip.value);
      mode.querySelector('[value=auto]').disabled = container;
      if (container && mode.value === 'auto') mode.value = 'all';
    }
    volume.oninput = guard;
    guard();

    handle(volume, 'Проверяем габариты…', async (b) => {
      const mm = dims(b),
        count = +b.count;
      const total = mm.reduce((a, v) => a * v, count) / 1e9,
        weight = count * b.kg;
      if (![total, weight].every((n) => Number.isFinite(n) && n > 0)) throw Error('Проверьте размеры и вес');
      const containers = JSON.parse(volume.dataset.equipment);
      const trucks = [
        ['82', 82, 82],
        ['90', 90, 90],
        ['96–100', 96, 100],
        ['110–120', 110, 120],
        ['127', 127, 127],
      ];
      let out =
        row('Общий объём', num(total, 8) + ' м³') +
        row('Общий вес', num(weight, 4) + ' кг') +
        row('Плотность', num(weight / total) + ' кг/м³');
      for (const [name, l, w, h, cap, door, limitKg] of containers.reverse()) {
        if (!['auto', name].includes(b.equipment) || b.transport === 'auto') continue;
        const limit = window.iomaCapacity.capacity(mm,[l,w,h],door);
        const fit = weight <= limitKg && total <= cap && limit >= count;
        const paired = name === '20DC' && b.transport === 'rail' && !b.paired;
        out += row(
          name + ' · ' + l + ' × ' + w + ' × ' + h + ' мм · ' + cap + ' м³ · ' + num(limitKg) + ' кг',
          paired
            ? 'Только в паре'
            : fit
              ? 'Вмещает'
              : weight > limitKg || total > cap
                ? 'Превышен лимит'
                : 'Проверьте схему погрузки',
        );
      }
      if (['auto', 'truck'].includes(b.equipment) && ['all', 'auto'].includes(b.transport)) {
        for (const [name, min, max] of trucks)
          out += row(
            'Фура · ' + name + ' м³',
            total > max || weight > 20000
              ? 'Превышен ориентир'
              : total > min
                ? 'Нужна увеличенная фура'
                : 'По объёму и весу подходит',
          );
      }
      show(
        result,
        `<dl>${out}</dl><p>Оценка контейнеров учитывает поворот одинаковых мест, дверной проём и укладку рядами. Для фур проверены объём и ориентир 20 т. Сверьте размеры кузова и возможность штабелирования.</p>
      ${b.equipment === 'FR' ? '<button id="fr">Запросить спецперевозку</button>' : `<a class="button primary" href="/calculator?weight=${weight}&amp;volume=${+total.toFixed(9)}&amp;count=${count}&amp;length=${+b.length}&amp;width=${+b.width}&amp;height=${+b.height}&amp;unit=${b.unit}&amp;equipment=${b.equipment}&amp;paired=${b.paired ? '1' : '0'}&amp;transport=${b.transport}">Перейти к расчёту →</a>`}`,
      );
      if ($('#fr'))
        $('#fr').onclick = () => lead(null, 'Flat Rack · ' + mm.join(' × ') + ' мм · ' + weight + ' кг', {...b,weight,volume:total});
    });
  }
  if (calc && params.has('equipment')) {
    const t = val(calc, 'transport');
    const small = params.get('equipment') === '20DC' && params.get('paired') !== '1';
    if (small) {
      if (t) t.querySelector('[value=rail]').disabled = true;
      $('#parsed').textContent = 'Одиночный 20DC отправляется морем либо в паре на Ж/Д';
    }
    const mode = params.get('transport');
    if (t && ['sea', 'rail', 'auto', 'air'].includes(mode) && !(small && mode === 'rail')) t.value = mode;
    calc.addEventListener('formdata', (ev) => {
      ev.formData.set('equipment', params.get('equipment'));
      if (params.get('paired') === '1') ev.formData.set('paired', '1');
      if (!professional && ['sea', 'rail', 'auto'].includes(mode) && !(small && mode === 'rail'))
        ev.formData.set('transport', mode);
    });
  }
  if ($('#baseRates'))
    load($('#baseRates'), async (form) => {
      let { tariffs, defaults } = await api('/api/tariffs');
      const labels = {
        perKg: 'USD за кг',
        perM3: 'USD за м³',
        minUsd: 'Минимум, USD',
        minM3: 'Минимум, м³',
        factor: 'Плотность, кг/м³',
        price: 'Ставка за единицу, USD',
      };
      const input = (key, label, value) =>
        `<label>${label}<input name="${key}" type="number" min="0" step="any" required value="${+value}"></label>`;
      const standards = [
        ['dc20', '20DC'],
        ['fcl_rail', '40HC'],
      ]
        .map(
          ([key, label]) =>
            '<strong>' +
            label +
            '</strong><div class="grid">' +
            Object.entries({
              lengthMm: 'Длина, мм',
              widthMm: 'Ширина, мм',
              heightMm: 'Высота, мм',
              capM3: 'Объём, м³',
              capKg: 'Вес, кг',
            })
              .map(
                ([field, title]) =>
                  `<label>${title}<input name="${key}.${field}" type="number" min="${field === 'capM3' ? '0.01' : '1'}" max="${defaults[key][field]}" step="${field === 'capM3' ? '0.01' : '1'}" required value="${tariffs[key][field]}"></label>`,
              )
              .join('') +
            '</div>',
        )
        .join('');
      form.innerHTML =
        '<h2>Стандарты контейнеров</h2>' +
        standards +
        '<h2>Базовые ставки</h2><p>Используются при отсутствии действующего тарифа агента.</p>' +
        Object.entries(modes)
          .filter(([k]) => tariffs[k])
          .map(
            ([k, name]) =>
              '<strong>' +
              name +
              '</strong><div class="grid">' +
              Object.entries(labels)
                .filter(([key]) => key in tariffs[k])
                .map(([key, label]) => input(k + '.' + key, label, tariffs[k][key]))
                .join('') +
              '</div>',
          )
          .join('') +
        '<div class="grid">' +
        input('exwChinaUsd', 'Забор в Китае, USD', tariffs.exwChinaUsd) +
        input('dangerousPct', 'Опасный груз, %', tariffs.dangerousPct) +
        '</div><button class="primary">Сохранить базовые ставки</button><p role="status"></p>';
      const previews=['ltl_auto','lcl_rail','lcl_sea'].map(k=>{
        const field=name=>form.elements.namedItem(k+'.'+name);
        const note=document.createElement('small');
        field('perKg').closest('.grid').after(note);
        return ()=>{
          const read=name=>Number(field(name).value);
          const factor=read('factor');
          field('perKg').readOnly=factor>0;
          const base=t=>Math.max(10,10*Math.round(Math.max(Math.max(1,t.minM3,t.factor?500/t.factor:0)*t.perM3,t.factor?0:500*t.perKg)/10));
          const example=base(Object.fromEntries(['factor','perKg','perM3','minM3'].map(n=>[n,read(n)])));
          note.textContent=(factor?'Берём больший объём из фактического, веса / плотности и минимума. Ставка за кг не применяется.':'Берём большую сумму по весу или объёму с учётом минимума.')+' База за 500 кг и 1 м³ · '+base(tariffs[k])+' → '+example+' USD';
        };
      });
      const preview=()=>previews.forEach(update=>update());
      form.addEventListener('input',preview);
      preview();
      handle(form, 'Сохраняем…', async (values) => {
        const next = structuredClone(tariffs);
        for (const [key, v] of Object.entries(values)) {
          const [k, field] = key.split('.');
          if (field) next[k][field] = +v;
          else next[k] = +v;
        }
        const saved = await api('/api/tariffs', { tariffs: next }, 16000, 'PUT');
        tariffs = saved.tariffs;
        for (const input of form.querySelectorAll('input')) {
          const [k, field] = input.name.split('.');
          input.value = field ? tariffs[k][field] : tariffs[k];
        }
        preview();return 'Базовые ставки сохранены';
      });
    });
  if ($('#tariffs'))
    load($('#tariffs'), async (form) => {
      const { fields, history } = await api('/api/contract/settings');
      const groups = [
        ['Перевозка и терминал', 'markups.'],
        ['Терминал и сдача порожнего контейнера', 'arrival.'],
        ['Таможенное оформление', 'declarant.'],
        ['Честный знак', 'chz.'],
        ['Другие ставки', ''],
      ];
      const grouped = new Set();
      form.innerHTML =
        groups
          .map(([label, key]) => {
            const list = fields.filter((f) => !grouped.has(f.key) && f.key.startsWith(key));
            if (!list.length) return '';
            return (
              '<h2>' +
              label +
              '</h2><div class="grid">' +
              list
                .map((f) => {
                  grouped.add(f.key);
                  return `<label>${e(f.label)}<input type="number" required step="any" min="${f.min}" max="${f.max}" name="${e(f.key)}" value="${f.value}"></label>`;
                })
                .join('') +
              '</div>'
            );
          })
          .join('') +
        `<label>Причина изменения<input required minlength="3" maxlength="300" name="reason"></label>
      <button class="primary">Сохранить ставки</button><p role="status"></p>
      <details><summary>История изменений</summary>${history.map((h) => '<p>' + e(new Date(h.at).toLocaleDateString('ru-RU')) + ' · ' + e(h.reason) + '</p>').join('') || '<p>Пока нет изменений</p>'}</details>`;
      handle(form, 'Сохраняем…', async (b) => {
        const values = {};
        for (const f of fields) if (+b[f.key] !== +f.value) values[f.key] = +b[f.key];
        if (!Object.keys(values).length) return 'Ставки не изменились';
        await api('/api/contract/settings', { values, reason: b.reason }, 16000, 'PUT');
        fields.forEach((f) => (f.value = +b[f.key]));
        val(form, 'reason').value = '';
        return 'Ставки сохранены. Новые расчёты используют эти значения.';
      });
    });
  if ($('#company'))
    load($('#company'), async (form) => {
      const { entities, publicEntityId } = await api('/api/company');
      form.innerHTML = `<h2>Реквизиты для сайта</h2><p>Банковские реквизиты и адрес выбранной компании будут опубликованы в разделе «Контакты».</p>
      <label>Публичное юрлицо<select name="id"><option value="">Не публиковать</option>${entities.map((x) => '<option value="' + e(x.id) + '">' + e(x.name) + ' · ' + e(x.inn) + '</option>').join('')}</select></label>
      <button class="primary">Сохранить выбор</button><p role="status"></p><a href="/rabota#company">Редактировать юрлица в CRM →</a>`;
      val(form, 'id').value = publicEntityId || '';
      handle(form, 'Обновляем…', async (b) => {
        await api('/api/company/public', b, 16000, 'PUT');
        location.reload();
      });
    });
  if ($('#editor')) {
    const form = $('#editor');
    let editing = '';
    const draft = $('#draftArticle'),
      note = $('#draftNote'),
      preview = $('#draftPreview');
    const discard = () => {
      preview.replaceChildren();
      preview.hidden = true;
      note.textContent = '';
    };
    val(form, 'link').addEventListener('input', discard);
    form.addEventListener('reset', discard);
    draft.onclick = async () => {
      const input = val(form, 'link');
      if (!input.reportValidity()) return;
      discard();
      const link = input.value,
        slug = editing;
      draft.disabled = true;
      draft.ariaBusy = 'true';
      report(note, 'Читаем источник и проверяем цифры…');
      try {
        const { item } = await api(
          '/api/admin/news/draft',
          { link, outlet: val(form, 'outlet').value },
          110000,
        );
        if (input.value !== link || slug !== editing) return;
        const body = [item.lead, ...item.paras, 'Что это значит для импортёра', ...item.impact].filter(
          Boolean,
        );
        preview.hidden = false;
        preview.innerHTML = `<h3>${e(item.title)}</h3>${body.map((x) => `<p>${e(x)}</p>`).join('')}<button type="button">Заменить текст в редакторе</button>`;
        preview.querySelector('button').onclick = () => {
          for (const k of ['title', 'outlet', 'author', 'originalAuthor']) val(form, k).value = item[k] || '';
          val(form, 'body').value = body.join('\n\n');
          discard();
        };
        report(note, 'Черновик готов. Сверьте его с оригиналом.');
      } catch (err) {
        report(note, err.message, true);
      } finally {
        draft.disabled = false;
        draft.removeAttribute('aria-busy');
      }
    };
    const refresh = () =>
      load($('#publications'), async (box) => {
        const { items } = await api('/api/admin/news');
        box.innerHTML =
          '<h2>Публикации</h2>' +
          items
            .map(
              (item, i) =>
                `<article class="panel"><a href="/news/${encodeURIComponent(item.slug)}">${e(item.title)}</a>${item.needsReview ? '<small>Требует доработки · скрыто из ленты</small>' : ''}<button data-edit="${i}">Редактировать</button><button data-photos="${i}">Подобрать фото</button><small role="status"></small></article>`,
            )
            .join('');
        for (const btn of box.querySelectorAll('[data-photos]'))
          btn.onclick = async () => {
            btn.disabled = true;
            btn.ariaBusy = 'true';
            const out = btn.nextElementSibling;
            try {
              await api('/api/admin/news/photos', { slug: items[btn.dataset.photos].slug }, 30000);
              report(out, 'Иллюстрации обновлены');
            } catch (err) {
              report(out, err.message, true);
            } finally {
              btn.disabled = false;
              btn.ariaBusy = 'false';
            }
          };
        for (const btn of box.querySelectorAll('[data-edit]'))
          btn.onclick = () => {
            const p = items[btn.dataset.edit];
            discard();
            editing = p.slug;
            for (const key of ['title', 'author', 'outlet', 'link', 'originalAuthor'])
              val(form, key).value = p[key] || '';
            val(form, 'body').value = [
              p.lead,
              ...p.paras,
              ...(p.impact?.length ? ['Что это значит для импортёра', ...p.impact] : []),
            ]
              .filter(Boolean)
              .join('\n\n');
            form.querySelector('.primary').textContent = 'Сохранить статью';
            form.querySelector('[role=status]').textContent = '';
            val(form, 'title').focus();
          };
      });
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.textContent = 'Новая статья';
    reset.onclick = () => {
      editing = '';
      form.reset();
      form.querySelector('.primary').textContent = 'Опубликовать';
    };
    form.append(reset);
    handle(form, 'Публикуем…', async (b) => {
      const { slug } = await api('/api/admin/news', { ...b, slug: editing });
      reset.click();
      await refresh();
      return 'Опубликовано · /news/' + slug;
    });
    refresh();
  }
  const listen = $('#listen');
  if (listen && 'speechSynthesis' in window) {
    listen.hidden = false;
    const reset = () => {
      listen.textContent = 'Слушать статью';
      listen.setAttribute('aria-pressed', 'false');
    };
    listen.onclick = () => {
      if (listen.getAttribute('aria-pressed') === 'true') {
        speechSynthesis.cancel();
        reset();
        return;
      }
      listen.textContent = 'Остановить';
      listen.setAttribute('aria-pressed', 'true');
      const text = all('.reading h1,.reading h2,.reading>p:not(.meta),.reading li')
        .map((x) => x.textContent)
        .join('. ');
      const voice = new SpeechSynthesisUtterance(text);
      voice.lang = document.documentElement.lang;
      voice.onend = voice.onerror = reset;
      speechSynthesis.speak(voice);
    };
    window.addEventListener('pagehide', () => speechSynthesis.cancel());
  }
  const more = $('#moreCards');
  if (more) {
    $('#feed').append(more.content);
    more.remove();
  }
  const fab = $('#assistant');
  const positionKey = 'ioma.chat.position';
  let position,
    drag,
    moved = false;
  try {
    position = JSON.parse(read(positionKey));
  } catch {}
  function place(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      for (const key of ['left', 'top', 'bottom', 'right']) fab.style.removeProperty(key);
      return;
    }
    fab.style.right = fab.style.bottom = 'auto';
    fab.style.left = 'clamp(4px,' + x + 'px,calc(100% - var(--size) - 4px))';
    fab.style.top = 'clamp(4px,' + y + 'px,calc(100dvh - var(--size) - 4px))';
  }
  function restore() {
    place(position?.left ?? position?.x, position?.top ?? position?.y);
  }
  restore();

  fab.onpointerdown = (ev) => {
    if (!ev.isPrimary || ev.button !== 0) return;
    moved = false;
    const { x, y } = fab.getBoundingClientRect();
    drag = { x, y, id: ev.pointerId, startX: ev.clientX, startY: ev.clientY };
    fab.setPointerCapture(ev.pointerId);
  };
  fab.onpointermove = (ev) => {
    if (drag?.id !== ev.pointerId) return;
    const dx = ev.clientX - drag.startX,
      dy = ev.clientY - drag.startY;
    if (!moved && Math.hypot(dx, dy) < 6) return;
    moved = true;
    place(drag.x + dx, drag.y + dy);
  };
  fab.onpointerup = (ev) => {
    if (drag?.id !== ev.pointerId) return;
    drag = null;
    if (moved) {
      const { x, y } = fab.getBoundingClientRect();
      position = { left: x, top: y };
      save(positionKey, JSON.stringify(position));
    }
  };
  fab.onpointercancel = () => {
    drag = null;
    restore();
  };
  let chatWindow;
  const hint = $('#assistantHint');
  const disabledKey = 'ioma.assistant.hint.dismissed';
  const hideHint = () => {
    hint.hidden = true;
  };
  function locateHint() {
    if (hint.hidden) return;
    const r = fab.getBoundingClientRect(),
      w = hint.offsetWidth,
      h = hint.offsetHeight;
    const align = (n, max) => Math.max(8, Math.min(n, max - 8));
    const side = r.left >= w + 18 ? -1 : innerWidth - r.right >= w + 18 ? 1 : 0;
    const x = side < 0 ? r.left - w - 10 : side > 0 ? r.right + 10 : r.left + (r.width - w) / 2;
    const y = side ? r.top + (r.height - h) / 2 : r.top >= h + 18 ? r.top - h - 10 : r.bottom + 10;
    hint.style.left = align(x, innerWidth - w) + 'px';
    hint.style.top = align(y, innerHeight - h) + 'px';
  }
  function suggestHelp() {
    if (
      read(disabledKey) ||
      document.hidden ||
      drag ||
      document.querySelector(
        'dialog[open],.menu-open,[aria-expanded="true"]:focus,.flyout.expanded,#metrics:not([hidden]),form[aria-busy=true]',
      ) ||
      document.activeElement?.matches('input,select,textarea,[contenteditable]')
    )
      return;
    try {
      sessionStorage.setItem('ioma.chat.greeted', '1');
    } catch {}
    hint.hidden = false;
    locateHint();
    setTimeout(hideHint, 8500);
  }
  hint.querySelector('button').onclick = () => {
    save(disabledKey, '1');
    hideHint();
    fab.focus({ preventScroll: true });
  };
  document.addEventListener('pointerdown', (ev) => {
    if (!hint.contains(ev.target)) hideHint();
  });
  document.addEventListener('visibilitychange', hideHint);
  document.addEventListener('focusin', (ev) => {
    if (ev.target.matches('input,select,textarea,[contenteditable],#burger')) hideHint();
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') hideHint();
  });
  window.addEventListener('resize', () => {
    if (!drag) restore();
    locateHint();
  });
  window.addEventListener('scroll', hideHint, { passive: true });
  document.addEventListener('ioma-language', locateHint);
  let idle;
  function scheduleHint() {
    clearTimeout(idle);
    if (read(disabledKey) || document.hidden) return;
    try {
      if (sessionStorage.getItem('ioma.chat.greeted')) return;
    } catch {}
    idle = setTimeout(suggestHelp, 30000);
  }
  for (const type of [
    'pointerdown',
    'pointermove',
    'keydown',
    'input',
    'scroll',
    'visibilitychange',
    'close',
  ])
    document.addEventListener(type, scheduleHint, { passive: true, capture: true });
  scheduleHint();

  function openChat() {
    hideHint();
    try {
      sessionStorage.setItem('ioma.chat.greeted', '1');
    } catch {}
    clearTimeout(idle);
    goal('assistant_open');
    if (!chatWindow) {
      chatWindow = document.createElement('dialog');
      chatWindow.className = 'chat ym-hide-content';
      chatWindow.setAttribute('aria-label', 'AI-ассистент');
      chatWindow.innerHTML = `<div class="chat-head"><strong>AI-ассистент</strong><button aria-label="Закрыть">×</button></div><div id="messages" role="log"><p>Что вы хотите перевезти? Расскажите про груз или прикрепите инвойс.</p></div><div class="suggestions"><button data-ask>Какие документы нужны?</button><button data-ask>Чем EXW отличается от FOB?</button></div>
      <form id="chat"><div class="composer"><button id="attach" type="button" title="Прикрепить документы" aria-label="Прикрепить документы"><svg viewBox="0 0 24 24"><path d="M20 11 11 20a6 6 0 0 1-8-9l9-9a4 4 0 1 1 6 6l-9 9a2 2 0 1 1-3-3l8-8"/></svg></button><input hidden type="file" name="file" multiple><textarea aria-label="Сообщение" placeholder="Ваш вопрос" name="text" rows="1" maxlength="4000"></textarea><button class="primary">Отправить</button></div><button type="button" id="attachments" aria-label="Убрать файлы" hidden></button><p role="status"></p></form>`;
      document.body.append(chatWindow);
      chatWindow.querySelector('.chat-head button').onclick = () => chatWindow.close();
      chatWindow.onclick = (ev) => {
        const r = chatWindow.getBoundingClientRect();
        if (
          ev.target === chatWindow &&
          (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom)
        )
          chatWindow.close();
      };
      document.addEventListener('keydown',ev=>{
        if(ev.key==='Escape' && chatWindow.open && !document.querySelector(':modal') && !ev.defaultPrevented)chatWindow.close();
      });
      setupChat($('#chat'));
    }
    if(chatWindow.open){chatWindow.close();return;}
    if(matchMedia('(min-width: 901px)').matches)chatWindow.show();
    else chatWindow.showModal();
  }
  fab.onclick = (ev) => {
    if (!moved || !ev.detail) openChat();
    moved = false;
  };
  all('[data-chat]').forEach(
    (el) =>
      (el.onclick = (ev) => {
        ev.preventDefault();
        openChat();
      }),
  );
  if (location.pathname === '/ai-assistant') openChat();
  function setupChat(chat) {
    let id = '',
      history = [];
    const files = val(chat, 'file'),
      names = $('#attachments');
    const textArea = val(chat, 'text');
    textArea.oninput = () => {
      textArea.style.height = 'auto';
      textArea.style.height = Math.min(98, textArea.scrollHeight) + 'px';
    };
    $('#attach').onclick = () => files.click();
    function clearFiles() {
      files.value = '';
      names.hidden = true;
      names.textContent = '';
    }
    chat.onreset = () => {
      clearFiles();
      textArea.style.height = '';
    };
    names.onclick = clearFiles;
    files.onchange = () => {
      names.hidden = !files.files.length;
      names.textContent = Array.from(files.files, (x) => x.name).join(' · ') + ' ×';
    };
    function send(t) {
      val(chat, 'text').value = t;
      chat.requestSubmit();
    }
    all('[data-ask]').forEach((b) => (b.onclick = () => send(b.textContent)));
    handle(chat, 'Готовим ответ…', async (b) => {
      const files = Array.from(val(chat, 'file').files),
        text = b.text.trim();
      if (!text && !files.length) throw Error('Введите вопрос или приложите документ.');
      if (files.length > 3) throw Error('Прикрепите до трёх файлов.');
      const fd = new FormData();
      files.forEach((f) => fd.append('file', f));
      fd.set('text', text);
      fd.set('history', JSON.stringify(history.slice(-8)));
      fd.set('calcId', id);
      fd.set('lang', document.documentElement.lang);
      const box = $('#messages');
      box.insertAdjacentHTML(
        'beforeend',
        `<p class="mine">${e(text || files.map((f) => f.name).join(', '))}</p>`,
      );
      box.scrollTop = box.scrollHeight;
      const r = await api('/api/logist', fd, 100000);
      id = r.reset ? '' : r.calcId || id;
      history.push({ role: 'user', text }, { role: 'assistant', text: r.answer });
      box.insertAdjacentHTML('beforeend', `<p>${e(r.answer)}</p>`);
      for (const x of r.buttons || []) {
        if (x.href && !/^(https:\/\/|\/api\/)/.test(x.href)) continue;
        const el = document.createElement(x.href ? 'a' : 'button');
        el.textContent = x.label;
        if (x.href) el.href = x.href;
        else el.onclick = () => send(x.send || x.text || x.value || x.label);
        box.append(el);
      }
      box.scrollTop = box.scrollHeight;
      chat.reset();
    });
  }
  function recent() {
    try {
      return JSON.parse(read('iomaRecent', '[]')).filter((x) => /^[a-f0-9]{16}$/.test(x));
    } catch {
      return [];
    }
  }
  const stamp = (val) => (val ? new Date(val).toLocaleString(document.documentElement.lang) : '—');
  const financeFields = {
    agreed: 'Согласовано по КП',
    received: 'Получено от клиента',
    logistics: 'Логистика',
    customs: 'Таможня',
    services: 'Услуги',
  };
  function tracker(x) {
    const pos = x.stages.findIndex((s) => s.key === x.stage);
    const interval=[x.etaFrom,x.etaTo].filter(Boolean);
    const eta=[interval.join(' – '),x.eta].filter(Boolean).join(' · ');
    const today = Date.parse(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Moscow' }));
    const days = (interval.length?interval:[x.eta]).filter(Boolean).map((d) => {
      const iso = String(d).replace(/^(\d{2})\.(\d{2})\.(\d{4})$/, '$3-$2-$1');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return NaN;
      return (Date.parse(iso) - today) / 86400000;
    });
    const remaining =
      x.stage !== 'done' && days.length && days.every(Number.isFinite) && days.at(-1) >= 0
        ? row('Осталось дней', [...new Set(days.map((n) => Math.max(0, n)))].join('–'))
        : x.stage!=='done' && days.at(-1)<0 ? row('Прогноз','Срок прошёл. Ждём уточнения.') : '';
    const city =
      x.nowCity ||
      x.dislocStation ||
      { wh: x.whCity, customs: x.customsPlace, border: x.crossing, done: x.to }[x.stage];
    return `<h2>${e(x.stageName)}</h2><ol class="journey">${x.stages.map(({ label }, i) => `<li class="${i < pos ? 'past' : ''}" ${i === pos ? 'aria-current="step"' : ''}>${e(label)}</li>`).join('')}</ol>
      <dl>${row('Местоположение', city || 'Уточняется')}${row(x.stage === 'done' ? 'Доставлен' : 'Прогноз прибытия', x.stage === 'done' ? stamp(x.stageAt.done) : eta || 'Уточняется')}${remaining}</dl>
      <details><summary>История перевозки</summary>${x.events
        .slice()
        .reverse()
        .map(
          (v) =>
            `<p><small>${stamp(v.date)}</small> · ${e(x.stages.find((z) => z.key === v.stage)?.label)} ${e(v.note)}</p>`,
        )
        .join('')}</details>`;
  }
  function financeCard(x, path) {
    const f = x.finance;
    return `<div class="actions"><h2>Финансовая сводка</h2><a href="${path}/report.pdf">PDF ↓</a><a href="${path}/report.xlsx">Excel ↓</a></div>
      <dl class="money">${row(financeFields.agreed, rub(f.agreed))}${row(financeFields.received, rub(f.received))}${row(f.partial?'Учтено на текущий момент':'Израсходовано', rub(f.spent))}${row(f.balance < 0 ? 'Переплата' : 'Остаток к оплате', rub(f.balance == null ? null : Math.abs(f.balance)))}</dl>
      <details><summary>Расходы по этапам</summary><dl>${['logistics', 'customs', 'services'].map((k) => row(financeFields[k], rub(f[k]))).join('')}</dl></details>`;
  }
  const dateInput=s=>String(s||'').replace(/^(\d\d)\.(\d\d)\.(\d{4})$/, '$3-$2-$1').slice(0,10);
  function manageShipment(x, path) {
    const f = x.finance;
    const field = (label, key, value, attr = '') =>
      `<label>${label}<input name="${key}" value="${e(value)}" ${attr}></label>`;
    const options = (values, current) =>
      Object.entries(values)
        .map(([k, v]) => `<option value="${e(k)}" ${k === current ? 'selected' : ''}>${e(v)}</option>`)
        .join('');
    return `<form id="editShipment" class="panel"><h2>Обновить данные груза</h2>
    <div class="grid"><label>Схема работы<select name="scheme">${options({ '': 'Уточняется', freight: 'Только логистика', customs: 'Логистика и растаможка', supply: 'Под ключ с УПД' }, f.scheme)}</select></label>
    <label>Этап<select name="stage">${options({ '': 'Без изменений', ...Object.fromEntries(x.stages.map((s) => [s.key, s.label])) }, x.stage)}</select></label>
    ${field('Через', 'waypoint', f.waypoint)}${field('Местоположение', 'nowCity', x.nowCity)}
    ${field('Тип контейнера или фуры', 'equipment', x.equipment, 'maxlength="80"')}${field('Мест', 'places', x.places, 'type="number" min="1" step="1"')}
    ${field('Номер перевозчика','trackNo',x.trackNo,'maxlength="40"')}
    ${field('Прибытие с','etaFrom',dateInput(x.etaFrom),'type="date"')}${field('Прибытие по','etaTo',dateInput(x.etaTo),'type="date"')}
    ${field('Примечание к прогнозу', 'eta', x.eta, 'maxlength="40"')}${field('Комментарий для клиента', 'eventNote', '')}
    ${Object.entries(financeFields)
      .map(([k, v]) => field(v + ' · ₽', k, f[k], 'inputmode="decimal"'))
      .join('')}</div>
    <small>Пустое поле означает, что сумма ещё не подтверждена. Если оплаты не было, укажите 0.</small>
    <button class="primary">Сохранить изменения</button><p role="status"></p></form>`;
  }
  function documents(x, path) {
    const docs = x.docs,
      active = docs.filter((d) => !d.archived),
      mine = active.filter((d) => d.owner === (admin ? 'staff' : 'client'));
    const link = (d) =>
      `<div class="doc"><a translate="no" href="${path}/docs/${e(d.id)}">${e(d.name)} ↓</a><small><span>Версия</span> ${d.version} · <span>${d.archived ? 'Архив' : 'Актуальный'}</span> · ${stamp(d.uploadedAt)}</small></div>`;
    const list = (owner) =>
      active
        .filter((d) => d.owner === owner)
        .map((d) => {
          const prev = docs.filter((a) => a.groupId === d.groupId && a.archived).reverse();
          return (
            link(d) +
            (prev.length
              ? `<details><summary>История версий</summary>${prev.map(link).join('')}</details>`
              : '')
          );
        })
        .join('') || '<small>Документов пока нет</small>';
    return `<div class="actions"><h2>Документы</h2>${docs.length ? `<a href="${path}/docs.zip">Все документы ZIP ↓</a>` : ''}</div>
      <h3>От логиста</h3>${list('staff')}<h3>От клиента</h3>${list('client')}
      <form id="sendDoc"><div class="grid">${mine.length ? `<label>Версия<select name="previousId"><option value="">Определить по имени файла</option>${mine.map((d) => `<option translate="no" value="${e(d.id)}">${e(d.name)} · v${d.version}</option>`).join('')}</select></label>` : ''}
      <label>Документ<input type="file" required name="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.xls,.xlsx,.doc,.docx,.csv,.txt,.zip"></label></div>
      <small class="quota"></small><small>При совпадении имени предыдущая версия сохранится в архиве.</small>
      <button class="primary">Загрузить документ</button><p role="status"></p></form>`;
  }
  function detail(box, x) {
    const path = '/api/shipments/' + encodeURIComponent(x.id);
    const head = `<a href="#shipments">← Все грузы</a><div class="shipment-head"><small translate="no">№ ${e(x.number)}${x.trackNo ? ' · ' + e(x.trackNo) : ''}</small><h2 translate="no">${e(x.cargo || x.number)}</h2><strong translate="no">${e([x.from, x.finance.waypoint, x.to].filter(Boolean).join(' → '))}</strong>
</div>`;
    const parameters = `<section class="panel"><h2>Параметры груза</h2><dl>${row('Груз', x.cargo || 'Уточняется')}${row('Вес', x.weight ? num(x.weight) + ' кг' : 'Уточняется')}${row('Объём', x.volume ? num(x.volume, 6) + ' м³' : 'Уточняется')}${row('Мест', x.places || 'Уточняется')}${row('Тип контейнера или фуры', x.equipment || 'Уточняется')}${row('Схема работы', x.finance.schemeName || 'Уточняется')}</dl></section>`;
    const archive=`<form class="panel" id="archive"><h3>${x.archivedAt?'Вернуть из архива':'Архивировать груз'}</h3><p>${x.archivedAt?e(x.archiveReason):'Доступ клиента будет приостановлен. История и документы сохранятся.'}</p><label>Причина<input name="reason" maxlength="240" required></label><button class="primary">${x.archivedAt?'Восстановить доступ':'В архив'}</button><p role="status"></p></form>`;
    box.innerHTML = `<article class="shipment">${head}<section class="panel">${tracker(x)}<small><span>Обновлено</span> · ${stamp(x.updatedAt)}</small><span id="sync" role="status"></span></section>
      <section class="panel">${financeCard(x, path)}</section>${parameters}${admin ? manageShipment(x, path) : ''}<section class="panel">${documents(x, path)}</section>${admin?archive:''}</article>`;
    if(admin){
      if(x.archivedAt)box.innerHTML=head+archive;
      handle($('#archive'),'Сохраняем…',async b=>{
        await api(path+(x.archivedAt?'/restore':''),{...b,revision:x.updatedAt},16000,x.archivedAt?'POST':'DELETE');
        route();
      });
      if(x.archivedAt)return;
    }
    handle($('#editShipment'), 'Сохраняем…', async (b) => {
      const finance = { scheme: b.scheme, waypoint: b.waypoint };
      for (const key in financeFields) finance[key] = b[key];
      await api(
        path,
        {
          finance,
          revision: x.updatedAt,
          stage: b.stage,
          nowCity: b.nowCity,
          equipment: b.equipment,
          places: b.places || undefined,
          eta:b.eta, etaFrom:b.etaFrom, etaTo:b.etaTo, trackNo:b.trackNo,
          eventNote: b.eventNote,
        },
        16000,
        'PATCH',
      );
      route();
    });
    let upload;
    function wireUpload() {
      upload = $('#sendDoc');
      const quota=upload.querySelector('.quota');
      function preview(){
        const remain=64*1024*1024-x.docs.reduce((s,d)=>s+d.size,0);
        const files=60-x.docs.length;
        const file=upload.elements.file.files[0];
        const previous=upload.elements.previousId?.value;
        const key=name=>name.normalize('NFC').toLowerCase().replace(/[\s_.-]+(?:v|версия\s*)\d+(?=\.[^.]+$)/u,'').replace(/[_\s]+/g,' ');
        const prior=x.docs.find(d=>!d.archived&&d.owner===(admin?'staff':'client')&&(previous?previous===d.id:file&&key(file.name)===key(d.name)));
        const full=files<=0||remain<=0||file?.size>Math.min(remain,15*1024*1024);
        upload.querySelector('.primary').disabled=full;
        quota.textContent='Доступно '+files+' файлов · '+num(remain/1048576)+' МБ · до 15 МБ за раз. '+
          (full?'Недостаточно места или файл слишком велик. Свяжитесь с логистом.':prior?'Версия '+(prior.version+1):'Новый документ');
      }
      upload.onchange=preview;
      preview();
      handle(upload, 'Загружаем…', async () => {
        const { item, previousRevision } = await api(path + '/docs', new FormData(upload), 75000);
        if (!upload.isConnected) return;
        if (admin) {
          if (x.updatedAt === previousRevision) x.updatedAt = item.updatedAt;
          x.docs = item.docs;
          const section = upload.closest('section');
          section.innerHTML = documents(item, path);
          wireUpload();
          section.querySelector('[role=status]').textContent = 'Документ загружен';
          return;
        }
        detail(box, item);
        box.querySelector('#sendDoc [role=status]').textContent = 'Документ загружен';
      });
    }
    wireUpload();
    if (!admin) {
      const sync = box.querySelector('#sync');
      async function refresh() {
        if (!sync.isConnected) return;
        if (!document.hidden && !upload.elements.file.files.length && !upload.elements.previousId?.value) {
          try {
            const {item:next}=await api('/api/my/shipments/'+encodeURIComponent(x.id)+'?revision='+encodeURIComponent(x.updatedAt));
            if(!sync.isConnected)return;
            if(next && !upload.elements.file.files.length && !upload.elements.previousId?.value){
              const open=Array.from(box.querySelectorAll('details'),d=>d.open);
              const focus=Array.from(box.querySelectorAll('summary')).indexOf(document.activeElement);
              const y=window.scrollY;
              detail(box,next);
              box.querySelectorAll('details').forEach((d,i)=>d.open=!!open[i]);
              if(focus>=0)box.querySelectorAll('summary')[focus]?.focus({preventScroll:true});
              window.scrollTo({top:y,behavior:'instant'});
              return;
            }
            sync.textContent=' · На связи · '+new Date().toLocaleTimeString();
          } catch (err) {
            if(err.response?.error==='Груз не найден'){route();return;}
            sync.textContent = 'Нет обновлений. Проверьте подключение.';
          }
        }
        setTimeout(refresh, 30000);
      }
      setTimeout(refresh, 30000);
    }
  }
  async function shipments(box, filter) {
    const items = (await api(admin ? '/api/shipments' : '/api/my/shipments')).items;
    const selected = location.hash.slice(10);
    if (location.hash.startsWith('#shipment=')) {
      const x = items.find((v) => v.id === selected);
      if (!box.isConnected) return;
      if (x) return detail(box, x);
      box.innerHTML = '<p>Груз не найден</p><a href="#shipments">Все грузы</a>';
      return;
    }
    const update = () => {
      const q = filter?.value.trim().toLowerCase() || '';
      if (filter?.id === 'trackFilter' && !q) return;
      const exact=x=>q&&[x.number,x.trackNo].some(n=>n?.toLowerCase()===q)?1:0;
      box.innerHTML =
        items.slice().sort((a,b)=>exact(b)-exact(a)||Number(!!a.archivedAt)-Number(!!b.archivedAt))
          .filter((x) =>
            (filter?.id === 'trackFilter'
              ? [x.number, x.trackNo]
              : [x.number, x.trackNo, x.cargo, x.from, x.to]
            ).some((n) =>
              String(n || '')
                .toLowerCase()
                .includes(q),
            ),
          )
          .map(
            (x) =>
              `<a class="shipment-link panel" href="${admin ? '/admin' : '/lk'}#shipment=${e(x.id)}"><div translate="no"><small>№ ${e(x.number)}${x.trackNo?' · '+e(x.trackNo):''}${x.archivedAt?' · Архив':''}</small><h2>${e(x.cargo || x.trackNo || x.number)}</h2>${e(x.from)} → ${e(x.to)}</div><strong>${e(x.stageName)}</strong><span>→</span></a>`,
          )
          .join('') ||
        '<p>' +
          (q ? 'Груз с этим номером не найден.' : 'Здесь появятся ваши грузы после оформления перевозки.') +
          '</p>';
    };
    if (filter && filter.id !== 'trackFilter') filter.oninput = update;
    update();
  }
  function dashboard() {
    const root = $('#dispatch');
    const card = location.hash.startsWith('#shipment=');
    root.innerHTML = `${card ? '' : '<div class="actions"><button id="createShipment" class="primary">Создать груз</button><a href="/rabota">Открыть CRM →</a></div><div id="newShipment" hidden></div>'}${card ? '' : '<section class="panel"><h2>Входящие заявки</h2><div id="incoming"></div></section><label>Грузы<input id="findShipment" type="search" placeholder="Номер, груз или город"></label>'}<div id="dispatchList"></div>`;
    const create = $('#createShipment');
    if (create)
      create.onclick = () => {
        const slot = $('#newShipment');
        slot.hidden = !slot.hidden;
        create.setAttribute('aria-expanded', String(!slot.hidden));
        create.textContent = slot.hidden ? 'Создать груз' : 'Отменить';
        if (!slot.hidden && !slot.querySelector('form'))
          load(slot, async (box) => {
            const { items } = await api('/api/clients');
            const clients = items.filter((x) => x.active !== false);
            if (!clients.length) {
              box.innerHTML = '<a href="/rabota#clients">Сначала добавьте клиента →</a>';
              return;
            }
            box.innerHTML = `<form class="panel"><label>Клиент *<select required name="clientId"><option value="">Выберите клиента</option>${clients.map((x) => `<option value="${e(x.id)}">${e(x.company || x.name)} · ${e(x.email)}</option>`).join('')}</select></label>
        <div class="grid"><label>Груз *<input required name="cargo" maxlength="200"></label><label>Номер<input name="number" placeholder="Присвоим автоматически" maxlength="40"></label><label>Номер перевозчика<input name="trackNo" maxlength="40"></label><label>Откуда *<input required name="from" maxlength="120"></label><label>Куда *<input required name="to" maxlength="120"></label></div>
        <button class="primary">Создать и открыть карточку</button><p role="status"></p></form>`;
            handle(box.querySelector('form'), 'Создаём…', async (data) => {
              const { item } = await api('/api/shipments', data);
              location.hash = 'shipment=' + item.id;
            });
          });
      };
    load($('#dispatchList'), (box) => shipments(box, $('#findShipment')));
    if (!card)
      load($('#incoming'), async (box) => {
        const { items } = await api('/api/leads');
        const open = items.filter((x) => !['done', 'spam'].includes(x.status));
        if (!open.length) {
          box.innerHTML = '<small>Нет открытых заявок</small>';
          return;
        }
        const rows = open
          .map(
            (x, i) => `<tr>
          <td>${stamp(x.createdAt)}</td>
          <td translate="no">${e([x.name, x.contact].filter(Boolean).join(' · '))}</td>
          <td translate="no">${e([x.from, x.to, x.cargo, x.comment].filter(Boolean).join(' · '))}</td>
          <td><form id="lead-${i}" class="lead-row"><select name="status" aria-label="Статус заявки"><option value="new">Новая</option><option value="work" ${x.status === 'work' ? 'selected' : ''}>В работе</option><option value="done">Готово</option><option value="spam">Спам</option></select><button>Сохранить</button><p role="status"></p></form></td>
        </tr>`,
          )
          .join('');
        box.innerHTML = `<table><thead><tr><th>Дата</th><th>Контакт</th><th>Маршрут и груз</th><th>Статус заявки</th></tr></thead><tbody>${rows}</tbody></table>`;
        box.querySelectorAll('form').forEach((f, i) =>
          handle(f, 'Сохраняем…', async (b) => {
            await api('/api/leads/' + open[i].id, b, 16000, 'PATCH');
            dashboard();
          }),
        );
      });
  }

  async function load(box, fn) {
    box.innerHTML = '<div class="skeleton" aria-label="Загрузка"></div>';
    try {
      await fn(box);
    } catch (err) {
      const retry=document.createElement('button');
      retry.type='button';retry.textContent='Повторить';
      retry.onclick=()=>load(box,fn);
      box.replaceChildren(document.createTextNode(err.message+' '),retry);
    }
  }
  if ($('#trackSearch')) {
    const input = $('#trackFilter');
    const result = $('#shipments');
    const key = 'ioma.pendingTracking';
    input.oninput = () => {
      result.hidden = true;
      result.replaceChildren();
    };
    handle($('#trackSearch'), 'Ищем отправление…', async () => {
      const number = input.value.trim();
      if (!number) throw Error('Введите номер груза или накладной.');
      if (!client) {
        try {
          sessionStorage.setItem(key, number);
        } catch {}
        location.assign('/lk?next=tracking');
        return;
      }
      const holder = document.createElement('div');
      result.replaceChildren(holder);
      await shipments(holder, input);
      if (input.value.trim() === number) result.hidden = false;
    });
    if (client) {
      try {
        const pending = sessionStorage.getItem(key);
        sessionStorage.removeItem(key);
        if (pending && params.get('search') === 'pending') {
          input.value = pending;
          history.replaceState(null, '', '/tracking');
          $('#trackSearch').requestSubmit();
        }
      } catch {}
    }
  }
  function access() {
    const success = (role) =>
      location.replace(
        params.get('next') === 'settings'
          ? '/lk/settings'
          : params.get('next') === 'tracking'
            ? role === 'client'
              ? '/tracking?search=pending'
              : '/tracking'
            : params.has('tg')
              ? '/lk?tg=' + encodeURIComponent(params.get('tg'))
              : role === 'admin'
                ? '/admin'
                : '/lk',
      );
    handle($('#login'), 'Входим…', async (b, f) => {
      const r = b.code
        ? await api('/api/login/code', { code: b.code })
        : await api('/api/login', { ...b, remember: !!b.remember });
      if (r.need === 'code') {
        if (!val(f, 'code'))
          f.querySelector('.primary').insertAdjacentHTML(
            'beforebegin',
            `<label>${e(r.message || 'Код подтверждения')}<input name="code" required type="password"></label>`,
          );
        val(f, 'code').focus();
        return;
      }
      success(r.role || (await api('/api/me')).role);
    });
    handle($('#register'), 'Создаём аккаунт…', async (b) => {
      await api('/api/register', b);
      success();
    });
    handle($('#forgot'), 'Запрашиваем ссылку…', async (b) => (await api('/api/password/forgot', b)).message);
  }

  if ($('#directory')) {
    load($('#directory'), async (box) => {
      const { items } = await api('/api/crm/agents');
      const search = $('#findAgent');
      function render() {
        const q = search.value.trim().toLocaleLowerCase('ru');
        const results = items
          .map((a) => [a.company, a.contact, a.phone, a.email, a.site, (a.transport || []).join(', ')])
          .filter((fields) => fields.join(' ').toLocaleLowerCase('ru').includes(q));
        box.innerHTML = results.length
          ? '<div class="table-scroll"><table><thead><tr><th>Компания</th><th>Контакт</th><th>Телефон</th><th>Почта</th><th>Сайт</th><th>Направления</th></tr></thead><tbody>' +
            results
              .map((fields) => '<tr>' + fields.map((x) => '<td>' + e(x || '—') + '</td>').join('') + '</tr>')
              .join('') +
            '</tbody></table></div>'
          : '<p>Экспедиторы не найдены.</p>';
      }
      search.oninput = render;
      render();
    });
    handle($('#importRates'), 'Читаем предложение…', async (b, f) => {
      if (!b.text.trim() && !b.file?.size) throw Error('Выберите файл или вставьте текст.');
      const result = await api('/api/rates/import', new FormData(f), 90000);
      f.reset();
      return 'Добавлено ставок — ' + result.added;
    });
  }
  async function requests(box) {
    const { items } = await api('/api/my/leads');
    const states = { new: 'Принята', work: 'В работе', done: 'Закрыта' };
    box.innerHTML = items.length
      ? items
          .map(
            (x) =>
              `<article class="record"><small>${e(new Date(x.createdAt).toLocaleDateString('ru-RU'))} · ${states[x.status] || 'Принята'}</small><h2>${e([x.from, x.to].filter(Boolean).join(' → ') || 'Заявка на перевозку')}</h2><p>№ ${e(x.id)} · ${e(x.service||x.cargo)}</p>
                ${x.offer?`<p>${e(modes[x.offer.kind])} · ${e(x.offer.incoterms)} · ${range(x.offer.price,x.offer.maxPrice)} USD</p>`:''}
                ${x.files||x.pending?`<small>Документов сохранено · ${x.files}${x.pending?' · ожидаем ещё '+x.pending:''}</small>`:''}</article>`,
          )
          .join('')
      : '<p>Здесь появятся заявки, которые вы отправите из своего аккаунта.</p>';
    box.insertAdjacentHTML('beforeend', '<a href="/zayavka">Оставить заявку →</a>');
  }
  function updateIdentity(name) {
    const value = name.trim();
    $('#identity').textContent = ['Администратор', 'Клиент'].includes(value) ? '' : value;
    all('[data-initial]').forEach((el) => (el.textContent = Array.from(value)[0]?.toUpperCase() || '•'));
  }
  async function profile(box) {
    const user = await api('/api/account');
    if (!box.isConnected) return;
    const field = (name, label, attr = '') =>
      `<label>${label}<input name="${name}" value="${e(user[name])}" ${attr}></label>`;
    box.innerHTML = `<div class="photo-settings">
      <div class="photo-actions"><input id="photoFile" type="file" hidden accept="image/jpeg,image/png,image/webp">
      <button type="button" id="pickPhoto">Выбрать фото</button>
      <button type="button" id="removePhoto" ${user.hasAvatar ? '' : 'hidden'}>Удалить фото</button></div>
      <small role="status"></small></div>
      <form id="profile"><div class="grid">
      ${field('firstName', 'Имя', 'required maxlength="40" autocomplete="given-name"')}
      ${field('lastName', 'Фамилия', 'maxlength="40" autocomplete="family-name"')}
      ${field('middleName', 'Отчество', 'maxlength="40" autocomplete="additional-name"')}
      ${field('birthday', 'Дата рождения', 'type="date" autocomplete="bday"')}
      ${field('phone', 'Телефон', 'type="tel" autocomplete="tel" maxlength="40"')}
      ${field('telegramHandle', 'Telegram', 'placeholder="@username" maxlength="40"')}
      ${field('whatsapp', 'WhatsApp', 'type="tel" maxlength="40"')}
      ${field('email', client?'Почта · после сохранения это ваш логин':'Почта для связи · логин не изменится', 'type="email" autocomplete="email" maxlength="120" ' + (client ? 'required' : ''))}
      ${client ? '<label id="confirmEmail" hidden>Текущий пароль для изменения почты<input type="password" autocomplete="current-password" name="currentPassword" disabled></label>' : ''}</div>
      <fieldset><legend>Данные для сделок</legend><div class="grid">
      ${field('company', 'Компания или ИП', 'maxlength="120" autocomplete="organization"')}
      ${field('inn', 'ИНН', 'inputmode="numeric" maxlength="12" pattern="[0-9]{10}([0-9]{2})?"')}
      <label>Система налогообложения<select name="taxSystem">${['', 'УСНО', 'ОСНО'].map((k) => `<option value="${k}" ${user.taxSystem === k ? 'selected' : ''}>${k || 'Не указано'}</option>`).join('')}</select></label>
      <label class="check"><input type="checkbox" name="hasSignature" ${user.hasSignature ? 'checked' : ''}>Есть электронная подпись</label></div></fieldset>
      <button class="primary">Сохранить изменения</button><p role="status"></p></form>`;
    const form = box.querySelector('#profile');
    const email = val(form, 'email');
    if (client)
      email.oninput = () => {
        const changed = email.value.trim().toLowerCase() !== user.email;
        const password = val(form, 'currentPassword');
        $('#confirmEmail').hidden = password.disabled = !changed;
        password.required = changed;
        if (!changed) password.value = '';
      };
    handle(form, 'Сохраняем…', async (b) => {
      b.hasSignature = val(form, 'hasSignature').checked;
      const { item } = await api('/api/account', b, 16000, 'PATCH');
      updateIdentity(item.name);
      $('.menu-person strong').textContent = item.name;
      if (client) {
        const changed=user.email!==item.email;
        user.email = email.value = item.email;
        email.oninput();
        if(changed)return 'Профиль сохранён. Для следующего входа используйте новую почту.';
      }
      return 'Профиль сохранён';
    });
    const picker = $('#photoFile'),
      select = $('#pickPhoto'),
      remove = $('#removePhoto'),
      msg = box.querySelector('.photo-settings small');
    const preview = $('.account-person img');
    function display(img, src) {
      img.hidden = !src;
      img.previousElementSibling.hidden = !!src;
      if (src) img.src = src;
      else img.removeAttribute('src');
    }
    async function photo(file) {
      const button = file ? select : remove,
        old = button.textContent;
      button.ariaBusy = 'true';
      select.disabled = remove.disabled = true;
      button.textContent = file ? 'Загружаем…' : 'Удаляем…';
      const saved = preview.getAttribute('src');
      report(msg, '');
      try {
        let src;
        if (file) {
          if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024)
            throw Error('Выберите JPG, PNG или WebP до 8 МБ');
          const img = new Image(),
            url = URL.createObjectURL(file);
          try {
            img.src = url;
            await img.decode().catch(() => {
              throw Error('Не удалось прочитать фото');
            });
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 256;
            const size = Math.min(img.naturalWidth, img.naturalHeight);
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, 256, 256);
            ctx.drawImage(
              img,
              (img.naturalWidth - size) / 2,
              (img.naturalHeight - size) / 2,
              size,
              size,
              0,
              0,
              256,
              256,
            );
            src = canvas.toDataURL('image/jpeg', 0.86);
          } finally {
            URL.revokeObjectURL(url);
          }
          display(preview, src);
        }
        await api('/api/account/avatar', file ? { photo: src } : undefined, 20000, file ? 'PUT' : 'DELETE');
        all('.avatar-photo').forEach((img) => display(img, src));
        remove.hidden = !file;
        report(msg, file ? 'Фото сохранено' : 'Фото удалено');
      } catch (err) {
        display(preview, saved);
        report(msg, err.message, true);
      } finally {
        picker.value = '';
        button.textContent = old;
        button.removeAttribute('aria-busy');
        select.disabled = remove.disabled = false;
      }
    }
    select.onclick = () => picker.click();
    picker.onchange = () => {
      if (picker.files[0]) photo(picker.files[0]);
    };
    remove.onclick = () => photo(null);
  }

  function changePassword(box) {
    box.innerHTML = `<form id="changePassword"><label>Текущий пароль<input type="password" name="current" autocomplete="current-password" required></label>
    <label>Новый пароль<input type="password" name="next" autocomplete="new-password" minlength="8" required></label>
    <button class="primary">Сохранить пароль</button><p role="status"></p></form>`;
    handle(box.querySelector('form'), 'Сохраняем…', async (b, f) => {
      await api('/api/account/password', b);
      f.reset();
      return 'Пароль изменён';
    });
  }
  async function notifications(box) {
    const profile = await api('/api/account');
    if (!box.isConnected) return;
    box.innerHTML = `${client ? '<form id="alerts"><label class="check"><input type="checkbox" name="shipmentAlerts" ' + (profile.shipmentAlerts ? 'checked' : '') + '>Уведомлять об изменении статуса груза</label><button class="primary">Сохранить изменения</button><p role="status"></p></form>' : ''}<form id="notify">
    <p>${profile.telegramLinked || profile.telegram ? 'Telegram подключён.' : 'Подключите Telegram для получения уведомлений.'}</p>
    <button class="primary">${profile.telegramLinked ? 'Отключить' : 'Подключить Telegram'}</button><p role="status"></p></form>`;

    handle($('#alerts'), 'Сохраняем…', async (b, f) => {
      await api('/api/account', { shipmentAlerts: val(f, 'shipmentAlerts').checked }, 16000, 'PATCH');
      return 'Сохранено';
    });
    handle($('#notify'), 'Проверяем…', async (b, f) => {
      if (profile.telegramLinked) {
        await api('/api/account/telegram', undefined, 16000, 'DELETE');
        route();
        return;
      }
      const { url } = await api('/api/account/telegram', {});
      if (!/^https:\/\/t\.me\//.test(url)) throw Error('Не удалось получить ссылку на Telegram.');
      f.querySelector('a')?.remove();
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = 'Открыть Telegram и нажать «Старт» ↗';
      f.append(link);
      return 'Ссылка действует 15 минут.';
    });
  }
  if ($('#contractors'))
    load($('#contractors'), async (box) => {
      const contacts = (await api('/api/manager/contacts')).items;
      box.innerHTML='<h2>Контакты подрядчиков</h2>'+(contacts.length?'<dl>': '<p>Нет сохранённых контактов</p>') +
          contacts.map(([company, ...x]) => row(company, x.filter(Boolean).join(' · '))).join('') +
          (contacts.length?'</dl>':'');
    });
  function quote(q, detail = false) {
    return `<article class="record"><b>${e(q.number)} · ${e(q.from)} → ${e(q.to)}</b><p>${e(q.basis)} · ${e(q.transitDays)} раб. дн. · ${range(q.price, q.maxPrice)} ${e(q.currency)}</p>
    ${q.weightOnly ? '<p>' + weightWarning + '</p>' : ''}${q.assumedRoute ? '<p>Ставка ориентировочная, так как не указаны точные данные.</p>' : ''}${q.scenario === 'supply' ? '<p>Под ключ. Указана только перевозка. Итог согласует логист.</p>' : ''}<dl>${(q.breakdown || []).map((x) => row(x.label, x.rub != null ? range(x.rub, x.maxRub) + ' ₽' : range(x.amount, x.maxAmount) + ' USD')).join('')}</dl>${duties(q.calculation?.payments)}${combined(q,q.calculation?.payments,q.calculation?.currencySnapshot?.rates.USD)}${q.calculation?.currencySnapshot?'<small>'+e(cb(q.calculation.currencySnapshot))+'</small>':''}${q.calculation?.routeBasis==='general'?'<p>Базовый ориентир. Маршрут требует подтверждения.</p>':''}${detail ? '<p>Предварительный расчёт. Условия и срок действия ставки подтвердит логист.</p>' : '<a href="/lk#kp=' + e(q.id) + '">Открыть КП →</a>'}</article>`;
  }
  async function quotes(box) {
    const [saved, shared] = await Promise.all([api('/api/my/quotes'), api('/api/my/kps')]);
    box.innerHTML =
      shared.items
        .map((x) => `<button data-kp="${e(x.id)}">${e(x.title || x.number || 'КП от менеджера')}</button>`)
        .join('') + saved.items.map(quote).join('') || '<p>У вас пока нет предложений.</p>';
    all('[data-kp]').forEach(
      (b) =>
        (b.onclick = () =>
          load(box, async (el) => {
            const { item } = await api('/api/my/kps/' + encodeURIComponent(b.dataset.kp));
            const doc = new DOMParser().parseFromString(item.html || '', 'text/html');
            el.innerHTML =
              '<p>' +
              e(item.text || doc.body.textContent) +
              '</p><a href="/lk#quotes">Вернуться к списку</a>';
            el.querySelector('a').onclick = () => load(box, quotes);
          })),
    );
  }
  function route() {
    if ($('#dispatch')) return dashboard();
    const h = location.hash.slice(1);
    if(location.pathname==='/knowledge' && h){
      const section=document.getElementById(h)?.closest('details');
      if(section){section.open=true;section.scrollIntoView({block:'start'});}
    }
    if(location.pathname==='/rabota'){
      const dest=['tariffs','agentrates','knowledge'].includes(h)?'/admin/rates':
        ['ved','tnved'].includes(h)?'/admin/calculator':
        ['company','security','bot','mail','holidays','timeoff','journal','locked'].includes(h)?'/admin/company':'/admin';
      for(const tab of all('nav.workspace a'))tab.setAttribute('aria-current',tab.pathname===dest?'page':'false');
    }
    if (!location.pathname.startsWith('/lk')) {
      if (/^(kp=|reset=|cabinet|work|register)/.test(h) || params.has('tg'))
        location.replace('/lk' + location.search + location.hash);
      return;
    }
    if (h === 'work' && admin) {
      location.replace('/admin');
      return;
    }
    if (/^kp=[\da-f]{16}$/.test(h)) {
      load($('main'), async (box) => {
        const r = await api('/api/quotes/' + h.slice(3));
        box.innerHTML =
          '<h1>Коммерческое предложение</h1><div class="panel">' +
          quote(r.quote, true) +
          '<button id="print">Печать / PDF</button><a href="/lk">В кабинет</a></div>';
        $('#print').onclick = () => window.print();
      });
      return;
    }
    if (/^reset=[\w-]{20,}$/.test(h)) {
      $('main').innerHTML =
        '<h1>Новый пароль</h1><form class="panel" id="reset"><label>Пароль<input type="password" name="password" minlength="8" required></label><button class="primary">Сохранить</button><p role="status"></p></form>';
      handle($('#reset'), 'Сохраняем…', async (b) => {
        await api('/api/password/reset', { ...b, token: h.slice(6) });
        location.replace('/lk');
      });
      return;
    }
    if ($('.account-shell')) {
      const hash = h || (location.pathname === '/lk/settings' ? 'settings' : 'shipments');
      const id = ['profile', 'settings', 'account'].includes(hash)
        ? 'settings'
        : hash === 'notifications'
          ? 'notifications'
          : 'shipments';
      const render = {
        settings: profile,
        notifications: async (box) => {
          box.innerHTML = '<h2>Смена пароля</h2><div></div><h2>Уведомления</h2><div></div>';
          changePassword(box.children[1]);
          await notifications(box.children[3]);
        },
        shipments: async (box) => {
          if (client && !hash.startsWith('shipment=')) {
            box.innerHTML =
              '<div class="actions"><a href="#requests">Мои заявки</a><a href="#quotes">Мои КП</a></div><div></div>';
            box = box.lastElementChild;
            if (hash === 'requests') return requests(box);
            if (hash === 'quotes') return quotes(box);
          }
          return shipments(box);
        },
      };
      if(location.pathname==='/lk/settings') history.replaceState(null,'','/lk'+location.search+'#'+hash);
      document.title=window.iomaText(document.querySelector('[data-section="'+id+'"]').textContent)+' · iomastavka';
      for (const a of all('#accountMenu a[href^="/lk"]')) {
        const active=(a.hash==='#settings' && id==='settings')||(!a.hash&&id==='shipments');
        if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
      }
      for (const button of all('[data-section]')) {
        const key = button.dataset.section,
          open = key === id;
        const panel = document.getElementById(button.getAttribute('aria-controls'));
        button.setAttribute('aria-expanded', String(open));
        panel.hidden = !open;
        button.onclick = () => {
          if (open && hash === key) return;
          history.pushState(null, '', '/lk#' + key);
          route();
        };
        if (!open) {
          if (key !== 'settings') panel.replaceChildren();
          continue;
        }
        if (key !== 'settings' || !panel.querySelector('#profile')) {
          const holder = document.createElement('div');
          panel.replaceChildren(holder);
          load(holder, render[key]);
        }
      }
      return;
    }
    const id = ['register', 'forgot'].includes(h) ? h : 'login';
    all('.tabs a').forEach((a) =>
      a.setAttribute('aria-current', a.hash === '#' + id || (!a.hash && id === 'login') ? 'page' : 'false'),
    );
    all('main form').forEach((f) => (f.hidden = f.id !== id));
  }
  if ($('#login')) {
    access();
    if (recent().length)
      $('.narrow').insertAdjacentHTML(
        'beforeend',
        '<details><summary>КП на этом устройстве</summary>' +
          recent()
            .map((id) => `<p><a href="#kp=${id}">КП · ${id.slice(0, 5)}</a></p>`)
            .join('') +
          '</details>',
      );
  }
  if (client && params.has('tg'))
    api('/api/account/telegram/claim', { code: params.get('tg') })
      .then(() => location.replace('/lk'))
      .catch((err) => {
        $('h1').after(err.message);
      });
  route();
  window.addEventListener('hashchange', () => {
    if (!$('.tabs,.account-shell') && location.pathname.startsWith('/lk')) location.reload();
    else route();
  });
})();
