'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function localAsset(raw) {
  const clean = String(raw || '').split(/[?#]/, 1)[0];
  if (!clean || /^(?:[a-z]+:)?\/\//i.test(clean) || clean.startsWith('data:')) return null;
  return path.join(root, clean.replace(/^\//, ''));
}

test('локальные JS и CSS ресурсы из index.html существуют', () => {
  const refs = [];
  for (const m of html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)) refs.push(['script', m[1]]);
  for (const m of html.matchAll(/<link\b[^>]*\bhref=["']([^"']+\.css(?:\?[^"']*)?)["'][^>]*>/gi)) refs.push(['stylesheet', m[1]]);

  const missing = refs
    .map(([kind, raw]) => ({ kind, raw, file: localAsset(raw) }))
    .filter(x => x.file && !fs.existsSync(x.file))
    .map(x => x.kind + ': ' + x.raw);

  assert.deepStrictEqual(missing, [], 'index.html ссылается на отсутствующие локальные ресурсы');
  assert.ok(refs.some(x => x[0] === 'script'), 'в index.html должны быть JS-ресурсы');
});

test('локальные JS-файлы не подключены повторно под разными query-параметрами', () => {
  const refs = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+\.js(?:\?[^"']*)?)["'][^>]*>/gi)]
    .map(m => m[1].split(/[?#]/, 1)[0])
    .filter(x => x.startsWith('/') && !x.startsWith('//'));
  const seen = new Set();
  const duplicates = [];
  for (const ref of refs) {
    if (seen.has(ref)) duplicates.push(ref);
    seen.add(ref);
  }
  assert.deepStrictEqual(duplicates, [], 'один и тот же JS-файл подключён более одного раза');
});

test('критические producer-скрипты загружаются раньше потребителей', () => {
  const order = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+\.js(?:\?[^"']*)?)["'][^>]*>/gi)]
    .map(m => m[1].split(/[?#]/, 1)[0].replace(/^\//, ''));
  const position = name => order.indexOf(name);
  const pairs = [
    ['i18n-more.js', 'i18n-v3.js'],
    ['d3-geo.min.js', 'globe-geo.js'],
    ['crm-kit.js', 'crm-ui.js'],
    ['crm-kit.js', 'crm-calc-ui.js'],
    ['crm-kit.js', 'crm-fact-ui.js'],
    ['crm-kit.js', 'crm-tasks-ui.js'],
    ['crm-kit.js', 'crm-clients-ui.js'],
    ['crm-kit.js', 'crm-rates-ui.js'],
    ['ved.js', 'crm-calc-ui.js'],
    ['contract.js', 'crm-calc-ui.js'],
    ['fact.js', 'crm-fact-ui.js'],
    ['track.js', 'portal-ui.js'],
    ['kb.js', 'portal-ui.js'],
    ['etrn-assist-ui.js', 'portal-ui.js'],
    ['ops-ui.js', 'portal-ui.js'],
    ['site-custom.js', 'hub.js'],
    ['pages-ui.js', 'hub.js'],
    ['robot-ui.js', 'hub.js'],
    ['portal-ui.js', 'hub.js']
  ];
  for (const [producer, consumer] of pairs) {
    assert.notEqual(position(producer), -1, 'не подключён producer ' + producer);
    assert.notEqual(position(consumer), -1, 'не подключён consumer ' + consumer);
    assert.ok(position(producer) < position(consumer), producer + ' должен загружаться раньше ' + consumer);
  }
});

test('ID страниц и цели навигации согласованы', () => {
  const ids = [...html.matchAll(/\\bid=["']([^"']+)["']/g)].map(m => m[1]);
  const duplicates = ids.filter((id, i) => ids.indexOf(id) !== i);
  assert.deepStrictEqual([...new Set(duplicates)], [], 'в index.html есть повторяющиеся id');

  const aliases = { calculator: 'calculatorView', news: 'newsView', forwarders: 'forwardersView', assistant: 'assistantView', customs: 'customsView' };
  const dynamicViews = new Set(['hubView', 'settingsView']);
  const targets = [...new Set([...html.matchAll(/\\bdata-open-view=["']([^"']+)["']/g)].map(m => m[1]))];
  const missing = targets.filter(target => {
    const id = aliases[target] || target;
    return !ids.includes(id) && !dynamicViews.has(id);
  });
  assert.deepStrictEqual(missing, [], 'data-open-view ссылается на отсутствующую страницу');
});
