import { Calc } from '@/lib/calc';
import {
  localDateInTimezone,
  r4,
  weekStartOf,
  type CalcContext,
  type ISODate,
} from '@/lib/calc/date';
import {
  ALL_PUBLIC_TABLES,
  CURRENT_SCHEMA_VERSION,
} from '@/lib/data/constants';
import {
  computeCanonicalSha256,
  countBackupRecords,
  type BackupTablesPayload,
} from '@/lib/data/export-import';
import {
  generateUuid,
  resolveActiveUserId,
  resolveNowIso,
} from '@/lib/data/repositories/base';
import { buildSnapshotRpcPayloadFromTables } from '@/lib/db/cloud-upload';
import {
  getEntityTable,
  type MirrorDatabase,
} from '@/lib/db/schema';
import type { MirrorSyncEngine } from '@/lib/db/sync';
import type { SyncTransport } from '@/lib/db/sync-transport';
import type {
  ExportSnapshotRow,
  LogRow,
  PublicTableName,
} from '@/lib/supabase/types';
import {
  createDeterministicIdGenerator,
  findDuplicateImportSnapshot,
  parseV11Json,
  type V11ParseSuccess,
  type V11SourceActionSummary,
} from './v11-parser';

export interface Level1CountCheckRow {
  key: string;
  sourceCount: number;
  targetCount: number;
  diff: number;
  ok: boolean;
}

export interface Level1CountsResult {
  passed: boolean;
  rows: Level1CountCheckRow[];
}

export interface Level2ActionTotalRow {
  actionId: string;
  actionName: string;
  measureType: string;
  unit: string;
  durationFactor: number;
  sourceRowCount: number;
  targetRowCount: number;
  sourceRawTotal: number;
  expectedCanonicalTotal: number;
  targetCanonicalTotal: number;
  diff: number;
  ok: boolean;
}

export interface Level2RawTotalsResult {
  passed: boolean;
  rows: Level2ActionTotalRow[];
  blockingFailures: Level2ActionTotalRow[];
}

export interface Level3AuditSampleRow {
  date: ISODate;
  actionName: string;
  sourceQty: number;
  canonicalQty: number;
  unit: string;
  source: string;
  kind: string;
}

export interface Level3AuditSampleResult {
  rows: Level3AuditSampleRow[];
}

export interface Level4CalcCheckResult {
  passed: boolean;
  goalsChecked: number;
  weeksChecked: number;
  hasNaN: boolean;
  goalSummaries: Array<{
    goalId: string;
    goalName: string;
    pct: number | null;
    achieved: number;
    total: number;
    status: string;
  }>;
  weekSummaries: Array<{
    weekStart: ISODate;
    earned: number;
    deduction: number;
    net: number;
    target: number;
    pct: number;
  }>;
}

export interface Level5ExpectedDiffRow {
  code:
    | 'duration_seconds'
    | 'goal_week_snapshots'
    | 'historical_week_days'
    | 'computed_week_deductions'
    | 'orphaned_notes_promoted'
    | 'skipped_legacy_items';
  affectedCount: number;
  details: string;
}

export interface Level5ExpectedDiffsResult {
  rows: Level5ExpectedDiffRow[];
}

export interface Level6DeterminismResult {
  checked: boolean;
  passed: boolean;
  run1Sha256: string | null;
  run2Sha256: string | null;
  rowDiffCount: number;
}

export interface V11VerificationReport {
  canProceed: boolean;
  level1Counts: Level1CountsResult;
  level2RawTotals: Level2RawTotalsResult;
  level3AuditSample: Level3AuditSampleResult;
  level4CalcCheck: Level4CalcCheckResult;
  level5ExpectedDiffs: Level5ExpectedDiffsResult;
  level6Determinism: Level6DeterminismResult;
}

export interface ExecuteV11ImportResult {
  ok: boolean;
  errorCode?:
    | 'duplicate_import'
    | 'verification_blocked'
    | 'cloud_import_error'
    | 'local_import_error';
  errorDetail?: string;
  existingSnapshotId?: string;
  mode: 'replace' | 'merge';
  syncedToCloud: boolean;
  preImportSnapshotId?: string;
  importSnapshotId?: string;
  verification: V11VerificationReport;
  reportMarkdown: string;
  reportFilename: string;
}

/**
 * Pure ledger day-total evaluator on raw source rows (`§3.4`, `§4.6 Level 2`)
 * before multiplying by the canonical duration factor.
 */
