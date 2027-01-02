'use client';

import Link from 'next/link';
import {
  Check,
  ChevronDown,
  Clock,
  Link2,
  Minus,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Square,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DatePreviewHint } from '@/components/ui/date-preview-hint';
import { ProgressBar } from '@/components/ui/progress-bar';
import { SegmentedPills } from '@/components/ui/segmented-pills';
import { triggerLightHaptic } from '@/lib/platform/haptics';
import { goalDetailHref } from '@/lib/platform/routes';
import type { ISODate } from '@/lib/calc/date';
import type { StrugglingAdjustmentInput } from '@/lib/data/repositories';
import {
  buildActionDaySessionsVM,
  isTimerEligibleAction,
} from '@/lib/data/timer-helpers';
import {
  computeSteppedUserValue,
  parseUserQuantityToCanonical,
  type TodayActionVM,
  type TodayUnavailableReason,
} from '@/lib/data/view-models';
import {
  formatLatinNumber,
  formatQuantityWithUnit,
} from '@/lib/i18n/format';
import type { AppLocale } from '@/lib/i18n/routing';
import type {
  ActionRow,
  ExceptionReason,
  LogRow,
  TimerSessionRow,
} from '@/lib/supabase/types';
import { cn } from '@/lib/utils';
import { LiveTimerClock } from './active-timer-bar';
import { StalledHabitStrip } from './stalled-habit-strip';
import { TimerSessionsPanel } from './timer-sessions-panel';

const EXCEPTION_REASONS: readonly ExceptionReason[] = [
  'travel',
  'illness',
  'busy',
  'other',
] as const;

const INPUT_CLS =
  'min-h-12 w-full min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)] transition-colors focus-visible:border-[var(--acc)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]/30';

export interface HabitRowProps {
  item: TodayActionVM;
  selectedDate: ISODate;
  locale: AppLocale;
  unavailableReason?: TodayUnavailableReason;
  onQuickAdd: (item: TodayActionVM) => Promise<void>;
  onDayCorrection: (
    item: TodayActionVM,
    newCanonicalQty: number,
    newUserQtyDisplay: number,
  ) => Promise<void>;
  onRowCorrection: (
    item: TodayActionVM,
    logId: string,
    newCanonicalQty: number,
    newUserQtyDisplay: number,
  ) => Promise<void>;
  onVoidRow: (item: TodayActionVM, logId: string) => Promise<void>;
  onCreateException: (
    item: TodayActionVM,
    input: {
      fromDate: ISODate;
      toDate: ISODate;
      reason: ExceptionReason;
      note: string;
    },
  ) => Promise<void>;
  onRemoveException: (exceptionId: string) => Promise<void>;
  timerSessions: readonly TimerSessionRow[];
  allLogs: readonly LogRow[];
  timezone: string;
  activeTimer: TimerSessionRow | null;
  onStartTimer: (action: ActionRow) => Promise<void>;
  onStopTimer: (sessionId?: string) => Promise<void>;
  onEditSession: (
    sessionId: string,
    newSeconds: number,
    action: ActionRow,
  ) => Promise<void>;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onApplyStalledAdjustment?: (input: StrugglingAdjustmentInput) => Promise<void>;
}

