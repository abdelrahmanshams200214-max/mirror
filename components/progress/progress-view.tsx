'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  CalendarCheck,
  CalendarClock,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Flame,
  Lock,
  Repeat,
  ShieldCheck,
} from 'lucide-react';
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
import { ProgressBar } from '@/components/ui/progress-bar';
import { ErrorRetryCard, PageSkeleton } from '@/components/ui/skeleton-blocks';
import {
  buildObstaclesViewModel,
  buildProgressViewModel,
  type ObstaclesRangeKey,
  type ProgressRangeKey,
} from '@/lib/data/progress-view-models';
import {
  formatLatinNumber,
  formatPercent,
} from '@/lib/i18n/format';
import { cn } from '@/lib/utils';
import { PeriodHeatmap } from './period-heatmap';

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
 * Tab 5 — Quiet Minimal Swiss-Obsidian Progress Dashboard (§5.4, §7.6–§7.8, §12.5, ADR-20):
 * - 2×2 quiet range switcher visible across mobile & desktop.
 * - Hero «نتيجة الأسبوع» card with large %, thin 4px bar, and 7 daily vertical bars.
 * - Compact PeriodHeatmap with deterministic non-overlapping month headers (ADR-09).
 * - Clean hairline typographic 8-week table with 12px Lock icon on frozen weeks only.
 * - 3-column Consistency table, Score Breakdown + 3 separate streaks + clean negative streaks,
 *   Goals range delta summary, and collapsed Obstacles link.
 */