function computeSourceActionRawDayTotals(
  action: V11SourceActionSummary,
): Map<ISODate, number> {
  const byDate = new Map<
    ISODate,
    V11SourceActionSummary['sourceRows'][number][]
  >();
  for (const row of action.sourceRows) {
    if (row.voided) continue;
    const list = byDate.get(row.date) ?? [];
    list.push(row);
    byDate.set(row.date, list);
  }

  const compareRecency = (
    a: V11SourceActionSummary['sourceRows'][number],
    b: V11SourceActionSummary['sourceRows'][number],
  ): number => {
    if (a.loggedAtIso !== b.loggedAtIso) {
      return a.loggedAtIso < b.loggedAtIso ? -1 : 1;
    }
    if (a.seq !== b.seq) return a.seq - b.seq;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  };

  const totals = new Map<ISODate, number>();

  for (const [date, live] of byDate.entries()) {
    let latestDayCorr: V11SourceActionSummary['sourceRows'][number] | null =
      null;
    for (const row of live) {
      if (row.kind === 'correction' && row.scope === 'day') {
        if (!latestDayCorr || compareRecency(latestDayCorr, row) < 0) {
          latestDayCorr = row;
        }
      }
    }
    if (latestDayCorr) {
      totals.set(date, r4(latestDayCorr.qty));
      continue;
    }

    const rowCorrs = live
      .filter((r) => r.kind === 'correction' && r.scope === 'row')
      .sort((a, b) => compareRecency(b, a));
    const corrById = new Map(rowCorrs.map((c) => [c.id, c]));

    const collectTargets = (
      root: V11SourceActionSummary['sourceRows'][number],
    ): string[] => {
      const seen = new Set<string>();
      const queue = [...root.supersedes];
      while (queue.length > 0) {
        const tid = queue.shift()!;
        if (seen.has(tid)) continue;
        seen.add(tid);
        const nested = corrById.get(tid);
        if (nested) {
          for (const n of nested.supersedes) {
            if (!seen.has(n)) queue.push(n);
          }
        }
      }
      return Array.from(seen);
    };

    const superseded = new Set<string>();
    const claimed = new Set<string>();
    let sum = 0;

    for (const corr of rowCorrs) {
      if (superseded.has(corr.id)) continue;
      const targets = collectTargets(corr);
      if (targets.some((t) => claimed.has(t))) continue;
      sum += corr.qty;
      for (const t of targets) {
        superseded.add(t);
        claimed.add(t);
      }
    }

    for (const row of live) {
      if (row.kind !== 'entry') continue;
      if (superseded.has(row.id)) continue;
      sum += row.qty;
    }

    totals.set(date, r4(sum));
  }

  return totals;
}

/**
 * Level 1 Verification: row counts across every table between source and target (`§4.6 Level 1`).
 */
export function runLevel1CountsCheck(
  parsed: V11ParseSuccess,
  targetTables: BackupTablesPayload = parsed.tables,
): Level1CountsResult {
  const c = parsed.preview.counts;
  const targetLogsLive = targetTables.logs.filter(
    (l) => !l.voided && l.deleted_at === null,
  ).length;
  const targetLogsVoided = targetTables.logs.filter((l) => l.voided).length;
  const targetLogsCorrections = targetTables.logs.filter(
    (l) => l.kind === 'correction',
  ).length;

  const pairs: Array<[string, number, number]> = [
    ['periods', c.periods, targetTables.periods.length],
    ['goals', c.goals, targetTables.goals.length],
    ['stage_items', c.stage_items, targetTables.stage_items.length],
    ['actions', c.actions, targetTables.actions.length],
    ['action_goal_links', c.action_goal_links, targetTables.action_goal_links.length],
    ['action_targets', c.action_targets, targetTables.action_targets.length],
    ['logs_all', c.logs_all, targetTables.logs.length],
    ['logs_live', c.logs_live, targetLogsLive],
    ['logs_voided', c.logs_voided, targetLogsVoided],
    ['logs_corrections', c.logs_corrections, targetLogsCorrections],
    ['week_targets', c.week_targets, targetTables.week_targets.length],
    ['week_snapshots', c.week_snapshots, targetTables.week_snapshots.length],
    ['goal_week_snapshots', c.goal_week_snapshots, targetTables.goal_week_snapshots.length],
    ['day_marks', c.day_marks, targetTables.day_marks.length],
    ['action_exceptions', c.action_exceptions, targetTables.action_exceptions.length],
    ['goal_links', c.goal_links, targetTables.goal_links.length],
    ['negative_habits', c.negative_habits, targetTables.negative_habits.length],
    ['negative_occurrences', c.negative_occurrences, targetTables.negative_occurrences.length],
    ['templates', c.templates, targetTables.templates.length],
    ['timer_sessions', c.timer_sessions, targetTables.timer_sessions.length],
    ['goal_changes', c.goal_changes, targetTables.goal_changes.length],
  ];

  const rows: Level1CountCheckRow[] = pairs.map(([key, src, tgt]) => ({
    key,
    sourceCount: src,
    targetCount: tgt,
    diff: tgt - src,
    ok: tgt === src,
  }));

  return {
    passed: rows.every((r) => r.ok),
    rows,
  };
}

