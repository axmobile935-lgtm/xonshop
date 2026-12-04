import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ChevronRight, Heart, Package, MapPin, Trophy, Bell, Moon, Sun, Globe, Smartphone, LogIn, Shield } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { api } from '../lib/api';
import { Modal } from '../components/Modal';

export function ProfilePage() {
  const { lang, setLang, t, theme, setTheme, user, isAuthenticated, loginWithTelegramOrMock, selectedModelId, setSelectedModelId, wishes, favorites, addresses, refreshMe, settings, startGuide } = useStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const wishModalOpen = searchParams.get('wishes') === '1';
  const setWishModalOpen = React.useCallback((open: boolean) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (open) next.set('wishes', '1');
      else next.delete('wishes');
      return next;
    }, { replace: true });
  }, [setSearchParams]);
  const [wishInput, setWishInput] = useState('');
  const [wishNote, setWishNote] = useState('');
  const [savingWish, setSavingWish] = useState(false);
  const [panel, setPanel] = useState<'addresses' | 'favorites' | 'contest' | null>(null);
  const [showAllOrders, setShowAllOrders] = useState(false);
  const [loginError, setLoginError] = useState('');
  const closePanel = React.useCallback(() => setPanel(null), []);
  const closeWishes = React.useCallback(() => setWishModalOpen(false), [setWishModalOpen]);
  const addressMut = useMutation({
    mutationFn: async (data: FormData | string) => {
      if (typeof data === 'string') await api.deleteAddress(data);
      else {
        const field = (key: string) => String(data.get(key) ?? '');
        await api.upsertAddress({
          label: field('label'), recipientName: field('name'), phone: field('phone'),
          city: field('city'), addressLine: field('address'), isDefault: addresses.length === 0,
        });
      }
      await refreshMe();
    },
  });
  const contestMut = useMutation({ mutationFn: api.enterContest });
  const contestQuery = useQuery({
    queryKey: ['contest-status', user?.telegramId],
    queryFn: async () => (await api.getMe()).contest,
    enabled: panel === 'contest' && isAuthenticated && Boolean(settings?.contestEnabled),
  });
  const favoriteQuery = useQuery({
    queryKey: ['favorite-products', favorites],
    queryFn: async () => (await Promise.allSettled(favorites.map(api.getProduct)))
      .flatMap((result) => result.status === 'fulfilled' ? [result.value.item] : []),
    enabled: panel === 'favorites' && favorites.length > 0,
  });

  async function login() {
    setLoginError('');
    try {
      await loginWithTelegramOrMock();
    } catch {
      setLoginError(lang === 'ru' ? 'Откройте магазин из меню бота в Telegram.' : 'Do‘konni Telegram bot menyusidan oching.');
    }
  }

  const { data: ordersData } = useQuery({
    queryKey: ['orders'],
    queryFn: api.listOrders,
    enabled: isAuthenticated,
    staleTime: 30_000,
  });
  const { data: modelsData } = useQuery({ queryKey: ['models'], queryFn: api.getModels, staleTime: 60_000 });

  const orders = ordersData?.items || [];
  const models = modelsData?.items || [];
  const selectedModel = models.find((m) => m.id === selectedModelId);
  const isAdmin = user?.role === 'owner' || user?.role === 'admin' || user?.role === 'operator';

  const addWish = async () => {
    if (!wishInput.trim()) return;
    setSavingWish(true);
    try {
      if (!isAuthenticated) await loginWithTelegramOrMock();
      await api.addWish(wishInput.trim(), wishNote.trim() || undefined);
      await refreshMe();
      setWishInput('');
      setWishNote('');
      setWishModalOpen(false);
    } catch {
      alert(lang === 'ru' ? 'Ошибка' : 'Xatolik');
    } finally {
      setSavingWish(false);
    }
  };

  const OrderStatusBadge = ({ status }: { status: string }) => {
    const labels: Record<string, { label: string; cls: string }> = {
      awaiting_quote: { label: t.orders.awaiting_quote, cls: 'text-orange-400 bg-orange-500/10' },
      awaiting_payment: { label: t.orders.awaiting_payment, cls: 'text-yellow-400 bg-yellow-500/10' },
      receipt_submitted: { label: t.orders.receipt_submitted, cls: 'text-blue-400 bg-blue-500/10' },
      confirmed: { label: t.orders.confirmed, cls: 'text-emerald-400 bg-emerald-500/10' },
      preparing: { label: t.orders.preparing, cls: 'text-teal-400 bg-teal-500/10' },
      shipped: { label: t.orders.shipped, cls: 'text-indigo-400 bg-indigo-500/10' },
      ready_pickup: { label: t.orders.ready_pickup, cls: 'text-purple-400 bg-purple-500/10' },
      delivered: { label: t.orders.delivered, cls: 'text-emerald-400 bg-emerald-500/10' },
      cancelled: { label: t.orders.cancelled, cls: 'text-red-400 bg-red-500/10' },
      expired: { label: t.orders.expired, cls: 'text-muted bg-input' },
    };
    const info = labels[status] ?? { label: status, cls: 'text-muted bg-input' };
    return <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border border-current ${info.cls}`}>{info.label}</span>;
  };

  return (
    <div className="flex flex-col gap-5 pb-24 md:pb-8 max-w-lg mx-auto">
      {/* Not-logged-in banner */}
      {!isAuthenticated && (
        <div className="bg-card border border-border/60 rounded-2xl p-5">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-14 h-14 rounded-full bg-input flex items-center justify-center text-2xl">👤</div>
            <div>
              <p className="text-[16px] font-semibold text-text">{t.profile.notLoggedIn}</p>
              <p className="text-[12px] text-muted">{t.profile.guestHint}</p>
            </div>
          </div>
          <button type="button" onClick={() => void login()}
            className="w-full py-3 rounded-xl bg-accent text-white font-semibold text-[15px] flex items-center justify-center gap-2 min-h-[48px]">
            <LogIn className="w-5 h-5" />{t.profile.loginBtn}
          </button>
          {loginError && <p role="alert" className="mt-2 text-sm text-muted">
            {loginError} <a href={`https://t.me/${settings?.botUsername ?? 'axmobile_bot'}`} className="text-accent-bright underline">Telegram</a>
          </p>}
        </div>
      )}

      {/* User card */}
      {isAuthenticated && user && (
        <div className="bg-card border border-border/60 rounded-2xl p-4 flex items-center gap-3">
          {user.photoUrl
            ? <img src={user.photoUrl} alt="avatar" className="w-14 h-14 rounded-full object-cover" />
            : <div className="w-14 h-14 rounded-full bg-input flex items-center justify-center text-2xl">{user.firstName[0]?.toUpperCase()}</div>
          }
          <div className="flex-1 min-w-0">
            <p className="text-[17px] font-bold text-text truncate">{user.firstName} {user.lastName}</p>
            {user.username && <p className="text-[13px] text-muted">@{user.username}</p>}
            {user.role && (
              <span className="text-[11px] font-semibold text-orange-400 bg-orange-500/10 px-2 py-0.5 rounded-full border border-orange-500/20 mt-0.5 inline-block capitalize">
                {user.role}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-3 gap-2.5">
        {[
          { icon: MapPin, label: t.profile.address, action: () => setPanel('addresses'), value: String(addresses.length) },
          { icon: Trophy, label: t.profile.contest, action: () => setPanel('contest'), value: settings?.contestEnabled ? '🎯' : t.profile.noContest },
          { icon: Package, label: t.profile.myOrders, action: () => document.getElementById('my-orders')?.scrollIntoView({ behavior: 'smooth' }), value: String(orders.length) },
        ].map((item) => (
          <button key={item.label} type="button" onClick={item.action}
            className="flex flex-col items-center gap-1 p-3 bg-card border border-border/60 rounded-2xl hover:border-accent/40 transition-colors min-h-[80px] justify-center">
            <item.icon className="w-5 h-5 text-accent-bright" />
            <span className="text-[13px] font-semibold text-text">{item.value || '—'}</span>
            <span className="text-[11px] text-muted">{item.label}</span>
          </button>
        ))}
      </div>

      {/* My section */}
      <div>
        <p className="text-[11px] font-bold text-muted uppercase tracking-widest mb-2">{t.profile.mySection}</p>
        <div className="bg-card border border-border/60 rounded-2xl divide-y divide-border/50">
          {/* My Phone */}
          <div className="flex items-center gap-3 px-4 py-3.5 min-h-[56px]">
            <Smartphone className="w-5 h-5 text-accent-bright flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-medium text-text">{t.profile.myPhone}</p>
              <p className="text-[12px] text-muted truncate">{selectedModel?.name || t.profile.myPhoneUnset}</p>
            </div>
            {selectedModelId && (
              <button type="button" onClick={() => setSelectedModelId(undefined)} className="text-[12px] text-red-400 font-medium min-h-[44px] px-1">✕</button>
            )}
          </div>

          {/* Saved */}
          <button type="button" onClick={() => setPanel('favorites')} className="flex w-full items-center gap-3 px-4 py-3.5 min-h-[56px] text-left">
            <Heart className="w-5 h-5 text-red-400 flex-shrink-0" />
            <div className="flex-1"><p className="text-[13px] font-medium text-text">{t.profile.saved}</p></div>
            <ChevronRight className="w-4 h-4 text-muted" />
          </button>

          {/* Wishes */}
          <button type="button" onClick={() => isAuthenticated ? setWishModalOpen(true) : void login()}
            className="w-full flex items-center gap-3 px-4 py-3.5 min-h-[56px] text-left hover:bg-input/50">
            <Bell className="w-5 h-5 text-purple-400 flex-shrink-0" />
            <div className="flex-1">
              <p className="text-[13px] font-medium text-text">{t.profile.wishes}</p>
              <p className="text-[12px] text-muted">{wishes.length > 0 ? `${wishes.length} ta` : t.profile.emptyList}</p>
            </div>
            <ChevronRight className="w-4 h-4 text-muted" />
          </button>
        </div>
      </div>

      {/* Orders section */}
      <div id="my-orders" className="scroll-mt-24">
          <p className="text-[11px] font-bold text-muted uppercase tracking-widest mb-2">{t.profile.myOrders}</p>
          <div className="flex flex-col gap-2.5">
            {orders.length === 0 && <p className="text-sm text-muted">{t.profile.emptyList}</p>}
            {(showAllOrders ? orders : orders.slice(0, 5)).map((order) => (
              <Link key={order.id} to={`/orders/${order.id}`}
                className="flex items-center justify-between gap-3 p-3.5 bg-card border border-border/60 rounded-2xl hover:border-accent/40 transition-colors min-h-[56px]">
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-text">#{order.publicOrderCode}</p>
                  <p className="text-[12px] text-muted">{new Date(order.createdAt).toLocaleDateString('uz-UZ')}</p>
                </div>
                <OrderStatusBadge status={order.fulfillmentStatus} />
              </Link>
            ))}
            {orders.length > 5 && !showAllOrders && (
              <button type="button" onClick={() => setShowAllOrders(true)} className="text-center text-[13px] text-accent-bright font-medium py-2">
                {lang === 'ru' ? 'Все заказы →' : 'Barcha buyurtmalar →'}
              </button>
            )}
          </div>
        </div>

      {/* Settings */}
      <div>
        <p className="text-[11px] font-bold text-muted uppercase tracking-widest mb-2">{t.profile.settingsSection}</p>
        <div className="bg-card border border-border/60 rounded-2xl divide-y divide-border/50">
          {/* Language */}
          <div className="flex items-center gap-3 px-4 py-3.5 min-h-[52px]">
            <Globe className="w-5 h-5 text-blue-400 flex-shrink-0" />
            <span className="flex-1 text-[13px] font-medium text-text">{t.profile.language}</span>
            <div className="flex gap-1 bg-input rounded-full p-0.5 border border-border">
              {(['uz', 'ru'] as const).map((l) => (
                <button key={l} type="button" onClick={() => setLang(l)}
                  className={`px-3 py-1 rounded-full text-[12px] font-semibold transition-colors min-h-[30px] ${lang === l ? 'bg-accent text-white' : 'text-muted hover:text-text'}`}>
                  {l.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          {/* Theme */}
          <div className="flex items-center gap-3 px-4 py-3.5 min-h-[52px]">
            {theme === 'dark' ? <Moon className="w-5 h-5 text-indigo-400 flex-shrink-0" /> : <Sun className="w-5 h-5 text-yellow-400 flex-shrink-0" />}
            <span className="flex-1 text-[13px] font-medium text-text">{t.profile.theme}</span>
            <div className="flex gap-1 bg-input rounded-full p-0.5 border border-border">
              <button type="button" onClick={() => setTheme('dark')}
                className={`px-3 py-1 rounded-full text-[12px] font-semibold transition-colors min-h-[30px] ${theme === 'dark' ? 'bg-accent text-white' : 'text-muted hover:text-text'}`}>
                {t.profile.dark}
              </button>
              <button type="button" onClick={() => setTheme('light')}
                className={`px-3 py-1 rounded-full text-[12px] font-semibold transition-colors min-h-[30px] ${theme === 'light' ? 'bg-accent text-white' : 'text-muted hover:text-text'}`}>
                {t.profile.light}
              </button>
            </div>
          </div>

          {/* Guide */}
          <button type="button" onClick={startGuide}
            className="w-full flex items-center gap-3 px-4 py-3.5 min-h-[52px] text-left hover:bg-input/50">
            <span className="text-[18px]">📖</span>
            <div className="flex-1">
              <p className="text-[13px] font-medium text-text">{t.profile.guide}</p>
              <p className="text-[12px] text-muted">{t.profile.guideSub}</p>
            </div>
            <ChevronRight className="w-4 h-4 text-muted" />
          </button>

          {/* Admin panel */}
          {isAdmin && (
            <Link to="/admin"
              className="flex items-center gap-3 px-4 py-3.5 min-h-[52px] hover:bg-input/50 text-orange-400">
              <Shield className="w-5 h-5 flex-shrink-0" />
              <span className="text-[13px] font-medium">{t.profile.adminPanel}</span>
              <ChevronRight className="w-4 h-4 ml-auto" />
            </Link>
          )}
        </div>
      </div>

      <Modal open={panel === 'favorites'} onClose={closePanel} title={t.profile.saved}>
        <div className="grid gap-2">
          {favoriteQuery.data?.map((product) => (
            <Link key={product.id} to={`/product/${product.id}`} className="rounded-xl bg-input p-3 text-text">
              {product.title[lang]}
            </Link>
          ))}
          {favoriteQuery.isFetching ? <p className="text-muted">…</p>
            : !favoriteQuery.data?.length && <p className="text-muted">{t.profile.emptyList}</p>}
        </div>
      </Modal>

      <Modal open={panel === 'addresses'} onClose={closePanel} title={t.profile.address}>
        {isAuthenticated ? (
          <div className="grid gap-3">
            {addresses.map((address) => (
              <div key={address.id} className="flex items-center justify-between gap-3 rounded-xl bg-input p-3">
                <div><p>{address.label}</p><p className="text-sm text-muted">{address.city}, {address.addressLine}</p></div>
                <button type="button" disabled={addressMut.isPending} onClick={() => addressMut.mutate(address.id)}
                  className="text-sm text-red-400">{lang === 'ru' ? 'Удалить' : 'O‘chirish'}</button>
              </div>
            ))}
            <form className="grid gap-2" onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              addressMut.mutate(new FormData(form), { onSuccess: () => form.reset() });
            }}>
              {[
                ['label', lang === 'ru' ? 'Название' : 'Manzil nomi'],
                ['name', lang === 'ru' ? 'Получатель' : 'Qabul qiluvchi'],
                ['phone', lang === 'ru' ? 'Телефон' : 'Telefon'],
                ['city', lang === 'ru' ? 'Город' : 'Shahar'],
                ['address', lang === 'ru' ? 'Улица и дом' : 'Ko‘cha va uy'],
              ].map(([name, label]) => (
                <label key={name} className="grid gap-1 text-sm">
                  {label}
                  <input name={name} required type={name === 'phone' ? 'tel' : 'text'} className="rounded-xl border border-border bg-input px-3 py-2" />
                </label>
              ))}
              <button type="submit" disabled={addressMut.isPending} className="rounded-xl bg-accent px-4 py-2 text-white">
                {lang === 'ru' ? 'Сохранить' : 'Saqlash'}
              </button>
              {addressMut.error && <p role="alert" className="text-red-400">{addressMut.error.message}</p>}
            </form>
          </div>
        ) : <p className="text-muted">{t.profile.guestHint}</p>}
      </Modal>

      <Modal open={panel === 'contest'} onClose={closePanel} title={t.profile.contest}>
        {!settings?.contestEnabled ? <p className="text-muted">{t.profile.noContest}</p>
          : !isAuthenticated ? <p className="text-muted">{t.profile.guestHint}</p>
          : (contestMut.data ?? contestQuery.data)?.entered
            ? <p role="status">{lang === 'ru' ? 'Вы участвуете' : 'Tanlovda qatnashyapsiz'}</p>
            : <button type="button" disabled={contestMut.isPending || contestQuery.isFetching} onClick={() => contestMut.mutate()}
                className="rounded-xl bg-accent px-4 py-2 text-white">{lang === 'ru' ? 'Участвовать' : 'Qatnashish'}</button>}
        {contestMut.error && <p role="alert" className="text-red-400">{contestMut.error.message}</p>}
      </Modal>

      {/* Wish modal */}
      <Modal open={wishModalOpen} onClose={closeWishes} title={t.profile.wishes}>
        <div className="flex flex-col gap-3">
          {wishes.map((w) => (
            <div key={w.id} className="flex items-start gap-2 p-3 bg-input rounded-xl">
              <span className="text-lg">🔔</span>
              <div>
                <p className="text-[14px] font-medium text-text">{w.modelName}</p>
                {w.variantNote && <p className="text-[12px] text-muted">{w.variantNote}</p>}
              </div>
            </div>
          ))}
          <input type="text" value={wishInput} onChange={(e) => setWishInput(e.target.value)}
            placeholder={t.profile.wishPlaceholder}
            className="bg-input border border-border rounded-2xl px-4 py-3 text-[14px] text-text placeholder:text-muted focus:outline-none focus:border-accent/60" />
          <button type="button" onClick={addWish} disabled={savingWish || !wishInput.trim()}
            className="py-3 rounded-xl bg-accent text-white font-semibold min-h-[48px] disabled:opacity-50">
            {savingWish ? '...' : t.profile.wishAdd}
          </button>
        </div>
      </Modal>
    </div>
  );
}
