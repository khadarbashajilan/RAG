/** Tests for passage retrieval. @module retrieval.test */
import test from 'node:test';
import assert from 'node:assert/strict';
import { searchPassages } from '../tgcloud/lib/retrieval.js';
import { fakeApis, json } from './helpers.js';

test('embeds the query, searches and returns passage text', async () => {
  const log = fakeApis();
  assert.deepEqual(await searchPassages('anger'), ['A passage.']);
  assert.equal(log[0].body.outputDimensionality, 1024);
  assert.equal(log[1].body.topK, 6);
});

test('surfaces API failures with their status', async () => {
  globalThis.fakeFetch = async () => json({ error: 'no' }, 403);
  await assert.rejects(searchPassages('anger'), { status: 403 });
});
