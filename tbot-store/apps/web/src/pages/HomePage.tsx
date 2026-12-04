import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { ProductWithVariants } from '@tbot/shared';
import { ProductCard } from '../components/ProductCard';
import { FilterBar } from '../components/FilterBar';
import { Modal } from '../components/Modal';
import { useStore } from '../context/StoreContext';
import { api } from '../lib/api';

export function HomePage() {
  const { lang, t, department, selectedModelId, setSelectedModelId } = useStore();

  // Filter state
  const [selectedCategory, setSelectedCategory] = useState<string | undefined>();
  const [brand, setBrand] = useState<string>();
  const [sort, setSort] = useState('recommended');
  const [minPrice, setMinPrice] = useState<number | undefined>();
  const [maxPrice, setMaxPrice] = useState<number | undefined>();
  const [conditions, setConditions] = useState<string[]>([]);
  const [storages, setStorages] = useState<number[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState('');

  const { data: modelsData } = useQuery({ queryKey: ['models'], queryFn: api.getModels, staleTime: 60_000 });
  const { data: brandsData } = useQuery({ queryKey: ['brands'], queryFn: api.getBrands, staleTime: 60_000 });
  const { data: catData } = useQuery({ queryKey: ['categories'], queryFn: api.getCategories, staleTime: 60_000 });

  const models = modelsData?.items || [];
  const brands = brandsData?.items || [];
  const categories = catData?.categories.filter((c) => {
    const dept = catData.departments.find((d) => d.slug === department);
    return c.departmentId === dept?.id && c.enabled;
  }) || [];

  const category = categories.find((item) => item.id === selectedCategory)?.id;

  const hasFilters = !!(category || brand || minPrice !== undefined || maxPrice !== undefined || conditions.length || storages.length || searchQuery || sort !== 'recommended');

  const { data: catalogData, isLoading, isError, refetch } = useQuery({
    queryKey: ['catalog', department, category, brand, sort, minPrice, maxPrice, conditions.join(','), storages.join(','), searchQuery, selectedModelId],
    queryFn: () => api.getCatalog({
      department,
      category,
      brand,
      sort,
      minPrice: minPrice === undefined ? undefined : Math.round(minPrice * 100),
      maxPrice: maxPrice === undefined ? undefined : Math.round(maxPrice * 100),
      condition: conditions.join(',') || undefined,
      storage: storages.map((s) => `${s}GB`).join(',') || undefined,
      q: searchQuery || undefined,
      modelId: selectedModelId,
      limit: 50,
    }),
    staleTime: 15_000,
  });

  const allProducts = catalogData?.items || [];

  const selectedModel = models.find((m) => m.id === selectedModelId);
  const compatibleCount = selectedModelId ? allProducts.filter((p) => p.compatibilityMode === 'universal' || p.compatibleModelIds.includes(selectedModelId)).length : 0;

  const filteredModels = modelSearch
    ? models.filter((m) => m.name.toLowerCase().includes(modelSearch.toLowerCase()))
    : models;

  // Group into sections by series (for home view) or category
  const sections = groupBySeries(allProducts, lang);


  const onReset = () => {
    setSelectedCategory(undefined);
    setBrand(undefined);
    setSort('recommended');
    setMinPrice(undefined);
    setMaxPrice(undefined);
    setConditions([]);
    setStorages([]);
    setSearchQuery('');
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Filter bar */}
      <FilterBar
        sort={sort} setSort={setSort}
        minPrice={minPrice} maxPrice={maxPrice}
        setMinPrice={setMinPrice} setMaxPrice={setMaxPrice}
        conditions={conditions} setConditions={setConditions}
        storages={storages} setStorages={setStorages}
        searchQuery={searchQuery} setSearchQuery={setSearchQuery}
        hasFilters={hasFilters} onReset={onReset}
        categories={categories.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            <button
              type="button"
              onClick={() => setSelectedCategory(undefined)}
              className={`px-3 py-1.5 rounded-full text-[12px] font-semibold transition-all whitespace-nowrap min-h-[32px] ${
                !category
                  ? 'bg-accent text-white shadow-sm'
                  : 'bg-card shadow-sm text-muted hover:text-text hover:bg-card-elevated'
                }`}
            >
              {t.nav.all || 'Barchasi'}
            </button>
            {categories.map((cat) => {
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(active ? undefined : cat.id)}
                  className={`px-3 py-1.5 rounded-full text-[12px] font-medium transition-all whitespace-nowrap min-h-[32px] ${
                    active
                      ? 'bg-accent text-white font-semibold shadow-sm'
                      : 'bg-card shadow-sm text-muted hover:text-text hover:bg-card-elevated'
                    }`}
                >
                  <span>{cat.name[lang] ?? cat.name.uz}</span>
                </button>
              );
            })}
          </div>
        )}
        brandFilter={
          <select
            aria-label={t.catalog.brands}
            value={brand ?? ''}
            onChange={(event) => setBrand(event.target.value || undefined)}
            className="w-full rounded-lg bg-card px-3 py-2 text-sm text-text shadow-sm"
          >
            <option value="">{lang === 'uz' ? 'Barcha brendlar' : 'Все бренды'}</option>
            {brands.filter((item) => item.enabled).map((item) => (
              <option key={item.id} value={item.id}>{item.name}</option>
            ))}
          </select>
        }
      />

      {/* Compatibility banner */}
      {department === 'mobile' && (
        selectedModel ? (
          <div className="bg-card rounded-2xl p-3 flex items-center justify-between gap-2.5">
            <div className="flex-1 min-w-0">
              <p className="text-[10px] text-muted uppercase tracking-wider font-semibold">{t.compatibility.yourPhone}</p>
              <p className="text-[14px] font-bold text-accent-bright truncate">{selectedModel.name}</p>
              <p className="text-[11px] text-muted">{t.compatibility.compatibleCount.replace('{n}', String(compatibleCount))}</p>
            </div>
            <div className="flex items-center gap-1.5 flex-shrink-0">
              <button
                type="button"
                onClick={() => setModelPickerOpen(true)}
                className="px-2.5 py-1.5 rounded-xl bg-accent text-white text-[12px] font-semibold min-h-[32px]"
              >
                {t.compatibility.change}
              </button>
              <button
                type="button"
                onClick={() => setSelectedModelId(undefined)}
                className="px-2 py-1.5 rounded-xl bg-input text-muted hover:text-text text-[12px] min-h-[32px]"
              >
                ✕
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setModelPickerOpen(true)}
            className="text-left bg-card hover:bg-card-elevated rounded-2xl p-3 transition-colors active:scale-[0.99]"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-input flex items-center justify-center flex-shrink-0 text-base">
                📱
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-semibold text-text truncate">{t.compatibility.title}</p>
                <p className="text-[11px] text-muted truncate">{t.compatibility.subtitle}</p>
              </div>
              <span className="text-muted text-xs">›</span>
            </div>
          </button>
        )
      )}

      {/* Loading skeleton */}
      {isLoading && (
        <div className="grid grid-cols-2 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="aspect-square rounded-2xl bg-card animate-pulse" />
          ))}
        </div>
      )}

      {isError && (
        <div role="alert" className="rounded-xl bg-card p-4 text-center text-sm">
          <p className="text-[var(--danger)]">{lang === 'uz' ? 'Katalogni yuklab bo‘lmadi' : 'Не удалось загрузить каталог'}</p>
          <button type="button" onClick={() => void refetch()} className="mt-2 font-semibold text-accent-bright">
            {lang === 'uz' ? 'Qayta urinish' : 'Повторить'}
          </button>
        </div>
      )}

      {/* Empty state */}
      {!isLoading && !isError && allProducts.length === 0 && (
        <div className="text-center py-12 px-4 bg-card rounded-2xl">
          <span className="text-4xl mb-3 block">🔍</span>
          <p className="text-text font-semibold text-[15px]">{t.catalog.emptySearch}</p>
          <p className="text-muted text-[12px] mt-1">Boshqa so'z bilan qidirib ko'ring yoki filtrlarni tozalang.</p>
          {hasFilters && (
            <button
              type="button"
              onClick={onReset}
              className="mt-3.5 px-4 py-2 rounded-xl bg-accent text-white font-semibold text-[13px] min-h-[38px]"
            >
              {t.catalog.resetFilters}
            </button>
          )}
        </div>
      )}

      {catalogData && !isError && (
        <p className="text-xs text-muted">{catalogData.total} {lang === 'uz' ? 'ta mahsulot' : 'товаров'}</p>
      )}

      {/* Product sections */}
      {!isLoading && sections.map((section) => (
        <Section key={section.title} title={section.title} products={section.products} />
      ))}

      {/* Not found CTA */}
      {!isLoading && allProducts.length > 0 && (
        <div className="mt-1 p-3.5 bg-card rounded-2xl text-center">
          <p className="text-[13px] font-medium text-text mb-2">{t.catalog.notFoundTitle}</p>
          <Link to="/profile?wishes=1" className="inline-flex items-center px-4 py-2 rounded-xl bg-accent text-white font-semibold text-[13px] min-h-[38px]">
            {t.catalog.notFoundCta}
          </Link>
        </div>
      )}

      {/* Model Picker Modal */}
      <Modal open={modelPickerOpen} onClose={() => { setModelPickerOpen(false); setModelSearch(''); }} title={t.compatibility.selectPlaceholder}>
        <div className="flex flex-col gap-2.5">
          <input type="search" value={modelSearch} onChange={(e) => setModelSearch(e.target.value)}
            placeholder="Qidirish..."
            className="bg-input border border-border/80 rounded-2xl px-4 py-2.5 text-[13.5px] text-text placeholder:text-muted focus:outline-none focus:border-accent/60" />
          {selectedModelId && (
            <button type="button" onClick={() => { setSelectedModelId(undefined); setModelPickerOpen(false); }}
              className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-red-500/30 bg-red-500/10 text-red-400 font-medium text-[13px] min-h-[42px]">
              ✕ {t.compatibility.allPhones}
            </button>
          )}
          <div className="flex flex-col gap-1.5 max-h-[60vh] overflow-y-auto no-scrollbar">
            {filteredModels.map((m) => (
              <button key={m.id} type="button"
                onClick={() => { setSelectedModelId(m.id); setModelPickerOpen(false); setModelSearch(''); }}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border transition-colors min-h-[44px] ${selectedModelId === m.id ? 'border-accent-bright/60 bg-accent/15 text-accent-bright font-semibold' : 'border-border/60 bg-input/70 text-text hover:border-accent/30'}`}>
                <span className="text-[13.5px]">{m.name}</span>
                {selectedModelId === m.id && <span className="w-5 h-5 rounded-full bg-accent-bright flex items-center justify-center text-black text-[11px] font-bold">✓</span>}
              </button>
            ))}
          </div>
        </div>
      </Modal>
    </div>
  );
}

function groupBySeries(products: ProductWithVariants[], lang: string): Array<{ title: string; products: ProductWithVariants[] }> {
  const map = new Map<string, ProductWithVariants[]>();
  for (const p of products) {
    const key = p.series || (lang === 'ru' ? 'Другие' : 'Boshqalar');
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(p);
  }
  return Array.from(map.entries()).map(([title, products]) => ({ title: title.toUpperCase(), products }));
}

function Section({ title, products }: { title: string; products: ProductWithVariants[] }) {
  const [expanded, setExpanded] = useState(true);

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between py-1 px-0.5 group"
      >
        <span className="text-[11px] font-bold text-muted tracking-wider uppercase flex items-center gap-1.5">
          <span>{title}</span>
          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-input text-muted font-normal">
            {products.length}
          </span>
        </span>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-muted group-hover:text-text transition-colors" />
        ) : (
          <ChevronDown className="w-4 h-4 text-muted group-hover:text-text transition-colors" />
        )}
      </button>

      {expanded && (
        <div className="grid grid-cols-2 gap-3">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} large />
          ))}
        </div>
      )}
    </div>
  );
}
