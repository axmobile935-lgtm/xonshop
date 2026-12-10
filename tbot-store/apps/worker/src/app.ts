import { encryptPassport, decryptPassport } from './auth/passport.js';
import { Hono } from 'hono';
import type { Context, Next } from 'hono';
import { cors } from 'hono/cors';
import {
  adminCardsSchema,
  adminOrderActionSchema,
  adminProductUpsertSchema,
  addressSchema,
  assistantSearchSchema,
  buildSearchTokens,
  calcLineTotalMinor,
  cartMutationSchema,
  checkoutQuoteSchema,
  createOrderSchema,
  devMockAuthSchema,
  matchesSearchQuery,
  normalizeSearchText,
  telegramAuthSchema,
  updateProfileSchema,
  usdCentsToUzs,
  wishSchema,
  type AccessStatus,
  type AdminRole,
  type Order,
  type OrderLineSnapshot,
  type PaymentMethodCard,
  type Product,
  type ProductVariant,
} from '@tbot/shared';
import {
  mintSessionToken,
  verifySessionToken,
  verifySharedContact,
  verifyTelegramInitData,
  type SessionPayload,
  type VerifiedTelegramUser,
} from './auth/telegram.js';
import type { StoreRepository } from './db/types.js';
import { ACTION_DONE_TEXT, ACTION_ERROR_TEXT, STATUS_LABELS, adminOrderKeyboard, formatAdminOrderMessage, parseCallbackData } from './bot/order-bot.js';

export interface WorkerEnv {
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  TELEGRAM_ADMIN_IDS?: string;
  /** Comma-separated @usernames that become admins automatically on first contact. */
  TELEGRAM_ADMIN_USERNAMES?: string;
  TELEGRAM_BOT_USERNAME?: string;
  WEBAPP_URL?: string;
  SESSION_SECRET?: string;
  ORDER_PASSPORT_SECRET?: string;
  DEV_MOCK_AUTH?: string;
  ALLOWED_ORIGIN?: string;
  STORE_NAME?: string;
  STORE_ACCENT?: string;
  STORE_ACCENT_BRIGHT?: string;
  STORE_LOGO_TEXT?: string;
  DEFAULT_USD_TO_UZS_RATE?: string;
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_CLIENT_EMAIL?: string;
  FIREBASE_PRIVATE_KEY?: string;
  FIRESTORE_EMULATOR_HOST?: string;
  MEDIA_BUCKET?: R2Bucket;
}

type Variables = {
  requestId: string;
  session: SessionPayload | null;
};

const MAX_RECEIPT_BYTES = 5 * 1024 * 1024; // 5 MB

function detectReceiptSignature(bytes: Uint8Array): 'image/jpeg' | 'image/png' | 'application/pdf' | null {
  if (bytes.length < 4) return null;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  // PNG: 89 50 4E 47
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  // PDF: %PDF (25 50 44 46)
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return 'application/pdf';
  return null;
}

function escapeCsvCell(val: string | number | boolean | undefined | null): string {
  const str = String(val ?? '');
  // Prevent CSV formula injection (=, +, -, @, tab, CR)
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function parseAdminIds(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^\d+$/.test(s));
}

function parseAdminUsernames(raw?: string): string[] {
  if (!raw) return [];
  return raw.split(',').map((s) => s.trim().replace(/^@/, '').toLowerCase()).filter(Boolean);
}

type AppContext = Context<{ Bindings: WorkerEnv; Variables: Variables }>;

/** Reads an uploaded file from multipart form data, or from a raw binary request body. */
async function readUpload(c: AppContext, field: string): Promise<Uint8Array | null> {
  const type = c.req.header('Content-Type') ?? '';
  if (type.startsWith('multipart/form-data')) {
    const form = await c.req.formData().catch(() => null);
    const file = form?.get(field);
    if (!file || typeof file === 'string') return null;
    return new Uint8Array(await file.arrayBuffer());
  }
  const buffer = await c.req.arrayBuffer().catch(() => null);
  return buffer ? new Uint8Array(buffer) : null;
}
type AppNext = Next;

/** "+998…" from whatever form Telegram sent the number in. */
function normalizePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15 ? `+${digits}` : null;
}

/** Accepts @name, t.me/name or a numeric chat id. */
function parseChannelRef(raw: string): string | null {
  const text = raw.trim();
  if (/^-?\d{5,20}$/.test(text)) return text;
  const name = /^(?:https?:\/\/)?(?:t|telegram)\.me\/([A-Za-z]\w{3,31})\/?$/i.exec(text)?.[1] ?? /^@?([A-Za-z]\w{3,31})$/.exec(text)?.[1];
  return name ? `@${name}` : null;
}

type BotReply = { ok: boolean; result?: unknown; description?: string };
/** Bot API call whose reply matters (reading chats and memberships). */
export type BotQuery = (method: string, payload: Record<string, unknown>) => Promise<BotReply>;

function tokenBotQuery(env: WorkerEnv): BotQuery | null {
  const token = env.TELEGRAM_BOT_TOKEN;
  if (!token || token.includes('REPLACE_WITH')) return null;
  return (method, payload) => fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(5000),
    body: JSON.stringify(payload),
  }).then((r) => r.json() as Promise<BotReply>).catch(() => ({ ok: false, description: 'network' }));
}

const SUBSCRIPTION_CACHE_MS = 5 * 60_000;

/** Sends one Bot API call; resolves true on success. */
export type BotApiCaller = (method: string, payload: Record<string, unknown>) => Promise<boolean>;

export interface AppOptions {
  /** Replaces direct HTTPS calls to api.telegram.org (e.g. Telegram Serverless' `api`). */
  botApi?: BotApiCaller;
  botQuery?: BotQuery;
  /** Returns an already-verified Telegram user for this request (Serverless endpoints). */
  trustedUser?: (request: Request) => VerifiedTelegramUser | null;
}

function tokenBotApi(env: WorkerEnv): BotApiCaller | null {
  const token = env.TELEGRAM_BOT_TOKEN;
  if (!token || token.includes('REPLACE_WITH')) return null;
  return async (method, payload) => {
    // A Blob in the payload is a file upload, which Telegram takes as multipart form data.
    const hasFile = Object.values(payload).some((value) => value instanceof Blob);
    let body: string | FormData;
    if (hasFile) {
      body = new FormData();
      for (const [key, value] of Object.entries(payload)) {
        if (value instanceof Blob) body.append(key, value, `chek.${value.type === 'application/pdf' ? 'pdf' : value.type === 'image/png' ? 'png' : 'jpg'}`);
        else if (value !== undefined) body.append(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
      }
    } else {
      body = JSON.stringify(payload);
    }
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: hasFile ? undefined : { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(hasFile ? 20_000 : 5000),
      body,
    }).catch(() => null);
    return Boolean(response?.ok);
  };
}

