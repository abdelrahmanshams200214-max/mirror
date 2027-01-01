import { NextResponse, type NextRequest } from 'next/server';
import {
  extractLocaleFromPath,
  sanitizeAuthRedirect,
} from '@/lib/auth/redirect';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

function safeRelativeRedirect(relativePath: string): NextResponse {
  return new NextResponse(null, {
    status: 307,
    headers: {
      Location: relativePath,
      'Cache-Control': 'no-store',
    },
  });
}

/**
 * Magic Link / PKCE auth callback handler (`/auth/callback`).
 * Strictly excluded from `proxy.ts` i18n routing and `public/sw.js` cache.
 * Sanitizes `next` via `sanitizeAuthRedirect` and emits relative `Location` redirects
 * with `Cache-Control: no-store` to block both Open Redirect and Host Header Injection.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const searchParams = request.nextUrl.searchParams;
  const code = searchParams.get('code');
  const rawNext = searchParams.get('next');

  const safeNext = sanitizeAuthRedirect(rawNext, 'ar');
  const locale = extractLocaleFromPath(safeNext);

  if (!code || !code.trim()) {
    return safeRelativeRedirect(`/${locale}/auth?status=invalid_link`);
  }

  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return safeRelativeRedirect(`/${locale}/auth?status=unconfigured`);
    }

    const { error } = await supabase.auth.exchangeCodeForSession(code.trim());
    if (error) {
      return safeRelativeRedirect(`/${locale}/auth?status=invalid_link`);
    }

    return safeRelativeRedirect(safeNext);
  } catch {
    return safeRelativeRedirect(`/${locale}/auth?status=invalid_link`);
  }
}
