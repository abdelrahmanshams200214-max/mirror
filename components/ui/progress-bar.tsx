'use client';

import { cn } from '@/lib/utils';

export interface ProgressBarProps {
  /** Pre-clamped visual width 0..100 computed via `clampBarWidth()` in `lib/i18n/format.ts`. */
  barWidth: number;
  isEmpty?: boolean;
  emptyLabel?: string;
  ariaLabel: string;
  size?: 'thin' | 'default';
  className?: string;
  testId?: string;
}

/**
 * Quiet minimal progress bar (ADR-20, §5.2 #4–#5, §5.3 #3):
 * - Empty state renders a flat neutral track with an optional calm line, never a spinner or hidden dash.
 * - Uses flat emerald accent `--acc` with zero neon glow or warning red.
 */
export function ProgressBar({
  barWidth,
  isEmpty = false,
  emptyLabel,
  ariaLabel,
  size = 'default',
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
        className={cn(
          'relative w-full overflow-hidden rounded-full bg-[var(--card2)]',
          size === 'thin' ? 'h-1' : 'h-1.5',
        )}
      >
        {showFill ? (
          <div
            className="h-full rounded-full bg-[var(--acc)] transition-[width] duration-300 ease-out motion-reduce:transition-none"
            style={{ width: `${barWidth}%` }}
          />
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