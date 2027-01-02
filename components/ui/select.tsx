'use client';

import { Check, ChevronDown } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { registerBackOverlay } from '@/lib/platform/back-handler';
import { cn } from '@/lib/utils';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  value: string;
  onValueChange: (value: string) => void;
  options: readonly SelectOption[];
  placeholder?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  id?: string;
  disabled?: boolean;
  testId?: string;
  className?: string;
  triggerClassName?: string;
  size?: 'default' | 'sm';
  dir?: 'rtl' | 'ltr';
}

interface PopoverCoords {
  top: number;
  bottom: number;
  left: number;
  width: number;
  maxHeight: number;
  openUpward: boolean;
}

const POPOVER_MAX_HEIGHT = 296;
const POPOVER_GAP = 6;
const VIEWPORT_MARGIN = 8;
const FLIP_THRESHOLD = 180;

function computePopoverCoords(triggerRect: DOMRect): PopoverCoords {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const spaceBelow = vh - triggerRect.bottom - VIEWPORT_MARGIN - POPOVER_GAP;
  const spaceAbove = triggerRect.top - VIEWPORT_MARGIN - POPOVER_GAP;
  const openUpward = spaceBelow < FLIP_THRESHOLD && spaceAbove > spaceBelow;
  const rawMax = openUpward ? spaceAbove : spaceBelow;
  const clampedMax =
    rawMax < 120 ? 120 : rawMax > POPOVER_MAX_HEIGHT ? POPOVER_MAX_HEIGHT : rawMax;

  const maxAllowedWidth = vw - VIEWPORT_MARGIN - VIEWPORT_MARGIN;
  const rawWidth = triggerRect.width < 160 ? 160 : triggerRect.width;
  const width = rawWidth > maxAllowedWidth ? maxAllowedWidth : rawWidth;

  let left = triggerRect.left;
  if (left + width > vw - VIEWPORT_MARGIN) {
    left = vw - VIEWPORT_MARGIN - width;
  }
  if (left < VIEWPORT_MARGIN) {
    left = VIEWPORT_MARGIN;
  }

  const top = openUpward
    ? triggerRect.top - POPOVER_GAP - clampedMax
    : triggerRect.bottom + POPOVER_GAP;
  const rawBottom = vh - triggerRect.top + POPOVER_GAP;
  const bottom = rawBottom < VIEWPORT_MARGIN ? VIEWPORT_MARGIN : rawBottom;

  return {
    top: top < VIEWPORT_MARGIN ? VIEWPORT_MARGIN : top,
    bottom,
    left,
    width,
    maxHeight: clampedMax,
    openUpward,
  };
}

function findNextEnabledIndex(
  options: readonly SelectOption[],
  startIndex: number,
  direction: 1 | -1,
): number {
  const total = options.length;
  if (total === 0) return -1;
  let cursor = startIndex;
  for (let i = 0; i < total; i++) {
    cursor += direction;
    if (cursor >= total) cursor = 0;
    if (cursor < 0) cursor = total - 1;
    if (!options[cursor]?.disabled) return cursor;
  }
  return -1;
}

