export interface TelegramWebApp {
  initData: string;
  initDataUnsafe?: {
    user?: {
      id: number;
      first_name: string;
      last_name?: string;
      username?: string;
      photo_url?: string;
    };
    start_param?: string;
  };
  ready: () => void;
  expand: () => void;
  BackButton?: {
    show: () => void;
    hide: () => void;
    onClick: (cb: () => void) => void;
    offClick: (cb: () => void) => void;
  };
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy') => void;
    notificationOccurred: (type: 'success' | 'warning' | 'error') => void;
  };
  openLink?: (url: string) => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  setBottomBarColor?: (color: string) => void;
  colorScheme?: 'light' | 'dark';
  isVersionAtLeast?: (version: string) => boolean;
  disableVerticalSwipes?: () => void;
  requestContact?: (callback: (shared: boolean, data?: { response?: string }) => void) => void;
  openTelegramLink?: (url: string) => void;
}

export function getTelegramWebApp(): TelegramWebApp | null {
  if (typeof window === 'undefined') return null;
  const tg = (window as unknown as { Telegram?: { WebApp?: TelegramWebApp } }).Telegram?.WebApp;
  if (!tg) return null;
  return tg;
}

export function initTelegramSdk() {
  const tg = getTelegramWebApp();
  if (!tg) return;
  try {
    tg.ready();
    tg.expand();
    if (tg.isVersionAtLeast?.('7.7')) tg.disableVerticalSwipes?.();
  } catch {
    // ignore outside Telegram
  }
}

/** Match Telegram's native header/background to the store theme so the Mini App feels native. */
export function syncTelegramChrome() {
  const tg = getTelegramWebApp();
  if (!tg) return;
  const styles = getComputedStyle(document.documentElement);
  const bg = styles.getPropertyValue('--bg').trim();
  const bar = styles.getPropertyValue('--card').trim();
  try {
    if (!tg.isVersionAtLeast?.('6.1')) return;
    if (bg.startsWith('#')) tg.setBackgroundColor?.(bg);
    if (bar.startsWith('#')) tg.setHeaderColor?.(bar);
    if (bar.startsWith('#') && tg.isVersionAtLeast?.('7.10')) tg.setBottomBarColor?.(bar);
  } catch {
    // older clients ignore colour APIs
  }
}

/** Opens Telegram's native "share your phone number" prompt. */
export function requestPhoneContact(): Promise<{ status: 'shared' | 'declined' | 'unsupported'; contact?: string }> {
  const tg = getTelegramWebApp();
  if (!tg?.requestContact || !tg.isVersionAtLeast?.('6.9')) return Promise.resolve({ status: 'unsupported' });
  return new Promise((resolve) => {
    try {
      tg.requestContact!((shared, data) => resolve(shared ? { status: 'shared', contact: data?.response } : { status: 'declined' }));
    } catch {
      resolve({ status: 'unsupported' });
    }
  });
}

export function triggerHaptic(style: 'light' | 'medium' | 'heavy' = 'light') {
  try {
    getTelegramWebApp()?.HapticFeedback?.impactOccurred(style);
  } catch {
    // ignore
  }
}

export function openExternalUrl(url: string) {
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) return;
    const tg = getTelegramWebApp();
    if (parsed.hostname === 't.me' && tg?.openTelegramLink) {
      tg.openTelegramLink(parsed.toString());
    } else if (tg?.openLink) {
      tg.openLink(parsed.toString());
    } else {
      window.open(parsed.toString(), '_blank', 'noopener,noreferrer');
    }
  } catch {
    // invalid URL ignored
  }
}
