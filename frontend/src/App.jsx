import { useEffect, useState } from 'react'
import BottomNav from './components/BottomNav'
import Catalog from './pages/Catalog'
import Cart from './pages/Cart'
import Profile from './pages/Profile'
import Product from './pages/Product'
import Admin from './pages/Admin'
import Import from './pages/Import'
import { getMe } from './api'
import { tg, variantLabel } from './lib'

const loadCart = () => {
  try { return JSON.parse(localStorage.getItem('cart') || '[]') } catch { return [] }
}

export default function App() {
  const [tab, setTab] = useState('catalog')
  const [product, setProduct] = useState(null)
  const [cart, setCart] = useState(loadCart)
  const [refresh, setRefresh] = useState(0)
  const [me, setMe] = useState(null)

  useEffect(() => {
    tg()?.ready()
    tg()?.expand()
    if (tg()?.initData) getMe().then(setMe).catch(() => {})
  }, [])

  // katalogga qaytganda qoldiqlar yangilansin
  useEffect(() => {
    if (tab === 'catalog') setRefresh((r) => r + 1)
  }, [tab])

  useEffect(() => {
    try { localStorage.setItem('cart', JSON.stringify(cart)) } catch { /* ignore */ }
  }, [cart])

  const addToCart = (p, v) =>
    setCart((c) => {
      const i = c.findIndex((x) => x.variantId === v.id)
      if (i >= 0) {
        const n = [...c]
        n[i] = { ...n[i], qty: Math.min(n[i].qty + 1, v.stock) }
        return n
      }
      return [...c, {
        variantId: v.id, productId: p.id, name: p.name, label: variantLabel(v),
        price: v.price, qty: 1, stock: v.stock, image: p.images[0],
      }]
    })

  const setQty = (id, qty) =>
    setCart((c) =>
      qty <= 0 ? c.filter((x) => x.variantId !== id)
               : c.map((x) => (x.variantId === id ? { ...x, qty: Math.min(qty, x.stock) } : x)),
    )

  const clearCart = () => setCart([])

  const count = cart.reduce((s, x) => s + x.qty, 0)

  return (
    <div className="mx-auto min-h-screen max-w-md bg-slate-50 pb-20">
      <div className={tab === 'catalog' ? '' : 'hidden'}><Catalog onOpen={setProduct} refreshKey={refresh} /></div>
      <div className={tab === 'import' ? '' : 'hidden'}><Import phone={me?.phone} /></div>
      {tab === 'cart' && <Cart cart={cart} setQty={setQty} clearCart={clearCart} phone={me?.phone} />}
      {tab === 'profile' && <Profile />}
      {tab === 'admin' && me?.is_admin && <Admin />}
      {product && <Product p={product} onClose={() => setProduct(null)} onAdd={addToCart} />}
      <BottomNav tab={tab} setTab={setTab} cartCount={count} isAdmin={Boolean(me?.is_admin)} />
    </div>
  )
}
