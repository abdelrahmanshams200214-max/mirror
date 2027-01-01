'use client';

import { Square } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { Button } from '@/components/ui/button';
import {
  computeElapsedSeconds,
  formatClockDuration,
} from '@/lib/data/timer-helpers';

/**
 * Computes live wall-clock elapsed seconds from an ISO `started_at` timestamp (§8.2).
 * Always derives delta from `started_at` rather than incrementing a counter.
 */
export function useLiveElapsedSeconds(startedAtIso: string | null): number {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!startedAtIso) return;
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [startedAtIso]);

  if (!startedAtIso) return 0;
  return computeElapsedSeconds(startedAtIso, nowMs);
}

/** Pure `.num-iso` HH:MM:SS live clock span; remounts cleanly via `key={startedAtIso}`. */
export function LiveTimerClock({
  startedAtIso,
  testId,
  className,
}: {
  startedAtIso: string;
  testId?: string;
  className?: string;
}) {
  const elapsed = useLiveElapsedSeconds(startedAtIso);
  return (
    <span data-testid={testId} className={className ?? 'num-iso'}>
      {formatClockDuration(elapsed)}
    </span>
  );
}

function ActiveTimerBarInner({
  sessionId,
  startedAtIso,
  actionName,
  onStop,
}: {
  sessionId: string;
  startedAtIso: string;
  actionName: string;
  onStop: (id: string) => void;
}) {
  const tTimer = useTranslations('timer');
  const elapsed = useLiveElapsedSeconds(startedAtIso);

  return (
    <div
      role="region"
      aria-label={tTimer('activeBarLabel')}
      data-testid="active-timer-bar"
      className="border-b border-[var(--line)] bg-[var(--card)]"
    >
      <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-2.5 px-4 py-1.5 sm:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-full bg-[var(--acc)] animate-pulse motion-reduce:animate-none"
          />
          <span className="min-w-0 flex-1 truncate text-xs font-medium text-[var(--txt)] sm:text-sm">
            {actionName}
          </span>
          <span
            data-testid="active-timer-clock"
            className="num-iso shrink-0 rounded-lg border border-[var(--acc-border)] bg-[var(--acc-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--acc-text)] sm:text-sm"
          >
            {formatClockDuration(elapsed)}
          </span>
        </div>

        {/* Single Stop action — strictly NO pause button (§8.2) */}
        <Button
          variant="subtle-amber"
          size="sm"
          onClick={() => onStop(sessionId)}
          aria-label={tTimer('stopAria', { name: actionName })}
          data-testid="active-timer-stop"
          className="shrink-0 gap-1.5 px-3"
        >
          <Square size={13} strokeWidth={1.75} aria-hidden="true" />
          <span>{tTimer('stopShort')}</span>
        </Button>
      </div>
    </div>
  );
}

/**
 * Global sticky active timer bar rendered in AppShell across all 5 tabs (§8.2).
 */
export function ActiveTimerBar() {
  const tTimer = useTranslations('timer');
  const { activeTimer, activeTimerAction, stopTimer } = useMirrorData();

  if (!activeTimer || activeTimer.status !== 'running') {
    return null;
  }

  return (
    <ActiveTimerBarInner
      key={activeTimer.id}
      sessionId={activeTimer.id}
      startedAtIso={activeTimer.started_at}
      actionName={activeTimerAction?.name ?? tTimer('activeBarLabel')}
      onStop={(id) => void stopTimer(id)}
    />
  );
}
