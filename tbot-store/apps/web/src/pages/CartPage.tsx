import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Minus, X, ShoppingCart } from 'lucide-react';
import { formatUsd, formatUzs } from '@tbot/shared';
import { useStore } from '../context/StoreContext';
import { useCartProducts } from '../lib/useCartProducts';

export function CartPage() {
  const { lang, t, cart, updateCartQty, clearCart, settings } = useStore();
  const navigate = useNavigate();

  const { enrichedCart, loadingCart } = useCartProducts(cart);
  const unavailableItems = cart.filter((item) => !enrichedCart.some(({ variantId }) => variantId === item.variantId));

  const subtotalMinor = enrichedCart.reduce((s, i) => s + (i.variant!.priceMinor * i.quantity), 0);
  const totalUzs = settings?.usdToUzsRate ? Math.round((subtotalMinor * settings.usdToUzsRate) / 100) : 0;

  if (cart.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
        <ShoppingCart className="w-16 h-16 text-muted/40" />
        <h2 className="text-[20px] font-bold text-text">{t.cart.emptyTitle}</h2>
        <p className="text-[14px] text-muted max-w-xs">{t.cart.emptyDesc}</p>
        <Link to="/" className="px-6 py-3 rounded-xl bg-accent text-white font-semibold text-[15px] min-h-[48px] flex items-center">
          {t.cart.browseCta}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 pb-32 md:pb-8">
      <div className="flex items-center justify-between">
        <h1 className="text-[22px] font-bold text-text">{t.cart.title}</h1>
        <button type="button" onClick={() => { if (confirm(t.cart.clearConfirm)) clearCart(); }}
          className="text-[13px] text-red-400 hover:text-red-300 font-medium min-h-[44px] px-2">
          {t.cart.clearBtn}
        </button>
      </div>

      {loadingCart && <p role="status" className="text-sm text-muted">{lang === 'uz' ? 'Yuklanmoqda…' : 'Загрузка…'}</p>}
      {!loadingCart && unavailableItems.map(({ productId, variantId }) => (
        <div key={variantId} className="flex items-center justify-between gap-2 rounded-xl bg-card p-3">
          <span className="text-sm text-[var(--danger)]">{t.product.outOfStock}</span>
          <button type="button" onClick={() => void updateCartQty(productId, variantId, 0)} className="rounded-lg bg-input p-2 text-muted" aria-label={lang === 'uz' ? 'Savatdan olib tashlash' : 'Удалить из корзины'}>
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}

      {/* Cart items */}
      <div className="flex flex-col gap-3">
        {enrichedCart.map(({ productId, variantId, quantity, product, variant }) => {
          const title = lang === 'ru' ? product!.title.ru : product!.title.uz;
          const variantLabel = lang === 'ru' ? variant!.label.ru : variant!.label.uz;
          const image = variant?.media[0] || product?.gallery[0] || '';
          const maxQty = Math.max(0, variant.onHand - variant.reserved);

          return (
            <div key={variantId} className="flex gap-3 p-3.5 bg-card border border-border/60 rounded-2xl">
              <div className="w-16 h-16 rounded-xl overflow-hidden bg-input flex-shrink-0">
                {image ? <img src={image} alt={title} className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-2xl opacity-20">📦</div>}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[11px] text-muted mb-0.5">{product!.itemNumber}</p>
                <p className="text-[14px] font-semibold text-text truncate">{title}</p>
                <p className="text-[12px] text-muted truncate">{variantLabel}</p>
                <p className="text-[16px] font-bold text-text mt-1">{formatUsd(variant!.priceMinor * quantity)}</p>
              </div>
              <div className="flex flex-col items-end justify-between">
                <button type="button" onClick={() => updateCartQty(productId, variantId, 0)}
                  className="text-muted hover:text-red-400 min-h-[44px] min-w-[44px] flex items-center justify-end">
                  <X className="w-4 h-4" />
                </button>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => updateCartQty(productId, variantId, Math.max(0, quantity - 1))}
                    className="w-8 h-8 rounded-lg border border-border bg-input flex items-center justify-center min-h-[36px] min-w-[36px]">
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[14px] font-bold text-text w-6 text-center">{quantity}</span>
                  <button type="button" onClick={() => updateCartQty(productId, variantId, Math.min(maxQty, quantity + 1))}
                    disabled={quantity >= maxQty}
                    className="w-8 h-8 rounded-lg border border-border bg-input flex items-center justify-center disabled:opacity-40 min-h-[36px] min-w-[36px]">
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Total & checkout footer */}
      <div className="fixed bottom-14 inset-x-0 mx-auto max-w-md glass-nav border-t border-border/80 px-4 py-3 flex flex-col gap-2.5 z-20">
        <div className="flex items-center justify-between">
          <span className="text-[13px] text-muted font-medium">{t.cart.total}</span>
          <div className="text-right">
            <span className="text-[19px] font-bold text-accent-bright">{formatUsd(subtotalMinor)}</span>
            {totalUzs > 0 && <span className="text-[12px] text-muted ml-1.5">≈ {formatUzs(totalUzs)}</span>}
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate('/checkout')}
          disabled={loadingCart || unavailableItems.length > 0}
          className="w-full py-3 rounded-2xl bg-accent disabled:opacity-50 text-white font-bold text-[15px] shadow-lg shadow-accent/20 active:scale-[0.98] transition-all min-h-[46px]"
        >
          {t.cart.checkoutBtn}
        </button>
      </div>
    </div>
  );
}
