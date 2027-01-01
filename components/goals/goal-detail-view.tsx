'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ProgressBar } from '@/components/ui/progress-bar';
import { ErrorRetryCard, PageSkeleton } from '@/components/ui/skeleton-blocks';
import type { ISODate } from '@/lib/calc/date';
import {
  actionGoalLinksRepository,
  goalsRepository,
  stageItemsRepository,
} from '@/lib/data/repositories';
import {
  buildGoalDetailViewModel,
  type GoalLinkedActionVM,
} from '@/lib/data/view-models';
import {
  formatLatinNumber,
  formatLocalDate,
  formatLocalDateTime,
  formatPercent,
  formatQuantityWithUnit,
  formatShortDate,
} from '@/lib/i18n/format';
import { GoalCard } from './goal-card';
import { GoalPauseSheet } from './goal-pause-sheet';
import { LinkActionSheet } from './link-action-sheet';
import { StagesManager } from './stages-manager';

const KNOWN_CHANGE_FIELDS = new Set([
  'total_target',
  'deadline',
  'unit',
  'measure_type',
  'status',
  'paused_from',
  'paused_until',
  'deadline_shifted',
  'action_linked',
  'action_unlinked',
  'stage_added',
  'stage_done',
  'stage_reopened',
  'stage_cancelled',
]);

