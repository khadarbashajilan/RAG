/**
 * Finds passages from Meditations: Gemini embedding, Pinecone query, MMR.
 * @module retrieval
 */
import { postJson } from './http.js';
import { mmr } from './mmr.js';
import { PINECONE_HOST, EMBEDDING_MODEL, EMBEDDING_DIMENSIONS, SEARCH_FETCH_K, SEARCH_K, SEARCH_LAMBDA } from './config.js';
import { GEMINI_API_KEY, PINECONE_API_KEY } from './secrets.js';

/**
 * Passages relevant to a piece of text.
 *
 * @param {string} query - Text to search for.
 * @returns {Promise<string[]>} Up to SEARCH_K passages; empty if nothing matches.
 * @throws {ApiError} If Gemini or Pinecone rejects the request.
 */
export async function searchPassages(query) {
  const { embedding } = await postJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${EMBEDDING_MODEL}:embedContent`,
    { 'x-goog-api-key': GEMINI_API_KEY },
    { content: { parts: [{ text: query }] }, taskType: 'RETRIEVAL_QUERY', outputDimensionality: EMBEDDING_DIMENSIONS },
  );
  const { matches = [] } = await postJson(
    `https://${PINECONE_HOST}/query`,
    { 'Api-Key': PINECONE_API_KEY },
    { vector: embedding.values, topK: SEARCH_FETCH_K, includeValues: true, includeMetadata: true },
  );
  return mmr(embedding.values, matches, SEARCH_K, SEARCH_LAMBDA).map((m) => m.metadata.text);
}
