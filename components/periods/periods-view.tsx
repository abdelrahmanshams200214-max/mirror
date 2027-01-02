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
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setDeleteSheetOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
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

      {/* Period switcher timeline bar */}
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
              <div
                data-testid="periods-active-strip"
                className="flex flex-wrap gap-2"
              >
                {vm.activePeriods.map((item) => {
                  const isSel = selected?.period.id === item.period.id;
                  return (
                    <Button
                      key={item.period.id}
                      variant={isSel ? 'outline-accent' : 'secondary'}
                      size="sm"
                      onClick={() => setSelectedPeriodId(item.period.id)}
                      data-testid={`period-pill-${item.period.id}`}
                      className={cn(isSel && 'font-semibold')}
                    >
                      {item.period.name}
                    </Button>
                  );
                })}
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

          {/* Selected period detail */}
          {selected ? (
            <Card
              data-testid="period-detail-card"
              className="space-y-5 p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <h2
                      data-testid="period-detail-name"
                      className="min-w-0 break-words text-lg font-bold leading-snug text-[var(--txt)]"
                    >
                      {selected.period.name}
                    </h2>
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
                    <p className="min-w-0 break-words pt-1 text-xs leading-relaxed text-[var(--mut)]">
                      {selected.period.note}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={periodEditHref(locale, selected.period.id)}
                    data-testid="period-edit-btn"
                    className={buttonVariants({
                      variant: 'secondary',
                      size: 'sm',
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
                      className="border border-[var(--acc-border)] bg-[var(--acc-soft)]"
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

              {/* Main goal (display only — zero calculation effect per §3.1) */}
              <div className="space-y-2.5 rounded-xl bg-[var(--card2)]/75 p-4">
                <div className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
                  <label
                    htmlFor="period-main-goal-select"
                    className="min-w-0 break-words font-medium"
                  >
                    {tPeriods('mainGoalLabel')}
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
              </div>

              {/* Goals belonging to selected period */}
              <div className="space-y-3 border-t border-[var(--line)] pt-4">
                <h3 className="min-w-0 break-words text-sm font-semibold text-[var(--txt)]">
                  {tPeriods('goalsInPeriodTitle')}
                </h3>
                {selected.goals.length === 0 ? (
                  <p className="min-w-0 break-words text-sm text-[var(--mut)]">
                    {tPeriods('noGoalsInPeriod')}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {selected.goals.map((card) => (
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
            </Card>
          ) : null}
        </>
      )}

      {/* 3-Option Period Deletion Sheet (§5.8) */}
      {deleteSheetOpen && selected ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-4 backdrop-blur-sm sm:items-center"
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
