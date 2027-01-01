'use client';

import Link from 'next/link';

export interface EmptyStateAction {
  label: string;
  href?: string;
  onClick?: () => void;
  variant?: 'primary' | 'secondary';
  testId?: string;
}

export interface EmptyStateProps {
  message: string;
  primaryAction?: EmptyStateAction;
  secondaryAction?: EmptyStateAction;
  testId?: string;
}

/**
 * Single-sentence calm empty state with one or two clear actions (§5.7).
 */
export function EmptyState({
  message,
  primaryAction,
  secondaryAction,
  testId,
}: EmptyStateProps) {
  const renderAction = (action: EmptyStateAction) => {
    const isPrimary = action.variant !== 'secondary';
    const cls = isPrimary
      ? 'inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl bg-[var(--acc)] px-5 py-3 text-sm font-semibold text-[var(--acc-fg)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--acc)]'
      : 'inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-5 py-3 text-sm font-medium text-[var(--txt)] transition-colors hover:border-[var(--mut)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--acc)]';

    if (action.href) {
      return (
        <Link href={action.href} className={cls} data-testid={action.testId}>
          {action.label}
        </Link>
      );
    }
    return (
      <button
        type="button"
        onClick={action.onClick}
        className={cls}
        data-testid={action.testId}
      >
        {action.label}
      </button>
    );
  };

  return (
    <section
      data-testid={testId}
      className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6 text-center"
    >
      <p className="text-sm text-[var(--mut)]">{message}</p>
      {primaryAction || secondaryAction ? (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          {primaryAction ? renderAction(primaryAction) : null}
          {secondaryAction ? renderAction(secondaryAction) : null}
        </div>
      ) : null}
    </section>
  );
}
