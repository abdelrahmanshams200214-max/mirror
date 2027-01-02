import {
  extractLocaleFromPath,
  sanitizeAuthRedirect,
} from '@/lib/auth/redirect';
import type { AppLocale } from '@/lib/i18n/routing';
import { isNativeAndroid } from './runtime';

const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F]/;

export interface ParsedAuthDeepLink {
  valid: boolean;
  code: string | null;
  safeNext: string;
  locale: AppLocale;
}

/**
 * Strictly validates and parses `mirror://auth/callback?code=...&next=...`.
 * Rejects any other scheme, host, path, credentials, port, or Open Redirect target.
 */
export function parseMirrorAuthDeepLink(
  rawUrl: string,
  fallbackLocale: AppLocale = 'ar',
): ParsedAuthDeepLink {
  const fallbackNext = `/${fallbackLocale}/today`;
  const invalidResult: ParsedAuthDeepLink = {
    valid: false,
    code: null,
    safeNext: fallbackNext,
    locale: fallbackLocale,
  };

  if (typeof rawUrl !== 'string') return invalidResult;
  if (CONTROL_CHAR_RE.test(rawUrl)) return invalidResult;
  const trimmed = rawUrl.trim();
  if (!trimmed) return invalidResult;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return invalidResult;
  }

  if (parsed.protocol !== 'mirror:') return invalidResult;
  if (parsed.hostname !== 'auth') return invalidResult;
  if (parsed.username || parsed.password || parsed.port) return invalidResult;
  if (parsed.pathname !== '/callback' && parsed.pathname !== '/callback/') {
    return invalidResult;
  }

  const rawNext = parsed.searchParams.get('next');
  const safeNext = sanitizeAuthRedirect(rawNext, fallbackLocale);
  const locale = rawNext ? extractLocaleFromPath(safeNext) : fallbackLocale;

  const code = parsed.searchParams.get('code')?.trim() ?? '';
  if (!code) {
    return {
      valid: false,
      code: null,
      safeNext,
      locale,
    };
  }

  return {
    valid: true,
    code,
    safeNext,
    locale,
  };
}

/**
 * Builds the PKCE email redirect URL:
 * - Native Android: `mirror://auth/callback?next=...`
 * - Web/PWA: `${window.location.origin}/auth/callback?next=...`
 */
export function buildAuthCallbackRedirectUrl(
  locale: AppLocale,
  nextPath?: string,
): string {
  const safeNext = sanitizeAuthRedirect(
    nextPath ?? `/${locale}/today`,
    locale,
  );
  const encodedNext = encodeURIComponent(safeNext);

  if (isNativeAndroid()) {
    return `mirror://auth/callback?next=${encodedNext}`;
  }

  const origin =
    typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/auth/callback?next=${encodedNext}`;
}
