import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { formatUsd } from '@tbot/shared';
import type { Order, PublicStoreSettings } from '@tbot/shared';
import { useStore } from '../context/StoreContext';
import { api } from '../lib/api';
import { Package, TrendingUp, AlertCircle, Users, Bell, ChevronDown, ChevronUp, Download, Eye, X } from 'lucide-react';
import { Link } from 'react-router-dom';

export function AdminPage() {
  const { lang, user, settings } = useStore();
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<'orders' | 'sales' | 'wishes' | 'products' | 'team' | 'settings'>('orders');
  const [orderFilter, setOrderFilter] = useState('all');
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

  const deleteProductMut = useMutation({
    mutationFn: (id: string) => api.adminDeleteProduct(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-dashboard'] }); },
  });

  const productCreateMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.adminUpsertProduct(payload),
    onSuccess: () => {
      setProductFormOpen(false);
      qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
      qc.invalidateQueries({ queryKey: ['catalog'] });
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
      <div className="flex items-center justify-between">
        <h1 className="text-[24px] font-bold tracking-tight text-text">Admin panel</h1>
        {['owner', 'admin'].includes(user?.role ?? '') && (
          <button type="button" onClick={() => exportMut.mutate()} disabled={exportMut.isPending}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-card text-[13px] font-medium text-text hover:bg-input min-h-[40px]">
          <Download className="w-4 h-4" /> CSV
          </button>
        )}
      </div>

      {exportMut.error && <p role="alert" className="text-red-400">{exportMut.error.message}</p>}
      {orderActionMut.error && <p role="alert" className="text-red-400">{orderActionMut.error.message}</p>}

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        {[
          { label: 'To‘langan savdo', value: formatUsd(stats.verifiedRevenueMinor), sub: `${new Intl.NumberFormat(lang).format(stats.verifiedRevenueUzs)} so‘m`, icon: TrendingUp, color: 'text-accent-bright' },
          { label: 'Sotilgan mahsulot', value: String(stats.soldUnits), sub: `${stats.paidOrderCount} ta to‘langan buyurtma`, icon: Package, color: 'text-accent-bright' },
          { label: "Jami buyurtmalar", value: String(stats.totalOrders), sub: '', icon: Package, color: 'text-blue-400' },
          { label: 'Chek kutilmoqda', value: String(stats.pendingReviewCount), sub: 'Tasdiqlash kerak', icon: AlertCircle, color: 'text-orange-400' },
          { label: 'Narx kutilmoqda', value: String(stats.awaitingQuoteCount), sub: 'Belgilash kerak', icon: AlertCircle, color: 'text-yellow-400' },
          { label: "Kam qolgan", value: String(stats.lowStockCount), sub: 'ta mahsulot', icon: Package, color: 'text-red-400' },
        ].map((s) => (
          <div key={s.label} className="bg-card border border-border border-t-2 border-t-accent rounded-2xl p-3.5">
            <div className="flex items-start justify-between mb-1.5">
              <span className="text-[11px] text-muted">{s.label}</span>
              <s.icon className={`w-4 h-4 ${s.color} flex-shrink-0`} />
            </div>
            <p className="text-[22px] font-bold text-text">{s.value}</p>
            {s.sub && <p className="text-[11px] text-muted mt-0.5">{s.sub}</p>}
          </div>
        ))}
      </div>

      <nav aria-label="Admin bo‘limlari" className="grid grid-cols-3 gap-1.5 rounded-2xl border border-border bg-input p-1.5">
        {([
          ['orders', 'Buyurtmalar'], ['sales', 'Savdolar'], ['wishes', 'Istaklar'],
          ['products', 'Mahsulotlar'], ['team', 'Adminlar'], ['settings', 'Sozlamalar'],
        ] as const).filter(([tab]) => (tab !== 'team' || canManage) && (tab !== 'settings' || isOwner)).map(([tab, label]) => (
          <button key={tab} type="button" onClick={() => setActiveTab(tab)} aria-pressed={activeTab === tab}
            className={`rounded-xl px-1 py-2.5 min-h-11 text-[13px] font-bold ${activeTab === tab ? 'primary-button' : 'text-text hover:bg-card'}`}>
            {label}
          </button>
        ))}
      </nav>

      {activeTab === 'sales' && (
        <section className="grid gap-2">
          {orders.filter((order) => order.paymentStatus === 'paid').map((order) => (
            <article key={order.id} className="flex justify-between gap-4 rounded-2xl border border-border bg-card p-4">
              <div>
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
                className={`px-3.5 py-1.5 rounded-full border text-[13px] font-medium whitespace-nowrap min-h-[36px] ${orderFilter === f.key ? 'border-accent-bright/60 bg-accent/10 text-accent-bright' : 'border-border bg-card text-muted'}`}>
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
            <button type="button" onClick={() => setProductFormOpen(true)}
              className="w-full flex items-center justify-center gap-2 rounded-2xl bg-accent px-4 py-3 text-sm font-bold text-white min-h-[48px]">
              <span className="text-lg leading-none">+</span> Yangi mahsulot qo‘shish
            </button>
          )}
          {products.map((p) => (
            <div key={p.id} className="flex items-center gap-3 p-3.5 bg-card border border-border/60 rounded-2xl">
              <div className="w-12 h-12 rounded-xl overflow-hidden bg-input flex-shrink-0">
                {p.gallery[0] ? <img src={p.gallery[0]} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-xl opacity-20">📦</div>}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 mb-0.5">
                  <span className="text-[11px] text-muted">{p.itemNumber}</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full border ${p.stockSummary > 0 ? 'border-emerald-500/30 text-emerald-400 bg-emerald-500/10' : 'border-red-500/30 text-red-400 bg-red-500/10'}`}>
                    {p.stockSummary > 0 ? `${p.stockSummary} ta` : 'Tugagan'}
                  </span>
                </div>
                <p className="text-[13px] font-semibold text-text truncate">{lang === 'ru' ? p.title.ru : p.title.uz}</p>
                <p className="text-[12px] text-muted">{formatUsd(p.priceFromMinor)}</p>
              </div>
              <div className="flex gap-2">
                <Link to={`/product/${p.id}`} className="p-2 rounded-lg border border-border bg-input hover:bg-border/60 text-muted min-h-[36px] min-w-[36px] flex items-center justify-center">
                  <Eye className="w-4 h-4" />
                </Link>
                {canManage && (
                  <button type="button" onClick={() => { if (confirm(`${p.title.uz} o'chirilsinmi?`)) deleteProductMut.mutate(p.id); }}
                    className="p-2 rounded-lg border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 text-red-400 min-h-[36px] min-w-[36px] flex items-center justify-center text-[14px]">
                    🗑
                  </button>
                )}
              </div>
            </div>
          ))}
          {productFormOpen && (
            <ProductForm
              categories={categoriesData?.categories || []}
              departments={categoriesData?.departments || []}
              brands={brandsData?.items || []}
              pending={productCreateMut.isPending}
              error={productCreateMut.error instanceof Error ? productCreateMut.error.message : undefined}
              onClose={() => setProductFormOpen(false)}
              onSubmit={(payload) => productCreateMut.mutate(payload)}
            />
          )}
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
    <section className="grid gap-3 rounded-2xl border border-border bg-card p-4">
      <h2 className="flex items-center gap-2 font-bold"><Users className="size-4 text-accent-bright" /> Do‘kon adminlari</h2>
      <p className="text-sm text-muted">Yangi admin botga /id yuborib ID sini oladi. Buyurtma xabarlarini olish uchun botga /start yuborishi kerak.</p>
      <form className="flex gap-2" onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const id = String(new FormData(form).get('telegramId') ?? '').trim();
        save.mutate({ id, add: true }, { onSuccess: () => form.reset() });
      }}>
        <input name="telegramId" aria-label="Telegram ID" placeholder="Telegram ID" inputMode="numeric" pattern="[1-9][0-9]{0,15}" required
          className="min-w-0 flex-1 rounded-xl border border-border bg-input px-3 py-2" />
        <button type="submit" disabled={save.isPending} className="primary-button rounded-xl px-3 text-sm font-bold">Qo‘shish</button>
      </form>
      {(save.error || team.error) && <p role="alert" className="text-sm text-[var(--danger)]">{(save.error ?? team.error)?.message}</p>}
      {team.data?.team.map((member) => (
        <div key={member.telegramId} className="flex items-center justify-between gap-2 border-t border-border pt-2 text-sm">
          <div><p className="font-semibold">{member.name || member.telegramId}</p><p className="text-xs text-muted">{member.telegramId}</p></div>
          <span className="text-accent-bright">{member.role === 'owner' ? 'Egasi' : 'Admin'}</span>
          {canRemove && member.role === 'admin' && (
            <button type="button" disabled={save.isPending} className="text-[var(--danger)]"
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
  const card = settings.paymentCards[0];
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
    const number = read('cardNumber').replace(/\s+/g, '');
    const cardEnabled = form.has('cardEnabled');
    const network = read('network');
    if (network !== 'UZCARD' && network !== 'HUMO' && network !== 'VISA' && network !== 'MASTERCARD') return;
    if (cardEnabled && (!/^\d{16}$/.test(number) || /^0+$/.test(number) || !read('cardHolder'))) {
      window.alert('Faol karta uchun haqiqiy 16 xonali raqam va egasini kiriting.');
      return;
    }
    save.mutate({
      contactPhone: read('phone'),
      telegramContactUrl: read('telegram'),
      pickupAddress: { uz: read('addressUz'), ru: read('addressRu') },
      pickupMapUrl: read('map'),
      usdToUzsRate: Number(read('rate')),
      contestEnabled: form.has('contest'),
      paymentCardsEnabled: cardEnabled,
      paymentCards: [{
        id: card?.id ?? 'store-card',
        provider: read('bank'),
        network,
        currencyLabel: "so'm",
        cardNumberMaskedOrConfigured: read('cardNumber'),
        holderName: read('cardHolder'),
        enabled: cardEnabled,
      }, ...settings.paymentCards.slice(1)],
    });
  }

  const fields = [
    { name: 'phone', label: 'Aloqa telefoni', value: settings.contactPhone, type: 'tel' },
    { name: 'telegram', label: 'Telegram havolasi', value: settings.telegramContactUrl, type: 'url' },
    { name: 'addressUz', label: 'Olib ketish manzili (UZ)', value: settings.pickupAddress.uz },
    { name: 'addressRu', label: 'Olib ketish manzili (RU)', value: settings.pickupAddress.ru },
    { name: 'map', label: 'Xarita havolasi', value: settings.pickupMapUrl, type: 'url' },
    { name: 'rate', label: '1 USD kursi (UZS)', value: settings.usdToUzsRate, type: 'number' },
    { name: 'bank', label: 'Bank', value: card?.provider },
    { name: 'cardNumber', label: 'Karta raqami', value: card?.id === 'demo-card-1' && card.holderName === 'DEMO MERCHANT' ? '' : card?.cardNumberMaskedOrConfigured },
    { name: 'cardHolder', label: 'Karta egasi', value: card?.holderName === 'DEMO MERCHANT' ? '' : card?.holderName },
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
      <label className="grid gap-1 text-sm text-text">
        Karta turi
        <select name="network" defaultValue={card?.network ?? 'HUMO'} className="rounded-xl border border-border bg-input px-3 py-2">
          {['HUMO', 'UZCARD', 'VISA', 'MASTERCARD'].map((network) => <option key={network}>{network}</option>)}
        </select>
      </label>
      <label className="text-sm text-text"><input name="cardEnabled" type="checkbox" defaultChecked={settings.paymentCardsEnabled} /> Karta to‘lovi</label>
      <label className="text-sm text-text"><input name="contest" type="checkbox" defaultChecked={settings.contestEnabled} /> Tanlov</label>
      <button type="submit" disabled={save.isPending} className="rounded-xl bg-accent px-4 py-2 font-semibold text-white">Saqlash</button>
      {save.error && <p role="alert" className="text-red-400">{save.error.message}</p>}
      {save.isSuccess && <p role="status" className="text-accent-bright">Saqlandi</p>}
    </form>
  );
}

function ProductForm({
  categories,
  departments,
  brands,
  pending,
  error,
  onClose,
  onSubmit,
}: {
  categories: Array<{ id: string; departmentId: string; name: { uz: string; ru: string } }>;
  departments: Array<{ id: string; slug: string; name: { uz: string; ru: string } }>;
  brands: Array<{ id: string; name: string }>;
  pending: boolean;
  error?: string;
  onClose: () => void;
  onSubmit: (payload: Record<string, unknown>) => void;
}) {
  const [departmentId, setDepartmentId] = useState(departments.find((d) => d.slug === 'mobile')?.id || departments[0]?.id || '');
  const [categoryId, setCategoryId] = useState('');
  const [brandId, setBrandId] = useState(brands[0]?.id || '');
  const [sku, setSku] = useState('');
  const [itemNumber, setItemNumber] = useState('№');
  const [titleUz, setTitleUz] = useState('');
  const [titleRu, setTitleRu] = useState('');
  const [series, setSeries] = useState('Yangi kelganlar');
  const [price, setPrice] = useState('');
  const [stock, setStock] = useState('1');
  const [gallery, setGallery] = useState('');
  const [memory, setMemory] = useState('');
  const upload = useMutation({
    mutationFn: api.adminUploadProductImage,
    onSuccess: ({ url }) => setGallery(url),
  });

  function fillDemo() {
    const mobile = departments.find(({ slug }) => slug === 'mobile');
    const google = brands.find(({ name }) => name.toLowerCase() === 'google');
    setDepartmentId(mobile?.id ?? '');
    setCategoryId(categories.find(({ id }) => id === 'cat-mob-phones')?.id ?? '');
    setBrandId(google?.id ?? '');
    setSku(`DEMO-P9P-${Date.now().toString(36).toUpperCase()}`);
    setItemNumber('DEMO');
    setTitleUz('Google Pixel 9 Pro (128 GB) · Demo');
    setTitleRu('Google Pixel 9 Pro (128 ГБ) · Демо');
    setDescriptionUz('Demo telefon. 6,3 dyuymli ekran, 128 GB xotira va Google Tensor G4 protsessori.');
    setDescriptionRu('Демо-телефон. Экран 6,3 дюйма, память 128 ГБ и процессор Google Tensor G4.');
    setMemory('128');
    setSeries('Pixel 9');
    setPrice('750');
    setStock('3');
    setGallery(new URL('/demo/pixel-9.jpg', window.location.origin).href);
  }
  const [condition, setCondition] = useState<'new' | 'openbox' | 'used'>('new');
  const [descriptionUz, setDescriptionUz] = useState('');
  const [descriptionRu, setDescriptionRu] = useState('');

  const departmentCategories = useMemo(() => categories.filter((item) => item.departmentId === departmentId), [categories, departmentId]);
  const resolvedCategoryId = categoryId || departmentCategories[0]?.id || '';

  const inputClass = 'w-full rounded-xl border border-border bg-input px-3 py-2.5 text-sm text-text outline-none focus:border-accent';
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const priceMinor = Math.round(Number(price) * 100);
    const onHand = Math.max(0, Math.floor(Number(stock)));
    if (!sku || !titleUz || !titleRu || !priceMinor || !resolvedCategoryId || !brandId || !departmentId) return;
    onSubmit({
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
      featured: false,
      featuredRank: 100,
      published: true,
      compatibilityMode: 'none',
      compatibleModelIds: [],
      gallery: [gallery],
      specs: memory ? [{ labelUz: 'Xotira', labelRu: 'Память', value: `${memory} GB` }] : [],
      variant: {
        sku,
        labelUz: 'Standart',
        labelRu: 'Стандарт',
        memoryGb: memory ? Number(memory) : undefined,
        priceMinor,
        onHand,
      },
    });
  };

  return (
    <form onSubmit={submit} className="rounded-3xl border border-accent/40 bg-card p-4 shadow-lg flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-text">Yangi mahsulot</h2>
        <button type="button" onClick={onClose} className="rounded-full p-2 text-muted hover:text-text" aria-label="Yopish"><X className="h-4 w-4" /></button>
      </div>
      <button type="button" onClick={fillDemo} disabled={upload.isPending}
        className="self-start rounded-xl border border-border bg-input px-3 py-2 text-sm font-semibold text-accent-bright">Pixel 9 Pro demo ma’lumotlarini to‘ldirish</button>
      <div className="grid grid-cols-2 gap-2">
        <input className={inputClass} value={sku} onChange={(e) => setSku(e.target.value)} placeholder="SKU" required />
        <input className={inputClass} value={itemNumber} onChange={(e) => setItemNumber(e.target.value)} placeholder="№312" required />
      </div>
      <input className={inputClass} value={titleUz} onChange={(e) => setTitleUz(e.target.value)} placeholder="Nomi (UZ)" required />
      <input className={inputClass} value={titleRu} onChange={(e) => setTitleRu(e.target.value)} placeholder="Название (RU)" required />
      <div className="grid grid-cols-2 gap-2">
        <select className={inputClass} value={departmentId} onChange={(e) => { setDepartmentId(e.target.value); setCategoryId(''); }}>
          {departments.map((item) => <option key={item.id} value={item.id}>{item.name.uz}</option>)}
        </select>
        <select className={inputClass} value={resolvedCategoryId} onChange={(e) => setCategoryId(e.target.value)}>
          {departmentCategories.map((item) => <option key={item.id} value={item.id}>{item.name.uz}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <select className={inputClass} value={brandId} onChange={(e) => setBrandId(e.target.value)}>
          {brands.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <select className={inputClass} value={condition} onChange={(e) => setCondition(e.target.value as 'new' | 'openbox' | 'used')}>
          <option value="new">Yangi</option><option value="openbox">Openbox</option><option value="used">Ishlatilgan</option>
        </select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <input className={inputClass} value={series} onChange={(e) => setSeries(e.target.value)} placeholder="Seriya" required />
        <input className={inputClass} type="number" min="0.01" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Narx, USD" required />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <input className={inputClass} type="number" min="0" step="1" value={stock} onChange={(e) => setStock(e.target.value)} placeholder="Ombor soni" required />
        <input className={inputClass} type="number" min="1" max="32768" step="1" value={memory} onChange={(e) => setMemory(e.target.value)} placeholder="Xotira, GB" />
      </div>
      <label className="grid gap-1 text-sm font-semibold text-text">
        Rasm yuklash (JPG yoki PNG, 5 MB gacha)
        <input type="file" accept="image/jpeg,image/png" disabled={upload.isPending} className={inputClass}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (file) upload.mutate(file);
            event.currentTarget.value = '';
          }} />
      </label>
      {upload.isPending && <p role="status" className="text-sm text-muted">Rasm yuklanmoqda…</p>}
      {upload.error && <p role="alert" className="text-sm text-[var(--danger)]">{upload.error.message}</p>}
      <input className={inputClass} value={gallery} onChange={(e) => setGallery(e.target.value)} placeholder="Rasm URL" type="url" required />
      {gallery && <img src={gallery} alt="Mahsulot rasmi ko‘rinishi" className="h-24 w-24 rounded-xl border border-border object-cover" />}
      <textarea className={`${inputClass} min-h-20`} value={descriptionUz} onChange={(e) => setDescriptionUz(e.target.value)} placeholder="Tavsif (UZ)" />
      <textarea className={`${inputClass} min-h-20`} value={descriptionRu} onChange={(e) => setDescriptionRu(e.target.value)} placeholder="Описание (RU)" />
      {error && <p className="rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-400">{error}</p>}
      <button type="submit" disabled={pending || upload.isPending} className="rounded-xl bg-accent px-4 py-3 text-sm font-bold text-white disabled:opacity-50 min-h-12">
        {pending ? 'Saqlanmoqda…' : 'Mahsulotni saqlash'}
      </button>
    </form>
  );
}

function AdminOrderCard({ order, onAction, pending }: {
  order: Order;
  onAction: (payload: { orderId: string; action: string; deliveryFeeMinor?: number; reason?: string }) => void;
  pending: boolean;
}) {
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

  return (
    <div className="bg-card border border-border/60 rounded-2xl overflow-hidden">
      <button type="button" onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between gap-3 p-4 min-h-[60px] text-left hover:bg-input/40">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[14px] font-bold text-text">#{order.publicOrderCode}</span>
            <span className={`text-[11px] font-semibold ${statusColors[order.fulfillmentStatus] || 'text-muted'}`}>
              {order.fulfillmentStatus.replace(/_/g, ' ')}
            </span>
          </div>
          <p className="text-[12px] text-muted mt-0.5">{order.recipientName} · {order.phone}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[14px] font-bold text-text">{formatUsd(order.totalMinor)}</span>
          {expanded ? <ChevronUp className="w-4 h-4 text-muted" /> : <ChevronDown className="w-4 h-4 text-muted" />}
        </div>
      </button>

      {expanded && (
        <div className="border-t border-border/50 p-4 flex flex-col gap-3">
          {/* Items */}
          {order.items.map((item, i) => (
            <div key={i} className="flex items-center justify-between gap-2 text-[13px]">
              <span className="text-muted">×{item.quantity} {item.title?.uz ?? ''}</span>
              <span className="text-text font-medium">{formatUsd(item.lineTotalMinor)}</span>
            </div>
          ))}

          {/* Info */}
          <div className="text-[12px] text-muted flex flex-col gap-1">
            <span>📦 {order.deliveryType} · 💳 {order.paymentMethod}</span>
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
              <input type="number" min={0} value={feeInput} onChange={(e) => setFeeInput(e.target.value)}
                placeholder="Yetkazish narxi (sent, masalan 500 = $5)"
                className="flex-1 bg-input border border-border rounded-xl px-3 py-2 text-[13px] text-text placeholder:text-muted focus:outline-none focus:border-accent/60" />
            </div>
          )}

          {/* Action buttons */}
          <div className="flex flex-wrap gap-2">
            {availableActions.map((a) => (
              <button key={a.action} type="button" disabled={pending}
                onClick={() => onAction({
                  orderId: order.id,
                  action: a.action,
                  deliveryFeeMinor: a.action === 'set_quote' ? Number(feeInput) || 0 : undefined,
                })}
                className={`px-4 py-2 rounded-xl ${a.color} text-white text-[13px] font-semibold disabled:opacity-50 min-h-[40px] hover:opacity-90`}>
                {a.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
