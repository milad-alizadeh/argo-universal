import { sql } from 'drizzle-orm';
import { check, integer, snakeCase, text } from 'drizzle-orm/sqlite-core';

// The Server's own settings, kept on the Server so every Device reads the same answer.
export const serverSettings = snakeCase.table(
  'server_settings',
  {
    singleton: integer().primaryKey(),
    // Whether the Server outlives the desktop app that started it (ADR-0022).
    keepRunningAfterQuit: integer({ mode: 'boolean' }).notNull().default(false),
    // Whether Sessions keep a checklist of their steps (ADR-0053).
    todoList: integer({ mode: 'boolean' }).notNull().default(true),
    // The context token count at which Sessions compact on their own; null leaves each Agent its default (ADR-0081).
    autoCompactTokens: integer(),
    // Whether Conversations are offered in the Composer (ADR-0064).
    conversations: integer({ mode: 'boolean' }).notNull().default(true),
    // The Conversation provider the next call uses; null until chosen. Its voice is the ChatGPT account's (ADR-0064).
    conversationProvider: text(),
    // What every Conversation is told after Argo's own instructions; empty when the person wrote none.
    conversationInstructions: text().notNull().default(''),
    // How every Conversation behaves, as JSON: filler, opening, idle timeout, volume and gain; `{}` for the defaults.
    conversationOptions: text({ mode: 'json' }).notNull().default('{}'),
    // The voice and language a provider keeps when it has no account, keyed by provider id. `{}` until one is chosen (ADR-0064).
    conversationVoices: text({ mode: 'json' }).notNull().default('{}'),
  },
  (table) => [check('server_settings_singleton', sql`${table.singleton} = 1`)],
);
