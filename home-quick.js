/* The home hub uses the same calculator instance as /raschet. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const val=id=>$(id)?.value||'';
  const tabs=['invoiceTab','shippingTab'];
  const T=s=>window.IOMA_T?.(s)||s;
  function select(id){
    for(const key of ['invoiceTab','shippingTab','trackingTab']){
      const b=$(key),active=key===id;
      if(b){b.setAttribute('aria-selected',String(active));if(tabs.includes(key))b.tabIndex=active?0:-1;}
      const p=$(b?.getAttribute('aria-controls')||({invoiceTab:'frDocs',shippingTab:'rtQuote',trackingTab:'frTracking'}[key]));
      if(p)p.hidden=!active;
    }
    $('calculatorView')?.setAttribute('aria-hidden',String(id!=='shippingTab'||!$('calculatorView').classList.contains('open')));
  }
  function openInfo(page,title){const d=$('frDialog');$('frHeading').textContent=T(title);$('frContent').hidden=true;$('rtAbout').hidden=false;d.dataset.page=page;if(!d.open)d.showModal();}
  window.IOMA_CALC_HUB={select};
  const popular={from:['Шанхай','Иу','Гуанчжоу','Нинбо','Циндао','Шэньчжэнь'],to:['Москва','Санкт-Петербург','Екатеринбург','Новосибирск','Краснодар']};
  let lead=null;
  function current(){return {from:val('fromCity'),to:val('toCity'),...window.IOMA_CATALOG?.formFields(),mode:document.querySelector('.v3c-chips .on')?.dataset.m||'auto',weight:val('weight'),volume:window.IOMA_CARGO_DIMENSIONS?.volume()||'',pieces:val('pieces'),length:val('length'),width:val('width'),height:val('height')}}
  function set(id,v){const el=$(id);if(!el||v==null)return;el.value=v;delete el.dataset.place;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}
  window.IOMA_PLANNER={popular,current,takeLead(){const v=lead;lead=null;return v;},update(patch,submit=false){
    window.__iomaOpenView?.('calculator');select('shippingTab');
    for(const [k,id] of Object.entries({from:'fromCity',to:'toCity',weight:'weight',pieces:'pieces',length:'length',width:'width',height:'height'}))if(k in patch)set(id,patch[k]);
    if(patch.incoterm){const field=$('incotermSelect');if(field){field.value=patch.incoterm;field.dispatchEvent(new Event('change',{bubbles:true}));}}
    for(const k of ['from','to'])if(patch[k+'Id'])$(k+'City').dataset.place=patch[k+'Id'];
    if(patch.mode)window.__v3setMode?.(patch.mode==='road'?'auto':patch.mode,false);
    // A total volume does not determine package dimensions; never invent them.
    if(patch.volume!=null&&!patch.length){$('calcAdditional').open=true;}
    if(submit)$('calculate').click();
  }};
  // One small form for both a selected estimate and an uploaded invoice.
  window.IOMA_HUB_LEAD=function(option,file,onSuccess){
    const dialog=$('hubLead'),form=$('hubLeadForm'),status=$('hubLeadStatus'),summary=$('hubLeadSummary'),submit=form.querySelector('[type=submit]');
    const route=current(),packages=window.IOMA_CARGO_DIMENSIONS?.packages()||[],same=packages.every(d=>d.join()===packages[0]?.join()),dims=same?(packages[0]||[]).join(' × ')+' мм × '+packages.length:packages.map((d,i)=>(i+1)+': '+d.join(' × ')+' мм').join('; '),data=file?{}:{...window.IOMA_CATALOG.formFields(),from:route.from,to:route.to,weight:route.weight,volume:route.volume,mode:option?.mode||'',estimate:option?option.price+' USD':'',comment:'Инкотермс: '+val('incotermSelect')+'; мест: '+(route.pieces||1)+'; габариты: '+dims};
    status.textContent='';summary.textContent=file?file.name:[route.from+' → '+route.to,val('incotermSelect'),option?.displayName||'',route.weight+' кг',route.volume+' м³',data.estimate,data.comment].filter(Boolean).join(' · ');
    submit.hidden=false;submit.disabled=false;
    form.onsubmit=async e=>{
      e.preventDefault();if(submit.disabled)return;submit.disabled=true;status.textContent='Отправляем заявку…';
      try{
        const body={...data,name:form.elements.name.value.trim(),contact:form.elements.contact.value.trim(),consent:form.elements.consent.checked,website:form.elements.website.value};
        let payload=JSON.stringify(body),headers={'Content-Type':'application/json'};
        if(file){payload=new FormData();Object.entries(body).forEach(([k,v])=>payload.append(k,v));payload.append('files',file,file.name);headers={};}
        const r=await fetch(file?'/api/leads/docs':'/api/leads',{method:'POST',credentials:'same-origin',headers,body:payload});
        const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||'Не удалось отправить заявку');
        status.textContent='Заявка отправлена. Логист свяжется с вами.';submit.hidden=true;form.reset();onSuccess?.();
      }catch(e){status.textContent=e.message||'Не удалось отправить заявку.';}finally{submit.disabled=false;}
    };
    if(!dialog.open)dialog.showModal();
  };
  function initRoute(){
    const byId=$, form=$('routeStart'), transport=$('rtMode');
    let mode='air';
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
      'Море + ЖД':['Sea + rail','海铁联运','Deniz + tren','See + Bahn','Mer + rail'],
      'Море':['Sea','海运','Deniz','See','Mer'],
      'Авиа':['Air','空运','Hava','Luft','Air'],
      'ЖД':['Rail','铁路','Tren','Bahn','Rail'],
      'Авто':['Road','公路','Kara','Lkw','Route'],
      'Чат':['Chat','聊天','Sohbet','Chat','Chat'],
      'Поиск города':['Search cities','搜索城市','Şehir ara','Stadt suchen','Rechercher une ville'],
      'Введите число больше нуля.':['Enter a positive number.','请输入正数。','Pozitif bir sayı girin.','Positive Zahl eingeben.','Indiquez un nombre positif.'],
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
    const cities = {from:'Шанхай', to:'Москва'};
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
      const key=anchor.dataset.city;
      if(!window.IOMA_UI.position(picker,anchor,{
        width:key?304:262,height:key?338:276,minimum:key?134:100,
        align:key==='from'?'left':key==='to'?'right':'center'
      }))hidePicker();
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
    const geo=window.IOMA_CATALOG, selected={};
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
    function setCity(key,name,id){
      selected[key]=geo.exact(name,key,id)||geo.search(name,key,1,true)[0];
      const trigger=form.querySelector('[data-city="'+key+'"]');
      cities[key]=name;
      trigger.querySelector('strong').textContent=name;
      fitCities();
    }
    for(const key of ['from','to'])selected[key]=geo.exact(cities[key],key);
    const locationFields=()=>({...geo.fields('from',selected.from),...geo.fields('to',selected.to)});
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
      const show=items=>{
        list.replaceChildren();
        for(const city of items){
          const b=row('',city.id===selected[key]?.id,()=>setCity(key,city.name,city.id));
          b.dataset.noI18n='';b.textContent=city.name;
          b.append(el('small','',geo.label(city)));
          list.append(b);
        }
      };
      const refresh=()=>{
        show(geo.search(input.value,key,50,true));
        if(!list.childElementCount)list.textContent=T('Город не найден. Проверьте название.');
      };
      refresh();revealPicker(trigger,title);focusOn(input);input.oninput=refresh;
    }

    $('routeContinue').onclick=()=>{
      hidePicker();
      const patch={...cities,...locationFields(),weight:val('homeWeight'),pieces:val('homePieces'),length:val('homeLength'),width:val('homeWidth'),height:val('homeHeight'),incoterm:val('homeIncoterm')};
      if(mode!=='all')patch.mode=mode;
      window.IOMA_PLANNER.update(patch);
      $('weight').focus({preventScroll:true});
    };
    new MutationObserver(()=>{
      if($('calculatorView').classList.contains('open'))hidePicker();
      else fitCities();
    }).observe($('calculatorView'),{attributes:true,attributeFilter:['class']});
  }
  function init(){
    initRoute();
    tabs.forEach((id,i)=>{const b=$(id);b.onclick=()=>select(id);b.onkeydown=e=>{const n={ArrowRight:(i+1)%2,ArrowLeft:(i+1)%2,Home:0,End:1}[e.key];if(n!=null){e.preventDefault();$(tabs[n]).focus();select(tabs[n]);}}});
    $('trackingTab').onclick=()=>select('trackingTab');
    $('rtContact').onclick=()=>openInfo('contact','Обсудить поставку');
    $('rtInfo').onclick=()=>openInfo('info','О доставке');
    $('rtChat').onclick=()=>window.IOMA_ROBOT?.toggle();
    $('hubLeadClose').onclick=()=>$('hubLead').close();
    $('hubLeadForm').elements.contact.addEventListener('input',function(){const v=this.value;if(!/^\+?7[\d ()-]*$|^8[\d ()-]*$/.test(v))return;const d=v.replace(/\D/g,'').slice(1,11);this.value='+7'+(d?' ('+d.slice(0,3)+(d.length>=3?') '+d.slice(3,6):'')+(d.length>6?'-'+d.slice(6,8):'')+(d.length>8?'-'+d.slice(8,10):''):'');});
    select(tabs.find(id=>$(id)?.getAttribute('aria-selected')==='true')||'invoiceTab');

  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
