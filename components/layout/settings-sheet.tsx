'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { buildAuthCallbackRedirectUrl } from '@/lib/platform/deep-link';
import { registerBackOverlay } from '@/lib/platform/back-handler';
import { exportTextFile, openExternalUrl } from '@/lib/platform/file-io';
import {
  isHapticsEnabled,
  setHapticsEnabled,
} from '@/lib/platform/haptics';
import {
  AlertTriangle,
  ArrowUpRight,
  Bookmark,
  Calendar,
  Check,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  Globe,
  Info,
  Languages,
  LogOut,
  Mail,
  Palette,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  UserRound,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import {
  setOtaBusyFlag,
  useNativeOta,
} from '@/components/providers/native-bridge-provider';
import { useTheme } from '@/components/providers/theme-provider';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import {
  AUTH_RESEND_COOLDOWN_SECONDS,
  authEmailSchema,
} from '@/lib/auth/redirect';
import { CURRENT_SCHEMA_VERSION, MAX_IMPORT_BYTES } from '@/lib/data/constants';
import { exportLocalCsv } from '@/lib/data/csv-export';
import {
  APP_VERSION,
  exportLocalBackup,
  importLocalBackup,
  resetLocalData,
  validateImportBackup,
  type ImportValidationResult,
} from '@/lib/data/export-import';
import {
  runLocalRestoreDrill,
  type RestoreDrillResult,
} from '@/lib/data/restore-drill';
import {
  parseActionTemplatePayloadSafe,
  parseGoalTemplatePayloadSafe,
} from '@/lib/data/template-helpers';
import {
  snapshotsRepository,
  templatesRepository,
} from '@/lib/data/repositories';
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
import { cn } from '@/lib/utils';

const WEEKDAY_INDICES = [0, 1, 2, 3, 4, 5, 6] as const;

const INPUT_CLS =
  'min-h-12 w-full min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)] transition-colors focus-visible:border-[var(--acc)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]/30';

function SectionHeading({
  icon: Icon,
  title,
}: {
  icon: typeof UserRound;
  title: string;
}) {
  return (
    <h3 className="flex min-w-0 items-center gap-2.5 text-sm font-semibold text-[var(--txt)]">
      <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--card2)] text-[var(--acc-text)]">
        <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
      </span>
      <span className="min-w-0 break-words">{title}</span>
    </h3>
  );
}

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
  const { ota, canApplyNow, checkForUpdates, applyPendingUpdate } =
    useNativeOta();

  const [tzQuery, setTzQuery] = useState('');
  const [pendingTimezone, setPendingTimezone] = useState<string | null>(null);
  const [showRateOptimistic, setShowRateOptimistic] = useState<boolean | null>(
    null,
  );
  const [exportReminderOptimistic, setExportReminderOptimistic] = useState<
    boolean | null
  >(null);
  const [hapticsOptimistic, setHapticsOptimistic] = useState<boolean | null>(
    null,
  );
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [csvMessage, setCsvMessage] = useState<string | null>(null);
  const [busyDrill, setBusyDrill] = useState(false);
  const [drillResult, setDrillResult] = useState<RestoreDrillResult | null>(
    null,
  );
  const [busyDeleteTemplateId, setBusyDeleteTemplateId] = useState<
    string | null
  >(null);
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
  const [busyApplyOta, setBusyApplyOta] = useState(false);
  const [confirmSignOutOpen, setConfirmSignOutOpen] = useState(false);
  const [emailChangeOpen, setEmailChangeOpen] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [emailChangeError, setEmailChangeError] = useState<string | null>(null);
  const [emailChangeStatus, setEmailChangeStatus] = useState<
    'idle' | 'sending' | 'sent' | 'offline' | 'rate_limited' | 'error'
  >('idle');
  const [emailChangeCooldownSeconds, setEmailChangeCooldownSeconds] =
    useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const closeSettingsRef = useRef(closeSettings);
  useEffect(() => {
    closeSettingsRef.current = closeSettings;
  }, [closeSettings]);

  useEffect(() => {
    if (!isSettingsOpen) return;
    const unregisterBack = registerBackOverlay('settings-sheet', 2, () => {
      closeSettingsRef.current();
    });
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeSettingsRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      unregisterBack();
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isSettingsOpen]);

  const filteredTimezones = useMemo(() => {
    if (!isSettingsOpen) return [];
    const all = getAllIanaTimezones();
    return searchTimezones(tzQuery, all).slice(0, 60);
  }, [isSettingsOpen, tzQuery]);

  useEffect(() => {
    if (!isSettingsOpen || emailChangeCooldownSeconds <= 0) return;
    const timer = setInterval(() => {
      setEmailChangeCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [isSettingsOpen, emailChangeCooldownSeconds]);

  if (!isSettingsOpen) return null;

  const profile = state?.profile ?? null;
  const currentTimezone =
    profile?.timezone ?? state?.ctx.timezone ?? 'Africa/Cairo';
  const weekStart = profile?.week_start ?? 6;
  const restWeekday = profile?.rest_weekday ?? null;
  const showRate = showRateOptimistic ?? profile?.show_rate ?? true;
  const exportReminder =
    exportReminderOptimistic ?? profile?.export_reminder ?? true;
  const hapticsEnabled = hapticsOptimistic ?? isHapticsEnabled();
  const snapshots = state?.exportSnapshots ?? [];
  const personalTemplates = state?.templates ?? [];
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
  const cloudOfflineBlocked = isAuthenticated && isOffline;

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

  async function handleEmailChangeSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isAuthenticated || !auth.user) return;
    setEmailChangeError(null);
    setEmailChangeStatus('idle');

    const parsed = authEmailSchema.safeParse(newEmail);
    if (!parsed.success) {
      setEmailChangeError(tAuth('invalidEmail'));
      return;
    }

    if (
      auth.user.email &&
      parsed.data.toLowerCase() === auth.user.email.trim().toLowerCase()
    ) {
      setEmailChangeError(tSettings('emailChangeSameError'));
      return;
    }

    if (isOffline) {
      setEmailChangeStatus('offline');
      return;
    }

    if (emailChangeCooldownSeconds > 0) return;

    setEmailChangeStatus('sending');
    const redirectTo = buildAuthCallbackRedirectUrl(locale, `/${locale}/today`);
    const res = await auth.updateEmail(parsed.data, redirectTo);
    if (res.ok) {
      setEmailChangeStatus('sent');
      setNewEmail('');
    } else if (res.reason === 'offline') {
      setEmailChangeStatus('offline');
    } else if (res.reason === 'rate_limited') {
      setEmailChangeStatus('rate_limited');
      setEmailChangeCooldownSeconds(AUTH_RESEND_COOLDOWN_SECONDS);
    } else {
      setEmailChangeStatus('error');
    }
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

    const exported = await exportTextFile({
      filename: result.filename,
      content: result.jsonText,
      mimeType: 'application/json',
      shareTitle: tSettings('exportNowBtn'),
    });
    if (!exported.ok) return;

    setExportMessage(
      tSettings('exportSuccess', { hash: result.sha256.slice(0, 12) }),
    );
    if (forReset && result.snapshot) {
      setResetExportSnapshotId(result.snapshot.id);
    }
    await refresh();
  }

  async function handleExportCsv() {
    setCsvMessage(null);
    const result = await exportLocalCsv(db, { timezone: currentTimezone });
    const exported = await exportTextFile({
      filename: result.filename,
      content: result.csvText,
      mimeType: 'text/csv;charset=utf-8',
      shareTitle: tSettings('exportCsvBtn'),
    });
    if (!exported.ok) return;

    setCsvMessage(
      tSettings('exportCsvSuccess', {
        rows: formatLatinNumber(result.rowCount, 0),
      }),
    );
  }

  async function handleRunRestoreDrill() {
    setBusyDrill(true);
    setOtaBusyFlag('restore_drill', true);
    setDrillResult(null);
    try {
      const result = await runLocalRestoreDrill(db, {
        timezone: currentTimezone,
      });
      setDrillResult(result);
      await refresh();
    } finally {
      setOtaBusyFlag('restore_drill', false);
      setBusyDrill(false);
    }
  }

  async function handleDeleteTemplate(templateId: string) {
    setBusyDeleteTemplateId(templateId);
    try {
      await templatesRepository.softDelete(db, templateId, {
        timezone: currentTimezone,
      });
      await refresh();
    } finally {
      setBusyDeleteTemplateId(null);
    }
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
    if (cloudOfflineBlocked) {
      setImportError(tSettings('cloudOfflineImportNotice'));
      return;
    }
    setBusyImport(true);
    setOtaBusyFlag('importing', true);
    setImportError(null);
    try {
      const transport =
        isAuthenticated && !isOffline ? sync.getTransport() : null;
      if (isAuthenticated && !transport) {
        setImportError(tSettings('importCloudError'));
        return;
      }

      const res = await importLocalBackup(db, importRawText, importMode, {
        userId: isAuthenticated && auth.user ? auth.user.id : undefined,
        transport,
      });

      if (res.syncedToCloud) {
        await sync.pullFullFromCloud();
      }

      setImportSuccess(
        tSettings('importSuccess', {
          count: formatLatinNumber(res.totalRows, 0),
        }),
      );
      setImportRawText(null);
      setImportValidation(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      if (message.startsWith('cloud_import_error:')) {
        setImportError(tSettings('importCloudError'));
      } else {
        setImportError(tVal('genericError'));
      }
    } finally {
      setOtaBusyFlag('importing', false);
      setBusyImport(false);
    }
  }

  async function handleResetAll() {
    if (!resetExportSnapshotId) return;
    if (cloudOfflineBlocked) {
      setResetError(tSettings('cloudOfflineResetNotice'));
      return;
    }
    setBusyReset(true);
    setResetError(null);
    try {
      const transport = sync.getTransport();
      const snapshotRow = await db.export_snapshots.get(resetExportSnapshotId);
      if (!snapshotRow) {
        setResetError(tVal('genericError'));
        return;
      }

      const preserveAuthenticatedUser =
        isAuthenticated && auth.user
          ? {
              userId: auth.user.id,
              preservedSnapshot: {
                ...snapshotRow,
                user_id: auth.user.id,
              },
            }
          : undefined;

      if (isAuthenticated && auth.user) {
        if (!transport) {
          setResetError(tSettings('resetCloudError'));
          return;
        }
        await transport.upsertRow(
          'export_snapshots',
          preserveAuthenticatedUser!.preservedSnapshot as unknown as Record<
            string,
            unknown
          >,
        );
        await transport.resetUserData('RESET', resetExportSnapshotId);
      }

      await resetLocalData(db, {
        confirmWord: resetWord,
        locale,
        exportSnapshotId: resetExportSnapshotId,
        preserveAuthenticatedUser,
      });

      if (isAuthenticated) {
        await sync.pullFullFromCloud();
      }

      setResetWord('');
      setResetExportSnapshotId(null);
      closeSettings();
      await refresh();
      router.push(`/${locale}/onboarding`);
    } catch {
      setResetError(
        isAuthenticated
          ? tSettings('resetCloudError')
          : tVal('genericError'),
      );
    } finally {
      setBusyReset(false);
    }
  }

  async function handleApplyPendingOta() {
    setBusyApplyOta(true);
    try {
      await applyPendingUpdate();
    } finally {
      setBusyApplyOta(false);
    }
  }

  const expectedResetWord = tSettings('resetConfirmWord');
  const canSubmitReset =
    Boolean(resetExportSnapshotId) &&
    resetWord.trim() === expectedResetWord &&
    !busyReset &&
    !cloudOfflineBlocked;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end overflow-hidden overscroll-contain bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-sheet-title"
      data-testid="settings-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeSettings();
      }}
    >
      <div className="flex h-full w-full max-w-lg min-w-0 flex-col border-s border-[var(--line)] bg-[var(--bg)] shadow-[var(--shadow-elevated)]">
        <header className="glass-bar flex items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-4">
          <h2
            id="settings-sheet-title"
            className="min-w-0 break-words text-lg font-bold text-[var(--txt)]"
          >
            {tSettings('title')}
          </h2>
          <Button
            variant="secondary"
            size="sm"
            onClick={closeSettings}
            data-testid="settings-close-btn"
            aria-label={tCommon('close')}
            className="shrink-0 bg-[var(--card)]"
          >
            <X size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>{tCommon('close')}</span>
          </Button>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-5 sm:px-5">
          {/* Account & Sync (§5.5 #1, §11.3, §11.4) */}
          <Card
            data-testid="settings-account-section"
            className="space-y-4 p-5"
          >
            <SectionHeading
              icon={UserRound}
              title={tSettings('accountSection')}
            />

            {auth.status === 'expired_reauth_required' ? (
              <div className="flex min-w-0 items-start gap-2.5 rounded-xl bg-[var(--amber-soft)] p-3.5 text-xs font-medium text-[var(--amber)]">
                <AlertTriangle
                  size={16}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="mt-0.5 shrink-0"
                />
                <span className="min-w-0 break-words">
                  {tAuth('reauthRequiredNotice')}
                </span>
              </div>
            ) : null}

            {isAuthenticated && auth.user ? (
              <div className="space-y-3.5">
                <p className="min-w-0 break-words text-xs text-[var(--mut)]">
                  {tSettings('accountSignedInLabel')}{' '}
                  <span className="num-iso font-semibold text-[var(--txt)]">
                    {auth.user.email ?? auth.user.id}
                  </span>
                </p>

                <p
                  data-testid="settings-sync-status"
                  className="min-w-0 break-words rounded-xl bg-[var(--card2)] px-3.5 py-2.5 text-xs font-medium text-[var(--txt)]"
                >
                  {renderSyncStatusLine()}
                </p>

                {sync.status.lastSyncedAt ? (
                  <p className="min-w-0 break-words text-xs text-[var(--dim)]">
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
                    className="min-w-0 break-words rounded-xl bg-[var(--acc-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--acc-text)]"
                  >
                    {tSettings('syncUploadInProgress')}
                  </p>
                ) : null}

                {sync.uploadError ? (
                  <div className="space-y-2.5 rounded-xl bg-[var(--amber-soft)] p-3.5">
                    <p className="min-w-0 break-words text-xs font-medium text-[var(--amber)]">
                      {tSettings('syncUploadError')}
                    </p>
                    <Button
                      variant="amber"
                      size="sm"
                      onClick={() => void sync.retryCloudUpload()}
                    >
                      <RotateCcw
                        size={14}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>{tSettings('syncUploadRetryBtn')}</span>
                    </Button>
                  </div>
                ) : null}

                {visibleConflicts.length > 0 ? (
                  <div
                    data-testid="settings-sync-conflicts"
                    className="space-y-2.5 rounded-xl bg-[var(--amber-soft)] p-3.5"
                  >
                    <p className="flex min-w-0 items-center gap-2 text-xs font-semibold text-[var(--amber)]">
                      <AlertTriangle
                        size={15}
                        strokeWidth={1.75}
                        aria-hidden="true"
                        className="shrink-0"
                      />
                      <span className="min-w-0 break-words">
                        {tSettings('syncConflictsTitle')}
                      </span>
                    </p>
                  <ul className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
                    {visibleConflicts.map((conflict) => (
                      <li
                        key={conflict.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                      >
                          <span className="min-w-0 flex-1 break-words tabular-nums text-[var(--txt)]">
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
                                  ? formatLatinNumber(
                                      conflict.existingQuantity,
                                      2,
                                    )
                                  : '—',
                              current:
                                conflict.newQuantity !== null
                                  ? formatLatinNumber(conflict.newQuantity, 2)
                                  : '—',
                            })}
                          </span>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              void sync.dismissConflict(conflict.id)
                            }
                          >
                            {tSettings('syncConflictAckBtn')}
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={busySyncAction || isOffline}
                    onClick={() => void handleSyncNow()}
                    data-testid="settings-sync-now-btn"
                  >
                    <RefreshCw
                      size={15}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className={busySyncAction ? 'motion-safe:animate-spin' : ''}
                    />
                    <span>{tSettings('syncNowBtn')}</span>
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busySyncAction || isOffline}
                    onClick={() => void handlePullFull()}
                    data-testid="settings-pull-full-btn"
                  >
                    <Download size={15} strokeWidth={1.75} aria-hidden="true" />
                    <span>{tSettings('syncPullFullBtn')}</span>
                  </Button>
                </div>

                {/* Change Email (§9.7) */}
                <div className="space-y-3 border-t border-[var(--line)] pt-3.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setEmailChangeOpen((prev) => !prev);
                      setEmailChangeError(null);
                      setEmailChangeStatus('idle');
                    }}
                    aria-expanded={emailChangeOpen}
                    data-testid="settings-email-change-toggle"
                    className="w-full"
                  >
                    <Mail size={15} strokeWidth={1.75} aria-hidden="true" />
                    <span>{tSettings('emailChangeToggleBtn')}</span>
                  </Button>

                  {emailChangeOpen ? (
                    <form
                      onSubmit={(e) => void handleEmailChangeSubmit(e)}
                      noValidate
                      data-testid="settings-email-change-form"
                      className="space-y-3 rounded-xl bg-[var(--card2)] p-3.5"
                    >
                      <p className="min-w-0 break-words text-xs font-semibold text-[var(--txt)]">
                        {tSettings('emailChangeTitle')}
                      </p>

                      {isOffline ? (
                        <div
                          role="status"
                          data-testid="settings-email-change-offline"
                          className="flex items-start gap-2 rounded-xl border border-[var(--amber)]/35 border-s-2 border-s-[var(--amber)] bg-[var(--amber-soft)] px-3 py-2.5 text-xs font-medium text-[var(--amber)]"
                        >
                          <WifiOff
                            size={15}
                            strokeWidth={1.75}
                            aria-hidden="true"
                            className="mt-0.5 shrink-0"
                          />
                          <span className="min-w-0 break-words">
                            {tSettings('emailChangeOfflineNotice')}
                          </span>
                        </div>
                      ) : null}

                      <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-[var(--mut)]">
                        <span>{tSettings('emailChangeLabel')}</span>
                        <div className="relative min-w-0" dir="ltr">
                          <Mail
                            size={15}
                            strokeWidth={1.75}
                            aria-hidden="true"
                            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--dim)]"
                          />
                          <input
                            type="email"
                            inputMode="email"
                            autoComplete="email"
                            dir="ltr"
                            value={newEmail}
                            onChange={(e) => {
                              setNewEmail(e.target.value);
                              if (emailChangeError) setEmailChangeError(null);
                              if (
                                emailChangeStatus !== 'idle' &&
                                emailChangeStatus !== 'rate_limited'
                              ) {
                                setEmailChangeStatus('idle');
                              }
                            }}
                            placeholder={tSettings('emailChangePlaceholder')}
                            aria-invalid={emailChangeError ? 'true' : undefined}
                            data-testid="settings-email-change-input"
                            className={cn(
                              INPUT_CLS,
                              'bg-[var(--card)] pl-10 pr-3.5',
                            )}
                          />
                        </div>
                      </label>

                      {emailChangeError ? (
                        <p
                          role="alert"
                          data-testid="settings-email-change-error"
                          className="min-w-0 break-words text-xs font-medium text-[var(--amber)]"
                        >
                          {emailChangeError}
                        </p>
                      ) : null}

                      {emailChangeStatus === 'sent' ? (
                        <div
                          role="status"
                          data-testid="settings-email-change-sent"
                          className="flex items-start gap-2 rounded-xl border border-[var(--acc)]/30 bg-[var(--acc-soft)] px-3 py-2.5 text-xs font-medium text-[var(--acc-text)]"
                        >
                          <CheckCircle2
                            size={15}
                            strokeWidth={1.75}
                            aria-hidden="true"
                            className="mt-0.5 shrink-0"
                          />
                          <span className="min-w-0 break-words">
                            {tSettings('emailChangeSentBanner')}
                          </span>
                        </div>
                      ) : null}

                      {emailChangeStatus === 'offline' && !isOffline ? (
                        <div
                          role="status"
                          className="flex items-start gap-2 rounded-xl border border-[var(--amber)]/35 border-s-2 border-s-[var(--amber)] bg-[var(--amber-soft)] px-3 py-2.5 text-xs font-medium text-[var(--amber)]"
                        >
                          <WifiOff
                            size={15}
                            strokeWidth={1.75}
                            aria-hidden="true"
                            className="mt-0.5 shrink-0"
                          />
                          <span className="min-w-0 break-words">
                            {tSettings('emailChangeOfflineNotice')}
                          </span>
                        </div>
                      ) : null}

                      {emailChangeStatus === 'rate_limited' ? (
                        <div
                          role="alert"
                          data-testid="settings-email-change-rate-limited"
                          className="flex items-start gap-2 rounded-xl border border-[var(--amber)]/35 border-s-2 border-s-[var(--amber)] bg-[var(--amber-soft)] px-3 py-2.5 text-xs font-medium text-[var(--amber)]"
                        >
                          <AlertTriangle
                            size={15}
                            strokeWidth={1.75}
                            aria-hidden="true"
                            className="mt-0.5 shrink-0"
                          />
                          <span className="min-w-0 break-words">
                            {tSettings('emailChangeRateLimitedNotice')}
                          </span>
                        </div>
                      ) : null}

                      {emailChangeStatus === 'error' ? (
                        <div
                          role="alert"
                          className="flex items-start gap-2 rounded-xl border border-[var(--amber)]/35 border-s-2 border-s-[var(--amber)] bg-[var(--amber-soft)] px-3 py-2.5 text-xs font-medium text-[var(--amber)]"
                        >
                          <AlertTriangle
                            size={15}
                            strokeWidth={1.75}
                            aria-hidden="true"
                            className="mt-0.5 shrink-0"
                          />
                          <span className="min-w-0 break-words">
                            {tSettings('emailChangeError')}
                          </span>
                        </div>
                      ) : null}

                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="submit"
                          variant="primary"
                          size="sm"
                          disabled={
                            isOffline ||
                            emailChangeStatus === 'sending' ||
                            emailChangeCooldownSeconds > 0
                          }
                          data-testid="settings-email-change-submit"
                          className="flex-1"
                        >
                          {emailChangeStatus === 'sending'
                            ? tCommon('loading')
                            : emailChangeCooldownSeconds > 0
                              ? tSettings('emailChangeCooldownButton', {
                                  seconds: formatLatinNumber(
                                    emailChangeCooldownSeconds,
                                    0,
                                  ),
                                })
                              : tSettings('emailChangeSubmitBtn')}
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setEmailChangeOpen(false);
                            setNewEmail('');
                            setEmailChangeError(null);
                            setEmailChangeStatus('idle');
                          }}
                        >
                          {tCommon('cancel')}
                        </Button>
                      </div>
                    </form>
                  ) : null}
                </div>

                {confirmSignOutOpen ? (
                  <div className="space-y-2.5 rounded-xl bg-[var(--amber-soft)] p-3.5">
                    <p className="min-w-0 break-words text-xs font-medium text-[var(--amber)]">
                      {tSettings('accountSignOutPendingWarning', {
                        count: formatLatinNumber(pendingOutboxCount, 0),
                      })}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="amber"
                        size="sm"
                        onClick={() => void handleSignOutClick()}
                      >
                        {tSettings('accountSignOutConfirmBtn')}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setConfirmSignOutOpen(false)}
                      >
                        {tCommon('cancel')}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void handleSignOutClick()}
                    data-testid="settings-sign-out-btn"
                    className="w-full"
                  >
                    <LogOut
                      size={15}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="rtl:rotate-180"
                    />
                    <span>{tSettings('accountSignOutBtn')}</span>
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-3.5">
                <p className="min-w-0 break-words text-xs text-[var(--mut)]">
                  {tSettings('accountLocalOnlyStatus')}
                </p>
                <Link
                  href={`/${locale}/auth`}
                  prefetch={false}
                  onClick={closeSettings}
                  data-testid="settings-open-auth"
                  className={cn(
                    buttonVariants({ variant: 'outline-accent' }),
                    'w-full',
                  )}
                >
                  <span>{tSettings('accountSignInBtn')}</span>
                  <ArrowUpRight
                    size={16}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0 rtl:-scale-x-100"
                  />
                </Link>
              </div>
            )}
          </Card>

          {/* Appearance (ADR-19: dark / light / system) */}
          <Card className="space-y-3.5 p-5">
            <SectionHeading icon={Palette} title={tSettings('themeSection')} />
            <div
              className="grid grid-cols-3 gap-2"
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
                  <Button
                    key={opt.id}
                    variant={active ? 'outline-accent' : 'secondary'}
                    size="sm"
                    aria-pressed={active}
                    data-testid={`settings-theme-${opt.id}`}
                    onClick={() => setThemePreference(opt.id)}
                    className={cn(
                      'px-2 py-2.5 text-xs',
                      active && 'font-semibold',
                    )}
                  >
                    {opt.label}
                  </Button>
                );
              })}
            </div>
          </Card>

          {/* 1. Language & direction */}
          <Card className="space-y-3.5 p-5">
            <SectionHeading
              icon={Languages}
              title={tSettings('languageSection')}
            />
            <div className="grid grid-cols-2 gap-3">
              <Button
                variant={locale === 'ar' ? 'outline-accent' : 'secondary'}
                onClick={() => void switchLocale('ar')}
                data-testid="settings-lang-ar"
                className={cn(locale === 'ar' && 'font-semibold')}
              >
                {tOnboarding('chooseArabic')}
              </Button>
              <Button
                variant={locale === 'en' ? 'outline-accent' : 'secondary'}
                onClick={() => void switchLocale('en')}
                data-testid="settings-lang-en"
                className={cn(locale === 'en' && 'font-semibold')}
              >
                {tOnboarding('chooseEnglish')}
              </Button>
            </div>
          </Card>

          {/* 2. Week start & weekly rest weekday */}
          <Card className="space-y-3.5 p-5">
            <SectionHeading icon={Calendar} title={tSettings('weekSection')} />
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5 text-xs font-medium text-[var(--mut)]">
                <label htmlFor="settings-week-start">
                  {tSettings('weekStartLabel')}
                </label>
                <Select
                  id="settings-week-start"
                  value={String(weekStart)}
                  onValueChange={(next) =>
                    void handleProfileChange({
                      week_start: Number(next),
                    })
                  }
                  testId="settings-week-start"
                  ariaLabel={tSettings('weekStartLabel')}
                  options={WEEKDAY_INDICES.map((dayIdx) => ({
                    value: String(dayIdx),
                    label: tWeekdays(String(dayIdx)),
                  }))}
                />
              </div>

              <div className="flex flex-col gap-1.5 text-xs font-medium text-[var(--mut)]">
                <label htmlFor="settings-rest-weekday">
                  {tSettings('restWeekdayLabel')}
                </label>
                <Select
                  id="settings-rest-weekday"
                  value={restWeekday === null ? '' : String(restWeekday)}
                  onValueChange={(next) =>
                    void handleProfileChange({
                      rest_weekday: next === '' ? null : Number(next),
                    })
                  }
                  testId="settings-rest-weekday"
                  ariaLabel={tSettings('restWeekdayLabel')}
                  options={[
                    { value: '', label: tSettings('noRestWeekday') },
                    ...WEEKDAY_INDICES.map((dayIdx) => ({
                      value: String(dayIdx),
                      label: tWeekdays(String(dayIdx)),
                    })),
                  ]}
                />
              </div>
            </div>
          </Card>

          {/* 3. Searchable IANA Timezone (§5.5 #3, §10.7) */}
          <Card className="space-y-3.5 p-5">
            <SectionHeading
              icon={Globe}
              title={tSettings('timezoneSection')}
            />
            <p className="min-w-0 break-words text-xs text-[var(--mut)]">
              {tSettings('currentTimezoneLabel')}{' '}
              <Badge
                variant="accent"
                className="num-iso"
                data-testid="settings-current-timezone"
              >
                {currentTimezone}
              </Badge>
            </p>
            <input
              type="search"
              value={tzQuery}
              onChange={(e) => setTzQuery(e.target.value)}
              placeholder={tSettings('timezoneSearchPlaceholder')}
              aria-label={tSettings('timezoneSearchLabel')}
              data-testid="settings-timezone-search"
              className={INPUT_CLS}
            />

            {pendingTimezone ? (
              <div
                data-testid="settings-timezone-confirm-box"
                className="space-y-2.5 rounded-xl bg-[var(--amber-soft)] p-3.5"
              >
                <p className="text-xs font-semibold text-[var(--amber)]">
                  {tSettings('timezoneConfirmTitle')}
                </p>
                <p className="min-w-0 break-words text-xs text-[var(--txt)]">
                  {tSettings('timezoneConfirmBody', {
                    timezone: pendingTimezone,
                  })}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => void handleConfirmTimezone()}
                    data-testid="settings-timezone-confirm-btn"
                  >
                    {tSettings('timezoneConfirmBtn')}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setPendingTimezone(null)}
                  >
                    {tCommon('cancel')}
                  </Button>
                </div>
              </div>
            ) : null}

            <div
              data-testid="settings-timezone-list"
              className="max-h-44 overflow-y-auto rounded-xl bg-[var(--card2)] p-1.5"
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
                  {filteredTimezones.map((tz) => {
                    const isCurrent = tz === currentTimezone;
                    return (
                      <li key={tz}>
                        <button
                          type="button"
                          onClick={() => {
                            if (!isCurrent) setPendingTimezone(tz);
                          }}
                          className={cn(
                            'num-iso flex min-h-12 w-full items-center justify-between rounded-lg px-3 text-start text-xs transition-colors',
                            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]',
                            isCurrent
                              ? 'bg-[var(--card)] font-semibold text-[var(--acc-text)] shadow-sm'
                              : 'text-[var(--txt)] hover:bg-[var(--card)]',
                          )}
                        >
                          <span className="min-w-0 truncate">{tz}</span>
                          {isCurrent ? (
                            <Check
                              size={15}
                              strokeWidth={2}
                              aria-hidden="true"
                              className="shrink-0 text-[var(--acc-text)]"
                            />
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </Card>

          {/* 4. Display toggles */}
          <Card className="space-y-3 p-5">
            <SectionHeading
              icon={SlidersHorizontal}
              title={tSettings('displaySection')}
            />

            <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl bg-[var(--card2)] px-4 py-3 transition-colors hover:bg-[var(--card2)]/80">
              <span className="min-w-0 flex-1 break-words text-sm text-[var(--txt)]">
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
                className="size-5 shrink-0 cursor-pointer accent-[var(--acc)]"
              />
            </label>

            <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl bg-[var(--card2)] px-4 py-3 transition-colors hover:bg-[var(--card2)]/80">
              <span className="min-w-0 flex-1 break-words text-sm text-[var(--txt)]">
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
                className="size-5 shrink-0 cursor-pointer accent-[var(--acc)]"
              />
            </label>

            {ota.status !== 'unsupported' ? (
              <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl bg-[var(--card2)] px-4 py-3 transition-colors hover:bg-[var(--card2)]/80">
                <span className="min-w-0 flex-1 space-y-0.5">
                  <span className="block break-words text-sm text-[var(--txt)]">
                    {tSettings('hapticsToggleLabel')}
                  </span>
                  <span className="block break-words text-xs text-[var(--dim)]">
                    {tSettings('hapticsToggleHint')}
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={hapticsEnabled}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setHapticsEnabled(next);
                    setHapticsOptimistic(next);
                  }}
                  data-testid="settings-toggle-haptics"
                  className="size-5 shrink-0 cursor-pointer accent-[var(--acc)]"
                />
              </label>
            ) : null}
          </Card>

          {/* 4.5. Personal Templates (§5.10 — strictly personal, zero public library) */}
          <Card
            data-testid="settings-templates-section"
            className="space-y-3.5 p-5"
          >
            <SectionHeading
              icon={Bookmark}
              title={tSettings('templatesSection')}
            />
            {personalTemplates.length === 0 ? (
              <p
                data-testid="settings-templates-empty"
                className="min-w-0 break-words text-xs text-[var(--dim)]"
              >
                {tSettings('templatesEmpty')}
              </p>
            ) : (
              <ul
                className="divide-y divide-[var(--line)] border-t border-[var(--line)]"
                data-testid="settings-templates-list"
              >
                {personalTemplates.map((tmpl) => {
                  const unitLabel =
                    tmpl.kind === 'goal'
                      ? parseGoalTemplatePayloadSafe(tmpl.payload)?.unit
                      : parseActionTemplatePayloadSafe(tmpl.payload)?.unit;
                  return (
                  <li
                    key={tmpl.id}
                    data-testid={`settings-template-item-${tmpl.id}`}
                    className="flex min-w-0 items-center justify-between gap-2 py-2.5"
                  >
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                      <span className="min-w-0 break-words text-sm font-medium text-[var(--txt)]">
                        {tmpl.name}
                      </span>
                      <Badge
                        variant={tmpl.kind === 'goal' ? 'accent' : 'default'}
                      >
                        {tmpl.kind === 'goal'
                          ? tSettings('templateKindGoal')
                          : tSettings('templateKindAction')}
                      </Badge>
                      {unitLabel ? (
                        <Badge
                          variant="outline"
                          data-testid={`settings-template-unit-${tmpl.id}`}
                        >
                          <bdi>{unitLabel}</bdi>
                        </Badge>
                      ) : null}
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busyDeleteTemplateId === tmpl.id}
                      onClick={() => void handleDeleteTemplate(tmpl.id)}
                      aria-label={tSettings('templateDeleteAria', {
                        name: tmpl.name,
                      })}
                      data-testid={`settings-template-delete-${tmpl.id}`}
                      className="shrink-0 text-[var(--mut)] hover:text-[var(--amber)]"
                    >
                      <Trash2
                        size={15}
                        strokeWidth={1.75}
                        aria-hidden="true"
                        className="shrink-0"
                      />
                      <span>{tSettings('templateDeleteBtn')}</span>
                    </Button>
                  </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {/* 5. Data & JSON Backup / CSV / Restore Drill / Import / Reset (§8.1, ADR-16) */}
          <Card className="space-y-5 p-5">
            <SectionHeading icon={Database} title={tSettings('dataSection')} />

            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Button
                  variant="outline-accent"
                  onClick={() => void handleExportJson(false)}
                  data-testid="settings-export-btn"
                  className="w-full"
                >
                  <Download
                    size={16}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                  <span>{tSettings('exportNowBtn')}</span>
                </Button>

                <Button
                  variant="ghost"
                  onClick={() => void handleExportCsv()}
                  data-testid="settings-export-csv-btn"
                  className="w-full border border-[var(--line)] text-[var(--txt)] hover:bg-[var(--card2)]"
                >
                  <FileSpreadsheet
                    size={16}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                  <span>{tSettings('exportCsvBtn')}</span>
                </Button>
              </div>

              {exportMessage ? (
                <p
                  role="status"
                  data-testid="settings-export-status"
                  className="flex min-w-0 items-start gap-2 rounded-xl bg-[var(--acc-soft)] p-3 text-xs font-medium text-[var(--acc-text)]"
                >
                  <CheckCircle2
                    size={15}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="mt-0.5 shrink-0"
                  />
                  <span className="min-w-0 break-words">{exportMessage}</span>
                </p>
              ) : null}

              {csvMessage ? (
                <p
                  role="status"
                  data-testid="settings-export-csv-status"
                  className="flex min-w-0 items-start gap-2 rounded-xl bg-[var(--acc-soft)] p-3 text-xs font-medium text-[var(--acc-text)]"
                >
                  <CheckCircle2
                    size={15}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="mt-0.5 shrink-0"
                  />
                  <span className="min-w-0 break-words">{csvMessage}</span>
                </p>
              ) : null}

              <Button
                variant="quiet-accent"
                disabled={busyDrill}
                onClick={() => void handleRunRestoreDrill()}
                data-testid="settings-restore-drill-btn"
                className="w-full border border-[var(--line)]"
              >
                <ShieldCheck
                  size={17}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="shrink-0"
                />
                <span>
                  {busyDrill
                    ? tSettings('restoreDrillRunning')
                    : tSettings('restoreDrillBtn')}
                </span>
              </Button>

              {drillResult ? (
                <p
                  role="status"
                  data-testid="settings-restore-drill-result"
                  className={cn(
                    'flex min-w-0 items-start gap-2 rounded-xl p-3 text-xs font-medium',
                    drillResult.ok
                      ? 'bg-[var(--acc-soft)] text-[var(--acc-text)]'
                      : 'bg-[var(--amber-soft)] text-[var(--amber)]',
                  )}
                >
                  {drillResult.ok ? (
                    <CheckCircle2
                      size={15}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="mt-0.5 shrink-0"
                    />
                  ) : (
                    <AlertTriangle
                      size={15}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="mt-0.5 shrink-0"
                    />
                  )}
                  <span className="min-w-0 break-words tabular-nums">
                    {drillResult.ok
                      ? tSettings('restoreDrillPassed', {
                          rows: formatLatinNumber(
                            drillResult.totalRowsChecked,
                            0,
                          ),
                        })
                      : tSettings('restoreDrillMismatch', {
                          diffs: formatLatinNumber(
                            drillResult.tableDiffs.length,
                            0,
                          ),
                        })}
                  </span>
                </p>
              ) : null}

              <p className="min-w-0 break-words text-xs text-[var(--mut)]">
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
                <div className="border-t border-[var(--line)] pt-3">
                  <p className="text-xs font-medium text-[var(--mut)]">
                    {tSettings('snapshotsHistoryTitle')}
                  </p>
                  <ul className="mt-2 divide-y divide-[var(--line)] text-xs text-[var(--dim)]">
                    {snapshots.slice(0, 5).map((snap) => (
                      <li
                        key={snap.id}
                        className="flex flex-col gap-1.5 py-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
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
                        </div>
                        {snap.restore_tested_at !== null &&
                        snap.restore_ok !== null ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge
                              variant={snap.restore_ok ? 'accent' : 'amber'}
                            >
                              {snap.restore_ok ? (
                                <Check
                                  size={12}
                                  strokeWidth={2}
                                  aria-hidden="true"
                                  className="shrink-0"
                                />
                              ) : (
                                <AlertTriangle
                                  size={12}
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                  className="shrink-0"
                                />
                              )}
                              <span>
                                {snap.restore_ok
                                  ? tSettings('restoreBadgeOk')
                                  : tSettings('restoreBadgeMismatch')}
                              </span>
                            </Badge>
                            <span className="tabular-nums text-[var(--dim)]">
                              {tSettings('restoreTestedAt', {
                                date: formatLocalDateTime(
                                  snap.restore_tested_at,
                                  locale,
                                  currentTimezone,
                                ),
                              })}
                            </span>
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>

            {/* Import JSON */}
            <div className="space-y-3 border-t border-[var(--line)] pt-5">
              <p className="text-sm font-semibold text-[var(--txt)]">
                {tSettings('importTitle')}
              </p>

              {cloudOfflineBlocked ? (
                <p
                  role="status"
                  data-testid="settings-import-cloud-offline"
                  className="min-w-0 break-words rounded-xl border border-[var(--amber)]/35 border-s-2 border-s-[var(--amber)] bg-[var(--amber-soft)] px-3.5 py-3 text-xs font-medium text-[var(--amber)]"
                >
                  {tSettings('cloudOfflineImportNotice')}
                </p>
              ) : null}

              <label
                className={cn(
                  buttonVariants({ variant: 'secondary' }),
                  'w-full cursor-pointer',
                )}
              >
                <Upload size={16} strokeWidth={1.75} aria-hidden="true" />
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
                  className="min-w-0 break-words rounded-xl bg-[var(--amber-soft)] p-3.5 text-xs font-medium text-[var(--amber)]"
                >
                  {importError}
                </p>
              ) : null}

              {importSuccess ? (
                <p
                  data-testid="settings-import-success"
                  className="min-w-0 break-words rounded-xl bg-[var(--acc-soft)] p-3.5 text-xs font-medium text-[var(--acc-text)]"
                >
                  {importSuccess}
                </p>
              ) : null}

              {importValidation?.ok && importValidation.backup ? (
                <div
                  data-testid="settings-import-preview"
                  className="space-y-3 rounded-xl bg-[var(--card2)] p-4"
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
                  <p className="min-w-0 break-words tabular-nums text-xs font-medium text-[var(--acc-text)]">
                    {tSettings('importShaVerified', {
                      hash: importValidation.backup.sha256.slice(0, 16),
                    })}
                  </p>

                  <fieldset className="space-y-2">
                    <legend className="text-xs font-medium text-[var(--mut)]">
                      {tSettings('importModeLabel')}
                    </legend>
                    <label className="flex min-h-12 cursor-pointer items-center gap-2.5 rounded-xl bg-[var(--card)] px-3.5 py-2.5 text-xs text-[var(--txt)] shadow-sm">
                      <input
                        type="radio"
                        name="import-mode"
                        value="replace"
                        checked={importMode === 'replace'}
                        onChange={() => setImportMode('replace')}
                        className="shrink-0 accent-[var(--acc)]"
                      />
                      <span className="min-w-0 break-words">
                        {tSettings('importModeReplace')}
                      </span>
                    </label>
                    <label className="flex min-h-12 cursor-pointer items-center gap-2.5 rounded-xl bg-[var(--card)] px-3.5 py-2.5 text-xs text-[var(--txt)] shadow-sm">
                      <input
                        type="radio"
                        name="import-mode"
                        value="merge"
                        checked={importMode === 'merge'}
                        onChange={() => setImportMode('merge')}
                        className="shrink-0 accent-[var(--acc)]"
                      />
                      <span className="min-w-0 break-words">
                        {tSettings('importModeMerge')}
                      </span>
                    </label>
                  </fieldset>

                  <Button
                    variant="primary"
                    disabled={busyImport || cloudOfflineBlocked}
                    onClick={() => void handleConfirmImport()}
                    data-testid="settings-import-confirm-btn"
                    className="w-full"
                  >
                    {tSettings('importConfirmBtn')}
                  </Button>
                </div>
              ) : null}
            </div>

            {/* Legacy v10/v11 Migration Importer (§11.5) */}
            <div className="space-y-2.5 border-t border-[var(--line)] pt-5">
              <p className="text-sm font-semibold text-[var(--txt)]">
                {tSettings.rich('v11ImportLinkTitle', {
                  ver: (chunks) => (
                    <bdi dir="ltr" className="num-iso inline-block">
                      {chunks}
                    </bdi>
                  ),
                })}
              </p>
              <p className="min-w-0 break-words text-xs text-[var(--mut)]">
                {tSettings('v11ImportLinkBody')}
              </p>
              <Link
                href={`/${locale}/import`}
                onClick={closeSettings}
                data-testid="settings-open-v11-import"
                className={cn(
                  buttonVariants({ variant: 'secondary' }),
                  'w-full',
                )}
              >
                <span>
                  {tSettings.rich('v11ImportLinkBtn', {
                    ver: (chunks) => (
                      <bdi dir="ltr" className="num-iso inline-block">
                        {chunks}
                      </bdi>
                    ),
                  })}
                </span>
                <ArrowUpRight
                  size={16}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="shrink-0 rtl:-scale-x-100"
                />
              </Link>
            </div>

            {/* Reset local data (§5.5 #6, §10.8) */}
            <div className="space-y-3 border-t border-[var(--line)] pt-5">
              <p className="text-sm font-semibold text-[var(--amber)]">
                {tSettings('resetSectionTitle')}
              </p>

              {cloudOfflineBlocked ? (
                <p
                  role="status"
                  data-testid="settings-reset-cloud-offline"
                  className="min-w-0 break-words rounded-xl border border-[var(--amber)]/35 border-s-2 border-s-[var(--amber)] bg-[var(--amber-soft)] px-3.5 py-3 text-xs font-medium text-[var(--amber)]"
                >
                  {tSettings('cloudOfflineResetNotice')}
                </p>
              ) : null}

              <p className="min-w-0 break-words text-xs text-[var(--mut)]">
                {tSettings('resetStep1Hint')}
              </p>
              <Button
                variant="subtle-amber"
                onClick={() => void handleExportJson(true)}
                data-testid="settings-reset-export-btn"
                className="w-full"
              >
                <Download size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>{tSettings('resetExportFirstBtn')}</span>
              </Button>

              {resetExportSnapshotId ? (
                <p
                  data-testid="settings-reset-export-ready"
                  className="min-w-0 break-words text-xs font-medium text-[var(--acc-text)]"
                >
                  {tSettings('resetExportReady')}
                </p>
              ) : null}

              <label className="flex flex-col gap-1.5 text-xs font-medium text-[var(--mut)]">
                <span>{tSettings('resetConfirmLabel')}</span>
                <input
                  type="text"
                  value={resetWord}
                  onChange={(e) => setResetWord(e.target.value)}
                  placeholder={tSettings('resetConfirmPlaceholder')}
                  data-testid="settings-reset-word-input"
                  className={INPUT_CLS}
                />
              </label>

              {resetError ? (
                <p className="min-w-0 break-words text-xs font-medium text-[var(--amber)]">
                  {resetError}
                </p>
              ) : null}

              <Button
                variant="amber"
                disabled={!canSubmitReset}
                onClick={() => void handleResetAll()}
                data-testid="settings-reset-confirm-btn"
                className="w-full"
              >
                {tSettings('resetActionBtn')}
              </Button>
            </div>
          </Card>

          {/* 6. About */}
          <Card className="space-y-3 p-5">
            <SectionHeading icon={Info} title={tSettings('aboutSection')} />
            <p className="min-w-0 break-words text-xs text-[var(--mut)]">
              {tApp('principleBody')}
            </p>
            <div className="flex flex-wrap gap-3 text-xs text-[var(--dim)]">
              <Badge>
                <span>{tApp('versionLabel')}:</span>
                <span className="num-iso font-semibold text-[var(--txt)]">
                  {APP_VERSION}
                </span>
              </Badge>
              <Badge>
                <span>{tApp('schemaLabel')}:</span>
                <span className="num-iso font-semibold text-[var(--txt)]">
                  {CURRENT_SCHEMA_VERSION}
                </span>
              </Badge>
            </div>

            {ota.status !== 'unsupported' ? (
              <div
                data-testid="settings-ota-section"
                className="space-y-2.5 border-t border-[var(--line)] pt-3"
              >
                <p className="text-xs font-medium text-[var(--mut)]">
                  {tSettings('otaSectionLabel')}
                </p>

                {ota.status === 'ready_to_apply' ? (
                  <div className="space-y-2">
                    <Button
                      variant="outline-accent"
                      size="sm"
                      disabled={!canApplyNow || busyApplyOta}
                      onClick={() => void handleApplyPendingOta()}
                      data-testid="settings-ota-apply-btn"
                      className="w-full"
                    >
                      <Download
                        size={15}
                        strokeWidth={1.75}
                        aria-hidden="true"
                        className="shrink-0"
                      />
                      <span className="min-w-0 break-words tabular-nums">
                        {tSettings('otaApplyNowBtn', {
                          version: `v${ota.version}`,
                        })}
                      </span>
                    </Button>
                    {!canApplyNow ? (
                      <p
                        role="status"
                        data-testid="settings-ota-active-guard-hint"
                        className="min-w-0 break-words rounded-xl bg-[var(--amber-soft)] px-3 py-2 text-xs font-medium text-[var(--amber)]"
                      >
                        {tSettings('otaActiveTaskHint')}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {ota.status === 'native_apk_required' ? (
                  <div className="space-y-2 rounded-xl bg-[var(--amber-soft)] p-3">
                    <p className="min-w-0 break-words text-xs font-medium tabular-nums text-[var(--amber)]">
                      {tSettings('otaNativeRequiredNotice', {
                        version: `v${ota.version}`,
                        minNative: `v${ota.minNativeVersion}`,
                      })}
                    </p>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void openExternalUrl(ota.apkUrl)}
                      data-testid="settings-ota-download-apk-btn"
                      className="w-full"
                    >
                      <span>{tSettings('otaDownloadApkBtn')}</span>
                      <ArrowUpRight
                        size={15}
                        strokeWidth={1.75}
                        aria-hidden="true"
                        className="shrink-0 rtl:-scale-x-100"
                      />
                    </Button>
                  </div>
                ) : null}

                {ota.status === 'up_to_date' ? (
                  <p
                    role="status"
                    className="min-w-0 break-words text-xs text-[var(--acc-text)]"
                  >
                    {tSettings('otaUpToDate')}
                  </p>
                ) : null}

                {ota.status === 'offline' ? (
                  <p
                    role="status"
                    className="min-w-0 break-words text-xs text-[var(--amber)]"
                  >
                    {tSettings('otaOfflineNotice')}
                  </p>
                ) : null}

                {ota.status === 'error' ? (
                  <p
                    role="status"
                    className="min-w-0 break-words text-xs text-[var(--amber)]"
                  >
                    {tSettings('otaErrorNotice')}
                  </p>
                ) : null}

                <Button
                  variant="ghost"
                  size="sm"
                  disabled={ota.status === 'checking' || busyApplyOta}
                  onClick={() => void checkForUpdates(true)}
                  data-testid="settings-ota-check-btn"
                  className="w-full border border-[var(--line)] text-[var(--txt)] hover:bg-[var(--card2)]"
                >
                  <RefreshCw
                    size={15}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className={cn(
                      'shrink-0',
                      ota.status === 'checking' && 'motion-safe:animate-spin',
                    )}
                  />
                  <span>
                    {ota.status === 'checking'
                      ? tSettings('otaChecking')
                      : tSettings('otaCheckBtn')}
                  </span>
                </Button>
              </div>
            ) : null}
          </Card>
        </div>
      </div>
    </div>
  );
}