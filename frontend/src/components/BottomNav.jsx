const TABS = [
  { id: 'catalog', label: 'Katalog', icon: '🛍' },
  { id: 'import', label: 'Xorijdan', icon: '🌍' },
  { id: 'cart', label: 'Savat', icon: '🛒' },
  { id: 'profile', label: 'Profil', icon: '👤' },
]

const ADMIN_TAB = { id: 'admin', label: 'Admin', icon: '⚙️' }

export default function BottomNav({ tab, setTab, cartCount, isAdmin }) {
  return (
    <nav className="fixed bottom-0 left-1/2 z-40 flex w-full max-w-md -translate-x-1/2 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]">
      {(isAdmin ? [...TABS, ADMIN_TAB] : TABS).map((t) => (
        <button
          key={t.id}
          onClick={() => setTab(t.id)}
          className={`relative flex flex-1 flex-col items-center py-2 text-[11px] ${
            tab === t.id ? 'text-blue-600 font-semibold' : 'text-slate-500'
          }`}
        >
          <span className="text-xl leading-none">{t.icon}</span>
          {t.label}
          {t.id === 'cart' && cartCount > 0 && (
            <span className="absolute right-[22%] top-1 rounded-full bg-red-500 px-1.5 text-[10px] text-white">
              {cartCount}
            </span>
          )}
        </button>
      ))}
    </nav>
  )
}
