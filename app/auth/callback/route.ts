import { NextResponse, type NextRequest } from 'next/server';
import {
  extractLocaleFromPath,
  sanitizeAuthRedirect,
} from '@/lib/auth/redirect';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * Magic Link / PKCE auth callback handler (`/auth/callback`).
 * Strictly excluded from `proxy.ts` i18n routing and `public/sw.js` cache.
 * Sanitizes `next` via `sanitizeAuthRedirect` to block all Open Redirect vectors.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const searchParams = request.nextUrl.searchParams;
  const code = searchParams.get('code');
  const rawNext = searchParams.get('next');

  const safeNext = sanitizeAuthRedirect(rawNext, 'ar');
  const locale = extractLocaleFromPath(safeNext);
  const origin = request.nextUrl.origin;

  if (!code || !code.trim()) {
    return NextResponse.redirect(
      new URL(`/${locale}/auth?status=invalid_link`, origin),
    );
  }

  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.redirect(
        new URL(`/${locale}/auth?status=unconfigured`, origin),
      );
    }

    const { error } = await supabase.auth.exchangeCodeForSession(code.trim());
    if (error) {
      return NextResponse.redirect(
        new URL(`/${locale}/auth?status=invalid_link`, origin),
      );
    }

    return NextResponse.redirect(new URL(safeNext, origin));
  } catch {
    return NextResponse.redirect(
      new URL(`/${locale}/auth?status=invalid_link`, origin),
    );
  }
}
