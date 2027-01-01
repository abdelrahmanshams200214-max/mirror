import { z } from 'zod';
import {
  ALL_PUBLIC_TABLES,
  APP_VERSION,
  CURRENT_SCHEMA_VERSION,
  LOCAL_USER_ID,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
} from '@/lib/data/constants';
import {
  dayMarkKindSchema,
  dayMarkReasonSchema,
  exceptionReasonSchema,
  goalStatusSchema,
  isoDateSchema,
  logScopeSchema,
  logSourceSchema,
  measureTypeSchema,
  negativeReasonSchema,
  recurrenceTypeSchema,
  stageStatusSchema,
  timezoneSchema,
  uuidSchema,
} from '@/lib/data/validators';
import { buildSnapshotRpcPayloadFromTables } from '@/lib/db/cloud-upload';
import {
  getEntityTable,
  type MirrorDatabase,
  type TableRowOf,
} from '@/lib/db/schema';
import type { SyncTransport } from '@/lib/db/sync-transport';
import type {
  ExportSnapshotRow,
  PublicTableName,
} from '@/lib/supabase/types';
import {
  ACTIVE_USER_META_KEY,
  generateUuid,
  resolveActiveUserId,
  resolveLocalToday,
  resolveNowIso,
} from './repositories/base';
import { snapshotsRepository } from './repositories/snapshots';

export { APP_VERSION };

export type BackupTablesPayload = {
  [K in PublicTableName]: TableRowOf<K>[];
};

export interface MirrorBackupFile {
  schema_version: number;
  app_version: string;
  exported_at: string;
  sha256: string;
  tables: BackupTablesPayload;
}

export interface ExportBackupResult {
  backup: MirrorBackupFile;
  jsonText: string;
  filename: string;
  sha256: string;
  byteSize: number;
  recordCounts: Record<string, number>;
  snapshot: ExportSnapshotRow | null;
}

export type ImportValidationErrorCode =
  | 'file_too_large'
  | 'invalid_json'
  | 'unsafe_key'
  | 'future_schema_version'
  | 'invalid_schema'
  | 'too_many_rows'
  | 'sha256_mismatch';

export interface ImportValidationResult {
  ok: boolean;
  errorCode?: ImportValidationErrorCode;
  firstInvalidPath?: string;
  errorDetail?: string;
  backup?: MirrorBackupFile;
  recordCounts?: Record<string, number>;
  totalRows?: number;
  byteSize?: number;
}

export interface ImportBackupResult {
  mode: 'replace' | 'merge';
  syncedToCloud: boolean;
  preImportSnapshot: ExportSnapshotRow;
  recordCounts: Record<string, number>;
  totalRows: number;
  sha256: string;
}

const isoTimestampSchema = z.string().min(10);
const nullableIsoDateSchema = isoDateSchema.nullable();
const nullableIsoTimestampSchema = isoTimestampSchema.nullable();
const jsonValueSchema: z.ZodType<unknown> = z.lazy(() =>
  z.union([
    z.string(),
    z.number().finite(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ]),
);

const profileRowSchema = z.object({
  id: uuidSchema,
  locale: z.enum(['ar', 'en']),
  timezone: timezoneSchema,
  week_start: z.number().int().min(0).max(6),
  rest_weekday: z.number().int().min(0).max(6).nullable(),
  show_rate: z.boolean(),
  schema_version: z.number().int().min(1),
  onboarded_at: nullableIsoTimestampSchema,
  last_export_at: nullableIsoTimestampSchema,
  export_reminder: z.boolean(),
  created_at: isoTimestampSchema,
  updated_at: isoTimestampSchema,
  server_updated_at: isoTimestampSchema,
  sync_seq: z.number().int().min(0),
});

const periodRowSchema = z
  .object({
    id: uuidSchema,
    user_id: uuidSchema,
    name: z.string().trim().min(1).max(80),
    starts_on: isoDateSchema,
    ends_on: isoDateSchema,
    sort_order: z.number().int(),
    note: z.string().max(120).nullable(),
    main_goal_id: uuidSchema.nullable(),
    is_archived: z.boolean(),
    created_at: isoTimestampSchema,
    updated_at: isoTimestampSchema,
    deleted_at: nullableIsoTimestampSchema,
    server_updated_at: isoTimestampSchema,
    sync_seq: z.number().int().min(0),
  })
  .refine((d) => d.ends_on > d.starts_on, {
    message: 'period_dates_ordered',
    path: ['ends_on'],
  });

const goalRowSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  period_id: uuidSchema.nullable(),
  parent_goal_id: uuidSchema.nullable(),
  name: z.string().trim().min(1).max(120),
  note: z.string().max(500).nullable(),
  measure_type: measureTypeSchema,
  unit: z.string().trim().min(1).max(24),
  total_target: z.number().finite().min(0),
  deadline: nullableIsoDateSchema,
  status: goalStatusSchema,
  paused_from: nullableIsoDateSchema,
  paused_until: nullableIsoDateSchema,
  deadline_shifted: z.boolean(),
  is_favorite: z.boolean(),
  unit_key: z.string().max(32).nullable(),
  sort_order: z.number().int(),
  created_at: isoTimestampSchema,
  updated_at: isoTimestampSchema,
  deleted_at: nullableIsoTimestampSchema,
  server_updated_at: isoTimestampSchema,
  sync_seq: z.number().int().min(0),
});

const stageItemRowSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  goal_id: uuidSchema,
  name: z.string().trim().min(1).max(120),
  position: z.number().int().min(0),
  due_on: nullableIsoDateSchema,
  status: stageStatusSchema,
  completed_on: nullableIsoDateSchema,
  cancelled_on: nullableIsoDateSchema,
  created_at: isoTimestampSchema,
  updated_at: isoTimestampSchema,
  deleted_at: nullableIsoTimestampSchema,
  server_updated_at: isoTimestampSchema,
  sync_seq: z.number().int().min(0),
});

const actionRowSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  goal_id: uuidSchema.nullable(),
  measure_type: measureTypeSchema,
  unit: z.string().trim().min(1).max(24),
  name: z.string().trim().min(1).max(100),
  recurrence: recurrenceTypeSchema,
  days_of_week: z.array(z.number().int().min(0).max(6)).nullable(),
  times_per_week: z.number().int().min(1).max(7).nullable(),
  interval_days: z.number().int().min(2).max(365).nullable(),
  interval_anchor: nullableIsoDateSchema,
  starts_on: isoDateSchema,
  input_step: z.number().finite().positive(),
  is_paused: z.boolean(),
  paused_until: nullableIsoDateSchema,
  sort_order: z.number().int(),
  unit_key: z.string().max(32).nullable(),
  is_archived: z.boolean(),
  stalled_ack_on: nullableIsoDateSchema,
  created_at: isoTimestampSchema,
  updated_at: isoTimestampSchema,
  deleted_at: nullableIsoTimestampSchema,
  server_updated_at: isoTimestampSchema,
  sync_seq: z.number().int().min(0),
});

const actionGoalLinkRowSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  action_id: uuidSchema,
  goal_id: uuidSchema,
  from_date: isoDateSchema,
  to_date: nullableIsoDateSchema,
  created_at: isoTimestampSchema,
  updated_at: isoTimestampSchema,
  server_updated_at: isoTimestampSchema,
  sync_seq: z.number().int().min(0),
});

const actionTargetRowSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  action_id: uuidSchema,
  effective_from: isoDateSchema,
  weekly_target: z.number().finite().positive(),
  points_weight: z.number().finite().min(0).max(100),
  created_at: isoTimestampSchema,
  updated_at: isoTimestampSchema,
  server_updated_at: isoTimestampSchema,
  sync_seq: z.number().int().min(0),
});

const logRowSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  action_id: uuidSchema,
  stage_id: uuidSchema.nullable(),
  log_date: isoDateSchema,
  logged_at: isoTimestampSchema,
  server_at: isoTimestampSchema,
  quantity: z.number().finite().min(0),
  kind: z.enum(['entry', 'correction']),
  source: logSourceSchema,
  scope: logScopeSchema.nullable(),
  supersedes: z.array(uuidSchema),
  voided: z.boolean(),
  voided_at: nullableIsoTimestampSchema,
  edited_at: nullableIsoTimestampSchema,
  seq: z.number().int().min(0),
  note: z.string().max(300).nullable(),
  client_mutation_id: uuidSchema.nullable(),
  created_at: isoTimestampSchema,
  updated_at: isoTimestampSchema,
  deleted_at: nullableIsoTimestampSchema,
  server_updated_at: isoTimestampSchema,
  sync_seq: z.number().int().min(0),
});

const weekTargetRowSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  action_id: uuidSchema,
  week_start: isoDateSchema,
  expected_days: z.number().int().min(0).max(7).nullable(),
  available_days: z.number().int().min(0).max(7).nullable(),
  original_target: z.number().finite().min(0),
  adjusted_target: z.number().finite().min(0),
  weight_snapshot: z.number().finite().min(0).max(100).nullable(),
  required_points: z.number().finite().min(0).nullable(),
  snapshot_at: nullableIsoTimestampSchema,
  frozen_at: nullableIsoTimestampSchema,
  created_at: isoTimestampSchema,
  updated_at: isoTimestampSchema,
  server_updated_at: isoTimestampSchema,
  sync_seq: z.number().int().min(0),
});

const weekSnapshotRowSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  week_start: isoDateSchema,
  snapshot_at: nullableIsoTimestampSchema,
  reason: z.enum(['log', 'close', 'test']),
  deduction: z.number().finite().min(0),
  negatives: jsonValueSchema,
  created_at: isoTimestampSchema,
  updated_at: isoTimestampSchema,
  server_updated_at: isoTimestampSchema,
  sync_seq: z.number().int().min(0),
});

const goalWeekSnapshotRowSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  goal_id: uuidSchema,
  week_start: isoDateSchema,
  total_target: z.number().finite().min(0),
  created_at: isoTimestampSchema,
  updated_at: isoTimestampSchema,
  server_updated_at: isoTimestampSchema,
  sync_seq: z.number().int().min(0),
});

const goalCompletionRowSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  goal_id: uuidSchema,
  reached_on: isoDateSchema,
  percentage: z.number().finite().min(0),
  created_at: isoTimestampSchema,
  deleted_at: nullableIsoTimestampSchema,
  server_updated_at: isoTimestampSchema,
  sync_seq: z.number().int().min(0),
});

const dayMarkRowSchema = z
  .object({
    id: uuidSchema,
    user_id: uuidSchema,
    day_date: isoDateSchema,
    kind: dayMarkKindSchema,
    reason: dayMarkReasonSchema.nullable(),
    note: z.string().max(200).nullable(),
    created_at: isoTimestampSchema,
    updated_at: isoTimestampSchema,
    deleted_at: nullableIsoTimestampSchema,
    server_updated_at: isoTimestampSchema,
    sync_seq: z.number().int().min(0),
  })
  .refine(
    (d) =>
      (d.kind === 'rest' && d.reason === null) ||
      (d.kind === 'justified' && d.reason !== null),
    {
      message: 'day_marks_kind_reason_mismatch',
      path: ['reason'],
    },
  );

const actionExceptionRowSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  action_id: uuidSchema,
  from_date: isoDateSchema,
  to_date: isoDateSchema,
  reason: exceptionReasonSchema,
  note: z.string().max(200).nullable(),
  created_at: isoTimestampSchema,
  updated_at: isoTimestampSchema,
  deleted_at: nullableIsoTimestampSchema,
  server_updated_at: isoTimestampSchema,
  sync_seq: z.number().int().min(0),
});

const goalLinkRowSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  goal_id: uuidSchema,
  label: z.string().trim().min(1).max(80),
  url: z.string().trim().regex(/^https?:\/\//i, 'url_must_be_http_or_https'),
  position: z.number().int().min(0),
  created_at: isoTimestampSchema,
  updated_at: isoTimestampSchema,
  deleted_at: nullableIsoTimestampSchema,
  server_updated_at: isoTimestampSchema,
  sync_seq: z.number().int().min(0),
});

const negativeHabitRowSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  name: z.string().trim().min(1).max(80),
  weight: z.number().finite().min(0.5).max(10),
  status: z.enum(['active', 'archived']),
  sort_order: z.number().int(),
  created_at: isoTimestampSchema,
  updated_at: isoTimestampSchema,
  deleted_at: nullableIsoTimestampSchema,
  server_updated_at: isoTimestampSchema,
  sync_seq: z.number().int().min(0),
});

const negativeOccurrenceRowSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  negative_id: uuidSchema,
  log_date: isoDateSchema,
  occurred: z.boolean(),
  weight_applied: z.number().finite().min(0.5).max(10),
  reason: negativeReasonSchema.nullable(),
  note: z.string().max(200).nullable(),
  created_at: isoTimestampSchema,
  updated_at: isoTimestampSchema,
  deleted_at: nullableIsoTimestampSchema,
  server_updated_at: isoTimestampSchema,
  sync_seq: z.number().int().min(0),
});

const templateRowSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  name: z.string().trim().min(1).max(80),
  kind: z.enum(['goal', 'action']),
  payload: jsonValueSchema,
  created_at: isoTimestampSchema,
  updated_at: isoTimestampSchema,
  deleted_at: nullableIsoTimestampSchema,
  server_updated_at: isoTimestampSchema,
  sync_seq: z.number().int().min(0),
});

const timerSessionRowSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  action_id: uuidSchema,
  started_at: isoTimestampSchema,
  ended_at: nullableIsoTimestampSchema,
  seconds: z.number().int().min(0).nullable(),
  log_date: isoDateSchema,
  status: z.enum(['running', 'done', 'discarded']),
  log_id: uuidSchema.nullable(),
  created_at: isoTimestampSchema,
  updated_at: isoTimestampSchema,
  server_updated_at: isoTimestampSchema,
  sync_seq: z.number().int().min(0),
});

const goalChangeRowSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  goal_id: uuidSchema,
  field: z.string().min(1).max(80),
  old_value: z.string().nullable(),
  new_value: z.string().nullable(),
  changed_at: isoTimestampSchema,
  created_at: isoTimestampSchema,
  server_updated_at: isoTimestampSchema,
  sync_seq: z.number().int().min(0),
});

const actionAdjustmentRowSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  action_id: uuidSchema,
  kind: z.enum(['target_down', 'pause', 'move', 'dismiss', 'manual']),
  old_value: jsonValueSchema.nullable(),
  new_value: jsonValueSchema.nullable(),
  source: z.enum(['struggling_prompt', 'user']),
  created_at: isoTimestampSchema,
  server_updated_at: isoTimestampSchema,
  sync_seq: z.number().int().min(0),
});

const exportSnapshotRowSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  schema_version: z.number().int().min(1),
  record_counts: jsonValueSchema,
  byte_size: z.number().int().min(0).nullable(),
  restore_tested_at: nullableIsoTimestampSchema,
  restore_ok: z.boolean().nullable(),
  note: z.string().max(300).nullable(),
  created_at: isoTimestampSchema,
  server_updated_at: isoTimestampSchema,
  sync_seq: z.number().int().min(0),
});

const syncConflictRowSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  table_name: z.string().min(1).max(80),
  row_id: uuidSchema,
  device_id: z.string().max(120).nullable(),
  resolution: z.string().min(1).max(80),
  payload: jsonValueSchema,
  created_at: isoTimestampSchema,
  server_updated_at: isoTimestampSchema,
  sync_seq: z.number().int().min(0),
});

