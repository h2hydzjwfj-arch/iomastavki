'use strict';
// Проверка в настоящем браузере: гость → расчёт → КП → заявка; админ → клиент и груз; клиент → кабинет.
const fs = require('fs'); const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const { startServer, ADMIN_PASS, navTo } = require('./helpers');
const OUT = path.join(__dirname, '..', 'test-output'); fs.mkdirSync(OUT, { recursive: true });
const results = []; let failed = 0;
async function step(name, fn) { try { await fn(); results.push('✅ ' + name); } catch (e) { failed++; results.push('❌ ' + name + ' — ' + String(e.message).split('\n').slice(0, 3).join(' | ')); try { for (const pg of (global.__pages || [])) await pg.screenshot({ path: require('path').join('test-output', 'FAIL_' + (++global.__fc || (global.__fc = 1)) + '.png') }); } catch {} } }

(async () => {
  const srv = await startServer(Number(process.env.UI_PORT || 3998)); const B = srv.base;
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {});
  const errors = [];
  async function ctx(opts = {}) {
    const c = await browser.newContext({ viewport: { width: 1350, height: 860 }, bypassCSP: true, ...opts }) // CSP проверяется отдельно (security-a); здесь — функции, а проверки Playwright по строке требуют eval;
    const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message));
    await p.goto(B + '/', { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => /role-/.test(document.body.className));
    global.__pages = [p]; return { c, p };
  }
  const shot = (p, n) => p.screenshot({ path: path.join(OUT, n + '.png') });
  async function headerRole(p, role) {
    await p.waitForFunction(r=>document.body.classList.contains('role-'+r),role);
    for (const mode of ['dark','light']) {
      await p.evaluate(m=>IOMA_THEME.set(m),mode);
      const got=await p.evaluate(()=>{
        const displayed=e=>e && getComputedStyle(e).display!=='none' && e.getBoundingClientRect().width>0;
        return {
          login:[...document.querySelectorAll('header.topbar .v3-loginbtn')].filter(displayed).length,
          avatar:[...document.querySelectorAll('header.topbar .v3-acc')].filter(displayed).length,
          cabinet:[...document.querySelectorAll('header.topbar [data-open-view=hubView]')].filter(displayed).length,
          logout:!!displayed(document.querySelector('header.topbar #logoutButton'))
        };
      });
      const expected={login:role==='guest'?1:0,avatar:role==='guest'?0:1,cabinet:role==='client'?1:0,logout:false};
      if(JSON.stringify(got)!==JSON.stringify(expected))throw Error(role+' / '+mode+' '+JSON.stringify(got));
    }
    await p.evaluate(()=>IOMA_THEME.set('dark'));
  }

  try {
    const { p } = await ctx();
    await step('B2B: светлая по умолчанию, тарифы, смета и мобильная геометрия',async()=>{
      const q=await ctx({viewport:{width:1470,height:820}}),p=q.p;
      try {
        if(await p.evaluate(()=>document.documentElement.dataset.iomaTheme)!=='light')throw Error('Не светлая тема по умолчанию');
        await navTo(p,'calculator');
        await p.waitForSelector('#cxRoute');
        if(!(await p.innerText('#cxRoute')).includes('Шанхай'))throw Error('Не построен маршрут');
        await p.fill('#weight','500');await p.locator('#calcAdditional summary').click();await p.fill('#pieces','1');for(const id of ['length','width','height'])await p.fill('#'+id,'1000');
        await p.click('#calculate');await p.waitForSelector('#v3opts .rate-compare tbody tr:not(.rate-detail)');
        const rows=await p.locator('#v3opts .rate-expand').count();if(rows<4)throw Error('Меньше четырёх видов');
        await p.locator('#v3opts .rate-expand').first().click();await p.waitForSelector('#v3opts .rate-detail:not([hidden])');
        if(!(await p.innerText('#v3opts .rate-detail:not([hidden])')).includes('Итого'))throw Error('Нет сметы');
        await shot(p,'b2b_desktop');
        await p.setViewportSize({width:375,height:667});await p.waitForTimeout(200);
        const overflow=await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
        if(overflow)throw Error('Горизонтальная прокрутка страницы');
        await shot(p,'b2b_mobile');
        if(await p.locator('#calculatorView button button,#calcTermsPopover,#v3ring,#calculatorView .v3c-hero').count())throw Error('Старая разметка осталась');
        if(!await p.isVisible('#incotermSelect')||await p.locator('[data-click-for=rateFileUpload],#forwarderBtn').count())throw Error('Некорректные поля гостя');
        const request=p.waitForRequest(r=>r.url().endsWith('/api/estimate')&&r.method()==='POST');
        await p.selectOption('#incotermSelect','FOB');
        if((await request).postDataJSON().incoterms!=='FOB')throw Error('Инкотермс не передан в авторасчёт');
        await p.waitForSelector('#v3opts .rate-compare');
        const table=await p.locator('#v3opts table').evaluate(t=>({layout:getComputedStyle(t).tableLayout,scroll:getComputedStyle(t.parentElement).overflowX,rows:t.querySelectorAll('tr:not([hidden])').length}));
        if(table.layout!=='auto'||table.scroll!=='auto'||table.rows<5)throw Error(JSON.stringify(table));
        await p.reload();await p.waitForSelector('#calculatorView.open');await p.waitForFunction(()=>!document.documentElement.classList.contains('ioma-route-loading'));
        if(await p.locator('#calcAdditional[open],#calculatorView .v3c-hero,#calculatorView button button').count())throw Error('Старый DOM после reload');
        const confirm= p.evaluate(()=>IOMA_CONFIRM('Проверка'));
        await p.waitForSelector('.ioma-confirm[open]');await p.click('.ioma-confirm button[value=cancel]');if(await confirm)throw Error('Отмена не работает');
      }finally{await q.c.close()}
    });
    await step('Шапка гостя: одна кнопка входа, кабинет и выход скрыты в обеих темах',()=>headerRole(p,'guest'));
    await step('Темы внутренних страниц и SEO-статей, вычисленный фон и один H1',async()=>{
      const {p:page,c}=await ctx();
      try {
        for(const theme of ['dark','light']){
          await page.evaluate(m=>IOMA_THEME.set(m),theme);
          const bg=theme==='dark'?'rgb(21, 44, 80)':'rgb(255, 255, 255)';
          const ink=theme==='dark'?'rgb(245, 248, 255)':'rgb(15, 23, 42)';
          const views=[
            ['calculator','calculatorView','.v3c-params'],['customsView','customsView','.customs-shell'],['news','newsView','.news-shell'],
            ['kbView','kbView','.kb-pulse'],['fitView','fitView','.tl-card'],['volumeView','volumeView','.tl-card'],['leadView','leadView','.v3p-form'],['article','articleView','.article-shell']
          ];
          for(const [which,id,panel] of views){
            await page.evaluate(v=>{
              if(v==='article')openArticle({title:'Тестовая статья',description:'Текст для проверки оформления',source:'Тест'});
              else if(['calculator','customsView','news'].includes(v))__iomaOpenView(v);
              else __v3open(v);
            },which);
            await page.waitForSelector('#'+id+'.open '+panel);
            const actual=await page.locator('#'+id+'.open '+panel).first().evaluate(e=>[getComputedStyle(e).backgroundColor,getComputedStyle(e).color]);
            if(actual[0]!==bg||actual[1]!==ink)throw Error(theme+' '+id+' '+actual);
            if(await page.locator('#'+id+'.open h1:visible').count()!==1)throw Error(id+' H1');
            if(id==='articleView'){
              const title=await page.locator('#articleView .article-title h1').evaluate(e=>getComputedStyle(e).color);
              if(title!==ink)throw Error('Нечитаемый заголовок статьи '+title);
            }
            if(id==='newsView'){
              await page.waitForSelector('.nw-lead strong');
              const first=await page.locator('.nw-lead strong').first().evaluate(e=>getComputedStyle(e).color);
              if(first!==ink)throw Error('Заголовок первой новости '+first);
            }
          }
          for(const url of ['/stati','/stati/dostavka-iz-kitaya-2026']){
            await page.goto(B+url);await page.waitForSelector('#articleTheme');
            const actual=await page.evaluate(()=>[getComputedStyle(document.body).backgroundColor,getComputedStyle(document.body).color,document.querySelectorAll('h1').length,document.documentElement.dataset.iomaTheme]);
            if(actual[0]!== (theme==='dark'?'rgb(9, 21, 45)':'rgb(248, 250, 252)')||actual[1]!==ink||actual[2]!==1||actual[3]!==theme)throw Error(url+' '+actual);
          }
          await page.goto(B+'/');
          await page.waitForFunction(()=>!!window.IOMA_THEME);
        }
      } finally {await c.close()}
    });
    await step('Главная: смена темы сохраняет геометрию, расчёт учитывает транспорт', async () => {
      await p.waitForSelector('#quickStart:visible');
      await p.evaluate(()=>document.fonts.ready);
      const positions=()=>p.evaluate(()=>['.brand','#v3theme','.rt-tabs','[data-city=from]','#rtMode','[data-city=to]','#quickStart','.rt-links'].map(selector=>{
        const {x,y,width,height}=document.querySelector(selector).getBoundingClientRect();
        return [x,y,width,height].map(Math.round);
      }));
      const start=await positions();
      const colors=new Set();
      for(const mode of ['light','dark']){
        await p.click('#v3theme');
        await p.waitForTimeout(300);
        if(await p.evaluate(()=>window.IOMA_THEME.current())!==mode)throw Error('Неверная тема');
        if(JSON.stringify(start)!==JSON.stringify(await positions()))throw Error('Сдвиг в режиме '+mode);
        colors.add(await p.evaluate(()=>getComputedStyle(document.body).backgroundImage));
        await p.click('#invoiceTab');
        if(await p.isVisible('#quickStart') || !await p.isVisible('[data-hx-drop]'))throw Error('Одновременно видны несколько вкладок');
        await p.click('#shippingTab');
      }
      if(colors.size!==2)throw Error('Фон не меняется');
      await p.click('#rtMode');
      await p.click('#rtPicker [data-mode=sea]');
      await p.click('#quickStart');
      await p.waitForSelector('.rt-rate');
      if(!await p.locator('.rt-rate').evaluateAll(rows=>rows.length && rows.every(r=>r.innerText.includes('Море'))))throw Error('Не учтён выбор моря');
      await p.click('#frContent > .rt-choice');
      await p.waitForFunction(()=>document.querySelectorAll('.rt-rate').length===4);
      await p.keyboard.press('Escape');
    });
    await step('Маршрут: выбор транспорта и города без модального окна, клавиатура и поиск',async()=>{
      const picker=p.locator('#rtPicker');
      const checkClosed=async selector=>{
        if(await picker.isVisible()||!await p.locator(selector).evaluate(el=>el===document.activeElement&&el.getAttribute('aria-expanded')==='false'))throw Error('Меню не закрылось или потерян фокус '+selector);
      };
      await p.evaluate(()=>IOMA_PLANNER.update({mode:'air'}));
      await p.click('#rtMode');
      if(await p.isVisible('dialog[open]')||!await picker.locator('[data-mode=air][aria-selected=true]').isVisible())throw Error('Не отмечен текущий вид транспорта');
      await p.keyboard.press('ArrowDown');await p.keyboard.press('Enter');
      await checkClosed('#rtMode');
      if(await p.evaluate(()=>IOMA_PLANNER.current().mode)!=='sea')throw Error('Не выбран морской транспорт');
      await p.click('#rtMode');
      await p.keyboard.press('Escape');
      await checkClosed('#rtMode');
      await p.click('[data-city=from]');
      if(await p.isVisible('dialog[open]')||!await picker.locator('input:focus').isVisible())throw Error('Поиск города не получил фокус');
      await p.keyboard.press('ArrowDown');await p.keyboard.press('ArrowDown');await p.keyboard.press('Enter');
      await checkClosed('[data-city=from]');
      await p.click('[data-city=to]');
      await picker.locator('input').fill('Казан');
      await picker.locator('.rt-option:has-text("Казань")').first().waitFor({timeout:8000});
      await p.keyboard.press('Enter');
      await checkClosed('[data-city=to]');
      const q=await p.evaluate(()=>IOMA_PLANNER.current());
      if(q.from!=='Гуанчжоу'||q.to!=='Казань'||q.mode!=='sea')throw Error('Неверный маршрут '+JSON.stringify(q));
      await p.click('#rtMode');await p.click('[data-city=to]');
      if(await picker.getAttribute('data-kind')!=='to')throw Error('Новое меню не заменило старое');
      await p.click('#rtQuote [name=weight]');
      if(await picker.isVisible())throw Error('Меню осталось открытым');
      await p.evaluate(()=>IOMA_PLANNER.update({from:'Шанхай',to:'Москва',mode:'air'}));
    });
    await step('Язык, валюта и календарь в диалоге работают с клавиатуры',async()=>{
      const {p:page,c}=await ctx();
      try {
        await page.focus('#v3theme');await page.keyboard.press('ArrowDown');
        await page.keyboard.press('Home');await page.keyboard.press('Enter');
        if(!await page.isVisible('#v3theme:focus')||await page.evaluate(()=>IOMA_THEME.current())!=='light')throw Error('Не выбрана тема');
        await page.hover('#rtMode');await page.waitForSelector('#uiHint',{timeout:3300});
        await page.click('.lx-btn');await page.keyboard.press('End');
        if(!await page.isVisible('.lx-menu .lang:last-child:focus'))throw Error('Нет фокуса языка');
        await page.keyboard.press('Escape');
        if(!await page.isVisible('.lx-btn:focus[aria-expanded=false]'))throw Error('Не закрыт язык');
        await page.goto(B+'/tnved');await page.waitForSelector('#customsView.open');
        await page.click('#customsValueCur + .ui-sel');await shot(page,'select-currency');
        await page.keyboard.press('End');await page.keyboard.press('Enter');
        if(await page.inputValue('#customsValueCur')!=='RUB'||!await page.isVisible('#customsValueCur + .ui-sel:focus'))throw Error('Валюта не выбрана');
        await page.evaluate(()=>{
          const d=document.createElement('dialog');d.id='testCalendar';
          d.innerHTML='<input type="date" min="2024-02-26" max="2024-02-29" value="2024-02-28"><select><optgroup label="A" disabled><option>1</option></optgroup><option>2</option></select>';
          document.body.append(d);d.showModal();
        });
        await page.click('#testCalendar select + button');await page.keyboard.press('Home');await page.keyboard.press('Enter');
        if(await page.inputValue('#testCalendar select')!=='2')throw Error('Выбран недоступный вариант');
        await page.click('#testCalendar .ui-date');await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowRight');await page.keyboard.press('Enter');
        if(await page.inputValue('#testCalendar input')!=='2024-02-29')throw Error('Граница даты');
        await page.click('#testCalendar .ui-date');await page.keyboard.press('Escape');
        if(!await page.isVisible('#testCalendar[open] .ui-date:focus')||await page.isVisible('#uiFloating'))throw Error('Escape закрыл родителя');
        await page.evaluate(()=>document.querySelector('#testCalendar').remove());
      } finally{await c.close();global.__pages=[p]}
    });
    await step('Роман: приветствие, переход на ТН ВЭД, изменение и сравнение ставок',async()=>{
      const send=async text=>{await p.fill('#romanPanel .rb-in textarea',text);await p.press('#romanPanel .rb-in textarea','Enter')};
      await p.click('#rtChat');
      await p.waitForSelector('#romanPanel .rm-hello:has-text("Роман")');
      await send('Роман, открой мне страницу проверка кода');
      await p.waitForSelector('#customsView.open');await p.waitForSelector('#romanPanel',{state:'hidden'});
      await p.click('.rb-btn');await send('Поставь море, 800 кг и 3,5 м³ из Гуанчжоу в Москву');
      await p.waitForSelector('#rtQuote[data-mode=sea]');
      const q=await p.evaluate(()=>IOMA_PLANNER.current());
      if(q.from!=='Гуанчжоу'||q.to!=='Москва'||q.weight!=='800'||q.volume!=='3.5')throw Error('Маршрут '+JSON.stringify(q));
      await p.click('#rtChat');await send('Замени корабль на самолёт');
      await p.waitForSelector('#rtQuote[data-mode=air]');
      await p.click('#rtChat');await send('Роман, замени самолёт на корабль');
      await p.waitForSelector('#rtQuote[data-mode=sea]');
      await p.click('#rtChat');await send('Сравни ставки');
      await p.waitForSelector('#frDialog[open] .rt-rate');await p.keyboard.press('Escape');
      await p.goto(B+'/');await p.waitForSelector('body.role-guest');
    });
    await step('Роман: команды без ключа и отмена только собственных правок',async()=>{
      const result=await p.evaluate(()=>{
        const responses=[];
        const command=q=>IOMA_ROMAN.command(q,{reply:s=>responses.push(s),close(){}},false);
        const original=IOMA_PLANNER.current();
        command('Поменяй самолёт на корабль');command('Измени вес на 800');
        const route=IOMA_PLANNER.current();
        command('Убери волны');const off=!IOMA_WAVES.enabled();command('Верни предыдущее изменение');
        const on=IOMA_WAVES.enabled();command('Верни предыдущее изменение');
        const previous=IOMA_PLANNER.current();
        command('Где я сейчас?');command('Открой сделки');
        IOMA_PLANNER.update(original);
        return {route,off,on,original,previous,responses};
      });
      if(result.route.mode!=='sea'||result.route.weight!=='800'||!result.off||!result.on||
          result.previous.weight!==result.original.weight||result.previous.mode!=='sea'||
          !result.responses.at(-2).includes('Расчёт доставки')||!result.responses.at(-1).includes('администратору'))throw Error(JSON.stringify(result));
      await p.evaluate(()=>IOMA_ROMAN.command('Рассчитай из Гуанчжоу в Москву',{reply(){},close(){}},false));
      await p.waitForSelector('#frDialog[open] .rt-rate');
      if(!(await p.innerText('.rt-summary')).includes('Гуанчжоу → Москва'))throw Error('Маршрут не распознан');
      await p.keyboard.press('Escape');await p.goto(B+'/');await p.waitForSelector('body.role-guest');
    });
    await step('Роман: нет прав на CRM, нет потери черновика',async()=>{
      await p.click('#rtChat');await p.fill('#romanPanel textarea','Открой CRM');await p.press('#romanPanel textarea','Enter');
      if(await p.isVisible('#workView')||!await p.isVisible('#romanPanel'))throw Error('Открылась CRM');
      await p.click('.rb-x');await p.evaluate(()=>IOMA_PAGES.open('/zayavka'));
      await p.fill('#v3leadForm [name=contact]','draft');
      await p.click('.rb-btn');await p.fill('#romanPanel textarea','Открой проверку кода');await p.press('#romanPanel textarea','Enter');
      await p.click('#v3ask [data-ask=stay]');
      if(!await p.isVisible('#leadView')||(await p.inputValue('#v3leadForm [name=contact]'))!=='draft')throw Error('Пропал черновик');
      await p.goto(B+'/');await p.waitForSelector('body.role-guest');
    });
    await step('Тема и язык работают при блокировке localStorage/sessionStorage', async () => {
      const blocked = await browser.newContext({ viewport: { width: 1350, height: 860 }, bypassCSP: true });
      const page = await blocked.newPage();
      const blockedErrors = [];
      page.on('pageerror', e => blockedErrors.push(e.message));
      await blocked.addInitScript(() => {
        ['getItem', 'setItem', 'removeItem'].forEach(name => {
          Object.defineProperty(Storage.prototype, name, {
            configurable: true,
            writable: true,
            value: function () { throw new Error('Storage blocked by UI test'); }
          });
        });
      });
      try {
        await page.goto(B + '/', { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => /role-/.test(document.body.className));
        const state = await page.evaluate(() => {
          if (!window.safeGetStorage || !window.safeSetStorage || !window.IOMA_THEME) throw new Error('Safe storage/theme API отсутствует');
          const langButton = document.querySelector('.lang[data-lang="en"]');
          if (!langButton) throw new Error('Кнопка языка EN не найдена');
          langButton.click();
          const lang = window.safeGetStorage('iomastavka_lang', 'ru');
          window.IOMA_THEME.set('dark');
          const initialDark = document.body.classList.contains('manual-dark');
          const savedDark = window.safeGetStorage('iomastavka_theme3', '');
          document.getElementById('v3theme').click();
          const v3Light = document.body.classList.contains('manual-light') && window.safeGetStorage('iomastavka_theme3', '') === 'light';
          document.getElementById('themeToggleButton').click();
          const mainDark = document.body.classList.contains('manual-dark') && window.safeGetStorage('iomastavka_theme3', '') === 'dark';
          return { lang, initialDark, savedDark, v3Light, mainDark };
        });
        await page.waitForTimeout(150);
        if (blockedErrors.length) throw new Error('Ошибки JS при недоступном storage: ' + blockedErrors.join(' | '));
        if (state.lang !== 'en' || !state.initialDark || state.savedDark !== 'dark' || !state.v3Light || !state.mainDark) {
          throw new Error('Fallback storage/theme работает неправильно: ' + JSON.stringify(state));
        }
      } finally {
        await blocked.close();
      }
    });
    await step('Адаптивность главной на 360/390/430/768/1440 px в обеих темах', async () => {
      const originalTheme = await p.evaluate(() => window.IOMA_THEME.current());
      try {
        for (const mode of ['light', 'dark']) {
          await p.evaluate(value => window.IOMA_THEME.set(value), mode);
          for (const width of [320, 360, 375, 390, 430, 768, 1024, 1280, 1366, 1440, 1920, 2560]) {
            await p.setViewportSize({ width, height: 900 });
            await p.click('.lx-btn');await p.keyboard.press('Escape');
            const metrics = await p.evaluate(() => {
              const selectors = ['.topbar', '#hx', '#hx .hx-in', '#rtQuote', '#quickStart', '.rt-links'];
              return {
                width: window.innerWidth,
                documentWidth: document.documentElement.scrollWidth,
                boxes: selectors.map(selector => {
                  const element = document.querySelector(selector);
                  if (!element) return { selector, missing: true };
                  const rect = element.getBoundingClientRect();
                  return { selector, left: rect.left, right: rect.right };
                })
              };
            });
            if (metrics.documentWidth > metrics.width + 2) {
              throw new Error(mode + ' ' + width + 'px: горизонтальный выход страницы (' + metrics.documentWidth + 'px)');
            }
            const outside = metrics.boxes.find(box => box.missing || box.left < -2 || box.right > width + 2);
            if (outside) throw new Error(mode + ' ' + width + 'px: элемент выходит за экран: ' + JSON.stringify(outside));
            if([320,390,1440].includes(width)){
              const panels=new Set();
              for(const trigger of ['#rtMode','[data-city=from]','[data-city=to]']){
                await p.click(trigger);
                const box=await p.locator('#rtPicker').boundingBox();
                if(!box||box.x<0||box.y<0||box.x+box.width>width+1||box.y+box.height>901||box.width>320)throw Error('Меню вне экрана '+trigger+' '+width);
                panels.add(await p.locator('#rtPicker').evaluate(node=>getComputedStyle(node).backgroundColor));
                await p.keyboard.press('Escape');
              }
              if(panels.size!==1)throw Error('Разные цвета меню в теме '+mode);
            }
          }
        }
      } finally {
        await p.evaluate(value => window.IOMA_THEME.set(value), originalTheme);
        await p.setViewportSize({ width: 1350, height: 860 });
      }
    });
    await step('Палитра, контраст текста, поля и все виды транспорта',async()=>{
      for(const theme of ['light','dark']){
        const check=await p.evaluate(async theme=>{
          IOMA_THEME.set(theme);await document.fonts.ready;
          const css=getComputedStyle(document.documentElement);
          function brightness(token){
            const hex=css.getPropertyValue('--ui-'+token).trim().slice(1);
            const values=(hex.length===3?[...hex].map(c=>c+c):hex.match(/../g)).map(c=>parseInt(c,16)/255);
            return values.reduce((n,v,i)=>n+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4),.05);
          }
          const ratio=(a,b)=>Math.max(brightness(a)/brightness(b),brightness(b)/brightness(a));
          for(const bg of ['ground','end','panel','field']){
            for(const fg of ['ink','muted','accent'])if(ratio(bg,fg)<4.5)return fg+' / '+bg;
          }
          if(ratio('primary','on-primary')<4.5||ratio('edge','field')<3)return 'кнопка или граница';
          if(getComputedStyle(document.querySelector('#quickStart')).borderRadius==='0px')return 'радиус';
        },theme);
        if(check)throw Error(theme+' '+check);
      }
      for(const mode of ['air','sea','rail','auto','all']){
        await p.click('#rtMode');await p.click('#rtPicker [data-mode='+mode+']');
        if(await p.getAttribute('#rtQuote','data-mode')!==mode)throw Error(mode);
      }
      await p.evaluate(()=>IOMA_PLANNER.update({mode:'air'}));
    });
    await step('Гость: главная и меню без закрытых разделов', async () => {
      await p.waitForSelector('.hx'); await shot(p, '01_guest_home');
      if (await p.isVisible('.v3-nav [data-open-view=workView]')) throw new Error('видно «Работа»');
      if (await p.isVisible('.v3-nav [data-open-view=forwarders]')) throw new Error('видно «Экспедиторы»');
    });
    await step('QA: маршрут сразу следует полям и транспорту; габариты и контраст в двух темах', async()=>{
      const qa=await ctx({viewport:{width:1470,height:900}});const p=qa.p;
      try{
      await navTo(p,'calculator');
      await p.locator('#calcAdditional summary').click();await p.waitForSelector('.ca-dims > .dimensions > .grid.three');
      await p.evaluate(()=>{IOMA_CALC_PUBLIC.prefill({from:'Янпу',to:'Санкт-Петербург',mode:'road'});});
      const immediate=await p.evaluate(()=>{
        const from=document.querySelector('#fromCity'),to=document.querySelector('#toCity');
        from.value='Шанхай';to.value='Москва';
        from.dispatchEvent(new Event('input',{bubbles:true}));to.dispatchEvent(new Event('change',{bubbles:true}));
        __v3setMode('air',true);
        return [...document.querySelectorAll('#cxRoute .cx-timeline strong')].map(e=>e.textContent);
      });
      if(immediate[0]!=='Шанхай'||immediate[3]!=='Москва'||!immediate[1].includes('Аэропорт'))throw Error(JSON.stringify(immediate));
      await p.evaluate(()=>{document.querySelector('#toCity').value='Казань'});
      await p.waitForFunction(()=>document.querySelector('#cxRoute .cx-timeline li:last-child strong').textContent==='Казань');
      for(const theme of ['light','dark']){
        await p.evaluate(t=>IOMA_THEME.set(t),theme);
        const got=await p.evaluate(()=>{
          const el=document.querySelector('.ca-dims > .dimensions > .grid.three');
          const parent=el.parentElement;
          const token=(e,t)=>{const h=getComputedStyle(e).getPropertyValue(t).trim().slice(1);return 'rgb('+[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)).join(', ')+')'};
          return {width:el.getBoundingClientRect().width,parent:parent.getBoundingClientRect().width,ring:!!document.querySelector('#v3ring')};
        });
        if(got.width<300||got.width<got.parent*.85||got.ring)throw Error(theme+' '+JSON.stringify(got));
      }
      }finally{await qa.c.close();}
    });
    await step('QA: контраст доставки и полные переводы пяти языков',async()=>{
      const qa=await ctx({viewport:{width:1470,height:900}});const p=qa.p;
      try{
      await p.click('#rtInfo');await p.waitForSelector('#frDialog[open]');
      await p.evaluate(()=>{document.querySelector('#frSteps').open=true});
      for(const theme of ['light','dark']){
        await p.evaluate(t=>IOMA_THEME.set(t),theme);
        const mismatches=await p.evaluate(()=>{
          const pairs=[['#frSteps > summary','--ui-ink'],['#frLegal > summary','--ui-ink'],['#frSteps .hx-steps li > b','--ui-ink'],['#frSteps .hx-steps small','--ui-muted']];
          return pairs.flatMap(([s,t])=>[...document.querySelectorAll(s)].flatMap(e=>{
            const h=getComputedStyle(e).getPropertyValue(t).trim().slice(1);const expected='rgb('+[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)).join(', ')+')';const actual=getComputedStyle(e).color;return actual===expected?[]:[s+': '+actual+' / '+expected];
          }));
        });
        if(mismatches.length)throw Error(theme+' '+mismatches.join('; '));
      }
      await p.keyboard.press('Escape');
      const translations=await p.evaluate(()=>{
        const keys=['Язык','Повторите пароль','Сгенерировать надёжный пароль','Европа','Выкуп товара','Реквизиты компании','Действие','Кто','Вариант','Цена','Срок, дн.','Результат','Откуда пришёл','Посетитель','Дислокация от агента'];
        return keys.flatMap(key=>['en','zh','de','fr','tr'].flatMap(lang=>IOMA_T(key,lang)===key?[key+' / '+lang]:[]));
      });
      if(translations.length)throw Error(translations.join('; '));
      }finally{await qa.c.close();}
    });
    await step('Гость: расчёт ставки', async () => {
      await navTo(p, 'calculator');
      const controlStyles = await p.evaluate(() => {
        const get = selector => {
          const el = document.querySelector(selector);
          if (!el) return null;
          const cs = getComputedStyle(el);
          const rect = el.getBoundingClientRect();
          return { background: cs.backgroundColor, color: cs.color, radius: cs.borderTopLeftRadius, height: Math.round(rect.height), fontSize: cs.fontSize };
        };
        return {
          field: get('#calculatorView .v3c-params .field'),
          input: get('#fromCity'),
          primary: get('#calculate'),
          selectedTransport: get('.v3c-chips [data-m=auto]')
        };
      });
      if (!controlStyles.field || controlStyles.field.radius !== '12px' || controlStyles.field.height < 64) {
        throw new Error('Поле калькулятора не использует новый контейнер: ' + JSON.stringify(controlStyles));
      }
      if (!controlStyles.input || controlStyles.input.height < 24 || controlStyles.input.fontSize !== '16px') {
        throw new Error('Текст в поле калькулятора имеет неверный размер: ' + JSON.stringify(controlStyles));
      }
      if (!controlStyles.primary || controlStyles.primary.background !== 'rgb(246, 249, 255)' || controlStyles.primary.height < 44) {
        throw new Error('Главная кнопка не использует единый стиль: ' + JSON.stringify(controlStyles));
      }
      if (!controlStyles.selectedTransport || controlStyles.selectedTransport.background !== 'rgb(54, 92, 156)') {
        throw new Error('Выбор транспорта не использует активное состояние: ' + JSON.stringify(controlStyles));
      }
      await p.fill('#fromCity', 'Гуанчжоу');
      await p.locator('#fromSuggestions button').first().click();
      await p.fill('#toCity', 'Казань');
      await p.locator('#toSuggestions button').first().click();
      await p.waitForFunction(()=>document.querySelector('#cxRoute .cxr-od')?.textContent.includes('Гуанчжоу')&&document.querySelector('#cxRoute .cxr-od')?.textContent.includes('Казань'));
      if(await p.locator('#cxRoute .cx-timeline li').count()!==4||await p.locator('#calculatorView .v3c-map,#cxRoute svg').count())throw Error('Маршрут должен состоять из четырёх этапов без карты');
      if(!await p.locator('#fromCity').getAttribute('data-place')||!await p.locator('#toCity').getAttribute('data-place'))throw Error('Не сохранён ID выбранного города');
      await p.fill('#fromCity', 'Shanghai'); await p.fill('#toCity', 'Москва'); await p.fill('#weight', '1200');
      await p.locator('#calcAdditional:not([open]) summary').click();await p.fill('#length','1000');
      await p.click('#dimensionUnit + button');await p.keyboard.press('End');await p.keyboard.press('Enter');
      if(Number(await p.inputValue('#length'))!==1)throw Error('Ошибка перевода в метры');
      await p.click('#dimensionUnit + button');await p.keyboard.press('Home');await p.keyboard.press('Enter');
      if(Number(await p.inputValue('#length'))!==1000)throw Error('Ошибка перевода в мм');
      await p.fill('#length', '1200'); await p.fill('#width', '800'); await p.fill('#height', '1000'); // без габаритов сайт не считает — так задумано
      await p.waitForTimeout(1200); await p.keyboard.press('Escape'); await p.click('.v3c-chips [data-m=rail]'); await p.click('#calculate');
      await p.waitForSelector('#v3opts .v3o.on', { timeout: 8000 });
      if(!/ЖД/.test(await p.locator('#v3opts tr:has(.v3o.on)').innerText()))throw Error('Выбранная ЖД заменена другим транспортом');
      const quoteActions = await p.evaluate(() => ['.v3p-cta','.v3p-savebtn'].map(selector => {
        const el = document.querySelector('#result .result-price-window ' + selector);
        if (!el) return { selector, missing: true };
        const cs = getComputedStyle(el), r = el.getBoundingClientRect();
        return { selector, width: Math.round(r.width), height: Math.round(r.height), whiteSpace: cs.whiteSpace, overflow: cs.overflow, display: cs.display };
      }));
      for (const action of quoteActions.filter(item => !item.missing)) {
        if (action.width < 240 || action.height < 40 || action.whiteSpace !== 'normal' || action.overflow === 'hidden') {
          throw new Error('Кнопка результата ставки обрезается: ' + JSON.stringify(quoteActions));
        }
      }
      await shot(p, '02_guest_calc');
    });
    await step('Гость: при закрытии несохранённого расчёта сайт спрашивает «сохранить или выйти»', async () => {
      await p.click('#calculatorView .pg-back'); await p.waitForSelector('#v3ask:not([hidden])'); await shot(p, '02b_ask');
      await p.click('#v3ask [data-ask=stay]'); await p.waitForSelector('#v3ask', { state: 'hidden' });
      if (!(await p.isVisible('#calculatorView.open'))) throw new Error('окно расчёта закрылось');
    });
    await step('Гость: сохранить расчёт → КП по ссылке', async () => {
      await p.click('.v3p-savebtn'); await p.waitForSelector('.v3p-saved'); await p.click('.v3p-saved [data-kpopen]');
      await p.waitForSelector('#quoteView.open .v3p-kp'); await shot(p, '03_quote');
      const link = await p.getAttribute('[data-kpcopy]', 'data-kpcopy');
      const p2 = await p.context().newPage(); await p2.goto(link); await p2.waitForSelector('#quoteView.open .v3p-kp', { timeout: 8000 }); await p2.close();
    });
    await step('Гость: ввод калькулятора не теряется после перезагрузки', async () => {
      await p.reload(); await p.waitForFunction(() => document.getElementById('fromCity').value === 'Shanghai', null, { timeout: 5000 });
    });
    await step('Гость: главная — выбор направления и вход для отслеживания открывает страницу', async () => {
      await p.evaluate(() => window.__iomaCloseViews()); await p.click('#invoiceTab'); await p.waitForSelector('.hx-panel [data-hx-drop]');await p.click('#rtInfo');
      const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 2) throw new Error('главная прокручивается на ' + over + ' px');
      await p.click('.hx-pick [data-hx="buy"]'); await p.waitForFunction(() => /Выкуп и доставка/.test(document.querySelector('.hx-h1').textContent));
      await p.click('.hx-pick [data-hx="cn"]'); await p.waitForFunction(() => /из\sКитая/.test(document.querySelector('.hx-h1').textContent));
      await p.click('#frClose'); await p.click('#shippingTab'); await shot(p, '03b_home');await p.click('#trackingTab');
      await p.click('#rtContact');
      await p.click('#frContact button');
      await p.waitForSelector('#leadView.open');
      if(await p.isVisible('#frDialog'))throw Error('Форма заявки перекрыта окном контактов');
      await p.evaluate(()=>window.__iomaCloseViews());
      await p.click('#frLogin'); await p.waitForSelector('#loginView.open');
      await p.evaluate(() => window.__iomaCloseViews());
    });
    await step('Гость: «Услуги» и «Кейсы» — отдельные страницы, кейс открывается по клику', async () => {
      await p.goto(B + '/uslugi'); await p.waitForSelector('#servicesView.open .sv-c');
      await p.goto(B + '/kejsy'); await p.waitForSelector('#casesView.open [data-case]'); await p.click('[data-case]'); await p.waitForSelector('.cx-ov .cs-m');
      await shot(p, '03c_case'); await p.click('.cx-ov .cx-x'); await p.goto(B + '/'); await p.waitForFunction(() => /role-/.test(document.body.className));
    });
    await step('Гость: «Объём» и «Влезет ли» открыты, отслеживание — с пояснением про личный кабинет, служебные — приглашение войти', async () => {
      await p.goto(B + '/vlezet'); await p.waitForSelector('#fitView.open .tl-go:not(.tl-login)');
      await p.goto(B + '/obem'); await p.waitForSelector('#volumeView.open .tl-item'); await p.fill('#volumeView .tl-item [data-k="l"]', '60'); await p.fill('#volumeView .tl-item [data-k="w"]', '40'); await p.fill('#volumeView .tl-item [data-k="h"]', '40'); await p.waitForSelector('#volumeView .tl-big');
      await p.goto(B + '/otsledit'); await p.waitForSelector('#trackView.open .tl-login'); if (!/личном кабинете/.test(await p.textContent('#trackView'))) throw new Error('нет пояснения про личный кабинет');
      await p.goto(B + '/propis'); await p.waitForSelector('#propisView.open .tl-login'); await p.goto(B + '/');
      if (await p.isVisible('.sg-menu [data-open-view="propisView"]')) throw new Error('гость видит служебный инструмент в меню');
    });
    await step('Гость: язык одной кнопкой — весь первый экран на английском', async () => {
      await p.click('.lx-btn'); await p.click('.lx-menu [data-lang="en"]'); await p.waitForFunction(() => /Freight from China to Russia/.test(document.querySelector('.hx-h1').textContent));
      await p.waitForFunction(() => { const e = document.querySelector('.hx-panel'); return e && /Quote from invoice/.test(e.textContent) && /Track cargo/.test(e.textContent); });
      await p.click('.lx-btn'); await p.click('.lx-menu [data-lang="ru"]'); await p.waitForFunction(() => /из\sКитая/.test(document.querySelector('.hx-h1').textContent));
    });
    await step('Разделы — страницы: протяжка мышью и щелчок мимо не закрывают, «Назад» возвращает', async () => {
      await p.evaluate(() => window.__v3open('leadView'));
      const box = await (await p.$('#leadView .v3p-form')).boundingBox();
      await p.mouse.move(box.x + 30, box.y + 30); await p.mouse.down(); await p.mouse.move(8, box.y + 30); await p.mouse.up(); await p.waitForTimeout(200);
      if (!(await p.evaluate(() => document.getElementById('leadView').classList.contains('open')))) throw new Error('страница закрылась');
      await p.mouse.click(8, 300); await p.waitForTimeout(200);
      if (!(await p.evaluate(() => document.getElementById('leadView').classList.contains('open')))) throw new Error('щелчок мимо закрыл страницу');
      if (await p.isVisible('#leadView .view-close')) throw new Error('виден крестик — должна быть кнопка «Назад»');
      await p.click('#leadView .pg-back'); await p.waitForFunction(() => !document.getElementById('leadView').classList.contains('open'));
    });
    await step('Гость: заявка отправляется', async () => {
      await p.evaluate(() => window.__v3open('leadView'));
      await p.fill('#v3leadForm [name=name]', 'Тест UI'); await p.fill('#v3leadForm [name=contact]', '@ui_test');
      await p.check('#v3leadForm [name=consent]'); await p.click('#v3leadForm [type=submit]');
      await p.waitForSelector('#v3leadDone:not([hidden])'); await shot(p, '04_lead_done');
    });
    await step('Гость: заявка с инвойсом и упаковочным листом', async () => {
      await p.evaluate(() => window.__v3open('leadView')); await p.fill('#v3leadForm [name=name]', 'Документы UI'); await p.fill('#v3leadForm [name=contact]', '+7 900 000-00-00');
      await p.setInputFiles('#v3leadFiles', require('path').join(__dirname, 'fixtures', 'invoice.xlsx')); await p.waitForSelector('#v3leadFlist li');
      await p.check('#v3leadForm [name=consent]'); await p.click('#v3leadForm [type=submit]'); await p.waitForSelector('#v3leadDone:not([hidden])', { timeout: 20000 }); await shot(p, '04b_lead_docs');
    });
    await step('Гость: база знаний с источниками', async () => { await p.evaluate(() => window.__v3open('kbView')); await p.click('#kbBody [data-kbt=now]'); await p.waitForSelector('#kbBody .kb-n .kb-src a'); await p.click('#kbBody [data-kbt=pulse]'); await p.waitForSelector('#kbBody .kb-p.kb-risk'); await shot(p, '05a_kb'); await p.click('#kbBody [data-kbt=choose]'); await p.click('#kbBody [data-kbr="3"]'); await p.waitForSelector('#kbBody .kb-ans'); await p.click('#kbBody [data-kbt=docs]'); await p.check('#kbBody [data-kbd="0"]'); await p.waitForSelector('#kbBody .kb-dh b:has-text("1 /")'); await shot(p, '05b_kb_docs'); });
    await step('Гость: английская версия без русских надписей в меню', async () => { await p.evaluate(() => [...document.querySelectorAll('.lang')].find(x => x.dataset.lang === 'en').click()); await p.waitForTimeout(400); const t = await p.textContent('.v3-nav'); if (/[а-яё]/i.test(t)) throw new Error(t); await p.evaluate(() => [...document.querySelectorAll('.lang')].find(x => x.dataset.lang === 'ru').click()); await p.waitForTimeout(300); });
    await step('Гость: немецкий, французский и турецкий — главная, меню и гид без русских надписей', async () => {
      const want = { de: 'Von China nach Russland', fr: 'De la Chine à la Russie', tr: 'Çin’den Rusya’ya' };
      for (const l of ['de', 'fr', 'tr']) {
        await p.evaluate(x => [...document.querySelectorAll('.lang')].find(b => b.dataset.lang === x).click(), l); await p.waitForTimeout(500);
        const nav = await p.textContent('.v3-nav'); if (/[а-яё]/i.test(nav)) throw new Error(l + ' меню: ' + nav);
        const home = await p.evaluate(() => document.getElementById('homeView').textContent); if (!home.includes(want[l])) throw new Error(l + ' главная: ' + home.slice(0, 300));
        await p.evaluate(() => window.__v3open('kbView')); await p.waitForTimeout(500);
        const kb = await p.evaluate(() => document.getElementById('kbBody').innerText); const ru = (kb.match(/[А-Яа-яЁё][^\n]{0,40}/) || [])[0]; if (ru) throw new Error(l + ' гид: ' + ru);
      }
      await shot(p, '05c_lang_tr');
      await p.evaluate(() => [...document.querySelectorAll('.lang')].find(x => x.dataset.lang === 'ru').click()); await p.waitForTimeout(300);
    });
    await step('Гость: новости открываются', async () => { await p.evaluate(() => window.__iomaOpenView('news')); await p.waitForTimeout(1500); await shot(p, '05_news'); });

    let clientPw = '';
    const A = await ctx();
    await step('Админ: вход через форму', async () => {
      await A.p.click('.v3-loginbtn'); await A.p.fill('#v3loginForm [name=login]', 'admin'); await A.p.fill('#v3loginForm [name=password]', ADMIN_PASS);
      await A.p.click('#v3loginForm [type=submit]'); await A.p.waitForFunction(() => document.body.classList.contains('role-admin'), null, { timeout: 8000 });
    });
    await step('Шапка администратора и служебные поля калькулятора',async()=>{
      await headerRole(A.p,'admin');
      await A.p.evaluate(()=>__iomaOpenView('calculator'));
      await A.p.locator('#calcAdditional summary').click();
      if(!await A.p.isVisible('#forwarderBtn')||!await A.p.locator('#adminRateBreakdown').count())throw Error('Недоступны служебные поля');
      await A.p.keyboard.press('Escape');
      await A.p.evaluate(()=>__iomaCloseViews());
    });
    await step('Видео: верстка условий, назад к черновику, меню ВЭД и контраст новостей',async()=>{
      const q=await ctx({viewport:{width:1470,height:820}}), p=q.p;
      try {
        await p.route('**/api/news',r=>r.fulfill({json:{items:[{title:'Проверка новостей',description:'Текст новости для проверки кнопок.',date:new Date().toISOString(),source:'Test',post:'/article/sample',link:'https://example.com'}]}}));
        await p.evaluate(async pass=>{await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login:'admin',password:pass})})},ADMIN_PASS);
        await p.reload();await p.waitForFunction(()=>document.body.classList.contains('role-admin'));
        await navTo(p,'calculator');
        await p.fill('#fromCity','Шанхай');await p.fill('#toCity','Москва');
        await p.fill('#weight','15000');await p.locator('#calcAdditional summary').click();await p.fill('#pieces','1');
        for(const id of ['length','width','height'])await p.fill('#'+id,'100');
        await p.waitForFunction(()=>document.querySelector('#caAdvice').textContent.includes('Проверьте габариты'));
        for(const theme of ['light','dark']){
          await p.evaluate(t=>IOMA_THEME.set(t),theme);
          const layout=await p.locator('#incotermSelect').evaluate(v=>{const r=v.getBoundingClientRect();return {width:r.width,left:r.left,right:r.right,bottom:r.bottom,viewport:innerWidth};});
          if(layout.left<0||layout.right>layout.viewport||layout.width<80)throw Error(JSON.stringify(layout));
          if(await p.locator('#calculatorView button button,#calcTermsPopover').count())throw Error('Старый интерфейс');
          await p.waitForSelector('#calculatorView.open');await p.waitForURL('**/raschet');
          if(await p.inputValue('#weight')!=='15000'||await p.inputValue('#fromCity')!=='Шанхай')throw Error('Черновик потерян');
        }
        await p.evaluate(()=>__iomaCloseViews());await p.waitForURL('**/');
        await p.locator('.sg-btn').hover();await p.waitForSelector('.sg.open .sg-menu');
        const menu=await p.locator('.sg-menu').evaluate(e=>({w:e.clientWidth,sw:e.scrollWidth,right:e.getBoundingClientRect().right,viewport:innerWidth}));
        if(menu.sw>menu.w+1||menu.right>menu.viewport)throw Error(JSON.stringify(menu));
        // A mouse click can blur the trigger to null in Safari before the click arrives.
        await p.evaluate(()=>{const b=document.querySelector('.sg-btn'),item=document.querySelector('.sg-menu [data-open-view=customsView]');b.focus();item.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));b.blur();});
        await p.locator('.sg-menu [data-open-view=customsView] small').click();
        await p.waitForSelector('#customsView.open');await p.waitForURL('**/tnved');
        await p.evaluate(()=>__iomaOpenView('news'));await p.waitForSelector('#newsView .nw-go');
        for(const theme of ['light','dark']){
          await p.evaluate(t=>IOMA_THEME.set(t),theme);
          await p.mouse.move(10,10);await p.waitForTimeout(350);
          const wrong=await p.evaluate(()=>[...document.querySelectorAll('#newsView .nw-go')].flatMap(e=>{
            const css=getComputedStyle(e), lum=c=>(c.match(/[\d.]+/g)||[]).slice(0,3).map(x=>+x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((a,x,i)=>a+x*[.2126,.7152,.0722][i],0);
            const fg=css.webkitTextFillColor,bg=css.backgroundColor,a=lum(fg),b=lum(bg),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
            return ratio<4.5?[{fg,bg,ratio}]:[];
          }));
          if(wrong.length)throw Error('Неверный контраст: '+theme+' '+JSON.stringify(wrong));
        }
      }finally{await q.c.close();}
    });
    await step('Админ: раздел «Работа» — заявки гостя стали сделками', async () => {
      await navTo(A.p, 'workView'); await A.p.waitForSelector('#crmInbox [data-x=open]'); await shot(A.p, '06_admin_inbox');
    });
    await step('QA: изолированные вкладки CRM и прямое открытие Книги знаний',async()=>{
      const p=A.p;
      await p.setViewportSize({width:1470,height:900});
      for(const tab of ['clients','ships','quotes','analytics','settings','tasks','deals','inbox']){
        await p.click('#workView .cx-nav [data-tab='+tab+']');
        const visible=await p.evaluate(()=>[...document.querySelectorAll('#workView .cx-main > .v3p-tab')].filter(el=>getComputedStyle(el).display!=='none').map(el=>el.dataset.pane));
        const expected=tab==='settings'?'company':tab;
        if(visible.length!==1||visible[0]!==expected)throw Error(tab+' '+JSON.stringify(visible));
      }
      await p.click('#workView .cx-nav [data-tab=knowledge]');
      await p.waitForSelector('#knowledgeBook[open]');
      await p.click('#knowledgeBook .book-close');
      await p.click('#workView .cx-nav [data-tab=inbox]');
      await p.waitForSelector('#crmInbox [data-x=open]');
      await p.setViewportSize({width:1350,height:860});
    });
    await step('Админ: карточка сделки — файл из заявки, заметка, этап', async () => {
      await A.p.fill('#crmInbox [data-x=q]', 'Документы UI'); await A.p.waitForSelector('#crmInbox [data-x=open]:has-text("Документы UI")', { timeout: 8000 });
      await A.p.click('#crmInbox [data-x=open]:has-text("Документы UI")'); await A.p.waitForSelector('#crmDeal .cx-deal'); await shot(A.p, '06b_deal_card');
      await A.p.click('#crmDeal [data-t=files]'); await A.p.waitForSelector('#crmDeal .cx-fi');
      await A.p.click('#crmDeal [data-t=act]'); await A.p.fill('#crmDeal .cx-add [data-a=text]', 'Позвонил, клиент ждёт КП'); await A.p.click('#crmDeal .cx-add [type=submit]'); await A.p.waitForSelector('#crmDeal .cx-act:has-text("клиент ждёт КП")');
      await A.p.selectOption('#crmDeal .cx-stagesel', 'Расчёт'); await A.p.waitForSelector('#crmDeal .cx-hist:has-text("Расчёт")'); await shot(A.p, '06c_deal_saved');
    });
    await step('Админ: задачи, калькулятор ВЭД и коды ТН ВЭД', async () => {
      await A.p.click('#workView .cx-nav [data-tab=tasks]'); await A.p.waitForSelector('#cxTasks .cx-search', { timeout: 8000 });
      await A.p.click('#workView .cx-nav [data-tab=ved]'); await A.p.click('#cxVed [data-c=create][data-t=our_contract]'); await A.p.waitForSelector('#cxVed .cv-layout');
      await A.p.fill('#cxVed [data-k=invoice_amount]', '10000'); await A.p.waitForFunction(() => { const b = document.querySelector('#cxVed .cv-total b'); return b && /[1-9]/.test(b.textContent); }, null, { timeout: 6000 }); await shot(A.p, '06e_ved_calc');
      await A.p.waitForSelector('#cxVed [data-v-edit]');
      if (await A.p.isVisible('#cxVed [data-vs]')) throw new Error('постоянные параметры открыты для редактирования без карандаша');
      await A.p.click('#cxVed [data-v-edit]'); await A.p.waitForSelector('#cxVed [data-vs]:not([hidden])');
      await A.p.click('#cxVed [data-v-cancel]'); await A.p.waitForFunction(() => document.querySelector('#cxVed [data-vs]') && document.querySelector('#cxVed [data-vs]').hidden);
      // расчёт контракта по рабочей таблице: условия, итог вверх до юаня, текст КП без маржи
      await A.p.selectOption('#cxVed [data-d=payment]', 'bank'); await A.p.waitForFunction(() => /по внутреннему курсу банка/.test(document.querySelector('#cxVed [data-r=result]').textContent), null, { timeout: 6000 });
      await A.p.click('#cxVed [data-c=kp]'); await A.p.waitForSelector('.cx-modal .kp'); const kp = await A.p.textContent('.cx-modal .kp');
      if (!/Стоимость контракта/.test(kp) || !/по курсу ЦБ/.test(kp) || !/В стоимость включено/i.test(kp) || /Маржа|налог/i.test(kp)) throw new Error('КП: ' + kp.slice(0, 200));
      await shot(A.p, '06e2_kp'); await A.p.keyboard.press('Escape');
      await A.p.click('#workView .cx-nav [data-tab=tnved]'); await A.p.waitForSelector('#cxTnved [data-tq]'); await shot(A.p, '06f_tnved');
      // ставки агентов в сделке: ориентир по прайсу и окно запроса
      await A.p.click('#workView .cx-nav [data-tab=inbox]'); await A.p.click('#crmInbox [data-x=open]:has-text("Документы UI")'); await A.p.waitForSelector('#crmDeal .cx-deal');
      await A.p.click('#crmDeal [data-t=rates]'); await A.p.waitForSelector('#crmDeal [data-r=ask]'); await A.p.click('#crmDeal [data-r=ask]'); await A.p.waitForSelector('.cx-asks .cx-ag'); await shot(A.p, '06g_rates_ask'); await A.p.keyboard.press('Escape');
      await A.p.click('#crmDeal [data-r=base]'); await A.p.waitForSelector('.cx-ov [data-add]');
      await A.p.click('.cx-ov [data-add]'); await A.p.waitForSelector('.cx-ov .cx-modal [data-k=company]');
      const addModal = A.p.locator('.cx-ov').last();
      await addModal.locator('[data-k=company]').fill('IOMA UI Test Agent'); await addModal.locator('[data-k=contact]').fill('Test Contact');
      await addModal.locator('[data-k=email]').fill('ui-agent@ioma-test.example'); await addModal.locator('[data-go]').click();
      await A.p.waitForSelector('.cx-ov .cx-agents .cx-tr:has-text("IOMA UI Test Agent")');
      const agentRow = A.p.locator('.cx-ov .cx-agents .cx-tr').filter({ hasText: 'IOMA UI Test Agent' }).last();
      await agentRow.locator('[data-edit]').click(); const editModal = A.p.locator('.cx-ov').last();
      await editModal.locator('[data-k=contact]').fill('Edited Contact'); await editModal.locator('[data-go]').click();
      await A.p.waitForSelector('.cx-ov .cx-agents .cx-tr:has-text("Edited Contact")'); await A.p.keyboard.press('Escape');
    });
    await step('Админ: база клиентов с сортировкой', async () => {
      await A.p.click('#workView .cx-nav [data-tab=clients]'); await A.p.waitForSelector('#crmClients [data-cli]'); await A.p.selectOption('#crmCliSort', 'frequency'); await A.p.waitForTimeout(400); await shot(A.p, '06d_clients');
    });
    await step('Админ: создаёт клиента', async () => {
      await A.p.click('#workView .cx-nav [data-tab=clients]'); await A.p.click('.crm-access summary'); await A.p.fill('#v3clientForm [name=email]', 'ui@ci.test'); await A.p.fill('#v3clientForm [name=name]', 'Клиент UI');
      await A.p.click('#v3clientForm [type=submit]'); await A.p.waitForSelector('#v3clientOk code'); clientPw = await A.p.textContent('#v3clientOk code');
    });
    await step('Админ: создаёт груз', async () => {
      await A.p.click('#workView .cx-nav [data-tab=ships]'); await A.p.click('#v3shipNew > summary'); await A.p.selectOption('#v3shipClient', { label: 'Клиент UI' });
      await A.p.fill('#v3shipForm [name=from]', 'Шанхай'); await A.p.fill('#v3shipForm [name=to]', 'Москва'); await A.p.fill('#v3shipForm [name=costs]', 'Фрахт; 2450; USD');
      await A.p.click('#v3shipForm [type=submit]'); await A.p.waitForSelector('#v3shipsList .v3p-ship'); await shot(A.p, '07_admin_ships');
    });
    await step('Админ: этап груза на полосе — склад, граница, город по России', async () => {
      const id = await A.p.getAttribute('#v3shipsList .v3p-ship', 'data-id'); const F = `.trk-form[data-ship="${id}"]`;
      await A.p.click(`#v3shipsList [data-setstage="border"][data-ship="${id}"]`); await A.p.fill(F + ' [data-f=crossing]', 'Забайкальск');
      await A.p.click(`[data-trksave="${id}"]`); await A.p.waitForSelector('#v3shipsList .trk-stops li.cur:has-text("Забайкальск")');
      await A.p.selectOption(F + ' [data-f=stage]', 'ru'); await A.p.fill(F + ' [data-f=nowCity]', 'Новосибирск'); await A.p.click(`[data-trksave="${id}"]`);
      await A.p.waitForSelector('#v3shipsList .trk-stops li.cur:has-text("Новосибирск")'); await shot(A.p, '07b_admin_track');
    });
    await step('Админ: журнал — все расчёты и заявки отдельными строками', async () => {
      await A.p.click('#workView .cx-nav [data-tab=settings]'); await A.p.click('#cxSetBar [data-sub=journal]'); await A.p.waitForSelector('#jrnBox table.jrn tbody tr', { timeout: 8000 });
      const types = await A.p.$$eval('#jrnBox td.ty', els => els.map(e => e.textContent)); if (!types.some(t => /Расчёт/.test(t)) || !types.some(t => /Заявка/.test(t))) throw new Error('в журнале нет расчётов или заявок: ' + types.slice(0, 8).join(', '));
      await A.p.setViewportSize({width:1470,height:900});
      const wrap=await A.p.locator('#jrnBox .jrn-wrap').evaluate(el=>{const table=el.querySelector('table');const old=table.getAttribute('style');table.style.setProperty('min-width','2390px','important');const result={width:el.clientWidth,scroll:el.scrollWidth,parent:el.parentElement.clientWidth,overflow:getComputedStyle(el).overflowX};if(old===null)table.removeAttribute('style');else table.setAttribute('style',old);return result;});
      if(wrap.width>wrap.parent+1||wrap.scroll<=wrap.width||!['auto','scroll'].includes(wrap.overflow))throw Error(JSON.stringify(wrap));
      await A.p.setViewportSize({width:1350,height:860});
      await shot(A.p, '07c_admin_journal');
    });
    await step('Админ: робот-помощник — правка текста сайта видна гостю и отменяется', async () => {
      await A.p.waitForSelector('.rb-btn:not([hidden])'); await A.p.click('.rb-btn'); await A.p.waitForSelector('.rb-panel:not([hidden])');
      await A.p.fill('.rb-in textarea', 'Замени «Доставка грузов» на «Перевозка грузов с документами»'); await A.p.click('.rb-send');
      await A.p.waitForSelector('.rb-card[data-kind=text] [data-go]', { timeout: 8000 });
      if(!await A.p.isVisible('.rb-card[data-kind=text] [data-no]'))throw Error('Нет отмены предпросмотра');
      await A.p.click('.rb-card[data-kind=text] [data-go]'); await A.p.waitForSelector('.rb-card[data-kind=text].done', { timeout: 8000 }); await shot(A.p, '08b_admin_robot');

      await A.p.click('.rb-memory-open'); await A.p.waitForSelector('.rb-memory .rb-mem-ai');
      const memTitle = 'CI memory ' + Date.now(), memContent = 'Проверка сохранения, утверждения, редакции и истории версий.';
      await A.p.fill('[data-mem-title]', memTitle); await A.p.fill('[data-mem-content]', memContent);
      await A.p.selectOption('[data-mem-type]', 'template'); await A.p.selectOption('[data-mem-visibility]', 'owner');
      await A.p.click('[data-memory-create]'); await A.p.waitForSelector('.rb-mem-item:has-text("' + memTitle + '")');
      let memCard = A.p.locator('[data-memory-card]').filter({ hasText: memTitle });
      await memCard.locator('[data-memory-action=approve]').click(); await A.p.waitForSelector('[data-memory-card]:has-text("' + memTitle + '") .rb-mem-status.approved');
      memCard = A.p.locator('[data-memory-card]').filter({ hasText: memTitle });
      const memId = await memCard.getAttribute('data-memory-id');
      await memCard.locator('[data-memory-action=edit]').click();
      memCard = A.p.locator('[data-memory-card][data-memory-id="' + memId + '"]');
      await memCard.locator('[data-mem-edit-content]').fill('Обновлённый текст, применяется только после повторного утверждения.');
      await memCard.locator('[data-memory-action=revise]').click(); await A.p.waitForSelector('[data-memory-card]:has-text("' + memTitle + '") .rb-mem-status.draft');
      memCard = A.p.locator('[data-memory-card]').filter({ hasText: memTitle });
      await memCard.locator('[data-memory-action=approve]').click(); await A.p.waitForSelector('[data-memory-card]:has-text("' + memTitle + '") .rb-mem-status.approved');
      memCard = A.p.locator('[data-memory-card]').filter({ hasText: memTitle });
      if (!(await memCard.locator('.rb-mem-history').count())) throw new Error('нет истории версий');
      await memCard.locator('[data-memory-action=archive]').click(); await A.p.waitForSelector('[data-memory-card]:has-text("' + memTitle + '") .rb-mem-status.archived');
      await A.p.click('[data-memory-refresh]');

      await p.goto(B + '/', { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => /Перевозка грузов с документами/.test(document.querySelector('.hx-h1').innerText), null, { timeout: 8000 });
      // робот теперь есть и у гостей (ИИ-логист: расчёт по инвойсу) — правки сайта ему недоступны (проверяется в e2e)
      const t = await A.p.evaluate(() => fetch('/api/robot').then(r => r.json())); for (const x of t.texts) await A.p.evaluate(id => fetch('/api/robot/texts/' + id, { method: 'DELETE' }), x.id);
      await A.p.click('.rb-x');
    });
    await step('Админ: инструменты — влезет ли груз, объём, сумма прописью, без прокрутки страницы', async () => {
      const p = A.p;
      await p.goto(B + '/vlezet'); await p.waitForSelector('#fitView.open .tl-go');
      await p.fill('#fitView [data-k="l"]', '300'); await p.fill('#fitView [data-k="w"]', '200'); await p.fill('#fitView [data-k="h"]', '275'); await p.fill('#fitView [data-k="kg"]', '5000'); await p.fill('#fitView [data-k="q"]', '1');
      await p.click('#fitView .tl-go'); await p.waitForSelector('#fitView .tl-verdict');
      const fit = await p.textContent('#fitView .tl-out'); if (!/Open Top|Flat Rack/.test(fit) || !/Мега|мега/.test(fit)) throw new Error('влезет ли: ' + fit.slice(0, 200));
      await shot(p, '03d_fit');
      await p.goto(B + '/propis'); await p.waitForSelector('#propisView .tl-res-row'); await p.fill('#propisView [data-p="sum"]', '1000'); await p.selectOption('#propisView [data-p="c"]', 'gen');
      await p.waitForFunction(() => /одной тысячи рублей/i.test(document.querySelector('#propisView .tl-out').textContent));
      await p.goto(B + '/obem'); await p.waitForSelector('#volumeView .tl-item'); await p.fill('#volumeView .tl-item [data-k="l"]', '60'); await p.fill('#volumeView .tl-item [data-k="w"]', '40'); await p.fill('#volumeView .tl-item [data-k="h"]', '40'); await p.waitForSelector('#volumeView .tl-big');
      const sc = await p.evaluate(() => document.scrollingElement.scrollHeight - innerHeight); if (sc > 4) throw new Error('страница «Объём груза» прокручивается на ' + sc + ' px');
      await p.goto(B + '/');
      for (const id of ['trackView', 'terminalView', 'phoneView']) { await p.evaluate(() => window.__iomaCloseViews()); await p.click('.sg-btn >> text=Инструменты ВЭД').catch(() => {}); await p.evaluate(v => document.querySelector('.sg-menu [data-open-view="' + v + '"], .v3-nav [data-open-view="' + v + '"]').click(), id); await p.waitForSelector('#' + id + '.open .tl-go'); }
      await p.evaluate(() => window.__iomaCloseViews());
    });
    await step('Админ: трекинг B/L и вагона, подробный гид ЭТРН', async () => {
      const p = A.p;
      await p.evaluate(() => window.__v3open('trackView')); await p.waitForSelector('#trackView .tl-go');
      // трекинг: B/L и вагон — запрос уходит, страница показывает ответ (живые данные зависят от источника)
      const out0 = await p.textContent('#trackView .tl-out');
      await p.click('#trackView [data-t=bl]'); await p.fill('#trackView [data-k=no]', 'MAEU1234567'); await p.click('#trackView .tl-go');
      await p.waitForFunction(t => { const o = document.querySelector('#trackView .tl-out'); return o && o.textContent.trim() && o.textContent !== t; }, out0, { timeout: 15000 });
      const out1 = await p.textContent('#trackView .tl-out');
      await p.click('#trackView [data-t=wagon]'); await p.fill('#trackView [data-k=no]', '12345678'); await p.click('#trackView .tl-go');
      await p.waitForFunction(t => { const o = document.querySelector('#trackView .tl-out'); return o && o.textContent.trim() && o.textContent !== t; }, out1, { timeout: 15000 });
      await p.evaluate(() => window.__v3open('etrnView')); await p.waitForSelector('#etrnView .ea');
      if (!/ЭТрН/.test(await p.textContent('#etrnRoot'))) throw new Error('помощник ЭТрН не открылся');
      await shot(p, '08c_etrn_guide');
    });
    await step('Админ: профиль и вложенные настройки не переключают страницу',async()=>{
      const p=A.p;
      await p.evaluate(()=>IOMA_ROMAN.command('Открой сделки',{reply(){},close(){}},false));
      await p.waitForSelector('#workView.open #crmList');const url=p.url();
      await p.click('.v3-acc');await p.waitForSelector('#accountPanel[open] [data-am=settings]');
      await shot(p,'08a_admin_hub');
      await p.click('[data-am=settings]');await p.click('[data-am=book]');
      await p.waitForSelector('.book-pages article');
      await p.fill('#knowledgeBook input[type=search]','Тангу');
      if(!(await p.innerText('.book-pages')).includes('Тяньцзинь'))throw Error('Нет пункта и региона');
      await p.click('.book-index [data-chapter="2"]');
      if(!(await p.innerText('.book-pages')).includes('ТН ВЭД'))throw Error('Нет главы с методологией');
      await p.click('.book-index [data-chapter="3"]');
      await p.click('#knowledgeBook .book-section-head button');
      await p.fill('#knowledgeBook [name=term]','UI-ТЕРМИН');
      await p.fill('#knowledgeBook [name=definition]','Проверка интерфейса');
      await p.fill('#knowledgeBook [name=procedure]','Сверить документы');
      await p.fill('#knowledgeBook [name=cost]','Не установлена');
      await p.fill('#knowledgeBook [name=codes]','987654');
      await p.click('#knowledgeBook .book-form button[type=submit]');
      await p.getByRole('button',{name:'Подтвердить и сохранить'}).click();
      await p.waitForFunction(()=>document.querySelector('#knowledgeBook .book-notice').textContent.includes('Сохранено'));
      await p.fill('#knowledgeBook input[type=search]','UI-ТЕРМИН');
      if(!(await p.innerText('.book-pages')).includes('Проверка интерфейса'))throw Error('Термин не сохранился');
      const viewport=p.viewportSize();
      for(const theme of ['dark','light']){
        await p.evaluate(theme=>IOMA_THEME.set(theme),theme);
        for(const width of [1366,390]){
          await p.setViewportSize({width,height:width===390?844:900});
          if(await p.locator('#knowledgeBook').evaluate(el=>el.getBoundingClientRect().width<innerWidth*.85||el.scrollWidth>el.clientWidth+2))throw Error('Книга знаний обрезана');
          await shot(p,'book_'+theme+'_'+width);
        }
      }
      await p.setViewportSize(viewport);await p.evaluate(()=>IOMA_THEME.set('dark'));
      await p.click('#knowledgeBook .book-close');await p.waitForSelector('#accountPanel[open]');
      await p.click('[data-am=close]');await p.evaluate(()=>IOMA_ROBOT.open());
      await p.fill('#romanPanel textarea','Что значит код ТН ВЭД 9876543210?');
      await p.press('#romanPanel textarea','Enter');
      await p.waitForSelector('#romanPanel .rb-log :text("Проверка интерфейса")');
      await p.click('#romanPanel .rb-x');await p.evaluate(()=>IOMA_ACC.open('settings'));await p.waitForSelector('#accountPanel[open]');

      await p.click('[data-am=pw]');
      await p.waitForSelector('#accountPanel [data-pwk-rep]');
      if(await p.locator('#accountPanel').evaluate(el=>el.scrollWidth>el.clientWidth+1))throw Error('Форма пароля обрезана');
      await shot(p,'08_admin_settings');await p.keyboard.press('Escape');
      await p.click('[data-am=mfa]');await p.waitForSelector('#accountPanel[data-page=mfa] :is(input[type=password],p[role=status]:not(:empty))');
      if(await p.isVisible('.studio[open]'))throw Error('Второй диалог 2FA');
      await p.click('[data-am=back]');
      await p.click('[data-am=company]');await p.waitForSelector('#accountPanel [name=site]');
      await p.fill('#accountPanel [name=site]','https://example.org');await p.click('[data-am=back]');await p.click('[data-stay]');
      if(await p.inputValue('#accountPanel [name=site]')!=='https://example.org')throw Error('Утерян черновик компании');
      await p.click('[data-am=back]');await p.click('[data-discard]');await p.click('[data-am=look]');
      await p.click('[data-am=light]');await p.click('[data-am=waves]');
      if(!await p.evaluate(()=>IOMA_THEME.current()==='light'&&!IOMA_WAVES.enabled()))throw Error('Тема или волны');
      await p.click('[data-am=waves]');await p.click('[data-am=dark]');await p.click('[data-am=close]');
      if(p.url()!==url||await p.isVisible('#accountPanel'))throw Error('Переход при настройке аккаунта');
    });

    const C = await ctx();
    await step('Клиент: вход', async () => {
      await C.p.click('.v3-loginbtn'); await C.p.fill('#v3loginForm [name=login]', 'ui@ci.test'); await C.p.fill('#v3loginForm [name=password]', clientPw);
      await C.p.click('#v3loginForm [type=submit]'); await C.p.waitForFunction(() => document.body.classList.contains('role-client'), null, { timeout: 8000 });
    });
    await step('Шапка клиента и закрытые служебные поля калькулятора',async()=>{
      await headerRole(C.p,'client');
      await C.p.evaluate(()=>__iomaOpenView('calculator'));
      await C.p.locator('#calcAdditional summary').click();
      if(await C.p.isVisible('#forwarderBtn')||await C.p.locator('#adminRateBreakdown').count())throw Error('Видны служебные поля');
      await C.p.keyboard.press('Escape');
      await C.p.evaluate(()=>__iomaCloseViews());
    });
    await step('Клиент: Роман открывает только свои грузы и отказывает в доступе к сделкам',async()=>{
      const page=C.p;
      await page.evaluate(()=>IOMA_ROMAN.command('Покажи мои грузы',{reply(){},close(){}},false));
      await page.waitForSelector('#cabinetView.open');
      const denied=await page.evaluate(()=>{
        let text='';IOMA_ROMAN.command('Открой сделки',{reply:s=>text=s,close(){}},false);return text;
      });
      if(!denied.includes('администратору')||await page.isVisible('#workView'))throw Error(denied);
    });
    await step('Клиент: «Мои грузы»', async () => { await navTo(C.p, 'hubView'); await C.p.click('#accountPanel [data-am=ships]'); await C.p.waitForSelector('#v3cabList .v3p-ship'); await shot(C.p, '09_client_cabinet'); });
    await step('Клиент: расчёт сохраняется как КП автоматически', async () => {
      await C.p.evaluate(() => window.__iomaOpenView('calculator')); await C.p.fill('#fromCity', 'Shanghai'); await C.p.fill('#toCity', 'Москва'); await C.p.fill('#weight', '300');
      if(!await C.p.locator('#calcAdditional[open]').count())await C.p.locator('#calcAdditional summary').click();await C.p.fill('#length', '600'); await C.p.fill('#width', '400'); await C.p.fill('#height', '400');
      await C.p.waitForTimeout(1200); await C.p.keyboard.press('Escape'); await C.p.click('#calculate'); await C.p.waitForSelector('.v3p-saved', { timeout: 8000 }); await shot(C.p, '10_client_calc_saved');
      await C.p.evaluate(() => window.__v3open('cabinetView')); await C.p.click('#v3cabTabs [data-ctab=quotes]'); await C.p.waitForSelector('#v3cabQuotes .v3p-qrow'); await shot(C.p, '11_client_quotes');
    });
    await step('Клиент: настройки — профиль с датой рождения и смена пароля', async () => {
      await C.p.click('.v3-acc'); await C.p.click('[data-am=settings]');
      if(await C.p.locator('[data-am=book]').count())throw Error('Клиенту показан справочник');
      await C.p.click('[data-am=profile]');
      await C.p.waitForSelector('#accountPanel [data-f=profile] [name=name]'); await C.p.fill('#accountPanel [name=birthday]', '1990-05-17');
      await C.p.click('#accountPanel [data-f=profile] [type=submit]'); await C.p.waitForSelector('#accountPanel .ac-msg:has-text("Сохранено")');
      await C.p.click('[data-am=back]');await C.p.click('[data-am=pw]'); await C.p.fill('#accountPanel [data-f=pw] [name=current]', clientPw); await C.p.fill('#accountPanel [data-f=pw] [name=next]', 'ui-new-pass-1'); await C.p.fill('#accountPanel [data-f=pw] [data-pwk-rep]', 'ui-new-pass-1');
      await C.p.click('#accountPanel [data-f=pw] [type=submit]'); await C.p.waitForSelector('#accountPanel .ac-msg:has-text("Пароль изменён")'); await shot(C.p, '12_client_account');
    });
    const Rg = await ctx();
    await step('Новый клиент сам создаёт кабинет и попадает в «Мои грузы»', async () => {
      await Rg.p.click('.v3-loginbtn'); await Rg.p.click('#v3regBtn'); await Rg.p.fill('#v3regForm [name=name]', 'Анна Новая'); await Rg.p.fill('#v3regForm [name=email]', 'new-ui@ci.test');
      await Rg.p.fill('#v3regForm [name=password]', 'new-ui-pass-1'); await Rg.p.fill('#v3regForm [data-pwk-rep]', 'new-ui-pass-1'); await Rg.p.click('#v3regForm .v3p-eye'); await shot(Rg.p, '12b_register');
      await Rg.p.click('#v3regForm [type=submit]'); await Rg.p.waitForFunction(() => document.body.classList.contains('role-client'), null, { timeout: 8000 });
      await Rg.p.waitForSelector('#cabinetView.open', { timeout: 6000 }); await shot(Rg.p, '12c_new_cabinet');
    });
    const M = await ctx({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await step('Телефон: главная', async () => { await M.p.waitForSelector('.hx'); await shot(M.p, '13_mobile_home'); });
    await step('Телефон: длинные названия городов остаются читаемыми',async()=>{
      const page=M.p;
      await page.evaluate(()=>document.fonts.ready);
      for(const width of [320,390,768,1024,1366]){
        await page.setViewportSize({width,height:780});
        const split=await page.evaluate(()=>{
          const names=[];
          for(const [from,to] of [['Гуанчжоу','Москва'],['Шэньчжэнь','Екатеринбург'],['Тяньцзинь','Владивосток']]){
            window.IOMA_PLANNER.update({from,to});
            for(const el of document.querySelectorAll('#rtQuote [data-city] strong')){
              if(el.scrollWidth>el.clientWidth+1||el.offsetHeight>parseFloat(getComputedStyle(el).lineHeight)*1.2)names.push(el.textContent);
            }
          }
          return names;
        });
        if(split.length)throw Error(width+'px — '+split.join(', '));
      }
      await page.setViewportSize({width:390,height:844});
      await page.evaluate(()=>window.IOMA_PLANNER.update({from:'Шанхай',to:'Москва'}));
    });
    await step('Телефон: новости и гид', async () => { await M.p.evaluate(() => window.__iomaOpenView('news')); await M.p.waitForTimeout(1200); await shot(M.p, '14_mobile_news'); await M.p.evaluate(() => window.__v3open('kbView')); await M.p.waitForSelector('#kbBody .kb-pulse'); await shot(M.p, '15_mobile_kb'); });
    await step('Нет ошибок JavaScript на страницах', async () => { if (errors.length) throw new Error(errors.slice(0, 3).join(' | ')); });
  } finally {
    await browser.close(); srv.proc.kill();
    console.log('\nПроверка в браузере:\n' + results.join('\n') + `\n\nИтого: ${results.length - failed} ок, ${failed} ошибок. Скриншоты: test-output/`);
    if (failed) { console.log('\nЛог сервера:\n' + srv.log()); process.exit(1); }
  }
})().catch(e => { console.error(e); process.exit(1); });
