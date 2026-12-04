import { useEffect, useState } from 'react'
import { createImportOrder, getImportBrands, getImportModels } from '../api'
import { formatPrice, tg } from '../lib'
import Checkout from './Checkout'

const chipCls = (on) =>
  `rounded-xl border px-3 py-2 text-sm ${on ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white'}`

function ModelSheet({ model, brandName, onClose, onBuy }) {
  const [color, setColor] = useState('')
  const [storage, setStorage] = useState(null)
  const ready = color && storage

  return (
    <div className="fixed inset-0 z-50 mx-auto max-w-md overflow-y-auto bg-white">
      <button onClick={onClose} className="fixed left-1/2 top-3 z-10 ml-[-11.5rem] rounded-full bg-white/90 px-3 py-1.5 text-sm shadow">← Orqaga</button>
      <img src={model.image_url} alt={model.name} className="aspect-square w-full bg-slate-100 object-cover" />
      <div className="p-4 pb-32">
        <div className="text-xs text-slate-400">{brandName}</div>
        <h1 className="text-lg font-semibold">{model.name}</h1>

        <div className="mt-5 text-sm font-medium text-slate-700">Rangni tanlang</div>
        <div className="mt-2 flex flex-wrap gap-2">
          {model.colors.map((c) => (
            <button key={c} onClick={() => setColor(c)} className={chipCls(color === c)}>{c}</button>
          ))}
        </div>

        <div className="mt-5 text-sm font-medium text-slate-700">Xotirani tanlang</div>
        <div className="mt-2 flex flex-wrap gap-2">
          {model.storages.map((s) => (
            <button key={s.label} onClick={() => setStorage(s)} className={chipCls(storage?.label === s.label)}>
              {s.label}
              <span className="block text-xs text-slate-400">{formatPrice(s.price)}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="fixed bottom-0 left-1/2 w-full max-w-md -translate-x-1/2 border-t bg-white p-3">
        {ready ? (
          <>
            <div className="mb-2 flex items-end justify-between">
              <span className="text-xs text-slate-500">{color} · {storage.label}</span>
              <span className="text-xl font-bold">{formatPrice(storage.price)}</span>
            </div>
            <button onClick={() => onBuy({ color, storage })} className="w-full rounded-xl bg-blue-600 py-3 font-semibold text-white">
              Buyurtma berish
            </button>
          </>
        ) : (
          <div className="py-3 text-center text-sm text-slate-400">Narxni ko'rish uchun rang va xotirani tanlang</div>
        )}
      </div>
    </div>
  )
}

export default function Import({ phone }) {
  const [brands, setBrands] = useState([])
  const [brand, setBrand] = useState(null)
  const [models, setModels] = useState([])
  const [order, setOrder] = useState('new') // new: yangidan eskiga
  const [model, setModel] = useState(null)
  const [buying, setBuying] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    getImportBrands().then(setBrands).catch(() => setError("Serverga ulanib bo'lmadi")).finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (!brand) return
    setLoading(true)
    getImportModels(brand.id, order).then(setModels).catch(() => setError("Serverga ulanib bo'lmadi")).finally(() => setLoading(false))
  }, [brand, order])

  if (buying) {
    return (
      <Checkout
        total={buying.storage.price}
        phone={phone}
        requirePassport
        onBack={() => setBuying(null)}
        submit={(f) =>
          createImportOrder({
            model_id: model.id, color: buying.color, storage: buying.storage.label,
            full_name: f.full_name, phone: f.phone, passport: f.passport,
            delivery_method: f.delivery_method, payment_method: f.payment_method,
            address: f.address, comment: f.comment,
          })
        }
      />
    )
  }

  return (
    <div className="p-3">
      {!brand ? (
        <>
          <h1 className="text-lg font-semibold">🌍 Xorijdan buyurtma</h1>
          <p className="mb-3 text-sm text-slate-500">Brendni tanlang</p>
          {error && <div className="rounded-lg bg-red-50 p-3 text-sm text-red-600">{error}</div>}
          {loading && !error && <div className="mt-6 text-center text-sm text-slate-400">Yuklanmoqda…</div>}
          <div className="grid grid-cols-2 gap-3">
            {brands.map((b) => (
              <button key={b.id} onClick={() => { setBrand(b); setModels([]) }} className="overflow-hidden rounded-2xl bg-white text-center shadow-sm active:scale-[.98] transition">
                <img src={b.logo_url} alt={b.name} className="aspect-square w-full bg-slate-100 object-cover" />
                <div className="p-2 text-sm font-medium">{b.name}</div>
                <div className="pb-2 text-xs text-slate-400">{b.model_count} ta model</div>
              </button>
            ))}
          </div>
          {!loading && !error && brands.length === 0 && <div className="mt-10 text-center text-sm text-slate-400">Hozircha bo'sh</div>}
        </>
      ) : (
        <>
          <div className="mb-3 flex items-center justify-between">
            <button onClick={() => setBrand(null)} className="text-sm text-slate-500">← Brendlar</button>
            <button onClick={() => setOrder(order === 'new' ? 'old' : 'new')} className="rounded-lg bg-white px-3 py-1.5 text-xs shadow-sm">
              {order === 'new' ? '↓ Yangidan eskiga' : '↑ Eskidan yangiga'}
            </button>
          </div>
          <h1 className="mb-3 text-lg font-semibold">{brand.name}</h1>
          {loading && <div className="mt-6 text-center text-sm text-slate-400">Yuklanmoqda…</div>}
          <div className="space-y-2">
            {models.map((m) => (
              <button key={m.id} onClick={() => setModel(m)} className="flex w-full items-center gap-3 rounded-2xl bg-white p-3 text-left shadow-sm active:scale-[.99] transition">
                <img src={m.image_url} alt="" className="h-14 w-14 rounded-xl bg-slate-100 object-cover" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{m.name}</div>
                  <div className="text-xs text-slate-400">{formatPrice(m.min_price)} dan</div>
                </div>
                <span className="text-slate-300">›</span>
              </button>
            ))}
          </div>
        </>
      )}

      {model && !buying && (
        <ModelSheet
          model={model}
          brandName={brand?.name}
          onClose={() => setModel(null)}
          onBuy={(sel) => { if (!tg()?.initData) { window.alert('Buyurtma berish faqat Telegram ichida ishlaydi'); return } setBuying(sel) }}
        />
      )}
    </div>
  )
}
