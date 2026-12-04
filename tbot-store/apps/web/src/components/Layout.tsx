import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ShoppingBag, LayoutGrid, ShoppingCart, User, Sparkles } from 'lucide-react';
import type { DepartmentSlug } from '@tbot/shared';
import { useStore } from '../context/StoreContext';

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    lang,
    setLang,
    t,
    department,
    setDepartment,
    cartCount,
    settings,
    guideStep,
    nextGuideStep,
    skipGuide,
    setAssistantOpen,
  } = useStore();
  const location = useLocation();
  const isAdmin = location.pathname.startsWith('/admin');
  const isProductPage = location.pathname.startsWith('/product');
  const isBrowsing = location.pathname === '/' || location.pathname === '/catalog';

  const logoText = settings?.logoText || 'My Store';

  const navItems = [
    { to: '/', label: t.nav.all, icon: ShoppingBag },
    { to: '/catalog', label: t.nav.catalog, icon: LayoutGrid },
    { to: '/cart', label: t.nav.cart, icon: ShoppingCart, badge: cartCount },
    { to: '/profile', label: t.nav.profile, icon: User },
  ];

  const guideMessages = [t.guide.step1, t.guide.step2, t.guide.step3, t.guide.step4];

  return (
    <div className="min-h-screen bg-bg text-text flex flex-col items-center">
      {/* Centered Mobile Container */}
      <div className={`w-full min-h-screen flex flex-col bg-bg relative ${isAdmin ? 'max-w-[760px]' : 'max-w-md'}`}>
        {/* Sleek Minimalist Mobile Header */}
        <header className="sticky top-0 z-30 border-b border-border-subtle bg-card px-4 pt-3.5 pb-2 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <NavLink to="/" className="flex items-center text-[21px] font-bold tracking-tight text-text select-none">
              <span>{logoText}</span>
            </NavLink>

            <div className="flex items-center gap-2">
              {/* Language Switcher Pill */}
              <button
                type="button"
                onClick={() => setLang(lang === 'uz' ? 'ru' : 'uz')}
                aria-label="Switch language"
                className="px-2.5 py-1 rounded-full bg-input text-[11px] font-semibold text-text-secondary hover:text-text transition-colors uppercase tracking-wider"
              >
                {lang === 'uz' ? '🇺🇿 UZ' : '🇷🇺 RU'}
              </button>

              {/* Cart Quick Indicator if count > 0 */}
              {cartCount > 0 && !location.pathname.startsWith('/cart') && (
                <NavLink
                  to="/cart"
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-accent text-white text-[11.5px] font-bold shadow-sm"
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                  <span>{cartCount}</span>
                </NavLink>
              )}
            </div>
          </div>

          {/* Department Switcher Tabs (PC, Telefon, Kamera) */}
          {!isAdmin && (
            <div
              className="flex items-center gap-2"
              role="tablist"
              aria-label="Departments"
            >
              {(['pc', 'mobile', 'camera'] as DepartmentSlug[]).map((slug) => {
                const active = department === slug;
                return (
                  <button
                    key={slug}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setDepartment(slug)}
                    className={`flex-1 py-2 px-2 rounded-full text-[12px] font-semibold transition-all text-center truncate ${active
                      ? 'bg-accent text-white shadow-sm'
                      : 'bg-input text-muted hover:text-text'
                      }`}
                  >
                    {t.departments[slug]}
                  </button>
                );
              })}
            </div>
          )}
        </header>

        {/* Main Content Area */}
        <main className="flex-1 px-3 pt-3 pb-24">
          {children}
        </main>

        {/* Floating AI Assistant Button (visible on main browsing tabs) */}
        {isBrowsing && (
          <button
            type="button"
            onClick={() => setAssistantOpen(true)}
            aria-label={t.assistant.btn}
            className="fixed bottom-20 right-[max(1rem,calc(50vw-200px))] z-30 flex items-center gap-2 primary-button px-3.5 py-2.5 rounded-full shadow-lg shadow-[var(--accent-glow)] font-semibold text-[13px] transition-transform active:scale-95 border border-white/20"
          >
            <Sparkles className="w-4 h-4" />
            <span>{t.assistant.btn}</span>
          </button>
        )}

        {/* Mobile Fixed Bottom Navigation Bar */}
        {!isAdmin && !isProductPage && (
          <nav
            aria-label="Mobile navigation"
            className="fixed bottom-0 inset-x-0 mx-auto max-w-md z-30 glass-nav flex items-center justify-around px-2 py-2 pb-[max(0.6rem,env(safe-area-inset-bottom))]"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) =>
                    `relative flex flex-col items-center justify-center gap-0.5 flex-1 py-1 text-[11px] font-medium transition-colors ${isActive ? 'text-accent-bright font-semibold' : 'text-muted hover:text-text'
                    }`
                  }
                >
                  <Icon className="w-5 h-5" />
                  <span className="tracking-tight">{item.label}</span>
                  {item.badge ? (
                    <span className="absolute top-0 right-3 min-w-[16px] h-[16px] px-1 rounded-full bg-red-500 text-white text-[9.5px] font-bold flex items-center justify-center shadow-sm">
                      {item.badge}
                    </span>
                  ) : null}
                </NavLink>
              );
            })}
          </nav>
        )}

        {/* 4-Step Guided Onboarding Spotlight */}
        {guideStep !== null && (
          <div
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-start justify-center pt-24 px-4"
            role="dialog"
            aria-modal="true"
            aria-label="Guide"
          >
            <div className="bg-card border border-accent-bright/50 rounded-2xl p-4 max-w-sm w-full shadow-2xl">
              <p className="text-[14px] font-medium text-text mb-4 leading-relaxed">
                {guideMessages[guideStep - 1]}
              </p>
              <div className="flex items-center justify-between">
                <span className="text-[12px] text-muted font-semibold">{guideStep}/4</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={skipGuide}
                    className="px-3.5 py-2 rounded-xl bg-input border border-border text-[13px] font-medium text-text hover:bg-border/60 min-h-[40px]"
                  >
                    {t.guide.skip}
                  </button>
                  <button
                    type="button"
                    onClick={nextGuideStep}
                    className="px-4 py-2 rounded-xl bg-accent text-white text-[13px] font-semibold hover:opacity-95 min-h-[40px]"
                  >
                    {guideStep >= 4 ? t.guide.finish : t.guide.next}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
