/** Shared fakes for tests. @module helpers */

/**
 * Build a JSON response.
 *
 * @param {object} body - Response body.
 * @param {number} [status] - HTTP status.
 * @returns {Response} The response.
 */
export const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

/**
 * A Gemini reply with one text part.
 *
 * @param {string} text - Reply text.
 * @returns {Response} The response.
 */
export const reply = (text) => json({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] });

/**
 * Fake all three outbound APIs.
 *
 * @param {(url: string, body: object) => Response} [gemini] - Handles generation calls.
 * @returns {{url: string, body: object}[]} Log of requests made.
 */
export function fakeApis(gemini = () => reply('Be steady.')) {
  const log = [];
  globalThis.fakeFetch = async (url, options) => {
    const body = JSON.parse(options.body);
    log.push({ url, body });
    if (url.includes(':embedContent')) return json({ embedding: { values: [1, 0] } });
    if (url.endsWith('/query')) return json({ matches: [{ values: [1, 0], metadata: { text: 'A passage.' } }] });
    return gemini(url, body);
  };
  return log;
}
