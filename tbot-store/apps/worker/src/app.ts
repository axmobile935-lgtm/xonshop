import { Hono } from 'hono';
import type { Context, Next } from 'hono';
import { cors } from 'hono/cors';
import {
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
  type AdminRole,
  type Order,
  type OrderLineSnapshot,
  type Product,
  type ProductVariant,
} from '@tbot/shared';
import {
  mintSessionToken,
  verifySessionToken,
  verifyTelegramInitData,
  type SessionPayload,
} from './auth/telegram.js';
import type { StoreRepository } from './db/types.js';

export interface WorkerEnv {
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  TELEGRAM_ADMIN_IDS?: string;
  TELEGRAM_BOT_USERNAME?: string;
  WEBAPP_URL?: string;
  SESSION_SECRET?: string;
  DEV_MOCK_AUTH?: string;
  ALLOWED_ORIGIN?: string;
  STORE_NAME?: string;
  STORE_ACCENT?: string;
  STORE_ACCENT_BRIGHT?: string;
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

type AppContext = Context<{ Bindings: WorkerEnv; Variables: Variables }>;
type AppNext = Next;

export function createApp(repo: StoreRepository, getEnv: (c?: unknown) => WorkerEnv) {
  const app = new Hono<{ Bindings: WorkerEnv; Variables: Variables }>();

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
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      session = await verifySessionToken(token, secret);
    }
    c.set('session', session);
    await next();
  });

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
    const settings = await repo.getPublicSettings();
    const env = getEnv(c);
    if (env.STORE_NAME) settings.storeName = env.STORE_NAME;
    if (env.STORE_ACCENT) settings.accentColor = env.STORE_ACCENT;
    if (env.STORE_ACCENT_BRIGHT) settings.accentBright = env.STORE_ACCENT_BRIGHT;
    if (env.TELEGRAM_BOT_USERNAME) settings.botUsername = env.TELEGRAM_BOT_USERNAME;
    return c.json(settings);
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
      if (sort === 'newest') {
        const cmp = b.createdAt.localeCompare(a.createdAt);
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

  app.get('/api/products/:id', async (c) => {
    const product = await repo.getProductById(c.req.param('id'));
    if (!product || !product.published) {
      return c.json({ code: 'NOT_FOUND', message: 'Product not found', requestId: c.get('requestId') }, 404);
    }
    return c.json({ item: product });
  });

  // Telegram Auth
  app.post('/api/auth/telegram', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = telegramAuthSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ code: 'VALIDATION_ERROR', message: 'Invalid initData payload', requestId: c.get('requestId') }, 422);
    }
    const env = getEnv(c);
    try {
      const verified = await verifyTelegramInitData(parsed.data.initData, env.TELEGRAM_BOT_TOKEN || '');
      const user = await repo.getOrCreateUser({
        ...verified,
        bootstrapAdminIds: parseAdminIds(env.TELEGRAM_ADMIN_IDS),
      });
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
    const user = await repo.getOrCreateUser({
      telegramId: parsed.data.telegramId,
      firstName: parsed.data.firstName,
      username: parsed.data.username,
      bootstrapAdminIds: parseAdminIds(env.TELEGRAM_ADMIN_IDS),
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
      const result = await repo.createOrderAtomic({ order, clearCart: data.clearCart });
      if (!result.deduplicated) {
        const env = getEnv(c);
        const staff = await repo.listAdmins(parseAdminIds(env.TELEGRAM_ADMIN_IDS));
        const products = order.items.map((item) => `${item.quantity} × ${item.title.uz}`).join(', ').slice(0, 300);
        const total = new Intl.NumberFormat('uz-UZ').format(order.totalUzs);
        const summary = [
          `🛍 Yangi buyurtma · ${order.publicOrderCode}`,
          products,
          `${total} so‘m${order.deliveryFeePending ? ' + yetkazish' : ''}`,
          `Mijoz: ${order.recipientName}`,
        ].join('\n');
        for (const admin of staff.filter(({ role }) => role === 'owner' || role === 'admin')) {
          await repo.enqueueNotification({
            recipientTelegramId: admin.telegramId,
            eventType: 'new_order',
            messageText: summary,
            nextAttemptAt: now.toISOString(),
          });
        }
      }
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

    const formData = await c.req.formData().catch(() => null);
    const file = formData?.get('receipt');
    if (!file || !(file instanceof File)) {
      return c.json({ code: 'VALIDATION_ERROR', message: 'Receipt file is required', requestId: c.get('requestId') }, 422);
    }
    if (file.size === 0 || file.size > MAX_RECEIPT_BYTES) {
      return c.json({ code: 'FILE_TOO_LARGE', message: 'Receipt must be between 1B and 5MB', requestId: c.get('requestId') }, 422);
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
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
      orders,
      products,
      auditLogs: auditLogs.slice(0, 30),
      wishes,
    });
  });

  app.get('/api/admin/team', requireAdmin(['owner', 'admin']), async (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json({ team: await repo.listAdmins(parseAdminIds(getEnv(c).TELEGRAM_ADMIN_IDS)) });
  });

  app.put('/api/admin/team/:id', requireAdmin(['owner', 'admin']), async (c) => {
    const id = c.req.param('id')!;
    if (!/^[1-9]\d{0,15}$/.test(id) || !Number.isSafeInteger(Number(id))) {
      return c.json({ message: 'Telegram ID raqam bo‘lishi kerak' }, 422);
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
    const form = await c.req.formData().catch(() => null);
    const file = form?.get('image');
    if (!(file instanceof File) || !file.size || file.size > maxBytes) {
      return c.json({ message: '5 MB gacha JPG yoki PNG yuklang' }, 422);
    }
    const data = new Uint8Array(await file.arrayBuffer());
    const mime = detectReceiptSignature(data);
    if (mime !== 'image/jpeg' && mime !== 'image/png') return c.json({ message: 'JPG yoki PNG rasm yuklang' }, 422);
    const id = crypto.randomUUID();
    await repo.saveReceiptBytes(`product-images/${id}`, data, mime);
    return c.json({ url: new URL(`/api/product-images/${id}`, c.req.url).href }, 201);
  });

  app.get('/api/product-images/:id', async (c) => {
    const id = c.req.param('id')!;
    if (!/^[a-f0-9-]{36}$/.test(id)) return c.notFound();
    const file = await repo.getReceiptBytes(`product-images/${id}`);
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
    const variantId = d.variant.id || `var-${Date.now()}`;

    const product: Product = {
      id: productId,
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
      tags: [],
      searchTokens: buildSearchTokens([d.titleUz, d.titleRu, d.sku, d.itemNumber, d.series]),
      specs: d.specs,
      gallery: d.gallery,
      compatibilityMode: d.compatibilityMode,
      compatibleModelIds: d.compatibleModelIds,
      featured: d.featured,
      featuredRank: d.featuredRank,
      published: d.published,
      archived: false,
      priceFromMinor: d.variant.priceMinor,
      oldPriceFromMinor: d.variant.oldPriceMinor,
      stockSummary: d.variant.onHand,
      soldCountSummary: 0,
      createdAt: now,
      updatedAt: now,
    };

    const variant: ProductVariant = {
      id: variantId,
      productId,
      sku: d.variant.sku,
      label: { uz: d.variant.labelUz, ru: d.variant.labelRu },
      colorName: d.variant.colorNameUz ? { uz: d.variant.colorNameUz, ru: d.variant.colorNameRu || d.variant.colorNameUz } : undefined,
      memoryGb: d.variant.memoryGb,
      size: d.variant.size,
      media: [],
      priceMinor: d.variant.priceMinor,
      oldPriceMinor: d.variant.oldPriceMinor,
      currency: 'USD',
      onHand: d.variant.onHand,
      reserved: 0,
      soldCount: 0,
      enabled: true,
    };

    const saved = await repo.upsertProduct(product, variant);
    await repo.addAuditLog({
      actorId: session.sub,
      actorRole: 'admin',
      action: 'product_upsert',
      targetType: 'product',
      targetId: saved.id,
      summary: `Upserted ${saved.sku} (${saved.title.uz})`,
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
        messageText: `Buyurtma ${order.publicOrderCode} holati yangilandi: ${order.fulfillmentStatus}`,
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
      message?: {
        chat?: { id: number };
        from?: { id: number; first_name?: string; language_code?: string };
        text?: string;
      };
    } | null;

    if (!update || typeof update.update_id !== 'number') {
      return c.json({ ok: true });
    }

    const isNew = await repo.markWebhookUpdateProcessed(update.update_id);
    if (!isNew) {
      return c.json({ ok: true, deduplicated: true });
    }

    const msg = update.message;
    if (!msg?.chat?.id || !msg.text) {
      return c.json({ ok: true });
    }

    const chatId = msg.chat.id;
    const privateChat = msg.from?.id === chatId;
    const text = msg.text.trim();
    const [command, argument] = text.split(/\s+/);
    const action = command?.split('@')[0];
    const isRu = msg.from?.language_code === 'ru';
    const settings = await repo.getPublicSettings();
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

    if (env.TELEGRAM_BOT_TOKEN && !env.TELEGRAM_BOT_TOKEN.includes('REPLACE_WITH')) {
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
      const sendResult = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(messagePayload),
      }).catch(() => null);
      // A malformed Mini App URL must never prevent the bot from replying.
      if (sendResult && !sendResult.ok && messagePayload.reply_markup) {
        const fallback = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: chatId, text: replyText }),
        }).catch(() => null);
        if (!fallback?.ok) return c.json({ ok: false }, 502);
      } else if (!sendResult?.ok) {
        return c.json({ ok: false }, 502);
      }
    }

    return c.json({ ok: true });
  });

  return app;
}

