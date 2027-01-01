'use client';

import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'outline-accent'
  | 'quiet-accent'
  | 'ghost'
  | 'subtle-amber'
  | 'amber';

export type ButtonSize = 'default' | 'sm' | 'lg' | 'icon';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'btn-primary-luminous border border-transparent font-semibold',
  secondary:
    'border border-[var(--line)] bg-[var(--card2)] text-[var(--txt)] font-medium hover:border-[var(--line-strong)] hover:bg-[var(--card)]',
  'outline-accent':
    'border border-[var(--acc-border)] bg-[var(--acc-soft)] text-[var(--acc-text)] font-medium hover:border-[var(--acc)]/55',
  'quiet-accent':
    'border border-transparent bg-transparent text-[var(--acc-text)] font-medium hover:bg-[var(--acc-soft)]',
  ghost:
    'border border-transparent bg-transparent text-[var(--mut)] font-medium hover:bg-[var(--card2)] hover:text-[var(--txt)]',
  'subtle-amber':
    'border border-[var(--amber)]/35 bg-[var(--amber-soft)] text-[var(--amber)] font-medium hover:border-[var(--amber)]/65',
  amber:
    'border border-transparent bg-[var(--amber)] text-[var(--amber-fg)] font-semibold hover:opacity-92 active:scale-[0.985]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  default: 'min-h-12 min-w-12 px-5 py-2.5 text-sm',
  sm: 'min-h-12 min-w-12 px-3.5 py-2 text-xs',
  lg: 'min-h-13 min-w-12 px-6 py-3 text-base',
  icon: 'size-12 shrink-0 p-0',
};

export function buttonVariants({
  variant = 'secondary',
  size = 'default',
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}): string {
  return cn(
    'inline-flex max-w-full min-w-0 items-center justify-center gap-2 rounded-xl text-center leading-snug transition-all duration-150 ease-out select-none',
    size === 'icon' ? '' : 'whitespace-normal break-words',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]',
    'disabled:pointer-events-none disabled:opacity-45',
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    className,
  );
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'secondary', size = 'default', type = 'button', ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={buttonVariants({ variant, size, className })}
        {...props}
      />
    );
  },
);

Button.displayName = 'Button';