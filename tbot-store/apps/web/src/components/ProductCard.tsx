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
    if (!inStock) return { label: t.filters.sold, cls: 'bg-card text-[var(--danger)]' };
    if (product.isNewArrival) return { label: t.filters.newArrival, cls: 'bg-emerald-600 text-white' };
    if (condition === 'openbox') return { label: 'Openbox', cls: 'bg-card text-[var(--warning)]' };
    if (condition === 'used') return { label: t.filters.condUsed, cls: 'bg-card text-muted' };
    return { label: t.filters.condNew, cls: 'bg-card text-[var(--success)]' };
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

  if (large) {
    return (
      <article
        className="group relative flex flex-col rounded-2xl overflow-hidden bg-card hover:bg-card-elevated transition-all duration-200 active:scale-[0.98] shadow-sm"
      >
        {/* Product Media Box */}
        <div className="relative aspect-square w-full bg-input overflow-hidden flex items-center justify-center">
          {image ? (
            <img
              src={image}
              alt={title}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
              loading="lazy"
              decoding="async"
            />
          ) : (
            <div className="text-4xl opacity-20">📱</div>
          )}

          {/* Top Left: Condition Badge */}
          <span className={`absolute top-2 left-2 text-[10px] font-semibold px-2 py-0.5 rounded-full backdrop-blur-md ${conditionBadge.cls}`}>
            {conditionBadge.label}
          </span>

          {/* Top Right: Heart Button */}
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              toggleFavorite(product.id);
            }}
            aria-label={isFav ? 'Remove from favorites' : 'Add to favorites'}
            className="absolute z-10 top-2 right-2 w-8 h-8 rounded-full bg-slate-900/65 flex items-center justify-center active:scale-75 transition-all text-white/90 hover:text-white"
          >
            <Heart className={`w-3.5 h-3.5 ${isFav ? 'fill-red-500 text-red-500' : 'text-white'}`} />
          </button>

        </div>

        <div className="p-3 flex flex-col justify-between flex-1 gap-1">
          <p className="text-[11px] text-muted">{product.itemNumber}</p>
          <h2 className="min-h-10 text-sm font-medium text-text line-clamp-2 leading-snug break-words">
            <Link to={`/product/${product.id}`} className="after:absolute after:inset-0 after:rounded-2xl focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-accent">
              {title}
            </Link>
          </h2>

          <div className="pt-0.5">
            <div className="flex items-center justify-between gap-1.5">
              <div>
                <span className={`text-sm font-bold ${isSold ? 'text-[var(--danger)]' : 'text-text'}`}>
                  {isSold ? t.product.outOfStock : formatUsd(product.priceFromMinor)}
                </span>
                {product.oldPriceFromMinor && !isSold && (
                  <span className="text-[11px] text-muted line-through ml-1.5">
                    {formatUsd(product.oldPriceFromMinor)}
                  </span>
                )}
              </div>
              {inStock && (
                <button
                  type="button"
                  onClick={() => void quickAdd()}
                  disabled={!canAdd || adding}
                  aria-label={t.product.addToCart}
                    className="relative z-10 disabled:opacity-50 w-8 h-8 rounded-xl primary-button flex items-center justify-center hover:opacity-95 active:scale-90 transition-all shadow-sm shadow-[var(--accent-glow)] flex-shrink-0"
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {cartError && <p role="alert" className="text-xs text-[var(--danger)]">{cartError}</p>}

            {stockInfo && (
              <p className={`text-[10.5px] font-medium mt-0.5 ${stockInfo.cls}`}>
                ● {stockInfo.label}
              </p>
            )}

            {product.variants.length > 1 && (
              <div className="flex items-center gap-1 mt-1.5">
                {product.variants.slice(0, 4).map((v) => (
                  <span
                    key={v.id}
                    style={{ background: v.colorHex || '#6b7280' }}
                    className="w-2.5 h-2.5 rounded-full"
                  />
                ))}
                {product.variants.length > 4 && (
                  <span className="text-[9.5px] text-muted font-medium">+{product.variants.length - 4}</span>
                )}
              </div>
            )}
          </div>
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
