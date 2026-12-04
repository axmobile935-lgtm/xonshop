import { tg } from './lib'

const BASE = '/api/v1'

function authHeaders() {
  const init = tg()?.initData
  return init ? { Authorization: `tma ${init}` } : {}
}

async function request(path, { params = {}, method = 'GET', body } = {}) {
  const qs = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') qs.set(k, v)
  })
  const url = `${BASE}${path}${qs.toString() ? `?${qs}` : ''}`
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData
  const res = await fetch(url, {
    method,
    headers: { ...(isForm ? {} : { 'Content-Type': 'application/json' }), ...authHeaders() },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  })
  if (!res.ok) {
    let msg = `Xato (${res.status})`
    try {
      const j = await res.json()
      if (typeof j.detail === 'string') msg = j.detail
      else if (res.status === 422) {
        const e = Array.isArray(j.detail) ? j.detail[0] : null
        const field = e?.loc?.slice(-1)[0]
        const text = (e?.msg ?? '').replace('Value error, ', '')
        msg = e ? (field && field !== 'body' ? `${field}: ${text}` : text) : "Ma'lumotlar noto'g'ri"
      }
    } catch { /* ignore */ }
    throw new Error(msg)
  }
  return res.json()
}

export const getCategories = () => request('/categories')
export const getBrands = () => request('/brands')
export const getProducts = (params) => request('/products', { params })
export const getProduct = (id) => request(`/products/${id}`)
export const createOrder = (body) => request('/orders', { method: 'POST', body })
export const getOrders = () => request('/orders')
export const getPaymentInfo = () => request('/payment-info')
export const uploadReceipt = (id, file) => {
  const fd = new FormData()
  fd.append('file', file)
  return request(`/orders/${id}/receipt`, { method: 'POST', body: fd })
}

export const getMe = () => request('/me')
export const adminOrders = (status) => request('/admin/orders', { params: { status } })
export const adminSetStatus = (id, status) => request(`/admin/orders/${id}`, { method: 'PATCH', body: { status } })
export const adminProducts = (q) => request('/admin/products', { params: { q } })
export const adminCreateProduct = (b) => request('/admin/products', { method: 'POST', body: b })
export const adminUpdateProduct = (id, b) => request(`/admin/products/${id}`, { method: 'PATCH', body: b })
export const adminUpdateVariant = (id, b) => request(`/admin/variants/${id}`, { method: 'PATCH', body: b })
export const adminAddVariant = (pid, b) => request(`/admin/products/${pid}/variants`, { method: 'POST', body: b })
export const adminCategories = () => request('/admin/categories')
export const adminCreateCategory = (b) => request('/admin/categories', { method: 'POST', body: b })
export const adminUpdateCategory = (id, b) => request(`/admin/categories/${id}`, { method: 'PATCH', body: b })
export const adminDeleteCategory = (id) => request(`/admin/categories/${id}`, { method: 'DELETE' })
export const getImportBrands = () => request('/import/brands')
export const getImportModels = (brandId, order) => request(`/import/brands/${brandId}/models`, { params: { order } })
export const createImportOrder = (b) => request('/import/orders', { method: 'POST', body: b })
export const adminImportBrands = () => request('/admin/import/brands')
export const adminCreateImportBrand = (b) => request('/admin/import/brands', { method: 'POST', body: b })
export const adminUpdateImportBrand = (id, b) => request(`/admin/import/brands/${id}`, { method: 'PATCH', body: b })
export const adminDeleteImportBrand = (id) => request(`/admin/import/brands/${id}`, { method: 'DELETE' })
export const adminCreateImportModel = (brandId, b) => request(`/admin/import/brands/${brandId}/models`, { method: 'POST', body: b })
export const adminUpdateImportModel = (id, b) => request(`/admin/import/models/${id}`, { method: 'PATCH', body: b })
export const adminDeleteImportModel = (id) => request(`/admin/import/models/${id}`, { method: 'DELETE' })

export const adminUploadImage = (file) => {
  const fd = new FormData()
  fd.append('file', file)
  return request('/admin/upload-image', { method: 'POST', body: fd })
}
