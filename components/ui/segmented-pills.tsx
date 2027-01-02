'use client';

import { useRef, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { cn } from '@/lib/utils';

export interface SegmentedPillOption<T extends string = string> {
  value: T;
  label: string;
  hint?: string;
  disabled?: boolean;
}

export interface SegmentedPillsProps<T extends string = string> {
  value: T;
  onValueChange: (value: T) => void;
  options: readonly SegmentedPillOption<T>[];
  ariaLabel?: string;
  ariaLabelledBy?: string;
  disabled?: boolean;
  testId?: string;
  optionTestIdPrefix?: string;
  className?: string;
  pillClassName?: string;
  columns?: 'wrap' | 2 | 3 | 4;
  dir?: 'rtl' | 'ltr';
}

const LAYOUT_CLASSES: Record<'wrap' | 2 | 3 | 4, string> = {
  wrap: 'flex flex-wrap gap-2',
  2: 'grid grid-cols-2 gap-2',
  3: 'grid grid-cols-1 gap-2 sm:grid-cols-3',
  4: 'grid grid-cols-2 gap-2 sm:grid-cols-4',
};

function findNextEnabledIndex<T extends string>(
  options: readonly SegmentedPillOption<T>[],
  startIndex: number,
  step: 1 | -1,
): number {
  const total = options.length;
  if (total === 0) return -1;
  let cursor = startIndex;
  for (let i = 0; i < total; i++) {
    if (step === 1) {
      cursor += 1;
      if (cursor >= total) cursor = 0;
    } else {
      cursor -= 1;
      if (cursor < 0) cursor = total - 1;
    }
    if (!options[cursor]?.disabled) return cursor;
  }
  return -1;
}

function findEdgeEnabledIndex<T extends string>(
  options: readonly SegmentedPillOption<T>[],
  edge: 'first' | 'last',
): number {
  if (edge === 'first') {
    for (let i = 0; i < options.length; i++) {
      if (!options[i]?.disabled) return i;
    }
    return -1;
  }
  for (let i = options.length - 1; i >= 0; i--) {
    if (!options[i]?.disabled) return i;
  }
  return -1;
}

/**
 * Accessible unified segmented pill selector (`role="radiogroup"`) replacing
 * native selects or oversized cards for 3-5 short options (ADR-22).
 * Supports RTL-aware arrow key navigation, >=44px touch targets, and smooth 150ms transitions.
 */
export function SegmentedPills<T extends string = string>({
  value,
  onValueChange,
  options,
  ariaLabel,
  ariaLabelledBy,
  disabled = false,
  testId,
  optionTestIdPrefix,
  className,
  pillClassName,
  columns = 'wrap',
  dir,
}: SegmentedPillsProps<T>) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const firstEnabledIndex = findEdgeEnabledIndex(options, 'first');
  const selectedIndex = options.findIndex((opt) => opt.value === value);
  const tabbableIndex =
    selectedIndex >= 0 && !options[selectedIndex]?.disabled
      ? selectedIndex
      : firstEnabledIndex;

  function resolveIsRtl(): boolean {
    if (dir) return dir === 'rtl';
    if (typeof document !== 'undefined') {
      const rootDir = document.documentElement.dir || document.dir;
      return rootDir === 'rtl';
    }
    return true;
  }

  function handleKeyDown(
    e: ReactKeyboardEvent<HTMLButtonElement>,
    currentIndex: number,
  ) {
    if (disabled) return;
    const isRtl = resolveIsRtl();
    let targetIndex = -1;

    switch (e.key) {
      case 'ArrowRight':
        targetIndex = findNextEnabledIndex(
          options,
          currentIndex,
          isRtl ? -1 : 1,
        );
        break;
      case 'ArrowLeft':
        targetIndex = findNextEnabledIndex(
          options,
          currentIndex,
          isRtl ? 1 : -1,
        );
        break;
      case 'ArrowDown':
        targetIndex = findNextEnabledIndex(options, currentIndex, 1);
        break;
      case 'ArrowUp':
        targetIndex = findNextEnabledIndex(options, currentIndex, -1);
        break;
      case 'Home':
        targetIndex = findEdgeEnabledIndex(options, 'first');
        break;
      case 'End':
        targetIndex = findEdgeEnabledIndex(options, 'last');
        break;
      default:
        return;
    }

    if (targetIndex < 0) return;
    e.preventDefault();
    const targetOption = options[targetIndex];
    if (!targetOption) return;
    buttonRefs.current[targetIndex]?.focus();
    onValueChange(targetOption.value);
  }

  const effectivePrefix = optionTestIdPrefix ?? testId;

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-disabled={disabled || undefined}
      data-testid={testId}
      dir={dir}
      className={cn(LAYOUT_CLASSES[columns], 'min-w-0', className)}
    >
      {options.map((opt, idx) => {
        const isSelected = opt.value === value;
        const isDisabled = disabled || Boolean(opt.disabled);
        const hasHint = Boolean(opt.hint);
        const optTestId = effectivePrefix
          ? `${effectivePrefix}-${opt.value}`
          : undefined;

        return (
          <button
            key={opt.value}
            ref={(el) => {
              buttonRefs.current[idx] = el;
            }}
            type="button"
            role="radio"
            aria-checked={isSelected}
            disabled={isDisabled}
            tabIndex={idx === tabbableIndex && !isDisabled ? 0 : -1}
            data-option-value={opt.value}
            data-testid={optTestId}
            onClick={() => {
              if (!isDisabled) onValueChange(opt.value);
            }}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={cn(
              'inline-flex min-h-[44px] min-w-0 flex-col justify-center rounded-xl border px-3.5 py-2 text-sm leading-snug break-words transition-colors duration-150 ease-out',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--card)]',
              'disabled:pointer-events-none disabled:opacity-45',
              hasHint
                ? 'items-start gap-1 py-2.5 text-start'
                : 'items-center text-center',
              isSelected
                ? 'border-[var(--acc-border)] bg-[var(--acc-soft)] font-medium text-[var(--acc-text)]'
                : 'border-[var(--line)] bg-[var(--card2)] text-[var(--mut)] hover:border-[var(--line-strong)] hover:text-[var(--txt)]',
              pillClassName,
            )}
          >
            <span className="min-w-0 break-words">{opt.label}</span>
            {opt.hint ? (
              <span
                className={cn(
                  'min-w-0 break-words text-xs font-normal leading-snug',
                  isSelected
                    ? 'text-[var(--txt)] opacity-85'
                    : 'text-[var(--dim)]',
                )}
              >
                {opt.hint}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
