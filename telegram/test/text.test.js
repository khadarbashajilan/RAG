/** Tests for text helpers. @module text.test */
import test from 'node:test';
import assert from 'node:assert/strict';
import { searchText } from '../tgcloud/lib/text.js';

test('short follow-ups carry the previous message', () => {
  assert.equal(searchText('tell me more', 'I fear death'), 'I fear death\ntell me more');
  assert.equal(searchText('tell me more'), 'tell me more');
});

test('long messages stand alone', () => {
  const long = 'how should I deal with a rude colleague at work';
  assert.equal(searchText(long, 'I fear death'), long);
});
