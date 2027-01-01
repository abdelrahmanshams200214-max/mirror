'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { AppLocale } from '@/lib/i18n/routing';

export interface AccountPromptCardProps {
  locale: AppLocale;
  onLater: () => void;
}

/**
 * Non-blocking gentle account card rendered below Today's actions after the first log (§6 Step 5).
 * Two calm actions only: "Create an account" and "Later" (never blocks any feature).
 */
export function AccountPromptCard({
  locale,
  onLater,
}: AccountPromptCardProps) {
  const tAuth = useTranslations('auth');

  return (
    <section
      data-testid="account-prompt-card"
      className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4"
    >
      <p className="text-sm text-[var(--txt)]">{tAuth('postFirstLogBody')}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Link
          href={`/${locale}/auth`}
          data-testid="account-prompt-create"
          className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--acc)] px-4 py-2.5 text-sm font-semibold text-[var(--acc-fg)] hover:opacity-90"
        >
          {tAuth('createAccountBtn')}
        </Link>
        <button
          type="button"
          onClick={onLater}
          data-testid="account-prompt-later"
          className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 py-2.5 text-sm font-medium text-[var(--mut)] hover:border-[var(--mut)] hover:text-[var(--txt)]"
        >
          {tAuth('laterBtn')}
        </button>
      </div>
    </section>
  );
}
