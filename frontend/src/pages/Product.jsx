import { useEffect, useState } from 'react'
import { getProduct } from '../api'
import { formatPrice, variantLabel } from '../lib'

export default function Product({ p: initial, onClose, onAdd }) {
  const [p, setP] = useState(initial)
  // ochilganda eng yangi qoldiqni serverdan olamiz
  useEffect(() => {
    getProduct(initial.id).then(setP).catch(() => {})
  }, [initial.id])

  const first = p.variants.find((v) => v.stock > 0) ?? p.variants[0]
  const [vid, setVid] = useState(first?.id)
  const [added, setAdded] = useState(false)
  const v = p.variants.find((x) => x.id === vid)

  const add = () => {
    onAdd(p, v)
    setAdded(true)
    setTimeout(() => setAdded(false), 1200)
  }

  return (
    <div className="fixed inset-0 z-50 mx-auto max-w-md overflow-y-auto bg-white">
      <button onClick={onClose} className="fixed left-1/2 top-3 z-10 ml-[-11.5rem] rounded-full bg-white/90 px-3 py-1.5 text-sm shadow">
        ← Orqaga
      </button>
      <img src={p.images[0]} alt={p.name} className="aspect-square w-full bg-slate-100 object-cover" />
      <div className="p-4 pb-28">
        {p.is_new && <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-xs font-semibold text-white">Yangi keldi</span>}
        <div className="mt-2 text-xs text-slate-400">{p.brand?.name} · Artikul: {p.sku}</div>
        <h1 className="mt-1 text-lg font-semibold text-slate-900">{p.name}</h1>
        <div className="mt-1 text-xl font-bold">{formatPrice(v?.price ?? p.price)}</div>
        {p.description && <p className="mt-3 text-sm text-slate-600">{p.description}</p>}

        <div className="mt-5 text-sm font-medium text-slate-700">Variant tanlang</div>
        <div className="mt-2 flex flex-wrap gap-2">
          {p.variants.map((x) => (
            <button
              key={x.id}
              disabled={x.stock === 0}
              onClick={() => setVid(x.id)}
              className={`rounded-xl border px-3 py-2 text-sm ${
                x.id === vid ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-200'
              } ${x.stock === 0 ? 'cursor-not-allowed opacity-40 line-through' : ''}`}
            >
              {variantLabel(x)}
            </button>
          ))}
        </div>
        {v && (
          <div className={`mt-3 text-sm ${v.stock > 0 ? 'text-slate-500' : 'text-red-500'}`}>
            {v.stock > 0 ? `Qoldiq: ${v.stock} ta` : 'Qolmagan'}
          </div>
        )}
      </div>

      <div className="fixed bottom-0 left-1/2 w-full max-w-md -translate-x-1/2 border-t bg-white p-3">
        <button
          disabled={!v || v.stock === 0}
          onClick={add}
          className="w-full rounded-xl bg-blue-600 py-3 font-semibold text-white disabled:bg-slate-300"
        >
          {added ? "✓ Savatga qo'shildi" : "Savatga qo'shish"}
        </button>
      </div>
    </div>
  )
}
