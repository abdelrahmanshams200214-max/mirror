'use client';

import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';

/**
 * Fixed 10-second Undo bar positioned cleanly above bottom navigation (§5.1 #5, §5.7).
 */
export function UndoToast() {
  const tUndo = useTranslations('undo');
  const tCommon = useTranslations('common');
  const { undoState, triggerUndo, dismissUndo } = useMirrorData();

  if (!undoState) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="undo-toast"
      className="fixed inset-x-4 bottom-24 z-40 mx-auto max-w-xl md:bottom-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--card)] px-4 py-2.5 shadow-xl">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <p className="truncate text-sm text-[var(--txt)]">
            {undoState.message}
          </p>
          <span className="tabular-nums shrink-0 rounded-lg border border-[var(--line)] bg-[var(--card2)] px-2 py-0.5 text-xs text-[var(--mut)]">
            {tUndo('remainingSeconds', { seconds: undoState.secondsLeft })}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void triggerUndo()}
            data-testid="undo-toast-action"
            className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl bg-[var(--amber)] px-4 py-2 text-sm font-semibold text-[var(--amber-fg)] transition-opacity hover:opacity-90"
          >
            {tUndo('button')}
          </button>
          <button
            type="button"
            onClick={dismissUndo}
            aria-label={tCommon('dismiss')}
            className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 py-2 text-xs text-[var(--mut)] hover:text-[var(--txt)]"
          >
            {tCommon('close')}
          </button>
        </div>
      </div>
    </div>
  );
}
