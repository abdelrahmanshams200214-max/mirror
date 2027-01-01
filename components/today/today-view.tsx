'use client';

import {
  CalendarClock,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Moon,
  RotateCcw,
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorRetryCard, PageSkeleton } from '@/components/ui/skeleton-blocks';
import {
  ACCOUNT_PROMPT_SNOOZE_COUNT_KEY,
  ACCOUNT_PROMPT_SNOOZE_UNTIL_KEY,
  computeNextAccountPromptSnooze,
  readAccountPromptSessionDismissed,
  shouldShowAccountPrompt,
  subscribeAccountPromptSession,
  writeAccountPromptSessionDismissed,
} from '@/lib/auth/account-prompt';
import { addDays, isIsoDate, type ISODate } from '@/lib/calc/date';
import {
  EXPORT_REMINDER_SNOOZE_META_KEY,
  shouldShowExportReminder,
} from '@/lib/data/export-reminder';
import {
  actionAdjustmentsRepository,
  dayMarksRepository,
  logsRepository,
  negativesRepository,
  snapshotsRepository,
  type StrugglingAdjustmentInput,
} from '@/lib/data/repositories';
import {
  buildTodayNegativesViewModel,
  type TodayNegativeItemVM,
} from '@/lib/data/negatives-view-models';
import {
  buildTodayViewModel,
  type TodayActionVM,
} from '@/lib/data/view-models';
import {
  formatLatinNumber,
  formatPercent,
  formatQuantityWithUnit,
} from '@/lib/i18n/format';
import type { ExceptionReason, NegativeReason } from '@/lib/supabase/types';
import { cn } from '@/lib/utils';
import { AccountPromptCard } from './account-prompt-card';
import { DayMarkSheet, type DayMarkDraft } from './day-mark-sheet';
import { HabitRow } from './habit-row';
import { TodayNegativesSection } from './today-negatives-section';

const getServerPromptDismissed = () => true;

