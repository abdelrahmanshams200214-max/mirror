'use client';

import Link from 'next/link';
import { ArrowLeft, ArrowRight, CalendarClock } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { buttonVariants } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { ErrorRetryCard, PageSkeleton } from '@/components/ui/skeleton-blocks';
import {
  buildObstaclesViewModel,
  type ObstaclesRangeKey,
} from '@/lib/data/progress-view-models';
import { formatLatinNumber, formatPercent } from '@/lib/i18n/format';
import { cn } from '@/lib/utils';

const OBSTACLE_RANGE_KEYS: readonly ObstaclesRangeKey[] = [
  'last_4_weeks',
  'last_12_weeks',
  'current_period',
  'all_recorded',
];

/**
 * Full Obstacles Screen (`/[locale]/progress/obstacles` — §5.4 #8, §8.4, ADR-07 #2):
 * - Displays ALL 5 reasons (`travel`, `illness`, `busy`, `other`, `none`) sorted descending by day count.
 * - Uses semantic HTML/Tailwind neutral horizontal proportional bars (ZERO hand-drawn SVG, ZERO red).
 * - Strictly neutral statistics — zero interpretive commentary or advice.
 */
export function ObstaclesView() {
  const tObstacles = useTranslations('progress.obstacles');
  const tReasons = useTranslations('reasons');
  const { locale, state, loading, error, refresh } = useMirrorData();

  const [rangeKey, setRangeKey] = useState<ObstaclesRangeKey>('last_12_weeks');

  const vm = useMemo(() => {
    if (!state) return null;
    return buildObstaclesViewModel(state.ctx, rangeKey, locale);
  }, [state, rangeKey, locale]);

  const rangeOptions = useMemo(
    () =>
      OBSTACLE_RANGE_KEYS.map((key) => ({
        value: key,
        label: tObstacles(`ranges.${key}`),
      })),
    [tObstacles],
  );

  if (loading) return <PageSkeleton />;
  if (error || !state || !vm) {
    return <ErrorRetryCard onRetry={() => void refresh()} />;
  }

  const BackIcon = locale === 'ar' ? ArrowRight : ArrowLeft;
  const reasonLabel = (reason: (typeof vm.rows)[number]['reason']) =>
    reason === 'none' ? tObstacles('noReasonRowLabel') : tReasons(reason);

  return (
    <div className="flex min-w-0 flex-col gap-5" data-testid="obstacles-view">
      {/* Header & back link */}
      <div className="flex min-w-0 flex-col gap-3">
        <Link
          href={`/${locale}/progress`}
          data-testid="obstacles-back"
          className={cn(
            buttonVariants({ variant: 'ghost', size: 'sm' }),
            'min-h-12 w-fit gap-2 px-3 text-[var(--mut)] hover:text-[var(--txt)]',
          )}
        >
          <BackIcon size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>{tObstacles('backToProgress')}</span>
        </Link>

        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--card2)] text-[var(--txt)] ring-1 ring-[var(--line)]"
            >
              <CalendarClock size={18} strokeWidth={1.75} />
            </span>
            <h1 className="min-w-0 break-words text-2xl font-bold tracking-tight text-[var(--txt)]">
              {tObstacles('title')}
            </h1>
          </div>
          <p className="min-w-0 break-words text-sm text-[var(--mut)]">
            {tObstacles('subtitle')}
          </p>
        </div>

        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="w-full min-w-0 sm:max-w-xs">
            <Select
              value={rangeKey}
              onValueChange={(val) => setRangeKey(val as ObstaclesRangeKey)}
              options={rangeOptions}
              ariaLabel={tObstacles('rangeLabel')}
              testId="obstacles-range-select"
            />
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs font-medium text-[var(--dim)]">
            {vm.effectiveKey === 'current_period' && vm.periodName ? (
              <span className="min-w-0 break-words text-[var(--mut)]">
                {vm.periodName}
                {' · '}
              </span>
            ) : null}
            <span className="tabular-nums whitespace-nowrap">{vm.fromLabel}</span>
            <span aria-hidden="true">{'–'}</span>
            <span className="tabular-nums whitespace-nowrap">{vm.toLabel}</span>
          </div>
        </div>

        {vm.fellBackToFourWeeks ? (
          <p
            role="status"
            data-testid="obstacles-period-fallback"
            className="rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 py-2.5 text-xs text-[var(--mut)]"
          >
            {tObstacles('noActivePeriodFallback')}
          </p>
        ) : null}
      </div>

      {/* Summary strip */}
      <section className="grid grid-cols-2 gap-3" data-testid="obstacles-summary">
        <div className="card-surface flex min-w-0 flex-col justify-center rounded-2xl p-4">
          <span
            data-testid="obstacles-total-days"
            className="num-iso text-2xl font-bold leading-none text-[var(--txt)]"
          >
            {formatLatinNumber(vm.totalJustifiedDays, 0)}
          </span>
          <span className="mt-1.5 min-w-0 break-words text-xs text-[var(--mut)]">
            {tObstacles('totalJustifiedLabel')}
          </span>
        </div>
        <div className="card-surface flex min-w-0 flex-col justify-center rounded-2xl p-4">
          <span className="num-iso text-2xl font-bold leading-none text-[var(--txt)]">
            {formatLatinNumber(vm.totalWeeksInRange, 0)}
          </span>
          <span className="mt-1.5 min-w-0 break-words text-xs text-[var(--mut)]">
            {tObstacles('totalWeeksLabel')}
          </span>
        </div>
      </section>

      {/* Neutral horizontal proportional bar chart (semantic HTML/Tailwind, zero SVG, zero red) */}
      <Card data-testid="obstacles-chart-card">
        <CardHeader className="pb-4">
          <CardTitle>{tObstacles('chartTitle')}</CardTitle>
          {vm.totalJustifiedDays === 0 ? (
            <CardDescription>{tObstacles('noDaysInRange')}</CardDescription>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-3.5">
          {vm.rows.map((row) => (
            <div
              key={row.reason}
              data-testid={`obstacle-bar-row-${row.reason}`}
              className="flex min-w-0 flex-col gap-1.5"
            >
              <div className="flex min-w-0 items-center justify-between gap-2 text-sm">
                <span className="min-w-0 break-words font-medium text-[var(--txt)]">
                  {reasonLabel(row.reason)}
                </span>
                <span className="flex shrink-0 items-center gap-2 text-xs text-[var(--mut)]">
                  <span className="tabular-nums font-semibold text-[var(--txt)]">
                    {tObstacles('daysUnit', { count: row.days })}
                  </span>
                  <span className="num-iso text-[var(--dim)]">
                    {formatPercent(row.sharePct)}
                  </span>
                </span>
              </div>
              <div
                aria-hidden="true"
                className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--card2)]"
              >
                <div
                  data-testid={`obstacle-bar-fill-${row.reason}`}
                  data-bar-pct={row.barPct}
                  className={cn(
                    'h-full rounded-full transition-all duration-300',
                    row.reason === 'none'
                      ? 'bg-[var(--mut)]/60'
                      : 'bg-[var(--acc)]/75',
                  )}
                  style={{ width: `${row.barPct}%` }}
                />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* All 5 reasons breakdown table */}
      <Card data-testid="obstacles-table-card">
        <CardHeader className="pb-4">
          <CardTitle>{tObstacles('tableTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          {/* Mobile stacked cards */}
          <div className="flex flex-col gap-2 sm:hidden" data-testid="obstacles-mobile-list">
            {vm.rows.map((row) => (
              <div
                key={row.reason}
                data-testid={`obstacle-card-${row.reason}`}
                className="flex min-w-0 flex-col gap-2 rounded-xl border border-[var(--line)] bg-[var(--card2)]/60 p-3.5"
              >
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <span className="min-w-0 break-words text-sm font-semibold text-[var(--txt)]">
                    {reasonLabel(row.reason)}
                  </span>
                  <span className="num-iso shrink-0 text-sm font-bold text-[var(--txt)]">
                    {formatPercent(row.sharePct)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-[var(--mut)]">
                  <span>
                    {tObstacles('colDays')}
                    {': '}
                    <span className="num-iso font-semibold text-[var(--txt)]">
                      {formatLatinNumber(row.days, 0)}
                    </span>
                  </span>
                  <span>
                    {tObstacles('colWeeks')}
                    {': '}
                    <span className="num-iso font-semibold text-[var(--txt)]">
                      {formatLatinNumber(row.weeksAppeared, 0)}
                    </span>
                  </span>
                  <span>
                    {tObstacles('colAvgFrequency')}
                    {': '}
                    <span className="tabular-nums text-[var(--txt)]">
                      {row.avgEveryWeeks !== null
                        ? tObstacles('everyWeeksValue', {
                            weeks: formatLatinNumber(row.avgEveryWeeks, 2),
                          })
                        : '—'}
                    </span>
                  </span>
                  <span>
                    {tObstacles('colLastDate')}
                    {': '}
                    <span className="tabular-nums text-[var(--txt)]">
                      {row.lastDateLabel ?? '—'}
                    </span>
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop/tablet semantic table */}
          <div className="hidden overflow-x-auto sm:block">
            <table
              data-testid="obstacles-table"
              className="w-full min-w-[540px] border-collapse text-start text-sm"
            >
              <thead>
                <tr className="border-b border-[var(--line)] text-xs font-medium text-[var(--dim)]">
                  <th className="px-3 py-2.5 text-start font-medium">
                    {tObstacles('colReason')}
                  </th>
                  <th className="px-3 py-2.5 text-end font-medium">
                    {tObstacles('colDays')}
                  </th>
                  <th className="px-3 py-2.5 text-end font-medium">
                    {tObstacles('colShare')}
                  </th>
                  <th className="px-3 py-2.5 text-end font-medium">
                    {tObstacles('colWeeks')}
                  </th>
                  <th className="px-3 py-2.5 text-end font-medium">
                    {tObstacles('colAvgFrequency')}
                  </th>
                  <th className="px-3 py-2.5 text-end font-medium">
                    {tObstacles('colLastDate')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]/60">
                {vm.rows.map((row) => (
                  <tr
                    key={row.reason}
                    data-testid={`obstacle-row-${row.reason}`}
                  >
                    <td className="px-3 py-3 font-medium text-[var(--txt)]">
                      {reasonLabel(row.reason)}
                    </td>
                    <td className="px-3 py-3 text-end">
                      <span className="num-iso font-semibold text-[var(--txt)]">
                        {formatLatinNumber(row.days, 0)}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-end">
                      <span className="num-iso text-[var(--mut)]">
                        {formatPercent(row.sharePct)}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-end">
                      <span className="num-iso text-[var(--mut)]">
                        {formatLatinNumber(row.weeksAppeared, 0)}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-end">
                      <span className="tabular-nums text-[var(--mut)]">
                        {row.avgEveryWeeks !== null
                          ? tObstacles('everyWeeksValue', {
                              weeks: formatLatinNumber(row.avgEveryWeeks, 2),
                            })
                          : '—'}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-end">
                      <span className="tabular-nums text-[var(--dim)]">
                        {row.lastDateLabel ?? '—'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
