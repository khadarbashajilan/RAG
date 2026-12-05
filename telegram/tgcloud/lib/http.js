/**
 * JSON POST shared by the Gemini and Pinecone calls.
 * @module http
 */
import { fetch } from 'sdk';

/** A non-2xx API response. */
export class ApiError extends Error {
  /**
   * @param {number} status - HTTP status.
   * @param {string} body - Response text; API error bodies, never request data.
   */
  constructor(status, body) {
    super(`HTTP ${status}: ${body.slice(0, 500)}`);
    this.status = status;
    this.body = body;
  }
}

/**
 * POST a JSON body and parse the JSON reply.
 *
 * @param {string} url - Request URL. Must not contain keys.
 * @param {Object<string, string>} headers - Authentication headers.
 * @param {object} body - Request body.
 * @returns {Promise<object>} Parsed response.
 * @throws {ApiError} On a non-2xx status.
 */
export async function postJson(url, headers, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new ApiError(res.status, await res.text());
  return res.json();
}
