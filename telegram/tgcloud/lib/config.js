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

/** Numeric Telegram user ID of the owner. While 0, the bot only tells senders their ID. */
export const OWNER_ID = 0;

export const SEARCH_K = 3;
export const SEARCH_LAMBDA = 0.5;
export const MAX_OUTPUT_TOKENS = 4096;
export const TEMPERATURE = 0.7;
export const THINKING_LEVEL = 'low';

/** Messages with fewer words than this are searched with the previous one. */
export const SHORT_MESSAGE_WORDS = 8;

/** Summarise once this many messages are unsummarised, folding in the oldest batch. */
export const SUMMARY_TRIGGER = 20;
export const SUMMARY_BATCH = 10;
