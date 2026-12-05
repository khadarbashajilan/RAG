/**
 * Reply generation with Gemini.
 * @module gemini
 */
import { postJson } from './http.js';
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
 * Generate a reply with the default model.
 *
 * @param {{system: string, contents: object[]}} request - Prompt and conversation.
 * @returns {Promise<{text: string, model: string, finishReason: string}>} The reply.
 * @throws {Error} If generation fails.
 */
export async function generate({ system, contents }) {
  return call(MODELS[0], system, contents);
}
