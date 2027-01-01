import { createServerClient } from '@supabase/ssr';
import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { routing } from './lib/i18n/routing';
import type { Database } from './lib/supabase/types';

const handleI18nRouting = createMiddleware(routing);

const LOCALE_LIKE_PREFIX = /^\/([a-z]{2})(?:\/|$)/i;
const PROXY_AUTH_TIMEOUT_MS = 3000;

function hasSupabaseAuthCookie(request: NextRequest): boolean {
  return request.cookies
    .getAll()
    .some((c) => c.name.startsWith('sb-') && c.name.includes('auth-token'));
}

async function refreshSupabaseSessionIfConfigured(
  request: NextRequest,
  response: NextResponse,
): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return;
  if (!hasSupabaseAuthCookie(request)) return;

  try {
    const supabase = createServerClient<Database>(url, anonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value, options } of cookiesToSet) {
            request.cookies.set(name, value);
            response.cookies.set(name, value, options);
          }
        },
      },
      global: {
        fetch: async (input, init) => {
          const controller = new AbortController();
          const timer = setTimeout(
            () => controller.abort(),
            PROXY_AUTH_TIMEOUT_MS,
          );
          try {
            return await fetch(input, { ...init, signal: controller.signal });
          } finally {
            clearTimeout(timer);
          }
        },
      },
    });
    await supabase.auth.getUser();
  } catch {
    // Offline or unreachable Supabase never blocks routing or throws 500
  }
}

export default async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const match = LOCALE_LIKE_PREFIX.exec(pathname);

  let response: NextResponse;
  if (match) {
    const candidate = match[1]?.toLowerCase() ?? '';
    const supported = routing.locales as readonly string[];
    if (!supported.includes(candidate)) {
      response = NextResponse.next();
    } else {
      response = handleI18nRouting(request);
    }
  } else {
    response = handleI18nRouting(request);
  }

  await refreshSupabaseSessionIfConfigured(request, response);
  return response;
}

export const config = {
  matcher: ['/((?!api|auth|_next|_vercel|.*\\..*).*)'],
};