export function createApp(repo: StoreRepository, getEnv: (c?: unknown) => WorkerEnv, options: AppOptions = {}) {
  const app = new Hono<{ Bindings: WorkerEnv; Variables: Variables }>();
  // Branding from env (wrangler.toml) wins over what is stored in the DB.
  const loadSettings = async (env: WorkerEnv) => {
    const settings = await repo.getPublicSettings();
    if (env.STORE_NAME) settings.storeName = env.STORE_NAME;
    if (env.STORE_LOGO_TEXT) settings.logoText = env.STORE_LOGO_TEXT;
    if (env.STORE_ACCENT) settings.accentColor = env.STORE_ACCENT;
    if (env.STORE_ACCENT_BRIGHT) settings.accentBright = env.STORE_ACCENT_BRIGHT;
    if (env.TELEGRAM_BOT_USERNAME) settings.botUsername = env.TELEGRAM_BOT_USERNAME;
    return settings;
  };

  // Request ID + Security headers
  app.use('*', async (c, next) => {
    const requestId = crypto.randomUUID();
    c.set('requestId', requestId);
    await next();
    c.header('X-Request-Id', requestId);
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    c.header('X-Frame-Options', 'SAMEORIGIN');
  });

  // Explicit origin CORS (no wildcard with credentials)
  app.use('/api/*', async (c, next) => {
    const env = getEnv(c);
    const allowedOrigin = env.ALLOWED_ORIGIN || new URL(c.req.url).origin;
    const corsMiddleware = cors({
      origin: (origin) => {
        if (!origin) return allowedOrigin;
        if (origin === allowedOrigin || origin === 'http://localhost:5173' || origin === 'http://127.0.0.1:5173') {
          return origin;
        }
        return allowedOrigin;
      },
      allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization', 'X-Idempotency-Key'],
      credentials: true,
    });
    return corsMiddleware(c, next);
  });

  // Session extractor
  app.use('/api/*', async (c, next) => {
    const env = getEnv(c);
    const secret = env.SESSION_SECRET || 'dev-insecure-session-secret-change-me';
    const authHeader = c.req.header('Authorization');
    let session: SessionPayload | null = null;
    const trusted = options.trustedUser?.(c.req.raw);
    if (trusted) {
      const now = Math.floor(Date.now() / 1000);
      session = { sub: trusted.telegramId, firstName: trusted.firstName, username: trusted.username, iat: now, exp: now + 3600 };
    } else if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      session = await verifySessionToken(token, secret);
    }
    c.set('session', session);
    await next();
  });

  // Creates/updates the user and grants admin to usernames pre-approved by the owner.
  const ensureUser = async (env: WorkerEnv, input: Omit<Parameters<StoreRepository['getOrCreateUser']>[0], 'bootstrapAdminIds'>) => {
    let user = await repo.getOrCreateUser({ ...input, bootstrapAdminIds: parseAdminIds(env.TELEGRAM_ADMIN_IDS) });
    const username = user.username?.toLowerCase();
    if (!user.role && username && parseAdminUsernames(env.TELEGRAM_ADMIN_USERNAMES).includes(username)) {
      await repo.setAdmin(user.telegramId, 'admin');
      await repo.addAuditLog({
        actorId: 'system', actorRole: 'owner', action: 'admin_added',
        targetType: 'user', targetId: user.telegramId, summary: `@${user.username} (TELEGRAM_ADMIN_USERNAMES)`,
      });
      user = (await repo.getUser(user.telegramId)) ?? user;
    }
    return user;
  };

  const subscribedUntil = new Map<string, number>();

  /** Is the user in the channel? Fails open when Telegram cannot say (e.g. the bot lost its admin rights). */
  const isSubscribed = async (query: BotQuery, channelId: string, userId: string) => {
    const key = `${channelId}:${userId}`;
    if ((subscribedUntil.get(key) ?? 0) > Date.now()) return true;
    const reply = await query('getChatMember', { chat_id: channelId, user_id: Number(userId) });
    let member: boolean;
    if (reply.ok) {
      const result = reply.result as { status?: string; is_member?: boolean };
      member = ['creator', 'administrator', 'member'].includes(result.status ?? '') || (result.status === 'restricted' && result.is_member === true);
    } else {
      member = !/user not found|member not found|participant_id_invalid|user_not_participant/i.test(reply.description ?? '');
      if (member) {
        console.warn('subscription check unavailable', channelId, reply.description);
        return true;
      }
    }
    if (member) {
      if (subscribedUntil.size > 5000) subscribedUntil.clear();
      subscribedUntil.set(key, Date.now() + SUBSCRIPTION_CACHE_MS);
    }
    return member;
  };

  const accessStatus = async (env: WorkerEnv, userId: string): Promise<AccessStatus> => {
    const user = await repo.getUser(userId);
    // Local development has no Telegram client to share a contact from.
    const phoneRequired = !user?.phone && env.DEV_MOCK_AUTH !== 'true';
    const staff = await repo.getAdminRole(userId, parseAdminIds(env.TELEGRAM_ADMIN_IDS));
    const query = options.botQuery ?? tokenBotQuery(env);
    const required = staff || !query ? [] : (await repo.getPublicSettings()).requiredChannels ?? [];
    const channels = await Promise.all(required.map(async (channel) => ({
      ...channel, subscribed: await isSubscribed(query!, channel.id, userId),
    })));
    return { ok: !phoneRequired && channels.every((channel) => channel.subscribed), phoneRequired, channels };
  };

  const requireAuth = async (c: AppContext, next: AppNext) => {
    const session = c.get('session');
    if (!session) {
      return c.json({ code: 'UNAUTHORIZED', message: 'Telegram authentication required', requestId: c.get('requestId') }, 401);
    }
    await next();
  };

  const requireAdmin = (minRoles: AdminRole[]) => {
    return async (c: AppContext, next: AppNext) => {
      const session = c.get('session');
      if (!session) {
        return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required', requestId: c.get('requestId') }, 401);
      }
      const env = getEnv(c);
      const role = await repo.getAdminRole(session.sub, parseAdminIds(env.TELEGRAM_ADMIN_IDS));
      if (!role || !minRoles.includes(role)) {
        return c.json({ code: 'FORBIDDEN', message: 'Insufficient admin permissions', requestId: c.get('requestId') }, 403);
      }
      await next();
    };
  };

  // Health
  app.get('/api/health', (c) => c.json({ ok: true, requestId: c.get('requestId') }));

  // Public Settings
  app.get('/api/settings/public', async (c) => {
    c.header('Cache-Control', 'public, max-age=30');
    const { requiredChannels: _hidden, ...settings } = await loadSettings(getEnv(c));
    return c.json(settings);
  });

  // Illustrated product picture for the sample foreign catalog (no external image host needed).
  app.get('/api/demo-image/:name', (c) => {
    const esc = (text: string) => text.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
    const name = esc(decodeURIComponent(c.req.param('name')!.replace(/\.svg$/, '')).slice(0, 40));
    const brand = esc((c.req.query('b') || '').slice(0, 20));
    const hex = /^#[0-9a-fA-F]{6}$/.test(c.req.query('c') || '') ? c.req.query('c')! : '#6a2bd9';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6f3ff"/><stop offset="1" stop-color="#e9e4f7"/></linearGradient>
<linearGradient id="body" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${hex}"/><stop offset="1" stop-color="${hex}" stop-opacity=".78"/></linearGradient>
<linearGradient id="glass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".35"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient>
<filter id="sh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="18" stdDeviation="22" flood-color="#2a1660" flood-opacity=".22"/></filter>
</defs>
<rect width="600" height="600" fill="url(#bg)"/>
<circle cx="470" cy="120" r="150" fill="${hex}" opacity=".10"/>
<g filter="url(#sh)" transform="rotate(-8 300 300)">
<rect x="190" y="90" width="220" height="430" rx="42" fill="url(#body)" stroke="#000" stroke-opacity=".12" stroke-width="3"/>
<rect x="190" y="90" width="220" height="430" rx="42" fill="url(#glass)"/>
<rect x="212" y="114" width="104" height="104" rx="30" fill="#000" fill-opacity=".18"/>
<circle cx="242" cy="144" r="20" fill="#111" stroke="#fff" stroke-opacity=".35" stroke-width="4"/>
<circle cx="288" cy="144" r="20" fill="#111" stroke="#fff" stroke-opacity=".35" stroke-width="4"/>
<circle cx="242" cy="190" r="20" fill="#111" stroke="#fff" stroke-opacity=".35" stroke-width="4"/>
<circle cx="290" cy="190" r="6" fill="#fff" fill-opacity=".7"/>
<text x="300" y="400" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="22" font-weight="700" fill="#fff" fill-opacity=".85">${brand}</text>
</g>
<text x="300" y="566" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="30" font-weight="800" fill="#1b1530">${name}</text>
</svg>`;
    return c.body(svg, 200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=86400' });
  });

  // Public Catalog endpoints
  app.get('/api/brands', async (c) => {
    c.header('Cache-Control', 'public, max-age=60');
    return c.json({ items: await repo.listBrands() });
  });

  app.get('/api/categories', async (c) => {
    c.header('Cache-Control', 'public, max-age=60');
    const [departments, categories] = await Promise.all([repo.listDepartments(), repo.listCategories()]);
    return c.json({ departments, categories });
  });

  app.get('/api/models', async (c) => {
    c.header('Cache-Control', 'public, max-age=60');
    return c.json({ items: await repo.listModels() });
  });

  app.get('/api/catalog', async (c) => {
    c.header('Cache-Control', 'public, max-age=15');
    const market = c.req.query('market') === 'global' ? 'global' : 'local';
    const q = c.req.query('q') || '';
    const department = c.req.query('department') || '';
    const category = c.req.query('category') || '';
    const brand = c.req.query('brand') || '';
    const condition = c.req.query('condition') || '';
    const storage = c.req.query('storage') || '';
    const modelId = c.req.query('modelId') || '';
    const strictCompat = c.req.query('strictCompat') === 'true';
    const onlyNew = c.req.query('onlyNew') === 'true';
    const minPrice = c.req.query('minPrice') ? Number(c.req.query('minPrice')) : undefined;
    const maxPrice = c.req.query('maxPrice') ? Number(c.req.query('maxPrice')) : undefined;
    const sort = c.req.query('sort') || 'recommended';
    const limit = Math.min(50, Math.max(1, Number(c.req.query('limit') || '50')));
    const offset = Math.max(0, Number(c.req.query('offset') || '0'));

    const all = await repo.listProducts(false);
    const depts = await repo.listDepartments();
    const deptBySlug = new Map(depts.map((d) => [d.slug, d.id]));

    let filtered = all.filter((p) => {
      if ((p.market ?? 'local') !== market) return false;
      if (department) {
        const deptId = deptBySlug.get(department as 'pc' | 'mobile' | 'camera') ?? department;
        if (p.departmentId !== deptId) return false;
      }
      if (category && p.categoryId !== category) return false;
      if (brand && p.brandId !== brand) return false;
      if (onlyNew && !p.isNewArrival) return false;
      if (condition) {
        const conds = condition.split(',').filter(Boolean);
        if (conds.length && !conds.includes(p.condition)) return false;
      }
      if (storage) {
        const mems = storage.split(',').map((s) => Number(s.replace(/\D/g, ''))).filter(Boolean);
        if (mems.length && !p.variants.some((v) => v.memoryGb && mems.includes(v.memoryGb))) return false;
      }
      if (minPrice !== undefined && Number.isFinite(minPrice) && p.priceFromMinor < minPrice) return false;
      if (maxPrice !== undefined && Number.isFinite(maxPrice) && p.priceFromMinor > maxPrice) return false;
      if (strictCompat && modelId) {
        const isCompat = p.compatibilityMode === 'universal' || p.compatibleModelIds.includes(modelId);
        if (!isCompat) return false;
      }
      if (q) {
        const haystack = [p.title.uz, p.title.ru, p.sku, p.itemNumber, p.series, ...p.searchTokens].join(' ');
        if (!matchesSearchQuery(haystack, q)) return false;
      }
      return true;
    });

    const isCompat = (p: typeof all[number]) =>
      modelId ? p.compatibilityMode === 'universal' || p.compatibleModelIds.includes(modelId) : false;

    filtered.sort((a, b) => {
      // Compatible items first if modelId selected
      if (modelId) {
        const ca = isCompat(a) ? 0 : 1;
        const cb = isCompat(b) ? 0 : 1;
        if (ca !== cb) return ca - cb;
      }
      // Sold items at the bottom for recommended
      if (sort === 'recommended') {
        const sa = a.stockSummary > 0 ? 0 : 1;
        const sb = b.stockSummary > 0 ? 0 : 1;
        if (sa !== sb) return sa - sb;
        if (a.featuredRank !== b.featuredRank) return a.featuredRank - b.featuredRank;
        return a.id.localeCompare(b.id);
      }
      if (sort === 'newest' || sort === 'oldest') {
        const cmp = sort === 'newest' ? b.createdAt.localeCompare(a.createdAt) : a.createdAt.localeCompare(b.createdAt);
        return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
      }
      if (sort === 'price_asc') {
        return a.priceFromMinor !== b.priceFromMinor
          ? a.priceFromMinor - b.priceFromMinor
          : a.id.localeCompare(b.id);
      }
      if (sort === 'price_desc') {
        return b.priceFromMinor !== a.priceFromMinor
          ? b.priceFromMinor - a.priceFromMinor
          : a.id.localeCompare(b.id);
      }
      return a.id.localeCompare(b.id);
    });

    const total = filtered.length;
    const items = filtered.slice(offset, offset + limit);
    return c.json({ items, total, limit, offset });
  });

  app.get('/api/global/brands', async (c) => {
    const [brands, products] = await Promise.all([repo.listBrands(), repo.listProducts(false)]);
    const counts = new Map<string, number>();
    for (const product of products) {
      if (product.market === 'global') counts.set(product.brandId, (counts.get(product.brandId) ?? 0) + 1);
    }
    return c.json({ items: brands.filter((brand) => counts.has(brand.id)).map((brand) => ({
      ...brand, modelCount: counts.get(brand.id)!,
    })) });
  });

  app.get('/api/products/:id', async (c) => {
    const product = await repo.getProductById(c.req.param('id'));
    if (!product || !product.published) {
      return c.json({ code: 'NOT_FOUND', message: 'Product not found', requestId: c.get('requestId') }, 404);
    }
    return c.json({ item: product });
  });

  // Telegram Auth
  app.post('/api/auth/telegram', async (c) => {
    const trustedUser = options.trustedUser?.(c.req.raw);
    if (trustedUser) {
      const user = await ensureUser(getEnv(c), trustedUser);
      // The platform authenticates every call, so no bearer token is needed.
      return c.json({ token: 'platform-session', user });
    }
    const body = await c.req.json().catch(() => null);
    const parsed = telegramAuthSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ code: 'VALIDATION_ERROR', message: 'Invalid initData payload', requestId: c.get('requestId') }, 422);
    }
    const env = getEnv(c);
    try {
      const verified = await verifyTelegramInitData(parsed.data.initData, env.TELEGRAM_BOT_TOKEN || '');
      const user = await ensureUser(env, verified);
      const secret = env.SESSION_SECRET || 'dev-insecure-session-secret-change-me';
      const token = await mintSessionToken(
        { sub: user.telegramId, firstName: user.firstName, username: user.username, role: user.role },
        secret
      );
      return c.json({ token, user });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AUTH_FAILED';
      return c.json({ code: 'UNAUTHORIZED', message: msg, requestId: c.get('requestId') }, 401);
    }
  });

  // Localhost-only Dev Mock Auth (strictly blocked unless DEV_MOCK_AUTH === 'true')
  app.post('/api/auth/dev-mock', async (c) => {
    const env = getEnv(c);
    if (env.DEV_MOCK_AUTH !== 'true') {
      return c.json({ code: 'FORBIDDEN', message: 'Dev mock auth is disabled', requestId: c.get('requestId') }, 403);
    }
    const body = await c.req.json().catch(() => null);
    const parsed = devMockAuthSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ code: 'VALIDATION_ERROR', message: 'Invalid mock user', requestId: c.get('requestId') }, 422);
    }
    const user = await ensureUser(env, {
      telegramId: parsed.data.telegramId,
      firstName: parsed.data.firstName,
      username: parsed.data.username,
    });
    const secret = env.SESSION_SECRET || 'dev-insecure-session-secret-change-me';
    const token = await mintSessionToken(
      { sub: user.telegramId, firstName: user.firstName, username: user.username, role: user.role },
      secret
    );
    return c.json({ token, user });
  });

  // Authenticated User Profile & Preferences
  app.get('/api/me', requireAuth, async (c) => {
    c.header('Cache-Control', 'no-store');
    const session = c.get('session')!;
    const user = await repo.getUser(session.sub);
    if (!user) return c.json({ code: 'NOT_FOUND', message: 'User not found', requestId: c.get('requestId') }, 404);
    const [cart, favorites, wishes, addresses, contest] = await Promise.all([
      repo.getCart(session.sub),
      repo.getFavorites(session.sub),
      repo.getWishes(session.sub),
      repo.getAddresses(session.sub),
      repo.getContestStatus(session.sub),
    ]);
    return c.json({ user, cart, favorites, wishes, addresses, contest });
  });

  // Phone number and channel subscriptions needed before the app opens
  app.get('/api/me/access', requireAuth, async (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json(await accessStatus(getEnv(c), c.get('session')!.sub));
  });

  app.post('/api/me/phone', requireAuth, async (c) => {
    const session = c.get('session')!;
    const body = (await c.req.json().catch(() => null)) as { contact?: unknown } | null;
    const contact = typeof body?.contact === 'string' ? body.contact.slice(0, 4096) : '';
    const raw = await verifySharedContact(contact, getEnv(c).TELEGRAM_BOT_TOKEN || '', session.sub).catch(() => null);
    const phone = raw ? normalizePhone(raw) : null;
    if (!phone) return c.json({ code: 'INVALID_CONTACT', message: 'Telefon raqam tasdiqlanmadi' }, 422);
    await repo.updateUser(session.sub, { phone });
    return c.json({ ok: true });
  });

  app.patch('/api/me', requireAuth, async (c) => {
    const session = c.get('session')!;
    const body = await c.req.json().catch(() => null);
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid input', requestId: c.get('requestId') }, 422);
    }
    const updated = await repo.updateUser(session.sub, {
      ...parsed.data,
      selectedModelId: parsed.data.selectedModelId === null ? undefined : parsed.data.selectedModelId,
    });
    return c.json({ user: updated });
  });

  // Cart CRUD
  app.put('/api/me/cart', requireAuth, async (c) => {
    const session = c.get('session')!;
    const body = await c.req.json().catch(() => null);
    const parsed = cartMutationSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ code: 'VALIDATION_ERROR', message: 'Invalid cart item', requestId: c.get('requestId') }, 422);
    }
    const product = await repo.getProductById(parsed.data.productId);
    const variant = product?.variants.find((v) => v.id === parsed.data.variantId);
    if (!product || !variant) {
      return c.json({ code: 'NOT_FOUND', message: 'Product variant not found', requestId: c.get('requestId') }, 404);
    }
    const available = Math.max(0, variant.onHand - variant.reserved);
    const cappedQty = Math.min(parsed.data.quantity, available);
    const cart = await repo.setCartItem(session.sub, {
      productId: parsed.data.productId,
      variantId: parsed.data.variantId,
      quantity: cappedQty,
      addedAt: new Date().toISOString(),
    });
    return c.json({ cart, capped: cappedQty < parsed.data.quantity });
  });

  app.delete('/api/me/cart', requireAuth, async (c) => {
    const session = c.get('session')!;
    await repo.clearCart(session.sub);
    return c.json({ cart: [] });
  });

  // Favorites, Wishes, Addresses, Contest
  app.post('/api/me/favorites/:productId', requireAuth, async (c) => {
    const session = c.get('session')!;
    const favorites = await repo.toggleFavorite(session.sub, c.req.param('productId')!);
    return c.json({ favorites });
  });

  app.post('/api/me/wishes', requireAuth, async (c) => {
    const session = c.get('session')!;
    const body = await c.req.json().catch(() => null);
    const parsed = wishSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ code: 'VALIDATION_ERROR', message: 'Invalid wish', requestId: c.get('requestId') }, 422);
    }
    const wishes = await repo.addWish(session.sub, {
      id: `wish-${Date.now()}`,
      modelName: parsed.data.modelName,
      variantNote: parsed.data.variantNote,
      createdAt: new Date().toISOString(),
    });
    return c.json({ wishes });
  });

  app.post('/api/me/addresses', requireAuth, async (c) => {
    const session = c.get('session')!;
    const body = await c.req.json().catch(() => null);
    const parsed = addressSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid address', requestId: c.get('requestId') }, 422);
    }
    const addresses = await repo.upsertAddress(session.sub, {
      ...parsed.data,
      id: parsed.data.id || `addr-${Date.now()}`,
    });
    return c.json({ addresses });
  });

  app.delete('/api/me/addresses/:id', requireAuth, async (c) => {
    const session = c.get('session')!;
    const addresses = await repo.deleteAddress(session.sub, c.req.param('id')!);
    return c.json({ addresses });
  });

  app.post('/api/me/contest', requireAuth, async (c) => {
    const session = c.get('session')!;
    try {
      const status = await repo.enterContest(session.sub, session.username);
      return c.json(status);
    } catch {
      return c.json({ code: 'CONTEST_DISABLED', message: 'Contest is not active', requestId: c.get('requestId') }, 400);
    }
  });

  // Checkout Quote (authoritative server pricing)
  app.post('/api/checkout/quote', requireAuth, async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = checkoutQuoteSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ code: 'VALIDATION_ERROR', message: 'Invalid quote request', requestId: c.get('requestId') }, 422);
    }
    const settings = await repo.getPublicSettings();
    const deliveryCfg = settings.deliveryOptions[parsed.data.deliveryType];
    if (!deliveryCfg?.enabled) {
      return c.json({ code: 'DELIVERY_DISABLED', message: 'Delivery method unavailable', requestId: c.get('requestId') }, 422);
    }

    let subtotalMinor = 0;
    for (const item of parsed.data.items) {
      const product = await repo.getProductById(item.productId);
      const variant = product?.variants.find((v) => v.id === item.variantId);
      if (!product || !variant) {
        return c.json({ code: 'NOT_FOUND', message: `Item not found: ${item.variantId}`, requestId: c.get('requestId') }, 404);
      }
      const avail = variant.onHand - variant.reserved;
      if (avail < item.quantity) {
        return c.json({ code: 'INSUFFICIENT_STOCK', message: `${product.title.uz}: faqat ${avail} dona qoldi`, requestId: c.get('requestId') }, 409);
      }
      subtotalMinor += calcLineTotalMinor(variant.priceMinor, item.quantity);
    }

    const deliveryFeeMinor = deliveryCfg.feeManualQuote ? 0 : deliveryCfg.baseFeeMinor;
    const totalMinor = subtotalMinor + deliveryFeeMinor;
    const totalUzs = usdCentsToUzs(totalMinor, settings.usdToUzsRate);

    return c.json({
      subtotalMinor,
      deliveryFeeMinor,
      deliveryFeePending: deliveryCfg.feeManualQuote,
      totalMinor,
      exchangeRateUzs: settings.usdToUzsRate,
      totalUzs,
    });
  });

  // Create Order (idempotent + atomic stock reservation)
  app.post('/api/orders', requireAuth, async (c) => {
    const session = c.get('session')!;
    const body = await c.req.json().catch(() => null);
    const parsed = createOrderSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid order data', requestId: c.get('requestId') }, 422);
    }

    const access = await accessStatus(getEnv(c), session.sub);
    if (!access.ok) {
      return c.json({
        code: access.phoneRequired ? 'PHONE_REQUIRED' : 'SUBSCRIPTION_REQUIRED',
        message: access.phoneRequired ? 'Avval telefon raqamingizni ulashing' : 'Avval kanallarga obuna bo‘ling',
        requestId: c.get('requestId'),
      }, 403);
    }

    const data = parsed.data;
    const settings = await repo.getPublicSettings();
    const deliveryCfg = settings.deliveryOptions[data.deliveryType];
    if (!deliveryCfg?.enabled) {
      return c.json({ code: 'DELIVERY_DISABLED', message: 'Delivery method is disabled', requestId: c.get('requestId') }, 422);
    }
    if (data.paymentMethod === 'cash' && !deliveryCfg.cashAllowed) {
      return c.json({ code: 'PAYMENT_NOT_ALLOWED', message: 'Cash is not allowed for this delivery method', requestId: c.get('requestId') }, 422);
    }
    if (data.paymentMethod === 'card' && (!deliveryCfg.cardAllowed || !settings.paymentCardsEnabled)) {
      return c.json({ code: 'PAYMENT_NOT_ALLOWED', message: 'Card payment is currently disabled', requestId: c.get('requestId') }, 422);
    }

    if (data.deliveryType === 'yandex' && !data.deliveryAddress?.trim()) {
      return c.json({ code: 'VALIDATION_ERROR', message: 'Delivery address is required for Yandex Go', requestId: c.get('requestId') }, 422);
    }
    if ((data.deliveryType === 'emu' || data.deliveryType === 'bts') && (!data.deliveryRegion?.trim() || !data.deliveryBranch?.trim())) {
      return c.json({ code: 'VALIDATION_ERROR', message: 'Region and branch/address are required', requestId: c.get('requestId') }, 422);
    }

    const snapshots: OrderLineSnapshot[] = [];
    let subtotalMinor = 0;

    for (const item of data.items) {
      const product = await repo.getProductById(item.productId);
      const variant = product?.variants.find((v) => v.id === item.variantId);
      if (!product || !variant || !product.published) {
        return c.json({ code: 'NOT_FOUND', message: 'Product unavailable', requestId: c.get('requestId') }, 404);
      }
      const lineTotalMinor = calcLineTotalMinor(variant.priceMinor, item.quantity);
      subtotalMinor += lineTotalMinor;
      snapshots.push({
        productId: product.id,
        market: product.market,
        variantId: variant.id,
        sku: variant.sku,
        itemNumber: product.itemNumber,
        title: product.title,
        variantLabel: variant.label,
        image: variant.media[0] || product.gallery[0] || '',
        quantity: item.quantity,
        unitPriceMinor: variant.priceMinor,
        lineTotalMinor,
      });
    }

    if (data.paymentMethod === 'cash' && snapshots.some((item) => item.market === 'global')) {
      return c.json({ code: 'PAYMENT_NOT_ALLOWED', message: 'Xorijiy tovarlar uchun faqat karta orqali to‘lanadi', requestId: c.get('requestId') }, 422);
    }

    const deliveryFeePending = deliveryCfg.feeManualQuote;
    const deliveryFeeMinor = deliveryFeePending ? 0 : deliveryCfg.baseFeeMinor;
    const totalMinor = subtotalMinor + deliveryFeeMinor;
    const totalUzs = usdCentsToUzs(totalMinor, settings.usdToUzsRate);

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString(); // 30 min reservation
    const codeSuffix = Math.floor(1000 + Math.random() * 9000);
    const order: Order = {
      id: `ord-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
      publicOrderCode: `ORD-${codeSuffix}`,
      userId: session.sub,
      items: snapshots,
      subtotalMinor,
      deliveryFeeMinor,
      deliveryFeePending,
      totalMinor,
      exchangeRateUzs: settings.usdToUzsRate,
      totalUzs,
      currency: 'USD',
      recipientName: data.recipientName,
      phone: data.phone,
      deliveryType: data.deliveryType,
      deliveryAddress: data.deliveryAddress,
      deliveryRegion: data.deliveryRegion,
      deliveryDistrict: data.deliveryDistrict,
      deliveryBranch: data.deliveryBranch,
      paymentMethod: data.paymentMethod,
      paymentStatus: data.paymentMethod === 'cash' ? 'payment_due' : 'unpaid',
      fulfillmentStatus: deliveryFeePending
        ? 'awaiting_quote'
        : data.paymentMethod === 'cash'
          ? 'confirmed'
          : 'awaiting_payment',
      reservationStatus: 'active',
      reservationExpiresAt: expiresAt,
      idempotencyKey: data.idempotencyKey,
      lang: data.lang,
      version: 1,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    try {
      const env = getEnv(c);
      const staff = await repo.listAdmins(parseAdminIds(env.TELEGRAM_ADMIN_IDS));
      const isGlobal = order.items.some((item) => item.market === 'global');
      const summary = formatAdminOrderMessage(order, undefined, await repo.getUser(order.userId));
      if (isGlobal && !data.passport) {
        return c.json({ code: 'VALIDATION_ERROR', message: 'Xorijdan buyurtma uchun pasport seriyasi va raqamini kiriting.' }, 422);
      }
      const passportSecret = env.ORDER_PASSPORT_SECRET || env.SESSION_SECRET;
      if (isGlobal && !passportSecret) {
        return c.json({ code: 'CONFIGURATION_ERROR', message: 'Xorijiy buyurtma sozlamalari to‘liq emas.' }, 503);
      }
      const encryptedPassport = isGlobal && data.passport && passportSecret
        ? await encryptPassport(data.passport, order.id, passportSecret)
        : undefined;
      const notifications = staff.filter(({ role }) => role === 'owner' || role === 'admin').map((admin) => ({
        recipientTelegramId: admin.telegramId,
        eventType: 'new_order',
        messageText: summary,
        orderId: order.id,
        nextAttemptAt: now.toISOString(),
      }));
      const result = await repo.createOrderAtomic({ order, clearCart: data.clearCart, notifications, encryptedPassport });
      return c.json({ order: result.order, deduplicated: result.deduplicated }, result.deduplicated ? 200 : 201);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ORDER_FAILED';
      if (msg.startsWith('INSUFFICIENT_STOCK') || msg.startsWith('VARIANT_UNAVAILABLE')) {
        return c.json({ code: 'CONFLICT', message: msg, requestId: c.get('requestId') }, 409);
      }
      return c.json({ code: 'ORDER_ERROR', message: msg, requestId: c.get('requestId') }, 500);
    }
  });

  app.get('/api/orders', requireAuth, async (c) => {
    c.header('Cache-Control', 'no-store');
    const session = c.get('session')!;
    const items = await repo.listOrdersByUser(session.sub);
    return c.json({ items });
  });

  app.get('/api/orders/:id', requireAuth, async (c) => {
    c.header('Cache-Control', 'no-store');
    const session = c.get('session')!;
    const order = await repo.getOrderById(c.req.param('id')!);
    if (!order) return c.json({ code: 'NOT_FOUND', message: 'Order not found', requestId: c.get('requestId') }, 404);
    const env = getEnv(c);
    const role = await repo.getAdminRole(session.sub, parseAdminIds(env.TELEGRAM_ADMIN_IDS));
    if (order.userId !== session.sub && !role) {
      return c.json({ code: 'FORBIDDEN', message: 'Access denied', requestId: c.get('requestId') }, 403);
    }
    const events = await repo.listOrderEvents(order.id);
    return c.json({ order, events });
  });

  app.post('/api/orders/:id/cancel', requireAuth, async (c) => {
    const session = c.get('session')!;
    try {
      const order = await repo.cancelOrderByUser(c.req.param('id')!, session.sub);
      return c.json({ order });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'CANCEL_FAILED';
      const status = msg === 'FORBIDDEN' ? 403 : msg === 'ORDER_NOT_FOUND' ? 404 : 409;
      return c.json({ code: msg, message: msg, requestId: c.get('requestId') }, status);
    }
  });

  // Upload payment receipt (JPG/PNG/PDF, max 5MB, magic-byte verified)
  app.post('/api/orders/:id/receipt', requireAuth, async (c) => {
    const session = c.get('session')!;
    const order = await repo.getOrderById(c.req.param('id')!);
    if (!order) return c.json({ code: 'NOT_FOUND', message: 'Order not found', requestId: c.get('requestId') }, 404);
    if (order.userId !== session.sub) {
      return c.json({ code: 'FORBIDDEN', message: 'Access denied', requestId: c.get('requestId') }, 403);
    }
    if (order.deliveryFeePending) {
      return c.json({ code: 'AWAITING_QUOTE', message: 'Operator must confirm delivery fee first', requestId: c.get('requestId') }, 409);
    }

    const bytes = await readUpload(c, 'receipt');
    if (!bytes) {
      return c.json({ code: 'VALIDATION_ERROR', message: 'Receipt file is required', requestId: c.get('requestId') }, 422);
    }
    if (bytes.length === 0 || bytes.length > MAX_RECEIPT_BYTES) {
      return c.json({ code: 'FILE_TOO_LARGE', message: 'Receipt must be between 1B and 5MB', requestId: c.get('requestId') }, 422);
    }

    const detectedMime = detectReceiptSignature(bytes);
    if (!detectedMime) {
      return c.json({ code: 'INVALID_FILE_TYPE', message: 'Only JPG, PNG, or PDF files are allowed', requestId: c.get('requestId') }, 422);
    }

    const ext = detectedMime === 'image/jpeg' ? 'jpg' : detectedMime === 'image/png' ? 'png' : 'pdf';
    const receiptKey = `receipts/${order.id}/${Date.now()}.${ext}`;
    const env = getEnv(c);
    if (env.MEDIA_BUCKET) {
      await env.MEDIA_BUCKET.put(receiptKey, bytes, { httpMetadata: { contentType: detectedMime } });
    } else {
      await repo.saveReceiptBytes(receiptKey, bytes, detectedMime);
    }

    const updated = await repo.attachReceipt(order.id, receiptKey, detectedMime, session.sub);
    // Tell owners/admins a receipt is waiting, with approve/reject buttons.
    const staff = await repo.listAdmins(parseAdminIds(env.TELEGRAM_ADMIN_IDS)).catch(() => []);
    for (const admin of staff.filter(({ role }) => role === 'owner' || role === 'admin')) {
      await repo.enqueueNotification({
        recipientTelegramId: admin.telegramId,
        eventType: 'receipt_submitted',
        messageText: formatAdminOrderMessage(updated, '🧾 Mijoz to‘lov chekini yubordi', await repo.getUser(updated.userId)),
        orderId: updated.id,
        nextAttemptAt: new Date().toISOString(),
      });
    }
    return c.json({ order: updated });
  });

  // Rule-based Catalog Assistant (zero paid API, zero hallucination)
  app.post('/api/assistant/search', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = assistantSearchSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ code: 'VALIDATION_ERROR', message: 'Invalid query', requestId: c.get('requestId') }, 422);
    }
    const { query, department, modelId, lang } = parsed.data;
    const norm = normalizeSearchText(query);

    // Extract budget if user wrote e.g. "500$" or "do 500" or "300 gacha"
    const budgetMatch = norm.match(/(\d{2,5})\s*(usd|\$|gacha|do|dollar)?/);
    const maxBudgetCents = budgetMatch ? Number(budgetMatch[1]) * 100 : undefined;

    // Remove stop words for keyword matching
    const stopWords = new Set(['gacha', 'do', 'arzon', 'eng', 'kerak', 'bormi', 'bor', 'narxi', 'usd', 'dollar', 'uchun']);
    const keywords = norm
      .split(' ')
      .filter((w) => w.length >= 2 && !stopWords.has(w) && !/^\d+$/.test(w));

    const all = await repo.listProducts(false);
    const depts = await repo.listDepartments();
    const deptBySlug = new Map(depts.map((d) => [d.slug, d.id]));

    const matches = all.filter((p) => {
      if (p.stockSummary <= 0) return false;
      if (department) {
        const deptId = deptBySlug.get(department) ?? department;
        if (p.departmentId !== deptId) return false;
      }
      if (maxBudgetCents !== undefined && p.priceFromMinor > maxBudgetCents) return false;
      if (keywords.length > 0) {
        const haystack = [p.title.uz, p.title.ru, p.series, ...p.searchTokens].join(' ');
        const anyMatch = keywords.some((kw) => normalizeSearchText(haystack).includes(kw));
        if (!anyMatch) return false;
      }
      return true;
    });

    matches.sort((a, b) => {
      if (modelId) {
        const ca = a.compatibilityMode === 'universal' || a.compatibleModelIds.includes(modelId) ? 0 : 1;
        const cb = b.compatibilityMode === 'universal' || b.compatibleModelIds.includes(modelId) ? 0 : 1;
        if (ca !== cb) return ca - cb;
      }
      return a.priceFromMinor - b.priceFromMinor;
    });

    const top = matches.slice(0, 5);
    const explanation =
      top.length > 0
        ? lang === 'ru'
          ? `Найдено ${matches.length} товаров в наличии${maxBudgetCents ? ` до $${maxBudgetCents / 100}` : ''}. Показаны лучшие совпадения:`
          : `Omborda ${matches.length} ta mos mahsulot topildi${maxBudgetCents ? ` ($${maxBudgetCents / 100} gacha)` : ''}. Eng moslari:`
        : lang === 'ru'
          ? 'По вашему запросу товаров в наличии не найдено.'
          : "So'rovingiz bo'yicha omborda mos mahsulot topilmadi.";

    return c.json({
      mode: 'rule_based',
      explanation,
      items: top,
    });
  });

  // ============================================================================
  // ADMIN ROUTES
  // ============================================================================
  app.get('/api/admin/dashboard', requireAdmin(['owner', 'admin', 'operator', 'readonly']), async (c) => {
    c.header('Cache-Control', 'no-store');
    const [orders, products, auditLogs, wishes] = await Promise.all([
      repo.listAllOrders(),
      repo.listProducts(true),
      repo.listAuditLogs(),
      repo.listCustomerWishes(),
    ]);

    const paidOrders = orders.filter((order) => order.paymentStatus === 'paid');
    const verifiedRevenueMinor = paidOrders.reduce((sum, order) => sum + order.totalMinor, 0);
    const pendingReviewCount = orders.filter((o) => o.fulfillmentStatus === 'receipt_submitted').length;
    const awaitingQuoteCount = orders.filter((o) => o.fulfillmentStatus === 'awaiting_quote').length;
    const lowStockProducts = products.filter((p) => p.stockSummary > 0 && p.stockSummary <= 2);

    return c.json({
      stats: {
        verifiedRevenueMinor,
        verifiedRevenueUzs: paidOrders.reduce((sum, order) => sum + order.totalUzs, 0),
        paidOrderCount: paidOrders.length,
        soldUnits: paidOrders.reduce((sum, order) => sum + order.items.reduce((count, item) => count + item.quantity, 0), 0),
        totalOrders: orders.length,
        pendingReviewCount,
        awaitingQuoteCount,
        lowStockCount: lowStockProducts.length,
      },
      orders: await Promise.all(orders.map(async (order) => {
        const buyer = await repo.getUser(order.userId);
        return { ...order, buyer: buyer ? { firstName: buyer.firstName, username: buyer.username } : undefined };
      })),
      products,
      auditLogs: auditLogs.slice(0, 30),
      wishes,
    });
  });

  app.get('/api/admin/orders/:id/passport', requireAdmin(['owner', 'admin']), async (c) => {
    c.header('Cache-Control', 'no-store');
    const id = c.req.param('id')!;
    const value = await repo.getEncryptedPassport(id);
    if (!value) return c.json({ message: 'Pasport ma’lumoti topilmadi.' }, 404);
    const env = getEnv(c);
    const secret = env.ORDER_PASSPORT_SECRET || env.SESSION_SECRET;
    if (!secret) return c.json({ message: 'Pasportni o‘qish sozlamalari to‘liq emas.' }, 503);
    return c.json({ passport: await decryptPassport(value, id, secret) });
  });

  app.get('/api/admin/team', requireAdmin(['owner', 'admin']), async (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json({ team: await repo.listAdmins(parseAdminIds(getEnv(c).TELEGRAM_ADMIN_IDS)) });
  });

  app.put('/api/admin/team/:id', requireAdmin(['owner', 'admin']), async (c) => {
    let id = decodeURIComponent(c.req.param('id')!).trim();
    if (/^@?[A-Za-z][A-Za-z0-9_]{3,31}$/.test(id)) {
      const user = await repo.findUserByUsername(id.replace(/^@/, ''));
      if (!user) {
        return c.json({ message: `${id.startsWith('@') ? id : '@' + id} hali botga /start yubormagan. Avval botni ochsin yoki Telegram ID kiriting.` }, 404);
      }
      id = user.telegramId;
    }
    if (!/^[1-9]\d{0,15}$/.test(id) || !Number.isSafeInteger(Number(id))) {
      return c.json({ message: 'Telegram ID yoki @username kiriting' }, 422);
    }
    const owners = parseAdminIds(getEnv(c).TELEGRAM_ADMIN_IDS);
    if (!owners.includes(id)) {
      await repo.setAdmin(id, 'admin');
      await repo.addAuditLog({
        actorId: c.get('session')!.sub, actorRole: 'admin', action: 'admin_added',
        targetType: 'user', targetId: id, summary: `Telegram ID ${id}`,
      });
    }
    return c.json({ team: await repo.listAdmins(owners) });
  });

  app.delete('/api/admin/team/:id', requireAdmin(['owner']), async (c) => {
    const id = c.req.param('id')!;
    const owners = parseAdminIds(getEnv(c).TELEGRAM_ADMIN_IDS);
    if (owners.includes(id)) return c.json({ message: 'Do‘kon egasini olib tashlab bo‘lmaydi' }, 409);
    await repo.setAdmin(id, null);
    await repo.addAuditLog({
      actorId: c.get('session')!.sub, actorRole: 'owner', action: 'admin_removed',
      targetType: 'user', targetId: id, summary: `Telegram ID ${id}`,
    });
    return c.json({ team: await repo.listAdmins(owners) });
  });

  app.post('/api/admin/product-images', requireAdmin(['owner', 'admin']), async (c) => {
    const maxBytes = 5 * 1024 * 1024;
    if (Number(c.req.header('Content-Length')) > maxBytes + 4096) return c.json({ message: 'Rasm hajmi 5 MB dan oshmasin' }, 413);
    const data = await readUpload(c, 'image');
    if (!data || !data.length || data.length > maxBytes) {
      return c.json({ message: '5 MB gacha JPG yoki PNG yuklang' }, 422);
    }
    const mime = detectReceiptSignature(data);
    if (mime !== 'image/jpeg' && mime !== 'image/png') return c.json({ message: 'JPG yoki PNG rasm yuklang' }, 422);
    const id = crypto.randomUUID();
    const key = `product-images/${id}`;
    const bucket = getEnv(c).MEDIA_BUCKET;
    if (bucket) {
      await bucket.put(key, data, { httpMetadata: { contentType: mime } });
    } else {
      await repo.saveReceiptBytes(key, data, mime);
    }
    return c.json({ url: new URL(`/api/product-images/${id}`, getEnv(c).WEBAPP_URL || c.req.url).href }, 201);
  });

  app.get('/api/product-images/:id', async (c) => {
    const id = c.req.param('id')!;
    if (!/^[a-f0-9-]{36}$/.test(id)) return c.notFound();
    const key = `product-images/${id}`;
    const object = await getEnv(c).MEDIA_BUCKET?.get(key);
    if (object) {
      return new Response(object.body, {
        headers: {
          'Content-Type': object.httpMetadata?.contentType ?? 'application/octet-stream',
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      });
    }
    const file = await repo.getReceiptBytes(key);
    if (!file) return c.notFound();
    return new Response(file.data as BodyInit, {
      headers: { 'Content-Type': file.mime, 'Cache-Control': 'public, max-age=31536000, immutable' },
    });
  });

  app.post('/api/admin/products', requireAdmin(['owner', 'admin']), async (c) => {
    const session = c.get('session')!;
    const body = await c.req.json().catch(() => null);
    const parsed = adminProductUpsertSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid product', requestId: c.get('requestId') }, 422);
    }
    const d = parsed.data;
    const now = new Date().toISOString();
    const productId = d.id || `prod-${Date.now()}`;
    const inputVariants = d.variants ?? (d.variant ? [d.variant] : []);

    const previous = d.id ? await repo.getProductById(d.id) : null;
    if (d.id && !previous) return c.json({ message: 'Mahsulot topilmadi.' }, 404);
    const invalidImage = d.gallery.some((image) => {
      if (previous?.gallery.includes(image)) return false;
      const url = URL.canParse(image) ? new URL(image) : null;
      return !url || !['https:', 'http:'].includes(url.protocol);
    });
    if (invalidImage) return c.json({ message: 'Rasm uchun HTTPS yoki HTTP havolasini kiriting.' }, 422);

    const stamp = Date.now();
    const variants: ProductVariant[] = inputVariants.map((v, index) => {
      const previousVariant = v.id ? previous?.variants.find((item) => item.id === v.id) : undefined;
      return {
        id: previousVariant?.id ?? `var-${stamp}-${index}`,
        productId,
        sku: v.sku,
        label: { uz: v.labelUz, ru: v.labelRu },
        colorName: v.colorNameUz ? { uz: v.colorNameUz, ru: v.colorNameRu || v.colorNameUz } : undefined,
        colorHex: v.colorHex ?? previousVariant?.colorHex,
        memoryGb: v.memoryGb,
        size: v.size || undefined,
        media: previousVariant?.media ?? [],
        priceMinor: v.priceMinor,
        oldPriceMinor: v.oldPriceMinor,
        currency: 'USD',
        onHand: v.onHand,
        reserved: previousVariant?.reserved ?? 0,
        soldCount: previousVariant?.soldCount ?? 0,
        enabled: true,
      };
    });
    // Variants no longer listed by the admin are disabled (kept for order history).
    const removedIds = new Set(d.removedVariantIds);
    if (d.variants && previous) {
      for (const item of previous.variants) if (!variants.some((v) => v.id === item.id)) removedIds.add(item.id);
    }
    const removed = (previous?.variants ?? []).filter((item) => removedIds.has(item.id) && !variants.some((v) => v.id === item.id));
    if (variants.some((v) => v.onHand < v.reserved) || removed.some((v) => v.reserved > 0)) {
      return c.json({ message: 'Ombor soni band qilingan zaxiradan kam bo‘lishi mumkin emas.' }, 409);
    }

    const product: Product = {
      id: productId,
      market: d.market ?? previous?.market ?? 'local',
      sku: d.sku,
      slug: d.sku.toLowerCase(),
      itemNumber: d.itemNumber,
      title: { uz: d.titleUz, ru: d.titleRu },
      description: { uz: d.descriptionUz, ru: d.descriptionRu },
      brandId: d.brandId,
      departmentId: d.departmentId,
      categoryId: d.categoryId,
      series: d.series,
      condition: d.condition,
      isNewArrival: d.isNewArrival,
      tags: previous?.tags ?? [],
      warrantyText: previous?.warrantyText,
      searchTokens: buildSearchTokens([d.titleUz, d.titleRu, d.sku, d.itemNumber, d.series,
        ...variants.flatMap((v) => [v.label.uz, v.label.ru, v.size ?? ''])]),
      specs: d.specs,
      gallery: d.gallery,
      compatibilityMode: d.compatibilityMode,
      compatibleModelIds: d.compatibleModelIds,
      featured: d.featured,
      featuredRank: d.featuredRank,
      published: d.published,
      archived: false,
      priceFromMinor: Math.min(...variants.map((v) => v.priceMinor)),
      oldPriceFromMinor: variants.find((v) => v.oldPriceMinor)?.oldPriceMinor,
      stockSummary: variants.reduce((sum, v) => sum + Math.max(0, v.onHand - v.reserved), 0),
      soldCountSummary: previous?.soldCountSummary ?? 0,
      createdAt: previous?.createdAt ?? now,
      updatedAt: now,
    };

    let saved: Awaited<ReturnType<typeof repo.upsertProduct>> | null = null;
    try {
      for (const item of removed) saved = await repo.upsertProduct(product, { ...item, enabled: false });
      for (const variant of variants) saved = await repo.upsertProduct(product, variant);
    } catch (error) {
      if (error instanceof Error && error.message === 'VARIANT_INVENTORY_CONFLICT') {
        return c.json({ message: 'Ombor soni band qilingan zaxiradan kam bo‘lishi mumkin emas.' }, 409);
      }
      throw error;
    }
    if (!saved) return c.json({ message: 'Mahsulotni saqlab bo‘lmadi.' }, 500);
    await repo.addAuditLog({
      actorId: session.sub,
      actorRole: 'admin',
      action: 'product_upsert',
      targetType: 'product',
      targetId: saved.id,
      summary: `Upserted ${saved.sku} (${saved.title.uz}) · ${variants.length} variant`,
    });
    return c.json({ item: saved }, 201);
  });

  app.delete('/api/admin/products/:id', requireAdmin(['owner', 'admin']), async (c) => {
    const session = c.get('session')!;
    const ok = await repo.deleteProductSoft(c.req.param('id')!, session.sub);
    if (!ok) return c.json({ code: 'NOT_FOUND', message: 'Product not found', requestId: c.get('requestId') }, 404);
    return c.json({ ok: true });
  });

  app.post('/api/admin/orders/:id/action', requireAdmin(['owner', 'admin', 'operator']), async (c) => {
    const session = c.get('session')!;
    const env = getEnv(c);
    const role = (await repo.getAdminRole(session.sub, parseAdminIds(env.TELEGRAM_ADMIN_IDS))) || 'operator';
    const body = await c.req.json().catch(() => null);
    const parsed = adminOrderActionSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ code: 'VALIDATION_ERROR', message: 'Invalid action', requestId: c.get('requestId') }, 422);
    }
    try {
      const order = await repo.applyAdminOrderAction({
        orderId: c.req.param('id')!,
        actorId: session.sub,
        actorRole: role,
        ...parsed.data,
      });
      await repo.enqueueNotification({
        recipientTelegramId: order.userId,
        eventType: `order_${order.fulfillmentStatus}`,
        messageText: `Buyurtma #${order.publicOrderCode}: ${STATUS_LABELS[order.fulfillmentStatus] ?? order.fulfillmentStatus}`,
        orderId: order.id,
        nextAttemptAt: new Date().toISOString(),
      });
      return c.json({ order });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ACTION_FAILED';
      return c.json({ code: msg, message: msg, requestId: c.get('requestId') }, 409);
    }
  });

  app.get('/api/admin/orders/:id/receipt', requireAdmin(['owner', 'admin', 'operator']), async (c) => {
    c.header('Cache-Control', 'no-store');
    const order = await repo.getOrderById(c.req.param('id')!);
    if (!order || !order.receiptKey) {
      return c.json({ code: 'NOT_FOUND', message: 'Receipt not found', requestId: c.get('requestId') }, 404);
    }
    const env = getEnv(c);
    if (env.MEDIA_BUCKET) {
      const obj = await env.MEDIA_BUCKET.get(order.receiptKey);
      if (!obj) return c.json({ code: 'NOT_FOUND', message: 'Receipt object missing', requestId: c.get('requestId') }, 404);
      return new Response(obj.body, {
        headers: {
          'Content-Type': order.receiptMime || 'application/octet-stream',
          'Cache-Control': 'no-store',
        },
      });
    }
    const bytes = await repo.getReceiptBytes(order.receiptKey);
    if (!bytes) return c.json({ code: 'NOT_FOUND', message: 'Receipt bytes missing', requestId: c.get('requestId') }, 404);
    return new Response(bytes.data as unknown as BodyInit, {
      headers: {
        'Content-Type': bytes.mime,
        'Cache-Control': 'no-store',
      },
    });
  });

  // Channels users must join before the app opens
  const listChannels = async () => (await repo.getPublicSettings()).requiredChannels ?? [];

  app.get('/api/admin/channels', requireAdmin(['owner', 'admin']), async (c) => {
    c.header('Cache-Control', 'no-store');
    const query = options.botQuery ?? tokenBotQuery(getEnv(c));
    const channels = await listChannels();
    const me = channels.length ? await query?.('getMe', {}) : undefined;
    const botId = (me?.result as { id?: number } | undefined)?.id;
    return c.json({ channels: await Promise.all(channels.map(async (channel) => {
      const reply = botId ? await query?.('getChatMember', { chat_id: channel.id, user_id: botId }) : undefined;
      return { ...channel, botIsAdmin: (reply?.result as { status?: string } | undefined)?.status === 'administrator' };
    })) });
  });

  app.post('/api/admin/channels', requireAdmin(['owner', 'admin']), async (c) => {
    const body = (await c.req.json().catch(() => null)) as { channel?: unknown } | null;
    const ref = typeof body?.channel === 'string' ? parseChannelRef(body.channel) : null;
    if (!ref) return c.json({ message: '@kanal, t.me/kanal yoki -100… ID kiriting.' }, 422);
    const query = options.botQuery ?? tokenBotQuery(getEnv(c));
    if (!query) return c.json({ message: 'Bot tokeni sozlanmagan.' }, 503);

    const chatReply = await query('getChat', { chat_id: ref });
    const chat = chatReply.result as { id?: number; type?: string; title?: string; username?: string; invite_link?: string } | undefined;
    if (!chatReply.ok || !chat?.id || !['channel', 'supergroup'].includes(chat.type ?? '')) {
      return c.json({ message: 'Kanal topilmadi. Nomini tekshiring va botni kanalga admin qiling.' }, 422);
    }
    const id = String(chat.id);
    const me = (await query('getMe', {})).result as { id?: number } | undefined;
    const member = (await query('getChatMember', { chat_id: id, user_id: me?.id })).result as { status?: string } | undefined;
    if (member?.status !== 'administrator') {
      return c.json({ message: 'Avval botni shu kanalga admin qiling, keyin qayta qo‘shing.' }, 422);
    }
    let url = chat.username ? `https://t.me/${chat.username}` : chat.invite_link;
    if (!url) {
      const link = await query('createChatInviteLink', { chat_id: id });
      url = (link.result as { invite_link?: string } | undefined)?.invite_link;
    }
    if (!url) return c.json({ message: 'Yopiq kanal uchun botga “taklif havolasi” huquqini bering.' }, 422);

    const existing = (await listChannels()).filter((channel) => channel.id !== id);
    if (existing.length >= 10) return c.json({ message: 'Ko‘pi bilan 10 ta kanal qo‘shish mumkin.' }, 422);
    const channels = [...existing, { id, title: chat.title || url, url }];
    await repo.updatePublicSettings({ requiredChannels: channels }, c.get('session')!.sub);
    return c.json({ channels }, 201);
  });

  app.delete('/api/admin/channels/:id', requireAdmin(['owner', 'admin']), async (c) => {
    const id = c.req.param('id')!;
    const channels = (await listChannels()).filter((channel) => channel.id !== id);
    await repo.updatePublicSettings({ requiredChannels: channels }, c.get('session')!.sub);
    return c.json({ channels });
  });

  // Cards buyers transfer money to
  const saveCards = async (actorId: string, cards: PaymentMethodCard[], summary: string) => {
    await repo.updatePublicSettings({ paymentCards: cards, paymentCardsEnabled: cards.some((card) => card.enabled) }, actorId);
    await repo.addAuditLog({ actorId, actorRole: 'admin', action: 'payment_cards', targetType: 'settings', targetId: 'cards', summary });
  };
  const listCards = async () => (await repo.getPublicSettings()).paymentCards.filter((card) => card.holderName !== 'DEMO MERCHANT');

  app.post('/api/admin/cards', requireAdmin(['owner', 'admin']), async (c) => {
    const parsed = adminCardsSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ message: '16 xonali karta raqami va karta egasini kiriting.' }, 422);
    const added = parsed.data.cards.map((card): PaymentMethodCard => ({
      id: `card-${crypto.randomUUID()}`,
      provider: card.provider,
      network: card.network,
      currencyLabel: "so'm",
      cardNumberMaskedOrConfigured: card.number,
      holderName: card.holderName,
      enabled: true,
    }));
    // Adding a number again replaces the old entry.
    const byNumber = new Map([...await listCards(), ...added].map((card) => [card.cardNumberMaskedOrConfigured.replace(/\s/g, ''), card]));
    if (byNumber.size > 10) return c.json({ message: 'Ko‘pi bilan 10 ta karta qo‘shish mumkin.' }, 422);
    const cards = [...byNumber.values()];
    await saveCards(c.get('session')!.sub, cards, `Karta qo‘shildi: ${added.map((card) => `•••• ${card.cardNumberMaskedOrConfigured.slice(-4)}`).join(', ')}`);
    return c.json({ cards }, 201);
  });

  app.delete('/api/admin/cards/:id', requireAdmin(['owner', 'admin']), async (c) => {
    const before = await listCards();
    const target = before.find((card) => card.id === c.req.param('id'));
    if (!target) return c.json({ message: 'Karta topilmadi.' }, 404);
    const cards = before.filter((card) => card !== target);
    await saveCards(c.get('session')!.sub, cards, `Karta o‘chirildi: •••• ${target.cardNumberMaskedOrConfigured.slice(-4)}`);
    return c.json({ cards });
  });

  app.patch('/api/admin/settings', requireAdmin(['owner']), async (c) => {
    const session = c.get('session')!;
    const body = await c.req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return c.json({ code: 'VALIDATION_ERROR', message: 'Invalid settings patch', requestId: c.get('requestId') }, 422);
    }
    const updated = await repo.updatePublicSettings(body, session.sub);
    return c.json({ settings: updated });
  });

  app.get('/api/admin/export/orders.csv', requireAdmin(['owner', 'admin']), async (c) => {
    const orders = await repo.listAllOrders();
    const header = ['OrderCode', 'UserId', 'Recipient', 'Phone', 'Delivery', 'PaymentStatus', 'FulfillmentStatus', 'TotalUSD', 'TotalUZS', 'CreatedAt'];
    const rows = orders.map((o) =>
      [
        o.publicOrderCode,
        o.userId,
        o.recipientName,
        o.phone,
        o.deliveryType,
        o.paymentStatus,
        o.fulfillmentStatus,
        (o.totalMinor / 100).toFixed(2),
        o.totalUzs,
        o.createdAt,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    const csv = [header.join(','), ...rows].join('\n');
    return new Response(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="orders-export.csv"',
        'Cache-Control': 'no-store',
      },
    });
  });

  /** An admin pressed a button under an order message in Telegram. */
  async function handleOrderButton(
    env: WorkerEnv,
    query: { id: string; data?: string; from: { id: number; first_name?: string; last_name?: string; username?: string }; message?: { message_id: number; chat: { id: number }; photo?: unknown; document?: unknown } },
    requestUrl: string,
  ) {
    const botApi = options.botApi ?? tokenBotApi(env);
    const answer = (text: string, alert = false) =>
      botApi?.('answerCallbackQuery', { callback_query_id: query.id, text: text.slice(0, 190), show_alert: alert }).catch(() => false);
    const parsed = parseCallbackData(query.data);
    if (!parsed) return answer('Noma’lum tugma');

    const actorId = String(query.from.id);
    await ensureUser(env, {
      telegramId: actorId,
      firstName: query.from.first_name || 'Telegram',
      lastName: query.from.last_name,
      username: query.from.username,
    }).catch(() => null);
    const role = await repo.getAdminRole(actorId, parseAdminIds(env.TELEGRAM_ADMIN_IDS));
    if (role !== 'owner' && role !== 'admin' && role !== 'operator') {
      return answer('Bu amal faqat adminlar uchun', true);
    }

    let order;
    let footer: string;
    try {
      order = await repo.applyAdminOrderAction({ orderId: parsed.orderId, actorId, actorRole: role, action: parsed.action });
      const who = query.from.username ? `@${query.from.username}` : query.from.first_name || actorId;
      footer = `✔️ ${ACTION_DONE_TEXT[parsed.action]} — ${who}`;
      await repo.enqueueNotification({
        recipientTelegramId: order.userId,
        eventType: `order_${order.fulfillmentStatus}`,
        messageText: `Buyurtma #${order.publicOrderCode}: ${ACTION_DONE_TEXT[parsed.action]}`,
        orderId: order.id,
        nextAttemptAt: new Date().toISOString(),
      });
      await answer(ACTION_DONE_TEXT[parsed.action]);
    } catch (err) {
      const code = err instanceof Error ? err.message : 'ACTION_FAILED';
      await answer(ACTION_ERROR_TEXT[code] ?? code, true);
      order = await repo.getOrderById(parsed.orderId);
      if (!order) return;
      footer = 'ℹ️ Holat yangilandi';
    }

    // Refresh the message so its text and buttons show the order's new state.
    if (query.message && botApi) {
      const base = env.WEBAPP_URL || new URL(requestUrl).origin;
      const adminUrl = /^https:\/\//i.test(base) ? new URL('/admin', base).href : undefined;
      const buyer = await repo.getUser(order.userId);
      const hasFile = Boolean(query.message.photo || query.message.document);
      await botApi(hasFile ? 'editMessageCaption' : 'editMessageText', {
        chat_id: query.message.chat.id,
        message_id: query.message.message_id,
        ...(hasFile ? { caption: captionFor(order, footer, buyer) } : { text: formatAdminOrderMessage(order, footer, buyer) }),
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: adminOrderKeyboard(order, adminUrl) },
      }).catch(() => false);
    }
  }

  // ============================================================================
  // TELEGRAM BOT WEBHOOK
  // ============================================================================
  app.post('/api/telegram/webhook', async (c) => {
    const env = getEnv(c);
    const secretHeader = c.req.header('X-Telegram-Bot-Api-Secret-Token');
    if (env.TELEGRAM_WEBHOOK_SECRET && secretHeader !== env.TELEGRAM_WEBHOOK_SECRET) {
      return c.json({ code: 'FORBIDDEN', message: 'Invalid webhook secret' }, 403);
    }

    const update = (await c.req.json().catch(() => null)) as {
      update_id?: number;
      callback_query?: {
        id: string;
        data?: string;
        from: { id: number; first_name?: string; last_name?: string; username?: string };
        message?: { message_id: number; chat: { id: number }; photo?: unknown; document?: unknown };
      };
      message?: {
        chat?: { id: number };
        from?: { id: number; first_name?: string; last_name?: string; username?: string; language_code?: string; is_bot?: boolean };
        text?: string;
        contact?: { phone_number: string; user_id?: number };
      };
    } | null;

    if (!update || typeof update.update_id !== 'number') {
      return c.json({ ok: true });
    }

    const isNew = await repo.markWebhookUpdateProcessed(update.update_id);
    if (!isNew) {
      return c.json({ ok: true, deduplicated: true });
    }

    if (update.callback_query) {
      await handleOrderButton(env, update.callback_query, c.req.url);
      return c.json({ ok: true });
    }

    const msg = update.message;
    if (!msg?.chat?.id || (!msg.text && !msg.contact)) {
      return c.json({ ok: true });
    }

    const chatId = msg.chat.id;
    const privateChat = msg.from?.id === chatId;
    // Remember who talked to the bot so owners can grant admin rights by @username.
    if (privateChat && msg.from && !msg.from.is_bot) {
      await ensureUser(env, {
        telegramId: String(msg.from.id),
        firstName: msg.from.first_name || 'Telegram',
        lastName: msg.from.last_name,
        username: msg.from.username,
      }).catch(() => null);
    }
    if (msg.contact) {
      if (!privateChat || !msg.from) return c.json({ ok: true });
      const ru = msg.from.language_code === 'ru';
      // Only the sender's own number counts, not a forwarded contact card.
      const phone = msg.contact.user_id === msg.from.id ? normalizePhone(msg.contact.phone_number) : null;
      if (phone) await repo.updateUser(String(msg.from.id), { phone });
      const api = options.botApi ?? tokenBotApi(env);
      const base = env.WEBAPP_URL || new URL(c.req.url).origin;
      await api?.('sendMessage', phone
        ? { chat_id: chatId, text: ru ? '✅ Номер принят.' : '✅ Raqamingiz qabul qilindi.', reply_markup: { remove_keyboard: true } }
        : { chat_id: chatId, text: ru ? 'Отправьте свой номер кнопкой ниже.' : 'Pastdagi tugma orqali o‘zingizning raqamingizni yuboring.', reply_markup: contactKeyboard(ru) });
      if (phone && base.startsWith('https://')) {
        await api?.('sendMessage', {
          chat_id: chatId,
          text: ru ? 'Магазин открыт для вас:' : 'Do‘kon siz uchun ochiq:',
          reply_markup: { inline_keyboard: [[{ text: ru ? '🛍 Открыть магазин' : "🛍 Do'konni ochish", web_app: { url: base } }]] },
        });
      }
      return c.json({ ok: true });
    }
    const text = (msg.text ?? '').trim();
    const [command, argument] = text.split(/\s+/);
    const action = command?.split('@')[0];
    const isRu = msg.from?.language_code === 'ru';
    const settings = await loadSettings(env);
    const webAppBase = env.WEBAPP_URL || new URL(c.req.url).origin;

    let replyText = '';
    let webAppUrl = webAppBase;

    if (action === '/start') {
      const arg = argument;
      if (arg && /^[a-zA-Z0-9_-]{3,40}$/.test(arg)) {
        webAppUrl = `${webAppBase}/product/${encodeURIComponent(arg)}`;
      }
      replyText = isRu
        ? `Добро пожаловать в ${settings.storeName}! Нажмите кнопку ниже, чтобы открыть магазин.`
        : `${settings.storeName} do'koniga xush kelibsiz! Do'konni ochish uchun quyidagi tugmani bosing.`;
    } else if (action === '/shop') {
      webAppUrl = `${webAppBase}/catalog`;
      replyText = isRu ? 'Открыть каталог магазина:' : "Do'kon katalogini ochish:";
    } else if (action === '/global') {
      webAppUrl = new URL('/global', webAppBase).href;
      replyText = isRu ? 'Открыть товары из-за рубежа:' : 'Xorijiy tovarlarni ochish:';
    } else if (action === '/admin' && privateChat && await repo.getAdminRole(String(chatId), parseAdminIds(env.TELEGRAM_ADMIN_IDS))) {
      webAppUrl = new URL('/admin', webAppBase).href;
      replyText = isRu ? 'Открыть панель администратора:' : 'Admin panelini ochish:';
    } else if (action === '/orders') {
      webAppUrl = `${webAppBase}/profile`;
      replyText = isRu ? 'Ваши заказы доступны в профиле:' : 'Buyurtmalaringizni profilda ko‘rishingiz mumkin:';
    } else if (action === '/id') {
      replyText = isRu
        ? `Ваш Telegram ID: ${msg.from?.id ?? chatId}`
        : `Sizning Telegram ID’ingiz: ${msg.from?.id ?? chatId}`;
    } else if (action === '/help') {
      replyText = isRu
        ? `Поддержка: ${settings.contactPhone}\nTelegram: ${settings.telegramContactUrl}`
        : `Yordam xizmati: ${settings.contactPhone}\nTelegram: ${settings.telegramContactUrl}`;
    } else {
      webAppUrl = webAppBase;
      replyText = isRu
        ? `Я помогу открыть каталог ${settings.storeName}. Используйте /shop, /orders или /help.`
        : `${settings.storeName} katalogini ochishga yordam beraman. /shop, /orders yoki /help buyrug‘idan foydalaning.`;
    }

    const botApi = options.botApi ?? tokenBotApi(env);
    if (botApi && privateChat && action === '/start' && !(await repo.getUser(String(chatId)))?.phone) {
      const sent = await botApi('sendMessage', {
        chat_id: chatId,
        text: isRu
          ? `Добро пожаловать в ${settings.storeName}! Чтобы открыть магазин, отправьте свой номер телефона кнопкой ниже.`
          : `${settings.storeName} do'koniga xush kelibsiz! Do'konni ochish uchun pastdagi tugma orqali telefon raqamingizni yuboring.`,
        reply_markup: contactKeyboard(isRu),
      }).catch(() => false);
      return sent ? c.json({ ok: true }) : c.json({ ok: false }, 502);
    }
    if (botApi) {
      const canOpenWebApp = /^https:\/\//i.test(webAppUrl);
      const messagePayload: {
        chat_id: number;
        text: string;
        reply_markup?: { inline_keyboard: Array<Array<Record<string, unknown>>> };
      } = {
        chat_id: chatId,
        text: canOpenWebApp ? replyText : `${replyText}\n\nLocal brauzer: ${webAppBase}`,
      };
      if (canOpenWebApp && action !== '/help' && action !== '/id') {
        messagePayload.reply_markup = {
          inline_keyboard: [[{
            text: isRu ? '🛍 Открыть магазин' : "🛍 Do'konni ochish",
            ...(privateChat ? { web_app: { url: webAppUrl } } : { url: webAppUrl }),
          }]],
        };
      }
      const sent = await botApi('sendMessage', messagePayload).catch(() => false);
      // A malformed Mini App URL must never prevent the bot from replying.
      if (!sent && messagePayload.reply_markup) {
        const fallback = await botApi('sendMessage', { chat_id: chatId, text: replyText }).catch(() => false);
        if (!fallback) return c.json({ ok: false }, 502);
      } else if (!sent) {
        return c.json({ ok: false }, 502);
      }
    }

    return c.json({ ok: true });
  });

  return app;
}