export function ProgressView() {
  const router = useRouter();
  const tProgress = useTranslations('progress');
  const tObstacles = useTranslations('progress.obstacles');
  const tReasons = useTranslations('reasons');
  const tWeekdays = useTranslations('weekdays');
  const tWeekdaysLetter = useTranslations('weekdaysLetter');
  const tNegatives = useTranslations('negatives');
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

  if (loading) return <PageSkeleton />;
  if (error || !state || !vm) {
    return <ErrorRetryCard onRetry={() => void refresh()} />;
  }

  const frozenLabel = tProgress('frozenWeekHint');
  const pointsEmpty =
    vm.points.earned === 0 && vm.points.deduction === 0;
  const RowChevron = locale === 'ar' ? ChevronLeft : ChevronRight;

  const heroTitle =
    vm.range.effectiveKey === 'last_week'
      ? tProgress('heroLastWeekScoreTitle')
      : vm.range.effectiveKey === 'this_week'
        ? tProgress('heroWeekScoreTitle')
        : tProgress('pointsTitle');

  const heroDaysLabel =
    vm.range.effectiveKey === 'last_week'
      ? tProgress('heroLastWeekDaysLabel')
      : tProgress('heroWeekDaysLabel');

  return (
    <div className="flex min-w-0 flex-col gap-5" data-testid="progress-view">
      {/* Header & 2×2 Quiet Range Switcher (§5.4 #1, ADR-20) */}
      <section className="flex min-w-0 flex-col gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h1 className="min-w-0 break-words text-2xl font-bold text-[var(--txt)]">
            {tProgress('title')}
          </h1>
          <p className="min-w-0 break-words text-sm text-[var(--mut)]">
            {tProgress('subtitle')}
          </p>
        </div>

        <div
          role="group"
          aria-label={tProgress('rangeLabel')}
          data-testid="progress-range-group"
          className="grid min-w-0 grid-cols-2 gap-2"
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
                  'min-h-12 min-w-0 rounded-xl border px-3 py-2 text-center text-sm leading-snug break-words transition-colors duration-150 ease-out',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]',
                  active
                    ? 'border-[var(--acc-border)] bg-[var(--acc-soft)] font-semibold text-[var(--acc-text)]'
                    : 'border-[var(--line)] bg-[var(--card)] font-medium text-[var(--mut)] hover:border-[var(--line-strong)] hover:text-[var(--txt)]',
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

      {/* Hero Card: «نتيجة الأسبوع» + Big % + Thin 4px Bar + 7 Vertical Day Bars */}
      <Card data-testid="progress-points-card">
        <CardContent className="space-y-4 pt-5">
          <div className="flex min-w-0 items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-1.5">
                <h2 className="min-w-0 break-words text-sm font-medium text-[var(--mut)]">
                  {heroTitle}
                </h2>
                {vm.points.isFrozen ? (
                  <FrozenWeekLock
                    label={frozenLabel}
                    testId="points-frozen-lock"
                  />
                ) : null}
              </div>
              <div className="mt-2 flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                <span
                  data-testid="progress-points-pct"
                  className="num-iso text-3xl font-bold leading-none text-[var(--txt)] sm:text-4xl"
                >
                  {formatPercent(vm.points.pct)}
                </span>
                <span
                  data-testid="progress-points-summary"
                  className="tabular-nums text-sm text-[var(--mut)]"
                >
                  {tProgress('heroPointsUnit', {
                    net: formatLatinNumber(vm.points.net, 2),
                    target: formatLatinNumber(vm.points.target, 2),
                  })}
                </span>
              </div>
            </div>
          </div>

          <ProgressBar
            barWidth={vm.points.barWidth}
            isEmpty={pointsEmpty}
            size="thin"
            ariaLabel={heroTitle}
            testId="progress-points-bar"
          />

          {/* 7 Vertical Day Bars (computed purely in lib/data/progress-view-models.ts) */}
          <div className="border-t border-[var(--line)] pt-4">
            <p className="mb-2.5 text-[11px] font-medium text-[var(--dim)]">
              {heroDaysLabel}
            </p>
            <div
              role="list"
              aria-label={heroDaysLabel}
              data-testid="hero-week-day-bars"
              className="grid grid-cols-7 gap-2"
            >
              {vm.heroWeekDayBars.map((bar) => {
                const fullDayName = tWeekdays(String(bar.weekdayIndex));
                const letter = tWeekdaysLetter(String(bar.weekdayIndex));
                return (
                  <div
                    key={bar.date}
                    role="listitem"
                    aria-label={tProgress('heroDayBarAria', {
                      day: fullDayName,
                      points: formatLatinNumber(bar.earnedPoints, 2),
                    })}
                    data-testid={`hero-day-bar-${bar.date}`}
                    data-today={bar.isToday ? 'true' : undefined}
                    className="flex min-w-0 flex-col items-center gap-2"
                  >
                    <div className="flex h-14 w-full max-w-6 items-end justify-center">
                      {bar.hasActivity ? (
                        <span
                          className={cn(
                            'w-full rounded-sm transition-all duration-200',
                            bar.isToday
                              ? 'bg-[var(--acc)]'
                              : 'bg-[var(--acc)]/65',
                          )}
                          style={{ height: `${bar.barHeightPct}%` }}
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className={cn(
                            'h-0.5 w-full rounded-full',
                            bar.isFuture
                              ? 'bg-[var(--line)]'
                              : bar.isToday
                                ? 'bg-[var(--acc-border)]'
                                : 'bg-[var(--line-strong)]',
                          )}
                        />
                      )}
                    </div>
                    <span
                      className={cn(
                        'text-[11px] leading-none',
                        bar.isToday
                          ? 'font-semibold text-[var(--acc-text)]'
                          : bar.isFuture
                            ? 'font-normal text-[var(--dim)] opacity-60'
                            : 'font-medium text-[var(--dim)]',
                      )}
                    >
                      {letter}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Compact Period Heatmap (§5.4 #7, ADR-09) */}
      <PeriodHeatmap ctx={state.ctx} locale={locale} />

      {/* Typographic 8-Week Hairline Table (§5.4 #3) */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle>{tProgress('eightWeeksTitle')}</CardTitle>
          <CardDescription>{tProgress('eightWeeksSubtitle')}</CardDescription>
        </CardHeader>
        <CardContent>
          {/* Mobile hairline list */}
          <div
            className="divide-y divide-[var(--line)] sm:hidden"
            data-testid="eight-weeks-mobile"
          >
            {vm.eightWeeks.map((row) => (
              <Link
                key={row.weekStart}
                href={`/${locale}/progress/week/${row.weekStart}`}
                data-testid={`week-card-${row.weekStart}`}
                aria-label={tProgress('openWeekDetailLabel', {
                  start: row.startLabel,
                  end: row.endLabel,
                })}
                className="flex min-h-12 min-w-0 items-center justify-between gap-3 py-3 first:pt-1 last:pb-0 transition-colors hover:bg-[var(--card2)]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]"
              >
                <div className="min-w-0 flex-1">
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
                  <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[var(--dim)]">
                    <span>
                      <span className="num-iso font-medium text-[var(--mut)]">
                        {formatLatinNumber(row.earned, 2)}
                      </span>
                      {' / '}
                      <span className="num-iso">
                        {formatLatinNumber(row.target, 2)}
                      </span>
                    </span>
                    <span aria-hidden="true">{'·'}</span>
                    <span className="tabular-nums">
                      {tProgress('completedRatio', {
                        done: formatLatinNumber(row.completedActionsCount, 0),
                        total: formatLatinNumber(row.totalActionsCount, 0),
                      })}
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="num-iso text-sm font-semibold text-[var(--txt)]">
                    {formatPercent(row.netPct)}
                  </span>
                  <RowChevron
                    size={14}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0 text-[var(--dim)]"
                  />
                </div>
              </Link>
            ))}
          </div>

          {/* Desktop/tablet typographic hairline table */}
          <div className="hidden overflow-x-auto sm:block">
            <table
              data-testid="eight-weeks-table"
              className="w-full min-w-[520px] border-collapse text-start text-sm"
            >
              <thead>
                <tr className="border-b border-[var(--line)] text-xs font-medium text-[var(--dim)]">
                  <th className="px-2 py-2.5 text-start font-medium">
                    {tProgress('colWeek')}
                  </th>
                  <th className="px-2 py-2.5 text-end font-medium">
                    {tProgress('colPoints')}
                  </th>
                  <th className="px-2 py-2.5 text-end font-medium">
                    {tProgress('colTarget')}
                  </th>
                  <th className="px-2 py-2.5 text-end font-medium">
                    {tProgress('colPct')}
                  </th>
                  <th className="px-2 py-2.5 text-end font-medium">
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
                    className="cursor-pointer transition-colors hover:bg-[var(--card2)]/55"
                  >
                    <td className="px-2 py-2">
                      <Link
                        href={`/${locale}/progress/week/${row.weekStart}`}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={tProgress('openWeekDetailLabel', {
                          start: row.startLabel,
                          end: row.endLabel,
                        })}
                        className="inline-flex min-h-12 items-center gap-1.5 rounded-lg text-[var(--txt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]"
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
                      className="px-2 py-2 text-end"
                    >
                      <span className="num-iso font-semibold text-[var(--txt)]">
                        {formatLatinNumber(row.earned, 2)}
                      </span>
                    </td>
                    <td className="px-2 py-2 text-end">
                      <span className="num-iso text-[var(--mut)]">
                        {formatLatinNumber(row.target, 2)}
                      </span>
                    </td>
                    <td
                      data-testid={`week-net-pct-${row.weekStart}`}
                      className="px-2 py-2 text-end"
                    >
                      <span className="num-iso font-semibold text-[var(--txt)]">
                        {formatPercent(row.netPct)}
                      </span>
                    </td>
                    <td className="px-2 py-2 text-end text-xs text-[var(--mut)]">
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
        </CardContent>
      </Card>

      {/* Section 2: 30-Day Weighted Consistency (3-column hairline table + rule subtitle) */}
      <Card data-testid="progress-consistency-card">
        <CardHeader className="pb-3">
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
              size="thin"
              ariaLabel={tProgress('consistencyTitle')}
              testId="progress-consistency-bar"
            />
          ) : null}

          {vm.consistency.rows.length === 0 ? (
            <p className="min-w-0 break-words text-sm text-[var(--mut)]">
              {tProgress('consistencyEmptyActions')}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-start text-sm">
                <thead>
                  <tr className="border-b border-[var(--line)] text-xs font-medium text-[var(--dim)]">
                    <th className="py-2 pe-3 text-start font-medium">
                      {tProgress('consistencyColAction')}
                    </th>
                    <th className="px-2 py-2 text-end font-medium">
                      {tProgress('consistencyColAchieved')}
                    </th>
                    <th className="py-2 ps-3 text-end font-medium">
                      {tProgress('consistencyColPct')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]/60">
                  {vm.consistency.rows.map((row) => (
                    <tr key={row.actionId}>
                      <td className="py-2.5 pe-3">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="min-w-0 break-words font-medium text-[var(--txt)]">
                            {row.name}
                          </span>
                          <span className="num-iso text-[11px] text-[var(--dim)]">
                            {tProgress('consistencyWeight', {
                              weight: formatLatinNumber(row.weight, 2),
                            })}
                          </span>
                        </div>
                      </td>
                      <td className="px-2 py-2.5 text-end text-xs text-[var(--mut)]">
                        <span className="tabular-nums">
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
                      </td>
                      <td className="py-2.5 ps-3 text-end">
                        <span className="num-iso font-semibold text-[var(--txt)]">
                          {row.pct !== null ? formatPercent(row.pct) : '—'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Score Breakdown Key/Value Card (§5.4 #2, §12.5) */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>{tProgress('scoreBreakdownTitle')}</CardTitle>
          <CardDescription>{tProgress('pointsDefinition')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <dl className="divide-y divide-[var(--line)]/60 text-sm">
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-[var(--mut)]">
                {tProgress('scoreEarnedLabel')}
              </dt>
              <dd className="num-iso font-semibold text-[var(--txt)]">
                {formatLatinNumber(vm.points.earned, 2)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-[var(--mut)]">
                {tProgress('scoreDeductionLabel')}
              </dt>
              <dd className="num-iso font-semibold text-[var(--amber)]">
                {vm.points.deduction > 0
                  ? `−${formatLatinNumber(vm.points.deduction, 2)}`
                  : formatLatinNumber(0, 0)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="font-medium text-[var(--txt)]">
                {tProgress('scoreResultLabel')}
              </dt>
              <dd className="num-iso font-bold text-[var(--acc-text)]">
                {`${formatLatinNumber(vm.points.net, 2)} / ${formatLatinNumber(vm.points.target, 2)}`}
              </dd>
            </div>
          </dl>

          <p
            data-testid="progress-points-breakdown"
            className="min-w-0 break-words tabular-nums text-xs text-[var(--dim)]"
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
        </CardContent>
      </Card>

      {/* Section 3: Three Separate Streaks + Clean Negative Streaks (§5.4 #2, §7.8, §12.6) */}
      <Card data-testid="progress-streaks-card">
        <CardHeader className="pb-2">
          <CardTitle>{tProgress('streaksTitle')}</CardTitle>
          <CardDescription>{tProgress('streaksDefinition')}</CardDescription>
        </CardHeader>

        <CardContent>
          {!vm.streaks.hasAny && vm.negativeStreaks.length === 0 ? (
            <p className="min-w-0 break-words text-sm text-[var(--mut)]">
              {tProgress('streaksEmpty')}
            </p>
          ) : (
            <div className="divide-y divide-[var(--line)]">
              {vm.streaks.days.hasActions ? (
                <div
                  data-testid="streaks-category-days"
                  className="py-4 first:pt-2 last:pb-0"
                >
                  <div className="mb-2.5 flex min-w-0 flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Flame
                        size={15}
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
                  <ul className="divide-y divide-[var(--line)]/50">
                    {vm.streaks.days.items.map((item) => (
                      <li
                        key={item.actionId}
                        className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2 text-sm first:pt-0 last:pb-0"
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
                  className="py-4 first:pt-2 last:pb-0"
                >
                  <div className="mb-2.5 flex min-w-0 flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <CalendarCheck
                        size={15}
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
                  <ul className="divide-y divide-[var(--line)]/50">
                    {vm.streaks.weeks.items.map((item) => (
                      <li
                        key={item.actionId}
                        className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2 text-sm first:pt-0 last:pb-0"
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
                  className="py-4 first:pt-2 last:pb-0"
                >
                  <div className="mb-2.5 flex min-w-0 flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Repeat
                        size={15}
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
                  <ul className="divide-y divide-[var(--line)]/50">
                    {vm.streaks.cycles.items.map((item) => (
                      <li
                        key={item.actionId}
                        className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2 text-sm first:pt-0 last:pb-0"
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
                                {item.pct !== null
                                  ? formatPercent(item.pct)
                                  : '—'}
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

              {vm.negativeStreaks.length > 0 ? (
                <div
                  data-testid="streaks-category-negatives"
                  className="py-4 first:pt-2 last:pb-0"
                >
                  <div className="mb-2.5 flex min-w-0 items-center gap-2">
                    <ShieldCheck
                      size={15}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="shrink-0 text-[var(--mut)]"
                    />
                    <h3 className="min-w-0 break-words text-sm font-semibold text-[var(--txt)]">
                      {tProgress('negativeStreaksTitle')}
                    </h3>
                  </div>
                  <ul className="divide-y divide-[var(--line)]/50">
                    {vm.negativeStreaks.map((neg) => (
                      <li
                        key={neg.habitId}
                        className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2 text-sm first:pt-0 last:pb-0"
                      >
                        <span className="min-w-0 flex-1 break-words text-[var(--txt)]">
                          {neg.name}
                        </span>
                        <span className="tabular-nums shrink-0 text-xs text-[var(--mut)]">
                          {tNegatives('cleanStreakSummary', {
                            streak: neg.currentStreak,
                            recorded: neg.recordedDays,
                            total: neg.totalDays,
                          })}
                        </span>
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
        <CardHeader className="pb-2">
          <CardTitle>{tProgress('goalsDeltaTitle')}</CardTitle>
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
                    className="group flex min-w-0 flex-col gap-2 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]"
                  >
                    <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
                      <span className="min-w-0 flex-1 break-words text-sm font-semibold text-[var(--txt)] group-hover:text-[var(--acc-text)]">
                        {goal.name}
                      </span>
                      {goal.status === 'ok' && goal.deltaPctLabel !== null ? (
                        <span className="inline-flex shrink-0 flex-wrap items-center gap-1.5 text-xs text-[var(--mut)]">
                          <span>{tProgress('goalsDeltaStartLabel')}</span>
                          <span className="num-iso font-medium text-[var(--txt)]">
                            {formatPercent(goal.startPct ?? 0)}
                          </span>
                          <span aria-hidden="true" className="text-[var(--dim)]">
                            {'·'}
                          </span>
                          <span>{tProgress('goalsDeltaNowLabel')}</span>
                          <span className="num-iso font-medium text-[var(--txt)]">
                            {formatPercent(goal.currentPct ?? 0)}
                          </span>
                          <span aria-hidden="true" className="text-[var(--dim)]">
                            {'·'}
                          </span>
                          <span>{tProgress('goalsDeltaChangeLabel')}</span>
                          <span
                            className={cn(
                              'num-iso font-semibold',
                              goal.deltaPctSign === 'pos'
                                ? 'text-[var(--acc-text)]'
                                : 'text-[var(--mut)]',
                            )}
                          >
                            {goal.deltaPctLabel}
                          </span>
                        </span>
                      ) : (
                        <span className="text-xs text-[var(--dim)]">
                          {tProgress('goalsDeltaNoRatio')}
                        </span>
                      )}
                    </div>

                    {goal.status === 'ok' ? (
                      <ProgressBar
                        barWidth={goal.currentBarWidth}
                        isEmpty={goal.currentValue === 0}
                        size="thin"
                        ariaLabel={goal.name}
                      />
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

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
            className="flex min-h-12 w-full min-w-0 items-center justify-between gap-3 px-5 py-4 text-start transition-colors hover:bg-[var(--card2)]/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--acc)]"
          >
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <CalendarClock
                size={16}
                strokeWidth={1.75}
                aria-hidden="true"
                className="shrink-0 text-[var(--mut)]"
              />
              <span className="min-w-0 break-words text-sm font-semibold text-[var(--txt)]">
                {tObstacles('title')}
              </span>
              <span className="tabular-nums text-xs text-[var(--dim)]">
                {tObstacles('collapsedSummaryCount', {
                  count: obstaclesVm.totalJustifiedDays,
                })}
              </span>
            </div>
            <ChevronDown
              size={16}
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
              className="space-y-3 border-t border-[var(--line)]/60 px-5 py-4"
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
                      <span className="tabular-nums shrink-0 text-xs font-medium text-[var(--mut)]">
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
                  buttonVariants({ variant: 'quiet-accent', size: 'sm' }),
                  'min-h-12 w-full justify-between px-2 sm:w-auto',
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
