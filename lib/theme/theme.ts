export type ThemePreference = 'dark' | 'light' | 'system';
export type ResolvedTheme = 'dark' | 'light';

export const THEME_STORAGE_KEY = 'mirror-theme' as const;
export const THEME_META_KEY = 'theme_preference' as const;

export const THEME_COLORS: Readonly<Record<ResolvedTheme, string>> = {
  dark: '#0a0d11',
  light: '#f5f7fa',
} as const;

/** Parses any stored preference string into a valid ThemePreference (defaults to 'dark'). */
export function parseThemePreference(raw: unknown): ThemePreference {
  if (raw === 'dark' || raw === 'light' || raw === 'system') {
    return raw;
  }
  return 'dark';
}

/** Resolves a ThemePreference into an active concrete theme ('dark' | 'light'). */
export function resolveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean,
): ResolvedTheme {
  if (preference === 'system') {
    return systemPrefersDark ? 'dark' : 'light';
  }
  return preference;
}

/** Computes the opposite theme when the user clicks the quick header toggle. */
export function toggleResolvedTheme(current: ResolvedTheme): ResolvedTheme {
  return current === 'dark' ? 'light' : 'dark';
}

/** Safely reads localStorage preference without throwing in private/sandboxed contexts. */
export function readStoredThemePreference(): ThemePreference | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'dark' || raw === 'light' || raw === 'system') {
      return raw;
    }
    return null;
  } catch {
    return null;
  }
}

/** Safely writes localStorage preference without throwing in private/sandboxed contexts. */
export function writeStoredThemePreference(preference: ThemePreference): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Ignore restricted storage environments
  }
}

/** Applies the resolved theme to <html> data-theme, colorScheme, and <meta name="theme-color">. */
export function applyThemeToDocument(resolved: ResolvedTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.style.colorScheme = resolved;
  const color = THEME_COLORS[resolved];
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', color);
  }
}
