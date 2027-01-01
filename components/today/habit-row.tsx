'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ProgressBar } from '@/components/ui/progress-bar';
import type { ISODate } from '@/lib/calc/date';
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
import type { ExceptionReason } from '@/lib/supabase/types';

const EXCEPTION_REASONS: readonly ExceptionReason[] = [
  'travel',
  'illness',
  'busy',
  'other',
] as const;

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
}: HabitRowProps) {
  const tToday = useTranslations('today');
  const tReasons = useTranslations('reasons');
  const tCommon = useTranslations('common');
  const tVal = useTranslations('validation');

  const [expanded, setExpanded] = useState(false);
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

  const statusBadgeClass =
    item.status === 'done'
      ? 'rounded-lg bg-[var(--acc)] px-2 py-0.5 text-xs font-semibold text-[var(--acc-fg)]'
      : item.status === 'partial'
        ? 'rounded-lg border border-[var(--amber)] bg-[var(--card2)] px-2 py-0.5 text-xs font-medium text-[var(--amber)]'
        : 'rounded-lg border border-[var(--line)] bg-[var(--card2)] px-2 py-0.5 text-xs text-[var(--mut)]';

  return (
    <article
      data-testid={`habit-row-${item.action.id}`}
      data-action-name={item.action.name}
      className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 transition-colors"
    >
      <div className="flex items-start gap-3">
        {/* Clickable row body to toggle inline logging panel */}
        <button
          type="button"
          onClick={handleToggleExpand}
          aria-expanded={expanded}
          aria-label={tToday('toggleDetails', { name: item.action.name })}
          data-testid={`habit-row-toggle-${item.action.id}`}
          className="min-w-0 flex-1 text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--acc)]"
        >
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-[var(--txt)]">
              {item.action.name}
            </h3>

            <span className={statusBadgeClass}>{statusText}</span>

            <span className="num-iso rounded-lg border border-[var(--line)] bg-[var(--card2)] px-2 py-0.5 text-xs text-[var(--mut)]">
              {tToday('weightBadge', {
                weight: formatLatinNumber(item.weight, 2),
              })}
            </span>

            {unavailableReason ? (
              <span
                data-testid={`unavailable-reason-${item.action.id}`}
                className="rounded-lg border border-[var(--amber)] bg-[var(--card2)] px-2 py-0.5 text-xs text-[var(--amber)]"
              >
                {tToday(`unavailableReason.${unavailableReason}`)}
              </span>
            ) : null}
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--mut)]">
            <span>
              {tToday('loggedTodayPrefix')}{' '}
              <strong
                data-testid={`habit-day-total-${item.action.id}`}
                className="tabular-nums font-semibold text-[var(--txt)]"
              >
                {formatQuantityWithUnit(item.dayTotalUser, unit, 2)}
              </strong>
            </span>

            <span>
              {tToday('dailyQuotaPrefix')}{' '}
              <span className="tabular-nums text-[var(--txt)]">
                {formatQuantityWithUnit(item.dailyQuotaUser, unit, 2)}
              </span>
            </span>
          </div>

          {item.isQuotaAdjusted ? (
            <p className="mt-1 text-xs text-[var(--dim)]">
              {tToday('adjustedQuotaNote', {
                original: formatLatinNumber(item.originalWeeklyUser, 2),
                unit,
                adjusted: formatLatinNumber(item.adjustedWeeklyUser, 2),
                available: formatLatinNumber(item.availableDays, 0),
                expected: formatLatinNumber(item.expectedDays, 0),
              })}
            </p>
          ) : null}

          <div className="mt-2.5">
            <ProgressBar
              barWidth={item.barWidth}
              isEmpty={item.dayTotalUser <= 0}
              ariaLabel={item.action.name}
            />
          </div>
        </button>

        {/* One-tap +step quick log button (>=48x48px) */}
        <button
          type="button"
          disabled={busy}
          onClick={() => void onQuickAdd(item)}
          aria-label={tToday('quickAddLabel', {
            step: stepStr,
            unit,
            name: item.action.name,
          })}
          data-testid={`habit-quick-add-${item.action.id}`}
          className="num-iso inline-flex min-h-12 min-w-14 shrink-0 items-center justify-center rounded-xl bg-[var(--acc)] px-3.5 text-sm font-semibold text-[var(--acc-fg)] transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {tToday('quickAddShort', { step: stepStr })}
        </button>
      </div>

      {/* Linked goal badge & active exceptions badges (outside toggle button to avoid nested interactive elements) */}
      {item.linkedGoal || item.activeExceptions.length > 0 ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {item.linkedGoal ? (
            <Link
              href={`/${locale}/goals/${item.linkedGoal.id}`}
              className="inline-flex min-h-9 items-center rounded-lg border border-[var(--line)] bg-[var(--card2)] px-2.5 text-xs text-[var(--mut)] hover:border-[var(--acc)] hover:text-[var(--txt)]"
            >
              {item.linkedGoal.name}
            </Link>
          ) : null}
          {item.activeExceptions.map((ex) => (
            <span
              key={ex.id}
              data-testid={`action-exception-badge-${ex.id}`}
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--amber)] bg-[var(--card2)] px-2.5 py-1 text-xs text-[var(--amber)]"
            >
              <span>
                {tToday('activeExceptionBadge', {
                  reason: tReasons(ex.reason),
                })}
              </span>
              <button
                type="button"
                onClick={() => void onRemoveException(ex.id)}
                className="underline"
              >
                {tToday('removeException')}
              </button>
            </span>
          ))}
        </div>
      ) : null}

      {/* Inline expanded logging, correction, ledger & exception drawer */}
      {expanded ? (
        <div
          data-testid={`habit-inline-panel-${item.action.id}`}
          className="mt-4 space-y-4 border-t border-[var(--line)] pt-4"
        >
          {/* Stepper + direct localized input */}
          <form
            onSubmit={(e) => void handleApplyDirect(e)}
            className="space-y-3"
          >
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleStepAdjust('dec')}
                data-testid={`habit-dec-${item.action.id}`}
                className="tabular-nums inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm font-semibold text-[var(--txt)] hover:border-[var(--mut)]"
              >
                {tToday('decrementStep', { step: stepStr })}
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleStepAdjust('inc')}
                data-testid={`habit-inc-${item.action.id}`}
                className="tabular-nums inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm font-semibold text-[var(--txt)] hover:border-[var(--mut)]"
              >
                {tToday('incrementStep', { step: stepStr })}
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleZeroDay()}
                data-testid={`habit-zero-${item.action.id}`}
                className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-xs font-medium text-[var(--mut)] hover:border-[var(--amber)] hover:text-[var(--amber)]"
              >
                {tToday('zeroDay')}
              </button>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <label className="flex flex-1 flex-col gap-1 text-xs text-[var(--mut)]">
                <span>{tToday('directInputLabel', { unit })}</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={directInput}
                  onChange={(e) => setDirectInput(e.target.value)}
                  placeholder={tToday('directInputPlaceholder')}
                  data-testid={`habit-direct-input-${item.action.id}`}
                  className="num-iso min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)]"
                />
              </label>

              <button
                type="submit"
                disabled={busy}
                data-testid={`habit-direct-apply-${item.action.id}`}
                className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--acc)] px-5 text-sm font-semibold text-[var(--acc-fg)] disabled:opacity-50"
              >
                {tToday('applyCorrection')}
              </button>
            </div>

            {inputError ? (
              <p
                role="alert"
                className="text-xs text-[var(--amber)]"
                data-testid={`habit-inline-error-${item.action.id}`}
              >
                {inputError}
              </p>
            ) : null}
          </form>

          {/* Today's live ledger rows */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-[var(--mut)]">
              {tToday('todayEntriesTitle')}
            </h4>

            {item.liveLogs.length === 0 ? (
              <p className="text-xs text-[var(--dim)]">
                {tToday('noEntriesYet')}
              </p>
            ) : (
              <ul className="space-y-2">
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
                      className="rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="tabular-nums font-semibold text-[var(--txt)]">
                            {formatQuantityWithUnit(row.quantityUser, unit, 2)}
                          </span>
                          <span className="rounded bg-[var(--card)] px-2 py-0.5 text-[var(--mut)]">
                            {kindLabel}
                          </span>
                          {row.formattedTime ? (
                            <span className="num-iso text-[var(--dim)]">
                              {row.formattedTime}
                            </span>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRowId(isEditingThis ? null : row.id);
                              setRowEditValue(
                                formatLatinNumber(row.quantityUser, 4),
                              );
                            }}
                            data-testid={`ledger-edit-btn-${row.id}`}
                            className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-xs text-[var(--txt)]"
                          >
                            {tToday('editRowButton')}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void onVoidRow(item, row.id)}
                            data-testid={`ledger-void-btn-${row.id}`}
                            className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-xs text-[var(--amber)]"
                          >
                            {tToday('voidRowButton')}
                          </button>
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
                            className="num-iso min-h-12 flex-1 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-sm text-[var(--txt)]"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSaveRowEdit(row.id)}
                            data-testid={`ledger-edit-save-${row.id}`}
                            className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--acc)] px-4 text-xs font-semibold text-[var(--acc-fg)]"
                          >
                            {tToday('saveRowEdit')}
                          </button>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Inline per-action exception form (§3.5, §10.25) */}
          <div className="border-t border-[var(--line)] pt-3">
            <button
              type="button"
              onClick={() => setShowExceptionForm((v) => !v)}
              data-testid={`habit-exception-toggle-${item.action.id}`}
              className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 text-xs font-medium text-[var(--txt)] hover:border-[var(--amber)]"
            >
              {tToday('exceptActionButton')}
            </button>

            {showExceptionForm ? (
              <form
                onSubmit={(e) => void handleSaveException(e)}
                data-testid={`habit-exception-form-${item.action.id}`}
                className="mt-3 space-y-3 rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3.5"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="flex flex-col gap-1 text-xs text-[var(--mut)]">
                    <span>{tToday('exceptionFromLabel')}</span>
                    <input
                      type="date"
                      value={excFrom}
                      onChange={(e) => setExcFrom(e.target.value)}
                      data-testid={`habit-exception-from-${item.action.id}`}
                      className="num-iso min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-sm text-[var(--txt)]"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs text-[var(--mut)]">
                    <span>{tToday('exceptionToLabel')}</span>
                    <input
                      type="date"
                      value={excTo}
                      onChange={(e) => setExcTo(e.target.value)}
                      data-testid={`habit-exception-to-${item.action.id}`}
                      className="num-iso min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-sm text-[var(--txt)]"
                    />
                  </label>
                </div>

                <label className="flex flex-col gap-1 text-xs text-[var(--mut)]">
                  <span>{tToday('exceptionReasonLabel')}</span>
                  <select
                    value={excReason}
                    onChange={(e) =>
                      setExcReason(e.target.value as ExceptionReason)
                    }
                    data-testid={`habit-exception-reason-${item.action.id}`}
                    className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-sm text-[var(--txt)]"
                  >
                    {EXCEPTION_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {tReasons(r)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-xs text-[var(--mut)]">
                  <span>{tToday('exceptionNoteLabel')}</span>
                  <input
                    type="text"
                    maxLength={200}
                    value={excNote}
                    onChange={(e) => setExcNote(e.target.value)}
                    placeholder={tToday('exceptionNotePlaceholder')}
                    data-testid={`habit-exception-note-${item.action.id}`}
                    className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-sm text-[var(--txt)] placeholder:text-[var(--dim)]"
                  />
                </label>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowExceptionForm(false)}
                    className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] px-4 text-xs text-[var(--mut)]"
                  >
                    {tCommon('cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    data-testid={`habit-exception-save-${item.action.id}`}
                    className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--acc)] px-4 text-xs font-semibold text-[var(--acc-fg)]"
                  >
                    {tToday('saveException')}
                  </button>
                </div>
              </form>
            ) : null}
          </div>
        </div>
      ) : null}
    </article>
  );
}
