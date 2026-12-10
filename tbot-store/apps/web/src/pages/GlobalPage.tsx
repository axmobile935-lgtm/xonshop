import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDownUp, ArrowLeft, ChevronRight, Globe2, PackageCheck, Plane, Search, ShieldCheck, X } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { formatUsd, formatUzs, usdCentsToUzs } from '@tbot/shared';
import type { ProductWithVariants } from '@tbot/shared';
import { useStore } from '../context/StoreContext';
import { api } from '../lib/api';

export function variantSummary(product: ProductWithVariants, uz: boolean) {
  const colors = new Set(product.variants.flatMap((v) => (v.colorName ? [v.colorName.uz] : [])));
  const memories = new Set(product.variants.flatMap((v) => (v.memoryGb ? [v.memoryGb] : [])));
  const versions = new Set(product.variants.flatMap((v) => (v.size ? [v.size] : [])));
  const parts: string[] = [];
  if (colors.size) parts.push(`${colors.size} ${uz ? 'rang' : 'цв.'}`);
  if (memories.size) parts.push(`${memories.size} ${uz ? 'xotira' : 'памяти'}`);
  if (versions.size) parts.push(`${versions.size} ${uz ? 'versiya' : 'версии'}`);
  return parts.join(' · ');
}

export function GlobalPage() {
  const { lang, settings } = useStore();
  const priceLabel = (price: number) => settings?.usdToUzsRate ? formatUzs(usdCentsToUzs(price, settings.usdToUzsRate)) : formatUsd(price);
  const uz = lang === 'uz';
  const [params, setParams] = useSearchParams();
  const brandId = params.get('brand') || undefined;
  const [newest, setNewest] = useState(true);
  const [page, setPage] = useState(0);
  const [q, setQ] = useState('');
  const brands = useQuery({ queryKey: ['global-brands'], queryFn: api.getGlobalBrands });
  const models = useQuery({
    queryKey: ['global-models', brandId, newest, page, q],
    queryFn: () => api.getCatalog({ market: 'global', brand: brandId, q: q || undefined, sort: newest ? 'newest' : 'oldest', limit: 24, offset: page * 24 }),
    enabled: Boolean(brandId || q),
  });
  const brand = brands.data?.items.find((item) => item.id === brandId);
  const showModels = Boolean(brandId || q);
  const query = showModels ? models : brands;

  return (
    <section className="store-enter space-y-4">
      {!brandId && (
        <div className="hero-gradient relative overflow-hidden rounded-3xl px-5 pb-5 pt-5">
          <div className="relative z-10">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wider">
              <Globe2 className="size-3" /> {uz ? 'Xorijdan buyurtma' : 'Заказ из-за рубежа'}
            </span>
            <h1 className="mt-2.5 text-[22px] font-extrabold leading-tight">
              {uz ? 'Xorijiy tovarlar' : 'Товары из-за рубежа'}
            </h1>
            <p className="mt-1 max-w-[85%] text-[13px] text-white/80">
              {uz
                ? 'Rang, xotira va versiyasini aniq tanlang — original mahsulotni o‘zimiz olib kelamiz.'
                : 'Точно выберите цвет, память и версию — привезём оригинал сами.'}
            </p>
            <div className="mt-4 grid grid-cols-3 gap-2">
              {[
                { icon: Search, label: uz ? 'Tanlang' : 'Выберите' },
                { icon: Plane, label: uz ? 'Olib kelamiz' : 'Привезём' },
                { icon: PackageCheck, label: uz ? 'Topshiramiz' : 'Доставим' },
              ].map(({ icon: Icon, label }, index) => (
                <div key={label} className="rounded-2xl bg-white/15 px-2 py-2.5 text-center backdrop-blur">
                  <Icon className="mx-auto size-4" />
                  <p className="mt-1 text-[11px] font-bold">{index + 1}. {label}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {!brandId && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={q}
            onChange={(event) => { setQ(event.target.value); setPage(0); }}
            placeholder={uz ? 'Model qidirish: iPhone 17, Pixel 10…' : 'Поиск модели: iPhone 17, Pixel 10…'}
            aria-label={uz ? 'Model qidirish' : 'Поиск модели'}
            className="w-full rounded-2xl border border-border-subtle bg-card py-3 pl-11 pr-10 text-[14px] shadow-card outline-none focus:border-accent"
          />
          {q && <button type="button" onClick={() => setQ('')} aria-label="Tozalash" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-2 text-muted"><X className="size-4" /></button>}
        </div>
      )}

      {brandId && (
        <div className="flex items-center justify-between gap-2">
          <button type="button" onClick={() => setParams({})} className="store-control"><ArrowLeft size={16} />{uz ? 'Brendlar' : 'Бренды'}</button>
          <button type="button" onClick={() => { setNewest(!newest); setPage(0); }} className="store-control"><ArrowDownUp size={16} />{newest ? (uz ? 'Yangilari' : 'Новые') : (uz ? 'Eskilari' : 'Старые')}</button>
        </div>
      )}

      {showModels ? (
        <>
          <div className="flex items-center gap-3">
            {brand && (
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl surface text-[13px] font-black" style={{ color: brand.logoColor }}>
                {(brand.logoText || brand.name).slice(0, 6)}
              </span>
            )}
            <div>
              <h2 className="section-title">{brand?.name ?? (uz ? 'Qidiruv natijalari' : 'Результаты поиска')}</h2>
              {models.data && <p className="text-[12px] text-muted">{models.data.total} {uz ? 'ta model' : 'моделей'}</p>}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-5">
            {models.data?.items.map((model) => {
              const summary = variantSummary(model, uz);
              const colorDots = [...new Map(model.variants.filter((v) => v.colorHex).map((v) => [v.colorHex, v])).values()];
              return (
                <Link key={model.id} to={`/product/${encodeURIComponent(model.id)}`} className="store-press group flex flex-col">
                  <div className="relative aspect-[4/5] overflow-hidden rounded-2xl bg-input">
                    {model.gallery[0] && <img src={model.gallery[0]} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />}
                    <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-bold text-[#3d0fa3]">
                      <Plane className="size-3" /> {uz ? 'Xorijdan' : 'Импорт'}
                    </span>
                    {colorDots.length > 0 && (
                      <div className="absolute bottom-2 left-2 flex items-center gap-1 rounded-full bg-white/85 px-1.5 py-1">
                        {colorDots.slice(0, 5).map((v) => <span key={v.id} className="size-2.5 rounded-full ring-1 ring-black/10" style={{ background: v.colorHex }} />)}
                      </div>
                    )}
                  </div>
                  <div className="px-0.5 pt-2">
                    <p className="text-[15px] font-extrabold tracking-tight">
                      {priceLabel(model.priceFromMinor)}
                      <span className="ml-1 text-[11px] font-semibold text-muted">{uz ? 'dan' : 'от'}</span>
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[13px] leading-[18px] text-text-secondary">{model.title[lang]}</p>
                    {summary && <p className="mt-1 text-[11px] font-semibold text-accent-bright">{summary}</p>}
                  </div>
                </Link>
              );
            })}
          </div>
          {models.data && models.data.total > 24 && <div className="flex justify-between gap-2">
            <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)} className="store-control">{uz ? 'Oldingi' : 'Назад'}</button>
            <button type="button" disabled={(page + 1) * 24 >= models.data.total} onClick={() => setPage(page + 1)} className="store-control">{uz ? 'Keyingi' : 'Далее'}</button>
          </div>}
        </>
      ) : (
        <>
          <div className="flex items-end justify-between">
            <h2 className="section-title">{uz ? 'Brendni tanlang' : 'Выберите бренд'}</h2>
            <span className="flex items-center gap-1 text-[11.5px] font-semibold text-muted"><ShieldCheck className="size-3.5" />{uz ? 'Faqat original' : 'Только оригинал'}</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {brands.data?.items.map((item) => (
              <button key={item.id} type="button" onClick={() => { setParams({ brand: item.id }); setPage(0); }} className="store-press surface flex items-center gap-3 rounded-2xl p-3 text-left">
                <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-input text-[13px] font-black" style={{ color: item.logoColor }}>
                  {(item.logoText || item.name).slice(0, 6)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-bold">{item.name}</span>
                  <span className="block text-[11.5px] text-muted">{item.modelCount} {uz ? 'ta model' : 'мод.'}</span>
                </span>
                <ChevronRight size={16} className="shrink-0 text-muted" />
              </button>
            ))}
          </div>
        </>
      )}
      {query.isLoading && <p role="status" className="animate-pulse text-sm text-muted">{uz ? 'Yuklanmoqda…' : 'Загрузка…'}</p>}
      {query.isError && <button type="button" onClick={() => void query.refetch()} className="store-control">{uz ? 'Yuklab bo‘lmadi. Qayta urinish' : 'Ошибка загрузки. Повторить'}</button>}
      {query.data?.items.length === 0 && <p className="surface rounded-2xl p-5 text-sm text-muted">{uz ? 'Hozircha mahsulot yo‘q' : 'Товаров пока нет'}</p>}
    </section>
  );
}
