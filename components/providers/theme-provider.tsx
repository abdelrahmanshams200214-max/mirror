'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { snapshotsRepository } from '@/lib/data/repositories';
import { syncSystemBarsFromCss } from '@/lib/platform/system-bars';
import {
  applyThemeToDocument,
  parseThemePreference,
  readStoredThemePreference,
  resolveTheme,
  THEME_META_KEY,
  toggleResolvedTheme,
  writeStoredThemePreference,
  type ResolvedTheme,
  type ThemePreference,
} from '@/lib/theme/theme';

export interface ThemeContextValue {
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setPreference: (next: ThemePreference) => void;
  toggleQuickTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const DARK_MEDIA_QUERY = '(prefers-color-scheme: dark)';

function subscribeSystemTheme(callback: () => void): () => void {
  if (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return () => {};
  }
  const mql = window.matchMedia(DARK_MEDIA_QUERY);
  if (typeof mql.addEventListener === 'function') {
    mql.addEventListener('change', callback);
    return () => mql.removeEventListener('change', callback);
  }
  mql.addListener(callback);
  return () => mql.removeListener(callback);
}

function getSystemPrefersDark(): boolean {
  if (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return true;
  }
  return window.matchMedia(DARK_MEDIA_QUERY).matches;
}

function getServerSystemPrefersDark(): boolean {
  return true;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { db } = useMirrorData();
  const systemPrefersDark = useSyncExternalStore(
    subscribeSystemTheme,
    getSystemPrefersDark,
    getServerSystemPrefersDark,
  );

  const [preference, setPreferenceState] = useState<ThemePreference>('dark');
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadPreference() {
      const fromStorage = readStoredThemePreference();
      if (fromStorage !== null) {
        if (!active) return;
        setPreferenceState(fromStorage);
        setInitialized(true);
        return;
      }

      try {
        const fromMeta = await snapshotsRepository.getMeta(db, THEME_META_KEY);
        if (!active) return;
        const parsed = parseThemePreference(fromMeta);
        if (fromMeta !== null) {
          writeStoredThemePreference(parsed);
        }
        setPreferenceState(parsed);
        setInitialized(true);
      } catch {
        if (!active) return;
        setPreferenceState('dark');
        setInitialized(true);
      }
    }

    void loadPreference();

    return () => {
      active = false;
    };
  }, [db]);

  const resolvedTheme = resolveTheme(preference, systemPrefersDark);

  useEffect(() => {
    if (!initialized) return;
    applyThemeToDocument(resolvedTheme);
    void syncSystemBarsFromCss(resolvedTheme);
  }, [initialized, resolvedTheme]);

  const setPreference = useCallback(
    (next: ThemePreference) => {
      const safeNext = parseThemePreference(next);
      setPreferenceState(safeNext);
      setInitialized(true);
      writeStoredThemePreference(safeNext);
      const nextResolved = resolveTheme(safeNext, getSystemPrefersDark());
      applyThemeToDocument(nextResolved);
      void syncSystemBarsFromCss(nextResolved);
      void snapshotsRepository.setMeta(db, THEME_META_KEY, safeNext).catch(() => {
        // Ignore non-critical meta persistence failure in restricted contexts
      });
    },
    [db],
  );

  const toggleQuickTheme = useCallback(() => {
    const next = toggleResolvedTheme(resolvedTheme);
    setPreference(next);
  }, [resolvedTheme, setPreference]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      preference,
      resolvedTheme,
      setPreference,
      toggleQuickTheme,
    }),
    [preference, resolvedTheme, setPreference, toggleQuickTheme],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return ctx;
}
