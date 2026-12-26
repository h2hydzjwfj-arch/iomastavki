'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { header, layout, titles, adminFiles } = require('../public-site');
const read = (f) => fs.readFileSync(require('node:path').join(__dirname, '..', f), 'utf8');
test('Оболочка без старых скрытых форм и виджетов', () => {
  for (const p of Object.keys(titles)) {
    const html = layout({ p, title: titles[p], body: '' });
    assert.doesNotMatch(
      html,
      /view-layer|assistantView|robot-ui|legacy-calculator|modalRoot|theme-v3|crm-access/,
    );
    assert.equal(html.match(/id="theme"/g).length, 1);
    assert.equal(html.match(/id="siteHeader"/g).length, 1);
    for (const file of adminFiles) assert.ok(!html.includes('src="/' + file));
  }
});
test('Главное меню и настройки аккаунта разделены для каждой роли', () => {
  for (const role of ['guest', 'client', 'admin']) {
    const html = header('/', { role });
    const nav = html.split('<nav id="publicLinks"')[1].split('</nav>')[0];
    assert.match(html, /id="burger"[^>]*aria-controls="siteMenu"/);
    assert.ok(html.includes('id="siteMenu"'));
    assert.ok(!html.includes('id="nav"'));
    assert.equal(html.includes('id="accountLink"'), role !== 'guest');
    for (const path of [
      '/services',
      '/calculator',
      '/tracking',
      '/cases',
      '/news',
      '/contacts',
      '/knowledge',
      '/tnved',
      '/tools/volume',
    ]) {
      assert.ok(html.includes('href="' + path + '"'));
      assert.ok(nav.includes('href="' + path + '"'));
    }
    assert.ok(!nav.includes('href="/admin"'));
    assert.ok(!html.includes('/ai-assistant'));
    assert.equal(html.includes('href="/admin"'), role === 'admin');
    assert.equal(nav.includes('Мои заявки'), false);
    assert.equal(html.includes('id="signIn"'), role === 'guest');
  }
});
test('Приватные модули существуют и не содержат вторую оболочку', () => {
  for (const file of adminFiles) assert.ok(read(file).length > 0, file);
  const crm = read('crm.html');
  assert.match(crm, /id="workView"/);
  assert.doesNotMatch(
    crm,
    /id="(assistant|login|lead|calculator|account|track|cabinet)View"|<script|<header|data-main-robot/,
  );
  assert.match(read('studio.js'), /logisticsReader/);
  assert.match(read('book.css'), /#knowledgeBook\[open\]/);
});
test('У помощника единая точка входа', () => {
  assert.equal(read('site.js').match(/api\('\/api\/logist'/g).length, 1);
  assert.doesNotMatch(read('server.js'), /app.post\('\/api\/ai'/);
  assert.doesNotMatch(read('portal-ui.js'), /assistantView|chatMessages|IOMA_ROBOT/);
});
