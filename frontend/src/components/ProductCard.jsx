import { formatPrice } from '../lib'

export default function ProductCard({ p, onOpen }) {
  return (
    <button
      onClick={() => onOpen(p)}
      className="relative overflow-hidden rounded-2xl bg-white text-left shadow-sm active:scale-[.98] transition"
    >
      {p.is_new && (
        <span className="absolute left-2 top-2 z-10 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-semibold text-white">
          Yangi keldi
        </span>
      )}
      <img src={p.images[0]} alt={p.name} className="aspect-square w-full bg-slate-100 object-cover" />
      <div className="p-3">
        <div className="text-[11px] text-slate-400">{p.brand?.name} · {p.sku}</div>
        <div className="mt-0.5 line-clamp-2 min-h-[2.5rem] text-sm font-medium text-slate-800">{p.name}</div>
        <div className="mt-1 text-sm font-bold text-slate-900">{formatPrice(p.price)}</div>
        {!p.in_stock && <div className="mt-1 text-xs text-red-500">Qolmagan</div>}
      </div>
    </button>
  )
}
