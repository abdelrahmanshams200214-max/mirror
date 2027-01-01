'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  BarChart3,
  CalendarCheck,
  CalendarClock,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Flame,
  Lock,
  Repeat,
  Target,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Select } from '@/components/ui/select';
import { ErrorRetryCard, PageSkeleton } from '@/components/ui/skeleton-blocks';
import {
  buildObstaclesViewModel,
  buildProgressViewModel,
  type ObstaclesRangeKey,
  type ProgressRangeKey,
} from '@/lib/data/progress-view-models';
import { PeriodHeatmap } from './period-heatmap';
import {
  formatLatinNumber,
  formatPercent,
  formatQuantityWithUnit,
} from '@/lib/i18n/format';
import { cn } from '@/lib/utils';

const RANGE_KEYS: readonly ProgressRangeKey[] = [
  'this_week',
  'last_week',
  'last_4_weeks',
  'current_period',
];

function FrozenWeekLock({
  label,
  testId,
}: {
  label: string;
  testId?: string;
}) {
  return (
    <span
      title={label}
      data-testid={testId}
      className="inline-flex shrink-0 items-center"
    >
      <Lock
        size={12}
        strokeWidth={1.75}
        className="shrink-0 text-[var(--dim)]"
        aria-label={label}
      />
    </span>
  );
}

/**
 * Tab 5 — Progress Dashboard (§5.4, §7.6–§7.8, §12.5, ADR-19):
 * - Three strictly separated sections in fixed order: Points (+ 8-week table), 30-day Consistency, Three Separate Streaks.
 * - Goal progress delta card over the selected range below the 3 sections.
 * - Subtle 12px Lock icon only on closed/frozen week dates (no wide pill/badge).
 * - Zero sparkline/mini bar chart above the 8-week table and zero NumberTicker animations.
 */
