import { useEffect, useState } from 'react'
import { adminOrders, adminProducts, adminSetStatus, adminUpdateProduct } from '../api'
import AdminCategories from '../components/AdminCategories'
import AdminImport from '../components/AdminImport'
import AdminProductForm from '../components/AdminProductForm'
import { formatPrice } from '../lib'

const STATUS = {
  new: ['Yangi', 'bg-blue-100 text-blue-700'],
  confirmed: ['Tasdiqlandi', 'bg-amber-100 text-amber-700'],
  shipped: ["Yo'lda", 'bg-purple-100 text-purple-700'],
  delivered: ['Yetkazildi', 'bg-emerald-100 text-emerald-700'],
  cancelled: ['Bekor qilindi', 'bg-red-100 text-red-700'],
}

const DELIVERY = { pickup: "O'zim olib ketadi", bts: 'BTS', uzpost: 'UzPost' }
const PAY = {
  awaiting: "to'lov kutilmoqda", receipt_sent: 'chek yuborilgan', confirmed: "to'lov tasdiqlangan",
  rejected: "to'lov rad etilgan", cancelled: 'bekor', cash: 'naqd',
}

const chip = (active) =>
  `shrink-0 rounded-full px-3 py-1.5 text-sm ${active ? 'bg-blue-600 text-white' : 'bg-white text-slate-700 shadow-sm'}`