export function TodayView() {
  const tToday = useTranslations('today');
  const tReasons = useTranslations('reasons');
  const tUndo = useTranslations('undo');
  const tNotices = useTranslations('notices');

  const {
    db,
    locale,
    state,
    loading,
    error,
    auth,
    openSettings,
    refresh,
    showUndo,
    notifyFirstLogRecorded,
    checkGoalCompletions,
    activeTimer,
    startTimer,
    stopTimer,
    editTimerSession,
    deleteTimerSession,
  } = useMirrorData();

  const searchParams = useSearchParams();
  const rawDateParam = searchParams.get('date');

  const [selectedDateState, setSelectedDateState] = useState<{
    forParam: string | null;
    date: ISODate | null;
  } | null>(null);
  const [dayMarkSheetOpen, setDayMarkSheetOpen] = useState(false);
  const [unavailableOpen, setUnavailableOpen] = useState(false);
  const [busyDayMark, setBusyDayMark] = useState(false);
  const [busyNegativeId, setBusyNegativeId] = useState<string | null>(null);
  const promptDismissedSession = useSyncExternalStore(
    subscribeAccountPromptSession,
    readAccountPromptSessionDismissed,
    getServerPromptDismissed,
  );

  const validQueryDate: ISODate | null =
    state && rawDateParam && isIsoDate(rawDateParam)
      ? rawDateParam <= state.ctx.today
        ? rawDateParam
        : state.ctx.today
      : null;

  const activeOverride =
    selectedDateState && selectedDateState.forParam === rawDateParam
      ? selectedDateState.date
      : undefined;

  const selectedDate: ISODate =
    activeOverride === undefined
      ? validQueryDate ?? state?.ctx.today ?? '2026-01-01'
      : activeOverride ?? state?.ctx.today ?? '2026-01-01';

  const setSelectedDateOverride = (nextDate: ISODate | null) => {
    setSelectedDateState({ forParam: rawDateParam, date: nextDate });
  };

  const vm = useMemo(() => {
    if (!state) return null;
    return buildTodayViewModel(state.ctx, selectedDate, locale);
  }, [state, selectedDate, locale]);

  const negativesVm = useMemo(() => {
    if (!state) return [];
    return buildTodayNegativesViewModel(state.ctx, selectedDate);
  }, [state, selectedDate]);

  if (loading) return <PageSkeleton />;
  if (error || !state || !vm) {
    return <ErrorRetryCard onRetry={() => void refresh()} />;
  }

  const timezone = state.ctx.timezone;

  async function handleQuickAdd(item: TodayActionVM) {
    const created = await logsRepository.addEntry(
      db,
      {
        action_id: item.action.id,
        log_date: vm!.selectedDate,
        quantity: item.inputStepCanonical,
        source: 'manual',
        goalCreatedLocalDate: item.goalCreatedLocalDate,
      },
      { timezone },
    );
    await notifyFirstLogRecorded();
    await checkGoalCompletions();
    await refresh();

    showUndo(
      tUndo('entryAdded', {
        amount: formatQuantityWithUnit(
          item.inputStepUser,
          item.action.unit,
          2,
        ),
      }),
      async () => {
        await logsRepository.voidLog(db, created.id, { timezone });
      },
    );
  }

  async function handleDayCorrection(
    item: TodayActionVM,
    newCanonicalQty: number,
    newUserQtyDisplay: number,
  ) {
    const corr = await logsRepository.addCorrection(
      db,
      {
        action_id: item.action.id,
        log_date: vm!.selectedDate,
        quantity: newCanonicalQty,
        scope: 'day',
        supersedes: item.liveLogIds,
      },
      { timezone },
    );
    if (newCanonicalQty > 0) {
      await notifyFirstLogRecorded();
    }
    await checkGoalCompletions();
    await refresh();

    showUndo(
      tUndo('dayCorrected', {
        amount: formatQuantityWithUnit(
          newUserQtyDisplay,
          item.action.unit,
          2,
        ),
      }),
      async () => {
        await logsRepository.voidLog(db, corr.id, { timezone });
      },
    );
  }

  async function handleRowCorrection(
    item: TodayActionVM,
    logId: string,
    newCanonicalQty: number,
    newUserQtyDisplay: number,
  ) {
    const corr = await logsRepository.addCorrection(
      db,
      {
        action_id: item.action.id,
        log_date: vm!.selectedDate,
        quantity: newCanonicalQty,
        scope: 'row',
        supersedes: [logId],
      },
      { timezone },
    );
    await checkGoalCompletions();
    await refresh();

    showUndo(
      tUndo('rowCorrected', {
        amount: formatQuantityWithUnit(
          newUserQtyDisplay,
          item.action.unit,
          2,
        ),
      }),
      async () => {
        await logsRepository.voidLog(db, corr.id, { timezone });
      },
    );
  }

  async function handleVoidRow(_item: TodayActionVM, logId: string) {
    await logsRepository.voidLog(db, logId, { timezone });
    await refresh();

    showUndo(tUndo('logVoided'), async () => {
      await logsRepository.restoreVoidedLog(db, logId, { timezone });
    });
  }

  async function handleToggleQuickRest() {
    const prevMark = vm!.dayMark;
    setBusyDayMark(true);
    try {
      if (prevMark?.kind === 'rest') {
        await dayMarksRepository.softDeleteMark(db, prevMark.id, { timezone });
        await refresh();
        showUndo(tUndo('dayMarkCleared'), async () => {
          await dayMarksRepository.upsertMark(
            db,
            {
              day_date: prevMark.day_date,
              kind: 'rest',
              reason: null,
              note: prevMark.note,
            },
            { timezone },
          );
        });
      } else {
        const saved = await dayMarksRepository.upsertMark(
          db,
          { day_date: vm!.selectedDate, kind: 'rest', reason: null },
          { timezone },
        );
        await refresh();
        showUndo(tUndo('dayMarkSaved'), async () => {
          if (prevMark) {
            await dayMarksRepository.upsertMark(
              db,
              {
                day_date: prevMark.day_date,
                kind: prevMark.kind,
                reason: prevMark.reason,
                note: prevMark.note,
              },
              { timezone },
            );
          } else {
            await dayMarksRepository.softDeleteMark(db, saved.id, { timezone });
          }
        });
      }
    } finally {
      setBusyDayMark(false);
    }
  }

  async function handleSaveDayMark(draft: DayMarkDraft) {
    const prevMark = vm!.dayMark;
    setBusyDayMark(true);
    try {
      if (draft.mode === 'none') {
        if (prevMark) {
          await dayMarksRepository.softDeleteMark(db, prevMark.id, {
            timezone,
          });
          showUndo(tUndo('dayMarkCleared'), async () => {
            await dayMarksRepository.upsertMark(
              db,
              {
                day_date: prevMark.day_date,
                kind: prevMark.kind,
                reason: prevMark.reason,
                note: prevMark.note,
              },
              { timezone },
            );
          });
        }
      } else {
        const saved = await dayMarksRepository.upsertMark(
          db,
          {
            day_date: vm!.selectedDate,
            kind: draft.mode,
            reason: draft.mode === 'rest' ? null : draft.reason,
            note: draft.note || null,
          },
          { timezone },
        );
        showUndo(tUndo('dayMarkSaved'), async () => {
          if (prevMark) {
            await dayMarksRepository.upsertMark(
              db,
              {
                day_date: prevMark.day_date,
                kind: prevMark.kind,
                reason: prevMark.reason,
                note: prevMark.note,
              },
              { timezone },
            );
          } else {
            await dayMarksRepository.softDeleteMark(db, saved.id, { timezone });
          }
        });
      }
      setDayMarkSheetOpen(false);
      await refresh();
    } finally {
      setBusyDayMark(false);
    }
  }

  async function handleCreateException(
    item: TodayActionVM,
    input: {
      fromDate: ISODate;
      toDate: ISODate;
      reason: ExceptionReason;
      note: string;
    },
  ) {
    const created = await dayMarksRepository.createException(
      db,
      {
        action_id: item.action.id,
        from_date: input.fromDate,
        to_date: input.toDate,
        reason: input.reason,
        note: input.note || null,
      },
      { timezone },
    );
    await refresh();
    showUndo(tUndo('exceptionAdded'), async () => {
      await dayMarksRepository.softDeleteException(db, created.id, {
        timezone,
      });
    });
  }

  async function handleRemoveException(exceptionId: string) {
    const prev = state!.ctx.actionExceptions.find((e) => e.id === exceptionId);
    await dayMarksRepository.softDeleteException(db, exceptionId, { timezone });
    await refresh();
    if (prev) {
      showUndo(tUndo('exceptionRemoved'), async () => {
        await dayMarksRepository.createException(
          db,
          {
            action_id: prev.action_id,
            from_date: prev.from_date,
            to_date: prev.to_date,
            reason: prev.reason,
            note: prev.note,
          },
          { timezone },
        );
      });
    }
  }

  function restoreNegativeOccurrenceUndo(
    prev: TodayNegativeItemVM['occurrence'],
    savedId: string,
    habitId: string,
    logDate: ISODate,
  ) {
    return async () => {
      if (prev) {
        await negativesRepository.upsertOccurrence(
          db,
          {
            id: prev.id,
            negative_id: habitId,
            log_date: logDate,
            occurred: prev.occurred,
            weight_applied: prev.weightApplied,
            reason: prev.reason,
            note: prev.note,
          },
          { timezone },
        );
      } else {
        await negativesRepository.softDeleteOccurrence(db, savedId, {
          timezone,
        });
      }
    };
  }

  async function handleApplyStalledAdjustment(
    input: StrugglingAdjustmentInput,
  ) {
    await actionAdjustmentsRepository.applyStrugglingAdjustment(db, input, {
      timezone,
    });
    await refresh();
  }

  async function handleMarkNegativeOccurred(item: TodayNegativeItemVM) {
    const prev = item.occurrence;
    const logDate = vm!.selectedDate;
    const weightApplied = item.habit.weight;
    setBusyNegativeId(item.habit.id);
    try {
      const saved = await negativesRepository.upsertOccurrence(
        db,
        {
          id: prev?.id,
          negative_id: item.habit.id,
          log_date: logDate,
          occurred: true,
          weight_applied: weightApplied,
          reason: prev?.occurred ? prev.reason : null,
          note: prev?.occurred ? prev.note : null,
        },
        { timezone },
      );
      await refresh();
      showUndo(
        tUndo('negativeOccurred', {
          name: item.habit.name,
          weight: formatLatinNumber(weightApplied, 2),
        }),
        restoreNegativeOccurrenceUndo(prev, saved.id, item.habit.id, logDate),
      );
    } finally {
      setBusyNegativeId(null);
    }
  }

  async function handleMarkNegativeNotOccurred(item: TodayNegativeItemVM) {
    const prev = item.occurrence;
    const logDate = vm!.selectedDate;
    setBusyNegativeId(item.habit.id);
    try {
      const saved = await negativesRepository.upsertOccurrence(
        db,
        {
          id: prev?.id,
          negative_id: item.habit.id,
          log_date: logDate,
          occurred: false,
          weight_applied: item.habit.weight,
          reason: null,
          note: null,
        },
        { timezone },
      );
      await refresh();
      showUndo(
        tUndo('negativeClean', { name: item.habit.name }),
        restoreNegativeOccurrenceUndo(prev, saved.id, item.habit.id, logDate),
      );
    } finally {
      setBusyNegativeId(null);
    }
  }

  async function handleClearNegativeOccurrence(item: TodayNegativeItemVM) {
    const prev = item.occurrence;
    if (!prev) return;
    const logDate = vm!.selectedDate;
    setBusyNegativeId(item.habit.id);
    try {
      await negativesRepository.softDeleteOccurrence(db, prev.id, { timezone });
      await refresh();
      showUndo(
        tUndo('negativeCleared', { name: item.habit.name }),
        async () => {
          await negativesRepository.upsertOccurrence(
            db,
            {
              id: prev.id,
              negative_id: item.habit.id,
              log_date: logDate,
              occurred: prev.occurred,
              weight_applied: prev.weightApplied,
              reason: prev.reason,
              note: prev.note,
            },
            { timezone },
          );
        },
      );
    } finally {
      setBusyNegativeId(null);
    }
  }

  async function handleSaveNegativeContext(
    item: TodayNegativeItemVM,
    reason: NegativeReason | null,
    note: string,
  ) {
    const prev = item.occurrence;
    if (!prev || !prev.occurred) return;
    const logDate = vm!.selectedDate;
    setBusyNegativeId(item.habit.id);
    try {
      const saved = await negativesRepository.upsertOccurrence(
        db,
        {
          id: prev.id,
          negative_id: item.habit.id,
          log_date: logDate,
          occurred: true,
          weight_applied: prev.weightApplied,
          reason,
          note: note.trim() || null,
        },
        { timezone },
      );
      await refresh();
      showUndo(
        tUndo('negativeNoteSaved', { name: item.habit.name }),
        restoreNegativeOccurrenceUndo(prev, saved.id, item.habit.id, logDate),
      );
    } finally {
      setBusyNegativeId(null);
    }
  }

  const liveLogCount = state.ctx.logs.filter(
    (l) => !l.voided && l.deleted_at === null,
  ).length;
  const snoozeCount = Number(
    state.meta[ACCOUNT_PROMPT_SNOOZE_COUNT_KEY] ?? '0',
  );
  const snoozeUntil = state.meta[ACCOUNT_PROMPT_SNOOZE_UNTIL_KEY] ?? null;

  const showAccountCard = shouldShowAccountPrompt({
    isAuthenticated: auth.status === 'authenticated' && Boolean(auth.user),
    liveLogCount,
    today: state.ctx.today,
    snoozeCount: Number.isFinite(snoozeCount) ? snoozeCount : 0,
    snoozeUntil,
    dismissedThisSession: promptDismissedSession,
  });

  async function handleSnoozeAccountPrompt() {
    const next = computeNextAccountPromptSnooze(
      Number.isFinite(snoozeCount) ? snoozeCount : 0,
      state!.ctx.today,
    );
    writeAccountPromptSessionDismissed();
    await snapshotsRepository.setMeta(
      db,
      ACCOUNT_PROMPT_SNOOZE_COUNT_KEY,
      String(next.nextCount),
    );
    if (next.nextSnoozeUntil) {
      await snapshotsRepository.setMeta(
        db,
        ACCOUNT_PROMPT_SNOOZE_UNTIL_KEY,
        next.nextSnoozeUntil,
      );
    }
    await refresh();
  }

  const exportReminderSnoozeUntil =
    state.meta[EXPORT_REMINDER_SNOOZE_META_KEY] ?? null;
  const showExportReminder = shouldShowExportReminder(
    state,
    exportReminderSnoozeUntil,
  );

  async function handleSnoozeExportReminder() {
    await snapshotsRepository.setMeta(
      db,
      EXPORT_REMINDER_SNOOZE_META_KEY,
      addDays(state!.ctx.today, 7),
    );
    await refresh();
  }

  const summarySlots = [
    vm.streaks.days !== null,
    vm.streaks.weeks !== null,
    vm.streaks.cycles !== null,
    true,
    true,
  ].filter(Boolean).length;

  const summaryGridClass =
    summarySlots === 3
      ? 'grid grid-cols-3 gap-2'
      : summarySlots === 2
        ? 'grid grid-cols-2 gap-2'
        : summarySlots === 4
          ? 'grid grid-cols-2 gap-2 sm:grid-cols-4'
          : 'flex flex-wrap items-stretch gap-2';

  const summaryCardClass =
    summarySlots === 5
      ? 'card-surface flex min-w-[108px] flex-1 flex-col justify-center overflow-hidden rounded-2xl px-2.5 py-2 sm:px-3.5 sm:py-3'
      : 'card-surface flex min-w-0 flex-col justify-center overflow-hidden rounded-2xl px-2.5 py-2 sm:px-3.5 sm:py-3';

  return (
    <div className="space-y-4" data-testid="today-screen">
      {/* 1. Local date header bar (§5.1 #1, ADR-08, ADR-19) */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-start">
            <Button
              variant="secondary"
              size="icon"
              onClick={() => setSelectedDateOverride(vm.prevDate)}
              aria-label={tToday('prevDay')}
              data-testid="today-prev-day"
            >
              <ChevronLeft
                size={18}
                strokeWidth={1.75}
                aria-hidden="true"
                className="rtl:rotate-180"
              />
            </Button>

            <div className="min-w-0 flex-1 text-center sm:flex-initial sm:text-start">
              <h1
                data-testid="today-date-heading"
                className="min-w-0 break-words text-base font-bold leading-snug text-[var(--txt)]"
              >
                {vm.formattedDate}
              </h1>
              <p className="num-iso text-xs text-[var(--dim)]">
                {vm.selectedDate}
              </p>
            </div>

            <Button
              variant="secondary"
              size="icon"
              disabled={!vm.canGoNext}
              onClick={() => {
                if (vm.canGoNext) setSelectedDateOverride(vm.nextDate);
              }}
              aria-label={tToday('nextDay')}
              data-testid="today-next-day"
            >
              <ChevronRight
                size={18}
                strokeWidth={1.75}
                aria-hidden="true"
                className="rtl:rotate-180"
              />
            </Button>
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-[var(--line)] pt-3 sm:border-t-0 sm:pt-0">
            {!vm.isToday ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setSelectedDateOverride(null)}
                data-testid="today-back-to-today"
              >
                <RotateCcw
                  size={15}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="shrink-0"
                />
                <span>{tToday('backToToday')}</span>
              </Button>
            ) : null}

            <Button
              variant={vm.dayMark?.kind === 'rest' ? 'amber' : 'secondary'}
              size="sm"
              disabled={busyDayMark}
              onClick={() => void handleToggleQuickRest()}
              data-testid="today-quick-rest-btn"
              className="flex-1 sm:flex-initial"
            >
              <Moon
                size={15}
                strokeWidth={1.75}
                aria-hidden="true"
                className="shrink-0"
              />
              <span>{tToday('restDayButton')}</span>
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setDayMarkSheetOpen(true)}
              data-testid="today-day-mark-btn"
              className="flex-1 sm:flex-initial"
            >
              <CalendarClock
                size={15}
                strokeWidth={1.75}
                aria-hidden="true"
                className="shrink-0"
              />
              <span>{tToday('dayMarkButton')}</span>
            </Button>
          </div>
        </div>

        {/* Active Day Mark single-line calm banner */}
        {vm.dayMark || vm.isWeeklyRestDay ? (
          <div
            data-testid="today-day-mark-banner"
            className="mt-3.5 flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--amber)]/25 border-s-2 border-s-[var(--amber)] bg-[var(--amber-soft)] px-3.5 py-2.5 text-xs"
          >
            <div className="min-w-0 flex-1 break-words text-[var(--txt)]">
              <span className="font-semibold text-[var(--amber)]">
                {vm.dayMark?.kind === 'justified'
                  ? tToday('justifiedBannerTitle', {
                      reason: tReasons(vm.dayMark.reason ?? 'none'),
                    })
                  : vm.dayMark?.kind === 'rest'
                    ? tToday('restBannerTitle')
                    : tToday('weeklyRestBannerTitle')}
              </span>
              {vm.dayMark?.note ? (
                <span className="ms-2 text-[var(--mut)]">
                  {vm.dayMark.note}
                </span>
              ) : null}
            </div>

            {vm.dayMark ? (
              <div className="flex flex-wrap items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setDayMarkSheetOpen(true)}
                  className="px-2.5 text-[var(--txt)] underline decoration-[var(--line)] underline-offset-4"
                >
                  {tToday('editDayMark')}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    void handleSaveDayMark({
                      mode: 'none',
                      reason: 'none',
                      note: '',
                    })
                  }
                  data-testid="today-clear-day-mark"
                  className="px-2.5 text-[var(--mut)] underline decoration-[var(--line)] underline-offset-4"
                >
                  {tToday('clearDayMark')}
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </Card>

      {/* 2. Compact Summary Strip (ADR-08: hides null streak slots completely; ADR-19: value-first KPI depth) */}
      <section
        data-testid="today-summary-strip"
        className={summaryGridClass}
      >
        {vm.streaks.days !== null ? (
          <div
            data-testid="streak-slot-days"
            className={summaryCardClass}
          >
            <span className="tabular-nums min-w-0 break-words text-sm font-bold leading-snug text-[var(--txt)] sm:text-base">
              {tToday('streakDaysValue', { count: vm.streaks.days })}
            </span>
            <span className="mt-0.5 min-w-0 break-words text-xs leading-tight text-[var(--mut)]">
              {tToday('streakDays')}
            </span>
          </div>
        ) : null}

        {vm.streaks.weeks !== null ? (
          <div
            data-testid="streak-slot-weeks"
            className={summaryCardClass}
          >
            <span className="tabular-nums min-w-0 break-words text-sm font-bold leading-snug text-[var(--txt)] sm:text-base">
              {tToday('streakWeeksValue', { count: vm.streaks.weeks })}
            </span>
            <span className="mt-0.5 min-w-0 break-words text-xs leading-tight text-[var(--mut)]">
              {tToday('streakWeeks')}
            </span>
          </div>
        ) : null}

        {vm.streaks.cycles !== null ? (
          <div
            data-testid="streak-slot-cycles"
            className={summaryCardClass}
          >
            <span className="num-iso min-w-0 text-sm font-bold leading-snug text-[var(--txt)] sm:text-base">
              {formatPercent(vm.streaks.cycles)}
            </span>
            <span className="mt-0.5 min-w-0 break-words text-xs leading-tight text-[var(--mut)]">
              {tToday('streakCycles')}
            </span>
          </div>
        ) : null}

        <div
          data-testid="summary-week-points"
          className={summaryCardClass}
        >
          <span className="tabular-nums min-w-0 break-words text-sm font-bold leading-snug text-[var(--txt)] sm:text-base">
            {tToday('weekPointsValue', {
              net: formatLatinNumber(vm.weekScore.net, 2),
              target: formatLatinNumber(vm.weekScore.target, 2),
            })}
          </span>
          <div className="mt-0.5 flex min-w-0 items-center justify-between gap-1.5">
            <span className="min-w-0 break-words text-xs leading-tight text-[var(--mut)]">
              {tToday('weekPointsLabel')}
            </span>
            <span className="num-iso shrink-0 text-xs font-semibold leading-tight text-[var(--acc-text)]">
              {formatPercent(vm.weekScore.pct)}
            </span>
          </div>
        </div>

        <div
          data-testid="summary-today-done"
          className={summaryCardClass}
        >
          <span className="tabular-nums min-w-0 break-words text-sm font-bold leading-snug text-[var(--txt)] sm:text-base">
            {tToday('todayDoneValue', {
              done: formatLatinNumber(vm.doneCount, 0),
              total: formatLatinNumber(vm.availableCount, 0),
            })}
          </span>
          <span className="mt-0.5 min-w-0 break-words text-xs leading-tight text-[var(--mut)]">
            {tToday('todayDoneLabel')}
          </span>
        </div>
      </section>

      {/* 3. Due Today Actions — Above the Fold (§5.1 #3, ADR-08) */}
      {!vm.hasAnyActions ? (
        <EmptyState
          testId="today-empty-state"
          message={tToday('emptyTitle')}
          primaryAction={{
            label: tToday('emptyAddAction'),
            href: `/${locale}/habits/new`,
            testId: 'today-empty-add-action',
          }}
          secondaryAction={{
            label: tToday('emptyOpenGoals'),
            href: `/${locale}/goals`,
            variant: 'secondary',
            testId: 'today-empty-open-goals',
          }}
        />
      ) : (
        <section className="space-y-3" data-testid="today-due-list">
          {vm.dueActions.map((item) => (
            <HabitRow
              key={`${item.action.id}-${vm.selectedDate}`}
              item={item}
              selectedDate={vm.selectedDate}
              locale={locale}
              onQuickAdd={handleQuickAdd}
              onDayCorrection={handleDayCorrection}
              onRowCorrection={handleRowCorrection}
              onVoidRow={handleVoidRow}
              onCreateException={handleCreateException}
              onRemoveException={handleRemoveException}
              timerSessions={state.timerSessions}
              allLogs={state.ctx.logs}
              timezone={timezone}
              activeTimer={activeTimer}
              onStartTimer={startTimer}
              onStopTimer={stopTimer}
              onEditSession={editTimerSession}
              onDeleteSession={deleteTimerSession}
              onApplyStalledAdjustment={handleApplyStalledAdjustment}
            />
          ))}
        </section>
      )}

      {/* 4. Collapsed "Not scheduled today" section (§5.1 #6 — hidden completely when empty) */}
      {vm.unavailableActions.length > 0 ? (
        <section
          data-testid="today-unavailable-section"
          className="min-w-0 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--card2)]/70 p-3.5"
        >
          <button
            type="button"
            onClick={() => setUnavailableOpen((v) => !v)}
            aria-expanded={unavailableOpen}
            data-testid="today-unavailable-toggle"
            className="flex min-h-12 w-full min-w-0 items-center justify-between gap-2 rounded-xl px-2 text-start text-sm font-medium text-[var(--mut)] transition-colors hover:text-[var(--txt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]"
          >
            <span className="min-w-0 break-words">
              {tToday('unavailableSectionTitle', {
                count: formatLatinNumber(vm.unavailableActions.length, 0),
              })}
            </span>
            <ChevronDown
              size={18}
              strokeWidth={1.75}
              aria-hidden="true"
              className={cn(
                'shrink-0 transition-transform duration-200',
                unavailableOpen ? 'rotate-180' : '',
              )}
            />
          </button>

          {unavailableOpen ? (
            <div className="mt-3 space-y-3">
              {vm.unavailableActions.map((item) => (
                <HabitRow
                  key={`${item.action.id}-${vm.selectedDate}-unavail`}
                  item={item}
                  selectedDate={vm.selectedDate}
                  locale={locale}
                  unavailableReason={item.unavailableReason}
                  onQuickAdd={handleQuickAdd}
                  onDayCorrection={handleDayCorrection}
                  onRowCorrection={handleRowCorrection}
                  onVoidRow={handleVoidRow}
                  onCreateException={handleCreateException}
                  onRemoveException={handleRemoveException}
                  timerSessions={state.timerSessions}
                  allLogs={state.ctx.logs}
                  timezone={timezone}
                  activeTimer={activeTimer}
                  onStartTimer={startTimer}
                  onStopTimer={stopTimer}
                  onEditSession={editTimerSession}
                  onDeleteSession={deleteTimerSession}
                />
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      <TodayNegativesSection
        items={negativesVm}
        selectedDate={vm.selectedDate}
        busyHabitId={busyNegativeId}
        onMarkOccurred={handleMarkNegativeOccurred}
        onMarkNotOccurred={handleMarkNegativeNotOccurred}
        onClear={handleClearNegativeOccurrence}
        onSaveContext={handleSaveNegativeContext}
      />

      {showExportReminder ? (
        <div
          role="status"
          data-testid="today-export-reminder-banner"
          className="card-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--line-strong)] px-4 py-3 text-sm"
        >
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <Download
              size={17}
              strokeWidth={1.75}
              aria-hidden="true"
              className="mt-0.5 shrink-0 text-[var(--acc-text)]"
            />
            <p className="min-w-0 break-words text-[var(--mut)]">
              {tNotices('exportReminderBanner')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline-accent"
              size="sm"
              onClick={openSettings}
              data-testid="today-export-reminder-export-btn"
            >
              {tNotices('exportNowBtn')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleSnoozeExportReminder()}
              data-testid="today-export-reminder-snooze-btn"
            >
              {tNotices('snoozeWeekBtn')}
            </Button>
          </div>
        </div>
      ) : null}

      {showAccountCard ? (
        <AccountPromptCard
          locale={locale}
          onLater={() => void handleSnoozeAccountPrompt()}
        />
      ) : null}

      <DayMarkSheet
        key={`${vm.selectedDate}-${vm.dayMark?.id ?? 'none'}-${dayMarkSheetOpen ? 'open' : 'closed'}`}
        open={dayMarkSheetOpen}
        date={vm.selectedDate}
        locale={locale}
        currentMark={vm.dayMark}
        busy={busyDayMark}
        onSave={handleSaveDayMark}
        onClose={() => setDayMarkSheetOpen(false)}
      />
    </div>
  );
}
