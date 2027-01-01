import { r4, type ISODate } from '@/lib/calc/date';
import { toUserUnits } from '@/lib/calc/units';
import type { MirrorDatabase } from '@/lib/db/schema';
import type { ActionRow, GoalRow, NegativeHabitRow } from '@/lib/supabase/types';
import {
  exportLocalBackup,
  type BackupTablesPayload,
} from './export-import';

const CSV_BOM = '\uFEFF';
const FORMULA_PREFIX_RE = /^[\t\r\s]*[=+\-@]|^[\t\r]/;

const CSV_HEADERS = [
  'record_type',
  'id',
  'date_or_week',
  'name',
  'parent_or_ref',
  'measure_type',
  'unit',
  'quantity_canonical',
  'quantity_user',
  'target_or_weight',
  'status_or_kind',
  'source',
  'voided',
  'deleted_at',
  'note',
  'details',
] as const;

export interface MirrorCsvExportResult {
  csvText: string;
  filename: string;
  byteSize: number;
  rowCount: number;
}

/**
 * Neutralizes spreadsheet formula injection (`CWE-1236`) and applies RFC 4180 escaping.
 * - `null`/`undefined` -> `''`
 * - finite numbers -> `String(value)`
 * - booleans -> `'true'` / `'false'`
 * - strings / objects -> prefix `'` if matching `/^[\t\r\s]*[=+\-@]|^[\t\r]/`, then RFC 4180 quote if needed.
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  if (typeof value === 'boolean') {
    return value ? 'true' : 'false';
  }

  let str =
    typeof value === 'string'
      ? value
      : (JSON.stringify(value) ?? '');

  if (FORMULA_PREFIX_RE.test(str)) {
    str = `'${str}`;
  }

  if (
    str.includes(',') ||
    str.includes('"') ||
    str.includes('\n') ||
    str.includes('\r')
  ) {
    return `"${str.replaceAll('"', '""')}"`;
  }

  return str;
}

function encodeCsvRow(values: readonly unknown[]): string {
  return values.map((v) => sanitizeCsvCell(v)).join(',');
}

/**
 * Builds a UTF-8 BOM safe, Excel/Sheets-friendly CSV export covering goals, actions,
 * logs (with action name & unit), week targets, week snapshots, goal week snapshots,
 * negative habits, negative occurrences, day marks, and action exceptions (§8.1, §9.5, CWE-1236).
 */
