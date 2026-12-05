/**
 * All database access: messages and the running summary. Raw SQL on the tables in schema.js.
 * @module history
 */
import { db } from 'sdk';

/**
 * The current time.
 *
 * @returns {number} Unix seconds.
 */
const now = () => Math.floor(Date.now() / 1000);

/**
 * What the model should see: the summary and every message not yet folded into it.
 *
 * @param {number} chatId - Telegram chat ID.
 * @returns {Promise<{summary: string, lastId: number, messages: {id: number, role: string, content: string}[]}>}
 *   Empty summary and `lastId` 0 if nothing has been summarised.
 */
export async function loadContext(chatId) {
  const row = await db.get('SELECT summary, last_message_id FROM summaries WHERE chat_id = :chat', { ':chat': chatId });
  const lastId = row?.last_message_id ?? 0;
  const messages = await db.all(
    'SELECT id, role, content FROM history WHERE chat_id = :chat AND id > :last ORDER BY id',
    { ':chat': chatId, ':last': lastId },
  );
  return { summary: row?.summary ?? '', lastId, messages };
}

/**
 * Store a user message and its reply in one statement, so neither is saved alone.
 *
 * @param {number} chatId - Telegram chat ID.
 * @param {string} userText - The user's message.
 * @param {string} replyText - The model's reply.
 * @returns {Promise<void>}
 */
export async function saveExchange(chatId, userText, replyText) {
  await db.run(
    `INSERT INTO history (chat_id, role, content, created_at)
     VALUES (:chat, 'user', :user, :at), (:chat, 'model', :reply, :at)`,
    { ':chat': chatId, ':user': userText, ':reply': replyText, ':at': now() },
  );
}

/**
 * Replace the summary, unless another run moved it on since it was read.
 *
 * @param {number} chatId - Telegram chat ID.
 * @param {string} summary - New summary.
 * @param {number} lastId - Newest message it covers.
 * @param {number} previousLastId - `lastId` that was read before summarising.
 * @returns {Promise<void>}
 */
export async function saveSummary(chatId, summary, lastId, previousLastId) {
  await db.run(
    `INSERT INTO summaries (chat_id, summary, last_message_id, updated_at)
     VALUES (:chat, :summary, :last, :at)
     ON CONFLICT(chat_id) DO UPDATE SET summary = :summary, last_message_id = :last, updated_at = :at
     WHERE summaries.last_message_id = :previous`,
    { ':chat': chatId, ':summary': summary, ':last': lastId, ':at': now(), ':previous': previousLastId },
  );
}

/**
 * Forget a chat.
 *
 * @param {number} chatId - Telegram chat ID.
 * @returns {Promise<void>}
 */
export async function clearChat(chatId) {
  await db.run('DELETE FROM history WHERE chat_id = :chat', { ':chat': chatId });
  await db.run('DELETE FROM summaries WHERE chat_id = :chat', { ':chat': chatId });
}
