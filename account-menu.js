/* Compact account popover. All personal settings stay over the current view. */
(function () {
  'use strict';
  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function T(s) { return window.IOMA_T ? window.IOMA_T(s) : s; }
  function role() { var c = document.body.className; return /role-admin/.test(c) ? 'admin' : /role-client/.test(c) ? 'client' : 'guest'; }
  var I = {
    user: '<path d="M12 12a4 4 0 100-8 4 4 0 000 8zM4.5 20a7.5 7.5 0 0115 0"/>', gear: '<path d="M12 15a3 3 0 100-6 3 3 0 000 6z"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
    grid: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM16.5 13v7M13 16.5h7"/>', wallet: '<path d="M3 7a2 2 0 012-2h13v4M3 7v11a2 2 0 002 2h15V9H5a2 2 0 01-2-2zM16 14.5h.01"/>', pulse: '<path d="M3 12h4l2-6 4 12 2-6h6"/>', pen: '<path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4"/>', robot: '<rect x="5" y="8" width="14" height="11" rx="4"/><path d="M12 4v4M9.5 13h.01M14.5 13h.01M10 16h4"/>',
    box: '<path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"/>', bell: '<path d="M6 9a6 6 0 0112 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20a2 2 0 004 0"/>', out: '<path d="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3M10 16l-4-4 4-4M6 12h10"/>', chev: '<path d="M6 9l6 6 6-6"/>'
  };
  function ic(n) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + I[n] + '</svg>'; }
  Object.assign(I,{
    back:'<path d="M20 12H4m7-7-7 7 7 7"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',
    next:'<path d="m9 6 6 6-6 6"/>',check:'<path d="m5 12 5 5L20 6"/>',
    lang:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3q8 9 0 18-8-9 0-18"/>',
    sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/>',
    moon:'<path d="M20 14A9 9 0 0110 3a9 9 0 1010 11Z"/>',
    lock:'<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 018 0v3M12 14v3"/>',
    work:'<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V4h8v3M3 12q9 3 18 0M12 12v3"/>',
    waves:'<path d="M2 8q3-3 6 0t6 0 7 0M2 15q3-3 6 0t6 0 7 0"/>'
  });
  window.IOMA_T_ADD?.({
    'Мой аккаунт':['My account','我的账户','Hesabım','Mein Konto','Mon compte'],
    'Администратор':['Administrator','管理员','Yönetici','Administrator','Administrateur'],
    'Личные данные':['Personal information','个人资料','Kişisel bilgiler','Persönliche Daten','Données personnelles'],
    'Уведомления и сервисы':['Notifications and services','通知与服务','Bildirimler ve hizmetler','Mitteilungen und Dienste','Notifications et services'],
    'Настройки компании':['Company settings','公司设置','Şirket ayarları','Firmeneinstellungen','Paramètres de la société'],
    'Двухфакторный вход':['Two-factor authentication','双重验证','İki faktörlü doğrulama','Zwei-Faktor-Anmeldung','Double authentification'],
    'Управление сайтом':['Site management','网站管理','Site yönetimi','Website verwalten','Gestion du site'],
    'Язык интерфейса':['Interface language','界面语言','Arayüz dili','Anzeigesprache','Langue de l’interface'],
    'Тёмное':['Dark','深色','Koyu','Dunkel','Sombre'],
    'Светлое':['Light','浅色','Açık','Hell','Clair'],
    'Волны на главной':['Waves on the home page','首页波浪','Ana sayfa dalgaları','Wellen auf der Startseite','Vagues sur l’accueil'],
    'Тёмная тема':['Dark theme','深色主题','Koyu tema','Dunkles Design','Thème sombre'],
    'Светлая тема':['Light theme','浅色主题','Açık tema','Helles Design','Thème clair'],
    'Дизайн и шрифты':['Design and fonts','设计和字体','Tasarım ve yazı tipleri','Design und Schriftarten','Design et polices'],
    'Текст и медиа':['Text and media','文本与媒体','Metin ve medya','Texte und Medien','Textes et médias'],
    'Блоки страницы':['Page sections','页面区块','Sayfa bölümleri','Seitenabschnitte','Sections de page'],
    'Состояние сервисов':['Service status','服务状态','Hizmet durumu','Dienststatus','État des services'],
    'Аналитика и задачи':['Analytics and tasks','分析与任务','Analizler ve görevler','Analysen und Aufgaben','Analyses et tâches'],
    'Мои предложения':['My quotes','我的报价','Tekliflerim','Meine Angebote','Mes devis'],
    'Мои средства':['Finances','我的资金','Finans','Finanzen','Finances'],
    'Новый расчёт':['New estimate','新报价','Yeni hesaplama','Neuer Kostenvoranschlag','Nouvelle estimation'],
    'Помощник Роман':['Roman, assistant','助手 Roman','Asistan Roman','Assistent Roman','Assistant Roman'],
    'Подтвердите смену почты паролем':['Enter your password to change your email','输入密码以更改邮箱','E-postayı değiştirmek için parolanızı girin','Passwort für E-Mail-Änderung','Mot de passe pour changer d’adresse'],
    'Почта для входа':['Sign-in email','登录邮箱','Giriş e-postası','Anmelde-E-Mail','E-mail de connexion'],
    'Новый пароль от 8 символов':['New password (at least 8 characters)','新密码（至少8个字符）','Yeni parola (en az 8 karakter)','Neues Passwort (mindestens 8 Zeichen)','Nouveau mot de passe (8 caractères minimum)']
  });
  const titles={book:'Логистика',mfa:'Двухфакторный вход',root:'Мой аккаунт',settings:'Настройки',profile:'Личные данные',pw:'Сменить пароль',site:'Управление сайтом',company:'Настройки компании',look:'Оформление',lang:'Язык интерфейса',notify:'Уведомления'};
  let btn,menu,me={},stack=[],accountRole='',requestId=0;
  const admin=()=>role()==='admin';
  const theme=()=>window.IOMA_THEME.current();
  const languages=()=>[...document.querySelectorAll('.lx-menu .lang[data-lang]')];
  const langName=()=>languages().find(b=>b.dataset.lang===document.documentElement.lang)?.querySelector('b').textContent||'Русский';
  function items(key){
    const dark=theme()==='dark';
    if(key==='root')return [
      ...(admin()?[['work','work','Работа'],['wallet','wallet','Мои средства'],['site','grid',titles.site]]:
        [['ships','box','Мои грузы'],['kp','pen','Мои предложения'],['calc','grid','Новый расчёт'],['lead','work','Оставить заявку']]),
      null,['profile','user',titles.profile],['settings','gear',titles.settings],['look',dark?'moon':'sun',titles.look,dark?'Тёмное':'Светлое'],
      ['lang','lang','Язык',langName()],null,['robot','robot','Помощник Роман'],['out','out','Выйти']
    ];
    if(key==='settings')return [
      ['profile','user',titles.profile],...(admin()?[['company','work',titles.company],['book','grid',titles.book]]:[]),
      ['pw','lock',titles.pw],...(admin()?[['mfa','lock','Двухфакторный вход']]:[]),
      ['notify','bell',admin()?'Уведомления и сервисы':titles.notify],
      null,['look',dark?'moon':'sun',titles.look],['lang','lang',titles.lang]
    ];
    if(key==='site' && admin())return [['studio','pen','Дизайн и шрифты'],['edit','user','Текст и медиа'],['dev','grid','Блоки страницы'],null,['analytics','pulse','Аналитика и задачи'],['notify','bell','Состояние сервисов']];
    if(key==='look')return [['dark','moon','Тёмная тема','',dark],['light','sun','Светлая тема','',!dark],null,['waves','waves','Волны на главной','',window.IOMA_WAVES.enabled()]];
    if(key==='lang')return languages().map(b=>['lng-'+b.dataset.lang,'lang',b.querySelector('b').textContent,'',b.dataset.lang===document.documentElement.lang]);
    return [];
  }
  function row(item) {
    if(!item)return '<hr>';
    const [key,icon,title,sub,active]=item;
    return '<button class="ac-row" type="button" data-am="'+esc(key)+'"'+(active!==undefined?' aria-pressed="'+active+'"':'')+'>'+ic(icon)+'<span>'+esc(T(title))+'</span>'+
      (sub?'<small>'+esc(T(sub))+'</small>':'')+(key==='waves'?'<i class="ac-switch"></i>':active?ic('check'):titles[key]?ic('next'):'')+'</button>';
  }
  function identity(){
    const name=me.name||T(admin()?'Администратор':'Клиент');
    const init=String(name).trim().slice(0,1).toUpperCase();
    const label=T(admin()?'Администратор':'Клиент');
    btn.textContent=name===label?label:label+' · '+name;
    btn.title=btn.textContent;
    btn.dataset.noI18n='';
    const who=$('.ac-who',menu);if(!who)return;
    const now=new Date(),today=('0'+(now.getMonth()+1)).slice(-2)+'-'+('0'+now.getDate()).slice(-2);
    who.innerHTML='<i>'+esc(init)+'</i><div><strong>'+esc(name)+'</strong><small>'+esc(me.birthday?.slice(5)===today?T('С днём рождения!'):admin()?(name===label?'iomastavka':label):label+' · '+(me.email||''))+'</small></div>';
  }
  function place(){
    if(!menu.open)return;
    const r=btn.getBoundingClientRect();
    const v=window.visualViewport;
    const height=v?.height||innerHeight;
    const top=(v?.offsetTop||0)+Math.max(8,Math.min(r.bottom+8,height-320));
    menu.style.setProperty('--ac-bottom',((v?.offsetTop||0)+height)+'px');
    menu.style.setProperty('--ac-top',top+'px');
    menu.style.setProperty('--ac-right',Math.max(8,Math.min(innerWidth-r.right,innerWidth-menu.offsetWidth-8))+'px');
  }
  async function load(key,box){
    try{
      if(key==='mfa'&&admin())return await window.Studio.security(box);
      const data=await window.IOMA_HUB.request(key==='company'?'/api/company':'/api/account');
      if(!box.isConnected)return;
      if(key!=='company'){me=data;identity()}
      box.replaceChildren();
      window.IOMA_HUB.details(box,key,key==='company'?data.company:data,
        updated=>{if(updated){me=updated;identity()}else if(box.isConnected)draw()},tab=>{
          if(close())window.IOMA_GO('/rabota',()=>window.CX.show(tab));
        });
    }catch(e){if(box.isConnected)box.textContent=e.message}
  }
  function draw(focusKey){
    const key=stack.at(-1), root=key==='root';
    const title=root?'<div class="ac-who" data-no-tr data-no-i18n></div>':'<button type="button" data-am="back" aria-label="'+esc(T('Назад'))+'">'+ic('back')+'</button><strong>'+esc(T(titles[key]))+'</strong>';
    const form=['profile','pw','company','notify','mfa','book'].includes(key);
    menu.innerHTML='<section><header>'+title+'<button type="button" data-am="close" aria-label="'+esc(T('Закрыть'))+'">'+ic('close')+'</button></header>'+
      (form?'<div class="ac-fields">'+esc(T('Загружаю…'))+'</div>':'<nav>'+items(key).map(row).join('')+'</nav>')+'</section>';
    menu.setAttribute('aria-label',T(titles[key]));menu.dataset.page=key;
    identity();
    if(form)load(key,$('.ac-fields',menu));
    if(!menu.open)menu.showModal();
    place();menu.scrollTop=0;
    (menu.querySelector('[data-am="'+focusKey+'"]')||$('.ac-row',menu)||$('[data-am=back]',menu)).focus({preventScroll:true});
  }
  function canLeave(leaving=()=>close()){
    if(menu.querySelector('[data-saving="1"]'))return false;
    if(!menu.querySelector('[data-dirty="1"]'))return true;
    if(menu.querySelector('.ac-confirm'))return false;
    const ask=document.createElement('div');
    ask.className='ac-confirm';ask.setAttribute('role','alertdialog');
    ask.setAttribute('aria-label',T('Выйти без сохранения изменений?'));
    ask.innerHTML='<p></p><button type="button" class="ac-save" data-stay></button><button type="button" class="danger" data-discard></button>';
    const codes=menu.querySelector('[data-codes]');
    ask.firstChild.textContent=T(codes?'После выхода резервные коды исчезнут. Вы сохранили их?':'Выйти без сохранения изменений?');
    const stay=ask.querySelector('[data-stay]'),discard=ask.querySelector('[data-discard]');
    stay.textContent=T(codes?'Вернуться к кодам':'Продолжить редактирование');
    discard.textContent=T(codes?'Коды сохранены, выйти':'Выйти без сохранения');
    const prev=document.activeElement,section=menu.firstElementChild,scroll=menu.scrollTop;
    const action=leaving;
    section.hidden=true;menu.append(ask);stay.focus();
    stay.onclick=()=>{section.hidden=false;ask.remove();menu.scrollTop=scroll;prev?.focus({preventScroll:true})};
    discard.onclick=()=>{
      if(codes)return location.reload();
      section.hidden=false;ask.remove();menu.querySelector('[data-dirty="1"]').dataset.dirty='';
      action();
    };
    return false;
  }
  function close(force=false){
    if(!menu.open)return true;
    if(!force&&!canLeave())return false;
    menu.close();menu.replaceChildren();btn.setAttribute('aria-expanded','false');btn.focus({preventScroll:true});
    return true;
  }
  function open(key='root'){
    if(role()==='guest'){window.IOMA_GO('/vhod');return}

    if(!Object.hasOwn(titles,key)||(!admin()&&['site','company','mfa','book'].includes(key)))key='root';
    if(menu.open&&!canLeave(()=>open(key)))return;
    if(key==='book'&&admin()){const restore=menu.open;close(true);return window.Studio.handbook(restore?()=>open('settings'):null)}
    stack=key==='root'?['root']:['root',key];btn.setAttribute('aria-expanded','true');draw();
  }
  function back(){
    if(stack.length===1)return close();
    if($('.ac-confirm',menu))return $('[data-stay]',menu).click();
    if(canLeave(back))draw(stack.pop());
  }
  function pick(e){
    const key=e.target.closest('[data-am]')?.dataset.am;
    if(!key)return;
    if(key==='back')return back();
    if(key==='close')return close();
    if(key==='book')return open('book');
    if(Object.hasOwn(titles,key)){stack.push(key);draw();return}
    if(key==='light'||key==='dark'){window.IOMA_THEME.set(key);draw(key);return}
    if(key==='waves'){window.IOMA_WAVES.set(!window.IOMA_WAVES.enabled());draw(key);return}
    if(key.startsWith('lng-')){languages().find(b=>b.dataset.lang===key.slice(4))?.click();draw(key);return}
    if(!close())return;
    if(key==='out'){
      btn.disabled=true;btn.textContent=T('Выход…');
      return fetch('/api/logout',{method:'POST',credentials:'same-origin'}).then(r=>{
        if(!r.ok)throw Error();location.replace('/');
      }).catch(()=>{btn.disabled=false;identity();open();const msg=document.createElement('p');msg.setAttribute('role','alert');msg.textContent=T('Не удалось выйти. Проверьте связь и повторите.');menu.querySelector('header').after(msg)});
    }
    if(key==='robot')return window.IOMA_ROBOT.open();
    if(key==='work'||key==='wallet')return window.IOMA_GO('/rabota',()=>{if(key==='wallet')window.CX.show('wallet')});
    if(key==='kp'||key==='ships')return window.IOMA_GO('/kabinet',()=>$('#v3cabTabs [data-ctab='+(key==='kp'?'quotes':'ships')+']')?.click());
    if(key==='calc'||key==='lead')return window.IOMA_GO(key==='calc'?'/raschet':'/zayavka');
    if(!admin())return;
    if(['studio','analytics'].includes(key))return window.Studio.open(key);
    if(key==='edit')window.IOMA_EDIT.toggle();
    if(key==='dev')window.IOMA_DEV.toggle();
  }
  function sync(){
    if(accountRole===role())return;
    accountRole=role();me={};close(true);
    const id=++requestId;
    if(accountRole==='guest'){btn.textContent=T('Войти');btn.title='';return}
    identity();
    window.IOMA_HUB.request('/api/account').then(data=>{
      if(id!==requestId||data.role!==role())return;
      me=data;identity();
      if(me.skin&&window.IOMA_SITE?.skin&&me.skin!==window.IOMA_SITE.skin())window.IOMA_SITE.skin(me.skin);
    }).catch(()=>{if(id===requestId)btn.title='Не удалось загрузить профиль. Повторите вход.'});
  }
  function init(){
    btn=$('#mainCabinet');if(!btn)return;
    document.body.classList.add('am-on');
    btn.removeAttribute('data-open-view');
    menu=document.createElement('dialog');menu.id='accountPanel';menu.dataset.seSkip='1';
    document.body.append(menu);
    btn.setAttribute('aria-haspopup','dialog');btn.setAttribute('aria-controls',menu.id);
    btn.setAttribute('aria-expanded','false');
    btn.addEventListener('click',()=>open());
    window.addEventListener('click',e=>{
      const t=e.target.closest?.('[data-open-view=hubView],[data-open-view=settingsView]');
      if(t){e.preventDefault();e.stopImmediatePropagation();$('#frMenu[open]')?.close();open(t.dataset.openView==='hubView'?'root':'settings')}
    },true);
    menu.addEventListener('click',e=>{if(e.target===menu)close();else pick(e)});
    menu.addEventListener('cancel',e=>{e.preventDefault();back()});
    menu.addEventListener('keydown',e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();back();return}
      if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
      const rows=[...menu.querySelectorAll('.ac-row')];if(!rows.length)return;
      e.preventDefault();
      const i=rows.indexOf(document.activeElement);
      rows[e.key==='Home'?0:e.key==='End'?rows.length-1:(i+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length].focus();
    });
    new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:['class']});
    window.addEventListener('resize',place);
    window.visualViewport?.addEventListener('resize',place);
    window.visualViewport?.addEventListener('scroll',place);
    sync();
  }
  window.IOMA_ACC={open,profile:()=>open('profile')};
  document.addEventListener('DOMContentLoaded',init,{once:true});
})();
