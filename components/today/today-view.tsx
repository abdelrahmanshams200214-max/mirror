'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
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
import type { ISODate } from '@/lib/calc/date';
import {
  dayMarksRepository,
  logsRepository,
  snapshotsRepository,
} from '@/lib/data/repositories';
import {
  buildTodayViewModel,
  type TodayActionVM,
} from '@/lib/data/view-models';
import {
  formatLatinNumber,
  formatPercent,
  formatQuantityWithUnit,
} from '@/lib/i18n/format';
import type { ExceptionReason } from '@/lib/supabase/types';
import { AccountPromptCard } from './account-prompt-card';
import { DayMarkSheet, type DayMarkDraft } from './day-mark-sheet';
import { HabitRow } from './habit-row';

const getServerPromptDismissed = () => true;

export function TodayView() {
  const tToday = useTranslations('today');
  const tReasons = useTranslations('reasons');
  const tUndo = useTranslations('undo');

  const {
    db,
    locale,
    state,
    loading,
    error,
    auth,
    refresh,
    showUndo,
    notifyFirstLogRecorded,
    checkGoalCompletions,
  } = useMirrorData();

  const [selectedDateOverride, setSelectedDateOverride] =
    useState<ISODate | null>(null);
  const [dayMarkSheetOpen, setDayMarkSheetOpen] = useState(false);
  const [unavailableOpen, setUnavailableOpen] = useState(false);
  const [busyDayMark, setBusyDayMark] = useState(false);
  const promptDismissedSession = useSyncExternalStore(
    subscribeAccountPromptSession,
    readAccountPromptSessionDismissed,
    getServerPromptDismissed,
  );

  const selectedDate =
    selectedDateOverride ?? state?.ctx.today ?? '2026-01-01';

  const vm = useMemo(() => {
    if (!state) return null;
    return buildTodayViewModel(state.ctx, selectedDate, locale);
  }, [state, selectedDate, locale]);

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

  return (
    <div className="space-y-4" data-testid="today-screen">
      {/* 1. Local date header bar (§5.1 #1, ADR-08) */}
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedDateOverride(vm.prevDate)}
              aria-label={tToday('prevDay')}
              data-testid="today-prev-day"
              className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] text-[var(--txt)] hover:border-[var(--mut)]"
            >
              <svg
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
                className="rtl:rotate-180"
              >
                <path
                  d="M15 6 L9 12 L15 18"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>

            <div className="min-w-0">
              <h1
                data-testid="today-date-heading"
                className="text-base font-semibold text-[var(--txt)]"
              >
                {vm.formattedDate}
              </h1>
              <p className="num-iso text-xs text-[var(--dim)]">
                {vm.selectedDate}
              </p>
            </div>

            <button
              type="button"
              disabled={!vm.canGoNext}
              onClick={() => {
                if (vm.canGoNext) setSelectedDateOverride(vm.nextDate);
              }}
              aria-label={tToday('nextDay')}
              data-testid="today-next-day"
              className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] text-[var(--txt)] hover:border-[var(--mut)] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <svg
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
                className="rtl:rotate-180"
              >
                <path
                  d="M9 6 L15 12 L9 18"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!vm.isToday ? (
              <button
                type="button"
                onClick={() => setSelectedDateOverride(null)}
                data-testid="today-back-to-today"
                className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--acc)] px-3.5 text-xs font-semibold text-[var(--acc-fg)]"
              >
                {tToday('backToToday')}
              </button>
            ) : null}

            <button
              type="button"
              disabled={busyDayMark}
              onClick={() => void handleToggleQuickRest()}
              data-testid="today-quick-rest-btn"
              className={
                vm.dayMark?.kind === 'rest'
                  ? 'inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--amber)] px-3.5 text-xs font-semibold text-[var(--amber-fg)]'
                  : 'inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-xs font-medium text-[var(--txt)] hover:border-[var(--mut)]'
              }
            >
              {tToday('restDayButton')}
            </button>

            <button
              type="button"
              onClick={() => setDayMarkSheetOpen(true)}
              data-testid="today-day-mark-btn"
              className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-xs font-medium text-[var(--txt)] hover:border-[var(--mut)]"
            >
              {tToday('dayMarkButton')}
            </button>
          </div>
        </div>

        {/* Active Day Mark single-line calm banner */}
        {vm.dayMark || vm.isWeeklyRestDay ? (
          <div
            data-testid="today-day-mark-banner"
            className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--amber)] bg-[var(--card2)] px-3 py-2 text-xs"
          >
            <div className="min-w-0 flex-1 text-[var(--txt)]">
              <span className="font-medium text-[var(--amber)]">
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
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDayMarkSheetOpen(true)}
                  className="inline-flex min-h-12 items-center px-2 text-xs text-[var(--txt)] underline"
                >
                  {tToday('editDayMark')}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleSaveDayMark({
                      mode: 'none',
                      reason: 'none',
                      note: '',
                    })
                  }
                  data-testid="today-clear-day-mark"
                  className="inline-flex min-h-12 items-center px-2 text-xs text-[var(--mut)] underline"
                >
                  {tToday('clearDayMark')}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* 2. Compact Summary Strip (ADR-08: hides null streak slots completely!) */}
      <section
        data-testid="today-summary-strip"
        className="flex flex-wrap items-stretch gap-2"
      >
        {vm.streaks.days !== null ? (
          <div
            data-testid="streak-slot-days"
            className="flex min-w-[110px] flex-1 flex-col justify-center rounded-2xl border border-[var(--line)] bg-[var(--card)] px-3.5 py-2.5"
          >
            <span className="text-xs text-[var(--dim)]">
              {tToday('streakDays')}
            </span>
            <span className="tabular-nums mt-0.5 text-sm font-semibold text-[var(--txt)]">
              {tToday('streakDaysValue', { count: vm.streaks.days })}
            </span>
          </div>
        ) : null}

        {vm.streaks.weeks !== null ? (
          <div
            data-testid="streak-slot-weeks"
            className="flex min-w-[110px] flex-1 flex-col justify-center rounded-2xl border border-[var(--line)] bg-[var(--card)] px-3.5 py-2.5"
          >
            <span className="text-xs text-[var(--dim)]">
              {tToday('streakWeeks')}
            </span>
            <span className="tabular-nums mt-0.5 text-sm font-semibold text-[var(--txt)]">
              {tToday('streakWeeksValue', { count: vm.streaks.weeks })}
            </span>
          </div>
        ) : null}

        {vm.streaks.cycles !== null ? (
          <div
            data-testid="streak-slot-cycles"
            className="flex min-w-[110px] flex-1 flex-col justify-center rounded-2xl border border-[var(--line)] bg-[var(--card)] px-3.5 py-2.5"
          >
            <span className="text-xs text-[var(--dim)]">
              {tToday('streakCycles')}
            </span>
            <span className="num-iso mt-0.5 text-sm font-semibold text-[var(--txt)]">
              {formatPercent(vm.streaks.cycles)}
            </span>
          </div>
        ) : null}

        <div
          data-testid="summary-week-points"
          className="flex min-w-[140px] flex-1 flex-col justify-center rounded-2xl border border-[var(--line)] bg-[var(--card)] px-3.5 py-2.5"
        >
          <span className="text-xs text-[var(--dim)]">
            {tToday('weekPointsLabel')}
          </span>
          <div className="mt-0.5 flex items-baseline gap-2">
            <span className="tabular-nums text-sm font-semibold text-[var(--txt)]">
              {tToday('weekPointsValue', {
                net: formatLatinNumber(vm.weekScore.net, 2),
                target: formatLatinNumber(vm.weekScore.target, 2),
              })}
            </span>
            <span className="num-iso text-xs font-semibold text-[var(--acc)]">
              {formatPercent(vm.weekScore.pct)}
            </span>
          </div>
        </div>

        <div
          data-testid="summary-today-done"
          className="flex min-w-[110px] flex-1 flex-col justify-center rounded-2xl border border-[var(--line)] bg-[var(--card)] px-3.5 py-2.5"
        >
          <span className="text-xs text-[var(--dim)]">
            {tToday('todayDoneLabel')}
          </span>
          <span className="tabular-nums mt-0.5 text-sm font-semibold text-[var(--txt)]">
            {tToday('todayDoneValue', {
              done: formatLatinNumber(vm.doneCount, 0),
              total: formatLatinNumber(vm.availableCount, 0),
            })}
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
            />
          ))}
        </section>
      )}

      {/* 4. Collapsed "Not scheduled today" section (§5.1 #6 — hidden completely when empty) */}
      {vm.unavailableActions.length > 0 ? (
        <section
          data-testid="today-unavailable-section"
          className="rounded-2xl border border-[var(--line)] bg-[var(--card2)] p-3"
        >
          <button
            type="button"
            onClick={() => setUnavailableOpen((v) => !v)}
            aria-expanded={unavailableOpen}
            data-testid="today-unavailable-toggle"
            className="flex min-h-12 w-full items-center justify-between gap-2 px-2 text-start text-sm font-medium text-[var(--mut)] hover:text-[var(--txt)]"
          >
            <span>
              {tToday('unavailableSectionTitle', {
                count: formatLatinNumber(vm.unavailableActions.length, 0),
              })}
            </span>
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
              className={
                unavailableOpen
                  ? 'rotate-180 transition-transform'
                  : 'transition-transform'
              }
            >
              <path
                d="M6 9 L12 15 L18 9"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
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
                />
              ))}
            </div>
          ) : null}
        </section>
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
