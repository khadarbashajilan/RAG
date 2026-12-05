/**
 * Database tables. After changing this file run `npx tgcloud push`, then `npx tgcloud migrate`.
 * @module schema
 */
import { table, integer, text, index } from 'sdk/db';

export const history = table('history', {
  id:        integer('id').primaryKey({ autoIncrement: true }),
  chatId:    integer('chat_id').notNull(),
  role:      text('role').notNull(),
  content:   text('content').notNull(),
  createdAt: integer('created_at').notNull(),
}, (t) => ({ byChat: index('history_chat_id').on(t.chatId, t.id) }));

export const summaries = table('summaries', {
  chatId:        integer('chat_id').primaryKey(),
  summary:       text('summary').notNull(),
  lastMessageId: integer('last_message_id').notNull(),
  updatedAt:     integer('updated_at').notNull(),
});

export const settings = table('settings', {
  chatId: integer('chat_id').primaryKey(),
  model:  text('model').notNull(),
});

export const spentModels = table('spent_models', {
  model:       text('model').primaryKey(),
  pacificDate: text('pacific_date').notNull(),
});

export const updates = table('updates', {
  updateId:  integer('update_id').primaryKey(),
  createdAt: integer('created_at').notNull(),
});
