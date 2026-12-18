(() => {
  'use strict';
  const pub = window.Publication;
  let active;
  async function request(path, data) {
    const r = await fetch(
      path,
      data
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
        : {},
    );
    const d = await r.json().catch(() => ({ error: 'Попробуйте позже' }));
    if (!r.ok || d.error) throw Error(d.error || 'Ошибка запроса');
    return d;
  }
  async function security(box) {
      box.innerHTML='<section></section><p role="status"></p>';
      const $=selector=>box.querySelector(selector),root=$('section');
      const message=text=>{$('[role=status]').textContent=text};
      box.oninput=()=>box.dataset.dirty='1';
      const url = '/api/security/mfa',
        m = await request(url);
      if(!box.isConnected)return;
      if (!m.active && !m.available)
        return message('Задайте постоянный SESSION_SECRET в Render перед подключением.');
      root.innerHTML =
        '<p></p><label>Пароль администратора<input type="password" autocomplete="current-password"></label><div hidden><img alt="QR для приложения" width="175"><p></p></div><label hidden>Код приложения<input autocomplete="one-time-code"></label><button class="primary"></button>';
      $('section p').textContent = m.active
        ? 'Вход защищён. Осталось резервных кодов — ' +
          m.remaining +
          '. Для отключения введите код приложения или резервный код.'
        : 'Откройте приложение-аутентификатор на телефоне. Подключение завершится только после проверки кода.';
      const btn = $('section button'),
        password = $('section input'),
        code = $('section label[hidden]');
      code.hidden = !m.active;
      btn.textContent = m.active ? 'Отключить 2FA' : 'Получить QR-код';
      btn.className='ac-save';
      btn.onclick=async()=>{
        if(btn.disabled)return;
        btn.disabled=true;box.dataset.saving='1';message('');
        try {
        const action = m.active ? 'disable' : code.hidden ? 'start' : 'confirm';
        if (action === 'disable' && !confirm('Отключить вход по одноразовому коду?')) return;
        const result = await request(url, {
          password: password.value,
          action,
          code: code.querySelector('input').value,
        });
        if (result.qr) {
          $('section div').hidden = false;
          $('img').src = result.qr;
          $('section div p').textContent = 'Ключ для ручного ввода — ' + result.secret;
          code.hidden = false;
          btn.textContent = 'Подтвердить код';
          code.querySelector('input').focus();
          return;
        }
        box.dataset.dirty='1';box.dataset.codes='1';
        root.innerHTML = '<p></p><pre></pre><button class="primary">Перейти ко входу</button>';
        $('section p').textContent = result.recovery
          ? 'Вход защищён. Сохраните эти одноразовые резервные коды отдельно от телефона. После закрытия окна они исчезнут. Для входа дождитесь следующего кода приложения.'
          : '2FA отключена. Войдите заново.';
        $('pre').textContent = (result.recovery || []).join('\n');
        $('section button').className='ac-save';
        $('section button').onclick = () => location.reload();
        }catch(err){message(err.message)}
        finally{delete box.dataset.saving;btn.disabled=false}
      };
  }
  function open(mode, selected) {
    if(mode==='mfa')return window.IOMA_ACC.open('mfa');
    active?.close();
    const box = document.createElement('dialog');
    active = box;
    box.className = 'studio sd-ui se-ui';
    box.dataset.seSkip = '1';
    const title = { studio: 'Дизайн и шрифты', analytics: 'Аналитика и задачи', mfa: 'Двухфакторный вход' }[
      mode
    ];
    box.innerHTML =
      '<button class="close" aria-label="Закрыть">×</button><h2></h2><section></section><p role="status"></p>';
    document.body.append(box);
    const $ = (s) => box.querySelector(s),
      root = $('section'),
      message = (t) => ($('[role=status]').textContent = t);
    $('h2').textContent = title;
    let cleanup = () => {};
    box.onclose = () => {
      cleanup();
      box.remove();

    };
    $('.close').onclick = () => box.close();
    box.showModal();
    const run = (fn) => async (e) => {
      const b = e?.currentTarget;
      if (b) b.disabled = true;
      try {
        message('');
        await fn();
      } catch (err) {
        message(err.message);
      } finally {
        if (b) b.disabled = false;
      }
    };
    async function analytics(data) {
      const url = '/api/studio/analytics',
        d = data || (await request(url));
      root.innerHTML =
        '<p>За всё время по сохранённым данным CRM. Расчёты и перевозки учитываются отдельно от сделок.</p><div></div><label><input type="checkbox">Создавать задачи по этапам</label><p>Для новых заявок и смены этапов — от подготовки КП до проверки перевозки и оплаты. При переходе на следующий этап предыдущая автозадача закрывается. Сообщения клиентам не отправляются.</p>';
      for (const [title, value] of Object.entries(d.metrics)) {
        const line = document.createElement('div');
        line.className = 'metric';
        line.textContent = title;
        const n = document.createElement('b');
        n.textContent = value;
        line.append(n);
        $('section div').append(line);
      }
      const check = $('input');
      check.checked = d.auto;
      check.onchange = run(async () => {
        try {
          await analytics(await request(url, { auto: check.checked }));
        } catch (e) {
          check.checked = !check.checked;
          throw e;
        }
      });
    }
    async function design() {
      await pub.ready;
      const catalog = await request('/font-catalog.json');
      root.innerHTML = `
 <label>Область<select id="scope"><option value="body">Весь сайт</option></select></label>
 <div class="row"><button id="pick">Выбрать элемент</button><button id="phone">Телефон</button></div>
 <div id="options">
 <label>Поиск шрифта<input type="search" placeholder="Например, Lora"></label>
 <label><input type="checkbox" id="ru" checked>Только с кириллицей</label>
 <label>Семейство<select id="font"></select></label>
 <div class="pair"><label>Начертание<select id="weight"></select></label><label>Размер<select id="size"></select></label></div>
 <div class="pair"><label>Наклон<select id="style"><option value="">По умолчанию</option><option value="normal">Прямой</option><option value="italic">Курсив</option></select></label><label><input id="line" type="checkbox">Подчеркнуть</label></div>
 <div class="pair"><label>Фон<select id="bg"><option value="">Исходный</option><option value="sea">Градиент</option><option value="ink">Тёмно-синий</option><option value="sky">Кобальт</option></select></label><label>Появление<select id="motion"><option value="">Исходное</option><option value="none">Без анимации</option><option value="fade">Плавно</option><option value="rise">Снизу</option></select></label></div>
 <div class="sample">Доставка • 1 250 кг</div>
 <p>Локально — Lora, Manrope и Onest. Шрифты из каталога Google Fonts загружаются по мере использования. Латиница и кириллица сохраняются в кэше сервера. У отдельных семейств браузер имитирует жирный шрифт и курсив.</p>
 </div>
 <div class="row"><button class="primary" id="save">Опубликовать</button><button id="reset">Сбросить</button><button id="cancel">Отмена</button></div>
 <div class="row"><button id="blocks">Блоки</button><button id="texts">Тексты и фото</button><button id="history">История</button><button id="cardLink">Реквизиты</button></div>`;
      const scope = $('#scope'),
        search = $('input[type=search]'),
        font = $('#font'),
        ru = $('#ru');
      const page =
        selected?.closest('section[id$=View]') ||
        document.querySelector('.view-layer.open') ||
        document.querySelector('#homeView');
      if (page)
        scope.add(
          new Option(
            'Текущая страница · ' + (page.querySelector('h1,h2')?.textContent.trim().slice(0, 30) || page.id),
            '#' + page.id,
          ),
        );
      for (const n of [0, 300, 400, 500, 600, 700, 800, 900])
        $('#weight').add(new Option({ 0: 'Исходное', 400: 'Обычный', 700: 'Жирный' }[n] || n, n));
      for (const n of [0, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 56, 64])
        $('#size').add(new Option(n ? n + ' px' : 'Исходный', n));
      const list = () => {
        const prev = font.value;
        font.replaceChildren(new Option('Исходное', ''));
        for (const name of new Set(['Lora', 'Manrope', 'Onest', ...Object.keys(catalog)])) {
          if (
            (ru.checked && !catalog[name]?.[1] && name !== 'Onest') ||
            !name.toLowerCase().includes(search.value.toLowerCase().trim())
          )
            continue;
          font.add(new Option(name, name));
        }
        font.value = prev;
        if (font.selectedIndex < 0) font.selectedIndex = 0;
      };
      let frame,
        remove = false,
        draft,
        choosing = false;
      function preview() {
        draft = { ...pub.design };
        if (remove) delete draft[scope.value];
        else
          draft[scope.value] = {
            font: font.value,
            weight: +$('#weight').value,
            size: +$('#size').value,
            style: $('#style').value,
            bg: $('#bg').value,
            motion: $('#motion').value,
            underline: $('#line').checked,
          };
        pub.style(draft);
        frame?.contentWindow.Publication?.style(draft);
        const v = draft[scope.value] || {};
        $('.sample').style.cssText =
          'font-family:"' +
          (v.font || 'Lora') +
          '"!important;font-weight:' +
          (v.weight || 400) +
          '!important;font-style:' +
          (v.style || 'normal') +
          '!important;text-decoration:' +
          (v.underline ? 'underline' : 'none');
      }
      function load() {
        const d = pub.design[scope.value] || {};
        search.value = '';
        ru.checked = !d.font || !!catalog[d.font]?.[1] || d.font === 'Onest';
        list();
        for (const k of ['font', 'style', 'bg', 'motion', 'size', 'weight'])
          $('#' + k).value = d[k] || (['size', 'weight'].includes(k) ? 0 : '');
        $('#line').checked = !!d.underline;
        remove = false;
        preview();
        message('');
      }
      function target(el) {
        const key = pub.keyOf(el);
        if (!key) return;
        scope.querySelector('[data-custom]')?.remove();
        const o = new Option('Элемент · ' + (el.textContent.trim().slice(0, 24) || el.tagName), key);
        o.dataset.custom = '1';
        scope.add(o);
        scope.value = key;
        load();
      }
      function abortPick(e) {
        if (choosing && e.key === 'Escape') {
          choosing = false;
          box.hidden = false;
          box.showModal();
        }
      }
      function choose(e) {
        if (!choosing || box.contains(e.target)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        choosing = false;
        box.hidden = false;
        box.showModal();
        target(e.target.closest('svg')?.parentElement || e.target);
      }
      window.addEventListener('click', choose, true);
      window.addEventListener('keydown', abortPick, true);
      cleanup = () => {
        window.removeEventListener('click', choose, true);
        window.removeEventListener('keydown', abortPick, true);
        pub.style(pub.design);
      };
      $('#pick').onclick = () => {
        choosing = true;
        const closed = box.onclose;
        box.onclose = () => {
          box.onclose = closed;
        };
        box.close();
        box.hidden = true;
      };
      $('#phone').onclick = () => {
        if (frame) {
          frame.remove();
          frame = null;
          $('#options').hidden = false;
          $('#phone').textContent = 'Телефон';
          return;
        }
        frame = document.createElement('iframe');
        frame.title = 'Предпросмотр телефона';
        frame.onload = async () => {
          const win = frame.contentWindow;
          await win.Publication?.ready;
          if (page && page.id !== 'homeView') win.__v3open?.(page.id);
          win.Publication?.style(draft);
        };
        frame.src = location.href;
        $('#options').hidden = true;
        $('#options').before(frame);
        $('#phone').textContent = 'К настройкам';
      };
      search.oninput = ru.onchange = list;
      scope.onchange = load;
      $('#options').onchange = (e) => {
        if (e.target === search || e.target === ru) return;
        remove = false;
        preview();
        message('Предпросмотр • изменения пока видны только вам');
      };
      $('#reset').onclick = () => {
        remove = true;
        preview();
        message('Нажмите «Опубликовать», чтобы вернуть исходный вид');
      };
      $('#cancel').onclick = () => box.close();
      $('#save').onclick = run(async () => {
        const saved = draft;
        await pub.request('/api/site/edits/design', {
          key: scope.value,
          reset: remove,
          ...saved[scope.value],
        });
        pub.commit(saved);
        message('Оформление опубликовано');
      });
      $('#blocks').onclick = () => {
        box.close();
        window.IOMA_DEV.start();
      };
      $('#texts').onclick = () => {
        box.close();
        window.IOMA_EDIT.start();
      };
      $('#cardLink').onclick=run(async()=>{
        const card=(await pub.ready).companyCard||{};
        cleanup();
        $('h2').textContent='Реквизиты компании';
        root.innerHTML=`<p>Эти сведения будут видны всем посетителям на главной. Проверьте их перед публикацией.</p>
         <form><label>Полное название<input name="name" maxlength="160" required></label>
         <label>ИНН<input name="inn" inputmode="numeric" maxlength="12" required></label>
         <label>ОГРН или ОГРНИП (по желанию)<input name="ogrn" inputmode="numeric" maxlength="15"></label>
         <button class="primary">Опубликовать</button><button type="button" id="removeLegal">Убрать с сайта</button></form>`;
        const form=$('form');
        for(const k of ['name','inn','ogrn'])form.elements[k].value=card[k]||'';
        async function saveCard(data){
          await pub.request('/api/site/edits/company',data);
          location.reload()
        }
        form.onsubmit=e=>{e.preventDefault();run(()=>saveCard(Object.fromEntries(new FormData(form))))()};
        $('#removeLegal').hidden=!card.name;
        $('#removeLegal').onclick=run(()=>saveCard({remove:true}));
      });
      $('#history').onclick = () => {
        box.close();
        window.IOMA_DEV.history('dev');
      };
      if (selected) target(selected);
      else load();
    }
    run({ studio: design, analytics }[mode])();
  }
  async function handbook(box){
    const request=window.IOMA_HUB.request;
    let chapter=0,limit=30,kind='',data;
    const titles=['01. География','02. Ставки','03. Методология ВЭД','04. История изменений'];
    function node(parent,tag,text,click){
      const e=document.createElement(tag);e.textContent=text;
      if(click){e.type='button';e.onclick=click}
      parent.append(e);return e;
    }
    box.replaceChildren();
    const info=node(box,'small','Загружаю справочник…');
    const input=node(box,'input','');input.type='search';input.placeholder='Поиск во всех главах';input.setAttribute('aria-label',input.placeholder);
    const nav=node(box,'div','');nav.className='book-index';
    const filters=node(box,'div','');filters.className='book-filters';
    const content=node(box,'div','');content.className='book-pages';content.setAttribute('data-no-i18n','');
    const norm=x=>String(x).toLowerCase().replace(/ё/g,'е');
    const date=x=>x?new Date(x).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'}):'';
    function select(i){chapter=i;input.value='';kind='';limit=30;draw()}
    titles.forEach((t,i)=>node(nav,'button',t,()=>select(i)));
    function draw(){
      if(!data)return;
      const query=norm(input.value.trim());
      filters.replaceChildren();content.replaceChildren();
      [...nav.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(!query&&chapter===i)));
      const places=window.IOMA_PLACES;
      const groups=[places,data.tariffs,data.methods,data.log];
      const match=r=>!query||norm(typeof r==='string'?r:Object.values(r).join(' ')).includes(query);
      if(!query&&chapter<2){
        const get=r=>chapter?r.status:r.kind;
        const counts=new Map();
        for(const r of groups[chapter])counts.set(get(r),(counts.get(get(r))||0)+1);
        for(const [k,n] of counts){
          const b=node(filters,'button',k+' · '+n,()=>{kind=kind===k?'':k;limit=30;draw()});
          b.setAttribute('aria-pressed',String(kind===k));
        }
      }
      groups.forEach((items,i)=>{
        if(!query&&i!==chapter)return;
        const rows=items.filter(r=>match(r)&&(!kind||kind===r.status||kind===r.kind));
        if(query&&!rows.length)return;
        node(content,'h3',titles[i]+' · '+rows.length);
        if(!rows.length)node(content,'p',i===3?'Изменений через справочник пока нет.':'Записей нет.');
        for(const r of rows.slice(0,limit)){
          const line=node(content,'article','');
          if(i===0){
            node(line,'strong',r.name+' · '+r.country);
            node(line,'small',IOMA_CATALOG.label(r)+' · '+r.id);
          }else if(i===1){
            node(line,'strong',r.description);
            node(line,'small',[r.from||'Начало не задано',r.until||'Срок не задан',r.source,r.id].join(' · '));
            if(r.status!=='Ориентир')node(line,'button','История ставки',()=>{input.value=r.id;kind='';draw()});
          }else if(i===2)node(line,'p',r);
          else{
            node(line,'strong','v'+r.revision+' · '+r.action);
            node(line,'small',date(r.at)+' МСК · '+r.actor+' · '+r.id);
            node(line,'p',r.before+' → '+r.after);
            if(r.revision===data.revision)node(line,'button','Откатить последнюю версию',async e=>{
              const b=e.currentTarget;b.disabled=true;
              try{
                const p=await request('/api/knowledge/preview','POST',{undo:r.revision});
                line.replaceChildren();node(line,'p',p.id+' · '+p.before+' → '+p.after);
                node(line,'button','Подтвердить откат',async ev=>{
                  ev.currentTarget.disabled=true;
                  try{const res=await request('/api/knowledge/commit','POST',{token:p.token});await refresh();if(res.warning)info.textContent=res.warning}
                  catch(err){info.textContent=err.message}
                });
                node(line,'button','Отмена',draw);
              }catch(err){info.textContent=err.message;b.disabled=false}
            });
          }
        }
        if(rows.length>limit)node(content,'button','Показать ещё',()=>{limit+=30;draw()});
      });
      if(!content.childElementCount)node(content,'p','Совпадений нет. Проверьте название или ID.');
    }
    async function refresh(){
      data=await request('/api/knowledge');
      const t=data.defaults;
      const rows=[['air','Авиа'],['ltl_auto','Авто'],['lcl_rail','ЖД'],['lcl_sea','Море'],['fcl_rail','Контейнер ЖД'],['ftl_auto','Фура']];
      for(const [key,label] of rows){
        const r=t[key];
        if(!r)continue;
        const price=r.price?r.price+' USD за единицу':[r.perKg+' USD/кг',r.perM3&&r.perM3+' USD/м³',r.minUsd&&'минимум '+r.minUsd+' USD',r.minM3&&'от '+r.minM3+' м³'].filter(Boolean).join(' · ');
        data.tariffs.push({id:key,status:'Ориентир',description:label+' · '+price,source:'Параметры калькулятора'});
      }
      window.IOMA_CATALOG.sync(data.places);
      const count=status=>data.tariffs.filter(r=>r.status===status).length;
      info.textContent='Версия '+data.revision+' · '+window.IOMA_PLACES.length.toLocaleString('ru-RU')+' пунктов · Ставки: '+count('Активна')+' действующих, '+count('Архив')+' в архиве';
      draw();
    }
    input.oninput=()=>{limit=30;kind='';draw()};
    await refresh();
  }
  window.Studio = { open, security, handbook };
})();
