import { useEffect, useState } from 'react'
import { getPaymentInfo } from '../api'
import ReceiptUpload from '../components/ReceiptUpload'
import { formatPrice, tg } from '../lib'

const DELIVERY = [
  { id: 'bts', icon: '🚚', name: 'BTS', hint: 'BTS orqali yetkazish' },
  { id: 'uzpost', icon: '📮', name: 'UzPost', hint: "O'zbekiston pochtasi orqali" },
  { id: 'pickup', icon: '🏬', name: "O'zim olib ketaman", hint: "Do'kondan o'zingiz olib ketasiz" },
]

const input = 'w-full rounded-xl bg-white px-4 py-2.5 text-sm shadow-sm outline-none focus:ring-2 focus:ring-blue-500'
const optionCls = (on) =>
  `flex w-full items-center gap-3 rounded-2xl border-2 bg-white p-3 text-left ${on ? 'border-blue-600' : 'border-transparent shadow-sm'}`

export default function Checkout({ total, phone, requirePassport, submit: submitFn, onCreated, onBack }) {
  const [step, setStep] = useState(1) // 1 ma'lumot, 2 yetkazish, 3 to'lov usuli, 4 to'lov, 5 tayyor
  const [f, setF] = useState({ full_name: '', phone: phone || '+998', passport: '', delivery_method: '', address: '', comment: '', payment_method: 'card' })
  const [order, setOrder] = useState(null)
  const [pay, setPay] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState(false)

  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  const pickup = f.delivery_method === 'pickup'

  useEffect(() => {
    if (step === 4) getPaymentInfo().then(setPay).catch(() => setPay({ card: '', owner: '' }))
  }, [step])

  const next = (from) => {
    setErr('')
    if (from === 1 && (f.full_name.trim().length < 2 || f.phone.replace(/\D/g, '').length < 9)) return setErr('Ism va telefon raqamni kiriting')
    if (from === 1 && requirePassport && !/^[A-Za-z]{2}\d{7}$/.test(f.passport.replace(/\s/g, ''))) return setErr('Pasport seriya va raqamini kiriting: AB1234567')
    if (from === 2) {
      if (!f.delivery_method) return setErr('Yetkazish usulini tanlang')
      if (!pickup && !f.address.trim()) return setErr('Manzilni kiriting')
      if (pickup && f.payment_method === 'cash') { /* ok */ }
      if (!pickup && f.payment_method === 'cash') set('payment_method', 'card')
    }
    setStep(from + 1)
  }

  const submit = async () => {
    setErr('')
    setBusy(true)
    try {
      const o = await submitFn({ ...f, address: pickup ? null : f.address, comment: f.comment || null })
      tg()?.HapticFeedback?.notificationOccurred('success')
      onCreated?.()
      setOrder(o)
      setStep(f.payment_method === 'card' ? 4 : 5)
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  const copyCard = async () => {
    try { await navigator.clipboard.writeText((pay?.card ?? '').replace(/\s/g, '')); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* ignore */ }
  }

  const Err = () => (err ? <div className="rounded-lg bg-red-50 p-3 text-sm text-red-600">{err}</div> : null)
  const Next = ({ from, label = 'Davom etish' }) => (
    <button onClick={() => next(from)} className="w-full rounded-xl bg-blue-600 py-3 font-semibold text-white">{label}</button>
  )

  if (step === 5) {
    return (
      <div className="p-10 text-center">
        <div className="text-5xl">✅</div>
        <h1 className="mt-3 text-lg font-semibold">Buyurtma #{order.id} qabul qilindi</h1>
        <p className="mt-1 text-sm text-slate-500">
          {order.payment_method === 'card'
            ? "Chek adminga yuborildi. To'lov tasdiqlangach, sizga botda xabar keladi."
            : 'Admin buyurtmani tasdiqlaydi, botda xabar keladi.'}
        </p>
        <button onClick={onBack} className="mt-5 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white">Yaxshi</button>
      </div>
    )
  }

  return (
    <div className="space-y-3 p-3">
      <div className="flex items-center justify-between">
        {step < 4 ? <button onClick={() => (step === 1 ? onBack() : setStep(step - 1))} className="text-sm text-slate-500">← Orqaga</button> : <span />}
        <span className="text-xs text-slate-400">{step < 4 ? `${step} / 3` : "To'lov"}</span>
      </div>

      {step === 1 && (
        <>
          <h1 className="text-lg font-semibold">Ma'lumotlaringiz</h1>
          <input className={input} placeholder="Ism familiya" value={f.full_name} onChange={(e) => set('full_name', e.target.value)} />
          <input className={input} placeholder="Telefon: +998901234567" inputMode="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} />
          {requirePassport && (
            <>
              <input className={input} placeholder="Pasport seriya va raqami: AB1234567" value={f.passport} onChange={(e) => set('passport', e.target.value.toUpperCase())} />
              <p className="text-xs text-slate-400">Xorijdan buyurtma uchun pasport ma'lumoti kerak. U faqat admin ga ko'rinadi.</p>
            </>
          )}
          <Err />
          <Next from={1} />
        </>
      )}

      {step === 2 && (
        <>
          <h1 className="text-lg font-semibold">Qanday yetkazib beramiz?</h1>
          {DELIVERY.map((d) => (
            <button key={d.id} onClick={() => set('delivery_method', d.id)} className={optionCls(f.delivery_method === d.id)}>
              <span className="text-2xl">{d.icon}</span>
              <span><span className="block font-medium">{d.name}</span><span className="text-xs text-slate-400">{d.hint}</span></span>
            </button>
          ))}
          {f.delivery_method && !pickup && (
            <textarea rows={2} className={input} placeholder="Manzil: viloyat, shahar, BTS/UzPost bo'limi" value={f.address} onChange={(e) => set('address', e.target.value)} />
          )}
          <input className={input} placeholder="Izoh (ixtiyoriy)" value={f.comment} onChange={(e) => set('comment', e.target.value)} />
          <Err />
          <Next from={2} />
        </>
      )}

      {step === 3 && (
        <>
          <h1 className="text-lg font-semibold">To'lov usuli</h1>
          <button onClick={() => set('payment_method', 'card')} className={optionCls(f.payment_method === 'card')}>
            <span className="text-2xl">💳</span>
            <span><span className="block font-medium">Karta orqali</span><span className="text-xs text-slate-400">Click, Payme yoki bank ilovasi bilan o'tkazasiz, chekni yuborasiz</span></span>
          </button>
          {pickup && (
            <button onClick={() => set('payment_method', 'cash')} className={optionCls(f.payment_method === 'cash')}>
              <span className="text-2xl">💵</span>
              <span><span className="block font-medium">Naqd</span><span className="text-xs text-slate-400">Olib ketganda to'laysiz</span></span>
            </button>
          )}
          <div className="rounded-2xl bg-white p-4 text-sm shadow-sm">
            <div className="flex justify-between"><span className="text-slate-500">Yetkazish</span><span>{DELIVERY.find((d) => d.id === f.delivery_method)?.name}</span></div>
            <div className="mt-1 flex justify-between"><span className="text-slate-500">Jami</span><span className="font-bold">{formatPrice(total)}</span></div>
          </div>
          <Err />
          <button disabled={busy} onClick={submit} className="w-full rounded-xl bg-blue-600 py-3 font-semibold text-white disabled:bg-slate-300">
            {busy ? 'Yuborilmoqda…' : 'Buyurtmani rasmiylashtirish'}
          </button>
        </>
      )}

      {step === 4 && order && (
        <>
          <h1 className="text-lg font-semibold">Buyurtma #{order.id}: to'lov</h1>
          <div className="rounded-2xl bg-white p-4 shadow-sm">
            <div className="text-xs text-slate-400">To'lov summasi</div>
            <div className="text-xl font-bold">{formatPrice(order.total)}</div>
            <div className="mt-3 text-xs text-slate-400">Karta raqami</div>
            {pay?.card ? (
              <>
                <div className="font-mono text-lg tracking-wide">{pay.card}</div>
                {pay.owner && <div className="text-sm text-slate-500">{pay.owner}</div>}
                <button onClick={copyCard} className="mt-2 rounded-lg bg-slate-100 px-3 py-1.5 text-sm">{copied ? '✓ Nusxalandi' : 'Nusxalash'}</button>
              </>
            ) : (
              <div className="text-sm text-amber-600">Karta raqami hali kiritilmagan. Admin bilan bog'laning.</div>
            )}
          </div>
          <p className="text-sm text-slate-500">Summani shu kartaga o'tkazing, so'ng chek rasmini yuboring.</p>
          <ReceiptUpload orderId={order.id} onDone={(o) => { setOrder(o); setStep(5) }} />
          <button onClick={onBack} className="w-full text-center text-sm text-slate-400">Keyinroq yuboraman (Profil → Buyurtmalarim)</button>
        </>
      )}
    </div>
  )
}
