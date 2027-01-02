'use client';

import Link from 'next/link';
import { Button, buttonVariants } from './button';
import { Card } from './card';

export interface EmptyStateAction {
  label: string;
  href?: string;
  onClick?: () => void;
  variant?: 'primary' | 'secondary' | 'outline-accent' | 'quiet-accent';
  testId?: string;
}

export interface EmptyStateProps {
  message: string;
  primaryAction?: EmptyStateAction;
  secondaryAction?: EmptyStateAction;
  testId?: string;
}

/**
 * Single-sentence calm empty state with one or two clear actions (§5.7, ADR-19).
 */
export function EmptyState({
  message,
  primaryAction,
  secondaryAction,
  testId,
}: EmptyStateProps) {
  const renderAction = (action: EmptyStateAction) => {
    const variant = action.variant ?? 'primary';

    if (action.href) {
      return (
        <Link
          href={action.href}
          className={buttonVariants({ variant })}
          data-testid={action.testId}
        >
          {action.label}
        </Link>
      );
    }
    return (
      <Button
        variant={variant}
        onClick={action.onClick}
        data-testid={action.testId}
      >
        {action.label}
      </Button>
    );
  };

  return (
    <section data-testid={testId}>
      <Card className="p-6 text-center sm:p-8">
        <p className="mx-auto max-w-md min-w-0 break-words text-sm text-[var(--mut)]">
          {message}
        </p>
        {primaryAction || secondaryAction ? (
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            {primaryAction ? renderAction(primaryAction) : null}
            {secondaryAction ? renderAction(secondaryAction) : null}
          </div>
        ) : null}
      </Card>
    </section>
  );
}