import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { formatUsd } from '@tbot/shared';
import type { Order, ProductWithVariants, PublicStoreSettings } from '@tbot/shared';
import { useStore } from '../context/StoreContext';
import { api } from '../lib/api';
import { openExternalUrl } from '../lib/telegram';
import { AdminCards } from '../components/AdminCards';
import { AdminChannels } from '../components/AdminChannels';
import { Package, TrendingUp, AlertCircle, Users, Bell, ChevronDown, ChevronUp, Download, Eye, X } from 'lucide-react';
import { Link } from 'react-router-dom';

export function AdminPage() {
  const { lang, user, settings } = useStore();
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<'orders' | 'sales' | 'wishes' | 'products' | 'team' | 'channels' | 'cards' | 'settings'>('orders');
  const [orderFilter, setOrderFilter] = useState('all');
  const [editingProduct, setEditingProduct] = useState<ProductWithVariants>();
  const [productFormOpen, setProductFormOpen] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: api.adminDashboard,
    enabled: Boolean(user?.role),
    staleTime: 15_000,
    refetchInterval: 30_000,
  });

  const exportMut = useMutation({
    mutationFn: async () => downloadFile(await api.adminExportOrders(), 'orders-export.csv'),
  });
  const orderActionMut = useMutation({
    mutationFn: ({ orderId, action, ...rest }: { orderId: string; action: string; deliveryFeeMinor?: number; reason?: string }) =>
      api.adminOrderAction(orderId, { action, ...rest }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-dashboard'] }); },
  });

  const refreshProducts = () => Promise.all(['admin-dashboard', 'catalog', 'catalog-page', 'global-brands', 'global-models', 'product'].map(
    (key) => qc.invalidateQueries({ queryKey: [key] }),
  ));

  const deleteProductMut = useMutation({
    mutationFn: (id: string) => api.adminDeleteProduct(id),
    onSuccess: refreshProducts,
  });

  const productCreateMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.adminUpsertProduct(payload),
    onSuccess: () => {
      setProductFormOpen(false);
      qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
      void refreshProducts();
    },
  });

  const { data: categoriesData } = useQuery({ queryKey: ['categories'], queryFn: api.getCategories, staleTime: 60_000 });
  const { data: brandsData } = useQuery({ queryKey: ['brands'], queryFn: api.getBrands, staleTime: 60_000 });

  const isOwner = user?.role === 'owner';
  const canManage = isOwner || user?.role === 'admin';

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4 animate-pulse">
        {[1, 2, 3].map((i) => <div key={i} className="h-24 rounded-2xl bg-card" />)}
      </div>
    );
  }

  if (!data) return <p className="rounded-2xl border border-border bg-card p-4 text-muted">Admin panelini Telegram orqali oching.</p>;
  const { stats, orders, products, wishes, auditLogs } = data;

  const filteredOrders = orderFilter === 'all' ? orders : orders.filter((o) => {
    if (orderFilter === 'pending') return o.fulfillmentStatus === 'receipt_submitted';
    if (orderFilter === 'quote') return o.fulfillmentStatus === 'awaiting_quote';
    return true;
  });

  return (
    <div className="flex flex-col gap-5 pb-10">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[12px] font-semibold text-muted">{user?.role === 'owner' ? 'Do‘kon egasi' : 'Administrator'} · {user?.firstName}</p>
          <h1 className="text-[24px] font-extrabold tracking-tight text-text">Admin panel</h1>
        </div>
        {['owner', 'admin'].includes(user?.role ?? '') && (
          <button type="button" onClick={() => exportMut.mutate()} disabled={exportMut.isPending}
          className="store-control">
          <Download className="w-4 h-4" /> CSV
          </button>
        )}
      </div>

      {exportMut.error && <p role="alert" className="text-red-400">{exportMut.error.message}</p>}
      {orderActionMut.error && <p role="alert" className="text-red-400">{orderActionMut.error.message}</p>}

      {/* Stats */}
      <div className="-mx-3 flex snap-x gap-2.5 overflow-x-auto px-3 pb-1 no-scrollbar md:mx-0 md:grid md:grid-cols-3 md:gap-3 md:overflow-visible md:px-0">
        {[
          { label: 'To‘langan savdo', value: formatUsd(stats.verifiedRevenueMinor), sub: `${new Intl.NumberFormat(lang).format(stats.verifiedRevenueUzs)} so‘m`, icon: TrendingUp, color: 'text-accent-bright' },
          { label: 'Sotilgan mahsulot', value: String(stats.soldUnits), sub: `${stats.paidOrderCount} ta to‘langan buyurtma`, icon: Package, color: 'text-accent-bright' },
          { label: "Jami buyurtmalar", value: String(stats.totalOrders), sub: '', icon: Package, color: 'text-blue-400' },
          { label: 'Chek kutilmoqda', value: String(stats.pendingReviewCount), sub: 'Tasdiqlash kerak', icon: AlertCircle, color: 'text-orange-400' },
          { label: 'Narx kutilmoqda', value: String(stats.awaitingQuoteCount), sub: 'Belgilash kerak', icon: AlertCircle, color: 'text-yellow-400' },
          { label: "Kam qolgan", value: String(stats.lowStockCount), sub: 'ta mahsulot', icon: Package, color: 'text-red-400' },
        ].map((s) => (
          <div key={s.label} className="surface w-[42%] min-w-[150px] shrink-0 snap-start rounded-2xl p-3.5 md:w-auto">
            <div className="flex items-start justify-between mb-1.5">
              <span className="text-[11px] text-muted">{s.label}</span>
              <s.icon className={`w-4 h-4 ${s.color} flex-shrink-0`} />
            </div>
            <p className="text-[22px] font-extrabold tracking-tight text-text">{s.value}</p>
            {s.sub && <p className="text-[11px] text-muted mt-0.5">{s.sub}</p>}
          </div>
        ))}
      </div>

      <nav aria-label="Admin bo‘limlari" className="sticky top-[60px] z-20 -mx-3 flex gap-1 overflow-x-auto bg-[var(--bg)] px-3 py-1.5 backdrop-blur no-scrollbar md:mx-0 md:grid md:grid-cols-4 md:rounded-2xl md:bg-input md:p-1 md:shadow-card">
        {([
          ['orders', 'Buyurtmalar'], ['sales', 'Savdolar'], ['wishes', 'Istaklar'],
          ['products', 'Mahsulotlar'], ['team', 'Adminlar'], ['cards', 'Kartalar'], ['channels', 'Kanallar'], ['settings', 'Sozlamalar'],
        ] as const).filter(([tab]) => (!['team', 'channels', 'cards'].includes(tab) || canManage) && (tab !== 'settings' || isOwner)).map(([tab, label]) => (
          <button key={tab} type="button" onClick={() => setActiveTab(tab)} aria-pressed={activeTab === tab}
            className={`shrink-0 whitespace-nowrap rounded-full px-4 py-2.5 min-h-11 text-[13px] font-bold transition-colors md:rounded-xl md:px-1 ${activeTab === tab ? 'bg-accent text-white shadow-card md:bg-card md:text-accent-bright' : 'bg-input text-muted hover:text-text md:bg-transparent'}`}>
            {label}
          </button>
        ))}
      </nav>

      {activeTab === 'sales' && (
        <section className="grid gap-2">
          {orders.filter((order) => order.paymentStatus === 'paid').map((order) => (
            <article key={order.id} className="flex justify-between gap-3 rounded-2xl border border-border bg-card p-4">
              <div className="min-w-0 break-words">
                <p className="font-bold">{order.publicOrderCode} · {order.recipientName}</p>
                <p className="text-sm text-muted">{order.items.map((item) => `${item.quantity} × ${item.title[lang]}`).join(', ')}</p>
              </div>
              <p className="shrink-0 font-bold text-accent-bright">{formatUsd(order.totalMinor)}</p>
            </article>
          ))}
          {!stats.paidOrderCount && <p className="rounded-2xl border border-border bg-card p-4 text-muted">Hozircha to‘langan buyurtmalar yo‘q.</p>}
        </section>
      )}

      {activeTab === 'wishes' && (
        <section className="grid gap-2">
          {wishes.map((wish) => (
            <article key={`${wish.telegramId}-${wish.id}`} className="flex gap-3 rounded-2xl border border-border bg-card p-4">
              <Bell className="mt-1 size-4 shrink-0 text-accent-bright" />
              <div className="min-w-0 break-words">
                <p className="font-bold">{wish.modelName}</p>
                {wish.variantNote && <p className="text-sm text-text-secondary">{wish.variantNote}</p>}
                <p className="text-xs text-muted">
                  {wish.username ? `@${wish.username}` : wish.name ?? wish.telegramId} · {new Date(wish.createdAt).toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'uz-UZ')}
                </p>
              </div>
            </article>
          ))}
          {!wishes.length && <p className="rounded-2xl border border-border bg-card p-4 text-muted">Mijozlar hali istak yubormagan.</p>}
        </section>
      )}

      {activeTab === 'team' && canManage && <AdminTeam canRemove={isOwner} />}

      {activeTab === 'cards' && canManage && settings && <AdminCards settings={settings} />}

      {activeTab === 'channels' && canManage && <AdminChannels />}

      {/* Orders Tab */}
      {activeTab === 'orders' && (
        <div className="flex flex-col gap-3">
          <div className="flex gap-2 overflow-x-auto no-scrollbar">
            {[
              { key: 'all', label: 'Barchasi' },
              { key: 'pending', label: `Chek kutilmoqda (${stats.pendingReviewCount})` },
              { key: 'quote', label: `Narx kutilmoqda (${stats.awaitingQuoteCount})` },
            ].map((f) => (
              <button key={f.key} type="button" onClick={() => setOrderFilter(f.key)}
                className={`px-3.5 py-2 rounded-full border text-[13px] font-medium whitespace-nowrap min-h-11 shrink-0 ${orderFilter === f.key ? 'border-accent-bright/60 bg-accent/10 text-accent-bright' : 'border-border bg-card text-muted'}`}>
                {f.label}
              </button>
            ))}
          </div>
          {!filteredOrders.length && <p className="rounded-2xl border border-border bg-card p-4 text-muted">Bu ro‘yxatda buyurtma yo‘q.</p>}
          {filteredOrders.map((order) => (
            <AdminOrderCard key={order.id} order={order} onAction={orderActionMut.mutate} pending={orderActionMut.isPending} />
          ))}
        </div>
      )}

      {/* Products Tab */}
      {activeTab === 'products' && (
        <div className="flex flex-col gap-3">
          {canManage && (
            <button type="button" onClick={() => { setEditingProduct(undefined); setProductFormOpen(true); }}
              className="primary-button w-full flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold min-h-[48px]">
              <span className="text-lg leading-none">+</span> Yangi mahsulot qo‘shish
            </button>
          )}
          {productFormOpen && (
            <ProductForm
              key={editingProduct?.id ?? 'new'}
              product={editingProduct}
              categories={categoriesData?.categories || []}
              departments={categoriesData?.departments || []}
              brands={brandsData?.items || []}
              pending={productCreateMut.isPending}
              error={productCreateMut.error?.message}
              onClose={() => setProductFormOpen(false)}
              onSubmit={(payload) => productCreateMut.mutate(payload)}
            />
          )}
          {products.map((p) => (
            <div key={p.id} className="surface flex flex-col gap-2.5 rounded-2xl p-3 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-3">
              <div className="w-14 h-14 rounded-xl overflow-hidden bg-input flex-shrink-0">
                {p.gallery[0] ? <img src={p.gallery[0]} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-xl opacity-20">📦</div>}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                  <span className="text-[11px] text-muted">{p.itemNumber}</span>
                  {p.market === 'global' && <span className="rounded-full bg-accent-soft px-1.5 py-0.5 text-[10px] font-bold text-accent-bright">Xorijiy</span>}
                  {p.variants.length > 1 && <span className="text-[10px] font-semibold text-muted">{p.variants.length} versiya</span>}
                  {!p.published && <span className="text-[10px] font-semibold text-[var(--warning)]">Yashirin</span>}
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full border ${p.stockSummary > 0 ? 'border-emerald-500/30 text-emerald-400 bg-emerald-500/10' : 'border-red-500/30 text-red-400 bg-red-500/10'}`}>
                    {p.stockSummary > 0 ? `${p.stockSummary} ta` : 'Tugagan'}
                  </span>
                </div>
                <p className="text-[13px] font-semibold text-text truncate">{lang === 'ru' ? p.title.ru : p.title.uz}</p>
                <p className="text-[12.5px] font-bold text-text">{formatUsd(p.priceFromMinor)}{p.variants.length > 1 && <span className="font-medium text-muted"> dan</span>}</p>
              </div>
              </div>
              <div className="flex shrink-0 gap-2">
                <Link to={`/product/${p.id}`} aria-label="Ko‘rish" className="rounded-xl border border-border bg-input hover:bg-border/60 text-muted min-h-11 min-w-11 flex items-center justify-center">
                  <Eye className="w-4 h-4" />
                </Link>
                {canManage && <button type="button" className="store-control flex-1 sm:flex-none" onClick={() => { setEditingProduct(p); setProductFormOpen(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Tahrirlash</button>}
                {canManage && (
                  <button type="button" aria-label="O‘chirish" onClick={() => { if (confirm(`${p.title.uz} o'chirilsinmi?`)) deleteProductMut.mutate(p.id); }}
                    className="rounded-xl border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 text-red-400 min-h-11 min-w-11 flex items-center justify-center text-[14px]">
                    🗑
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Settings Tab */}
      {activeTab === 'settings' && (
        <div className="flex flex-col gap-4">
          {isOwner && settings && <SettingsForm settings={settings} />}
          {/* Recent audit logs */}
          <div>
            <p className="text-[12px] font-bold text-muted uppercase tracking-widest mb-2">Oxirgi amallar</p>
            <div className="flex flex-col divide-y divide-border/50 bg-card border border-border/60 rounded-2xl">
              {auditLogs.slice(0, 10).map((log) => (
                <div key={log.id} className="px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-text">{log.action}</span>
                    <span className="text-[11px] text-muted">{new Date(log.createdAt).toLocaleDateString('uz-UZ')}</span>
                  </div>
                  <p className="text-[11px] text-muted mt-0.5 truncate">{log.summary}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AdminTeam({ canRemove }: { canRemove: boolean }) {
  const qc = useQueryClient();
  const team = useQuery({ queryKey: ['admin-team'], queryFn: api.adminTeam });
  const save = useMutation({
    mutationFn: ({ id, add }: { id: string; add: boolean }) => api.adminSetMember(id, add),
    onSuccess: (result) => qc.setQueryData(['admin-team'], result),
  });

  return (
    <section className="surface grid gap-3 rounded-2xl p-4">
      <h2 className="flex items-center gap-2 font-bold"><Users className="size-4 text-accent-bright" /> Do‘kon adminlari</h2>
      <p className="text-sm text-muted">@username yoki Telegram ID kiriting. Username bilan qo‘shish uchun u avval botga /start yuborgan bo‘lishi kerak (ID ni botdagi /id buyrug‘i ko‘rsatadi).</p>
      <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const id = String(new FormData(form).get('telegramId') ?? '').trim().replace(/^https:\/\/t\.me\//, '@');
        save.mutate({ id, add: true }, { onSuccess: () => form.reset() });
      }}>
        <input name="telegramId" aria-label="@username yoki Telegram ID" placeholder="@username yoki 123456789" autoCapitalize="none" autoCorrect="off" required
          className="field min-w-0 flex-1" />
        <button type="submit" disabled={save.isPending} className="primary-button min-h-11 rounded-xl px-4 text-sm font-bold">Admin qilish</button>
      </form>
      {(save.error || team.error) && <p role="alert" className="text-sm text-[var(--danger)]">{(save.error ?? team.error)?.message}</p>}
      {team.data?.team.map((member) => (
        <div key={member.telegramId} className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3 text-sm">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-[13px] font-bold text-accent-bright">{(member.name || member.username || '#').slice(0, 1).toUpperCase()}</span>
            <div className="min-w-0"><p className="truncate font-semibold">{member.name || member.telegramId}</p><p className="truncate text-xs text-muted">{member.username ? `@${member.username} · ` : ''}{member.telegramId}</p></div>
          </div>
          <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-bold ${member.role === 'owner' ? 'bg-gold-soft text-gold' : 'bg-accent-soft text-accent-bright'}`}>{member.role === 'owner' ? 'Egasi' : 'Admin'}</span>
          {canRemove && member.role === 'admin' && (
            <button type="button" disabled={save.isPending} className="min-h-11 w-full rounded-xl bg-red-500/10 px-3 text-[13px] font-semibold text-[var(--danger)] sm:w-auto"
              onClick={() => { if (window.confirm('Admin huquqi olib tashlansinmi?')) save.mutate({ id: member.telegramId, add: false }); }}>
              Olib tashlash
            </button>
          )}
        </div>
      ))}
    </section>
  );
}

function downloadFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function SettingsForm({ settings }: { settings: PublicStoreSettings }) {
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: api.adminUpdateSettings,
    onSuccess: ({ settings: updated }) => {
      qc.setQueryData(['public-settings'], updated);
      qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
    },
  });

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? '').trim();
    save.mutate({
      contactPhone: read('phone'),
      telegramContactUrl: read('telegram'),
      pickupAddress: { uz: read('addressUz'), ru: read('addressRu') },
      pickupMapUrl: read('map'),
      usdToUzsRate: Number(read('rate')),
      contestEnabled: form.has('contest'),
    });
  }

  const fields = [
    { name: 'phone', label: 'Aloqa telefoni', value: settings.contactPhone, type: 'tel' },
    { name: 'telegram', label: 'Telegram havolasi', value: settings.telegramContactUrl, type: 'url' },
    { name: 'addressUz', label: 'Olib ketish manzili (UZ)', value: settings.pickupAddress.uz },
    { name: 'addressRu', label: 'Olib ketish manzili (RU)', value: settings.pickupAddress.ru },
    { name: 'map', label: 'Xarita havolasi', value: settings.pickupMapUrl, type: 'url' },
    { name: 'rate', label: '1 USD kursi (UZS)', value: settings.usdToUzsRate, type: 'number' },
  ];

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2">
      {fields.map(({ name, label, value, type }) => (
        <label key={name} className="grid gap-1 text-sm text-text">
          {label}
          <input name={name} type={type ?? 'text'} defaultValue={value} min={type === 'number' ? 1 : undefined}
            required={['phone', 'telegram', 'addressUz', 'addressRu', 'map', 'rate'].includes(name)}
            className="rounded-xl border border-border bg-input px-3 py-2" />
        </label>
      ))}
      <label className="text-sm text-text"><input name="contest" type="checkbox" defaultChecked={settings.contestEnabled} /> Tanlov</label>
      <button type="submit" disabled={save.isPending} className="rounded-xl bg-accent px-4 py-2 font-semibold text-white">Saqlash</button>
      {save.error && <p role="alert" className="text-red-400">{save.error.message}</p>}
      {save.isSuccess && <p role="status" className="text-accent-bright">Saqlandi</p>}
    </form>
  );
}

type VariantDraft = {
  key: string;
  id?: string;
  sku?: string;
  colorUz: string;
  colorRu: string;
  colorHex: string;
  memory: string;
  version: string;
  price: string;
  oldPrice: string;
  stock: string;
};

const PRESET_COLORS = ['#1c1c1e', '#f5f5f0', '#c9c2b6', '#2f4f6f', '#8fa8c0', '#e8c9a8', '#5b6b5a', '#b11f2c', '#f2d6dc', '#6a2bd9'];

function draftFromVariant(variant?: ProductWithVariants['variants'][number]): VariantDraft {
  return {
    key: variant?.id ?? crypto.randomUUID(),
    id: variant?.id,
    sku: variant?.sku,
    colorUz: variant?.colorName?.uz ?? '',
    colorRu: variant?.colorName?.ru ?? '',
    colorHex: variant?.colorHex ?? '',
    memory: variant?.memoryGb ? String(variant.memoryGb) : '',
    version: variant?.size ?? '',
    price: variant ? String(variant.priceMinor / 100) : '',
    oldPrice: variant?.oldPriceMinor ? String(variant.oldPriceMinor / 100) : '',
    stock: String(variant?.onHand ?? 1),
  };
}

function ProductForm({
  product,
  categories,
  departments,
  brands,
  pending,
  error,
  onClose,
  onSubmit,
}: {
  product?: ProductWithVariants;
  categories: Array<{ id: string; departmentId: string; name: { uz: string; ru: string } }>;
  departments: Array<{ id: string; slug: string; name: { uz: string; ru: string } }>;
  brands: Array<{ id: string; name: string }>;
  pending: boolean;
  error?: string;
  onClose: () => void;
  onSubmit: (payload: Record<string, unknown>) => void;
}) {
  const [market, setMarket] = useState(product?.market ?? 'local');
  const [departmentId, setDepartmentId] = useState(product?.departmentId || departments.find((d) => d.slug === 'mobile')?.id || departments[0]?.id || '');
  const [categoryId, setCategoryId] = useState(product?.categoryId ?? '');
  const [brandId, setBrandId] = useState(product?.brandId || brands[0]?.id || '');
  const [sku, setSku] = useState(product?.sku ?? '');
  const [itemNumber, setItemNumber] = useState(product?.itemNumber ?? '№');
  const [titleUz, setTitleUz] = useState(product?.title.uz ?? '');
  const [titleRu, setTitleRu] = useState(product?.title.ru ?? '');
  const [series, setSeries] = useState(product?.series ?? 'Yangi kelganlar');
  const [gallery, setGallery] = useState<string[]>(product?.gallery ?? []);
  const [galleryInput, setGalleryInput] = useState('');
  const [condition, setCondition] = useState<'new' | 'openbox' | 'used'>(product?.condition ?? 'new');
  const [descriptionUz, setDescriptionUz] = useState(product?.description.uz ?? '');
  const [descriptionRu, setDescriptionRu] = useState(product?.description.ru ?? '');
  const [published, setPublished] = useState(product?.published ?? true);
  const [featured, setFeatured] = useState(product?.featured ?? false);
  const [variants, setVariants] = useState<VariantDraft[]>(
    product?.variants.length ? product.variants.map(draftFromVariant) : [draftFromVariant()],
  );
  const [localError, setLocalError] = useState('');
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => { formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, []);
  const upload = useMutation({
    mutationFn: api.adminUploadProductImage,
    onSuccess: ({ url }) => setGallery((list) => [...list, url].slice(0, 12)),
  });

  const departmentCategories = useMemo(() => categories.filter((item) => item.departmentId === departmentId), [categories, departmentId]);
  const resolvedCategoryId = categoryId || departmentCategories[0]?.id || '';

  const updateVariant = (key: string, patch: Partial<VariantDraft>) =>
    setVariants((list) => list.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  const duplicateVariant = (item: VariantDraft) =>
    setVariants((list) => [...list, { ...item, key: crypto.randomUUID(), id: undefined, sku: undefined }]);

  function fillDemo() {
    const mobile = departments.find(({ slug }) => slug === 'mobile');
    const google = brands.find(({ name }) => name.toLowerCase() === 'google');
    setMarket('global');
    setDepartmentId(mobile?.id ?? '');
    setCategoryId(categories.find(({ id }) => id === 'cat-mob-phones')?.id ?? '');
    setBrandId(google?.id ?? '');
    setSku(`P10P-${Date.now().toString(36).toUpperCase()}`);
    setItemNumber('№500');
    setTitleUz('Google Pixel 10 Pro');
    setTitleRu('Google Pixel 10 Pro');
    setSeries('Pixel 10');
    setDescriptionUz('Original, muhrlangan qutida. Xorijdan buyurtma asosida olib kelinadi.');
    setDescriptionRu('Оригинал в запечатанной коробке. Привозится под заказ.');
    setGallery([new URL('/demo/pixel-porcelain.jpg', window.location.origin).href]);
    setVariants([
      { ...draftFromVariant(), colorUz: 'Obsidian (qora)', colorRu: 'Obsidian (чёрный)', colorHex: '#1c1c1e', memory: '256', version: 'US · eSIM', price: '980', stock: '3' },
      { ...draftFromVariant(), colorUz: 'Obsidian (qora)', colorRu: 'Obsidian (чёрный)', colorHex: '#1c1c1e', memory: '512', version: 'US · eSIM', price: '1090', stock: '2' },
      { ...draftFromVariant(), colorUz: 'Porcelain (oq)', colorRu: 'Porcelain (белый)', colorHex: '#f5f5f0', memory: '256', version: 'JP · SIM + eSIM', price: '1010', stock: '2' },
    ]);
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setLocalError('');
    if (!sku || !titleUz || !titleRu || !resolvedCategoryId || !brandId || !departmentId) return;
    if (!gallery.length) { setLocalError('Kamida bitta rasm qo‘shing.'); return; }
    const combos = new Set<string>();
    const payloadVariants = [];
    for (const [index, item] of variants.entries()) {
      const priceMinor = Math.round(Number(item.price) * 100);
      if (!priceMinor) { setLocalError(`${index + 1}-variant narxini kiriting.`); return; }
      const combo = [item.colorUz.trim().toLowerCase(), item.memory, item.version.trim().toLowerCase()].join('|');
      if (combos.has(combo)) { setLocalError(`${index + 1}-variant boshqasi bilan bir xil (rang, xotira, versiya).`); return; }
      combos.add(combo);
      const memoryLabel = item.memory ? (Number(item.memory) >= 1024 ? `${Number(item.memory) / 1024} TB` : `${item.memory} GB`) : '';
      const labelUz = [item.colorUz.trim(), memoryLabel, item.version.trim()].filter(Boolean).join(' · ') || 'Standart';
      const labelRu = [item.colorRu.trim() || item.colorUz.trim(), memoryLabel, item.version.trim()].filter(Boolean).join(' · ') || 'Стандарт';
      const oldPriceMinor = item.oldPrice ? Math.round(Number(item.oldPrice) * 100) : undefined;
      payloadVariants.push({
        id: item.id,
        sku: item.sku ?? `${sku}-${index + 1}`.slice(0, 60),
        labelUz,
        labelRu,
        colorNameUz: item.colorUz.trim() || undefined,
        colorNameRu: item.colorRu.trim() || undefined,
        colorHex: /^#[0-9a-fA-F]{6}$/.test(item.colorHex) ? item.colorHex : undefined,
        memoryGb: item.memory ? Number(item.memory) : undefined,
        size: item.version.trim() || undefined,
        priceMinor,
        oldPriceMinor: oldPriceMinor && oldPriceMinor > priceMinor ? oldPriceMinor : undefined,
        onHand: Math.max(0, Math.floor(Number(item.stock) || 0)),
      });
    }
    const firstMemory = payloadVariants.find((v) => v.memoryGb)?.memoryGb;
    onSubmit({
      id: product?.id,
      market,
      sku,
      itemNumber,
      titleUz,
      titleRu,
      descriptionUz,
      descriptionRu,
      brandId,
      departmentId,
      categoryId: resolvedCategoryId,
      series,
      condition,
      isNewArrival: condition === 'new',
      featured,
      featuredRank: product?.featuredRank ?? 100,
      published,
      compatibilityMode: product?.compatibilityMode ?? 'none',
      compatibleModelIds: product?.compatibleModelIds ?? [],
      gallery,
      specs: product?.specs ?? (firstMemory ? [{ labelUz: 'Xotira', labelRu: 'Память', value: `${firstMemory} GB` }] : []),
      variants: payloadVariants,
    });
  };

  const label = 'grid gap-1 text-[12px] font-semibold text-muted';

  return (
    <form ref={formRef} onSubmit={submit} className="surface scroll-mt-28 flex flex-col gap-4 rounded-3xl p-4 ring-1 ring-accent/30">
      <div className="flex items-center justify-between">
        <h2 className="text-[17px] font-bold">{product ? 'Mahsulotni tahrirlash' : 'Yangi mahsulot'}</h2>
        <button type="button" onClick={onClose} className="rounded-full p-2 text-muted hover:text-text" aria-label="Yopish"><X className="h-4 w-4" /></button>
      </div>
      {!product && <button type="button" onClick={fillDemo}
        className="self-start rounded-xl bg-accent-soft px-3 py-2 text-[12.5px] font-bold text-accent-bright">Namuna: Pixel 10 Pro (3 versiya)</button>}

      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-input p-1" role="radiogroup" aria-label="Bo‘lim">
        {([['local', 'Katalog'], ['global', 'Xorijiy tovarlar']] as const).map(([value, text]) => (
          <button key={value} type="button" role="radio" aria-checked={market === value} onClick={() => setMarket(value)}
            className={`min-h-11 rounded-xl py-2 text-[13px] font-bold ${market === value ? 'bg-card shadow-card text-text' : 'text-muted'}`}>{text}</button>
        ))}
      </div>

      <fieldset className="grid gap-2.5">
        <legend className="mb-1 text-[13px] font-bold">Asosiy ma’lumot</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className={label}>Nomi (UZ)<input className="field" value={titleUz} onChange={(e) => setTitleUz(e.target.value)} required /></label>
          <label className={label}>Название (RU)<input className="field" value={titleRu} onChange={(e) => setTitleRu(e.target.value)} required /></label>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <label className={label}>SKU<input className="field" value={sku} onChange={(e) => setSku(e.target.value)} required /></label>
          <label className={label}>E’lon №<input className="field" value={itemNumber} onChange={(e) => setItemNumber(e.target.value)} required /></label>
          <label className={`${label} col-span-2 sm:col-span-1`}>Seriya<input className="field" value={series} onChange={(e) => setSeries(e.target.value)} required /></label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className={label}>Bo‘lim
            <select className="field" value={departmentId} onChange={(e) => { setDepartmentId(e.target.value); setCategoryId(''); }}>
              {departments.map((item) => <option key={item.id} value={item.id}>{item.name.uz}</option>)}
            </select>
          </label>
          <label className={label}>Kategoriya
            <select className="field" value={resolvedCategoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {departmentCategories.map((item) => <option key={item.id} value={item.id}>{item.name.uz}</option>)}
            </select>
          </label>
          <label className={label}>Brend
            <select className="field" value={brandId} onChange={(e) => setBrandId(e.target.value)}>
              {brands.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <label className={label}>Holati
            <select className="field" value={condition} onChange={(e) => setCondition(e.target.value as 'new' | 'openbox' | 'used')}>
              <option value="new">Yangi</option><option value="openbox">Openbox</option><option value="used">Ishlatilgan</option>
            </select>
          </label>
        </div>
        <div className="flex flex-wrap gap-4 text-[13px] font-semibold">
          <label className="flex items-center gap-2"><input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} className="size-4 accent-[var(--accent)]" /> Saytda ko‘rinsin</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={featured} onChange={(e) => setFeatured(e.target.checked)} className="size-4 accent-[var(--accent)]" /> Tavsiya etilgan</label>
        </div>
      </fieldset>

      <fieldset className="grid gap-2.5">
        <legend className="mb-1 text-[13px] font-bold">Rasmlar <span className="font-medium text-muted">({gallery.length}/12)</span></legend>
        <div className="flex flex-wrap gap-2">
          {gallery.map((url, index) => (
            <div key={url + index} className="relative">
              <img src={url} alt="" className="size-20 rounded-xl border border-border object-cover" />
              {index === 0 && <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1 text-[9px] font-bold text-white">Asosiy</span>}
              <button type="button" aria-label="Rasmni olib tashlash" onClick={() => setGallery((list) => list.filter((_, i) => i !== index))}
                className="absolute -right-1.5 -top-1.5 grid size-6 place-items-center rounded-full bg-[var(--danger)] text-white"><X className="size-3.5" /></button>
            </div>
          ))}
          <label className="grid size-20 cursor-pointer place-items-center rounded-xl border-2 border-dashed border-border text-center text-[11px] font-semibold text-muted">
            {upload.isPending ? '…' : '+ Yuklash'}
            <input type="file" accept="image/jpeg,image/png" disabled={upload.isPending || gallery.length >= 12} className="sr-only"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (file) upload.mutate(file);
                event.currentTarget.value = '';
              }} />
          </label>
        </div>
        <div className="flex gap-2">
          <input className="field" value={galleryInput} onChange={(e) => setGalleryInput(e.target.value)} placeholder="yoki rasm havolasi (https://…)" inputMode="url" />
          <button type="button" className="store-control shrink-0" disabled={!galleryInput.trim() || gallery.length >= 12}
            onClick={() => { setGallery((list) => [...list, galleryInput.trim()]); setGalleryInput(''); }}>Qo‘shish</button>
        </div>
        {upload.error && <p role="alert" className="text-sm text-[var(--danger)]">{upload.error.message}</p>}
      </fieldset>

      <fieldset className="grid gap-2.5">
        <legend className="mb-1 flex w-full items-center justify-between text-[13px] font-bold">
          Versiyalar ({variants.length})
        </legend>
        <p className="-mt-1 text-[12px] text-muted">Har bir rang + xotira + versiya (masalan “US · eSIM”, “JP · Dual SIM”) alohida narx va soniga ega. Xaridor ularni ketma-ket tanlaydi.</p>
        {variants.map((item, index) => (
          <div key={item.key} className="grid gap-2 rounded-2xl border border-border-subtle bg-card-elevated p-3">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-bold text-accent-bright">#{index + 1}</span>
              <div className="flex gap-1">
                <button type="button" className="min-h-10 rounded-lg px-3 text-[12.5px] font-semibold text-text-secondary hover:bg-input" onClick={() => duplicateVariant(item)}>Nusxa</button>
                {variants.length > 1 && (
                  <button type="button" className="min-h-10 rounded-lg px-3 text-[12.5px] font-semibold text-[var(--danger)] hover:bg-input"
                    onClick={() => setVariants((list) => list.filter((v) => v.key !== item.key))}>O‘chirish</button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className={label}>Rang (UZ)<input className="field" value={item.colorUz} maxLength={40} required={market === 'global'} onChange={(e) => updateVariant(item.key, { colorUz: e.target.value })} placeholder="Qora" /></label>
              <label className={label}>Цвет (RU)<input className="field" value={item.colorRu} maxLength={40} onChange={(e) => updateVariant(item.key, { colorRu: e.target.value })} placeholder="Чёрный" /></label>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {PRESET_COLORS.map((hex) => (
                <button key={hex} type="button" aria-label={hex} aria-pressed={item.colorHex === hex} onClick={() => updateVariant(item.key, { colorHex: hex })}
                  className={`size-9 rounded-full ring-1 ring-black/15 ${item.colorHex === hex ? 'outline outline-2 outline-offset-2 outline-[var(--accent)]' : ''}`} style={{ background: hex }} />
              ))}
              <input type="color" aria-label="Boshqa rang" value={item.colorHex || '#888888'} onChange={(e) => updateVariant(item.key, { colorHex: e.target.value })} className="size-9 cursor-pointer rounded-full border-0 bg-transparent p-0" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className={label}>Xotira
                <select className="field" value={item.memory} required={market === 'global'} onChange={(e) => updateVariant(item.key, { memory: e.target.value })}>
                  <option value="">—</option>
                  {[64, 128, 256, 512, 1024, 2048].map((gb) => <option key={gb} value={gb}>{gb >= 1024 ? `${gb / 1024} TB` : `${gb} GB`}</option>)}
                </select>
              </label>
              <label className={label}>Versiya<input className="field" value={item.version} maxLength={40} list="version-presets" onChange={(e) => updateVariant(item.key, { version: e.target.value })} placeholder="US · eSIM" /></label>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <label className={label}>Narx, $<input className="field" type="number" min="0.01" step="0.01" required value={item.price} onChange={(e) => updateVariant(item.key, { price: e.target.value })} /></label>
              <label className={label}>Eski narx, $<input className="field" type="number" min="0" step="0.01" value={item.oldPrice} onChange={(e) => updateVariant(item.key, { oldPrice: e.target.value })} /></label>
              <label className={`${label} col-span-2 sm:col-span-1`}>Soni<input className="field" type="number" min="0" step="1" required value={item.stock} onChange={(e) => updateVariant(item.key, { stock: e.target.value })} /></label>
            </div>
          </div>
        ))}
        <datalist id="version-presets">
          {['Global', 'US · eSIM', 'US · SIM + eSIM', 'EU · Dual SIM', 'JP · SIM + eSIM', 'HK · Dual SIM', 'CN · Dual SIM', 'UAE', 'KR'].map((v) => <option key={v} value={v} />)}
        </datalist>
        <button type="button" onClick={() => setVariants((list) => [...list, draftFromVariant()])}
          className="rounded-2xl border-2 border-dashed border-border py-3 text-[13px] font-bold text-accent-bright">+ Versiya qo‘shish</button>
      </fieldset>

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-[13px] font-bold">Tavsif</legend>
        <textarea className="field min-h-20" value={descriptionUz} onChange={(e) => setDescriptionUz(e.target.value)} placeholder="Tavsif (UZ)" />
        <textarea className="field min-h-20" value={descriptionRu} onChange={(e) => setDescriptionRu(e.target.value)} placeholder="Описание (RU)" />
      </fieldset>

      {(localError || error) && <p role="alert" className="rounded-xl bg-red-500/10 px-3 py-2 text-[13px] text-[var(--danger)]">{localError || error}</p>}
      <div className="sticky bottom-0 -mx-4 -mb-4 flex gap-2 rounded-b-3xl border-t border-border-subtle bg-card/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <button type="button" onClick={onClose} className="store-control flex-1">Bekor qilish</button>
        <button type="submit" disabled={pending || upload.isPending} className="primary-button min-h-12 flex-[2] rounded-xl px-4 text-sm font-bold disabled:opacity-50">
          {pending ? 'Saqlanmoqda…' : 'Saqlash'}
        </button>
      </div>
    </form>
  );
}

const ORDER_STATUS_LABELS: Record<string, string> = {
  awaiting_quote: '⏳ Yetkazish narxi kutilmoqda',
  awaiting_payment: '💳 To‘lov kutilmoqda',
  receipt_submitted: '🧾 Chek yuborildi',
  confirmed: '✅ Tasdiqlangan',
  preparing: '📦 Tayyorlanmoqda',
  shipped: '🚚 Yo‘lda',
  ready_pickup: '🏬 Olib ketishga tayyor',
  delivered: '🎉 Yetkazildi',
  cancelled: '❌ Bekor qilingan',
  expired: '⌛ Muddati o‘tgan',
};
const DELIVERY_LABELS: Record<string, string> = { pickup: 'Olib ketish', yandex: 'Yandex kuryer', emu: 'EMU pochta', bts: 'BTS' };

function AdminOrderCard({ order, onAction, pending }: {
  order: Order & { buyer?: { firstName: string; username?: string } };
  onAction: (payload: { orderId: string; action: string; deliveryFeeMinor?: number; reason?: string }) => void;
  pending: boolean;
}) {
  const passportMut = useMutation({ mutationFn: () => api.adminPassport(order.id) });
  const { user } = useStore();
  const receiptMut = useMutation({
    mutationFn: async () => {
      const blob = await api.adminReceipt(order.id);
      const extensions: Record<string, string> = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg' };
      downloadFile(blob, `${order.publicOrderCode}.${extensions[blob.type] ?? 'bin'}`);
    },
  });
  const [expanded, setExpanded] = useState(order.fulfillmentStatus === 'receipt_submitted' || order.fulfillmentStatus === 'awaiting_quote');
  const [feeInput, setFeeInput] = useState('');

  const statusColors: Record<string, string> = {
    awaiting_quote: 'text-yellow-400',
    awaiting_payment: 'text-orange-400',
    receipt_submitted: 'text-blue-400',
    confirmed: 'text-emerald-400',
    preparing: 'text-teal-400',
    shipped: 'text-indigo-400',
    ready_pickup: 'text-purple-400',
    delivered: 'text-emerald-400',
    cancelled: 'text-red-400',
    expired: 'text-muted',
  };

  const availableActions = (() => {
    const s = order.fulfillmentStatus;
    const p = order.paymentMethod;
    const actions: Array<{ action: string; label: string; color: string }> = [];
    if (s === 'awaiting_quote') {
      actions.push({ action: 'set_quote', label: 'Narx belgilash', color: 'bg-accent' });
    }
    if (s === 'receipt_submitted') {
      actions.push({ action: 'approve_payment', label: "To'lovni tasdiqlash ✓", color: 'bg-emerald-600' });
      actions.push({ action: 'reject_payment', label: "To'lovni rad etish", color: 'bg-red-600' });
    }
    if (s === 'confirmed') {
      actions.push({ action: 'mark_preparing', label: 'Tayyorlanmoqda ✦', color: 'bg-teal-600' });
      if (order.deliveryType === 'pickup') {
        actions.push({ action: 'mark_ready_pickup', label: 'Tayyor →', color: 'bg-purple-600' });
      } else {
        actions.push({ action: 'mark_shipped', label: "Yo'lda →", color: 'bg-indigo-600' });
      }
      if (p === 'cash') actions.push({ action: 'mark_delivered', label: 'Yetkazildi ✓', color: 'bg-emerald-600' });
    }
    if (s === 'preparing') {
      if (order.deliveryType === 'pickup') actions.push({ action: 'mark_ready_pickup', label: 'Tayyor →', color: 'bg-purple-600' });
      else actions.push({ action: 'mark_shipped', label: "Yo'lda →", color: 'bg-indigo-600' });
    }
    if (s === 'shipped' || s === 'ready_pickup') {
      actions.push({ action: 'mark_delivered', label: 'Yetkazildi ✓', color: 'bg-emerald-600' });
    }
    if (!['delivered', 'cancelled', 'expired'].includes(s)) {
      actions.push({ action: 'cancel_order', label: 'Bekor qilish', color: 'bg-red-700' });
    }
    return actions;
  })();

  const isGlobal = order.items.some((item) => item.market === 'global');

  return (
    <div className="bg-card border border-border/60 rounded-2xl overflow-hidden">
      <button type="button" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}
        className="w-full flex items-start justify-between gap-3 p-4 min-h-[64px] text-left hover:bg-input/40">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[14px] font-bold text-text">#{order.publicOrderCode}</span>
            {isGlobal && <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10.5px] font-bold text-accent-bright">Xorijiy</span>}
          </div>
          <span className={`mt-1 inline-block text-[12px] font-semibold ${statusColors[order.fulfillmentStatus] || 'text-muted'}`}>
            {ORDER_STATUS_LABELS[order.fulfillmentStatus] ?? order.fulfillmentStatus}
          </span>
          <p className="truncate text-[12px] text-muted mt-0.5">{order.recipientName} · {order.phone}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
          <span className="text-[14px] font-bold text-text">{formatUsd(order.totalMinor)}</span>
          {expanded ? <ChevronUp className="w-4 h-4 text-muted" /> : <ChevronDown className="w-4 h-4 text-muted" />}
        </div>
      </button>

      {expanded && (
        <div className="border-t border-border/50 p-4 flex flex-col gap-3">
          {/* Items */}
          {order.items.map((item, i) => (
            <div key={i} className="flex items-start justify-between gap-3 text-[13px]">
              <span className="min-w-0 text-muted">×{item.quantity} {item.title?.uz ?? ''}{item.variantLabel?.uz ? <span className="block text-[11.5px]">{item.variantLabel.uz}</span> : null}</span>
              <span className="shrink-0 text-text font-medium">{formatUsd(item.lineTotalMinor)}</span>
            </div>
          ))}

          {isGlobal && (user?.role === 'owner' || user?.role === 'admin') && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-accent-soft/60 p-2.5">
              <button type="button" disabled={passportMut.isPending} className="min-h-10 rounded-lg bg-card px-3 text-[12.5px] font-semibold"
                onClick={() => passportMut.data ? passportMut.reset() : passportMut.mutate()}>
                {passportMut.data ? 'Pasportni yashirish' : 'Pasportni ko‘rish'}
              </button>
              {passportMut.data && <span className="text-sm font-semibold">{passportMut.data.passport}</span>}
              {passportMut.error && <p role="alert" className="text-xs text-[var(--danger)]">{passportMut.error.message}</p>}
            </div>
          )}

          {/* Info */}
          <div className="text-[12.5px] text-muted flex flex-col gap-1 break-words">
            {order.buyer?.username && (
              <button type="button" onClick={() => openExternalUrl(`https://t.me/${order.buyer!.username}`)}
                className="min-h-10 self-start font-semibold text-accent-bright underline">👤 {order.buyer.firstName} (@{order.buyer.username})</button>
            )}
            <a href={`tel:${order.phone}`} className="font-semibold text-accent-bright">📞 {order.phone}</a>
            <span>📦 {DELIVERY_LABELS[order.deliveryType] ?? order.deliveryType} · 💳 {order.paymentMethod === 'cash' ? 'Naqd' : 'Karta'}</span>
            {order.deliveryAddress && <span>📍 {order.deliveryAddress}</span>}
            {order.deliveryBranch && <span>📮 {order.deliveryBranch}, {order.deliveryRegion}</span>}
            <span>🕐 {new Date(order.createdAt).toLocaleString('uz-UZ')}</span>
            {order.receiptKey && (
              <button type="button" disabled={receiptMut.isPending} onClick={() => receiptMut.mutate()}
                className="self-start text-blue-400 underline">Chekni yuklash</button>
            )}
          </div>

          {receiptMut.error && <p role="alert" className="text-red-400">{receiptMut.error.message}</p>}

          {/* Quote fee input */}
          {order.fulfillmentStatus === 'awaiting_quote' && (
            <div className="flex gap-2">
              <input type="number" min={0} inputMode="numeric" value={feeInput} onChange={(e) => setFeeInput(e.target.value)}
                placeholder="Yetkazish narxi (sent, masalan 500 = $5)"
                className="field flex-1 text-text placeholder:text-muted focus:outline-none focus:border-accent/60" />
            </div>
          )}

          {/* Action buttons */}
          <div className="grid grid-cols-2 gap-2">
            {availableActions.map((a, index) => (
              <button key={a.action} type="button" disabled={pending}
                onClick={() => onAction({
                  orderId: order.id,
                  action: a.action,
                  deliveryFeeMinor: a.action === 'set_quote' ? Number(feeInput) || 0 : undefined,
                })}
                className={`${availableActions.length % 2 === 1 && index === availableActions.length - 1 ? 'col-span-2' : ''} px-3 py-2 rounded-xl ${a.color} text-white text-[13px] font-semibold disabled:opacity-50 min-h-12 hover:opacity-90`}>
                {a.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
