import { useEffect, useState } from 'react'
import { adminCategories, adminCreateCategory, adminDeleteCategory, adminUpdateCategory } from '../api'

const input = 'min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-blue-500'

export default function AdminCategories() {
  const [tree, setTree] = useState([])
  const [err, setErr] = useState('')
  const [form, setForm] = useState(null) // { mode: 'add'|'rename', parent?: slug|null, id?, name }

  const load = () => adminCategories().then(setTree).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [])

  const run = async (fn) => {
    setErr('')
    try { setTree(await fn()); setForm(null) } catch (e) { setErr(e.message) }
  }

  const save = () => {
    const name = form.name.trim()
    if (!name) return setErr('Nomini kiriting')
    run(() =>
      form.mode === 'add'
        ? adminCreateCategory({ name, parent_slug: form.parent ?? null })
        : adminUpdateCategory(form.id, { name }),
    )
  }
  const remove = (c) => {
    if (window.confirm(`"${c.name}" bo'limi o'chirilsinmi?`)) run(() => adminDeleteCategory(c.id))
  }

  const Row = ({ c, top }) => (
    <div className={`rounded-xl bg-white p-3 shadow-sm ${c.is_active ? '' : 'opacity-60'}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-medium">{c.name}</div>
          <div className="text-xs text-slate-400">{c.product_count} ta mahsulot{!c.is_active && ' · yashirin'}</div>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
          <button onClick={() => setForm({ mode: 'rename', id: c.id, name: c.name })} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs">Nomi</button>
          <button onClick={() => run(() => adminUpdateCategory(c.id, { is_active: !c.is_active }))} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs">
            {c.is_active ? 'Yashirish' : "Ko'rsatish"}
          </button>
          <button onClick={() => remove(c)} className="rounded-md bg-red-50 px-2 py-0.5 text-xs text-red-600">O'chirish</button>
        </div>
      </div>
      {form?.mode === 'rename' && form.id === c.id && <FormRow />}
      {top && (
        <div className="mt-2 space-y-2 border-l-2 border-slate-100 pl-3">
          {c.children.map((ch) => <Row key={ch.id} c={ch} />)}
          {form?.mode === 'add' && form.parent === c.slug ? (
            <FormRow />
          ) : (
            <button onClick={() => setForm({ mode: 'add', parent: c.slug, name: '' })} className="text-xs text-blue-600">+ Ichki bo'lim</button>
          )}
        </div>
      )}
    </div>
  )

  const FormRow = () => (
    <div className="mt-2 flex gap-2">
      <input autoFocus className={input} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Nomi" />
      <button onClick={save} className="rounded-lg bg-blue-600 px-3 text-sm text-white">OK</button>
      <button onClick={() => setForm(null)} className="rounded-lg bg-slate-100 px-3 text-sm">✕</button>
    </div>
  )

  return (
    <div>
      {err && <div className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-600">{err}</div>}
      <div className="space-y-3">{tree.map((c) => <Row key={c.id} c={c} top />)}</div>
      <div className="mt-3">
        {form?.mode === 'add' && form.parent === null ? (
          <FormRow />
        ) : (
          <button onClick={() => setForm({ mode: 'add', parent: null, name: '' })} className="w-full rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white">
            + Yangi bo'lim (katalog)
          </button>
        )}
      </div>
    </div>
  )
}
