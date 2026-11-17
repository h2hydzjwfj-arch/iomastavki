const test = require('node:test');
const assert = require('node:assert');
const zlib = require('zlib');
const M = require('../reminders');

function env() {
  const db = { settings: {} }, sent = [];
  const ctx = { store: { load: () => db, save: () => {} }, tg: { ready: () => true, send: async (c, t) => sent.push(t) } };
  return { db, sent, R: M.make(ctx) };
}

test('напоминание про XML создаётся один раз, откладывается и закрывается файлом', async () => {
  const { db, sent, R } = env();
  assert.strictEqual(R.due(db).length, 1);
  assert.strictEqual(R.due(db)[0].id, 'kontur-xml');
  R.list(db); assert.strictEqual(db.settings.adminReminders.length, 1);
  assert.strictEqual(R.name(db), 'Рома');
  process.env.TELEGRAM_CHAT_ID = '1';
  assert.strictEqual(await R.tgTick(), 1);
  assert.strictEqual(await R.tgTick(), 0);
  assert.match(sent[0], /Рома, напоминаю/);
  R.act('kontur-xml', { action: 'snooze', minutes: 10080 });
  assert.strictEqual(R.due(db).length, 0);
  assert.ok(db.settings.adminReminders[0].nextAt > Date.now() + 6 * 864e5);
  R.keep({ name: 'doc.xml', text: '<Файл ИдФайл="ААА"/>', reminder: 'kontur-xml' });
  assert.strictEqual(db.settings.adminReminders[0].status, 'done');
  assert.strictEqual(db.settings.claudeInbox.length, 1);
});

test('своё напоминание на выбранное время; входящие хранят не больше 30 файлов', () => {
  const { db, R } = env();
  R.act('kontur-xml', { action: 'off' });
  const r = R.add({ title: 'Позвонить агенту', at: new Date(Date.now() - 1000).toISOString() });
  assert.deepStrictEqual(R.due(db).map(x => x.id), [r.id]);
  for (let i = 0; i < 35; i++) R.keep({ name: 'f' + i + '.txt', text: 'x' });
  assert.strictEqual(db.settings.claudeInbox.length, 30);
});

test('XML из Контура в windows-1251 и архив .zip читаются', () => {
  const xml = Buffer.concat([Buffer.from('<?xml version="1.0" encoding="windows-1251"?><Документ Имя="', 'latin1'), Buffer.from([0xc0, 0xc0, 0xc0]), Buffer.from('"/>', 'latin1')]);
  assert.match(M.xmlText(xml, "a.xml"), /="ААА"/);
  // zip с одним сжатым .xml и подписью .sig
  const data = zlib.deflateRawSync(xml), name = Buffer.from('ON_ETRN.xml');
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(data.length, 18); local.writeUInt16LE(name.length, 26);
  const cen = Buffer.alloc(46); cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(8, 10); cen.writeUInt32LE(data.length, 20); cen.writeUInt16LE(name.length, 28); cen.writeUInt32LE(0, 42);
  const body = Buffer.concat([local, name, data]), cd = Buffer.concat([cen, name]);
  const eocd = Buffer.alloc(22); eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(1, 8); eocd.writeUInt16LE(1, 10); eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(body.length, 16);
  const t = M.xmlText(Buffer.concat([body, cd, eocd]), 'архив.zip');
  assert.match(t, /ON_ETRN\.xml/); assert.match(t, /="ААА"/);
});