const backupTablesSchema = z.object({
  profiles: z.array(profileRowSchema).default([]),
  periods: z.array(periodRowSchema).default([]),
  goals: z.array(goalRowSchema).default([]),
  stage_items: z.array(stageItemRowSchema).default([]),
  actions: z.array(actionRowSchema).default([]),
  action_goal_links: z.array(actionGoalLinkRowSchema).default([]),
  action_targets: z.array(actionTargetRowSchema).default([]),
  logs: z.array(logRowSchema).default([]),
  week_targets: z.array(weekTargetRowSchema).default([]),
  week_snapshots: z.array(weekSnapshotRowSchema).default([]),
  goal_week_snapshots: z.array(goalWeekSnapshotRowSchema).default([]),
  goal_completions: z.array(goalCompletionRowSchema).default([]),
  day_marks: z.array(dayMarkRowSchema).default([]),
  action_exceptions: z.array(actionExceptionRowSchema).default([]),
  goal_links: z.array(goalLinkRowSchema).default([]),
  negative_habits: z.array(negativeHabitRowSchema).default([]),
  negative_occurrences: z.array(negativeOccurrenceRowSchema).default([]),
  templates: z.array(templateRowSchema).default([]),
  timer_sessions: z.array(timerSessionRowSchema).default([]),
  goal_changes: z.array(goalChangeRowSchema).default([]),
  action_adjustments: z.array(actionAdjustmentRowSchema).default([]),
  export_snapshots: z.array(exportSnapshotRowSchema).default([]),
  sync_conflicts: z.array(syncConflictRowSchema).default([]),
});

const backupEnvelopeSchema = z.object({
  schema_version: z.number().int().min(1),
  app_version: z.string().min(1).max(40).default(APP_VERSION),
  exported_at: isoTimestampSchema,
  sha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/i, 'invalid_sha256')
    .optional(),
  tables: backupTablesSchema,
});

const FORBIDDEN_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function findUnsafeKeyPath(value: unknown, path = ''): string | null {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const found = findUnsafeKeyPath(value[i], `${path}[${i}]`);
      if (found) return found;
    }
    return null;
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    for (const key of Object.keys(obj)) {
      const nextPath = path ? `${path}.${key}` : key;
      if (FORBIDDEN_PROTO_KEYS.has(key)) {
        return nextPath;
      }
      const found = findUnsafeKeyPath(obj[key], nextPath);
      if (found) return found;
    }
  }
  return null;
}

/** Formats a Zod issue path cleanly, stripping leading `tables.` so callers see `goals[1].unit`. */
export function formatZodIssuePath(path: readonly PropertyKey[]): string {
  const segments =
    path.length > 0 && path[0] === 'tables' ? path.slice(1) : path;
  if (segments.length === 0) return 'root';
  let out = '';
  for (const seg of segments) {
    if (typeof seg === 'number') {
      out += `[${seg}]`;
    } else {
      const s = String(seg);
      out += out ? `.${s}` : s;
    }
  }
  return out || 'root';
}

function canonicalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeValue(item));
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort((a, b) => a.localeCompare(b))) {
      sorted[key] = canonicalizeValue(obj[key]);
    }
    return sorted;
  }
  return value;
}

function sortRowsById<T extends { id: string }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * Produces a deterministic canonical JSON string across all 23 tables for SHA-256 verification.
 * `export_snapshots` is normalized to `[]` inside the digest so pre-import snapshots preserved
 * across `replace` (`P1-3`) never break exact export -> clear -> replace -> export SHA-256 parity.
 */
export function canonicalizeBackupTables(tables: BackupTablesPayload): string {
  const normalized: Record<string, unknown> = {};
  const sortedNames = [...ALL_PUBLIC_TABLES].sort((a, b) => a.localeCompare(b));
  for (const name of sortedNames) {
    if (name === 'export_snapshots') {
      normalized[name] = [];
      continue;
    }
    const rows = tables[name] as unknown as Array<{ id: string }>;
    normalized[name] = sortRowsById(rows).map((r) => canonicalizeValue(r));
  }
  return JSON.stringify(normalized);
}

