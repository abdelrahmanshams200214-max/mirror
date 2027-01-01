import { z } from 'zod';
import type { AppLocale } from '@/lib/i18n/routing';

export const AUTH_RESEND_COOLDOWN_SECONDS = 60 as const;

export const authEmailSchema = z
  .string()
  .trim()
  .min(3, 'invalid_email')
  .max(254, 'invalid_email')
  .email('invalid_email');

const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F]/;
const ALLOWED_LOCALE_PREFIX_RE = /^\/(ar|en)(?:\/|\?|$)/;

/**
 * Strictly sanitizes post-auth `next` redirect targets against Open Redirect attacks.
 * Only permits relative paths rooted under `/ar` or `/en` with no protocol, backslashes,
 * double slashes, `@`, `:`, control chars, or `..` segments.
 */
export function sanitizeAuthRedirect(
  rawNext: string | null | undefined,
  fallbackLocale: AppLocale = 'ar',
): string {
  const fallback = `/${fallbackLocale}/today`;
  if (typeof rawNext !== 'string') return fallback;
  const candidate = rawNext.trim();
  if (!candidate) return fallback;
  if (CONTROL_CHAR_RE.test(candidate)) return fallback;
  if (candidate.startsWith('//')) return fallback;
  if (
    candidate.includes('\\') ||
    candidate.includes(':') ||
    candidate.includes('@') ||
    candidate.includes('..')
  ) {
    return fallback;
  }
  if (!ALLOWED_LOCALE_PREFIX_RE.test(candidate)) return fallback;

  try {
    const parsed = new URL(candidate, 'http://mirror.local');
    if (parsed.origin !== 'http://mirror.local') return fallback;
    if (parsed.pathname.includes('//')) return fallback;
    if (!ALLOWED_LOCALE_PREFIX_RE.test(parsed.pathname)) return fallback;
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return fallback;
  }
}

/** Extracts locale prefix from a sanitized redirect path, defaulting to `'ar'`. */
export function extractLocaleFromPath(path: string | null | undefined): AppLocale {
  if (typeof path === 'string' && /^\/en(?:\/|\?|$)/.test(path.trim())) {
    return 'en';
  }
  return 'ar';
}
