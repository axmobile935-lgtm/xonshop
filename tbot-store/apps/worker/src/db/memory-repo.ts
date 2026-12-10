import type {
  AddressItem,
  AdminRole,
  AuditLog,
  Brand,
  CartItem,
  Category,
  ContestEntry,
  Department,
  InventoryMovement,
  Order,
  OrderEvent,
  PhoneModel,
  Product,
  ProductVariant,
  ProductWithVariants,
  PublicStoreSettings,
  UserProfile,
  WishItem,
} from '@tbot/shared';
import {
  DEFAULT_PUBLIC_SETTINGS,
  DEMO_PHONE,
  GLOBAL_BRANDS,
  GLOBAL_DEMO_CATALOG,
  SEED_BRANDS,
  SEED_CATALOG,
  SEED_CATEGORIES,
  SEED_DEPARTMENTS,
  SEED_MODELS,
} from './seed-data.js';
import type { NotificationOutboxItem, StoreRepository } from './types.js';

export class MemoryStoreRepository implements StoreRepository {
  protected departments: Department[] = structuredClone(SEED_DEPARTMENTS);
  protected categories: Category[] = structuredClone(SEED_CATEGORIES);
  protected brands: Brand[] = structuredClone(SEED_BRANDS);
  protected models: PhoneModel[] = structuredClone(SEED_MODELS);
  protected products = new Map<string, Product>();
  protected variants = new Map<string, ProductVariant>();
  protected settings: PublicStoreSettings = structuredClone(DEFAULT_PUBLIC_SETTINGS);

  protected users = new Map<string, UserProfile>();
  protected admins = new Map<string, AdminRole>();
  protected carts = new Map<string, CartItem[]>();
  protected favorites = new Map<string, Set<string>>();
  protected wishes = new Map<string, WishItem[]>();
  protected addresses = new Map<string, AddressItem[]>();

  protected orders = new Map<string, Order>();
  protected orderIdempotency = new Map<string, string>(); // key -> orderId
  protected orderPassports = new Map<string, string>();
  protected orderEvents = new Map<string, OrderEvent[]>();
  protected receipts = new Map<string, { data: Uint8Array; mime: string }>();

  protected inventoryMovements: InventoryMovement[] = [];
  protected auditLogs: AuditLog[] = [];
  protected processedUpdates = new Set<number>();
  protected outbox: NotificationOutboxItem[] = [];
  protected contestEntries = new Map<string, ContestEntry>();

  constructor(seedDemo = true, seedGlobalDemo = false) {
    if (seedDemo) {
      const catalog = seedGlobalDemo ? [...SEED_CATALOG, ...GLOBAL_DEMO_CATALOG] : SEED_CATALOG;
      for (const entry of catalog) {
        this.products.set(entry.product.id, structuredClone(entry.product));
        for (const v of entry.variants) {
          this.variants.set(v.id, structuredClone(v));
        }
      }
    }
  }

  /** Demo goods shown until the store has its own (admins can edit or hide them). */
  protected ensureSamples(): void {
    const missing = this.products.has(DEMO_PHONE.product.id) ? [] : [DEMO_PHONE];
    const hasGlobal = [...this.products.values()].some((product) => product.market === 'global');
    for (const { product, variants } of hasGlobal ? missing : [...missing, ...GLOBAL_DEMO_CATALOG]) {
      this.products.set(product.id, structuredClone(product));
      for (const variant of variants) this.variants.set(variant.id, structuredClone(variant));
    }
  }

