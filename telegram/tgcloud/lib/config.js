/**
 * Settings for the Telegram bot. No secrets belong here.
 * @module config
 */

/** Pinecone index host from the Pinecone console, without "https://". */
export const PINECONE_HOST = 'meditations-gemini-i3lyfrw.svc.aped-4627-b74a.pinecone.io';

export const EMBEDDING_MODEL = 'gemini-embedding-2';

/** Must match the Pinecone index. */
export const EMBEDDING_DIMENSIONS = 1024;

export const SEARCH_FETCH_K = 6;

/** Free Gemini models in order of preference. */
export const MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-4-hydrogen',
  'gemini-3-flash-preview',
];
