/** Tests for slash commands. @module commands.test */
import test from 'node:test';
import assert from 'node:assert/strict';
import '../tgcloud/schema.js';
import { runCommand } from '../tgcloud/lib/commands.js';
import { getModel } from '../tgcloud/lib/history.js';
import { MODELS } from '../tgcloud/lib/config.js';

test('switches by number or name and rejects others', async () => {
  await runCommand(1, '/model 2');
  assert.equal(await getModel(1), MODELS[1]);
  await runCommand(1, `/model@some_bot ${MODELS[2]}`);
  assert.equal(await getModel(1), MODELS[2]);
  assert.match(await runCommand(1, '/model 99'), /Choose a model/);
  assert.equal(await getModel(1), MODELS[2]);
});

test('lists the current model; start and unknown commands show help', async () => {
  assert.match(await runCommand(2, '/models'), /→ 1\./);
  assert.match(await runCommand(2, '/start'), /\/clear/);
  assert.match(await runCommand(2, '/nope'), /\/clear/);
});
