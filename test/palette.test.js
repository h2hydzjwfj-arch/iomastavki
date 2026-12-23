'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const root = path.resolve(__dirname, '..');
test('В интерфейсе отсутствуют исторические терракотовые оттенки', () => {
  const bad = /#(?:c96442|ff6a00|ff5a1f|d97743|c2410c|d35400|c8643b|d47500)\b|\borange\b/i;
  const candidates = fs.readdirSync(root).filter((f) => /\.(css|js|html)$/.test(f));
  assert.deepEqual(
    candidates.filter((f) => bad.test(fs.readFileSync(path.join(root, f), 'utf8'))),
    [],
  );
  const tokens = fs.readFileSync(path.join(root, 'controls.css'), 'utf8');
  assert.match(tokens, /data-ioma-theme=.dark./);
  for (const key of ['--green', '--paper', '--ink', '--surface'])
    assert.equal(tokens.split(key + ':').length, 3);
});
test('Самостоятельные статьи используют те же токены и контроллер темы', () => {
  const html = require('../seo').page({
    site: 'https://example.test',
    path: '/stati',
    title: 'Тест',
    desc: 'Тест',
    body: '<h1>Тест</h1>',
  });
  assert.ok(html.includes('href="/site.css"'));
  assert.ok(html.includes('src="/shell.js"'));
  assert.ok(html.includes('id="theme"') && !html.includes('id="articleTheme"'));
  assert.equal((html.match(/<h1>/g) || []).length, 1);
});
