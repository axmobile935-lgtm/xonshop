import { serve } from '@hono/node-server';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp, type WorkerEnv } from './app.js';
import { createStoreRepository } from './db/repository.js';

// Auto-load .dev.vars if present
const devVarsPath = resolve(process.cwd(), '.dev.vars');
if (existsSync(devVarsPath)) {
  const content = readFileSync(devVarsPath, 'utf8');
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx > 0) {
      const key = trimmed.slice(0, eqIdx).trim();
      const val = trimmed.slice(eqIdx + 1).trim();
      if (!process.env[key]) process.env[key] = val;
    }
  }
}

const env: WorkerEnv = {
  STORE_NAME: process.env.STORE_NAME || 'XonShop',
  STORE_ACCENT: process.env.STORE_ACCENT || '#0d9488',
  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
  TELEGRAM_WEBHOOK_SECRET: process.env.TELEGRAM_WEBHOOK_SECRET,
  TELEGRAM_ADMIN_IDS: process.env.TELEGRAM_ADMIN_IDS || '999000111',
  TELEGRAM_ADMIN_USERNAMES: process.env.TELEGRAM_ADMIN_USERNAMES || 'javlonbekh,akhmadjonov_01_15',
  TELEGRAM_BOT_USERNAME: process.env.TELEGRAM_BOT_USERNAME || 'your_store_bot',
  ORDER_PASSPORT_SECRET: process.env.ORDER_PASSPORT_SECRET,
  SESSION_SECRET: process.env.SESSION_SECRET || 'local-dev-session-secret',
  DEV_MOCK_AUTH: process.env.DEV_MOCK_AUTH || 'true',
  ALLOWED_ORIGIN: process.env.ALLOWED_ORIGIN || 'http://localhost:5173',
  WEBAPP_URL: process.env.WEBAPP_URL || 'http://localhost:5173',
  FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID,
  FIREBASE_CLIENT_EMAIL: process.env.FIREBASE_CLIENT_EMAIL,
  FIREBASE_PRIVATE_KEY: process.env.FIREBASE_PRIVATE_KEY,
  FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST,
};

const repo = await createStoreRepository(env);
const app = createApp(repo, () => env);

const port = Number(process.env.PORT || 8787);
console.log(`[worker-dev] Listening on http://localhost:${port}`);
serve({ fetch: app.fetch, port });

// Keep local polling opt-in so development does not modify the live bot menu.
if (process.env.TELEGRAM_DEV_POLLING === 'true' && env.TELEGRAM_BOT_TOKEN && !env.TELEGRAM_BOT_TOKEN.includes('REPLACE_WITH')) {
  (async function startPolling() {
    let offset = 0;
    console.log(`[bot-polling] Polling active for @${env.TELEGRAM_BOT_USERNAME || 'bot'}...`);
    while (true) {
      try {
        const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/getUpdates?offset=${offset}&timeout=15`);
        if (res.ok) {
          const data = (await res.json()) as { ok: boolean; result: Array<{ update_id: number; message?: unknown }> };
          if (data.ok && Array.isArray(data.result)) {
            for (const u of data.result) {
              offset = Math.max(offset, u.update_id + 1);
              if (u.message) {
                await app.fetch(
                  new Request('http://localhost:8787/api/telegram/webhook', {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      ...(env.TELEGRAM_WEBHOOK_SECRET ? { 'X-Telegram-Bot-Api-Secret-Token': env.TELEGRAM_WEBHOOK_SECRET } : {}),
                    },
                    body: JSON.stringify(u),
                  })
                ).catch(() => null);
              }
            }
          }
        } else {
          await new Promise((r) => setTimeout(r, 4000));
        }
      } catch {
        await new Promise((r) => setTimeout(r, 4000));
      }
    }
  })();
}
