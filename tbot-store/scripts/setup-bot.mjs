#!/usr/bin/env node
// One-time Telegram bot setup: webhook, Mini App menu button and command list.
// Usage:
//   TELEGRAM_BOT_TOKEN=... WEBAPP_URL=https://your-store.workers.dev \
//   TELEGRAM_WEBHOOK_SECRET=... node scripts/setup-bot.mjs
const token = process.env.TELEGRAM_BOT_TOKEN;
const webAppUrl = process.env.WEBAPP_URL;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
const storeName = process.env.STORE_NAME || 'XonShop';

if (!token || !webAppUrl?.startsWith('https://')) {
  console.error('TELEGRAM_BOT_TOKEN va https:// bilan boshlanadigan WEBAPP_URL kerak.');
  process.exit(1);
}

async function call(method, body) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  console.log(`${method}: ${json.ok ? 'OK' : json.description}`);
  if (!json.ok) process.exitCode = 1;
}

await call('setWebhook', {
  url: new URL('/api/telegram/webhook', webAppUrl).href,
  ...(secret ? { secret_token: secret } : {}),
  allowed_updates: ['message', 'callback_query'],
  drop_pending_updates: true,
});

// The blue "menu" button next to the message box opens the Mini App directly.
await call('setChatMenuButton', {
  menu_button: { type: 'web_app', text: storeName.slice(0, 32) || 'Shop', web_app: { url: webAppUrl } },
});

const commands = [
  { command: 'start', description: "Do'konni ochish" },
  { command: 'shop', description: 'Katalog' },
  { command: 'global', description: 'Xorijiy tovarlar' },
  { command: 'orders', description: 'Buyurtmalarim' },
  { command: 'admin', description: 'Admin panel (faqat adminlar)' },
  { command: 'id', description: 'Telegram ID ni bilish' },
  { command: 'help', description: 'Yordam' },
];
await call('setMyCommands', { commands });
await call('setMyCommands', {
  language_code: 'ru',
  commands: [
    { command: 'start', description: 'Открыть магазин' },
    { command: 'shop', description: 'Каталог' },
    { command: 'global', description: 'Товары из-за рубежа' },
    { command: 'orders', description: 'Мои заказы' },
    { command: 'admin', description: 'Админ-панель' },
    { command: 'id', description: 'Узнать Telegram ID' },
    { command: 'help', description: 'Помощь' },
  ],
});