/**
 * Level 2 Verification (MANDATORY STOP GATE):
 * For every action, verifies `sourceDayTotals × durationFactor === targetDayTotals` with ZERO difference (`diff === 0`)
 * AND matching total row counts (`§11.5`, `§4.6 Level 2`).
 */
export function runLevel2RawTotalsGate(
  parsed: V11ParseSuccess,
  targetLogs: readonly LogRow[] = parsed.tables.logs,
): Level2RawTotalsResult {
  const rows: Level2ActionTotalRow[] = [];

  for (const action of parsed.sourceActions) {
    const srcDayTotals = computeSourceActionRawDayTotals(action);
    let sourceRawSum = 0;
    let expectedCanonicalSum = 0;
    const allDates = new Set<ISODate>();

    for (const [date, rawDayQty] of srcDayTotals.entries()) {
      sourceRawSum += rawDayQty;
      expectedCanonicalSum += r4(rawDayQty * action.durationFactor);
      allDates.add(date);
    }

    let targetRowCount = 0;
    for (const log of targetLogs) {
      if (log.action_id === action.newId) {
        targetRowCount++;
        if (!log.voided && log.deleted_at === null) {
          allDates.add(log.log_date);
        }
      }
    }

    let targetCanonicalSum = 0;
    for (const date of allDates) {
      targetCanonicalSum += Calc.dayTotal(targetLogs, action.newId, date);
    }

    const sourceRawTotal = r4(sourceRawSum);
    const expectedCanonicalTotal = r4(expectedCanonicalSum);
    const targetCanonicalTotal = r4(targetCanonicalSum);
    const diff = r4(Math.abs(targetCanonicalTotal - expectedCanonicalTotal));
    const sourceRowCount = action.sourceRows.length;
    const ok = diff === 0 && sourceRowCount === targetRowCount;

    rows.push({
      actionId: action.newId,
      actionName: action.name,
      measureType: action.measureType,
      unit: action.unit,
      durationFactor: action.durationFactor,
      sourceRowCount,
      targetRowCount,
      sourceRawTotal,
      expectedCanonicalTotal,
      targetCanonicalTotal,
      diff,
      ok,
    });
  }

  const blockingFailures = rows.filter((r) => !r.ok);
  return {
    passed: blockingFailures.length === 0,
    rows,
    blockingFailures,
  };
}

/**
 * Level 3 Verification: 10-day human / CSV cross-check audit table (`§4.6 Level 3`).
 */
export function buildLevel3AuditSample(
  parsed: V11ParseSuccess,
  maxRows = 10,
): Level3AuditSampleResult {
  const candidates: Level3AuditSampleRow[] = [];

  for (const action of parsed.sourceActions) {
    for (const sr of action.sourceRows) {
      if (sr.voided) continue;
      candidates.push({
        date: sr.date,
        actionName: action.name,
        sourceQty: sr.qty,
        canonicalQty: r4(sr.qty * action.durationFactor),
        unit: action.unit,
        source: sr.source,
        kind: sr.kind,
      });
    }
  }

  candidates.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return a.actionName.localeCompare(b.actionName);
  });

  // Prefer up to `maxRows` distinct dates first so the sample spans up to 10 logged days
  const picked: Level3AuditSampleRow[] = [];
  const seenDates = new Set<ISODate>();

  for (const row of candidates) {
    if (picked.length >= maxRows) break;
    if (!seenDates.has(row.date)) {
      seenDates.add(row.date);
      picked.push(row);
    }
  }
  if (picked.length < maxRows) {
    for (const row of candidates) {
      if (picked.length >= maxRows) break;
      if (!picked.includes(row)) {
        picked.push(row);
      }
    }
  }

  return { rows: picked };
}

/**
 * Level 4 Verification: Runs `lib/calc` (`Calc.ratio.detail`, `Calc.ratio.goal`, `Calc.points.score`)
 * on the converted tables to verify zero `NaN` / `Infinity` across all derived figures (`§4.6 Level 4`).
 */
