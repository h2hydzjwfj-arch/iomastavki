/* Run against an isolated local server: BASE_URL=http://127.0.0.1:3211 node test/homepage-browser.cjs */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const base = process.env.BASE_URL || 'http://127.0.0.1:3211';
(async () => {
 const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',args:['--no-sandbox']});
 const page = await browser.newPage({viewport:{width:1440,height:1000}}), errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base); await page.waitForTimeout(1200);
 assert.equal(await page.locator('.view-layer:visible').count(),0);
 console.log('PASS initial overlays hidden');
 assert.equal(await page.evaluate(()=>getComputedStyle(document.body).backgroundColor),'rgb(248, 250, 252)');
 await page.locator('#siteHeader [data-open-view=trackView]').click();
 await page.waitForSelector('#trackView:visible');
 assert.equal(await page.locator('.view-layer:visible').count(),1);
 assert.equal(await page.evaluate(()=>document.body.style.overflow),'hidden');
 await page.keyboard.press('Escape'); await page.waitForSelector('#trackView',{state:'hidden'});
 assert.equal(await page.evaluate(()=>document.body.style.overflow),'');
 await page.locator('#mainCabinet').click();await page.waitForSelector('#loginView:visible');
 await page.evaluate(()=>window.__iomaOpenView('customsView'));await page.waitForSelector('#customsView:visible');
 assert.equal(await page.locator('.view-layer:visible').count(),1);
 await page.locator('#customsView').click({position:{x:4,y:4}});await page.waitForSelector('#customsView',{state:'hidden'});
 console.log('PASS modal exclusivity, escape, backdrop, body scroll');
 await page.locator('.b2b-assistant').click();await page.waitForSelector('#assistantView:visible');
 assert.equal(await page.locator('#assistantInput:visible').count(),1);
 await page.locator('#assistantInput').fill('Привет');const chatResponse=page.waitForResponse(r=>r.url().endsWith('/api/logist')&&r.request().method()==='POST');await page.locator('#sendAI').click();const chat=await chatResponse;assert.equal(chat.status(),200);assert.ok((await chat.json()).answer);await page.waitForFunction(()=>!document.querySelector('#sendAI').disabled);
 await page.route('**/api/logist',r=>{assert.ok(r.request().postDataBuffer().includes(Buffer.from('invoice.txt')));return r.fulfill({contentType:'application/json',body:JSON.stringify({ok:true,answer:'Документ принят',buttons:[{label:'Уточнить маршрут',send:'Маршрут'}]})});});
 await page.locator('#aiFile').setInputFiles({name:'invoice.txt',mimeType:'text/plain',buffer:Buffer.from('Invoice')});await page.locator('#sendAI').click();await page.waitForFunction(()=>document.querySelector('#chatMessages').textContent.includes('Документ принят'));await page.unroute('**/api/logist');
 await page.keyboard.press('Escape');
 console.log('PASS public assistant drawer, real endpoint and file upload');
 await page.locator('#mainLanguage').selectOption('en');await page.waitForFunction(()=>document.querySelector('#invoiceTab').textContent.includes('Invoice'));
 await page.locator('#mainLanguage').selectOption('zh');await page.waitForFunction(()=>document.querySelector('#invoiceTab').textContent.includes('发票'));
 await page.locator('#mainLanguage').selectOption('ru');await page.waitForFunction(()=>document.querySelector('#invoiceTab').textContent.includes('инвойсу'));
 console.log('PASS RU / EN / ZH language switching');
 await page.evaluate(()=>window.__v3open('loginView'));await page.waitForSelector('#loginView:visible');
 await page.locator('#loginView .view-close').click();await page.waitForSelector('#loginView',{state:'hidden'});
 // A legacy CX dialog must replace its parent, then restore it on Escape.
 await page.evaluate(()=>{window.__v3open('loginView');window.CX.modal('Проверка','<input aria-label="Тест">',false);});
 await page.waitForSelector('.cx-ov:visible');assert.equal(await page.locator('.view-layer:visible').count(),1);
 await page.keyboard.press('Escape');await page.waitForSelector('#loginView:visible');assert.equal(await page.locator('.view-layer:visible').count(),1);await page.keyboard.press('Escape');
 console.log('PASS nested legacy dialog uses the same modal state');

 await page.locator('#parametersTab').click();await page.locator('#mainFrom').fill('Шанхай');await page.locator('#mainTo').fill('Москва');await page.locator('[name=weight]').first().fill('500');await page.locator('#mainCalcForm [name=volume]').fill('2');
 await page.locator('#mainCalculate').click();await page.waitForSelector('#mainQuote:visible',{timeout:15000});
 assert.match(await page.locator('#mainQuote').innerText(),/Таможенная пошлина/);
 assert.match(await page.locator('#mainQuote').innerText(),/не является итогом/);
 await page.locator('#quoteLead').click();await page.waitForSelector('#leadView:visible');
 assert.equal(await page.locator('#v3leadForm [name=from]').inputValue(),'Шанхай');
 assert.equal(await page.locator('#v3leadForm [name=volume]').inputValue(),'2');
 assert.equal(await page.locator('#v3leadForm').count(),1);await page.keyboard.press('Escape');
 console.log('PASS real estimate, breakdown and universal lead prefill');
 await page.locator('#mainCalcForm details').evaluate(el=>el.open=true);
 for(const k of ['length','width','height'])await page.locator('#mainCalcForm [name='+k+']').fill('100');
 await page.locator('#applyDimensions').click();assert.equal(await page.locator('#mainCalcForm [name=volume]').inputValue(),'1');
 console.log('PASS dimensions conversion');
 // Verify successful parser UX with a deterministic server response; real AI needs credentials.
 await page.route('**/api/documents/analyze',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({ok:true,data:{from:'Иу',to:'Москва',incoterms:'FOB',currency:'USD',totals:{grossKg:600,volumeM3:3,places:4},items:[{name:'Товар',total:1000}]}})}));
 await page.locator('#invoiceTab').click();await page.locator('#invoiceFiles').setInputFiles({name:'invoice.txt',mimeType:'text/plain',buffer:Buffer.from('Invoice')});
 await page.locator('#analyzeInvoice').click();await page.waitForFunction(()=>document.querySelector('#invoiceStatus').textContent.includes('Документы прочитаны'));
 assert.equal(await page.locator('#mainQuote:visible').count(),1);assert.equal(await page.locator('#mainFrom').inputValue(),'Иу');
 console.log('PASS document parsing UI success (fixture)');
 await page.unroute('**/api/documents/analyze');
 await page.locator('#analyzeInvoice').click();await page.waitForFunction(()=>document.querySelector('#invoiceStatus').dataset.error==='true');
 assert.match(await page.locator('#invoiceStatus').innerText(),/недоступен|разобрать/);
 console.log('PASS actual AI unavailable error');
 await page.screenshot({path:'artifacts/home-working-state.png',fullPage:true});
 for(const width of [320,390,768,1024]){
  await page.setViewportSize({width,height:900});
  if(width<=768){await page.locator('#mainMenuToggle').click();await page.locator('#siteHeader [data-open-view=trackView]').click();await page.waitForSelector('#trackView:visible');assert.equal(await page.locator('.view-layer:visible').count(),1);await page.keyboard.press('Escape');}
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow at '+width);
  if(width<=768)assert.ok(await page.evaluate(()=>document.querySelector('#publicPageScroll').getBoundingClientRect().bottom<=document.querySelector('.b2b-assistant').getBoundingClientRect().top),'assistant overlaps mobile scroll area');
 }
 await page.goto(base);await page.waitForSelector('.b2b-case');await page.setViewportSize({width:1440,height:1000});await page.screenshot({path:'artifacts/home-desktop.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});await page.locator('#invoiceTab').click();await page.screenshot({path:'artifacts/home-mobile.png',fullPage:true});
 console.log('PASS mobile navigation and no horizontal overflow at 320/390/768/1024');
 await page.setViewportSize({width:1440,height:1000});
 const registration=await page.request.post(base+'/api/register',{data:{name:'UI test client',email:'homepage-'+Date.now()+'@example.test',password:'test-local-client-123',company:'UI test'}});assert.equal(registration.status(),200);
 await page.reload();await page.waitForSelector('body.role-client');await page.locator('#mainCabinet').click();await page.waitForSelector('#cabinetView:visible');await page.waitForFunction(()=>!document.querySelector('#v3cabList').textContent.includes('Загружаю'));
 assert.equal(await page.locator('#cabinetView .v3p-err').count(),0);
 await page.locator('#cabinetView [data-open-view=accountView]').click();await page.waitForSelector('#accountView:visible');assert.equal(await page.locator('.view-layer:visible').count(),1);await page.keyboard.press('Escape');
 console.log('PASS actual client registration, cabinet loading and account settings');
 await page.goto(base+'/privacy');await page.waitForSelector('#privacyView:visible');await page.keyboard.press('Escape');
 console.log('PASS direct privacy route');
 for(const [path,id] of [['/uslugi','servicesView'],['/kejsy','casesView'],['/tnved','customsView']]){
  await page.goto(base+path);await page.waitForSelector('#'+id+':visible');assert.equal(await page.locator('.view-layer:visible').count(),1);await page.keyboard.press('Escape');await page.waitForSelector('#'+id,{state:'hidden'});
 }
 await page.goto(base+'/raschet');await page.waitForSelector('#parametersPanel:visible');assert.equal(await page.locator('.view-layer:visible').count(),0);
 await page.goto(base+'/rabota');await page.waitForSelector('#loginView:visible');assert.equal(await page.locator('#workView').count(),0);
 console.log('PASS direct routes and staff-only route access');
 if(process.env.TEST_ADMIN_PASSWORD_FILE){
  const password=require('node:fs').readFileSync(process.env.TEST_ADMIN_PASSWORD_FILE,'utf8');
  const signed=await page.request.post(base+'/api/login',{data:{login:'admin',password}});assert.equal(signed.status(),200);
  await page.goto(base+'/rabota');await page.waitForSelector('body.role-admin');await page.waitForSelector('#workView:visible');
  // Chromium treats localhost as a secure context for the protected session cookie.
  const agents=await page.evaluate(async()=>{const r=await fetch('/api/agents');const d=await r.json();return {status:r.status,records:Array.isArray(d.records),count:d.records?.length};});assert.equal(agents.status,200);assert.ok(agents.records);
  await page.locator('[data-main-robot]').click();await page.waitForSelector('#romanView:visible');assert.equal(await page.locator('.view-layer:visible').count(),1);await page.keyboard.press('Escape');
  assert.equal(await page.locator('#workView:visible').count(),1);console.log('PASS staff workspace, forwarders access and admin assistant');
 }

 assert.deepEqual(errors,[]);console.log('PASS no JavaScript errors');await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
