/**
 * One conversation turn: search, build the prompt, generate.
 * @module chat
 */
import { searchPassages } from './retrieval.js';
import { generate } from './gemini.js';
import { SYSTEM_PROMPT } from './prompt.js';
import { loadContext, getModel } from './history.js';
import { searchText } from './text.js';

/**
 * Answer a user message.
 *
 * @param {number} chatId - Telegram chat ID.
 * @param {string} userText - The message.
 * @returns {Promise<string>} Reply to send.
 * @throws {Error} If search or generation fails.
 */
export async function answer(chatId, userText) {
  const { summary, messages } = await loadContext(chatId);
  const previous = messages.findLast((m) => m.role === 'user')?.content;
  const passages = await searchPassages(searchText(userText, previous));
  const teaching = passages.length
    ? passages.map((p, i) => `[Teaching ${i + 1}]\n${p}`).join('\n\n')
    : '(no passage found)';
  const result = await generate({
    preferred: await getModel(chatId),
    system: summary ? `${SYSTEM_PROMPT}\n\nBACKGROUND FROM EARLIER CONVERSATION:\n${summary}` : SYSTEM_PROMPT,
    contents: [
      ...messages.map((m) => ({ role: m.role, parts: [{ text: m.content }] })),
      { role: 'user', parts: [{ text: `${teaching}\n\nUser message: ${userText}` }] },
    ],
  });
  return result.finishReason === 'MAX_TOKENS' ? `${result.text}\n\n[Cut off at the length limit]` : result.text;
}
