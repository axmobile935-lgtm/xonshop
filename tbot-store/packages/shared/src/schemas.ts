import { z } from 'zod';

export const uzbekPhoneSchema = z
  .string()
  .trim()
  .regex(/^\+998\d{9}$/, 'Phone must be in +998XXXXXXXXX format');

export const langSchema = z.enum(['uz', 'ru']);
export const themeSchema = z.enum(['dark', 'light']);
export const deliveryTypeSchema = z.enum(['yandex', 'pickup', 'emu', 'bts']);
export const paymentMethodSchema = z.enum(['card', 'cash']);

export const telegramAuthSchema = z.object({
  initData: z.string().min(10).max(8192),
});

export const devMockAuthSchema = z.object({
  telegramId: z.string().regex(/^\d{3,20}$/),
  firstName: z.string().min(1).max(64),
  username: z.string().max(64).optional(),
});

export const updateProfileSchema = z.object({
  language: langSchema.optional(),
  theme: themeSchema.optional(),
  selectedModelId: z.string().max(64).nullable().optional(),
  guideVersion: z.number().int().min(0).max(100).optional(),
  consentNotifications: z.boolean().optional(),
});

export const cartMutationSchema = z.object({
  variantId: z.string().min(1).max(80),
  productId: z.string().min(1).max(80),
  quantity: z.number().int().min(0).max(99),
});

export const addressSchema = z.object({
  id: z.string().max(80).optional(),
  label: z.string().trim().min(1).max(40),
  recipientName: z.string().trim().min(2).max(80),
  phone: uzbekPhoneSchema,
  city: z.string().trim().min(2).max(60),
  addressLine: z.string().trim().min(3).max(200),
  region: z.string().max(80).optional(),
  district: z.string().max(80).optional(),
  branch: z.string().max(120).optional(),
  isDefault: z.boolean().default(false),
});

export const wishSchema = z.object({
  modelName: z.string().trim().min(2).max(100),
  variantNote: z.string().trim().max(120).optional(),
});

export const checkoutItemSchema = z.object({
  productId: z.string().min(1).max(80),
  variantId: z.string().min(1).max(80),
  quantity: z.number().int().min(1).max(50),
});

export const checkoutQuoteSchema = z.object({
  items: z.array(checkoutItemSchema).min(1).max(30),
  deliveryType: deliveryTypeSchema,
});

export const createOrderSchema = z.object({
  passport: z.string().max(20).transform((value) => value.replace(/\s/g, '').toUpperCase())
    .pipe(z.string().regex(/^[A-Z]{2}\d{7}$/, 'Pasport seriyasi AB1234567 shaklida bo‘lishi kerak')).optional(),
  items: z.array(checkoutItemSchema).min(1).max(30),
  recipientName: z.string().trim().min(2).max(80),
  phone: uzbekPhoneSchema,
  deliveryType: deliveryTypeSchema,
  deliveryAddress: z.string().trim().max(240).optional(),
  deliveryRegion: z.string().trim().max(80).optional(),
  deliveryDistrict: z.string().trim().max(80).optional(),
  deliveryBranch: z.string().trim().max(120).optional(),
  paymentMethod: paymentMethodSchema,
  lang: langSchema.default('uz'),
  idempotencyKey: z.string().min(8).max(120),
  clearCart: z.boolean().default(false),
});

export const assistantSearchSchema = z.object({
  query: z.string().trim().min(1).max(300),
  department: z.enum(['pc', 'mobile', 'camera']).optional(),
  modelId: z.string().max(80).optional(),
  lang: langSchema.default('uz'),
});

export const adminOrderActionSchema = z.object({
  action: z.enum([
    'approve_payment',
    'reject_payment',
    'set_quote',
    'confirm_order',
    'mark_preparing',
    'mark_shipped',
    'mark_ready_pickup',
    'mark_delivered',
    'cancel_order',
  ]),
  deliveryFeeMinor: z.number().int().min(0).max(50_000_00).optional(),
  reason: z.string().trim().max(300).optional(),
  trackingCode: z.string().trim().max(100).optional(),
  adminNote: z.string().trim().max(500).optional(),
});

export const adminCardsSchema = z.object({
  cards: z.array(z.object({
    number: z.string().regex(/^\d{16}$/).refine((value) => !/^0+$/.test(value)),
    network: z.enum(['HUMO', 'UZCARD', 'VISA', 'MASTERCARD']),
    holderName: z.string().trim().min(2).max(60),
    provider: z.string().trim().min(1).max(40),
  })).min(1).max(10),
});

export const adminVariantSchema = z.object({
  id: z.string().max(80).optional(),
  sku: z.string().trim().min(2).max(60),
  labelUz: z.string().trim().min(1).max(100),
  labelRu: z.string().trim().min(1).max(100),
  colorNameUz: z.string().trim().max(40).optional(),
  colorNameRu: z.string().trim().max(40).optional(),
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  memoryGb: z.number().int().min(1).max(8192).optional(),
  size: z.string().trim().max(40).optional(),
  priceMinor: z.number().int().min(1).max(100_000_00),
  oldPriceMinor: z.number().int().min(1).max(100_000_00).optional(),
  onHand: z.number().int().min(0).max(10000),
});

export const adminProductUpsertSchema = z.object({
  market: z.enum(['local', 'global']).optional(),
  id: z.string().max(80).optional(),
  sku: z.string().trim().min(2).max(60),
  itemNumber: z.string().trim().min(1).max(20),
  titleUz: z.string().trim().min(2).max(140),
  titleRu: z.string().trim().min(2).max(140),
  descriptionUz: z.string().trim().max(2000).default(''),
  descriptionRu: z.string().trim().max(2000).default(''),
  brandId: z.string().min(1).max(80),
  departmentId: z.string().min(1).max(80),
  categoryId: z.string().min(1).max(80),
  series: z.string().trim().min(1).max(100),
  condition: z.enum(['new', 'openbox', 'used']),
  isNewArrival: z.boolean().default(false),
  featured: z.boolean().default(false),
  featuredRank: z.number().int().min(0).max(10000).default(100),
  published: z.boolean().default(true),
  compatibilityMode: z.enum(['none', 'universal', 'exact']).default('none'),
  compatibleModelIds: z.array(z.string()).default([]),
  gallery: z.array(z.string().min(1)).min(1).max(12),
  specs: z.array(z.object({
    labelUz: z.string().min(1).max(60),
    labelRu: z.string().min(1).max(60),
    value: z.string().min(1).max(120),
  })).default([]),
  variant: adminVariantSchema.optional(),
  variants: z.array(adminVariantSchema).min(1).max(40).optional(),
  removedVariantIds: z.array(z.string().max(80)).max(40).default([]),
}).refine((value) => Boolean(value.variant || value.variants?.length), {
  message: 'Kamida bitta variant kiriting',
});