export function buildMirrorCsvExport(
  tables: BackupTablesPayload,
  today: ISODate,
): MirrorCsvExportResult {
  const goalMap = new Map<string, GoalRow>();
  for (const g of tables.goals) goalMap.set(g.id, g);

  const actionMap = new Map<string, ActionRow>();
  for (const a of tables.actions) actionMap.set(a.id, a);

  const negativeMap = new Map<string, NegativeHabitRow>();
  for (const n of tables.negative_habits) negativeMap.set(n.id, n);

  const lines: string[] = [encodeCsvRow(CSV_HEADERS)];
  let rowCount = 0;

  const pushRow = (row: readonly unknown[]) => {
    lines.push(encodeCsvRow(row));
    rowCount += 1;
  };

  // 1. Goals
  for (const g of [...tables.goals].sort((a, b) => a.id.localeCompare(b.id))) {
    const userTarget = r4(
      toUserUnits(g.total_target, g.measure_type, g.unit_key, g.unit),
    );
    pushRow([
      'goals',
      g.id,
      g.deadline ?? '',
      g.name,
      g.parent_goal_id ?? g.period_id ?? '',
      g.measure_type,
      g.unit,
      g.total_target,
      userTarget,
      userTarget,
      g.status,
      '',
      '',
      g.deleted_at ?? '',
      g.note ?? '',
      JSON.stringify({
        period_id: g.period_id,
        parent_goal_id: g.parent_goal_id,
        paused_from: g.paused_from,
        paused_until: g.paused_until,
        is_favorite: g.is_favorite,
      }),
    ]);
  }

  // 2. Actions
  for (const a of [...tables.actions].sort((x, y) => x.id.localeCompare(y.id))) {
    const stepUser = r4(
      toUserUnits(a.input_step, a.measure_type, a.unit_key, a.unit),
    );
    pushRow([
      'actions',
      a.id,
      a.starts_on,
      a.name,
      a.goal_id ?? '',
      a.measure_type,
      a.unit,
      a.input_step,
      stepUser,
      '',
      a.recurrence,
      '',
      '',
      a.deleted_at ?? '',
      '',
      JSON.stringify({
        days_of_week: a.days_of_week,
        times_per_week: a.times_per_week,
        interval_days: a.interval_days,
        interval_anchor: a.interval_anchor,
        is_paused: a.is_paused,
        paused_until: a.paused_until,
        is_archived: a.is_archived,
      }),
    ]);
  }

  // 3. Logs (explicit unit + canonical/user quantities per §4.4, §9.5)
  for (const l of [...tables.logs].sort((a, b) =>
    a.log_date !== b.log_date
      ? a.log_date.localeCompare(b.log_date)
      : a.id.localeCompare(b.id),
  )) {
    const action = actionMap.get(l.action_id);
    const unit = action?.unit ?? '';
    const measureType = action?.measure_type ?? 'count';
    const userQty = action
      ? r4(toUserUnits(l.quantity, measureType, action.unit_key, unit))
      : l.quantity;
    pushRow([
      'logs',
      l.id,
      l.log_date,
      action?.name ?? l.action_id,
      l.action_id,
      measureType,
      unit,
      l.quantity,
      userQty,
      '',
      l.kind,
      l.source,
      l.voided,
      l.deleted_at ?? '',
      l.note ?? '',
      l.scope ? JSON.stringify({ scope: l.scope, supersedes: l.supersedes }) : '',
    ]);
  }

  // 4. Week Targets (frozen snapshots)
  for (const wt of [...tables.week_targets].sort((a, b) =>
    a.week_start !== b.week_start
      ? a.week_start.localeCompare(b.week_start)
      : a.id.localeCompare(b.id),
  )) {
    const action = actionMap.get(wt.action_id);
    const unit = action?.unit ?? '';
    const measureType = action?.measure_type ?? 'count';
    const adjUser = action
      ? r4(toUserUnits(wt.adjusted_target, measureType, action.unit_key, unit))
      : wt.adjusted_target;
    const origUser = action
      ? r4(toUserUnits(wt.original_target, measureType, action.unit_key, unit))
      : wt.original_target;
    pushRow([
      'week_targets',
      wt.id,
      wt.week_start,
      action?.name ?? wt.action_id,
      wt.action_id,
      measureType,
      unit,
      wt.adjusted_target,
      adjUser,
      wt.weight_snapshot ?? '',
      wt.frozen_at ? 'frozen' : 'open',
      '',
      '',
      '',
      '',
      JSON.stringify({
        expected_days: wt.expected_days,
        available_days: wt.available_days,
        original_target_canonical: wt.original_target,
        original_target_user: origUser,
        required_points: wt.required_points,
        frozen_at: wt.frozen_at,
      }),
    ]);
  }

  // 5. Week Snapshots
  for (const ws of [...tables.week_snapshots].sort((a, b) =>
    a.week_start !== b.week_start
      ? a.week_start.localeCompare(b.week_start)
      : a.id.localeCompare(b.id),
  )) {
    pushRow([
      'week_snapshots',
      ws.id,
      ws.week_start,
      '',
      '',
      '',
      '',
      '',
      '',
      ws.deduction,
      ws.reason,
      '',
      '',
      '',
      '',
      JSON.stringify({
        snapshot_at: ws.snapshot_at,
        negatives: ws.negatives,
      }),
    ]);
  }

  // 6. Goal Week Snapshots
  for (const gws of [...tables.goal_week_snapshots].sort((a, b) =>
    a.week_start !== b.week_start
      ? a.week_start.localeCompare(b.week_start)
      : a.id.localeCompare(b.id),
  )) {
    const goal = goalMap.get(gws.goal_id);
    const unit = goal?.unit ?? '';
    const measureType = goal?.measure_type ?? 'count';
    const userTotal = goal
      ? r4(toUserUnits(gws.total_target, measureType, goal.unit_key, unit))
      : gws.total_target;
    pushRow([
      'goal_week_snapshots',
      gws.id,
      gws.week_start,
      goal?.name ?? gws.goal_id,
      gws.goal_id,
      measureType,
      unit,
      gws.total_target,
      userTotal,
      userTotal,
      '',
      '',
      '',
      '',
      '',
      '',
    ]);
  }

  // 7. Negative Habits
  for (const nh of [...tables.negative_habits].sort((a, b) =>
    a.id.localeCompare(b.id),
  )) {
    pushRow([
      'negative_habits',
      nh.id,
      '',
      nh.name,
      '',
      '',
      '',
      '',
      '',
      nh.weight,
      nh.status,
      '',
      '',
      nh.deleted_at ?? '',
      '',
      '',
    ]);
  }

  // 8. Negative Occurrences
  for (const no of [...tables.negative_occurrences].sort((a, b) =>
    a.log_date !== b.log_date
      ? a.log_date.localeCompare(b.log_date)
      : a.id.localeCompare(b.id),
  )) {
    const habit = negativeMap.get(no.negative_id);
    pushRow([
      'negative_occurrences',
      no.id,
      no.log_date,
      habit?.name ?? no.negative_id,
      no.negative_id,
      '',
      '',
      '',
      '',
      no.weight_applied,
      no.occurred ? 'occurred' : 'clean',
      '',
      '',
      no.deleted_at ?? '',
      no.note ?? '',
      no.reason ? JSON.stringify({ reason: no.reason }) : '',
    ]);
  }

  // 9. Day Marks
  for (const dm of [...tables.day_marks].sort((a, b) =>
    a.day_date !== b.day_date
      ? a.day_date.localeCompare(b.day_date)
      : a.id.localeCompare(b.id),
  )) {
    pushRow([
      'day_marks',
      dm.id,
      dm.day_date,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      dm.kind,
      '',
      '',
      dm.deleted_at ?? '',
      dm.note ?? '',
      dm.reason ? JSON.stringify({ reason: dm.reason }) : '',
    ]);
  }

  // 10. Action Exceptions
  for (const ex of [...tables.action_exceptions].sort((a, b) =>
    a.from_date !== b.from_date
      ? a.from_date.localeCompare(b.from_date)
      : a.id.localeCompare(b.id),
  )) {
    const action = actionMap.get(ex.action_id);
    pushRow([
      'action_exceptions',
      ex.id,
      ex.from_date,
      action?.name ?? ex.action_id,
      ex.action_id,
      '',
      '',
      '',
      '',
      '',
      ex.reason,
      '',
      '',
      ex.deleted_at ?? '',
      ex.note ?? '',
      JSON.stringify({ to_date: ex.to_date }),
    ]);
  }

  const csvText = `${CSV_BOM}${lines.join('\r\n')}`;
  const byteSize = new TextEncoder().encode(csvText).byteLength;
  const filename = `mirror-export-${today}.csv`;

  return {
    csvText,
    filename,
    byteSize,
    rowCount,
  };
}

/**
 * Exports current local user data as a UTF-8 BOM safe CSV without recording
 * a backup snapshot or suppressing the weekly JSON backup reminder (§8.1).
 */
export async function exportLocalCsv(
  db: MirrorDatabase,
  opts?: { userId?: string; now?: Date; timezone?: string },
): Promise<MirrorCsvExportResult> {
  const exported = await exportLocalBackup(db, {
    userId: opts?.userId,
    now: opts?.now,
    timezone: opts?.timezone,
    recordSnapshot: false,
  });
  const datePart = /^mirror-backup-(\d{4}-\d{2}-\d{2})\.json$/.exec(
    exported.filename,
  );
  const today = datePart?.[1] ?? 'export';
  return buildMirrorCsvExport(exported.backup.tables, today);
}
