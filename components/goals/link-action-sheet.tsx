'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ISODate } from '@/lib/calc/date';
import { formatLocalDate } from '@/lib/i18n/format';
import type { AppLocale } from '@/lib/i18n/routing';
import type { ActionRow, GoalRow } from '@/lib/supabase/types';

export interface LinkActionSheetFromActionProps {
  mode: 'from-action';
  open: boolean;
  locale: AppLocale;
  today: ISODate;
  action: ActionRow;
  firstLogDate: ISODate | null;
  eligibleGoals: GoalRow[];
  onConfirm: (goalId: string, fromDate: ISODate) => Promise<void>;
  onClose: () => void;
}

export interface LinkActionSheetFromGoalProps {
  mode: 'from-goal';
  open: boolean;
  locale: AppLocale;
  today: ISODate;
  goal: GoalRow;
  eligibleActions: Array<{
    action: ActionRow;
    firstLogDate: ISODate | null;
  }>;
  onConfirm: (actionId: string, fromDate: ISODate) => Promise<void>;
  onClose: () => void;
}

export type LinkActionSheetProps =
  | LinkActionSheetFromActionProps
  | LinkActionSheetFromGoalProps;

export function LinkActionSheet(props: LinkActionSheetProps) {
  const { open, locale, today, onClose } = props;
  const tLink = useTranslations('goals.linkSheet');
  const tMeasure = useTranslations('measure');
  const tCommon = useTranslations('common');
  const tVal = useTranslations('validation');

  const firstOptionId =
    props.mode === 'from-action'
      ? (props.eligibleGoals[0]?.id ?? '')
      : (props.eligibleActions[0]?.action.id ?? '');

  const [selectedId, setSelectedId] = useState<string>(firstOptionId);
  const [fromDate, setFromDate] = useState<ISODate>(today);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const measureType =
    props.mode === 'from-action'
      ? props.action.measure_type
      : props.goal.measure_type;
  const unit =
    props.mode === 'from-action' ? props.action.unit : props.goal.unit;

  const activeFirstLogDate: ISODate | null =
    props.mode === 'from-action'
      ? props.firstLogDate
      : (props.eligibleActions.find((a) => a.action.id === selectedId)
          ?.firstLogDate ?? null);

  const hasOptions =
    props.mode === 'from-action'
      ? props.eligibleGoals.length > 0
      : props.eligibleActions.length > 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (!selectedId) {
      setErrorMsg(tVal('required'));
      return;
    }
    if (activeFirstLogDate && fromDate < activeFirstLogDate) {
      setErrorMsg(tVal('linkBeforeFirstLog'));
      return;
    }
    setBusy(true);
    try {
      await props.onConfirm(selectedId, fromDate);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('link_before_first_log')) {
        setErrorMsg(tVal('linkBeforeFirstLog'));
      } else {
        setErrorMsg(tVal('genericError'));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="link-action-sheet-title"
      data-testid="link-action-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--card)] p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2">
          <h2
            id="link-action-sheet-title"
            className="text-base font-semibold text-[var(--txt)]"
          >
            {tLink('title')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-xs text-[var(--mut)]"
          >
            {tCommon('close')}
          </button>
        </div>

        {!hasOptions ? (
          <p
            data-testid="link-sheet-empty"
            className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--card2)] p-4 text-sm text-[var(--mut)]"
          >
            {props.mode === 'from-action'
              ? tLink('noMatchingGoals')
              : tLink('noMatchingActions')}
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
              <span>
                {props.mode === 'from-action'
                  ? tLink('selectGoalLabel', {
                      measure: tMeasure(measureType),
                      unit,
                    })
                  : tLink('selectActionLabel', {
                      measure: tMeasure(measureType),
                      unit,
                    })}
              </span>
              <select
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                data-testid="link-sheet-select"
                className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-sm text-[var(--txt)]"
              >
                {props.mode === 'from-action'
                  ? props.eligibleGoals.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))
                  : props.eligibleActions.map((item) => (
                      <option key={item.action.id} value={item.action.id}>
                        {item.action.name}
                      </option>
                    ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
              <span>{tLink('fromDateLabel')}</span>
              <input
                type="date"
                value={fromDate}
                min={activeFirstLogDate ?? undefined}
                onChange={(e) => setFromDate(e.target.value)}
                data-testid="link-sheet-from-date"
                className="num-iso min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-sm text-[var(--txt)]"
              />
              {activeFirstLogDate ? (
                <span className="text-xs text-[var(--dim)]">
                  {tLink('fromDateMinHint', {
                    date: formatLocalDate(activeFirstLogDate, locale),
                  })}
                </span>
              ) : null}
            </label>

            <p
              data-testid="link-sheet-preview"
              className="rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3 text-xs text-[var(--txt)]"
            >
              {tLink('previewSentence', {
                date: formatLocalDate(fromDate, locale),
              })}
            </p>
          </div>
        )}

        {errorMsg ? (
          <p role="alert" className="mt-3 text-xs text-[var(--amber)]">
            {errorMsg}
          </p>
        ) : null}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 text-sm text-[var(--txt)]"
          >
            {tCommon('cancel')}
          </button>
          {hasOptions ? (
            <button
              type="submit"
              disabled={busy}
              data-testid="link-sheet-confirm-btn"
              className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--acc)] px-5 text-sm font-semibold text-[var(--acc-fg)] disabled:opacity-50"
            >
              {tLink('confirmLink')}
            </button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
