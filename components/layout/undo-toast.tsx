'use client';

import { RotateCcw, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

/**
 * Fixed 10-second Undo bar positioned cleanly above bottom navigation (§5.1 #5, §5.7, ADR-19).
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
      <div className="card-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 shadow-[var(--shadow-elevated)] backdrop-blur-xl">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <p className="min-w-0 flex-1 break-words text-sm text-[var(--txt)]">
            {undoState.message}
          </p>
          <Badge className="shrink-0 tabular-nums">
            {tUndo('remainingSeconds', { seconds: undoState.secondsLeft })}
          </Badge>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Button
            variant="amber"
            size="sm"
            onClick={() => void triggerUndo()}
            data-testid="undo-toast-action"
          >
            <RotateCcw size={15} strokeWidth={1.75} aria-hidden="true" />
            <span>{tUndo('button')}</span>
          </Button>
          <Button
            variant="secondary"
            size="icon"
            onClick={dismissUndo}
            aria-label={tCommon('dismiss')}
          >
            <X size={17} strokeWidth={1.75} aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}