function Orders() {
  const [status, setStatus] = useState('')
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')

  const load = () => {
    setLoading(true)
    setErr('')
    adminOrders(status).then(setOrders).catch((e) => setErr(e.message)).finally(() => setLoading(false))
  }
  useEffect(load, [status]) // eslint-disable-line

  const change = async (o, s) => {
    if (s === 'cancelled' && !window.confirm(`#${o.id} buyurtma bekor qilinsinmi? Mahsulotlar omborga qaytadi.`)) return
    try {
      const n = await adminSetStatus(o.id, s)
      setOrders((l) => l.map((x) => (x.id === n.id ? n : x)))
    } catch (e) {
      window.alert(e.message)
    }
  }

  return (
    <div>
      <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3">
        <button className={chip(!status)} onClick={() => setStatus('')}>Hammasi</button>
        {Object.entries(STATUS).map(([k, [label]]) => (
          <button key={k} className={chip(status === k)} onClick={() => setStatus(k)}>{label}</button>
        ))}
        <button className={chip(false)} onClick={load}>🔄</button>
      </div>

      {err && <div className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-600">{err}</div>}
      {loading && <div className="mt-6 text-center text-sm text-slate-400">Yuklanmoqda…</div>}
      {!loading && !err && orders.length === 0 && <div className="mt-8 text-center text-sm text-slate-400">Buyurtma yo'q</div>}

      <div className="mt-3 space-y-3">
        {orders.map((o) => {
          const [label, cls] = STATUS[o.status] ?? [o.status, 'bg-slate-100']
          return (
            <div key={o.id} className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="font-semibold">#{o.id}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs ${cls}`}>{label}</span>
              </div>
              <div className="mt-1 text-xs text-slate-400">{new Date(o.created_at).toLocaleString('ru-RU')}</div>
              <div className="mt-2 text-sm">
                {o.customer_name}
                {o.customer_username && (
                  <a className="ml-1 text-blue-600" href={`https://t.me/${o.customer_username}`}>@{o.customer_username}</a>
                )}
              </div>
              <a className="text-sm text-blue-600" href={`tel:${o.phone}`}>{o.phone}</a>
              <div className="text-sm text-slate-600">🚚 {DELIVERY[o.delivery_method] ?? '—'} · 💳 {PAY[o.payment_status] ?? '—'}</div>
              {o.order_type === 'import' && <div className="text-sm font-medium text-purple-700">🌍 Xorijdan buyurtma · 🛂 {o.passport}</div>}
              {o.address && <div className="text-sm text-slate-600">📍 {o.address}</div>}
              {o.comment && <div className="text-sm text-slate-600">💬 {o.comment}</div>}
              <div className="mt-2 space-y-0.5 border-t pt-2 text-sm text-slate-700">
                {o.items.map((i, k) => (
                  <div key={k}>
                    {i.product_name} <span className="text-slate-400">({i.variant_label}) × {i.quantity}</span>
                  </div>
                ))}
              </div>
              <div className="mt-2 font-bold">{formatPrice(o.total)}</div>
              {o.status !== 'cancelled' && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {Object.entries(STATUS)
                    .filter(([k]) => k !== o.status)
                    .map(([k, [l]]) => (
                      <button
                        key={k}
                        onClick={() => change(o, k)}
                        className={`rounded-lg border px-2.5 py-1 text-xs ${k === 'cancelled' ? 'border-red-200 text-red-600' : 'border-slate-200 text-slate-700'}`}
                      >
                        {l}
                      </button>
                    ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Products() {
  const [q, setQ] = useState('')
  const [items, setItems] = useState([])
  const [err, setErr] = useState('')
  const [edit, setEdit] = useState(undefined) // undefined: yopiq, null: yangi, obyekt: tahrir

  useEffect(() => {
    const t = setTimeout(() => {
      setErr('')
      adminProducts(q).then(setItems).catch((e) => setErr(e.message))
    }, 300)
    return () => clearTimeout(t)
  }, [q])

  const replace = (n) => setItems((l) => (l.some((x) => x.id === n.id) ? l.map((x) => (x.id === n.id ? n : x)) : [n, ...l]))

  const toggle = async (p, field) => {
    try { replace(await adminUpdateProduct(p.id, { [field]: !p[field] })) } catch (e) { window.alert(e.message) }
  }

  return (
    <div>
      <div className="flex gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="🔍 Nom yoki artikul"
          className="min-w-0 flex-1 rounded-xl bg-white px-4 py-2.5 text-sm shadow-sm outline-none focus:ring-2 focus:ring-blue-500"
        />
        <button onClick={() => setEdit(null)} className="shrink-0 rounded-xl bg-blue-600 px-3 text-sm font-semibold text-white">
          + Yangi
        </button>
      </div>

      {err && <div className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-600">{err}</div>}
      <div className="mt-3 space-y-3">
        {items.map((p) => (
          <div key={p.id} className={`flex gap-3 rounded-2xl bg-white p-3 shadow-sm ${p.is_active ? '' : 'opacity-60'}`}>
            <img src={p.images[0]} alt="" className="h-16 w-16 rounded-xl bg-slate-100 object-cover" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{p.name}</div>
              <div className="text-xs text-slate-400">{p.sku} · qoldiq: {p.variants.reduce((s, v) => s + v.stock, 0)}</div>
              <div className="text-sm font-bold">{formatPrice(p.price)}</div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <button onClick={() => toggle(p, 'is_new')} className={`rounded-md px-2 py-0.5 text-xs ${p.is_new ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                  {p.is_new ? '✓ Yangi' : 'Yangi emas'}
                </button>
                <button onClick={() => toggle(p, 'is_active')} className={`rounded-md px-2 py-0.5 text-xs ${p.is_active ? 'bg-slate-100 text-slate-600' : 'bg-red-100 text-red-600'}`}>
                  {p.is_active ? "Ko'rinadi" : 'Yashirin'}
                </button>
                <button onClick={() => setEdit(p)} className="rounded-md bg-blue-50 px-2 py-0.5 text-xs text-blue-700">Tahrirlash</button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {edit !== undefined && (
        <AdminProductForm product={edit} onClose={() => setEdit(undefined)} onSaved={(n) => { replace(n); setEdit(undefined) }} />
      )}
    </div>
  )
}

export default function Admin() {
  const [sec, setSec] = useState('orders')
  return (
    <div className="p-3">
      <h1 className="mb-3 text-lg font-semibold">⚙️ Admin</h1>
      <div className="mb-3 flex gap-2">
        <button className={chip(sec === 'orders')} onClick={() => setSec('orders')}>Buyurtmalar</button>
        <button className={chip(sec === 'products')} onClick={() => setSec('products')}>Mahsulotlar</button>
        <button className={chip(sec === 'categories')} onClick={() => setSec('categories')}>Bo'limlar</button>
        <button className={chip(sec === 'import')} onClick={() => setSec('import')}>Xorijdan</button>
      </div>
      {sec === 'orders' ? <Orders /> : sec === 'products' ? <Products /> : sec === 'import' ? <AdminImport /> : <AdminCategories />}
    </div>
  )
}
