import type {
  Brand,
  Category,
  Department,
  PhoneModel,
  Product,
  ProductVariant,
  PublicStoreSettings,
} from '@tbot/shared';
import { buildSearchTokens } from '@tbot/shared';

function svgPlaceholder(title: string, bg1: string, bg2: string, icon: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${bg1}"/>
        <stop offset="100%" stop-color="${bg2}"/>
      </linearGradient>
    </defs>
    <rect width="600" height="600" rx="32" fill="url(#g)"/>
    <circle cx="300" cy="240" r="110" fill="rgba(45,212,191,0.12)" stroke="rgba(45,212,191,0.35)" stroke-width="2"/>
    <text x="300" y="262" text-anchor="middle" font-size="82" fill="#f4f6f6" font-family="system-ui, sans-serif">${icon}</text>
    <text x="300" y="420" text-anchor="middle" font-size="24" font-weight="600" fill="#e2e8f0" font-family="system-ui, sans-serif">${title.replace(/[<>&"]/g, '')}</text>
    <text x="300" y="458" text-anchor="middle" font-size="16" fill="#94a3b8" font-family="system-ui, sans-serif">DEMO CATALOG ITEM</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const DEFAULT_PUBLIC_SETTINGS: PublicStoreSettings = {
  storeName: 'XonShop',
  logoText: 'XonShop',
  accentColor: '#0f9f94',
  accentBright: '#5eead4',
  contactPhone: '+998900000000',
  telegramContactUrl: 'https://t.me/axmobile_bot',
  botUsername: 'axmobile_bot',
  pickupAddress: {
    uz: 'Toshkent sh., namuna manzili (Admin panelda o‘zgartiring)',
    ru: 'г. Ташкент, пример адреса (измените в админ-панели)',
  },
  pickupHours: {
    uz: 'Du–Sha 10:00–18:00 · Yakshanba — dam',
    ru: 'Пн–Сб 10:00–18:00 · Воскресенье — выходной',
  },
  pickupMapUrl: 'https://maps.google.com/?q=41.3111,69.2797',
  usdToUzsRate: 12600,
  deliveryOptions: {
    yandex: { enabled: true, cashAllowed: false, cardAllowed: true, baseFeeMinor: 0, feeManualQuote: true },
    pickup: { enabled: true, cashAllowed: true, cardAllowed: true, baseFeeMinor: 0, feeManualQuote: false },
    emu: { enabled: true, cashAllowed: false, cardAllowed: true, baseFeeMinor: 350, feeManualQuote: false },
    bts: { enabled: true, cashAllowed: false, cardAllowed: true, baseFeeMinor: 350, feeManualQuote: false },
  },
  paymentCardsEnabled: true,
  paymentCards: [
    {
      id: 'demo-card-1',
      provider: 'Demo Bank',
      network: 'HUMO',
      currencyLabel: "so'm",
      cardNumberMaskedOrConfigured: '0000 0000 0000 0000 (Admin panelda sozlang)',
      holderName: 'DEMO MERCHANT',
      enabled: true,
    },
  ],
  contestEnabled: false,
  aiAssistantMode: 'rule_based',
};

export const SEED_DEPARTMENTS: Department[] = [
  { id: 'dept-pc', slug: 'pc', name: { uz: 'PC', ru: 'PC' }, order: 1, enabled: true },
  { id: 'dept-mobile', slug: 'mobile', name: { uz: 'Mobile', ru: 'Mobile' }, order: 2, enabled: true },
  { id: 'dept-camera', slug: 'camera', name: { uz: 'Camera', ru: 'Camera' }, order: 3, enabled: true },
];

export const SEED_CATEGORIES: Category[] = [
  { id: 'cat-pc-acc', departmentId: 'dept-pc', slug: 'pc-accessories', name: { uz: 'Aksessuarlar', ru: 'Аксессуары' }, icon: 'plug', groupType: 'accessories', sortOrder: 1, enabled: true },
  { id: 'cat-pc-cases', departmentId: 'dept-pc', slug: 'pc-cases', name: { uz: "G'iloflar", ru: 'Чехлы' }, icon: 'shield', groupType: 'cases', sortOrder: 2, enabled: true },
  { id: 'cat-mob-phones', departmentId: 'dept-mobile', slug: 'smartphones', name: { uz: 'Smartfonlar', ru: 'Смартфоны' }, icon: 'smartphone', groupType: 'phones', sortOrder: 1, enabled: true },
  { id: 'cat-mob-acc', departmentId: 'dept-mobile', slug: 'mobile-accessories', name: { uz: 'Aksessuarlar', ru: 'Аксессуары' }, icon: 'zap', groupType: 'accessories', sortOrder: 2, enabled: true },
  { id: 'cat-mob-cases', departmentId: 'dept-mobile', slug: 'mobile-cases', name: { uz: "G'iloflar", ru: 'Чехлы' }, icon: 'shield', groupType: 'cases', sortOrder: 3, enabled: true },
  { id: 'cat-mob-parts', departmentId: 'dept-mobile', slug: 'spare-parts', name: { uz: 'Ehtiyot qismlar', ru: 'Запчасти' }, icon: 'wrench', groupType: 'parts', sortOrder: 4, enabled: true },
  { id: 'cat-cam-acc', departmentId: 'dept-camera', slug: 'camera-accessories', name: { uz: 'Kamera aksessuarlari', ru: 'Аксессуары для камер' }, icon: 'camera', groupType: 'camera', sortOrder: 1, enabled: true },
];

export const GLOBAL_BRANDS: Brand[] = [
  { id: 'brand-apple', slug: 'apple', name: 'Apple', logoText: 'Apple', logoColor: '#e2e8f0', order: 11, enabled: true },
  { id: 'brand-honor', slug: 'honor', name: 'Honor', logoText: 'HONOR', logoColor: '#a5b4fc', order: 12, enabled: true },
  { id: 'brand-realme', slug: 'realme', name: 'Realme', logoText: 'realme', logoColor: '#facc15', order: 13, enabled: true },
];

export const SEED_BRANDS: Brand[] = [
  ...GLOBAL_BRANDS,
  { id: 'brand-google', slug: 'google', name: 'Google', logoText: 'G', logoColor: '#4285F4', order: 1, enabled: true },
  { id: 'brand-anker', slug: 'anker', name: 'Anker', logoText: 'ANKER', logoColor: '#00A9E0', order: 2, enabled: true },
  { id: 'brand-lenovo', slug: 'lenovo', name: 'Lenovo', logoText: 'Lenovo', logoColor: '#E2231A', order: 3, enabled: true },
  { id: 'brand-microsoft', slug: 'microsoft', name: 'Microsoft', logoText: 'Microsoft', logoColor: '#7dd3fc', order: 4, enabled: true },
  { id: 'brand-samsung', slug: 'samsung', name: 'Samsung', logoText: 'SAMSUNG', logoColor: '#f4f6f6', order: 5, enabled: true },
  { id: 'brand-spigen', slug: 'spigen', name: 'Spigen', logoText: 'spigen', logoColor: '#cbd5e1', order: 6, enabled: true },
  { id: 'brand-sandisk', slug: 'sandisk', name: 'SanDisk', logoText: 'SanDisk', logoColor: '#E11D48', order: 7, enabled: true },
  { id: 'brand-ugreen', slug: 'ugreen', name: 'UGREEN', logoText: 'UGREEN', logoColor: '#22c55e', order: 8, enabled: true },
  { id: 'brand-xiaomi', slug: 'xiaomi', name: 'Xiaomi', logoText: 'MI', logoColor: '#FF6900', order: 9, enabled: true },
  { id: 'brand-insta360', slug: 'insta360', name: 'Insta360', logoText: 'Insta360', logoColor: '#f4f6f6', order: 10, enabled: true },
];

export const SEED_MODELS: PhoneModel[] = [
  { id: 'model-pixel-10-pro-xl', brandId: 'brand-google', series: 'Pixel 10', name: 'Pixel 10 Pro XL', aliases: ['pixel 10 pro xl', 'p10pxl'], popularRank: 2 },
  { id: 'model-pixel-9-pro', brandId: 'brand-google', series: 'Pixel 9', name: 'Pixel 9 Pro', aliases: ['pixel 9 pro', 'p9p'], popularRank: 5 },
  { id: 'model-pixel-8-pro', brandId: 'brand-google', series: 'Pixel 8', name: 'Pixel 8 Pro', aliases: ['pixel 8 pro', 'p8p'], popularRank: 3 },
  { id: 'model-pixel-7-pro', brandId: 'brand-google', series: 'Pixel 7', name: 'Pixel 7 Pro', aliases: ['pixel 7 pro', 'p7p'], popularRank: 1 },
  { id: 'model-pixel-7', brandId: 'brand-google', series: 'Pixel 7', name: 'Pixel 7', aliases: ['pixel 7', 'p7'], popularRank: 4 },
];

const now = '2026-11-27T10:00:00.000Z';

function makeProduct(
  p: Omit<Product, 'searchTokens' | 'createdAt' | 'updatedAt'>,
  variants: ProductVariant[]
): { product: Product; variants: ProductVariant[] } {
  const tokens = buildSearchTokens([
    p.title.uz,
    p.title.ru,
    p.sku,
    p.itemNumber,
    p.series,
    p.brandId,
    ...p.tags,
    ...p.specs.map((s) => s.value),
  ]);
  return {
    product: { ...p, searchTokens: tokens, createdAt: now, updatedAt: now },
    variants,
  };
}

export const SEED_CATALOG = [
  // MOBILE — Smartfonlar
  makeProduct(
    {
      id: 'prod-101',
      sku: 'P10PF-256-JADE',
      slug: 'pixel-10-pro-fold-256',
      itemNumber: '№312',
      title: { uz: 'Google Pixel 10 Pro Fold (256GB) Jade', ru: 'Google Pixel 10 Pro Fold (256GB) Jade' },
      description: { uz: 'Yangi buklama flagman smartfon, rasmiy kafolat bilan.', ru: 'Новый складной флагманский смартфон с гарантией.' },
      brandId: 'brand-google',
      departmentId: 'dept-mobile',
      categoryId: 'cat-mob-phones',
      series: 'Pixel 10 Seriyasi',
      condition: 'new',
      isNewArrival: true,
      tags: ['pixel', 'fold', '256gb', 'smartfon'],
      specs: [
        { labelUz: 'Xotira', labelRu: 'Память', value: '256GB' },
        { labelUz: 'Ekran', labelRu: 'Экран', value: '8.0" LTPO OLED' },
        { labelUz: 'Rang', labelRu: 'Цвет', value: 'Jade' },
      ],
      gallery: [
        '/demo/pixel-fold.jpg',
        svgPlaceholder('Pixel 10 Fold Open', '#1e293b', '#0f766e', '📲'),
      ],
      compatibilityMode: 'none',
      compatibleModelIds: [],
      featured: true,
      featuredRank: 1,
      published: true,
      archived: false,
      priceFromMinor: 125000,
      stockSummary: 3,
      soldCountSummary: 1,
      warrantyText: { uz: '6 oy do‘kon kafolati', ru: 'Гарантия магазина 6 месяцев' },
    },
    [
      {
        id: 'var-101-1',
        productId: 'prod-101',
        sku: 'P10PF-256-JADE',
        colorName: { uz: 'Jade', ru: 'Jade' },
        colorHex: '#84a98c',
        memoryGb: 256,
        label: { uz: '256GB Jade', ru: '256GB Jade' },
        media: [],
        priceMinor: 125000,
        currency: 'USD',
        onHand: 3,
        reserved: 0,
        soldCount: 1,
        enabled: true,
      },
    ]
  ),
  makeProduct(
    {
      id: 'prod-102',
      sku: 'P10PXL-512-PORC',
      slug: 'pixel-10-pro-xl-512',
      itemNumber: '№223',
      title: { uz: 'Google Pixel 10 Pro XL (512GB) Porcelain', ru: 'Google Pixel 10 Pro XL (512GB) Porcelain' },
      description: { uz: 'Katta xotirali flagman, chegirma narxda.', ru: 'Флагман с большим объёмом памяти по скидке.' },
      brandId: 'brand-google',
      departmentId: 'dept-mobile',
      categoryId: 'cat-mob-phones',
      series: 'Pixel 10 Seriyasi',
      condition: 'openbox',
      isNewArrival: false,
      tags: ['pixel', '10 pro xl', '512gb', 'porcelain'],
      specs: [
        { labelUz: 'Xotira', labelRu: 'Память', value: '512GB' },
        { labelUz: 'Kamera', labelRu: 'Камера', value: '50MP + 48MP Tele' },
      ],
      gallery: ['/demo/pixel-porcelain.jpg'],
      compatibilityMode: 'none',
      compatibleModelIds: [],
      featured: false,
      featuredRank: 5,
      published: true,
      archived: false,
      priceFromMinor: 99000,
      oldPriceFromMinor: 130000,
      stockSummary: 2,
      soldCountSummary: 2,
    },
    [
      {
        id: 'var-102-1',
        productId: 'prod-102',
        sku: 'P10PXL-512-PORC',
        colorName: { uz: 'Oq (Porcelain)', ru: 'Белый (Porcelain)' },
        colorHex: '#f1f5f9',
        memoryGb: 512,
        label: { uz: '512GB Porcelain (Oq)', ru: '512GB Porcelain (Белый)' },
        media: [],
        priceMinor: 99000,
        oldPriceMinor: 130000,
        currency: 'USD',
        onHand: 2,
        reserved: 0,
        soldCount: 2,
        enabled: true,
      },
    ]
  ),
  makeProduct(
    {
      id: 'prod-103',
      sku: 'P9P-128-HAZEL',
      slug: 'pixel-9-pro-128',
      itemNumber: '№331',
      title: { uz: 'Google Pixel 9 Pro (128GB) Hazel', ru: 'Google Pixel 9 Pro (128GB) Hazel' },
      description: { uz: 'Ixcham Pro flagman, ideal holatda.', ru: 'Компактный Pro флагман в отличном состоянии.' },
      brandId: 'brand-google',
      departmentId: 'dept-mobile',
      categoryId: 'cat-mob-phones',
      series: 'Pixel 9 Seriyasi',
      condition: 'used',
      isNewArrival: false,
      tags: ['pixel 9 pro', '128gb', 'ishlatilgan'],
      specs: [{ labelUz: 'Xotira', labelRu: 'Память', value: '128GB' }],
      gallery: ['/demo/pixel-9.jpg'],
      compatibilityMode: 'none',
      compatibleModelIds: [],
      featured: false,
      featuredRank: 10,
      published: true,
      archived: false,
      priceFromMinor: 75000,
      stockSummary: 1,
      soldCountSummary: 3,
    },
    [
      {
        id: 'var-103-1',
        productId: 'prod-103',
        sku: 'P9P-128-HAZEL',
        memoryGb: 128,
        label: { uz: '128GB Hazel', ru: '128GB Hazel' },
        media: [],
        priceMinor: 75000,
        currency: 'USD',
        onHand: 1,
        reserved: 0,
        soldCount: 3,
        enabled: true,
      },
    ]
  ),
  makeProduct(
    {
      id: 'prod-104',
      sku: 'P11P-512-SOLD',
      slug: 'pixel-11-pro-sold',
      itemNumber: '№248',
      title: { uz: 'Google Pixel 11 Pro (512GB) Obsidian', ru: 'Google Pixel 11 Pro (512GB) Obsidian' },
      description: { uz: 'Sotilgan namuna — istaklar ro‘yxatiga qo‘shishingiz mumkin.', ru: 'Проданный экземпляр — можно добавить в список желаний.' },
      brandId: 'brand-google',
      departmentId: 'dept-mobile',
      categoryId: 'cat-mob-phones',
      series: 'Pixel 11 Seriyasi',
      condition: 'openbox',
      isNewArrival: false,
      tags: ['pixel', '512gb', 'sotildi'],
      specs: [{ labelUz: 'Xotira', labelRu: 'Память', value: '512GB' }],
      gallery: [svgPlaceholder('Pixel 11 Pro (Sotildi)', '#1e1b1b', '#7f1d1d', '📱')],
      compatibilityMode: 'none',
      compatibleModelIds: [],
      featured: false,
      featuredRank: 90,
      published: true,
      archived: false,
      priceFromMinor: 140000,
      stockSummary: 0,
      soldCountSummary: 1,
    },
    [
      {
        id: 'var-104-1',
        productId: 'prod-104',
        sku: 'P11P-512-SOLD',
        memoryGb: 512,
        label: { uz: '512GB Obsidian Black (Qora)', ru: '512GB Obsidian Black (Чёрный)' },
        media: [],
        priceMinor: 140000,
        currency: 'USD',
        onHand: 0,
        reserved: 0,
        soldCount: 1,
        enabled: true,
      },
    ]
  ),

  // MOBILE — Aksessuarlar & G'iloflar
  makeProduct(
    {
      id: 'prod-201',
      sku: 'XIAOMI-PB-10K',
      slug: 'xiaomi-10000-powerbank',
      itemNumber: '№253',
      title: { uz: 'Xiaomi 10000 mAh powerbank', ru: 'Пауэрбанк Xiaomi 10000 мАч' },
      description: { uz: '22.5W tezkor quvvatlash, o‘rnatilgan USB-C kabel bilan.', ru: 'Быстрая зарядка 22.5W со встроенным кабелем USB-C.' },
      brandId: 'brand-xiaomi',
      departmentId: 'dept-mobile',
      categoryId: 'cat-mob-acc',
      series: 'Powerbanklar',
      condition: 'used',
      isNewArrival: false,
      tags: ['powerbank', 'xiaomi', '10000', '22.5w', 'zaryadka'],
      specs: [
        { labelUz: "Sig'im", labelRu: 'Ёмкость', value: '10000 mAh (37Wh)' },
        { labelUz: 'Quvvat', labelRu: 'Мощность', value: '22.5W tezkor quvvatlash' },
        { labelUz: 'Port', labelRu: 'Порты', value: "o'rnatilgan USB-C kabel + USB-C + USB-A" },
        { labelUz: "O'lchami", labelRu: 'Размер', value: '105.2×65.2×26.9 mm' },
      ],
      gallery: [svgPlaceholder('Xiaomi 10000 mAh', '#1b2329', '#ea580c', '🔋')],
      compatibilityMode: 'universal',
      compatibleModelIds: [],
      featured: false,
      featuredRank: 15,
      published: true,
      archived: false,
      priceFromMinor: 2000,
      stockSummary: 2,
      soldCountSummary: 1,
    },
    [
      {
        id: 'var-201-1',
        productId: 'prod-201',
        sku: 'XIAOMI-PB-10K',
        label: { uz: '10000 mAh Oq-kulrang', ru: '10000 мАч Светло-серый' },
        media: [],
        priceMinor: 2000,
        currency: 'USD',
        onHand: 2,
        reserved: 0,
        soldCount: 1,
        enabled: true,
      },
    ]
  ),
  makeProduct(
    {
      id: 'prod-202',
      sku: 'ANKER-NANO-30W',
      slug: 'anker-nano-30w',
      itemNumber: '№2021',
      title: { uz: 'Anker Nano GaN 30W charger', ru: 'Зарядка Anker Nano GaN 30W' },
      description: { uz: 'Ixcham GaN zaryadlovchi, barcha telefonlar uchun mos.', ru: 'Компактная GaN зарядка, подходит ко всем смартфонам.' },
      brandId: 'brand-anker',
      departmentId: 'dept-mobile',
      categoryId: 'cat-mob-acc',
      series: 'Zaryadlovchilar',
      condition: 'new',
      isNewArrival: true,
      tags: ['anker', '30w', 'charger', 'zaryadlovchi', 'gan'],
      specs: [{ labelUz: 'Quvvat', labelRu: 'Мощность', value: '30W PD / PPS' }],
      gallery: [svgPlaceholder('Anker Nano 30W', '#0f2933', '#0284c7', '🔌')],
      compatibilityMode: 'universal',
      compatibleModelIds: [],
      featured: true,
      featuredRank: 2,
      published: true,
      archived: false,
      priceFromMinor: 1500,
      stockSummary: 8,
      soldCountSummary: 12,
    },
    [
      {
        id: 'var-202-1',
        productId: 'prod-202',
        sku: 'ANKER-NANO-30W-BLUE',
        colorName: { uz: "Ko'k", ru: 'Синий' },
        colorHex: '#60a5fa',
        label: { uz: "Ko'k", ru: 'Синий' },
        media: [],
        priceMinor: 1500,
        currency: 'USD',
        onHand: 5,
        reserved: 0,
        soldCount: 7,
        enabled: true,
      },
      {
        id: 'var-202-2',
        productId: 'prod-202',
        sku: 'ANKER-NANO-30W-PINK',
        colorName: { uz: 'Pushti', ru: 'Розовый' },
        colorHex: '#f472b6',
        label: { uz: 'Pushti', ru: 'Розовый' },
        media: [],
        priceMinor: 1500,
        currency: 'USD',
        onHand: 3,
        reserved: 0,
        soldCount: 5,
        enabled: true,
      },
    ]
  ),
  makeProduct(
    {
      id: 'prod-203',
      sku: 'SPIGEN-P7P-ARMOR',
      slug: 'spigen-pixel-7-pro-case',
      itemNumber: '№408',
      title: { uz: "Spigen Rugged Armor g'ilof (Pixel 7 Pro)", ru: 'Чехол Spigen Rugged Armor (Pixel 7 Pro)' },
      description: { uz: 'Faqat Google Pixel 7 Pro uchun zarbaga chidamli g‘ilof.', ru: 'Ударопрочный чехол специально для Google Pixel 7 Pro.' },
      brandId: 'brand-spigen',
      departmentId: 'dept-mobile',
      categoryId: 'cat-mob-cases',
      series: "G'iloflar",
      condition: 'new',
      isNewArrival: false,
      tags: ['spigen', 'gilof', 'case', 'pixel 7 pro'],
      specs: [{ labelUz: 'Material', labelRu: 'Материал', value: 'TPU Carbon' }],
      gallery: [svgPlaceholder('Spigen Pixel 7 Pro', '#18181b', '#3f3f46', '🛡️')],
      compatibilityMode: 'exact',
      compatibleModelIds: ['model-pixel-7-pro'],
      featured: false,
      featuredRank: 20,
      published: true,
      archived: false,
      priceFromMinor: 1800,
      stockSummary: 4,
      soldCountSummary: 6,
    },
    [
      {
        id: 'var-203-1',
        productId: 'prod-203',
        sku: 'SPIGEN-P7P-ARMOR',
        colorName: { uz: 'Qora', ru: 'Чёрный' },
        colorHex: '#18181b',
        label: { uz: 'Matte Black', ru: 'Матовый чёрный' },
        media: [],
        priceMinor: 1800,
        currency: 'USD',
        onHand: 4,
        reserved: 0,
        soldCount: 6,
        enabled: true,
      },
    ]
  ),

  // PC — Aksessuarlar
  makeProduct(
    {
      id: 'prod-301',
      sku: 'SURFACE-B2-256',
      slug: 'surface-book-2-256',
      itemNumber: '№6016',
      title: { uz: 'Microsoft Surface Book 2 13.5" i5 8GB 256GB', ru: 'Microsoft Surface Book 2 13.5" i5 8GB 256GB' },
      description: { uz: 'Sensor ekranli va ajraladigan klaviaturali ultrabuk.', ru: 'Ультрабук-трансформер с сенсорным экраном.' },
      brandId: 'brand-microsoft',
      departmentId: 'dept-pc',
      categoryId: 'cat-pc-acc',
      series: 'Yangi kelganlar',
      condition: 'used',
      isNewArrival: true,
      tags: ['laptop', 'surface', 'pc', '256gb'],
      specs: [
        { labelUz: 'Protsessor', labelRu: 'Процессор', value: 'Intel Core i5-8350U' },
        { labelUz: 'RAM / SSD', labelRu: 'RAM / SSD', value: '8GB / 256GB SSD' },
      ],
      gallery: [svgPlaceholder('Surface Book 2', '#172554', '#0d9488', '💻')],
      compatibilityMode: 'none',
      compatibleModelIds: [],
      featured: true,
      featuredRank: 1,
      published: true,
      archived: false,
      priceFromMinor: 27500,
      stockSummary: 1,
      soldCountSummary: 0,
    },
    [
      {
        id: 'var-301-1',
        productId: 'prod-301',
        sku: 'SURFACE-B2-256',
        label: { uz: '8GB / 256GB SSD', ru: '8GB / 256GB SSD' },
        media: [],
        priceMinor: 27500,
        currency: 'USD',
        onHand: 1,
        reserved: 0,
        soldCount: 0,
        enabled: true,
      },
    ]
  ),
  makeProduct(
    {
      id: 'prod-302',
      sku: 'SAMSUNG-T7-CABLE',
      slug: 'samsung-t7-usb-cable',
      itemNumber: '№2000',
      title: { uz: 'Samsung T7 kabel USB 3.2 Gen 2 (Type-C), OEM', ru: 'Кабель Samsung T7 USB 3.2 Gen 2 (Type-C), OEM' },
      description: { uz: 'Yuqori tezlikdagi ma’lumot uzatish kabeli.', ru: 'Высокоскоростной кабель передачи данных.' },
      brandId: 'brand-samsung',
      departmentId: 'dept-pc',
      categoryId: 'cat-pc-acc',
      series: 'Kabellar',
      condition: 'new',
      isNewArrival: false,
      tags: ['kabel', 'cable', 'usb-c', 'samsung'],
      specs: [{ labelUz: 'Standart', labelRu: 'Стандарт', value: 'USB 3.2 Gen 2 (10Gbps)' }],
      gallery: [svgPlaceholder('Samsung USB-C Cable', '#1e293b', '#334155', '🔗')],
      compatibilityMode: 'universal',
      compatibleModelIds: [],
      featured: false,
      featuredRank: 30,
      published: true,
      archived: false,
      priceFromMinor: 1500,
      stockSummary: 6,
      soldCountSummary: 4,
    },
    [
      {
        id: 'var-302-1',
        productId: 'prod-302',
        sku: 'SAMSUNG-T7-CABLE-CC',
        label: { uz: 'USB-C → USB-C', ru: 'USB-C → USB-C' },
        media: [],
        priceMinor: 1500,
        currency: 'USD',
        onHand: 6,
        reserved: 0,
        soldCount: 4,
        enabled: true,
      },
    ]
  ),

  // CAMERA — Kamera aksessuarlari
  makeProduct(
    {
      id: 'prod-401',
      sku: 'INSTA360-STICK-3M',
      slug: 'insta360-selfie-stick-3m',
      itemNumber: '№317',
      title: { uz: 'Insta360 Extended Selfie Stick 3m', ru: 'Монопод Insta360 Extended Selfie Stick 3м' },
      description: { uz: 'Karbon tolali 3 metrlik ko‘rinmas selfi tayoq.', ru: 'Невидимая селфи-палка из углеволокна длиной 3 метра.' },
      brandId: 'brand-insta360',
      departmentId: 'dept-camera',
      categoryId: 'cat-cam-acc',
      series: 'Kamera aksessuarlari',
      condition: 'new',
      isNewArrival: false,
      tags: ['insta360', 'selfie stick', 'kamera'],
      specs: [{ labelUz: 'Uzunlik', labelRu: 'Длина', value: '36cm — 300cm' }],
      gallery: [svgPlaceholder('Insta360 Stick 3m', '#18181b', '#0d9488', '📷')],
      compatibilityMode: 'none',
      compatibleModelIds: [],
      featured: true,
      featuredRank: 1,
      published: true,
      archived: false,
      priceFromMinor: 9900,
      stockSummary: 2,
      soldCountSummary: 3,
    },
    [
      {
        id: 'var-401-1',
        productId: 'prod-401',
        sku: 'INSTA360-STICK-3M',
        label: { uz: '3m Carbon', ru: '3м Карбон' },
        media: [],
        priceMinor: 9900,
        currency: 'USD',
        onHand: 2,
        reserved: 0,
        soldCount: 3,
        enabled: true,
      },
    ]
  ),
  makeProduct(
    {
      id: 'prod-402',
      sku: 'INSTA360-X5-CHG',
      slug: 'insta360-x5-charger',
      itemNumber: '№273',
      title: { uz: 'Insta360 X5 Fast Charge Case', ru: 'Зарядный кейс Insta360 X5 Fast Charge' },
      description: { uz: 'Bir vaqtda 2 ta batareyani tezkor zaryadlovchi keys.', ru: 'Быстрая зарядка для 2 аккумуляторов одновременно.' },
      brandId: 'brand-insta360',
      departmentId: 'dept-camera',
      categoryId: 'cat-cam-acc',
      series: 'Kamera aksessuarlari',
      condition: 'new',
      isNewArrival: false,
      tags: ['insta360', 'charger', 'kamera'],
      specs: [{ labelUz: 'Slotlar', labelRu: 'Слоты', value: '2x batareya' }],
      gallery: [svgPlaceholder('Insta360 X5 Charger', '#1f2937', '#b45309', '🔋')],
      compatibilityMode: 'none',
      compatibleModelIds: [],
      featured: true,
      featuredRank: 2,
      published: true,
      archived: false,
      priceFromMinor: 6000,
      stockSummary: 1,
      soldCountSummary: 2,
    },
    [
      {
        id: 'var-402-1',
        productId: 'prod-402',
        sku: 'INSTA360-X5-CHG',
        label: { uz: 'Standart', ru: 'Стандарт' },
        media: [],
        priceMinor: 6000,
        currency: 'USD',
        onHand: 1,
        reserved: 0,
        soldCount: 2,
        enabled: true,
      },
    ]
  ),
];

export const DEMO_PHONE = makeProduct(
  {
    id: 'demo-pixel-9-pro',
    sku: 'DEMO-P9P-128',
    slug: 'demo-pixel-9-pro',
    itemNumber: 'DEMO',
    title: { uz: 'Google Pixel 9 Pro (128 GB) · Demo', ru: 'Google Pixel 9 Pro (128 ГБ) · Демо' },
    description: {
      uz: 'Sinov mahsuloti. 6,3 dyuymli ekran, 128 GB xotira va Google Tensor G4 protsessori.',
      ru: 'Тестовый товар. Экран 6,3 дюйма, 128 ГБ памяти и процессор Google Tensor G4.',
    },
    brandId: 'brand-google',
    departmentId: 'dept-mobile',
    categoryId: 'cat-mob-phones',
    series: 'Pixel 9',
    condition: 'used',
    isNewArrival: false,
    tags: ['demo', 'pixel', 'telefon'],
    specs: [
      { labelUz: 'Xotira', labelRu: 'Память', value: '128 GB' },
      { labelUz: 'Ekran', labelRu: 'Экран', value: '6.3″' },
      { labelUz: 'Protsessor', labelRu: 'Процессор', value: 'Google Tensor G4' },
    ],
    gallery: ['/demo/pixel-9.jpg'],
    compatibilityMode: 'none',
    compatibleModelIds: [],
    featured: true,
    featuredRank: 0,
    published: true,
    archived: false,
    priceFromMinor: 75000,
    stockSummary: 3,
    soldCountSummary: 0,
  },
  [{
    id: 'demo-pixel-9-pro-128',
    productId: 'demo-pixel-9-pro',
    sku: 'DEMO-P9P-128',
    label: { uz: '128 GB', ru: '128 ГБ' },
    memoryGb: 128,
    media: [],
    priceMinor: 75000,
    currency: 'USD',
    onHand: 3,
    reserved: 0,
    soldCount: 0,
    enabled: true,
  }],
);

// Sample foreign models with indicative prices (million UZS) and buyable versions.
type DemoColor = [uz: string, ru: string, hex: string];
const C = {
  black: ['Qora', 'Чёрный', '#1d1d1f'], white: ['Oq', 'Белый', '#f2f2f0'], blue: ['Ko‘k', 'Синий', '#3b5b8c'],
  pink: ['Pushti', 'Розовый', '#f2c6d2'], teal: ['Moviy-yashil', 'Бирюзовый', '#4f9a94'], green: ['Yashil', 'Зелёный', '#5d7c5a'],
  natural: ['Natural titan', 'Натуральный титан', '#bfb6a8'], blackTi: ['Qora titan', 'Чёрный титан', '#3a3a3c'],
  desert: ['Desert titan', 'Пустынный титан', '#c8a98a'], gray: ['Kulrang', 'Серый', '#8e8e93'],
  silver: ['Kumush', 'Серебристый', '#d6d6d8'], navy: ['To‘q ko‘k', 'Тёмно-синий', '#24324f'],
  icy: ['Muzli ko‘k', 'Ледяной синий', '#b9d3e8'], gold: ['Oltin', 'Золотой', '#d8b56b'], orange: ['To‘q sariq', 'Оранжевый', '#e8743b'],
} satisfies Record<string, DemoColor>;
/** [version label, price delta in million UZS] */
const V = {
  apple: [['US · eSIM', 0], ['JP · SIM + eSIM', 0.4], ['HK · 2 SIM', 0.9]],
  samsung: [['Global · Dual SIM', 0], ['Korea · 1 SIM', -0.5]],
  china: [['Global versiya', 0], ['China (CN) ROM', -0.7]],
} as const;
const GLOBAL_DEMO_MODELS: Record<string, Array<[string, DemoColor[], Array<[string, number]>, ReadonlyArray<readonly [string, number]>]>> = {
  Apple: [
    ['iPhone 15', [C.black, C.blue, C.pink], [['128GB', 8.5], ['256GB', 9.8]], V.apple],
    ['iPhone 15 Pro', [C.natural, C.blackTi], [['128GB', 11.5], ['256GB', 12.9], ['512GB', 15.5]], V.apple],
    ['iPhone 16', [C.black, C.white, C.teal], [['128GB', 9.8], ['256GB', 11.2]], V.apple],
    ['iPhone 16 Pro', [C.desert, C.blackTi], [['256GB', 13.9], ['512GB', 16.5]], V.apple],
    ['iPhone 16 Pro Max', [C.desert, C.natural], [['256GB', 15.5], ['512GB', 18.2], ['1TB', 21.0]], V.apple],
  ],
  Samsung: [
    ['Galaxy S24', [C.black, C.gray], [['128GB', 7.8], ['256GB', 8.6]], V.samsung],
    ['Galaxy S24 Ultra', [C.blackTi, C.gray], [['256GB', 12.5], ['512GB', 14.0]], V.samsung],
    ['Galaxy S25', [C.navy, C.icy], [['128GB', 8.9], ['256GB', 9.7]], V.samsung],
    ['Galaxy S25 Ultra', [C.blackTi, C.silver], [['256GB', 13.9], ['512GB', 15.5]], V.samsung],
  ],
  Xiaomi: [
    ['Xiaomi 14T Pro', [C.black, C.blue], [['256GB', 6.9], ['512GB', 7.8]], V.china],
    ['Xiaomi 15', [C.black, C.white, C.green], [['256GB', 7.9], ['512GB', 8.9]], V.china],
    ['Xiaomi 15 Ultra', [C.black, C.white], [['512GB', 12.9], ['1TB', 14.5]], V.china],
  ],
  Honor: [
    ['Honor Magic7 Pro', [C.black, C.gray], [['256GB', 8.4], ['512GB', 9.3]], V.china],
    ['Honor 400', [C.black, C.gold], [['256GB', 4.1], ['512GB', 4.8]], V.china],
  ],
  Realme: [
    ['Realme GT 7 Pro', [C.orange, C.gray], [['256GB', 7.0], ['512GB', 7.9]], V.china],
    ['Realme 14 Pro', [C.white, C.gray], [['256GB', 3.9]], V.china],
  ],
};

const slugify = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const GLOBAL_DEMO_CATALOG = Object.entries(GLOBAL_DEMO_MODELS).flatMap(([brand, models]) =>
  models.map(([name, colors, storages, versions], index) => {
    const id = `demo-global-${slugify(name)}`;
    const variants: ProductVariant[] = colors.flatMap(([colorUz, colorRu, hex]) => storages.flatMap(([storage, price]) =>
      versions.map(([version, delta]) => {
        const memoryGb = storage.endsWith('TB') ? Number.parseInt(storage, 10) * 1024 : Number.parseInt(storage, 10);
        const priceMinor = Math.round((price + delta) * 100_000_000 / 12600 / 100) * 100;
        return {
          id: `${id}-${slugify(colorUz)}-${memoryGb}-${slugify(version)}`,
          productId: id,
          sku: `${id}-${slugify(colorUz)}-${memoryGb}-${slugify(version)}`.toUpperCase().slice(0, 60),
          label: { uz: `${colorUz} · ${storage} · ${version}`, ru: `${colorRu} · ${storage} · ${version}` },
          colorName: { uz: colorUz, ru: colorRu },
          colorHex: hex,
          memoryGb,
          size: version,
          media: [],
          priceMinor,
          oldPriceMinor: Math.round(priceMinor * 1.12 / 100) * 100,
          currency: 'USD',
          onHand: 5,
          reserved: 0,
          soldCount: 0,
          enabled: true,
        } satisfies ProductVariant;
      })));
    const image = (hex: string) => `/api/demo-image/${encodeURIComponent(name)}.svg?c=${encodeURIComponent(hex)}&b=${encodeURIComponent(brand)}`;
    const date = new Date(Date.UTC(2025, 0, index + 1)).toISOString();
    const product: Product = {
      id, sku: id, slug: id, itemNumber: 'DEMO',
      market: 'global',
      title: { uz: name, ru: name },
      description: {
        uz: `${name} — xorijdan buyurtma asosida keltiriladi. Rang, xotira va versiyani (US, JP, Global…) tanlang; yetkazish 10–18 kun.`,
        ru: `${name} — доставка под заказ из-за рубежа. Выберите цвет, память и версию (US, JP, Global…); срок 10–18 дней.`,
      },
      brandId: `brand-${brand.toLowerCase()}`,
      departmentId: 'dept-mobile',
      categoryId: 'cat-mob-phones',
      series: brand,
      condition: 'new',
      isNewArrival: false,
      tags: [],
      searchTokens: buildSearchTokens([brand, name]),
      specs: [],
      gallery: colors.map(([, , hex]) => image(hex)),
      compatibilityMode: 'none',
      compatibleModelIds: [],
      featured: false,
      featuredRank: index,
      published: true,
      archived: false,
      priceFromMinor: Math.min(...variants.map((variant) => variant.priceMinor)),
      oldPriceFromMinor: Math.min(...variants.map((variant) => variant.oldPriceMinor ?? variant.priceMinor)),
      stockSummary: variants.reduce((total, variant) => total + variant.onHand, 0),
      soldCountSummary: 0,
      createdAt: date,
      updatedAt: date,
    };
    return { product, variants };
  }),
);
