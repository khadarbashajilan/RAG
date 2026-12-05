/** Tests for MMR selection. @module mmr.test */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mmr } from '../tgcloud/lib/mmr.js';

const a = { id: 'a', values: [1, 0.1] };
const twin = { id: 'twin', values: [1, 0.11] };
const other = { id: 'other', values: [0.6, -0.8] };

test('skips a near-duplicate in favour of a different passage', () => {
  assert.deepEqual(mmr([1, 0], [twin, a, other], 2, 0.5).map((c) => c.id), ['a', 'other']);
});

test('lambda 1 ranks by relevance only', () => {
  assert.deepEqual(mmr([1, 0], [other, twin, a], 2, 1).map((c) => c.id), ['a', 'twin']);
});

test('returns what exists when there are fewer than k', () => {
  assert.equal(mmr([1, 0], [a], 3, 0.5).length, 1);
  assert.deepEqual(mmr([1, 0], [], 3, 0.5), []);
});