function findEdgeEnabledIndex(
  options: readonly SelectOption[],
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
 * Accessible custom luminous Select component (ADR-19) rendered via portal to avoid clipping
 * inside cards/sheets with overflow-hidden, with automatic flip and full keyboard/RTL support.
 */
export function Select({
  value,
  onValueChange,
  options,
  placeholder,
  ariaLabel,
  ariaLabelledBy,
  id,
  disabled = false,
  testId,
  className,
  triggerClassName,
  size = 'default',
  dir,
}: SelectProps) {
  const baseId = useId();
  const listboxId = `${baseId}-listbox`;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const listboxRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [coords, setCoords] = useState<PopoverCoords | null>(null);
  const [resolvedDir, setResolvedDir] = useState<'rtl' | 'ltr'>(dir ?? 'rtl');

  const selectedIndex = useMemo(
    () => options.findIndex((opt) => opt.value === value),
    [options, value],
  );
  const selectedOption =
    selectedIndex >= 0 ? options[selectedIndex] : undefined;
  const displayLabel = selectedOption?.label ?? placeholder ?? '';

  const updatePosition = useCallback(() => {
    const triggerEl = triggerRef.current;
    if (!triggerEl) return;
    setCoords(computePopoverCoords(triggerEl.getBoundingClientRect()));
    if (!dir && typeof document !== 'undefined') {
      const docDir = document.documentElement.dir;
      setResolvedDir(docDir === 'ltr' ? 'ltr' : 'rtl');
    } else if (dir) {
      setResolvedDir(dir);
    }
  }, [dir]);

  const closePopover = useCallback((returnFocus = false) => {
    setOpen(false);
    setActiveIndex(-1);
    if (returnFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const openPopover = useCallback(
    (initialEdge?: 'first' | 'last') => {
      if (disabled || options.length === 0) return;
      updatePosition();
      const nextIdx =
        initialEdge !== undefined
          ? findEdgeEnabledIndex(options, initialEdge)
          : selectedIndex >= 0 && !options[selectedIndex]?.disabled
            ? selectedIndex
            : findEdgeEnabledIndex(options, 'first');
      setActiveIndex(nextIdx);
      setOpen(true);
    },
    [disabled, options, selectedIndex, updatePosition],
  );

  const commitSelection = useCallback(
    (opt: SelectOption) => {
      if (opt.disabled) return;
      onValueChange(opt.value);
      closePopover(true);
    },
    [closePopover, onValueChange],
  );

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, options.length, updatePosition]);

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const listboxEl = listboxRef.current;
    const optEl = optionRefs.current[activeIndex];
    if (!listboxEl || !optEl) return;
    const optTop = optEl.offsetTop;
    const optBottom = optTop + optEl.offsetHeight;
    if (optTop < listboxEl.scrollTop) {
      listboxEl.scrollTop = optTop;
    } else if (optBottom > listboxEl.scrollTop + listboxEl.clientHeight) {
      listboxEl.scrollTop = optBottom - listboxEl.clientHeight;
    }
  }, [open, activeIndex]);

  useEffect(() => {
    if (!open) return;
    return registerBackOverlay(`select-${baseId}`, 1, () => {
      closePopover(true);
    });
  }, [baseId, closePopover, open]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (listboxRef.current?.contains(target)) return;
      closePopover(false);
    };

    const handleScroll = (event: Event) => {
      const target = event.target as Node | null;
      if (target && listboxRef.current?.contains(target)) return;
      const triggerEl = triggerRef.current;
      if (!triggerEl) {
        closePopover(false);
        return;
      }
      const rect = triggerEl.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) {
        closePopover(false);
        return;
      }
      setCoords(computePopoverCoords(rect));
    };

    const handleResize = () => {
      closePopover(false);
    };

    // Capture Escape before parent modals/sheets (LinkActionSheet, SettingsSheet, etc.)
    // so Escape dismisses only the open Select listbox and returns focus to its trigger.
    const handleEscapeCapture = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      closePopover(true);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    window.addEventListener('keydown', handleEscapeCapture, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleEscapeCapture, true);
    };
  }, [closePopover, open]);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (disabled) return;

    if (!open) {
      if (
        event.key === 'Enter' ||
        event.key === ' ' ||
        event.key === 'ArrowDown'
      ) {
        event.preventDefault();
        openPopover(event.key === 'ArrowDown' && selectedIndex < 0 ? 'first' : undefined);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        openPopover(selectedIndex < 0 ? 'last' : undefined);
      } else if (event.key === 'Home') {
        event.preventDefault();
        openPopover('first');
      } else if (event.key === 'End') {
        event.preventDefault();
        openPopover('last');
      }
      return;
    }

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        setActiveIndex((curr) => findNextEnabledIndex(options, curr, 1));
        break;
      case 'ArrowUp':
        event.preventDefault();
        setActiveIndex((curr) => findNextEnabledIndex(options, curr, -1));
        break;
      case 'Home':
        event.preventDefault();
        setActiveIndex(findEdgeEnabledIndex(options, 'first'));
        break;
      case 'End':
        event.preventDefault();
        setActiveIndex(findEdgeEnabledIndex(options, 'last'));
        break;
      case 'Enter':
      case ' ': {
        event.preventDefault();
        const opt = activeIndex >= 0 ? options[activeIndex] : undefined;
        if (opt && !opt.disabled) {
          commitSelection(opt);
        }
        break;
      }
      case 'Escape':
        event.preventDefault();
        closePopover(true);
        break;
      case 'Tab':
        closePopover(false);
        break;
      default:
        break;
    }
  };

  const canPortal = open && coords !== null && typeof document !== 'undefined';

  return (
    <div className={cn('relative min-w-0 w-full', className)}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={
          open && activeIndex >= 0 ? `${baseId}-opt-${activeIndex}` : undefined
        }
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        disabled={disabled}
        data-testid={testId}
        data-value={value}
        onClick={(e) => {
          e.preventDefault();
          if (open) {
            closePopover(true);
          } else {
            openPopover();
          }
        }}
        onKeyDown={handleKeyDown}
        className={cn(
          'flex min-h-12 w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--card2)] text-[var(--txt)] transition-all',
          size === 'sm' ? 'px-2.5 text-xs' : 'px-3.5 text-sm',
          'hover:border-[var(--acc)]/45 focus-visible:border-[var(--acc)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]/30',
          open && 'border-[var(--acc)] ring-2 ring-[var(--acc)]/25',
          'disabled:pointer-events-none disabled:opacity-45',
          triggerClassName,
        )}
      >
        <span
          className={cn(
            'min-w-0 flex-1 truncate text-start',
            !selectedOption && 'text-[var(--dim)]',
          )}
        >
          {displayLabel}
        </span>
        <ChevronDown
          size={16}
          strokeWidth={1.75}
          aria-hidden="true"
          className={cn(
            'shrink-0 text-[var(--mut)] transition-transform duration-150',
            open && 'rotate-180 text-[var(--acc-text)]',
          )}
        />
      </button>

      {canPortal
        ? createPortal(
            <div
              ref={listboxRef}
              id={listboxId}
              role="listbox"
              dir={resolvedDir}
              aria-label={ariaLabel}
              aria-labelledby={ariaLabelledBy}
              data-testid={testId ? `${testId}-listbox` : undefined}
              style={{
                ...(coords.openUpward
                  ? { bottom: coords.bottom }
                  : { top: coords.top }),
                left: coords.left,
                width: coords.width,
                maxHeight: coords.maxHeight,
              }}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              className="fixed z-[70] overflow-y-auto overscroll-contain rounded-xl border border-[var(--line-strong)] bg-[var(--card)] p-1.5 shadow-[var(--shadow-elevated)]"
            >
              {options.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={opt.value}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    id={`${baseId}-opt-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={opt.disabled}
                    data-option-value={opt.value}
                    onMouseEnter={() => {
                      if (!opt.disabled) setActiveIndex(idx);
                    }}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      commitSelection(opt);
                    }}
                    onKeyDown={handleKeyDown}
                    className={cn(
                      'flex min-h-11 w-full min-w-0 items-center justify-between gap-2 rounded-lg px-3 py-2 text-start text-sm transition-colors',
                      'focus-visible:outline-none disabled:pointer-events-none disabled:opacity-45',
                      isSelected
                        ? 'bg-[var(--acc-soft)] font-semibold text-[var(--acc-text)]'
                        : isActive
                          ? 'bg-[var(--card2)] text-[var(--txt)]'
                          : 'text-[var(--txt)] hover:bg-[var(--card2)]',
                    )}
                  >
                    <span className="min-w-0 flex-1 break-words">
                      {opt.label}
                    </span>
                    {isSelected ? (
                      <Check
                        size={15}
                        strokeWidth={2}
                        aria-hidden="true"
                        className="shrink-0 text-[var(--acc-text)]"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