export function runLevel4CalcCheck(
  parsed: V11ParseSuccess,
  targetTables: BackupTablesPayload = parsed.tables,
  referenceToday?: ISODate,
): Level4CalcCheckResult {
  const profile = targetTables.profiles[0];
  const timezone = profile?.timezone ?? parsed.preview.timezone;
  const weekStart = profile?.week_start ?? parsed.preview.weekStart;
  const restWeekday = profile?.rest_weekday ?? null;
  const showRate = profile?.show_rate ?? true;

  const today: ISODate =
    referenceToday ??
    parsed.preview.lastLogDate ??
    localDateInTimezone(new Date(), timezone);

  const ctx: CalcContext = {
    today,
    timezone,
    weekStart,
    restWeekday,
    showRate,
    periods: targetTables.periods,
    goals: targetTables.goals,
    stages: targetTables.stage_items,
    actions: targetTables.actions,
    actionGoalLinks: targetTables.action_goal_links,
    actionTargets: targetTables.action_targets,
    logs: targetTables.logs,
    weekTargets: targetTables.week_targets,
    weekSnapshots: targetTables.week_snapshots,
    goalWeekSnapshots: targetTables.goal_week_snapshots,
    dayMarks: targetTables.day_marks,
    actionExceptions: targetTables.action_exceptions,
    negativeHabits: targetTables.negative_habits,
    negativeOccurrences: targetTables.negative_occurrences,
  };

  let hasNaN = false;
  const checkFinite = (n: number | null) => {
    if (n !== null && !Number.isFinite(n)) hasNaN = true;
  };

  const goalSummaries: Level4CalcCheckResult['goalSummaries'] = [];
  for (const goal of targetTables.goals) {
    if (goal.deleted_at !== null) continue;
    const detail = Calc.ratio.detail(ctx, goal);
    const pctNum = Calc.ratio.goal(ctx, goal);
    checkFinite(detail.achieved);
    checkFinite(detail.total);
    checkFinite(detail.remaining);
    checkFinite(detail.exactRatio);
    checkFinite(detail.pct);
    checkFinite(pctNum);

    goalSummaries.push({
      goalId: goal.id,
      goalName: goal.name,
      pct: detail.pct,
      achieved: detail.achieved,
      total: detail.total,
      status: detail.status,
    });
  }

  const candidateWeeks = new Set<ISODate>();
  candidateWeeks.add(weekStartOf(today, weekStart));
  for (const ws of targetTables.week_snapshots) {
    candidateWeeks.add(ws.week_start);
  }

  const weekSummaries: Level4CalcCheckResult['weekSummaries'] = [];
  for (const ws of Array.from(candidateWeeks).sort()) {
    const score = Calc.points.score(ctx, ws);
    checkFinite(score.earned);
    checkFinite(score.deduction);
    checkFinite(score.net);
    checkFinite(score.target);
    checkFinite(score.pct);
    checkFinite(score.excessDeduction);

    weekSummaries.push({
      weekStart: ws,
      earned: score.earned,
      deduction: score.deduction,
      net: score.net,
      target: score.target,
      pct: score.pct,
    });
  }

  return {
    passed: !hasNaN,
    goalsChecked: goalSummaries.length,
    weeksChecked: weekSummaries.length,
    hasNaN,
    goalSummaries,
    weekSummaries,
  };
}

/**
 * Level 5 Verification: Structured table of documented, expected differences (`§4.6 Level 5`).
 */
export function buildLevel5ExpectedDiffs(
  parsed: V11ParseSuccess,
): Level5ExpectedDiffsResult {
  const durationActionsCount = parsed.sourceActions.filter(
    (a) => a.measureType === 'duration',
  ).length;
  const rows: Level5ExpectedDiffRow[] = [
    {
      code: 'duration_seconds',
      affectedCount: durationActionsCount,
      details:
        durationActionsCount > 0
          ? 'Duration quantities stored in canonical seconds (hour x3600, minute x60); ratios & points unchanged.'
          : 'No duration actions in file.',
    },
    {
      code: 'goal_week_snapshots',
      affectedCount: parsed.tables.goal_week_snapshots.length,
      details:
        'Historical week goal totals preserved in goal_week_snapshots.',
    },
    {
      code: 'historical_week_days',
      affectedCount: parsed.tables.week_targets.length,
      details:
        'Imported historical week_targets store frozen quota & weight with null expected_days/available_days.',
    },
    {
      code: 'computed_week_deductions',
      affectedCount: parsed.computedSnapshotDeductions.length,
      details:
        parsed.computedSnapshotDeductions.length > 0
          ? parsed.computedSnapshotDeductions
              .map((d) => `${d.weekStart} (deduction=${d.deduction})`)
              .join(', ')
          : 'All week snapshots contained deduction & negatives.',
    },
    {
      code: 'orphaned_notes_promoted',
      affectedCount: parsed.orphanedNotesPromoted.length,
      details:
        parsed.orphanedNotesPromoted.length > 0
          ? `ADR-02 promoted dates: ${parsed.orphanedNotesPromoted.join(', ')}`
          : 'No orphaned day notes found.',
    },
    {
      code: 'skipped_legacy_items',
      affectedCount: parsed.skippedItems.length,
      details:
        parsed.skippedItems.length > 0
          ? parsed.skippedItems.map((s) => `${s.path} (${s.reason})`).join('; ')
          : 'No legacy fields skipped.',
    },
  ];

  return { rows };
}

