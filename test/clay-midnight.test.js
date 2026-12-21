'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('clay and midnight themes keep the specified tokens and existing theme storage key', () => {
  const css = read('clay-midnight.css');
  const app = read('app.js');
  assert.match(css, /html\[data-theme="clay"\]/);
  assert.match(css, /html\[data-theme="midnight"\]/);
  for (const token of ['#F6F3EE', '#FFFFFF', '#E6E0D6', '#EFECE6', '#1C1917', '#57534E', '#B45309', '#92400E', '#0F1419', '#171E26', '#26303D', '#1E2733', '#F3F4F6', '#9CA3AF', '#D97706', '#F59E0B']) {
    assert.ok(css.includes(token), token);
  }
  assert.match(css, /font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif/);
  assert.match(app, /safeSetStorage\('iomastavka_theme3',mode\)/);
  assert.match(app, /setAttribute\('data-theme',dark\?'midnight':'clay'\)/);
});

test('one modal controller owns view visibility, escape, backdrop and native dialogs', () => {
  const css = read('clay-midnight.css');
  const controller = read('modal-controller.js');
  const html = read('index.html');
  assert.match(css, /\.view-layer:not\(\.open\),\s*dialog:not\(\[open\]\)\s*\{\s*display:\s*none !important;\s*pointer-events:\s*none !important;/);
  assert.match(controller, /window\.IOMA_MODAL = \{ open, openDialog, close, closeOthers \}/);
  assert.match(controller, /event\.key !== 'Escape'/);
  assert.match(controller, /target === view && pointerDownTarget === view/);
  assert.match(html, /\/modal-controller\.js\?v=/);
  assert.match(html, /\/clay-midnight\.css\?v=/);
});

test('public home uses two estimate tabs and leaves staff route out of the replacement navigation', () => {
  const app = read('app.js');
  const home = read('home-quick.js');
  assert.match(app, /Инструменты ВЭД/);
  assert.match(app, /Калькулятор объёма/);
  assert.match(app, /Как мы работаем/);
  assert.match(app, /Отследить груз/);
  assert.match(app, /if \(!\['ru', 'en', 'zh'\]\.includes\(item\.dataset\.lang\)\) item\.remove\(\)/);
  assert.doesNotMatch(app.slice(app.indexOf("nav.innerHTML"), app.indexOf("nav.querySelector")), /workView|rabota/i);
  assert.match(home, /const tabs=\['invoiceTab','shippingTab'\]/);
  assert.match(home, /\|\|'invoiceTab'\)/);
});

test('server exposes the new stylesheet, controller and allowlisted Inter font subsets', () => {
  const server = read('server.js');
  assert.match(server, /app\.get\('\/clay-midnight\.css'/);
  assert.match(server, /app\.get\('\/modal-controller\.js'/);
  assert.match(server, /'lora','manrope','inter'/);
  assert.match(server, /@fontsource',family,'files',file/);
});