const contactKeyboard = (ru: boolean) => ({
  keyboard: [[{ text: ru ? '📱 Отправить номер' : '📱 Telefon raqamni yuborish', request_contact: true }]],
  resize_keyboard: true,
  one_time_keyboard: true,
});

/** Order text short enough for a photo caption (1024 characters). */
function captionFor(order: Order, footer: string | undefined, buyer: Awaited<ReturnType<StoreRepository['getUser']>>) {
  for (const items of [10, 4, 1, 0]) {
    const text = formatAdminOrderMessage(order, footer, buyer, items);
    if (text.replace(/<[^>]+>/g, '').length <= 1024) return text;
  }
  return `#${order.publicOrderCode}`;
}

async function loadReceipt(repo: StoreRepository, env: WorkerEnv, order: Order): Promise<Blob | null> {
  if (!order.receiptKey) return null;
  const type = order.receiptMime ?? 'image/jpeg';
  if (env.MEDIA_BUCKET) {
    const object = await env.MEDIA_BUCKET.get(order.receiptKey);
    return object ? new Blob([await object.arrayBuffer()], { type }) : null;
  }
  const stored = await repo.getReceiptBytes(order.receiptKey);
  return stored ? new Blob([stored.data as unknown as BlobPart], { type }) : null;
}

