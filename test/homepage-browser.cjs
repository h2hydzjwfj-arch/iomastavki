'use strict';
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { startServer, ADMIN_PASS } = require('./helpers');
const { titles } = require('../public-site');
(async () => {
  const s = await startServer(3938);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args: ['--no-sandbox'],
  });
  try {
    const p = await browser.newPage(),
      errors = [];
    p.on('pageerror', (err) => errors.push(err.message));
    p.setDefaultTimeout(8000);
    const go = async (path) => {
      await p.goto(s.base + path, { waitUntil: 'domcontentloaded' });
      await p.evaluate(() => document.fonts.ready);
    };
    await p.route('**/api/news', (r) => r.fulfill({ json: { ok: true, items: [] } }));
    for (const [width, height] of [
      [1440, 900],
      [1280, 720],
      [1024, 600],
      [390, 844],
      [320, 680],
    ]) {
      await p.setViewportSize({ width, height });
      for (const path of Object.keys(titles)) {
        await go(path);
        assert.equal(await p.locator('h1').count(), 1, path);
        assert.ok(
          await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          path + ' ' + width,
        );
        if (path === '/') {
          assert.equal(await p.locator('dialog,form,.view-layer').count(), 0);
          for (const tab of await p.locator('[data-dir]').all()) {
            await tab.click();
            if (width > 900)
              assert.ok(
                await p.evaluate(
                  () => document.querySelector('footer').getBoundingClientRect().bottom <= innerHeight + 1,
                ),
                'footer ' + width + ' ' + (await tab.innerText()),
              );
          }
        }
        if (path === '/news') await p.waitForSelector('#feed article');
      }
    }
    console.log('14 pages × 5 viewports');
    await go('/');
    await p.click('#menu');
    await p.click('nav a[href="/calculator"]');
    await p.waitForURL('**/calculator');
    await p.goBack();
    await p.setViewportSize({ width: 1440, height: 900 });
    for (const how of ['Escape', 'close', 'backdrop']) {
      await p.click('[data-lead]');
      assert.equal(await p.locator('dialog[open]').count(), 1);
      assert.equal(await p.locator('[name=website]').isVisible(), false);
      if (how === 'Escape') await p.keyboard.press('Escape');
      if (how === 'close') await p.click('.close');
      if (how === 'backdrop') await p.mouse.click(20, 20);
      await p.waitForSelector('dialog', { state: 'detached' });
    }
    await p.click('.copy .primary');
    await p.click('#estimate .primary');
    assert.equal(await p.isVisible('#results'), false);
    assert.equal(await p.locator('#terms,[name=clearance]').count(), 0);
    await p.check('[value=customs]');
    await p.fill('[name=volume]', '1');
    await p.fill('[name=weight]', '500');
    await p.click('#estimate .primary');
    await p.waitForSelector('#order');
    assert.match(await p.innerText('#results'), /Шанхай → Москва/);
    await p.click('#order');
    assert.match(await p.inputValue('dialog textarea'), /500 кг/);
    await p.fill('dialog [name=name]', 'Тест');
    await p.fill('dialog [name=contact]', 'test@example.test');
    await p.check('dialog [name=consent]');
    await p.click('dialog .primary');
    await p.waitForSelector('text=Заявка принята');
    await p.keyboard.press('Escape');
    await p.click('#save');
    await p.click('#results [role=status] a');
    await p.waitForSelector('.record');
    await go('/calculator#upload');
    await p.setInputFiles('#invoice input', {
      name: 'invoice.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Invoice'),
    });
    await p.route('**/api/documents/analyze', (r) =>
      r.fulfill({
        json: {
          ok: true,
          data: {
            from: 'Иу',
            to: 'Москва',
            totals: { grossKg: 100, volumeM3: 2 },
            items: [{ name: 'Рюкзаки', qty: 30 }],
          },
        },
      }),
    );
    await p.click('#invoice .primary');
    await p.waitForSelector('#estimate');
    assert.equal(await p.inputValue('[name=weight]'), '100');
    await p.unroute('**/api/documents/analyze');
    await p.click('[data-tab=upload]');
    await p.click('#invoice .primary');
    await p.waitForSelector('#invoice .error');
    await p.setInputFiles('#invoice input', {
      name: 'packing.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('Общий вес брутто;120 кг\nОбщий объём;1,25 м³'),
    });
    await p.click('#invoice .primary');
    await p.waitForSelector('#estimate');
    assert.equal(await p.inputValue('[name=weight]'), '120');
    assert.equal(await p.inputValue('[name=volume]'), '1.25');
    assert.match(await p.innerText('#parsed'), /только общий вес/);
    await go('/tools/volume#fit');
    await p.click('[name=equipment]');
    await p.locator('.choice-list button').filter({ hasText: '20DC' }).first().click();
    assert.equal(await p.inputValue('[name=equipment]'), '20DC');
    for (const equipment of ['20DC', 'FR']) {
      await p.selectOption('[name=transport]', 'all');
      await p.selectOption('[name=equipment]', equipment);
      assert.equal(await p.locator('option[value=rail]').evaluate((o) => o.disabled), true);
    }
    await p.selectOption('[name=equipment]', '20DC');
    await p.check('[name=paired]');
    assert.equal(await p.locator('option[value=rail]').evaluate((o) => o.disabled), false);
    for (const k of ['length', 'width', 'height', 'kg']) await p.fill('[name=' + k + ']', '100');
    await p.click('#volume .primary');
    await p.waitForSelector('#results');
    assert.match(await p.innerText('#results'), /100 кг\/м³/);
    await go('/ai-assistant');
    await p.fill('textarea', 'Привет');
    await p.click('#chat .primary');
    await p.waitForSelector('#messages p:nth-child(3)');
    await go('/lk#register');
    await p.fill('#register [name=name]', 'Иван');
    await p.fill('#register [name=email]', 'release@example.test');
    await p.fill('#register [name=password]', 'local-pass-check');
    await p.click('#register .primary');
    await p.waitForSelector('#accountContent');
    await p.click('a[href="#profile"]');
    await p.fill('#profile [name=name]', 'Иван Иванов');
    await p.click('#profile .primary');
    await p.waitForSelector('text=Профиль сохранён');
    await go('/admin');
    assert.equal(new URL(p.url()).pathname, '/lk');
    assert.equal(await p.locator('a[href="/admin"]').count(), 0);
    await go('/tracking');
    await p.waitForSelector('#trackFilter');
    await go('/lk');
    await p.click('main [data-logout]');
    await p.waitForURL(s.base + '/');
    await go('/lk');
    await p.fill('[name=login]', 'admin');
    await p.fill('#login [name=password]', ADMIN_PASS);
    await p.click('#login .primary');
    await p.waitForURL(s.base + '/admin');
    await p.click('#terms summary');
    for (const k of ['length', 'width', 'height']) await p.fill('[name=' + k + ']', '100');
    assert.equal(await p.inputValue('[name=volume]'), '1');
    await go('/admin/rates');
    await p.waitForSelector('[name="markups.exw.amount"]');
    await p.waitForSelector('[name="air.perKg"]');
    await p.fill('[name="air.perKg"]', '8.5');
    await p.click('#baseRates button.primary');
    await p.waitForSelector('text=Базовые ставки сохранены');
    await go('/admin/company');
    await p.waitForSelector('#company select');
    await go('/admin/news');
    for (const [k, v] of Object.entries({
      title: 'Перевозки по железной дороге',
      body: 'Начало статьи.\n\nКонец статьи.',
      author: 'Иван Тестов',
      outlet: 'Тест',
      link: 'https://example.org/article',
    }))
      await p.fill('#editor [name=' + k + ']', v);
    await p.click('#editor .primary');
    await p.waitForSelector('#publications a');
    await p.click('#theme');
    await p.click('#publications a');
    await p.waitForSelector('.src');
    assert.match(await p.innerText('.src'), /Иван Тестов/);
    assert.equal(await p.getAttribute('html', 'data-ioma-theme'), 'dark');
    await go('/rabota');
    await p.waitForSelector('#workView.open');
    assert.equal(await p.isVisible('#homeView'), false);
    await p.waitForSelector('#siteHeader #theme');
    await p.click('#openLogisticsBook');
    await p.waitForSelector('#logisticsReader[open]');
    assert.deepEqual(errors, []);
    console.log(
      'PASS navigation, dialog, estimate, leads, quotes, invoice, volume, assistant, client, admin, book',
    );
  } finally {
    await browser.close();
    s.proc.kill();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
