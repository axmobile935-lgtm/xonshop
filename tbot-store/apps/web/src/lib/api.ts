import type {
  AccessStatus,
  RequiredChannel,
  AddressItem,
  AdminRole,
  Brand,
  CartItem,
  Category,
  Department,
  Order,
  OrderEvent,
  PaymentMethodCard,
  PhoneModel,
  ProductWithVariants,
  PublicStoreSettings,
  UserProfile,
  WishItem,
} from '@tbot/shared';

let inMemoryToken: string | null = null;
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export function setSessionToken(token: string | null) {
  inMemoryToken = token;
}

export function getSessionToken(): string | null {
  return inMemoryToken;
}

// --- Telegram Serverless transport -------------------------------------------
// On *.tgcloud.ai the backend runs as the `api` endpoint, reached through
// Telegram.WebApp.Serverless.call (which also proves who the user is).

type ServerlessResult = { status: number; contentType: string; headers: Record<string, string>; body?: string; bodyBase64?: string };
type ServerlessCall = (name: string, input: object, cb: (err: { message?: string; type?: string } | null, result?: ServerlessResult) => void) => void;

function serverlessCall(): ServerlessCall | null {
  const tg = (window as unknown as { Telegram?: { WebApp?: { Serverless?: { call?: ServerlessCall } } } }).Telegram?.WebApp;
  return tg?.Serverless?.call?.bind(tg.Serverless) ?? null;
}

export function isServerlessHost() {
  return typeof window !== 'undefined' && window.location.hostname.endsWith('.tgcloud.ai') && Boolean(serverlessCall());
}

function bytesToBase64(bytes: Uint8Array) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function serverlessResponse(path: string, init: RequestInit, headers: Headers): Promise<Response> {
  const call = serverlessCall();
  if (!call) throw new Error('Telegram Serverless is unavailable');
  const input: Record<string, unknown> = { method: init.method ?? 'GET', path };
  const outHeaders: Record<string, string> = {};
  headers.forEach((value, key) => { if (key !== 'authorization') outHeaders[key] = value; });
  const body = init.body;
  if (body instanceof FormData) {
    // Uploads travel as raw bytes; the backend accepts a binary body as the file.
    const file = [...body.values()].find((value): value is File => value instanceof File);
    if (file) {
      input.bodyBase64 = bytesToBase64(new Uint8Array(await file.arrayBuffer()));
      outHeaders['content-type'] = file.type || 'application/octet-stream';
    }
  } else if (typeof body === 'string') {
    input.body = body;
  } else if (body instanceof Blob) {
    input.bodyBase64 = bytesToBase64(new Uint8Array(await body.arrayBuffer()));
  }
  input.headers = outHeaders;
  const result = await new Promise<ServerlessResult>((resolve, reject) => {
    call('api', input, (err, value) => (err || !value ? reject(new Error(err?.message || 'Server error')) : resolve(value)));
  });
  const payload = result.bodyBase64 !== undefined
    ? Uint8Array.from(atob(result.bodyBase64), (c) => c.charCodeAt(0))
    : result.body ?? '';
  return new Response(payload, { status: result.status, headers: { 'content-type': result.contentType, ...result.headers } });
}

/** Product images uploaded on Serverless are fetched through the `api` endpoint. */
const imageCache = new Map<string, Promise<string>>();
export function resolveStoredImage(src: string): Promise<string> | null {
  const match = /^https:\/\/store\.internal(\/api\/product-images\/[a-f0-9-]{36})$/.exec(src);
  if (!match || !isServerlessHost()) return null;
  let pending = imageCache.get(src);
  if (!pending) {
    pending = apiResponse(match[1]!).then(async (res) => URL.createObjectURL(await res.blob()));
    pending.catch(() => imageCache.delete(src));
    imageCache.set(src, pending);
  }
  return pending;
}

async function apiResponse(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = isServerlessHost()
    ? await serverlessResponse(path, init, headers)
    : await fetch(`${API_BASE_URL}${path}`, { ...init, headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: `HTTP ${res.status}` }));
    throw new Error(err.message || `HTTP ${res.status}`);
  }
  return res;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  return (await apiResponse(path, init)).json() as Promise<T>;
}

