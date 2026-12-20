'use strict';
// Fontsource packages (Google Fonts, OFL / Apache / Ubuntu). Cache only the faces actually requested.
const fs = require('node:fs/promises'),
  path = require('node:path');
const catalog = require('./font-catalog.json');
const faces = new Map(),
  families = new Map(),
  inflight = new Map();
for (const [name, [id, ru, latin, bold, italic]] of Object.entries(catalog)) {
  if (!/^[a-z0-9-]+$/.test(id) || !/^[a-zA-Z0-9 ._-]+$/.test(name)) continue;
  const rules = [];
  for (const subset of [ru && 'cyrillic', latin && 'latin'].filter(Boolean)) {
    for (const weight of bold ? [400, 700] : [400])
      for (const style of italic ? ['normal', 'italic'] : ['normal']) {
        const file = [id, subset, weight, style].join('-') + '.woff2';
        faces.set(file, { id, name });
        const range = subset === 'cyrillic' ? 'U+0400-052F,U+20BD' : 'U+0000-03FF,U+2000-206F,U+20AC,U+2116';
        rules.push(
          '@font-face{font-family:"' +
            name +
            '";font-weight:' +
            weight +
            ';font-style:' +
            style +
            ';font-display:swap;src:url("/library-fonts/' +
            file +
            '") format("woff2");unicode-range:' +
            range +
            '}',
        );
      }
  }
  families.set(name, rules.join('\n'));
}
async function download(dir, file, id) {
  const url = 'https://cdn.jsdelivr.net/npm/@fontsource/' + id + '@5/files/' + file;
  const r = await fetch(url, { signal: AbortSignal.timeout(9000), redirect: 'error' });
  if (!r.ok || Number(r.headers.get('content-length')) > 2000000) throw Error('font unavailable');
  const bytes = Buffer.from(await r.arrayBuffer());
  if (bytes.length > 2000000 || bytes.toString('ascii', 0, 4) !== 'wOF2') throw Error('unknown font');
  await fs.mkdir(dir, { recursive: true });
  const dest = path.join(dir, file);
  await fs.writeFile(dest + '.part', bytes);
  await fs.rename(dest + '.part', dest);
}
function setup(app, portal, dataDir) {
  const dir = path.join(dataDir, 'webfonts');
  const allowed = (req, name) =>
    Object.values(portal.store.load().settings?.siteEdits?.design || {}).some((d) => d.font === name) ||
    portal.roleOf(req).role === 'admin';
  app.get('/library-fonts.css', (req, res) => {
    const name = String(req.query.family || '');
    if (!families.has(name) || !allowed(req, name)) return res.sendStatus(404);
    if (!families.get(name))
      return res.redirect(
        'https://fonts.googleapis.com/css2?family=' + encodeURIComponent(name) + '&display=swap',
      );
    res.type('css').send(families.get(name));
  });
  app.get('/library-fonts/:file', async (req, res) => {
    const file = req.params.file,
      f = faces.get(file);
    if (!f || !allowed(req, f.name)) return res.sendStatus(404);
    try {
      const dest = path.join(dir, file);
      try {
        await fs.access(dest);
      } catch {
        if (!inflight.has(file))
          inflight.set(
            file,
            download(dir, file, f.id).finally(() => inflight.delete(file)),
          );
        await inflight.get(file);
      }
      res.sendFile(dest, { maxAge: '30d' });
    } catch {
      res.sendStatus(503);
    }
  });
}
module.exports = { setup };
