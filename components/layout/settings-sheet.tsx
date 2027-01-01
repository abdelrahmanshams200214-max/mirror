'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { useTheme } from '@/components/providers/theme-provider';
import { CURRENT_SCHEMA_VERSION, MAX_IMPORT_BYTES } from '@/lib/data/constants';
import {
  APP_VERSION,
  exportLocalBackup,
  importLocalBackup,
  resetLocalData,
  validateImportBackup,
  type ImportValidationResult,
} from '@/lib/data/export-import';
import { snapshotsRepository } from '@/lib/data/repositories';
import { getAllIanaTimezones, searchTimezones } from '@/lib/data/timezones';
import {
  DISMISSED_CONFLICTS_META_KEY,
  extractVisibleConflicts,
  parseDismissedConflictIds,
} from '@/lib/db/conflicts';
import {
  formatByteSize,
  formatLatinNumber,
  formatLocalDateTime,
  formatShortDate,
} from '@/lib/i18n/format';

const WEEKDAY_INDICES = [0, 1, 2, 3, 4, 5, 6] as const;

export function SettingsSheet() {
  const router = useRouter();
  const tSettings = useTranslations('settings');
  const tCommon = useTranslations('common');
  const tApp = useTranslations('app');
  const tWeekdays = useTranslations('weekdays');
  const tOnboarding = useTranslations('onboarding');
  const tVal = useTranslations('validation');
  const tAuth = useTranslations('auth');

  const {
    db,
    locale,
    state,
    isOffline,
    auth,
    sync,
    isSettingsOpen,
    closeSettings,
    refresh,
    switchLocale,
  } = useMirrorData();
  const { preference: themePreference, setPreference: setThemePreference } =
    useTheme();

  const [tzQuery, setTzQuery] = useState('');
  const [pendingTimezone, setPendingTimezone] = useState<string | null>(null);
  const [showRateOptimistic, setShowRateOptimistic] = useState<boolean | null>(
    null,
  );
  const [exportReminderOptimistic, setExportReminderOptimistic] = useState<
    boolean | null
  >(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [importRawText, setImportRawText] = useState<string | null>(null);
  const [importValidation, setImportValidation] =
    useState<ImportValidationResult | null>(null);
  const [importMode, setImportMode] = useState<'replace' | 'merge'>('replace');
  const [busyImport, setBusyImport] = useState(false);

  const [resetExportSnapshotId, setResetExportSnapshotId] = useState<
    string | null
  >(null);
  const [resetWord, setResetWord] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const [busyReset, setBusyReset] = useState(false);
  const [busySyncAction, setBusySyncAction] = useState(false);
  const [confirmSignOutOpen, setConfirmSignOutOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isSettingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeSettings();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isSettingsOpen, closeSettings]);

  const filteredTimezones = useMemo(() => {
    if (!isSettingsOpen) return [];
    const all = getAllIanaTimezones();
    return searchTimezones(tzQuery, all).slice(0, 60);
  }, [isSettingsOpen, tzQuery]);

  if (!isSettingsOpen) return null;

  const profile = state?.profile ?? null;
  const currentTimezone = profile?.timezone ?? state?.ctx.timezone ?? 'Africa/Cairo';
  const weekStart = profile?.week_start ?? 6;
  const restWeekday = profile?.rest_weekday ?? null;
  const showRate = showRateOptimistic ?? profile?.show_rate ?? true;
  const exportReminder =
    exportReminderOptimistic ?? profile?.export_reminder ?? true;
  const snapshots = state?.exportSnapshots ?? [];
  const pendingOutboxCount = state?.pendingOutboxCount ?? 0;

  const dismissedConflictIds = parseDismissedConflictIds(
    state?.meta[DISMISSED_CONFLICTS_META_KEY],
  );
  const visibleConflicts = extractVisibleConflicts(
    state?.syncConflicts ?? [],
    dismissedConflictIds,
  );
  const isAuthenticated =
    auth.status === 'authenticated' && Boolean(auth.user);

  function renderSyncStatusLine(): string {
    if (sync.status.state === 'syncing') {
      return tSettings('syncStatusSyncing');
    }
    if (sync.status.state === 'offline' || isOffline) {
      if (pendingOutboxCount > 0) {
        return tSettings('syncStatusWaitingOffline', {
          count: formatLatinNumber(pendingOutboxCount, 0),
        });
      }
      return tCommon('offline');
    }
    if (sync.status.pendingCount > 0) {
      return tSettings('syncStatusPending', {
        count: formatLatinNumber(sync.status.pendingCount, 0),
      });
    }
    if (visibleConflicts.length > 0 && visibleConflicts[0]) {
      const dateStr = visibleConflicts[0].logDate
        ? formatShortDate(visibleConflicts[0].logDate, locale)
        : formatLocalDateTime(
            visibleConflicts[0].createdAt,
            locale,
            currentTimezone,
          );
      return tSettings('syncStatusConflict', { date: dateStr });
    }
    if (sync.status.state === 'error') {
      return tSettings('syncStatusNeedsAttention');
    }
    return tSettings('syncStatusSynced');
  }

  async function handleSyncNow() {
    setBusySyncAction(true);
    try {
      await sync.syncNow();
    } finally {
      setBusySyncAction(false);
    }
  }

  async function handlePullFull() {
    setBusySyncAction(true);
    try {
      await sync.pullFullFromCloud();
    } finally {
      setBusySyncAction(false);
    }
  }

  async function handleSignOutClick() {
    if (pendingOutboxCount > 0 && !confirmSignOutOpen) {
      setConfirmSignOutOpen(true);
      return;
    }
    setConfirmSignOutOpen(false);
    await auth.signOut();
    await refresh();
  }

  async function handleProfileChange(
    patch: Parameters<typeof snapshotsRepository.ensureProfile>[1],
  ) {
    await snapshotsRepository.ensureProfile(db, patch);
    await refresh();
  }

  async function handleConfirmTimezone() {
    if (!pendingTimezone) return;
    await handleProfileChange({ timezone: pendingTimezone });
    setPendingTimezone(null);
    setTzQuery('');
  }

  async function handleExportJson(forReset = false) {
    setExportMessage(null);
    setResetError(null);
    const result = await exportLocalBackup(db, {
      timezone: currentTimezone,
      note: forReset ? 'pre-reset-export' : 'manual-export',
    });

    const blob = new Blob([result.jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = result.filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);

    setExportMessage(
      tSettings('exportSuccess', { hash: result.sha256.slice(0, 12) }),
    );
    if (forReset && result.snapshot) {
      setResetExportSnapshotId(result.snapshot.id);
    }
    await refresh();
  }

  function mapValidationError(res: ImportValidationResult): string {
    const path = res.firstInvalidPath ?? 'root';
    switch (res.errorCode) {
      case 'file_too_large':
        return tVal('fileTooLarge');
      case 'invalid_json':
        return tVal('invalidJson');
      case 'unsafe_key':
        return tVal('unsafeKey', { path });
      case 'future_schema_version':
        return tVal('futureSchemaVersion');
      case 'too_many_rows':
        return tVal('tooManyRows');
      case 'sha256_mismatch':
        return tVal('sha256Mismatch');
      default:
        return tVal('invalidSchemaPath', { path });
    }
  }

  async function handleFileSelected(file: File | null) {
    setImportError(null);
    setImportSuccess(null);
    setImportValidation(null);
    setImportRawText(null);
    if (!file) return;

    if (file.size > MAX_IMPORT_BYTES) {
      setImportError(tVal('fileTooLarge'));
      return;
    }

    const text = await file.text();
    const validation = await validateImportBackup(text);
    if (!validation.ok) {
      setImportError(mapValidationError(validation));
      return;
    }

    setImportRawText(text);
    setImportValidation(validation);
  }

  async function handleConfirmImport() {
    if (!importRawText) return;
    setBusyImport(true);
    setImportError(null);
    try {
      const res = await importLocalBackup(db, importRawText, importMode);
      setImportSuccess(
        tSettings('importSuccess', {
          count: formatLatinNumber(res.totalRows, 0),
        }),
      );
      setImportRawText(null);
      setImportValidation(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await refresh();
    } catch {
      setImportError(tVal('genericError'));
    } finally {
      setBusyImport(false);
    }
  }

  async function handleResetAll() {
    if (!resetExportSnapshotId) return;
    setBusyReset(true);
    setResetError(null);
    try {
      const transport = sync.getTransport();
      if (isAuthenticated && !isOffline && transport) {
        const snapshotRow = await db.export_snapshots.get(
          resetExportSnapshotId,
        );
        if (snapshotRow) {
          await transport.upsertRow(
            'export_snapshots',
            snapshotRow as unknown as Record<string, unknown>,
          );
        }
        await transport.resetUserData('RESET', resetExportSnapshotId);
      }

      await resetLocalData(db, {
        confirmWord: resetWord,
        locale,
        exportSnapshotId: resetExportSnapshotId,
      });
      setResetWord('');
      setResetExportSnapshotId(null);
      closeSettings();
      await refresh();
      router.push(`/${locale}/onboarding`);
    } catch {
      setResetError(tVal('genericError'));
    } finally {
      setBusyReset(false);
    }
  }

  const expectedResetWord = tSettings('resetConfirmWord');
  const canSubmitReset =
    Boolean(resetExportSnapshotId) &&
    resetWord.trim() === expectedResetWord &&
    !busyReset;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-sheet-title"
      data-testid="settings-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeSettings();
      }}
    >
      <div className="flex h-full w-full max-w-lg flex-col border-s border-[var(--line)] bg-[var(--bg)] shadow-2xl">
        <header className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-4">
          <h2
            id="settings-sheet-title"
            className="text-lg font-semibold text-[var(--txt)]"
          >
            {tSettings('title')}
          </h2>
          <button
            type="button"
            onClick={closeSettings}
            data-testid="settings-close-btn"
            aria-label={tCommon('close')}
            className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] px-4 text-sm font-medium text-[var(--txt)] hover:border-[var(--mut)]"
          >
            {tCommon('close')}
          </button>
        </header>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          {/* Account & Sync (§5.5 #1, §11.3, §11.4) */}
          <section
            data-testid="settings-account-section"
            className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 space-y-3"
          >
            <h3 className="text-sm font-semibold text-[var(--txt)]">
              {tSettings('accountSection')}
            </h3>

            {auth.status === 'expired_reauth_required' ? (
              <div className="rounded-xl border border-[var(--amber)] bg-[var(--card2)] p-3 text-xs text-[var(--amber)]">
                {tAuth('reauthRequiredNotice')}
              </div>
            ) : null}

            {isAuthenticated && auth.user ? (
              <div className="space-y-3">
                <p className="text-xs text-[var(--mut)]">
                  {tSettings('accountSignedInLabel')}{' '}
                  <span className="num-iso font-semibold text-[var(--txt)]">
                    {auth.user.email ?? auth.user.id}
                  </span>
                </p>

                <p
                  data-testid="settings-sync-status"
                  className="rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 py-2 text-xs font-medium text-[var(--txt)]"
                >
                  {renderSyncStatusLine()}
                </p>

                {sync.status.lastSyncedAt ? (
                  <p className="text-xs text-[var(--dim)]">
                    {tSettings('syncLastSyncedLabel')}{' '}
                    <span className="tabular-nums text-[var(--mut)]">
                      {formatLocalDateTime(
                        sync.status.lastSyncedAt,
                        locale,
                        currentTimezone,
                      )}
                    </span>
                  </p>
                ) : null}

                {sync.uploadStage &&
                sync.uploadStage !== 'done' &&
                sync.uploadStage !== 'error' ? (
                  <p
                    role="status"
                    className="rounded-xl border border-[var(--acc)] bg-[var(--card2)] px-3 py-2 text-xs text-[var(--acc)]"
                  >
                    {tSettings('syncUploadInProgress')}
                  </p>
                ) : null}

                {sync.uploadError ? (
                  <div className="space-y-2 rounded-xl border border-[var(--amber)] bg-[var(--card2)] p-3">
                    <p className="text-xs text-[var(--amber)]">
                      {tSettings('syncUploadError')}
                    </p>
                    <button
                      type="button"
                      onClick={() => void sync.retryCloudUpload()}
                      className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--amber)] px-4 text-xs font-semibold text-[var(--amber-fg)]"
                    >
                      {tSettings('syncUploadRetryBtn')}
                    </button>
                  </div>
                ) : null}

                {visibleConflicts.length > 0 ? (
                  <div
                    data-testid="settings-sync-conflicts"
                    className="space-y-2 rounded-xl border border-[var(--amber)] bg-[var(--card2)] p-3"
                  >
                    <p className="text-xs font-semibold text-[var(--amber)]">
                      {tSettings('syncConflictsTitle')}
                    </p>
                    <ul className="space-y-2">
                      {visibleConflicts.map((conflict) => (
                        <li
                          key={conflict.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-2 text-xs"
                        >
                          <span className="tabular-nums text-[var(--txt)]">
                            {tSettings('syncConflictRowSummary', {
                              date:
                                conflict.logDate ??
                                formatLocalDateTime(
                                  conflict.createdAt,
                                  locale,
                                  currentTimezone,
                                ),
                              existing:
                                conflict.existingQuantity !== null
                                  ? formatLatinNumber(conflict.existingQuantity, 2)
                                  : '—',
                              current:
                                conflict.newQuantity !== null
                                  ? formatLatinNumber(conflict.newQuantity, 2)
                                  : '—',
                            })}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void sync.dismissConflict(conflict.id)
                            }
                            className="inline-flex min-h-12 items-center justify-center rounded-lg border border-[var(--line)] px-3 text-xs text-[var(--mut)] hover:text-[var(--txt)]"
                          >
                            {tSettings('syncConflictAckBtn')}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={busySyncAction || isOffline}
                    onClick={() => void handleSyncNow()}
                    data-testid="settings-sync-now-btn"
                    className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--acc)] px-4 py-2.5 text-xs font-semibold text-[var(--acc-fg)] disabled:opacity-50"
                  >
                    {tSettings('syncNowBtn')}
                  </button>
                  <button
                    type="button"
                    disabled={busySyncAction || isOffline}
                    onClick={() => void handlePullFull()}
                    data-testid="settings-pull-full-btn"
                    className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 py-2.5 text-xs font-medium text-[var(--txt)] hover:border-[var(--mut)] disabled:opacity-50"
                  >
                    {tSettings('syncPullFullBtn')}
                  </button>
                </div>

                {confirmSignOutOpen ? (
                  <div className="space-y-2 rounded-xl border border-[var(--amber)] bg-[var(--card2)] p-3">
                    <p className="text-xs text-[var(--amber)]">
                      {tSettings('accountSignOutPendingWarning', {
                        count: formatLatinNumber(pendingOutboxCount, 0),
                      })}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSignOutClick()}
                        className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--amber)] px-4 text-xs font-semibold text-[var(--amber-fg)]"
                      >
                        {tSettings('accountSignOutConfirmBtn')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmSignOutOpen(false)}
                        className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] px-4 text-xs text-[var(--txt)]"
                      >
                        {tCommon('cancel')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSignOutClick()}
                    data-testid="settings-sign-out-btn"
                    className="inline-flex min-h-12 w-full items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 py-2.5 text-xs font-medium text-[var(--mut)] hover:border-[var(--mut)] hover:text-[var(--txt)]"
                  >
                    {tSettings('accountSignOutBtn')}
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-[var(--mut)]">
                  {tSettings('accountLocalOnlyStatus')}
                </p>
                <Link
                  href={`/${locale}/auth`}
                  onClick={closeSettings}
                  data-testid="settings-open-auth"
                  className="inline-flex min-h-12 w-full items-center justify-center rounded-xl border border-[var(--acc)] bg-[var(--card2)] px-4 py-3 text-sm font-semibold text-[var(--acc)] hover:opacity-90"
                >
                  {tSettings('accountSignInBtn')}
                </Link>
              </div>
            )}
          </section>

          {/* Appearance (ADR-18: dark / light / system) */}
          <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4">
            <h3 className="text-sm font-semibold text-[var(--txt)]">
              {tSettings('themeSection')}
            </h3>
            <div
              className="mt-3 grid grid-cols-3 gap-2"
              data-testid="settings-theme-select"
              role="group"
              aria-label={tSettings('themeSection')}
            >
              {(
                [
                  { id: 'dark', label: tSettings('themeDark') },
                  { id: 'light', label: tSettings('themeLight') },
                  { id: 'system', label: tSettings('themeSystem') },
                ] as const
              ).map((opt) => {
                const active = themePreference === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    data-testid={`settings-theme-${opt.id}`}
                    onClick={() => setThemePreference(opt.id)}
                    className={
                      active
                        ? 'min-h-12 rounded-xl bg-[var(--acc)] px-3 py-2.5 text-xs font-semibold text-[var(--acc-fg)]'
                        : 'min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 py-2.5 text-xs font-medium text-[var(--txt)] hover:border-[var(--mut)]'
                    }
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 1. Language & direction */}
          <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4">
            <h3 className="text-sm font-semibold text-[var(--txt)]">
              {tSettings('languageSection')}
            </h3>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => void switchLocale('ar')}
                data-testid="settings-lang-ar"
                className={
                  locale === 'ar'
                    ? 'min-h-12 rounded-xl bg-[var(--acc)] px-4 py-3 text-sm font-semibold text-[var(--acc-fg)]'
                    : 'min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 py-3 text-sm font-medium text-[var(--txt)]'
                }
              >
                {tOnboarding('chooseArabic')}
              </button>
              <button
                type="button"
                onClick={() => void switchLocale('en')}
                data-testid="settings-lang-en"
                className={
                  locale === 'en'
                    ? 'min-h-12 rounded-xl bg-[var(--acc)] px-4 py-3 text-sm font-semibold text-[var(--acc-fg)]'
                    : 'min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 py-3 text-sm font-medium text-[var(--txt)]'
                }
              >
                {tOnboarding('chooseEnglish')}
              </button>
            </div>
          </section>

          {/* 2. Week start & weekly rest weekday */}
          <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4">
            <h3 className="text-sm font-semibold text-[var(--txt)]">
              {tSettings('weekSection')}
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
                <span>{tSettings('weekStartLabel')}</span>
                <select
                  value={weekStart}
                  onChange={(e) =>
                    void handleProfileChange({
                      week_start: Number(e.target.value),
                    })
                  }
                  data-testid="settings-week-start"
                  className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-sm text-[var(--txt)]"
                >
                  {WEEKDAY_INDICES.map((dayIdx) => (
                    <option key={dayIdx} value={dayIdx}>
                      {tWeekdays(String(dayIdx))}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
                <span>{tSettings('restWeekdayLabel')}</span>
                <select
                  value={restWeekday === null ? '' : String(restWeekday)}
                  onChange={(e) =>
                    void handleProfileChange({
                      rest_weekday:
                        e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                  data-testid="settings-rest-weekday"
                  className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-sm text-[var(--txt)]"
                >
                  <option value="">{tSettings('noRestWeekday')}</option>
                  {WEEKDAY_INDICES.map((dayIdx) => (
                    <option key={dayIdx} value={dayIdx}>
                      {tWeekdays(String(dayIdx))}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          {/* 3. Searchable IANA Timezone (§5.5 #3, §10.7) */}
          <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4">
            <h3 className="text-sm font-semibold text-[var(--txt)]">
              {tSettings('timezoneSection')}
            </h3>
            <p className="mt-1.5 text-xs text-[var(--mut)]">
              {tSettings('currentTimezoneLabel')}{' '}
              <span
                className="num-iso font-semibold text-[var(--txt)]"
                data-testid="settings-current-timezone"
              >
                {currentTimezone}
              </span>
            </p>
            <input
              type="search"
              value={tzQuery}
              onChange={(e) => setTzQuery(e.target.value)}
              placeholder={tSettings('timezoneSearchPlaceholder')}
              aria-label={tSettings('timezoneSearchLabel')}
              data-testid="settings-timezone-search"
              className="mt-3 min-h-12 w-full rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-sm text-[var(--txt)] placeholder:text-[var(--dim)]"
            />

            {pendingTimezone ? (
              <div
                data-testid="settings-timezone-confirm-box"
                className="mt-3 rounded-xl border border-[var(--amber)] bg-[var(--card2)] p-3"
              >
                <p className="text-xs font-semibold text-[var(--amber)]">
                  {tSettings('timezoneConfirmTitle')}
                </p>
                <p className="mt-1 text-xs text-[var(--mut)]">
                  {tSettings('timezoneConfirmBody', {
                    timezone: pendingTimezone,
                  })}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleConfirmTimezone()}
                    data-testid="settings-timezone-confirm-btn"
                    className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--acc)] px-4 text-xs font-semibold text-[var(--acc-fg)]"
                  >
                    {tSettings('timezoneConfirmBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingTimezone(null)}
                    className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] px-4 text-xs text-[var(--txt)]"
                  >
                    {tCommon('cancel')}
                  </button>
                </div>
              </div>
            ) : null}

            <div
              data-testid="settings-timezone-list"
              className="mt-3 max-h-44 overflow-y-auto rounded-xl border border-[var(--line)] bg-[var(--card2)] p-1.5"
            >
              {filteredTimezones.length === 0 ? (
                <p
                  data-testid="settings-timezone-empty"
                  className="px-3 py-3 text-center text-xs text-[var(--dim)]"
                >
                  {tCommon('noResults')}
                </p>
              ) : (
                <ul className="space-y-1">
                  {filteredTimezones.map((tz) => (
                    <li key={tz}>
                      <button
                        type="button"
                        onClick={() => {
                          if (tz !== currentTimezone) setPendingTimezone(tz);
                        }}
                        className={
                          tz === currentTimezone
                            ? 'num-iso flex min-h-12 w-full items-center justify-between rounded-lg bg-[var(--card)] px-3 text-start text-xs font-semibold text-[var(--acc)]'
                            : 'num-iso flex min-h-12 w-full items-center justify-between rounded-lg px-3 text-start text-xs text-[var(--txt)] hover:bg-[var(--card)]'
                        }
                      >
                        <span>{tz}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* 4. Display toggles */}
          <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 space-y-3">
            <h3 className="text-sm font-semibold text-[var(--txt)]">
              {tSettings('displaySection')}
            </h3>

            <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 py-2">
              <span className="text-sm text-[var(--txt)]">
                {tSettings('showRateLabel')}
              </span>
              <input
                type="checkbox"
                checked={showRate}
                onChange={(e) => {
                  const next = e.target.checked;
                  setShowRateOptimistic(next);
                  void handleProfileChange({ show_rate: next }).finally(() =>
                    setShowRateOptimistic(null),
                  );
                }}
                data-testid="settings-toggle-show-rate"
                className="h-5 w-5 accent-[var(--acc)]"
              />
            </label>

            <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 py-2">
              <span className="text-sm text-[var(--txt)]">
                {tSettings('exportReminderLabel')}
              </span>
              <input
                type="checkbox"
                checked={exportReminder}
                onChange={(e) => {
                  const next = e.target.checked;
                  setExportReminderOptimistic(next);
                  void handleProfileChange({ export_reminder: next }).finally(
                    () => setExportReminderOptimistic(null),
                  );
                }}
                data-testid="settings-toggle-export-reminder"
                className="h-5 w-5 accent-[var(--acc)]"
              />
            </label>
          </section>

          {/* 5. Data & JSON Backup / Import / Reset (§8.1, ADR-16) */}
          <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 space-y-4">
            <h3 className="text-sm font-semibold text-[var(--txt)]">
              {tSettings('dataSection')}
            </h3>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => void handleExportJson(false)}
                data-testid="settings-export-btn"
                className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[var(--acc)] px-4 py-3 text-sm font-semibold text-[var(--acc-fg)] hover:opacity-90"
              >
                {tSettings('exportNowBtn')}
              </button>

              {exportMessage ? (
                <p
                  data-testid="settings-export-status"
                  className="text-xs text-[var(--acc)]"
                >
                  {exportMessage}
                </p>
              ) : null}

              <p className="text-xs text-[var(--mut)]">
                {tSettings('lastExportLabel')}{' '}
                <span className="tabular-nums text-[var(--txt)]">
                  {profile?.last_export_at
                    ? formatLocalDateTime(
                        profile.last_export_at,
                        locale,
                        currentTimezone,
                      )
                    : tSettings('noExportYet')}
                </span>
              </p>

              {snapshots.length > 0 ? (
                <div className="rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3">
                  <p className="text-xs font-medium text-[var(--mut)]">
                    {tSettings('snapshotsHistoryTitle')}
                  </p>
                  <ul className="mt-2 space-y-1.5 text-xs text-[var(--dim)]">
                    {snapshots.slice(0, 5).map((snap) => (
                      <li
                        key={snap.id}
                        className="flex items-center justify-between gap-2"
                      >
                        <span className="tabular-nums text-[var(--txt)]">
                          {formatLocalDateTime(
                            snap.created_at,
                            locale,
                            currentTimezone,
                          )}
                        </span>
                        <span className="num-iso">
                          {snap.byte_size !== null
                            ? formatByteSize(snap.byte_size)
                            : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>

            {/* Import JSON */}
            <div className="border-t border-[var(--line)] pt-4 space-y-3">
              <p className="text-sm font-medium text-[var(--txt)]">
                {tSettings('importTitle')}
              </p>
              <label className="inline-flex min-h-12 cursor-pointer items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 py-3 text-sm font-medium text-[var(--txt)] hover:border-[var(--mut)]">
                <span>{tSettings('importChooseFile')}</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  data-testid="settings-import-input"
                  onChange={(e) =>
                    void handleFileSelected(e.target.files?.[0] ?? null)
                  }
                  className="sr-only"
                />
              </label>

              {importError ? (
                <p
                  role="alert"
                  data-testid="settings-import-error"
                  className="rounded-xl border border-[var(--amber)] bg-[var(--card2)] p-3 text-xs text-[var(--amber)]"
                >
                  {importError}
                </p>
              ) : null}

              {importSuccess ? (
                <p
                  data-testid="settings-import-success"
                  className="rounded-xl border border-[var(--acc)] bg-[var(--card2)] p-3 text-xs text-[var(--acc)]"
                >
                  {importSuccess}
                </p>
              ) : null}

              {importValidation?.ok && importValidation.backup ? (
                <div
                  data-testid="settings-import-preview"
                  className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3"
                >
                  <p className="text-xs font-semibold text-[var(--txt)]">
                    {tSettings('importPreviewTitle')}
                  </p>
                  <p className="text-xs text-[var(--mut)]">
                    {tSettings('importTotalRows', {
                      count: formatLatinNumber(
                        importValidation.totalRows ?? 0,
                        0,
                      ),
                    })}
                  </p>
                  <p className="tabular-nums text-xs text-[var(--acc)]">
                    {tSettings('importShaVerified', {
                      hash: importValidation.backup.sha256.slice(0, 16),
                    })}
                  </p>

                  <fieldset className="space-y-2">
                    <legend className="text-xs font-medium text-[var(--mut)]">
                      {tSettings('importModeLabel')}
                    </legend>
                    <label className="flex min-h-12 cursor-pointer items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-2 text-xs text-[var(--txt)]">
                      <input
                        type="radio"
                        name="import-mode"
                        value="replace"
                        checked={importMode === 'replace'}
                        onChange={() => setImportMode('replace')}
                      />
                      <span>{tSettings('importModeReplace')}</span>
                    </label>
                    <label className="flex min-h-12 cursor-pointer items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-2 text-xs text-[var(--txt)]">
                      <input
                        type="radio"
                        name="import-mode"
                        value="merge"
                        checked={importMode === 'merge'}
                        onChange={() => setImportMode('merge')}
                      />
                      <span>{tSettings('importModeMerge')}</span>
                    </label>
                  </fieldset>

                  <button
                    type="button"
                    disabled={busyImport}
                    onClick={() => void handleConfirmImport()}
                    data-testid="settings-import-confirm-btn"
                    className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[var(--acc)] px-4 py-3 text-sm font-semibold text-[var(--acc-fg)] disabled:opacity-50"
                  >
                    {tSettings('importConfirmBtn')}
                  </button>
                </div>
              ) : null}
            </div>

            {/* Legacy v10/v11 Migration Importer (§11.5) */}
            <div className="border-t border-[var(--line)] pt-4 space-y-2">
              <p className="text-sm font-medium text-[var(--txt)]">
                {tSettings('v11ImportLinkTitle')}
              </p>
              <p className="text-xs text-[var(--mut)]">
                {tSettings('v11ImportLinkBody')}
              </p>
              <Link
                href={`/${locale}/import`}
                onClick={closeSettings}
                data-testid="settings-open-v11-import"
                className="inline-flex min-h-12 w-full items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 py-3 text-sm font-medium text-[var(--txt)] hover:border-[var(--mut)]"
              >
                {tSettings('v11ImportLinkBtn')}
              </Link>
            </div>

            {/* Reset local data (§5.5 #6, §10.8) */}
            <div className="border-t border-[var(--line)] pt-4 space-y-3">
              <p className="text-sm font-semibold text-[var(--amber)]">
                {tSettings('resetSectionTitle')}
              </p>
              <p className="text-xs text-[var(--mut)]">
                {tSettings('resetStep1Hint')}
              </p>
              <button
                type="button"
                onClick={() => void handleExportJson(true)}
                data-testid="settings-reset-export-btn"
                className="inline-flex min-h-12 w-full items-center justify-center rounded-xl border border-[var(--amber)] bg-[var(--card2)] px-4 py-3 text-sm font-medium text-[var(--amber)]"
              >
                {tSettings('resetExportFirstBtn')}
              </button>

              {resetExportSnapshotId ? (
                <p
                  data-testid="settings-reset-export-ready"
                  className="text-xs text-[var(--acc)]"
                >
                  {tSettings('resetExportReady')}
                </p>
              ) : null}

              <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
                <span>{tSettings('resetConfirmLabel')}</span>
                <input
                  type="text"
                  value={resetWord}
                  onChange={(e) => setResetWord(e.target.value)}
                  placeholder={tSettings('resetConfirmPlaceholder')}
                  data-testid="settings-reset-word-input"
                  className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-sm text-[var(--txt)] placeholder:text-[var(--dim)]"
                />
              </label>

              {resetError ? (
                <p className="text-xs text-[var(--amber)]">{resetError}</p>
              ) : null}

              <button
                type="button"
                disabled={!canSubmitReset}
                onClick={() => void handleResetAll()}
                data-testid="settings-reset-confirm-btn"
                className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[var(--amber)] px-4 py-3 text-sm font-semibold text-[var(--amber-fg)] disabled:opacity-40"
              >
                {tSettings('resetActionBtn')}
              </button>
            </div>
          </section>

          {/* 6. About */}
          <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4">
            <h3 className="text-sm font-semibold text-[var(--txt)]">
              {tSettings('aboutSection')}
            </h3>
            <p className="mt-2 text-xs text-[var(--mut)]">
              {tApp('principleBody')}
            </p>
            <div className="mt-3 flex flex-wrap gap-4 text-xs text-[var(--dim)]">
              <span>
                {tApp('versionLabel')}:{' '}
                <span className="num-iso text-[var(--txt)]">{APP_VERSION}</span>
              </span>
              <span>
                {tApp('schemaLabel')}:{' '}
                <span className="num-iso text-[var(--txt)]">
                  {CURRENT_SCHEMA_VERSION}
                </span>
              </span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
