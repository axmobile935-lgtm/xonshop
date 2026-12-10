// Connects the bundled store backend (lib/store.js) to the Serverless SDK.
import { db, api } from 'sdk';
import { eq, sql } from 'sdk/db';
import { storeState, storeFiles } from '../schema.js';
import { config } from './config.js';

export const deps = {
  env: config,

  async botApi(method, payload) {
    try {
      await api[method](payload);
      return true;
    } catch (error) {
      console.warn('Bot API call failed', method, error?.description ?? String(error));
      return false;
    }
  },

  async loadState() {
    const row = await db.select().from(storeState).where(eq(storeState.id, 1)).get();
    return row
      ? { data: row.data ?? null, version: row.version, scheduledAt: row.scheduledAt }
      : { data: null, version: 0, scheduledAt: 0 };
  },

  async saveState(data, expectedVersion, scheduledAt) {
    const result = expectedVersion === 0
      ? await db.run(sql`INSERT INTO store_state (id, data, version, scheduled_at) VALUES (1, ${data}, 1, ${scheduledAt}) ON CONFLICT(id) DO NOTHING`)
      : await db.run(sql`UPDATE store_state SET data = ${data}, version = version + 1, scheduled_at = ${scheduledAt} WHERE id = 1 AND version = ${expectedVersion}`);
    return result.rowsAffected === 1;
  },

  async getFile(key) {
    const row = await db.select().from(storeFiles).where(eq(storeFiles.key, key)).get();
    return row ? { data: row.data, mime: row.mime } : null;
  },

  async putFile(key, data, mime) {
    const existing = await db.select({ key: storeFiles.key }).from(storeFiles).where(eq(storeFiles.key, key)).get();
    if (!existing) await db.insert(storeFiles).values({ key, data, mime }).run();
  },
};