export function HabitRow({
  item,
  selectedDate,
  locale,
  unavailableReason,
  onQuickAdd,
  onDayCorrection,
  onRowCorrection,
  onVoidRow,
  onCreateException,
  onRemoveException,
  timerSessions,
  allLogs,
  timezone,
  activeTimer,
  onStartTimer,
  onStopTimer,
  onEditSession,
  onDeleteSession,
  onApplyStalledAdjustment,
}: HabitRowProps) {
  const tToday = useTranslations('today');
  const tTimer = useTranslations('timer');
  const tReasons = useTranslations('reasons');
  const tCommon = useTranslations('common');
  const tVal = useTranslations('validation');

  const [expanded, setExpanded] = useState(false);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [lastEditKind, setLastEditKind] = useState<
    'session_edited' | 'day_corrected' | null
  >(null);
  const [directInput, setDirectInput] = useState<string>(
    formatLatinNumber(item.dayTotalUser, 4),
  );
  const [inputError, setInputError] = useState<string | null>(null);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [rowEditValue, setRowEditValue] = useState('');
  const [showExceptionForm, setShowExceptionForm] = useState(false);
  const [excFrom, setExcFrom] = useState<ISODate>(selectedDate);
  const [excTo, setExcTo] = useState<ISODate>(selectedDate);
  const [excReason, setExcReason] = useState<ExceptionReason>('busy');
  const [excNote, setExcNote] = useState('');
  const [busy, setBusy] = useState(false);

  const unit = item.action.unit;
  const stepStr = formatLatinNumber(item.inputStepUser, 2);
  const timerEligible = isTimerEligibleAction(item.action);
  const isRunningForThis = Boolean(
    activeTimer &&
      activeTimer.status === 'running' &&
      activeTimer.action_id === item.action.id,
  );
  const sessionsVm = useMemo(
    () =>
      buildActionDaySessionsVM(
        item.action,
        timerSessions,
        allLogs,
        selectedDate,
      ),
    [allLogs, item.action, selectedDate, timerSessions],
  );
  const showSessionsToggle =
    timerEligible || sessionsVm.sessions.length > 0;

  function handleToggleExpand() {
    setExpanded((prev) => {
      const next = !prev;
      if (next) {
        setDirectInput(formatLatinNumber(item.dayTotalUser, 4));
        setExcFrom(selectedDate);
        setExcTo(selectedDate);
        setInputError(null);
      }
      return next;
    });
  }

  async function handleStepAdjust(direction: 'inc' | 'dec') {
    setInputError(null);
    const nextUser = computeSteppedUserValue(
      item.dayTotalUser,
      item.inputStepUser,
      direction,
    );
    const canonical = parseUserQuantityToCanonical(
      nextUser,
      item.action.measure_type,
      item.action.unit_key,
      unit,
    );
    if (canonical === null) return;
    setBusy(true);
    try {
      await onDayCorrection(item, canonical, nextUser);
      setDirectInput(formatLatinNumber(nextUser, 4));
      setLastEditKind('day_corrected');
    } finally {
      setBusy(false);
    }
  }

  async function handleApplyDirect(e: React.FormEvent) {
    e.preventDefault();
    setInputError(null);
    const canonical = parseUserQuantityToCanonical(
      directInput,
      item.action.measure_type,
      item.action.unit_key,
      unit,
    );
    if (canonical === null) {
      setInputError(tVal('nonNegativeNumber'));
      return;
    }
    setBusy(true);
    try {
      const normalizedDisplay = parseUserQuantityToCanonical(
        directInput,
        'count',
        null,
        unit,
      );
      await onDayCorrection(item, canonical, normalizedDisplay ?? 0);
      setLastEditKind('day_corrected');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('log_before_goal_created')) {
        setInputError(tVal('beforeGoalCreated'));
      } else if (msg.includes('future_log_not_allowed')) {
        setInputError(tVal('futureDateForbidden'));
      } else {
        setInputError(tVal('genericError'));
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleZeroDay() {
    setInputError(null);
    setBusy(true);
    try {
      await onDayCorrection(item, 0, 0);
      setDirectInput('0');
      setLastEditKind('day_corrected');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveRowEdit(logId: string) {
    setInputError(null);
    const canonical = parseUserQuantityToCanonical(
      rowEditValue,
      item.action.measure_type,
      item.action.unit_key,
      unit,
    );
    if (canonical === null) {
      setInputError(tVal('nonNegativeNumber'));
      return;
    }
    const displayVal = parseUserQuantityToCanonical(
      rowEditValue,
      'count',
      null,
      unit,
    );
    setBusy(true);
    try {
      await onRowCorrection(item, logId, canonical, displayVal ?? 0);
      setEditingRowId(null);
      setRowEditValue('');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveException(e: React.FormEvent) {
    e.preventDefault();
    setInputError(null);
    if (excTo < excFrom) {
      setInputError(tVal('endAfterStart'));
      return;
    }
    setBusy(true);
    try {
      await onCreateException(item, {
        fromDate: excFrom,
        toDate: excTo,
        reason: excReason,
        note: excNote.trim().slice(0, 200),
      });
      setShowExceptionForm(false);
      setExcNote('');
    } finally {
      setBusy(false);
    }
  }

  const statusText =
    item.status === 'done'
      ? tToday('statusDone')
      : item.status === 'partial'
        ? tToday('statusPartial')
        : tToday('statusNotStarted');

  return (
    <article
      data-testid={`habit-row-${item.action.id}`}
      data-action-name={item.action.name}
      className="relative min-w-0 px-3.5 py-3 transition-colors sm:px-4 sm:py-3.5"
    >
      <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
        {/* Start: 48x48 quiet quick-add button (>=48px touch target, soft emerald when done) */}
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            void triggerLightHaptic();
            void onQuickAdd(item);
          }}
          aria-label={tToday('quickAddLabel', {
            step: stepStr,
            unit,
            name: item.action.name,
          })}
          data-testid={`habit-quick-add-${item.action.id}`}
          className={cn(
            'inline-flex h-12 min-w-12 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border px-1.5 text-xs font-semibold transition-colors active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--card)] disabled:pointer-events-none disabled:opacity-45',
            item.status === 'done'
              ? 'border-[var(--acc-border)] bg-[var(--acc-soft)] text-[var(--acc-text)]'
              : 'border-[var(--line)] bg-[var(--card2)] text-[var(--acc-text)] hover:border-[var(--acc-border)] hover:bg-[var(--acc-soft)]',
          )}
        >
          {item.status === 'done' ? (
            <Check size={17} strokeWidth={2.25} aria-hidden="true" />
          ) : (
            <span className="num-iso">
              {tToday('quickAddShort', { step: stepStr })}
            </span>
          )}
        </button>

        {/* Center: clickable title + thin 4px progress bar + single muted metadata line */}
        <button
          type="button"
          onClick={handleToggleExpand}
          aria-expanded={expanded}
          aria-label={tToday('toggleDetails', { name: item.action.name })}
          data-testid={`habit-row-toggle-${item.action.id}`}
          className="flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-xl text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--card)]"
        >
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <span
                aria-hidden="true"
                data-testid={`habit-status-dot-${item.action.id}`}
                data-status={item.status}
                className={cn(
                  'size-2.5 shrink-0 rounded-full border transition-colors duration-150',
                  item.status === 'done'
                    ? 'border-[var(--acc)] bg-[var(--acc)]'
                    : item.status === 'partial'
                      ? 'border-[var(--acc)] bg-[var(--acc-soft)] ring-1 ring-[var(--acc)]/35'
                      : 'border-[var(--line-strong)] bg-transparent',
                )}
              />
              <h3 className="min-w-0 break-words text-sm font-semibold leading-snug text-[var(--txt)] sm:text-base">
                {item.action.name}
              </h3>

              {isRunningForThis && activeTimer ? (
                <Badge
                  variant="accent"
                  data-testid={`habit-timer-clock-${item.action.id}`}
                >
                  <span
                    aria-hidden="true"
                    className="size-1.5 shrink-0 rounded-full bg-[var(--acc)] animate-pulse motion-reduce:animate-none"
                  />
                  <LiveTimerClock
                    key={activeTimer.id}
                    startedAtIso={activeTimer.started_at}
                    className="num-iso font-bold"
                  />
                </Badge>
              ) : null}

              {unavailableReason ? (
                <Badge
                  variant="amber"
                  data-testid={`unavailable-reason-${item.action.id}`}
                >
                  <Clock
                    size={12}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                  <span>{tToday(`unavailableReason.${unavailableReason}`)}</span>
                </Badge>
              ) : null}
            </div>

            <ProgressBar
              barWidth={item.barWidth}
              isEmpty={item.dayTotalUser <= 0}
              size="thin"
              ariaLabel={item.action.name}
            />

            <p className="tabular-nums min-w-0 break-words text-[11px] leading-tight text-[var(--dim)]">
              <span dir={locale === 'ar' ? 'rtl' : 'ltr'}>
                {tToday.rich('habitMetaLine', {
                  weight: formatLatinNumber(item.weight, 2),
                  target: formatLatinNumber(item.adjustedWeeklyUser, 2),
                  unit,
                  bdi: (chunks) => <bdi dir="auto">{chunks}</bdi>,
                })}
              </span>
              {item.status === 'partial' ? ` · ${statusText}` : ''}
            </p>

            {item.isQuotaAdjusted ? (
              <p className="min-w-0 break-words text-[11px] leading-tight text-[var(--dim)]">
                <span dir={locale === 'ar' ? 'rtl' : 'ltr'}>
                  {tToday.rich('adjustedQuotaNote', {
                    original: formatLatinNumber(item.originalWeeklyUser, 2),
                    unit,
                    adjusted: formatLatinNumber(item.adjustedWeeklyUser, 2),
                    available: formatLatinNumber(item.availableDays, 0),
                    expected: formatLatinNumber(item.expectedDays, 0),
                    bdi: (chunks) => <bdi dir="auto">{chunks}</bdi>,
                  })}
                </span>
              </p>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
            <div className="flex flex-col items-end whitespace-nowrap leading-tight">
              <strong
                dir={locale === 'ar' ? 'rtl' : 'ltr'}
                data-testid={`habit-day-total-${item.action.id}`}
                className="tabular-nums whitespace-nowrap text-xs font-semibold text-[var(--txt)] sm:text-sm"
              >
                <span dir="ltr" className="num-iso inline-block">
                  {formatLatinNumber(item.dayTotalUser, 2)}
                </span>{' '}
                <bdi dir="auto">{unit}</bdi>
              </strong>
              <span className="num-iso whitespace-nowrap text-[11px] text-[var(--dim)]">
                / {formatLatinNumber(item.dailyQuotaUser, 2)}
              </span>
            </div>

            <ChevronDown
              size={15}
              strokeWidth={1.75}
              aria-hidden="true"
              className={cn(
                'shrink-0 text-[var(--dim)] transition-transform duration-200',
                expanded ? 'rotate-180 text-[var(--acc-text)]' : '',
              )}
            />
          </div>
        </button>

        {/* End: optional duration timer button (>=48x48px) */}
        {timerEligible ? (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              isRunningForThis && activeTimer
                ? void onStopTimer(activeTimer.id)
                : void onStartTimer(item.action)
            }
            aria-label={
              isRunningForThis
                ? tTimer('stopAria', { name: item.action.name })
                : tTimer('startAria', { name: item.action.name })
            }
            data-testid={`habit-timer-btn-${item.action.id}`}
            className={cn(
              'inline-flex size-12 shrink-0 items-center justify-center rounded-xl border transition-colors active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--card)] disabled:pointer-events-none disabled:opacity-45',
              isRunningForThis
                ? 'border-[var(--amber)]/45 bg-[var(--amber-soft)] text-[var(--amber)] hover:border-[var(--amber)]'
                : 'border-[var(--line)] bg-[var(--card2)] text-[var(--acc-text)] hover:border-[var(--acc-border)] hover:bg-[var(--acc-soft)]',
            )}
          >
            {isRunningForThis ? (
              <Square size={14} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Play size={16} strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>
        ) : null}
      </div>

      {/* Struggling habit calm inline prompt (§8.3) */}
      {item.stalled.isStalled &&
      !unavailableReason &&
      onApplyStalledAdjustment ? (
        <StalledHabitStrip
          item={item}
          selectedDate={selectedDate}
          onApply={onApplyStalledAdjustment}
        />
      ) : null}

      {/* Linked goal badge, Sessions toggle, active exceptions & manual diff notice */}
      {item.linkedGoal || item.activeExceptions.length > 0 || showSessionsToggle ? (
        <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2">
          {showSessionsToggle ? (
            <button
              type="button"
              onClick={() => setSessionsOpen((v) => !v)}
              aria-expanded={sessionsOpen}
              data-testid={`habit-sessions-toggle-${item.action.id}`}
              className="inline-flex min-h-10 max-w-full min-w-0 items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--card2)] px-3 py-1 text-xs font-medium text-[var(--txt)] transition-colors hover:border-[var(--acc)]/50 hover:text-[var(--acc-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]"
            >
              <Timer
                size={13}
                strokeWidth={1.75}
                aria-hidden="true"
                className="shrink-0 text-[var(--acc-text)]"
              />
              <span className="tabular-nums min-w-0 break-words">
                {sessionsVm.sessions.length > 0
                  ? tTimer('sessionsCount', {
                      count: formatLatinNumber(sessionsVm.sessions.length, 0),
                    })
                  : tTimer('sessionsButton')}
              </span>
            </button>
          ) : null}

          {item.linkedGoal ? (
            <Link
              href={goalDetailHref(locale, item.linkedGoal.id)}
              className="inline-flex min-h-10 max-w-full min-w-0 items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--card2)] px-3 py-1 text-xs font-medium text-[var(--mut)] break-words transition-colors hover:border-[var(--acc)]/50 hover:text-[var(--acc-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]"
            >
              <Link2
                size={13}
                strokeWidth={1.75}
                aria-hidden="true"
                className="shrink-0 text-[var(--acc-text)]"
              />
              <span className="min-w-0 break-words">{item.linkedGoal.name}</span>
            </Link>
          ) : null}
          {item.activeExceptions.map((ex) => (
            <span
              key={ex.id}
              data-testid={`action-exception-badge-${ex.id}`}
              className="inline-flex min-h-10 max-w-full min-w-0 flex-wrap items-center gap-2 rounded-full border border-[var(--amber)]/30 bg-[var(--amber-soft)] px-3 py-1 text-xs text-[var(--amber)]"
            >
              <ShieldAlert
                size={13}
                strokeWidth={1.75}
                aria-hidden="true"
                className="shrink-0"
              />
              <span className="min-w-0 break-words">
                {tToday('activeExceptionBadge', {
                  reason: tReasons(ex.reason),
                })}
              </span>
              <button
                type="button"
                onClick={() => void onRemoveException(ex.id)}
                className="inline-flex min-h-8 items-center font-semibold underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--amber)]"
              >
                {tToday('removeException')}
              </button>
            </span>
          ))}
        </div>
      ) : null}

      {sessionsVm.hasManualDiff &&
      sessionsVm.doneSessionsCount > 0 &&
      !sessionsOpen ? (
        <p
          data-testid={`habit-sessions-diff-${item.action.id}`}
          className="tabular-nums mt-2 min-w-0 break-words rounded-xl border border-[var(--line)] bg-[var(--card2)]/70 px-3 py-1.5 text-xs text-[var(--mut)]"
        >
          {tTimer('manualDiffNotice', {
            sessions: formatQuantityWithUnit(
              sessionsVm.sessionsTotalUser,
              unit,
              2,
            ),
            day: formatQuantityWithUnit(sessionsVm.dayTotalUser, unit, 2),
            diff: formatQuantityWithUnit(sessionsVm.manualDiffUser, unit, 2),
          })}
        </p>
      ) : null}

      {sessionsOpen ? (
        <TimerSessionsPanel
          action={item.action}
          sessionsVm={sessionsVm}
          locale={locale}
          timezone={timezone}
          lastEditKind={lastEditKind}
          onEditSession={async (sessionId, newSeconds) => {
            await onEditSession(sessionId, newSeconds, item.action);
            setLastEditKind('session_edited');
          }}
          onDeleteSession={onDeleteSession}
        />
      ) : null}

      {/* Inline expanded logging, correction, ledger & exception drawer */}
      {expanded ? (
        <div
          data-testid={`habit-inline-panel-${item.action.id}`}
          className="mt-3.5 space-y-4 rounded-2xl border border-[var(--line)] bg-[var(--card3)] p-3.5 sm:p-4"
        >
          {/* Wide stepper + direct localized input + weekly total */}
          <form
            onSubmit={(e) => void handleApplyDirect(e)}
            className="space-y-3"
          >
            <label
              htmlFor={`habit-direct-input-${item.action.id}`}
              className="block min-w-0 break-words text-xs font-medium text-[var(--mut)]"
            >
              {tToday.rich('directInputLabel', {
                unit,
                bdi: (chunks) => <bdi>{chunks}</bdi>,
              })}
            </label>

            <div className="flex min-w-0 items-center gap-2">
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => void handleStepAdjust('dec')}
                aria-label={tToday('decrementStep', { step: stepStr })}
                data-testid={`habit-dec-${item.action.id}`}
                className="min-h-12 min-w-12 shrink-0 bg-[var(--card)] px-3 font-semibold"
              >
                <Minus size={18} strokeWidth={2} aria-hidden="true" />
              </Button>

              <input
                id={`habit-direct-input-${item.action.id}`}
                type="text"
                inputMode="decimal"
                value={directInput}
                onChange={(e) => setDirectInput(e.target.value)}
                placeholder={tToday('directInputPlaceholder')}
                data-testid={`habit-direct-input-${item.action.id}`}
                className={cn(
                  INPUT_CLS,
                  'num-iso flex-1 bg-[var(--card)] text-center text-base font-semibold',
                )}
              />

              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => void handleStepAdjust('inc')}
                aria-label={tToday('incrementStep', { step: stepStr })}
                data-testid={`habit-inc-${item.action.id}`}
                className="min-h-12 min-w-12 shrink-0 bg-[var(--card)] px-3 font-semibold"
              >
                <Plus size={18} strokeWidth={2} aria-hidden="true" />
              </Button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p
                data-testid={`habit-weekly-total-${item.action.id}`}
                className="tabular-nums min-w-0 break-words text-xs text-[var(--mut)]"
              >
                {tToday.rich('weeklyTotalLine', {
                  logged: formatLatinNumber(item.thisWeekAmountUser, 2),
                  target: formatLatinNumber(item.adjustedWeeklyUser, 2),
                  unit,
                  bdi: (chunks) => <bdi>{chunks}</bdi>,
                })}
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleZeroDay()}
                  data-testid={`habit-zero-${item.action.id}`}
                  className="hover:text-[var(--amber)]"
                >
                  <RotateCcw size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span>{tToday('zeroDay')}</span>
                </Button>

                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={busy}
                  data-testid={`habit-direct-apply-${item.action.id}`}
                >
                  <Check size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span>{tToday('applyCorrection')}</span>
                </Button>
              </div>
            </div>

            {inputError ? (
              <p
                role="alert"
                className="min-w-0 break-words text-xs font-medium text-[var(--amber)]"
                data-testid={`habit-inline-error-${item.action.id}`}
              >
                {inputError}
              </p>
            ) : null}
          </form>

          {/* Today's live ledger rows */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold text-[var(--mut)]">
              {tToday('todayEntriesTitle')}
            </h4>

            {item.liveLogs.length === 0 ? (
              <p className="text-xs text-[var(--dim)]">
                {tToday('noEntriesYet')}
              </p>
            ) : (
              <ul className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
                {item.liveLogs.map((row) => {
                  const kindLabel =
                    row.kind === 'entry'
                      ? tToday('entryKindEntry')
                      : row.scope === 'day'
                        ? tToday('entryKindCorrectionDay')
                        : tToday('entryKindCorrectionRow');
                  const isEditingThis = editingRowId === row.id;

                  return (
                    <li
                      key={row.id}
                      data-testid={`ledger-row-${row.id}`}
                      className="min-w-0 py-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
                          <span
                            dir={locale === 'ar' ? 'rtl' : 'ltr'}
                            className="tabular-nums font-semibold text-[var(--txt)]"
                          >
                            <span dir="ltr" className="num-iso inline-block">
                              {formatLatinNumber(row.quantityUser, 2)}
                            </span>{' '}
                            <bdi dir="auto">{unit}</bdi>
                          </span>
                          <Badge variant="outline" className="bg-[var(--card)]">
                            {kindLabel}
                          </Badge>
                          {row.formattedTime ? (
                            <span className="num-iso text-[var(--dim)]">
                              {row.formattedTime}
                            </span>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setEditingRowId(isEditingThis ? null : row.id);
                              setRowEditValue(
                                formatLatinNumber(row.quantityUser, 4),
                              );
                            }}
                            data-testid={`ledger-edit-btn-${row.id}`}
                          >
                            <Pencil
                              size={13}
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span>{tToday('editRowButton')}</span>
                          </Button>
                          <Button
                            variant="subtle-amber"
                            size="sm"
                            disabled={busy}
                            onClick={() => void onVoidRow(item, row.id)}
                            data-testid={`ledger-void-btn-${row.id}`}
                          >
                            <Trash2
                              size={13}
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span>{tToday('voidRowButton')}</span>
                          </Button>
                        </div>
                      </div>

                      {isEditingThis ? (
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={rowEditValue}
                            onChange={(e) => setRowEditValue(e.target.value)}
                            data-testid={`ledger-edit-input-${row.id}`}
                            className={cn(
                              INPUT_CLS,
                              'num-iso flex-1 bg-[var(--card)]',
                            )}
                          />
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={busy}
                            onClick={() => void handleSaveRowEdit(row.id)}
                            data-testid={`ledger-edit-save-${row.id}`}
                          >
                            <Check
                              size={14}
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span>{tToday('saveRowEdit')}</span>
                          </Button>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Inline per-action exception form (§3.5, §10.25) */}
          <div className="border-t border-[var(--line)] pt-3.5">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowExceptionForm((v) => !v)}
              data-testid={`habit-exception-toggle-${item.action.id}`}
            >
              <SlidersHorizontal
                size={14}
                strokeWidth={1.75}
                aria-hidden="true"
                className="text-[var(--amber)]"
              />
              <span>{tToday('exceptActionButton')}</span>
            </Button>

            {showExceptionForm ? (
              <form
                onSubmit={(e) => void handleSaveException(e)}
                data-testid={`habit-exception-form-${item.action.id}`}
                className="mt-3 space-y-3 border-t border-[var(--line)] pt-3"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
                    <span>{tToday('exceptionFromLabel')}</span>
                    <input
                      type="date"
                      value={excFrom}
                      onChange={(e) => setExcFrom(e.target.value)}
                      data-testid={`habit-exception-from-${item.action.id}`}
                      className={cn(INPUT_CLS, 'num-iso bg-[var(--card)]')}
                    />
                    <DatePreviewHint
                      value={excFrom}
                      locale={locale}
                      testId={`habit-exception-from-preview-${item.action.id}`}
                    />
                  </label>
                  <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
                    <span>{tToday('exceptionToLabel')}</span>
                    <input
                      type="date"
                      value={excTo}
                      onChange={(e) => setExcTo(e.target.value)}
                      data-testid={`habit-exception-to-${item.action.id}`}
                      className={cn(INPUT_CLS, 'num-iso bg-[var(--card)]')}
                    />
                    <DatePreviewHint
                      value={excTo}
                      locale={locale}
                      testId={`habit-exception-to-preview-${item.action.id}`}
                    />
                  </label>
                </div>

                <div className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
                  <span>{tToday('exceptionReasonLabel')}</span>
                  <SegmentedPills<ExceptionReason>
                    value={excReason}
                    onValueChange={setExcReason}
                    testId={`habit-exception-reason-${item.action.id}`}
                    ariaLabel={tToday('exceptionReasonLabel')}
                    columns={4}
                    options={EXCEPTION_REASONS.map((r) => ({
                      value: r,
                      label: tReasons(r),
                    }))}
                  />
                </div>

                <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
                  <span>{tToday('exceptionNoteLabel')}</span>
                  <input
                    type="text"
                    maxLength={200}
                    value={excNote}
                    onChange={(e) => setExcNote(e.target.value)}
                    placeholder={tToday('exceptionNotePlaceholder')}
                    data-testid={`habit-exception-note-${item.action.id}`}
                    className={cn(INPUT_CLS, 'bg-[var(--card)]')}
                  />
                </label>

                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowExceptionForm(false)}
                  >
                    <X size={14} strokeWidth={1.75} aria-hidden="true" />
                    <span>{tCommon('cancel')}</span>
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    disabled={busy}
                    data-testid={`habit-exception-save-${item.action.id}`}
                  >
                    <Check size={14} strokeWidth={1.75} aria-hidden="true" />
                    <span>{tToday('saveException')}</span>
                  </Button>
                </div>
              </form>
            ) : null}
          </div>
        </div>
      ) : null}
    </article>
  );
}
