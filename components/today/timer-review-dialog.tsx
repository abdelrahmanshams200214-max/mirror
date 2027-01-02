'use client';

import { AlertTriangle, ArrowLeftRight, Check, Play, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { registerBackOverlay } from '@/lib/platform/back-handler';
import {
  formatClockDuration,
  parseUserDurationToIntegerSeconds,
  type TimerDurationClass,
} from '@/lib/data/timer-helpers';
import { convertCanonicalToUserDisplay } from '@/lib/data/view-models';
import { formatLatinNumber, formatQuantityWithUnit } from '@/lib/i18n/format';
import type { ActionRow, TimerSessionRow } from '@/lib/supabase/types';
import { LiveTimerClock } from './active-timer-bar';

const INPUT_CLS =
  'min-h-12 w-full min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)] transition-colors focus-visible:border-[var(--acc)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]/30';

function StopReviewBody({
  session,
  action,
  classification,
  elapsedSeconds,
  onSave,
  onDiscard,
  onKeepRunning,
}: {
  session: TimerSessionRow;
  action: ActionRow | null;
  classification: Exclude<TimerDurationClass, 'normal'>;
  elapsedSeconds: number;
  onSave: (seconds: number, note: string) => Promise<void>;
  onDiscard: () => Promise<void>;
  onKeepRunning: () => void;
}) {
  const tTimer = useTranslations('timer');
  const tVal = useTranslations('validation');

  const unit = action?.unit ?? '';
  const initialUserValue = action
    ? convertCanonicalToUserDisplay(
        elapsedSeconds,
        action.measure_type,
        action.unit_key,
        action.unit,
      )
    : 0;

  const [durationInput, setDurationInput] = useState<string>(
    action ? formatLatinNumber(initialUserValue, 2) : String(elapsedSeconds),
  );
  const [note, setNote] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isOver3d = classification === 'review_over_3d';

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setInputError(null);

    const resolvedSeconds = action
      ? parseUserDurationToIntegerSeconds(durationInput, action)
      : Number.parseInt(durationInput, 10);

    if (
      resolvedSeconds === null ||
      !Number.isInteger(resolvedSeconds) ||
      resolvedSeconds < 0
    ) {
      setInputError(tVal('nonNegativeNumber'));
      return;
    }

    setBusy(true);
    try {
      await onSave(resolvedSeconds, note);
    } finally {
      setBusy(false);
    }
  }

  async function handleDiscard() {
    setBusy(true);
    try {
      await onDiscard();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--amber-soft)] text-[var(--amber)]"
        >
          <AlertTriangle size={18} strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="timer-review-dialog-title"
              className="min-w-0 break-words text-base font-semibold text-[var(--txt)]"
            >
              {isOver3d
                ? tTimer('reviewOver3dTitle')
                : tTimer('reviewOver8hTitle')}
            </h2>
            {action ? <Badge variant="amber">{action.name}</Badge> : null}
          </div>
          <p className="min-w-0 break-words text-sm text-[var(--mut)]">
            {isOver3d ? tTimer('reviewOver3dBody') : tTimer('reviewOver8hBody')}
          </p>
        </div>
      </div>

      <div className="space-y-1.5 rounded-xl border border-[var(--amber)]/25 bg-[var(--amber-soft)] px-3.5 py-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[var(--mut)]">{tTimer('reviewElapsedLabel')}</span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="num-iso font-bold text-[var(--amber)]">
              {formatClockDuration(elapsedSeconds)}
            </span>
            {action ? (
              <span className="tabular-nums font-medium text-[var(--txt)]">
                {formatQuantityWithUnit(initialUserValue, unit, 2)}
              </span>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[var(--mut)]">
            {tTimer('reviewStartDateLabel')}
          </span>
          <span className="num-iso font-medium text-[var(--txt)]">
            {session.log_date}
          </span>
        </div>
      </div>

      <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
        <span>{tTimer('reviewDurationInputLabel', { unit })}</span>
        <input
          type="text"
          inputMode="decimal"
          value={durationInput}
          onChange={(e) => setDurationInput(e.target.value)}
          data-testid="timer-review-duration-input"
          className={`${INPUT_CLS} num-iso`}
        />
      </label>

      <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
        <span>{tTimer('reviewNoteLabel')}</span>
        <input
          type="text"
          maxLength={300}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={tTimer('reviewNotePlaceholder')}
          className={INPUT_CLS}
        />
      </label>

      {inputError ? (
        <p
          role="alert"
          className="min-w-0 break-words text-xs font-medium text-[var(--amber)]"
        >
          {inputError}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={onKeepRunning}
          data-testid="timer-review-keep-running"
        >
          <Play size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>{tTimer('reviewKeepRunningBtn')}</span>
        </Button>

        <Button
          variant="subtle-amber"
          size="sm"
          disabled={busy}
          onClick={() => void handleDiscard()}
          data-testid="timer-review-discard"
        >
          <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>{tTimer('reviewDiscardBtn')}</span>
        </Button>

        <Button
          type="submit"
          variant="primary"
          size="sm"
          disabled={busy}
          data-testid="timer-review-save"
        >
          <Check size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>{tTimer('reviewSaveBtn')}</span>
        </Button>
      </div>
    </form>
  );
}

/**
 * Single accessible modal handling both:
 * 1. Switching away from a running timer (§8.2 single active timer rule).
 * 2. Reviewing/confirming elapsed duration > 8h or > 3d on stop or app reopen (§8.2).
 * Uses calm amber accents — zero red warning colors.
 */
export function TimerReviewDialog() {
  const tTimer = useTranslations('timer');
  const {
    state,
    timerDialogState,
    confirmSwitchTimer,
    confirmStopTimer,
    discardTimer,
    dismissTimerDialog,
  } = useMirrorData();

  const [switchBusy, setSwitchBusy] = useState(false);
  const dismissRef = useRef(dismissTimerDialog);
  useEffect(() => {
    dismissRef.current = dismissTimerDialog;
  }, [dismissTimerDialog]);

  const isDialogOpen = Boolean(timerDialogState);

  useEffect(() => {
    if (!isDialogOpen) return;
    const unregisterBack = registerBackOverlay('timer-review-dialog', 1, () => {
      dismissRef.current();
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        dismissRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      unregisterBack();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isDialogOpen]);

  if (!timerDialogState) return null;

  const actionsById = new Map<string, ActionRow>();
  for (const a of state?.ctx.actions ?? []) {
    actionsById.set(a.id, a);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="timer-review-dialog-title"
      data-testid="timer-review-dialog"
      onClick={(e) => {
        if (e.target === e.currentTarget) dismissTimerDialog();
      }}
    >
      <div className="card-surface w-full max-w-md min-w-0 rounded-2xl p-5 shadow-[var(--shadow-elevated)] sm:p-6">
        {timerDialogState.kind === 'switch_confirm' ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--amber-soft)] text-[var(--amber)]"
              >
                <ArrowLeftRight size={18} strokeWidth={1.75} />
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <h2
                  id="timer-review-dialog-title"
                  className="min-w-0 break-words text-base font-semibold text-[var(--txt)]"
                >
                  {tTimer('switchTitle')}
                </h2>
                <p className="min-w-0 break-words text-sm text-[var(--mut)]">
                  {tTimer('switchDescription')}
                </p>
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 py-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[var(--mut)]">
                  {tTimer('switchCurrentLabel')}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-[var(--txt)]">
                    {actionsById.get(timerDialogState.currentSession.action_id)
                      ?.name ?? ''}
                  </span>
                  <LiveTimerClock
                    key={timerDialogState.currentSession.id}
                    startedAtIso={timerDialogState.currentSession.started_at}
                    className="num-iso font-bold text-[var(--acc-text)]"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[var(--mut)]">
                  {tTimer('switchNextLabel')}
                </span>
                <span className="font-semibold text-[var(--txt)]">
                  {timerDialogState.nextAction.name}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={switchBusy}
                onClick={dismissTimerDialog}
                data-testid="timer-switch-cancel"
              >
                <X size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>{tTimer('switchCancelBtn')}</span>
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={switchBusy}
                onClick={() => {
                  setSwitchBusy(true);
                  void confirmSwitchTimer().finally(() => setSwitchBusy(false));
                }}
                data-testid="timer-switch-confirm"
              >
                <ArrowLeftRight size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>{tTimer('switchConfirmBtn')}</span>
              </Button>
            </div>
          </div>
        ) : (
          <StopReviewBody
            key={`${timerDialogState.session.id}-${timerDialogState.elapsedSeconds}`}
            session={timerDialogState.session}
            action={actionsById.get(timerDialogState.session.action_id) ?? null}
            classification={timerDialogState.classification}
            elapsedSeconds={timerDialogState.elapsedSeconds}
            onSave={(seconds, note) =>
              confirmStopTimer(timerDialogState.session.id, seconds, note)
            }
            onDiscard={() => discardTimer(timerDialogState.session.id)}
            onKeepRunning={dismissTimerDialog}
          />
        )}
      </div>
    </div>
  );
}
