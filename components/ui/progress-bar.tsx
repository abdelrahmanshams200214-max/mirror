'use client';

export interface ProgressBarProps {
  /** Pre-clamped visual width 0..100 computed via `clampBarWidth()` in `lib/i18n/format.ts`. */
  barWidth: number;
  isEmpty?: boolean;
  emptyLabel?: string;
  ariaLabel: string;
  testId?: string;
}

/**
 * Solid calm dark progress bar (§5.2 #4–#5, §5.3 #3):
 * - Empty state renders a solid neutral gray bar with an explicit calm line, never a spinner or hidden dash.
 * - Uses single accent `--acc` (`#4cc98d`), zero warning red.
 */
export function ProgressBar({
  barWidth,
  isEmpty = false,
  emptyLabel,
  ariaLabel,
  testId,
}: ProgressBarProps) {
  return (
    <div className="w-full" data-testid={testId}>
      <div
        role="progressbar"
        aria-label={ariaLabel}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={isEmpty ? 0 : barWidth}
        className="h-2.5 w-full overflow-hidden rounded-full border border-[var(--line)] bg-[var(--card2)]"
      >
        {!isEmpty && barWidth > 0 ? (
          <div
            className="h-full rounded-full bg-[var(--acc)] transition-[width] duration-200"
            style={{ width: `${barWidth}%` }}
          />
        ) : null}
      </div>
      {isEmpty && emptyLabel ? (
        <p className="mt-1.5 text-xs text-[var(--dim)]">{emptyLabel}</p>
      ) : null}
    </div>
  );
}
