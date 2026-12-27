'use strict';
// Проверка живого сайта: открывается, отвечает, закрытое закрыто, видны ключевые экраны.
const fs = require('fs'); const path = require('path');
const B = String(process.env.SITE_URL || 'https://iomastavki.onrender.com').replace(/\/+$/, '');
const OUT = path.join(__dirname, '..', 'test-output'); fs.mkdirSync(OUT, { recursive: true });
const res = []; let failed = 0;
async function check(n, fn, soft) { try { const extra = await fn(); res.push('✅ ' + n + (extra ? ' — ' + extra : '')); } catch (e) { if (soft) res.push('⚠️ ' + n + ' — ' + e.message); else { failed++; res.push('❌ ' + n + ' — ' + e.message); } } }
const ok = (c, m) => { if (!c) throw new Error(m || 'нет'); };
(async () => {
  await check('Сайт просыпается и отвечает', async () => { for (let i = 0; i < 6; i++) { try { const r = await fetch(B + '/api/health'); if (r.ok) { const j = await r.json(); return 'хранилище: ' + (j.storage || 'старая версия') + (j.storageIssue ? ' (' + j.storageIssue + ')' : ''); } } catch {} await new Promise(r => setTimeout(r, 15000)); } throw new Error('не отвечает'); });
  await check('Сервер готов к записи',async()=>{
    const response=await fetch(B+'/api/ready');
    ok(response.ok && (await response.json()).ok,'Запись приостановлена');
    const {revision}=await (await fetch(B+'/api/health')).json();
    if(process.env.EXPECTED_SHA)ok(revision===process.env.EXPECTED_SHA.slice(0,12),'Не совпадает версия сайта');
    return revision;
  });
  await check('Хранилище постоянное (Supabase)', async () => { const j = await (await fetch(B + '/api/health')).json(); ok(j.storage === 'supabase', 'сейчас: ' + (j.storage || 'неизвестно') + (j.storageIssue ? ' — ' + j.storageIssue : '') + ' — данные сотрутся при перезапуске'); }, true);
  await check('Главная и разделы', async()=>{
    const titles=new Set();
    for(const path of ['/', '/calculator','/tools/volume','/tnved','/news','/cases','/lk','/contacts','/tracking','/ai-assistant','/services','/knowledge']){
      const r=await fetch(B+path);ok(r.ok,path);
      const html=await r.text();
      ok(html.includes('src="/shell.js"')&&html.includes('href="/site.css"'),path);
      ok(!/view-layer|newsView/.test(html),path);
      const title=html.match(/<title>(.+?)<\/title>/)?.[1];ok(title&&!titles.has(title),path);titles.add(title);
      if(path==='/')ok(!/<form|<dialog/.test(html)&&html.includes('class="ioma-transport"'));
    }
  });
  await check('Панель закрыта',async()=>{const r=await fetch(B+'/admin',{redirect:'manual'});ok(r.status===302 && r.headers.get('location').startsWith('/lk'))});
  await check('Бэкенд: здоровье, ИИ и бот', async () => { const r = await (await fetch(B + '/api/health')).json(); ok(r.ok, 'health'); return 'ИИ: ' + (r.ai || '—') + ', бот: ' + (r.bot || '—') + ', хранилище: ' + r.storage; });

  await check('Факт, мои средства и ЭТрН — только администратору', async () => { const h = await (await fetch(B + '/')).text(); ok(!h.includes('/fact.js') && !h.includes('/crm-fact-ui.js'), 'гостю видны fact.js / crm-fact-ui.js'); ok((await fetch(B + '/fact.js')).status === 404, 'fact.js открыт гостю'); ok((await fetch(B + '/api/wallet')).status === 401, '/api/wallet открыт'); ok((await fetch(B + '/api/deals/x/fact')).status === 401, 'факт сделки открыт'); });
  await check('Расчёт контракта по рабочей таблице — закрыт от гостей', async () => { const h = await (await fetch(B + '/')).text(); ok(!h.includes('/contract.js'), 'гостю виден contract.js'); ok((await fetch(B + '/contract.js')).status === 404, 'contract.js открыт гостю (формулы наценок)'); ok((await fetch(B + '/api/calc')).status === 401, '/api/calc открыт'); });
  await check('Инструменты: страницы и источники (kody.su, Москва Карго, Шереметьево-Карго, ТрансКонтейнер)', async () => {
    for (const u of ['/vlezet', '/propis', '/obem', '/telefon', '/terminal', '/po-rossii', '/otsledit']) ok((await fetch(B + u)).status === 200, u + ' не открывается');

    const sr = await fetch(B + '/api/tools/sources'); if (sr.status === 401 || sr.status === 403) return 'источники закрыты от гостей (служебное) — проверяются в «Работе»';
    const s = await sr.json(); ok(s.ok, 'нет /api/tools/sources');
    const bad = s.sources.filter(x => !x.ok); ok(!bad.length, 'не отвечают: ' + bad.map(x => x.name + ' (' + (x.error || x.status) + ')').join(', ') + ' — сайт считает по запасному варианту');
    return s.sources.map(x => x.name).join(', ') + (s.dellinKey ? ', Деловые Линии по ключу' : ', Деловые Линии — ориентир (нет ключа)');
  }, true);
  await check('Инструменты закрыты для гостей: без входа сервер не отвечает', async () => {
    const r = await fetch(B + '/api/tools/phone', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ number: '+7 351 240-12-34' }) });
    ok(r.status === 401 || r.status === 403, 'гость получил ответ инструмента: ' + r.status);
    const c = await fetch(B + '/api/tools/container?no=CSQU3054383'); ok(c.status === 401 || c.status === 403, 'гость отследил контейнер: ' + c.status);


  });



  await check('Закрытые разделы закрыты', async () => { for (const u of ['/api/agents', '/api/leads', '/api/rates', '/api/robot']) ok((await fetch(B + u)).status === 401, u + ' открыт'); });
  await check('Проверка ТН ВЭД открыта всем, ошибки ввода понятны', async () => { const r = await fetch(B + '/api/tnved/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: '12345' }) }); ok(r.status === 400, 'код ' + r.status); ok(/10 цифр/.test((await r.json()).error || ''), 'нет понятной ошибки'); });
  await check('Справочник alta.ru читается (разметка не изменилась)', async () => { const T = require('../tnved-check'); const r = await T.check({ code: '6201400000', value: '500000', weight: '300' }, { rates: async () => ({ date: 'тест', rates: { EUR: 100 } }) }); ok(r.levels.length >= 3, 'нет дерева позиции'); ok(r.duty.parts.length === 2, 'ставка: ' + r.duty.text); ok(r.vat.length, 'нет НДС'); return r.duty.text; }, true);
  await check('Расчёт ставки работает (гость видит цену, но не агентов)', async () => { const r = await (await fetch(B + '/api/estimate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ from: 'Шанхай', to: 'Москва', weight: 1200, volume: 5, places: 2, source: 'calc' }) })).json(); ok(r.ok && r.options && r.options.some(o => o.price > 0), 'нет цены: ' + JSON.stringify(r).slice(0, 160)); ok(!JSON.stringify(r).match(/"company"|"agent"/), 'видны агенты'); const g = await (await fetch(B + '/api/rates/recommend?from=Shanghai&to=' + encodeURIComponent('Москва') + '&mode=rail')).json(); ok(!g.matches || !g.matches.length, 'гостю видны ставки агентов'); return r.options.map(o => o.kind + ' ' + o.price + ' $').join(', '); });
  await check('Новости', async () => ok((await fetch(B + '/api/news')).status === 200), true);
  await check('Погода', async () => { const j = await (await fetch(B + '/api/weather')).json(); ok(j.temp != null); return Math.round(j.temp) + '° ' + (j.city || ''); }, true);
  await check('robots.txt и sitemap.xml', async () => { ok((await fetch(B + '/robots.txt')).ok && (await fetch(B + '/sitemap.xml')).ok); });
  try {
    const { chromium } = require('playwright'); const br = await chromium.launch(); const errs = [];
    for (const [n, o] of [['live_desktop', { viewport: { width: 1350, height: 860 } }], ['live_mobile', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]]) {
      const c = await br.newContext(o); const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
      await p.goto(B + '/', { waitUntil: 'networkidle', timeout: 60000 }); await p.waitForTimeout(2000); await p.screenshot({ path: path.join(OUT, n + '.png') });
      if(n==='live_desktop')await check('Калькулятор и тема',async()=>{
        await p.click('#theme');await p.keyboard.press('Escape');await p.click('.copy .primary');
        ok(await p.getAttribute('html','data-ioma-theme')==='dark');
        await p.click('[value=freight]');await p.fill('#estimate [name=weight]','1200');
        await p.check('[name=weightOnly]');
        await p.click('#estimate .primary');await p.waitForSelector('#order');
        ok(await p.locator('[name=scenario]').count()===3);
      });
      await c.close();
    }
    await br.close();
    await check('Нет ошибок JavaScript', async () => ok(!errs.length, errs.slice(0, 2).join(' | ')));
  } catch (e) { failed++; res.push('❌ Браузер — ' + e.message); }
  console.log('\nЖивой сайт ' + B + ':\n' + res.join('\n'));
  if (failed) process.exit(1);
})();
