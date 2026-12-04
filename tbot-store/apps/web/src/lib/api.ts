import type {
  AddressItem,
  AdminRole,
  Brand,
  CartItem,
  Category,
  Department,
  Order,
  OrderEvent,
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

async function apiResponse(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(`${API_BASE_URL}${path}`, { ...init, headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: `HTTP ${res.status}` }));
    throw new Error(err.message || `HTTP ${res.status}`);
  }
  return res;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  return (await apiResponse(path, init)).json() as Promise<T>;
}

export type AdminMember = { telegramId: string; role: AdminRole; name?: string };

export const api = {
  getPublicSettings: () => apiFetch<PublicStoreSettings>('/api/settings/public'),
  getCategories: () => apiFetch<{ departments: Department[]; categories: Category[] }>('/api/categories'),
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
  adminTeam: () => apiFetch<{ team: AdminMember[] }>('/api/admin/team'),
  adminSetMember: (id: string, add: boolean) =>
    apiFetch<{ team: AdminMember[] }>(`/api/admin/team/${encodeURIComponent(id)}`, { method: add ? 'PUT' : 'DELETE' }),
  adminUploadProductImage: (file: File) => {
    const body = new FormData();
    body.set('image', file);
    return apiFetch<{ url: string }>('/api/admin/product-images', { method: 'POST', body });
  },
  adminExportOrders: async () => (await apiResponse('/api/admin/export/orders.csv')).blob(),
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
      orders: Order[];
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
