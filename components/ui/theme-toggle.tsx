'use client';

import { Moon, Sun } from 'lucide-react';
import { flushSync } from 'react-dom';
import { useTranslations } from 'next-intl';
import { useTheme } from '@/components/providers/theme-provider';
import { cn } from '@/lib/utils';

type ViewTransitionLike = {
  finished?: Promise<unknown>;
  ready?: Promise<unknown>;
  updateCallbackDone?: Promise<unknown>;
};

type DocumentWithViewTransition = Document & {
  startViewTransition?: (callback: () => void) => ViewTransitionLike;
};

export interface ThemeToggleProps {
  className?: string;
  testId?: string;
}

/**
 * Calm luminous Sun/Moon theme switcher (ADR-19):
 * uses View Transitions API when available and degrades cleanly under prefers-reduced-motion.
 */
export function ThemeToggle({
  className,
  testId = 'header-theme-toggle',
}: ThemeToggleProps) {
  const { resolvedTheme, toggleQuickTheme } = useTheme();
  const tSettings = useTranslations('settings');
  const isDark = resolvedTheme === 'dark';

  function handleToggle() {
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const doc =
      typeof document !== 'undefined'
        ? (document as DocumentWithViewTransition)
        : null;

    if (doc && typeof doc.startViewTransition === 'function' && !prefersReduced) {
      try {
        const transition = doc.startViewTransition(() => {
          flushSync(() => {
            toggleQuickTheme();
          });
        });
        void transition?.finished?.catch(() => {});
        void transition?.ready?.catch(() => {});
        void transition?.updateCallbackDone?.catch(() => {});
        return;
      } catch {
        // Fallback to instant swap if view transition cannot start
      }
    }

    toggleQuickTheme();
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={
        isDark
          ? tSettings('themeSwitchToLight')
          : tSettings('themeSwitchToDark')
      }
      data-testid={testId}
      className={cn(
        'relative inline-flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--card)] text-[var(--txt)] shadow-sm transition-all duration-200 ease-out hover:border-[var(--mut)] hover:bg-[var(--card2)]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]',
        className,
      )}
    >
      <Sun
        size={19}
        strokeWidth={1.75}
        aria-hidden="true"
        className={cn(
          'absolute transition-all duration-300 ease-out motion-reduce:transition-none',
          isDark
            ? 'rotate-0 scale-100 text-[var(--amber)] opacity-100'
            : 'rotate-90 scale-50 opacity-0',
        )}
      />
      <Moon
        size={19}
        strokeWidth={1.75}
        aria-hidden="true"
        className={cn(
          'absolute transition-all duration-300 ease-out motion-reduce:transition-none',
          isDark
            ? '-rotate-90 scale-50 opacity-0'
            : 'rotate-0 scale-100 text-[var(--acc-text)] opacity-100',
        )}
      />
    </button>
  );
}