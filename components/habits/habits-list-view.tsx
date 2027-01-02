'use client';

import Link from 'next/link';
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  Bookmark,
  CalendarPlus,
  Link2,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { LinkActionSheet } from '@/components/goals/link-action-sheet';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { Badge } from '@/components/ui/badge';
import { habitEditHref } from '@/lib/platform/routes';
import { Button, buttonVariants } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DatePreviewHint } from '@/components/ui/date-preview-hint';
import { EmptyState } from '@/components/ui/empty-state';
import { SegmentedPills } from '@/components/ui/segmented-pills';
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
  computeWeeklyPointsPreview,
  moveIdInList,
  parseLocalizedInteger,
  parseUserQuantityToCanonical,
  reorderIdList,
  type HabitListItemVM,
  type HabitsFilterMode,
} from '@/lib/data/view-models';
import { buildManageNegativesViewModel } from '@/lib/data/negatives-view-models';
import {
  formatLatinNumber,
  formatPercent,
  formatShortDate,
} from '@/lib/i18n/format';
import type { ExceptionReason, RecurrenceType } from '@/lib/supabase/types';
import { cn } from '@/lib/utils';
import { NegativeHabitsSection } from './negative-habits-section';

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

const RECURRENCE_TYPES: readonly RecurrenceType[] = [
  'daily',
  'weekly_count',
  'specific_days',
  'interval_days',
] as const;

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

const INPUT_CLS =
  'min-h-12 w-full min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)] transition-colors focus-visible:border-[var(--acc)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]/30 disabled:opacity-50';

