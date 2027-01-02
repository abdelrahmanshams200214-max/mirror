'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Card } from '@/components/ui/card';
import { sanitizeAuthRedirect } from '@/lib/auth/redirect';
import type { AppLocale } from '@/lib/i18n/routing';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

export interface AuthCallbackViewProps {
  locale: AppLocale;
}

/**
 * Client-side PKCE callback handler for Capacitor Android (`mirror://auth/callback`)
 * and static-export builds (`/[locale]/auth/callback?code=...&next=...`).
 * Mirrors the security guarantees of `app/auth/callback/route.ts`:
 * sanitizes `next` via `sanitizeAuthRedirect` before replacing route.
 */
export function AuthCallbackView({ locale }: AuthCallbackViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tCommon = useTranslations('common');
  const handledRef = useRef(false);

  const code = searchParams.get('code')?.trim() ?? '';
  const rawNext = searchParams.get('next');

  useEffect(() => {
    if (handledRef.current) return;
    handledRef.current = true;

    let active = true;

    async function exchange() {
      const safeNext = sanitizeAuthRedirect(rawNext, locale);

      if (!code) {
        if (active) router.replace(`/${locale}/auth?status=invalid_link`);
        return;
      }

      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        if (active) router.replace(`/${locale}/auth?status=unconfigured`);
        return;
      }

      try {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (!active) return;
        if (error) {
          router.replace(`/${locale}/auth?status=invalid_link`);
          return;
        }
        router.replace(safeNext);
      } catch {
        if (active) router.replace(`/${locale}/auth?status=invalid_link`);
      }
    }

    void exchange();

    return () => {
      active = false;
    };
  }, [code, rawNext, locale, router]);

  return (
    <main
      className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center px-4 py-8 sm:px-6"
      data-testid="auth-callback-screen"
    >
      <Card className="p-6 text-center sm:p-7">
        <p className="text-sm font-medium text-[var(--mut)]">
          {tCommon('loading')}
        </p>
      </Card>
    </main>
  );
}
