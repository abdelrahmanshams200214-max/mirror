'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ISODate } from '@/lib/calc/date';
import type { GoalRow } from '@/lib/supabase/types';

export interface GoalPauseSheetProps {
  open: boolean;
  goal: GoalRow;
  today: ISODate;
  onConfirm: (input: {
    paused_from: ISODate;
    paused_until: ISODate | null;
    shift_deadline: boolean;
  }) => Promise<void>;
  onClose: () => void;
}

export function GoalPauseSheet({
  open,
  goal,
  today,
  onConfirm,
  onClose,
}: GoalPauseSheetProps) {
  const tPause = useTranslations('goals.pauseSheet');
  const tCommon = useTranslations('common');
  const tVal = useTranslations('validation');

  const [pausedFrom, setPausedFrom] = useState<ISODate>(today);
  const [pausedUntil, setPausedUntil] = useState<string>('');
  const [shiftDeadline, setShiftDeadline] = useState<boolean>(
    Boolean(goal.deadline),
  );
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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (pausedUntil && pausedUntil < pausedFrom) {
      setErrorMsg(tVal('endAfterStart'));
      return;
    }
    setBusy(true);
    try {
      await onConfirm({
        paused_from: pausedFrom,
        paused_until: pausedUntil || null,
        shift_deadline: Boolean(goal.deadline && shiftDeadline),
      });
      onClose();
    } catch {
      setErrorMsg(tVal('genericError'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="goal-pause-sheet-title"
      data-testid="goal-pause-sheet"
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
            id="goal-pause-sheet-title"
            className="text-base font-semibold text-[var(--txt)]"
          >
            {tPause('title')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-xs text-[var(--mut)]"
          >
            {tCommon('close')}
          </button>
        </div>

        <p className="mt-2 rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3 text-xs text-[var(--mut)]">
          {tPause('actionsIndependentNote')}
        </p>

        <div className="mt-4 space-y-3">
          <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
            <span>{tPause('fromLabel')}</span>
            <input
              type="date"
              value={pausedFrom}
              onChange={(e) => setPausedFrom(e.target.value)}
              data-testid="pause-from-input"
              className="num-iso min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-sm text-[var(--txt)]"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
            <span>{tPause('untilLabel')}</span>
            <input
              type="date"
              value={pausedUntil}
              min={pausedFrom}
              onChange={(e) => setPausedUntil(e.target.value)}
              data-testid="pause-until-input"
              className="num-iso min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-sm text-[var(--txt)]"
            />
          </label>

          {goal.deadline ? (
            <fieldset
              data-testid="pause-shift-question"
              className="space-y-2 rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3"
            >
              <legend className="text-xs font-semibold text-[var(--txt)]">
                {tPause('shiftQuestion')}
              </legend>

              <label className="flex min-h-12 cursor-pointer items-center gap-2 text-xs text-[var(--txt)]">
                <input
                  type="radio"
                  name="shift-deadline"
                  checked={shiftDeadline}
                  onChange={() => setShiftDeadline(true)}
                  data-testid="pause-shift-yes"
                />
                <span>{tPause('shiftYes')}</span>
              </label>

              <label className="flex min-h-12 cursor-pointer items-center gap-2 text-xs text-[var(--txt)]">
                <input
                  type="radio"
                  name="shift-deadline"
                  checked={!shiftDeadline}
                  onChange={() => setShiftDeadline(false)}
                  data-testid="pause-shift-no"
                />
                <span>{tPause('shiftNo')}</span>
              </label>
            </fieldset>
          ) : null}
        </div>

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
          <button
            type="submit"
            disabled={busy}
            data-testid="pause-confirm-btn"
            className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--amber)] px-5 text-sm font-semibold text-[var(--amber-fg)] disabled:opacity-50"
          >
            {tPause('confirmPause')}
          </button>
        </div>
      </form>
    </div>
  );
}
