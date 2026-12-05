/**
 * Entry point for every incoming message.
 * @module handlers/message
 */
import { api } from 'sdk';
import { answer } from '../lib/chat.js';
import { UserError } from '../lib/errors.js';
import { OWNER_ID } from '../lib/config.js';
import { saveExchange, clearChat } from '../lib/history.js';
import { summariseIfDue } from '../lib/summary.js';

/**
 * Handle one message. Only the owner, in a private chat, gets answers.
 *
 * @param {object} message - Telegram Message.
 * @param {object} ctx - Invocation context.
 * @param {number} [ownerId] - Allowed user ID; overridable for tests.
 * @returns {Promise<void>}
 */
export default async function (message, ctx, ownerId = OWNER_ID) {
  if (message.chat.type !== 'private') return;
  const chat_id = message.chat.id;
  if (!ownerId) {
    await api.sendMessage({ chat_id, text: `Setup: set OWNER_ID in config.js. Your Telegram ID is ${message.from.id}.` });
    return;
  }
  if (message.from.id !== ownerId) return;
  if (!message.text) {
    await api.sendMessage({ chat_id, text: 'I can only read text messages.' });
    return;
  }
  try {
    if (message.text.split(/[\s@]/)[0] === '/clear') {
      await clearChat(chat_id);
      await api.sendMessage({ chat_id, text: 'Conversation memory cleared.' });
      return;
    }
    await api.sendChatAction({ chat_id, action: 'typing' });
    const reply = await answer(chat_id, message.text);
    await api.sendMessage({ chat_id, text: reply });
    await saveExchange(chat_id, message.text, reply);
  } catch (e) {
    console.error(String(e.message));
    const text = e instanceof UserError ? e.message : 'Something went wrong. Please try again shortly.';
    await api.sendMessage({ chat_id, text });
    return;
  }
  // After the reply, so the user does not wait. A failure only delays the summary.
  await summariseIfDue(chat_id).catch((e) => console.warn(String(e.message)));
}