  protected exportSnapshot(): Record<string, unknown> {
    return {
      departments: structuredClone(this.departments),
      categories: structuredClone(this.categories),
      brands: structuredClone(this.brands),
      models: structuredClone(this.models),
      products: structuredClone(Array.from(this.products.entries())),
      variants: structuredClone(Array.from(this.variants.entries())),
      settings: structuredClone(this.settings),
      users: structuredClone(Array.from(this.users.entries())),
      admins: structuredClone(Array.from(this.admins.entries())),
      carts: structuredClone(Array.from(this.carts.entries())),
      favorites: structuredClone(Array.from(this.favorites.entries()).map(([id, values]) => [id, Array.from(values)])),
      wishes: structuredClone(Array.from(this.wishes.entries())),
      addresses: structuredClone(Array.from(this.addresses.entries())),
      orders: structuredClone(Array.from(this.orders.entries())),
      orderIdempotency: structuredClone(Array.from(this.orderIdempotency.entries())),
      orderPassports: Array.from(this.orderPassports.entries()),
      orderEvents: structuredClone(Array.from(this.orderEvents.entries())),
      inventoryMovements: structuredClone(this.inventoryMovements),
      auditLogs: structuredClone(this.auditLogs),
      processedUpdates: Array.from(this.processedUpdates),
      outbox: structuredClone(this.outbox),
      contestEntries: structuredClone(Array.from(this.contestEntries.entries())),
    };
  }

  protected importSnapshot(raw: unknown): void {
    if (!raw || typeof raw !== 'object') return;
    const s = raw as Record<string, unknown>;
    const array = (key: string) => Array.isArray(s[key]) ? s[key] : [];
    if (array('departments').length) this.departments = structuredClone(array('departments') as Department[]);
    if (array('categories').length) this.categories = structuredClone(array('categories') as Category[]);
    if (array('brands').length) {
      const saved = array('brands') as Brand[];
      this.brands = structuredClone([...saved, ...GLOBAL_BRANDS.filter((brand) => !saved.some(({ id }) => id === brand.id))]);
    }
    if (array('models').length) this.models = structuredClone(array('models') as PhoneModel[]);
    if (s.settings && typeof s.settings === 'object') this.settings = structuredClone(s.settings as PublicStoreSettings);
    this.products = new Map(structuredClone(array('products')) as Array<[string, Product]>);
    this.variants = new Map(structuredClone(array('variants')) as Array<[string, ProductVariant]>);
    this.users = new Map(structuredClone(array('users')) as Array<[string, UserProfile]>);
    this.admins = new Map(structuredClone(array('admins')) as Array<[string, AdminRole]>);
    this.carts = new Map(structuredClone(array('carts')) as Array<[string, CartItem[]]>);
    this.favorites = new Map(array('favorites').map((entry) => [entry[0], new Set(entry[1] as string[])] as [string, Set<string>]));
    this.wishes = new Map(structuredClone(array('wishes')) as Array<[string, WishItem[]]>);
    this.addresses = new Map(structuredClone(array('addresses')) as Array<[string, AddressItem[]]>);
    this.orders = new Map(structuredClone(array('orders')) as Array<[string, Order]>);
    this.orderIdempotency = new Map(structuredClone(array('orderIdempotency')) as Array<[string, string]>);
    this.orderPassports = new Map(array('orderPassports') as Array<[string, string]>);
    this.orderEvents = new Map(structuredClone(array('orderEvents')) as Array<[string, OrderEvent[]]>);
    this.inventoryMovements = structuredClone(array('inventoryMovements') as InventoryMovement[]);
    this.auditLogs = structuredClone(array('auditLogs') as AuditLog[]);
    this.processedUpdates = new Set(array('processedUpdates') as number[]);
    this.outbox = structuredClone(array('outbox') as NotificationOutboxItem[]);
    this.contestEntries = new Map(structuredClone(array('contestEntries')) as Array<[string, ContestEntry]>);
  }

