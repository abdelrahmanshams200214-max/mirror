import type { AppLocale } from '@/lib/i18n/routing';
import { isCapacitorExportBuild, isNativeAndroid } from './runtime';

function shouldUseStaticQueryRoutes(): boolean {
  return isCapacitorExportBuild() || isNativeAndroid();
}

/**
 * Returns the route for Goal detail:
 * - Static query-param path on Capacitor export / Native Android.
 * - Original dynamic Web path on Web/Vercel.
 */
export function goalDetailHref(locale: AppLocale, id: string): string {
  if (shouldUseStaticQueryRoutes()) {
    return `/${locale}/goals/detail?id=${encodeURIComponent(id)}`;
  }
  return `/${locale}/goals/${id}`;
}

export function goalEditHref(locale: AppLocale, id: string): string {
  if (shouldUseStaticQueryRoutes()) {
    return `/${locale}/goals/edit?id=${encodeURIComponent(id)}`;
  }
  return `/${locale}/goals/${id}/edit`;
}

export function habitEditHref(locale: AppLocale, id: string): string {
  if (shouldUseStaticQueryRoutes()) {
    return `/${locale}/habits/edit?id=${encodeURIComponent(id)}`;
  }
  return `/${locale}/habits/${id}/edit`;
}

export function periodEditHref(locale: AppLocale, id: string): string {
  if (shouldUseStaticQueryRoutes()) {
    return `/${locale}/periods/edit?id=${encodeURIComponent(id)}`;
  }
  return `/${locale}/periods/${id}/edit`;
}

export function weekDetailHref(locale: AppLocale, weekStart: string): string {
  if (shouldUseStaticQueryRoutes()) {
    return `/${locale}/progress/week?start=${encodeURIComponent(weekStart)}`;
  }
  return `/${locale}/progress/week/${weekStart}`;
}

function stripLocaleAndTrailingSlash(rawPathname: string): string {
  const withoutQuery = rawPathname.split(/[?#]/, 1)[0] ?? '/';
  let normalized = withoutQuery.trim() || '/';
  if (!normalized.startsWith('/')) {
    normalized = `/${normalized}`;
  }
  if (normalized.length > 1 && normalized.endsWith('/')) {
    normalized = normalized.slice(0, -1);
  }
  const localeMatch = /^\/(?:ar|en)(\/.*)?$/i.exec(normalized);
  if (localeMatch) {
    normalized = localeMatch[1] || '/';
  }
  if (normalized.length > 1 && normalized.endsWith('/')) {
    normalized = normalized.slice(0, -1);
  }
  return normalized;
}

/**
 * Builds the localized href for switching between `/ar` and `/en` while preserving query params.
 * Falls back to `/{nextLocale}/today` when the path has no sub-route after the locale prefix.
 */
export function buildLocaleSwitchHref(
  pathname: string,
  nextLocale: AppLocale,
  search?: string,
): string {
  const rawPath = (pathname || '').split(/[?#]/, 1)[0] ?? '';
  const stripped = rawPath.replace(/^\/(?:ar|en)(?=\/|$)/, '');
  const normalizedSubpath =
    !stripped || stripped === '/'
      ? '/today'
      : stripped.startsWith('/')
        ? stripped
        : `/${stripped}`;

  const cleanSearch = (search ?? '').trim().replace(/^\?+/, '');
  const querySuffix = cleanSearch.length > 0 ? `?${cleanSearch}` : '';

  return `/${nextLocale}${normalizedSubpath}${querySuffix}`;
}

/**
 * Resolves the safe parent screen when hardware back cannot rely on WebView history (Level 3).
 */
export function resolveParentFallbackRoute(
  pathname: string,
  locale: AppLocale,
): string {
  const route = stripLocaleAndTrailingSlash(pathname);

  if (/^\/goals\/(?:new|detail|edit|[^/]+(?:\/edit)?)$/.test(route)) {
    return `/${locale}/goals`;
  }
  if (/^\/habits\/(?:new|edit|[^/]+\/edit)$/.test(route)) {
    return `/${locale}/habits`;
  }
  if (/^\/periods\/(?:new|edit|[^/]+\/edit)$/.test(route)) {
    return `/${locale}/periods`;
  }
  if (/^\/progress\/(?:obstacles|week(?:\/[^/]+)?)$/.test(route)) {
    return `/${locale}/progress`;
  }
  return `/${locale}/today`;
}
