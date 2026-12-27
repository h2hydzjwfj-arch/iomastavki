'use strict';
const test = require('node:test');
const assert = require('node:assert');
const NP = require('../news-pub');
function mem() {
  let d = { settings: {} };
  return {
    load: () => d,
    save: (x) => {
      d = x;
    },
  };
}
test('новость: свой текст, источник, дата, без повторной публикации', async () => {
  const store = mem();
  const ai = {
    enabled: () => true,
    run: async () =>
      JSON.stringify({
        title: 'ААА: новые правила',
        lead: 'Коротко ААА.',
        paras: require('./news-fixture').paras,
        impact: ['Проверьте ААА', 'Уточните маршрут'],
      }),
  };
  const items = [
    {
      title: 'ААА ввела правила - Издание ААА',
      link: 'https://example.com/a',
      date: '2026-11-10T09:00:00Z',
      description: 'ААА',
    },
  ];
  const N = NP.make({
    store,
    ai,
    fetchSource: async () => require('./news-fixture').source,
    newsItems: async () => items,
  });
  const r = await N.run(3);
  assert.strictEqual(r.done, 1);
  const p = N.posts()[0];
  assert.strictEqual(p.outlet, 'Издание ААА');
  assert.strictEqual(p.link, 'https://example.com/a');
  assert.ok(/^aaa-novye-pravila-[0-9a-f]{6}$/.test(p.slug));
  const html = NP.articleBody(p);
  assert.ok(
    html.includes('Источник') && html.includes('https://example.com/a') && html.includes('10 ноября 2026'),
  );
  assert.strictEqual((await N.run(3)).done, 0);
});

test('no auto publication from snippets, unverified figures or unrelated navigation', async () => {
  const { extract, verify } = require('../article-source');
  const { paras, source } = require('./news-fixture');
  assert.throws(() => verify([...paras, 'Цена 987654'], source));
  assert.throws(() => verify(['Коротко'], source));
  assert.deepEqual(
    extract(
      '<nav><p>Лента</p></nav><meta name="author" content="Автор"><main><article><p>' +
        source +
        '</p></article><aside>Прочее</aside></main>',
    ),
    { body: source, author: 'Автор' },
  );
  assert.equal(
    extract(
      '<script type="application/ld+json">{"@type":"NewsArticle","articleBody":"Текст статьи"}</script>',
    ).body,
    'Текст статьи',
  );
  const N = NP.make({
    store: mem(),
    ai: { enabled: () => true, run: async () => assert.fail() },
    fetchSource: async () => '',
    newsItems: async () => [{ title: 'Заголовок', source: 'СМИ', link: 'https://example.test/a' }],
  });
  assert.equal((await N.run()).done, 0);
  assert.equal(N.posts().length, 0);
});

test('Обновление короткого материала сохраняет адрес, первую редакцию и ручные правки', async () => {
  const { source, paras } = require('./news-fixture'),
    store = mem();
  const old = {
    slug: 'old',
    title: 'Кратко',
    link: 'https://example.com/a',
    outlet: 'Журнал',
    srcTitle: 'Перевозка',
    paras: ['Анонс'],
  };
  const N = NP.make({
    store,
    ai: {
      enabled: () => true,
      run: async () =>
        JSON.stringify({
          title: 'Подробный разбор',
          lead: 'О поставках',
          paras,
          impact: ['Уточните график', 'Проверьте документы'],
        }),
    },
    fetchSource: async () => ({ body: source, author: 'Иван Петров' }),
    newsItems: async () => [],
  });
  N.save([old, { ...old, slug: 'manual', updatedAt: '2026-12-01' }]);
  assert.equal((await N.run()).done, 1);
  assert.equal(N.bySlug('old').originalAuthor, 'Иван Петров');
  assert.deepEqual(N.bySlug('old').firstEdition.paras, ['Анонс']);
  assert.deepEqual(N.bySlug('manual').paras, ['Анонс']);
  assert.equal((await N.run()).done, 0);
});

test('Сбой двух источников не блокирует следующую статью в архиве', async () => {
  const attempted = new Set();
  const N = NP.make({
    store: mem(),
    ai: { enabled: () => true, run: async () => assert.fail() },
    newsItems: async () => [],
    fetchSource: async (url) => {
      attempted.add(url);
      return '';
    },
  });
  N.save(
    ['one', 'two', 'three'].map((slug) => ({
      slug,
      link: 'https://example.org/' + slug,
      outlet: 'Журнал',
      srcTitle: 'Перевозки',
      paras: ['Анонс'],
    })),
  );
  await N.run();
  assert.equal(attempted.size, 2);
  await N.run();
  assert.equal(attempted.size, 3);
});

test('Разбор с указанием авторов попадает в ленту, короткая архивная заметка остаётся по старому адресу', () => {
  const item = {
    slug: 'article',
    title: 'Перевозка',
    outlet: 'Журнал',
    link: 'https://example.test/item',
    author: 'Редакция',
    originalAuthor: 'Автор источника',
    paras: require('./news-fixture').paras,
  };
  assert.equal(NP.readyForIndex(item), true);
  const html = NP.articleBody(item);
  assert.ok(html.includes('Автор источника') && html.includes('Автор разбора: Редакция'));
  assert.equal(NP.readyForIndex({ ...item, paras: ['Анонс', 'Два предложения.'] }), false);
  assert.equal(NP.readyForIndex({ ...item, link: '' }), false);
});