export async function runScheduledTasks(repo: StoreRepository, env: WorkerEnv): Promise<{ released: number; sent: number }> {
  const released = await repo.releaseExpiredReservations();
  const pending = (await repo.listPendingNotifications()).slice(0, 20);
  const adminIds = parseAdminIds(env.TELEGRAM_ADMIN_IDS);
  let sent = 0;

  // Limit parallel Telegram calls to stay within Workers' connection limit.
  for (let offset = 0; offset < pending.length; offset += 5) {
    const results = await Promise.all(pending.slice(offset, offset + 5).map(async (item) => {
      if (item.eventType === 'new_order') {
        const role = await repo.getAdminRole(item.recipientTelegramId, adminIds);
        if (role !== 'owner' && role !== 'admin') return { item, ok: true, delivered: false };
      }
      if (!env.TELEGRAM_BOT_TOKEN || env.TELEGRAM_BOT_TOKEN.includes('REPLACE_WITH')) {
        return { item, ok: true, delivered: false };
      }
      const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(5000),
        body: JSON.stringify({ chat_id: item.recipientTelegramId, text: item.messageText }),
      }).catch(() => null);
      const ok = Boolean(response?.ok);
      return { item, ok, delivered: ok };
    }));
    for (const { item, ok, delivered } of results) {
      await repo.markNotificationResult(item.id, ok);
      if (delivered) sent += 1;
    }
  }
  return { released, sent };
}