let webhookChecked = false;
/**
 * Order buttons only work if the webhook receives callback_query updates. Older setups
 * registered it for 'message' only, so add callback_query once per isolate if missing.
 */
async function ensureWebhookAcceptsButtons(env: WorkerEnv) {
  const token = env.TELEGRAM_BOT_TOKEN;
  if (webhookChecked || !token || token.includes('REPLACE_WITH')) return;
  webhookChecked = true;
  const api = `https://api.telegram.org/bot${token}`;
  const info = await fetch(`${api}/getWebhookInfo`, { signal: AbortSignal.timeout(5000) })
    .then((r) => r.json() as Promise<{ ok?: boolean; result?: { url?: string; allowed_updates?: string[] } }>)
    .catch(() => null);
  const url = info?.result?.url;
  const allowed = info?.result?.allowed_updates ?? [];
  // A webhook on another host belongs to another deployment; leave it alone.
  if (url && env.WEBAPP_URL && new URL(url).host !== new URL(env.WEBAPP_URL).host) return;
  // No webhook at all: register this deployment. Never take over a webhook set elsewhere.
  const target = url || (env.WEBAPP_URL?.startsWith('https://') ? new URL('/api/telegram/webhook', env.WEBAPP_URL).href : '');
  if (!info?.ok || !target || (url && (allowed.length === 0 || allowed.includes('callback_query')))) return;
  await fetch(`${api}/setWebhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(5000),
    body: JSON.stringify({
      url: target,
      allowed_updates: [...new Set([...allowed, 'message', 'callback_query'])],
      ...(env.TELEGRAM_WEBHOOK_SECRET ? { secret_token: env.TELEGRAM_WEBHOOK_SECRET } : {}),
    }),
  }).catch(() => null);
}

export async function runScheduledTasks(repo: StoreRepository, env: WorkerEnv, botApiOverride?: BotApiCaller): Promise<{ released: number; sent: number }> {
  const botApi = botApiOverride ?? tokenBotApi(env);
  if (!botApiOverride) await ensureWebhookAcceptsButtons(env).catch(() => { webhookChecked = false; });
  const released = await repo.releaseExpiredReservations();
  const pending = (await repo.listPendingNotifications()).slice(0, 20);
  const adminIds = parseAdminIds(env.TELEGRAM_ADMIN_IDS);
  let sent = 0;

  // Limit parallel Telegram calls to stay within Workers' connection limit.
  for (let offset = 0; offset < pending.length; offset += 5) {
    const results = await Promise.all(pending.slice(offset, offset + 5).map(async (item) => {
      if (item.eventType === 'new_order' || item.eventType === 'receipt_submitted') {
        const role = await repo.getAdminRole(item.recipientTelegramId, adminIds);
        if (role !== 'owner' && role !== 'admin') return { item, ok: true, delivered: false };
      }
      if (!botApi) {
        return { item, ok: false, delivered: false };
      }
      const adminUrl = env.WEBAPP_URL?.startsWith('https://') ? new URL('/admin', env.WEBAPP_URL).href : undefined;
      let text = item.messageText;
      let keyboard: Array<Array<Record<string, unknown>>> | undefined;
      let photo: Blob | null = null;
      let caption = '';
      const isAdminAlert = item.eventType === 'new_order' || item.eventType === 'receipt_submitted';
      if (item.orderId && !isAdminAlert) {
        // A buyer's status update: link straight to the order.
        if (env.WEBAPP_URL?.startsWith('https://')) {
          keyboard = [[{ text: '📦 Buyurtmani ochish', web_app: { url: new URL(`/orders/${item.orderId}`, env.WEBAPP_URL).href } }]];
        }
      } else if (item.orderId) {
        // Build from the order's current state, so buttons never offer a stale action.
        const order = await repo.getOrderById(item.orderId);
        if (order) {
          const footer = item.eventType === 'receipt_submitted' ? '🧾 Mijoz to‘lov chekini yubordi' : undefined;
          const buyer = await repo.getUser(order.userId);
          text = formatAdminOrderMessage(order, footer, buyer);
          if (item.eventType === 'receipt_submitted') {
            photo = await loadReceipt(repo, env, order).catch(() => null);
            caption = captionFor(order, footer, buyer);
          }
          keyboard = adminOrderKeyboard(order, adminUrl);
        }
      } else if (item.eventType === 'new_order' && adminUrl) {
        keyboard = [[{ text: 'Buyurtmalarni ochish', web_app: { url: adminUrl } }]];
      }
      const extra = {
        ...(isAdminAlert && item.orderId ? { parse_mode: 'HTML' } : {}),
        ...(keyboard?.length ? { reply_markup: { inline_keyboard: keyboard } } : {}),
      };
      if (photo) {
        // The receipt itself, with the order and its buttons underneath.
        const base = { chat_id: item.recipientTelegramId, caption, ...extra };
        const isImage = photo.type.startsWith('image/');
        const delivered = (isImage && await botApi('sendPhoto', { ...base, photo }).catch(() => false))
          || await botApi('sendDocument', { ...base, document: photo }).catch(() => false);
        if (delivered) return { item, ok: true, delivered: true };
      }
      const ok = await botApi('sendMessage', {
        chat_id: item.recipientTelegramId,
        text,
        ...extra,
      }).catch(() => false);
      return { item, ok, delivered: ok };
    }));
    for (const { item, ok, delivered } of results) {
      await repo.markNotificationResult(item.id, ok);
      if (delivered) sent += 1;
    }
  }
  return { released, sent };
}