  private recomputeProductSummary(productId: string) {
    const prod = this.products.get(productId);
    if (!prod) return;
    const vars = Array.from(this.variants.values()).filter((v) => v.productId === productId && v.enabled);
    let minPrice = Infinity;
    let totalAvail = 0;
    let totalSold = 0;
    for (const v of vars) {
      const avail = Math.max(0, v.onHand - v.reserved);
      totalAvail += avail;
      totalSold += v.soldCount;
      if (v.priceMinor < minPrice) minPrice = v.priceMinor;
    }
    prod.stockSummary = totalAvail;
    prod.soldCountSummary = totalSold;
    if (Number.isFinite(minPrice)) prod.priceFromMinor = minPrice;
    prod.updatedAt = new Date().toISOString();
  }

  async listDepartments(): Promise<Department[]> {
    return [...this.departments].sort((a, b) => a.order - b.order);
  }

  async listCategories(): Promise<Category[]> {
    return [...this.categories].sort((a, b) => a.sortOrder - b.sortOrder);
  }

  async listBrands(): Promise<Brand[]> {
    return [...this.brands].sort((a, b) => a.order - b.order);
  }

  async listModels(): Promise<PhoneModel[]> {
    return [...this.models].sort((a, b) => a.popularRank - b.popularRank);
  }

  async listProducts(includeUnpublished = false): Promise<ProductWithVariants[]> {
    const result: ProductWithVariants[] = [];
    for (const p of this.products.values()) {
      if (p.archived) continue;
      if (!includeUnpublished && !p.published) continue;
      const vars = Array.from(this.variants.values()).filter((v) => v.productId === p.id && v.enabled);
      result.push({ ...structuredClone(p), variants: structuredClone(vars) });
    }
    return result;
  }

  async getProductById(id: string): Promise<ProductWithVariants | null> {
    const p = this.products.get(id);
    if (!p || p.archived) return null;
    const vars = Array.from(this.variants.values()).filter((v) => v.productId === p.id && v.enabled);
    return { ...structuredClone(p), variants: structuredClone(vars) };
  }

  async upsertProduct(product: Product, variant: ProductVariant): Promise<ProductWithVariants> {
    const existing = this.variants.get(variant.id);
    if (existing && (existing.productId !== product.id || variant.onHand < existing.reserved)) {
      throw new Error('VARIANT_INVENTORY_CONFLICT');
    }
    this.products.set(product.id, structuredClone(product));
    this.variants.set(variant.id, structuredClone({
      ...variant, reserved: existing?.reserved ?? 0, soldCount: existing?.soldCount ?? 0,
    }));
    this.recomputeProductSummary(product.id);
    const updated = await this.getProductById(product.id);
    if (!updated) throw new Error('PRODUCT_SAVE_FAILED');
    return updated;
  }

  async deleteProductSoft(productId: string, actorId: string): Promise<boolean> {
    const p = this.products.get(productId);
    if (!p) return false;
    p.archived = true;
    p.published = false;
    p.updatedAt = new Date().toISOString();
    await this.addAuditLog({
      actorId,
      actorRole: 'admin',
      action: 'product_soft_delete',
      targetType: 'product',
      targetId: productId,
      summary: `Archived product ${p.sku}`,
    });
    return true;
  }

  async getPublicSettings(): Promise<PublicStoreSettings> {
    return structuredClone(this.settings);
  }

  async updatePublicSettings(patch: Partial<PublicStoreSettings>, actorId: string): Promise<PublicStoreSettings> {
    this.settings = { ...this.settings, ...structuredClone(patch) };
    await this.addAuditLog({
      actorId,
      actorRole: 'owner',
      action: 'settings_update',
      targetType: 'settings',
      targetId: 'public',
      summary: `Updated store settings keys: ${Object.keys(patch).join(', ')}`,
    });
    return this.getPublicSettings();
  }

