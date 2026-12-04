import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { Heart, Share2, Phone, MessageCircle, ShoppingBag, ShoppingCart, Plus, Minus, ArrowLeft } from 'lucide-react';
import { formatUsd, formatUzs } from '@tbot/shared';
import type { ProductWithVariants } from '@tbot/shared';
import { Gallery } from '../components/Gallery';
import { ProductCard } from '../components/ProductCard';
import { useStore } from '../context/StoreContext';
import { api } from '../lib/api';
import { openExternalUrl } from '../lib/telegram';

export function ProductPage() {
  const { id } = useParams<{ id: string }>();
  return <ProductDetail key={id} id={id} />;
}

function ProductDetail({ id }: { id?: string }) {
  const navigate = useNavigate();
  const { lang, t, addToCart, cart, favorites, toggleFavorite, settings } = useStore();

  const { data, isLoading, isError } = useQuery({
    queryKey: ['product', id],
    queryFn: () => api.getProduct(id!),
    enabled: Boolean(id),
  });

  const product = data?.item;
  const [selectedVariantId, setSelectedVariantId] = useState<string>();
  const [quantity, setQuantity] = useState(1);
  const [addedFlash, setAddedFlash] = useState(false);
  const [cartBusy, setCartBusy] = useState(false);
  const [cartError, setCartError] = useState('');

  const variant = product?.variants.find((item) => item.id === selectedVariantId)
    ?? product?.variants.find((item) => item.enabled && item.onHand > item.reserved)
    ?? product?.variants[0];
  const inStock = Boolean(variant?.enabled && variant.onHand > variant.reserved);
  const maxQty = variant ? Math.max(0, variant.onHand - variant.reserved) : 0;

  const inCartQty = cart.find((c) => c.variantId === variant?.id)?.quantity || 0;
  const isFav = product ? favorites.includes(product.id) : false;

  const title = product ? (lang === 'ru' ? product.title.ru : product.title.uz) : '';

  const handleAddToCart = async (buyNow: boolean) => {
    if (!product || !variant || !inStock || cartBusy) return;
    setCartBusy(true);
    setCartError('');
    try {
      const toAdd = Math.min(quantity, maxQty - inCartQty);
      if (toAdd > 0 && (!buyNow || inCartQty < quantity)) {
        await addToCart(product.id, variant.id, buyNow ? Math.min(quantity - inCartQty, toAdd) : toAdd);
      }
      if (buyNow) {
        navigate('/checkout');
      } else {
        setAddedFlash(true);
        setTimeout(() => setAddedFlash(false), 3500);
      }
    } catch (error) {
      setCartError(error instanceof Error ? error.message : t.product.outOfStock);
    } finally {
      setCartBusy(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4 animate-pulse">
        <div className="h-80 rounded-2xl bg-card" />
        <div className="h-6 w-3/4 rounded-xl bg-card" />
        <div className="h-5 w-1/3 rounded-xl bg-card" />
      </div>
    );
  }

  if (isError || !product) {
    return (
      <div className="text-center py-20">
        <p className="text-5xl mb-4">❌</p>
        <p className="text-text font-semibold">Mahsulot topilmadi</p>
        <button type="button" onClick={() => navigate('/')} className="mt-4 px-5 py-2.5 rounded-xl bg-accent text-white font-medium min-h-[44px]">
          Bosh sahifa
        </button>
      </div>
    );
  }

  const hasDiscount = variant?.oldPriceMinor && variant.oldPriceMinor > variant.priceMinor;
  const totalUzs = variant && settings?.usdToUzsRate
    ? formatUzs(Math.round((variant.priceMinor * quantity * settings.usdToUzsRate) / 100))
    : null;

  const conditionText = (() => {
    if (product.condition === 'openbox') return 'Openbox';
    if (product.condition === 'used') return t.filters.condUsed;
    return t.filters.condNew;
  })();

  return (
    <div className="flex flex-col gap-4 pb-28">
      {/* Sleek Minimalist Top Navigation */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="w-9 h-9 rounded-full bg-card hover:bg-card-elevated flex items-center justify-center text-text transition-colors active:scale-95 flex-shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <span className="text-[13px] font-semibold text-text truncate max-w-[280px]">
          {title}
        </span>
        <button
          type="button"
          onClick={() => toggleFavorite(product.id)}
          aria-label={isFav ? 'Remove from favorites' : 'Add to favorites'}
          className="w-9 h-9 rounded-full bg-card hover:bg-card-elevated flex items-center justify-center transition-colors active:scale-95 flex-shrink-0"
        >
          <Heart className={`w-4 h-4 ${isFav ? 'fill-red-500 text-red-500' : 'text-muted'}`} />
        </button>
      </div>

      {/* Hero Image Gallery */}
      <Gallery images={product.gallery} alt={title} variantImages={variant?.media || []} />

      {/* Main Info Card */}
      <div className="flex flex-col gap-3">
        {/* Title & Badges */}
        <div>
          <div className="flex items-center gap-1.5 mb-1.5 flex-wrap">
            {product.isNewArrival && (
              <span className="text-[10px] font-bold bg-emerald-500/20 text-[var(--success)] px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                {t.filters.newArrival}
              </span>
            )}
            <span className="text-[10.5px] font-medium text-muted bg-input px-2 py-0.5 rounded-full">
              E'lon {product.itemNumber}
            </span>
            <span className="text-[10.5px] font-medium text-muted bg-input px-2 py-0.5 rounded-full">
              {conditionText}
            </span>
          </div>

          <h1 className="text-[19px] font-bold text-text leading-snug break-words">
            {title}
          </h1>

          {product.compatibilityMode === 'universal' && (
            <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-card text-[11.5px] text-muted">
              <span>📱</span>
              <span>{t.compatibility.universal}</span>
            </div>
          )}
        </div>

        {/* Price & Quantity Stepper Row */}
        <div className="flex items-center justify-between gap-3 p-3.5 bg-card border border-border rounded-2xl">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className={`text-[24px] font-bold tracking-tight ${!inStock ? 'text-red-400' : 'text-accent-bright'}`}>
                {!inStock ? t.product.outOfStock : variant ? formatUsd(variant.priceMinor) : '—'}
              </span>
              {hasDiscount && (
                <span className="text-[13px] text-muted line-through">
                  {formatUsd(variant!.oldPriceMinor!)}
                </span>
              )}
            </div>
            {totalUzs && quantity > 0 && inStock && (
              <p className="text-[11.5px] text-muted font-medium mt-0.5">
                ≈ {totalUzs}
              </p>
            )}
            {inStock && maxQty <= 2 && (
              <p className="text-[11px] text-amber-400 font-medium mt-0.5">
                ● {maxQty === 1 ? t.filters.lastOne : t.filters.leftCount.replace('{n}', String(maxQty))}
              </p>
            )}
          </div>

          {inStock && (
            <div className="flex items-center gap-2 bg-input rounded-xl p-1 flex-shrink-0">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="w-8 h-8 rounded-lg bg-card hover:bg-card-elevated flex items-center justify-center text-text active:scale-95 transition-all"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="text-[14px] font-bold text-text w-6 text-center">{quantity}</span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                disabled={quantity >= maxQty}
                className="w-8 h-8 rounded-lg bg-card hover:bg-card-elevated flex items-center justify-center text-text disabled:opacity-40 active:scale-95 transition-all"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Variants Selection (Colors / Storage) */}
        {product.variants.length > 1 && (
          <div className="flex flex-col gap-2 p-3.5 bg-card border border-border rounded-2xl">
            <span className="text-[11px] font-bold text-muted uppercase tracking-wider">
              Variantlar
            </span>
            <div className="flex flex-wrap gap-2">
              {product.variants.map((v) => {
                const avail = v.onHand - v.reserved;
                const isSelected = v.id === variant?.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => { setSelectedVariantId(v.id); setQuantity(1); }}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl text-[12.5px] font-medium transition-all ${
                      isSelected
                        ? 'bg-accent text-white shadow-sm'
                        : 'bg-input text-text-secondary hover:text-text hover:bg-card-elevated'
                    } ${avail <= 0 ? 'opacity-40 line-through' : ''}`}
                  >
                    {v.colorHex && (
                      <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: v.colorHex }} />
                    )}
                    <span>{lang === 'ru' ? v.label.ru : v.label.uz}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Specs Card */}
        {product.specs.length > 0 && (
          <div className="flex flex-col gap-2 p-3.5 bg-card border border-border rounded-2xl">
            <span className="text-[11px] font-bold text-muted uppercase tracking-wider">
              {t.product.specs}
            </span>
            <div className="flex flex-col divide-y divide-border/20 pt-1">
              {product.specs.map((spec, i) => (
                <div key={i} className="flex items-start justify-between py-2.5 gap-3">
                  <span className="text-[12.5px] text-muted flex-shrink-0 max-w-[40%]">
                    {lang === 'ru' ? spec.labelRu : spec.labelUz}
                  </span>
                  <span className="text-[12.5px] text-text text-right font-medium break-words max-w-[60%]">
                    {spec.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Description */}
        {(lang === 'ru' ? product.description.ru : product.description.uz) && (
          <div className="p-3.5 bg-card border border-border rounded-2xl">
            <p className="text-[13px] text-text-secondary leading-relaxed break-words">
              {lang === 'ru' ? product.description.ru : product.description.uz}
            </p>
          </div>
        )}
      </div>

      <div className="fixed bottom-0 inset-x-0 mx-auto max-w-md glass-nav px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] z-50 shadow-lg">
        {cartError && <p role="alert" className="mb-2 text-sm text-[var(--danger)]">{cartError}</p>}
        {(inCartQty > 0 || addedFlash) && (
          <button type="button" onClick={() => navigate('/cart')}
            className="mb-2 flex w-full items-center justify-between rounded-xl border border-border bg-input px-3 py-2 text-sm font-semibold text-accent-bright">
            <span role="status">{addedFlash ? t.product.addedToCart : (lang === 'ru' ? 'В корзине' : 'Savatda')} · {inCartQty}</span>
            <span>{t.nav.cart} →</span>
          </button>
        )}
        <div className="flex items-center gap-2">
          {settings?.contactPhone && <button type="button" onClick={() => openExternalUrl(`tel:${settings.contactPhone}`)}
            className="grid size-10 shrink-0 place-items-center rounded-xl border border-border bg-input text-accent-bright"
            aria-label={t.product.call}><Phone className="size-4" /></button>}
          {settings?.telegramContactUrl && <button type="button" onClick={() => openExternalUrl(settings.telegramContactUrl)}
            className="grid size-10 shrink-0 place-items-center rounded-xl border border-border bg-input text-accent-bright"
            aria-label={t.product.askTelegram}><MessageCircle className="size-4" /></button>}
          {inStock ? (
            <>
              <button type="button" onClick={() => void handleAddToCart(false)} disabled={cartBusy || inCartQty >= maxQty}
                className="grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-input text-accent-bright disabled:opacity-50"
                aria-label={t.product.addToCart} title={t.product.addToCart}><ShoppingCart className="size-5" /></button>
              <button type="button" onClick={() => void handleAddToCart(true)} disabled={cartBusy}
                className="primary-button flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl px-2 text-sm font-bold disabled:opacity-50">
                <ShoppingBag className="size-4" />{t.product.buyNow}
              </button>
            </>
          ) : <p className="flex-1 py-3 text-center font-semibold text-[var(--danger)]">{t.product.outOfStock}</p>}
        </div>
      </div>
    </div>
  );
}
