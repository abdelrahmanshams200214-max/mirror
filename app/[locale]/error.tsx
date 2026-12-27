'use client';

import { useTranslations } from 'next-intl';

export interface LocaleErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function LocaleError({ reset }: LocaleErrorProps) {
  const tError = useTranslations('error');
  const tCommon = useTranslations('common');

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col items-start justify-center gap-4 px-4 py-10">
      <section className="w-full rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6">
        <h1 className="text-lg font-semibold text-[var(--txt)]">
          {tError('title')}
        </h1>
        <p className="mt-2 text-sm text-[var(--mut)]">
          {tError('description')}
        </p>
        <button
          type="button"
          onClick={() => reset()}
          className="mt-5 inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl bg-[var(--acc)] px-5 py-3 text-sm font-semibold text-[var(--acc-fg)] transition-opacity hover:opacity-90"
        >
          {tCommon('retry')}
        </button>
      </section>
    </main>
  );
}
