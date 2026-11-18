'use strict';
const test = require('node:test'); const assert = require('node:assert'); const zlib = require('zlib');
const { zip } = require('../zipw');
test('zip: валидный архив с UTF-8 именами и уникальными файлами', () => {
  const z = zip([{ name: 'Инвойс.pdf', data: Buffer.from('AAA'.repeat(100)) }, { name: 'Инвойс.pdf', data: '9999' }]);
  assert.strictEqual(z.readUInt32LE(z.length - 22), 0x06054b50);
  assert.strictEqual(z.readUInt16LE(z.length - 12), 2);
  const n = z.readUInt16LE(26); assert.strictEqual(z.slice(30, 30 + n).toString('utf8'), 'Инвойс.pdf');
  const size = z.readUInt32LE(18); const body = z.slice(30 + n, 30 + n + size);
  assert.strictEqual(zlib.inflateRawSync(body).toString(), 'AAA'.repeat(100));
  assert.ok(z.includes(Buffer.from('Инвойс (2).pdf')));
});
