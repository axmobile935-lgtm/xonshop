import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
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

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label={t.filters.searchPlaceholder}
          placeholder={t.filters.searchPlaceholder}
          className="w-full rounded-xl bg-card shadow-sm py-2.5 pl-12 pr-10 text-sm text-text outline-none transition focus:border-accent"
        />
        {query && (
          <button type="button" onClick={() => setQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-2 text-muted hover:text-text" aria-label="Qidiruvni tozalash">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
        <button type="button" onClick={() => setCategory(undefined)} className={`rounded-full px-4 py-2 text-sm font-semibold whitespace-nowrap ${!activeCategory ? 'bg-accent text-white' : 'bg-card shadow-sm text-muted'}`}>{t.nav.all}</button>
        {categories.map((item) => (
          <button key={item.id} type="button" onClick={() => setCategory(activeCategory === item.id ? undefined : item.id)} className={`rounded-full px-4 py-2 text-sm font-semibold whitespace-nowrap ${activeCategory === item.id ? 'bg-accent text-white' : 'bg-card shadow-sm text-muted'}`}>
            {item.name[lang] || item.name.uz}
          </button>
        ))}
      </div>

      <div className="flex gap-2 text-sm">
        <select aria-label={t.catalog.brands} value={brand ?? ''} onChange={(event) => setBrand(event.target.value || undefined)} className="min-w-0 flex-1 rounded-lg bg-card px-2 py-2 shadow-sm">
          <option value="">{lang === 'uz' ? 'Barcha brendlar' : 'Все бренды'}</option>
          {brands.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <select aria-label={t.filters.sort} value={sort} onChange={(event) => setSort(event.target.value)} className="min-w-0 flex-1 rounded-lg bg-card px-2 py-2 shadow-sm">
          <option value="recommended">{t.filters.recommended}</option>
          <option value="newest">{t.filters.newest}</option>
          <option value="price_asc">{t.filters.cheapest}</option>
          <option value="price_desc">{t.filters.expensive}</option>
        </select>
        <button type="button" aria-pressed={onlyNew} onClick={() => setOnlyNew(!onlyNew)} className={`shrink-0 rounded-full px-3 py-2 shadow-sm ${onlyNew ? 'bg-accent text-white' : 'bg-card text-text'}`}>
          {t.filters.newArrival}
        </button>
      </div>

      {data && !isError && <p className="text-xs text-muted">{data.total} {lang === 'uz' ? 'ta mahsulot' : 'товаров'}</p>}
      {isError && (
        <div role="alert" className="rounded-xl bg-card p-4 text-center text-sm">
          <p className="text-[var(--danger)]">{lang === 'uz' ? 'Katalogni yuklab bo‘lmadi' : 'Не удалось загрузить каталог'}</p>
          <button type="button" onClick={() => void refetch()} className="mt-2 font-semibold text-accent-bright">
            {lang === 'uz' ? 'Qayta urinish' : 'Повторить'}
          </button>
        </div>
      )}

      {isLoading && <div className="grid grid-cols-2 gap-3">{[1, 2, 3, 4].map((item) => <div key={item} className="aspect-square animate-pulse rounded-2xl bg-card" />)}</div>}
      {!isLoading && !isError && products.length === 0 && (
        <div className="rounded-3xl bg-card px-5 py-12 text-center">
          <p className="text-lg font-bold text-text">{t.catalog.emptySearch}</p>
          <button type="button" onClick={reset} className="mt-4 rounded-xl bg-accent px-5 py-3 text-sm font-bold text-white">{t.catalog.resetFilters}</button>
        </div>
      )}
      {!isLoading && products.length > 0 && <div className="grid grid-cols-2 gap-3">{products.map((product) => <ProductCard key={product.id} product={product} large />)}</div>}
    </div>
  );
}