/**
 * Level 6 Verification: Runs `parseV11Json` twice with identical deterministic ID generator
 * and timestamp, comparing canonical SHA-256 across all 23 tables (`§4.6 Level 6`).
 */
export async function runLevel6DeterminismCheck(
  rawText: string,
  options?: { userId?: string; nowIso?: string; fallbackToday?: ISODate },
): Promise<Level6DeterminismResult> {
  const fixedNowIso = options?.nowIso ?? '2026-01-01T00:00:00.000Z';
  const run1 = await parseV11Json(rawText, {
    userId: options?.userId,
    nowIso: fixedNowIso,
    fallbackToday: options?.fallbackToday,
    idGenerator: createDeterministicIdGenerator('level6-determinism'),
  });
  const run2 = await parseV11Json(rawText, {
    userId: options?.userId,
    nowIso: fixedNowIso,
    fallbackToday: options?.fallbackToday,
    idGenerator: createDeterministicIdGenerator('level6-determinism'),
  });

  if (!run1.ok || !run2.ok) {
    return {
      checked: true,
      passed: false,
      run1Sha256: null,
      run2Sha256: null,
      rowDiffCount: 1,
    };
  }

  const [sha1, sha2] = await Promise.all([
    computeCanonicalSha256(run1.tables),
    computeCanonicalSha256(run2.tables),
  ]);

  let rowDiffCount = 0;
  for (const name of ALL_PUBLIC_TABLES) {
    if (run1.tables[name].length !== run2.tables[name].length) {
      rowDiffCount += Math.abs(
        run1.tables[name].length - run2.tables[name].length,
      );
    }
  }
  if (sha1 !== sha2 && rowDiffCount === 0) {
    rowDiffCount = 1;
  }

  return {
    checked: true,
    passed: sha1 === sha2 && rowDiffCount === 0,
    run1Sha256: sha1,
    run2Sha256: sha2,
    rowDiffCount,
  };
}

/**
 * Runs the complete 6-level verification suite on a parsed `v10/v11` migration (`§4.6`).
 * Passing `rawText` also runs Level 6 determinism automatically.
 * Passing `overrideTables` enables testing Level 1/2/4 stop gates against tampered output.
 */
export async function verifyV11Migration(
  parsed: V11ParseSuccess,
  options?: {
    rawText?: string;
    overrideTables?: BackupTablesPayload;
    referenceToday?: ISODate;
    userId?: string;
  },
): Promise<V11VerificationReport> {
  const targetTables = options?.overrideTables ?? parsed.tables;

  const level1Counts = runLevel1CountsCheck(parsed, targetTables);
  const level2RawTotals = runLevel2RawTotalsGate(parsed, targetTables.logs);
  const level3AuditSample = buildLevel3AuditSample(parsed, 10);
  const level4CalcCheck = runLevel4CalcCheck(
    parsed,
    targetTables,
    options?.referenceToday,
  );
  const level5ExpectedDiffs = buildLevel5ExpectedDiffs(parsed);
  const level6Determinism: Level6DeterminismResult = options?.rawText
    ? await runLevel6DeterminismCheck(options.rawText, {
        userId: options.userId,
        fallbackToday: options.referenceToday,
      })
    : {
        checked: false,
        passed: true,
        run1Sha256: null,
        run2Sha256: null,
        rowDiffCount: 0,
      };

  const canProceed =
    level1Counts.passed &&
    level2RawTotals.passed &&
    level4CalcCheck.passed &&
    level6Determinism.passed;

  return {
    canProceed,
    level1Counts,
    level2RawTotals,
    level3AuditSample,
    level4CalcCheck,
    level5ExpectedDiffs,
    level6Determinism,
  };
}

/**
 * Formats the complete 5-section Migration Report in Markdown (`handoff §4.7`).
 */
