import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createApp, runScheduledTasks, type WorkerEnv } from './app.js';
import { createStoreRepository } from './db/repository.js';

const publicDomain = process.env.RAILWAY_PUBLIC_DOMAIN;
const webAppUrl = process.env.WEBAPP_URL || (publicDomain ? `https://${publicDomain}` : undefined);
const env: WorkerEnv = {
  STORE_NAME: process.env.STORE_NAME || 'Nuqta tech',
  STORE_ACCENT: process.env.STORE_ACCENT,
  STORE_ACCENT_BRIGHT: process.env.STORE_ACCENT_BRIGHT,
  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
  TELEGRAM_BOT_USERNAME: process.env.TELEGRAM_BOT_USERNAME,
  TELEGRAM_ADMIN_IDS: process.env.TELEGRAM_ADMIN_IDS,
  TELEGRAM_WEBHOOK_SECRET: process.env.TELEGRAM_WEBHOOK_SECRET,
  SESSION_SECRET: process.env.SESSION_SECRET || randomBytes(32).toString('hex'),
  DEV_MOCK_AUTH: 'false',
  WEBAPP_URL: webAppUrl,
  ALLOWED_ORIGIN: process.env.ALLOWED_ORIGIN || webAppUrl,
  FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID,
  FIREBASE_CLIENT_EMAIL: process.env.FIREBASE_CLIENT_EMAIL,
  FIREBASE_PRIVATE_KEY: process.env.FIREBASE_PRIVATE_KEY,
};

if (env.TELEGRAM_BOT_TOKEN && (!process.env.SESSION_SECRET || !env.FIREBASE_PROJECT_ID ||
    !env.FIREBASE_CLIENT_EMAIL || !env.FIREBASE_PRIVATE_KEY)) {
  throw new Error('Set SESSION_SECRET and all FIREBASE credentials before enabling Telegram checkout.');
}

const webRoot = fileURLToPath(new URL('../../web/dist/', import.meta.url));
const indexHtml = await readFile(new URL('../../web/dist/index.html', import.meta.url), 'utf8');
const repo = await createStoreRepository(env);
if (env.TELEGRAM_BOT_TOKEN) {
  const settings = await repo.getPublicSettings();
  if (settings.paymentCardsEnabled && settings.paymentCards.every((card) => !card.enabled || card.holderName === 'DEMO MERCHANT')) {
    await repo.updatePublicSettings({ paymentCardsEnabled: false }, 'system');
  }
}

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
  fetch: (request) => {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/telegram/webhook' && !env.TELEGRAM_WEBHOOK_SECRET) {
      return new Response('Webhook is disabled', { status: 503 });
    }
    return pathname === '/api' || pathname.startsWith('/api/') ? api.fetch(request) : frontend.fetch(request);
  },
}, (info) => console.log(`Store listening on port ${info.port}`));

const tick = async () => {
  try {
    await runScheduledTasks(repo, env);
  } catch (error) {
    console.error('Store maintenance failed:', error);
  } finally {
    setTimeout(tick, 5 * 60 * 1000).unref();
  }
};
if (env.TELEGRAM_BOT_TOKEN) void tick();
