import { RouterSettings, ThemeMode } from '../types/router';

const SETTINGS_STORAGE_KEY = 'zte_h298a_settings_v1';
const THEME_STORAGE_KEY = 'zte_h298a_theme_v1';

export const DEFAULT_ROUTER_SETTINGS: RouterSettings = {
  ipAddress: '192.168.1.1',
  username: 'admin',
  password: '',
};

export function loadRouterSettings(): RouterSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_ROUTER_SETTINGS };
    }
    const parsed = JSON.parse(raw) as Partial<RouterSettings>;
    return {
      ipAddress: parsed.ipAddress?.trim() || DEFAULT_ROUTER_SETTINGS.ipAddress,
      username: parsed.username?.trim() || DEFAULT_ROUTER_SETTINGS.username,
      password: typeof parsed.password === 'string' ? parsed.password : '',
    };
  } catch {
    return { ...DEFAULT_ROUTER_SETTINGS };
  }
}

export function saveRouterSettings(settings: RouterSettings): RouterSettings {
  const sanitized: RouterSettings = {
    ipAddress: normalizeRouterHost(settings.ipAddress) || DEFAULT_ROUTER_SETTINGS.ipAddress,
    username: settings.username.trim() || DEFAULT_ROUTER_SETTINGS.username,
    password: settings.password,
  };
  localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(sanitized));
  return sanitized;
}

export function normalizeRouterHost(rawHost: string): string {
  return rawHost
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
}

export function loadThemePreference(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') {
      return saved;
    }
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  } catch {
    return 'light';
  }
}

export function saveThemePreference(theme: ThemeMode): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage quota errors
  }
}
