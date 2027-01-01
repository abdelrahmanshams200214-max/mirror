'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  CalendarRange,
  CheckCircle2,
  Languages,
  ListChecks,
  Settings,
  Target,
  WifiOff,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { shouldShowWeeklyExportReminder } from '@/lib/data/view-models';
import { cn } from '@/lib/utils';
import { ActiveTimerBar } from '@/components/today/active-timer-bar';
import { TimerReviewDialog } from '@/components/today/timer-review-dialog';
import { SettingsSheet } from './settings-sheet';
import { UndoToast } from './undo-toast';

const NAV_TABS = [
  { key: 'today', segment: 'today' },
  { key: 'goals', segment: 'goals' },
  { key: 'period', segment: 'periods' },
  { key: 'habits', segment: 'habits' },
  { key: 'progress', segment: 'progress' },
] as const;

type NavSegment = (typeof NAV_TABS)[number]['segment'];

function TabIcon({
  segment,
  className,
}: {
  segment: NavSegment;
  className?: string;
}) {
  const iconProps = {
    size: 19,
    strokeWidth: 1.75,
    'aria-hidden': true as const,
    className: cn('shrink-0', className),
  };

  if (segment === 'today') return <CheckCircle2 {...iconProps} />;
  if (segment === 'goals') return <Target {...iconProps} />;
  if (segment === 'periods') return <CalendarRange {...iconProps} />;
  if (segment === 'habits') return <ListChecks {...iconProps} />;
  return <BarChart3 {...iconProps} />;
}

