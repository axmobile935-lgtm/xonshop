import { useEffect, useState } from 'react'
import {
  adminCreateImportBrand, adminCreateImportModel, adminDeleteImportBrand, adminDeleteImportModel,
  adminImportBrands, adminUpdateImportBrand, adminUpdateImportModel,
} from '../api'
import { formatPrice } from '../lib'

const input = 'mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500'

function ModelForm({ brand, model, onClose, onSaved }) {
  const [name, setName] = useState(model?.name ?? '')
  const [image, setImage] = useState(model?.image_url ?? '')
  const [colors, setColors] = useState(model?.colors.join(', ') ?? '')
  const [st, setSt] = useState(model ? model.storages.map((s) => ({ label: s.label, price: String(s.price) })) : [{ label: '', price: '' }])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const setRow = (i, k, v) => setSt(st.map((x, j) => (j === i ? { ...x, [k]: v } : x)))

  const save = async () => {
    const body = {
      name, image_url: image || null,
      colors: colors.split(',').map((c) => c.trim()).filter(Boolean),
      storages: st.filter((s) => s.label.trim() && s.price !== '').map((s) => ({ label: s.label.trim(), price: Number(s.price) })),
    }
    if (!body.name.trim() || !body.colors.length || !body.storages.length) return setErr('Nom, kamida bitta rang va xotira + narx kiriting')
    setErr('')
    setBusy(true)
    try {
      onSaved(model ? await adminUpdateImportModel(model.id, body) : await adminCreateImportModel(brand.id, body))
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 mx-auto max-w-md overflow-y-auto bg-slate-50">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-white p-3">
        <button onClick={onClose} className="text-sm text-slate-600">← Orqaga</button>
        <span className="font-semibold">{model ? 'Modelni tahrirlash' : `Yangi model: ${brand.name}`}</span>
        <span className="w-14" />
      </div>
      <div className="space-y-3 p-4 pb-28">
        <label className="block"><span className="text-xs text-slate-500">Model nomi *</span><input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Masalan: Xiaomi 15 Pro" /></label>
        <label className="block"><span className="text-xs text-slate-500">Rasm havolasi (URL)</span><input className={input} value={image} onChange={(e) => setImage(e.target.value)} placeholder="https://..." /></label>
        <label className="block"><span className="text-xs text-slate-500">Ranglar * (vergul bilan)</span><input className={input} value={colors} onChange={(e) => setColors(e.target.value)} placeholder="Black, White, Green" /></label>
        <div className="pt-1 text-sm font-semibold">Xotira va narx *</div>
        {st.map((s, i) => (
          <div key={i} className="flex gap-2">
            <input className={input} value={s.label} onChange={(e) => setRow(i, 'label', e.target.value)} placeholder="256GB" />
            <input type="number" inputMode="numeric" className={input} value={s.price} onChange={(e) => setRow(i, 'price', e.target.value)} placeholder="Narx, so'm" />
            {st.length > 1 && <button onClick={() => setSt(st.filter((_, j) => j !== i))} className="mt-1 px-2 text-red-500">✕</button>}
          </div>
        ))}
        <button onClick={() => setSt([...st, { label: '', price: '' }])} className="text-sm text-blue-600">+ Xotira qo'shish</button>
        {err && <div className="rounded-lg bg-red-50 p-3 text-sm text-red-600">{err}</div>}
      </div>
      <div className="fixed bottom-0 left-1/2 w-full max-w-md -translate-x-1/2 border-t bg-white p-3">
        <button disabled={busy} onClick={save} className="w-full rounded-xl bg-blue-600 py-3 font-semibold text-white disabled:bg-slate-300">{busy ? 'Saqlanmoqda…' : 'Saqlash'}</button>
      </div>
    </div>
  )
}

export default function AdminImport() {
  const [brands, setBrands] = useState([])
  const [open, setOpen] = useState(null)
  const [form, setForm] = useState(null) // brend formasi: { id?, name, logo_url }
  const [mform, setMform] = useState(null) // { brand, model }
  const [err, setErr] = useState('')

  useEffect(() => { adminImportBrands().then(setBrands).catch((e) => setErr(e.message)) }, [])

  const run = async (fn) => {
    setErr('')
    try { setBrands(await fn()); setForm(null); setMform(null) } catch (e) { setErr(e.message) }
  }
  const saveBrand = () => {
    const body = { name: form.name, logo_url: form.logo_url || null }
    if (!form.name.trim()) return setErr('Brend nomini kiriting')
    run(() => (form.id ? adminUpdateImportBrand(form.id, body) : adminCreateImportBrand(body)))
  }
  const confirmRun = (text, fn) => { if (window.confirm(text)) run(fn) }

  return (
    <div>
      {err && <div className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-600">{err}</div>}
      <div className="space-y-3">
        {brands.map((b) => (
          <div key={b.id} className={`rounded-2xl bg-white p-3 shadow-sm ${b.is_active ? '' : 'opacity-60'}`}>
            <div className="flex items-center gap-3">
              <img src={b.logo_url} alt="" className="h-12 w-12 rounded-xl bg-slate-100 object-cover" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{b.name}</div>
                <div className="text-xs text-slate-400">{b.models.length} ta model{!b.is_active && ' · yashirin'}</div>
              </div>
              <button onClick={() => setOpen(open === b.id ? null : b.id)} className="rounded-md bg-blue-50 px-2 py-1 text-xs text-blue-700">{open === b.id ? 'Yopish' : 'Modellar'}</button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button onClick={() => setForm({ id: b.id, name: b.name, logo_url: b.logo_url ?? '' })} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs">Tahrirlash</button>
              <button onClick={() => run(() => adminUpdateImportBrand(b.id, { is_active: !b.is_active }))} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs">{b.is_active ? 'Yashirish' : "Ko'rsatish"}</button>
              <button onClick={() => confirmRun(`"${b.name}" brendi o'chirilsinmi?`, () => adminDeleteImportBrand(b.id))} className="rounded-md bg-red-50 px-2 py-0.5 text-xs text-red-600">O'chirish</button>
            </div>

            {form?.id === b.id && <BrandForm />}

            {open === b.id && (
              <div className="mt-3 space-y-2 border-t pt-3">
                {b.models.map((m) => (
                  <div key={m.id} className={`flex items-center gap-2 rounded-xl bg-slate-50 p-2 ${m.is_active ? '' : 'opacity-60'}`}>
                    <img src={m.image_url} alt="" className="h-10 w-10 rounded-lg bg-slate-100 object-cover" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm">{m.name}</div>
                      <div className="text-xs text-slate-400">{formatPrice(Math.min(...m.storages.map((s) => s.price)))} dan · {m.colors.length} rang</div>
                    </div>
                    <button onClick={() => setMform({ brand: b, model: m })} className="rounded-md bg-white px-2 py-0.5 text-xs shadow-sm">Tahrir</button>
                    <button onClick={() => run(() => adminUpdateImportModel(m.id, { is_active: !m.is_active }))} className="rounded-md bg-white px-2 py-0.5 text-xs shadow-sm">{m.is_active ? '👁' : '🚫'}</button>
                    <button onClick={() => confirmRun(`"${m.name}" o'chirilsinmi?`, () => adminDeleteImportModel(m.id))} className="rounded-md bg-white px-2 py-0.5 text-xs text-red-600 shadow-sm">✕</button>
                  </div>
                ))}
                <button onClick={() => setMform({ brand: b, model: null })} className="text-sm text-blue-600">+ Yangi model</button>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="mt-3">
        {form && !form.id ? <BrandForm /> : (
          <button onClick={() => setForm({ name: '', logo_url: '' })} className="w-full rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white">+ Yangi brend</button>
        )}
      </div>

      {mform && <ModelForm brand={mform.brand} model={mform.model} onClose={() => setMform(null)} onSaved={(t) => { setBrands(t); setMform(null) }} />}
    </div>
  )

  function BrandForm() {
    return (
      <div className="mt-3 space-y-2 rounded-xl bg-slate-50 p-3">
        <input className={input} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Brend nomi" />
        <input className={input} value={form.logo_url} onChange={(e) => setForm({ ...form, logo_url: e.target.value })} placeholder="Logo rasmi havolasi (URL)" />
        <div className="flex gap-2">
          <button onClick={saveBrand} className="flex-1 rounded-lg bg-blue-600 py-2 text-sm text-white">Saqlash</button>
          <button onClick={() => setForm(null)} className="rounded-lg bg-white px-4 py-2 text-sm">✕</button>
        </div>
      </div>
    )
  }
}
