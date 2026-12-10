import { table, integer, text, blob } from 'sdk/db';

// The whole store (catalog, users, carts, orders…) is one JSON snapshot, written
// with a version check so concurrent invocations never overwrite each other.
export const storeState = table('store_state', {
  id: integer('id').primaryKey(),
  data: text('data'),
  version: integer('version').notNull().default(0),
  scheduledAt: integer('scheduled_at').notNull().default(0),
});

// Uploaded product images and payment receipts.
export const storeFiles = table('store_files', {
  key: text('key').primaryKey(),
  mime: text('mime').notNull(),
  data: blob('data').notNull(),
});