/** Computes lowercase hex SHA-256 over the canonical sorted 23-table payload. */
export async function computeCanonicalSha256(
  tables: BackupTablesPayload,
): Promise<string> {
  const canonical = canonicalizeBackupTables(tables);
  const bytes = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function readAllTablesForUser(
  db: MirrorDatabase,
  userId: string,
): Promise<BackupTablesPayload> {
  const result = {} as Record<PublicTableName, unknown[]>;
  for (const name of ALL_PUBLIC_TABLES) {
    const table = getEntityTable(db, name);
    if (name === 'profiles') {
      const profile = await db.profiles.get(userId);
      result[name] = profile ? [profile] : [];
    } else {
      const all = await table.toArray();
      const filtered = all.filter(
        (r) => (r as { user_id?: string }).user_id === userId,
      );
      result[name] = sortRowsById(filtered as unknown as Array<{ id: string }>);
    }
  }
  return result as unknown as BackupTablesPayload;
}

export function countBackupRecords(tables: BackupTablesPayload): {
  recordCounts: Record<string, number>;
  totalRows: number;
} {
  const recordCounts: Record<string, number> = {};
  let totalRows = 0;
  for (const name of ALL_PUBLIC_TABLES) {
    const len = tables[name].length;
    recordCounts[name] = len;
    totalRows += len;
  }
  return { recordCounts, totalRows };
}

/**
 * Exports all 23 local tables to a versioned, SHA-256-verified JSON backup (`§8.1`),
 * records the export in `export_snapshots`, and updates `profiles.last_export_at`.
 */
export async function exportLocalBackup(
  db: MirrorDatabase,
  opts?: {
    userId?: string;
    now?: Date;
    timezone?: string;
    note?: string | null;
    recordSnapshot?: boolean;
  },
): Promise<ExportBackupResult> {
  const userId = await resolveActiveUserId(db, opts);
  const nowIso = resolveNowIso(opts);
  const today = resolveLocalToday(opts);

  const tables = await readAllTablesForUser(db, userId);
  const sha256 = await computeCanonicalSha256(tables);
  const backup: MirrorBackupFile = {
    schema_version: CURRENT_SCHEMA_VERSION,
    app_version: APP_VERSION,
    exported_at: nowIso,
    sha256,
    tables,
  };

  const jsonText = JSON.stringify(backup, null, 2);
  const byteSize = new TextEncoder().encode(jsonText).byteLength;
  const { recordCounts } = countBackupRecords(tables);
  const filename = `mirror-backup-${today}.json`;

  let snapshot: ExportSnapshotRow | null = null;
  if (opts?.recordSnapshot !== false) {
    snapshot = await snapshotsRepository.recordExportSnapshot(
      db,
      {
        schema_version: CURRENT_SCHEMA_VERSION,
        record_counts: recordCounts,
        byte_size: byteSize,
        note: opts?.note ?? 'manual-export',
      },
      { userId, now: opts?.now },
    );
    const existingProfile = await db.profiles.get(userId);
    if (existingProfile) {
      await snapshotsRepository.markExported(db, { userId, now: opts?.now });
    }
  }

  return {
    backup,
    jsonText,
    filename,
    sha256,
    byteSize,
    recordCounts,
    snapshot,
  };
}

/**
 * Strictly validates a raw JSON backup string before touching IndexedDB (`§8.1`, `§10.18`):
 * - Hard 10MB byte limit & 50,000 row cap
 * - Prototype pollution key rejection
 * - Rejects `schema_version > CURRENT_SCHEMA_VERSION`
 * - Strict Zod validation reporting the exact first invalid field path (e.g. `goals[1].unit`)
 * - SHA-256 verification when `sha256` is present
 */
export async function validateImportBackup(
  rawText: string,
): Promise<ImportValidationResult> {
  const byteSize = new TextEncoder().encode(rawText).byteLength;
  if (byteSize > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      errorCode: 'file_too_large',
      firstInvalidPath: 'file',
      byteSize,
    };
  }

  let rawParsed: unknown;
  try {
    rawParsed = JSON.parse(rawText);
  } catch (err) {
    return {
      ok: false,
      errorCode: 'invalid_json',
      firstInvalidPath: 'root',
      errorDetail: err instanceof Error ? err.message : 'invalid_json',
      byteSize,
    };
  }

  const unsafePath = findUnsafeKeyPath(rawParsed);
  if (unsafePath) {
    return {
      ok: false,
      errorCode: 'unsafe_key',
      firstInvalidPath: unsafePath,
      byteSize,
    };
  }

  if (
    rawParsed &&
    typeof rawParsed === 'object' &&
    'schema_version' in rawParsed &&
    typeof (rawParsed as { schema_version?: unknown }).schema_version ===
      'number' &&
    (rawParsed as { schema_version: number }).schema_version >
      CURRENT_SCHEMA_VERSION
  ) {
    return {
      ok: false,
      errorCode: 'future_schema_version',
      firstInvalidPath: 'schema_version',
      byteSize,
    };
  }

  const parsed = backupEnvelopeSchema.safeParse(rawParsed);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      ok: false,
      errorCode: 'invalid_schema',
      firstInvalidPath: firstIssue ? formatZodIssuePath(firstIssue.path) : 'root',
      errorDetail: firstIssue?.message ?? 'invalid_schema',
      byteSize,
    };
  }

  const tables = parsed.data.tables as unknown as BackupTablesPayload;
  const { recordCounts, totalRows } = countBackupRecords(tables);

  if (totalRows > MAX_IMPORT_ROWS) {
    return {
      ok: false,
      errorCode: 'too_many_rows',
      firstInvalidPath: 'tables',
      totalRows,
      byteSize,
    };
  }

  const computedSha = await computeCanonicalSha256(tables);
  if (
    parsed.data.sha256 &&
    parsed.data.sha256.toLowerCase() !== computedSha.toLowerCase()
  ) {
    return {
      ok: false,
      errorCode: 'sha256_mismatch',
      firstInvalidPath: 'sha256',
      byteSize,
    };
  }

  return {
    ok: true,
    backup: {
      schema_version: parsed.data.schema_version,
      app_version: parsed.data.app_version,
      exported_at: parsed.data.exported_at,
      sha256: computedSha,
      tables,
    },
    recordCounts,
    totalRows,
    byteSize,
  };
}

