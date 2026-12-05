/**
 * Folds old messages into a running summary.
 * @module summary
 */
import { loadContext, saveSummary, getModel } from './history.js';
import { generate } from './gemini.js';
import { SUMMARY_PROMPT } from './prompt.js';
import { SUMMARY_TRIGGER, SUMMARY_BATCH } from './config.js';

/**
 * Summarise the oldest messages once enough are unsummarised. Messages are never deleted.
 *
 * @param {number} chatId - Telegram chat ID.
 * @returns {Promise<void>}
 * @throws {Error} If generation fails; nothing changes, so the next turn retries.
 */
export async function summariseIfDue(chatId) {
  const { summary, lastId, messages } = await loadContext(chatId);
  if (messages.length < SUMMARY_TRIGGER) return;
  const old = messages.slice(0, SUMMARY_BATCH);
  const transcript = old.map((m) => `${m.role}: ${m.content}`).join('\n');
  const result = await generate({
    preferred: await getModel(chatId),
    system: SUMMARY_PROMPT,
    contents: [{ role: 'user', parts: [{ text: `Existing summary:\n${summary || '(none)'}\n\nNew messages:\n${transcript}` }] }],
  });
  await saveSummary(chatId, result.text, old.at(-1).id, lastId);
}
