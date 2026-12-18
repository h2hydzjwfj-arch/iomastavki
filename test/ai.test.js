'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const robot = require('../robot');
const AIP = require('../ai-providers');

function cleanAiEnv() {
  const keep = { ...process.env };
  for (const k of Object.keys(process.env)) {
    if (/_API_KEY$|_FREE_TIER_CONFIRMED$|^AI_(ORDER|FREE_ORDER|VISION_ORDER)$|_MODEL$/.test(k) || k === 'CLOUDFLARE_ACCOUNT_ID') delete process.env[k];
  }
  return () => { for (const k of Object.keys(process.env)) if (!(k in keep)) delete process.env[k]; Object.assign(process.env, keep); };
}
function okResponse(text) {
  return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ choices: [{ message: { content: text } }] }) };
}
test('сводка по грузу из документа — как пишет логист', () => {
  const s = robot.cargoSummary({ cargo: 'мешки', weight: 11000, volume: 29, dims: '120×80×100 см', places: 40, packing: 'паллеты' });
  assert.match(s, /^Груз - мешки\nВес груза - 11 000 кг\nОбъем - 29 м3\nМест - 40 \(паллеты\)\nГабариты : 120×80×100 см$/);
});
test('платные ключи игнорируются; OpenRouter вызывается только с маршрутом openrouter/free', async () => {
  const restore = cleanAiEnv(), oldFetch = global.fetch, seen = [];
  process.env.OPENROUTER_API_KEY = 'free-key';
  process.env.OPENAI_API_KEY = 'paid-key'; process.env.DEEPSEEK_API_KEY = 'paid-key'; process.env.ANTHROPIC_API_KEY = 'paid-key';
  global.fetch = async (url, options) => { seen.push({ url, body: JSON.parse(options.body) }); return okResponse('ответ без платных API'); };
  try {
    let calledPaid = false;
    const ai = AIP.make({ openai: async () => { calledPaid = true; throw new Error('paid provider called'); } });
    assert.deepEqual(AIP.order(), ['openrouter']); assert.equal(ai.enabled(), true);
    assert.equal(await ai.run('проверь бесплатную модель'), 'ответ без платных API');
    assert.equal(seen[0].body.model, 'openrouter/free'); assert.equal(calledPaid, false);
    assert.equal(ai.run.last, 'OpenRouter Free');
  } finally { global.fetch = oldFetch; restore(); }
});
test('только платные ключи не включают ИИ и не вызывают сеть', async () => {
  const restore = cleanAiEnv(), oldFetch = global.fetch;
  process.env.OPENAI_API_KEY = 'paid-key'; process.env.DEEPSEEK_API_KEY = 'paid-key'; process.env.ANTHROPIC_API_KEY = 'paid-key';
  let calls = 0; global.fetch = async () => { calls++; throw new Error('network must not be called'); };
  try {
    const ai = AIP.make({ openai: async () => { calls++; return 'платный ответ'; } });
    assert.equal(ai.enabled(), false); assert.deepEqual(AIP.order(), []);
    await assert.rejects(ai.run('вопрос'), /не подключён ни один бесплатный ИИ-провайдер/i); assert.equal(calls, 0);
  } finally { global.fetch = oldFetch; restore(); }
});
test('Groq не включается без явного подтверждения Free-тарифа; платный override модели игнорируется', async () => {
  const restore = cleanAiEnv(), oldFetch = global.fetch, seen = [];
  process.env.GROQ_API_KEY = 'groq-key'; process.env.GROQ_MODEL = 'some-paid-model';
  assert.deepEqual(AIP.order(), []);
  process.env.GROQ_FREE_TIER_CONFIRMED = '1';
  global.fetch = async (url, options) => { seen.push(JSON.parse(options.body)); return okResponse('ответ Groq Free'); };
  try {
    assert.deepEqual(AIP.order(), ['groq']);
    const ai = AIP.make(); assert.equal(await ai.run('тест'), 'ответ Groq Free');
    assert.equal(seen[0].model, 'qwen/qwen3.8-27b'); assert.notEqual(seen[0].model, process.env.GROQ_MODEL);
  } finally { global.fetch = oldFetch; restore(); }
});
test('OpenRouter Free поддерживает изображения, а PDF направляется только к Gemini Free', async () => {
  const restore = cleanAiEnv(), oldFetch = global.fetch, seen = [];
  process.env.OPENROUTER_API_KEY = 'free-key';
  global.fetch = async (url, options) => { seen.push(JSON.parse(options.body)); return okResponse('вижу изображение'); };
  try {
    const ai = AIP.make();
    const image = [{ role: 'user', content: [{ type: 'input_text', text: 'что на изображении' }, { type: 'input_image', image_url: 'data:image/png;base64,AA' }] }];
    assert.equal(await ai.run(image), 'вижу изображение'); assert.equal(seen[0].model, 'openrouter/free');
    assert.equal(seen[0].messages[0].content[1].type, 'image_url');
    const pdf = [{ role: 'user', content: [{ type: 'input_file', filename: 'invoice.pdf', file_data: 'data:application/pdf;base64,AA' }] }];
    await assert.rejects(ai.run(pdf), /не принимает этот тип файла|Gemini Free/i);
  } finally { global.fetch = oldFetch; restore(); }
});
test('проверка провайдеров не расходует бесплатную квоту тестовым запросом', async () => {
  const restore = cleanAiEnv(), oldFetch = global.fetch;
  process.env.OPENROUTER_API_KEY = 'free-key';
  let calls = 0; global.fetch = async () => { calls++; return okResponse('ok'); };
  try {
    const ai = AIP.make(), out = await ai.probe();
    assert.ok(out.some(x => x.id === 'openrouter' && x.ok)); assert.equal(calls, 0);
  } finally { global.fetch = oldFetch; restore(); }
});
test('Бесплатные провайдеры: переход к следующему, статус недоступного ключа, без утечки ответа',async()=>{
  const restore=cleanAiEnv(),old=global.fetch;
  process.env.OPENROUTER_API_KEY='  test-key  ';
  process.env.GEMINI_API_KEY='test-google';process.env.GEMINI_FREE_TIER_CONFIRMED='1';
  const calls=[];
  try {
    global.fetch=async(url,opts)=>{
      calls.push(url);
      if(url.includes('openrouter')){
        assert.equal(opts.headers.Authorization,'Bearer test-key');
        return {ok:false,status:401,text:async()=>'{"error":{"message":"private-data"}}'};
      }
      assert.match(url,/gemini-3.5-flash-lite:generateContent/);
      assert.equal(opts.headers['x-goog-api-key'],'test-google');
      return {ok:true,text:async()=>JSON.stringify({candidates:[{content:{parts:[{text:'ответ'}]}}]})};
    };
    const ai=AIP.make();assert.equal(await ai.run('вопрос'),'ответ');assert.equal(calls.length,2);
    assert.equal(ai.providers().find(p=>p.id==='openrouter').available,false);
    assert.doesNotMatch(JSON.stringify(ai.state()),/private-data|test-key|test-google/);
  }finally{global.fetch=old;restore()}
});
