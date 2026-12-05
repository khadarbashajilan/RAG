/** Tests for the message handler. @module handler.test */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import '../tgcloud/schema.js';
import handler from '../tgcloud/handlers/message.js';
import { sent } from './sdk.js';
import { fakeApis, json } from './helpers.js';

const OWNER = 7;
const message = (text, id = OWNER) => ({ text, chat: { id, type: 'private' }, from: { id } });
const replies = () => sent.filter(([method]) => method === 'sendMessage').map(([, p]) => p.text);

beforeEach(() => { sent.length = 0; });

test('answers the owner using a passage', async () => {
  const log = fakeApis();
  await handler(message('I am angry'), {}, OWNER);
  assert.deepEqual(replies(), ['Be steady.']);
  assert.match(log.at(-1).body.contents[0].parts[0].text, /A passage\./);
});

test('ignores strangers and calls no API', async () => {
  const log = fakeApis();
  await handler(message('hi', 99), {}, OWNER);
  assert.equal(sent.length, 0);
  assert.equal(log.length, 0);
});

test('tells the sender their ID while no owner is set', async () => {
  await handler(message('hi', 99), {}, 0);
  assert.match(replies()[0], /99/);
});

test('reports a failure readably', async () => {
  fakeApis(() => json({}, 500));
  await handler(message('hi'), {}, OWNER);
  assert.match(replies()[0], /went wrong/);
});

test('a follow-up sees the earlier exchange', async () => {
  const log = fakeApis();
  await handler(message('first question'), {}, OWNER);
  await handler(message('and then?'), {}, OWNER);
  assert.ok(log.at(-1).body.contents.some((c) => c.parts[0].text === 'first question'));
});

test('/clear forgets the conversation', async () => {
  const log = fakeApis();
  await handler(message('remember this'), {}, OWNER);
  await handler(message('/clear'), {}, OWNER);
  await handler(message('what did I say?'), {}, OWNER);
  assert.equal(log.at(-1).body.contents.length, 1);
});

test('a repeated update is answered once', async () => {
  fakeApis();
  const ctx = { update: { update_id: 500 } };
  await handler(message('once'), ctx, OWNER);
  await handler(message('once'), ctx, OWNER);
  assert.equal(replies().length, 1);
});
