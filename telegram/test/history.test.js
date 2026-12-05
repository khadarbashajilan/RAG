/** Tests for stored history. @module history.test */
import test from 'node:test';
import assert from 'node:assert/strict';
import '../tgcloud/schema.js';
import { loadContext, saveExchange, saveSummary, clearChat } from '../tgcloud/lib/history.js';

test('saves pairs, hides summarised ones and clears', async () => {
  await saveExchange(1, 'q1', 'a1');
  await saveExchange(1, 'q2', 'a2');
  await saveExchange(2, 'other', 'chat');
  let context = await loadContext(1);
  assert.deepEqual(context.messages.map((m) => m.content), ['q1', 'a1', 'q2', 'a2']);

  await saveSummary(1, 'S', context.messages[1].id, 0);
  await saveSummary(1, 'stale', 999, 0); // read before the first save, so ignored
  context = await loadContext(1);
  assert.equal(context.summary, 'S');
  assert.deepEqual(context.messages.map((m) => m.content), ['q2', 'a2']);

  await clearChat(1);
  assert.deepEqual(await loadContext(1), { summary: '', lastId: 0, messages: [] });
  assert.equal((await loadContext(2)).messages.length, 2);
});
