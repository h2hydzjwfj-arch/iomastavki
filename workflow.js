'use strict';
const crypto = require('node:crypto'),
  fact = require('./fact');
const rules = {
  'Новая заявка': ['Уточнить груз, маршрут и подготовить расчёт', 0],
  Расчёт: ['Подготовить коммерческое предложение', 0],
  'КП отправлено': ['Уточнить решение клиента по КП', 1],
  'В работе': ['Проверить документы и оформить перевозку', 0],
  'Груз в пути': ['Проверить статус и сообщить клиенту', 1],
  Успешно: ['Заполнить факт и сверить оплату', 0],
};
function advance(d, x) {
  if (d.settings?.autoTasks === false || x.imported || x.deletedAt) return;
  const tasks = (d.tasks ||= []),
    at = new Date().toISOString();
  const prev = tasks.filter((t) => t.dealId === x.id && t.autoStage);
  for (const t of prev)
    if (t.status === 'open' && t.autoStage !== x.stage) {
      t.status = 'done';
      t.doneAt = at;
    }
  const r = rules[x.stage];
  if (!r || prev.some((t) => t.autoStage === x.stage) || tasks.length >= 20000) return;
  tasks.unshift({
    id: crypto.randomBytes(6).toString('hex'),
    dealId: x.id,
    autoStage: x.stage,
    manager: x.manager || '',
    type: 'Задача',
    desc: r[0],
    createdBy: 'IOMASTAVKA',
    createdAt: at,
    status: 'open',
    deadline: new Date(Date.now() + (3 + 24 * r[1]) * 3600000).toISOString().slice(0, 10),
  });
}
function summary(d) {
  const deals = (d.deals || []).filter((x) => !x.deletedAt),
    won = deals.filter((x) => x.stage === 'Успешно' || x.status === 'won'),
    contacts = new Map();
  for (const x of d.leads || []) {
    const key = String(x.contact || '')
      .toLowerCase()
      .replace(/[\s()-]/g, '');
    if (key) contacts.set(key, (contacts.get(key) || 0) + 1);
  }
  const results = won
    .filter((x) => x.fact)
    .map((x) => fact.calc(x.fact))
    .filter((x) => x.ok && Number.isFinite(x.profit));
  const quoted = new Set((d.quotes || []).map((q) => q.dealId).filter(Boolean));
  return {
    auto: d.settings?.autoTasks !== false,
    metrics: {
      'Успешные расчёты с момента обновления': d.settings?.estimates || 0,
      Заявки: d.leads?.length || 0,
      'Повторные контакты (2+ заявки)': [...contacts.values()].filter((n) => n > 1).length,
      'Сделки без архива': deals.length,
      'Сделки с КП': deals.filter((x) => quoted.has(x.id) || x.quoteId).length,
      'Груз в пути': deals.filter((x) => x.stage === 'Груз в пути').length,
      'Записи о перевозках': d.shipments?.length || 0,
      'Успешные сделки': won.length,
      'Доля успешных среди всех сделок': deals.length
        ? ((100 * won.length) / deals.length).toFixed(1) + ' %'
        : '—',
      'Сделки с рассчитанным фактом': results.length,
      'Прибыль по этим сделкам, ₽': results.length
        ? results.reduce((a, x) => a + x.profit, 0).toLocaleString('ru-RU')
        : '—',
      'Открытые автозадачи': (d.tasks || []).filter((t) => t.autoStage && t.status === 'open').length,
    },
  };
}
function setup(app, { store, admin }) {
  const url = '/api/studio/analytics';
  app.get(url, admin, (req, res) => res.set('Cache-Control', 'no-store').json(summary(store.load())));
  app.post(url, admin, (req, res) => {
    if (typeof req.body?.auto !== 'boolean') return res.sendStatus(400);
    const d = store.load();
    d.settings.autoTasks = req.body.auto;
    store.save(d);
    res.json(summary(d));
  });
}
module.exports = { setup, advance, summary };
