import { useEffect, useState } from 'react'
import { getBrands, getCategories, getProducts } from '../api'
import ProductCard from '../components/ProductCard'

const chip = (active) =>
  `shrink-0 rounded-full px-3 py-1.5 text-sm ${
    active ? 'bg-blue-600 text-white' : 'bg-white text-slate-700 shadow-sm'
  }`

export default function Catalog({ onOpen, refreshKey }) {
  const [cats, setCats] = useState([])
  const [brands, setBrands] = useState([])
  const [q, setQ] = useState('')
  const [cat, setCat] = useState(null)
  const [sub, setSub] = useState(null)
  const [brand, setBrand] = useState('')
  const [sort, setSort] = useState('new')
  const [onlyNew, setOnlyNew] = useState(false)
  const [data, setData] = useState({ items: [], total: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    getCategories().then(setCats).catch(() => {})
    getBrands().then(setBrands).catch(() => {})
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    const t = setTimeout(() => {
      getProducts({ q, category: sub || cat, brand, sort, is_new: onlyNew || undefined })
        .then((d) => !cancelled && setData(d))
        .catch(() => !cancelled && setError("Serverga ulanib bo'lmadi"))
        .finally(() => !cancelled && setLoading(false))
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [q, cat, sub, brand, sort, onlyNew, refreshKey])

  const children = cats.find((c) => c.slug === cat)?.children ?? []

  return (
    <div className="p-3">
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="🔍 Qidirish: nom yoki artikul"
        className="w-full rounded-xl bg-white px-4 py-2.5 text-sm shadow-sm outline-none focus:ring-2 focus:ring-blue-500"
      />

      <div className="no-scrollbar -mx-3 mt-3 flex gap-2 overflow-x-auto px-3">
        <button className={chip(!cat)} onClick={() => { setCat(null); setSub(null) }}>Hammasi</button>
        {cats.map((c) => (
          <button key={c.id} className={chip(cat === c.slug)} onClick={() => { setCat(c.slug); setSub(null) }}>
            {c.name}
          </button>
        ))}
      </div>

      {children.length > 0 && (
        <div className="-mx-3 mt-2 flex gap-2 overflow-x-auto px-3">
          {children.map((c) => (
            <button key={c.id} className={chip(sub === c.slug)} onClick={() => setSub(sub === c.slug ? null : c.slug)}>
              {c.name}
            </button>
          ))}
        </div>
      )}

      <div className="mt-3 flex gap-2 text-sm">
        <select value={brand} onChange={(e) => setBrand(e.target.value)} className="min-w-0 flex-1 rounded-lg bg-white px-2 py-1.5 shadow-sm">
          <option value="">Barcha brendlar</option>
          {brands.map((b) => <option key={b.id} value={b.slug}>{b.name}</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)} className="min-w-0 flex-1 rounded-lg bg-white px-2 py-1.5 shadow-sm">
          <option value="new">Yangilari</option>
          <option value="price_asc">Arzonroq</option>
          <option value="price_desc">Qimmatroq</option>
        </select>
        <button onClick={() => setOnlyNew(!onlyNew)} className={chip(onlyNew)}>Yangi</button>
      </div>

      <div className="mt-3 text-xs text-slate-400">{data.total} ta mahsulot</div>
      {error && <div className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-600">{error}</div>}
      {loading && !error && <div className="mt-6 text-center text-sm text-slate-400">Yuklanmoqda…</div>}

      <div className="mt-2 grid grid-cols-2 gap-3">
        {data.items.map((p) => <ProductCard key={p.id} p={p} onOpen={onOpen} />)}
      </div>
      {!loading && !error && data.items.length === 0 && (
        <div className="mt-10 text-center text-sm text-slate-400">Hech narsa topilmadi</div>
      )}
    </div>
  )
}
