'use client';

import { cn } from '@/lib/utils';

export interface ProgressBarProps {
  /** Pre-clamped visual width 0..100 computed via `clampBarWidth()` in `lib/i18n/format.ts`. */
  barWidth: number;
  isEmpty?: boolean;
  emptyLabel?: string;
  ariaLabel: string;
  className?: string;
  testId?: string;
}

/**
 * Luminous calm progress bar (ADR-19, §5.2 #4–#5, §5.3 #3):
 * - Empty state renders a solid neutral gray track with an explicit calm line, never a spinner or hidden dash.
 * - Uses emerald accent `--acc` with a subtle top specular sheen and zero warning red.
 */
export function ProgressBar({
  barWidth,
  isEmpty = false,
  emptyLabel,
  ariaLabel,
  className,
  testId,
}: ProgressBarProps) {
  const showFill = !isEmpty && barWidth > 0;

  return (
    <div className={cn('w-full min-w-0', className)} data-testid={testId}>
      <div
        role="progressbar"
        aria-label={ariaLabel}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={isEmpty ? 0 : barWidth}
        className="relative h-2.5 w-full overflow-hidden rounded-full border border-[var(--line)] bg-[var(--card2)] shadow-[inset_0_1px_2px_rgba(0,0,0,0.08)]"
      >
        {showFill ? (
          <div
            className="progress-fill-luminous relative h-full overflow-hidden rounded-full transition-[width] duration-300 ease-out motion-reduce:transition-none"
            style={{ width: `${barWidth}%` }}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-white/40"
            />
          </div>
        ) : null}
      </div>
      {isEmpty && emptyLabel ? (
        <p className="mt-1.5 min-w-0 break-words text-xs text-[var(--dim)]">
          {emptyLabel}
        </p>
      ) : null}
    </div>
  );
}