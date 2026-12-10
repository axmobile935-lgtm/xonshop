import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { Heart, Phone, MessageCircle, ShoppingBag, ShoppingCart, Plus, Minus, ArrowLeft, Check, Plane, ShieldCheck } from 'lucide-react';
import { formatUsd, formatUzs } from '@tbot/shared';
import type { ProductVariant } from '@tbot/shared';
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
  const [pickColor, setPickColor] = useState<string>();
  const [pickMemory, setPickMemory] = useState<number>();
  const [pickVersion, setPickVersion] = useState<string>();
  const [quantity, setQuantity] = useState(1);
  const [addedFlash, setAddedFlash] = useState(false);
  const [cartBusy, setCartBusy] = useState(false);
  const [cartError, setCartError] = useState('');

  const isGlobal = product?.market === 'global';
  const options = product?.variants ?? [];
  const available = (v: ProductVariant) => v.enabled && v.onHand > v.reserved;
  // Variants are picked step by step: colour → memory → version (region / SIM).
  const hasDimensions = options.some((v) => v.colorName || v.memoryGb || v.size);
  const colorOptions = [...new Map(options.filter((v) => v.colorName).map((v) => [v.colorName!.uz, v])).values()];
  const preferred = options.find(available) ?? options[0];
  const color = pickColor ?? preferred?.colorName?.uz;
  const byColor = options.filter((v) => !colorOptions.length || v.colorName?.uz === color);
  const memoryOptions = [...new Set(byColor.flatMap((v) => (v.memoryGb ? [v.memoryGb] : [])))].sort((a, b) => a - b);
  const memory = pickMemory !== undefined && memoryOptions.includes(pickMemory)
    ? pickMemory
    : (byColor.find(available) ?? byColor[0])?.memoryGb;
  const byMemory = byColor.filter((v) => !memoryOptions.length || v.memoryGb === memory);
  const versionOptions = [...new Set(byMemory.flatMap((v) => (v.size ? [v.size] : [])))];
  const version = pickVersion && versionOptions.includes(pickVersion)
    ? pickVersion
    : (byMemory.find(available) ?? byMemory[0])?.size;
  const variant = hasDimensions
    ? byMemory.find((v) => !versionOptions.length || v.size === version)
    : options.find((item) => item.id === selectedVariantId) ?? preferred;
  const inStock = Boolean(variant?.enabled && variant.onHand > variant.reserved);
  const maxQty = variant ? Math.max(0, variant.onHand - variant.reserved) : 0;

  const inCartQty = cart.find((c) => c.variantId === variant?.id)?.quantity || 0;
  const isFav = product ? favorites.includes(product.id) : false;

  const title = product ? (lang === 'ru' ? product.title.ru : product.title.uz) : '';

  const handleAddToCart = async (buyNow: boolean) => {
    if (!product || !variant || !inStock || cartBusy) return;
    if (isGlobal && buyNow) {
      navigate('/checkout', { state: { directItem: { productId: product.id, variantId: variant.id, quantity } } });
      return;
    }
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

  const displayPrice = (price: number) => isGlobal && settings?.usdToUzsRate
    ? formatUzs(Math.round(price * settings.usdToUzsRate / 100))
    : formatUsd(price);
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
    <div className="store-enter flex flex-col gap-4 pb-28">
      {/* Sleek Minimalist Top Navigation */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={() => isGlobal && window.history.state?.idx === 0 ? navigate('/global') : navigate(-1)}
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

          <h1 className="text-[20px] font-bold text-text leading-snug break-words">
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
        <div className="surface flex items-center justify-between gap-3 rounded-2xl p-4">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className={`text-[26px] font-extrabold tracking-tight ${!inStock ? 'text-[var(--danger)]' : 'text-text'}`}>
                {!variant ? displayPrice(product.priceFromMinor) : !inStock ? t.product.outOfStock : displayPrice(variant.priceMinor)}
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

        {/* Version picker: colour → memory → version */}
        {hasDimensions && options.length > 0 && (
          <div className="surface grid gap-4 rounded-2xl p-4">
            {colorOptions.length > 0 && (
              <fieldset>
                <legend className="mb-2 text-[13px] font-bold">
                  {lang === 'uz' ? 'Rang' : 'Цвет'}: <span className="font-semibold text-muted">{colorOptions.find((v) => v.colorName!.uz === color)?.colorName?.[lang]}</span>
                </legend>
                <div className="flex flex-wrap gap-2">
                  {colorOptions.map((option) => {
                    const key = option.colorName!.uz;
                    const anyAvailable = options.some((v) => v.colorName?.uz === key && available(v));
                    return (
                      <button key={key} type="button" aria-pressed={color === key} disabled={!anyAvailable}
                        className="option-chip !pl-2"
                        onClick={() => { setPickColor(key); setQuantity(1); }}>
                        <span className="grid size-6 place-items-center rounded-full ring-1 ring-black/10" style={{ background: option.colorHex || 'var(--input)' }}>
                          {color === key && <Check className="size-3.5 text-white mix-blend-difference" />}
                        </span>
                        {option.colorName![lang]}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}
            {memoryOptions.length > 0 && (
              <fieldset>
                <legend className="mb-2 text-[13px] font-bold">{lang === 'uz' ? 'Xotira' : 'Память'}</legend>
                <div className="grid grid-cols-3 gap-2">
                  {memoryOptions.map((gb) => {
                    const matching = byColor.filter((v) => v.memoryGb === gb);
                    const cheapest = Math.min(...matching.map((v) => v.priceMinor));
                    return (
                      <button key={gb} type="button" aria-pressed={memory === gb} disabled={!matching.some(available)}
                        className="option-chip flex-col !items-start !gap-0 !py-2"
                        onClick={() => { setPickMemory(gb); setQuantity(1); }}>
                        <span>{gb >= 1024 ? `${gb / 1024} TB` : `${gb} GB`}</span>
                        <span className="text-[11px] font-medium text-muted">{displayPrice(cheapest)}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}
            {versionOptions.length > 0 && (
              <fieldset>
                <legend className="mb-2 text-[13px] font-bold">{lang === 'uz' ? 'Versiya' : 'Версия'}</legend>
                <div className="flex flex-wrap gap-2">
                  {versionOptions.map((name) => {
                    const option = byMemory.find((v) => v.size === name)!;
                    return (
                      <button key={name} type="button" aria-pressed={version === name} disabled={!available(option)}
                        className="option-chip"
                        onClick={() => { setPickVersion(name); setQuantity(1); }}>
                        {name}
                        <span className="text-[11px] font-medium text-muted">{displayPrice(option.priceMinor)}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}
            {variant && (
              <p className="flex items-center gap-1.5 rounded-xl bg-accent-soft px-3 py-2 text-[12px] font-semibold text-accent-bright">
                <Check className="size-4 shrink-0" />
                {variant.label[lang]}{variant.size && !variant.label[lang].includes(variant.size) ? ` · ${variant.size}` : ''}
              </p>
            )}
          </div>
        )}
        {!hasDimensions && product.variants.length > 1 && (
          <div className="surface flex flex-col gap-2 rounded-2xl p-4">
            <span className="text-[13px] font-bold">{lang === 'uz' ? 'Variantlar' : 'Варианты'}</span>
            <div className="flex flex-wrap gap-2">
              {product.variants.map((v) => (
                <button key={v.id} type="button" aria-pressed={v.id === variant?.id} disabled={!available(v)}
                  onClick={() => { setSelectedVariantId(v.id); setQuantity(1); }}
                  className="option-chip">
                  {v.label[lang]}
                </button>
              ))}
            </div>
          </div>
        )}

        {isGlobal && (
          <div className="grid grid-cols-2 gap-2">
            <div className="surface flex items-center gap-2 rounded-2xl px-3 py-2.5">
              <Plane className="size-5 shrink-0 text-accent-bright" />
              <p className="text-[11.5px] font-semibold leading-tight">{lang === 'uz' ? 'Xorijdan buyurtma asosida' : 'Под заказ из-за рубежа'}</p>
            </div>
            <div className="surface flex items-center gap-2 rounded-2xl px-3 py-2.5">
              <ShieldCheck className="size-5 shrink-0 text-accent-bright" />
              <p className="text-[11.5px] font-semibold leading-tight">{lang === 'uz' ? 'Original, muhrlangan' : 'Оригинал, запечатан'}</p>
            </div>
          </div>
        )}

        {/* Specs Card */}
        {product.specs.length > 0 && (
          <div className="surface flex flex-col gap-2 rounded-2xl p-4">
            <span className="text-[13px] font-bold">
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
          <div className="surface rounded-2xl p-4">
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
              {!isGlobal && <button type="button" onClick={() => void handleAddToCart(false)} disabled={cartBusy || inCartQty >= maxQty}
                className="grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-input text-accent-bright disabled:opacity-50"
                aria-label={t.product.addToCart} title={t.product.addToCart}><ShoppingCart className="size-5" /></button>}
              <button type="button" onClick={() => void handleAddToCart(true)} disabled={cartBusy}
                className="primary-button flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl px-2 text-sm font-bold disabled:opacity-50">
                <ShoppingBag className="size-4" />{isGlobal && lang === 'uz' ? 'Buyurtma berish' : t.product.buyNow}
              </button>
            </>
          ) : <p className="flex-1 py-3 text-center font-semibold text-[var(--danger)]">{!variant ? (lang === 'uz' ? 'Bu kombinatsiya mavjud emas' : 'Такой комбинации нет') : t.product.outOfStock}</p>}
        </div>
      </div>
    </div>
  );
}
