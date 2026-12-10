export type Lang = 'uz' | 'ru';
export type ThemeMode = 'dark' | 'light';
export type DepartmentSlug = 'pc' | 'mobile' | 'camera';
export type ProductCondition = 'new' | 'openbox' | 'used';
export type CompatibilityMode = 'none' | 'universal' | 'exact';
export type DeliveryType = 'yandex' | 'pickup' | 'emu' | 'bts';
export type PaymentMethod = 'card' | 'cash';
export type AdminRole = 'owner' | 'admin' | 'operator' | 'readonly';

export type FulfillmentStatus =
  | 'awaiting_quote'
  | 'awaiting_payment'
  | 'receipt_submitted'
  | 'confirmed'
  | 'preparing'
  | 'shipped'
  | 'ready_pickup'
  | 'delivered'
  | 'cancelled'
  | 'expired';

export type PaymentStatus =
  | 'unpaid'
  | 'pending_review'
  | 'paid'
  | 'payment_due'
  | 'rejected'
  | 'refunded';

export type ReservationStatus = 'none' | 'active' | 'finalized' | 'released' | 'expired';

export interface LocalizedText {
  uz: string;
  ru: string;
}

export interface Department {
  id: string;
  slug: DepartmentSlug;
  name: LocalizedText;
  order: number;
  enabled: boolean;
}

export interface Category {
  id: string;
  departmentId: string;
  slug: string;
  name: LocalizedText;
  icon: string;
  groupType: 'phones' | 'accessories' | 'cases' | 'parts' | 'cleaning' | 'laptops' | 'cables' | 'storage' | 'camera';
  sortOrder: number;
  enabled: boolean;
}

export interface Brand {
  id: string;
  slug: string;
  name: string;
  logoText?: string;
  logoColor?: string;
  order: number;
  enabled: boolean;
}

export interface PhoneModel {
  id: string;
  brandId: string;
  series: string;
  name: string;
  aliases: string[];
  popularRank: number;
}

export interface ProductSpec {
  labelUz: string;
  labelRu: string;
  value: string;
}

export interface Product {
  market?: 'local' | 'global';
  id: string;
  sku: string;
  slug: string;
  itemNumber: string; // e.g., "№312"
  title: LocalizedText;
  description: LocalizedText;
  brandId: string;
  departmentId: string;
  categoryId: string;
  series: string;
  condition: ProductCondition;
  isNewArrival: boolean;
  tags: string[];
  searchTokens: string[];
  specs: ProductSpec[];
  gallery: string[];
  compatibilityMode: CompatibilityMode;
  compatibleModelIds: string[];
  featured: boolean;
  featuredRank: number;
  published: boolean;
  archived: boolean;
  priceFromMinor: number; // USD cents
  oldPriceFromMinor?: number;
  stockSummary: number; // total available across enabled variants
  soldCountSummary: number;
  warrantyText?: LocalizedText;
  createdAt: string;
  updatedAt: string;
}

export interface ProductVariant {
  id: string;
  productId: string;
  sku: string;
  colorName?: LocalizedText;
  colorHex?: string;
  memoryGb?: number;
  size?: string;
  label: LocalizedText;
  media: string[];
  priceMinor: number; // USD cents
  oldPriceMinor?: number;
  currency: 'USD';
  onHand: number;
  reserved: number;
  soldCount: number;
  enabled: boolean;
}

export interface ProductWithVariants extends Product {
  variants: ProductVariant[];
}

export interface UserProfile {
  telegramId: string;
  firstName: string;
  lastName?: string;
  username?: string;
  photoUrl?: string;
  phone?: string;
  language: Lang;
  theme: ThemeMode;
  selectedModelId?: string;
  guideVersion: number;
  consentNotifications: boolean;
  role?: AdminRole;
  createdAt: string;
  updatedAt: string;
}

export interface CartItem {
  variantId: string;
  productId: string;
  quantity: number;
  addedAt: string;
}