/**
 * Atomically imports a validated JSON backup into Dexie (`replace` or `merge`):
 * - Creates an automatic pre-import snapshot in `export_snapshots` FIRST.
 * - Preserves `export_snapshots` even in `replace` mode (`P1-3`).
 * - Rewrites rows inside ONE atomic Dexie transaction so partial writes are impossible.
 */
export async function importLocalBackup(
  db: MirrorDatabase,
  rawText: string,
  mode: 'replace' | 'merge',
  opts?: { userId?: string; now?: Date; transport?: SyncTransport | null },
): Promise<ImportBackupResult> {
  const validation = await validateImportBackup(rawText);
  if (!validation.ok || !validation.backup || !validation.recordCounts) {
    const err = new Error(
      `import_validation_error:${validation.errorCode ?? 'invalid_schema'}:${validation.firstInvalidPath ?? 'root'}`,
    );
    throw err;
  }

  const userId = await resolveActiveUserId(db, opts);
  const nowIso = resolveNowIso(opts);

  // Automatic pre-import backup audit record preserved across replace (P1-3, §8.1)
  const existingTables = await readAllTablesForUser(db, userId);
  const existingJson = JSON.stringify(existingTables);
  const existingBytes = new TextEncoder().encode(existingJson).byteLength;
  const { recordCounts: existingCounts } = countBackupRecords(existingTables);
  const preImportSnapshot: ExportSnapshotRow = {
    id: generateUuid(),
    user_id: userId,
    schema_version: CURRENT_SCHEMA_VERSION,
    record_counts: existingCounts,
    byte_size: existingBytes,
    restore_tested_at: null,
    restore_ok: null,
    note: 'pre-import-auto',
    created_at: nowIso,
    server_updated_at: nowIso,
    sync_seq: 0,
  };

  const tables = validation.backup.tables;
  const normalizedTables = {} as Record<PublicTableName, unknown[]>;
  for (const name of ALL_PUBLIC_TABLES) {
    const rows = tables[name] ?? [];
    if (name === 'profiles') {
      normalizedTables[name] = rows.map((p) => ({
        ...p,
        id: userId,
      }));
    } else if (name === 'export_snapshots') {
      normalizedTables[name] = [
        ...rows.map((r) => ({
          ...r,
          user_id: userId,
        })),
        preImportSnapshot,
      ];
    } else {
      normalizedTables[name] = rows.map((r) => ({
        ...(r as unknown as Record<string, unknown>),
        user_id: userId,
      }));
    }
  }

  // Cloud-first atomic import (P1-1): commit on Postgres BEFORE mutating Dexie.
  // If the RPC rejects, Dexie stays completely untouched with zero split-brain.
  let syncedToCloud = false;
  if (opts?.transport) {
    const rpcPayload = buildSnapshotRpcPayloadFromTables(
      normalizedTables as unknown as BackupTablesPayload,
    );
    try {
      await opts.transport.importUserSnapshot(rpcPayload, mode);
      syncedToCloud = true;
    } catch (err) {
      throw new Error(
        `cloud_import_error:${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  const dexieTables = [
    ...ALL_PUBLIC_TABLES.map((name) => getEntityTable(db, name)),
    db.outbox,
  ];

  await db.transaction('rw', dexieTables, async () => {
    await db.export_snapshots.put(preImportSnapshot);

    if (mode === 'replace') {
      for (const name of ALL_PUBLIC_TABLES) {
        if (name === 'export_snapshots') {
          // P1-3: NEVER wipe export_snapshots during replace so audit trail & pre-import backup survive!
          continue;
        }
        const table = getEntityTable(db, name);
        await table.clear();
      }
      await db.outbox.clear();
    }

    for (const name of ALL_PUBLIC_TABLES) {
      const table = getEntityTable(db, name);
      const rows = tables[name];
      if (!rows || rows.length === 0) continue;

      if (name === 'profiles') {
        for (const p of rows) {
          const normalized = {
            ...p,
            id: userId,
          };
          await table.put(normalized as never);
        }
      } else {
        const normalizedRows = rows.map((r) => ({
          ...r,
          user_id: userId,
        }));
        await table.bulkPut(normalizedRows as never[]);
      }
    }
  });

  return {
    mode,
    syncedToCloud,
    preImportSnapshot,
    recordCounts: validation.recordCounts,
    totalRows: validation.totalRows ?? 0,
    sha256: validation.backup.sha256,
  };
}

/**
 * Resets all local user data (`§5.5`, `§10.8`) ONLY after confirming a valid export snapshot exists
 * and confirmation keyword matches (`مسح` in Arabic or `RESET` in English).
 * When `preserveAuthenticatedUser` is supplied (P1-2), keeps `active_user_id` and the preserved
 * `export_snapshots` row inside the exact same transaction (mirroring Postgres `0005` `reset_user_data`).
 */
export async function resetLocalData(
  db: MirrorDatabase,
  input: {
    confirmWord: string;
    locale: 'ar' | 'en';
    exportSnapshotId: string;
    preserveAuthenticatedUser?: {
      userId: string;
      preservedSnapshot: ExportSnapshotRow;
    };
  },
): Promise<void> {
  const expectedWord = input.locale === 'ar' ? 'مسح' : 'RESET';
  if (input.confirmWord.trim() !== expectedWord) {
    throw new Error('reset_confirmation_mismatch');
  }
  const snapshot = await db.export_snapshots.get(input.exportSnapshotId);
  if (!snapshot) {
    throw new Error('reset_requires_export_snapshot');
  }
  if (input.preserveAuthenticatedUser) {
    uuidSchema.parse(input.preserveAuthenticatedUser.userId);
  }

  const allTables = [
    ...ALL_PUBLIC_TABLES.map((name) => getEntityTable(db, name)),
    db.outbox,
    db.meta,
  ];
  const nowIso = new Date().toISOString();

  await db.transaction('rw', allTables, async () => {
    for (const table of allTables) {
      await table.clear();
    }
    if (input.preserveAuthenticatedUser) {
      const { userId, preservedSnapshot } = input.preserveAuthenticatedUser;
      await db.meta.put({
        key: ACTIVE_USER_META_KEY,
        value: userId,
        updated_at: nowIso,
      });
      await db.export_snapshots.put({
        ...preservedSnapshot,
        user_id: userId,
      });
    }
  });
}

export function getDefaultLocalUserId(): string {
  return LOCAL_USER_ID;
}
