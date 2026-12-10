// Bot commands: /start, /shop, /global, /orders, /admin, /id, /help.
import { handleUpdate } from '../lib/store.js';
import { deps } from '../lib/platform.js';

export default async function (message, ctx) {
  await handleUpdate(ctx?.update ?? { update_id: Date.now(), message }, deps);
}
