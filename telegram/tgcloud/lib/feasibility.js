/**
 * Phase 0 probe: can the platform reach Pinecone and Gemini, how long
 * does each call take, and does each model accept the planned settings?
 *
 * Run with `npx tgcloud run lib/feasibility`. Temporary; not used by the bot.
 * @module feasibility
 */
import { fetch } from 'sdk';
import { PINECONE_HOST, EMBEDDING_MODEL, EMBEDDING_DIMENSIONS, SEARCH_FETCH_K, MODELS } from './config.js';
import { GEMINI_API_KEY, PINECONE_API_KEY } from './secrets.js';

const QUESTION = 'How should I deal with anger?';

/**
 * POST a JSON body and time the call.
 *
 * @param {string} url - Request URL.
 * @param {Object<string, string>} headers - Authentication headers.
 * @param {object} body - JSON request body.
 * @returns {Promise<{data: object, ms: number}>} Parsed response and duration.
 * @throws {Error} On a non-2xx status, with the status and response text.
 */
async function post(url, headers, body) {
  const start = Date.now();
  const res = await fetch(url, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const raw = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${raw.slice(0, 1500)}`);
  return { data: JSON.parse(raw), ms: Date.now() - start };
}

/**
 * Run one check and record its outcome, so a failure does not stop the rest.
 *
 * @param {object} report - Results collected so far; mutated.
 * @param {string} name - Name of the check.
 * @param {() => (object | Promise<object>)} check - The check to run.
 * @returns {Promise<void>}
 */
async function record(report, name, check) {
  try {
    report[name] = { ok: true, ...(await check()) };
  } catch (e) {
    report[name] = { ok: false, error: String(e.message) };
  }
}

/**
 * Embed the test question with Gemini.
 *
 * @returns {Promise<{vector: number[], ms: number}>} Embedding and duration.
 * @throws {Error} If the request fails.
 */
async function embed() {
  const { data, ms } = await post(
    `https://generativelanguage.googleapis.com/v1beta/models/${EMBEDDING_MODEL}:embedContent`,
    { 'x-goog-api-key': GEMINI_API_KEY },
    {
      content: { parts: [{ text: QUESTION }] },
      taskType: 'RETRIEVAL_QUERY',
      outputDimensionality: EMBEDDING_DIMENSIONS,
    },
  );
  return { vector: data.embedding.values, ms };
}

/**
 * Query Pinecone and report whether matches carry values and `text` metadata.
 *
 * @param {number[]} vector - Query embedding.
 * @returns {Promise<object>} Match count, field checks and duration.
 * @throws {Error} If the request fails.
 */
async function search(vector) {
  const { data, ms } = await post(
    `https://${PINECONE_HOST}/query`,
    { 'Api-Key': PINECONE_API_KEY },
    { vector, topK: SEARCH_FETCH_K, includeValues: true, includeMetadata: true },
  );
  const matches = data.matches ?? [];
  return {
    matches: matches.length,
    hasValues: matches.every((m) => m.values?.length === vector.length),
    hasText: matches.every((m) => typeof m.metadata?.text === 'string'),
    ms,
  };
}

/**
 * Send a tiny request to one Gemini model with the settings the bot will use.
 *
 * @param {string} model - Model name.
 * @returns {Promise<object>} Finish reason, reply text and duration.
 * @throws {Error} If the request fails.
 */
async function generate(model) {
  const generationConfig = { maxOutputTokens: 4096 };
  const version = model.match(/gemini-(\d+)/);
  if (version && Number(version[1]) >= 3) {
    generationConfig.thinkingConfig = { thinkingLevel: 'low' };
  }
  if (!model.includes('lite')) generationConfig.temperature = 0.7;

  const { data, ms } = await post(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    { 'x-goog-api-key': GEMINI_API_KEY },
    { contents: [{ role: 'user', parts: [{ text: QUESTION }] }], generationConfig },
  );
  const candidate = data.candidates?.[0];
  const reply = (candidate?.content?.parts ?? [])
    .filter((p) => !p.thought)
    .map((p) => p.text ?? '')
    .join('');
  return { finishReason: candidate?.finishReason, reply: reply.slice(0, 80), ms };
}

/**
 * Today's date in Pacific time, where Gemini daily quotas reset.
 *
 * @returns {{date: string}} Date as YYYY-MM-DD.
 * @throws {Error} If the runtime lacks time zone support.
 */
function pacificDate() {
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' })
    .format(new Date());
  return { date };
}

/**
 * Run every check.
 *
 * @returns {Promise<object>} One result per check, plus the total duration.
 */
export default async function () {
  const start = Date.now();
  const report = {};
  let vector;

  await record(report, 'embedding', async () => {
    const result = await embed();
    vector = result.vector;
    return { dimensions: vector.length, ms: result.ms };
  });
  if (vector) await record(report, 'pinecone', () => search(vector));
  for (const model of MODELS) await record(report, model, () => generate(model));
  await record(report, 'pacificDate', pacificDate);

  report.totalMs = Date.now() - start;
  return report;
}
