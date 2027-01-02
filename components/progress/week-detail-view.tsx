'use client';

import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Lock,
  Minus,
} from 'lucide-react';
import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { weekDetailHref } from '@/lib/platform/routes';
import { ProgressBar } from '@/components/ui/progress-bar';
import { ErrorRetryCard, PageSkeleton } from '@/components/ui/skeleton-blocks';
import { buildWeekDetailViewModel } from '@/lib/data/progress-view-models';
import {
  formatLatinNumber,
  formatPercent,
} from '@/lib/i18n/format';
import { cn } from '@/lib/utils';

/**
 * Week Detail Screen (`/[locale]/progress/week/[start]` — §5.4, §5.6, §7.6, §12.5):
 * - Displays full week score breakdown, clickable 7-day strip to `/today?date=YYYY-MM-DD`,
 *   per-action breakdown, and recorded negative occurrences.
 * - Subtle 12px Lock icon only when the closed week has a frozen snapshot.
 */
export function WeekDetailView({ weekStartParam }: { weekStartParam: string }) {
  const tProgress = useTranslations('progress');
  const tDetail = useTranslations('progress.weekDetail');
  const { locale, state, loading, error, refresh } = useMirrorData();

  const vm = useMemo(() => {
    if (!state) return null;
    return buildWeekDetailViewModel(state.ctx, weekStartParam, locale);
  }, [state, weekStartParam, locale]);

  if (loading) return <PageSkeleton />;
  if (error || !state) {
    return <ErrorRetryCard onRetry={() => void refresh()} />;
  }

  if (!vm) {
    return (
      <EmptyState
        message={tDetail('invalidWeekDescription')}
        testId="week-detail-invalid"
        primaryAction={{
          label: tDetail('backToProgress'),
          href: `/${locale}/progress`,
        }}
      />
    );
  }

  const BackIcon = locale === 'ar' ? ArrowRight : ArrowLeft;
  const PrevIcon = locale === 'ar' ? ChevronRight : ChevronLeft;
  const NextIcon = locale === 'ar' ? ChevronLeft : ChevronRight;
  const frozenLabel = tProgress('frozenWeekHint');
  const scoreEmpty = vm.score.earned === 0 && vm.score.deduction === 0;

  return (
    <div className="flex min-w-0 flex-col gap-5" data-testid="week-detail-view">
      {/* Navigation header */}
      <div className="flex min-w-0 flex-col gap-3">
        <Link
          href={`/${locale}/progress`}
          data-testid="week-detail-back"
          className={cn(
            buttonVariants({ variant: 'ghost', size: 'sm' }),
            'min-h-12 w-fit gap-2 px-3 text-[var(--mut)] hover:text-[var(--txt)]',
          )}
        >
          <BackIcon size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>{tDetail('backToProgress')}</span>
        </Link>

        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-[var(--dim)]">
              {tDetail('title')}
            </p>
            <h1 className="mt-0.5 flex min-w-0 flex-wrap items-center gap-2 text-2xl font-bold text-[var(--txt)]">
              <span className="tabular-nums whitespace-nowrap">{vm.startLabel}</span>
              <span aria-hidden="true" className="text-[var(--dim)]">
                {'–'}
              </span>
              <span className="tabular-nums whitespace-nowrap">{vm.endLabel}</span>
              {vm.isFrozen ? (
                <span
                  title={frozenLabel}
                  data-testid="week-detail-frozen-lock"
                  className="inline-flex shrink-0 items-center"
                >
                  <Lock
                    size={12}
                    strokeWidth={1.75}
                    className="shrink-0 text-[var(--dim)]"
                    aria-label={frozenLabel}
                  />
                </span>
              ) : null}
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Link
              href={weekDetailHref(locale, vm.prevWeekStart)}
              aria-label={tDetail('prevWeek')}
              data-testid="week-detail-prev"
              className={buttonVariants({ variant: 'secondary', size: 'icon' })}
            >
              <PrevIcon size={18} strokeWidth={1.75} aria-hidden="true" />
            </Link>
            {vm.canGoNext ? (
              <Link
                href={weekDetailHref(locale, vm.nextWeekStart)}
                aria-label={tDetail('nextWeek')}
                data-testid="week-detail-next"
                className={buttonVariants({ variant: 'secondary', size: 'icon' })}
              >
                <NextIcon size={18} strokeWidth={1.75} aria-hidden="true" />
              </Link>
            ) : (
              <span
                aria-disabled="true"
                className={cn(
                  buttonVariants({ variant: 'secondary', size: 'icon' }),
                  'pointer-events-none opacity-40',
                )}
              >
                <NextIcon size={18} strokeWidth={1.75} aria-hidden="true" />
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Card 1: Full Week Score Breakdown */}
      <Card data-testid="week-detail-score-card">
        <CardHeader className="pb-3">
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
            <CardTitle>{tDetail('scoreTitle')}</CardTitle>
            <div className="shrink-0 text-end">
              <p className="text-end text-3xl font-bold leading-none text-[var(--txt)]">
                <span className="num-iso">{formatPercent(vm.score.pct)}</span>
              </p>
              <span className="mt-1 block tabular-nums text-xs text-[var(--mut)]">
                {tProgress('heroPointsUnit', {
                  net: formatLatinNumber(vm.score.net, 2),
                  target: formatLatinNumber(vm.score.target, 2),
                })}
              </span>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <ProgressBar
            barWidth={vm.barWidth}
            isEmpty={scoreEmpty}
            size="thin"
            ariaLabel={tDetail('scoreTitle')}
          />
          <dl className="divide-y divide-[var(--line)]/60 text-sm">
            <div className="flex items-center justify-between gap-3 py-2">
              <dt className="text-[var(--mut)]">
                {tProgress('scoreEarnedLabel')}
              </dt>
              <dd className="num-iso font-semibold text-[var(--txt)]">
                {formatLatinNumber(vm.score.earned, 2)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2">
              <dt className="text-[var(--mut)]">
                {tProgress('scoreDeductionLabel')}
              </dt>
              <dd className="num-iso font-semibold text-[var(--amber)]">
                {vm.score.deduction > 0
                  ? `−${formatLatinNumber(vm.score.deduction, 2)}`
                  : formatLatinNumber(0, 0)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2">
              <dt className="font-medium text-[var(--txt)]">
                {tProgress('scoreResultLabel')}
              </dt>
              <dd className="num-iso font-bold text-[var(--acc-text)]">
                {`${formatLatinNumber(vm.score.net, 2)} / ${formatLatinNumber(vm.score.target, 2)}`}
              </dd>
            </div>
          </dl>
          <p
            data-testid="week-detail-breakdown"
            className="min-w-0 break-words tabular-nums text-xs text-[var(--dim)]"
          >
            {tProgress('pointsBreakdownLine', {
              earned: formatLatinNumber(vm.score.earned, 2),
              deduction: formatLatinNumber(vm.score.deduction, 2),
              net: formatLatinNumber(vm.score.net, 2),
              target: formatLatinNumber(vm.score.target, 2),
            })}
          </p>
          {vm.score.excessDeduction > 0 ? (
            <p className="min-w-0 break-words rounded-xl border border-[var(--amber)]/30 bg-[var(--amber-soft)] px-3.5 py-2 text-xs text-[var(--amber)]">
              {tProgress('excessDeductionNote', {
                excess: formatLatinNumber(vm.score.excessDeduction, 2),
              })}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {/* Card 2: Clickable 7-Day Strip */}
      <Card data-testid="week-detail-days-card">
        <CardHeader className="pb-4">
          <CardTitle>{tDetail('daysStripTitle')}</CardTitle>
          <CardDescription>{tDetail('daysStripSubtitle')}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-7">
            {vm.days.map((day) => {
              const content = (
                <>
                  <div className="flex min-w-0 items-center justify-between gap-1">
                    <span className="min-w-0 truncate text-xs font-semibold text-[var(--txt)]">
                      {day.weekdayLabel}
                    </span>
                    {day.isToday ? (
                      <span className="size-1.5 shrink-0 rounded-full bg-[var(--acc)]" />
                    ) : null}
                  </div>
                  <span className="tabular-nums text-[11px] text-[var(--dim)]">
                    {day.shortDateLabel}
                  </span>
                  <div className="mt-1 flex min-w-0 flex-col gap-0.5 text-[11px]">
                    {day.isFuture ? (
                      <span className="text-[var(--dim)]">
                        {tDetail('dayFutureLabel')}
                      </span>
                    ) : day.isRest ? (
                      <span className="text-[var(--mut)]">
                        {tDetail('dayRestLabel')}
                      </span>
                    ) : day.isJustified ? (
                      <span className="text-[var(--amber)]">
                        {tDetail('dayJustifiedLabel')}
                      </span>
                    ) : (
                      <>
                        <span className="tabular-nums font-semibold text-[var(--txt)]">
                          {tDetail('dayPointsLabel', {
                            points: formatLatinNumber(day.dayPoints, 2),
                          })}
                        </span>
                        <span className="tabular-nums text-[var(--mut)]">
                          {tDetail('dayActionsLabel', {
                            logged: formatLatinNumber(day.loggedActionsCount, 0),
                            due: formatLatinNumber(day.totalDueCount, 0),
                          })}
                        </span>
                      </>
                    )}
                  </div>
                </>
              );

              if (day.isFuture) {
                return (
                  <div
                    key={day.date}
                    data-testid={`week-day-${day.date}`}
                    className="flex min-h-24 min-w-0 flex-col justify-between gap-1 rounded-xl border border-dashed border-[var(--line)] bg-[var(--bg)]/40 p-2.5 opacity-60"
                  >
                    {content}
                  </div>
                );
              }

              return (
                <Link
                  key={day.date}
                  href={`/${locale}/today?date=${day.date}`}
                  data-testid={`week-day-${day.date}`}
                  className={cn(
                    'flex min-h-24 min-w-0 flex-col justify-between gap-1 rounded-xl border p-2.5 transition-colors',
                    day.isToday
                      ? 'border-[var(--acc-border)] bg-[var(--acc-soft)]'
                      : 'border-[var(--line)] bg-[var(--bg)]/45 hover:border-[var(--line-strong)]',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]',
                  )}
                >
                  {content}
                </Link>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Card 3: Action-by-Action Breakdown */}
      <Card data-testid="week-detail-actions-card">
        <CardHeader className="pb-4">
          <CardTitle>{tDetail('actionsTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          {vm.actions.length === 0 ? (
            <p className="min-w-0 break-words text-sm text-[var(--mut)]">
              {tDetail('actionsEmpty')}
            </p>
          ) : (
            <ul className="divide-y divide-[var(--line)]/60">
              {vm.actions.map((action) => (
                <li
                  key={action.actionId}
                  data-testid={`week-action-${action.actionId}`}
                  className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-0"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="min-w-0 break-words text-sm font-semibold text-[var(--txt)]">
                        {action.name}
                      </span>
                      <Badge variant="outline" className="px-2 py-0.5 text-[11px]">
                        <span className="num-iso">
                          {tProgress('consistencyWeight', {
                            weight: formatLatinNumber(action.weight, 2),
                          })}
                        </span>
                      </Badge>
                      <Badge
                        variant={action.completed ? 'accent' : 'default'}
                        className="px-2 py-0.5 text-[11px]"
                      >
                        {action.completed ? (
                          <Check size={12} strokeWidth={2} aria-hidden="true" />
                        ) : (
                          <Minus size={12} strokeWidth={2} aria-hidden="true" />
                        )}
                        <span>
                          {action.completed
                            ? tDetail('actionCompleted')
                            : tDetail('actionNotCompleted')}
                        </span>
                      </Badge>
                    </div>
                    {action.goalName ? (
                      <p className="mt-0.5 min-w-0 break-words text-xs text-[var(--dim)]">
                        {action.goalName}
                      </p>
                    ) : null}
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[var(--mut)]">
                      <span className="tabular-nums">
                        {tDetail.rich('actionLoggedOfTarget', {
                          logged: formatLatinNumber(action.loggedAmount, 2),
                          target: formatLatinNumber(action.adjustedTarget, 2),
                          unit: action.unit,
                          bdi: (chunks) => <bdi>{chunks}</bdi>,
                        })}
                      </span>
                      {action.isAdjusted ? (
                        <span className="tabular-nums text-[var(--dim)]">
                          {tDetail.rich('actionRawTargetNote', {
                            raw: formatLatinNumber(action.rawTarget, 2),
                            unit: action.unit,
                            bdi: (chunks) => <bdi>{chunks}</bdi>,
                          })}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="shrink-0 text-end">
                    <span className="tabular-nums text-sm font-semibold text-[var(--txt)]">
                      {tDetail('actionPointsLabel', {
                        points: formatLatinNumber(action.earnedPoints, 2),
                      })}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Card 4: Negative Occurrences Recorded This Week */}
      <Card data-testid="week-detail-negatives-card">
        <CardHeader className="pb-4">
          <CardTitle>{tDetail('negativesTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          {vm.negativeOccurrences.length === 0 ? (
            <p className="min-w-0 break-words text-sm text-[var(--mut)]">
              {tDetail('noNegatives')}
            </p>
          ) : (
            <ul className="divide-y divide-[var(--line)]/60">
              {vm.negativeOccurrences.map((occ) => (
                <li
                  key={occ.id}
                  data-testid={`week-negative-${occ.id}`}
                  className="flex min-w-0 flex-wrap items-start justify-between gap-3 py-3 first:pt-1 last:pb-0"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="min-w-0 break-words text-sm font-semibold text-[var(--txt)]">
                        {occ.habitName}
                      </span>
                      <span className="tabular-nums text-xs text-[var(--dim)]">
                        {occ.dateLabel}
                      </span>
                      {occ.reason ? (
                        <Badge variant="outline" className="px-2 py-0.5 text-[11px]">
                          {tDetail(`negativeReasons.${occ.reason}`)}
                        </Badge>
                      ) : null}
                    </div>
                    {occ.note ? (
                      <p className="mt-1 min-w-0 break-words text-xs text-[var(--mut)]">
                        {occ.note}
                      </p>
                    ) : null}
                  </div>
                  <Badge variant="amber" className="shrink-0 px-2.5 py-1 text-xs font-semibold">
                    <span className="num-iso">
                      {tDetail('negativeDeductionBadge', {
                        weight: formatLatinNumber(occ.weightApplied, 2),
                      })}
                    </span>
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