export function formatMigrationReportMarkdown(
  parsed: V11ParseSuccess,
  verification: V11VerificationReport,
  meta?: {
    executedAt?: string;
    mode?: 'replace' | 'merge';
    importSnapshotId?: string;
    preImportSnapshotId?: string;
  },
): string {
  const lines: string[] = [];
  lines.push(`# Mirror v${parsed.sourceVersion} Migration Report`);
  lines.push('');
  lines.push(`- **Source Version:** v${parsed.sourceVersion}`);
  lines.push(`- **Source SHA-256:** \`${parsed.sourceSha256}\``);
  lines.push(`- **Fingerprint:** \`${parsed.fingerprint}\``);
  if (meta?.executedAt) lines.push(`- **Executed At:** ${meta.executedAt}`);
  if (meta?.mode) lines.push(`- **Mode:** ${meta.mode}`);
  if (meta?.preImportSnapshotId) {
    lines.push(`- **Pre-Import Backup Snapshot ID:** \`${meta.preImportSnapshotId}\``);
  }
  if (meta?.importSnapshotId) {
    lines.push(`- **Import Snapshot ID:** \`${meta.importSnapshotId}\``);
  }
  lines.push('');

  lines.push('## 1. Transferred Record Counts (Level 1)');
  lines.push('');
  lines.push('| Table / Metric | Source | Target | Diff | Status |');
  lines.push('| --- | ---: | ---: | ---: | --- |');
  for (const row of verification.level1Counts.rows) {
    lines.push(
      `| ${row.key} | ${row.sourceCount} | ${row.targetCount} | ${row.diff} | ${row.ok ? 'OK' : 'MISMATCH'} |`,
    );
  }
  lines.push('');

  lines.push('## 2. Raw Totals Stop Gate (Level 2)');
  lines.push('');
  lines.push(
    `Status: **${verification.level2RawTotals.passed ? 'PASSED (0 diff)' : 'BLOCKED'}**`,
  );
  lines.push('');
  lines.push('| Action | Measure | Unit | Factor | Source Raw | Expected Canonical | Target Canonical | Diff |');
  lines.push('| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |');
  for (const row of verification.level2RawTotals.rows) {
    lines.push(
      `| ${row.actionName} | ${row.measureType} | ${row.unit} | ${row.durationFactor} | ${row.sourceRawTotal} | ${row.expectedCanonicalTotal} | ${row.targetCanonicalTotal} | ${row.diff} |`,
    );
  }
  lines.push('');

  lines.push('## 3. 10-Day Audit Sample (Level 3 — Compare Against CSV)');
  lines.push('');
  if (verification.level3AuditSample.rows.length === 0) {
    lines.push('_No live logged rows in source file._');
  } else {
    lines.push('| Date | Action | Source Qty | Canonical Qty | Unit | Source | Kind |');
    lines.push('| --- | --- | ---: | ---: | --- | --- | --- |');
    for (const row of verification.level3AuditSample.rows) {
      lines.push(
        `| ${row.date} | ${row.actionName} | ${row.sourceQty} | ${row.canonicalQty} | ${row.unit} | ${row.source} | ${row.kind} |`,
      );
    }
  }
  lines.push('');

  lines.push('## 4. Calc Derivation, Expected Diffs & Determinism (Levels 4–6)');
  lines.push('');
  lines.push(
    `- **Level 4 (lib/calc):** ${verification.level4CalcCheck.passed ? 'PASSED' : 'BLOCKED'} (${verification.level4CalcCheck.goalsChecked} goals, ${verification.level4CalcCheck.weeksChecked} weeks, hasNaN=${String(verification.level4CalcCheck.hasNaN)})`,
  );
  lines.push(
    `- **Level 6 (Determinism):** ${verification.level6Determinism.checked ? (verification.level6Determinism.passed ? `PASSED (${verification.level6Determinism.run1Sha256?.slice(0, 16)})` : 'MISMATCH') : 'Not run'}`,
  );
  lines.push('');
  lines.push('### Expected Differences (Level 5)');
  for (const d of verification.level5ExpectedDiffs.rows) {
    lines.push(`- **${d.code}** (${d.affectedCount}): ${d.details}`);
  }
  lines.push('');

  lines.push('## 5. Skipped Items, Explicit Assumptions & Review Checklist');
  lines.push('');
  if (parsed.orphanedNotesPromoted.length > 0) {
    lines.push(
      `- **ADR-02 Orphaned Notes Promoted (kind='justified', reason='none'):** ${parsed.orphanedNotesPromoted.join(', ')}`,
    );
  }
  if (parsed.computedSnapshotDeductions.length > 0) {
    lines.push(
      `- **Computed Week Snapshot Deductions:** ${parsed.computedSnapshotDeductions.map((d) => `${d.weekStart} (${d.deduction})`).join(', ')}`,
    );
  }
  if (parsed.stuckTimers.length > 0) {
    lines.push(
      `- **Stuck Timers (non-hour/minute unit, assumed hour factor 3600):** ${parsed.stuckTimers.map((t) => `${t.actionName} [${t.unit}] on ${t.logDate} (${t.seconds}s)`).join(', ')}`,
    );
  }
  if (parsed.runningTimerActionNames.length > 0) {
    lines.push(
      `- **Running Timers At Export:** ${parsed.runningTimerActionNames.join(', ')}`,
    );
  }
  if (parsed.carriedActionNames.length > 0) {
    lines.push(
      `- **Carried Actions (legacy flag ignored):** ${parsed.carriedActionNames.join(', ')}`,
    );
  }
  if (parsed.goalsWithoutActions.length > 0) {
    lines.push(
      `- **Goals Without Actions:** ${parsed.goalsWithoutActions.join(', ')}`,
    );
  }
  if (parsed.skippedItems.length > 0) {
    lines.push('- **Skipped Items:**');
    for (const s of parsed.skippedItems) {
      lines.push(`  - \`${s.path}\`: ${s.label} — ${s.reason}`);
    }
  }
  if (parsed.assumptions.length > 0) {
    lines.push('- **Explicit Assumptions:**');
    for (const a of parsed.assumptions) {
      lines.push(`  - \`${a.code}\` (${a.count})`);
    }
  }

  return lines.join('\n');
}

