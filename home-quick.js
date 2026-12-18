/* One-screen shipping planner. Only the server prices an offer. */
(function () {
  'use strict';
  function init() {
    const byId = id => document.getElementById(id);
    const form = byId('rtQuote');
    if (!form) return;
    const dialog = byId('frDialog'), content = byId('frContent'), about = byId('rtAbout');
    const transport = byId('rtMode'), notice = byId('rtNotice');
    const T = s => window.IOMA_T?.(s) || s;
    window.IOMA_T_ADD?.({
      'Расчёт доставки':['Shipping estimate','运费估算','Taşıma ücreti','Fracht berechnen','Estimer le transport'],
      'По инвойсу':['Use invoice','按发票','Fatura ile','Per Rechnung','Sur facture'],
      'О доставке':['How it works','配送说明','Nasıl işler','So funktioniert es','Livraison'],
      'Связаться с логистом':['Contact logistics','联系物流师','İletişim','Kontakt','Nous contacter'],
      'Выберите транспорт':['Choose transport','选择运输方式','Taşıma türü','Transport wählen','Mode de transport'],
      'Все виды':['All modes','全部','Tümü','Alle','Tous'],
      'Сравнить все ставки':['Compare all rates','比较全部运价','Tüm fiyatlar','Alle Tarife vergleichen','Comparer les tarifs'],
      'Город в Китае':['City in China','中国城市','Çin şehri','Stadt in China','Ville en Chine'],
      'Город в России':['City in Russia','俄罗斯城市','Rusya şehri','Stadt in Russland','Ville en Russie'],
      'Предварительный расчёт':['Estimated cost','预估费用','Tahmini maliyet','Kostenschätzung','Estimation'],
      'Сравнение ставок':['Compare rates','比较运价','Fiyat karşılaştırma','Tarifvergleich','Comparatif'],
      'Срок и стоимость уточнит логист.':['Our team will confirm the price and transit time.','价格和时效以物流专员确认为准。','Süre ve fiyat daha sonra onaylanır.','Preis und Laufzeit werden bestätigt.','Le délai et le tarif seront confirmés.'],
      'Укажите вес или объём груза.':['Enter weight or volume.','请输入重量或体积。','Ağırlık veya hacim girin.','Gewicht oder Volumen angeben.','Indiquez le poids ou le volume.'],
      'Море + ЖД':['Sea + rail','海铁联运','Deniz + tren','See + Bahn','Mer + rail'],
      'Море':['Sea','海运','Deniz','See','Mer'],
      'Авиа':['Air','空运','Hava','Luft','Air'],
      'ЖД':['Rail','铁路','Tren','Bahn','Rail'],
      'Авто':['Road','公路','Kara','Lkw','Route'],
      'Чат':['Chat','聊天','Sohbet','Chat','Chat'],
      'Поиск города':['Search cities','搜索城市','Şehir ara','Stadt suchen','Rechercher une ville'],
      'Без таможенных платежей и терминальных расходов.':['Excludes customs and terminal fees.','不含关税和码头费。','Gümrük ve terminal hariç.','Ohne Zoll- und Terminalgebühren.','Hors frais de douane et de terminal.'],
      'Для базовых тарифов указан ориентир до Москвы. Доставку до вашего города рассчитаем отдельно.':['Base rates cover delivery to Moscow. Onward delivery is quoted separately.','基本运价仅至莫斯科。后续运输另计。','Temel ücret Moskova’ya kadardır. Devamı ayrı hesaplanır.','Basistarife gelten bis Moskau. Weitertransport separat.','Tarifs de base jusqu’à Moscou. Transport ultérieur en supplément.'],
      'Введите число больше нуля.':['Enter a positive number.','请输入正数。','Pozitif bir sayı girin.','Positive Zahl eingeben.','Indiquez un nombre positif.'],
      'Город не найден. Проверьте название.':['No city found. Check the spelling.','找不到城市，请检查拼写。','Şehir bulunamadı.','Stadt nicht gefunden.','Ville introuvable.'],
      'Поиск недоступен. Попробуйте ещё раз.':['Search unavailable. Try again.','搜索暂不可用，请重试。','Aramayı tekrar deneyin.','Suche nicht verfügbar.','Recherche indisponible.'],
      'Расчётный объём':['Estimated volume','估算体积','Tahmini hacim','Geschätztes Volumen','Volume estimé'],
      'дн.':['days','天','gün','Tage','j.']
    });
    const modes = {air:'Авиа', sea:'Море', rail:'ЖД', auto:'Авто', all:'Все виды'};
    const icons = {
      air:'<path d="M22.8 12c0-1.1-1.4-1.6-2.8-1.6h-5.8l-5-8.3H7l2.4 8.3-5.1.5-2-2.5H1l1 3.6-1 3.6h1.3l2-2.5 5.1.5L7 21.9h2.2l5-8.3H20c1.4 0 2.8-.5 2.8-1.6Z"/>',
      sea:'<path d="M3 17l-1-5 10-3 10 3-1 5M5 11V6h14v5M10 6V3h4v3M12 9v8M2 20q2.5 2 5 0t5 0 5 0 5 0"/>',
      rail:'<rect x="5" y="2" width="14" height="16" rx="4"/><path d="M5 10h14M12 2v8M8 18l-3 4m11-4 3 4M8 14h1m6 0h1"/>',
      auto:'<path d="M6 17H2V5h12v12H9m5-9h5l3 5v4h-2m-6 0h2"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
      all:'<path d="M3 6h18M3 12h13M3 18h8"/>'
    };
    const icon = key => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[key]+'</svg>';
    const el = (name, cls, text) => {
      const node = document.createElement(name);
      if (cls) node.className = cls;
      if (text != null) node.textContent = text;
      return node;
    };
    const button = (label, cls, click) => {
      const b = el('button', cls, T(label)); b.type='button'; b.onclick=click; return b;
    };
    const tabs = [...document.querySelectorAll('.rt-tabs button')];
    const cities = {from:'Шанхай', to:'Москва'};
    let mode = 'air', lead = null, abort;
    window.IOMA_PLANNER = {takeLead(){const data=lead; lead=null; return data;}};
    function cancel() { abort?.abort(); abort = null; }
    function open(title, page) {
      hidePicker();
      cancel();
      abort = new AbortController();
      byId('frHeading').textContent = T(title);
      content.replaceChildren();
      dialog.dataset.page = page;
      about.hidden = page!=='info' && page!=='contact';
      content.hidden = !about.hidden;
      if(!dialog.open) dialog.showModal();
      dialog.scrollTop = 0;
      byId('frClose').focus({preventScroll:true});
      return abort.signal;
    }
    dialog.addEventListener('close',()=>{if(!dialog.open)cancel()});
    // The global router handles clicks during document capture and stops propagation.
    window.addEventListener('click',e=>{
      if(dialog.open && dialog.contains(e.target) && e.target.closest('[data-open-view]'))dialog.close();
    },true);
    dialog.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation()});
    byId('rtContact').onclick=()=>open('Обсудить поставку','contact');
    byId('rtInfo').onclick=()=>open('О доставке','info');
    byId('rtChat').onclick=()=>window.IOMA_ROBOT?.toggle();
    tabs.forEach((tab,i)=>{
      tab.onclick=()=>{
        hidePicker();
        for (const t of tabs) {
          const on=tab===t;
          t.setAttribute('aria-selected',String(on));
          t.tabIndex=on?0:-1;
          byId(t.getAttribute('aria-controls')).hidden=!on;
        }
      };
      tab.onkeydown=e=>{
        const target={ArrowRight:(i+1)%tabs.length,ArrowLeft:(i+tabs.length-1)%tabs.length,Home:0,End:tabs.length-1}[e.key];
        if(target!=null){e.preventDefault();tabs[target].focus();tabs[target].click()}
      };
    });
    function setMode(key){
      mode=key;
      transport.querySelector('span').textContent=T(modes[key]);
      transport.querySelector('i').innerHTML=icon(key);
      transport.setAttribute('aria-label',T('Выберите транспорт')+' · '+T(modes[key]));
      form.dataset.mode=key;
    }
    setMode(mode);
    // A nonmodal picker stays by its trigger. Quotes and contacts keep their own dialog.
    const picker=el('div','rt-picker');
    picker.id='rtPicker';
    picker.hidden=true;
    picker.dataset.seSkip='';
    if(typeof picker.showPopover==='function')picker.setAttribute('popover','manual');
    document.body.append(picker);
    let anchor, pickerAbort, frame=0;
    const focusOn=node=>node?.focus({preventScroll:true});
    function hidePicker(restore=false){
      if(!anchor)return;
      const last=anchor;
      anchor=null;
      last.setAttribute('aria-expanded','false');
      pickerAbort.abort();
      cancelAnimationFrame(frame);
      frame=0;
      if(picker.matches('[popover]'))picker.hidePopover();
      picker.hidden=true;
      picker.replaceChildren();
      if(restore&&last.isConnected)focusOn(last);
    }
    function positionPicker(){
      if(!anchor)return;
      const r=anchor.getBoundingClientRect(), vv=window.visualViewport;
      const left=vv?.offsetLeft||0, top=vv?.offsetTop||0;
      const width=vv?.width||innerWidth, height=vv?.height||innerHeight;
      const margin=10,gap=8,bottom=top+height-margin;
      if(!r.width||r.bottom<top||r.top>bottom)return hidePicker();
      const city=!!anchor.dataset.city;
      const w=Math.min(city?304:262,width-2*margin);
      const x=city?(anchor.dataset.city==='from'?r.left:r.right-w):r.left+(r.width-w)/2;
      const above=r.top-top-margin-gap,below=bottom-r.bottom-gap;
      const up=below<(city?304:260)&&above>below;
      const room=up?above:below;
      // With a soft keyboard or landscape phone the search must remain reachable.
      const h=Math.min(city?338:276,Math.max(room,city?134:100),height-2*margin);
      picker.style.width=w+'px';
      picker.style.maxHeight=h+'px';
      picker.style.left=Math.round(Math.max(left+margin,Math.min(x,left+width-margin-w)))+'px';
      const y=up?r.top-gap-picker.offsetHeight:r.bottom+gap;
      picker.style.top=Math.round(Math.max(top+margin,Math.min(y,bottom-picker.offsetHeight)))+'px';
      picker.dataset.side=up?'top':'bottom';
    }
    function schedulePicker(){
      if(!anchor||frame)return;
      frame=requestAnimationFrame(()=>{frame=0;positionPicker()});
    }
    function revealPicker(trigger,title){
      anchor=trigger;
      trigger.setAttribute('aria-expanded','true');
      picker.setAttribute('aria-label',T(title));
      picker.setAttribute('role',trigger===transport?'listbox':'dialog');
      picker.dataset.kind=trigger.dataset.city||'mode';
      picker.hidden=false;
      picker.showPopover?.();
      positionPicker();
    }
    function row(name,active,choose){
      const b=button(name,'rt-option',()=>{choose();hidePicker(true)});
      b.setAttribute('role','option');
      b.setAttribute('aria-selected',String(active));
      b.tabIndex=-1;
      return b;
    }
    function openMode(){
      for(const [key,name] of Object.entries(modes)){
        const b=row(key==='all'?'Сравнить все ставки':name,key===mode,()=>setMode(key));
        b.dataset.mode=key;
        b.insertAdjacentHTML('afterbegin',icon(key));
        picker.append(b);
      }
      revealPicker(transport,'Выберите транспорт');
      const active=picker.querySelector('[aria-selected=true]');
      focusOn(active);
      active.scrollIntoView({block:'nearest'});
    }
    function togglePicker(trigger){
      const same=anchor===trigger;
      hidePicker(same);
      if(same)return;
      pickerAbort=new AbortController();
      if(trigger===transport)openMode();
      else openCity(trigger,pickerAbort.signal);
    }
    for(const trigger of [transport,...form.querySelectorAll('[data-city]')]){
      trigger.setAttribute('aria-controls',picker.id);
      trigger.setAttribute('aria-expanded','false');
      trigger.onclick=()=>togglePicker(trigger);
      trigger.onkeydown=e=>{
        if(e.key==='ArrowDown'||e.key==='ArrowUp'){
          e.preventDefault();
          if(anchor!==trigger)togglePicker(trigger);
        }
      };
    }
    function outside(e){
      if(anchor&&!anchor.contains(e.target)&&!picker.contains(e.target))hidePicker();
    }
    window.addEventListener('pointerdown',outside,true);
    window.addEventListener('focusin',outside,true);
    window.addEventListener('click',outside,true);
    window.addEventListener('resize',schedulePicker);
    window.addEventListener('scroll',schedulePicker,true);
    window.visualViewport?.addEventListener('resize',schedulePicker);
    window.visualViewport?.addEventListener('scroll',schedulePicker);
    new ResizeObserver(schedulePicker).observe(picker);
    new MutationObserver(()=>{
      if(anchor&&(form.hidden||document.body.classList.contains('view-open')))hidePicker();
    }).observe(document.body,{attributes:true,attributeFilter:['class']});
    picker.addEventListener('keydown',e=>{
      if(e.isComposing)return;
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();hidePicker(true);return}
      if(e.key==='Tab'){
        // Let the browser move to the previous/next control in the original form.
        hidePicker(true);
        return;
      }
      const rows=[...picker.querySelectorAll('[role=option]')],i=rows.indexOf(e.target);
      const input=picker.querySelector('input');
      if(input===e.target&&e.key==='Enter'){e.preventDefault();rows[0]?.click();return}
      if(!rows.length||(input===e.target&&['Home','End'].includes(e.key)))return;
      const next={
        ArrowDown:rows[(i+1)%rows.length],
        ArrowUp:i===0&&input?input:rows[i<=0?rows.length-1:i-1],
        Home:rows[0],End:rows.at(-1)
      }[e.key];
      if(!next?.focus)return;
      e.preventDefault();focusOn(next);
      next.scrollIntoView({block:'nearest'});
    });
    const popular={
      from:['Шанхай','Гуанчжоу','Шэньчжэнь','Иу','Нинбо','Циндао','Пекин','Тяньцзинь'],
      to:['Москва','Санкт-Петербург','Владивосток','Новосибирск','Екатеринбург','Казань','Краснодар','Нижний Новгород']
    };
    // Measure actual glyphs, including custom fonts. Keep both cities at the
    // same size, lending some space to the longer name before shrinking text.
    const journey=form.querySelector('.rt-journey');
    const cityLabels=[...journey.querySelectorAll('[data-city] strong')];
    let measuredWidth=0;
    function fitCities(){
      const width=journey.clientWidth;
      if(!width)return;
      measuredWidth=width;
      const style=journey.style;
      for(const name of ['--city-type','--city-start','--city-end'])style.removeProperty(name);
      journey.classList.add('measuring');
      const available=width-journey.querySelector('.rt-path').offsetWidth-2*parseFloat(getComputedStyle(journey).columnGap);
      const range=document.createRange();
      const sizes=cityLabels.map(label=>{
        range.selectNodeContents(label);
        const px=parseFloat(getComputedStyle(label).fontSize);
        const field=label.parentElement;
        const arrow=getComputedStyle(field,'::after');
        const edge=parseFloat(getComputedStyle(field).columnGap)+parseFloat(arrow.width)+4;
        return {text:range.getBoundingClientRect().width,edge,px};
      });
      journey.classList.remove('measuring');
      if(available<=0||sizes.every(s=>s.text+s.edge<=available/2))return;
      const [a,b]=sizes;
      const ratio=Math.min(.66,Math.max(.34,a.text/(a.text+b.text)));
      const first=a.edge+(available-a.edge-b.edge)*ratio;
      const scale=Math.min(1,(first-a.edge)/a.text,(available-first-b.edge)/b.text);
      if(!Number.isFinite(scale)||scale<=0)return;
      style.setProperty('--city-start',first+'fr');
      style.setProperty('--city-end',(available-first)+'fr');
      style.setProperty('--city-type',Math.max(15,Math.floor(scale*a.px*.965*10)/10)+'px');
    }
    const resizeCities=new ResizeObserver(()=>{if(measuredWidth!==journey.clientWidth)fitCities()});
    resizeCities.observe(journey);
    document.fonts.ready.then(fitCities);
    document.fonts.addEventListener('loadingdone',fitCities);
    byId('shippingTab').addEventListener('click',fitCities);
    function setCity(key,name){
      const trigger=form.querySelector('[data-city="'+key+'"]');
      cities[key]=name;
      trigger.querySelector('strong').textContent=name;
      fitCities();
    }
    Object.assign(window.IOMA_PLANNER,{
      current:()=>({...cities,mode,weight:form.elements.weight.value,volume:form.elements.volume.value}),
      popular,
      update(patch,submit=false){
        byId('shippingTab').click();
        for(const key of ['from','to'])if(patch[key])setCity(key,patch[key]);
        if(Object.hasOwn(modes,patch.mode))setMode(patch.mode);
        for(const key of ['weight','volume'])if(patch[key]!=null){
          const input=form.elements[key];input.value=patch[key];input.dispatchEvent(new Event('input',{bubbles:true}));
        }
        if(submit)form.requestSubmit();
      }
    });
    function openCity(trigger,signal){
      const key=trigger.dataset.city;
      const title=key==='from'?'Город в Китае':'Город в России';
      const input=el('input','rt-search'), list=el('div','rt-cities');
      input.type='search';input.autocomplete='off';input.maxLength=80;
      input.placeholder=T('Поиск города');input.setAttribute('aria-label',input.placeholder);
      list.setAttribute('aria-live','polite');
      list.id='rtCityList';
      list.setAttribute('role','listbox');
      list.setAttribute('aria-label',T(title));
      input.setAttribute('aria-controls',list.id);
      picker.append(input,list);
      let timer,selection;
      const show=items=>{
        list.replaceChildren();
        for(const city of items){
          const b=row('',city.name===cities[key],()=>setCity(key,city.name));
          b.dataset.noI18n='';b.textContent=city.name;
          if(city.admin1 && city.admin1!==city.name)b.append(el('small','',city.admin1));
          list.append(b);
        }
      };
      const defaults=()=>show(popular[key].map(name=>({name})));
      defaults();
      revealPicker(trigger,title);
      focusOn(input);
      input.oninput=()=>{
        clearTimeout(timer);
        selection?.abort();
        const query=input.value.trim();
        if(!query)return defaults();
        list.textContent=T('Поиск города')+'…';
        const request=selection=new AbortController();
        timer=setTimeout(async()=>{
          try{
            const from=key==='from';
            const url='/api/geocode?scope='+(from?'asia&country=cn':'russia&country=ru')+'&q='+encodeURIComponent(query);
            const find=async local=>{
              const r=await fetch(url+(local?'&local=1':''),{signal:request.signal});
              const data=await r.json();
              if(!r.ok)throw Error(data.error);
              return data.results.filter(x=>x.name&&x.country_code?.toUpperCase()===(from?'CN':'RU'));
            };
            let items=await find(true);
            if(!request.signal.aborted&&!items.length&&query.length>1)items=await find(false);
            if(request.signal.aborted)return;
            show(items.slice(0,12));
            if(!items.length)list.textContent=T('Город не найден. Проверьте название.');
          }catch(err){if(!request.signal.aborted)list.textContent=T('Поиск недоступен. Попробуйте ещё раз.')}
        },230);
      };
      signal.addEventListener('abort',()=>{clearTimeout(timer);selection?.abort()},{once:true});
    }
    const fields=[form.elements.weight,form.elements.volume];
    fields.forEach(field=>{
      field.onfocus=()=>field.select();
      field.oninput=()=>{notice.textContent='';fields.forEach(f=>f.removeAttribute('aria-invalid'))};
    });
    const format = number => Number(number).toLocaleString('ru-RU',{maximumFractionDigits:4});
    function ask(q,offer){
      lead={...q,mode:offer?.mode || (q.transport==='all'?'':q.transport),
        estimate:offer ? format(offer.price)+' '+offer.currency+' · '+offer.days.join('–')+' '+T('дн.') : ''};
      dialog.close();
      document.querySelector('#frContact [data-open-view="leadView"]').click();
    }
    async function estimate(q) {
      const signal=open(q.transport==='all'?'Сравнение ставок':'Предварительный расчёт','rates');
      const cargo = [q.from+' → '+q.to,q.weight?format(q.weight)+' '+T('кг'):'',q.volume?format(q.volume)+' м³':''].filter(Boolean);
      const summary=el('p','rt-summary',cargo.join('  ·  '));summary.dataset.noI18n='';
      const result=el('div','rt-rates',T('Считаем…'));result.setAttribute('role','status');
      content.append(summary,result);
      try {
        const response=await fetch('/api/estimate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(q),signal});
        const data=await response.json();
        if(signal.aborted)return;
        if(!response.ok||!data.ok||!data.options?.length){
          result.textContent=data.error||T('Расчёт временно недоступен.');
          content.append(button('Оставить заявку','rt-choice',()=>ask(q)));
        }else{
          result.replaceChildren();
          for(const o of data.options){
            const name=o.mode==='sea'&&!/далее авто/.test(o.note||'')?'Море + ЖД':modes[o.mode];
            const unit=o.kind.startsWith('fcl')?' · '+o.units+' × 40′':o.kind==='ftl_auto'?' · FTL':o.mode==='air'?'':o.mode==='auto'?' · LTL':' · LCL';
            const row=el('div','rt-rate');
            const desc=el('div','',T(name)+unit);
            desc.append(el('small','',o.days.join('–')+' '+T('дн.')));
            const price=el('b','',format(o.price)+' '+o.currency);
            row.append(desc,price,button('Оставить заявку','rt-action',()=>ask(q,o)));
            result.append(row);
          }
          if(data.assumedVolume)content.append(el('p','',T('Расчётный объём')+' ≈ '+format(data.volume)+' м³'));
          const regional=q.to!=='Москва' && data.options.some(o=>o.source==='tariff');
          if(regional)content.append(el('p','rt-caption',T('Для базовых тарифов указан ориентир до Москвы. Доставку до вашего города рассчитаем отдельно.')));
          content.append(el('p','rt-caption',T('Без таможенных платежей и терминальных расходов.')+' '+T('Срок и стоимость уточнит логист.')));
        }
        if(q.transport!=='all')content.append(button('Сравнить все ставки','rt-choice',()=>{setMode('all');estimate({...q,transport:'all'})}));
      }catch(err){
        if(!signal.aborted){
          result.textContent=T('Не удалось получить ставки. Проверьте соединение.');
          content.append(button('Повторить','rt-choice',()=>estimate(q)));
        }
      }
    }
    form.onsubmit=e=>{
      e.preventDefault();
      notice.textContent='';
      const values=fields.map(f=>f.value.trim().replace(',','.'));
      let invalid=values.findIndex(v=>v!==''&&(!/^(?:\d+\.?\d*|\.\d+)$/.test(v)||!Number.isFinite(+v)||+v<=0));
      if(invalid<0&&values.every(v=>!v))invalid=0;
      if(invalid>=0){
        fields[invalid].setAttribute('aria-invalid','true');fields[invalid].focus();
        notice.textContent=T(values[invalid]?'Введите число больше нуля.':'Укажите вес или объём груза.');return;
      }
      estimate({...cities,weight:+values[0],volume:+values[1],transport:mode,source:'home'});
    };
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);
  else init();
})();
