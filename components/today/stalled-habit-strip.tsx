'use client';

import {
  CalendarClock,
  Check,
  Pause,
  TrendingDown,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import type { ISODate } from '@/lib/calc/date';
import type { StrugglingAdjustmentInput } from '@/lib/data/repositories';
import {
  parseLocalizedInteger,
  parseUserQuantityToCanonical,
  type TodayActionVM,
} from '@/lib/data/view-models';
import { formatLatinNumber } from '@/lib/i18n/format';
import type { RecurrenceType } from '@/lib/supabase/types';
import { cn } from '@/lib/utils';

type StripMode = 'idle' | 'target_down' | 'pause' | 'move';

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

const INPUT_CLS =
  'min-h-11 w-full min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-sm text-[var(--txt)] placeholder:text-[var(--dim)] transition-colors focus-visible:border-[var(--acc)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]/30';

export interface StalledHabitStripProps {
  item: TodayActionVM;
  selectedDate: ISODate;
  onApply: (input: StrugglingAdjustmentInput) => Promise<void>;
}

/**
 * Calm neutral inline prompt shown at most once per action inside HabitRow (§8.3).
 * No modal, no red/alarm colors, no judgmental phrasing.
 */
export function StalledHabitStrip({
  item,
  selectedDate,
  onApply,
}: StalledHabitStripProps) {
  const tStalled = useTranslations('today.stalled');
  const tRec = useTranslations('recurrence');
  const tWeekdays = useTranslations('weekdaysShort');
  const tCommon = useTranslations('common');
  const tVal = useTranslations('validation');

  const action = item.action;
  const [mode, setMode] = useState<StripMode>('idle');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [targetInput, setTargetInput] = useState(() =>
    formatLatinNumber(item.suggestedHalfTargetUser, 2),
  );
  const [pauseUntil, setPauseUntil] = useState('');
  const [recurrence, setRecurrence] = useState<RecurrenceType>(
    action.recurrence,
  );
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>(
    action.days_of_week ? [...action.days_of_week] : [],
  );
  const [timesPerWeek, setTimesPerWeek] = useState(() =>
    formatLatinNumber(action.times_per_week ?? 3, 0),
  );
  const [intervalDays, setIntervalDays] = useState(() =>
    formatLatinNumber(action.interval_days ?? 2, 0),
  );
  const [intervalAnchor, setIntervalAnchor] = useState<string>(
    action.interval_anchor ?? selectedDate,
  );

  function openTargetEditor() {
    setErrorMsg(null);
    setTargetInput(formatLatinNumber(item.suggestedHalfTargetUser, 2));
    setMode('target_down');
  }

  function openPauseEditor() {
    setErrorMsg(null);
    setPauseUntil('');
    setMode('pause');
  }

  function openMoveEditor() {
    setErrorMsg(null);
    setRecurrence(action.recurrence);
    setDaysOfWeek(action.days_of_week ? [...action.days_of_week] : []);
    setTimesPerWeek(formatLatinNumber(action.times_per_week ?? 3, 0));
    setIntervalDays(formatLatinNumber(action.interval_days ?? 2, 0));
    setIntervalAnchor(action.interval_anchor ?? selectedDate);
    setMode('move');
  }

  function handleCancelEditor() {
    setErrorMsg(null);
    setMode('idle');
  }

  function toggleDay(dayIdx: number) {
    setDaysOfWeek((prev) =>
      prev.includes(dayIdx)
        ? prev.filter((d) => d !== dayIdx)
        : [...prev, dayIdx].sort((a, b) => a - b),
    );
  }

  async function runApply(input: StrugglingAdjustmentInput) {
    setErrorMsg(null);
    setBusy(true);
    try {
      await onApply(input);
    } catch {
      setErrorMsg(tVal('genericError'));
    } finally {
      setBusy(false);
    }
  }

  async function handleDismiss() {
    await runApply({ kind: 'dismiss', actionId: action.id });
  }

  async function handleSaveTarget(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const canonical = parseUserQuantityToCanonical(
      targetInput,
      action.measure_type,
      action.unit_key,
      action.unit,
    );
    if (canonical === null || canonical <= 0) {
      setErrorMsg(tVal('positiveNumber'));
      return;
    }
    await runApply({
      kind: 'target_down',
      actionId: action.id,
      newWeeklyTargetCanonical: canonical,
    });
  }

  async function handleConfirmPause(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const trimmed = pauseUntil.trim();
    if (trimmed && trimmed < selectedDate) {
      setErrorMsg(tStalled('pauseDatePastError'));
      return;
    }
    await runApply({
      kind: 'pause',
      actionId: action.id,
      pausedUntil: trimmed || null,
    });
  }

  async function handleSaveSchedule(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (recurrence === 'specific_days' && daysOfWeek.length === 0) {
      setErrorMsg(tVal('selectAtLeastOneDay'));
      return;
    }

    const parsedTimes = parseLocalizedInteger(timesPerWeek);
    if (
      recurrence === 'weekly_count' &&
      (parsedTimes === null || parsedTimes < 1 || parsedTimes > 7)
    ) {
      setErrorMsg(tVal('timesPerWeekRange'));
      return;
    }

    const parsedInterval = parseLocalizedInteger(intervalDays);
    if (
      recurrence === 'interval_days' &&
      (parsedInterval === null ||
        parsedInterval < 2 ||
        parsedInterval > 365)
    ) {
      setErrorMsg(tVal('intervalDaysRange'));
      return;
    }

    await runApply({
      kind: 'move',
      actionId: action.id,
      recurrence,
      daysOfWeek: recurrence === 'specific_days' ? daysOfWeek : null,
      timesPerWeek: recurrence === 'weekly_count' ? parsedTimes : null,
      intervalDays: recurrence === 'interval_days' ? parsedInterval : null,
      intervalAnchor:
        recurrence === 'interval_days'
          ? intervalAnchor.trim() || selectedDate
          : null,
    });
  }

  return (
    <div
      data-testid={`stalled-strip-${action.id}`}
      className="mt-3 min-w-0 space-y-2.5 border-t border-[var(--line)] bg-[var(--bg)]/45 px-3 py-2.5"
    >
      <div className="flex min-w-0 items-start justify-between gap-2">
        <p className="tabular-nums min-w-0 flex-1 break-words pt-1 text-xs leading-relaxed text-[var(--txt)]">
          {tStalled('prompt')}
        </p>
        <Button
          variant="ghost"
          size="icon"
          disabled={busy}
          onClick={() => void handleDismiss()}
          aria-label={tStalled('dismissAria')}
          data-testid={`stalled-dismiss-btn-${action.id}`}
          className="shrink-0 text-[var(--mut)] hover:text-[var(--txt)]"
        >
          <X size={16} strokeWidth={1.75} aria-hidden="true" />
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant={mode === 'target_down' ? 'outline-accent' : 'quiet-accent'}
          size="sm"
          disabled={busy}
          onClick={openTargetEditor}
          aria-pressed={mode === 'target_down'}
          data-testid={`stalled-target-btn-${action.id}`}
          className="min-h-11 px-3 py-1.5 text-xs"
        >
          <TrendingDown size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>{tStalled('lowerTargetBtn')}</span>
        </Button>

        <Button
          variant={mode === 'pause' ? 'outline-accent' : 'ghost'}
          size="sm"
          disabled={busy}
          onClick={openPauseEditor}
          aria-pressed={mode === 'pause'}
          data-testid={`stalled-pause-btn-${action.id}`}
          className={cn(
            'min-h-11 px-3 py-1.5 text-xs',
            mode === 'pause'
              ? ''
              : 'border border-[var(--line)] text-[var(--mut)] hover:text-[var(--txt)]',
          )}
        >
          <Pause size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>{tStalled('pauseBtn')}</span>
        </Button>

        <Button
          variant={mode === 'move' ? 'outline-accent' : 'ghost'}
          size="sm"
          disabled={busy}
          onClick={openMoveEditor}
          aria-pressed={mode === 'move'}
          data-testid={`stalled-move-btn-${action.id}`}
          className={cn(
            'min-h-11 px-3 py-1.5 text-xs',
            mode === 'move'
              ? ''
              : 'border border-[var(--line)] text-[var(--mut)] hover:text-[var(--txt)]',
          )}
        >
          <CalendarClock size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>{tStalled('moveBtn')}</span>
        </Button>
      </div>

      {mode === 'target_down' ? (
        <form
          onSubmit={(e) => void handleSaveTarget(e)}
          className="space-y-2.5 border-t border-[var(--line)]/70 pt-3"
        >
          <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
            <span>{tStalled('newTargetLabel')}</span>
            <div className="flex min-w-0 items-center gap-2">
              <input
                type="text"
                inputMode="decimal"
                value={targetInput}
                onChange={(e) => setTargetInput(e.target.value)}
                data-testid={`stalled-target-input-${action.id}`}
                className={cn(INPUT_CLS, 'num-iso flex-1')}
              />
              <span className="shrink-0 text-xs font-medium text-[var(--txt)]">
                {action.unit}
              </span>
            </div>
          </label>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={handleCancelEditor}
              data-testid={`stalled-cancel-btn-${action.id}`}
              className="min-h-11"
            >
              <span>{tCommon('cancel')}</span>
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={busy}
              data-testid={`stalled-target-save-${action.id}`}
              className="min-h-11"
            >
              <Check size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>{tStalled('saveTargetBtn')}</span>
            </Button>
          </div>
        </form>
      ) : null}

      {mode === 'pause' ? (
        <form
          onSubmit={(e) => void handleConfirmPause(e)}
          className="space-y-2.5 border-t border-[var(--line)]/70 pt-3"
        >
          <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
            <span>{tStalled('pauseUntilLabel')}</span>
            <input
              type="date"
              min={selectedDate}
              value={pauseUntil}
              onChange={(e) => setPauseUntil(e.target.value)}
              data-testid={`stalled-pause-date-${action.id}`}
              className={cn(INPUT_CLS, 'num-iso')}
            />
          </label>
          <p className="text-xs text-[var(--dim)]">
            {tStalled('pauseIndefiniteHint')}
          </p>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={handleCancelEditor}
              data-testid={`stalled-cancel-btn-${action.id}`}
              className="min-h-11"
            >
              <span>{tCommon('cancel')}</span>
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={busy}
              data-testid={`stalled-pause-confirm-${action.id}`}
              className="min-h-11"
            >
              <Check size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>{tStalled('confirmPauseBtn')}</span>
            </Button>
          </div>
        </form>
      ) : null}

      {mode === 'move' ? (
        <form
          onSubmit={(e) => void handleSaveSchedule(e)}
          className="space-y-3 border-t border-[var(--line)]/70 pt-3"
        >
          <div className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
            <label htmlFor={`stalled-move-recurrence-${action.id}`}>
              {tStalled('recurrenceLabel')}
            </label>
            <Select
              id={`stalled-move-recurrence-${action.id}`}
              value={recurrence}
              onValueChange={(next) => {
                const nextRec = next as RecurrenceType;
                setRecurrence(nextRec);
                if (nextRec === 'interval_days' && !intervalAnchor.trim()) {
                  setIntervalAnchor(selectedDate);
                }
              }}
              testId={`stalled-move-recurrence-${action.id}`}
              ariaLabel={tStalled('recurrenceLabel')}
              triggerClassName="bg-[var(--card)]"
              options={[
                { value: 'daily', label: tRec('daily') },
                { value: 'specific_days', label: tRec('specific_days') },
                { value: 'weekly_count', label: tRec('weekly_count') },
                { value: 'interval_days', label: tRec('interval_days') },
              ]}
            />
          </div>

          {recurrence === 'specific_days' ? (
            <div className="space-y-2">
              <p className="text-xs text-[var(--mut)]">
                {tStalled('daysOfWeekLabel')}
              </p>
              <div className="flex flex-wrap gap-2">
                {WEEKDAYS.map((day) => {
                  const active = daysOfWeek.includes(day);
                  return (
                    <Button
                      key={day}
                      variant={active ? 'primary' : 'secondary'}
                      size="sm"
                      aria-pressed={active}
                      onClick={() => toggleDay(day)}
                      data-testid={`stalled-move-day-${action.id}-${day}`}
                      className="min-h-11 min-w-11 px-2.5 text-xs"
                    >
                      {tWeekdays(String(day))}
                    </Button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {recurrence === 'weekly_count' ? (
            <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
              <span>{tStalled('timesPerWeekLabel')}</span>
              <input
                type="text"
                inputMode="numeric"
                value={timesPerWeek}
                onChange={(e) => setTimesPerWeek(e.target.value)}
                data-testid={`stalled-move-times-${action.id}`}
                className={cn(INPUT_CLS, 'num-iso')}
              />
            </label>
          ) : null}

          {recurrence === 'interval_days' ? (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
                <span>{tStalled('intervalDaysLabel')}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={intervalDays}
                  onChange={(e) => setIntervalDays(e.target.value)}
                  data-testid={`stalled-move-interval-${action.id}`}
                  className={cn(INPUT_CLS, 'num-iso')}
                />
              </label>

              <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
                <span>{tStalled('intervalAnchorLabel')}</span>
                <input
                  type="date"
                  value={intervalAnchor}
                  onChange={(e) => setIntervalAnchor(e.target.value)}
                  data-testid={`stalled-move-anchor-${action.id}`}
                  className={cn(INPUT_CLS, 'num-iso')}
                />
              </label>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={handleCancelEditor}
              data-testid={`stalled-cancel-btn-${action.id}`}
              className="min-h-11"
            >
              <span>{tCommon('cancel')}</span>
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={busy}
              data-testid={`stalled-move-save-${action.id}`}
              className="min-h-11"
            >
              <Check size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>{tStalled('saveScheduleBtn')}</span>
            </Button>
          </div>
        </form>
      ) : null}

      {errorMsg ? (
        <p
          role="alert"
          data-testid={`stalled-error-${action.id}`}
          className="min-w-0 break-words text-xs font-medium text-[var(--amber)]"
        >
          {errorMsg}
        </p>
      ) : null}
    </div>
  );
}
