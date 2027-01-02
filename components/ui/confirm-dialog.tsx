'use client';

import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { registerBackOverlay } from '@/lib/platform/back-handler';
import { Button } from './button';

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
 * and Escape / backdrop dismissal without nesting sheets (ADR-19).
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

  const onCancelRef = useRef(onCancel);
  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);

  useEffect(() => {
    if (!open) return;
    const unregisterBack = registerBackOverlay('confirm-dialog', 1, () => {
      onCancelRef.current();
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancelRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      unregisterBack();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      data-testid={testId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="card-surface w-full max-w-md min-w-0 rounded-2xl p-6 shadow-[var(--shadow-elevated)]">
        <h2
          id="confirm-dialog-title"
          className="min-w-0 break-words text-base font-semibold text-[var(--txt)]"
        >
          {title}
        </h2>
        <p className="mt-2 min-w-0 break-words text-sm text-[var(--mut)]">
          {description}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
          <Button
            variant="secondary"
            onClick={onCancel}
            disabled={busy}
          >
            {cancelLabel ?? tCommon('cancel')}
          </Button>
          <Button
            variant={tone === 'amber' ? 'amber' : 'primary'}
            onClick={onConfirm}
            disabled={busy}
            data-testid={testId ? `${testId}-confirm` : undefined}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}