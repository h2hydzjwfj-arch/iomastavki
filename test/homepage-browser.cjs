'use strict';
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { startServer, ADMIN_PASS } = require('./helpers');
const { titles } = require('../public-site');
(async () => {
  const s = await startServer(3938);
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      (require('node:fs').existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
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
    const touch = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    try {
      await touch.clock.install();
      await touch.goto(s.base + '/');
      await touch.tap('#burger');
      await touch.clock.fastForward(60000);
      assert.equal(await touch.isVisible('#assistantHint'), false);
      await touch.tap('#burger');
      await touch.tap('[data-lead]');
      await touch.focus('dialog input[name=contact]');
      await touch.clock.fastForward(60000);
      assert.equal(await touch.isVisible('#assistantHint'), false);
      await touch.keyboard.press('Escape');
      await touch.clock.fastForward(60000);
      assert.equal(await touch.isVisible('#assistantHint'), true);
      await touch.clock.fastForward(9000);
      assert.equal(await touch.isVisible('#assistantHint'), false);
      await touch.clock.fastForward(51000);
      assert.equal(await touch.isVisible('#assistantHint'), false);
      await touch.evaluate(() => sessionStorage.removeItem('ioma.chat.greeted'));
      await touch.reload();
      // Wait for the browser to restore scroll after reload before timing inactivity.
      await touch.evaluate(() => document.fonts.ready);
      await touch.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      await touch.mouse.move(15, 250);
      await touch.clock.fastForward(28000);
      assert.equal(await touch.isVisible('#assistantHint'), false);
      await touch.clock.fastForward(3000);
      assert.equal(await touch.isVisible('#assistantHint'), true);
      await touch.tap('#assistantHint button');
      await touch.reload();
      await touch.clock.fastForward(60000);
      assert.equal(await touch.isVisible('#assistantHint'), false);
    } finally {
      await touch.close();
    }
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
        assert.equal(await p.locator('footer.sitemap button').count(), 0, path);
        assert.equal(await p.locator('#mapLinks a:visible').count(), 18, path + ' footer ' + width);
        assert.equal(
          await p
            .locator('#mapLinks')
            .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length),
          width > 900 ? 4 : 2,
        );

        assert.ok(
          await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          path + ' ' + width,
        );
        if (width <= 1080) {
          assert.ok(await p.locator('#siteHeader').evaluate((h) => h.offsetHeight <= 62), path);
          assert.equal(await p.isVisible('#publicLinks'), false);
        }
        if (path !== '/ai-assistant')
          assert.ok(
            await p.locator('#assistant').evaluate((el) => {
              const r = el.getBoundingClientRect();
              return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
            }),
            path + ' assistant ' + width,
          );
        if (path === '/contacts') assert.equal(await p.locator('main article').count(), 1);
        if (path === '/') {
          assert.equal(await p.locator('.tiles a').count(), 6);
          assert.equal(await p.locator('.tiles a').first().getAttribute('href'), '/calculator');
          assert.equal(await p.locator('dialog,form,.view-layer').count(), 0);
          assert.equal(await p.locator('[data-dir]').count(), 0);
          if (width > 900)
            assert.ok(
              Math.abs(
                await p.locator('footer').evaluate((el) => el.getBoundingClientRect().top - innerHeight),
              ) <= 1,
            );
        }
        if (path === '/news') await p.waitForSelector('#feed article');
      }
    }
    for (const [width, height] of [
      [920, 540],
      [960, 460],
      [1024, 400],
      [1366, 650],
      [1250, 651],
    ]) {
      await p.setViewportSize({ width, height });
      await go('/');
      assert.ok(
        Math.abs(await p.locator('footer').evaluate((el) => el.getBoundingClientRect().top - innerHeight)) <=
          1,
      );
      assert.ok(
        await p.evaluate(
          () => document.querySelector('.tiles').getBoundingClientRect().bottom <= innerHeight + 1,
        ),
      );
    }
    await p.setViewportSize({ width: 320, height: 680 });
    console.log('15 pages × 5 viewports, 5 compact desktop sizes');
    await go('/');
    assert.equal(await p.locator('#menu,#siteHeader [href="/ai-assistant"]').count(), 0);
    assert.equal(await p.locator('#routeChoice').count(), 0);
    assert.equal(await p.locator('.ioma-transport article svg').count(), 4);
    assert.equal(await p.locator('.ioma-transport [data-i18n]').count(), 8);
    assert.ok(await p.isVisible('#assistant'));
    await p.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(
      await p.locator('.ioma-transport').evaluate((el) => el.getAnimations({ subtree: true }).length),
      0,
    );
    await p.emulateMedia({ reducedMotion: 'no-preference' });
    await p.waitForSelector('#signIn');
    await p.click('#mapLinks a[href="/privacy"]');
    await p.waitForURL('**/privacy');
    await p.click('#mapLinks a.brand');
    await p.waitForURL(s.base + '/');
    await p.keyboard.press('Escape');
    await p.click('#burger');
    await p.click('#publicLinks [href="/tools"]');
    await p.waitForSelector('.tools-index a[href="/knowledge"]');
    await p.click('#burger');
    await p.click('#publicLinks a[href="/calculator"]');
    await p.waitForURL('**/calculator');
    await p.goBack();
    await p.waitForURL('**/tools');
    await go('/');
    await p.setViewportSize({ width: 1440, height: 900 });
    for (const how of ['Escape', 'close', 'backdrop']) {
      await p.click('[data-lead]');
      assert.equal(await p.locator('dialog[open]').count(), 1);
      assert.equal(await p.locator('[name=website]').isVisible(), false);
      assert.equal(
        await p.locator('dialog input:visible:not([type=checkbox]),dialog textarea:visible').count(),
        2,
      );
      assert.equal(await p.locator('dialog input[name=contact]').getAttribute('required'), '');
      if (how === 'Escape') {
        await p.click('dialog .primary');
        assert.equal(await p.locator('dialog [aria-invalid=true]').count(), 2);
        assert.equal(await p.textContent('dialog [role=status]'), '');
        await p.waitForTimeout(300);
        assert.ok(
          await p
            .locator('dialog [aria-invalid=true]')
            .evaluateAll((list) =>
              list.every((el) => getComputedStyle(el).borderTopColor === 'rgb(239, 68, 68)'),
            ),
        );
        await p.keyboard.press('Escape');
      }
      if (how === 'close') await p.click('.close');
      if (how === 'backdrop') await p.mouse.click(20, 20);
      await p.waitForSelector('dialog', { state: 'detached' });
    }
    const changeLanguage = async (code) => {
      await p.click('#language');
      await p.click('[data-language=' + code + ']');
      await p.waitForSelector('html[lang=' + code + ']');
    };
    const transport = require('../transport-text.json');
    for (const [lang, index] of [
      ['en', 1],
      ['zh', 2],
      ['tr', 3],
      ['ru', 0],
    ]) {
      await changeLanguage(lang);
      for (const [key, translations] of Object.entries(transport)) {
        assert.equal(await p.innerText('[data-i18n="' + key + '"]'), translations[index]);
      }
    }
    const rect = await p.locator('#assistant').boundingBox();
    await p.mouse.move(rect.x + 10, rect.y + 10);
    await p.mouse.down();
    await p.mouse.move(1030, 580, { steps: 7 });
    await p.mouse.up();
    assert.equal(await p.locator('#chat').count(), 0);
    await p.reload();
    assert.ok(Math.abs((await p.locator('#assistant').boundingBox()).x - 1020) < 2);
    await p.setViewportSize({ width: 375, height: 520 });
    let clamped = await p.locator('#assistant').boundingBox();
    assert.ok(clamped.x + clamped.width <= 375 && clamped.y + clamped.height <= 520);
    await p.setViewportSize({ width: 1440, height: 900 });
    await p.click('#assistant');
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('a[href="/ai-assistant"]').count(), 0);
    await p.click('#assistant');
    assert.equal(await p.locator('#chat').count(), 1);
    assert.equal(
      await p.locator('dialog.chat').evaluate((el) => getComputedStyle(el, '::backdrop').backdropFilter),
      'none',
    );
    await p.setInputFiles('#chat [name=file]', {
      name: 'invoice.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('test'),
    });
    await p.waitForSelector('#attachments');
    await p.click('#attachments');
    assert.equal(await p.isVisible('#attachments'), false);
    await p.keyboard.press('Escape');
    await p.evaluate(() => localStorage.removeItem('ioma.chat.position'));
    await changeLanguage('en');
    assert.equal(await p.innerText('#publicLinks a[href="/tracking"]'), 'Track cargo');
    await p.click('.copy .primary');
    await p.waitForSelector('html[lang=en]');
    await p.click('[value=supply]');
    for (const value of ['FOB', 'CIF', 'FCA', 'EXW']) {
      await p.click('select[name=incoterms]');
      await p.locator('.choice-list button', { hasText: value }).click();
      assert.equal(await p.inputValue('select[name=incoterms]'), value);
    }
    await p.click('select[name=incoterms]');
    await p.keyboard.press('Tab');
    assert.equal(await p.evaluate(()=>document.activeElement.name),'weight');
    await p.click('select[name=incoterms]');
    await p.keyboard.press('Shift+Tab');
    assert.equal(await p.evaluate(()=>document.activeElement.name),'to');
    await p.fill('[name=weight]', '703');
    await p.check('[name=weightOnly]');
    assert.ok(!(await p.isVisible('#sizeFields')));
    assert.equal(await p.isVisible('[name=count]'), false);
    assert.equal(await p.locator('#resizeCargo').count(), 0);
    await changeLanguage('zh');
    assert.equal(await p.inputValue('[name=weight]'), '703');
    assert.match(await p.innerText('#weightNote'), /重量/);
    await p.fill('[name=from]', '上海');
    await p.waitForSelector('#places-from mark');
    await p.keyboard.press('ArrowDown');
    await p.keyboard.press('Enter');
    await p.click('#estimate .primary');
    await p.waitForSelector('#order');
    assert.match(await p.innerText('#results'), /上海 → 莫斯科/);
    await changeLanguage('ru');
    await p.click('#edit');
    await p.fill('[name=from]', '111qqqqq');
    await p.click('#estimate .primary');
    assert.ok(!(await p.isVisible('#results')));
    await p.fill('[name=from]', '');
    await p.click('#estimate .primary');
    await p.waitForSelector('#order');
    assert.match(await p.innerText('#results'), /только по весу/);
    await p.click('#save');
    await p.click('#results [role=status] a');
    await p.waitForSelector('.record');
    assert.match(await p.innerText('.record'), /только по весу/);
    await go('/calculator');
    await p.click('[value=customs]');
    await p.fill('#estimate [name=from]', 'Шан');
    await p.waitForSelector('#places-from [role=option]');
    await p.keyboard.press('ArrowDown');
    await p.keyboard.press('Enter');
    assert.equal(await p.inputValue('#estimate [name=from]'), 'Шанхай');
    await p.fill('#estimate [name=from]', '');

    await p.click('#estimate .primary');
    assert.equal(await p.isVisible('#results'), false);
    assert.equal(await p.locator('#terms,[name=clearance]').count(), 0);
    for (const k of ['length', 'width', 'height']) await p.fill('#estimate [name=' + k + ']', '100');
    assert.equal(await p.inputValue('[name=volume]'), '1');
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
    await p.click('[value=freight]');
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
    await p.click('#estimate .primary');
    await p.click('#order');
    assert.equal(await p.locator('dialog [name=files]').evaluate((el) => el.files[0]?.name), 'packing.csv');
    await p.keyboard.press('Escape');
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
    await p.waitForSelector('.account-shell');
    await p.click('#accountLink');
    await p.click('#accountMenu [href="/lk#settings"]');
    const photo = await p.locator('.initial').screenshot();
    await p.setInputFiles('#photoFile', { name: 'photo.png', mimeType: 'image/png', buffer: photo });
    await p.waitForSelector('text=Фото сохранено');
    await p.reload();
    await p.waitForSelector('#accountLink img:visible');
    await p.click('#removePhoto');
    await p.waitForSelector('text=Фото удалено');
    assert.equal((await p.request.get(s.base + '/api/account/avatar')).status(), 404);
    await p.fill('#profile [name=lastName]', 'Иванов');
    await p.fill('#profile [name=inn]', '1234567890');
    await p.selectOption('#profile [name=taxSystem]', 'ОСНО');
    await p.check('#profile [name=hasSignature]');
    await p.click('#profile .primary');
    await p.waitForSelector('text=Профиль сохранён');
    await p.evaluate(() => window.scrollTo(0, 0));
    const tabY = await p.locator('.account-tabs').evaluate((node) => node.getBoundingClientRect().top);
    await p.click('[data-section=notifications]');
    assert.equal(await p.locator('.account-tabs').evaluate((node) => node.getBoundingClientRect().top), tabY);
    await p.waitForSelector('#changePassword');
    assert.equal(await p.isVisible('#profile'), false);
    assert.equal(await p.innerText('#identity'), 'Иван Иванов');
    await p.waitForSelector('#notify');
    assert.equal(await p.locator('[data-section][aria-expanded=true]').count(), 1);
    await go('/lk/settings');
    await p.waitForSelector('#profile');
    assert.equal(await p.inputValue('#profile [name=inn]'), '1234567890');
    assert.equal(await p.inputValue('#profile [name=taxSystem]'), 'ОСНО');
    assert.ok(await p.isChecked('#profile [name=hasSignature]'));
    await p.click('[data-section=shipments]');
    await p.click('#section-shipments a[href="#requests"]');
    await p.waitForSelector('#section-shipments a[href="/zayavka"]');
    await p.click('[data-section=settings]');
    assert.equal(new URL(p.url()).hash, '#settings');
    await p.waitForSelector('#profile');
    await go('/admin');
    assert.equal(new URL(p.url()).pathname, '/lk');
    assert.equal(await p.locator('a[href="/admin"]').count(), 0);
    await go('/tracking');
    await p.waitForSelector('#trackFilter');
    assert.equal(await p.inputValue('#trackFilter'), '');
    assert.equal(await p.getAttribute('#trackFilter', 'placeholder'), 'Например: FESU5011022');
    assert.equal(await p.isVisible('#shipments'), false);
    await p.fill('#trackFilter', 'FESU5011022');
    await p.click('#trackSearch button');
    await p.waitForSelector('#shipments:visible');
    await p.fill('#trackFilter', '');
    assert.equal(await p.isVisible('#shipments'), false);
    await go('/lk');
    await p.click('main [data-logout]');
    await p.waitForURL(s.base + '/');
    await go('/lk');
    await p.fill('[name=login]', 'admin');
    await p.fill('#login [name=password]', ADMIN_PASS);
    await p.click('#login .primary');
    await p.waitForURL(s.base + '/admin');
    await p.waitForSelector('#dispatch');
    await p.waitForSelector('#incoming table tbody tr');
    assert.equal(await p.locator('.workspace a:visible').count(), 5);
    assert.equal(await p.locator('#workSwitch,.workspace select').count(), 0);
    await p.setViewportSize({ width: 390, height: 844 });
    await p.click('#accountLink');
    await p.waitForSelector('#accountMenu');
    assert.equal(new URL(p.url()).pathname, '/admin');
    assert.equal(await p.locator('#accountMenu a[href="/admin"]').count(), 1);
    await p.click('#accountMenu a[href="/lk#settings"]');
    await p.waitForSelector('#profile');
    await p.click('[data-section=notifications]');
    await p.waitForSelector('#changePassword');
    assert.equal(await p.isVisible('#profile'), false);
    await p.click('#accountLink');
    await p.click('#accountMenu a[href="/admin"]');
    await p.waitForSelector('#dispatch');
    await p.setViewportSize({ width: 1440, height: 900 });
    const clients = await (await p.request.get(s.base + '/api/clients')).json();
    const clientId = clients.items.find((c) => c.email === 'release@example.test').id;
    const newCargo = await p.request.post(s.base + '/api/shipments', {
      data: {
        clientId,
        from: 'Шанхай',
        to: 'Москва',
        cargo: 'Магниты',
        weight: 10000,
        volume: 12,
        equipment: '40HC',
        places: 12,
      },
    });
    assert.equal(newCargo.status(), 200);
    await go('/admin');
    await p.click('.shipment-link');
    for (const [k, v] of Object.entries({ agreed: '1450000', received: '1000000', logistics: '820000' }))
      await p.fill('#editShipment [name=' + k + ']', v);
    await p.click('#editShipment .primary');
    await p.waitForFunction(() => document.querySelector('.money')?.innerText.includes('450'));
    const customer = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
      await customer.request.post(s.base + '/api/login', {
        data: { login: 'release@example.test', password: 'local-pass-check' },
      });
      await customer.goto(s.base + '/lk');
      await customer.click('.shipment-link', { timeout: 8000 });
      await customer.waitForSelector('#sendDoc', { timeout: 8000 });
      assert.equal(await customer.locator('#editShipment').count(), 0);
      assert.match(await customer.innerText('.shipment'), /40HC/);
      assert.match(await customer.innerText('.money'), /450\s*000/);
      for (let i = 1; i <= 2; i++) {
        await customer.setInputFiles('#sendDoc input', {
          name: 'Инвойс_v' + i + '.txt',
          mimeType: 'text/plain',
          buffer: Buffer.from('version ' + i),
        });
        await customer.click('#sendDoc .primary');
        await customer.waitForSelector('.doc a:text("Инвойс_v' + i + '")', { timeout: 8000 });
      }
      await customer.click('summary:text("История версий")');
      assert.match(await customer.innerText('.shipment'), /Архив/);
      assert.ok(await customer.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    } finally {
      await customer.close();
    }
    await go('/admin');
    await p.click('#createShipment');
    await p.selectOption('#newShipment [name=clientId]', clientId);
    for (const [k, v] of Object.entries({ from: 'Шанхай', to: 'Омск', cargo: 'Проверка груза' }))
      await p.fill('#newShipment [name=' + k + ']', v);
    await p.click('#newShipment .primary');
    await p.waitForSelector('#editShipment');
    assert.ok(p.url().includes('/admin#shipment='));
    await p.fill('#editShipment [name=trackNo]', 'TESTWAY-1042');
    await p.fill('#editShipment [name=etaFrom]', '2027-01-01');
    await p.fill('#editShipment [name=etaTo]', '2027-01-03');
    await Promise.all([p.waitForResponse(r=>r.request().method()==='PATCH'&&r.url().includes('/api/shipments/')),p.click('#editShipment .primary')]);
    await p.waitForSelector('.shipment-head:has-text("TESTWAY-1042")');
    assert.match(await p.innerText('.shipment'),/2027-01-01/);
    assert.match(await p.innerText('.shipment'),/Учтено на текущий момент/);
    await go('/tracking');
    assert.equal(await p.inputValue('[data-k=no]'), '');
    assert.equal(await p.getAttribute('[data-k=no]', 'placeholder'), 'Например: FESU5011022');
    assert.equal(await p.isVisible('.tl-out'), false);
    await p.click('.tl-go');
    await p.waitForSelector('.tl-out');
    await go('/admin');
    await p.click('.workspace a[href="/admin/calculator"]');
    await p.click('#terms summary');
    for (const k of ['length', 'width', 'height']) await p.fill('[name=' + k + ']', '100');
    assert.equal(await p.inputValue('[name=volume]'), '1');
    await go('/admin/rates');
    await p.waitForSelector('[name="markups.exw.amount"]');
    await p.waitForSelector('[name="air.perKg"]');
    assert.equal(await p.locator('#contractors .skeleton').count(),0);
    const density=p.locator('[name="lcl_rail.factor"]');
    const factor=await density.inputValue();
    await density.fill('500');
    assert.equal(await p.isEditable('[name="lcl_rail.perKg"]'),false);
    await density.fill('0');
    assert.equal(await p.isEditable('[name="lcl_rail.perKg"]'),true);
    await density.fill(factor);
    await p.fill('[name="air.perKg"]', '8.5');
    await p.click('#baseRates button.primary');
    await p.waitForSelector('text=Базовые ставки сохранены');
    await go('/admin/company');
    await p.waitForSelector('#company select');
    await p.click('#refreshFx');
    await p.waitForFunction(() => document.querySelector('#fxSnapshot').textContent.includes('CNY'));
    await go('/admin/news');
    for (const [k, v] of Object.entries({
      title: 'Перевозки по железной дороге',
      body: require('./news-fixture').body,
      author: 'Иван Тестов',
      outlet: 'Тест',
      link: 'https://example.org/article',
    }))
      await p.fill('#editor [name=' + k + ']', v);
    await p.click('#editor .primary');
    await p.waitForSelector('#publications a');
    await p.click('#theme');
    await p.keyboard.press('Escape');
    await p.click('#publications a');
    await p.waitForSelector('.src');
    assert.match(await p.innerText('.src'), /Иван Тестов/);
    assert.equal(await p.getAttribute('html', 'data-ioma-theme'), 'dark');
    for (const path of [
      ...Object.keys(titles),
      '/terminal',
      '/po-rossii',
      '/propis',
      '/telefon',
      '/etrn',
      '/ekspeditory',
      '/rabota#leads',
    ]) {
      await go(path);
      assert.equal(await p.locator('#siteHeader').count(), 1, path);
      assert.equal(await p.getAttribute('html', 'data-ioma-theme'), 'dark', path);
      assert.equal(
        await p.locator('#assistantView,#romanView,.rb-panel,#calculatorView,#loginView,#leadView').count(),
        0,
      );
      assert.equal(await p.locator('#chat').count(), path === '/ai-assistant' ? 1 : 0);
      if (path === '/tracking') {
        await p.waitForSelector('#trackView form');
        assert.equal(await p.inputValue('#trackView [data-k=no]'), '');
        assert.equal(await p.getAttribute('#trackView [data-k=no]', 'placeholder'), 'Например: FESU5011022');
        assert.equal(await p.isVisible('#trackView .tl-out'), false);
      }
      if (path === '/calculator') assert.equal(await p.locator('[name=dangerClass]').count(), 0);
    }
    await p.waitForSelector('#workView [data-pane=leads]:not([hidden])', { state: 'attached' });
    await p.setViewportSize({ width: 360, height: 790 });
    await go('/ekspeditory');
    await p.waitForSelector('#directory table');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.setViewportSize({ width: 1440, height: 900 });
    await go('/rabota');
    await p.waitForSelector('#workView.open');
    assert.equal(await p.isVisible('#homeView'), false);
    await p.waitForSelector('#siteHeader #theme', { state: 'attached' });
    assert.equal(await p.locator('.cx-nav,#cxSetBar,.staff-tools').count(), 0);
    await p.click('.crm-index summary');
    await p.click('.crm-index a[href="#tasks"]');
    await p.waitForSelector('[data-pane=tasks]:not([hidden])', { state: 'attached' });
    const tabs = await p
      .locator('#workView [data-pane]')
      .evaluateAll((list) => list.map((x) => x.dataset.pane));
    for (const tab of tabs) {
      assert.equal(await p.locator('.crm-index a[href="#' + tab + '"]').count(), 1, tab);
      await p.evaluate((t) => window.CX.show(t), tab);
      await p.waitForSelector('[data-pane="' + tab + '"]:not([hidden])', { state: 'attached' });
    }
    await p.click('.crm-index summary');
    await p.click('.crm-index a[href="#knowledge"]');
    await p.waitForSelector('#logisticsReader[open]');
    await p.waitForSelector('#logisticsReader .folio-row');
    await p.click('#logisticsReader [data-ref]');
    await p.waitForSelector('#knowledgeBook[open]');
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
