import { useState } from 'react'
import { createOrder } from '../api'
import { formatPrice, tg } from '../lib'
import Checkout from './Checkout'

export default function Cart({ cart, setQty, clearCart, phone }) {
  const [checkout, setCheckout] = useState(false)
  const total = cart.reduce((s, x) => s + x.price * x.qty, 0)
  const inTelegram = Boolean(tg()?.initData)

  if (checkout) {
    return (
      <Checkout
        total={total}
        phone={phone}
        onCreated={clearCart}
        onBack={() => setCheckout(false)}
        submit={(f) =>
          createOrder({
            items: cart.map((x) => ({ variant_id: x.variantId, quantity: x.qty })),
            phone: f.phone, full_name: f.full_name, delivery_method: f.delivery_method,
            payment_method: f.payment_method, address: f.address, comment: f.comment,
          })
        }
      />
    )
  }

  if (cart.length === 0) {
    return <div className="p-10 text-center text-slate-400">Savat bo'sh 🛒</div>
  }

  return (
    <div className="p-3">
      <h1 className="mb-3 text-lg font-semibold">Savat</h1>
      <div className="space-y-3">
        {cart.map((x) => (
          <div key={x.variantId} className="flex gap-3 rounded-2xl bg-white p-3 shadow-sm">
            <img src={x.image} alt="" className="h-20 w-20 rounded-xl bg-slate-100 object-cover" />
            <div className="min-w-0 flex-1">
              <div className="line-clamp-2 text-sm font-medium">{x.name}</div>
              <div className="text-xs text-slate-400">{x.label}</div>
              <div className="mt-1 text-sm font-bold">{formatPrice(x.price)}</div>
              <div className="mt-2 flex items-center gap-3">
                <button onClick={() => setQty(x.variantId, x.qty - 1)} className="h-7 w-7 rounded-full bg-slate-100">−</button>
                <span className="text-sm">{x.qty}</span>
                <button onClick={() => setQty(x.variantId, x.qty + 1)} className="h-7 w-7 rounded-full bg-slate-100">+</button>
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between rounded-2xl bg-white p-4 shadow-sm">
        <span className="text-slate-500">Jami</span>
        <span className="text-lg font-bold">{formatPrice(total)}</span>
      </div>
      {!inTelegram && (
        <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-700">Buyurtma berish faqat Telegram ichida ishlaydi.</div>
      )}
      <button
        disabled={!inTelegram}
        onClick={() => setCheckout(true)}
        className="mt-3 w-full rounded-xl bg-blue-600 py-3 font-semibold text-white disabled:bg-slate-300"
      >
        Rasmiylashtirish
      </button>
    </div>
  )
}
