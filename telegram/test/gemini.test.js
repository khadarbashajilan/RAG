/** Tests for model rotation. @module gemini.test */
import test from 'node:test';
import assert from 'node:assert/strict';
import '../tgcloud/schema.js';
import { generate, generationConfig } from '../tgcloud/lib/gemini.js';
import { spentToday } from '../tgcloud/lib/history.js';
import { MODELS } from '../tgcloud/lib/config.js';
import { fakeApis, json, reply } from './helpers.js';

const request = { system: 's', contents: [] };
const quota = (id) => json({ error: { details: [{ quotaId: id }] } }, 429);

test('lite models get no temperature', () => {
  assert.equal(generationConfig('gemini-3.5-flash-lite').temperature, undefined);
  assert.equal(generationConfig('gemini-3.6-flash').temperature, 0.7);
});

test('a short limit asks to retry and retires nothing', async () => {
  fakeApis(() => quota('GenerateRequestsPerMinutePerProjectPerModel-FreeTier'));
  await assert.rejects(generate(request), /try again in a minute/);
  assert.deepEqual(await spentToday(), []);
});

test('a daily limit retires the model and uses the next', async () => {
  fakeApis((url) => (url.includes(`${MODELS[0]}:`) ? quota('GenerateRequestsPerDayPerProjectPerModel-FreeTier') : reply('ok')));
  assert.equal((await generate(request)).model, MODELS[1]);
  assert.deepEqual(await spentToday(), [MODELS[0]]);
});

test('one server error moves on, a second gives up', async () => {
  let calls = 0;
  fakeApis(() => { calls++; return json({}, 503); });
  await assert.rejects(generate(request), { status: 503 });
  assert.equal(calls, 2);
});

test('a bad request stops at once', async () => {
  let calls = 0;
  fakeApis(() => { calls++; return json({}, 400); });
  await assert.rejects(generate(request), { status: 400 });
  assert.equal(calls, 1);
});
