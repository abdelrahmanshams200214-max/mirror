'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DatePreviewHint } from '@/components/ui/date-preview-hint';
import { ErrorRetryCard, PageSkeleton } from '@/components/ui/skeleton-blocks';
import { addDays } from '@/lib/calc/date';
import {
  periodsRepository,
  type AppLocalState,
} from '@/lib/data/repositories';
import type { PeriodRow } from '@/lib/supabase/types';
import { cn } from '@/lib/utils';

const INPUT_CLS =
  'min-h-12 w-full min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)] transition-colors focus-visible:border-[var(--acc)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]/30 disabled:opacity-50';

export interface PeriodFormProps {
  mode: 'create' | 'edit';
  periodId?: string;
}

export function PeriodForm({ mode, periodId }: PeriodFormProps) {
  const { state, loading, error, refresh } = useMirrorData();

  if (loading) return <PageSkeleton />;
  if (error || !state) {
    return <ErrorRetryCard onRetry={() => void refresh()} />;
  }

  const existingPeriod =
    mode === 'edit' && periodId
      ? (state.ctx.periods.find(
          (p) => p.id === periodId && p.deleted_at === null,
        ) ?? null)
      : null;

  return (
    <PeriodFormInner
      key={existingPeriod?.id ?? 'new'}
      mode={mode}
      existingPeriod={existingPeriod}
      state={state}
    />
  );
}

function PeriodFormInner({
  mode,
  existingPeriod,
  state,
}: {
  mode: 'create' | 'edit';
  existingPeriod: PeriodRow | null;
  state: AppLocalState;
}) {
  const router = useRouter();
  const tForm = useTranslations('periods.form');
  const tCommon = useTranslations('common');
  const tVal = useTranslations('validation');

  const { db, locale, refresh } = useMirrorData();

  const [name, setName] = useState<string>(() => existingPeriod?.name ?? '');
  const [startsOn, setStartsOn] = useState<string>(
    () => existingPeriod?.starts_on ?? state.ctx.today,
  );
  const [endsOn, setEndsOn] = useState<string>(
    () => existingPeriod?.ends_on ?? addDays(state.ctx.today, 90),
  );
  const [note, setNote] = useState<string>(() => existingPeriod?.note ?? '');
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const timezone = state.ctx.timezone;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError(tVal('required'));
      return;
    }
    if (!startsOn || !endsOn || endsOn <= startsOn) {
      setFormError(tVal('endAfterStart'));
      return;
    }

    setBusy(true);
    try {
      if (mode === 'create') {
        await periodsRepository.create(
          db,
          {
            name: trimmedName,
            starts_on: startsOn,
            ends_on: endsOn,
            note: note.trim() || null,
            sort_order: state.ctx.periods.filter((p) => p.deleted_at === null)
              .length,
          },
          { timezone },
        );
      } else if (existingPeriod) {
        await periodsRepository.update(
          db,
          existingPeriod.id,
          {
            name: trimmedName,
            starts_on: startsOn,
            ends_on: endsOn,
            note: note.trim() || null,
            sort_order: state.ctx.periods.filter((p) => p.deleted_at === null)
              .length,
          },
          { timezone },
        );
      }
      await refresh();
      router.push(`/${locale}/periods`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('period_dates_overlap')) {
        setFormError(tVal('periodOverlap'));
      } else {
        setFormError(tVal('genericError'));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="mx-auto w-full max-w-2xl space-y-5"
      data-testid="period-form-page"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 break-words text-xl font-bold text-[var(--txt)]">
          {mode === 'create' ? tForm('createTitle') : tForm('editTitle')}
        </h1>
        <Link
          href={`/${locale}/periods`}
          className={buttonVariants({ variant: 'secondary', size: 'sm' })}
        >
          {tCommon('cancel')}
        </Link>
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-5"
        noValidate
      >
        <Card className="space-y-4 p-5 sm:p-6">
          <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
            <span>{tForm('nameLabel')}</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              placeholder={tForm('namePlaceholder')}
              data-testid="period-form-name"
              className={INPUT_CLS}
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
              <span>{tForm('startsOnLabel')}</span>
              <input
                type="date"
                value={startsOn}
                onChange={(e) => setStartsOn(e.target.value)}
                data-testid="period-form-starts-on"
                className={cn(INPUT_CLS, 'num-iso')}
              />
              <DatePreviewHint
                value={startsOn}
                locale={locale}
                testId="period-form-starts-on-preview"
              />
            </label>

            <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
              <span>{tForm('endsOnLabel')}</span>
              <input
                type="date"
                value={endsOn}
                onChange={(e) => setEndsOn(e.target.value)}
                data-testid="period-form-ends-on"
                className={cn(INPUT_CLS, 'num-iso')}
              />
              <DatePreviewHint
                value={endsOn}
                locale={locale}
                testId="period-form-ends-on-preview"
              />
            </label>
          </div>

          <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
            <span>{tForm('noteLabel')}</span>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={120}
              data-testid="period-form-note"
              className={INPUT_CLS}
            />
          </label>
        </Card>

        {formError ? (
          <p
            role="alert"
            data-testid="period-form-error"
            className="min-w-0 break-words rounded-xl border border-[var(--amber)]/35 bg-[var(--amber-soft)] p-3.5 text-xs font-medium text-[var(--amber)]"
          >
            {formError}
          </p>
        ) : null}

        <div className="flex flex-wrap justify-end gap-3">
          <Button
            type="submit"
            variant="primary"
            size="lg"
            disabled={busy}
            data-testid="period-form-submit"
          >
            {mode === 'create' ? tForm('submitCreate') : tForm('submitSave')}
          </Button>
        </div>
      </form>
    </div>
  );
}
