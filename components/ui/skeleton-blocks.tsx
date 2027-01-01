'use client';

import { Info } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from './button';
import { Card } from './card';

export function PageSkeleton() {
  const tCommon = useTranslations('common');
  return (
    <div
      role="status"
      aria-label={tCommon('loading')}
      className="flex flex-col gap-4 py-2"
    >
      <div className="card-surface h-16 w-full animate-pulse rounded-2xl" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="card-surface h-20 animate-pulse rounded-2xl" />
        <div className="card-surface h-20 animate-pulse rounded-2xl" />
        <div className="card-surface hidden h-20 animate-pulse rounded-2xl sm:block" />
      </div>
      <div className="card-surface h-28 w-full animate-pulse rounded-2xl" />
      <div className="card-surface h-28 w-full animate-pulse rounded-2xl" />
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
    <section>
      <Card className="p-6">
        <div className="flex min-w-0 items-start gap-3">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--amber-soft)] text-[var(--amber)]">
            <Info size={20} strokeWidth={1.75} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="min-w-0 break-words text-base font-semibold text-[var(--txt)]">
              {tError('title')}
            </h2>
            <p className="mt-1.5 min-w-0 break-words text-sm text-[var(--mut)]">
              {tError('description')}
            </p>
            <Button variant="primary" onClick={onRetry} className="mt-5">
              {tCommon('retry')}
            </Button>
          </div>
        </div>
      </Card>
    </section>
  );
}