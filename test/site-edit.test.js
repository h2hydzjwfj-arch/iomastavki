'use strict';
const test = require('node:test'), assert = require('node:assert');
const API = require('../site-edit-api');

function app() {
  const routes = {}; let data = { settings: {} };
  const reg = m => (p, ...h) => { routes[m + ' ' + p] = h[h.length - 1]; };
  const a = { get: reg('GET'), post: reg('POST') };
  API.setup(a, { store: { load: () => data, save: d => { data = JSON.parse(JSON.stringify(d)); } }, admin: (q, r, n) => n(), DATA_DIR: '/tmp' });
  const call = (m, p, body) => new Promise(ok => { const res = { set() {}, status() { return res; }, json: o => ok(o), end: () => ok(null) }; routes[m + ' ' + p]({ body: body || {}, who: { name: 'Админ' } }, res); });
  return { call, get data() { return data; } };
}

test('правки сайта: каждая — версия в истории; «Назад» и возврат к любой версии', async () => {
  const s = app();
  await s.call('POST', '/api/site/edits/text', { key: '#hx>p:nth-of-type(1)', text: 'Первый' });
  await s.call('POST', '/api/site/edits/text', { key: '#hx>p:nth-of-type(1)', text: 'Второй' });
  await s.call('POST', '/api/site/edits/layout', { ops: [{ id: 'a1', t: 'hide', key: '#hx' }], what: 'Блок скрыт' });
  let h = (await s.call('GET', '/api/site/edits/history')).items;
  assert.deepStrictEqual(h.map(v => v.what), ['Блок скрыт', 'Текст', 'Текст']);
  await s.call('POST', '/api/site/edits/restore', { id: 'last' });       // «Назад»: скрытие отменено
  let e = (await s.call('GET', '/api/site/edits'));
  assert.deepStrictEqual(e.layout, []); assert.strictEqual(e.texts['#hx>p:nth-of-type(1)'], 'Второй');
  h = (await s.call('GET', '/api/site/edits/history')).items;
  await s.call('POST', '/api/site/edits/restore', { id: h[h.length - 1].id }); // к самой первой версии — до всех правок
  e = (await s.call('GET', '/api/site/edits'));
  assert.strictEqual(e.texts['#hx>p:nth-of-type(1)'], undefined);
  assert.match((await s.call('GET', '/api/site/edits/history')).items[0].what, /Возврат к версии/);
});

test('Публичные реквизиты содержат только явно выбранные поля и поддерживают откат', async () => {
  const s = app(), path = '/api/site/edits';
  const save = body => s.call('POST', path + '/company', body);
  const read = async () => (await s.call('GET', path)).companyCard;
  assert.equal(await read(), null);
  assert.equal((await save({name:'Тест',inn:'not-a-number'})).ok,false);
  const fields = {name:'Тест',inn:'1234567890',ogrn:''};
  await save({...fields, secret:'private'});
  assert.deepStrictEqual(await read(),fields);
  await save({remove:true});
  assert.equal(await read(),null);
  await s.call('POST', path+'/restore',{id:'last'});
  assert.deepStrictEqual(await read(),fields);
});
