'use client';

import { Calendar, Pause, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import type { ISODate } from '@/lib/calc/date';
import { registerBackOverlay } from '@/lib/platform/back-handler';
import type { GoalRow } from '@/lib/supabase/types';
import { cn } from '@/lib/utils';

const INPUT_CLS =
  'min-h-12 w-full min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] transition-colors focus-visible:border-[var(--acc)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]/30';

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

  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const unregisterBack = registerBackOverlay('goal-pause-sheet', 2, () => {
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center"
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
        className="card-surface w-full max-w-md min-w-0 overflow-hidden rounded-2xl p-6 shadow-[var(--shadow-elevated)]"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--amber-soft)] text-[var(--amber)]">
              <Pause size={18} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <h2
              id="goal-pause-sheet-title"
              className="min-w-0 break-words text-base font-semibold text-[var(--txt)]"
            >
              {tPause('title')}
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

        <p className="mt-3 min-w-0 break-words rounded-xl bg-[var(--card2)]/75 p-3.5 text-xs leading-relaxed text-[var(--mut)]">
          {tPause('actionsIndependentNote')}
        </p>

        <div className="mt-4 space-y-3.5">
          <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
            <span className="flex items-center gap-1.5">
              <Calendar
                size={13}
                strokeWidth={1.75}
                aria-hidden="true"
                className="shrink-0 text-[var(--dim)]"
              />
              <span>{tPause('fromLabel')}</span>
            </span>
            <input
              type="date"
              value={pausedFrom}
              onChange={(e) => setPausedFrom(e.target.value)}
              data-testid="pause-from-input"
              className={cn(INPUT_CLS, 'num-iso')}
            />
          </label>

          <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
            <span className="flex items-center gap-1.5">
              <Calendar
                size={13}
                strokeWidth={1.75}
                aria-hidden="true"
                className="shrink-0 text-[var(--dim)]"
              />
              <span>{tPause('untilLabel')}</span>
            </span>
            <input
              type="date"
              value={pausedUntil}
              min={pausedFrom}
              onChange={(e) => setPausedUntil(e.target.value)}
              data-testid="pause-until-input"
              className={cn(INPUT_CLS, 'num-iso')}
            />
          </label>

          {goal.deadline ? (
            <fieldset
              data-testid="pause-shift-question"
              className="space-y-1.5 rounded-xl border border-[var(--line)]/70 bg-[var(--card2)]/75 p-3.5"
            >
              <legend className="px-1 text-xs font-semibold text-[var(--txt)]">
                {tPause('shiftQuestion')}
              </legend>

              <label className="flex min-h-12 cursor-pointer items-center gap-2.5 text-xs text-[var(--txt)]">
                <input
                  type="radio"
                  name="shift-deadline"
                  checked={shiftDeadline}
                  onChange={() => setShiftDeadline(true)}
                  data-testid="pause-shift-yes"
                  className="size-4 shrink-0 accent-[var(--amber)]"
                />
                <span className="min-w-0 break-words">{tPause('shiftYes')}</span>
              </label>

              <label className="flex min-h-12 cursor-pointer items-center gap-2.5 text-xs text-[var(--txt)]">
                <input
                  type="radio"
                  name="shift-deadline"
                  checked={!shiftDeadline}
                  onChange={() => setShiftDeadline(false)}
                  data-testid="pause-shift-no"
                  className="size-4 shrink-0 accent-[var(--amber)]"
                />
                <span className="min-w-0 break-words">{tPause('shiftNo')}</span>
              </label>
            </fieldset>
          ) : null}
        </div>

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
          <Button
            type="submit"
            variant="amber"
            disabled={busy}
            data-testid="pause-confirm-btn"
          >
            {tPause('confirmPause')}
          </Button>
        </div>
      </form>
    </div>
  );
}
