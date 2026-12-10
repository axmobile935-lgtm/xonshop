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

export interface NotificationOutboxItem {
  id: string;
  recipientTelegramId: string;
  eventType: string;
  messageText: string;
  /** Set for admin order alerts: the message gets order action buttons. */
  orderId?: string;
  attempts: number;
  nextAttemptAt: string;
  state: 'pending' | 'sent' | 'failed';
  createdAt: string;
}

export interface StoreRepository {
  // Catalog
  listDepartments(): Promise<Department[]>;
  listCategories(): Promise<Category[]>;
  listBrands(): Promise<Brand[]>;
  listModels(): Promise<PhoneModel[]>;
  listProducts(includeUnpublished?: boolean): Promise<ProductWithVariants[]>;
  getProductById(id: string): Promise<ProductWithVariants | null>;
  upsertProduct(product: Product, variant: ProductVariant): Promise<ProductWithVariants>;
  deleteProductSoft(productId: string, actorId: string): Promise<boolean>;

  // Settings
  getPublicSettings(): Promise<PublicStoreSettings>;
  updatePublicSettings(patch: Partial<PublicStoreSettings>, actorId: string): Promise<PublicStoreSettings>;

  // Users & Profile
  getOrCreateUser(input: {
    telegramId: string;
    firstName: string;
    lastName?: string;
    username?: string;
    photoUrl?: string;
    bootstrapAdminIds: string[];
  }): Promise<UserProfile>;
  getUser(telegramId: string): Promise<UserProfile | null>;
  updateUser(telegramId: string, patch: Partial<UserProfile>): Promise<UserProfile | null>;
  listAdmins(bootstrapAdminIds: string[]): Promise<Array<{ telegramId: string; role: AdminRole; name?: string; username?: string }>>;
  findUserByUsername(username: string): Promise<UserProfile | null>;
  setAdmin(telegramId: string, role: 'admin' | null): Promise<void>;
  listCustomerWishes(): Promise<Array<WishItem & { telegramId: string; name?: string; username?: string }>>;
  getAdminRole(telegramId: string, bootstrapAdminIds: string[]): Promise<AdminRole | null>;

  // Cart, Favorites, Wishes, Addresses
  getCart(userId: string): Promise<CartItem[]>;
  setCartItem(userId: string, item: CartItem): Promise<CartItem[]>;
  clearCart(userId: string): Promise<void>;

  getFavorites(userId: string): Promise<string[]>;
  toggleFavorite(userId: string, productId: string): Promise<string[]>;

  getWishes(userId: string): Promise<WishItem[]>;
  addWish(userId: string, wish: WishItem): Promise<WishItem[]>;

  getAddresses(userId: string): Promise<AddressItem[]>;
  upsertAddress(userId: string, address: AddressItem): Promise<AddressItem[]>;
  deleteAddress(userId: string, addressId: string): Promise<AddressItem[]>;

  // Orders & Atomic Inventory
  createOrderAtomic(input: {
    order: Order;
    clearCart: boolean;
    encryptedPassport?: string;
    notifications?: Array<Parameters<StoreRepository['enqueueNotification']>[0]>;
  }): Promise<{ order: Order; deduplicated: boolean }>;
  getEncryptedPassport(orderId: string): Promise<string | undefined>;
  getOrderById(orderId: string): Promise<Order | null>;
  listOrdersByUser(userId: string): Promise<Order[]>;
  listAllOrders(): Promise<Order[]>;
  listOrderEvents(orderId: string): Promise<OrderEvent[]>;
  attachReceipt(orderId: string, receiptKey: string, receiptMime: string, actorId: string): Promise<Order>;
  cancelOrderByUser(orderId: string, userId: string): Promise<Order>;
  applyAdminOrderAction(input: {
    orderId: string;
    actorId: string;
    actorRole: AdminRole;
    action: string;
    deliveryFeeMinor?: number;
    reason?: string;
    trackingCode?: string;
    adminNote?: string;
  }): Promise<Order>;
  releaseExpiredReservations(nowIso?: string): Promise<number>;

  // Receipts binary storage (local dev / R2 adapter)
  saveReceiptBytes(key: string, data: Uint8Array, mime: string): Promise<void>;
  getReceiptBytes(key: string): Promise<{ data: Uint8Array; mime: string } | null>;

  // Webhook deduplication & Outbox
  markWebhookUpdateProcessed(updateId: number): Promise<boolean>;
  enqueueNotification(item: Omit<NotificationOutboxItem, 'id' | 'attempts' | 'state' | 'createdAt'>): Promise<void>;
  listPendingNotifications(nowIso?: string): Promise<NotificationOutboxItem[]>;
  markNotificationResult(id: string, sent: boolean): Promise<void>;

  // Audit & Contest
  addAuditLog(log: Omit<AuditLog, 'id' | 'createdAt'>): Promise<void>;
  listAuditLogs(): Promise<AuditLog[]>;
  listInventoryMovements(): Promise<InventoryMovement[]>;
  enterContest(userId: string, username?: string): Promise<{ entered: boolean; entriesCount: number }>;
  getContestStatus(userId?: string): Promise<{ entered: boolean; entriesCount: number }>;
}
