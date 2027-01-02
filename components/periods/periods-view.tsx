'use client';

import Link from 'next/link';
import {
  Archive,
  CalendarPlus,
  CheckCircle2,
  FolderInput,
  Pencil,
  Plus,
  Star,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { GoalCard } from '@/components/goals/goal-card';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Select } from '@/components/ui/select';
import { registerBackOverlay } from '@/lib/platform/back-handler';
import { periodEditHref } from '@/lib/platform/routes';
import { ErrorRetryCard, PageSkeleton } from '@/components/ui/skeleton-blocks';
import {
  goalsRepository,
  periodsRepository,
} from '@/lib/data/repositories';
import {
  buildPeriodsViewModel,
  parseLocalizedInteger,
} from '@/lib/data/view-models';
import {
  formatLatinNumber,
  formatLocalDate,
  formatPercent,
  formatQuantityWithUnit,
} from '@/lib/i18n/format';
import { cn } from '@/lib/utils';

const INPUT_CLS =
  'min-h-12 w-full min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)] transition-colors focus-visible:border-[var(--acc)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]/30 disabled:opacity-50';

export function PeriodsView() {
  const tPeriods = useTranslations('periods');
  const tDel = useTranslations('periods.deleteSheet');
  const tGoals = useTranslations('goals');
  const tCommon = useTranslations('common');
  const tVal = useTranslations('validation');

  const { db, locale, state, loading, error, refresh } = useMirrorData();

  const [selectedPeriodId, setSelectedPeriodId] = useState<string | null>(null);
  const [quarterYearInput, setQuarterYearInput] = useState<string>('');
  const [quarterMsg, setQuarterMsg] = useState<string | null>(null);
  const [quarterError, setQuarterError] = useState<string | null>(null);
  const [deleteSheetOpen, setDeleteSheetOpen] = useState(false);
  const [moveTargetId, setMoveTargetId] = useState<string>('');
  const [busy, setBusy] = useState(false);

  const vm = useMemo(() => {
    if (!state) return null;
    return buildPeriodsViewModel(state.ctx, selectedPeriodId);
  }, [state, selectedPeriodId]);

  useEffect(() => {
    if (!deleteSheetOpen) return;
    const unregisterBack = registerBackOverlay('period-delete-sheet', 2, () => {
      setDeleteSheetOpen(false);
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setDeleteSheetOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      unregisterBack();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [deleteSheetOpen]);

  if (loading) return <PageSkeleton />;
  if (error || !state || !vm) {
    return <ErrorRetryCard onRetry={() => void refresh()} />;
  }

  const timezone = state.ctx.timezone;
  const effectiveYear = quarterYearInput || String(vm.currentYear);
  const selected = vm.selectedPeriod;

  async function handleCreateQuarters(e: React.FormEvent) {
    e.preventDefault();
    setQuarterMsg(null);
    setQuarterError(null);
    const parsedYear = parseLocalizedInteger(effectiveYear);
    if (parsedYear === null || parsedYear < 2000 || parsedYear > 2100) {
      setQuarterError(tVal('invalidNumber'));
      return;
    }
    setBusy(true);
    try {
      const created = await periodsRepository.createYearQuarters(
        db,
        parsedYear,
        locale,
        { timezone },
      );
      if (created[0]) {
        setSelectedPeriodId(created[0].id);
      }
      setQuarterMsg(tPeriods('quartersCreated'));
      await refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('period_dates_overlap')) {
        setQuarterError(tVal('periodOverlap'));
      } else {
        setQuarterError(tVal('genericError'));
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleMainGoalChange(nextGoalId: string) {
    if (!selected) return;
    await periodsRepository.setMainGoal(
      db,
      selected.period.id,
      nextGoalId || null,
      { timezone },
    );
    await refresh();
  }

  async function handleUnarchive() {
    if (!selected) return;
    await periodsRepository.update(
      db,
      selected.period.id,
      { is_archived: false },
      { timezone },
    );
    await refresh();
  }

  async function handleDeleteStrategy(
    kind: 'move' | 'detach' | 'archive',
  ) {
    if (!selected) return;
    setBusy(true);
    try {
      if (kind === 'move') {
        const target =
          moveTargetId || selected.otherPeriodsForMove[0]?.id || '';
        if (!target) return;
        await periodsRepository.deleteWithStrategy(
          db,
          selected.period.id,
          { kind: 'move', targetPeriodId: target },
          { timezone },
        );
      } else if (kind === 'detach') {
        await periodsRepository.deleteWithStrategy(
          db,
          selected.period.id,
          { kind: 'detach' },
          { timezone },
        );
      } else {
        await periodsRepository.deleteWithStrategy(
          db,
          selected.period.id,
          { kind: 'archive' },
          { timezone },
        );
      }
      setDeleteSheetOpen(false);
      setSelectedPeriodId(null);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5" data-testid="periods-screen">
      {/* Header + New period button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 break-words text-xl font-bold text-[var(--txt)]">
          {tPeriods('title')}
        </h1>
        <Link
          href={`/${locale}/periods/new`}
          data-testid="periods-new-btn"
          className={buttonVariants({
            variant: 'quiet-accent',
            size: 'sm',
            className:
              'border border-[var(--acc-border)] bg-[var(--acc-soft)] px-3 text-xs sm:text-sm',
          })}
        >
          <Plus size={16} strokeWidth={2} aria-hidden="true" className="shrink-0" />
          <span>{tPeriods('newPeriod')}</span>
        </Link>
      </div>

      {/* Optional 4-quarters generator (§3.1) */}
      <Card className="p-4 sm:p-5">
        <form
          onSubmit={(e) => void handleCreateQuarters(e)}
          data-testid="periods-quarters-form"
          className="flex flex-wrap items-end gap-3"
        >
          <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
            <span className="min-w-0 break-words">
              {tPeriods('quartersYearLabel')}
            </span>
            <input
              type="text"
              inputMode="numeric"
              value={effectiveYear}
              onChange={(e) => setQuarterYearInput(e.target.value)}
              data-testid="periods-quarters-year-input"
              className={cn(INPUT_CLS, 'num-iso w-28')}
            />
          </label>

          <Button
            type="submit"
            variant="outline-accent"
            disabled={busy}
            data-testid="periods-create-quarters-btn"
          >
            <CalendarPlus
              size={16}
              strokeWidth={1.75}
              aria-hidden="true"
              className="shrink-0"
            />
            <span>{tPeriods('createQuartersBtn')}</span>
          </Button>

          {quarterMsg ? (
            <p
              data-testid="periods-quarters-success"
              className="flex w-full min-w-0 items-center gap-2 rounded-xl border border-[var(--acc)]/30 bg-[var(--acc-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--acc-text)]"
            >
              <CheckCircle2
                size={15}
                strokeWidth={1.75}
                aria-hidden="true"
                className="shrink-0"
              />
              <span className="min-w-0 break-words">{quarterMsg}</span>
            </p>
          ) : null}

          {quarterError ? (
            <p
              role="alert"
              data-testid="periods-quarters-error"
              className="w-full min-w-0 break-words rounded-xl border border-[var(--amber)]/35 bg-[var(--amber-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--amber)]"
            >
              {quarterError}
            </p>
          ) : null}
        </form>
      </Card>

      {/* Period linear timeline + hairline container + refined detail view */}
      {vm.activePeriods.length === 0 && vm.archivedPeriods.length === 0 ? (
        <EmptyState
          testId="periods-empty-state"
          message={tPeriods('emptyTitle')}
          primaryAction={{
            label: tPeriods('emptyCreatePeriod'),
            href: `/${locale}/periods/new`,
            variant: 'quiet-accent',
          }}
        />
      ) : (
        <>
          {vm.activePeriods.length > 0 ? (
            <section className="space-y-2.5">
              <h2 className="min-w-0 break-words text-xs font-semibold text-[var(--mut)]">
                {tPeriods('activePeriodsTitle')}
              </h2>

              {/* Horizontal linear timeline (exact button count === activePeriods.length per E2E 04:46, 146) */}
              <div className="relative overflow-x-auto pb-1 [scrollbar-width:none]">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-3 top-2.5 h-px bg-[var(--line-strong)]"
                />
                <div
                  data-testid="periods-active-strip"
                  className="relative flex min-w-max items-stretch gap-2"
                >
                  {vm.activePeriods.map((item) => {
                    const isSel = selected?.period.id === item.period.id;
                    const highlight = isSel || item.isCurrent;
                    return (
                      <button
                        key={item.period.id}
                        type="button"
                        aria-pressed={isSel}
                        onClick={() => setSelectedPeriodId(item.period.id)}
                        data-testid={`period-pill-${item.period.id}`}
                        className={cn(
                          'flex min-h-[48px] min-w-[7.5rem] shrink-0 flex-col items-center gap-1.5 rounded-xl border px-3 py-2 text-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]',
                          isSel
                            ? 'border-[var(--acc-border)] bg-[var(--acc-soft)] text-[var(--txt)]'
                            : item.isCurrent
                              ? 'border-[var(--acc)]/30 bg-[var(--card)] text-[var(--txt)] hover:border-[var(--acc-border)]'
                              : 'border-[var(--line)] bg-[var(--card)] text-[var(--mut)] hover:border-[var(--line-strong)] hover:text-[var(--txt)]',
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            'size-2 shrink-0 rounded-full border transition-colors',
                            highlight
                              ? 'border-[var(--acc)] bg-[var(--acc)]'
                              : 'border-[var(--line-strong)] bg-[var(--card2)]',
                          )}
                        />
                        <span
                          className={cn(
                            'whitespace-nowrap text-xs leading-tight',
                            isSel
                              ? 'font-semibold text-[var(--acc-text)]'
                              : 'font-medium',
                          )}
                        >
                          {item.period.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Unified hairline-divided periods list beneath timeline */}
              <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)]">
                <ul className="divide-y divide-[var(--line)]">
                  {vm.activePeriods.map((item) => {
                    const isSel = selected?.period.id === item.period.id;
                    return (
                      <li
                        key={item.period.id}
                        className={cn(
                          'flex min-w-0 items-center justify-between gap-2 px-3.5 py-2 transition-colors',
                          isSel && 'bg-[var(--acc-soft)]/45',
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedPeriodId(item.period.id)}
                          className="min-h-[44px] min-w-0 flex-1 rounded-xl px-1 py-1 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]"
                        >
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <span
                              className={cn(
                                'min-w-0 break-words text-sm',
                                isSel
                                  ? 'font-semibold text-[var(--acc-text)]'
                                  : 'font-medium text-[var(--txt)]',
                              )}
                            >
                              {item.period.name}
                            </span>
                            {item.isCurrent ? (
                              <Badge variant="accent" className="text-[11px]">
                                {tPeriods('currentPeriodBadge')}
                              </Badge>
                            ) : null}
                            {item.isEnded ? (
                              <Badge variant="outline" className="text-[11px]">
                                {tGoals('periodEndedBadge')}
                              </Badge>
                            ) : null}
                          </div>
                          <p className="tabular-nums mt-0.5 text-[11px] text-[var(--dim)]">
                            {formatLocalDate(item.period.starts_on, locale)}
                            {' — '}
                            {formatLocalDate(item.period.ends_on, locale)}
                          </p>
                        </button>

                        <Link
                          href={periodEditHref(locale, item.period.id)}
                          aria-label={tPeriods('editPeriodAria', {
                            name: item.period.name,
                          })}
                          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-[var(--dim)] transition-colors hover:bg-[var(--card2)] hover:text-[var(--txt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]"
                        >
                          <Pencil size={15} strokeWidth={1.75} aria-hidden="true" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </section>
          ) : null}

          {vm.archivedPeriods.length > 0 ? (
            <section className="space-y-2.5">
              <h2 className="min-w-0 break-words text-xs font-semibold text-[var(--dim)]">
                {tPeriods('archivedPeriodsTitle')}
              </h2>
              <div
                data-testid="periods-archived-strip"
                className="flex flex-wrap gap-2"
              >
                {vm.archivedPeriods.map((item) => {
                  const isSel = selected?.period.id === item.period.id;
                  return (
                    <Button
                      key={item.period.id}
                      variant={isSel ? 'amber' : 'ghost'}
                      size="sm"
                      onClick={() => setSelectedPeriodId(item.period.id)}
                      data-testid={`period-pill-${item.period.id}`}
                      className={cn(
                        !isSel &&
                          'border border-[var(--line)] bg-[var(--card2)]/70',
                      )}
                    >
                      {item.period.name}
                    </Button>
                  );
                })}
              </div>
            </section>
          ) : null}

          {/* Selected period detail card (centered header -> main goal -> sub-goals -> serving habits -> primary add button) */}
          {selected ? (
            <Card
              data-testid="period-detail-card"
              className="space-y-5 p-5 sm:p-6"
            >
              <div className="space-y-3 text-center">
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <h2
                    data-testid="period-detail-name"
                    className="min-w-0 break-words text-lg font-bold leading-snug text-[var(--txt)]"
                  >
                    {selected.period.name}
                  </h2>
                  {selected.isCurrent ? (
                    <Badge variant="accent">
                      {tPeriods('currentPeriodBadge')}
                    </Badge>
                  ) : null}
                  {selected.isEnded ? (
                    <Badge variant="default">
                      {tGoals('periodEndedBadge')}
                    </Badge>
                  ) : null}
                </div>

                <p className="min-w-0 break-words tabular-nums text-xs text-[var(--dim)]">
                  {formatLocalDate(selected.period.starts_on, locale)}
                  {' — '}
                  {formatLocalDate(selected.period.ends_on, locale)}
                </p>

                {selected.period.note ? (
                  <p className="mx-auto max-w-md min-w-0 break-words text-xs leading-relaxed text-[var(--mut)]">
                    {selected.period.note}
                  </p>
                ) : null}

                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <Link
                    href={periodEditHref(locale, selected.period.id)}
                    data-testid="period-edit-btn"
                    className={buttonVariants({
                      variant: 'secondary',
                      size: 'sm',
                      className: 'min-h-[44px]',
                    })}
                  >
                    <Pencil
                      size={14}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="shrink-0"
                    />
                    <span>{tPeriods('editPeriod')}</span>
                  </Link>

                  {selected.period.is_archived ? (
                    <Button
                      variant="quiet-accent"
                      size="sm"
                      onClick={() => void handleUnarchive()}
                      data-testid="period-unarchive-btn"
                      className="min-h-[44px] border border-[var(--acc-border)] bg-[var(--acc-soft)]"
                    >
                      <Archive
                        size={14}
                        strokeWidth={1.75}
                        aria-hidden="true"
                        className="shrink-0"
                      />
                      <span>{tPeriods('unarchivePeriod')}</span>
                    </Button>
                  ) : null}

                  <Button
                    variant="subtle-amber"
                    size="sm"
                    onClick={() => {
                      setMoveTargetId(
                        selected.otherPeriodsForMove[0]?.id ?? '',
                      );
                      setDeleteSheetOpen(true);
                    }}
                    data-testid="period-delete-btn"
                    className="min-h-[44px]"
                  >
                    <Trash2
                      size={14}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="shrink-0"
                    />
                    <span>{tPeriods('deletePeriod')}</span>
                  </Button>
                </div>
              </div>

              {/* Unified progress bar (same-unit active goals only) */}
              {selected.progress.showUnifiedBar &&
              selected.progress.pct !== null ? (
                <div className="space-y-2.5 rounded-xl bg-[var(--card2)]/75 p-4">
                  <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2 text-xs">
                    <span className="min-w-0 break-words text-[var(--mut)]">
                      {tPeriods('totalAchievedLabel')}{' '}
                      <strong className="tabular-nums font-semibold text-[var(--txt)]">
                        {formatQuantityWithUnit(
                          selected.progress.achievedUser,
                          selected.progress.unit ?? '',
                          2,
                        )}
                      </strong>
                    </span>
                    <span className="num-iso text-base font-bold text-[var(--txt)]">
                      {formatPercent(selected.progress.pct)}
                    </span>
                  </div>
                  <ProgressBar
                    barWidth={selected.progress.barWidth}
                    isEmpty={selected.progress.isEmptyProgress}
                    emptyLabel={tGoals('periodEmptyBar')}
                    ariaLabel={selected.period.name}
                  />
                </div>
              ) : selected.progress.mixedUnits ? (
                <p className="min-w-0 break-words rounded-xl bg-[var(--card2)]/60 px-4 py-3 text-xs text-[var(--dim)]">
                  {tGoals('periodMixedUnitsHint')}
                </p>
              ) : null}

              {/* 1. Main goal section (display only — zero calculation effect per §3.1) */}
              <div className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--card3)] p-4">
                <div className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
                  <label
                    htmlFor="period-main-goal-select"
                    className="min-w-0 break-words font-semibold text-[var(--txt)]"
                  >
                    {tPeriods('mainGoalSectionTitle')}
                  </label>
                  <Select
                    id="period-main-goal-select"
                    value={selected.period.main_goal_id ?? ''}
                    onValueChange={(next) => void handleMainGoalChange(next)}
                    testId="period-main-goal-select"
                    ariaLabel={tPeriods('mainGoalLabel')}
                    triggerClassName="bg-[var(--card)]"
                    options={[
                      { value: '', label: tPeriods('noMainGoal') },
                      ...selected.goals.map((card) => ({
                        value: card.goal.id,
                        label: card.goal.name,
                      })),
                    ]}
                  />
                </div>
                {selected.mainGoal ? (
                  <Badge
                    variant="accent"
                    data-testid="period-main-goal-badge"
                  >
                    <Star
                      size={13}
                      strokeWidth={1.75}
                      fill="currentColor"
                      aria-hidden="true"
                      className="shrink-0"
                    />
                    <span className="min-w-0 break-words">
                      {selected.mainGoal.name}
                    </span>
                  </Badge>
                ) : null}
                {selected.mainGoalCard ? (
                  <GoalCard
                    card={selected.mainGoalCard}
                    locale={locale}
                    flat
                    onToggleFavorite={async (goalId) => {
                      await goalsRepository.toggleFavorite(db, goalId, {
                        timezone,
                      });
                      await refresh();
                    }}
                  />
                ) : null}
              </div>

              {/* 2. Goals under main goal (with count) */}
              <div className="space-y-3 border-t border-[var(--line)] pt-4">
                <h3 className="min-w-0 break-words text-sm font-semibold text-[var(--txt)]">
                  {tPeriods('subGoalsSectionTitle', {
                    count: formatLatinNumber(selected.subGoals.length, 0),
                  })}
                </h3>
                {selected.subGoals.length === 0 ? (
                  <p className="min-w-0 break-words text-sm text-[var(--mut)]">
                    {tPeriods('noGoalsInPeriod')}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {selected.subGoals.map((card) => (
                      <GoalCard
                        key={card.goal.id}
                        card={card}
                        locale={locale}
                        onToggleFavorite={async (goalId) => {
                          await goalsRepository.toggleFavorite(db, goalId, {
                            timezone,
                          });
                          await refresh();
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* 3. Habits serving this period (from ViewModel servingActions) */}
              <div
                data-testid="period-serving-actions"
                className="space-y-3 border-t border-[var(--line)] pt-4"
              >
                <h3 className="min-w-0 break-words text-sm font-semibold text-[var(--txt)]">
                  {tPeriods('servingActionsTitle', {
                    count: formatLatinNumber(selected.servingActions.length, 0),
                  })}
                </h3>
                {selected.servingActions.length === 0 ? (
                  <p className="min-w-0 break-words text-xs text-[var(--dim)]">
                    {tPeriods('noServingActions')}
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--card3)]">
                    {selected.servingActions.map((act) => (
                      <li
                        key={act.id}
                        className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="min-w-0 break-words text-sm font-medium text-[var(--txt)]">
                            {act.name}
                          </p>
                          <p className="min-w-0 break-words text-[11px] text-[var(--dim)]">
                            {act.goalName}
                          </p>
                        </div>
                        <span className="tabular-nums shrink-0 text-xs font-medium text-[var(--mut)]">
                          <bdi>
                            <span className="num-iso">
                              {formatLatinNumber(act.thisWeekAmountUser, 2)}
                            </span>
                            {' / '}
                            <span className="num-iso">
                              {formatLatinNumber(act.weeklyTargetUser, 2)}
                            </span>
                            {' '}
                            <bdi>{act.unit}</bdi>
                          </bdi>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* 4. Single wide primary CTA linking to new goal pre-bound to this period */}
              <div className="border-t border-[var(--line)] pt-4">
                <Link
                  href={`/${locale}/goals/new?periodId=${encodeURIComponent(selected.period.id)}`}
                  data-testid="period-add-goal-btn"
                  className={buttonVariants({
                    variant: 'primary',
                    size: 'lg',
                    className: 'w-full',
                  })}
                >
                  <span>{tPeriods('addGoalToPeriodBtn')}</span>
                </Link>
              </div>
            </Card>
          ) : null}
        </>
      )}

      {/* 3-Option Period Deletion Sheet (§5.8 — registered in Android Back stack) */}
      {deleteSheetOpen && selected ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-4 pb-[max(var(--safe-bottom),16px)] backdrop-blur-sm sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="period-delete-sheet-title"
          data-testid="period-delete-sheet"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDeleteSheetOpen(false);
          }}
        >
          <Card className="w-full max-w-md space-y-4 p-5 shadow-[var(--shadow-elevated)] sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h2
                id="period-delete-sheet-title"
                className="min-w-0 break-words text-base font-bold text-[var(--txt)]"
              >
                {tDel('title')}
              </h2>
              <Button
                variant="ghost"
                size="icon"
                aria-label={tCommon('close')}
                onClick={() => setDeleteSheetOpen(false)}
              >
                <X size={18} strokeWidth={1.75} aria-hidden="true" />
              </Button>
            </div>

            <p className="min-w-0 break-words text-xs leading-relaxed text-[var(--mut)]">
              {selected.allGoalsCount > 0
                ? tDel('hasGoalsMessage', {
                    count: formatLatinNumber(selected.allGoalsCount, 0),
                  })
                : tDel('noGoalsMessage')}
            </p>

            <div className="space-y-3">
              {/* Option 1: Move goals to another period */}
              {selected.allGoalsCount > 0 &&
              selected.otherPeriodsForMove.length > 0 ? (
                <div className="space-y-2.5 rounded-xl bg-[var(--card2)]/80 p-3.5">
                  <div className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
                    <label
                      htmlFor="period-delete-move-target"
                      className="min-w-0 break-words"
                    >
                      {tDel('selectTargetPeriod')}
                    </label>
                    <Select
                      id="period-delete-move-target"
                      value={moveTargetId}
                      onValueChange={setMoveTargetId}
                      testId="period-delete-move-target"
                      ariaLabel={tDel('selectTargetPeriod')}
                      triggerClassName="bg-[var(--card)]"
                      options={selected.otherPeriodsForMove.map((p) => ({
                        value: p.id,
                        label: p.name,
                      }))}
                    />
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={busy}
                    onClick={() => void handleDeleteStrategy('move')}
                    data-testid="period-delete-opt-move"
                    className="w-full"
                  >
                    <FolderInput
                      size={15}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="shrink-0"
                    />
                    <span>{tDel('optionMove')}</span>
                  </Button>
                </div>
              ) : null}

              {/* Option 2: Detach goals (or remove empty period) */}
              <Button
                variant="subtle-amber"
                size="sm"
                disabled={busy}
                onClick={() => void handleDeleteStrategy('detach')}
                data-testid="period-delete-opt-detach"
                className="w-full"
              >
                {selected.allGoalsCount > 0 ? (
                  <Unlink
                    size={15}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                ) : (
                  <Trash2
                    size={15}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                )}
                <span>
                  {selected.allGoalsCount > 0
                    ? tDel('optionDetach')
                    : tDel('confirmDeleteEmpty')}
                </span>
              </Button>

              {/* Option 3: Archive period instead */}
              {!selected.period.is_archived ? (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleDeleteStrategy('archive')}
                  data-testid="period-delete-opt-archive"
                  className="w-full"
                >
                  <Archive
                    size={15}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                  <span>{tDel('optionArchive')}</span>
                </Button>
              ) : null}
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
