import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export type BadgeVariant = 'default' | 'accent' | 'amber' | 'outline';

const BADGE_VARIANTS: Record<BadgeVariant, string> = {
  default: 'border border-transparent bg-[var(--card2)] text-[var(--mut)]',
  accent:
    'border border-[var(--acc-border)] bg-[var(--acc-soft)] text-[var(--acc-text)]',
  amber:
    'border border-[var(--amber)]/30 bg-[var(--amber-soft)] text-[var(--amber)]',
  outline: 'border border-[var(--line)] bg-transparent text-[var(--mut)]',
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

export function Badge({
  className,
  variant = 'default',
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium leading-normal whitespace-normal break-words',
        BADGE_VARIANTS[variant],
        className,
      )}
      {...props}
    />
  );
}