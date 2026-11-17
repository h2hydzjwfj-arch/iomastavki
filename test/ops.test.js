const test = require('node:test');
const assert = require('node:assert');
const O = require('../ops');

function env() {
  const db = { users: [{ id: 'u1', name: 'Клиент', email: 'c@x.ru', tgChatId: '55' }], shipments: [{ id: 's1', number: 'IO-1', clientId: 'u1', trackNo: 'TGHU1234567', status: 'transit', events: [] }], settings: {} };
  const told = [], admin = [];
  const ctx = { store: { load: () => db, save: () => {} }, tg: { ready: () => true, send: async (c, t) => admin.push(t), sendDocument: async (c, b, n, t) => admin.push(n + ' ' + t) }, mail: { enabled: () => false },
    tellUser: async (u, s, t) => { told.push(t); return { telegram: true }; }, rateDb: () => ({ records: [
      { company: 'A', from: 'Shanghai', to: 'Москва', mode: 'rail', basis: 'container', container: '40HC COC', rate: 9600, currency: 'USD', validUntil: '2099-01-01' },
      { company: 'B', from: 'Shanghai', to: 'Москва', mode: 'rail', basis: 'container', container: '40HC COC', rate: 9100, currency: 'USD', validUntil: '2000-01-01' },
      { company: 'C', from: 'Shanghai', to: 'Москва', mode: 'rail', basis: 'container', container: '40HC COC', rate: 9300, currency: 'USD', validUntil: '' }] }),
    rateMatch: () => true, SITE: 'https://x' };
  process.env.TELEGRAM_CHAT_ID = '777';
  return { db, told, admin, O: O.make(ctx) };
}

test('ops: дислокация → км, срок, «подходит» клиенту один раз; «прибыл» → отсчёт хранения', async () => {
  const { db, told, O: o } = env();
  const r = await o.applyDisloc('TGHU1234567 ст. Тайшет 17.11.2026 осталось 3 800 км');
  assert.ok(r.ok); const s = db.shipments[0];
  assert.strictEqual(s.kmLeft, 3800); assert.ok(s.etaFrom && s.etaTo && s.etaFrom <= s.etaTo);
  assert.strictEqual(told.length, 1); assert.match(told[0], /подходит/);
  await o.applyDisloc('TGHU1234567 осталось 2 000 км'); assert.strictEqual(told.length, 1);
  s.freeDays = 3;
  await o.applyDisloc('TGHU1234567 прибыл на станцию назначения 0 км');
  assert.ok(s.arrivedAt); assert.strictEqual(told.length, 2); assert.match(told[1], /прибыл/);
});

test('ops: простой — напоминание за день, в последний день и при простое', async () => {
  const { db, told, O: o } = env(); const s = db.shipments[0];
  const t = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10), back = n => new Date(new Date(t + 'T12:00:00Z').getTime() - n * 864e5).toISOString().slice(0, 10);
  Object.assign(s, { arrivedAt: back(1), freeDays: 3, storageRate: 2500 });
  await o.storageReminders(); assert.match(told.pop(), /Завтра/);
  Object.assign(s, { arrivedAt: back(5), storageSent: {} });
  await o.storageReminders(); assert.match(told.pop(), /простаивает на станции 3 суток.*7 500/);
});

test('ops: сравнение ставок — лучшая среди действующих, просроченные отмечены; резервная копия', async () => {
  const { admin, O: o } = env();
  const g = o.rateCompare('Shanghai', 'Москва', 'rail')[0];
  assert.strictEqual(g.items.find(x => x.best).company, 'C');
  assert.ok(g.items.find(x => x.company === 'B').expired);
  const b = await o.backup(true); assert.match(b.name, /iomastavka-backup-\d{4}-\d\d-\d\d\.json\.gz/); assert.ok(admin.some(x => /backup/.test(x)));
});
