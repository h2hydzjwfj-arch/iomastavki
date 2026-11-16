'use strict';
const test = require('node:test'), assert = require('node:assert');
const robot = require('../robot');
const AIP = require('../ai-providers');

test('сводка по грузу из документа — как пишет логист', () => {
  const s = robot.cargoSummary({ cargo: 'мешки', weight: 11000, volume: 29, dims: '120×80×100 см', places: 40, packing: 'паллеты' });
  assert.match(s, /^Груз - мешки\nВес груза - 11 000 кг\nОбъем - 29 м3\nМест - 40 \(паллеты\)\nГабариты : 120×80×100 см$/);
});

test('ИИ: если у первой нейросети кончился лимит — отвечает следующая', async () => {
  const keep = { ...process.env }, f0 = global.fetch;
  for (const k of Object.keys(process.env)) if (/_API_KEY$|^AI_ORDER$/.test(k)) delete process.env[k];
  process.env.OPENAI_API_KEY = 'x'; process.env.DEEPSEEK_API_KEY = 'y';
  global.fetch = async (url) => ({ ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: 'ответ DeepSeek' } }] }) });
  try {
    const ai = AIP.make({ openai: async () => { throw Object.assign(new Error('insufficient_quota'), { status: 429 }); } });
    assert.equal(ai.enabled(), true);
    assert.equal(await ai.run('привет'), 'ответ DeepSeek');
    assert.equal(ai.run.last, 'DeepSeek');
    // файлы текстовые сети не читают — сообщаем понятно
    await assert.rejects(ai.run([{ role: 'user', content: [{ type: 'input_image', image_url: 'data:image/png;base64,AA' }] }]), /не читает файлы|отдыхает/);
  } finally { global.fetch = f0; for (const k of Object.keys(process.env)) if (!(k in keep)) delete process.env[k]; Object.assign(process.env, keep); }
});
