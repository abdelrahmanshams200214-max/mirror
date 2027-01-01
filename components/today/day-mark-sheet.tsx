'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ISODate } from '@/lib/calc/date';
import { formatLocalDate } from '@/lib/i18n/format';
import type { AppLocale } from '@/lib/i18n/routing';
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
    await onSave({
      mode,
      reason,
      note: note.trim().slice(0, 200),
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center"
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
        className="w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--card)] p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="day-mark-sheet-title"
              className="text-base font-semibold text-[var(--txt)]"
            >
              {tToday('dayMarkSheetTitle')}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--dim)]">
              {formatLocalDate(date, locale)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tCommon('close')}
            className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-xs text-[var(--mut)]"
          >
            {tCommon('close')}
          </button>
        </div>

        <p className="mt-2 text-xs text-[var(--mut)]">
          {tToday('dayMarkSheetSubtitle')}
        </p>

        <div className="mt-4 grid grid-cols-3 gap-2">
          {(['none', 'rest', 'justified'] as const).map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setMode(opt)}
              data-testid={`day-mark-mode-${opt}`}
              className={
                mode === opt
                  ? 'min-h-12 rounded-xl bg-[var(--acc)] px-2 text-xs font-semibold text-[var(--acc-fg)]'
                  : 'min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-2 text-xs font-medium text-[var(--txt)]'
              }
            >
              {opt === 'none'
                ? tToday('dayMarkKindNone')
                : opt === 'rest'
                  ? tToday('dayMarkKindRest')
                  : tToday('dayMarkKindJustified')}
            </button>
          ))}
        </div>

        {mode === 'justified' ? (
          <div className="mt-4 space-y-3">
            <p className="text-xs font-medium text-[var(--mut)]">
              {tToday('dayMarkReasonLabel')}
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {JUSTIFIED_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReason(r)}
                  data-testid={`day-mark-reason-${r}`}
                  className={
                    reason === r
                      ? 'min-h-12 rounded-xl bg-[var(--amber)] px-3 text-xs font-semibold text-[var(--amber-fg)]'
                      : 'min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-xs text-[var(--txt)]'
                  }
                >
                  {tReasons(r)}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {mode !== 'none' ? (
          <label className="mt-4 flex flex-col gap-1.5 text-xs text-[var(--mut)]">
            <span>{tToday('dayMarkNoteLabel')}</span>
            <textarea
              rows={2}
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={tToday('dayMarkNotePlaceholder')}
              data-testid="day-mark-note-input"
              className="rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3 text-sm text-[var(--txt)] placeholder:text-[var(--dim)]"
            />
          </label>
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
            data-testid="day-mark-save-btn"
            className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--acc)] px-5 text-sm font-semibold text-[var(--acc-fg)] disabled:opacity-50"
          >
            {tCommon('save')}
          </button>
        </div>
      </form>
    </div>
  );
}