  async getOrCreateUser(input: {
    telegramId: string;
    firstName: string;
    lastName?: string;
    username?: string;
    photoUrl?: string;
    bootstrapAdminIds: string[];
  }): Promise<UserProfile> {
    const existing = this.users.get(input.telegramId);
    const role = await this.getAdminRole(input.telegramId, input.bootstrapAdminIds);
    const now = new Date().toISOString();
    if (existing) {
      existing.firstName = input.firstName;
      existing.lastName = input.lastName;
      existing.username = input.username;
      existing.photoUrl = input.photoUrl ?? existing.photoUrl;
      existing.role = role ?? undefined;
      existing.updatedAt = now;
      return structuredClone(existing);
    }
    const created: UserProfile = {
      telegramId: input.telegramId,
      firstName: input.firstName,
      lastName: input.lastName,
      username: input.username,
      photoUrl: input.photoUrl,
      language: 'uz',
      theme: 'light',
      guideVersion: 0,
      consentNotifications: true,
      role: role ?? undefined,
      createdAt: now,
      updatedAt: now,
    };
    this.users.set(input.telegramId, created);
    return structuredClone(created);
  }

  async getUser(telegramId: string): Promise<UserProfile | null> {
    const u = this.users.get(telegramId);
    return u ? structuredClone(u) : null;
  }

  async updateUser(telegramId: string, patch: Partial<UserProfile>): Promise<UserProfile | null> {
    const u = this.users.get(telegramId);
    if (!u) return null;
    const safePatch = { ...patch };
    delete safePatch.role; // role cannot be self-updated
    Object.assign(u, safePatch, { updatedAt: new Date().toISOString() });
    return structuredClone(u);
  }

  async listAdmins(bootstrapAdminIds: string[]) {
    const roles = new Map(this.admins);
    for (const id of bootstrapAdminIds) roles.set(id, 'owner');
    return Array.from(roles, ([telegramId, role]) => ({
      telegramId, role, name: this.users.get(telegramId)?.firstName, username: this.users.get(telegramId)?.username,
    }));
  }

  async findUserByUsername(username: string): Promise<UserProfile | null> {
    const wanted = username.replace(/^@/, '').toLowerCase();
    for (const user of this.users.values()) {
      if (user.username?.toLowerCase() === wanted) return structuredClone(user);
    }
    return null;
  }

  async setAdmin(telegramId: string, role: 'admin' | null) {
    if (role) this.admins.set(telegramId, role);
    else this.admins.delete(telegramId);
    const user = this.users.get(telegramId);
    if (user) user.role = role ?? undefined;
  }