export interface AddressItem {
  id: string;
  label: string;
  recipientName: string;
  phone: string;
  city: string;
  addressLine: string;
  region?: string;
  district?: string;
  branch?: string;
  lat?: number;
  lng?: number;
  isDefault: boolean;
}

export interface WishItem {
  id: string;
  modelName: string;
  variantNote?: string;
  createdAt: string;
}

export interface OrderLineSnapshot {
  market?: 'local' | 'global';
  productId: string;
  variantId: string;
  sku: string;
  itemNumber: string;
  title: LocalizedText;
  variantLabel: LocalizedText;
  image: string;
  quantity: number;
  unitPriceMinor: number; // USD cents
  lineTotalMinor: number; // USD cents
}

export interface Order {
  id: string;
  publicOrderCode: string;
  userId: string;
  items: OrderLineSnapshot[];
  subtotalMinor: number; // USD cents
  deliveryFeeMinor: number; // USD cents
  deliveryFeePending: boolean;
  totalMinor: number; // USD cents
  exchangeRateUzs: number; // UZS per 1 USD
  totalUzs: number; // integer UZS
  currency: 'USD';
  recipientName: string;
  phone: string;
  deliveryType: DeliveryType;
  deliveryAddress?: string;
  deliveryRegion?: string;
  deliveryDistrict?: string;
  deliveryBranch?: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  fulfillmentStatus: FulfillmentStatus;
  reservationStatus: ReservationStatus;
  reservationExpiresAt?: string;
  idempotencyKey: string;
  receiptKey?: string;
  receiptMime?: string;
  rejectionReason?: string;
  trackingCode?: string;
  adminNote?: string;
  lang: Lang;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface OrderEvent {
  id: string;
  orderId: string;
  actorId: string;
  actorRole: 'buyer' | AdminRole | 'system';
  eventType: string;
  note?: string;
  createdAt: string;
}

export interface PaymentMethodCard {
  id: string;
  provider: string;
  network: 'HUMO' | 'UZCARD' | 'VISA' | 'MASTERCARD';
  currencyLabel: 'so\'m' | 'dollar $';
  cardNumberMaskedOrConfigured: string;
  holderName: string;
  enabled: boolean;
  deepLinkUrl?: string;
}

/** A Telegram channel users must join before the app opens (chosen by admins). */
export interface RequiredChannel {
  id: string; // numeric chat id
  title: string;
  url: string;
}

/** What still stands between a user and the app. */
export interface AccessStatus {
  ok: boolean;
  phoneRequired: boolean;
  channels: Array<RequiredChannel & { subscribed: boolean }>;
}

export interface PublicStoreSettings {
  requiredChannels?: RequiredChannel[];
  storeName: string;
  logoText: string;
  accentColor: string;
  accentBright: string;
  contactPhone: string;
  telegramContactUrl: string;
  botUsername: string;
  pickupAddress: LocalizedText;
  pickupHours: LocalizedText;
  pickupMapUrl: string;
  usdToUzsRate: number;
  deliveryOptions: Record<DeliveryType, {
    enabled: boolean;
    cashAllowed: boolean;
    cardAllowed: boolean;
    baseFeeMinor: number;
    feeManualQuote: boolean;
  }>;
  paymentCardsEnabled: boolean;
  paymentCards: PaymentMethodCard[];
  contestEnabled: boolean;
  contestTitle?: LocalizedText;
  contestDescription?: LocalizedText;
  aiAssistantMode: 'rule_based';
}

export interface InventoryMovement {
  id: string;
  variantId: string;
  productId: string;
  orderId?: string;
  deltaOnHand: number;
  deltaReserved: number;
  reason: string;
  actorId: string;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorRole: AdminRole;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: string;
}

export interface ContestEntry {
  id: string;
  userId: string;
  username?: string;
  createdAt: string;
}