async function readExistingUserTables(
  db: MirrorDatabase,
  userId: string,
): Promise<BackupTablesPayload> {
  const out = {} as Record<PublicTableName, unknown[]>;
  for (const name of ALL_PUBLIC_TABLES) {
    if (name === 'profiles') {
      const p = await db.profiles.get(userId);
      out.profiles = p ? [p] : [];
    } else {
      const table = getEntityTable(db, name);
      out[name] = await table.where('user_id').equals(userId).toArray();
    }
  }
  return out as unknown as BackupTablesPayload;
}

/**
 * Atomically executes a verified `v10/v11` migration (`§11.5`, `ADR-06`, `ADR-12`):
 * 1. Runs all 6 verification levels — aborts immediately if Level 1, 2, 4, or 6 blocks.
 * 2. Checks `export_snapshots.note` for duplicate fingerprint — aborts without writing if already imported.
 * 3. Saves a pre-import safety backup record in `export_snapshots` FIRST.
 * 4. If authenticated with a `SyncTransport`: invokes `import_user_snapshot` RPC atomically on Postgres,
 *    then syncs local Dexie only after server commit succeeds.
 * 5. Otherwise (local-only): commits all 23 tables atomically in ONE Dexie `rw` transaction
 *    while preserving `export_snapshots`.
 */
