'use client';

import { Calendar, Link2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import type { ISODate } from '@/lib/calc/date';
import { formatLocalDate } from '@/lib/i18n/format';
import type { AppLocale } from '@/lib/i18n/routing';
import { registerBackOverlay } from '@/lib/platform/back-handler';
import type { ActionRow, GoalRow } from '@/lib/supabase/types';
import { cn } from '@/lib/utils';

const INPUT_CLS =
  'min-h-12 w-full min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] transition-colors focus-visible:border-[var(--acc)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]/30';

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

  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const unregisterBack = registerBackOverlay('link-action-sheet', 2, () => {
      onCloseRef.current();
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      unregisterBack();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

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
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center"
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
        className="card-surface w-full max-w-md min-w-0 overflow-hidden rounded-2xl p-6 shadow-[var(--shadow-elevated)]"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--acc-soft)] text-[var(--acc-text)]">
              <Link2 size={18} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <h2
              id="link-action-sheet-title"
              className="min-w-0 break-words text-base font-semibold text-[var(--txt)]"
            >
              {tLink('title')}
            </h2>
          </div>
          <Button
            variant="secondary"
            size="icon"
            onClick={onClose}
            aria-label={tCommon('close')}
          >
            <X size={18} strokeWidth={1.75} aria-hidden="true" />
          </Button>
        </div>

        {!hasOptions ? (
          <p
            data-testid="link-sheet-empty"
            className="mt-4 min-w-0 break-words rounded-xl bg-[var(--card2)]/75 p-4 text-sm text-[var(--mut)]"
          >
            {props.mode === 'from-action'
              ? tLink('noMatchingGoals')
              : tLink('noMatchingActions')}
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
              <label htmlFor="link-sheet-select" className="min-w-0 break-words">
                {props.mode === 'from-action'
                  ? tLink('selectGoalLabel', {
                      measure: tMeasure(measureType),
                      unit,
                    })
                  : tLink('selectActionLabel', {
                      measure: tMeasure(measureType),
                      unit,
                    })}
              </label>
              <Select
                id="link-sheet-select"
                value={selectedId}
                onValueChange={setSelectedId}
                testId="link-sheet-select"
                ariaLabel={
                  props.mode === 'from-action'
                    ? tLink('selectGoalLabel', {
                        measure: tMeasure(measureType),
                        unit,
                      })
                    : tLink('selectActionLabel', {
                        measure: tMeasure(measureType),
                        unit,
                      })
                }
                options={
                  props.mode === 'from-action'
                    ? props.eligibleGoals.map((g) => ({
                        value: g.id,
                        label: g.name,
                      }))
                    : props.eligibleActions.map((item) => ({
                        value: item.action.id,
                        label: item.action.name,
                      }))
                }
              />
            </div>

            <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
              <span>{tLink('fromDateLabel')}</span>
              <input
                type="date"
                value={fromDate}
                min={activeFirstLogDate ?? undefined}
                onChange={(e) => setFromDate(e.target.value)}
                data-testid="link-sheet-from-date"
                className={cn(INPUT_CLS, 'num-iso')}
              />
              {activeFirstLogDate ? (
                <span className="min-w-0 break-words text-xs text-[var(--dim)]">
                  {tLink('fromDateMinHint', {
                    date: formatLocalDate(activeFirstLogDate, locale),
                  })}
                </span>
              ) : null}
            </label>

            <p
              data-testid="link-sheet-preview"
              className="flex min-w-0 items-start gap-2.5 rounded-xl border border-[var(--acc)]/25 bg-[var(--acc-soft)] p-3.5 text-xs leading-relaxed text-[var(--txt)]"
            >
              <Calendar
                size={15}
                strokeWidth={1.75}
                aria-hidden="true"
                className="mt-0.5 shrink-0 text-[var(--acc-text)]"
              />
              <span className="min-w-0 break-words">
                {tLink('previewSentence', {
                  date: formatLocalDate(fromDate, locale),
                })}
              </span>
            </p>
          </div>
        )}

        {errorMsg ? (
          <p
            role="alert"
            className="mt-3 min-w-0 break-words text-xs font-medium text-[var(--amber)]"
          >
            {errorMsg}
          </p>
        ) : null}

        <div className="mt-6 flex flex-wrap justify-end gap-2.5">
          <Button variant="secondary" onClick={onClose}>
            {tCommon('cancel')}
          </Button>
          {hasOptions ? (
            <Button
              type="submit"
              variant="primary"
              disabled={busy}
              data-testid="link-sheet-confirm-btn"
            >
              {tLink('confirmLink')}
            </Button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
