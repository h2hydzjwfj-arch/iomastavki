/* Account details live in the profile dialog. Never save until the user submits. */
(() => {
  'use strict';
  const T = s => window.IOMA_T?.(s) || s;
  async function request(url, method='GET', body) {
    const r = await fetch(url,{method, credentials:'same-origin', ...(body && {
      headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
    })});
    const result = await r.json();
    if (!r.ok || !result.ok) throw Error(result.error || T('Не удалось сохранить изменения'));
    return result;
  }
  function node(parent, name, text, cls='') {
    const el = document.createElement(name);
    if(text)el.textContent=T(text);
    el.className=cls;
    parent.append(el);
    return el;
  }
  function action(box, title, handle) {
    const b=node(box,'button',title,'ac-save');
    b.type='button';
    b.onclick=async()=>{
      b.disabled=true;
      try{await handle(b)}catch(e){node(box,'p',e.message,'ac-error').role='alert'}
      finally{b.disabled=false}
    };
    return b;
  }
  function details(box, key, data, refresh, go) {
    const client=data.role==='client';
    if(key==='notify'){
      const stat=(title,value)=>{
        const row=node(box,'div','','ac-stat');row.dataset.noTr='';
        node(row,'span',title);node(row,'strong',value);
      };
      if(client){
        node(box,'p','Здесь вы получите документы и новости о движении груза.');
        stat('Telegram',data.telegramLinked?'Подключён':data.botReady?'Не подключён':'Недоступен');
        stat('Почта',data.mail?data.email:'Не подключена');
      }else{
        stat('Хранилище',data.storage==='supabase'?'Supabase':'Временное');
        stat('Заявки в Telegram',data.telegram?'Включены':'Не подключены');
        stat('Бот для клиентов',data.botReady?'Подключён':'Не подключён');
        stat('Электронная почта',data.mail?'Подключена':'Не подключена');
      }
      if(client && data.telegramLinked) {
        action(box,'Отключить Telegram',async()=>{
          if(!await window.IOMA_CONFIRM(T('Отключить уведомления в Telegram?')))return;
          await request('/api/account/telegram','DELETE');refresh();
        });
      }else if(data.botReady){
        action(box,'Подключить Telegram',async b=>{
          const {url}=await request('/api/account/telegram','POST');
          if(!/^https:\/\/t\.me\//.test(url))throw Error(T('Не удалось открыть Telegram'));
          if(!box.isConnected)return;
          b.remove();
          node(box,'p','Откройте Telegram и нажмите «Запустить».');
          const a=node(box,'a','Перейти в Telegram ↗','ac-save');
          a.href=url;a.target='_blank';a.rel='noopener noreferrer';
          action(box,'Обновить статус',refresh);
        });
      }
      if(!client){
        const mail=node(box,'input');mail.type='email';mail.placeholder=T('Почта для теста (необязательно)');
        mail.setAttribute('aria-label',mail.placeholder);
        const status=node(box,'p');status.role='status';
        action(box,'Проверить уведомления',async()=>{
          if(!mail.reportValidity())return;
          const d=await request('/api/account/test-notify','POST',{email:mail.value.trim()});
          status.textContent=[['Telegram',d.telegram],['Бот',d.bot],['Почта',d.email]]
            .map(([k,v])=>k+' — '+(v?.ok?'готово':v?.info||v?.error||v?.message||'недоступно')).join('\n');
        });
      }
      return;
    }
    const form=node(box,'form');form.dataset.f=key;
    function field(name,title,type='text',autocomplete='off',required=false) {
      const label=node(form,'label');
      node(label,'span',title);
      const input=node(label,'input');
      Object.assign(input,{name,type,autocomplete,required});
      if(type!=='password')input.value=data[name]||'';
      return input;
    }
    if(key==='pw'){
      field('current','Текущий пароль','password','current-password',true);
      field('next','Новый пароль от 8 символов','password','new-password',true).minLength=8;
    }else if(key==='company'){
      node(form,'p','Контакты в коммерческих предложениях и письмах');
      field('name','Название компании','text','organization',true);
      field('phone','Телефон','tel','tel');field('email','Почта','email','email');
      field('site','Сайт');
    }else{
      field('name','Имя и фамилия','text','name',true).maxLength=80;
      field('birthday','Дата рождения','date','bday');
      if(data.role!=='admin'){
      field('company','Компания','text','organization').maxLength=120;
      field('phone','Телефон','tel','tel');
      const email=field('email','Почта для входа','email','email',true);
      const pw=field('currentPassword','Подтвердите смену почты паролем','password','current-password',true);
      const sync=()=>{
        pw.disabled=pw.parentElement.hidden=email.value.trim().toLowerCase()===String(data.email||'').toLowerCase();
        if(pw.disabled)pw.value='';
      };
      email.oninput=sync;sync();}
    }
    const msg=node(form,'p','','ac-msg');msg.setAttribute('role','status');
    const save=node(form,'button',key==='pw'?'Изменить пароль':'Сохранить','ac-save');save.type='submit';
    form.oninput=()=>{form.dataset.dirty='1';msg.textContent=''};
    form.onsubmit=async e=>{
      e.preventDefault();
      if(save.disabled)return;
      const body=Object.fromEntries(new FormData(form));
      if(key==='profile' && !body.currentPassword)delete body.email;
      const url={pw:'/api/account/password',company:'/api/company',profile:'/api/account'}[key];
      form.dataset.saving='1';save.disabled=true;msg.className='ac-msg';msg.textContent=T('Сохраняю…');
      const inputs=[...form.querySelectorAll('input:not(:disabled)')];inputs.forEach(i=>i.readOnly=true);
      try{
        const result=await request(url,key==='pw'?'POST':key==='company'?'PUT':'PATCH',body);
        if(!form.isConnected)return;
        if(key==='pw'){
          form.reset();
          form.elements.next.dispatchEvent(new Event('input'));
        }
        else{
          Object.assign(data,result.item||result.company);
          for(const input of inputs)if(input.type!=='password')input.value=data[input.name]||'';
          if(key==='profile'){form.elements.email?.oninput();refresh(data)}
          if(key==='company'&&window.CX?.current==='company')window.CX.load('company');
        }
        form.dataset.dirty='';
        msg.textContent=T(key==='pw'?'Пароль изменён':'Сохранено');
      }catch(err){msg.classList.add('ac-error');msg.textContent=err.message}
      finally{delete form.dataset.saving;inputs.forEach(i=>i.readOnly=false);save.disabled=false}
    };
    if(key==='company')action(box,'Реквизиты и сотрудники',()=>go('company'));
  }
  window.IOMA_HUB={
    open:()=>window.IOMA_ACC.open(),
    settings:tab=>window.IOMA_ACC.open(({acc:'profile',look:'look',pw:'pw',notify:'notify'})[tab]||'settings'),
    request, details
  };
})();
