'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../resilience');

test('сервер не содержит прямых платных AI API и старого OpenAI fallback', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.doesNotMatch(server, /api\.openai\.com/i);
  assert.doesNotMatch(server, /OPENAI_API_KEY/i);
  assert.doesNotMatch(server, /responsesRequest|openAIFileUpload|openAIModel/i);
});

test('платные ключи не включают бесплатный AI status', () => {
  const env = {
    OPENAI_API_KEY: 'sk-' + 'x'.repeat(32),
    ANTHROPIC_API_KEY: 'paid-key',
    DEEPSEEK_API_KEY: 'paid-key',
    MISTRAL_API_KEY: 'paid-key'
  };
  assert.equal(R.checkEnv(env).flags.ai, false);
});

test('бесплатные провайдеры включаются только на разрешённых условиях', () => {
  assert.equal(R.checkEnv({ OPENROUTER_API_KEY: 'free-key' }).flags.ai, true);
  assert.equal(R.checkEnv({ GROQ_API_KEY: 'free-key' }).flags.ai, false);
  assert.equal(R.checkEnv({ GROQ_API_KEY: 'free-key', GROQ_FREE_TIER_CONFIRMED: '1' }).flags.ai, true);
  assert.equal(R.checkEnv({ GEMINI_API_KEY: 'free-key' }).flags.ai, false);
  assert.equal(R.checkEnv({ GEMINI_API_KEY: 'free-key', GEMINI_FREE_TIER_CONFIRMED: '1' }).flags.ai, true);
});

test('Tavily search is disabled unless the free Researcher plan is explicitly confirmed', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'tavily.js'), 'utf8');
  assert.match(source, /TAVILY_FREE_TIER_CONFIRMED === '1'/);
  assert.match(source, /if \(!enabled\(\)/);
});