export function GoalDetailView({ goalId }: { goalId: string }) {
  const router = useRouter();
  const tGoals = useTranslations('goals');
  const tDetail = useTranslations('goals.detail');
  const tMeasure = useTranslations('measure');
  const tRec = useTranslations('recurrence');
  const tCommon = useTranslations('common');
  const tVal = useTranslations('validation');

  const { db, locale, state, loading, error, refresh, checkGoalCompletions } =
    useMirrorData();

  const [pauseOpen, setPauseOpen] = useState(false);
  const [linkSheetOpen, setLinkSheetOpen] = useState(false);
  const [unlinkTarget, setUnlinkTarget] = useState<GoalLinkedActionVM | null>(
    null,
  );
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const vm = useMemo(() => {
    if (!state) return null;
    return buildGoalDetailViewModel(state.ctx, goalId, {
      goalChanges: state.goalChanges,
      goalLinks: state.goalLinks,
      goalCompletions: state.goalCompletions,
    });
  }, [state, goalId]);

  if (loading) return <PageSkeleton />;
  if (error || !state) {
    return <ErrorRetryCard onRetry={() => void refresh()} />;
  }
  if (!vm) {
    return (
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6">
        <p className="text-sm text-[var(--mut)]">{tDetail('notFound')}</p>
        <Link
          href={`/${locale}/goals`}
          className="mt-4 inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--acc)] px-5 text-sm font-semibold text-[var(--acc-fg)]"
        >
          {tCommon('back')}
        </Link>
      </section>
    );
  }

  const timezone = state.ctx.timezone;
  const today = state.ctx.today;
  const unit = vm.goal.unit;
  const effectiveNote = noteDraft !== null ? noteDraft : (vm.goal.note ?? '');

  function renderDurationText(weeks: number, days: number, absDays: number) {
    if (weeks >= 2 && days > 0) {
      return tCommon('weeksAndDays', { weeks, days });
    }
    if (weeks >= 2 && days === 0) {
      return tCommon('weeksCount', { count: weeks });
    }
    return tCommon('daysCount', { count: absDays });
  }

  async function handlePauseConfirm(input: {
    paused_from: ISODate;
    paused_until: ISODate | null;
    shift_deadline: boolean;
  }) {
    await goalsRepository.pause(db, vm!.goal.id, input, { timezone });
    await refresh();
  }

  async function handleArchive() {
    setBusy(true);
    try {
      await goalsRepository.archive(db, vm!.goal.id, { timezone });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleAbandon() {
    setBusy(true);
    try {
      await goalsRepository.abandon(db, vm!.goal.id, { timezone });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleReactivate() {
    setBusy(true);
    try {
      await goalsRepository.reactivate(db, vm!.goal.id, { timezone });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteGoal() {
    setBusy(true);
    try {
      await goalsRepository.softDelete(db, vm!.goal.id, { timezone });
      await refresh();
      router.push(`/${locale}/goals`);
    } finally {
      setBusy(false);
    }
  }

  async function handleLinkFromGoal(actionId: string, fromDate: ISODate) {
    await actionGoalLinksRepository.linkActionToGoal(
      db,
      { actionId, goalId: vm!.goal.id, fromDate },
      { timezone },
    );
    await checkGoalCompletions();
    await refresh();
  }

  async function handleConfirmUnlink() {
    if (!unlinkTarget) return;
    setBusy(true);
    try {
      await actionGoalLinksRepository.unlinkActionFromGoal(
        db,
        { actionId: unlinkTarget.action.id, toDate: today },
        { timezone },
      );
      setUnlinkTarget(null);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveNote(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await goalsRepository.updateNote(db, vm!.goal.id, effectiveNote, {
        timezone,
      });
      setNoteDraft(null);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleAddLink(e: React.FormEvent) {
    e.preventDefault();
    setLinkError(null);
    const trimmedLabel = linkLabel.trim();
    const trimmedUrl = linkUrl.trim();
    if (!trimmedLabel || !trimmedUrl) {
      setLinkError(tVal('required'));
      return;
    }
    if (!/^https?:\/\//i.test(trimmedUrl)) {
      setLinkError(tVal('invalidUrl'));
      return;
    }
    setBusy(true);
    try {
      await goalsRepository.addLink(
        db,
        {
          goal_id: vm!.goal.id,
          label: trimmedLabel,
          url: trimmedUrl,
          position: vm!.links.length,
        },
        { timezone },
      );
      setLinkLabel('');
      setLinkUrl('');
      await refresh();
    } catch {
      setLinkError(tVal('invalidUrl'));
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveLink(linkId: string) {
    await goalsRepository.softDeleteLink(db, linkId, { timezone });
    await refresh();
  }

  async function handleAddStage(name: string, dueOn: ISODate | null) {
    await stageItemsRepository.create(
      db,
      {
        goal_id: vm!.goal.id,
        name,
        due_on: dueOn,
        position: vm!.stages.items.length,
      },
      { timezone },
    );
    await checkGoalCompletions();
    await refresh();
  }

  async function handleMarkStageDone(stageId: string, completedOn: ISODate) {
    await stageItemsRepository.markDone(db, stageId, completedOn, { timezone });
    await checkGoalCompletions();
    await refresh();
  }

  async function handleReopenStage(stageId: string) {
    await stageItemsRepository.reopen(db, stageId, { timezone });
    await refresh();
  }

  async function handleCancelStage(stageId: string, cancelledOn: ISODate) {
    await stageItemsRepository.cancel(db, stageId, cancelledOn, { timezone });
    await checkGoalCompletions();
    await refresh();
  }

  async function handleReorderStages(orderedIds: string[]) {
    await stageItemsRepository.reorder(db, vm!.goal.id, orderedIds, {
      timezone,
    });
    await refresh();
  }

  return (
    <div className="space-y-5" data-testid="goal-detail-screen">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <Link
            href={`/${locale}/goals`}
            className="inline-flex min-h-12 items-center text-xs text-[var(--mut)] hover:text-[var(--txt)]"
          >
            {tCommon('back')}
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1
              data-testid="goal-detail-title"
              className="text-xl font-semibold text-[var(--txt)]"
            >
              {vm.goal.name}
            </h1>
            <span className="rounded-lg border border-[var(--line)] bg-[var(--card)] px-2.5 py-0.5 text-xs text-[var(--mut)]">
              {tMeasure(vm.goal.measure_type)}
            </span>
            {vm.period ? (
              <span className="rounded-lg border border-[var(--line)] bg-[var(--card)] px-2.5 py-0.5 text-xs text-[var(--mut)]">
                {vm.period.name}
              </span>
            ) : null}
            {vm.ratio.isCompleted ? (
              <span
                data-testid="goal-completed-badge"
                className="rounded-lg bg-[var(--acc)] px-2.5 py-0.5 text-xs font-semibold text-[var(--acc-fg)]"
              >
                {tGoals('completedBadge')}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              await goalsRepository.toggleFavorite(db, vm.goal.id, {
                timezone,
              });
              await refresh();
            }}
            aria-label={
              vm.goal.is_favorite
                ? tGoals('favoriteRemove')
                : tGoals('favoriteAdd')
            }
            className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] text-[var(--amber)]"
          >
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill={vm.goal.is_favorite ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden="true"
            >
              <path
                d="M12 3.5 L14.7 9 L20.8 9.9 L16.4 14.2 L17.4 20.2 L12 17.4 L6.6 20.2 L7.6 14.2 L3.2 9.9 L9.3 9 Z"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          <Link
            href={`/${locale}/goals/${vm.goal.id}/edit`}
            data-testid="goal-detail-edit-btn"
            className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] px-4 text-sm font-medium text-[var(--txt)] hover:border-[var(--acc)]"
          >
            {tDetail('editGoalBtn')}
          </Link>
        </div>
      </div>

      {/* §10.1 informational note when deadline extends beyond period end */}
      {vm.periodDeadlineNote.show ? (
        <p className="rounded-xl border border-[var(--line)] bg-[var(--card)] px-4 py-3 text-xs text-[var(--mut)]">
          {tDetail('periodAfterEndNote', {
            duration: renderDurationText(
              vm.periodDeadlineNote.weeksAfterPeriodEnd,
              vm.periodDeadlineNote.remDaysAfterPeriodEnd,
              vm.periodDeadlineNote.daysAfterPeriodEnd,
            ),
          })}
        </p>
      ) : null}

      {/* Four Core Numbers (§5.3 #2, §7.1–§7.5) */}
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {/* 1. Completed Ratio */}
          <div className="rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3.5">
            <p className="text-xs text-[var(--dim)]">{tDetail('ratioLabel')}</p>
            {vm.ratio.status === 'no_united_children' ? (
              <p
                data-testid="goal-detail-ratio-value"
                className="mt-1 text-sm font-semibold text-[var(--mut)]"
              >
                {tGoals('noUnitedChildren')}
              </p>
            ) : vm.ratio.status === 'no_calculable_stages' ? (
              <p
                data-testid="goal-detail-ratio-value"
                className="mt-1 text-sm font-semibold text-[var(--mut)]"
              >
                {tGoals('noCalculableStages')}
              </p>
            ) : (
              <>
                <p
                  data-testid="goal-detail-ratio-value"
                  className="num-iso mt-1 text-2xl font-semibold text-[var(--txt)]"
                >
                  {formatPercent(vm.ratio.pct ?? 0)}
                </p>
                <p className="tabular-nums mt-0.5 text-xs text-[var(--mut)]">
                  {formatQuantityWithUnit(vm.ratio.achievedUser, unit, 2)}
                  {' / '}
                  {formatQuantityWithUnit(vm.ratio.totalUser, unit, 2)}
                </p>
              </>
            )}
          </div>

          {/* 2. Remaining / Exceeded */}
          <div className="rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3.5">
            <p className="text-xs text-[var(--dim)]">
              {tDetail('remainingLabel')}
            </p>
            <p
              data-testid="goal-detail-remaining-value"
              className="mt-1 text-sm font-semibold text-[var(--txt)]"
            >
              {vm.ratio.exceededByUser > 0
                ? tGoals('exceededText', {
                    amount: formatLatinNumber(vm.ratio.exceededByUser, 2),
                    unit,
                  })
                : tGoals('remainingText', {
                    amount: formatLatinNumber(vm.ratio.remainingUser, 2),
                    unit,
                  })}
            </p>
          </div>

          {/* 3. Time Remaining (hidden if no deadline per §7.4) */}
          {vm.timeRemaining.hasDeadline ? (
            <div
              data-testid="goal-detail-time-remaining"
              className="rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3.5"
            >
              <p className="text-xs text-[var(--dim)]">
                {tDetail('timeRemainingLabel')}
              </p>
              <p className="mt-1 text-sm font-semibold text-[var(--txt)]">
                {vm.timeRemaining.isPast
                  ? tGoals('deadlinePassedDays', {
                      text: renderDurationText(
                        vm.timeRemaining.weeks,
                        vm.timeRemaining.days,
                        vm.timeRemaining.absDays,
                      ),
                    })
                  : tGoals('deadlineRemainingDays', {
                      text: renderDurationText(
                        vm.timeRemaining.weeks,
                        vm.timeRemaining.days,
                        vm.timeRemaining.absDays,
                      ),
                    })}
              </p>
              {vm.goal.deadline ? (
                <p className="tabular-nums mt-0.5 text-xs text-[var(--dim)]">
                  {formatLocalDate(vm.goal.deadline, locale)}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        <ProgressBar
          barWidth={vm.ratio.barWidth}
          isEmpty={vm.ratio.isEmptyProgress}
          emptyLabel={tGoals('goalEmptyBar')}
          ariaLabel={vm.goal.name}
        />

        {/* 4. Arrival Rate (§7.5 — hidden when disabled in settings, no deadline, no actions, or done) */}
        {vm.rate.shouldDisplay ? (
          <div
            data-testid="goal-detail-rate-box"
            className="rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3.5"
          >
            <p className="text-xs text-[var(--dim)]">{tDetail('rateLabel')}</p>
            {vm.rate.state === 'nodata' ? (
              <p className="mt-1 text-sm text-[var(--mut)]">
                {tDetail('rateNoData')}
              </p>
            ) : vm.rate.state === 'young' ? (
              <p
                data-testid="goal-rate-young"
                className="mt-1 text-sm text-[var(--mut)]"
              >
                {tDetail('rateYoung', {
                  days: tCommon('daysCount', { count: vm.rate.elapsedDays }),
                })}
              </p>
            ) : vm.rate.state === 'ok' &&
              vm.rate.rateUserUnitsPerDay !== null &&
              vm.rate.etaDate ? (
              <div className="mt-1 space-y-1 text-sm text-[var(--txt)]">
                <p data-testid="goal-rate-ok">
                  {tDetail('rateOk', {
                    rate: formatLatinNumber(vm.rate.rateUserUnitsPerDay, 2),
                    unit,
                    duration: renderDurationText(
                      vm.rate.durationParts.weeks,
                      vm.rate.durationParts.days,
                      vm.rate.durationParts.totalDays,
                    ),
                    eta: formatLocalDate(vm.rate.etaDate, locale),
                  })}
                </p>
                {vm.rate.deadlineDate ? (
                  <p className="text-xs text-[var(--mut)]">
                    {tDetail('rateCompareDates', {
                      eta: formatLocalDate(vm.rate.etaDate, locale),
                      deadline: formatLocalDate(vm.rate.deadlineDate, locale),
                    })}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* Children summary & cards (§7.9) */}
      {vm.childrenCards.length > 0 ? (
        <section
          data-testid="goal-children-section"
          className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 space-y-3"
        >
          {vm.childrenSummary.show ? (
            <div className="space-y-1">
              <p className="text-sm font-medium text-[var(--txt)]">
                {tGoals('childrenTargetSummary', {
                  sum: formatLatinNumber(
                    vm.childrenSummary.childrenTargetSumUser,
                    2,
                  ),
                  parent: formatLatinNumber(
                    vm.childrenSummary.parentTargetUser,
                    2,
                  ),
                  unit,
                })}
              </p>
              {vm.childrenSummary.excludedCount > 0 ? (
                <p className="text-xs text-[var(--dim)]">
                  {tGoals('excludedChildrenNote', {
                    count: vm.childrenSummary.excludedCount,
                  })}
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="space-y-2.5">
            {vm.childrenCards.map((child) => (
              <GoalCard key={child.goal.id} card={child} locale={locale} />
            ))}
          </div>
        </section>
      ) : null}

      {/* Embedded Stages Manager (strictly for measure_type === 'stages' per §4.3, ADR-01) */}
      {vm.goal.measure_type === 'stages' ? (
        <StagesManager
          stages={vm.stages.items}
          today={today}
          locale={locale}
          onAddStage={handleAddStage}
          onMarkDone={handleMarkStageDone}
          onReopen={handleReopenStage}
          onCancelStage={handleCancelStage}
          onReorder={handleReorderStages}
        />
      ) : null}

      {/* Linked Actions (§5.3 #4) */}
      <section
        data-testid="goal-linked-actions-section"
        className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[var(--txt)]">
            {tDetail('linkedActionsTitle')}
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            {vm.goal.status === 'active' ? (
              <button
                type="button"
                onClick={() => setLinkSheetOpen(true)}
                data-testid="goal-detail-link-action-btn"
                className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 text-xs font-medium text-[var(--txt)] hover:border-[var(--acc)]"
              >
                {tDetail('linkActionBtn')}
              </button>
            ) : null}

            <Link
              href={`/${locale}/habits/new?goalId=${vm.goal.id}`}
              data-testid="goal-detail-add-action-btn"
              className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--acc)] px-4 text-xs font-semibold text-[var(--acc-fg)]"
            >
              {tDetail('addActionBtn')}
            </Link>
          </div>
        </div>

        {vm.linkedActions.length === 0 ? (
          <p className="text-sm text-[var(--mut)]">
            {tDetail('noActionsYet')}
          </p>
        ) : (
          <ul className="space-y-2.5">
            {vm.linkedActions.map((item) => (
              <li
                key={item.action.id}
                data-testid={`goal-linked-action-${item.action.id}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[var(--txt)]">
                    {item.action.name}
                  </p>
                  <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--mut)]">
                    <span className="tabular-nums">
                      {tDetail('weeklyQuotaInfo', {
                        target: formatLatinNumber(item.weeklyTargetUser, 2),
                        unit: item.action.unit,
                        weight: formatLatinNumber(item.weight, 2),
                      })}
                    </span>
                    <span>{tRec(item.action.recurrence)}</span>
                    <span className="tabular-nums text-[var(--txt)]">
                      {tDetail('thisWeekAmount', {
                        amount: formatLatinNumber(item.thisWeekAmountUser, 2),
                        unit: item.action.unit,
                      })}
                    </span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setUnlinkTarget(item)}
                  data-testid={`goal-unlink-btn-${item.action.id}`}
                  className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] px-4 text-xs font-medium text-[var(--amber)] hover:border-[var(--amber)]"
                >
                  {tDetail('unlinkBtn')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Last 10 logged days (§5.3 #7) */}
      <section
        data-testid="goal-recent-days-section"
        className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 space-y-3"
      >
        <h2 className="text-base font-semibold text-[var(--txt)]">
          {tDetail('recentDaysTitle')}
        </h2>

        {vm.recentDays.length === 0 ? (
          <p className="text-sm text-[var(--mut)]">
            {tDetail('recentDaysEmpty')}
          </p>
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {vm.recentDays.map((day) => (
              <li
                key={day.date}
                className="flex items-center justify-between py-2 text-sm"
              >
                <span className="text-[var(--mut)]">
                  {formatShortDate(day.date, locale)}
                </span>
                <span className="tabular-nums font-semibold text-[var(--txt)]">
                  {formatQuantityWithUnit(day.quantityUser, unit, 2)}
                </span>
              </li>
            ))}
          </ul>
        )}

        <p className="border-t border-[var(--line)] pt-3 text-xs text-[var(--mut)]">
          {tDetail('totalLoggedLabel')}{' '}
          <strong className="tabular-nums font-semibold text-[var(--txt)]">
            {formatQuantityWithUnit(vm.totalLoggedUser, unit, 2)}
          </strong>
        </p>
      </section>

      {/* Status Actions (§3.2, §5.3 #8) */}
      <section
        data-testid="goal-status-actions"
        className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 space-y-3"
      >
        <h2 className="text-base font-semibold text-[var(--txt)]">
          {tDetail('statusActionsTitle')}
        </h2>

        <div className="flex flex-wrap gap-2">
          {vm.goal.status === 'active' ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => setPauseOpen(true)}
                data-testid="goal-pause-btn"
                className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 text-xs font-medium text-[var(--txt)] hover:border-[var(--amber)]"
              >
                {tDetail('pauseBtn')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleArchive()}
                data-testid="goal-archive-btn"
                className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 text-xs font-medium text-[var(--txt)]"
              >
                {tDetail('archiveBtn')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleAbandon()}
                data-testid="goal-abandon-btn"
                className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 text-xs font-medium text-[var(--mut)]"
              >
                {tDetail('abandonBtn')}
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleReactivate()}
              data-testid="goal-reactivate-btn"
              className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--acc)] px-5 text-xs font-semibold text-[var(--acc-fg)]"
            >
              {tGoals('reactivateButton')}
            </button>
          )}

          {!vm.hasProtectedHistory ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setDeleteDialogOpen(true)}
              data-testid="goal-delete-btn"
              className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 text-xs font-medium text-[var(--amber)]"
            >
              {tDetail('deleteGoalBtn')}
            </button>
          ) : null}
        </div>

        {vm.hasProtectedHistory ? (
          <p className="text-xs text-[var(--dim)]">
            {tDetail('deleteBlockedHint')}
          </p>
        ) : null}
      </section>

      {/* Notes & Links (§5.3 #9) */}
      <section
        data-testid="goal-notes-links-section"
        className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 space-y-4"
      >
        <h2 className="text-base font-semibold text-[var(--txt)]">
          {tDetail('notesLinksTitle')}
        </h2>

        <form onSubmit={(e) => void handleSaveNote(e)} className="space-y-2">
          <textarea
            rows={3}
            maxLength={500}
            value={effectiveNote}
            onChange={(e) => setNoteDraft(e.target.value)}
            placeholder={tDetail('notePlaceholder')}
            data-testid="goal-note-textarea"
            className="w-full rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3 text-sm text-[var(--txt)] placeholder:text-[var(--dim)]"
          />
          <button
            type="submit"
            disabled={busy}
            data-testid="goal-note-save-btn"
            className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 text-xs font-medium text-[var(--txt)] hover:border-[var(--acc)]"
          >
            {tDetail('saveNote')}
          </button>
        </form>

        <div className="border-t border-[var(--line)] pt-4 space-y-3">
          <h3 className="text-xs font-semibold text-[var(--mut)]">
            {tDetail('addLinkTitle')}
          </h3>

          {vm.links.length > 0 ? (
            <ul className="space-y-2" data-testid="goal-links-list">
              {vm.links.map((lnk) => (
                <li
                  key={lnk.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 py-2.5"
                >
                  <a
                    href={lnk.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-w-0 flex-1 truncate text-sm text-[var(--acc)] underline"
                  >
                    {lnk.label}
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleRemoveLink(lnk.id)}
                    className="inline-flex min-h-12 items-center px-3 text-xs text-[var(--mut)] hover:text-[var(--amber)]"
                  >
                    {tDetail('removeLinkBtn')}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          <form
            onSubmit={(e) => void handleAddLink(e)}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <input
              type="text"
              value={linkLabel}
              onChange={(e) => setLinkLabel(e.target.value)}
              maxLength={80}
              placeholder={tDetail('linkLabelPlaceholder')}
              aria-label={tDetail('linkLabelPlaceholder')}
              data-testid="goal-link-label-input"
              className="min-h-12 flex-1 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-sm text-[var(--txt)] placeholder:text-[var(--dim)]"
            />
            <input
              type="url"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder={tDetail('linkUrlPlaceholder')}
              aria-label={tDetail('linkUrlPlaceholder')}
              data-testid="goal-link-url-input"
              className="num-iso min-h-12 flex-1 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-sm text-[var(--txt)] placeholder:text-[var(--dim)]"
            />
            <button
              type="submit"
              disabled={busy}
              data-testid="goal-link-add-btn"
              className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--acc)] px-4 text-xs font-semibold text-[var(--acc-fg)]"
            >
              {tDetail('addLinkBtn')}
            </button>
          </form>

          {linkError ? (
            <p role="alert" className="text-xs text-[var(--amber)]">
              {linkError}
            </p>
          ) : null}
        </div>
      </section>

      {/* Read-only Change History (§5.3 #10) */}
      <section
        data-testid="goal-changes-section"
        className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 space-y-3"
      >
        <h2 className="text-base font-semibold text-[var(--txt)]">
          {tDetail('changesTitle')}
        </h2>

        {vm.changes.length === 0 ? (
          <p className="text-sm text-[var(--mut)]">{tDetail('changesEmpty')}</p>
        ) : (
          <ul className="divide-y divide-[var(--line)] text-xs">
            {vm.changes.map((ch) => (
              <li
                key={ch.id}
                data-testid={`goal-change-row-${ch.field}`}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div className="space-y-0.5">
                  <span className="font-semibold text-[var(--txt)]">
                    {KNOWN_CHANGE_FIELDS.has(ch.field)
                      ? tDetail(`changeField.${ch.field}`)
                      : ch.field}
                  </span>
                  <p className="tabular-nums text-[var(--mut)]">
                    {ch.old_value ?? tCommon('none')}
                    {' → '}
                    {ch.new_value ?? tCommon('none')}
                  </p>
                </div>
                <span className="tabular-nums text-[var(--dim)]">
                  {formatLocalDateTime(ch.changed_at, locale, timezone)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Sheets & Confirmations (never nested) */}
      <GoalPauseSheet
        key={`pause-${pauseOpen ? 'open' : 'closed'}`}
        open={pauseOpen}
        goal={vm.goal}
        today={today}
        onConfirm={handlePauseConfirm}
        onClose={() => setPauseOpen(false)}
      />

      <LinkActionSheet
        key={`link-${linkSheetOpen ? 'open' : 'closed'}`}
        mode="from-goal"
        open={linkSheetOpen}
        locale={locale}
        today={today}
        goal={vm.goal}
        eligibleActions={vm.eligibleActionsToLink.map((item) => ({
          action: item.action,
          firstLogDate: item.firstLogDate,
        }))}
        onConfirm={handleLinkFromGoal}
        onClose={() => setLinkSheetOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(unlinkTarget)}
        testId="unlink-confirm-dialog"
        title={tDetail('unlinkConfirmTitle')}
        description={
          unlinkTarget
            ? unlinkTarget.unlinkPreview.willDrop
              ? tDetail('unlinkImpactDrop', {
                  from: formatLatinNumber(
                    unlinkTarget.unlinkPreview.currentPct,
                    0,
                  ),
                  to: formatLatinNumber(
                    unlinkTarget.unlinkPreview.afterUnlinkPct,
                    0,
                  ),
                })
              : tDetail('unlinkImpactKeep', {
                  from: formatLatinNumber(
                    unlinkTarget.unlinkPreview.currentPct,
                    0,
                  ),
                })
            : ''
        }
        confirmLabel={tDetail('unlinkConfirmAction')}
        busy={busy}
        onConfirm={() => void handleConfirmUnlink()}
        onCancel={() => setUnlinkTarget(null)}
      />

      <ConfirmDialog
        open={deleteDialogOpen}
        testId="delete-goal-confirm-dialog"
        title={tDetail('deleteGoalBtn')}
        description={vm.goal.name}
        confirmLabel={tDetail('deleteGoalBtn')}
        busy={busy}
        onConfirm={() => void handleDeleteGoal()}
        onCancel={() => setDeleteDialogOpen(false)}
      />
    </div>
  );
}
