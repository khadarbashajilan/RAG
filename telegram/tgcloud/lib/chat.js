/**
 * One conversation turn: search, build the prompt, generate.
 * @module chat
 */
import { searchPassages } from './retrieval.js';
import { generate } from './gemini.js';
import { SYSTEM_PROMPT } from './prompt.js';

/**
 * Answer a user message.
 *
 * @param {string} userText - The message.
 * @returns {Promise<string>} Reply to send.
 * @throws {Error} If search or generation fails.
 */
export async function answer(userText) {
  const passages = await searchPassages(userText);
  const teaching = passages.length
    ? passages.map((p, i) => `[Teaching ${i + 1}]\n${p}`).join('\n\n')
    : '(no passage found)';
  const result = await generate({
    system: SYSTEM_PROMPT,
    contents: [{ role: 'user', parts: [{ text: `${teaching}\n\nUser message: ${userText}` }] }],
  });
  return result.finishReason === 'MAX_TOKENS' ? `${result.text}\n\n[Cut off at the length limit]` : result.text;
}