export type NewCard = { number: string; network: PaymentMethodCard['network']; holderName: string; provider: string };
export type AdminMember = { telegramId: string; role: AdminRole; name?: string; username?: string };

export const api = {
  getPublicSettings: () => apiFetch<PublicStoreSettings>('/api/settings/public'),
  getCategories: () => apiFetch<{ departments: Department[]; categories: Category[] }>('/api/categories'),
  getGlobalBrands: () => apiFetch<{ items: Array<Brand & { modelCount: number }> }>('/api/global/brands'),
  getBrands: () => apiFetch<{ items: Brand[] }>('/api/brands'),
  getModels: () => apiFetch<{ items: PhoneModel[] }>('/api/models'),
  getCatalog: (params: Record<string, string | number | boolean | undefined>) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '' && v !== false) sp.set(k, String(v));
    }
    return apiFetch<{ items: ProductWithVariants[]; total: number }>(`/api/catalog?${sp.toString()}`);
  },
  getProduct: (id: string) => apiFetch<{ item: ProductWithVariants }>(`/api/products/${encodeURIComponent(id)}`),

  authTelegram: (initData: string) =>
    apiFetch<{ token: string; user: UserProfile }>('/api/auth/telegram', {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
  authDevMock: (telegramId: string, firstName: string, username?: string) =>
    apiFetch<{ token: string; user: UserProfile }>('/api/auth/dev-mock', {
      method: 'POST',
      body: JSON.stringify({ telegramId, firstName, username }),
    }),

  getMe: () =>
    apiFetch<{
      user: UserProfile;
      cart: CartItem[];
      favorites: string[];
      wishes: WishItem[];
      addresses: AddressItem[];
      contest: { entered: boolean; entriesCount: number };
    }>('/api/me'),
  getAccess: () => apiFetch<AccessStatus>('/api/me/access'),
  sharePhone: (contact: string) =>
    apiFetch<{ ok: boolean }>('/api/me/phone', { method: 'POST', body: JSON.stringify({ contact }) }),
  updateMe: (patch: Partial<UserProfile>) =>
    apiFetch<{ user: UserProfile }>('/api/me', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  setCartItem: (productId: string, variantId: string, quantity: number) =>
    apiFetch<{ cart: CartItem[]; capped: boolean }>('/api/me/cart', {
      method: 'PUT',
      body: JSON.stringify({ productId, variantId, quantity }),
    }),
  clearCart: () => apiFetch<{ cart: CartItem[] }>('/api/me/cart', { method: 'DELETE' }),
  toggleFavorite: (productId: string) =>
    apiFetch<{ favorites: string[] }>(`/api/me/favorites/${encodeURIComponent(productId)}`, { method: 'POST' }),
  addWish: (modelName: string, variantNote?: string) =>
    apiFetch<{ wishes: WishItem[] }>('/api/me/wishes', {
      method: 'POST',
      body: JSON.stringify({ modelName, variantNote }),
    }),
  upsertAddress: (addr: Omit<AddressItem, 'id'> & { id?: string }) =>
    apiFetch<{ addresses: AddressItem[] }>('/api/me/addresses', {
      method: 'POST',
      body: JSON.stringify(addr),
    }),
  deleteAddress: (id: string) =>
    apiFetch<{ addresses: AddressItem[] }>(`/api/me/addresses/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  enterContest: () => apiFetch<{ entered: boolean; entriesCount: number }>('/api/me/contest', { method: 'POST' }),

  getCheckoutQuote: (items: Array<{ productId: string; variantId: string; quantity: number }>, deliveryType: string) =>
    apiFetch<{
      subtotalMinor: number;
      deliveryFeeMinor: number;
      deliveryFeePending: boolean;
      totalMinor: number;
      exchangeRateUzs: number;
      totalUzs: number;
    }>('/api/checkout/quote', {
      method: 'POST',
      body: JSON.stringify({ items, deliveryType }),
    }),

  createOrder: (payload: Record<string, unknown>) =>
    apiFetch<{ order: Order; deduplicated: boolean }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listOrders: () => apiFetch<{ items: Order[] }>('/api/orders'),
  getOrder: (id: string) => apiFetch<{ order: Order; events: OrderEvent[] }>(`/api/orders/${encodeURIComponent(id)}`),
  cancelOrder: (id: string) => apiFetch<{ order: Order }>(`/api/orders/${encodeURIComponent(id)}/cancel`, { method: 'POST' }),
  uploadReceipt: (orderId: string, file: File) => {
    const fd = new FormData();
    fd.append('receipt', file);
    return apiFetch<{ order: Order }>(`/api/orders/${encodeURIComponent(orderId)}/receipt`, {
      method: 'POST',
      body: fd,
    });
  },

  assistantSearch: (payload: { query: string; department?: string; modelId?: string; lang: 'uz' | 'ru' }) =>
    apiFetch<{ mode: string; explanation: string; items: ProductWithVariants[] }>('/api/assistant/search', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Admin
  adminAddCards: (cards: NewCard[]) =>
    apiFetch<{ cards: PaymentMethodCard[] }>('/api/admin/cards', { method: 'POST', body: JSON.stringify({ cards }) }),
  adminRemoveCard: (id: string) =>
    apiFetch<{ cards: PaymentMethodCard[] }>(`/api/admin/cards/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminChannels: () => apiFetch<{ channels: Array<RequiredChannel & { botIsAdmin: boolean }> }>('/api/admin/channels'),
  adminAddChannel: (channel: string) =>
    apiFetch<{ channels: RequiredChannel[] }>('/api/admin/channels', { method: 'POST', body: JSON.stringify({ channel }) }),
  adminRemoveChannel: (id: string) =>
    apiFetch<{ channels: RequiredChannel[] }>(`/api/admin/channels/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminTeam: () => apiFetch<{ team: AdminMember[] }>('/api/admin/team'),
  adminSetMember: (id: string, add: boolean) =>
    apiFetch<{ team: AdminMember[] }>(`/api/admin/team/${encodeURIComponent(id)}`, { method: add ? 'PUT' : 'DELETE' }),
  adminUploadProductImage: (file: File) => {
    const body = new FormData();
    body.set('image', file);
    return apiFetch<{ url: string }>('/api/admin/product-images', { method: 'POST', body });
  },
  adminExportOrders: async () => (await apiResponse('/api/admin/export/orders.csv')).blob(),
  adminPassport: (id: string) => apiFetch<{ passport: string }>(`/api/admin/orders/${encodeURIComponent(id)}/passport`),
  adminReceipt: async (id: string) =>
    (await apiResponse(`/api/admin/orders/${encodeURIComponent(id)}/receipt`)).blob(),
  adminDashboard: () =>
    apiFetch<{
      stats: {
        verifiedRevenueMinor: number;
        verifiedRevenueUzs: number;
        totalOrders: number;
        paidOrderCount: number;
        soldUnits: number;
        pendingReviewCount: number;
        awaitingQuoteCount: number;
        lowStockCount: number;
      };
      orders: Array<Order & { buyer?: { firstName: string; username?: string } }>;
      wishes: Array<WishItem & { telegramId: string; name?: string; username?: string }>;
      products: ProductWithVariants[];
      auditLogs: Array<{ id: string; actorId: string; action: string; summary: string; createdAt: string }>;
    }>('/api/admin/dashboard'),
  adminUpsertProduct: (payload: Record<string, unknown>) =>
    apiFetch<{ item: ProductWithVariants }>('/api/admin/products', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminDeleteProduct: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/admin/products/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminOrderAction: (orderId: string, payload: Record<string, unknown>) =>
    apiFetch<{ order: Order }>(`/api/admin/orders/${encodeURIComponent(orderId)}/action`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminUpdateSettings: (patch: Partial<PublicStoreSettings>) =>
    apiFetch<{ settings: PublicStoreSettings }>('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
};
