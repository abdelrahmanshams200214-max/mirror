'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { LinkActionSheet } from '@/components/goals/link-action-sheet';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorRetryCard, PageSkeleton } from '@/components/ui/skeleton-blocks';
import type { ISODate } from '@/lib/calc/date';
import {
  actionGoalLinksRepository,
  actionsRepository,
  dayMarksRepository,
} from '@/lib/data/repositories';
import { parseLocalizedNumber } from '@/lib/data/validators';
import {
  buildHabitsListViewModel,
  moveIdInList,
  parseUserQuantityToCanonical,
  reorderIdList,
  type HabitListItemVM,
  type HabitsFilterMode,
} from '@/lib/data/view-models';
import {
  formatLatinNumber,
  formatShortDate,
} from '@/lib/i18n/format';
import type { ExceptionReason } from '@/lib/supabase/types';

const FILTER_MODES: readonly HabitsFilterMode[] = [
  'all',
  'linked',
  'standalone',
  'paused',
  'archived',
] as const;

const EXCEPTION_REASONS: readonly ExceptionReason[] = [
  'travel',
  'illness',
  'busy',
  'other',
] as const;

export function HabitsListView() {
  const tHabits = useTranslations('habits');
  const tGoals = useTranslations('goals');
  const tDetail = useTranslations('goals.detail');
  const tToday = useTranslations('today');
  const tRec = useTranslations('recurrence');
  const tReasons = useTranslations('reasons');
  const tCommon = useTranslations('common');
  const tVal = useTranslations('validation');

  const { db, locale, state, loading, error, refresh } = useMirrorData();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<HabitsFilterMode>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [targetDraft, setTargetDraft] = useState('');
  const [weightDraft, setWeightDraft] = useState('');
  const [pauseUntilDraft, setPauseUntilDraft] = useState('');
  const [excFrom, setExcFrom] = useState('');
  const [excTo, setExcTo] = useState('');
  const [excReason, setExcReason] = useState<ExceptionReason>('busy');
  const [excNote, setExcNote] = useState('');
  const [inlineError, setInlineError] = useState<string | null>(null);

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [linkingItem, setLinkingItem] = useState<HabitListItemVM | null>(null);
  const [unlinkingItem, setUnlinkingItem] = useState<HabitListItemVM | null>(
    null,
  );
  const [deletingItem, setDeletingItem] = useState<HabitListItemVM | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  const vm = useMemo(() => {
    if (!state) return null;
    return buildHabitsListViewModel(state.ctx, { search, filter });
  }, [state, search, filter]);

  if (loading) return <PageSkeleton />;
  if (error || !state || !vm) {
    return <ErrorRetryCard onRetry={() => void refresh()} />;
  }

  const timezone = state.ctx.timezone;
  const today = state.ctx.today;
  const visibleIds = vm.items.map((item) => item.action.id);

  function toggleExpand(item: HabitListItemVM) {
    if (expandedId === item.action.id) {
      setExpandedId(null);
      setInlineError(null);
      return;
    }
    setExpandedId(item.action.id);
    setTargetDraft(formatLatinNumber(item.weeklyTargetUser, 4));
    setWeightDraft(formatLatinNumber(item.weight, 2));
    setPauseUntilDraft(item.action.paused_until ?? '');
    setExcFrom(today);
    setExcTo(today);
    setExcNote('');
    setInlineError(null);
  }

  async function handleReorder(nextIds: string[]) {
    setBusy(true);
    try {
      await actionsRepository.updateOrder(db, nextIds, { timezone });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveTargetWeight(item: HabitListItemVM) {
    setInlineError(null);
    const canonTarget = parseUserQuantityToCanonical(
      targetDraft,
      item.action.measure_type,
      item.action.unit_key,
      item.action.unit,
    );
    if (canonTarget === null || canonTarget <= 0) {
      setInlineError(tVal('positiveNumber'));
      return;
    }
    const weightNum = parseLocalizedNumber(weightDraft);
    if (Number.isNaN(weightNum) || weightNum < 0 || weightNum > 100) {
      setInlineError(tVal('weightRange'));
      return;
    }
    setBusy(true);
    try {
      await actionsRepository.updateDetails(
        db,
        item.action.id,
        {
          weekly_target: canonTarget,
          points_weight: weightNum,
        },
        { timezone },
      );
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleAddException(item: HabitListItemVM) {
    setInlineError(null);
    if (!excFrom || !excTo || excTo < excFrom) {
      setInlineError(tVal('endAfterStart'));
      return;
    }
    setBusy(true);
    try {
      await dayMarksRepository.createException(
        db,
        {
          action_id: item.action.id,
          from_date: excFrom,
          to_date: excTo,
          reason: excReason,
          note: excNote.trim() || null,
        },
        { timezone },
      );
      setExcNote('');
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmUnlink() {
    if (!unlinkingItem) return;
    setBusy(true);
    try {
      await actionGoalLinksRepository.unlinkActionFromGoal(
        db,
        { actionId: unlinkingItem.action.id, toDate: today },
        { timezone },
      );
      setUnlinkingItem(null);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingItem) return;
    setBusy(true);
    try {
      await actionsRepository.softDelete(db, deletingItem.action.id, {
        timezone,
      });
      setDeletingItem(null);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  function filterLabel(mode: HabitsFilterMode): string {
    switch (mode) {
      case 'all':
        return tHabits('filterAll');
      case 'linked':
        return tHabits('filterLinked');
      case 'standalone':
        return tHabits('filterStandalone');
      case 'paused':
        return tHabits('filterPaused');
      case 'archived':
        return tHabits('filterArchived');
    }
  }

  return (
    <div className="space-y-5" data-testid="habits-screen">
      {/* Header + fixed New Action button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold text-[var(--txt)]">
          {tHabits('title')}
        </h1>
        <Link
          href={`/${locale}/habits/new`}
          data-testid="habits-new-btn"
          className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--acc)] px-5 text-sm font-semibold text-[var(--acc-fg)] hover:opacity-90"
        >
          {tHabits('newHabit')}
        </Link>
      </div>

      {/* Search & filter pills (§5.9) */}
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-3.5 space-y-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={tHabits('searchPlaceholder')}
          aria-label={tHabits('searchLabel')}
          data-testid="habits-search-input"
          className="min-h-12 w-full rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)]"
        />

        <div className="flex flex-wrap gap-2">
          {FILTER_MODES.map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setFilter(mode)}
              data-testid={`habits-filter-${mode}`}
              className={
                filter === mode
                  ? 'min-h-12 rounded-xl bg-[var(--acc)] px-3.5 text-xs font-semibold text-[var(--acc-fg)]'
                  : 'min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-xs text-[var(--txt)]'
              }
            >
              <span>{filterLabel(mode)}</span>{' '}
              <span className="num-iso opacity-80">
                ({formatLatinNumber(vm.countsByFilter[mode], 0)})
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Unified actions list */}
      {vm.items.length === 0 ? (
        <EmptyState
          testId="habits-empty-state"
          message={tHabits('emptyTitle')}
          primaryAction={{
            label: tHabits('emptyAction'),
            href: `/${locale}/habits/new`,
          }}
        />
      ) : (
        <ol className="space-y-3" data-testid="habits-list">
          {vm.items.map((item, idx) => {
            const isExpanded = expandedId === item.action.id;
            return (
              <li
                key={item.action.id}
                draggable
                onDragStart={() => setDraggingId(item.action.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (draggingId && draggingId !== item.action.id) {
                    const nextOrder = moveIdInList(
                      visibleIds,
                      draggingId,
                      item.action.id,
                    );
                    void handleReorder(nextOrder);
                  }
                  setDraggingId(null);
                }}
                data-testid={`habits-row-${item.action.id}`}
                data-habit-name={item.action.name}
                className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => toggleExpand(item)}
                    aria-expanded={isExpanded}
                    data-testid={`habits-toggle-${item.action.id}`}
                    className="min-w-0 flex-1 text-start"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-semibold text-[var(--txt)]">
                        {item.action.name}
                      </span>

                      {item.goalName ? (
                        <span className="rounded-lg border border-[var(--acc)] bg-[var(--card2)] px-2 py-0.5 text-xs text-[var(--acc)]">
                          {item.goalName}
                        </span>
                      ) : (
                        <span className="rounded-lg border border-[var(--line)] bg-[var(--card2)] px-2 py-0.5 text-xs text-[var(--mut)]">
                          {tHabits('standaloneBadge')}
                        </span>
                      )}

                      {item.action.is_paused ? (
                        <span className="rounded-lg border border-[var(--amber)] bg-[var(--card2)] px-2 py-0.5 text-xs text-[var(--amber)]">
                          {tHabits('pausedBadge')}
                        </span>
                      ) : null}

                      {item.action.is_archived ? (
                        <span className="rounded-lg border border-[var(--line)] bg-[var(--card2)] px-2 py-0.5 text-xs text-[var(--dim)]">
                          {tHabits('archivedBadge')}
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--mut)]">
                      <span className="tabular-nums">
                        {tHabits('weeklyTargetInfo', {
                          target: formatLatinNumber(item.weeklyTargetUser, 2),
                          unit: item.action.unit,
                        })}
                      </span>
                      <span>{tRec(item.action.recurrence)}</span>
                      <span className="num-iso">
                        {tToday('weightBadge', {
                          weight: formatLatinNumber(item.weight, 2),
                        })}
                      </span>
                      <span className="tabular-nums text-[var(--txt)]">
                        {tHabits('thisWeekInfo', {
                          amount: formatLatinNumber(item.thisWeekAmountUser, 2),
                          unit: item.action.unit,
                        })}
                      </span>
                    </div>
                  </button>

                  {/* WCAG 2.5.7 reorder buttons */}
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy || !item.canMoveUp}
                      onClick={() =>
                        void handleReorder(reorderIdList(visibleIds, idx, 'up'))
                      }
                      aria-label={tCommon('moveUp')}
                      data-testid={`habits-move-up-${item.action.id}`}
                      className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] text-[var(--txt)] disabled:opacity-35"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        width="16"
                        height="16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        aria-hidden="true"
                      >
                        <path
                          d="M12 19 V5 M6 11 L12 5 L18 11"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>

                    <button
                      type="button"
                      disabled={busy || !item.canMoveDown}
                      onClick={() =>
                        void handleReorder(
                          reorderIdList(visibleIds, idx, 'down'),
                        )
                      }
                      aria-label={tCommon('moveDown')}
                      data-testid={`habits-move-down-${item.action.id}`}
                      className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] text-[var(--txt)] disabled:opacity-35"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        width="16"
                        height="16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        aria-hidden="true"
                      >
                        <path
                          d="M12 5 V19 M6 13 L12 19 L18 13"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                  </div>
                </div>

                {/* Inline options drawer (§5.9) */}
                {isExpanded ? (
                  <div
                    data-testid={`habits-inline-panel-${item.action.id}`}
                    className="mt-4 space-y-4 border-t border-[var(--line)] pt-4"
                  >
                    {/* Quick quota & weight update -> writes dated action_targets row for today */}
                    <div className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3.5">
                      <p className="text-xs font-medium text-[var(--mut)]">
                        {tHabits('quickEditTitle')}
                      </p>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <label className="flex flex-col gap-1 text-xs text-[var(--mut)]">
                          <span>
                            {tHabits('weeklyTargetLabel', {
                              unit: item.action.unit,
                            })}
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={targetDraft}
                            onChange={(e) => setTargetDraft(e.target.value)}
                            data-testid={`habits-target-input-${item.action.id}`}
                            className="num-iso min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-sm text-[var(--txt)]"
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-xs text-[var(--mut)]">
                          <span>{tHabits('weightLabel')}</span>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={weightDraft}
                            onChange={(e) => setWeightDraft(e.target.value)}
                            data-testid={`habits-weight-input-${item.action.id}`}
                            className="num-iso min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-sm text-[var(--txt)]"
                          />
                        </label>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSaveTargetWeight(item)}
                        data-testid={`habits-save-target-btn-${item.action.id}`}
                        className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--acc)] px-4 text-xs font-semibold text-[var(--acc-fg)]"
                      >
                        {tHabits('saveTargetBtn')}
                      </button>
                    </div>

                    {/* Action lifecycle controls: pause, archive, link/unlink, edit, delete */}
                    <div className="flex flex-wrap items-center gap-2">
                      {!item.action.is_paused ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="date"
                            value={pauseUntilDraft}
                            onChange={(e) => setPauseUntilDraft(e.target.value)}
                            aria-label={tHabits('pauseUntilPlaceholder')}
                            className="num-iso min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-xs text-[var(--txt)]"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              await actionsRepository.setPaused(
                                db,
                                item.action.id,
                                true,
                                pauseUntilDraft || null,
                                { timezone },
                              );
                              await refresh();
                            }}
                            data-testid={`habits-pause-btn-${item.action.id}`}
                            className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 text-xs font-medium text-[var(--amber)]"
                          >
                            {tHabits('pauseActionBtn')}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            await actionsRepository.setPaused(
                              db,
                              item.action.id,
                              false,
                              null,
                              { timezone },
                            );
                            await refresh();
                          }}
                          data-testid={`habits-resume-btn-${item.action.id}`}
                          className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--acc)] px-4 text-xs font-semibold text-[var(--acc-fg)]"
                        >
                          {tHabits('resumeActionBtn')}
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          await actionsRepository.setArchived(
                            db,
                            item.action.id,
                            !item.action.is_archived,
                            { timezone },
                          );
                          await refresh();
                        }}
                        data-testid={`habits-archive-btn-${item.action.id}`}
                        className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 text-xs text-[var(--txt)]"
                      >
                        {item.action.is_archived
                          ? tHabits('unarchiveActionBtn')
                          : tHabits('archiveActionBtn')}
                      </button>

                      {item.goalId ? (
                        <button
                          type="button"
                          onClick={() => setUnlinkingItem(item)}
                          data-testid={`habits-unlink-btn-${item.action.id}`}
                          className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 text-xs text-[var(--amber)]"
                        >
                          {tDetail('unlinkBtn')}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setLinkingItem(item)}
                          data-testid={`habits-link-btn-${item.action.id}`}
                          className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 text-xs text-[var(--acc)]"
                        >
                          {tGoals('linkToGoalButton')}
                        </button>
                      )}

                      <Link
                        href={`/${locale}/habits/${item.action.id}/edit`}
                        data-testid={`habits-edit-link-${item.action.id}`}
                        className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 text-xs text-[var(--txt)]"
                      >
                        {tHabits('openFullEdit')}
                      </Link>

                      {!item.hasLogs ? (
                        <button
                          type="button"
                          onClick={() => setDeletingItem(item)}
                          data-testid={`habits-delete-btn-${item.action.id}`}
                          className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 text-xs text-[var(--amber)]"
                        >
                          {tHabits('deleteActionBtn')}
                        </button>
                      ) : null}
                    </div>

                    {item.hasLogs ? (
                      <p
                        data-testid={`habits-delete-blocked-${item.action.id}`}
                        className="text-xs text-[var(--dim)]"
                      >
                        {tHabits('deleteBlockedHint')}
                      </p>
                    ) : null}

                    {/* Exceptions management */}
                    <div className="space-y-2 rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3.5">
                      <p className="text-xs font-semibold text-[var(--mut)]">
                        {tHabits('exceptionsTitle')}
                      </p>
                      {item.exceptions.length === 0 ? (
                        <p className="text-xs text-[var(--dim)]">
                          {tHabits('noExceptions')}
                        </p>
                      ) : (
                        <ul className="space-y-1.5 text-xs">
                          {item.exceptions.map((ex) => (
                            <li
                              key={ex.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-2"
                            >
                              <span className="text-[var(--txt)]">
                                {formatShortDate(ex.from_date, locale)}
                                {' — '}
                                {formatShortDate(ex.to_date, locale)}
                                {' · '}
                                {tReasons(ex.reason)}
                              </span>
                              <button
                                type="button"
                                onClick={async () => {
                                  await dayMarksRepository.softDeleteException(
                                    db,
                                    ex.id,
                                    { timezone },
                                  );
                                  await refresh();
                                }}
                                className="inline-flex min-h-10 items-center px-2 text-xs text-[var(--amber)]"
                              >
                                {tToday('removeException')}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}

                      <div className="grid grid-cols-1 gap-2 pt-2 sm:grid-cols-4">
                        <input
                          type="date"
                          value={excFrom}
                          onChange={(e) => setExcFrom(e.target.value)}
                          aria-label={tToday('exceptionFromLabel')}
                          className="num-iso min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card)] px-2.5 text-xs text-[var(--txt)]"
                        />
                        <input
                          type="date"
                          value={excTo}
                          onChange={(e) => setExcTo(e.target.value)}
                          aria-label={tToday('exceptionToLabel')}
                          className="num-iso min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card)] px-2.5 text-xs text-[var(--txt)]"
                        />
                        <select
                          value={excReason}
                          onChange={(e) =>
                            setExcReason(e.target.value as ExceptionReason)
                          }
                          aria-label={tToday('exceptionReasonLabel')}
                          className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card)] px-2.5 text-xs text-[var(--txt)]"
                        >
                          {EXCEPTION_REASONS.map((r) => (
                            <option key={r} value={r}>
                              {tReasons(r)}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleAddException(item)}
                          className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--acc)] bg-[var(--card)] px-3 text-xs font-medium text-[var(--acc)]"
                        >
                          {tHabits('addExceptionBtn')}
                        </button>
                      </div>
                    </div>

                    {inlineError ? (
                      <p role="alert" className="text-xs text-[var(--amber)]">
                        {inlineError}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}

      {linkingItem ? (
        <LinkActionSheet
          key={linkingItem.action.id}
          mode="from-action"
          open={true}
          locale={locale}
          today={today}
          action={linkingItem.action}
          firstLogDate={linkingItem.firstLogDate}
          eligibleGoals={linkingItem.eligibleGoals}
          onConfirm={async (goalId: string, fromDate: ISODate) => {
            await actionGoalLinksRepository.linkActionToGoal(
              db,
              { actionId: linkingItem.action.id, goalId, fromDate },
              { timezone },
            );
            await refresh();
          }}
          onClose={() => setLinkingItem(null)}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(unlinkingItem)}
        testId="habits-unlink-confirm"
        title={tDetail('unlinkConfirmTitle')}
        description={
          unlinkingItem?.unlinkPreview
            ? unlinkingItem.unlinkPreview.willDrop
              ? tDetail('unlinkImpactDrop', {
                  from: formatLatinNumber(
                    unlinkingItem.unlinkPreview.currentPct,
                    0,
                  ),
                  to: formatLatinNumber(
                    unlinkingItem.unlinkPreview.afterUnlinkPct,
                    0,
                  ),
                })
              : tDetail('unlinkImpactKeep', {
                  from: formatLatinNumber(
                    unlinkingItem.unlinkPreview.currentPct,
                    0,
                  ),
                })
            : ''
        }
        confirmLabel={tDetail('unlinkConfirmAction')}
        busy={busy}
        onConfirm={() => void handleConfirmUnlink()}
        onCancel={() => setUnlinkingItem(null)}
      />

      <ConfirmDialog
        open={Boolean(deletingItem)}
        testId="habits-delete-confirm"
        title={tHabits('deleteActionBtn')}
        description={deletingItem?.action.name ?? ''}
        confirmLabel={tHabits('deleteActionBtn')}
        busy={busy}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeletingItem(null)}
      />
    </div>
  );
}
