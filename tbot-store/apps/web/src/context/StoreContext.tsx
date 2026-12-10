import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getT,
  type AddressItem,
  type CartItem,
  type DepartmentSlug,
  type Lang,
  type PublicStoreSettings,
  type ThemeMode,
  type UserProfile,
  type WishItem,
} from '@tbot/shared';
import { api, getSessionToken, setSessionToken } from '../lib/api';
import { getTelegramWebApp, initTelegramSdk, syncTelegramChrome, triggerHaptic } from '../lib/telegram';

const GUEST_CART_KEY = 'tbot_guest_cart_v1';
const GUEST_FAV_KEY = 'tbot_guest_fav_v1';
const GUEST_MODEL_KEY = 'tbot_guest_model_v1';
const GUEST_LANG_KEY = 'tbot_guest_lang_v1';
const GUEST_THEME_KEY = 'tbot_guest_theme_v1';
const GUEST_GUIDE_KEY = 'tbot_guest_guide_v1';

interface StoreContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: ReturnType<typeof getT>;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  department: DepartmentSlug;
  setDepartment: (dept: DepartmentSlug) => void;
  selectedModelId: string | undefined;
  setSelectedModelId: (modelId: string | undefined) => void;
  user: UserProfile | null;
  isAuthenticated: boolean;
  authError: boolean;
  loginWithTelegramOrMock: () => Promise<void>;
  logout: () => void;
  settings: PublicStoreSettings | undefined;
  cart: CartItem[];
  cartCount: number;
  addToCart: (productId: string, variantId: string, qty?: number) => Promise<void>;
  updateCartQty: (productId: string, variantId: string, qty: number) => Promise<void>;
  clearCart: () => Promise<void>;
  favorites: string[];
  toggleFavorite: (productId: string) => Promise<void>;
  wishes: WishItem[];
  addresses: AddressItem[];
  guideStep: number | null;
  startGuide: () => void;
  nextGuideStep: () => void;
  skipGuide: () => void;
  assistantOpen: boolean;
  setAssistantOpen: (open: boolean) => void;
  refreshMe: () => Promise<void>;
}

