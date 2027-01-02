import { isNativeAndroid } from './runtime';

const DEFAULT_DARK_BG = '#080c10';
const DEFAULT_LIGHT_BG = '#f8fafc';

/**
 * Normalizes a CSS color value (`#rgb`, `#rrggbb`, `rgb(r, g, b)`, `rgba(...)`)
 * into a 6-digit lowercase hex string suitable for Android system bar APIs.
 */
export function normalizeCssColorToHex(
  raw: string | null | undefined,
  fallback: string,
): string {
  if (!raw) return fallback;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return fallback;

  if (/^#[0-9a-f]{6}$/.test(trimmed)) {
    return trimmed;
  }

  const shortHex = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(trimmed);
  if (shortHex) {
    return `#${shortHex[1]}${shortHex[1]}${shortHex[2]}${shortHex[2]}${shortHex[3]}${shortHex[3]}`;
  }

  const rgbMatch = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/.exec(
    trimmed,
  );
  if (rgbMatch) {
    const toHex = (val: string) =>
      Math.max(0, Math.min(255, Number.parseInt(val, 10)))
        .toString(16)
        .padStart(2, '0');
    return `#${toHex(rgbMatch[1]!)}${toHex(rgbMatch[2]!)}${toHex(rgbMatch[3]!)}`;
  }

  return fallback;
}

export interface SystemBarColors {
  bgHex: string;
  cardHex: string;
}

export function readSystemBarColorsFromCss(
  theme: 'dark' | 'light',
): SystemBarColors {
  const fallbackBg = theme === 'dark' ? DEFAULT_DARK_BG : DEFAULT_LIGHT_BG;
  const fallbackCard = theme === 'dark' ? '#0e141b' : '#ffffff';

  if (
    typeof document === 'undefined' ||
    typeof getComputedStyle !== 'function'
  ) {
    return { bgHex: fallbackBg, cardHex: fallbackCard };
  }

  const styles = getComputedStyle(document.documentElement);
  const bgHex = normalizeCssColorToHex(
    styles.getPropertyValue('--bg'),
    fallbackBg,
  );
  const cardHex = normalizeCssColorToHex(
    styles.getPropertyValue('--card'),
    fallbackCard,
  );
  return { bgHex, cardHex };
}

/**
 * Dynamically syncs Android StatusBar style/background and Edge-to-Edge system bar
 * backdrop with the live CSS `--bg` and `--card` tokens on every theme change.
 * Strict no-op on Web/SSR.
 */
export async function syncSystemBarsFromCss(
  theme: 'dark' | 'light',
): Promise<void> {
  if (!isNativeAndroid()) return;

  const { bgHex } = readSystemBarColorsFromCss(theme);

  try {
    const [{ StatusBar, Style }, { EdgeToEdge }] = await Promise.all([
      import('@capacitor/status-bar'),
      import('@capawesome/capacitor-android-edge-to-edge-support'),
    ]);

    await Promise.allSettled([
      StatusBar.setStyle({
        style: theme === 'dark' ? Style.Dark : Style.Light,
      }),
      StatusBar.setBackgroundColor({ color: bgHex }),
      EdgeToEdge.setBackgroundColor({ color: bgHex }),
    ]);
  } catch {
    // Gracefully skip if native plugins are not attached in this runtime
  }
}
