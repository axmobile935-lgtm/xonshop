import { useEffect, useState } from 'react'
import {
  adminAddVariant,
  adminCreateProduct,
  adminUpdateProduct,
  adminUpdateVariant,
  adminUploadImage,
  getCategories,
} from '../api'

const input = 'mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500'
const num = (s) => (s === '' || s === null ? null : Number(s))
const emptyVariant = () => ({
  color: '',
  model: '',
  size: '',
  stock: '0',
  price_override: '',
})

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="text-xs text-slate-500">{label}</span>
      {children}
    </label>
  )
}

export default function AdminProductForm({ product, onClose, onSaved }) {
  const isNew = !product

  const [cats, setCats] = useState([])
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [err, setErr] = useState('')
  const [file, setFile] = useState(null)

  const [f, setF] = useState(() => ({
    sku: product?.sku ?? '',
    name: product?.name ?? '',
    brand: product?.brand?.name ?? '',
    category_slug: product?.category?.slug ?? '',
    price: product?.price ?? '',
    old_price: product?.old_price ?? '',
    description: product?.description ?? '',
    image_url: product?.images?.[0] ?? '',
    is_new: product?.is_new ?? false,
    is_active: product?.is_active ?? true,
  }))

  const [vars, setVars] = useState(() =>
    product
      ? product.variants.map((v) => ({
          id: v.id,
          color: v.color ?? '',
          model: v.model ?? '',
          size: v.size ?? '',
          stock: String(v.stock),
          price_override:
            v.price !== product.price ? String(v.price) : '',
        }))
      : [emptyVariant()],
  )

  useEffect(() => {
    getCategories().then(setCats).catch(() => {})
  }, [])

  const options = cats.flatMap((c) =>
    c.children.length
      ? c.children.map((s) => ({
          slug: s.slug,
          label: `${c.name} / ${s.name}`,
        }))
      : [{ slug: c.slug, label: c.name }],
  )

  const set = (k) => (e) =>
    setF({
      ...f,
      [k]:
        e.target.type === 'checkbox'
          ? e.target.checked
          : e.target.value,
    })

  const setVar = (i, k, v) =>
    setVars(vars.map((x, j) =>
      j === i ? { ...x, [k]: v } : x
    ))

  const payload = (v) => ({
    color: v.color || null,
    model: v.model || null,
    size: v.size || null,
    stock: Number(v.stock || 0),
    price_override: num(v.price_override),
  })

  const uploadImage = async (selectedFile) => {
    if (!selectedFile) return

    setErr('')

    const allowed = [
      'image/jpeg',
      'image/png',
      'image/webp',
    ]

    if (!allowed.includes(selectedFile.type)) {
      setErr('Faqat JPG, PNG yoki WEBP rasm tanlang')
      return
    }

    if (selectedFile.size > 10 * 1024 * 1024) {
      setErr('Rasm hajmi 10 MB dan oshmasin')
      return
    }

    setUploading(true)

    try {
      const result = await adminUploadImage(selectedFile)

      if (!result.url) {
        throw new Error('Server rasm manzilini qaytarmadi')
      }

      setF((old) => ({
        ...old,
        image_url: result.url,
      }))

      setFile(selectedFile)
    } catch (e) {
      setErr(e.message || 'Rasm yuklanmadi')
    } finally {
      setUploading(false)
    }
  }

  const save = async () => {
    if (uploading) {
      setErr('Rasm yuklanishini kuting')
      return
    }

    if (
      !f.name.trim() ||
      !f.category_slug ||
      !f.price ||
      (isNew && !f.sku.trim())
    ) {
      setErr('Artikul, nom, kategoriya va narxni kiriting')
      return
    }

    setErr('')
    setBusy(true)

    try {
      const base = {
        name: f.name,
        brand: f.brand || null,
        category_slug: f.category_slug,
        price: Number(f.price),
        old_price: num(f.old_price),
        description: f.description || null,
        image_url: f.image_url || null,
        is_new: f.is_new,
        is_active: f.is_active,
      }

      let saved

      if (isNew) {
        saved = await adminCreateProduct({
          ...base,
          sku: f.sku,
          variants: vars.map(payload),
        })
      } else {
        saved = await adminUpdateProduct(product.id, base)

        for (const v of vars) {
          saved = v.id
            ? await adminUpdateVariant(v.id, payload(v))
            : await adminAddVariant(product.id, payload(v))
        }
      }

      onSaved(saved)
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 mx-auto max-w-md overflow-y-auto bg-slate-50">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-white p-3">
        <button
          onClick={onClose}
          className="text-sm text-slate-600"
        >
          ← Orqaga
        </button>

        <span className="font-semibold">
          {isNew ? 'Yangi mahsulot' : 'Tahrirlash'}
        </span>

        <span className="w-14" />
      </div>

      <div className="space-y-3 p-4 pb-28">
        {isNew && (
          <Field label="Artikul (SKU) *">
            <input
              className={input}
              value={f.sku}
              onChange={set('sku')}
            />
          </Field>
        )}

        {!isNew && (
          <div className="text-xs text-slate-400">
            Artikul: {product.sku}
          </div>
        )}

        <Field label="Nomi *">
          <input
            className={input}
            value={f.name}
            onChange={set('name')}
          />
        </Field>

        <Field label="Brend">
          <input
            className={input}
            value={f.brand}
            onChange={set('brand')}
            placeholder="Masalan: Apple"
          />
        </Field>

        <Field label="Kategoriya *">
          <select
            className={input}
            value={f.category_slug}
            onChange={set('category_slug')}
          >
            <option value="">Tanlang…</option>
            {options.map((o) => (
              <option key={o.slug} value={o.slug}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>

        <div className="flex gap-3">
          <Field label="Narx (so'm) *">
            <input
              type="number"
              inputMode="numeric"
              className={input}
              value={f.price}
              onChange={set('price')}
            />
          </Field>

          <Field label="Eski narx">
            <input
              type="number"
              inputMode="numeric"
              className={input}
              value={f.old_price}
              onChange={set('old_price')}
            />
          </Field>
        </div>

        <div className="rounded-xl bg-white p-3 shadow-sm space-y-3">
          <div className="text-sm font-semibold">
            Mahsulot rasmi
          </div>

          {f.image_url && (
            <img
              src={f.image_url}
              alt="Mahsulot rasmi"
              className="h-48 w-full rounded-lg bg-slate-100 object-contain"
            />
          )}

          <Field label="Kompyuterdan rasm tanlang">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="mt-2 w-full text-sm"
              disabled={uploading || busy}
              onChange={(e) => {
                const selected = e.target.files?.[0]
                if (selected) uploadImage(selected)
                e.target.value = ''
              }}
            />
          </Field>

          {uploading && (
            <div className="text-sm text-blue-600">
              Rasm serverga yuklanmoqda...
            </div>
          )}

          {file && !uploading && (
            <div className="text-xs text-emerald-600">
              Rasm muvaffaqiyatli yuklandi: {file.name}
            </div>
          )}

          <Field label="Yoki rasm havolasini kiriting">
            <input
              className={input}
              value={f.image_url}
              onChange={set('image_url')}
              placeholder="https://..."
            />
          </Field>
        </div>

        <Field label="Tavsif">
          <textarea
            rows={3}
            className={input}
            value={f.description}
            onChange={set('description')}
          />
        </Field>

        <div className="flex gap-5 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={f.is_new}
              onChange={set('is_new')}
            />
            Yangi keldi
          </label>

          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={f.is_active}
              onChange={set('is_active')}
            />
            Ko'rinadi
          </label>
        </div>

        <div className="pt-2 text-sm font-semibold">
          Variantlar
        </div>

        {vars.map((v, i) => (
          <div
            key={v.id ?? `n${i}`}
            className="grid grid-cols-3 gap-2 rounded-xl bg-white p-3 shadow-sm"
          >
            <Field label="Rang">
              <input
                className={input}
                value={v.color}
                onChange={(e) => setVar(i, 'color', e.target.value)}
              />
            </Field>

            <Field label="Model">
              <input
                className={input}
                value={v.model}
                onChange={(e) => setVar(i, 'model', e.target.value)}
              />
            </Field>

            <Field label="O'lcham">
              <input
                className={input}
                value={v.size}
                onChange={(e) => setVar(i, 'size', e.target.value)}
              />
            </Field>

            <Field label="Qoldiq">
              <input
                type="number"
                inputMode="numeric"
                className={input}
                value={v.stock}
                onChange={(e) => setVar(i, 'stock', e.target.value)}
              />
            </Field>

            <div className="col-span-2">
              <Field label="Alohida narx (ixtiyoriy)">
                <input
                  type="number"
                  className={input}
                  value={v.price_override}
                  onChange={(e) =>
                    setVar(i, 'price_override', e.target.value)
                  }
                />
              </Field>
            </div>

            {!v.id && vars.length > 1 && (
              <button
                onClick={() =>
                  setVars(vars.filter((_, j) => j !== i))
                }
                className="col-span-3 text-left text-xs text-red-500"
              >
                O'chirish
              </button>
            )}
          </div>
        ))}

        <button
          onClick={() => setVars([...vars, emptyVariant()])}
          className="text-sm text-blue-600"
        >
          + Variant qo'shish
        </button>

        {err && (
          <div className="rounded-lg bg-red-50 p-3 text-sm text-red-600">
            {err}
          </div>
        )}
      </div>

      <div className="fixed bottom-0 left-1/2 w-full max-w-md -translate-x-1/2 border-t bg-white p-3">
        <button
          disabled={busy || uploading}
          onClick={save}
          className="w-full rounded-xl bg-blue-600 py-3 font-semibold text-white disabled:bg-slate-300"
        >
          {uploading
            ? 'Rasm yuklanmoqda...'
            : busy
              ? 'Saqlanmoqda...'
              : 'Saqlash'}
        </button>
      </div>
    </div>
  )
}