const StoreContext = createContext<StoreContextValue | null>(null);

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem(GUEST_LANG_KEY) as Lang) || 'uz');
  const [theme, setThemeState] = useState<ThemeMode>(() => (localStorage.getItem(GUEST_THEME_KEY) as ThemeMode) || 'light');
  const [department, setDepartment] = useState<DepartmentSlug>('mobile');
  const [selectedModelId, setSelectedModelIdState] = useState<string | undefined>(
    () => localStorage.getItem(GUEST_MODEL_KEY) || undefined
  );
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState(false);
  const [cart, setCart] = useState<CartItem[]>(() => readJsonStorage<CartItem[]>(GUEST_CART_KEY, []));
  const [favorites, setFavorites] = useState<string[]>(() => readJsonStorage<string[]>(GUEST_FAV_KEY, []));
  const [wishes, setWishes] = useState<WishItem[]>([]);
  const [addresses, setAddresses] = useState<AddressItem[]>([]);
  const [guideStep, setGuideStep] = useState<number | null>(() => {
    const seen = localStorage.getItem(GUEST_GUIDE_KEY);
    return seen ? null : null; // opened explicitly from Profile or first-time trigger
  });
  const [assistantOpen, setAssistantOpen] = useState(false);

  const { data: settings } = useQuery({
    queryKey: ['public-settings'],
    queryFn: api.getPublicSettings,
    staleTime: 60_000,
  });

  useEffect(() => {
    initTelegramSdk();
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(GUEST_THEME_KEY, theme);
    syncTelegramChrome();
  }, [theme]);

  useEffect(() => {
    if (settings?.storeName) {
      document.title = `${settings.storeName} — Telegram Mini App`;
    }
  }, [settings]);

  const refreshMe = useCallback(async () => {
    if (!getSessionToken()) return;
    try {
      const me = await api.getMe();
      setUser(me.user);
      setCart(me.cart);
      setFavorites(me.favorites);
      setWishes(me.wishes);
      setAddresses(me.addresses);
      if (me.user.language) setLangState(me.user.language);
      if (me.user.theme) setThemeState(me.user.theme);
      if (me.user.selectedModelId) setSelectedModelIdState(me.user.selectedModelId);
    } catch {
      setSessionToken(null);
      setUser(null);
      setAuthError(true);
    }
  }, []);

  const mergeGuestCartOnLogin = useCallback(async () => {
    const guestCart = readJsonStorage<CartItem[]>(GUEST_CART_KEY, []);
    if (guestCart.length > 0) {
      for (const item of guestCart) {
        await api.setCartItem(item.productId, item.variantId, item.quantity).catch(() => null);
      }
      localStorage.removeItem(GUEST_CART_KEY);
    }
    await refreshMe();
  }, [refreshMe]);

  const loginWithTelegramOrMock = useCallback(async () => {
    setAuthError(false);
    const tg = getTelegramWebApp();
    if (tg?.initData) {
      const res = await api.authTelegram(tg.initData).catch((error) => {
        setAuthError(true);
        throw error;
      });
      setSessionToken(res.token);
      setUser(res.user);
      await mergeGuestCartOnLogin();
      return;
    }
    // Local dev fallback when DEV_MOCK_AUTH is enabled on worker
    const res = await api.authDevMock('999000111', 'Demo User', 'demo_user');
    setSessionToken(res.token);
    setUser(res.user);
    await mergeGuestCartOnLogin();
  }, [mergeGuestCartOnLogin]);

  // Auto-authenticate if running inside Telegram Mini App
  useEffect(() => {
    const tg = getTelegramWebApp();
    if (tg?.initData && !getSessionToken()) {
      loginWithTelegramOrMock().catch(() => null);
    }
  }, [loginWithTelegramOrMock]);

  const logout = useCallback(() => {
    setSessionToken(null);
    setUser(null);
    setWishes([]);
    setAddresses([]);
    qc.invalidateQueries({ queryKey: ['orders'] });
  }, [qc]);

  const setLang = useCallback(
    (next: Lang) => {
      setLangState(next);
      localStorage.setItem(GUEST_LANG_KEY, next);
      if (getSessionToken()) {
        api.updateMe({ language: next }).catch(() => null);
      }
    },
    []
  );

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
    if (getSessionToken()) {
      api.updateMe({ theme: next }).catch(() => null);
    }
  }, []);

  const setSelectedModelId = useCallback((modelId: string | undefined) => {
    setSelectedModelIdState(modelId);
    if (modelId) localStorage.setItem(GUEST_MODEL_KEY, modelId);
    else localStorage.removeItem(GUEST_MODEL_KEY);
    if (getSessionToken()) {
      api.updateMe({ selectedModelId: modelId ?? undefined }).catch(() => null);
    }
  }, []);

  const addToCart = useCallback(
    async (productId: string, variantId: string, qty = 1) => {
      triggerHaptic('light');
      const existing = cart.find((c) => c.variantId === variantId);
      const nextQty = (existing?.quantity || 0) + qty;
      if (getSessionToken()) {
        const res = await api.setCartItem(productId, variantId, nextQty);
        setCart(res.cart);
      } else {
        const next = existing
          ? cart.map((c) => (c.variantId === variantId ? { ...c, quantity: nextQty } : c))
          : [...cart, { productId, variantId, quantity: nextQty, addedAt: new Date().toISOString() }];
        setCart(next);
        localStorage.setItem(GUEST_CART_KEY, JSON.stringify(next));
      }
    },
    [cart]
  );

  const updateCartQty = useCallback(
    async (productId: string, variantId: string, qty: number) => {
      if (getSessionToken()) {
        const res = await api.setCartItem(productId, variantId, qty);
        setCart(res.cart);
      } else {
        const next =
          qty <= 0
            ? cart.filter((c) => c.variantId !== variantId)
            : cart.map((c) => (c.variantId === variantId ? { ...c, quantity: qty } : c));
        setCart(next);
        localStorage.setItem(GUEST_CART_KEY, JSON.stringify(next));
      }
    },
    [cart]
  );

  const clearCart = useCallback(async () => {
    if (getSessionToken()) {
      await api.clearCart();
    }
    setCart([]);
    localStorage.removeItem(GUEST_CART_KEY);
  }, []);

  const toggleFavorite = useCallback(
    async (productId: string) => {
      triggerHaptic('light');
      if (getSessionToken()) {
        const res = await api.toggleFavorite(productId);
        setFavorites(res.favorites);
      } else {
        const next = favorites.includes(productId)
          ? favorites.filter((id) => id !== productId)
          : [...favorites, productId];
        setFavorites(next);
        localStorage.setItem(GUEST_FAV_KEY, JSON.stringify(next));
      }
    },
    [favorites]
  );

  const startGuide = useCallback(() => setGuideStep(1), []);
  const skipGuide = useCallback(() => {
    setGuideStep(null);
    localStorage.setItem(GUEST_GUIDE_KEY, '1');
  }, []);
  const nextGuideStep = useCallback(() => {
    setGuideStep((prev) => {
      if (!prev || prev >= 4) {
        localStorage.setItem(GUEST_GUIDE_KEY, '1');
        return null;
      }
      return prev + 1;
    });
  }, []);

  const cartCount = cart.reduce((sum, c) => sum + c.quantity, 0);

  return (
    <StoreContext.Provider
      value={{
        lang,
        setLang,
        t: getT(lang),
        theme,
        setTheme,
        department,
        setDepartment,
        selectedModelId,
        setSelectedModelId,
        user,
        isAuthenticated: Boolean(user),
        authError,
        loginWithTelegramOrMock,
        logout,
        settings,
        cart,
        cartCount,
        addToCart,
        updateCartQty,
        clearCart,
        favorites,
        toggleFavorite,
        wishes,
        addresses,
        guideStep,
        startGuide,
        nextGuideStep,
        skipGuide,
        assistantOpen,
        setAssistantOpen,
        refreshMe,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
