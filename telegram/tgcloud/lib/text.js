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

/**
 * Cut text into pieces Telegram accepts, preferring line breaks, then spaces.
 *
 * @param {string} text - Text to send.
 * @param {number} [limit] - Maximum length of a piece.
 * @returns {string[]} Pieces in order.
 */
export function splitMessage(text, limit = 4096) {
  const parts = [];
  let rest = text;
  while (rest.length > limit) {
    let cut = rest.lastIndexOf('\n', limit);
    if (cut <= 0) cut = rest.lastIndexOf(' ', limit);
    if (cut <= 0) cut = limit;
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  if (rest) parts.push(rest);
  return parts;
}
