import React from 'react';
import { Link } from 'react-router-dom';
import { Heart, ShoppingCart } from 'lucide-react';
import { formatUsd } from '@tbot/shared';
import type { ProductWithVariants } from '@tbot/shared';
import { useStore } from '../context/StoreContext';

interface ProductCardProps {
  product: ProductWithVariants;
  large?: boolean;
}

export function ProductCard({ product, large = false }: ProductCardProps) {
  const { lang, t, favorites, toggleFavorite, addToCart, cart } = useStore();

  const isFav = favorites.includes(product.id);
  const inStock = product.stockSummary > 0;
  const isSold = !inStock;
  const title = lang === 'ru' ? product.title.ru : product.title.uz;
  const image = product.gallery[0] || '';
  const condition = product.condition;

  const conditionBadge = (() => {
    if (!inStock) return { label: t.filters.sold, cls: 'bg-black/70 text-white' };
    if (product.isNewArrival) return { label: t.filters.newArrival, cls: 'bg-[var(--accent)] text-white' };
    if (condition === 'openbox') return { label: 'Openbox', cls: 'bg-amber-400 text-amber-950' };
    if (condition === 'used') return { label: t.filters.condUsed, cls: 'bg-white/85 text-slate-700' };
    return { label: t.filters.condNew, cls: 'bg-white/85 text-emerald-700' };
  })();

  const stockInfo = (() => {
    if (!inStock) return null;
    if (product.stockSummary === 1) return { label: t.filters.lastOne, cls: 'text-[var(--warning)]' };
    if (product.stockSummary <= 2) return { label: t.filters.leftCount.replace('{n}', String(product.stockSummary)), cls: 'text-[var(--warning)]' };
    return null;
  })();

  const availableVariant = product.variants.find((variant) => variant.enabled && variant.onHand > variant.reserved);
  const quantity = cart.find((item) => item.variantId === availableVariant?.id)?.quantity ?? 0;
  const [adding, setAdding] = React.useState(false);
  const [cartError, setCartError] = React.useState('');
  const canAdd = availableVariant && quantity < availableVariant.onHand - availableVariant.reserved;

  async function quickAdd() {
    if (!availableVariant || !canAdd || adding) return;
    setAdding(true);
    setCartError('');
    try {
      await addToCart(product.id, availableVariant.id, 1);
    } catch (error) {
      setCartError(error instanceof Error ? error.message : t.product.outOfStock);
    } finally {
      setAdding(false);
    }
  }

  const discount = product.oldPriceFromMinor && product.oldPriceFromMinor > product.priceFromMinor
    ? Math.round((1 - product.priceFromMinor / product.oldPriceFromMinor) * 100)
    : 0;
  const colorDots = [...new Map(product.variants.filter((v) => v.colorHex).map((v) => [v.colorHex, v])).values()];

  if (large) {
    return (
      <article className="group relative flex flex-col">
        <div className="relative aspect-[4/5] w-full overflow-hidden rounded-2xl bg-input">
          {image ? (
            <img
              src={image}
              alt={title}
              className={`h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04] ${isSold ? 'grayscale opacity-60' : ''}`}
              loading="lazy"
              decoding="async"
            />
          ) : (
            <div className="grid h-full place-items-center text-4xl opacity-20">📱</div>
          )}

          <div className="absolute left-2 top-2 flex flex-col items-start gap-1">
            {discount > 0 && !isSold && (
              <span className="rounded-md bg-[var(--danger)] px-1.5 py-0.5 text-[10.5px] font-bold text-white">−{discount}%</span>
            )}
            <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold backdrop-blur-md ${conditionBadge.cls}`}>
              {conditionBadge.label}
            </span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              toggleFavorite(product.id);
            }}
            aria-label={isFav ? 'Remove from favorites' : 'Add to favorites'}
            className="absolute right-1.5 top-1.5 z-10 grid size-8 place-items-center rounded-full bg-white/85 text-slate-700 backdrop-blur transition-transform active:scale-75"
          >
            <Heart className={`size-4 ${isFav ? 'fill-[var(--danger)] text-[var(--danger)]' : ''}`} />
          </button>

          {colorDots.length > 1 && (
            <div className="absolute bottom-2 left-2 flex items-center gap-1 rounded-full bg-white/85 px-1.5 py-1 backdrop-blur">
              {colorDots.slice(0, 4).map((v) => (
                <span key={v.id} style={{ background: v.colorHex }} className="size-2.5 rounded-full ring-1 ring-black/10" />
              ))}
              {colorDots.length > 4 && <span className="text-[9.5px] font-bold text-slate-600">+{colorDots.length - 4}</span>}
            </div>
          )}
        </div>

        <div className="flex flex-1 flex-col gap-1 px-0.5 pt-2">
          <div className="flex items-baseline gap-1.5">
            <span className={`text-[16px] font-extrabold tracking-tight ${isSold ? 'text-muted' : 'text-text'}`}>
              {isSold ? t.product.outOfStock : formatUsd(product.priceFromMinor)}
            </span>
            {product.oldPriceFromMinor && !isSold && discount > 0 && (
              <span className="text-[11.5px] text-muted line-through">{formatUsd(product.oldPriceFromMinor)}</span>
            )}
          </div>
          <h2 className="min-h-[36px] text-[13px] leading-[18px] text-text-secondary line-clamp-2 break-words">
            <Link to={`/product/${product.id}`} className="after:absolute after:inset-0 after:rounded-2xl focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-accent">
              {title}
            </Link>
          </h2>
          {stockInfo ? (
            <p className={`text-[11px] font-semibold ${stockInfo.cls}`}>● {stockInfo.label}</p>
          ) : (
            <p className="text-[11px] text-muted">{product.itemNumber}</p>
          )}
          {cartError && <p role="alert" className="text-xs text-[var(--danger)]">{cartError}</p>}
          {inStock && (
            <button
              type="button"
              onClick={() => void quickAdd()}
              disabled={!canAdd || adding}
              aria-label={t.product.addToCart}
              className={`relative z-10 mt-auto flex h-9 items-center justify-center gap-1.5 rounded-xl text-[12.5px] font-bold transition-all active:scale-95 disabled:opacity-60 ${quantity > 0 ? 'bg-accent-soft text-accent-bright' : 'primary-button'}`}
            >
              <ShoppingCart className="size-4" />
              {quantity > 0 ? `${t.nav.cart} · ${quantity}` : t.product.addToCart}
            </button>
          )}
        </div>
      </article>
    );
  }

  // Small compact card (catalog list view)
  return (
    <Link
      to={`/product/${product.id}`}
      className="flex items-center gap-3 p-2.5 bg-card rounded-2xl hover:bg-card-elevated transition-all active:scale-[0.98]"
    >
      <div className="w-14 h-14 rounded-xl overflow-hidden bg-input flex-shrink-0 flex items-center justify-center p-1">
        {image ? (
          <img src={image} alt={title} className="w-full h-full object-contain" loading="lazy" />
        ) : (
          <div className="text-xl opacity-20">📦</div>
        )}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 mb-0.5">
          <span className={`text-[9.5px] font-semibold px-1.5 py-0.5 rounded-full ${conditionBadge.cls}`}>
            {conditionBadge.label}
          </span>
          <span className="text-[10px] text-muted font-mono">{product.itemNumber}</span>
        </div>
        <p className="text-[12.5px] font-medium text-text truncate">{title}</p>
        {product.variants[0]?.label && (
          <p className="text-[11px] text-muted truncate">
            {lang === 'ru' ? product.variants[0].label.ru : product.variants[0].label.uz}
          </p>
        )}
      </div>
      <div className="text-right flex-shrink-0 pl-1">
        {product.oldPriceFromMinor && (
          <p className="text-[10.5px] text-muted line-through">{formatUsd(product.oldPriceFromMinor)}</p>
        )}
        <p className={`text-[14px] font-bold ${isSold ? 'text-[var(--danger)]' : 'text-accent-bright'}`}>
          {isSold ? t.filters.sold : formatUsd(product.priceFromMinor)}
        </p>
      </div>
    </Link>
  );
}
