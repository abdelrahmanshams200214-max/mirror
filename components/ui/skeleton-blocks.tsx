'use client';

import { useTranslations } from 'next-intl';

export function PageSkeleton() {
  const tCommon = useTranslations('common');
  return (
    <div
      role="status"
      aria-label={tCommon('loading')}
      className="flex flex-col gap-4 py-2"
    >
      <div className="h-14 w-full animate-pulse rounded-2xl border border-[var(--line)] bg-[var(--card)]" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="h-20 animate-pulse rounded-2xl border border-[var(--line)] bg-[var(--card)]" />
        <div className="h-20 animate-pulse rounded-2xl border border-[var(--line)] bg-[var(--card)]" />
        <div className="hidden h-20 animate-pulse rounded-2xl border border-[var(--line)] bg-[var(--card)] sm:block" />
      </div>
      <div className="h-28 w-full animate-pulse rounded-2xl border border-[var(--line)] bg-[var(--card)]" />
      <div className="h-28 w-full animate-pulse rounded-2xl border border-[var(--line)] bg-[var(--card)]" />
    </div>
  );
}

export function ErrorRetryCard({
  onRetry,
}: {
  onRetry: () => void;
}) {
  const tError = useTranslations('error');
  const tCommon = useTranslations('common');
  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6">
      <h2 className="text-base font-semibold text-[var(--txt)]">
        {tError('title')}
      </h2>
      <p className="mt-2 text-sm text-[var(--mut)]">{tError('description')}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl bg-[var(--acc)] px-5 py-3 text-sm font-semibold text-[var(--acc-fg)]"
      >
        {tCommon('retry')}
      </button>
    </section>
  );
}
