import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { formatUsd, formatUzs } from '@tbot/shared';
import { useStore } from '../context/StoreContext';
import { api } from '../lib/api';
import { PaymentStep, activePaymentCards } from '../components/PaymentStep';
import { useCartProducts } from '../lib/useCartProducts';
import type { CartItem, Order } from '@tbot/shared';

type Step = 'form' | 'payment';

const UZ_REGIONS = ['Toshkent', 'Samarqand', 'Buxoro', 'Namangan', 'Andijon', 'Farg\'ona', 'Qashqadaryo', 'Sirdaryo', 'Jizzax', 'Navoiy', 'Surxondaryo', 'Xorazm', 'Qoraqalpog\'iston'];

export function CheckoutPage() {
  const { lang, t, cart, clearCart, settings, user, isAuthenticated, loginWithTelegramOrMock } = useStore();
  const navigate = useNavigate();
  const directItem = (useLocation().state as { directItem?: CartItem } | null)?.directItem;
  const checkoutItems = directItem ? [directItem] : cart;

  const [step, setStep] = useState<Step>('form');
  const [order, setOrder] = useState<Order | null>(null);

  // Form state
  const [recipientName, setRecipientName] = useState('');
  const [passport, setPassport] = useState('');
  const [phone, setPhone] = useState('+998');
  const [deliveryType, setDeliveryType] = useState<'yandex' | 'pickup' | 'emu' | 'bts'>('pickup');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryRegion, setDeliveryRegion] = useState('');
  const [deliveryBranch, setDeliveryBranch] = useState('');
  const [preferredPayment, setPaymentMethod] = useState<'card' | 'cash'>('card');
  const orderAttempt = useRef<{ payload: string; key: string }>();
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [langChoice, setLangChoice] = useState<'uz' | 'ru'>(lang);

  // Start from the phone number and name Telegram already gave us.
  useEffect(() => {
    if (!user) return;
    const known = user.phone;
    if (known && /^\+998\d{9}$/.test(known)) setPhone((value) => (value === '+998' ? known : value));
    setRecipientName((value) => value || [user.firstName, user.lastName].filter(Boolean).join(' '));
  }, [user]);

  const { enrichedCart, loadingCart } = useCartProducts(checkoutItems);
  const isGlobal = enrichedCart.some(({ product }) => product.market === 'global');
  const unavailableItems = checkoutItems.filter((item) => !enrichedCart.some(({ variantId }) => variantId === item.variantId));

  const subtotalMinor = enrichedCart.reduce((s, i) => s + (i.variant!.priceMinor * i.quantity), 0);
  const deliveryCfg = settings?.deliveryOptions[deliveryType];
  const deliveryFeeMinor = deliveryCfg?.feeManualQuote ? 0 : (deliveryCfg?.baseFeeMinor ?? 0);
  const deliveryFeePending = deliveryCfg?.feeManualQuote ?? false;
  const totalMinor = subtotalMinor + deliveryFeeMinor;
  const rateUzs = settings?.usdToUzsRate ?? 12600;
  const totalUzs = Math.round((totalMinor * rateUzs) / 100);

  // Foreign goods are ordered ahead, so they are card-only.
  const cashOk = !isGlobal && (deliveryCfg?.cashAllowed ?? false);
  const cardOk = (deliveryCfg?.cardAllowed ?? false) && activePaymentCards(settings).length > 0;

  const paymentMethod = preferredPayment === 'card' && cardOk || !cashOk ? 'card' : 'cash';
  const canPay = (cashOk || cardOk) && !loadingCart && unavailableItems.length === 0;

  const orderMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.createOrder(payload),
    onSuccess: (res) => {
      if (res.order.paymentMethod === 'card' && !res.order.deliveryFeePending) {
        setOrder(res.order);
        setStep('payment');
      } else {
        if (!directItem) clearCart();
        navigate(`/orders/${res.order.id}?confirmed=1`);
      }
    },
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canPay || loggingIn || orderMut.isPending) return;
    setLoginError('');
    if (!isAuthenticated) {
      setLoggingIn(true);
      try {
        await loginWithTelegramOrMock();
      } catch {
        setLoginError(lang === 'ru' ? 'Откройте магазин из меню бота в Telegram.' : 'Do‘konni Telegram bot menyusidan oching.');
        return;
      } finally {
        setLoggingIn(false);
      }
    }
    const payload = {
      items: checkoutItems.map((c) => ({ productId: c.productId, variantId: c.variantId, quantity: c.quantity })),
      recipientName: recipientName.trim(),
      phone: phone.trim(),
      passport: isGlobal ? passport : undefined,
      deliveryType,
      deliveryAddress: deliveryType === 'yandex' ? deliveryAddress : undefined,
      deliveryRegion: ['emu', 'bts'].includes(deliveryType) ? deliveryRegion : undefined,
      deliveryBranch: ['emu', 'bts'].includes(deliveryType) ? deliveryBranch : undefined,
      paymentMethod,
      lang: langChoice,
      clearCart: !directItem,
    };
    const serialized = JSON.stringify(payload);
    if (orderAttempt.current?.payload !== serialized) {
      orderAttempt.current = { payload: serialized, key: crypto.randomUUID() };
    }
    orderMut.mutate({ ...payload, idempotencyKey: orderAttempt.current.key });
  };

  if (step === 'payment' && order) {
    return (
      <div className="mx-auto flex max-w-sm flex-col gap-4 pb-10">
        <h1 className="text-[22px] font-bold text-text">{t.checkout.paymentMethod}</h1>
        <PaymentStep order={order} lang={langChoice} onSubmitted={() => { if (!directItem) clearCart(); navigate(`/orders/${order.id}`, { replace: true }); }} />
      </div>
    );
  }

  if (checkoutItems.length === 0) {
    return (
      <div className="text-center py-20">
        <p className="text-5xl mb-4">🛒</p>
        <p className="text-text font-semibold mb-4">Savat bo'sh</p>
        <button type="button" onClick={() => navigate('/')} className="px-5 py-2.5 rounded-xl bg-accent text-white font-medium min-h-[44px]">Do'konga qaytish</button>
      </div>
    );
  }

  const delivOpts: Array<{ key: typeof deliveryType; emoji: string; title: string; sub: string }> = [
    { key: 'yandex', emoji: '🚗', title: t.checkout.yandexTitle, sub: t.checkout.yandexSub },
    { key: 'pickup', emoji: '🏪', title: t.checkout.pickupTitle, sub: t.checkout.pickupSub },
    { key: 'emu', emoji: '📮', title: t.checkout.emuTitle, sub: t.checkout.emuSub },
    { key: 'bts', emoji: '📦', title: t.checkout.btsTitle, sub: t.checkout.btsSub },
  ];

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5 pb-32 md:pb-8 max-w-lg mx-auto">
      <div className="flex items-center justify-between">
        <h1 className="text-[22px] font-bold text-text">{t.checkout.title}</h1>
        {/* Language toggle */}
        <div className="flex gap-1 bg-input border border-border rounded-full p-0.5">
          {(['uz', 'ru'] as const).map((l) => (
            <button key={l} type="button" onClick={() => setLangChoice(l)}
              className={`px-3 py-1 rounded-full text-[12px] font-semibold transition-colors min-h-[32px] ${langChoice === l ? 'bg-accent text-white' : 'text-muted hover:text-text'}`}>
              {l.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {/* Order summary */}
      <div className="bg-card border border-border/60 rounded-2xl p-4 flex flex-col gap-2">
        {enrichedCart.map(({ variantId, quantity, product, variant }) => (
          <div key={variantId} className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[12px] text-muted flex-shrink-0">×{quantity}</span>
              <span className="text-[13px] text-text truncate">{langChoice === 'ru' ? product!.title.ru : product!.title.uz}</span>
            </div>
            <span className="text-[13px] font-semibold text-text flex-shrink-0">{formatUsd(variant!.priceMinor * quantity)}</span>
          </div>
        ))}
        <div className="border-t border-border/50 pt-2 mt-1 flex items-center justify-between">
          <span className="text-[14px] text-muted">{t.cart.total}</span>
          <div className="text-right">
            <span className="text-[18px] font-bold text-text">{formatUsd(totalMinor)}</span>
            {deliveryFeePending && <p className="text-[11px] text-[var(--warning)]">{t.checkout.feeManualNote}</p>}
            <p className="text-[12px] text-muted">≈ {formatUzs(totalUzs)}</p>
          </div>
        </div>
      </div>

      {/* Recipient */}
      <fieldset className="flex flex-col gap-3">
        <legend className="text-[12px] font-bold text-muted uppercase tracking-widest mb-1">{t.checkout.recipient}</legend>
        <input type="text" required value={recipientName} onChange={(e) => setRecipientName(e.target.value)}
          placeholder={t.checkout.recipientName}
          className="bg-input border border-border rounded-2xl px-4 py-3 text-[14px] text-text placeholder:text-muted focus:outline-none focus:border-accent/60 min-h-[48px]" />
        <input type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)}
          placeholder="+998XXXXXXXXX" pattern="\+998\d{9}"
          className="bg-input border border-border rounded-2xl px-4 py-3 text-[14px] text-text placeholder:text-muted focus:outline-none focus:border-accent/60 min-h-[48px]" />
        {isGlobal && <label className="grid gap-1 text-sm">
          {lang === 'uz' ? 'Pasport seriyasi va raqami' : 'Серия и номер паспорта'}
          <input type="text" required autoComplete="off" pattern="[A-Z]{2}[0-9]{7}" maxLength={9} placeholder="AB1234567"
            value={passport} onChange={(event) => setPassport(event.target.value.toUpperCase())}
            className="min-h-12 rounded-2xl border border-border bg-input px-4 py-3" />
        </label>}
      </fieldset>

      {/* Delivery */}
      <fieldset className="flex flex-col gap-2">
        <legend className="text-[12px] font-bold text-muted uppercase tracking-widest mb-1">{t.checkout.deliveryMethod}</legend>
        {delivOpts.map((opt) => {
          const cfg = settings?.deliveryOptions[opt.key];
          if (!cfg?.enabled) return null;
          const active = deliveryType === opt.key;
          return (
            <button key={opt.key} type="button" onClick={() => setDeliveryType(opt.key)}
              className={`flex items-center gap-3 p-3.5 rounded-2xl border transition-all min-h-[64px] text-left ${active ? 'border-accent-bright/60 bg-accent/10' : 'border-border bg-card hover:border-accent/40'}`}>
              <span className="text-2xl">{opt.emoji}</span>
              <div>
                <p className="text-[14px] font-semibold text-text">{opt.title}</p>
                <p className="text-[12px] text-muted">{opt.sub}</p>
              </div>
              {active && <span className="ml-auto w-5 h-5 rounded-full bg-accent-bright flex items-center justify-center text-black text-[12px]">✓</span>}
            </button>
          );
        })}
      </fieldset>

      {/* Delivery address fields */}
      {deliveryType === 'yandex' && (
        <input type="text" required value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)}
          placeholder={t.checkout.addressLabel}
          className="bg-input border border-border rounded-2xl px-4 py-3 text-[14px] text-text placeholder:text-muted focus:outline-none focus:border-accent/60 min-h-[48px]" />
      )}
      {(deliveryType === 'emu' || deliveryType === 'bts') && (
        <>
          <select required value={deliveryRegion} onChange={(e) => setDeliveryRegion(e.target.value)}
            className="bg-input border border-border rounded-2xl px-4 py-3 text-[14px] text-text focus:outline-none focus:border-accent/60 min-h-[48px]">
            <option value="">{t.checkout.regionLabel}</option>
            {UZ_REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <input type="text" required value={deliveryBranch} onChange={(e) => setDeliveryBranch(e.target.value)}
            placeholder={t.checkout.branchLabel}
            className="bg-input border border-border rounded-2xl px-4 py-3 text-[14px] text-text placeholder:text-muted focus:outline-none focus:border-accent/60 min-h-[48px]" />
        </>
      )}
      {deliveryType === 'pickup' && settings && (
        <div className="bg-card border border-border/60 rounded-2xl p-3.5 text-[13px] text-muted">
          <p className="text-text font-medium mb-0.5">{langChoice === 'ru' ? settings.pickupAddress.ru : settings.pickupAddress.uz}</p>
          <p>{langChoice === 'ru' ? settings.pickupHours.ru : settings.pickupHours.uz}</p>
        </div>
      )}

      {/* Payment */}
      <fieldset className="flex flex-col gap-2">
        <legend className="text-[12px] font-bold text-muted uppercase tracking-widest mb-1">{t.checkout.paymentMethod}</legend>
        {settings && !cashOk && !cardOk && <p className="text-sm text-muted">
          {lang === 'ru' ? 'Оплата картой пока не настроена. Свяжитесь с магазином.' : 'Karta orqali to‘lov hali sozlanmagan. Do‘kon bilan bog‘laning.'}
        </p>}
        {cardOk && (
          <button type="button" onClick={() => setPaymentMethod('card')}
            className={`flex items-center gap-3 p-3.5 rounded-2xl border transition-all min-h-[56px] text-left ${paymentMethod === 'card' ? 'border-accent-bright/60 bg-accent/10' : 'border-border bg-card hover:border-accent/40'}`}>
            <span className="text-2xl">💳</span>
            <div><p className="text-[14px] font-semibold text-text">{t.checkout.cardTitle}</p><p className="text-[12px] text-muted">{t.checkout.cardSub}</p></div>
            {paymentMethod === 'card' && <span className="ml-auto w-5 h-5 rounded-full bg-accent-bright flex items-center justify-center text-black text-[12px]">✓</span>}
          </button>
        )}
        {cashOk && (
          <button type="button" onClick={() => setPaymentMethod('cash')}
            className={`flex items-center gap-3 p-3.5 rounded-2xl border transition-all min-h-[56px] text-left ${paymentMethod === 'cash' ? 'border-accent-bright/60 bg-accent/10' : 'border-border bg-card hover:border-accent/40'}`}>
            <span className="text-2xl">💵</span>
            <div><p className="text-[14px] font-semibold text-text">{t.checkout.cashTitle}</p><p className="text-[12px] text-muted">{t.checkout.cashSub}</p></div>
            {paymentMethod === 'cash' && <span className="ml-auto w-5 h-5 rounded-full bg-accent-bright flex items-center justify-center text-black text-[12px]">✓</span>}
          </button>
        )}
      </fieldset>

      {/* Submit */}
      {!loadingCart && unavailableItems.length > 0 && (
        <button type="button" onClick={() => navigate('/cart')} className="text-sm text-[var(--danger)]">
          {t.product.outOfStock} · {t.nav.cart}
        </button>
      )}

      <div className="fixed bottom-14 inset-x-0 mx-auto max-w-md glass-nav border-t border-border/80 px-4 py-3 z-20">
        {loginError && <p role="alert" className="mb-1.5 text-center text-xs text-red-400">{loginError}</p>}
        {orderMut.isError && (
          <p className="text-red-400 text-[12px] text-center mb-1.5">
            {orderMut.error instanceof Error ? orderMut.error.message : 'Xatolik yuz berdi'}
          </p>
        )}
        <button
          type="submit"
          disabled={!canPay || loggingIn || orderMut.isPending}
          className="w-full py-3.5 rounded-2xl primary-button font-bold text-[15px] hover:opacity-95 disabled:opacity-50 min-h-[48px] shadow-lg shadow-accent/20 active:scale-[0.98] transition-all"
        >
          {orderMut.isPending ? 'Yuklanmoqda...' : paymentMethod === 'card' ? t.checkout.proceedToPayment : t.checkout.confirmOrder}
        </button>
      </div>
    </form>
  );
}
