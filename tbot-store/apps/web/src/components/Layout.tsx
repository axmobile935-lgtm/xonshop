import React, { useEffect } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Globe2, LayoutGrid, ShieldCheck, ShoppingBag, Sparkles, User } from 'lucide-react';
import type { DepartmentSlug } from '@tbot/shared';
import { useStore } from '../context/StoreContext';
import { getTelegramWebApp } from '../lib/telegram';

const ROOT_TABS = ['/', '/catalog', '/global', '/cart', '/profile'];

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    lang,
    setLang,
    t,
    department,
    setDepartment,
    cartCount,
    settings,
    user,
    guideStep,
    nextGuideStep,
    skipGuide,
    setAssistantOpen,
  } = useStore();
  const location = useLocation();
  const navigate = useNavigate();
  const isAdminRoute = location.pathname.startsWith('/admin');
  const isProductPage = location.pathname.startsWith('/product');
  const isBrowsing = location.pathname === '/' || location.pathname === '/catalog';
  const isStaff = Boolean(user?.role);
  const uz = lang === 'uz';

  const logoText = settings?.logoText || settings?.storeName || 'XonShop';

  // Telegram native back button on nested screens.
  useEffect(() => {
    const back = getTelegramWebApp()?.BackButton;
    if (!back) return;
    const onBack = () => navigate(-1);
    if (ROOT_TABS.includes(location.pathname)) {
      back.hide();
    } else {
      back.show();
      back.onClick(onBack);
    }
    return () => back.offClick(onBack);
  }, [location.pathname, navigate]);

  const navItems = [
    { to: '/catalog', label: t.nav.catalog, icon: LayoutGrid },
    { to: '/global', label: uz ? 'Xorijiy' : 'Зарубеж', icon: Globe2 },
    { to: '/cart', label: t.nav.cart, icon: ShoppingBag, badge: cartCount },
    { to: '/profile', label: t.nav.profile, icon: User },
  ];

  const guideMessages = [t.guide.step1, t.guide.step2, t.guide.step3, t.guide.step4];

  return (
    <div className="min-h-screen bg-bg text-text flex flex-col items-center">
      <div className={`w-full min-h-screen flex flex-col bg-bg relative ${isAdminRoute ? 'max-w-[820px]' : 'max-w-md'}`}>
        <header className="sticky top-0 z-30 glass-nav !border-t-0 border-b border-border-subtle px-4 pt-3 pb-2.5 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <NavLink to="/" className="flex items-center gap-2 select-none min-w-0">
              <span className="grid size-8 shrink-0 place-items-center rounded-[10px] primary-button text-[15px] font-extrabold">
                {logoText.slice(0, 1).toUpperCase()}
              </span>
              <span className="truncate text-[19px] font-extrabold tracking-tight">{logoText}</span>
            </NavLink>

            <div className="flex items-center gap-1.5">
              {isStaff && !isAdminRoute && (
                <NavLink
                  to="/admin"
                  className="flex items-center gap-1 rounded-full bg-gold-soft px-2.5 py-1.5 text-[11.5px] font-bold text-gold"
                >
                  <ShieldCheck className="size-3.5" />
                  Admin
                </NavLink>
              )}
              {isAdminRoute && (
                <NavLink to="/catalog" className="rounded-full bg-input px-3 py-1.5 text-[11.5px] font-bold text-text-secondary">
                  {uz ? "Do'kon" : 'Магазин'}
                </NavLink>
              )}
              <button
                type="button"
                onClick={() => setLang(uz ? 'ru' : 'uz')}
                aria-label="Switch language"
                className="rounded-full bg-input px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-text-secondary hover:text-text"
              >
                {uz ? 'UZ' : 'RU'}
              </button>
            </div>
          </div>

          {isBrowsing && (
            <div className="grid grid-cols-3 gap-1 rounded-2xl bg-input p-1" role="tablist" aria-label="Departments">
              {(['pc', 'mobile', 'camera'] as DepartmentSlug[]).map((slug) => {
                const active = department === slug;
                return (
                  <button
                    key={slug}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setDepartment(slug)}
                    className={`rounded-xl py-1.5 text-[12.5px] font-bold transition-all ${active
                      ? 'bg-card text-text shadow-card'
                      : 'text-muted hover:text-text'
                      }`}
                  >
                    {t.departments[slug]}
                  </button>
                );
              })}
            </div>
          )}
        </header>

        <main className={`flex-1 px-3 pt-3 ${isAdminRoute ? 'pb-10' : 'pb-28'}`}>
          {children}
        </main>

        {isBrowsing && (
          <button
            type="button"
            onClick={() => setAssistantOpen(true)}
            aria-label={t.assistant.btn}
            className="fixed bottom-[88px] right-[max(0.875rem,calc(50vw-210px))] z-30 grid size-12 place-items-center rounded-full primary-button shadow-lg transition-transform active:scale-95"
          >
            <Sparkles className="size-5" />
          </button>
        )}

        {!isAdminRoute && !isProductPage && (
          <nav
            aria-label="Mobile navigation"
            className="fixed bottom-0 inset-x-0 mx-auto max-w-md z-30 glass-nav flex items-stretch justify-around px-2 pt-1.5 pb-[max(0.6rem,env(safe-area-inset-bottom))]"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `group relative flex flex-1 flex-col items-center gap-0.5 py-1 text-[10.5px] font-semibold transition-colors ${isActive ? 'text-accent-bright' : 'text-muted hover:text-text'}`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span className={`grid h-8 w-12 place-items-center rounded-full transition-colors ${isActive ? 'bg-accent-soft' : ''}`}>
                        <Icon className="size-[21px]" strokeWidth={isActive ? 2.3 : 1.8} />
                      </span>
                      <span>{item.label}</span>
                      {item.badge ? (
                        <span className="absolute top-0 left-1/2 ml-2 min-w-[17px] h-[17px] px-1 rounded-full bg-[var(--danger)] text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-card">
                          {item.badge}
                        </span>
                      ) : null}
                    </>
                  )}
                </NavLink>
              );
            })}
          </nav>
        )}

        {guideStep !== null && (
          <div
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-start justify-center pt-24 px-4"
            role="dialog"
            aria-modal="true"
            aria-label="Guide"
          >
            <div className="surface rounded-3xl p-5 max-w-sm w-full">
              <p className="text-[14px] font-medium text-text mb-4 leading-relaxed">
                {guideMessages[guideStep - 1]}
              </p>
              <div className="flex items-center justify-between">
                <span className="text-[12px] text-muted font-semibold">{guideStep}/4</span>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={skipGuide} className="store-control">
                    {t.guide.skip}
                  </button>
                  <button type="button" onClick={nextGuideStep} className="primary-button rounded-xl px-4 min-h-11 text-[13px] font-bold">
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
