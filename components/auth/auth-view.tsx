'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  HardDrive,
  Mail,
  WifiOff,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ShineBorder } from '@/components/ui/shine-border';
import {
  AUTH_RESEND_COOLDOWN_SECONDS,
  authEmailSchema,
} from '@/lib/auth/redirect';
import { formatLatinNumber } from '@/lib/i18n/format';
import { buildAuthCallbackRedirectUrl } from '@/lib/platform/deep-link';

export interface AuthViewProps {
  initialStatus?: 'invalid_link' | 'unconfigured' | null;
}

/**
 * Calm full-page passwordless Magic Link sign-in screen (§5.7, §6 Step 5, §11.3, ADR-19, ADR-21).
 * - Validates email with Zod before sending.
 * - Reads `?status=` client-side via `useSearchParams()` for Next.js static export compatibility.
 * - Enforces a 60-second resend cooldown guard and shows calm copy on `429` rate limits.
 * - Routes callback URLs to `mirror://auth/callback` on Native Android and origin callback on Web.
 */
export function AuthView({ initialStatus = null }: AuthViewProps) {
  const tAuth = useTranslations('auth');
  const tCommon = useTranslations('common');
  const tApp = useTranslations('app');
  const searchParams = useSearchParams();

  const { locale, isOffline, auth } = useMirrorData();

  const queryStatus = searchParams.get('status');
  const effectiveStatus =
    initialStatus ??
    (queryStatus === 'invalid_link' || queryStatus === 'unconfigured'
      ? queryStatus
      : null);

  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [submitState, setSubmitState] = useState<
    | 'idle'
    | 'sending'
    | 'sent'
    | 'offline'
    | 'unconfigured'
    | 'rate_limited'
    | 'error'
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
    const redirectTo = buildAuthCallbackRedirectUrl(locale, `/${locale}/today`);

    const result = await auth.sendMagicLink(parsed.data, redirectTo);
    if (result.ok) {
      setSubmitState('sent');
      setCooldownSeconds(AUTH_RESEND_COOLDOWN_SECONDS);
    } else if (result.reason === 'unconfigured') {
      setSubmitState('unconfigured');
    } else if (result.reason === 'offline') {
      setSubmitState('offline');
    } else if (result.reason === 'rate_limited') {
      setSubmitState('rate_limited');
      setCooldownSeconds(AUTH_RESEND_COOLDOWN_SECONDS);
    } else {
      setSubmitState('error');
    }
  }

  return (
    <main
      className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center px-4 py-8 sm:px-6"
      data-testid="auth-screen"
    >
      <Card className="p-6 sm:p-7">
        <ShineBorder borderWidth={1.25} duration={16} />

        <div className="relative space-y-5">
          <header className="space-y-3">
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--acc-soft)] ring-1 ring-[var(--acc)]/30"
              >
                <span className="size-2.5 rounded-full bg-[var(--acc)] shadow-[var(--acc-glow)]" />
              </span>
              <p className="min-w-0 break-words text-sm font-semibold text-[var(--dim)]">
                {tApp('name')}
              </p>
            </div>
            <div className="space-y-1.5">
              <h1 className="min-w-0 break-words text-xl font-bold text-[var(--txt)]">
                {tAuth('title')}
              </h1>
              <p className="min-w-0 break-words text-sm leading-relaxed text-[var(--mut)]">
                {tAuth('subtitle')}
              </p>
            </div>
          </header>

          {effectiveStatus === 'invalid_link' ? (
            <div
              role="status"
              data-testid="auth-invalid-link-banner"
              className="flex items-start gap-2.5 rounded-xl border border-[var(--amber)]/35 border-s-2 border-s-[var(--amber)] bg-[var(--amber-soft)] px-4 py-3 text-sm font-medium text-[var(--amber)]"
            >
              <AlertCircle
                size={18}
                strokeWidth={1.75}
                aria-hidden="true"
                className="mt-0.5 shrink-0"
              />
              <span className="min-w-0 break-words">
                {tAuth('invalidLinkNotice')}
              </span>
            </div>
          ) : null}

          {auth.status === 'expired_reauth_required' ? (
            <div
              role="status"
              data-testid="auth-reauth-banner"
              className="flex items-start gap-2.5 rounded-xl border border-[var(--amber)]/35 border-s-2 border-s-[var(--amber)] bg-[var(--amber-soft)] px-4 py-3 text-sm font-medium text-[var(--amber)]"
            >
              <AlertCircle
                size={18}
                strokeWidth={1.75}
                aria-hidden="true"
                className="mt-0.5 shrink-0"
              />
              <span className="min-w-0 break-words">
                {tAuth('reauthRequiredNotice')}
              </span>
            </div>
          ) : null}

          {auth.status === 'authenticated' && auth.user ? (
            <section
              data-testid="auth-signed-in-card"
              className="space-y-4 rounded-xl border border-[var(--acc)]/30 bg-[var(--acc-soft)] p-4 sm:p-5"
            >
              <p className="flex items-center gap-2 text-sm font-semibold text-[var(--acc-text)]">
                <CheckCircle2
                  size={18}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="shrink-0"
                />
                <span className="min-w-0 break-words">
                  {tAuth('alreadySignedInTitle')}
                </span>
              </p>
              {auth.user.email ? (
                <p className="num-iso break-all text-sm font-medium text-[var(--txt)]">
                  {auth.user.email}
                </p>
              ) : null}
              <p className="min-w-0 break-words text-xs leading-relaxed text-[var(--mut)]">
                {tAuth('alreadySignedInBody')}
              </p>
              <Link
                href={`/${locale}/today`}
                data-testid="auth-back-today-signed-in"
                className={buttonVariants({
                  variant: 'primary',
                  size: 'lg',
                  className: 'w-full',
                })}
              >
                <ArrowLeft
                  size={16}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="shrink-0 rtl:rotate-180"
                />
                <span>{tAuth('backToToday')}</span>
              </Link>
            </section>
          ) : (
            <>
              {!auth.isConfigured || effectiveStatus === 'unconfigured' ? (
                <section
                  data-testid="auth-local-only-card"
                  className="flex items-start gap-3 rounded-xl bg-[var(--card2)]/80 p-4"
                >
                  <HardDrive
                    size={18}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="mt-0.5 shrink-0 text-[var(--acc-text)]"
                  />
                  <div className="min-w-0 space-y-1">
                    <p className="min-w-0 break-words text-sm font-semibold text-[var(--txt)]">
                      {tAuth('localOnlyTitle')}
                    </p>
                    <p className="min-w-0 break-words text-xs leading-relaxed text-[var(--mut)]">
                      {tAuth('localOnlyBody')}
                    </p>
                  </div>
                </section>
              ) : null}

              <form
                onSubmit={(e) => void handleSubmit(e)}
                noValidate
                className="space-y-4"
                data-testid="auth-email-form"
              >
                <label className="flex min-w-0 flex-col gap-1.5 text-sm text-[var(--txt)]">
                  <span className="font-medium">{tAuth('emailLabel')}</span>
                  <div className="relative min-w-0" dir="ltr">
                    <Mail
                      size={16}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--dim)]"
                    />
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
                      className="min-h-12 w-full min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card2)] pl-10 pr-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)] transition-colors focus-visible:border-[var(--acc)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]/30"
                    />
                  </div>
                </label>

                {emailError ? (
                  <p
                    role="alert"
                    data-testid="auth-email-error"
                    className="min-w-0 break-words text-xs font-medium text-[var(--amber)]"
                  >
                    {emailError}
                  </p>
                ) : null}

                {submitState === 'sent' ? (
                  <div
                    role="status"
                    data-testid="auth-link-sent-banner"
                    className="flex items-start gap-2.5 rounded-xl border border-[var(--acc)]/30 bg-[var(--acc-soft)] px-4 py-3 text-sm font-medium text-[var(--acc-text)]"
                  >
                    <CheckCircle2
                      size={18}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="mt-0.5 shrink-0"
                    />
                    <span className="min-w-0 break-words">
                      {tAuth('magicLinkSent')}
                    </span>
                  </div>
                ) : null}

                {submitState === 'offline' ? (
                  <div
                    role="status"
                    data-testid="auth-offline-banner"
                    className="flex items-start gap-2.5 rounded-xl border border-[var(--amber)]/35 border-s-2 border-s-[var(--amber)] bg-[var(--amber-soft)] px-4 py-3 text-xs font-medium text-[var(--amber)]"
                  >
                    <WifiOff
                      size={16}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="mt-0.5 shrink-0"
                    />
                    <span className="min-w-0 break-words">
                      {tAuth('offlineNotice')}
                    </span>
                  </div>
                ) : null}

                {submitState === 'unconfigured' ? (
                  <div
                    role="status"
                    data-testid="auth-unconfigured-submit-banner"
                    className="min-w-0 break-words rounded-xl bg-[var(--card2)]/80 px-4 py-3 text-xs leading-relaxed text-[var(--mut)]"
                  >
                    {tAuth('localOnlySubmitNotice')}
                  </div>
                ) : null}

                {submitState === 'rate_limited' ? (
                  <div
                    role="status"
                    data-testid="auth-rate-limited-banner"
                    className="flex items-start gap-2.5 rounded-xl border border-[var(--amber)]/35 border-s-2 border-s-[var(--amber)] bg-[var(--amber-soft)] px-4 py-3 text-xs font-medium text-[var(--amber)]"
                  >
                    <AlertCircle
                      size={16}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="mt-0.5 shrink-0"
                    />
                    <span className="min-w-0 break-words">
                      {tAuth('rateLimitedNotice')}
                    </span>
                  </div>
                ) : null}

                {submitState === 'error' ? (
                  <div
                    role="alert"
                    data-testid="auth-submit-error"
                    className="flex items-start gap-2.5 rounded-xl border border-[var(--amber)]/35 border-s-2 border-s-[var(--amber)] bg-[var(--amber-soft)] px-4 py-3 text-xs font-medium text-[var(--amber)]"
                  >
                    <AlertCircle
                      size={16}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="mt-0.5 shrink-0"
                    />
                    <span className="min-w-0 break-words">
                      {tAuth('sendUnavailable')}
                    </span>
                  </div>
                ) : null}

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  disabled={submitState === 'sending' || cooldownSeconds > 0}
                  data-testid="auth-submit-btn"
                  className="w-full"
                >
                  {submitState === 'sending'
                    ? tCommon('loading')
                    : cooldownSeconds > 0
                      ? tAuth('resendCooldown', {
                          seconds: formatLatinNumber(cooldownSeconds, 0),
                        })
                      : tAuth('sendMagicLinkBtn')}
                </Button>
              </form>

              <p className="min-w-0 break-words text-xs leading-relaxed text-[var(--dim)]">
                {tAuth('noPasswordNote')}
              </p>

              <Link
                href={`/${locale}/today`}
                data-testid="auth-back-today"
                className={buttonVariants({
                  variant: 'secondary',
                  className: 'w-full',
                })}
              >
                <ArrowLeft
                  size={16}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="shrink-0 rtl:rotate-180"
                />
                <span>{tAuth('backToToday')}</span>
              </Link>
            </>
          )}
        </div>
      </Card>
    </main>
  );
}
