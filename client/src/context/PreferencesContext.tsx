import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { NumberGrouping, ThemePreference } from '../types';
import { TOKEN_KEY } from '../services/api';
import { useAuth } from './AuthContext';

type ResolvedTheme = Exclude<ThemePreference, 'SYSTEM'>;

interface PreferencesContextValue {
  themePreference: ThemePreference;
  numberGrouping: NumberGrouping;
  resolvedTheme: ResolvedTheme;
  previewTheme: (theme: ThemePreference) => void;
  clearThemePreview: () => void;
}

const PreferencesContext = createContext<PreferencesContextValue | undefined>(undefined);
const THEME_CACHE_KEY = 'finpilot_theme_cache';

function readCachedTheme(): ThemePreference {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return 'SYSTEM';

  try {
    const cached = JSON.parse(localStorage.getItem(THEME_CACHE_KEY) ?? 'null') as {
      token?: unknown;
      theme?: unknown;
    } | null;
    if (
      cached?.token === token &&
      (cached.theme === 'SYSTEM' || cached.theme === 'LIGHT' || cached.theme === 'DARK')
    ) {
      return cached.theme;
    }
  } catch {
    // A corrupt presentation cache is harmless; the authenticated API remains authoritative.
  }
  return 'SYSTEM';
}

function getSystemTheme(): ResolvedTheme {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'DARK' : 'LIGHT';
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(getSystemTheme);
  const [cachedTheme] = useState<ThemePreference>(readCachedTheme);
  const [themePreview, setThemePreview] = useState<ThemePreference | null>(null);
  const themePreference =
    user?.themePreference ?? (localStorage.getItem(TOKEN_KEY) ? cachedTheme : 'SYSTEM');
  const numberGrouping = user?.numberGrouping ?? 'INDIAN';
  const activeThemePreference = themePreview ?? themePreference;
  const resolvedTheme = activeThemePreference === 'SYSTEM' ? systemTheme : activeThemePreference;

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const syncSystemTheme = (event: MediaQueryListEvent) => {
      setSystemTheme(event.matches ? 'DARK' : 'LIGHT');
    };

    media.addEventListener('change', syncSystemTheme);
    return () => media.removeEventListener('change', syncSystemTheme);
  }, []);

  useEffect(() => {
    if (!user) return;
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) return;

    try {
      localStorage.setItem(THEME_CACHE_KEY, JSON.stringify({ token, theme: user.themePreference }));
    } catch {
      // Local caching only prevents a theme flash; server persistence still works without it.
    }
  }, [user]);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolvedTheme.toLowerCase();
    root.style.colorScheme = resolvedTheme.toLowerCase();
  }, [resolvedTheme]);

  const previewTheme = useCallback((theme: ThemePreference) => {
    setThemePreview(theme);
  }, []);
  const clearThemePreview = useCallback(() => {
    setThemePreview(null);
  }, []);

  const value = useMemo(
    () => ({
      themePreference,
      numberGrouping,
      resolvedTheme,
      previewTheme,
      clearThemePreview,
    }),
    [clearThemePreview, numberGrouping, previewTheme, resolvedTheme, themePreference],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePreferences() {
  const context = useContext(PreferencesContext);
  if (!context) {
    throw new Error('usePreferences must be used within a <PreferencesProvider>');
  }
  return context;
}
