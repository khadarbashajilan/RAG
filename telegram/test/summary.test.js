/** Tests for summarising. @module summary.test */
import test from 'node:test';
import assert from 'node:assert/strict';
import '../tgcloud/schema.js';
import { loadContext, saveExchange } from '../tgcloud/lib/history.js';
import { summariseIfDue } from '../tgcloud/lib/summary.js';
import { fakeApis, reply } from './helpers.js';

test('folds the oldest 10 only once 20 are unsummarised', async () => {
  const log = fakeApis(() => reply('SUMMARY'));
  for (let i = 0; i < 9; i++) await saveExchange(1, `q${i}`, `a${i}`);
  await summariseIfDue(1);
  assert.equal(log.length, 0);

  await saveExchange(1, 'q9', 'a9');
  await summariseIfDue(1);
  const context = await loadContext(1);
  assert.equal(context.summary, 'SUMMARY');
  assert.equal(context.messages.length, 10);
  assert.equal(context.messages[0].content, 'q5');
});
