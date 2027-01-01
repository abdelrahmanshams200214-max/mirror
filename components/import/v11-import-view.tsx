'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { MAX_IMPORT_BYTES } from '@/lib/data/constants';
import {
  formatByteSize,
  formatLatinNumber,
} from '@/lib/i18n/format';
import {
  findDuplicateImportSnapshot,
  parseV11Json,
  type V11ParseFailure,
  type V11ParseSuccess,
} from '@/lib/import/v11-parser';
import {
  executeV11Import,
  formatMigrationReportMarkdown,
  verifyV11Migration,
  type ExecuteV11ImportResult,
  type V11VerificationReport,
} from '@/lib/import/v11-verify';

export function V11ImportView() {
  const t = useTranslations('v11Import');
  const { db, locale, state, isOffline, auth, sync, refresh } = useMirrorData();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [busyAnalyze, setBusyAnalyze] = useState(false);
  const [busyExecute, setBusyExecute] = useState(false);
  const [rawText, setRawText] = useState<string | null>(null);
  const [parsed, setParsed] = useState<V11ParseSuccess | null>(null);
  const [verification, setVerification] =
    useState<V11VerificationReport | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDuplicate, setIsDuplicate] = useState(false);
  const [mode, setMode] = useState<'replace' | 'merge'>('replace');
  const [confirmed, setConfirmed] = useState(false);
  const [execResult, setExecResult] = useState<ExecuteV11ImportResult | null>(
    null,
  );

  const isAuthenticated =
    auth.status === 'authenticated' && Boolean(auth.user);
  const cloudOfflineBlocked = isAuthenticated && isOffline;

  function formatParseError(err: V11ParseFailure): string {
    const path = err.firstInvalidPath || 'root';
    const detail = err.errorDetail || '';
    switch (err.errorCode) {
      case 'file_too_large':
        return t('errors.file_too_large');
      case 'invalid_json':
        return t('errors.invalid_json');
      case 'unsafe_key':
        return t('errors.unsafe_key', { path });
      case 'future_version':
        return t('errors.future_version', { path });
      case 'unsupported_version':
        return t('errors.unsupported_version', { path });
      case 'duplicate_id':
        return t('errors.duplicate_id', { path });
      case 'missing_reference':
        return t('errors.missing_reference', { path });
      case 'too_many_rows':
        return t('errors.too_many_rows');
      case 'overlapping_periods':
        return t('errors.overlapping_periods', {
          path,
          detail: err.overlappingPeriods
            ? err.overlappingPeriods.join(' / ')
            : detail,
        });
      case 'unknown_duration_unit':
        return t('errors.unknown_duration_unit', { path, detail });
      case 'invalid_week_snapshot_key':
        return t('errors.invalid_week_snapshot_key', { path });
      case 'invalid_goal_hierarchy':
        return t('errors.invalid_goal_hierarchy', { path });
      case 'measure_unit_mismatch':
        return t('errors.measure_unit_mismatch', { path });
      default:
        return t('errors.invalid_field', { path });
    }
  }

  async function handleFileSelected(file: File | null) {
    setErrorMessage(null);
    setParsed(null);
    setVerification(null);
    setRawText(null);
    setIsDuplicate(false);
    setConfirmed(false);
    setExecResult(null);

    if (!file) return;

    if (file.size > MAX_IMPORT_BYTES) {
      setErrorMessage(t('errors.file_too_large'));
      return;
    }

    setBusyAnalyze(true);
    try {
      const text = await file.text();
      const userId = auth.user?.id;
      const parseRes = await parseV11Json(text, { userId });

      if (!parseRes.ok) {
        setErrorMessage(formatParseError(parseRes));
        return;
      }

      const verifyRes = await verifyV11Migration(parseRes, {
        rawText: text,
        userId,
      });

      const existingSnaps = state?.exportSnapshots ?? [];
      const dup = findDuplicateImportSnapshot(
        existingSnaps,
        parseRes.fingerprint,
      );

      setRawText(text);
      setParsed(parseRes);
      setVerification(verifyRes);
      setIsDuplicate(Boolean(dup));
    } catch {
      setErrorMessage(t('errors.invalid_json'));
    } finally {
      setBusyAnalyze(false);
    }
  }

  async function handleExecute() {
    if (!rawText || !parsed || !verification || !verification.canProceed) {
      return;
    }
    if (isDuplicate || !confirmed || cloudOfflineBlocked) return;

    setBusyExecute(true);
    setErrorMessage(null);
    try {
      const transport =
        isAuthenticated && !isOffline ? sync.getTransport() : null;
      const result = await executeV11Import(db, rawText, parsed, mode, {
        userId: auth.user?.id,
        transport,
      });

      if (!result.ok) {
        if (result.errorCode === 'duplicate_import') {
          setIsDuplicate(true);
          setErrorMessage(t('errors.duplicate_import'));
        } else if (result.errorCode === 'verification_blocked') {
          setErrorMessage(t('errors.verification_blocked'));
        } else if (result.errorCode === 'cloud_import_error') {
          setErrorMessage(t('errors.cloud_import_error'));
        } else {
          setErrorMessage(t('errors.local_import_error'));
        }
        setVerification(result.verification);
        return;
      }

      if (result.syncedToCloud) {
        await sync.pullFullFromCloud();
      }
      await refresh();

      setExecResult(result);
      setVerification(result.verification);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } catch {
      setErrorMessage(t('errors.local_import_error'));
    } finally {
      setBusyExecute(false);
    }
  }

  function handleDownloadReport() {
    if (!parsed || !verification) return;
    const md =
      execResult?.reportMarkdown ??
      formatMigrationReportMarkdown(parsed, verification, { mode });
    const filename =
      execResult?.reportFilename ?? 'mirror-migration-report.md';

    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  const hasWarnings =
    Boolean(parsed) &&
    ((parsed?.orphanedNotesPromoted.length ?? 0) > 0 ||
      (parsed?.computedSnapshotDeductions.length ?? 0) > 0 ||
      (parsed?.stuckTimers.length ?? 0) > 0 ||
      (parsed?.carriedActionNames.length ?? 0) > 0 ||
      (parsed?.skippedItems.length ?? 0) > 0);

  const canRunImport =
    Boolean(parsed) &&
    Boolean(verification?.canProceed) &&
    !isDuplicate &&
    confirmed &&
    !busyExecute &&
    !cloudOfflineBlocked &&
    !execResult?.ok;

  return (
    <div className="space-y-6" data-testid="v11-import-screen">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold text-[var(--txt)]">
            {t('title')}
          </h1>
          <p className="text-sm text-[var(--mut)]">{t('subtitle')}</p>
        </div>
        <Link
          href={`/${locale}/today`}
          className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] px-4 text-sm font-medium text-[var(--txt)] hover:border-[var(--mut)]"
        >
          {t('backToToday')}
        </Link>
      </header>

      {/* Step 1: File picker */}
      <section className="space-y-3 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-5">
        <h2 className="text-sm font-semibold text-[var(--txt)]">
          {t('step1Title')}
        </h2>
        <p className="text-xs text-[var(--mut)]">{t('fileHint')}</p>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex min-h-12 cursor-pointer items-center justify-center rounded-xl bg-[var(--acc)] px-5 py-3 text-sm font-semibold text-[var(--acc-fg)] hover:opacity-90">
            <span>{t('chooseFileBtn')}</span>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              data-testid="v11-import-file-input"
              onChange={(e) =>
                void handleFileSelected(e.target.files?.[0] ?? null)
              }
              className="sr-only"
            />
          </label>
        </div>

        {busyAnalyze ? (
          <p role="status" className="text-xs text-[var(--mut)]">
            {t('analyzing')}
          </p>
        ) : null}

        {errorMessage ? (
          <div
            role="alert"
            data-testid="v11-import-error"
            className="rounded-xl border border-[var(--amber)] bg-[var(--card2)] px-4 py-3 text-sm text-[var(--amber)]"
          >
            {errorMessage}
          </div>
        ) : null}
      </section>

      {/* Step 2: Preview & 6-Level Verification */}
      {parsed && verification ? (
        <div className="space-y-5">
          {isDuplicate && !execResult?.ok ? (
            <section
              role="alert"
              data-testid="v11-import-duplicate-banner"
              className="space-y-1.5 rounded-2xl border border-[var(--amber)] bg-[var(--card)] p-5"
            >
              <h2 className="text-sm font-semibold text-[var(--amber)]">
                {t('duplicateTitle')}
              </h2>
              <p className="tabular-nums text-xs text-[var(--mut)]">
                {t('duplicateBody', { fingerprint: parsed.fingerprint })}
              </p>
            </section>
          ) : null}

          <section
            data-testid="v11-import-preview"
            className="space-y-4 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-5"
          >
            <h2 className="text-sm font-semibold text-[var(--txt)]">
              {t('previewTitle')}
            </h2>

            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div className="rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3">
                <span className="text-[var(--mut)]">
                  {t('sourceVersionLabel')}{' '}
                </span>
                <span className="num-iso font-semibold text-[var(--txt)]">
                  {formatLatinNumber(parsed.sourceVersion, 0)}
                </span>
              </div>
              <div className="rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3">
                <span className="text-[var(--mut)]">
                  {t('fileSizeLabel')}{' '}
                </span>
                <span className="num-iso font-semibold text-[var(--txt)]">
                  {formatByteSize(parsed.byteSize)}
                </span>
              </div>
              <div className="rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3">
                <span className="text-[var(--mut)]">
                  {t('dateRangeLabel')}{' '}
                </span>
                <span className="num-iso font-semibold text-[var(--txt)]">
                  {parsed.preview.firstLogDate && parsed.preview.lastLogDate
                    ? `${parsed.preview.firstLogDate} — ${parsed.preview.lastLogDate}`
                    : t('noLogsInFile')}
                </span>
              </div>
              <div className="rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3">
                <span className="text-[var(--mut)]">
                  {t('totalRowsLabel')}{' '}
                </span>
                <span className="num-iso font-semibold text-[var(--txt)]">
                  {formatLatinNumber(parsed.preview.totalRows, 0)}
                </span>
              </div>
            </div>

            {parsed.preview.lastWeekSnapshot ? (
              <p className="text-xs text-[var(--mut)]">
                {t('lastWeekSnapLabel')}{' '}
                <span className="num-iso font-medium text-[var(--txt)]">
                  {parsed.preview.lastWeekSnapshot}
                </span>
              </p>
            ) : null}

            <p className="break-all text-xs text-[var(--dim)]">
              {t('fingerprintLabel')}{' '}
              <span className="num-iso text-[var(--mut)]">
                {parsed.fingerprint}
              </span>
            </p>

            {/* Counts grid */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {(
                [
                  ['periods', parsed.preview.counts.periods],
                  ['goals', parsed.preview.counts.goals],
                  ['stageItems', parsed.preview.counts.stage_items],
                  ['actions', parsed.preview.counts.actions],
                  ['logsAll', parsed.preview.counts.logs_all],
                  ['dayMarks', parsed.preview.counts.day_marks],
                  ['notes', parsed.preview.notesCount],
                  ['negatives', parsed.preview.counts.negative_habits],
                  ['weekSnaps', parsed.preview.counts.week_snapshots],
                  ['templates', parsed.preview.counts.templates],
                ] as const
              ).map(([key, count]) => (
                <div
                  key={key}
                  className="rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 py-2.5 text-center"
                >
                  <p className="num-iso text-base font-semibold text-[var(--txt)]">
                    {formatLatinNumber(count, 0)}
                  </p>
                  <p className="text-xs text-[var(--mut)]">
                    {t(`counts.${key}`)}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Documented warnings & notices */}
          {hasWarnings ? (
            <section
              data-testid="v11-import-warnings"
              className="space-y-2 rounded-2xl border border-[var(--amber)] bg-[var(--card)] p-5 text-xs"
            >
              <h2 className="text-sm font-semibold text-[var(--amber)]">
                {t('warningsTitle')}
              </h2>
              <ul className="space-y-1.5 text-[var(--txt)]">
                {parsed.orphanedNotesPromoted.length > 0 ? (
                  <li className="tabular-nums">
                    {t('orphanedNotesNotice', {
                      count: formatLatinNumber(
                        parsed.orphanedNotesPromoted.length,
                        0,
                      ),
                      dates: parsed.orphanedNotesPromoted.join(' · '),
                    })}
                  </li>
                ) : null}
                {parsed.computedSnapshotDeductions.length > 0 ? (
                  <li className="tabular-nums">
                    {t('computedDeductionsNotice', {
                      count: formatLatinNumber(
                        parsed.computedSnapshotDeductions.length,
                        0,
                      ),
                      weeks: parsed.computedSnapshotDeductions
                        .map((w) => w.weekStart)
                        .join(' · '),
                    })}
                  </li>
                ) : null}
                {parsed.stuckTimers.length > 0 ? (
                  <li className="tabular-nums">
                    {t('stuckTimersNotice', {
                      items: parsed.stuckTimers
                        .map((st) => `${st.actionName} (${st.unit})`)
                        .join(' · '),
                    })}
                  </li>
                ) : null}
                {parsed.carriedActionNames.length > 0 ? (
                  <li>
                    {t('carriedActionsNotice', {
                      names: parsed.carriedActionNames.join(' · '),
                    })}
                  </li>
                ) : null}
                {parsed.skippedItems.length > 0 ? (
                  <li className="tabular-nums">
                    {t('skippedItemsNotice', {
                      count: formatLatinNumber(parsed.skippedItems.length, 0),
                    })}
                  </li>
                ) : null}
              </ul>
            </section>
          ) : null}

          {/* 6-Level Verification Matrix */}
          <section
            data-testid="v11-import-verification"
            className="space-y-4 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--txt)]">
                {t('levelsTitle')}
              </h2>
              <button
                type="button"
                onClick={handleDownloadReport}
                data-testid="v11-import-download-report-btn"
                className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 text-xs font-medium text-[var(--txt)] hover:border-[var(--mut)]"
              >
                {t('downloadReportBtn')}
              </button>
            </div>

            {/* Level 1 */}
            <div className="rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--txt)]">
                  {t('level1Title')}
                </p>
                <span
                  data-testid="v11-level1-status"
                  className={
                    verification.level1Counts.passed
                      ? 'rounded-lg bg-[var(--acc)] px-2.5 py-0.5 text-xs font-semibold text-[var(--acc-fg)]'
                      : 'rounded-lg bg-[var(--amber)] px-2.5 py-0.5 text-xs font-semibold text-[var(--amber-fg)]'
                  }
                >
                  {verification.level1Counts.passed
                    ? t('levelStatusOk')
                    : t('levelStatusBlocked')}
                </span>
              </div>
            </div>

            {/* Level 2 (Raw Totals Stop Gate) */}
            <div className="space-y-2.5 rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--txt)]">
                  {t('level2Title')}
                </p>
                <span
                  data-testid="v11-level2-status"
                  className={
                    verification.level2RawTotals.passed
                      ? 'rounded-lg bg-[var(--acc)] px-2.5 py-0.5 text-xs font-semibold text-[var(--acc-fg)]'
                      : 'rounded-lg bg-[var(--amber)] px-2.5 py-0.5 text-xs font-semibold text-[var(--amber-fg)]'
                  }
                >
                  {verification.level2RawTotals.passed
                    ? t('levelStatusOk')
                    : t('levelStatusBlocked')}
                </span>
              </div>
              <p className="tabular-nums text-xs text-[var(--mut)]">
                {t('level2Summary', {
                  count: formatLatinNumber(
                    verification.level2RawTotals.rows.length,
                    0,
                  ),
                  diffs: formatLatinNumber(
                    verification.level2RawTotals.blockingFailures.length,
                    0,
                  ),
                })}
              </p>

              {!verification.level2RawTotals.passed ? (
                <p className="text-xs text-[var(--amber)]">
                  {t('level2BlockedDetail', {
                    details: verification.level2RawTotals.blockingFailures
                      .map((f) => `${f.actionName} (${formatLatinNumber(f.diff, 4)})`)
                      .join(' · '),
                  })}
                </p>
              ) : null}

              {verification.level2RawTotals.rows.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs">
                    <thead>
                      <tr className="border-b border-[var(--line)] text-[var(--mut)]">
                        <th className="py-1.5 pe-3 text-start">{t('colAction')}</th>
                        <th className="py-1.5 pe-3 text-start">{t('colUnit')}</th>
                        <th className="py-1.5 pe-3 text-start">{t('colFactor')}</th>
                        <th className="py-1.5 pe-3 text-start">{t('colSourceQty')}</th>
                        <th className="py-1.5 pe-3 text-start">{t('colCanonicalQty')}</th>
                        <th className="py-1.5 text-start">{t('colDiff')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {verification.level2RawTotals.rows.map((row) => (
                        <tr
                          key={row.actionId}
                          className="border-b border-[var(--line)]/50 text-[var(--txt)]"
                        >
                          <td className="py-1.5 pe-3 font-medium">
                            {row.actionName}
                          </td>
                          <td className="py-1.5 pe-3 text-[var(--mut)]">
                            {row.unit}
                          </td>
                          <td className="num-iso py-1.5 pe-3">
                            {formatLatinNumber(row.durationFactor, 0)}
                          </td>
                          <td className="num-iso py-1.5 pe-3">
                            {formatLatinNumber(row.sourceRawTotal, 4)}
                          </td>
                          <td className="num-iso py-1.5 pe-3">
                            {formatLatinNumber(row.targetCanonicalTotal, 4)}
                          </td>
                          <td className="num-iso py-1.5">
                            {formatLatinNumber(row.diff, 4)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>

            {/* Level 3 (10-Day Audit Sample) */}
            <div className="space-y-2 rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3.5">
              <p className="text-xs font-semibold text-[var(--txt)]">
                {t('level3Title')}
              </p>
              {verification.level3AuditSample.rows.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs">
                    <thead>
                      <tr className="border-b border-[var(--line)] text-[var(--mut)]">
                        <th className="py-1.5 pe-3 text-start">{t('colDate')}</th>
                        <th className="py-1.5 pe-3 text-start">{t('colAction')}</th>
                        <th className="py-1.5 pe-3 text-start">{t('colSourceQty')}</th>
                        <th className="py-1.5 pe-3 text-start">{t('colCanonicalQty')}</th>
                        <th className="py-1.5 text-start">{t('colSourceKind')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {verification.level3AuditSample.rows.map((row, idx) => (
                        <tr
                          key={`${row.date}-${row.actionName}-${idx}`}
                          className="border-b border-[var(--line)]/50 text-[var(--txt)]"
                        >
                          <td className="num-iso py-1.5 pe-3">{row.date}</td>
                          <td className="py-1.5 pe-3">{row.actionName}</td>
                          <td className="tabular-nums py-1.5 pe-3">
                            {`${formatLatinNumber(row.sourceQty, 4)} ${row.unit}`}
                          </td>
                          <td className="num-iso py-1.5 pe-3">
                            {formatLatinNumber(row.canonicalQty, 4)}
                          </td>
                          <td className="py-1.5 text-[var(--mut)]">
                            {row.source}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-[var(--dim)]">{t('noLogsInFile')}</p>
              )}
            </div>

            {/* Level 4 (lib/calc check) */}
            <div className="space-y-1 rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--txt)]">
                  {t('level4Title')}
                </p>
                <span
                  data-testid="v11-level4-status"
                  className={
                    verification.level4CalcCheck.passed
                      ? 'rounded-lg bg-[var(--acc)] px-2.5 py-0.5 text-xs font-semibold text-[var(--acc-fg)]'
                      : 'rounded-lg bg-[var(--amber)] px-2.5 py-0.5 text-xs font-semibold text-[var(--amber-fg)]'
                  }
                >
                  {verification.level4CalcCheck.passed
                    ? t('levelStatusOk')
                    : t('levelStatusBlocked')}
                </span>
              </div>
              <p className="tabular-nums text-xs text-[var(--mut)]">
                {t('level4Summary', {
                  goals: formatLatinNumber(
                    verification.level4CalcCheck.goalsChecked,
                    0,
                  ),
                  weeks: formatLatinNumber(
                    verification.level4CalcCheck.weeksChecked,
                    0,
                  ),
                })}
              </p>
            </div>

            {/* Level 5 (Expected differences) */}
            <div className="space-y-2 rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3.5">
              <p className="text-xs font-semibold text-[var(--txt)]">
                {t('level5Title')}
              </p>
              <ul className="space-y-1 text-xs text-[var(--mut)]">
                {verification.level5ExpectedDiffs.rows.map((diffRow) => (
                  <li
                    key={diffRow.code}
                    className="flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="text-[var(--txt)]">
                      {t(`expectedDiffLabels.${diffRow.code}`)}
                    </span>
                    <span className="num-iso text-[var(--dim)]">
                      {formatLatinNumber(diffRow.affectedCount, 0)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Level 6 (Determinism) */}
            <div className="space-y-1 rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--txt)]">
                  {t('level6Title')}
                </p>
                <span
                  data-testid="v11-level6-status"
                  className={
                    verification.level6Determinism.passed
                      ? 'rounded-lg bg-[var(--acc)] px-2.5 py-0.5 text-xs font-semibold text-[var(--acc-fg)]'
                      : 'rounded-lg bg-[var(--amber)] px-2.5 py-0.5 text-xs font-semibold text-[var(--amber-fg)]'
                  }
                >
                  {verification.level6Determinism.passed
                    ? t('levelStatusOk')
                    : t('levelStatusBlocked')}
                </span>
              </div>
              {verification.level6Determinism.run1Sha256 ? (
                <p className="tabular-nums text-xs text-[var(--mut)]">
                  {t('level6Summary', {
                    hash: verification.level6Determinism.run1Sha256.slice(0, 16),
                  })}
                </p>
              ) : null}
            </div>
          </section>

          {/* Step 3: Mode selection, confirmation & execution */}
          {execResult?.ok ? (
            <section
              role="status"
              data-testid="v11-import-success"
              className="space-y-4 rounded-2xl border border-[var(--acc)] bg-[var(--card)] p-5"
            >
              <h2 className="text-base font-semibold text-[var(--acc)]">
                {t('successTitle')}
              </h2>
              <p className="text-sm text-[var(--mut)]">
                {execResult.syncedToCloud
                  ? t('successCloudBody')
                  : t('successLocalBody')}
              </p>
              <div className="flex flex-wrap gap-3">
                <Link
                  href={`/${locale}/today`}
                  data-testid="v11-import-open-today-link"
                  className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--acc)] px-5 text-sm font-semibold text-[var(--acc-fg)]"
                >
                  {t('openTodayBtn')}
                </Link>
                <Link
                  href={`/${locale}/goals`}
                  data-testid="v11-import-open-goals-link"
                  className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-5 text-sm font-medium text-[var(--txt)] hover:border-[var(--mut)]"
                >
                  {t('openGoalsBtn')}
                </Link>
              </div>
            </section>
          ) : (
            <section className="space-y-4 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-5">
              <h2 className="text-sm font-semibold text-[var(--txt)]">
                {t('modeTitle')}
              </h2>

              {cloudOfflineBlocked ? (
                <p className="rounded-xl border border-[var(--amber)] bg-[var(--card2)] px-4 py-3 text-xs text-[var(--amber)]">
                  {t('cloudOfflineNotice')}
                </p>
              ) : null}

              <fieldset className="space-y-2.5">
                <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 py-2.5 text-sm text-[var(--txt)]">
                  <input
                    type="radio"
                    name="v11-import-mode"
                    value="replace"
                    checked={mode === 'replace'}
                    onChange={() => setMode('replace')}
                    data-testid="v11-import-mode-replace"
                    className="h-5 w-5 accent-[var(--acc)]"
                  />
                  <span>{t('modeReplace')}</span>
                </label>

                <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 py-2.5 text-sm text-[var(--txt)]">
                  <input
                    type="radio"
                    name="v11-import-mode"
                    value="merge"
                    checked={mode === 'merge'}
                    onChange={() => setMode('merge')}
                    data-testid="v11-import-mode-merge"
                    className="h-5 w-5 accent-[var(--acc)]"
                  />
                  <span>{t('modeMerge')}</span>
                </label>
              </fieldset>

              <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 py-2.5 text-sm text-[var(--txt)]">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  data-testid="v11-import-confirm-checkbox"
                  className="h-5 w-5 accent-[var(--acc)]"
                />
                <span>{t('confirmCheckbox')}</span>
              </label>

              <button
                type="button"
                disabled={!canRunImport}
                onClick={() => void handleExecute()}
                data-testid="v11-import-execute-btn"
                className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[var(--acc)] px-5 py-3 text-sm font-semibold text-[var(--acc-fg)] hover:opacity-90 disabled:opacity-40"
              >
                {busyExecute ? t('executing') : t('executeBtn')}
              </button>
            </section>
          )}
        </div>
      ) : null}
    </div>
  );
}