export async function executeV11Import(
  db: MirrorDatabase,
  rawText: string,
  parsed: V11ParseSuccess,
  mode: 'replace' | 'merge',
  options?: {
    userId?: string;
    now?: Date;
    transport?: SyncTransport | null;
    syncEngine?: MirrorSyncEngine | null;
  },
): Promise<ExecuteV11ImportResult> {
  const userId = await resolveActiveUserId(db, { userId: options?.userId });
  const nowIso = resolveNowIso({ now: options?.now });
  const today = localDateInTimezone(
    options?.now ?? new Date(nowIso),
    parsed.preview.timezone,
  );
  const reportFilename = `mirror-migration-report-${today}.md`;

  const verification = await verifyV11Migration(parsed, {
    rawText,
    userId,
    referenceToday: today,
  });

  if (!verification.canProceed) {
    const blockingNames = verification.level2RawTotals.blockingFailures
      .map((f) => `${f.actionName} (diff=${f.diff})`)
      .join(', ');
    return {
      ok: false,
      errorCode: 'verification_blocked',
      errorDetail: blockingNames || 'verification_gate_blocked',
      mode,
      syncedToCloud: false,
      verification,
      reportMarkdown: formatMigrationReportMarkdown(parsed, verification, {
        executedAt: nowIso,
        mode,
      }),
      reportFilename,
    };
  }

  // Duplicate fingerprint check (§11.5, §4.5 #5)
  const existingSnapshots = await db.export_snapshots
    .where('user_id')
    .equals(userId)
    .toArray();
  const duplicate = findDuplicateImportSnapshot(
    existingSnapshots,
    parsed.fingerprint,
  );
  if (duplicate) {
    return {
      ok: false,
      errorCode: 'duplicate_import',
      errorDetail: parsed.fingerprint,
      existingSnapshotId: duplicate.id,
      mode,
      syncedToCloud: false,
      verification,
      reportMarkdown: formatMigrationReportMarkdown(parsed, verification, {
        executedAt: nowIso,
        mode,
      }),
      reportFilename,
    };
  }

  // Pre-import safety backup metadata snapshot (§8.1, §11.5)
  const existingTables = await readExistingUserTables(db, userId);
  const existingCounts = countBackupRecords(existingTables);
  const existingBytes = new TextEncoder().encode(
    JSON.stringify(existingTables),
  ).byteLength;

  const preImportSnapshot: ExportSnapshotRow = {
    id: generateUuid(),
    user_id: userId,
    schema_version: CURRENT_SCHEMA_VERSION,
    record_counts: existingCounts.recordCounts,
    byte_size: existingBytes,
    restore_tested_at: null,
    restore_ok: null,
    note: 'pre-v11-import-auto',
    created_at: nowIso,
    server_updated_at: nowIso,
    sync_seq: 0,
  };

  const importedCounts = countBackupRecords(parsed.tables);
  const importAuditSnapshot: ExportSnapshotRow = {
    id: generateUuid(),
    user_id: userId,
    schema_version: parsed.sourceVersion,
    record_counts: importedCounts.recordCounts,
    byte_size: parsed.byteSize,
    restore_tested_at: nowIso,
    restore_ok: true,
    note: parsed.fingerprint,
    created_at: nowIso,
    server_updated_at: nowIso,
    sync_seq: 0,
  };

  // Normalize user_id across all tables to active userId
  const normalizedTables = {} as Record<PublicTableName, unknown[]>;
  for (const name of ALL_PUBLIC_TABLES) {
    if (name === 'profiles') {
      normalizedTables.profiles = parsed.tables.profiles.map((p) => ({
        ...p,
        id: userId,
      }));
    } else if (name === 'export_snapshots') {
      normalizedTables.export_snapshots = [
        ...parsed.tables.export_snapshots.map((s) => ({
          ...s,
          user_id: userId,
        })),
        preImportSnapshot,
        importAuditSnapshot,
      ];
    } else {
      normalizedTables[name] = parsed.tables[name].map((row) => ({
        ...(row as unknown as Record<string, unknown>),
        user_id: userId,
      }));
    }
  }
  const finalTables = normalizedTables as unknown as BackupTablesPayload;

  // Cloud path: atomic Postgres RPC `import_user_snapshot` (ADR-06, ADR-12)
  let syncedToCloud = false;
  if (options?.transport) {
    try {
      const rpcPayload = buildSnapshotRpcPayloadFromTables(finalTables);
      await options.transport.importUserSnapshot(rpcPayload, mode);
      syncedToCloud = true;
    } catch (err) {
      return {
        ok: false,
        errorCode: 'cloud_import_error',
        errorDetail: err instanceof Error ? err.message : String(err),
        mode,
        syncedToCloud: false,
        verification,
        reportMarkdown: formatMigrationReportMarkdown(parsed, verification, {
          executedAt: nowIso,
          mode,
        }),
        reportFilename,
      };
    }
  }

  // Atomic Dexie commit (preserving export_snapshots across replace!)
  try {
    const dexieTables = [
      ...ALL_PUBLIC_TABLES.map((name) => getEntityTable(db, name)),
      db.outbox,
    ];

    await db.transaction('rw', dexieTables, async () => {
      if (mode === 'replace') {
        for (const name of ALL_PUBLIC_TABLES) {
          if (name === 'export_snapshots') continue;
          const table = getEntityTable(db, name);
          await table.clear();
        }
        await db.outbox.clear();
      }

      for (const name of ALL_PUBLIC_TABLES) {
        const rows = finalTables[name];
        if (!rows || rows.length === 0) continue;
        const table = getEntityTable(db, name);
        await table.bulkPut(rows as never[]);
      }
    });

    if (syncedToCloud && options?.syncEngine) {
      await options.syncEngine.pullFullFromCloud();
    }
  } catch (err) {
    return {
      ok: false,
      errorCode: 'local_import_error',
      errorDetail: err instanceof Error ? err.message : String(err),
      mode,
      syncedToCloud,
      verification,
      reportMarkdown: formatMigrationReportMarkdown(parsed, verification, {
        executedAt: nowIso,
        mode,
      }),
      reportFilename,
    };
  }

  const reportMarkdown = formatMigrationReportMarkdown(parsed, verification, {
    executedAt: nowIso,
    mode,
    preImportSnapshotId: preImportSnapshot.id,
    importSnapshotId: importAuditSnapshot.id,
  });

  return {
    ok: true,
    mode,
    syncedToCloud,
    preImportSnapshotId: preImportSnapshot.id,
    importSnapshotId: importAuditSnapshot.id,
    verification,
    reportMarkdown,
    reportFilename,
  };
}
