import { useEffect, useState } from 'react'
import { uploadReceipt } from '../api'

export default function ReceiptUpload({ orderId, onDone }) {
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    if (!file) return setPreview('')
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  const send = async () => {
    setErr('')
    setBusy(true)
    try {
      onDone(await uploadReceipt(orderId, file))
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      <label className="block cursor-pointer rounded-xl border-2 border-dashed border-slate-300 bg-white p-4 text-center text-sm text-slate-500">
        {preview ? (
          <img src={preview} alt="chek" className="mx-auto max-h-64 rounded-lg object-contain" />
        ) : (
          '📷 Chek rasmini tanlang'
        )}
        <input type="file" accept="image/*" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      {err && <div className="rounded-lg bg-red-50 p-3 text-sm text-red-600">{err}</div>}
      <button
        disabled={!file || busy}
        onClick={send}
        className="w-full rounded-xl bg-blue-600 py-3 font-semibold text-white disabled:bg-slate-300"
      >
        {busy ? 'Yuborilmoqda…' : 'Chekni yuborish'}
      </button>
    </div>
  )
}
