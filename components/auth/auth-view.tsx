'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import {
  AUTH_RESEND_COOLDOWN_SECONDS,
  authEmailSchema,
} from '@/lib/auth/redirect';
import { formatLatinNumber } from '@/lib/i18n/format';

export interface AuthViewProps {
  initialStatus: 'invalid_link' | 'unconfigured' | null;
}

/**
 * Calm full-page passwordless Magic Link sign-in screen (§5.7, §6 Step 5, §11.3).
 * - Validates email with Zod before sending.
 * - Enforces a 60-second resend cooldown guard.
 * - Degrades calmly to local-only mode when Supabase env vars are not configured.
 */
export function AuthView({ initialStatus }: AuthViewProps) {
  const tAuth = useTranslations('auth');
  const tCommon = useTranslations('common');
  const tApp = useTranslations('app');

  const { locale, isOffline, auth } = useMirrorData();

  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [submitState, setSubmitState] = useState<
    'idle' | 'sending' | 'sent' | 'offline' | 'unconfigured' | 'error'
  >('idle');
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setEmailError(null);

    const parsed = authEmailSchema.safeParse(email);
    if (!parsed.success) {
      setEmailError(tAuth('invalidEmail'));
      return;
    }

    if (!auth.isConfigured) {
      setSubmitState('unconfigured');
      return;
    }

    if (isOffline) {
      setSubmitState('offline');
      return;
    }

    if (cooldownSeconds > 0) return;

    setSubmitState('sending');
    const origin =
      typeof window !== 'undefined' ? window.location.origin : '';
    const nextPath = encodeURIComponent(`/${locale}/today`);
    const redirectTo = `${origin}/auth/callback?next=${nextPath}`;

    const result = await auth.sendMagicLink(parsed.data, redirectTo);
    if (result.ok) {
      setSubmitState('sent');
      setCooldownSeconds(AUTH_RESEND_COOLDOWN_SECONDS);
    } else if (result.reason === 'unconfigured') {
      setSubmitState('unconfigured');
    } else if (result.reason === 'offline') {
      setSubmitState('offline');
    } else {
      setSubmitState('error');
    }
  }

  return (
    <main
      className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center px-4 py-8 sm:px-6"
      data-testid="auth-screen"
    >
      <div className="space-y-5 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6">
        <header className="space-y-1.5">
          <p className="text-xs font-medium text-[var(--dim)]">
            {tApp('name')}
          </p>
          <h1 className="text-xl font-semibold text-[var(--txt)]">
            {tAuth('title')}
          </h1>
          <p className="text-sm text-[var(--mut)]">{tAuth('subtitle')}</p>
        </header>

        {initialStatus === 'invalid_link' ? (
          <div
            role="status"
            data-testid="auth-invalid-link-banner"
            className="rounded-xl border border-[var(--amber)] bg-[var(--card2)] px-4 py-3 text-sm text-[var(--amber)]"
          >
            {tAuth('invalidLinkNotice')}
          </div>
        ) : null}

        {auth.status === 'expired_reauth_required' ? (
          <div
            role="status"
            data-testid="auth-reauth-banner"
            className="rounded-xl border border-[var(--amber)] bg-[var(--card2)] px-4 py-3 text-sm text-[var(--amber)]"
          >
            {tAuth('reauthRequiredNotice')}
          </div>
        ) : null}

        {auth.status === 'authenticated' && auth.user ? (
          <section
            data-testid="auth-signed-in-card"
            className="space-y-4 rounded-xl border border-[var(--acc)] bg-[var(--card2)] p-4"
          >
            <p className="text-sm font-semibold text-[var(--acc)]">
              {tAuth('alreadySignedInTitle')}
            </p>
            {auth.user.email ? (
              <p className="num-iso text-sm text-[var(--txt)]">
                {auth.user.email}
              </p>
            ) : null}
            <p className="text-xs text-[var(--mut)]">
              {tAuth('alreadySignedInBody')}
            </p>
            <Link
              href={`/${locale}/today`}
              data-testid="auth-back-today-signed-in"
              className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[var(--acc)] px-4 py-3 text-sm font-semibold text-[var(--acc-fg)] hover:opacity-90"
            >
              {tAuth('backToToday')}
            </Link>
          </section>
        ) : (
          <>
            {!auth.isConfigured || initialStatus === 'unconfigured' ? (
              <section
                data-testid="auth-local-only-card"
                className="space-y-2 rounded-xl border border-[var(--line)] bg-[var(--card2)] p-4"
              >
                <p className="text-sm font-semibold text-[var(--txt)]">
                  {tAuth('localOnlyTitle')}
                </p>
                <p className="text-xs text-[var(--mut)]">
                  {tAuth('localOnlyBody')}
                </p>
              </section>
            ) : null}

            <form
              onSubmit={(e) => void handleSubmit(e)}
              noValidate
              className="space-y-4"
              data-testid="auth-email-form"
            >
              <label className="flex flex-col gap-1.5 text-sm text-[var(--txt)]">
                <span className="font-medium">{tAuth('emailLabel')}</span>
                <input
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  dir="ltr"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (emailError) setEmailError(null);
                  }}
                  placeholder={tAuth('emailPlaceholder')}
                  aria-invalid={emailError ? 'true' : undefined}
                  data-testid="auth-email-input"
                  className="min-h-12 w-full rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)]"
                />
              </label>

              {emailError ? (
                <p
                  role="alert"
                  data-testid="auth-email-error"
                  className="text-xs text-[var(--amber)]"
                >
                  {emailError}
                </p>
              ) : null}

              {submitState === 'sent' ? (
                <div
                  role="status"
                  data-testid="auth-link-sent-banner"
                  className="rounded-xl border border-[var(--acc)] bg-[var(--card2)] px-4 py-3 text-sm text-[var(--acc)]"
                >
                  {tAuth('magicLinkSent')}
                </div>
              ) : null}

              {submitState === 'offline' ? (
                <div
                  role="status"
                  data-testid="auth-offline-banner"
                  className="rounded-xl border border-[var(--amber)] bg-[var(--card2)] px-4 py-3 text-xs text-[var(--amber)]"
                >
                  {tAuth('offlineNotice')}
                </div>
              ) : null}

              {submitState === 'unconfigured' ? (
                <div
                  role="status"
                  data-testid="auth-unconfigured-submit-banner"
                  className="rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 py-3 text-xs text-[var(--mut)]"
                >
                  {tAuth('localOnlySubmitNotice')}
                </div>
              ) : null}

              {submitState === 'error' ? (
                <div
                  role="alert"
                  data-testid="auth-submit-error"
                  className="rounded-xl border border-[var(--amber)] bg-[var(--card2)] px-4 py-3 text-xs text-[var(--amber)]"
                >
                  {tAuth('sendUnavailable')}
                </div>
              ) : null}

              <button
                type="submit"
                disabled={submitState === 'sending' || cooldownSeconds > 0}
                data-testid="auth-submit-btn"
                className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[var(--acc)] px-4 py-3 text-sm font-semibold text-[var(--acc-fg)] hover:opacity-90 disabled:opacity-50"
              >
                {submitState === 'sending'
                  ? tCommon('loading')
                  : cooldownSeconds > 0
                    ? tAuth('resendCooldown', {
                        seconds: formatLatinNumber(cooldownSeconds, 0),
                      })
                    : tAuth('sendMagicLinkBtn')}
              </button>
            </form>

            <p className="text-xs text-[var(--dim)]">{tAuth('noPasswordNote')}</p>

            <Link
              href={`/${locale}/today`}
              data-testid="auth-back-today"
              className="inline-flex min-h-12 w-full items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 py-3 text-sm font-medium text-[var(--txt)] hover:border-[var(--mut)]"
            >
              {tAuth('backToToday')}
            </Link>
          </>
        )}
      </div>
    </main>
  );
}
