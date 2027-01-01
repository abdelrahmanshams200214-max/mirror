'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { useTheme } from '@/components/providers/theme-provider';
import { shouldShowWeeklyExportReminder } from '@/lib/data/view-models';
import { SettingsSheet } from './settings-sheet';
import { UndoToast } from './undo-toast';

const V1_NAV_TABS = [
  { key: 'today', segment: 'today' },
  { key: 'goals', segment: 'goals' },
  { key: 'period', segment: 'periods' },
  { key: 'habits', segment: 'habits' },
] as const;

function TabIcon({ segment }: { segment: (typeof V1_NAV_TABS)[number]['segment'] }) {
  if (segment === 'today') {
    return (
      <svg
        viewBox="0 0 24 24"
        width="20"
        height="20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="8" />
        <path d="M9 12.5 L11 14.5 L15.5 9.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (segment === 'goals') {
    return (
      <svg
        viewBox="0 0 24 24"
        width="20"
        height="20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="8" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="12" cy="12" r="1.2" fill="currentColor" />
      </svg>
    );
  }
  if (segment === 'periods') {
    return (
      <svg
        viewBox="0 0 24 24"
        width="20"
        height="20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        aria-hidden="true"
      >
        <rect x="4" y="5" width="16" height="15" rx="3" />
        <path d="M4 10 H20 M9 3 V7 M15 3 V7" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
    >
      <path d="M5 7 H19 M5 12 H19 M5 17 H14" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Main v1.0 responsive application shell:
 * - Header with brand, quick locale switch, calm offline indicator, and Settings gear button (opens SettingsSheet).
 * - Strictly 4 completed navigation tabs (Today / Goals / Period / Habits — Progress is deferred to v1.2).
 * - In-app calm notices (auto-resumed paused goals, first log saved notice, weekly export reminder).
 */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const tApp = useTranslations('app');
  const tNav = useTranslations('nav');
  const tCommon = useTranslations('common');
  const tNotices = useTranslations('notices');
  const tSettings = useTranslations('settings');
  const { resolvedTheme, toggleQuickTheme } = useTheme();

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
      {/* Desktop side navigation (4 completed v1.0 tabs only) */}
      <aside
        aria-label={tNav('mainNavigation')}
        className="hidden md:sticky md:top-0 md:flex md:h-dvh md:w-56 md:shrink-0 md:flex-col md:border-e md:border-[var(--line)] md:bg-[var(--card2)] md:p-4"
      >
        <div className="mb-6 px-2">
          <p className="text-lg font-semibold text-[var(--txt)]">
            {tApp('name')}
          </p>
          <p className="text-xs text-[var(--dim)]">{tApp('principle')}</p>
        </div>

        <nav className="flex flex-col gap-2" data-testid="desktop-nav">
          {V1_NAV_TABS.map((tab) => {
            const active = isTabActive(tab.segment);
            return (
              <Link
                key={tab.segment}
                href={`/${locale}/${tab.segment}`}
                data-testid={`nav-tab-${tab.segment}`}
                aria-current={active ? 'page' : undefined}
                className={
                  active
                    ? 'flex min-h-12 items-center gap-3 rounded-xl bg-[var(--acc)] px-4 py-3 text-sm font-semibold text-[var(--acc-fg)]'
                    : 'flex min-h-12 items-center gap-3 rounded-xl border border-transparent px-4 py-3 text-sm font-medium text-[var(--mut)] hover:border-[var(--line)] hover:bg-[var(--card)] hover:text-[var(--txt)]'
                }
              >
                <TabIcon segment={tab.segment} />
                <span>{tNav(tab.key)}</span>
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Main content column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-[var(--line)] bg-[var(--bg)]/95 backdrop-blur">
          <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
            <div className="flex min-w-0 items-center gap-2">
              <Link
                href={`/${locale}/today`}
                className="truncate text-base font-semibold text-[var(--txt)]"
              >
                {tApp('name')}
              </Link>
              {isOffline ? (
                <span
                  data-testid="offline-badge"
                  className="rounded-lg border border-[var(--amber)] bg-[var(--card)] px-2 py-0.5 text-xs text-[var(--amber)]"
                >
                  {tCommon('offline')}
                </span>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={toggleQuickTheme}
                aria-label={
                  resolvedTheme === 'dark'
                    ? tSettings('themeSwitchToLight')
                    : tSettings('themeSwitchToDark')
                }
                data-testid="header-theme-toggle"
                className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-[var(--txt)] hover:border-[var(--mut)]"
              >
                {resolvedTheme === 'dark' ? (
                  <svg
                    viewBox="0 0 24 24"
                    width="20"
                    height="20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="4.2" />
                    <path
                      d="M12 2.5 V5 M12 19 V21.5 M4.9 4.9 L6.7 6.7 M17.3 17.3 L19.1 19.1 M2.5 12 H5 M19 12 H21.5 M4.9 19.1 L6.7 17.3 M17.3 6.7 L19.1 4.9"
                      strokeLinecap="round"
                    />
                  </svg>
                ) : (
                  <svg
                    viewBox="0 0 24 24"
                    width="20"
                    height="20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    aria-hidden="true"
                  >
                    <path
                      d="M20.5 14.5 A8.5 8.5 0 1 1 9.5 3.5 A6.8 6.8 0 0 0 20.5 14.5 Z"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </button>

              <button
                type="button"
                onClick={() => void switchLocale(nextLocale)}
                aria-label={tCommon('switchLanguageLabel')}
                data-testid="header-locale-switch"
                className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] px-3.5 text-xs font-semibold text-[var(--txt)] hover:border-[var(--mut)]"
              >
                {tCommon('switchLanguage')}
              </button>

              <button
                type="button"
                onClick={openSettings}
                aria-label={tNav('settings')}
                data-testid="header-settings-btn"
                className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-[var(--txt)] hover:border-[var(--mut)]"
              >
                <svg
                  viewBox="0 0 24 24"
                  width="20"
                  height="20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="3.2" />
                  <path
                    d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </div>
          </div>
        </header>

        {/* Calm in-app banners (zero external notifications per §9) */}
        <div className="mx-auto w-full max-w-4xl px-4 sm:px-6">
          {autoResumedGoalNames.length > 0 ? (
            <div
              role="status"
              data-testid="auto-resumed-banner"
              className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--line)] bg-[var(--card)] px-4 py-3 text-sm"
            >
              <p className="text-[var(--txt)]">
                <span className="text-[var(--mut)]">
                  {tNotices('autoResumedTitle')}{' '}
                </span>
                <span className="font-medium">
                  {autoResumedGoalNames.join(' · ')}
                </span>
              </p>
              <button
                type="button"
                onClick={dismissAutoResumed}
                className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[var(--line)] px-3 text-xs text-[var(--mut)] hover:text-[var(--txt)]"
              >
                {tCommon('dismiss')}
              </button>
            </div>
          ) : null}

          {showFirstLogNotice ? (
            <div
              role="status"
              data-testid="first-log-notice-banner"
              className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--acc)] bg-[var(--card)] px-4 py-3 text-sm"
            >
              <p className="min-w-0 flex-1 text-[var(--txt)]">
                {tNotices('firstLogBanner')}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openSettings}
                  className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--acc)] px-3.5 text-xs font-semibold text-[var(--acc-fg)]"
                >
                  {tCommon('openSettings')}
                </button>
                <button
                  type="button"
                  onClick={() => void dismissFirstLogNotice()}
                  className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[var(--line)] px-3 text-xs text-[var(--mut)]"
                >
                  {tCommon('close')}
                </button>
              </div>
            </div>
          ) : null}

          {showExportReminder ? (
            <div
              role="status"
              data-testid="export-reminder-banner"
              className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--line)] bg-[var(--card)] px-4 py-3 text-sm"
            >
              <p className="min-w-0 flex-1 text-[var(--mut)]">
                {tNotices('exportReminderBanner')}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openSettings}
                  className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--acc)] px-3.5 text-xs font-semibold text-[var(--acc)]"
                >
                  {tCommon('openSettings')}
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedExportReminder(true)}
                  className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[var(--line)] px-3 text-xs text-[var(--mut)]"
                >
                  {tCommon('dismiss')}
                </button>
              </div>
            </div>
          ) : null}
        </div>

        <main className="mx-auto w-full max-w-4xl flex-1 px-4 pb-28 pt-4 sm:px-6 md:pb-12">
          {children}
        </main>
      </div>

      {/* Mobile bottom navigation bar — strictly 4 completed v1.0 tabs */}
      <nav
        aria-label={tNav('mainNavigation')}
        data-testid="mobile-bottom-nav"
        style={{
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        }}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--line)] bg-[var(--card2)]/95 backdrop-blur md:hidden"
      >
        <div className="mx-auto grid max-w-xl grid-cols-4 gap-2 px-2 py-1.5">
          {V1_NAV_TABS.map((tab) => {
            const active = isTabActive(tab.segment);
            return (
              <Link
                key={tab.segment}
                href={`/${locale}/${tab.segment}`}
                data-testid={`mobile-nav-tab-${tab.segment}`}
                aria-current={active ? 'page' : undefined}
                className={
                  active
                    ? 'flex min-h-12 min-w-12 flex-col items-center justify-center gap-0.5 rounded-xl bg-[var(--acc)] px-1 py-1.5 text-xs font-semibold text-[var(--acc-fg)]'
                    : 'flex min-h-12 min-w-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-xs font-medium text-[var(--mut)] hover:text-[var(--txt)]'
                }
              >
                <TabIcon segment={tab.segment} />
                <span className="truncate">{tNav(tab.key)}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      <UndoToast />
      <SettingsSheet />
    </div>
  );
}
