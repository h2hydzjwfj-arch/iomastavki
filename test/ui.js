'use strict';
// Проверка в настоящем браузере: гость → расчёт → КП → заявка; админ → клиент и груз; клиент → кабинет.
const fs = require('fs'); const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const { startServer, ADMIN_PASS, navTo } = require('./helpers');
const OUT = path.join(__dirname, '..', 'test-output'); fs.mkdirSync(OUT, { recursive: true });
const results = []; let failed = 0; const assetErrors = [];
async function step(name, fn) { try { await fn(); results.push('✅ ' + name); } catch (e) { failed++; results.push('❌ ' + name + ' — ' + String(e.message).split('\n').slice(0, 3).join(' | ')); try { for (const pg of (global.__pages || [])) await pg.screenshot({ path: require('path').join('test-output', 'FAIL_' + (++global.__fc || (global.__fc = 1)) + '.png') }); } catch {} } }

(async () => {
  const srv = await startServer(Number(process.env.UI_PORT || 3998)); const B = srv.base;
  const browser = await chromium.launch();
  const errors = [];
  async function ctx(opts = {}) {
    const c = await browser.newContext({ viewport: { width: 1350, height: 860 }, bypassCSP: true, ...opts }) // CSP проверяется отдельно (security-a); здесь — функции, а проверки Playwright по строке требуют eval;
    const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('response', r => { const type = r.request().resourceType(); if ((type === 'script' || type === 'stylesheet') && r.status() >= 400) assetErrors.push(r.status() + ' ' + r.url()); });
    await p.goto(B + '/', { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => /role-/.test(document.body.className));
    global.__pages = [p]; return { c, p };
  }
  const shot = (p, n) => p.screenshot({ path: path.join(OUT, n + '.png') });
  try {
    const { p } = await ctx();
    await step('Гость: оформление главной загружено из референса', async () => {
      const v = await p.evaluate(async () => {
        const response = await fetch('/design-system-2026.css?v=3', { cache: 'no-store' });
        const css = await response.text();
        const root = getComputedStyle(document.documentElement);
        const home = document.querySelector('#homeView');
        return {
          status: response.status,
          referenceMarker: css.includes('based on the owner\'s reference'),
          backgroundToken: root.getPropertyValue('--ioma-bg').trim().toLowerCase(),
          accentToken: root.getPropertyValue('--ioma-accent').trim().toLowerCase(),
          primaryToken: root.getPropertyValue('--ioma-primary').trim().toLowerCase(),
          homeBackground: getComputedStyle(home).backgroundImage,
          panelBackground: getComputedStyle(document.querySelector('#hx .hx-panel')).backgroundColor,
          bodyClass: document.body.className,
          loginButton: getComputedStyle(document.querySelector('.v3-loginbtn')).backgroundColor,
          trackingButton: getComputedStyle(document.querySelector('#hx .hx-track .hx-btn')).backgroundColor,
          calculatorButton: getComputedStyle(document.querySelector('#calculate')).backgroundColor
        };
      });
      if (v.status !== 200 || !v.referenceMarker) throw new Error('design-system-2026.css не загружен: ' + JSON.stringify(v));
      if (v.backgroundToken !== '#eaf0f6') throw new Error('Неверный фоновый токен: ' + JSON.stringify(v));
      if (v.accentToken !== '#00cbb1') throw new Error('Неверный бирюзовый акцент: ' + JSON.stringify(v));
      if (v.primaryToken !== '#11182d') throw new Error('Неверная тёмная основа кнопок: ' + JSON.stringify(v));
      if (!v.homeBackground.includes('237, 242, 247')) throw new Error('Голубовато-серый фон главной не применён: ' + JSON.stringify(v));
      if (v.panelBackground !== 'rgb(255, 255, 255)') throw new Error('Карточка справа не белая: ' + JSON.stringify(v));
      if (v.loginButton !== 'rgb(17, 24, 45)') throw new Error('Кнопка входа не тёмно-синяя: ' + JSON.stringify(v));
      if (v.trackingButton !== 'rgb(17, 24, 45)') throw new Error('Кнопка отслеживания не тёмно-синяя: ' + JSON.stringify(v));
      if (v.calculatorButton !== 'rgb(17, 24, 45)') throw new Error('Кнопка калькулятора не тёмно-синяя: ' + JSON.stringify(v));
    });
    await step('Гость: главная и меню без закрытых разделов', async () => {
      await p.waitForSelector('.hx'); await shot(p, '01_guest_home');
      if (await p.locator('script[src*="geo-asia.js"]').count()) throw new Error('неиспользуемый geo-asia.js загружается на главной');
      if (await p.isVisible('.v3-nav [data-open-view=workView]')) throw new Error('видно «Работа»');
      if (await p.isVisible('.v3-nav [data-open-view=forwarders]')) throw new Error('видно «Экспедиторы»');
    });
    await step('Гость: расчёт ставки', async () => {
      await navTo(p, 'calculator');
      await p.fill('#fromCity', 'Shanghai'); await p.fill('#toCity', 'Москва'); await p.fill('#weight', '1200');
      await p.fill('#length', '1200'); await p.fill('#width', '800'); await p.fill('#height', '1000'); // без габаритов сайт не считает — так задумано
      await p.waitForTimeout(1200); await p.keyboard.press('Escape'); await p.click('.v3c-chips [data-m=rail]'); await p.click('#calculate');
      await p.waitForSelector('#result .result-price:not(.muted)', { timeout: 8000 });
      const actionWidths = await p.locator('#result .result-price-window :is(.v3p-cta,.v3p-savebtn)').evaluateAll(es => es.map(e => {
        const r = e.getBoundingClientRect(), p = e.closest('.v3c-main'), pr = p && p.getBoundingClientRect(), s = getComputedStyle(e);
        return { text: e.textContent.trim(), client: e.clientWidth, scroll: e.scrollWidth, left: r.left, right: r.right, parentLeft: pr && pr.left, parentRight: pr && pr.right, whiteSpace: s.whiteSpace, width: s.width };
      }));
      if (actionWidths.length < 2 || actionWidths.some(x => x.scroll > x.client + 1 || x.right > x.parentRight + 1 || x.left < x.parentLeft - 1 || x.whiteSpace !== 'normal')) throw new Error('кнопки результата обрезают текст или выходят за карточку: ' + JSON.stringify(actionWidths));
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
    await step('Гость: главная — один экран без прокрутки; направления сменяются; быстрое отслеживание открывает страницу', async () => {
      await p.evaluate(() => window.__iomaCloseViews()); await p.waitForSelector('.hx-panel [data-hx-drop]');
      const over = await p.evaluate(() => document.documentElement.scrollHeight - innerHeight); if (over > 2) throw new Error('главная прокручивается на ' + over + ' px');
      await p.click('.hx-pick [data-hx="buy"]'); await p.waitForFunction(() => /Купим, оплатим/.test(document.querySelector('.hx-h1').textContent));
      await p.click('.hx-pick [data-hx="cn"]'); await p.waitForFunction(() => /Из Китая/.test(document.querySelector('.hx-h1').textContent));
      await shot(p, '03b_home');
      await p.fill('[data-hx-track] input', 'MSKU1234565'); await p.click('[data-hx-track] button'); await p.waitForSelector('#trackView.open');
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
      await p.click('.lx-btn'); await p.click('.lx-menu [data-lang="en"]'); await p.waitForFunction(() => /From China to Russia/.test(document.querySelector('.hx-h1').textContent));
      await p.waitForFunction(() => { const e = document.querySelector('.hx-panel'); return e && /Quote from invoice/.test(e.textContent) && /Track cargo/.test(e.textContent); });
      await p.click('.lx-btn'); await p.click('.lx-menu [data-lang="ru"]'); await p.waitForFunction(() => /Из Китая/.test(document.querySelector('.hx-h1').textContent));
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
      await A.p.click('#v3loginForm [type=submit]'); await A.p.waitForFunction(() => document.body && document.body.classList.contains('role-admin'), null, { timeout: 8000 });
    });
    await step('Админ: раздел «Работа» — заявки гостя стали сделками', async () => {
      await navTo(A.p, 'workView'); await A.p.waitForSelector('#crmInbox [data-x=open]'); await shot(A.p, '06_admin_inbox');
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
      await shot(A.p, '07c_admin_journal');
    });
    await step('Админ: робот-помощник — правка текста сайта видна гостю и отменяется', async () => {
      await A.p.waitForSelector('.rb-btn:not([hidden])'); await A.p.click('.rb-btn'); await A.p.waitForSelector('.rb-panel:not([hidden])');
      await A.p.fill('.rb-in textarea', 'Замени «Под ключ.» на «Под ключ, с документами.»'); await A.p.click('.rb-send');
      await A.p.waitForSelector('.rb-card[data-kind=text] [data-go]', { timeout: 8000 }); await A.p.click('.rb-card[data-kind=text] [data-go]'); await A.p.waitForSelector('.rb-card[data-kind=text].done', { timeout: 8000 }); await shot(A.p, '08b_admin_robot');
      await p.goto(B + '/', { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => /Под ключ, с документами/.test(document.querySelector('.hx-h1').innerText), null, { timeout: 8000 });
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
    await step('Админ: личный кабинет — страница с разделами, настройки и оформление', async () => {
      await A.p.click('.v3-acc'); await A.p.waitForSelector('#hubView.open [data-hub=settings]'); await shot(A.p, '08a_admin_hub');
      await A.p.click('#hubView [data-hub=settings]'); await A.p.waitForSelector('#settingsView.open [data-set=pw]');
      // оформление одно — «Неон» (светлый и тёмный режим кнопкой в шапке), выбора тем больше нет
      if (await A.p.$('#settingsView [data-set=look]')) throw new Error('вкладка «Оформление» не должна показываться');
      if (!(await A.p.evaluate(() => document.documentElement.classList.contains('skin-neon')))) throw new Error('нет оформления «Неон»'); await shot(A.p, '08_admin_settings');
    });

    const C = await ctx();
    let accountReads = 0;
    await C.p.route('**/api/account', async route => {
      if (route.request().method() === 'GET') accountReads++;
      await route.continue();
    });
    await step('Клиент: вход', async () => {
      await C.p.click('.v3-loginbtn'); await C.p.fill('#v3loginForm [name=login]', 'ui@ci.test'); await C.p.fill('#v3loginForm [name=password]', clientPw);
      await C.p.click('#v3loginForm [type=submit]'); await C.p.waitForFunction(() => document.body && document.body.classList.contains('role-client'), null, { timeout: 8000 });
    });
    await step('Клиент: профиль кэшируется между страницами кабинета', async () => {
      await C.p.click('.v3-acc'); await C.p.waitForSelector('#hubView.open [data-hub=settings]');
      await C.p.click('#hubView [data-hub=settings]'); await C.p.waitForSelector('#settingsView.open [data-f=acc]');
      await C.p.waitForTimeout(120);
      const before = accountReads;
      await C.p.evaluate(() => window.IOMA_HUB.open());
      await C.p.waitForSelector('#hubView.open');
      await C.p.waitForTimeout(120);
      if (accountReads !== before) throw new Error('повторный GET /api/account: было ' + before + ', стало ' + accountReads);
    });
    await step('Клиент: «Мои грузы»', async () => { await navTo(C.p, 'hubView'); await C.p.click('#hubView [data-hub=ships]'); await C.p.waitForSelector('#v3cabList .v3p-ship'); await shot(C.p, '09_client_cabinet'); });
    await step('Клиент: расчёт сохраняется как КП автоматически', async () => {
      await C.p.evaluate(() => window.__iomaOpenView('calculator')); await C.p.fill('#fromCity', 'Shanghai'); await C.p.fill('#toCity', 'Москва'); await C.p.fill('#weight', '300');
      await C.p.fill('#length', '600'); await C.p.fill('#width', '400'); await C.p.fill('#height', '400');
      await C.p.waitForTimeout(1200); await C.p.keyboard.press('Escape'); await C.p.click('#calculate'); await C.p.waitForSelector('.v3p-saved', { timeout: 8000 }); await shot(C.p, '10_client_calc_saved');
      await C.p.evaluate(() => window.__v3open('cabinetView')); await C.p.click('#v3cabTabs [data-ctab=quotes]'); await C.p.waitForSelector('#v3cabQuotes .v3p-qrow'); await shot(C.p, '11_client_quotes');
    });
    await step('Клиент: настройки — профиль с датой рождения и смена пароля', async () => {
      await C.p.click('.v3-acc'); await C.p.waitForSelector('#hubView.open [data-hub=settings]'); await C.p.click('#hubView [data-hub=settings]');
      await C.p.waitForSelector('#settingsView.open [data-f=acc] [name=name]'); await C.p.fill('#settingsView [name=birthday]', '1990-05-17');
      await C.p.click('#settingsView [data-f=acc] [type=submit]'); await C.p.waitForSelector('#settingsView .io-msg.ok');
      await C.p.click('#settingsView [data-set=pw]'); await C.p.fill('#settingsView [data-f=pw] [name=current]', clientPw); await C.p.fill('#settingsView [data-f=pw] [name=next]', 'ui-new-pass-1'); await C.p.fill('#settingsView [data-f=pw] [data-pwk-rep]', 'ui-new-pass-1');
      await C.p.click('#settingsView [data-f=pw] [type=submit]'); await C.p.waitForSelector('#settingsView .io-msg.ok:has-text("Пароль изменён")'); await shot(C.p, '12_client_account');
    });
    const Rg = await ctx();
    await step('Новый клиент сам создаёт кабинет и попадает в «Мои грузы»', async () => {
      await Rg.p.click('.v3-loginbtn'); await Rg.p.click('#v3regBtn'); await Rg.p.fill('#v3regForm [name=name]', 'Анна Новая'); await Rg.p.fill('#v3regForm [name=email]', 'new-ui@ci.test');
      await Rg.p.fill('#v3regForm [name=password]', 'new-ui-pass-1'); await Rg.p.fill('#v3regForm [data-pwk-rep]', 'new-ui-pass-1'); await Rg.p.click('#v3regForm .v3p-eye'); await shot(Rg.p, '12b_register');
      await Rg.p.click('#v3regForm [type=submit]'); await Rg.p.waitForFunction(() => document.body && document.body.classList.contains('role-client'), null, { timeout: 8000 });
      await Rg.p.waitForSelector('#cabinetView.open', { timeout: 6000 }); await shot(Rg.p, '12c_new_cabinet');
    });
    const M = await ctx({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await step('Телефон: главная — меню не обрезано при первом открытии', async () => {
      await M.p.waitForSelector('.hx'); await M.p.evaluate(() => document.fonts && document.fonts.ready);
      await M.p.waitForTimeout(1200);
      const nav = await M.p.evaluate(() => {
        const n = document.querySelector('.v3-nav');
        if (!n) return null;
        const a = n.getBoundingClientRect();
        const visible = Array.from(n.querySelectorAll(':scope > button, :scope > .sg > .sg-btn'))
          .filter(b => {
            const s = getComputedStyle(b), r = b.getBoundingClientRect();
            return b.getClientRects().length && s.visibility !== 'hidden' && Number(s.opacity) > 0.05 && r.width > 0 && r.height > 0;
          })
          .map(b => { const r = b.getBoundingClientRect(); return { text: b.textContent.trim(), left: r.left, right: r.right, width: r.width }; });
        return { left: a.left, right: a.right, width: a.width, scrollLeft: n.scrollLeft, viewport: innerWidth, first: visible[0] || null, visibleCount: visible.length };
      });
      console.log('[MOBILE_NAV]', JSON.stringify(nav));
      if (nav && (nav.left < -1 || nav.right > nav.viewport + 1 || nav.scrollLeft > 1 || !nav.first || !nav.first.text.startsWith('Услуги') || nav.first.left < nav.left - 1 || nav.first.left < -1 || nav.first.right > nav.right + 1)) throw new Error('мобильная навигация смещена или первый пункт скрыт: ' + JSON.stringify(nav));
      const homeWidth = await M.p.evaluate(() => ({ viewport: document.documentElement.clientWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
      if (homeWidth.document > homeWidth.viewport + 1 || homeWidth.body > homeWidth.viewport + 1) throw new Error('горизонтальное переполнение главной: ' + JSON.stringify(homeWidth));
      await shot(M.p, '13_mobile_home');
    });
    await step('Телефон: новости и гид без горизонтального переполнения', async () => {
      const checkWidth = async label => {
        const w = await M.p.evaluate(() => ({ viewport: document.documentElement.clientWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
        if (w.document > w.viewport + 1 || w.body > w.viewport + 1) throw new Error(label + ': ' + JSON.stringify(w));
      };
      await M.p.evaluate(() => window.__iomaOpenView('news')); await M.p.waitForTimeout(1200); await checkWidth('Новости'); await shot(M.p, '14_mobile_news');
      await M.p.evaluate(() => window.__v3open('kbView')); await M.p.waitForSelector('#kbBody .kb-pulse'); await checkWidth('Гид'); await shot(M.p, '15_mobile_kb');
      // Дополнительная ширина 440 CSS px — профильная проверка iPhone Pro Max.
      await M.p.setViewportSize({ width: 440, height: 956 }); await M.p.waitForTimeout(500);
      const proMax = await M.p.evaluate(() => {
        const n = document.querySelector('.v3-nav'), first = n && Array.from(n.querySelectorAll(':scope > button, :scope > .sg > .sg-btn')).find(b => b.getClientRects().length && Number(getComputedStyle(b).opacity) > 0.05);
        const a = n && n.getBoundingClientRect(), b = first && first.getBoundingClientRect();
        return { viewport: document.documentElement.clientWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth, navLeft: a && a.left, navRight: a && a.right, firstText: first && first.textContent.trim(), firstLeft: b && b.left, scrollLeft: n && n.scrollLeft };
      });
      if (proMax.document > proMax.viewport + 1 || proMax.body > proMax.viewport + 1 || proMax.navLeft < -1 || proMax.navRight > proMax.viewport + 1 || proMax.scrollLeft > 1 || !String(proMax.firstText || '').startsWith('Услуги') || proMax.firstLeft < -1) throw new Error('iPhone Pro Max 440px: ' + JSON.stringify(proMax));
      await M.p.evaluate(() => window.__iomaOpenView('calculator'));
      await M.p.waitForSelector('#fromCity'); await M.p.fill('#fromCity', 'Shanghai'); await M.p.fill('#toCity', 'Москва'); await M.p.fill('#weight', '300');
      await M.p.fill('#length', '600'); await M.p.fill('#width', '400'); await M.p.fill('#height', '400');
      await M.p.waitForTimeout(1200); await M.p.keyboard.press('Escape'); await M.p.click('.v3c-chips [data-m=rail]'); await M.p.click('#calculate');
      await M.p.waitForSelector('#result .result-price:not(.muted)', { timeout: 8000 });
      const mobileCalcWidth = await M.p.evaluate(() => ({ viewport: document.documentElement.clientWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
      if (mobileCalcWidth.document > mobileCalcWidth.viewport + 1 || mobileCalcWidth.body > mobileCalcWidth.viewport + 1) throw new Error('Калькулятор на iPhone Pro Max: ' + JSON.stringify(mobileCalcWidth));
      await M.p.waitForTimeout(120);
      const fabState = await M.p.evaluate(() => {
        const fab = document.querySelector('.rb-btn'), actions = Array.from(document.querySelectorAll('#calculatorView.open .result-price-window .v3p-savebtn, #calculatorView.open .result-price-window .v3p-cta'));
        if (!fab) return { exists: false };
        const b = fab.getBoundingClientRect(), overlap = actions.some(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top; });
        return { exists: true, overlap, obscured: fab.classList.contains('rb-obscured'), opacity: getComputedStyle(fab).opacity };
      });
      if (fabState.overlap && (!fabState.obscured || Number(fabState.opacity) > 0.05)) throw new Error('робот-помощник перекрывает кнопку калькулятора: ' + JSON.stringify(fabState));
      await shot(M.p, '16_mobile_calculator');
    });
    await step('Нет ошибок JavaScript и недоступных CSS/JS-файлов', async () => { if (errors.length || assetErrors.length) throw new Error([...errors.slice(0, 3), ...assetErrors.slice(0, 3)].join(' | ')); });
  } finally {
    await browser.close(); srv.proc.kill();
    console.log('\nПроверка в браузере:\n' + results.join('\n') + `\n\nИтого: ${results.length - failed} ок, ${failed} ошибок. Скриншоты: test-output/`);
    if (failed) { console.log('\nЛог сервера:\n' + srv.log()); process.exit(1); }
  }
})().catch(e => { console.error(e); process.exit(1); });
