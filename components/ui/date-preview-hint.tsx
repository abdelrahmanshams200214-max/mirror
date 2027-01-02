'use client';

import { isIsoDate } from '@/lib/calc/date';
import { formatLocalDate } from '@/lib/i18n/format';
import type { AppLocale } from '@/lib/i18n/routing';
import { cn } from '@/lib/utils';

export interface DatePreviewHintProps {
  value: string;
  locale: AppLocale;
  className?: string;
  testId?: string;
}

/**
 * Renders a calm readable date preview (e.g. "2 يناير 2027" / "2 January 2027")
 * beneath or beside native `<input type="date">` fields to eliminate MM/DD/YYYY ambiguity (ADR-22).
 * Uses `tabular-nums` (never `num-iso`) because Arabic month names sit inside RTL text.
 */
export function DatePreviewHint({
  value,
  locale,
  className,
  testId,
}: DatePreviewHintProps) {
  if (!value || !isIsoDate(value)) return null;

  return (
    <span
      data-testid={testId}
      className={cn('text-xs text-[var(--dim)] tabular-nums', className)}
    >
      {formatLocalDate(value, locale)}
    </span>
  );
}
