'use strict';

const { parseDocument, DomUtils: dom } = require('htmlparser2');
const clean = (value) =>
  String(value || '')
    .replace(/\s+/g, ' ')
    .trim();
function extract(html) {
  const doc = parseDocument(html);
  const all = dom.findAll(() => true, doc.children);
  const metadata = all.find((n) => n.name === 'meta' && n.attribs.name?.toLowerCase() === 'author');
  let author = clean(metadata?.attribs.content),
    body = '';
  for (const n of all.filter((n) => n.name === 'script' && n.attribs.type === 'application/ld+json')) {
    try {
      const json = JSON.parse(dom.textContent(n));
      for (const row of [json].flat().flatMap((x) => x?.['@graph'] || x)) {
        if (!/Article|Reportage/i.test(row?.['@type'])) continue;
        const names = [row.author]
          .flat()
          .map((a) => clean(typeof a === 'string' ? a : a?.name))
          .filter(Boolean);
        if (names.length) author = names.join(', ');
        if (typeof row.articleBody === 'string' && row.articleBody.length > body.length)
          body = row.articleBody.trim();
      }
    } catch {}
  }
  for (const n of all)
    if (['nav', 'aside', 'form', 'footer', 'script', 'style', 'noscript', 'template'].includes(n.name))
      dom.removeElement(n);
  for (const kind of ['articleBody', 'article', 'main', 'body']) {
    const regions = dom.findAll(
      (n) => (kind === 'articleBody' ? n.attribs.itemprop === kind : n.name === kind),
      doc.children,
    );
    if (!regions.length) continue;
    const texts = regions.map((region) =>
      dom
        .findAll((n) => n.name === 'p', region.children)
        .map((n) => clean(dom.textContent(n)))
        .filter((t) => t.length >= 30)
        .join('\n\n'),
    );
    for (const value of texts) if (value.length > body.length) body = value;
    if (body.length >= 500 || kind !== 'body') break;
  }
  return { body, author: author.slice(0, 150) };
}
function substantial(paragraphs) {
  const distinct = new Set(paragraphs.map(clean).filter((t) => t.length >= 60));
  return distinct.size >= 4 && Array.from(distinct).join(' ').length >= 900;
}
function verify(para, src) {
  if (!substantial(para)) throw Error('Для разбора недостаточно подробностей.');
  const digits = (s) =>
    s
      .replace(/(\d)[\s\u00a0](?=\d{3}\b)/g, '$1')
      .replace(/,/g, '.')
      .match(/\d+(?:\.\d+)?/g) || [];
  const source = new Set(digits(src));
  if (digits(para.join(' ')).some((n) => !source.has(n)))
    throw Error('Числа в статье требуют сверки с источником.');
  const original = clean(src).toLowerCase();
  if (
    para.some((p) => {
      const text = clean(p).toLowerCase();
      return text.length >= 110 && original.includes(text);
    })
  )
    throw Error('Нужен самостоятельный текст.');
}
module.exports = { extract, substantial, verify };
