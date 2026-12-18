/* Only direct text from the composer can dispatch a command. No model output,
   attachment, URL or untrusted selector is executed. Business writes stay in robot.js. */
(() => {
  'use strict';
  const byId=id=>document.getElementById(id);
  const admin=()=>document.body.classList.contains('role-admin');
  const guest=()=>!admin()&&!document.body.classList.contains('role-client');
  const norm=s=>s.toLowerCase().replace(/ё/g,'е').replace(/\s+/g,' ').trim();
  const wavesKey='iomaWaves';
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const waves=window.IOMA_WAVES={
    enabled:()=>document.documentElement.dataset.waves==='on',
    set(value,store=true){
      document.documentElement.dataset.waves=value?'on':'off';
      if(store)window.safeSetStorage?.(wavesKey,value?'on':'off');
    }
  };
  waves.set(window.safeGetStorage?.(wavesKey,'on')!=='off',false);
  // A finite map, shared with the existing site router. CRM is never exposed to guests.
  const routes=[
    [/тн\s*вэд|код(?:а|ы)?(?: товара)?|таможенн|пошлин|hs\s*code/,'/tnved','проверку кода ТН ВЭД'],
    [/объем[а]? (груза|короб)|объемн[ыо]|кубатур|плотност/,'/obem','расчёт объёма'],
    [/влезет|вместимост|загрузк[ауи] контейнер/,'/vlezet','проверку вместимости'],
    [/расширенн|полный расчет|калькулятор/,'/raschet','калькулятор ставок'],
    [/отслед|отслеж|трек/,'/otsledit','отслеживание груза'],
    [/инвойс|упаковочн/,'/','расчёт по инвойсу','invoiceTab'],
    [/услуг/,'/uslugi','услуги'],[/кейсы|кейс[аы]? |пример[ы]?[а ]*перевоз/,'/kejsy','кейсы'],
    [/справк|гид|руководств/,'/gid','гид по доставке'],
    [/заявк/,'/zayavka','форму заявки'],
    [/войти|логин|вход|авторизац/,'/vhod','вход'],
    [/мои грузы|моих груз|мои кп|кабинет/,'/kabinet','личный кабинет'],
    [/контакт|логист[ау]?$/,'/','контакты','rtContact'],
    [/главн|домой|быстрый расчет|расчет доставки|маршрут|^расчет$/,'/','главную страницу','shippingTab']
  ];
  const privateRoutes=[
    [/этрн|э\s*трн|электронн.*накладн/,'/etrn','ЭТрН'],
    [/экспедитор|список агентов/,'/ekspeditory','экспедиторов'],
    [/терминал/,'/terminal','терминальные расходы'],
    [/по россии/,'/po-rossii','доставку по России'],
    [/телефон|часовой пояс/,'/telefon','поиск по номеру'],
    [/пропись/,'/propis','сумму прописью'],[/новост/,'/novosti','новости'],
    [/сделк/,'/rabota','сделки','deals'],[/клиент/,'/rabota','клиентов','clients'],
    [/задач/,'/rabota','задачи','tasks'],[/средства|кошелек/,'/rabota','мои средства','wallet'],
    [/компани/,'/rabota','реквизиты','company'],[/аналитик/,'/rabota','аналитику','analytics'],
    [/заявк|входящ/,'/rabota','входящие','inbox'],[/^(?:покажи|открой) (?:мне )?(?:мои )?грузы$/,'/rabota','грузы','ships'],
    [/работ[ауые]|crm|црм|срм/,'/rabota','рабочий раздел']
  ];
  const modes={sea:/(?:море|морем|морск|корабл|судно)/,air:/авиа|самолет|воздух/,auto:/авто|фур[ауеой]|машин/,rail:/ж[ .\/-]*д|железн|поезд/};
  const label={air:'авиа',sea:'море',rail:'ЖД',auto:'авто',all:'все виды транспорта'};
  const number=/(?:^|\s|,)([-+]?\d+(?:[.,]\d+)?)/;
  const dictionaries=new Map();
  window.addEventListener('places-changed',()=>dictionaries.clear());
  let preview;
  async function changeBook(input,reply){
    try{
      const api=window.IOMA_HUB.request;
      if(/^отмена изменения$/i.test(input)){preview=null;reply('Изменение отменено.');return}
      if(/^подтвердить изменение$/i.test(input)){
        if(!preview)return reply('Сначала запросите предпросмотр.');
        const token=preview.token;preview=null;
        const done=await api('/api/knowledge/commit','POST',{token});
        reply('Сохранено в справочнике. Версия '+done.revision+'. '+done.warning);
        const d=await api('/api/knowledge');window.IOMA_CATALOG.sync(d.catalog||d.places,!!d.catalog);
        return;
      }
      preview=null;
      const p=await api('/api/knowledge/preview','POST',{command:input});
      preview=p;
      reply(p.action+' · '+p.id+'\nБыло — '+p.before+'\nСтанет — '+p.after,['Подтвердить изменение','Отмена изменения']);
    }catch(e){reply(e.message)}
  }
  function cityNames(key){
    if(dictionaries.has(key))return dictionaries.get(key);
    const cc=key==='from'?'cn':'ru';
    const names=new Map(window.IOMA_PLANNER.popular[key].map(x=>[norm(x),x]));
    for(const [name,en,,,,country] of window.IOMA_CITIES||[])if(country===cc){
      names.set(norm(name),name);
      if(en)names.set(norm(en),name);
    }
    for(const [n,val] of [...names]){
      if(n.endsWith('й'))names.set(n.slice(0,-1)+'я',val);
      if(n.endsWith('а'))names.set(n.slice(0,-1)+'у',val);
      if(key==='from'&&/[бвгджзклмнпрстфхцчшщ]$/.test(n))names.set(n+'а',val);
      if(key==='from'&&n.endsWith('ь'))names.set(n.slice(0,-1)+'я',val);
    }
    if(window.IOMA_CITIES?.length)dictionaries.set(key,names);
    return names;
  }
  function parseRoute(text){
    const q={};
    // When the user says “change X to Y”, match the replacement, not both choices.
    const replacement=text.match(/^(?:поменяй|смени|замени|измени|переключи) (.+?) на (.+)$/);
    if(replacement && !/вес|объем|кг|тонн/.test(replacement[1])){
      const [,before,after]=replacement;
      const hasMode=s=>Object.values(modes).some(re=>re.test(s));
      if(hasMode(before)&&hasMode(after))text=after;
      else for(const key of ['from','to']){
        const dict=cityNames(key);
        if(dict.has(before)&&dict.has(after))text=after;
      }
    }
    const words=text.replace(/[!?.,:;→–—]/g,' ').replace(/\s+/g,' ').trim();
    const parts=words.split(' ');
    const bad='Уточните маршрут, пожалуйста. Например, «Из Гуанчжоу в Москву». На главной можно выбрать город через поиск.';
    for(const key of ['from','to']){
      const dict=cityNames(key),found=new Set();
      for(let i=0;i<parts.length;i++){
        const match=[3,2,1].find(n=>i+n<=parts.length&&dict.has(parts.slice(i,i+n).join(' ')));
        if(match){found.add(dict.get(parts.slice(i,i+match).join(' ')));i+=match-1}
      }
      if(found.size>1)return {error:bad};
      if(found.size){
        const name=[...found][0], choices=IOMA_CATALOG.search(name,key,30,true).filter(p=>p.name===name);
        if(choices.length>1)return {error:'Есть несколько пунктов «'+name+'». Выберите регион на главной: '+choices.map(p=>p.region).join(', ')};
        q[key]=name;Object.assign(q,IOMA_CATALOG.fields(key,choices[0]));
      }
    }
    if((/(?:^| )(?:из|отправление|откуда|город отправления) /.test(words)&&!q.from)||
       (/(?:^| )(?:в|до|назначение|куда|город назначения) (?!\d|кг|тонн|калькулятор|поле|расчет|м3|м³|форм)/.test(words)&&!q.to)||
       (/→| — | - /.test(text)&&(!q.from||!q.to)))return {error:bad};
    const all=/сравни|все (?:виды|варианты|ставки|способы)/.test(text);
    const choices=Object.keys(modes).filter(m=>modes[m].test(text));
    if(choices.length>1&&!all)return {error:'Выберите один вид транспорта или напишите «Сравни все ставки».'};
    if(all)q.mode='all';else if(choices.length)q.mode=choices[0];
    for(const [field,title,unit] of [['weight','вес','кг|kg|килограмм[аов]*|т|тонн[аыу]?'],['volume','объем','м[³3]|куб[аов]*|cbm|кубометр[аов]*']]){
      const matches=[...text.matchAll(new RegExp(number.source+'\\s*('+unit+')(?=$|[ .,!?;])','gu'))];
      const byName=text.match(new RegExp('(?:^| )'+title+'(?: груза)?(?: на| до)?[ :=]*([-+]?\\d+(?:[.,]\\d+)?)'));
      const m=matches[0]||byName;
      if(matches.length>1||/\d\s+\d{3}(?=\s*(?:кг|kg|т|м³|м3))/.test(text))return {error:'Напишите каждое значение одним числом без пробелов. Например, «1500 кг, 2,5 м³».'};
      if(!m){
        if(new RegExp('(?:^| )'+title+'(?: |$)').test(text))return {error:'Укажите значение. Например, «Измени вес на 800 кг» или «Объём 3,5 м³».'};
        continue;
      }
      const n=Number(m[1].replace(',','.'))*(m[2]?.startsWith('т')?1000:1);
      if(!Number.isFinite(n)||n<=0||String(n).length>12)return {error:'Укажите положительный вес в кг и объём в м³. Например, «800 кг, 3 м³».'};
      q[field]=String(n);
    }
    return {patch:q};
  }
  function describe(state){
    return state.from+' → '+state.to+' · '+label[state.mode]+(state.weight?' · '+state.weight+' кг':'')+(state.volume?' · '+state.volume+' м³':'');
  }
  // Only reversible, local changes. Never store chat, credentials or CRM records here.
  const history=[];
  let sessionRole;
  function remember(kind,oldValue,newValue){
    if(JSON.stringify(oldValue)===JSON.stringify(newValue))return;
    history.push({kind,oldValue,newValue});
    if(history.length>12)history.shift();
  }
  function currentPage(){
    const id=document.querySelector('.view-layer.open')?.id;
    if(!id)return byId('invoiceTab').ariaSelected==='true'?'Расчёт по инвойсу':
      byId('trackingTab').ariaSelected==='true'?'Отслеживание груза':'Расчёт доставки';
    return window.IOMA_PAGES?.list.find(row=>row[1]===id)?.[2]||'Текущий раздел';
  }
  function command(input,chat,ongoing){
    const cmd=input.trim().replace(/^роман[, ]+/i,'');
    if(/^(открой|покажи) (мне )?справочник$/i.test(cmd)){
      if(admin()){chat.close();window.IOMA_ACC.open('book')}
      else chat.reply('Справочник доступен только администратору.');
      return true;
    }
    if(/^(?:(?:измени|обнови|удали|архивируй) (?:устаревшую )?ставку |добавь (город|порт|район) |дополни главу |подтвердить изменение$|отмена изменения$)/i.test(cmd)){
      if(!admin())chat.reply('Только администратор может менять справочник.');
      else changeBook(cmd,chat.reply);
      return true;
    }
    let text=norm(input).replace(/^(?:(?:роман|привет|здравствуй(?:те)?|пожалуйста|можешь)[\s,!?.]+)+/,'').replace(/[.!?]+$/,'');
    if(/^(?:открой|откройте|покажи|перейди) /.test(text))text=text.replace(/[«»„“”"]/g,'');
    if(!text||text.length>360||/[«„“”"]/u.test(text))return false;
    const role=admin()?'admin':guest()?'guest':'client';
    if(role!==sessionRole){history.length=0;sessionRole=role}
    const {reply,close}=chat;
    const tell=(s,options)=>{reply(s,options);return true};
    const planner=window.IOMA_PLANNER;
    const show=(path,after)=>{close();window.IOMA_GO(path,after);return true};
    if(/^(роман|привет|здравствуй(те)?|добрый (вечер|день)|доброе утро|кто ты|как тебя зовут|ты кто|ты здесь|ты тут|как дела)$/.test(text))
      return tell('Здравствуйте! Я Роман, виртуальный помощник iomastavka. Могу открыть раздел, настроить маршрут или подсказать, как получить ставку.',['Покажи команды']);
    if(/^(спасибо|благодарю|спасибо тебе)$/.test(text))return tell('Пожалуйста! Если понадобится ещё один расчёт, я здесь.');
    if(/^(команды|что (ты )?умеешь|покажи команды|помощь|что ты можешь|помоги)$/.test(text))
      return tell('Попробуйте команду «Открой проверку кода», «Поставь море, 800 кг и 3 м³» или «Включи светлую тему». Могу сравнить ставки. Команда «Верни предыдущее изменение» отменяет мои изменения маршрута, темы и волн.'+(admin()?' Для правок сайта напишите, например, Замени «Старый текст» на «Новый текст». Перед публикацией я покажу вам правку.':''),['Открой проверку кода','Покажи маршрут','Как получить ставку?']);
    if(/^(?:покажи |какой |какой сейчас |мой )?(?:текущий )?(маршрут|параметры груза|мой маршрут)$/.test(text))
      return tell('Сейчас на главной выбрано\n'+describe(planner.current()),['Сравни ставки','Открой главную']);
    if(/^(где я|где я сейчас|что открыто|на какой я странице|какая страница открыта)$/.test(text))
      return tell('Сейчас открыт раздел «'+currentPage()+'».',['Покажи команды']);
    if(/^(верни (предыдущее изменение|как было|прежний маршрут)|отмени (правку маршрута|последнее изменение|изменение маршрута|последнее действие)|отмени)$/.test(text)){
      const routeOnly=/маршрут/.test(text);
      const item=routeOnly?[...history].reverse().find(x=>x.kind==='route'):history.at(-1);
      if(!item)return tell('Я могу отменять свои изменения маршрута, темы и волн в этом сеансе. Пока отменять нечего.');
      const remove=()=>history.splice(history.indexOf(item),1);
      if(item.kind==='route'){
        const now=planner.current();
        if(Object.keys(item.newValue).some(k=>now[k]!==item.newValue[k])){
          remove();return tell('Параметры уже изменены вручную. Оставил их как есть.');
        }
        return show('/',()=>{planner.update(item.oldValue);remove();reply('Вернул параметры маршрута.\n'+describe(planner.current()))});
      }
      remove();
      if(item.kind==='theme')window.IOMA_THEME.set(item.oldValue);
      else waves.set(item.oldValue);
      return tell(item.kind==='theme'?'Вернул прежнюю тему.':'Вернул прежнюю настройку волн.');
    }
    if(/^(как |где |зачем |что |какие |какой |чем |почему |что за |сколько |нужен )/.test(text)){
      if(/что такое (?:lcl|fcl)|чем (?:lcl|fcl)|сборн.*контейнер/.test(text))return tell('LCL — сборная отправка. В контейнере едут товары нескольких клиентов. При FCL вы бронируете целый контейнер. Для выбора сравните объём груза и расходы на обработку.',['Открой проверку вместимости']);
      if(/инвойс|упаковоч|документ/.test(text))return tell('Инвойс содержит перечень товаров и их стоимость. В упаковочном листе обычно указаны места, габариты и вес. На вкладке «По инвойсу» выберите файл, проверьте его имя и нажмите «Отправить на расчёт».',['Открой расчёт по инвойсу']);
      if(/код|тн\s*вэд|пошлин/.test(text))return tell('В «Инструментах ВЭД» выберите «Таможенные платежи». Введите десять цифр кода ТН ВЭД. Для расчёта суммы укажите стоимость товара и валюту.',['Открой проверку кода']);
      if(/статус|отсле|где (мой )?груз/.test(text))return tell('Войдите в личный кабинет и откройте «Мои грузы». Для поиска по номеру контейнера или накладной есть отдельный раздел.',['Открой отслеживание']);
      if(/объем|куб/.test(text))return tell('Перемножьте длину, ширину и высоту упаковки в метрах и умножьте на количество одинаковых мест. Например, 5 коробок размером 1 × 0,5 × 0,4 м занимают 1 м³.',['Открой объём груза']);
      if(/парол|настройк|профил|тему|волн/.test(text))return tell('Нажмите на аватар. В «Настройках» можно поменять пароль, а в «Оформлении» выбрать тему и включить или убрать волны.',['Открой настройки']);
      if(/выбрать транспорт|сравнить|получить ставку|рассчитать|входит|доставк[ауи]$/.test(text)&&!/[0-9]/.test(text))return tell('Выберите города, нажмите на значок транспорта и укажите вес и объём. Сравнение покажет предварительные цены и сроки. Таможенные платежи и терминальные расходы считаются отдельно.',['Покажи маршрут','Сравни ставки']);
      if(/связат|логист|позвонить/.test(text))return show('/',()=>byId('rtContact').click());
      return false;
    }
    const nav=/^(?:откро[йи]|открыть|покажи|перейди|перейти|веди|переведи|переключи|зайди|вернись|перенеси|давай откроем|запусти|хочу открыть|отведите|откройте|откроешь)(?: |$)/.test(text);
    const change=/^(?:замени|поставь|поменяй|меняй|измени|исправь|обнови|укажи|выбери|заполни|давай|сделай|смени|переключи|установи|включи|выключи|убери|отключи|покажи|скрой|хочу|добавь)(?: |$)/.test(text);
    if((change||nav)&&/волны|волну|анимаци|волны на фоне/.test(text)&&!/[«"„]/.test(text)){
      const on=!/^(убери|отключи|скрой|выключи)|без волн/.test(text);
      remember('waves',waves.enabled(),on);
      waves.set(on);
      return tell(!on?'Убрал волны на этом устройстве.':reduced.matches?'Оставил волны неподвижными. На устройстве включено уменьшение движения.':'Включил волны на главной.',[on?'Убери волны':'Включи волны']);
    }
    if((change||nav||/^(светлая|темная) тема$/.test(text))&&/темн|светл/.test(text)&&/тем[аыу]|режим|оформлен/.test(text)&&!/[«"„]/.test(text)){
      const dark=/темн/.test(text)!==/^(отключи|выключи|убери)/.test(text);
      remember('theme',window.IOMA_THEME.current(),dark?'dark':'light');
      window.IOMA_THEME.set(dark?'dark':'light');return tell('Включил '+(dark?'тёмную':'светлую')+' тему на этом устройстве.');
    }
    if(nav&&!admin()&&/сделк|открой (?:мне )?(?:все )?грузы$|црм|срм|crm|список клиентов|настройк.*компани|реквизит.*компани|студию|управление сайтом|аналитику|двухфактор/.test(text))
      return tell('Раздел доступен только администратору.',guest()?['Открой вход']:['Покажи мои грузы']);
    if(nav&&admin()&&/настройк.*компани|уведомлен/.test(text)){
      close();window.IOMA_ACC.open(/уведомлен/.test(text)?'notify':'company');return true;
    }
    if(nav&&/профил|настройк|аккаунт|оформление|смену пароля|язык|уведомлен/.test(text)){
      if(guest())return tell('Чтобы открыть настройки профиля, войдите на сайт.',['Открой вход']);
      close();window.IOMA_ACC.open(/уведомлен/.test(text)?'notify':/парол/.test(text)?'pw':/оформлен/.test(text)?'look':/язык/.test(text)?'lang':/профил/.test(text)?'profile':'settings');return true;
    }
    if(nav&&admin()&&/шрифт|дизайн|двухфактор/.test(text)){
      close();window.Studio.open(/двухфактор/.test(text)?'mfa':'studio');return true;
    }
    const codeCmd=/^проверь (?:код|тн|\d)|^(?:проверка кода|тн\s*вэд|код тн вэд)(?: |$)/.test(text);
    if((nav&&!(change&&/транспорт|авиа|море|поезд|авто|корабл|самолет|жд/.test(text)))||codeCmd||/^(главная|домой|калькулятор|услуги|отследить груз|контакты)$/.test(text)){
      const entry=(codeCmd?[routes[0]]:admin()?privateRoutes.concat(routes):routes).find(([re])=>re.test(text));
      if(entry){
        const [,path,name,sub]=entry;
        if(path==='/kabinet'&&guest())return tell('Для доступа к своим грузам войдите на сайт.',['Открой вход']);
        const code=path==='/tnved'?text.replace(/\D/g,''):'';
        if(code&&code.length!==10)return tell('Для проверки нужен код из 10 цифр. Можно открыть форму и вписать его там.',['Открой проверку кода']);
        return show(path,()=>{
          if(path==='/kabinet'&&/груз|кп/.test(text)){
            byId('v3cabTabs')?.querySelector('[data-ctab='+(/кп/.test(text)?'quotes':'ships')+']')?.click();
          }
          if(sub){if(path==='/rabota')window.CX.show(sub);else byId(sub).click()}
          if(code){byId('customsCode').value=code;byId('customsCode').dispatchEvent(new Event('input',{bubbles:true}))}
          reply('Открыл '+name+'.');
        });
      }
      if(!change)return tell('Такой раздел не нашёл. Могу открыть калькулятор, проверку кода или отслеживание.',['Открой калькулятор','Открой отслеживание']);
    }
    const calc=/^(посчитай|рассчитай|расчитать|рассчитать|пересчитай|сравни|сравнить|сколько стоит доставка)( |$)/.test(text);
    const single=/^(?:авиа$|море$|жд$|авто$|морем$|поездом$|самолетом$|все ставки$|сравнить все ставки|вес |объем |из |\d+\s*(?:кг|т|м³|м3))/.test(text);
    if((!calc&&!change&&(!single||ongoing))||/агент|ставк[ау] за|в crm|сделк|добавь |[«"„]|инвойс|контейнер|[₽$€]|exw|fca|fob|ddp|кп |опасн|упаков|мест[ао]|схем|товар/.test(text))return false;
    if(!calc&&!/вес|объем|направлен|город|маршрут|везем|доставк|кг|м³|м3|тонн|из |куда|откуда|авто|мор[ес]|авиа|фур|жд|ж\/д|поезд|самолет|корабл|транспорт|все ставки|замени |поменяй |\d\s*т$|железн/.test(text))return false;
    const {patch,error}=parseRoute(text);
    if(error)return tell(error);
    if(!Object.keys(patch).length){
      if(change && /вес|маршрут|город|транспорт|объем/.test(text))return tell('Напишите, что поставить в расчёте. Например, «Из Шанхая в Москву, 500 кг, 2 м³, море».');
      if(!calc || !/^(?:рассчитай|посчитай|пересчитай)(?: (?:ставку|текущий маршрут|доставку|стоимость))?$/.test(text))return false;
    }
    if((calc||patch.mode)&&!patch.from&&!patch.to&&/(?:^| )(?:из|город|маршрут|направлени) /.test(text))return tell('Не удалось определить города. Укажите их в форме на главной.',['Открой главную']);
    return show('/',()=>{
      const before=planner.current();
      const old=Object.fromEntries(Object.keys(patch).filter(k=>before[k]!==patch[k]).map(k=>[k,before[k]]));
      if(Object.keys(old).length)remember('route',old,Object.fromEntries(Object.keys(old).map(k=>[k,patch[k]])));
      planner.update(patch,calc);
      reply((calc?'Запросил ставки.':'Изменил расчёт на главной.')+'\n'+describe(planner.current()),calc?[]:['Сравни ставки','Верни прежний маршрут']);
    });
  }
  window.IOMA_ROMAN={command};
})();