/**
 * Main responsive application shell (ADR-19):
 * - Frosted glass header & mobile bottom nav (`backdrop-blur-xl`).
 * - Unified `lucide-react` iconography (`strokeWidth={1.75}`) and animated `ThemeToggle`.
 * - 5 active navigation tabs (Today / Goals / Period / Habits / Progress).
 * - Calm in-app notices with full RTL text containment (`min-w-0 break-words`).
 */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const tApp = useTranslations('app');
  const tNav = useTranslations('nav');
  const tCommon = useTranslations('common');
  const tNotices = useTranslations('notices');

  const {
    locale,
    state,
    isOffline,
    openSettings,
    autoResumedGoalNames,
    dismissAutoResumed,
    showFirstLogNotice,
    dismissFirstLogNotice,
    switchLocale,
  } = useMirrorData();

  const [dismissedExportReminder, setDismissedExportReminder] = useState(false);

  const showExportReminder =
    !dismissedExportReminder &&
    Boolean(state) &&
    shouldShowWeeklyExportReminder(state?.profile ?? null, state!.ctx);

  const nextLocale = locale === 'ar' ? 'en' : 'ar';

  function isTabActive(segment: string): boolean {
    const base = `/${locale}/${segment}`;
    return pathname === base || pathname.startsWith(`${base}/`);
  }

  return (
    <div className="min-h-dvh bg-[var(--bg)] text-[var(--txt)] md:flex">
      {/* Desktop side navigation — 5 active tabs */}
      <aside
        aria-label={tNav('mainNavigation')}
        className="hidden md:sticky md:top-0 md:flex md:h-dvh md:w-60 md:shrink-0 md:flex-col md:border-e md:border-[var(--line)] md:bg-[var(--card)]/70 md:p-5 md:backdrop-blur-xl"
      >
        <Link
          href={`/${locale}/today`}
          className="mb-8 flex items-center gap-3 rounded-xl px-2 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]"
        >
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--acc-soft)] ring-1 ring-[var(--acc)]/30"
          >
            <span className="size-2.5 rounded-full bg-[var(--acc)] shadow-[var(--acc-glow)]" />
          </span>
          <span className="min-w-0">
            <span className="block break-words text-lg font-bold leading-tight text-[var(--txt)]">
              {tApp('name')}
            </span>
            <span className="block break-words text-xs font-medium text-[var(--dim)]">
              {tApp('principle')}
            </span>
          </span>
        </Link>

        <nav className="flex flex-col gap-1.5" data-testid="desktop-nav">
          {NAV_TABS.map((tab) => {
            const active = isTabActive(tab.segment);
            return (
              <Link
                key={tab.segment}
                href={`/${locale}/${tab.segment}`}
                data-testid={`nav-tab-${tab.segment}`}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'group relative flex min-h-12 min-w-0 items-center gap-3 rounded-xl px-4 py-2.5 text-sm transition-all duration-150 ease-out',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]',
                  active
                    ? 'btn-primary-luminous font-semibold'
                    : 'font-medium text-[var(--mut)] hover:bg-[var(--card2)] hover:text-[var(--txt)]',
                )}
              >
                <TabIcon
                  segment={tab.segment}
                  className={cn(
                    'transition-transform duration-150 group-hover:scale-105',
                    active ? 'text-[var(--acc-fg)]' : 'text-[var(--dim)] group-hover:text-[var(--txt)]',
                  )}
                />
                <span className="min-w-0 break-words">{tNav(tab.key)}</span>
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Main content column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="glass-bar sticky top-0 z-30 border-b border-[var(--line)]">
          <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-2 px-4 py-2.5 sm:px-6 md:justify-end">
            <Link
              href={`/${locale}/today`}
              className="flex min-w-0 items-center gap-2.5 rounded-lg py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)] md:hidden"
            >
              <span
                aria-hidden="true"
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--acc-soft)] ring-1 ring-[var(--acc)]/30 md:hidden"
              >
                <span className="size-2 rounded-full bg-[var(--acc)] shadow-[var(--acc-glow)]" />
              </span>
              <span className="min-w-0 break-words text-base font-bold text-[var(--txt)]">
                {tApp('name')}
              </span>
            </Link>

            <div className="flex shrink-0 items-center gap-2">
              <ThemeToggle testId="header-theme-toggle" />

              <button
                type="button"
                onClick={() => void switchLocale(nextLocale)}
                aria-label={tCommon('switchLanguageLabel')}
                data-testid="header-locale-switch"
                className={cn(
                  buttonVariants({ variant: 'secondary', size: 'sm' }),
                  'min-h-12 bg-[var(--card)] px-3 text-xs font-semibold shadow-sm',
                )}
              >
                <Languages
                  size={15}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="hidden shrink-0 text-[var(--mut)] sm:inline-block"
                />
                <span>{tCommon('switchLanguage')}</span>
              </button>

              <button
                type="button"
                onClick={openSettings}
                aria-label={tNav('settings')}
                data-testid="header-settings-btn"
                className={cn(
                  buttonVariants({ variant: 'secondary', size: 'icon' }),
                  'bg-[var(--card)] text-[var(--txt)] shadow-sm',
                )}
              >
                <Settings size={19} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>

        <ActiveTimerBar />

        {/* Calm in-app banners (zero external notifications per §9) */}
        <div className="mx-auto w-full max-w-4xl space-y-3 px-4 sm:px-6">
          {isOffline ? (
            <div className="pt-3" role="status">
              <Badge
                variant="amber"
                data-testid="offline-badge"
                className="w-full justify-start rounded-2xl px-4 py-2.5 text-xs font-medium"
              >
                <WifiOff size={15} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
                <span className="min-w-0 break-words">{tCommon('offline')}</span>
              </Badge>
            </div>
          ) : null}

          {autoResumedGoalNames.length > 0 ? (
            <div
              role="status"
              data-testid="auto-resumed-banner"
              className="card-surface mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm"
            >
              <p className="min-w-0 flex-1 break-words text-[var(--txt)]">
                <span className="text-[var(--mut)]">
                  {tNotices('autoResumedTitle')}{' '}
                </span>
                <span className="font-semibold">
                  {autoResumedGoalNames.join(' · ')}
                </span>
              </p>
              <Button variant="secondary" size="sm" onClick={dismissAutoResumed}>
                {tCommon('dismiss')}
              </Button>
            </div>
          ) : null}

          {showFirstLogNotice ? (
            <div
              role="status"
              data-testid="first-log-notice-banner"
              className="card-surface mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-[var(--acc)]/45 px-4 py-3 text-sm"
            >
              <p className="min-w-0 flex-1 break-words text-[var(--txt)]">
                {tNotices('firstLogBanner')}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="primary" size="sm" onClick={openSettings}>
                  {tCommon('openSettings')}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={tCommon('close')}
                  onClick={() => void dismissFirstLogNotice()}
                >
                  <X size={18} strokeWidth={1.75} aria-hidden="true" />
                </Button>
              </div>
            </div>
          ) : null}

          {showExportReminder ? (
            <div
              role="status"
              data-testid="export-reminder-banner"
              className="card-surface mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm"
            >
              <p className="min-w-0 flex-1 break-words text-[var(--mut)]">
                {tNotices('exportReminderBanner')}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline-accent" size="sm" onClick={openSettings}>
                  {tCommon('openSettings')}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setDismissedExportReminder(true)}
                >
                  {tCommon('dismiss')}
                </Button>
              </div>
            </div>
          ) : null}
        </div>

        <main className="mx-auto w-full max-w-4xl min-w-0 flex-1 px-4 pb-28 pt-5 sm:px-6 md:pb-12">
          {children}
        </main>
      </div>

      {/* Mobile frosted glass bottom navigation — 5 active tabs */}
      <nav
        aria-label={tNav('mainNavigation')}
        data-testid="mobile-bottom-nav"
        style={{
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        }}
        className="glass-bar fixed inset-x-0 bottom-0 z-30 border-t border-[var(--line)] shadow-[0_-8px_24px_-12px_rgba(0,0,0,0.22)] md:hidden"
      >
        <div className="mx-auto grid max-w-xl grid-cols-5 gap-0.5 px-1.5 py-2">
          {NAV_TABS.map((tab) => {
            const active = isTabActive(tab.segment);
            return (
              <Link
                key={tab.segment}
                href={`/${locale}/${tab.segment}`}
                data-testid={`mobile-nav-tab-${tab.segment}`}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-0.5 py-1.5 text-center text-[11px] leading-tight transition-all duration-150 ease-out',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]',
                  active
                    ? 'bg-[var(--acc-soft)] font-semibold text-[var(--acc-text)]'
                    : 'font-medium text-[var(--mut)] hover:text-[var(--txt)]',
                )}
              >
                {active ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-3 top-0 h-0.5 rounded-full bg-[var(--acc)] shadow-[var(--acc-glow)]"
                  />
                ) : null}
                <TabIcon
                  segment={tab.segment}
                  className={active ? 'text-[var(--acc-text)]' : 'text-[var(--dim)]'}
                />
                <span className="max-w-full min-w-0 break-words leading-tight">
                  {tNav(tab.key)}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>

      <UndoToast />
      <TimerReviewDialog />
      <SettingsSheet />
    </div>
  );
}