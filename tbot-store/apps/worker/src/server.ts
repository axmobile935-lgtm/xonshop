import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp, runScheduledTasks, type WorkerEnv } from './app.js';
import { FileStoreRepository } from './db/file-repo.js';
import { createStoreRepository, firestoreConfigFromEnv } from './db/repository.js';

const volume = process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH;
const dataDir = volume || fileURLToPath(new URL('../../../data', import.meta.url));
await mkdir(dataDir, { recursive: true });

/** A secret from the environment, or one generated once and kept with the store data. */
async function stableSecret(name: string): Promise<string> {
  if (process.env[name]) return process.env[name]!;
  const path = join(dataDir, `.${name.toLowerCase()}`);
  const stored = await readFile(path, 'utf8').catch(() => '');
  if (stored) return stored;
  const created = randomBytes(32).toString('hex');
  await writeFile(path, created, { mode: 0o600 });
  return created;
}

const publicDomain = process.env.RAILWAY_PUBLIC_DOMAIN;
const webAppUrl = process.env.WEBAPP_URL || (publicDomain ? `https://${publicDomain}` : undefined);
const sessionSecret = await stableSecret('SESSION_SECRET');
const env: WorkerEnv = {
  STORE_NAME: process.env.STORE_NAME || 'XonShop',
  STORE_LOGO_TEXT: process.env.STORE_LOGO_TEXT || process.env.STORE_NAME || 'XonShop',
  STORE_ACCENT: process.env.STORE_ACCENT,
  STORE_ACCENT_BRIGHT: process.env.STORE_ACCENT_BRIGHT,
  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
  TELEGRAM_BOT_USERNAME: process.env.TELEGRAM_BOT_USERNAME || 'axmobile_bot',
  TELEGRAM_ADMIN_IDS: process.env.TELEGRAM_ADMIN_IDS,
  TELEGRAM_ADMIN_USERNAMES: process.env.TELEGRAM_ADMIN_USERNAMES ?? 'javlonbekh,akhmadjonov_01_15',
  TELEGRAM_WEBHOOK_SECRET: await stableSecret('TELEGRAM_WEBHOOK_SECRET'),
  ORDER_PASSPORT_SECRET: process.env.ORDER_PASSPORT_SECRET || sessionSecret,
  SESSION_SECRET: sessionSecret,
  DEV_MOCK_AUTH: 'false',
  WEBAPP_URL: webAppUrl,
  ALLOWED_ORIGIN: process.env.ALLOWED_ORIGIN || webAppUrl,
  FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID,
  FIREBASE_CLIENT_EMAIL: process.env.FIREBASE_CLIENT_EMAIL,
  FIREBASE_PRIVATE_KEY: process.env.FIREBASE_PRIVATE_KEY,
};

const fileRepo = firestoreConfigFromEnv(env) ? null : await FileStoreRepository.open(dataDir);
const repo = fileRepo ?? await createStoreRepository(env);
if (fileRepo && !volume) {
  console.warn('WARNING: no volume attached. Orders and products will be LOST on the next deploy. Add a Railway volume (see RAILWAY.md).');
}
if (!env.TELEGRAM_BOT_TOKEN) console.warn('WARNING: TELEGRAM_BOT_TOKEN is not set. Sign-in and the bot are off.');
const settings = await repo.getPublicSettings();
if (settings.paymentCardsEnabled && settings.paymentCards.every((card) => !card.enabled || card.holderName === 'DEMO MERCHANT')) {
  await repo.updatePublicSettings({ paymentCardsEnabled: false }, 'system');
}

// Deliver queued Telegram messages; one run at a time, so nothing is sent twice.
let running: Promise<unknown> | null = null;
let again = false;
function deliver(): void {
  if (!env.TELEGRAM_BOT_TOKEN) return;
  if (running) {
    again = true;
    return;
  }
  running = runScheduledTasks(repo, env)
    .then(() => fileRepo?.flush())
    .catch((error) => console.error('Store maintenance failed:', error))
    .finally(() => {
      running = null;
      if (again) {
        again = false;
        deliver();
      }
    });
}

const webRoot = fileURLToPath(new URL('../../web/dist/', import.meta.url));
const indexHtml = await readFile(new URL('../../web/dist/index.html', import.meta.url), 'utf8');
const api = createApp(repo, () => env);
const frontend = new Hono();
frontend.get('*', serveStatic({ root: webRoot }));
frontend.get('*', (c) => {
  if (!c.req.header('Accept')?.includes('text/html') || c.req.path.startsWith('/assets/')) {
    return c.notFound();
  }
  return c.html(indexHtml);
});

const port = Number(process.env.PORT || 8787);
serve({
  hostname: '0.0.0.0',
  port,
  fetch: async (request) => {
    const { pathname } = new URL(request.url);
    if (pathname !== '/api' && !pathname.startsWith('/api/')) return frontend.fetch(request);
    const response = await api.fetch(request);
    if (request.method !== 'GET') {
      await fileRepo?.flush(); // on disk before we answer
      if (response.ok && (await repo.listPendingNotifications()).length) deliver();
    }
    return response;
  },
}, (info) => console.log(`Store listening on port ${info.port}`));

/** Points the bot at this deployment. Opt-in: it takes the bot away from wherever it runs now. */
async function connectBot() {
  if (process.env.TELEGRAM_SET_WEBHOOK !== 'true' || !env.TELEGRAM_BOT_TOKEN) return;
  if (!webAppUrl?.startsWith('https://')) {
    console.warn('WARNING: TELEGRAM_SET_WEBHOOK needs a public domain (Settings -> Networking -> Generate Domain).');
    return;
  }
  const call = async (method: string, payload: object) => {
    const reply = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify(payload),
    }).then((res) => res.json() as Promise<{ ok: boolean; description?: string }>).catch(() => ({ ok: false, description: 'network error' }));
    console.log(`Telegram ${method}: ${reply.ok ? 'OK' : reply.description}`);
  };
  await call('setWebhook', {
    url: new URL('/api/telegram/webhook', webAppUrl).href,
    secret_token: env.TELEGRAM_WEBHOOK_SECRET,
    allowed_updates: ['message', 'callback_query'],
  });
  await call('setChatMenuButton', { menu_button: { type: 'web_app', text: env.STORE_NAME, web_app: { url: webAppUrl } } });
}
await connectBot();

deliver();
setInterval(deliver, 5 * 60 * 1000).unref();
