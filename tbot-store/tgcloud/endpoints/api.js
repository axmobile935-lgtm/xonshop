// The Mini App's whole backend: the front-end sends { method, path, body } here
// instead of an HTTP request. ctx.initData.user is verified by Telegram.
import { handleApiCall } from '../lib/store.js';
import { deps } from '../lib/platform.js';

export default async function (input, ctx) {
  return handleApiCall(input, ctx.initData?.user, deps);
}
