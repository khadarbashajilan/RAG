/**
 * Pure text helpers. No `sdk` import, so they are testable locally.
 * @module text
 */
import { SHORT_MESSAGE_WORDS } from './config.js';

/**
 * What to search for. A short message is usually a follow-up, so the previous one is added.
 *
 * @param {string} current - The new message.
 * @param {string} [previous] - The user's previous message.
 * @returns {string} Text to embed.
 */
export function searchText(current, previous) {
  const short = current.trim().split(/\s+/).length < SHORT_MESSAGE_WORDS;
  return short && previous ? `${previous}\n${current}` : current;
}
