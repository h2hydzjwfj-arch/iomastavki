'use strict';
// Only fixed English keywords leave the service. Never send article text, contacts or documents.
const topics = [
  [/поезд|ржд|железнодорож|ж[\s/]?д|транссиб|бам(?![а-я])/iu, 'freight train', 'Железнодорожные перевозки'],
  [/морск|портов|фрахт|паром|судно/iu, 'container port', 'Морской терминал'],
  [/авиа|самол[её]т|аэропорт/iu, 'cargo airplane', 'Авиаперевозки'],
  [/авто|фур[аы]|дорог|грузовик/iu, 'freight truck', 'Автомобильные перевозки'],
  [/тамож|документ|пошлин|налог|деклар|э[тп]рн/iu, 'customs documents', 'Документы для импорта'],
  [/валют|рубл|доллар|юан|финанс/iu, 'banknotes', 'Курсы валют'],
  [/.*/u, 'logistics warehouse', 'Складская логистика'],
];
const cache = new Map();
function topic(post) {
  for (const section of [post.title, [post.lead, ...post.paras].join(' ')]) {
    const hit = topics.slice(0, -1).find(([re]) => re.test(section));
    if (hit) return hit;
  }
  return topics.at(-1);
}
async function images(post) {
  const [, q, alt] = topic(post);
  const cached = cache.get(q);
  if (cached?.until > Date.now()) return cached.data;
  const data = (async () => {
    if (process.env.PEXELS_API_KEY) {
      try {
        const url = new URL('https://api.pexels.com/v1/search');
        url.search = new URLSearchParams({
          query: q,
          orientation: 'landscape',
          per_page: '12',
          locale: 'en-US',
        });
        const response = await fetch(url, {
          headers: { Authorization: process.env.PEXELS_API_KEY },
          redirect: 'error',
          signal: AbortSignal.timeout(4000),
        });
        if (response.ok) {
          const json = await response.json();
          const list = json.photos
            .filter(
              (x) =>
                /^https:\/\/images\.pexels\.com\/photos\//.test(x.src?.large) &&
                /^https:\/\/(www\.)?pexels\.com\/photo\//.test(x.url),
            )
            .map((x) => ({
              url: x.src.large,
              source: x.url,
              author: x.photographer || 'Pexels',
              license: 'Pexels',
              alt,
            }));
          if (list.length) return list;
        }
      } catch {}
    }
    try {
      const url = new URL('https://api.openverse.org/v1/images/');
      url.search = new URLSearchParams({
        q,
        license: 'cc0,pdm',
        category: 'photograph',
        aspect_ratio: 'wide',
        page_size: '12',
        mature: 'false',
      });
      const response = await fetch(url, { signal: AbortSignal.timeout(4500) });
      if (!response.ok) return [];
      const list = (await response.json()).results;
      return list
        .filter(
          (x) =>
            !x.mature &&
            ['cc0', 'pdm'].includes(x.license) &&
            /^https:\/\//.test(x.foreign_landing_url) &&
            /^https:\/\/api\.openverse\.org\/v1\/images\/[\da-f-]+\/thumb\//.test(x.thumbnail),
        )
        .map((x) => ({
          url: x.thumbnail,
          source: x.foreign_landing_url,
          author: x.creator || 'Openverse',
          license: x.license.toUpperCase(),
          alt,
        }));
    } catch {
      return [];
    }
  })();
  cache.set(q, { data, until: Date.now() + 6 * 3600e3 });
  const list = await data;
  if (!list.length) cache.set(q, { data, until: Date.now() + 900000 });
  return list;
}
async function illustrate(post) {
  const list = await images(post);
  if (!list.length) return [];
  const start = (parseInt(post.slug.slice(-6), 16) || 0) % list.length;
  return [...list.slice(start), ...list.slice(0, start)].slice(0, 2);
}
module.exports = { topic, illustrate };
