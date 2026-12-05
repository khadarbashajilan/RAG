/**
 * Local stand-in for the parts of Telegram's `sdk` the bot uses. The database
 * is in-memory SQLite. It approximates the platform and does not prove it.
 * @module sdk
 */
import { DatabaseSync } from 'node:sqlite';

const sqlite = new DatabaseSync(':memory:');

/** Calls made to the fake Bot API, as [method, params]. */
export const sent = [];

/** Bot API stand-in that records every call. */
export const api = new Proxy({}, {
  get: (_, method) => async (params) => { sent.push([method, params]); return {}; },
});

/**
 * Outbound HTTP. Tests set `globalThis.fakeFetch`; otherwise the network is used.
 *
 * @param {...any} args - Same as the standard fetch.
 * @returns {Promise<Response>} The response.
 */
export const fetch = (...args) => (globalThis.fakeFetch ?? globalThis.fetch)(...args);

/** Raw SQL subset of the platform database. */
export const db = {
  run: async (query, params = {}) => ({ rowsAffected: Number(sqlite.prepare(query).run(params).changes) }),
  all: async (query, params = {}) => sqlite.prepare(query).all(params),
  get: async (query, params = {}) => sqlite.prepare(query).get(params) ?? null,
};

/**
 * Describe a column.
 *
 * @param {string} type - SQLite type.
 * @returns {Function} Factory taking the column name.
 */
const column = (type) => (name) => {
  const col = {
    sql: `${name} ${type}`,
    primaryKey: () => { col.sql += ' PRIMARY KEY'; return col; },
    notNull: () => { col.sql += ' NOT NULL'; return col; },
  };
  return col;
};

export const integer = column('INTEGER');
export const text = column('TEXT');

/**
 * Create the table at once, standing in for `tgcloud migrate`. Indexes are skipped.
 *
 * @param {string} name - Table name.
 * @param {object} columns - Columns keyed by property name.
 * @returns {object} The columns.
 */
export function table(name, columns) {
  sqlite.exec(`CREATE TABLE ${name} (${Object.values(columns).map((c) => c.sql).join(', ')})`);
  return columns;
}

/** @returns {{on: Function}} A no-op index declaration. */
export const index = () => ({ on: () => null });