  async listCustomerWishes() {
    return Array.from(this.wishes, ([telegramId, wishes]) => {
      const user = this.users.get(telegramId);
      return wishes.map((wish) => ({
        ...wish, telegramId, name: user?.firstName, username: user?.username,
      }));
    }).flat().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 100);
  }

  async getAdminRole(telegramId: string, bootstrapAdminIds: string[]): Promise<AdminRole | null> {
    if (bootstrapAdminIds.includes(telegramId)) return 'owner';
    return this.admins.get(telegramId) ?? null;
  }

  async getCart(userId: string): Promise<CartItem[]> {
    return structuredClone(this.carts.get(userId) ?? []);
  }

  async setCartItem(userId: string, item: CartItem): Promise<CartItem[]> {
    const list = this.carts.get(userId) ?? [];
    const idx = list.findIndex((x) => x.variantId === item.variantId);
    if (item.quantity <= 0) {
      if (idx >= 0) list.splice(idx, 1);
    } else if (idx >= 0) {
      list[idx] = item;
    } else {
      list.push(item);
    }
    this.carts.set(userId, list);
    return structuredClone(list);
  }

  async clearCart(userId: string): Promise<void> {
    this.carts.set(userId, []);
  }

  async getFavorites(userId: string): Promise<string[]> {
    return Array.from(this.favorites.get(userId) ?? []);
  }

  async toggleFavorite(userId: string, productId: string): Promise<string[]> {
    const set = this.favorites.get(userId) ?? new Set<string>();
    if (set.has(productId)) set.delete(productId);
    else set.add(productId);
    this.favorites.set(userId, set);
    return Array.from(set);
  }

  async getWishes(userId: string): Promise<WishItem[]> {
    return structuredClone(this.wishes.get(userId) ?? []);
  }

  async addWish(userId: string, wish: WishItem): Promise<WishItem[]> {
    const list = this.wishes.get(userId) ?? [];
    list.unshift(wish);
    this.wishes.set(userId, list);
    return structuredClone(list);
  }

  async getAddresses(userId: string): Promise<AddressItem[]> {
    return structuredClone(this.addresses.get(userId) ?? []);
  }

  async upsertAddress(userId: string, address: AddressItem): Promise<AddressItem[]> {
    let list = this.addresses.get(userId) ?? [];
    if (address.isDefault) {
      list = list.map((a) => ({ ...a, isDefault: false }));
    }
    const idx = list.findIndex((a) => a.id === address.id);
    if (idx >= 0) list[idx] = address;
    else list.push(address);
    this.addresses.set(userId, list);
    return structuredClone(list);
  }

  async deleteAddress(userId: string, addressId: string): Promise<AddressItem[]> {
    const list = (this.addresses.get(userId) ?? []).filter((a) => a.id !== addressId);
    this.addresses.set(userId, list);
    return structuredClone(list);
  }

  async createOrderAtomic(input: {
    order: Order;
    clearCart: boolean;
    encryptedPassport?: string;
    notifications?: Array<Parameters<StoreRepository['enqueueNotification']>[0]>;
  }): Promise<{ order: Order; deduplicated: boolean }> {
    const { order, clearCart } = input;
    const idemKey = `${order.userId}:${order.idempotencyKey}`;
    const existingId = this.orderIdempotency.get(idemKey);
    if (existingId) {
      const existing = this.orders.get(existingId);
      if (existing) {
        return { order: structuredClone(existing), deduplicated: true };
      }
    }

    // Validate stock availability across all items before mutating anything
    for (const item of order.items) {
      const variant = this.variants.get(item.variantId);
      if (!variant || !variant.enabled) {
        throw new Error(`VARIANT_UNAVAILABLE:${item.variantId}`);
      }
      const available = variant.onHand - variant.reserved;
      if (available < item.quantity) {
        throw new Error(`INSUFFICIENT_STOCK:${item.variantId}:available=${available}`);
      }
    }

    // Reserve stock atomically
    for (const item of order.items) {
      const variant = this.variants.get(item.variantId)!;
      variant.reserved += item.quantity;
      this.recomputeProductSummary(item.productId);
      this.inventoryMovements.push({
        id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        variantId: item.variantId,
        productId: item.productId,
        orderId: order.id,
        deltaOnHand: 0,
        deltaReserved: item.quantity,
        reason: 'order_reserve',
        actorId: order.userId,
        createdAt: order.createdAt,
      });
    }

    this.orders.set(order.id, structuredClone(order));
    if (input.encryptedPassport) this.orderPassports.set(order.id, input.encryptedPassport);
    this.orderIdempotency.set(idemKey, order.id);
    this.orderEvents.set(order.id, [
      {
        id: `evt-${Date.now()}`,
        orderId: order.id,
        actorId: order.userId,
        actorRole: 'buyer',
        eventType: 'order_created',
        note: `Created order ${order.publicOrderCode}`,
        createdAt: order.createdAt,
      },
    ]);

    if (clearCart) {
      this.carts.set(order.userId, []);
    }

    for (const notification of input.notifications ?? []) this.addNotification(notification);

    return { order: structuredClone(order), deduplicated: false };
  }

  async getEncryptedPassport(orderId: string) {
    return this.orderPassports.get(orderId);
  }

  async getOrderById(orderId: string): Promise<Order | null> {
    const o = this.orders.get(orderId);
    return o ? structuredClone(o) : null;
  }

  async listOrdersByUser(userId: string): Promise<Order[]> {
    return Array.from(this.orders.values())
      .filter((o) => o.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((o) => structuredClone(o));
  }

  async listAllOrders(): Promise<Order[]> {
    return Array.from(this.orders.values())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((o) => structuredClone(o));
  }

  async listOrderEvents(orderId: string): Promise<OrderEvent[]> {
    return structuredClone(this.orderEvents.get(orderId) ?? []);
  }

  async attachReceipt(orderId: string, receiptKey: string, receiptMime: string, actorId: string): Promise<Order> {
    const o = this.orders.get(orderId);
    if (!o) throw new Error('ORDER_NOT_FOUND');
    if (o.fulfillmentStatus === 'cancelled' || o.fulfillmentStatus === 'expired') {
      throw new Error('ORDER_CLOSED');
    }
    o.receiptKey = receiptKey;
    o.receiptMime = receiptMime;
    o.paymentStatus = 'pending_review';
    o.fulfillmentStatus = 'receipt_submitted';
    o.reservationExpiresAt = undefined; // held during admin review
    o.version += 1;
    o.updatedAt = new Date().toISOString();

    const evts = this.orderEvents.get(orderId) ?? [];
    evts.push({
      id: `evt-${Date.now()}`,
      orderId,
      actorId,
      actorRole: 'buyer',
      eventType: 'receipt_submitted',
      createdAt: o.updatedAt,
    });
    this.orderEvents.set(orderId, evts);
    return structuredClone(o);
  }

  async cancelOrderByUser(orderId: string, userId: string): Promise<Order> {
    const o = this.orders.get(orderId);
    if (!o) throw new Error('ORDER_NOT_FOUND');
    if (o.userId !== userId) throw new Error('FORBIDDEN');
    if (!['awaiting_quote', 'awaiting_payment'].includes(o.fulfillmentStatus)) {
      throw new Error('CANNOT_CANCEL_IN_CURRENT_STATE');
    }
    this.releaseOrderStock(o, 'user_cancel', userId);
    o.fulfillmentStatus = 'cancelled';
    o.reservationStatus = 'released';
    o.version += 1;
    o.updatedAt = new Date().toISOString();
    return structuredClone(o);
  }

  private releaseOrderStock(order: Order, reason: string, actorId: string) {
    if (order.reservationStatus !== 'active') return;
    const now = new Date().toISOString();
    for (const item of order.items) {
      const v = this.variants.get(item.variantId);
      if (v) {
        v.reserved = Math.max(0, v.reserved - item.quantity);
        this.recomputeProductSummary(item.productId);
        this.inventoryMovements.push({
          id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          variantId: item.variantId,
          productId: item.productId,
          orderId: order.id,
          deltaOnHand: 0,
          deltaReserved: -item.quantity,
          reason,
          actorId,
          createdAt: now,
        });
      }
    }
    order.reservationStatus = 'released';
  }

  private finalizeOrderStock(order: Order, actorId: string) {
    if (order.reservationStatus === 'finalized') return;
    if (order.reservationStatus !== 'active') {
      throw new Error('RESERVATION_NOT_ACTIVE');
    }
    const now = new Date().toISOString();
    for (const item of order.items) {
      const v = this.variants.get(item.variantId);
      if (v) {
        v.reserved = Math.max(0, v.reserved - item.quantity);
        v.onHand = Math.max(0, v.onHand - item.quantity);
        v.soldCount += item.quantity;
        this.recomputeProductSummary(item.productId);
        this.inventoryMovements.push({
          id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          variantId: item.variantId,
          productId: item.productId,
          orderId: order.id,
          deltaOnHand: -item.quantity,
          deltaReserved: -item.quantity,
          reason: 'order_finalized',
          actorId,
          createdAt: now,
        });
      }
    }
    order.reservationStatus = 'finalized';
  }

  async applyAdminOrderAction(input: {
    orderId: string;
    actorId: string;
    actorRole: AdminRole;
    action: string;
    deliveryFeeMinor?: number;
    reason?: string;
    trackingCode?: string;
    adminNote?: string;
  }): Promise<Order> {
    const o = this.orders.get(input.orderId);
    if (!o) throw new Error('ORDER_NOT_FOUND');
    const now = new Date().toISOString();

    switch (input.action) {
      case 'set_quote': {
        if (o.fulfillmentStatus !== 'awaiting_quote') throw new Error('INVALID_STATE_TRANSITION');
        const fee = input.deliveryFeeMinor ?? 0;
        o.deliveryFeeMinor = fee;
        o.deliveryFeePending = false;
        o.totalMinor = o.subtotalMinor + fee;
        o.totalUzs = Math.round((o.totalMinor * o.exchangeRateUzs) / 100);
        o.fulfillmentStatus = o.paymentMethod === 'cash' ? 'confirmed' : 'awaiting_payment';
        break;
      }
      case 'approve_payment': {
        if (!['receipt_submitted', 'awaiting_payment'].includes(o.fulfillmentStatus)) {
          throw new Error('INVALID_STATE_TRANSITION');
        }
        this.finalizeOrderStock(o, input.actorId);
        o.paymentStatus = 'paid';
        o.fulfillmentStatus = 'confirmed';
        break;
      }
      case 'reject_payment': {
        if (o.fulfillmentStatus !== 'receipt_submitted') throw new Error('INVALID_STATE_TRANSITION');
        o.paymentStatus = 'rejected';
        o.fulfillmentStatus = 'awaiting_payment';
        o.rejectionReason = input.reason ?? 'Chek tasdiqlanmadi';
        break;
      }
      case 'confirm_order': {
        if (o.paymentMethod === 'cash') {
          this.finalizeOrderStock(o, input.actorId);
          o.paymentStatus = 'payment_due';
          o.fulfillmentStatus = 'confirmed';
        } else {
          throw new Error('CARD_ORDER_REQUIRES_PAYMENT_APPROVAL');
        }
        break;
      }
      case 'mark_preparing': {
        if (o.fulfillmentStatus !== 'confirmed') throw new Error('INVALID_STATE_TRANSITION');
        o.fulfillmentStatus = 'preparing';
        break;
      }
      case 'mark_shipped': {
        if (!['confirmed', 'preparing'].includes(o.fulfillmentStatus)) throw new Error('INVALID_STATE_TRANSITION');
        o.fulfillmentStatus = 'shipped';
        if (input.trackingCode) o.trackingCode = input.trackingCode;
        break;
      }
      case 'mark_ready_pickup': {
        if (!['confirmed', 'preparing'].includes(o.fulfillmentStatus)) throw new Error('INVALID_STATE_TRANSITION');
        o.fulfillmentStatus = 'ready_pickup';
        break;
      }
      case 'mark_delivered': {
        if (!['shipped', 'ready_pickup', 'confirmed'].includes(o.fulfillmentStatus)) {
          throw new Error('INVALID_STATE_TRANSITION');
        }
        if (o.paymentMethod === 'cash') o.paymentStatus = 'paid';
        o.fulfillmentStatus = 'delivered';
        break;
      }
      case 'cancel_order': {
        if (o.fulfillmentStatus === 'delivered' || o.fulfillmentStatus === 'cancelled') {
          throw new Error('INVALID_STATE_TRANSITION');
        }
        this.releaseOrderStock(o, 'admin_cancel', input.actorId);
        o.fulfillmentStatus = 'cancelled';
        o.rejectionReason = input.reason;
        break;
      }
      default:
        throw new Error('UNKNOWN_ACTION');
    }

    if (input.adminNote) o.adminNote = input.adminNote;
    o.version += 1;
    o.updatedAt = now;

    const evts = this.orderEvents.get(o.id) ?? [];
    evts.push({
      id: `evt-${Date.now()}`,
      orderId: o.id,
      actorId: input.actorId,
      actorRole: input.actorRole,
      eventType: input.action,
      note: input.reason ?? input.adminNote,
      createdAt: now,
    });
    this.orderEvents.set(o.id, evts);

    await this.addAuditLog({
      actorId: input.actorId,
      actorRole: input.actorRole,
      action: input.action,
      targetType: 'order',
      targetId: o.id,
      summary: `Order ${o.publicOrderCode}: ${input.action}`,
    });

    return structuredClone(o);
  }

  async releaseExpiredReservations(nowIso = new Date().toISOString()): Promise<number> {
    let releasedCount = 0;
    for (const o of this.orders.values()) {
      if (
        o.reservationStatus === 'active' &&
        o.reservationExpiresAt &&
        o.reservationExpiresAt <= nowIso &&
        ['awaiting_quote', 'awaiting_payment'].includes(o.fulfillmentStatus)
      ) {
        this.releaseOrderStock(o, 'reservation_expired', 'system');
        o.fulfillmentStatus = 'expired';
        o.reservationStatus = 'expired';
        o.updatedAt = nowIso;
        o.version += 1;
        releasedCount += 1;
      }
    }
    return releasedCount;
  }

  async saveReceiptBytes(key: string, data: Uint8Array, mime: string): Promise<void> {
    this.receipts.set(key, { data: new Uint8Array(data), mime });
  }

  async getReceiptBytes(key: string): Promise<{ data: Uint8Array; mime: string } | null> {
    return this.receipts.get(key) ?? null;
  }

  async markWebhookUpdateProcessed(updateId: number): Promise<boolean> {
    if (this.processedUpdates.has(updateId)) return false;
    this.processedUpdates.add(updateId);
    return true;
  }

  async enqueueNotification(
    item: Omit<NotificationOutboxItem, 'id' | 'attempts' | 'state' | 'createdAt'>
  ): Promise<void> {
    this.addNotification(item);
  }

  private addNotification(item: Parameters<StoreRepository['enqueueNotification']>[0]) {
    this.outbox.push({
      ...item,
      id: `out-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      attempts: 0,
      state: 'pending',
      createdAt: new Date().toISOString(),
    });
  }

  async listPendingNotifications(nowIso = new Date().toISOString()): Promise<NotificationOutboxItem[]> {
    return this.outbox.filter((n) => n.state === 'pending' && n.nextAttemptAt <= nowIso);
  }

  async markNotificationResult(id: string, sent: boolean): Promise<void> {
    const item = this.outbox.find((n) => n.id === id);
    if (!item) return;
    item.attempts += 1;
    if (sent) {
      item.state = 'sent';
    } else if (item.attempts >= 5) {
      item.state = 'failed';
    } else {
      const backoffMs = Math.min(60_000 * item.attempts, 300_000);
      item.nextAttemptAt = new Date(Date.now() + backoffMs).toISOString();
    }
  }

  async addAuditLog(log: Omit<AuditLog, 'id' | 'createdAt'>): Promise<void> {
    this.auditLogs.unshift({
      ...log,
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    });
  }

  async listAuditLogs(): Promise<AuditLog[]> {
    return structuredClone(this.auditLogs.slice(0, 200));
  }

  async listInventoryMovements(): Promise<InventoryMovement[]> {
    return structuredClone(this.inventoryMovements.slice(0, 200));
  }

  async enterContest(userId: string, username?: string): Promise<{ entered: boolean; entriesCount: number }> {
    if (!this.settings.contestEnabled) {
      throw new Error('CONTEST_DISABLED');
    }
    if (!this.contestEntries.has(userId)) {
      this.contestEntries.set(userId, {
        id: `cnt-${userId}`,
        userId,
        username,
        createdAt: new Date().toISOString(),
      });
    }
    return { entered: true, entriesCount: this.contestEntries.size };
  }

  async getContestStatus(userId?: string): Promise<{ entered: boolean; entriesCount: number }> {
    return {
      entered: userId ? this.contestEntries.has(userId) : false,
      entriesCount: this.contestEntries.size,
    };
  }
}
