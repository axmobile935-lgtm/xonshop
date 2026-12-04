import React, { useState, useMemo } from 'react';
import { ChevronDown, X, SlidersHorizontal } from 'lucide-react';
import { Modal } from './Modal';
import { useStore } from '../context/StoreContext';

interface FilterBarProps {
  sort: string;
  setSort: (s: string) => void;
  minPrice: number | undefined;
  maxPrice: number | undefined;
  setMinPrice: (v: number | undefined) => void;
  setMaxPrice: (v: number | undefined) => void;
  conditions: string[];
  setConditions: (v: string[]) => void;
  storages: number[];
  setStorages: (v: number[]) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  hasFilters: boolean;
  onReset: () => void;
  categories?: React.ReactNode;
  brandFilter?: React.ReactNode;
}

type FilterPanel = 'sort' | 'price' | 'condition' | 'storage' | null;

export function FilterBar(props: FilterBarProps) {
  const { t } = useStore();
  const [openPanel, setOpenPanel] = useState<FilterPanel>(null);

  const sortOptions = [
    { value: 'recommended', label: t.filters.recommended },
    { value: 'newest', label: t.filters.newest },
    { value: 'price_asc', label: t.filters.cheapest },
    { value: 'price_desc', label: t.filters.expensive },
  ];

  const storageOptions = [128, 256, 512];
  const conditionOptions = [
    { value: 'new', label: t.filters.condNew },
    { value: 'openbox', label: t.filters.condOpenbox },
    { value: 'used', label: t.filters.condUsed },
  ];

  const toggleCondition = (v: string) => {
    if (props.conditions.includes(v)) {
      props.setConditions(props.conditions.filter((c) => c !== v));
    } else {
      props.setConditions([...props.conditions, v]);
    }
  };
  const toggleStorage = (v: number) => {
    if (props.storages.includes(v)) props.setStorages(props.storages.filter((s) => s !== v));
    else props.setStorages([...props.storages, v]);
  };

  const minPriceVal = props.minPrice ?? 0;
  const maxPriceVal = props.maxPrice ?? 2000;
  const PRICE_MAX = 3000;

  const currentSortLabel = sortOptions.find((o) => o.value === props.sort)?.label || t.filters.sort;

  const hasPrice = props.minPrice !== undefined || props.maxPrice !== undefined;
  const hasCond = props.conditions.length > 0;
  const hasStorage = props.storages.length > 0;

  const condLabel = (() => {
    if (!hasCond) return t.filters.condition;
    if (props.conditions.length === 1) {
      return conditionOptions.find((o) => o.value === props.conditions[0])?.label || t.filters.condition;
    }
    return `${t.filters.condition} (${props.conditions.length})`;
  })();

  const storageLabel = (() => {
    if (!hasStorage) return t.filters.storage;
    if (props.storages.length === 1) return `${props.storages[0]}GB`;
    return `${t.filters.storage} (${props.storages.length})`;
  })();

  const chipBtn = (label: string, active: boolean, onClick: () => void) => (
    <button
      key={label}
      type="button"
      onClick={onClick}
      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium transition-all whitespace-nowrap min-h-[32px] ${
        active
          ? 'bg-accent text-white shadow-sm'
          : 'bg-card shadow-sm text-text-secondary hover:text-text hover:bg-card-elevated'
      }`}
    >
      <span className="truncate max-w-[120px]">{label}</span>
      <ChevronDown className={`w-3.5 h-3.5 flex-shrink-0 transition-transform ${active ? 'rotate-180' : ''}`} />
    </button>
  );

  return (
    <div className="flex flex-col gap-2">
      {/* Search Input */}
      <div className="relative">
        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted text-xs pointer-events-none">🔍</span>
        <input
          type="search"
          value={props.searchQuery}
          onChange={(e) => props.setSearchQuery(e.target.value)}
          aria-label={t.filters.searchPlaceholder}
          placeholder={t.filters.searchPlaceholder}
          className="w-full bg-card shadow-sm rounded-xl pl-9 pr-8 py-2.5 text-[13px] text-text placeholder:text-muted focus:outline-none focus:ring-1 focus:ring-accent transition-all"
        />
        {props.searchQuery && (
          <button
            type="button"
            onClick={() => props.setSearchQuery('')}
            aria-label={t.filters.clear}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-text p-1"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {props.categories}
      {props.brandFilter}

      {/* Filter chips row */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
        {chipBtn(currentSortLabel, openPanel === 'sort', () => setOpenPanel(openPanel === 'sort' ? null : 'sort'))}
        {chipBtn(
          hasPrice ? `$${minPriceVal}–$${maxPriceVal}` : t.filters.price,
          hasPrice || openPanel === 'price',
          () => setOpenPanel(openPanel === 'price' ? null : 'price')
        )}
        {chipBtn(
          condLabel,
          hasCond || openPanel === 'condition',
          () => setOpenPanel(openPanel === 'condition' ? null : 'condition')
        )}
        {chipBtn(
          storageLabel,
          hasStorage || openPanel === 'storage',
          () => setOpenPanel(openPanel === 'storage' ? null : 'storage')
        )}
        {props.hasFilters && (
          <button
            type="button"
            onClick={props.onReset}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-red-500/15 text-red-400 text-[11.5px] font-medium hover:bg-red-500/25 whitespace-nowrap min-h-[32px]"
          >
            <X className="w-3 h-3" />
            <span>{t.filters.clear}</span>
          </button>
        )}
      </div>

      {/* Sort Modal */}
      <Modal open={openPanel === 'sort'} onClose={() => setOpenPanel(null)} title={t.filters.sort}>
        <div className="flex flex-col gap-2">
          {sortOptions.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => { props.setSort(opt.value); setOpenPanel(null); }}
              className={`flex items-center justify-between px-4 py-3.5 rounded-xl border transition-colors min-h-[52px] ${
                props.sort === opt.value
                  ? 'border-accent-bright/60 bg-accent/10 text-accent-bright'
                  : 'border-border bg-input text-text hover:border-accent/40'
              }`}
            >
              <span className="font-medium">{opt.label}</span>
              {props.sort === opt.value && <span className="w-5 h-5 rounded-full bg-accent-bright flex items-center justify-center text-black text-[12px]">✓</span>}
            </button>
          ))}
        </div>
      </Modal>

      {/* Price Range Modal */}
      <Modal
        open={openPanel === 'price'}
        onClose={() => setOpenPanel(null)}
        title={t.filters.price}
        footer={
          <div className="flex gap-3">
            <button type="button" onClick={() => { props.setMinPrice(undefined); props.setMaxPrice(undefined); setOpenPanel(null); }}
              className="flex-1 py-3 rounded-xl border border-border bg-input text-text font-semibold min-h-[48px]">
              {t.filters.clear}
            </button>
            <button type="button" onClick={() => setOpenPanel(null)}
              className="flex-1 py-3 rounded-xl bg-accent text-white font-semibold min-h-[48px]">
              {t.filters.show}
            </button>
          </div>
        }
      >
        <div className="flex flex-col gap-5">
          {/* Range display */}
          <div className="flex items-center gap-3">
            <div className="flex-1 bg-input border border-accent-bright/60 rounded-xl px-3 py-2.5 text-center">
              <p className="text-[11px] text-muted uppercase tracking-wide mb-0.5">{t.filters.from}</p>
              <p className="text-[16px] font-bold text-accent-bright">$ {minPriceVal}</p>
            </div>
            <div className="text-muted">—</div>
            <div className="flex-1 bg-input border border-border rounded-xl px-3 py-2.5 text-center">
              <p className="text-[11px] text-muted uppercase tracking-wide mb-0.5">{t.filters.to}</p>
              <p className="text-[16px] font-bold text-text">$ {maxPriceVal}</p>
            </div>
          </div>

          {/* Dual range slider */}
          <div className="relative h-6 mt-2">
            <div className="absolute top-1/2 -translate-y-1/2 left-0 right-0 h-1.5 rounded-full bg-border">
              <div
                className="absolute h-full bg-accent-bright/70 rounded-full"
                style={{
                  left: `${(minPriceVal / PRICE_MAX) * 100}%`,
                  right: `${100 - (maxPriceVal / PRICE_MAX) * 100}%`,
                }}
              />
            </div>
            <input
              type="range" min={0} max={PRICE_MAX} step={10}
              value={minPriceVal}
              onChange={(e) => { const v = Number(e.target.value); props.setMinPrice(v > 0 ? v : undefined); }}
              className="dual-range absolute inset-0 w-full"
            />
            <input
              type="range" min={0} max={PRICE_MAX} step={10}
              value={maxPriceVal}
              onChange={(e) => { const v = Number(e.target.value); props.setMaxPrice(v < PRICE_MAX ? v : undefined); }}
              className="dual-range absolute inset-0 w-full"
            />
          </div>

          {/* Preset chips */}
          <div className="grid grid-cols-3 gap-2">
            {[{ min: 0, max: 250 }, { min: 250, max: 400 }, { min: 400, max: 600 }, { min: 600, max: 800 }, { min: 800, max: 1000 }, { min: 1000, max: PRICE_MAX }].map((r) => (
              <button key={r.min} type="button"
                onClick={() => { props.setMinPrice(r.min > 0 ? r.min * 100 : undefined); props.setMaxPrice(r.max < PRICE_MAX ? r.max * 100 : undefined); }}
                className="py-2 rounded-xl border border-border bg-input text-[13px] font-medium text-text hover:border-accent/40 min-h-[40px]">
                ${r.min}–{r.max === PRICE_MAX ? '1000+' : `$${r.max}`}
              </button>
            ))}
          </div>
        </div>
      </Modal>

      {/* Condition Modal */}
      <Modal open={openPanel === 'condition'} onClose={() => setOpenPanel(null)} title={t.filters.condition}
        footer={
          <div className="flex gap-3">
            <button type="button" onClick={() => { props.setConditions([]); setOpenPanel(null); }}
              className="flex-1 py-3 rounded-xl border border-border bg-input text-text font-semibold min-h-[48px]">{t.filters.clear}</button>
            <button type="button" onClick={() => setOpenPanel(null)}
              className="flex-1 py-3 rounded-xl bg-accent text-white font-semibold min-h-[48px]">{t.filters.show}</button>
          </div>
        }
      >
        <div className="flex flex-col gap-2.5">
          {conditionOptions.map((opt) => {
            const checked = props.conditions.includes(opt.value);
            return (
              <button key={opt.value} type="button" onClick={() => toggleCondition(opt.value)}
                className={`flex items-center gap-3 px-4 py-3.5 rounded-xl border transition-colors min-h-[52px] ${checked ? 'border-accent-bright/50 bg-accent/10' : 'border-border bg-input hover:border-accent/30'}`}>
                <span className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-colors ${checked ? 'border-accent-bright bg-accent-bright' : 'border-muted'}`}>
                  {checked && <span className="text-black text-[11px] font-bold">✓</span>}
                </span>
                <span className="font-medium text-text">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </Modal>

      {/* Storage Modal */}
      <Modal open={openPanel === 'storage'} onClose={() => setOpenPanel(null)} title={t.filters.storage}
        footer={
          <div className="flex gap-3">
            <button type="button" onClick={() => { props.setStorages([]); setOpenPanel(null); }}
              className="flex-1 py-3 rounded-xl border border-border bg-input text-text font-semibold min-h-[48px]">{t.filters.clear}</button>
            <button type="button" onClick={() => setOpenPanel(null)}
              className="flex-1 py-3 rounded-xl bg-accent text-white font-semibold min-h-[48px]">{t.filters.show}</button>
          </div>
        }
      >
        <div className="flex flex-col gap-2.5">
          {storageOptions.map((gb) => {
            const checked = props.storages.includes(gb);
            return (
              <button key={gb} type="button" onClick={() => toggleStorage(gb)}
                className={`flex items-center gap-3 px-4 py-3.5 rounded-xl border transition-colors min-h-[52px] ${checked ? 'border-accent-bright/50 bg-accent/10' : 'border-border bg-input hover:border-accent/30'}`}>
                <span className={`w-5 h-5 rounded border-2 flex items-center justify-center ${checked ? 'border-accent-bright bg-accent-bright' : 'border-muted'}`}>
                  {checked && <span className="text-black text-[11px] font-bold">✓</span>}
                </span>
                <span className="font-medium text-text">{gb}GB</span>
              </button>
            );
          })}
        </div>
      </Modal>
    </div>
  );
}
