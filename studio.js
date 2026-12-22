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
        if (action === 'disable' && !await window.IOMA_CONFIRM('Отключить вход по одноразовому коду?')) return;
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
          (v.font || 'Manrope') +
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
        form.oninput=()=>line.querySelector('.book-preview')?.remove();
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
  async function referenceEditor(onClose){
    if(!document.body.classList.contains('role-admin'))return;
    if(document.querySelector('#knowledgeBook[open]'))return;
    const request=window.IOMA_HUB.request, previous=document.activeElement;
    const box=document.createElement('dialog');box.id='knowledgeBook';box.dataset.seSkip='1';box.dataset.noI18n='';box.setAttribute('aria-label','Логистика');box.setAttribute('aria-busy','true');
    document.body.append(box);
    let chapter=2,limit=30,kind='',historyId='',data,dirty=false,working=false;
    const titles=['4. География','3. Ставки','1. Правила и формулы','2. Глоссарий (РУ, СГР, Честный ЗНАК)','История изменений','5. Комиссия компании','6. ТН ВЭД'],order=[2,3,1,0,5,6,4];
    const kinds=['place','rate','rule','glossary',null,'commission','glossary'];
    function node(parent,tag,text='',click){
      const e=document.createElement(tag);e.textContent=text;
      if(click){e.type='button';e.onclick=click}
      parent.append(e);return e;
    }
    function button(parent,text,action){return node(parent,'button',text,action)}
    async function leave(action){if(working)return;if(dirty&&!await window.IOMA_CONFIRM('Выйти без сохранения изменений?'))return;dirty=false;action()}
    function close(){leave(()=>box.close())}
    box.addEventListener('cancel',e=>{e.preventDefault();close()});
    box.addEventListener('close',()=>{box.remove();if(onClose)onClose();else previous?.focus({preventScroll:true})},{once:true});
    const head=node(box,'header');head.className='book-head';
    const heading=node(head,'div');node(heading,'h2','Справочники');const info=node(heading,'small','Загружаю…');
    const x=button(head,'×',close);x.setAttribute('aria-label','Закрыть книгу');x.className='book-close';
    const layout=node(box,'div');layout.className='book-layout';
    const aside=node(layout,'aside');aside.className='book-sidebar';
    const input=node(aside,'input');input.type='search';input.placeholder='Поиск по всей книге';input.setAttribute('aria-label',input.placeholder);
    node(aside,'h3','Оглавление');
    const nav=node(aside,'nav');nav.className='book-index';
    order.forEach(i=>{const b=button(nav,titles[i],()=>leave(()=>select(i)));b.dataset.chapter=i});
    const outline=node(aside,'div');outline.className='book-outline';outline.setAttribute('aria-label','Параграфы главы');
    const add=button(aside,'+ Новый параграф / правило',()=>leave(()=>{select(2);editor(2)}));add.className='book-primary';
    const main=node(layout,'section');main.className='book-main';
    const notice=node(main,'p');notice.className='book-notice';notice.setAttribute('role','status');
    const filters=node(main,'div');filters.className='book-filters';
    const content=node(main,'div');content.className='book-pages';
    const skeleton=node(content,'div');skeleton.className='book-skeleton';skeleton.setAttribute('aria-hidden','true');
    for(let i=0;i<5;i++)node(skeleton,'div');
    aside.inert=true;input.disabled=true;add.disabled=true;
    const norm=x=>String(x).toLowerCase().replace(/ё/g,'е');
    const date=x=>x?new Date(x).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'}):'';
    const groups=()=>[data.catalog||window.IOMA_PLACES,data.tariffs,[...data.systemMethods.map((text,i)=>({id:'system-'+i,text,system:true})),...data.rules],data.glossary,data.log,[{id:'company-fee',percent:data.commission}],data.glossary.filter(r=>r.codes?.length)];
    function select(i){chapter=i;input.value='';kind='';historyId='';limit=30;draw();main.scrollTop=0}
    function showMessage(s){notice.textContent=s||''}
    function recordSummary(parent,label,raw){
      const section=node(parent,'section');node(section,'strong',label);
      let value;try{value=JSON.parse(raw)}catch{node(section,'p',raw);return}
      if(!value||typeof value!=='object'){node(section,'p',String(value??'—'));return}
      const dict={name:'Название',en:'Латиница',region:'Регион',country:'Страна',kind:'Тип',term:'Термин',definition:'Расшифровка',procedure:'Действия',cost:'Ориентир',keywords:'Ключевые слова',codes:'Коды ТН ВЭД',visibility:'Доступ',title:'Название',text:'Текст',from:'Откуда',to:'Куда',company:'Экспедитор',rate:'Ставка',currency:'Валюта',mode:'Транспорт',basis:'Единица',container:'Контейнер',status:'Статус',validFrom:'Начало',validUntil:'Окончание',aliases:'Другие названия'};
      const list=node(section,'dl');list.className='book-diff';
      for(const [k,v] of Object.entries(value)){if(!dict[k])continue;node(list,'dt',dict[k]);node(list,'dd',Array.isArray(v)?v.join(', '):String(v??'—'))}
      if(!list.childElementCount)node(section,'p','Нет отображаемых полей.');
    }
    function renderRow(line,r,i){
      if(i===6)i=3;
      if(i===5){node(line,'strong','Комиссия компании · '+r.percent+' %');node(line,'p','Включается в стоимость перевозки в новых клиентских расчётах и КП. База — фрахт с расходами EXW. На пошлины и НДС не начисляется.')}
      if(i===0){node(line,'strong',r.name);node(line,'small',IOMA_CATALOG.label(r))}
      if(i===1){node(line,'strong',r.description);node(line,'small',[r.from||'Начало не задано',r.until||'Срок не задан',r.source].join(' · '))}
      if(i===2){node(line,'strong',r.title||'Методика расчёта');node(line,'p',r.text);if(r.system)node(line,'small','Утверждённое правило · справочно');else if(r.addedAt)node(line,'small','(добавлено: '+date(r.addedAt)+')')}
      if(i===3){
        node(line,'strong',r.term+' — '+r.definition);node(line,'p',r.procedure);
        if(r.cost)node(line,'p','Ориентир: '+r.cost);
        node(line,'small',[(r.visibility==='public'?'Доступно клиентам':'Только администратору'),...r.keywords,...r.codes].join(' · '));
      }
      if(i===4){node(line,'strong','v'+r.revision+' · '+r.action);node(line,'small',date(r.at)+' МСК · '+r.actor);const detail=node(line,'details');node(detail,'summary','Что изменилось');recordSummary(detail,'Было',r.before);recordSummary(detail,'Стало',r.after)}
    }
    function draw(){
      if(!data)return;
      const query=norm(input.value.trim()),all=groups();
      filters.replaceChildren();content.replaceChildren();outline.replaceChildren();
      [...nav.children].forEach(b=>{const i=Number(b.dataset.chapter);b.textContent=titles[i]+' · '+all[i].length.toLocaleString('ru-RU');b.setAttribute('aria-pressed',String(!query&&chapter===i))});
      if(!query&&chapter<2){
        const get=r=>chapter?r.status:r.kind,counts=new Map();
        for(const r of all[chapter])counts.set(get(r),(counts.get(get(r))||0)+1);
        for(const [k,n] of counts){const b=button(filters,k+' · '+n,()=>{kind=kind===k?'':k;limit=30;draw()});b.setAttribute('aria-pressed',String(kind===k))}
      }
      order.forEach(i=>{const items=all[i];
        if(!query&&i!==chapter)return;
        const rows=items.filter(r=>(!query||norm(i===0?[r.name,r.region,r.country,r.kind,r.en].join(' '):JSON.stringify(r)).includes(query))&&(!kind||kind===r.status||kind===r.kind)&&(!historyId||i!==4||r.id===historyId));
        if(query&&!rows.length)return;
        const title=node(content,'div');title.className='book-section-head';node(title,'h3',titles[i]+' · '+rows.length);
        if(i<4||i===6){const b=button(title,'+ Добавить запись',()=>leave(()=>editor(i)));b.className='book-primary'}
        if(!rows.length)node(content,'p',i===4?'Изменений через справочник пока нет.':'Записей нет.');
        for(const r of rows.slice(0,limit)){
          const line=node(content,'article');renderRow(line,r,i);
          if(!query&&[2,3].includes(i)){
            const link=button(outline,r.title||r.term||(['Объёмный вес','Таможенная стоимость','Пошлины','НДС и сборы','Выкуп'][Number(r.id.split('-').at(-1))]||'Методика'),()=>line.scrollIntoView({block:'start',behavior:'instant'}));link.className='book-outline-link';
          }
          const actions=node(line,'div');actions.className='book-actions';
          if(i===5)button(actions,'✎ Изменить комиссию',()=>leave(()=>editor(i,r,line)));
          if((i<4||i===6)&&!r.system){button(actions,'✎ Редактировать',()=>leave(()=>editor(i,r,line)));button(actions,'Удалить / архивировать',()=>leave(()=>preview({edit:{kind:kinds[i],action:'archive',id:r.id}},line)))}
          if(i===1&&!r.system)button(actions,'История ставки',()=>{select(4);historyId=r.id;draw()});
          if(i===4&&r.revision===data.revision)button(actions,'Откатить последнюю версию',()=>leave(()=>preview({undo:r.revision},line)));
        }
        if(rows.length>limit)button(content,'Показать ещё',()=>{limit+=30;draw()});
      });
      if(!content.childElementCount)node(content,'p','Совпадений нет. Проверьте название.');
    }
    const spec=[
      [['name','Название'],['en','Название на латинице'],['cc','Страна (cn / ru / in / kr)'],['region','Регион'],['kind','Тип (город / порт / район)'],['aliases','Другие названия, через запятую','area']],
      [['from','Откуда'],['to','Куда'],['company','Экспедитор'],['rate','Ставка'],['currency','Валюта', ['USD','EUR','CNY','RUB']],['mode','Транспорт',['air','sea','rail','auto','multimodal','rail_port']],['basis','Единица ставки',['container','shipment','kg','m3','weight','volume','ton','pallet']],['container','Контейнер'],['validFrom','Действует с (ГГГГ-ММ-ДД)'],['validUntil','Действует до (ГГГГ-ММ-ДД)'],['status','Статус',['active','draft','archived']]],
      [['title','Название параграфа'],['text','Правило / пояснение','area']],
      [['term','Термин или сокращение'],['definition','Расшифровка','area'],['procedure','Алгоритм действий','area'],['cost','Ориентир стоимости','area'],['keywords','Ключевые слова, через запятую','area'],['codes','Префиксы кодов ТН ВЭД, через запятую','area'],['visibility','Кому доступен термин',['admin','public']]]
    ];
    spec[5]=[['percent','Комиссия от фрахта, %']];
    spec[6]=spec[3];
    function editor(i,r,line){
      showMessage('');
      if(!line){select(i);line=document.createElement('article');content.prepend(line)}
      line.replaceChildren();line.classList.add('book-edit');
      node(line,'h4',r?'Редактирование записи':'Новая запись');
      if(i===2)node(line,'small','Справочное пояснение для администратора. Формулы калькулятора здесь не изменяются.');
      if(i===6)node(line,'small','Укажите код или префикс. Публичные примечания появятся при проверке кода. Официальные пошлины остаются без изменений.');
      if(i===3)node(line,'small','Публичные определения Роман может цитировать клиентам. Для коммерческих данных выберите admin. Ценовые ориентиры требуют проверки.');
      const form=node(line,'form');form.className='book-form';
      const values=i===1?{basis:'container',...r?.record,status:r?(['draft','archived'].includes(r.record?.status)?r.record.status:r.status==='Архив'?'archived':'active'):'draft'}:r||{};
      for(const [key,label,type] of spec[i]){
        const wrap=node(form,'label');node(wrap,'span',label);
        const el=node(wrap,type==='area'?'textarea':Array.isArray(type)?'select':'input');el.name=key;if(i===6&&key==='codes'){el.required=true;el.pattern='.*[0-9].*'}
        if(Array.isArray(type))type.forEach(v=>{const opt=node(el,'option',v);opt.value=v});
        const val=values[key];if(val!=null)el.value=Array.isArray(val)?val.join(', '):val;
        if(type==='area')el.rows=3;
      }
      const actions=node(form,'div');actions.className='book-actions';
      const save=node(actions,'button','Проверить');save.type='submit';save.className='book-primary';
      button(actions,'Отмена',()=>{dirty=false;draw()});
      dirty=true;
      form.oninput=()=>line.querySelector('.book-preview')?.remove();
      form.onsubmit=e=>{e.preventDefault();preview({edit:{kind:kinds[i],action:r?'edit':'add',id:r?.id,fields:Object.fromEntries(new FormData(form))}},line)};
      line.scrollIntoView({block:'nearest'});form.querySelector('input,textarea,select')?.focus({preventScroll:true});
    }
    async function preview(body,line){
      if(working)return;working=true;showMessage('Проверяем изменения…');line.querySelector('.book-preview')?.remove();
      try{
        const p=await request('/api/knowledge/preview','POST',body);
        showMessage('');const panel=node(line,'div');panel.className='book-preview';
        node(panel,'strong','Новая версия · '+p.action);
        recordSummary(panel,'Было',p.before);recordSummary(panel,'Станет',p.after);
        const b=button(panel,'Подтвердить и сохранить',async()=>{
          if(working)return;working=true;b.disabled=true;
          showMessage('Сохраняем…');try{const res=await request('/api/knowledge/commit','POST',{token:p.token});dirty=false;await refresh();showMessage(res.warning||'Сохранено · версия '+res.revision)}
          catch(err){showMessage(err.message);b.disabled=false}
          finally{working=false}
        });b.className='book-primary';
        button(panel,'Отмена',()=>{panel.remove();if(!body.edit||body.edit.action==='archive')dirty=false});
        dirty=true;b.focus({preventScroll:true});
      }catch(err){showMessage(err.message)}
      finally{working=false}
    }
    async function refresh(){
      data=await request('/api/knowledge');
      const rows=[['air','Авиа'],['ltl_auto','Авто'],['lcl_rail','ЖД'],['lcl_sea','Море'],['fcl_rail','Контейнер ЖД'],['ftl_auto','Фура']];
      for(const [key,label] of rows){const r=data.defaults[key];if(!r)continue;
        const price=r.price?r.price+' USD за единицу':[r.perKg+' USD/кг',r.perM3&&r.perM3+' USD/м³',r.minUsd&&'минимум '+r.minUsd+' USD'].filter(Boolean).join(' · ');
        data.tariffs.push({id:key,system:true,status:'Ориентир',description:label+' · '+price,source:'Параметры калькулятора'});
      }
      IOMA_CATALOG.sync(data.catalog||data.places,!!data.catalog);
      info.textContent='Версия '+data.revision+' · '+IOMA_PLACES.length.toLocaleString('ru-RU')+' пунктов · '+data.tariffs.filter(r=>r.status==='Активна').length+' действующих ставок · '+data.tariffs.filter(r=>r.status==='Архив').length+' архивных';
      draw();
    }
    input.oninput=async()=>{if(dirty){dirty=false;if(!await window.IOMA_CONFIRM('Отменить редактирование и начать поиск?')){dirty=true;input.value='';return}}limit=30;kind='';draw()};
    box.showModal();x.focus({preventScroll:true});
    try{await refresh();if(!box.isConnected)return;aside.inert=false;input.disabled=false;add.disabled=false;}
    catch(err){skeleton.remove();if(box.isConnected)showMessage(err.message)}
    finally{box.setAttribute('aria-busy','false')}
  }
  async function handbook(onClose){
    if(!document.body.classList.contains('role-admin')||document.querySelector('#logisticsReader[open]'))return;
    const dialog=document.createElement('dialog');
    dialog.id='logisticsReader';
    dialog.dataset.noI18n='';
    dialog.dataset.seSkip='1';
    dialog.setAttribute('aria-label','Логистика');
    dialog.innerHTML=`<header><button data-index>Оглавление</button><button data-add>+ Глава</button>
      <button data-ref>Справочники</button><button data-save disabled>Сохранить</button>
      <button data-close aria-label="Закрыть">×</button></header>
      <div class="folio-status" role="status">Открываем книгу…</div>
      <div class="folio-scroll"><article></article></div>
      <footer><button data-prev aria-label="Предыдущая страница">←</button><span></span><button data-next aria-label="Следующая страница">→</button></footer>`;
    document.body.append(dialog);
    const get=s=>dialog.querySelector(s), sheet=get('article'), status=get('.folio-status'), save=get('[data-save]');
    const request=window.IOMA_HUB.request;
    let chapters=[],pages=[],page=0,revision,dirty=null,busy=true,returnToBook=false;
    function say(text,error=false){status.textContent=text;status.classList.toggle('bad',error)}
    function lock(value){
      busy=value;
      dialog.querySelectorAll('button,input,textarea').forEach(el=>el.disabled=value);
      get('[data-close]').disabled=value&&!!dirty;
      save.disabled=value||!dirty;
      get('[data-prev]').disabled=value||!page;
      get('[data-next]').disabled=value||page>=pages.length-1;
    }
    function discard(){
      if(busy)return false;
      if(!dirty)return true;
      if(!confirm('Закрыть главу без сохранения изменений?'))return false;
      if(!dirty.id)chapters.pop();
      else Object.assign(dirty,dirty.saved);
      dirty=null;paginate();return true;
    }
    function close(){if(!dirty||discard())dialog.close()}
    dialog.oncancel=e=>{e.preventDefault();close()};
    dialog.onclose=()=>{
      dialog.remove();window.removeEventListener('beforeunload',warn);
      if(returnToBook)referenceEditor(()=>handbook(onClose));else onClose?.();
    };
    function warn(e){if(dirty){e.preventDefault();e.returnValue=''}}
    window.addEventListener('beforeunload',warn);
    get('[data-close]').onclick=close;
    get('[data-ref]').onclick=()=>{if(discard()){returnToBook=true;dialog.close()}};
    // Measure actual wrapped lines at the same width as the printed text.
    const gauge=document.createElement('div');gauge.className='folio-gauge';dialog.append(gauge);
    function paginate(){
      pages=[];
      for(let i=0;i<chapters.length;i+=9)pages.push({index:chapters.slice(i,i+9)});
      for(const c of chapters){
        c.start=pages.length;
        if(c.layoutText===c.text&&c.width===gauge.clientWidth){
          pages.push(...c.sheets);continue;
        }
        c.layoutText=c.text;c.width=gauge.clientWidth;
        let start=0;
        do{
          let lo=1,hi=Math.min(3000,c.text.length-start);
          while(lo<hi){
            const mid=Math.ceil((lo+hi)/2);
            gauge.textContent=c.text.slice(start,start+mid)+'\u200b';
            if(gauge.offsetHeight<=(c.source&&!start?270:480))lo=mid;else hi=mid-1;
          }
          let end=Math.min(start+lo,c.text.length);
          if(end<c.text.length){
            const cut=c.text.slice(start,end).search(/\s\S*$/u);
            if(cut>lo*.7)end=start+cut+1;
            if(/[\uD800-\uDBFF]/.test(c.text[end-1]))end--;
          }
          pages.push({c,start,end});start=end;
        }while(start<c.text.length);
        c.sheets=pages.slice(c.start);
      }
    }
    function number(){
      get('footer span').textContent='Страница '+(page+1)+' из '+pages.length;
      get('[data-prev]').disabled=!page;get('[data-next]').disabled=page===pages.length-1;
    }
    function draw(n){
      page=Math.max(0,Math.min(n,pages.length-1));
      const {index,c,start,end}=pages[page];
      sheet.replaceChildren();get('.folio-scroll').scrollTop=0;
      say(dirty?'Есть несохранённые изменения':'');
      if(index){
        const title=document.createElement('h1');title.textContent='Логистика';sheet.append(title);
        const heading=document.createElement('h2');heading.textContent='Оглавление';sheet.append(heading);
        for(const chapter of index){
          const row=document.createElement('button');row.className='folio-row';
          for(const value of [chapter.title||'Новая глава',chapter.start+1]){
            const span=document.createElement('span');span.textContent=value;row.append(span);
          }
          row.onclick=()=>go(chapter.start);sheet.append(row);
        }
      }else{
        const title=document.createElement('input');
        title.placeholder='Название главы';title.value=c.title;title.maxLength=150;title.readOnly=c.fixed||start>0;
        title.setAttribute('aria-label','Название главы');
        const area=document.createElement('textarea');area.value=c.text.slice(start,end);
        area.placeholder='Начните писать…';area.setAttribute('aria-label','Текст главы');
        sheet.append(title);
        if(c.source&&!start){
          const source=document.createElement('p');source.className='folio-source';source.textContent=c.source;
          sheet.append(source);area.placeholder='Добавить пояснение…';
        }
        sheet.append(area);
        const change=()=>{dirty=c;save.disabled=false;say('Есть несохранённые изменения')};
        title.oninput=()=>{c.title=title.value;change()};
        area.oninput=()=>{
          const old=pages[page],pos=old.start+area.selectionStart;
          c.text=c.text.slice(0,old.start)+area.value+c.text.slice(old.end);
          change();paginate();
          const target=pages.findIndex(p=>p.c===c&&pos<=p.end);
          if(target!==page){
            page=target;
            const p=pages[target];
            area.value=c.text.slice(p.start,p.end);
            title.readOnly=c.fixed||p.start>0;
            if(p.start)sheet.querySelector('.folio-source')?.remove();
            area.setSelectionRange(pos-p.start,pos-p.start);
            get('.folio-scroll').scrollTop=0;
          }
          else{
            const p=pages[page],value=c.text.slice(p.start,p.end);
            if(value!==area.value){area.value=value;area.setSelectionRange(pos-p.start,pos-p.start)}
          }
          number();
        };
      }
      number();lock(false);
    }
    function go(n){
      if(busy||!pages[n])return;
      const dest=pages[n];
      const offset=dest.c?n-dest.c.start:0;
      if(dirty&&dest.c!==dirty&&!discard())return;
      draw(dest.c?dest.c.start+offset:n);
    }
    get('[data-index]').onclick=()=>go(0);
    get('[data-prev]').onclick=()=>go(page-1);
    get('[data-next]').onclick=()=>go(page+1);
    get('[data-add]').onclick=()=>{
      if(!discard())return;
      dirty={title:'',text:''};chapters.push(dirty);paginate();draw(dirty.start);get('input').focus();
    };
    save.onclick=async()=>{
      if(!dirty||busy)return;
      lock(true);say('Сохраняем…');
      try{
        const {title,text,id}=dirty;
        const p=await request('/api/knowledge/preview','POST',{revision,chapter:{id,title,text}});
        if(id==='company-fee'&&p.before!==p.after&&!confirm('Комиссия от фрахта изменится с '+p.before+' до '+p.after+'. Применить к новым расчётам?')){
          say('Правка не сохранена');return;
        }
        const r=await request('/api/knowledge/commit','POST',{token:p.token});
        revision=r.revision;dirty.id=p.id;dirty.saved={title,text};dirty=null;
        say(r.warning||'Сохранено');
      }catch(e){say(e.message||'Не удалось сохранить главу',true)}
      finally{lock(false)}
    };
    dialog.onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.code==='KeyS'){e.preventDefault();save.click()}};
    dialog.showModal();lock(true);
    try{
      const d=await request('/api/knowledge');if(!dialog.open)return;
      revision=d.revision;
      chapters=[
        {id:'company-fee',fixed:true,title:'Комиссия компании',text:d.feeText||'Комиссия компании составляет '+d.commission+' % от стоимости перевозки с расходами EXW.\n\nКомиссия входит в ставку. На пошлины и НДС она не начисляется.'},
        {id:'tn-notes',fixed:true,title:'ТН ВЭД',text:d.tnNotes||'Для проверки товара нужны его назначение, материал и состав. Код уточняем по техническому описанию и документам поставщика.'},
        ...['Объёмный вес','Таможенная стоимость','Пошлины','НДС и сборы','Выкуп товара','Опасные грузы','Срок действия ставок','Контракт клиента','Таможенное оформление','Условия EXW'].map((title,i)=>({title,id:'method-'+i,fixed:true,source:d.systemMethods[i],text:d.methodNotes[i]})),
        ...d.rules.map(({id,title,text})=>({id,title,text}))
      ];
      for(const c of chapters)c.saved={title:c.title,text:c.text};
      paginate();draw(0);
    }catch(e){say(e.message||'Не удалось открыть книгу',true)}
  }
  window.Studio = { open, security, handbook };
})();