export function HabitsListView() {
  const tHabits = useTranslations('habits');
  const tGoals = useTranslations('goals');
  const tDetail = useTranslations('goals.detail');
  const tToday = useTranslations('today');
  const tRec = useTranslations('recurrence');
  const tWeekdays = useTranslations('weekdaysShort');
  const tReasons = useTranslations('reasons');
  const tCommon = useTranslations('common');
  const tVal = useTranslations('validation');
  const tForm = useTranslations('habits.form');

  const { db, locale, state, loading, error, refresh } = useMirrorData();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<HabitsFilterMode>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [targetDraft, setTargetDraft] = useState('');
  const [weightDraft, setWeightDraft] = useState('');
  const [recurrenceDraft, setRecurrenceDraft] = useState<RecurrenceType>('daily');
  const [daysOfWeekDraft, setDaysOfWeekDraft] = useState<number[]>([]);
  const [timesPerWeekDraft, setTimesPerWeekDraft] = useState('3');
  const [intervalDaysDraft, setIntervalDaysDraft] = useState('2');
  const [intervalAnchorDraft, setIntervalAnchorDraft] = useState('');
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

  const negativesVm = useMemo(() => {
    if (!state) return null;
    return buildManageNegativesViewModel(state.ctx);
  }, [state]);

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
    setRecurrenceDraft(item.action.recurrence);
    setDaysOfWeekDraft(
      item.action.days_of_week ? [...item.action.days_of_week] : [],
    );
    setTimesPerWeekDraft(
      formatLatinNumber(item.action.times_per_week ?? 3, 0),
    );
    setIntervalDaysDraft(formatLatinNumber(item.action.interval_days ?? 2, 0));
    setIntervalAnchorDraft(item.action.interval_anchor ?? today);
    setPauseUntilDraft(item.action.paused_until ?? '');
    setExcFrom(today);
    setExcTo(today);
    setExcNote('');
    setInlineError(null);
  }

  function toggleDraftDay(dayIdx: number) {
    setDaysOfWeekDraft((prev) =>
      prev.includes(dayIdx)
        ? prev.filter((d) => d !== dayIdx)
        : [...prev, dayIdx].sort((a, b) => a - b),
    );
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
    if (
      recurrenceDraft === 'specific_days' &&
      daysOfWeekDraft.length === 0
    ) {
      setInlineError(tVal('selectAtLeastOneDay'));
      return;
    }
    const parsedTimes = parseLocalizedInteger(timesPerWeekDraft);
    if (
      recurrenceDraft === 'weekly_count' &&
      (parsedTimes === null || parsedTimes < 1 || parsedTimes > 7)
    ) {
      setInlineError(tVal('timesPerWeekRange'));
      return;
    }
    const parsedInterval = parseLocalizedInteger(intervalDaysDraft);
    if (
      recurrenceDraft === 'interval_days' &&
      (parsedInterval === null || parsedInterval < 2 || parsedInterval > 365)
    ) {
      setInlineError(tVal('intervalDaysRange'));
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
          recurrence: recurrenceDraft,
          days_of_week:
            recurrenceDraft === 'specific_days' ? daysOfWeekDraft : null,
          times_per_week:
            recurrenceDraft === 'weekly_count' ? parsedTimes : null,
          interval_days:
            recurrenceDraft === 'interval_days' ? parsedInterval : null,
          interval_anchor:
            recurrenceDraft === 'interval_days'
              ? intervalAnchorDraft.trim() || today
              : null,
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

  const hasActionTemplates = state.templates.some(
    (tmpl) => tmpl.kind === 'action' && tmpl.deleted_at === null,
  );

  const parsedDraftTarget = parseLocalizedNumber(targetDraft);
  const parsedDraftWeight = parseLocalizedNumber(weightDraft);
  const safeDraftTarget =
    Number.isFinite(parsedDraftTarget) && parsedDraftTarget >= 0
      ? parsedDraftTarget
      : 0;
  const safeDraftWeight =
    Number.isFinite(parsedDraftWeight) && parsedDraftWeight >= 0
      ? parsedDraftWeight
      : 0;
  const draftWeeklyPointsPreview = computeWeeklyPointsPreview(
    safeDraftTarget,
    safeDraftWeight,
  );

  function renderHabitRow(item: HabitListItemVM, showGoalBadge = true) {
    const idx = visibleIds.indexOf(item.action.id);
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
        className="relative min-w-0 px-3.5 py-2.5 sm:px-4 sm:py-3"
      >
        <div className="flex min-w-0 items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => toggleExpand(item)}
            aria-expanded={isExpanded}
            data-testid={`habits-toggle-${item.action.id}`}
            className="min-h-12 min-w-0 flex-1 overflow-hidden rounded-xl py-1 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]"
          >
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="min-w-0 break-words text-sm font-semibold leading-snug text-[var(--txt)] sm:text-base">
                {item.action.name}
              </span>

              {showGoalBadge && item.goalName ? (
                <Badge variant="outline" className="text-[11px]">
                  {item.goalName}
                </Badge>
              ) : null}

              {item.action.is_paused ? (
                <Badge variant="amber" className="text-[11px]">
                  {tHabits('pausedBadge')}
                </Badge>
              ) : null}

              {item.action.is_archived ? (
                <Badge variant="outline" className="text-[11px]">
                  {tHabits('archivedBadge')}
                </Badge>
              ) : null}
            </div>

            <p className="tabular-nums mt-0.5 min-w-0 break-words text-xs leading-snug text-[var(--dim)]">
              {tHabits.rich('habitMetaCompact', {
                target: formatLatinNumber(item.weeklyTargetUser, 2),
                unit: item.action.unit,
                weight: formatLatinNumber(item.weight, 2),
                bdi: (chunks) => <bdi>{chunks}</bdi>,
              })}
              {' · '}
              {tRec(item.action.recurrence)}
            </p>
          </button>

          {/* WCAG 2.5.7 quiet reorder controls */}
          <div className="flex shrink-0 items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              disabled={busy || !item.canMoveUp}
              onClick={() =>
                void handleReorder(reorderIdList(visibleIds, idx, 'up'))
              }
              aria-label={tCommon('moveUp')}
              data-testid={`habits-move-up-${item.action.id}`}
              className="text-[var(--dim)] hover:text-[var(--txt)]"
            >
              <ArrowUp size={15} strokeWidth={1.75} aria-hidden="true" />
            </Button>

            <Button
              variant="ghost"
              size="icon"
              disabled={busy || !item.canMoveDown}
              onClick={() =>
                void handleReorder(reorderIdList(visibleIds, idx, 'down'))
              }
              aria-label={tCommon('moveDown')}
              data-testid={`habits-move-down-${item.action.id}`}
              className="text-[var(--dim)] hover:text-[var(--txt)]"
            >
              <ArrowDown size={15} strokeWidth={1.75} aria-hidden="true" />
            </Button>
          </div>
        </div>

        {/* Inline recessed quick-edit drawer (ADR-22: --card3, grid-cols-2, recurrence pills, points formula) */}
        {isExpanded ? (
          <div
            data-testid={`habits-inline-panel-${item.action.id}`}
            className="mt-3 space-y-4 rounded-2xl border border-[var(--line)] bg-[var(--card3)] p-3.5 sm:p-4"
          >
            {/* Quota, weight & recurrence inline update */}
            <div className="space-y-3">
              <p className="min-w-0 break-words text-xs font-medium text-[var(--mut)]">
                {tHabits('quickEditTitle')}
              </p>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex min-w-0 flex-col gap-1 text-xs text-[var(--mut)]">
                  <span className="min-w-0 break-words">
                    {tHabits.rich('weeklyTargetLabel', {
                      unit: item.action.unit,
                      bdi: (chunks) => <bdi>{chunks}</bdi>,
                    })}
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={targetDraft}
                    onChange={(e) => setTargetDraft(e.target.value)}
                    data-testid={`habits-target-input-${item.action.id}`}
                    className={cn(INPUT_CLS, 'num-iso bg-[var(--card)]')}
                  />
                </label>

                <label className="flex min-w-0 flex-col gap-1 text-xs text-[var(--mut)]">
                  <span className="min-w-0 break-words">
                    {tHabits('weightLabel')}
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={weightDraft}
                    onChange={(e) => setWeightDraft(e.target.value)}
                    data-testid={`habits-weight-input-${item.action.id}`}
                    className={cn(INPUT_CLS, 'num-iso bg-[var(--card)]')}
                  />
                </label>
              </div>

              {/* Live weekly points preview from lib/data/view-models.ts */}
              <p
                data-testid={`habits-points-preview-${item.action.id}`}
                className="tabular-nums min-w-0 break-words rounded-xl border border-[var(--line)] bg-[var(--card)]/70 px-3 py-2 text-xs text-[var(--mut)]"
              >
                {tHabits.rich('weeklyPointsPreview', {
                  target: formatLatinNumber(safeDraftTarget, 2),
                  unit: item.action.unit,
                  weight: formatLatinNumber(safeDraftWeight, 2),
                  points: formatLatinNumber(draftWeeklyPointsPreview, 2),
                  bdi: (chunks) => <bdi dir="auto">{chunks}</bdi>,
                  nowrap: (chunks) => (
                    <span className="whitespace-nowrap">{chunks}</span>
                  ),
                  eq: (chunks) => (
                    <span dir="ltr" className="num-iso whitespace-nowrap">
                      {chunks}
                    </span>
                  ),
                })}
              </p>

              {/* Inline recurrence SegmentedPills + conditional fields */}
              <div className="space-y-2">
                <span className="block text-xs font-medium text-[var(--mut)]">
                  {tHabits('quickRecurrenceLabel')}
                </span>
                <SegmentedPills<RecurrenceType>
                  value={recurrenceDraft}
                  onValueChange={(next) => {
                    setRecurrenceDraft(next);
                    if (next === 'interval_days' && !intervalAnchorDraft.trim()) {
                      setIntervalAnchorDraft(today);
                    }
                  }}
                  testId={`habits-recurrence-${item.action.id}`}
                  ariaLabel={tHabits('quickRecurrenceLabel')}
                  columns={4}
                  pillClassName="text-xs px-2.5"
                  options={RECURRENCE_TYPES.map((r) => ({
                    value: r,
                    label: tRec(r),
                  }))}
                />

                {recurrenceDraft === 'specific_days' ? (
                  <div className="space-y-1.5 pt-1">
                    <p className="text-xs text-[var(--dim)]">
                      {tForm('daysOfWeekLabel')}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {WEEKDAYS.map((day) => {
                        const active = daysOfWeekDraft.includes(day);
                        return (
                          <Button
                            key={day}
                            variant={active ? 'outline-accent' : 'secondary'}
                            size="sm"
                            aria-pressed={active}
                            onClick={() => toggleDraftDay(day)}
                            data-testid={`habits-day-${item.action.id}-${day}`}
                            className="min-h-11 min-w-11 px-2.5 text-xs"
                          >
                            {tWeekdays(String(day))}
                          </Button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {recurrenceDraft === 'weekly_count' ? (
                  <label className="flex min-w-0 flex-col gap-1 pt-1 text-xs text-[var(--mut)]">
                    <span>{tForm('timesPerWeekLabel')}</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={timesPerWeekDraft}
                      onChange={(e) => setTimesPerWeekDraft(e.target.value)}
                      data-testid={`habits-times-${item.action.id}`}
                      className={cn(INPUT_CLS, 'num-iso bg-[var(--card)]')}
                    />
                  </label>
                ) : null}

                {recurrenceDraft === 'interval_days' ? (
                  <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2">
                    <label className="flex min-w-0 flex-col gap-1 text-xs text-[var(--mut)]">
                      <span>{tForm('intervalDaysLabel')}</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={intervalDaysDraft}
                        onChange={(e) => setIntervalDaysDraft(e.target.value)}
                        data-testid={`habits-interval-${item.action.id}`}
                        className={cn(INPUT_CLS, 'num-iso bg-[var(--card)]')}
                      />
                    </label>
                    <label className="flex min-w-0 flex-col gap-1 text-xs text-[var(--mut)]">
                      <span>{tForm('intervalAnchorLabel')}</span>
                      <input
                        type="date"
                        value={intervalAnchorDraft}
                        onChange={(e) => setIntervalAnchorDraft(e.target.value)}
                        data-testid={`habits-anchor-${item.action.id}`}
                        className={cn(INPUT_CLS, 'num-iso bg-[var(--card)]')}
                      />
                      <DatePreviewHint
                        value={intervalAnchorDraft}
                        locale={locale}
                        testId={`habits-anchor-preview-${item.action.id}`}
                      />
                    </label>
                  </div>
                ) : null}
              </div>

              <Button
                variant="outline-accent"
                size="sm"
                disabled={busy}
                onClick={() => void handleSaveTargetWeight(item)}
                data-testid={`habits-save-target-btn-${item.action.id}`}
              >
                {tHabits('saveTargetBtn')}
              </Button>
            </div>

            {/* Action lifecycle controls: calm pause, archive, link/unlink, full edit, zero-log delete */}
            <div className="flex flex-wrap items-start gap-2 border-t border-[var(--line)] pt-3">
              {!item.action.is_paused ? (
                <div className="flex min-w-0 max-w-full flex-wrap items-start gap-2">
                  <div className="flex min-w-0 flex-col gap-1">
                    <input
                      type="date"
                      value={pauseUntilDraft}
                      onChange={(e) => setPauseUntilDraft(e.target.value)}
                      aria-label={tHabits('pauseUntilPlaceholder')}
                      className="num-iso min-h-12 min-w-0 max-w-full rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-xs text-[var(--txt)] focus-visible:border-[var(--acc)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]/30"
                    />
                    <DatePreviewHint
                      value={pauseUntilDraft}
                      locale={locale}
                      testId={`habits-pause-until-preview-${item.action.id}`}
                    />
                  </div>
                  <Button
                    variant="subtle-amber"
                    size="sm"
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
                  >
                    <Pause
                      size={14}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="shrink-0"
                    />
                    <span>{tHabits('pauseActionBtn')}</span>
                  </Button>
                </div>
              ) : (
                <Button
                  variant="outline-accent"
                  size="sm"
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
                >
                  <Play
                    size={14}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                  <span>{tHabits('resumeActionBtn')}</span>
                </Button>
              )}

              <Button
                variant="secondary"
                size="sm"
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
                className="bg-[var(--card)]"
              >
                {item.action.is_archived ? (
                  <ArchiveRestore
                    size={14}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                ) : (
                  <Archive
                    size={14}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                )}
                <span>
                  {item.action.is_archived
                    ? tHabits('unarchiveActionBtn')
                    : tHabits('archiveActionBtn')}
                </span>
              </Button>

              {item.goalId ? (
                <Button
                  variant="subtle-amber"
                  size="sm"
                  onClick={() => setUnlinkingItem(item)}
                  data-testid={`habits-unlink-btn-${item.action.id}`}
                >
                  <Unlink
                    size={14}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                  <span>{tDetail('unlinkBtn')}</span>
                </Button>
              ) : (
                <Button
                  variant="quiet-accent"
                  size="sm"
                  onClick={() => setLinkingItem(item)}
                  data-testid={`habits-link-btn-${item.action.id}`}
                >
                  <Link2
                    size={14}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                  <span>{tGoals('linkToGoalButton')}</span>
                </Button>
              )}

              <Link
                href={habitEditHref(locale, item.action.id)}
                data-testid={`habits-edit-link-${item.action.id}`}
                className={buttonVariants({
                  variant: 'secondary',
                  size: 'sm',
                  className: 'bg-[var(--card)]',
                })}
              >
                <Pencil
                  size={14}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="shrink-0"
                />
                <span>{tHabits('openFullEdit')}</span>
              </Link>

              {!item.hasLogs ? (
                <Button
                  variant="subtle-amber"
                  size="sm"
                  onClick={() => setDeletingItem(item)}
                  data-testid={`habits-delete-btn-${item.action.id}`}
                >
                  <Trash2
                    size={14}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                  <span>{tHabits('deleteActionBtn')}</span>
                </Button>
              ) : null}
            </div>

            {item.hasLogs ? (
              <p
                data-testid={`habits-delete-blocked-${item.action.id}`}
                className="min-w-0 break-words text-xs text-[var(--dim)]"
              >
                {tHabits('deleteBlockedHint')}
              </p>
            ) : null}

            {/* Exceptions management with 4 schema-valid SegmentedPills & DatePreviewHint */}
            <div className="space-y-2.5 border-t border-[var(--line)] pt-3">
              <p className="min-w-0 break-words text-xs font-medium text-[var(--mut)]">
                {tHabits('exceptionsTitle')}
              </p>
              {item.exceptions.length === 0 ? (
                <p className="min-w-0 break-words text-xs text-[var(--dim)]">
                  {tHabits('noExceptions')}
                </p>
              ) : (
                <ul className="divide-y divide-[var(--line)] border-y border-[var(--line)] text-xs">
                  {item.exceptions.map((ex) => (
                    <li
                      key={ex.id}
                      className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2"
                    >
                      <span className="min-w-0 break-words text-[var(--txt)]">
                        {formatShortDate(ex.from_date, locale)}
                        {' — '}
                        {formatShortDate(ex.to_date, locale)}
                        {' · '}
                        {tReasons(ex.reason)}
                      </span>
                      <Button
                        variant="subtle-amber"
                        size="sm"
                        onClick={async () => {
                          await dayMarksRepository.softDeleteException(
                            db,
                            ex.id,
                            { timezone },
                          );
                          await refresh();
                        }}
                      >
                        <X
                          size={13}
                          strokeWidth={1.75}
                          aria-hidden="true"
                          className="shrink-0"
                        />
                        <span>{tToday('removeException')}</span>
                      </Button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="space-y-2.5 pt-1">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <label className="flex min-w-0 flex-col gap-1 text-xs text-[var(--mut)]">
                    <span>{tToday('exceptionFromLabel')}</span>
                    <input
                      type="date"
                      value={excFrom}
                      onChange={(e) => setExcFrom(e.target.value)}
                      aria-label={tToday('exceptionFromLabel')}
                      className={cn(INPUT_CLS, 'num-iso bg-[var(--card)] text-xs')}
                    />
                    <DatePreviewHint
                      value={excFrom}
                      locale={locale}
                      testId={`habits-exc-from-preview-${item.action.id}`}
                    />
                  </label>
                  <label className="flex min-w-0 flex-col gap-1 text-xs text-[var(--mut)]">
                    <span>{tToday('exceptionToLabel')}</span>
                    <input
                      type="date"
                      value={excTo}
                      onChange={(e) => setExcTo(e.target.value)}
                      aria-label={tToday('exceptionToLabel')}
                      className={cn(INPUT_CLS, 'num-iso bg-[var(--card)] text-xs')}
                    />
                    <DatePreviewHint
                      value={excTo}
                      locale={locale}
                      testId={`habits-exc-to-preview-${item.action.id}`}
                    />
                  </label>
                </div>

                <SegmentedPills<ExceptionReason>
                  value={excReason}
                  onValueChange={setExcReason}
                  testId={`habits-exception-reason-${item.action.id}`}
                  ariaLabel={tToday('exceptionReasonLabel')}
                  columns={4}
                  pillClassName="text-xs px-2.5"
                  options={EXCEPTION_REASONS.map((r) => ({
                    value: r,
                    label: tReasons(r),
                  }))}
                />

                <Button
                  variant="outline-accent"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleAddException(item)}
                  data-testid={`habits-add-exception-btn-${item.action.id}`}
                >
                  <CalendarPlus
                    size={14}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                  <span>{tHabits('addExceptionBtn')}</span>
                </Button>
              </div>
            </div>

            {inlineError ? (
              <p
                role="alert"
                className="min-w-0 break-words rounded-xl border border-[var(--amber)]/35 bg-[var(--amber-soft)] p-3 text-xs font-medium text-[var(--amber)]"
              >
                {inlineError}
              </p>
            ) : null}
          </div>
        ) : null}
      </li>
    );
  }

  return (
    <div className="space-y-4" data-testid="habits-screen">
      {/* Header + quiet emerald actions (ADR-20: reserve solid primary for forms) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="min-w-0 break-words text-xl font-bold text-[var(--txt)]">
          {tHabits('title')}
        </h1>
        <div className="flex flex-wrap items-center gap-1.5">
          {hasActionTemplates ? (
            <Link
              href={`/${locale}/habits/new`}
              data-testid="habits-from-template-btn"
              className={buttonVariants({
                variant: 'quiet-accent',
                size: 'sm',
                className: 'px-3 text-xs sm:text-sm',
              })}
            >
              <Bookmark
                size={15}
                strokeWidth={1.75}
                aria-hidden="true"
                className="shrink-0"
              />
              <span>{tHabits('fromTemplateBtn')}</span>
            </Link>
          ) : null}
          <Link
            href={`/${locale}/habits/new`}
            data-testid="habits-new-btn"
            className={buttonVariants({
              variant: 'quiet-accent',
              size: 'sm',
              className: 'border border-[var(--acc-border)] bg-[var(--acc-soft)] px-3 text-xs sm:text-sm',
            })}
          >
            <Plus size={15} strokeWidth={2} aria-hidden="true" className="shrink-0" />
            <span>{tHabits('newHabit')}</span>
          </Link>
        </div>
      </div>

      {/* Compact search & quiet filter pills (§5.9, ADR-20) */}
      <div className="space-y-2.5">
        <div className="relative min-w-0">
          <Search
            size={16}
            strokeWidth={1.75}
            aria-hidden="true"
            className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--dim)]"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tHabits('searchPlaceholder')}
            aria-label={tHabits('searchLabel')}
            data-testid="habits-search-input"
            className={cn(INPUT_CLS, 'bg-[var(--card)] ps-10')}
          />
        </div>

        <div className="flex flex-wrap gap-1 min-[360px]:flex-nowrap min-[360px]:overflow-x-auto min-[360px]:pb-1 [scrollbar-width:none] sm:flex-wrap sm:gap-1.5 sm:overflow-visible sm:pb-0">
          {FILTER_MODES.map((mode) => (
            <Button
              key={mode}
              variant={filter === mode ? 'outline-accent' : 'ghost'}
              size="sm"
              onClick={() => setFilter(mode)}
              data-testid={`habits-filter-${mode}`}
              className={cn(
                'shrink-0 whitespace-nowrap gap-1 px-2 text-[11px] sm:px-3 sm:text-xs',
                filter === mode
                  ? ''
                  : 'border border-[var(--line)] bg-[var(--card)] text-[var(--mut)] hover:text-[var(--txt)]',
              )}
            >
              <span>{filterLabel(mode)}</span>
              <span className="num-iso opacity-75">
                ({formatLatinNumber(vm.countsByFilter[mode], 0)})
              </span>
            </Button>
          ))}
        </div>
      </div>

      {/* Goal-grouped habits list (only habit rows use <li> inside [data-testid="habits-list"]) */}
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
        <div className="space-y-4" data-testid="habits-list">
          {vm.groupedHabits.linkedGroups.map((group) => (
            <section
              key={group.goalId}
              data-testid={`habits-goal-group-${group.goalId}`}
              className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--card2)]/60 px-4 py-2.5">
                <h2 className="min-w-0 break-words text-sm font-semibold text-[var(--txt)]">
                  {group.goalName}
                </h2>
                {group.goalPct !== null ? (
                  <span className="num-iso text-xs font-semibold text-[var(--acc-text)]">
                    {formatPercent(group.goalPct)}
                  </span>
                ) : null}
              </div>

              <ol className="divide-y divide-[var(--line)]">
                {group.items.map((item) => renderHabitRow(item, false))}
              </ol>
            </section>
          ))}

          {vm.groupedHabits.standaloneItems.length > 0 ? (
            <section
              data-testid="habits-standalone-group"
              className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)]"
            >
              {vm.groupedHabits.linkedGroups.length > 0 ? (
                <div className="border-b border-[var(--line)] bg-[var(--card2)]/60 px-4 py-2.5">
                  <h2 className="min-w-0 break-words text-sm font-semibold text-[var(--mut)]">
                    {tHabits('standaloneGroupTitle', {
                      count: formatLatinNumber(
                        vm.groupedHabits.standaloneItems.length,
                        0,
                      ),
                    })}
                  </h2>
                </div>
              ) : null}

              <ol className="divide-y divide-[var(--line)]">
                {vm.groupedHabits.standaloneItems.map((item) =>
                  renderHabitRow(item, true),
                )}
              </ol>
            </section>
          ) : null}
        </div>
      )}

      {negativesVm ? (
        <NegativeHabitsSection
          db={db}
          timezone={timezone}
          vm={negativesVm}
          onRefresh={refresh}
        />
      ) : null}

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
