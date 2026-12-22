/* Homepage orchestration. Pricing stays on the server; no synthetic totals,
   currency fallbacks or simulated document-success states. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s), form = $('#mainCalcForm');
  if (!form) return;
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num = n => Number(n).toLocaleString('ru-RU', { maximumFractionDigits:2 });
  const fields = form.elements;
  const MODE = {auto:'Авто',rail:'ЖД',sea:'Море',air:'Авиа',multimodal:'Море + ЖД'};
  const KIND = {ltl_auto:'Авто · сборный',ftl_auto:'Авто · целая машина',lcl_rail:'ЖД · сборный',fcl_rail:'ЖД · контейнер',lcl_sea:'Море · сборный',fcl_sea:'Море · контейнер',air:'Авиа'};
  let files = [], result = null, query = null, selected = null, customs = null, customsError = '', seq = 0, invoiceSeq = 0, busy = false;
  async function api(url, body) {
    const options = {credentials:'same-origin'};
    if (body) { options.method = 'POST'; if (body instanceof FormData) options.body = body; else { options.headers = {'Content-Type':'application/json'}; options.body = JSON.stringify(body); } }
    options.signal=AbortSignal.timeout(url.includes('documents')?75000:45000);
    const response = await fetch(url, options).catch(()=>{throw new Error('Не удалось получить ответ. Проверьте соединение и повторите попытку.');});
    const data = await response.json().catch(() => {throw new Error('Сервис временно недоступен. Повторите попытку.');});
    if (!response.ok || data.ok === false) throw new Error(data.error || 'Сервис временно недоступен. Попробуйте ещё раз.');
    return data;
  }
  // The deployed service intentionally protects /api/ai. The public drawer
  // uses the existing client-safe logistics conversation endpoint instead.
  let assistantBusy=false, assistantHistory=[];
  window.IOMA_PUBLIC_ASSISTANT_SEND=async function(fromVoice){
    if(assistantBusy)return;
    const input=$('#assistantInput'), upload=$('#aiFile'), message=input.value.trim(), attachments=[...(upload.files||[])];
    if(!message&&!attachments.length)return;
    if(attachments.length>3){addChat('assistant','Прикрепите не более трёх файлов за один раз.',false);return;}
    assistantBusy=true;$('#sendAI').disabled=true;
    addChat('user',message||attachments.map(f=>f.name).join(', '),false);setAIThinking(true);
    const body=new FormData();body.append('text',message);attachments.forEach(f=>body.append('file',f));body.append('history',JSON.stringify(assistantHistory.slice(-10)));body.append('lang',document.documentElement.lang||'ru');body.append('page',location.pathname);
    const calcId=window.safeGetSession?window.safeGetSession('iomaCalc',''):'';body.append('calcId',calcId);
    try{
      const d=await api('/api/logist',body);
      if(d.calcId&&window.safeSetSession)window.safeSetSession('iomaCalc',d.calcId);
      if(d.reset&&window.safeRemoveSession)window.safeRemoveSession('iomaCalc');
      const answer=String(d.answer||'Уточните маршрут и параметры груза.');setAIThinking(false);addChat('assistant',answer,!!fromVoice);
      assistantHistory.push({role:'user',text:message},{role:'assistant',text:answer});assistantHistory=assistantHistory.slice(-10);
      const last=$('#chatMessages').lastElementChild;
      if(last&&Array.isArray(d.buttons)){
        const buttons=document.createElement('div');buttons.className='b2b-chat-actions';
        d.buttons.forEach(item=>{
          let button;
          if(item.href){
            let url;try{url=new URL(item.href,location.origin);}catch{return;}
            if(!['http:','https:','mailto:'].includes(url.protocol))return;
            button=document.createElement('a');button.href=url.href;
            if(url.origin!==location.origin){button.target='_blank';button.rel='noopener';}
            if(item.href==='#cabinet')button.onclick=e=>{e.preventDefault();window.__v3open('cabinetView');};
          }else{button=document.createElement('button');button.type='button';button.onclick=()=>{input.value=item.send||item.label;window.IOMA_PUBLIC_ASSISTANT_SEND(false);};}
          button.textContent=item.label||'Продолжить';buttons.append(button);
        });last.append(buttons);
      }
      input.value='';upload.value='';$('#fileNames').textContent='PDF, Excel, Word или фото · до 3 файлов';
    }catch(e){setAIThinking(false);addChat('assistant',e.message,false);}
    finally{assistantBusy=false;$('#sendAI').disabled=false;}
  };
  function notice(id, text, error) { const el = $(id); el.textContent = text || ''; el.dataset.error = String(!!error); }
  function tab(name) {
    const target=name==='parameters'?fields.from:$('#invoiceFiles');
    target.focus();target.scrollIntoView({block:'center'});
  }
  $('#openLogisticsBook').onclick=()=>window.Studio?.handbook();
  $('#goCalculate').onclick=()=>{if($('#parametersPanel').hidden)$('.directions button').click()};
  const routes=[
    ['Из Китая — в Россию. Под ключ.',$('#routeDescription').textContent],
    ['Из Европы — в Россию.','Расскажите, откуда забрать груз. Логист проверит ограничения, доступные маршруты и сроки.'],
    ['Выкуп и оплата','Передайте логисту инвойс. Проверим поставщика, условия оплаты и документы для выкупа.']
  ];
  document.querySelectorAll('.directions button').forEach((button,i)=>button.onclick=()=>{
    if(busy)return;
    document.querySelectorAll('.directions button').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
    $('.neon-copy h1').textContent=routes[i][0];
    $('#routeDescription').textContent=routes[i][1];
    $('#parametersPanel').hidden=!!i;$('.neon-note').hidden=!!i;
    $('.neon-path').hidden=!!i;$('#routeLead').hidden=!i;
    $('#invoicePanel').hidden=!!i;$('.neon-card h2').textContent=i?'Связаться с логистом':'Расчёт по инвойсу';
    invalidate();
  });
  function invalidate(){
    seq++;result=null;$('#mainQuote').hidden=true;notice('#calculationStatus','');
  }
  form.addEventListener('input',e=>{e.target.setCustomValidity?.('');invalidate()});
  function clearErrors(){for(const field of form.querySelectorAll('[required]'))field.setCustomValidity('')}
  form.addEventListener('invalid',e=>{
    const field=e.target;
    const hint={from:'Укажите город отправления',to:'Укажите город доставки',weight:'Введите вес больше нуля, кг',volume:'Введите объём больше нуля, м³'}[field.name];
    if(hint)field.setCustomValidity(hint);
    notice('#calculationStatus','Проверьте выделенные поля.',true);
  },true);
  window.IOMA_MAIN_CALC = {
    context() { const q=read(); return {from:q.from,to:q.to,weightKg:q.weight,volumeM3:q.volume,pieces:q.places,transport:MODE[q.mode],incoterms:q.incoterms,dangerous:q.dangerous}; },
    showParameters() { if($('#parametersPanel').hidden)$('.directions button').click(); tab('parameters'); },
    prefill(q) {
      clearErrors();invalidate();
      ['from','to','weight','volume','incoterms','places'].forEach(k => { if (q[k] != null) fields[k].value = q[k]; });
      if (q.mode) fields.mode.value = q.mode === 'road' ? 'auto' : q.mode;
      this.showParameters();
    }
  };
  // Old entry points all point to this calculator, including case prefill.
  window.addEventListener('load', () => {
    window.IOMA_CALC_PUBLIC = Object.assign(window.IOMA_CALC_PUBLIC || {}, {prefill:q => window.IOMA_MAIN_CALC.prefill(q)});
  });
  $('#mainMenuToggle').addEventListener('click', () => {
    const on = $('#mainNavigation').classList.toggle('open'); $('#mainMenuToggle').setAttribute('aria-expanded', String(on));
  });
  $('#mainNavigation').addEventListener('click', e => {
    if (e.target.closest('a,button')) { $('#mainNavigation').classList.remove('open'); $('#mainMenuToggle').setAttribute('aria-expanded','false'); $('.b2b-tools').open = false; }
  });
  document.addEventListener('click', e => { if (!e.target.closest('.b2b-tools')) $('.b2b-tools').open = false; });
  window.addEventListener('ioma:modal', () => { $('#mainNavigation').classList.remove('open'); $('#mainMenuToggle').setAttribute('aria-expanded','false'); $('.b2b-tools').open=false; });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('.b2b-tools').open = false; $('#mainNavigation').classList.remove('open'); $('#mainMenuToggle').setAttribute('aria-expanded','false'); } });
  document.addEventListener('click', async e => {
    if(e.target.closest('[data-main-robot]')){window.IOMA_ROBOT?.open();return;}
    if (!e.target.closest('[data-main-logout]')) return;
    const old=$('#logoutButton'); if(old) old.click(); else { await api('/api/logout',{}); location.assign('/'); }
  });
  document.querySelector('[data-nav=home]').addEventListener('click',()=>{const page=$('#publicPageScroll');if(page)page.scrollTop=0;});
  $('#showRequisites').addEventListener('click', () => { $('#companyRequisites').hidden = !$('#companyRequisites').hidden; });
  $('#applyDimensions').addEventListener('click', () => {
    const values = ['length','width','height','places'].map(k => Number(fields.namedItem(k).value));
    if (values.some(n => !Number.isFinite(n) || n <= 0) || !Number.isInteger(values[3])) { notice('#dimensionsStatus','Укажите три положительных размера и целое число мест.',true); return; }
    const scale = {mm:0.001,cm:0.01,m:1}[fields.unit.value];
    const volume = values[0]*values[1]*values[2]*scale**3*values[3];
    if (!Number.isFinite(volume) || volume <= 0) { notice('#dimensionsStatus','Проверьте размеры.',true); return; }
    invalidate();fields.volume.setCustomValidity(''); fields.volume.value = Number(volume.toPrecision(9));
    notice('#dimensionsStatus','Общий объём: ' + num(volume) + ' м³. Значение перенесено в расчёт.');
  });
  function read() {
    return {from:fields.from.value.trim(),to:fields.to.value.trim(),weight:Number(fields.weight.value),volume:Number(fields.volume.value),mode:fields.mode.value,incoterms:fields.incoterms.value,dangerous:fields.dangerous.value==='true',places:Number(fields.places.value)||1,source:'home',goodsValue:Number(fields.goodsValue.value),goodsCurrency:fields.goodsCurrency.value,hs:fields.hs.value.trim(),customsFreight:fields.customsFreight.value===''?null:Number(fields.customsFreight.value),netWeight:fields.netWeight.value===''?null:Number(fields.netWeight.value),customsQuantity:fields.customsQuantity.value===''?null:Number(fields.customsQuantity.value)};
  }
  function selectFiles(list) {
    if (busy) return;
    const next = [...list];
    if (!next.length) return;
    if (next.length > 6 || next.some(f => f.size > 15*1024*1024) || next.reduce((n,f)=>n+f.size,0)>40*1024*1024) { notice('#invoiceStatus','До 6 файлов: 15 МБ каждый, не более 40 МБ вместе.',true); return; }
    if (next.some(f => !/\.(pdf|xlsx|xls|docx|doc|csv|txt|jpe?g|png|webp)$/i.test(f.name))) { notice('#invoiceStatus','Поддерживаются PDF, Excel, Word, CSV и изображения.',true); return; }
    invalidate(); $('#invoiceReview').hidden=true; files = next; invoiceSeq++; $('#mainQuote').hidden=true; result=null; $('#invoiceSelection').hidden = false;
    $('#invoiceFileList').innerHTML = files.map(f => '<li>'+esc(f.name)+' · '+num(f.size/1024)+' КБ</li>').join('');
    $('#invoiceReview').hidden = true; notice('#invoiceStatus','');
  }
  $('#invoiceFiles').addEventListener('change', e => selectFiles(e.target.files));
  const drop = $('#invoiceDrop');
  ['dragenter','dragover'].forEach(name => drop.addEventListener(name,e => {e.preventDefault(); drop.classList.add('dragging');}));
  ['dragleave','drop'].forEach(name => drop.addEventListener(name,e => {e.preventDefault(); drop.classList.remove('dragging');}));
  drop.addEventListener('drop',e => selectFiles(e.dataTransfer.files));
  $('#clearInvoice').addEventListener('click', () => { invalidate();files = []; invoiceSeq++; $('#invoiceFiles').value=''; $('#invoiceSelection').hidden=true; $('#invoiceProgress').hidden=true; $('#invoiceReview').hidden=true; notice('#invoiceStatus',''); });
  function progress(step, done) {
    $('#invoiceProgress').hidden = false;
    [...$('#invoiceProgress').children].forEach((el,i) => el.dataset.state = i<step || done ? 'done' : i===step ? 'active' : 'waiting');
  }
  $('#analyzeInvoice').addEventListener('click', async () => {
    if (!files.length || busy) return;
    const mine = ++invoiceSeq; busy = true; result=null; $('#mainQuote').hidden=true; $('#invoicePanel').setAttribute('aria-busy','true');form.inert=true;
    $('#analyzeInvoice').disabled = true; $('#clearInvoice').disabled = true; $('#invoiceFiles').disabled = true;
    progress(0); notice('#invoiceStatus','Читаем документы. Это может занять больше 30 секунд.');
    const body = new FormData(); files.forEach(file => body.append('files',file));
    try {
      const response = await api('/api/documents/analyze',body);
      if (mine!==invoiceSeq) return;
      const d=response.data, t=d.totals||{}; progress(1);
      clearErrors();fields.from.value=d.from||''; fields.to.value=d.to||''; fields.weight.value=t.grossKg||''; fields.volume.value=t.volumeM3||''; fields.places.value=t.places||1;fields.netWeight.value=t.netKg||'';fields.customsFreight.value='';fields.customsQuantity.value='';
      fields.incoterms.value=d.incoterms==='UNKNOWN'?'':d.incoterms; fields.dangerous.value=String(!!d.dangerous);
      fields.goodsCurrency.value=['USD','CNY','EUR','RUB'].includes(d.currency)?d.currency:'USD';
      const items=d.items||[];
      fields.goodsValue.value=items.reduce((sum,item)=>sum+(Number(item.total)||0),0)||'';
      // Do not apply a single code to a multi-line invoice.
      fields.hs.value=items.length===1 && /^\d{10}$/.test(items[0].hsHint)?items[0].hsHint:'';
      $('#invoiceReview').hidden=false;
      $('#invoiceReview').innerHTML='<strong>Проверьте данные из документов</strong><p>'+esc([d.from||'Город отправления не указан',d.to||'Город доставки не указан'].join(' → '))+'</p><p>'+esc(items.slice(0,3).map(i=>i.name).join(', '))+'</p><p>Коды ТН ВЭД из документов требуют подтверждения. Для нескольких товаров таможенные платежи уточняются по каждой позиции.</p><button type="button" class="b2b-text" id="reviewParameters">Проверить и изменить параметры →</button>';
      $('#reviewParameters').onclick=()=>tab('parameters');
      const q=read();
      if (q.from && q.to && (q.weight>0 && q.volume>0)) { progress(2); await calculate(q); progress(2,true); notice('#invoiceStatus','Документы прочитаны. Предварительный расчёт — ниже.'); }
      else { notice('#invoiceStatus','Документы прочитаны. Уточните маршрут и вес и объём в параметрах груза.'); progress(1); }
    } catch(e) { notice('#invoiceStatus',e.message,true); $('#invoiceProgress').hidden=true; }
    finally {busy=false; $('#invoicePanel').setAttribute('aria-busy','false');form.inert=false; $('#analyzeInvoice').disabled=false; $('#clearInvoice').disabled=false; $('#invoiceFiles').disabled=false;}
  });
  form.addEventListener('submit', async e => {
    e.preventDefault(); if (busy) return;
    const q=read();
    for(const key of ['from','to','weight','volume']){
      if(!q[key]||(['weight','volume'].includes(key)&&q[key]<=0)){
        fields[key].setCustomValidity('Заполните поле');fields[key].reportValidity();return;
      }
    }
    if(q.from.toLowerCase()===q.to.toLowerCase()){notice('#calculationStatus','Выберите разные города отправления и доставки.',true);fields.to.focus();return;}
    busy=true; $('#mainCalculate').disabled=true; form.setAttribute('aria-busy','true');
    try { await calculate(q); } catch(e) { notice('#calculationStatus',e.message,true); }
    finally {busy=false; $('#mainCalculate').disabled=false; form.removeAttribute('aria-busy');}
  });
  async function calculate(q) {
    const mine=++seq; result=null; selected=null; customs=null; customsError=''; $('#mainQuote').hidden=true;
    notice('#calculationStatus','Считаем варианты доставки…');
    const r=await api('/api/estimate',q);
    if(mine!==seq) return;
    result=r; query=Object.assign({},q);
    selected=(r.options||[]).find(o=>o.mode===q.mode)||r.options?.[0];
    if(!selected) throw new Error('Нет доступных ставок. Отправьте заявку логисту.');
    if(q.hs && q.goodsValue>0 && q.customsFreight!==null) await loadCustoms(mine);
    renderQuote(); notice('#calculationStatus','');
    $('#mainQuote').scrollIntoView({behavior:'smooth',block:'nearest'});
  }
  async function loadCustoms(mine) {
    const option=selected;
    try {
      const d=await api('/api/tnved/check',{code:query.hs,value:query.goodsValue,currency:query.goodsCurrency,freight:query.customsFreight,freightCurrency:'USD',weight:query.netWeight,qty:query.customsQuantity,withRates:true});
      if(mine===seq && option===selected) customs=d;
    } catch(e) { if(mine===seq && option===selected) customsError=e.message; }
  }
  function priced(value,cur) { return value!=null && Number.isFinite(Number(value)) ? num(value)+' '+cur : 'Нужно уточнить'; }
  function renderQuote() {
    const q=query,o=selected,r=result,snap=r.currencySnapshot;
    const monetary=[['Фрахт','Стоимость перевозки по выбранному варианту.',priced(o.freight??o.price,o.currency||'USD')],...(o.commission?[['Комиссия компании','Уже включена в ставку.',priced(o.commission,'USD')]]:[]),['Таможенная пошлина','Зависит от подтверждённого кода ТН ВЭД, стоимости и характеристик товара.',priced(customs?.dutyExact??customs?.dutyAmount,'₽')],['НДС','Рассчитывается от таможенной стоимости с учётом пошлины.',priced(customs?.vatAmount,'₽')],['Сборы','Таможенные сборы за оформление декларации.',priced(customs?.fee,'₽')],['Страховка','Условия и стоимость согласуются отдельно.','По согласованию'],['Доставка до двери','Включение последней мили проверяется по выбранному маршруту.','Уточнить адрес и включение']];
    const quote=$('#mainQuote'); quote.hidden=false;
    quote.innerHTML='<p class="b2b-eyebrow">Предварительное коммерческое предложение</p><h2 id="mainQuoteTitle">'+esc(q.from)+' → '+esc(q.to)+'</h2><p class="b2b-caption">'+num(r.weight)+' кг · '+num(r.volume)+' м³'+(r.assumedVolume?' · объём оценён системой, уточните по упаковочному листу':'')+'</p><div class="b2b-options">'+r.options.map((opt,i)=>'<button type="button" data-quote-option="'+i+'" aria-pressed="'+(opt===o)+'">'+esc(KIND[opt.kind]||MODE[opt.mode]||opt.mode)+'<strong>'+esc(priced(opt.price,opt.currency||'USD'))+'</strong><small>'+esc((opt.days||[]).join('–'))+' дней · ориентир</small></button>').join('')+'</div><h3>Из чего складывается стоимость</h3><dl class="b2b-breakdown">'+monetary.map(row=>'<div><dt><abbr title="'+esc(row[1])+'" tabindex="0">'+row[0]+'</abbr></dt><dd>'+esc(row[2])+'</dd></div>').join('')+'</dl><p class="b2b-caption">Стоимость перевозки не является итогом «под ключ». Неуточнённые расходы не равны нулю. Для таможенных платежей укажите код, стоимость товара и перевозку до границы в дополнительных параметрах. Коды и платежи требуют проверки по товарным позициям.</p>'+(customs?.bookNote?'<p class="b2b-caption">'+esc(customs.bookNote)+'</p>':'')+(customsError?'<p class="b2b-caption">Таможенные платежи не рассчитаны: '+esc(customsError)+'</p>':'')+'<p class="b2b-caption">'+(snap?.date?'Курс ЦБ РФ на '+esc(snap.date)+': '+Object.entries(snap.rates||{}).filter(([k])=>['USD','CNY','EUR'].includes(k)).map(([k,v])=>'1 '+esc(k)+' = '+num(v)+' ₽').join(' · '):'Курс ЦБ РФ недоступен. Пересчёт в рубли не выполнен.')+'</p><p class="b2b-caption">Расчёт: '+esc(new Date(r.calculatedAt||Date.now()).toLocaleString('ru-RU'))+'</p><div class="b2b-actions"><button class="b2b-secondary" type="button" id="quotePdf">Скачать КП в PDF</button><button class="b2b-secondary" type="button" id="quoteShare">Отправить в Telegram / на почту</button><button class="b2b-primary" type="button" id="quoteLead">Оформить заявку по расчёту</button></div><p class="b2b-caption" id="quoteActionStatus" role="status"></p>';
    quote.querySelectorAll('[data-quote-option]').forEach(button=>button.addEventListener('click',async()=>{
      if(busy) return; busy=true; selected=r.options[Number(button.dataset.quoteOption)]; customs=null; customsError=''; const mine=++seq;
      quote.querySelectorAll('button').forEach(b=>b.disabled=true);
      try { if(q.hs && q.goodsValue>0 && q.customsFreight!==null) await loadCustoms(mine); renderQuote(); } finally {busy=false;}
    }));
    $('#quotePdf').onclick=()=>{notice('#quoteActionStatus','В диалоге печати выберите «Сохранить как PDF».'); document.body.classList.add('b2b-quote-printing'); window.addEventListener('afterprint',()=>document.body.classList.remove('b2b-quote-printing'),{once:true}); window.print();};
    $('#quoteShare').onclick=shareQuote;
    $('#quoteLead').onclick=()=>{
      if(window.__v3open) window.__v3open('leadView'); else window.IOMA_MODAL.open('leadView');
      const lead=$('#v3leadForm');
      ['from','to','weight','volume','mode'].forEach(k=>{if(lead?.elements[k]) lead.elements[k].value=k==='mode'?o.mode:q[k];});
      if(lead){lead.elements.estimate.value=summary(); if(files.length){const dt=new DataTransfer();files.forEach(file=>dt.items.add(file)); const input=$('#v3leadFiles');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));}}
    };
  }
  function summary() { return 'iomastavka · Предварительный расчёт\n'+query.from+' → '+query.to+'\n'+num(result.weight)+' кг · '+num(result.volume)+' м³\n'+(KIND[selected.kind]||MODE[selected.mode])+': '+priced(selected.price,selected.currency||'USD')+'\n'+(selected.days||[]).join('–')+' дней (ориентир)\nТаможенные платежи, страхование и последняя миля уточняются отдельно.\n'+(result.currencySnapshot?.date?'Курсы ЦБ на '+result.currencySnapshot.date+': '+Object.entries(result.currencySnapshot.rates).filter(([k])=>['USD','CNY','EUR'].includes(k)).map(([k,v])=>k+' '+v).join('; '):'Курс ЦБ недоступен.'); }
  async function shareQuote() {
    const text=summary();
    if(navigator.share){try{await navigator.share({title:'КП iomastavka',text});return;}catch(e){if(e.name==='AbortError')return;}}
    // Explicit user choice; no message is sent automatically.
    notice('#quoteActionStatus','Выберите способ отправки:');
    const box=$('#quoteActionStatus');
    const tg=document.createElement('a');tg.textContent='Telegram';tg.href='https://t.me/share/url?url='+encodeURIComponent(location.origin)+'&text='+encodeURIComponent(text);tg.target='_blank';tg.rel='noopener';
    const mail=document.createElement('a');mail.textContent='Почта';mail.href='mailto:?subject='+encodeURIComponent('Расчёт доставки iomastavka')+'&body='+encodeURIComponent(text);
    box.append(document.createTextNode(' '),tg,document.createTextNode(' · '),mail);
  }
  function cityInput(input,list,scope) {
    let timer, controller;
    input.addEventListener('input',()=>{
      clearTimeout(timer); controller?.abort(); const value=input.value.trim(); if(value.length<2){list.replaceChildren();return;}
      timer=setTimeout(async()=>{controller=new AbortController();try{const r=await fetch('/api/geocode?q='+encodeURIComponent(value)+'&scope='+scope,{signal:controller.signal}); const d=await r.json();if(input.value.trim()!==value)return;list.replaceChildren(...(d.results||[]).slice(0,12).map(city=>{const o=document.createElement('option');o.value=city.name;return o;}));}catch{}},300);
    });
  }
  cityInput($('#mainFrom'),$('#mainFromList'),'asia');cityInput($('#mainTo'),$('#mainToList'),'russia');
  api('/api/cases').then(d=>{
    const cases=(d.items||[]).slice(0,3);
    $('#mainCases').innerHTML=cases.length?cases.map(c=>'<article class="b2b-case"><h3>'+esc(c.goods||'Перевозка')+'</h3><p>'+esc([c.from,c.to].filter(Boolean).join(' → '))+'</p><dl>'+[['Вес',c.weight?num(c.weight)+' кг':null],['Объём',c.volume?num(c.volume)+' м³':null],['Транспорт',MODE[c.transport==='road'?'auto':c.transport]],['Срок',c.transitDays?c.transitDays+' дней':null],['Ставка',c.rate?priced(c.rate,c.currency||'USD'):null],['Стоимость груза',c.value?num(c.value)+' ₽':null]].filter(row=>row[1]).map(row=>'<div><dt>'+row[0]+'</dt><dd>'+esc(row[1])+'</dd></div>').join('')+'</dl></article>').join(''):'<p class="b2b-caption">Кейсы пока не опубликованы. Обсудите похожую поставку с логистом.</p>';
  }).catch(()=>$('#mainCases').innerHTML='<p class="b2b-caption">Не удалось загрузить кейсы. Попробуйте открыть все кейсы позднее.</p>');
  api('/api/company/public').then(d => {
    if (!d.legal) return;
    const names={name:'Компания',inn:'ИНН',kpp:'КПП',ogrn:'ОГРН',address:'Адрес',bik:'БИК',bank_name:'Банк',account:'Р/с',korr_account:'К/с'};
    $('#companyRequisites').replaceChildren(...Object.entries(d.legal).map(([key,value])=>{const line=document.createElement('span');line.style.display='block';line.textContent=(names[key]||key)+': '+value;return line;}));
  }).catch(()=>{});
  // Reuse the existing language infrastructure; the homepage dictionary is
  // registered after its translator has loaded.
  const language=$('#mainLanguage');language.value=['ru','en','zh'].includes(localStorage.getItem('iomastavka_lang'))?localStorage.getItem('iomastavka_lang'):'ru';
  language.addEventListener('change',()=>{
    const button=document.querySelector('.lang[data-lang="'+language.value+'"]');
    if(button) button.click();
    window.dispatchEvent(new Event('ioma:language'));
  });
})();