export function ProgressView() {
  const router = useRouter();
  const tProgress = useTranslations('progress');
  const tObstacles = useTranslations('progress.obstacles');
  const tReasons = useTranslations('reasons');
  const { locale, state, loading, error, refresh } = useMirrorData();

  const [rangeKey, setRangeKey] = useState<ProgressRangeKey>('this_week');
  const [obstaclesOpen, setObstaclesOpen] = useState(false);

  const vm = useMemo(() => {
    if (!state) return null;
    return buildProgressViewModel(state.ctx, rangeKey, locale);
  }, [state, rangeKey, locale]);

  const obstaclesRangeKey: ObstaclesRangeKey =
    rangeKey === 'current_period' ? 'current_period' : 'last_4_weeks';

  const obstaclesVm = useMemo(() => {
    if (!state) return null;
    return buildObstaclesViewModel(state.ctx, obstaclesRangeKey, locale);
  }, [state, obstaclesRangeKey, locale]);

  const rangeOptions = useMemo(
    () =>
      RANGE_KEYS.map((key) => ({
        value: key,
        label: tProgress(`ranges.${key}`),
      })),
    [tProgress],
  );

  if (loading) return <PageSkeleton />;
  if (error || !state || !vm) {
    return <ErrorRetryCard onRetry={() => void refresh()} />;
  }

  const frozenLabel = tProgress('frozenWeekHint');
  const pointsEmpty =
    vm.points.earned === 0 && vm.points.deduction === 0;
  const RowChevron = locale === 'ar' ? ChevronLeft : ChevronRight;

  return (
    <div className="flex min-w-0 flex-col gap-5" data-testid="progress-view">
      {/* Header & Range Switcher (§5.4 #1) */}
      <section className="flex min-w-0 flex-col gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--acc-soft)] text-[var(--acc-text)] ring-1 ring-[var(--acc)]/25"
            >
              <BarChart3 size={18} strokeWidth={1.75} />
            </span>
            <h1 className="min-w-0 break-words text-2xl font-bold tracking-tight text-[var(--txt)]">
              {tProgress('title')}
            </h1>
          </div>
          <p className="min-w-0 break-words text-sm text-[var(--mut)]">
            {tProgress('subtitle')}
          </p>
        </div>

        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          {/* Mobile custom luminous Select */}
          <div className="w-full min-w-0 sm:hidden">
            <Select
              value={rangeKey}
              onValueChange={(val) => setRangeKey(val as ProgressRangeKey)}
              options={rangeOptions}
              ariaLabel={tProgress('rangeLabel')}
              testId="progress-range-select"
            />
          </div>

          {/* Desktop/tablet calm segmented buttons (>= 48px touch targets, >= 8px gap) */}
          <div
            role="group"
            aria-label={tProgress('rangeLabel')}
            data-testid="progress-range-group"
            className="hidden min-w-0 flex-wrap items-center gap-2 sm:flex"
          >
            {RANGE_KEYS.map((key) => {
              const active = rangeKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  data-testid={`progress-range-${key}`}
                  onClick={() => setRangeKey(key)}
                  className={cn(
                    'min-h-12 rounded-xl border px-4 text-sm transition-all duration-150 ease-out',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]',
                    active
                      ? 'btn-primary-luminous border-transparent font-semibold'
                      : 'border-[var(--line)] bg-[var(--card)] font-medium text-[var(--mut)] hover:border-[var(--acc)]/40 hover:text-[var(--txt)]',
                  )}
                >
                  {tProgress(`ranges.${key}`)}
                </button>
              );
            })}
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs font-medium text-[var(--dim)]">
            {vm.range.effectiveKey === 'current_period' && vm.range.periodName ? (
              <span className="min-w-0 break-words text-[var(--mut)]">
                {vm.range.periodName}
                {' · '}
              </span>
            ) : null}
            <span className="tabular-nums whitespace-nowrap">
              {vm.rangeStartLabel}
            </span>
            <span aria-hidden="true">{'–'}</span>
            <span className="tabular-nums whitespace-nowrap">
              {vm.rangeEndLabel}
            </span>
          </div>
        </div>

        {vm.range.fellBackToThisWeek ? (
          <p
            role="status"
            data-testid="progress-period-fallback"
            className="rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 py-2.5 text-xs text-[var(--mut)]"
          >
            {tProgress('noActivePeriodFallback')}
          </p>
        ) : null}
      </section>

      {/* Section 1: Points + Breakdown Line + 8-Week Numeric Table (§5.4 #2–#3, §12.5) */}
      <Card data-testid="progress-points-card">
        <CardHeader className="pb-4">
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-1.5">
                <CardTitle>{tProgress('pointsTitle')}</CardTitle>
                {vm.points.isFrozen ? (
                  <FrozenWeekLock
                    label={frozenLabel}
                    testId="points-frozen-lock"
                  />
                ) : null}
              </div>
              <CardDescription className="mt-1">
                {tProgress('pointsDefinition')}
              </CardDescription>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-0.5 text-end">
              <span
                data-testid="progress-points-pct"
                className="num-iso text-2xl font-bold leading-none text-[var(--txt)]"
              >
                {formatPercent(vm.points.pct)}
              </span>
              <span
                data-testid="progress-points-summary"
                className="text-xs text-[var(--mut)]"
              >
                {tProgress('pointsOfTarget', {
                  net: formatLatinNumber(vm.points.net, 2),
                  target: formatLatinNumber(vm.points.target, 2),
                })}
              </span>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <ProgressBar
            barWidth={vm.points.barWidth}
            isEmpty={pointsEmpty}
            ariaLabel={tProgress('pointsTitle')}
            testId="progress-points-bar"
          />

          <p
            data-testid="progress-points-breakdown"
            className="min-w-0 break-words rounded-xl border border-[var(--line)] bg-[var(--card2)]/70 px-3.5 py-2.5 text-sm font-medium text-[var(--txt)]"
          >
            {tProgress('pointsBreakdownLine', {
              earned: formatLatinNumber(vm.points.earned, 2),
              deduction: formatLatinNumber(vm.points.deduction, 2),
              net: formatLatinNumber(vm.points.net, 2),
              target: formatLatinNumber(vm.points.target, 2),
            })}
          </p>

          {vm.points.excessDeduction > 0 ? (
            <p
              data-testid="progress-excess-deduction"
              className="min-w-0 break-words rounded-xl border border-[var(--amber)]/30 bg-[var(--amber-soft)] px-3.5 py-2 text-xs text-[var(--amber)]"
            >
              {tProgress('excessDeductionNote', {
                excess: formatLatinNumber(vm.points.excessDeduction, 2),
              })}
            </p>
          ) : null}

          {/* 8-Week Numeric Table — NO sparkline/mini bar chart above! */}
          <div className="border-t border-[var(--line)] pt-5">
            <div className="mb-3 flex min-w-0 flex-col gap-1">
              <h2 className="min-w-0 break-words text-sm font-semibold text-[var(--txt)]">
                {tProgress('eightWeeksTitle')}
              </h2>
              <p className="min-w-0 break-words text-xs text-[var(--dim)]">
                {tProgress('eightWeeksSubtitle')}
              </p>
            </div>

            {/* Mobile stacked row cards (zero overflow at 320px/390px) */}
            <div className="flex flex-col gap-2 sm:hidden" data-testid="eight-weeks-mobile">
              {vm.eightWeeks.map((row) => (
                <Link
                  key={row.weekStart}
                  href={`/${locale}/progress/week/${row.weekStart}`}
                  data-testid={`week-card-${row.weekStart}`}
                  aria-label={tProgress('openWeekDetailLabel', {
                    start: row.startLabel,
                    end: row.endLabel,
                  })}
                  className={cn(
                    'flex min-h-12 min-w-0 flex-col gap-2 rounded-xl border border-[var(--line)] bg-[var(--card2)]/60 p-3.5 transition-colors',
                    'hover:border-[var(--acc)]/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]',
                  )}
                >
                  <div className="flex min-w-0 items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-[var(--txt)]">
                      <span className="tabular-nums whitespace-nowrap">
                        {row.startLabel}
                      </span>
                      <span aria-hidden="true" className="text-[var(--dim)]">
                        {'–'}
                      </span>
                      <span className="tabular-nums whitespace-nowrap">
                        {row.endLabel}
                      </span>
                      {row.isFrozen ? (
                        <FrozenWeekLock
                          label={frozenLabel}
                          testId={`week-lock-mobile-${row.weekStart}`}
                        />
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="num-iso text-sm font-bold text-[var(--txt)]">
                        {formatPercent(row.netPct)}
                      </span>
                      <RowChevron
                        size={15}
                        strokeWidth={1.75}
                        aria-hidden="true"
                        className="shrink-0 text-[var(--dim)]"
                      />
                    </div>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-[var(--mut)]">
                    <span className="min-w-0 break-words">
                      {tProgress('colPoints')}
                      {': '}
                      <span className="num-iso font-semibold text-[var(--txt)]">
                        {formatLatinNumber(row.earned, 2)}
                      </span>
                      {' / '}
                      <span className="num-iso">
                        {formatLatinNumber(row.target, 2)}
                      </span>
                    </span>
                    <span className="min-w-0 break-words">
                      {tProgress('completedRatio', {
                        done: formatLatinNumber(row.completedActionsCount, 0),
                        total: formatLatinNumber(row.totalActionsCount, 0),
                      })}
                    </span>
                  </div>
                </Link>
              ))}
            </div>

            {/* Desktop/tablet semantic numeric table */}
            <div className="hidden overflow-x-auto sm:block">
              <table
                data-testid="eight-weeks-table"
                className="w-full min-w-[520px] border-collapse text-start text-sm"
              >
                <thead>
                  <tr className="border-b border-[var(--line)] text-xs font-medium text-[var(--dim)]">
                    <th className="px-3 py-2.5 text-start font-medium">
                      {tProgress('colWeek')}
                    </th>
                    <th className="px-3 py-2.5 text-end font-medium">
                      {tProgress('colPoints')}
                    </th>
                    <th className="px-3 py-2.5 text-end font-medium">
                      {tProgress('colTarget')}
                    </th>
                    <th className="px-3 py-2.5 text-end font-medium">
                      {tProgress('colPct')}
                    </th>
                    <th className="px-3 py-2.5 text-end font-medium">
                      {tProgress('colCompletedActions')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]/60">
                  {vm.eightWeeks.map((row) => (
                    <tr
                      key={row.weekStart}
                      data-testid={`week-row-${row.weekStart}`}
                      onClick={() =>
                        router.push(`/${locale}/progress/week/${row.weekStart}`)
                      }
                      className="cursor-pointer transition-colors hover:bg-[var(--card2)]/75"
                    >
                      <td className="px-3 py-2">
                        <Link
                          href={`/${locale}/progress/week/${row.weekStart}`}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={tProgress('openWeekDetailLabel', {
                            start: row.startLabel,
                            end: row.endLabel,
                          })}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg text-[var(--txt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]"
                        >
                          <span className="tabular-nums whitespace-nowrap font-medium">
                            {row.startLabel}
                          </span>
                          <span aria-hidden="true" className="text-[var(--dim)]">
                            {'–'}
                          </span>
                          <span className="tabular-nums whitespace-nowrap font-medium">
                            {row.endLabel}
                          </span>
                          {row.isFrozen ? (
                            <FrozenWeekLock
                              label={frozenLabel}
                              testId={`week-lock-${row.weekStart}`}
                            />
                          ) : null}
                        </Link>
                      </td>
                      <td
                        data-testid={`week-earned-${row.weekStart}`}
                        className="px-3 py-2 text-end"
                      >
                        <span className="num-iso font-semibold text-[var(--txt)]">
                          {formatLatinNumber(row.earned, 2)}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-end">
                        <span className="num-iso text-[var(--mut)]">
                          {formatLatinNumber(row.target, 2)}
                        </span>
                      </td>
                      <td
                        data-testid={`week-net-pct-${row.weekStart}`}
                        className="px-3 py-2 text-end"
                      >
                        <span className="num-iso font-semibold text-[var(--txt)]">
                          {formatPercent(row.netPct)}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-end text-xs text-[var(--mut)]">
                        <span className="inline-flex items-center justify-end gap-1.5">
                          <span className="tabular-nums">
                            {tProgress('completedRatio', {
                              done: formatLatinNumber(row.completedActionsCount, 0),
                              total: formatLatinNumber(row.totalActionsCount, 0),
                            })}
                          </span>
                          <RowChevron
                            size={14}
                            strokeWidth={1.75}
                            aria-hidden="true"
                            className="shrink-0 text-[var(--dim)]"
                          />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Section 2: 30-Day Weighted Consistency (§5.4 #2, #4–#5, §7.7) */}
      <Card data-testid="progress-consistency-card">
        <CardHeader className="pb-4">
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <CardTitle>{tProgress('consistencyTitle')}</CardTitle>
              <CardDescription className="mt-1">
                {tProgress('consistencyRule')}
              </CardDescription>
              <p className="mt-1 text-xs text-[var(--dim)]">
                <span className="tabular-nums whitespace-nowrap">
                  {vm.consistency.fromLabel}
                </span>
                {' – '}
                <span className="tabular-nums whitespace-nowrap">
                  {vm.consistency.toLabel}
                </span>
              </p>
            </div>
            <div className="shrink-0 text-end">
              {vm.consistency.pct !== null ? (
                <span
                  data-testid="progress-consistency-pct"
                  className="num-iso text-2xl font-bold leading-none text-[var(--txt)]"
                >
                  {formatPercent(vm.consistency.pct)}
                </span>
              ) : (
                <span
                  data-testid="progress-consistency-empty-pct"
                  className="text-xs font-medium text-[var(--dim)]"
                >
                  {tProgress('consistencyNoExpectation')}
                </span>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {vm.consistency.pct !== null ? (
            <ProgressBar
              barWidth={vm.consistency.barWidth}
              isEmpty={vm.consistency.pct === 0}
              ariaLabel={tProgress('consistencyTitle')}
              testId="progress-consistency-bar"
            />
          ) : null}

          {vm.consistency.rows.length === 0 ? (
            <p className="min-w-0 break-words text-sm text-[var(--mut)]">
              {tProgress('consistencyEmptyActions')}
            </p>
          ) : (
            <ul className="divide-y divide-[var(--line)]/60">
              {vm.consistency.rows.map((row) => (
                <li
                  key={row.actionId}
                  className="flex min-w-0 flex-col gap-2 py-3 first:pt-1 last:pb-0"
                >
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="min-w-0 break-words text-sm font-medium text-[var(--txt)]">
                        {row.name}
                      </span>
                      <Badge variant="outline" className="shrink-0 px-2 py-0.5 text-[11px]">
                        <span className="num-iso">
                          {tProgress('consistencyWeight', {
                            weight: formatLatinNumber(row.weight, 2),
                          })}
                        </span>
                      </Badge>
                    </div>
                    <div className="flex shrink-0 items-center gap-3 text-xs">
                      <span className="tabular-nums text-[var(--mut)]">
                        {row.kind === 'weeks'
                          ? tProgress('consistencyActionWeeks', {
                              achieved: row.achieved,
                              expected: row.expected,
                            })
                          : tProgress('consistencyActionDays', {
                              achieved: formatLatinNumber(row.achieved, 0),
                              expected: row.expected,
                            })}
                      </span>
                      <span className="num-iso font-semibold text-[var(--txt)]">
                        {row.pct !== null ? formatPercent(row.pct) : '—'}
                      </span>
                    </div>
                  </div>
                  <ProgressBar
                    barWidth={row.barWidth}
                    isEmpty={row.pct === null || row.pct === 0}
                    ariaLabel={row.name}
                  />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Section 3: Three Separate Streaks + Longest Historical (§5.4 #2, §7.8) */}
      <Card data-testid="progress-streaks-card">
        <CardHeader className="pb-4">
          <CardTitle>{tProgress('streaksTitle')}</CardTitle>
          <CardDescription>{tProgress('streaksDefinition')}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {!vm.streaks.hasAny ? (
            <p className="min-w-0 break-words text-sm text-[var(--mut)]">
              {tProgress('streaksEmpty')}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {vm.streaks.days.hasActions ? (
                <div
                  data-testid="streaks-category-days"
                  className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card2)]/50 p-4"
                >
                  <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Flame
                        size={16}
                        strokeWidth={1.75}
                        aria-hidden="true"
                        className="shrink-0 text-[var(--acc-text)]"
                      />
                      <h3 className="min-w-0 break-words text-sm font-semibold text-[var(--txt)]">
                        {tProgress('streakDaysTitle')}
                      </h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--mut)]">
                      <span>
                        {tProgress('streakBestCurrentLabel')}
                        {': '}
                        <span className="tabular-nums font-semibold text-[var(--txt)]">
                          {tProgress('streakDaysCount', {
                            count: vm.streaks.days.currentBest,
                          })}
                        </span>
                      </span>
                      <span>
                        {tProgress('streakBestLongestLabel')}
                        {': '}
                        <span className="tabular-nums font-semibold text-[var(--txt)]">
                          {tProgress('streakDaysCount', {
                            count: vm.streaks.days.longestBest,
                          })}
                        </span>
                      </span>
                    </div>
                  </div>
                  <ul className="divide-y divide-[var(--line)]/60">
                    {vm.streaks.days.items.map((item) => (
                      <li
                        key={item.actionId}
                        className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2.5 text-sm first:pt-0 last:pb-0"
                      >
                        <span className="min-w-0 flex-1 break-words text-[var(--txt)]">
                          {item.name}
                        </span>
                        <div className="flex shrink-0 items-center gap-3 text-xs text-[var(--mut)]">
                          <span>
                            {tProgress('streakCurrentLabel')}
                            {': '}
                            <span className="tabular-nums font-semibold text-[var(--txt)]">
                              {tProgress('streakDaysCount', {
                                count: item.current,
                              })}
                            </span>
                          </span>
                          <span>
                            {tProgress('streakLongestLabel')}
                            {': '}
                            <span className="tabular-nums font-medium text-[var(--txt)]">
                              {tProgress('streakDaysCount', {
                                count: item.longest,
                              })}
                            </span>
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {vm.streaks.weeks.hasActions ? (
                <div
                  data-testid="streaks-category-weeks"
                  className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card2)]/50 p-4"
                >
                  <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <CalendarCheck
                        size={16}
                        strokeWidth={1.75}
                        aria-hidden="true"
                        className="shrink-0 text-[var(--acc-text)]"
                      />
                      <h3 className="min-w-0 break-words text-sm font-semibold text-[var(--txt)]">
                        {tProgress('streakWeeksTitle')}
                      </h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--mut)]">
                      <span>
                        {tProgress('streakBestCurrentLabel')}
                        {': '}
                        <span className="tabular-nums font-semibold text-[var(--txt)]">
                          {tProgress('streakWeeksCount', {
                            count: vm.streaks.weeks.currentBest,
                          })}
                        </span>
                      </span>
                      <span>
                        {tProgress('streakBestLongestLabel')}
                        {': '}
                        <span className="tabular-nums font-semibold text-[var(--txt)]">
                          {tProgress('streakWeeksCount', {
                            count: vm.streaks.weeks.longestBest,
                          })}
                        </span>
                      </span>
                    </div>
                  </div>
                  <ul className="divide-y divide-[var(--line)]/60">
                    {vm.streaks.weeks.items.map((item) => (
                      <li
                        key={item.actionId}
                        className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2.5 text-sm first:pt-0 last:pb-0"
                      >
                        <span className="min-w-0 flex-1 break-words text-[var(--txt)]">
                          {item.name}
                        </span>
                        <div className="flex shrink-0 items-center gap-3 text-xs text-[var(--mut)]">
                          <span>
                            {tProgress('streakCurrentLabel')}
                            {': '}
                            <span className="tabular-nums font-semibold text-[var(--txt)]">
                              {tProgress('streakWeeksCount', {
                                count: item.current,
                              })}
                            </span>
                          </span>
                          <span>
                            {tProgress('streakLongestLabel')}
                            {': '}
                            <span className="tabular-nums font-medium text-[var(--txt)]">
                              {tProgress('streakWeeksCount', {
                                count: item.longest,
                              })}
                            </span>
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {vm.streaks.cycles.hasActions ? (
                <div
                  data-testid="streaks-category-cycles"
                  className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card2)]/50 p-4"
                >
                  <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Repeat
                        size={16}
                        strokeWidth={1.75}
                        aria-hidden="true"
                        className="shrink-0 text-[var(--acc-text)]"
                      />
                      <h3 className="min-w-0 break-words text-sm font-semibold text-[var(--txt)]">
                        {tProgress('streakCyclesTitle')}
                      </h3>
                    </div>
                    {vm.streaks.cycles.bestPct !== null ? (
                      <span className="text-xs text-[var(--mut)]">
                        {tProgress('streakBestCycleLabel')}
                        {': '}
                        <span className="num-iso font-semibold text-[var(--txt)]">
                          {formatPercent(vm.streaks.cycles.bestPct)}
                        </span>
                      </span>
                    ) : null}
                  </div>
                  <ul className="divide-y divide-[var(--line)]/60">
                    {vm.streaks.cycles.items.map((item) => (
                      <li
                        key={item.actionId}
                        className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2.5 text-sm first:pt-0 last:pb-0"
                      >
                        <span className="min-w-0 flex-1 break-words text-[var(--txt)]">
                          {item.name}
                        </span>
                        <div className="flex shrink-0 items-center gap-3 text-xs text-[var(--mut)]">
                          {item.elapsed > 0 ? (
                            <>
                              <span className="tabular-nums">
                                {tProgress('streakCycleRatio', {
                                  achieved: formatLatinNumber(item.achieved, 0),
                                  elapsed: item.elapsed,
                                })}
                              </span>
                              <span className="num-iso font-semibold text-[var(--txt)]">
                                {item.pct !== null ? formatPercent(item.pct) : '—'}
                              </span>
                            </>
                          ) : (
                            <span className="text-[var(--dim)]">
                              {tProgress('streakCycleNoElapsed')}
                            </span>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Goal Progress Delta Card (§5.4 #6) */}
      <Card data-testid="progress-goals-delta-card">
        <CardHeader className="pb-4">
          <div className="flex min-w-0 items-center gap-2">
            <Target
              size={18}
              strokeWidth={1.75}
              aria-hidden="true"
              className="shrink-0 text-[var(--acc-text)]"
            />
            <CardTitle>{tProgress('goalsDeltaTitle')}</CardTitle>
          </div>
          <CardDescription>{tProgress('goalsDeltaSubtitle')}</CardDescription>
        </CardHeader>

        <CardContent>
          {vm.goals.length === 0 ? (
            <p className="min-w-0 break-words text-sm text-[var(--mut)]">
              {tProgress('goalsDeltaEmpty')}
            </p>
          ) : (
            <ul className="divide-y divide-[var(--line)]/60">
              {vm.goals.map((goal) => (
                <li
                  key={goal.goalId}
                  data-testid={`goal-delta-${goal.goalId}`}
                  className="py-3.5 first:pt-1 last:pb-0"
                >
                  <Link
                    href={`/${locale}/goals/${goal.goalId}`}
                    className="group flex min-w-0 flex-col gap-2 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]"
                  >
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                      <span className="min-w-0 flex-1 break-words text-sm font-semibold text-[var(--txt)] group-hover:text-[var(--acc-text)]">
                        {goal.name}
                      </span>

                      {goal.status === 'ok' && goal.deltaPctLabel !== null ? (
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 text-xs text-[var(--mut)]">
                            <span className="num-iso">
                              {formatPercent(goal.startPct ?? 0)}
                            </span>
                            <ArrowRight
                              size={12}
                              strokeWidth={1.75}
                              aria-hidden="true"
                              className="shrink-0 text-[var(--dim)] rtl:rotate-180"
                            />
                            <span className="num-iso font-semibold text-[var(--txt)]">
                              {formatPercent(goal.currentPct ?? 0)}
                            </span>
                          </span>
                          <Badge
                            variant={
                              goal.deltaPctSign === 'pos' ? 'accent' : 'default'
                            }
                            className="px-2 py-0.5 text-[11px] font-semibold"
                          >
                            <span className="num-iso">{goal.deltaPctLabel}</span>
                          </Badge>
                        </div>
                      ) : (
                        <span className="text-xs text-[var(--dim)]">
                          {tProgress('goalsDeltaNoRatio')}
                        </span>
                      )}
                    </div>

                    {goal.status === 'ok' ? (
                      <>
                        <ProgressBar
                          barWidth={goal.currentBarWidth}
                          isEmpty={goal.currentValue === 0}
                          ariaLabel={goal.name}
                        />
                        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-xs text-[var(--mut)]">
                          <span className="inline-flex flex-wrap items-center gap-1">
                            <span className="num-iso">
                              {formatLatinNumber(goal.startValue, 2)}
                            </span>
                            <ArrowRight
                              size={11}
                              strokeWidth={1.75}
                              aria-hidden="true"
                              className="shrink-0 text-[var(--dim)] rtl:rotate-180"
                            />
                            <span className="tabular-nums font-medium text-[var(--txt)]">
                              {formatQuantityWithUnit(
                                goal.currentValue,
                                goal.unit,
                                2,
                              )}
                            </span>
                            <span className="text-[var(--dim)]">{'/'}</span>
                            <span className="tabular-nums">
                              {formatQuantityWithUnit(
                                goal.totalTarget,
                                goal.unit,
                                2,
                              )}
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-1 text-[var(--dim)]">
                            <span className="num-iso">
                              {goal.deltaValueLabel}
                            </span>
                            <span>{goal.unit}</span>
                          </span>
                        </div>
                      </>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Period Heatmap (§5.4 #7, ADR-09) */}
      <PeriodHeatmap ctx={state.ctx} locale={locale} />

      {/* Collapsible Obstacles Section (§5.4 #8, §8.4) — collapsed by default */}
      {obstaclesVm ? (
        <section
          data-testid="progress-obstacles-section"
          className="card-surface min-w-0 overflow-hidden rounded-2xl"
        >
          <button
            type="button"
            onClick={() => setObstaclesOpen((open) => !open)}
            aria-expanded={obstaclesOpen}
            data-testid="progress-obstacles-toggle"
            className="flex min-h-12 w-full min-w-0 items-center justify-between gap-3 px-5 py-4 text-start transition-colors hover:bg-[var(--card2)]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--acc)] sm:px-6"
          >
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <CalendarClock
                size={18}
                strokeWidth={1.75}
                aria-hidden="true"
                className="shrink-0 text-[var(--mut)]"
              />
              <span className="min-w-0 break-words text-base font-semibold text-[var(--txt)]">
                {tObstacles('title')}
              </span>
              <Badge variant="outline" className="shrink-0 px-2 py-0.5 text-[11px]">
                <span className="tabular-nums">
                  {tObstacles('collapsedSummaryCount', {
                    count: obstaclesVm.totalJustifiedDays,
                  })}
                </span>
              </Badge>
            </div>
            <ChevronDown
              size={18}
              strokeWidth={1.75}
              aria-hidden="true"
              className={cn(
                'shrink-0 text-[var(--dim)] transition-transform duration-200',
                obstaclesOpen ? 'rotate-180' : '',
              )}
            />
          </button>

          {obstaclesOpen ? (
            <div
              data-testid="progress-obstacles-panel"
              className="space-y-4 border-t border-[var(--line)]/60 px-5 py-4 sm:px-6 sm:pb-5"
            >
              {obstaclesVm.topRecordedReasons.length === 0 ? (
                <p className="min-w-0 break-words text-sm text-[var(--mut)]">
                  {tObstacles('collapsedEmpty')}
                </p>
              ) : (
                <ul className="divide-y divide-[var(--line)]/50">
                  {obstaclesVm.topRecordedReasons.map((row) => (
                    <li
                      key={row.reason}
                      className="flex min-w-0 items-center justify-between gap-2 py-2 text-sm first:pt-0 last:pb-0"
                    >
                      <span className="min-w-0 break-words text-[var(--txt)]">
                        {row.reason === 'none'
                          ? tObstacles('noReasonRowLabel')
                          : tReasons(row.reason)}
                      </span>
                      <span className="tabular-nums shrink-0 text-xs font-semibold text-[var(--mut)]">
                        {tObstacles('daysUnit', { count: row.days })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <Link
                href={`/${locale}/progress/obstacles`}
                data-testid="open-obstacles-screen"
                className={cn(
                  buttonVariants({ variant: 'secondary', size: 'sm' }),
                  'min-h-12 w-full justify-between sm:w-auto',
                )}
              >
                <span>{tObstacles('openFullScreen')}</span>
                <RowChevron size={16} strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
