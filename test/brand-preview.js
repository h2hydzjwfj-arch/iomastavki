'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { startServer } = require('./helpers');

(async () => {
  const out = path.join(__dirname, '..', 'brand-preview');
  fs.mkdirSync(out, { recursive: true });
  const srv = await startServer(3996);
  const browser = await chromium.launch();
  try {
    const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    await desktop.goto(srv.base + '/', { waitUntil: 'domcontentloaded' });
    await desktop.waitForFunction(() => /role-/.test(document.body.className));
    await desktop.waitForSelector('#hx .hx-panel');
    await desktop.waitForTimeout(350);
    const assetChecks = await desktop.evaluate(async () => Promise.all(['/design-system-2026.css?v=2','/brand-warm-2026.css?v=2'].map(async u => { const r = await fetch(u); const t = await r.text(); return { url:u, status:r.status, bytes:t.length, hasWarmToken:t.includes('--brand-accent') }; })));
    const metrics = await desktop.evaluate(() => {
      const get = s => getComputedStyle(document.querySelector(s));
      return {
        bodyClass: document.body.className,
        bodyStyle: document.body.getAttribute('style'),
        rootStyle: document.documentElement.getAttribute('style'),
        rootAccent: getComputedStyle(document.documentElement).getPropertyValue('--brand-accent').trim(),
        bodyAccent: getComputedStyle(document.body).getPropertyValue('--brand-accent').trim(),
        ioAccent: getComputedStyle(document.body).getPropertyValue('--io-acc').trim(),
        h1Fill: get('#hx .hx-h1').webkitTextFillColor,
        h1Background: get('#hx .hx-h1').backgroundImage,
        hxInline: document.querySelector('#hx').getAttribute('style'),
        styleTags: [...document.querySelectorAll('style')].map(x=>({id:x.id,chars:x.textContent.length,brand:x.textContent.includes('--brand-accent'),hx:x.textContent.includes('.hx-h1')})),
        stylesheet: [...document.querySelectorAll('link[rel="stylesheet"]')].some(x => x.href.includes('brand-warm-2026.css')),
        bodyClass: document.body.className,
        accent: getComputedStyle(document.body).getPropertyValue('--brand-accent').trim(),
        paper: getComputedStyle(document.body).getPropertyValue('--brand-paper').trim(),
        heroBackground: get('#hx').backgroundImage,
        heroHeading: get('#hx .hx-h1').color,
        topbar: get('.topbar').backgroundColor,
        primaryButton: get('.v3-loginbtn').backgroundColor,
        calculatorButton: get('#calculate').backgroundColor,
        contactAccent: get('#hx .hx-num').color,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth
      };
    });
    await desktop.screenshot({ path: path.join(out, 'warm-home-desktop.png'), fullPage: true });
    fs.writeFileSync(path.join(out, 'desktop-styles.json'), JSON.stringify({ assets: assetChecks, desktop: metrics }, null, 2));
    console.log('PREASSERT', JSON.stringify({assets:assetChecks,desktop:metrics}));
    if (!metrics.stylesheet) throw new Error('brand-warm-2026.css не подключён');
    if (assetChecks.some(x => x.status !== 200 || x.bytes < 1000) || !assetChecks[1].hasWarmToken) throw new Error('CSS не отдаётся сервером: ' + JSON.stringify(assetChecks));
    console.log('CSS ASSETS', JSON.stringify(assetChecks));
    console.log('COMPUTED', JSON.stringify(metrics));
    if (metrics.accent.toLowerCase() !== '#b96f45') throw new Error('Фирменный акцент не применён: ' + metrics.accent);
    if (!metrics.heroBackground.includes('251, 250, 247')) throw new Error('Тёплый фон главной не применён: ' + metrics.heroBackground);
    if (metrics.primaryButton !== 'rgb(185, 111, 69)') throw new Error('Основная кнопка не терракотовая: ' + metrics.primaryButton);
    if (metrics.calculatorButton !== 'rgb(185, 111, 69)') throw new Error('Кнопка расчёта не терракотовая: ' + metrics.calculatorButton);
    if (metrics.contactAccent !== 'rgb(159, 89, 53)') throw new Error('Контактный акцент не тёплый: ' + metrics.contactAccent);
    if (metrics.h1Fill !== 'rgb(38, 39, 32)') throw new Error('Заголовок не графитовый: ' + metrics.h1Fill);


    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await mobile.goto(srv.base + '/', { waitUntil: 'domcontentloaded' });
    await mobile.waitForFunction(() => /role-/.test(document.body.className));
    await mobile.waitForSelector('#hx .hx-panel');
    await mobile.waitForTimeout(250);
    const mobileMetrics = await mobile.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth,
      accent: getComputedStyle(document.body).getPropertyValue('--brand-accent').trim(),
      heroColumns: getComputedStyle(document.querySelector('#hx .hx-in')).gridTemplateColumns
    }));
    if (mobileMetrics.scrollWidth > mobileMetrics.innerWidth + 2) throw new Error('Горизонтальное переполнение на телефоне: ' + JSON.stringify(mobileMetrics));
    if (String(mobileMetrics.heroColumns).trim().split(/\\s+/).length !== 1) throw new Error('На телефоне hero должен быть в одну колонку: ' + JSON.stringify(mobileMetrics));
    await mobile.screenshot({ path: path.join(out, 'warm-home-mobile.png'), fullPage: true });
    fs.writeFileSync(path.join(out, 'computed-styles.json'), JSON.stringify({ desktop: metrics, mobile: mobileMetrics }, null, 2));
    console.log(JSON.stringify({ desktop: metrics, mobile: mobileMetrics }, null, 2));
  } finally {
    await browser.close();
    srv.proc.kill();
  }
})().catch(e => { console.error(e); process.exit(1); });
