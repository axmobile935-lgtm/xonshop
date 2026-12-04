import { useEffect, useState } from 'react'
import { getOrders } from '../api'
import ReceiptUpload from '../components/ReceiptUpload'
import { formatPrice, tg } from '../lib'

const STATUS = {
  new: ['Yangi', 'bg-blue-100 text-blue-700'],
  confirmed: ['Tasdiqlandi', 'bg-amber-100 text-amber-700'],
  shipped: ["Yo'lda", 'bg-purple-100 text-purple-700'],
  delivered: ['Yetkazildi', 'bg-emerald-100 text-emerald-700'],
  cancelled: ['Bekor qilindi', 'bg-red-100 text-red-700'],
}
const PAY = {
  awaiting: "💳 To'lov kutilmoqda",
  receipt_sent: '🧾 Chek tekshirilmoqda',
  confirmed: "✅ To'lov tasdiqlandi",
  rejected: "❌ To'lov tasdiqlanmadi",
  cancelled: '🚫 Bekor qilingan',
  cash: '💵 Naqd (olib ketishda)',
}
const DELIVERY = { pickup: "O'zim olib ketaman", bts: 'BTS', uzpost: 'UzPost' }

export default function Profile() {
  const u = tg()?.initDataUnsafe?.user
  const inTelegram = Boolean(tg()?.initData)
  const [orders, setOrders] = useState([])
  const [error, setError] = useState('')
  const [openId, setOpenId] = useState(null)

  useEffect(() => {
    if (!inTelegram) return
    getOrders().then(setOrders).catch((e) => setError(e.message))
  }, [inTelegram])

  return (
    <div className="p-4">
      <h1 className="mb-4 text-lg font-semibold">Profil</h1>
      <div className="rounded-2xl bg-white p-4 shadow-sm">
        {u ? (
          <>
            <div className="text-base font-medium">{u.first_name} {u.last_name ?? ''}</div>
            {u.username && <div className="text-sm text-slate-500">@{u.username}</div>}
            <div className="mt-1 text-xs text-slate-400">ID: {u.id}</div>
          </>
        ) : (
          <div className="text-sm text-slate-500">Profil ma'lumotlari Telegram ichida ochilganda ko'rinadi.</div>
        )}
      </div>

      <h2 className="mb-2 mt-5 text-sm font-semibold text-slate-700">Buyurtmalarim</h2>
      {error && <div className="rounded-lg bg-red-50 p-3 text-sm text-red-600">{error}</div>}
      {inTelegram && !error && orders.length === 0 && (
        <div className="rounded-2xl bg-white p-4 text-sm text-slate-400 shadow-sm">Hali buyurtma yo'q</div>
      )}
      <div className="space-y-3">
        {orders.map((o) => {
          const [label, cls] = STATUS[o.status] ?? [o.status, 'bg-slate-100']
          const needReceipt = o.payment_method === 'card' && ['awaiting', 'rejected'].includes(o.payment_status) && o.status !== 'cancelled'
          return (
            <div key={o.id} className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="font-medium">Buyurtma #{o.id}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs ${cls}`}>{label}</span>
              </div>
              <div className="mt-2 space-y-0.5 text-sm text-slate-600">
                {o.items.map((i, k) => (
                  <div key={k}>{i.product_name} <span className="text-slate-400">× {i.quantity}</span></div>
                ))}
              </div>
              <div className="mt-2 text-sm font-bold">{formatPrice(o.total)}</div>
              <div className="mt-1 text-xs text-slate-500">
                {o.order_type === 'import' && <>🌍 Xorijdan · </>}
                {DELIVERY[o.delivery_method] && <>🚚 {DELIVERY[o.delivery_method]} · </>}
                {PAY[o.payment_status]}
              </div>
              {needReceipt && (
                openId === o.id ? (
                  <div className="mt-3">
                    <ReceiptUpload
                      orderId={o.id}
                      onDone={(n) => { setOrders((l) => l.map((x) => (x.id === n.id ? n : x))); setOpenId(null) }}
                    />
                  </div>
                ) : (
                  <button onClick={() => setOpenId(o.id)} className="mt-3 rounded-lg bg-blue-600 px-3 py-1.5 text-sm text-white">
                    Chekni yuborish
                  </button>
                )
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
