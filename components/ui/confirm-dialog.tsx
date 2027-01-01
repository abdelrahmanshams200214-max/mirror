'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'accent' | 'amber';
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  testId?: string;
}

/**
 * Accessible confirmation sheet with explicit action verb (never generic "Yes/OK")
 * and Escape / backdrop dismissal without nesting sheets.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  tone = 'amber',
  busy = false,
  onConfirm,
  onCancel,
  testId,
}: ConfirmDialogProps) {
  const tCommon = useTranslations('common');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  const confirmClasses =
    tone === 'amber'
      ? 'inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl bg-[var(--amber)] px-5 py-3 text-sm font-semibold text-[var(--amber-fg)] transition-opacity hover:opacity-90 disabled:opacity-50'
      : 'inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl bg-[var(--acc)] px-5 py-3 text-sm font-semibold text-[var(--acc-fg)] transition-opacity hover:opacity-90 disabled:opacity-50';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      data-testid={testId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--card)] p-5 shadow-xl">
        <h2
          id="confirm-dialog-title"
          className="text-base font-semibold text-[var(--txt)]"
        >
          {title}
        </h2>
        <p className="mt-2 text-sm text-[var(--mut)]">{description}</p>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 py-3 text-sm font-medium text-[var(--txt)] hover:border-[var(--mut)]"
          >
            {cancelLabel ?? tCommon('cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={confirmClasses}
            data-testid={testId ? `${testId}-confirm` : undefined}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
