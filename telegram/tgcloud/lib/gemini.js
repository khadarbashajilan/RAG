/**
 * Reply generation with Gemini.
 * @module gemini
 */
import { postJson, ApiError } from './http.js';
import { markSpent, spentToday } from './history.js';
import { UserError } from './errors.js';
import { MODELS, MAX_OUTPUT_TOKENS, TEMPERATURE, THINKING_LEVEL } from './config.js';
import { GEMINI_API_KEY } from './secrets.js';

/**
 * Generation settings a model accepts.
 *
 * @param {string} model - Model name.
 * @returns {object} `generationConfig` for the request.
 */
export function generationConfig(model) {
  const config = { maxOutputTokens: MAX_OUTPUT_TOKENS };
  const version = model.match(/gemini-(\d+)/);
  if (version && Number(version[1]) >= 3) config.thinkingConfig = { thinkingLevel: THINKING_LEVEL };
  if (!model.includes('lite')) config.temperature = TEMPERATURE;
  return config;
}

/**
 * One generation call to one model.
 *
 * @param {string} model - Model name.
 * @param {string} system - System instruction.
 * @param {object[]} contents - Conversation in Gemini's format.
 * @returns {Promise<{text: string, model: string, finishReason: string}>} The reply.
 * @throws {ApiError} If the request is rejected.
 * @throws {Error} If the reply is empty.
 */
async function call(model, system, contents) {
  const data = await postJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    { 'x-goog-api-key': GEMINI_API_KEY },
    { systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: generationConfig(model) },
  );
  const candidate = data.candidates?.[0];
  const text = (candidate?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('').trim();
  if (!text) throw new Error(`Empty reply from ${model} (${candidate?.finishReason ?? 'no candidate'})`);
  return { text, model, finishReason: candidate.finishReason };
}

/**
 * Generate a reply, moving to another model when one is unavailable.
 *
 * @param {{system: string, contents: object[], preferred?: string}} request - Prompt,
 *   conversation and the chosen model.
 * @returns {Promise<{text: string, model: string, finishReason: string}>} The reply.
 * @throws {UserError} On a short rate limit, or when no model can answer.
 * @throws {Error} On other failures.
 */
export async function generate({ system, contents, preferred }) {
  const start = Math.max(MODELS.indexOf(preferred), 0);
  const spent = await spentToday();
  const usable = [...MODELS.slice(start), ...MODELS.slice(0, start)].filter((m) => !spent.includes(m));
  let serverErrors = 0;
  for (const model of usable) {
    try {
      return await call(model, system, contents);
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      if (e.status === 429) {
        // Only a per-day quota ID retires the model; free-tier markers also appear on short limits.
        if (!e.body.includes('PerDay')) throw new UserError('Too many requests just now. Please try again in a minute.');
        await markSpent(model);
      } else if (e.status !== 404 && !(e.status >= 500 && ++serverErrors === 1)) {
        throw e;
      }
      console.warn(`${model} unavailable (HTTP ${e.status}), trying the next model`);
    }
  }
  throw new UserError('No model can answer right now. Daily quotas reset at midnight Pacific time.');
}
