'use client';

import { CalendarClock, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import type { ISODate } from '@/lib/calc/date';
import { formatLocalDate } from '@/lib/i18n/format';
import type { AppLocale } from '@/lib/i18n/routing';
import { registerBackOverlay } from '@/lib/platform/back-handler';
import type { DayMarkReason, DayMarkRow } from '@/lib/supabase/types';

const JUSTIFIED_REASONS: readonly DayMarkReason[] = [
  'travel',
  'illness',
  'busy',
  'other',
  'none',
] as const;

export interface DayMarkDraft {
  mode: 'none' | 'rest' | 'justified';
  reason: DayMarkReason;
  note: string;
}

export interface DayMarkSheetProps {
  open: boolean;
  date: ISODate;
  locale: AppLocale;
  currentMark: DayMarkRow | null;
  busy?: boolean;
  onSave: (draft: DayMarkDraft) => Promise<void>;
  onClose: () => void;
}

export function DayMarkSheet({
  open,
  date,
  locale,
  currentMark,
  busy = false,
  onSave,
  onClose,
}: DayMarkSheetProps) {
  const tToday = useTranslations('today');
  const tReasons = useTranslations('reasons');
  const tCommon = useTranslations('common');

  const [mode, setMode] = useState<'none' | 'rest' | 'justified'>(
    currentMark ? currentMark.kind : 'justified',
  );
  const [reason, setReason] = useState<DayMarkReason>(
    currentMark?.kind === 'justified' && currentMark.reason
      ? currentMark.reason
      : 'busy',
  );
  const [note, setNote] = useState<string>(currentMark?.note ?? '');

  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const unregisterBack = registerBackOverlay('day-mark-sheet', 2, () => {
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
    await onSave({
      mode,
      reason,
      note: note.trim().slice(0, 200),
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="day-mark-sheet-title"
      data-testid="day-mark-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="card-surface w-full max-w-md min-w-0 overflow-hidden rounded-2xl p-6 shadow-[var(--shadow-elevated)]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--card2)] text-[var(--acc-text)]">
              <CalendarClock size={18} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="day-mark-sheet-title"
                className="min-w-0 break-words text-base font-semibold text-[var(--txt)]"
              >
                {tToday('dayMarkSheetTitle')}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--dim)]">
                {formatLocalDate(date, locale)}
              </p>
            </div>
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

        <p className="mt-3 min-w-0 break-words text-xs leading-relaxed text-[var(--mut)]">
          {tToday('dayMarkSheetSubtitle')}
        </p>

        <div className="mt-4 grid grid-cols-3 gap-2">
          {(['none', 'rest', 'justified'] as const).map((opt) => (
            <Button
              key={opt}
              variant={mode === opt ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setMode(opt)}
              data-testid={`day-mark-mode-${opt}`}
              className="px-2.5"
            >
              {opt === 'none'
                ? tToday('dayMarkKindNone')
                : opt === 'rest'
                  ? tToday('dayMarkKindRest')
                  : tToday('dayMarkKindJustified')}
            </Button>
          ))}
        </div>

        {mode === 'justified' ? (
          <div className="mt-4 space-y-2.5">
            <p className="text-xs font-medium text-[var(--mut)]">
              {tToday('dayMarkReasonLabel')}
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {JUSTIFIED_REASONS.map((r) => (
                <Button
                  key={r}
                  variant={reason === r ? 'amber' : 'secondary'}
                  size="sm"
                  onClick={() => setReason(r)}
                  data-testid={`day-mark-reason-${r}`}
                >
                  {tReasons(r)}
                </Button>
              ))}
            </div>
          </div>
        ) : null}

        {mode !== 'none' ? (
          <label className="mt-4 flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
            <span>{tToday('dayMarkNoteLabel')}</span>
            <textarea
              rows={2}
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={tToday('dayMarkNotePlaceholder')}
              data-testid="day-mark-note-input"
              className="min-h-12 w-full min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3 text-sm text-[var(--txt)] placeholder:text-[var(--dim)] transition-colors focus-visible:border-[var(--acc)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]/30"
            />
          </label>
        ) : null}

        <div className="mt-6 flex flex-wrap justify-end gap-2.5">
          <Button variant="secondary" onClick={onClose}>
            {tCommon('cancel')}
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={busy}
            data-testid="day-mark-save-btn"
          >
            {tCommon('save')}
          </Button>
        </div>
      </form>
    </div>
  );
}
