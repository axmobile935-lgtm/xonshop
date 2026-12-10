import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, BadgeCheck, Globe2, Search, SlidersHorizontal, Truck, X } from 'lucide-react';
import { ProductCard } from '../components/ProductCard';
import { useStore } from '../context/StoreContext';
import { api } from '../lib/api';

export function CatalogPage() {
  const { lang, t, department } = useStore();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>();
  const [brand, setBrand] = useState<string>();
  const [sort, setSort] = useState('recommended');
  const [onlyNew, setOnlyNew] = useState(false);

  const { data: categoriesData } = useQuery({
    queryKey: ['categories'],
    queryFn: api.getCategories,
    staleTime: 60_000,
  });
  const { data: brandsData } = useQuery({
    queryKey: ['brands'],
    queryFn: api.getBrands,
    staleTime: 60_000,
  });
  const categories = useMemo(() => {
    const dept = categoriesData?.departments.find((item) => item.slug === department);
    return categoriesData?.categories.filter((item) => item.departmentId === dept?.id && item.enabled) || [];
  }, [categoriesData, department]);
  const brands = useMemo(() => brandsData?.items.filter((item) => item.enabled) || [], [brandsData]);
  const activeCategory = categories.find((item) => item.id === category)?.id;
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['catalog-page', department, activeCategory, brand, query, sort, onlyNew],
    queryFn: () => api.getCatalog({ department, category: activeCategory, brand, q: query || undefined, sort, onlyNew, limit: 50 }),
    staleTime: 15_000,
  });

  const products = data?.items || [];

  const reset = () => {
    setQuery('');
    setCategory(undefined);
    setBrand(undefined);
    setSort('recommended');
    setOnlyNew(false);
  };

  const uz = lang === 'uz';

  return (
    <div className="store-enter flex flex-col gap-3.5">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-muted" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label={t.filters.searchPlaceholder}
          placeholder={t.filters.searchPlaceholder}
          className="w-full rounded-2xl border border-border-subtle bg-card py-3 pl-11 pr-10 text-[14px] text-text shadow-card outline-none transition focus:border-accent"
        />
        {query && (
          <button type="button" onClick={() => setQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-2 text-muted hover:text-text" aria-label="Qidiruvni tozalash">
            <X className="size-4" />
          </button>
        )}
      </div>

      {!query && (
        <Link to="/global" className="hero-gradient store-press relative block overflow-hidden rounded-3xl px-5 py-5">
          <div className="relative z-10 max-w-[78%]">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wider backdrop-blur">
              <Globe2 className="size-3" /> {uz ? 'Xorijiy tovarlar' : 'Товары из-за рубежа'}
            </span>
            <p className="mt-2.5 text-[20px] font-extrabold leading-tight">
              {uz ? 'Kerakli versiyani tanlang — biz olib kelamiz' : 'Выберите нужную версию — мы привезём'}
            </p>
            <span className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-[12.5px] font-bold text-[#3d0fa3]">
              {uz ? 'Ko‘rish' : 'Смотреть'} <ArrowRight className="size-3.5" />
            </span>
          </div>
          <Globe2 aria-hidden="true" className="absolute -bottom-6 -right-6 z-0 size-36 text-white/15" strokeWidth={1.2} />
        </Link>
      )}

      {!query && (
        <div className="grid grid-cols-2 gap-2">
          <div className="surface flex items-center gap-2 rounded-2xl px-3 py-2.5">
            <BadgeCheck className="size-5 shrink-0 text-accent-bright" />
            <p className="text-[11.5px] font-semibold leading-tight">{uz ? 'Rasmiy kafolat' : 'Официальная гарантия'}</p>
          </div>
          <div className="surface flex items-center gap-2 rounded-2xl px-3 py-2.5">
            <Truck className="size-5 shrink-0 text-accent-bright" />
            <p className="text-[11.5px] font-semibold leading-tight">{uz ? 'Tez yetkazib berish' : 'Быстрая доставка'}</p>
          </div>
        </div>
      )}

      <div className="-mx-3 flex items-center gap-2 overflow-x-auto px-3 no-scrollbar">
        <button type="button" onClick={() => setCategory(undefined)} className={`catalog-chip rounded-full px-4 py-2 text-[13px] font-semibold whitespace-nowrap ${!activeCategory ? 'catalog-chip-active' : 'text-text-secondary'}`}>{t.nav.all}</button>
        {categories.map((item) => (
          <button key={item.id} type="button" onClick={() => setCategory(activeCategory === item.id ? undefined : item.id)} className={`catalog-chip rounded-full px-4 py-2 text-[13px] font-semibold whitespace-nowrap ${activeCategory === item.id ? 'catalog-chip-active' : 'text-text-secondary'}`}>
            {item.name[lang] || item.name.uz}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2 text-[13px]">
        <SlidersHorizontal className="size-4 shrink-0 text-muted" aria-hidden="true" />
        <select aria-label={t.catalog.brands} value={brand ?? ''} onChange={(event) => setBrand(event.target.value || undefined)} className="min-w-0 flex-1 rounded-xl border border-border-subtle bg-card px-2.5 py-2 font-medium shadow-card">
          <option value="">{uz ? 'Barcha brendlar' : 'Все бренды'}</option>
          {brands.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <select aria-label={t.filters.sort} value={sort} onChange={(event) => setSort(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-border-subtle bg-card px-2.5 py-2 font-medium shadow-card">
          <option value="recommended">{t.filters.recommended}</option>
          <option value="newest">{t.filters.newest}</option>
          <option value="price_asc">{t.filters.cheapest}</option>
          <option value="price_desc">{t.filters.expensive}</option>
        </select>
        <button type="button" aria-pressed={onlyNew} onClick={() => setOnlyNew(!onlyNew)} className={`catalog-chip shrink-0 rounded-xl px-3 py-2 font-semibold ${onlyNew ? 'catalog-chip-active' : 'text-text'}`}>
          {t.filters.newArrival}
        </button>
      </div>

      {data && !isError && <h2 className="section-title">{uz ? 'Mahsulotlar' : 'Товары'} <span className="text-[13px] font-semibold text-muted">· {data.total}</span></h2>}
      {isError && (
        <div role="alert" className="rounded-xl bg-card p-4 text-center text-sm">
          <p className="text-[var(--danger)]">{lang === 'uz' ? 'Katalogni yuklab bo‘lmadi' : 'Не удалось загрузить каталог'}</p>
          <button type="button" onClick={() => void refetch()} className="mt-2 font-semibold text-accent-bright">
            {lang === 'uz' ? 'Qayta urinish' : 'Повторить'}
          </button>
        </div>
      )}

      {isLoading && <div className="grid grid-cols-2 gap-x-3 gap-y-5">{[1, 2, 3, 4].map((item) => <div key={item} className="aspect-[4/5] animate-pulse rounded-2xl bg-card" />)}</div>}
      {!isLoading && !isError && products.length === 0 && (
        <div className="surface rounded-3xl px-5 py-12 text-center">
          <p className="text-lg font-bold text-text">{t.catalog.emptySearch}</p>
          <button type="button" onClick={reset} className="primary-button mt-4 rounded-xl px-5 py-3 text-sm font-bold">{t.catalog.resetFilters}</button>
        </div>
      )}
      {!isLoading && products.length > 0 && <div className="grid grid-cols-2 gap-x-3 gap-y-5">{products.map((product) => <ProductCard key={product.id} product={product} large />)}</div>}
    </div>
  );
}
