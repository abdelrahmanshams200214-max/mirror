import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { routing } from './lib/i18n/routing';

const handleI18nRouting = createMiddleware(routing);

const LOCALE_LIKE_PREFIX = /^\/([a-z]{2})(?:\/|$)/i;

export default function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const match = LOCALE_LIKE_PREFIX.exec(pathname);

  if (match) {
    const candidate = match[1]?.toLowerCase() ?? '';
    const supported = routing.locales as readonly string[];
    if (!supported.includes(candidate)) {
      return NextResponse.next();
    }
  }

  return handleI18nRouting(request);
}

export const config = {
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'],
};
