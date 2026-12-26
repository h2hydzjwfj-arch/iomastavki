/* IOMASTAVKA — роли в интерфейсе: клиенты, грузы, заявки и КП в CRM. */
(function(){
  'use strict';
  var $=function(s,r){return (r||document).querySelector(s)},$$=function(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))};
  function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  function api(url,opt){opt=opt||{};var o={method:opt.method||'GET',credentials:'same-origin',headers:{}};if(opt.body instanceof FormData)o.body=opt.body;else if(opt.body){o.headers['Content-Type']='application/json';o.body=JSON.stringify(opt.body)}
    return fetch(url,o).then(function(r){return r.json().catch(function(){return {}}).then(function(d){if(!r.ok||d.ok===false)throw new Error(d.error||'Ошибка '+r.status);return d})})}
  var ST={new:'Оформлен',pickup:'Забран у поставщика',transit:'В пути',border:'На границе',customs:'Таможня',delivery:'Доставка по РФ',done:'Доставлен'};
  var STK=Object.keys(ST);
  var MODE={auto:'Авто',rail:'ЖД',sea:'Море',air:'Авиа',multimodal:'Море + ЖД'};
  var LS={new:'Новая',work:'В работе',done:'Закрыта',spam:'Спам'};
  function fmt(n){return n==null||n===''?'—':Number(n).toLocaleString('ru-RU',{maximumFractionDigits:2})}
  function date(d){if(!d)return '—';var x=new Date(d);return isNaN(x)?esc(d):x.toLocaleDateString('ru-RU')}
  function dtime(d){var x=new Date(d);return isNaN(x)?'':x.toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}
  function steps(s){var i=STK.indexOf(s);if(s==='done')i=STK.length;return '<ol class="v3p-steps">'+STK.map(function(k,j){return '<li class="'+(j<i?'done':j===i?'cur':'')+'"><i></i><span>'+ST[k]+'</span></li>'}).join('')+'</ol>'}
  function kop(n){return Number(n).toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2})}
  function costs(list){if(!list||!list.length)return '<p class="v3p-muted">Расходы появятся после расчёта</p>';
    var R=CBR.rates||{},rate=function(k){return k==='RUB'?1:(R[k]||null)};
    var tot={},rub=0,all=true;list.forEach(function(c){tot[c.currency]=(tot[c.currency]||0)+Number(c.amount||0);var r=rate(c.currency);if(r)rub+=Math.round(Number(c.amount||0)*r*100)/100;else all=false});
    var fx=Object.keys(tot).some(function(k){return k!=='RUB'});
    return '<table class="v3p-est"><thead><tr><th>Статья</th><th>Сумма</th>'+(fx?'<th>В рублях</th>':'')+'</tr></thead><tbody>'+list.map(function(c){var r=rate(c.currency);return '<tr><td>'+esc(c.label)+'</td><td>'+kop(c.amount)+' '+esc(c.currency)+'</td>'+(fx?'<td>'+(r?kop(Math.round(Number(c.amount||0)*r*100)/100)+' ₽':'—')+'</td>':'')+'</tr>'}).join('')+'</tbody><tfoot><tr><td>Итого</td><td>'+Object.keys(tot).map(function(k){return kop(tot[k])+' '+esc(k)}).join('<br>')+'</td>'+(fx?'<td>'+(all?kop(Math.round(rub*100)/100)+' ₽':'—')+'</td>':'')+'</tr></tfoot></table>'
      +(fx&&all?'<p class="ops-rub"><small>Курс ЦБ РФ'+(CBR.date?' на '+esc(CBR.date):'')+': '+Object.keys(tot).filter(function(k){return k!=='RUB'&&R[k]}).map(function(k){return '1 '+esc(k)+' = '+String(R[k]).replace('.',',')+' ₽'}).join(', ')+'. К оплате — по курсу ЦБ на день оплаты.</small></p>':'')}
  var CBR={};
  function dm(v){return v?new Date(v+'T12:00:00Z').toLocaleDateString('ru-RU',{day:'numeric',month:'long',timeZone:'Europe/Moscow'}):''}
  function opsBlock(s){var h=[],st=s.storage;
    if(s.kmLeft!=null&&!s.arrivedAt){var r=s.etaFrom?(s.etaFrom===s.etaTo?dm(s.etaFrom):s.etaFrom.slice(0,7)===s.etaTo.slice(0,7)?(+s.etaFrom.slice(8))+'–'+dm(s.etaTo):dm(s.etaFrom)+' – '+dm(s.etaTo)):'';h.push('<div class="ops-i"><span>До станции назначения</span><b>~'+fmt(s.kmLeft)+' км</b>'+(r?'<small>прибытие ориентировочно '+esc(r)+'</small>':'')+(s.dislocStation||s.dislocAt?'<small>'+(s.dislocStation?'ст. '+esc(s.dislocStation)+' · ':'')+'данные на '+esc(dm(s.dislocAt))+'</small>':'')+'</div>')}
    if(st){if(st.picked)h.push('<div class="ops-i"><span>Хранение на станции</span><b>Вывезен '+esc(dm(s.pickedAt))+'</b>'+(st.overdue?'<small>простой '+st.overdue+' сут.'+(st.cost?' · '+fmt(st.cost)+' ₽':'')+'</small>':'')+'</div>');
      else if(st.freeUntil==null)h.push('<div class="ops-i"><span>На станции с '+esc(dm(st.arrivedAt))+'</span><b>'+st.days+' '+(st.days===1?'день':'дн.')+'</b></div>');
      else if(st.overdue)h.push('<div class="ops-i bad"><span>Простой на станции</span><b>'+st.overdue+' сут.'+(st.cost?' · ~'+fmt(st.cost)+' ₽':'')+'</b><small>бесплатное хранение закончилось '+esc(dm(st.freeUntil))+'</small></div>');
      else h.push('<div class="ops-i'+(st.left<=1?' warn':'')+'"><span>Бесплатное хранение</span><b>по '+esc(dm(st.freeUntil))+'</b><small>'+(st.left===0?'сегодня последний день':'осталось '+st.left+' '+(st.left===1?'день':st.left<5?'дня':'дней'))+(st.rate?' · дальше '+fmt(st.rate)+' ₽/сутки':'')+'</small></div>')}
    return h.length?'<div class="ops-strip">'+h.join('')+'</div>':''}
  function docs(s,admin){if(!s.docs||!s.docs.length)return '<p class="v3p-muted">Документов пока нет</p>';
    return (s.docs.length>1?'<a class="cx-btn v3p-zip" href="/api/shipments/'+encodeURIComponent(s.id)+'/docs.zip" download>Скачать все, ZIP</a>':'')+'<ul class="v3p-docs">'+s.docs.map(function(d){return '<li><a href="/api/shipments/'+encodeURIComponent(s.id)+'/docs/'+encodeURIComponent(d.id)+'" download>'+esc(d.name)+'</a><small>'+date(d.uploadedAt)+' · v'+(d.version||1)+(d.archived?' · Архив':' · Актуальный')+'</small>'+(admin&&d.owner!=='client'&&!d.archived&&!(d.version>1)?'<button type="button" class="v3p-x" data-deldoc="'+esc(d.id)+'" data-ship="'+esc(s.id)+'" aria-label="Удалить документ">×</button>':'')+'</li>'}).join('')+'</ul>'}
  function cargo(s){return '<ul class="v3p-rows">'+[['Груз',esc(s.cargo||'—')],['Вес',s.weight!=null?fmt(s.weight)+' кг':'—'],['Объём',s.volume!=null?fmt(s.volume)+' м³':'—'],['Мест',s.places!=null?fmt(s.places):'—'],['Габариты',esc(s.dims||'—')]].map(function(r){return '<li><span>'+r[0]+'</span><b>'+r[1]+'</b></li>'}).join('')+'</ul>'}
  var TR=function(){return window.IOMA_TRACK};
  function trackForm(s){var T=TR(),l=T?T.list(s):[],cur=s.stage||'';
    var f=function(k,label,ph,type){return '<label class="v3p-f"><span>'+label+'</span><input data-f="'+k+'"'+(type?' type="'+type+'"':'')+' value="'+esc(type==='date'?(/^\d{4}-\d\d-\d\d$/.test(s[k]||'')?s[k]:''):(s[k]||''))+'" placeholder="'+esc(ph||'')+'" maxlength="300"></label>'};
    return '<div class="v3p-admin trk-form" data-ship="'+esc(s.id)+'"><b class="v3p-h">Где груз сейчас — видит клиент</b>'
      +'<div class="trk-fgrid"><label class="v3p-f"><span>Этап</span><select data-f="stage"><option value="">Оформлен, ещё не забран</option>'+l.map(function(k){return '<option value="'+k+'"'+(k===cur?' selected':'')+'>'+esc(T.TITLE[k]+(s.customsAt==='border'&&/^(border|port_ru|airport_ru)$/.test(k)?' и таможня':''))+'</option>'}).join('')+'<option value="done"'+(cur==='done'?' selected':'')+'>Доставлен</option></select></label>'
      +'<label class="v3p-f"><span>Транспорт</span><select data-f="mode">'+[['','—'],['auto','Авто'],['rail','ЖД'],['sea','Море'],['multimodal','Море + ЖД'],['air','Авиа']].map(function(m){return '<option value="'+m[0]+'"'+(m[0]===(s.mode||'')?' selected':'')+'>'+m[1]+'</option>'}).join('')+'</select></label>'
      +'<label class="v3p-f"><span>Таможня</span><select data-f="customsAt"><option value="inland"'+(s.customsAt!=='border'?' selected':'')+'>в России, отдельным этапом</option><option value="border"'+(s.customsAt==='border'?' selected':'')+'>на границе / в порту прибытия</option></select></label>'
      +f('whCity','Склад в Китае (город)','Иу')+f('crossing','Граница / порт прибытия','Забайкальск')+f('nowCity','Где сейчас (город в России)','Новосибирск')
      +f('customsPlace','Где таможня','Москва, Бутовский т/п')+f('address','Адрес доставки клиенту','Москва, ул. Складская, 3')+f('eta','Прибытие (ETA)','','date')+f('trackNo','Контейнер или рейс для отслеживания','MSCU1234567 · SU204')+f('arrivedAt','Прибыл на станцию','','date')+f('freeDays','Бесплатных дней хранения','3')+f('storageRate','Простой, ₽ в сутки','2500')+f('pickedAt','Вывезен со станции','','date')+'</div>'
      +'<label class="v3p-f"><span>Комментарий к обновлению (видит клиент)</span><input data-f="eventNote" maxlength="300" placeholder="Например: прошли досмотр, выезд завтра"></label>'
      +'<div class="trk-fbtns"><button type="button" class="calculate" data-trksave="'+esc(s.id)+'">Сохранить и уведомить клиента</button><button type="button" class="v3p-del" data-delship="'+esc(s.id)+'">Удалить груз</button></div></div>'}
  // отслеживание: море — tracecontainer.com, ЖД — ТрансКонтейнер, авиа — Flightradar24 (у первых двух номер подставляется из буфера)
  var TRK_SVC={sea:['Море','https://www.tracecontainer.com/',1],multimodal:['Море','https://www.tracecontainer.com/',1],rail:['ЖД','https://isales.trcont.ru/tracking?lang=ru',1],air:['Авиа','https://www.flightradar24.com/',0]};
  function trackLink(s){var no=String(s.trackNo||'').trim();if(!no)return '';var m=TRK_SVC[s.mode]||(/^[A-Z]{4}\d{7}$/i.test(no.replace(/\s/g,''))?TRK_SVC.sea:null);if(!m)return '<p class="trk-no">Номер для отслеживания: <b>'+esc(no)+'</b></p>';return '<p class="trk-no">'+(s.mode==='air'?'Рейс':'Контейнер')+': <b>'+esc(no)+'</b> <button type="button" class="v3c-link" data-trkgo="'+esc(s.id)+'">Отследить ↗</button></p>'}
  function trackGo(s){var no=String(s.trackNo||'').trim().replace(/\s+/g,''),m=TRK_SVC[s.mode]||TRK_SVC.sea,url=m[1];if(s.mode==='air'){var code=no.replace(/[^A-Za-z0-9]/g,'').toLowerCase();url=code?'https://www.flightradar24.com/data/flights/'+encodeURIComponent(code):url}
    window.open(url,'_blank','noopener');if(m[2]&&navigator.clipboard){navigator.clipboard.writeText(no).then(function(){if(window.CX)window.CX.toast('Номер '+no+' скопирован — вставьте его в поле поиска на открывшемся сайте')}).catch(function(){})}}
  var SHIP_BY_ID={};document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('[data-trkgo]');if(!b)return;var sh=SHIP_BY_ID[b.dataset.trkgo];if(sh)trackGo(sh)});
  function shipCard(s,admin,clientName){
    SHIP_BY_ID[s.id]=s;var ev=(s.events||[]).slice().reverse(),T=TR();
    var now=T?T.nowText(s):(ST[s.status]||s.status);
    return '<article class="k v3p-ship" data-id="'+esc(s.id)+'"><header><div><span class="tag">№ '+esc(s.number)+'</span><h3>'+esc(s.from||'—')+' → '+esc(s.to||'—')+'</h3><small>'+(MODE[s.mode]||'Транспорт уточняется')+' · прибытие: '+(s.eta?date(s.eta):'уточняется')+(clientName?' · '+esc(clientName):'')+'</small></div><span class="v3p-status s-'+esc(s.status)+'">'+esc(now)+'</span></header>'+trackLink(s)+opsBlock(s)
      +(T?'<div class="trk-wrap"><div class="trk-main">'+T.rail(s):steps(s.status))
      +'<div class="v3p-cols"><section><b class="v3p-h">Груз</b>'+cargo(s)+'</section><section><b class="v3p-h">Сколько и за что</b>'+costs(s.costs)+'</section><section><b class="v3p-h">Документы</b>'+docs(s,admin)+(admin?'<a class="cx-btn" href="/admin#shipment='+encodeURIComponent(s.id)+'">Финансы и документы →</a><label class="v3p-upl">＋ Загрузить документ<input type="file" data-upl="'+esc(s.id)+'" hidden></label>':'')+'</section></div>'
      +(T?'</div><aside class="trk-bot"><div class="trk-bh"><i></i><b>Сообщения по грузу</b></div>'+T.history(s,4)+'</aside></div>':'')
      +(ev.length>4?'<details class="v3p-hist"><summary>История ('+ev.length+')</summary><ul>'+ev.map(function(x){return '<li><time>'+dtime(x.date)+'</time><b>'+esc(x.stage&&T?T.TITLE[x.stage]:(ST[x.status]||x.status))+'</b>'+(x.note?' — '+esc(x.note):'')+'</li>'}).join('')+'</ul></details>':'')
      +(admin?trackForm(s):'')
      +'</article>'}
  var clients=[];
  function loadLeadCount(){api('/api/leads').then(function(d){var n=d.items.filter(function(l){return l.status==='new'}).length;var c=$('#v3leadCount');if(c)c.textContent=n?'· новых: '+n:''}).catch(function(){})}
  function loadWork(){loadLeads();loadClients().then(loadShips);loadAllQuotes();if(window.CX){window.CX.show(activeTab() || window.CX.lastTab()||'inbox');window.CX.badges()}}
  function loadLeads(){var box=$('#v3leadsList');if(!box)return loadLeadCount();box.innerHTML='<p class="cx-load">Загрузка заявок…</p>';api('/api/leads').then(function(d){
    box.innerHTML=d.items.length?d.items.map(function(l){var c=String(l.contact||''),href=/^@/.test(c)?'https://t.me/'+encodeURIComponent(c.slice(1)):/^[+\d][\d\s()-]{6,}$/.test(c)?'tel:'+c.replace(/[^\d+]/g,''):'';
      return '<article class="k v3p-lead s-'+esc(l.status)+'"><header><div><b>'+esc(l.name)+'</b> · '+(href?'<a href="'+esc(href)+'" target="_blank" rel="noopener">'+esc(c)+'</a>':esc(c))+'<small>'+dtime(l.createdAt)+'</small></div><select data-lead="'+esc(l.id)+'">'+Object.keys(LS).map(function(k){return '<option value="'+k+'"'+(k===l.status?' selected':'')+'>'+LS[k]+'</option>'}).join('')+'</select></header>'
        +'<p><b>'+esc(l.from||'—')+' → '+esc(l.to||'—')+'</b>'+(l.mode?' · '+(MODE[l.mode]||''):'')+'</p><p>'+esc(l.cargo||'')+(l.weight!=null?' · '+fmt(l.weight)+' кг':'')+(l.volume!=null?' · '+fmt(l.volume)+' м³':'')+(l.estimate?' · оценка: '+esc(l.estimate):'')+'</p>'+(l.comment?'<p class="v3p-muted">'+esc(l.comment)+'</p>':'')
        +'<button type="button" class="v3c-link" data-mkclient="'+esc(l.id)+'">Сделать клиентом →</button></article>'}).join(''):'<div class="k v3p-empty"><b>Заявок пока нет</b><small>Заявки с сайта появятся здесь и придут вам в Telegram, если он подключён.</small></div>';
    box._items=d.items;loadLeadCount()}).catch(function(x){box.innerHTML='<p class="v3p-err">'+esc(x.message)+'</p>'})}
  function loadClients(){var box=$('#v3clientsList');if(box)box.innerHTML='<p class="cx-load">Загрузка клиентов…</p>';return api('/api/clients').then(function(d){clients=d.items;
    $('#v3shipClient').innerHTML='<option value="">— выберите —</option>'+clients.filter(function(c){return c.active}).map(function(c){return '<option value="'+esc(c.id)+'">'+esc(c.name)+(c.company?' · '+esc(c.company):'')+'</option>'}).join('');
    box.innerHTML=clients.length?clients.map(function(c){return '<article class="k v3p-client'+(c.active?'':' off')+'"><div><b>'+esc(c.name)+'</b>'+(c.company?' · '+esc(c.company):'')+'<small>'+esc(c.email)+(c.phone?' · '+esc(c.phone):'')+'</small></div><div class="v3p-actions"><button type="button" class="v3c-link" data-reset="'+esc(c.id)+'">Новый пароль</button><button type="button" class="v3c-link" data-active="'+esc(c.id)+'" data-val="'+(c.active?'0':'1')+'">'+(c.active?'Отключить доступ':'Включить доступ')+'</button></div></article>'}).join(''):'<div class="k v3p-empty"><b>Клиентов пока нет</b><small>Создайте доступ — клиент войдёт по почте и паролю и увидит свои грузы.</small></div>'}).catch(function(x){box.innerHTML='<p class="v3p-err">'+esc(x.message)+'</p>'})}
  function loadShips(){var box=$('#v3shipsList');if(box)box.innerHTML='<p class="cx-load">Загрузка грузов…</p>';api('/api/shipments').then(function(d){CBR=d.cbr||CBR;var by={};clients.forEach(function(c){by[c.id]=c.name});
    box.innerHTML=d.items.length?d.items.map(function(s){return shipCard(s,true,by[s.clientId]||'клиент удалён')}).join(''):'<div class="k v3p-empty"><b>Грузов пока нет</b><small>Нажмите «+ Новый груз» — клиент сразу увидит его в своём кабинете.</small></div>';if(window.IOMA_OPS)window.IOMA_OPS.ships()}).catch(function(x){box.innerHTML='<p class="v3p-err">'+esc(x.message)+'</p>'})}
  window.IOMA_PORTAL={loadShips:function(){loadShips()}};
  function showPw(email,pw){var ok=$('#v3clientOk');ok.innerHTML='Доступ для <b>'+esc(email)+'</b>: пароль <code>'+esc(pw)+'</code> — передайте клиенту. Пароль показан один раз. Вход: '+esc(location.origin);}
  var cf=$('#v3clientForm');
  cf&&cf.addEventListener('submit',function(e){e.preventDefault();var err=$('#v3clientErr');err.textContent='';$('#v3clientOk').textContent='';
    api('/api/clients',{method:'POST',body:{email:cf.email.value,name:cf.name.value,company:cf.company.value,phone:cf.phone.value}}).then(function(d){showPw(d.item.email,d.password);cf.reset();loadClients()}).catch(function(x){err.textContent=x.message})});
  var sf=$('#v3shipForm');
  sf&&sf.addEventListener('submit',function(e){e.preventDefault();var err=$('#v3shipErr');err.textContent='';var body={};
    ['clientId','number','from','to','mode','cargo','weight','volume','places','dims','eta','address'].forEach(function(k){if(sf[k]&&sf[k].value!=='')body[k]=sf[k].value});
    body.costs=sf.costs.value.split('\n').map(function(l){var p=l.split(';');return {label:(p[0]||'').trim(),amount:(p[1]||'').trim().replace(/\s/g,''),currency:(p[2]||'USD').trim()}}).filter(function(c){return c.label&&c.amount});
    api('/api/shipments',{method:'POST',body:body}).then(function(){sf.reset();var nb=$('#v3shipNew');if(nb)nb.open=false;loadShips()}).catch(function(x){err.textContent=x.message})});
  document.addEventListener('change',function(e){var t=e.target;
    if((t.dataset.f==='mode'||t.dataset.f==='customsAt')&&t.closest('.trk-form')&&window.IOMA_TRACK){var fm=t.closest('.trk-form'),sl=$('[data-f=stage]',fm),cur=sl.value,T=window.IOMA_TRACK,l=T.list({mode:$('[data-f=mode]',fm).value,customsAt:$('[data-f=customsAt]',fm).value}),ca=$('[data-f=customsAt]',fm).value;
      sl.innerHTML='<option value="">Оформлен, ещё не забран</option>'+l.map(function(k){return '<option value="'+k+'">'+esc(T.TITLE[k]+(ca==='border'&&/^(border|port_ru|airport_ru)$/.test(k)?' и таможня':''))+'</option>'}).join('')+'<option value="done">Доставлен</option>';sl.value=l.indexOf(cur)>=0||cur==='done'?cur:''}
    if(t.dataset.lead)api('/api/leads/'+encodeURIComponent(t.dataset.lead),{method:'PATCH',body:{status:t.value}}).then(loadLeads).catch(function(x){toast(x.message)});
    if(t.dataset.upl&&t.files&&t.files[0]){var fd=new FormData();fd.append('file',t.files[0]);api('/api/shipments/'+encodeURIComponent(t.dataset.upl)+'/docs',{method:'POST',body:fd}).then(loadShips).catch(function(x){toast(x.message)})}
  });
  document.addEventListener('click',async function(e){var t=e.target.closest&&e.target.closest('button');if(!t||!t.closest('#workView'))return;
    if(t.dataset.setstage){var fm=$('.trk-form[data-ship="'+t.dataset.ship+'"]');if(fm){var sl=$('[data-f=stage]',fm);sl.value=t.dataset.setstage;var art=t.closest('.v3p-ship');$$('.trk-stops li',art).forEach(function(li){li.classList.toggle('pick',li.contains(t))});sl.classList.add('flash');setTimeout(function(){sl.classList.remove('flash')},900);var nc=$('[data-f=nowCity]',fm);if(t.dataset.setstage==='ru'&&nc)nc.focus()}}
    if(t.dataset.trksave){var id=t.dataset.trksave,fm2=$('.trk-form[data-ship="'+id+'"]'),body={};$$('[data-f]',fm2).forEach(function(i){body[i.dataset.f]=i.value});if(!body.stage)delete body.stage;if(!body.eventNote)delete body.eventNote;if(!body.eta)delete body.eta;t.disabled=true;
      api('/api/shipments/'+encodeURIComponent(id),{method:'PATCH',body:body}).then(function(){toast('Сохранено — клиент получит уведомление, если оно подключено');loadShips()}).catch(function(x){toast(x.message);t.disabled=false})}
    if(t.dataset.delship&&await window.IOMA_CONFIRM('Удалить груз? Клиент перестанет его видеть.'))api('/api/shipments/'+encodeURIComponent(t.dataset.delship),{method:'DELETE'}).then(loadShips).catch(function(x){toast(x.message)});
    if(t.dataset.deldoc&&await window.IOMA_CONFIRM('Удалить документ?'))api('/api/shipments/'+encodeURIComponent(t.dataset.ship)+'/docs/'+encodeURIComponent(t.dataset.deldoc),{method:'DELETE'}).then(loadShips).catch(function(x){toast(x.message)});
    if(t.dataset.reset)api('/api/clients/'+encodeURIComponent(t.dataset.reset)+'/reset',{method:'POST'}).then(function(d){var c=clients.find(function(x){return x.id===t.dataset.reset});$('#workView [data-tab=clients]').click();var dd=$('.crm-access');if(dd)dd.open=true;showPw(c?c.email:'',d.password)}).catch(function(x){toast(x.message)});
    if(t.dataset.active)api('/api/clients/'+encodeURIComponent(t.dataset.active),{method:'PATCH',body:{active:t.dataset.val==='1'}}).then(loadClients).catch(function(x){toast(x.message)});
    if(t.dataset.mkclient){var l=($('#v3leadsList')._items||[]).find(function(x){return x.id===t.dataset.mkclient});$('#workView [data-tab=clients]').click();var dd=$('.crm-access');if(dd)dd.open=true;if(l){cf.name.value=l.name||'';cf.phone.value=/^[+\d]/.test(l.contact)?l.contact:'';if(/@.+\./.test(l.contact))cf.email.value=l.contact;cf.email.focus()}}
  });

  /* =================== toast =================== */
  function toast(msg,ms){var t=$('#v3toast');if(!t){t=document.createElement('div');t.id='v3toast';t.setAttribute('role','status');t.setAttribute('aria-live','polite');document.body.appendChild(t)}t.textContent=msg;t.classList.add('on');clearTimeout(t._h);t._h=setTimeout(function(){t.classList.remove('on')},ms||4200)}
  window.__v3toast=toast;
  function copy(text){(navigator.clipboard&&navigator.clipboard.writeText?navigator.clipboard.writeText(text):Promise.reject()).then(function(){toast('Ссылка скопирована')}).catch(function(){window.prompt('Скопируйте ссылку:',text)})}
  document.addEventListener('click',function(e){var t=e.target.closest&&e.target.closest('[data-kpprint],[data-kpcopy],[data-kpopen]');if(!t)return;
    if(t.hasAttribute('data-kpprint'))window.print();if(t.dataset.kpcopy)copy(t.dataset.kpcopy);if(t.dataset.kpopen)openQuote(t.dataset.kpopen)});
  function quoteRow(q,owner){return '<article class="k v3p-qrow"><div><b>'+esc(q.number)+'</b> · '+esc(q.from)+' → '+esc(q.to)+'<small>'+date(q.createdAt)+(owner?' · '+esc(owner):'')+(q.company?' · '+esc(q.company):'')+' · до '+date(q.validUntil)+'</small></div><b class="v3p-qp">'+fmt(q.price)+' '+esc(q.currency)+'</b><button type="button" class="v3c-link" data-kpopen="'+esc(q.id)+'">Открыть</button></article>'}
  function loadAllQuotes(){var box=$('#v3quotesList');if(!box)return;box.innerHTML='<p class="cx-load">Загрузка КП…</p>';api('/api/quotes').then(function(d){box.innerHTML=d.items.length?d.items.map(function(q){return quoteRow(q,q.ownerName)}).join(''):'<div class="k v3p-empty"><b>КП пока нет</b><small>Здесь будут все расчёты клиентов и гостей, которые сохранили КП.</small></div>'}).catch(function(){})}

  function activeTab(){
    const tab=location.hash.slice(1);
    return Array.from(document.querySelectorAll('#workView [data-pane]')).some(x=>x.dataset.pane===tab) ? tab : null;
  }
  function openQuote(id){location.assign('/lk#kp='+encodeURIComponent(id))}
  window.__v3openQuote=openQuote;
  window.addEventListener('hashchange',()=>{const tab=activeTab();if(tab)window.CX.show(tab)});
  loadWork();
})();
