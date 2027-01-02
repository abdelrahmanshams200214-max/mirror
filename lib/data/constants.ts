import type { PublicTableName } from '@/lib/supabase/types';

/** Fixed local-only anonymous UUID valid across Zod & Dexie (ADR-16 #3). */
export const LOCAL_USER_ID = '00000000-0000-0000-0000-000000000000' as const;

export const DEFAULT_TIMEZONE = 'Africa/Cairo' as const;
export const DEFAULT_WEEK_START = 6 as const;
export const DEFAULT_UNIT = 'مرة' as const;

export const SYNC_PAGE_LIMIT = 500 as const;
export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 50_000 as const;
export const CURRENT_SCHEMA_VERSION = 1 as const;
export const APP_VERSION = '1.4.1' as const;
export const MIN_NATIVE_VERSION = '1.4.0' as const;

export const ALL_PUBLIC_TABLES: readonly PublicTableName[] = [
  'profiles',
  'periods',
  'goals',
  'stage_items',
  'actions',
  'action_goal_links',
  'action_targets',
  'logs',
  'week_targets',
  'week_snapshots',
  'goal_week_snapshots',
  'goal_completions',
  'day_marks',
  'action_exceptions',
  'goal_links',
  'negative_habits',
  'negative_occurrences',
  'templates',
  'timer_sessions',
  'goal_changes',
  'action_adjustments',
  'export_snapshots',
  'sync_conflicts',
] as const;

/**
 * Exact 12 tables with a `deleted_at` column (ADR-16 #2).
 * `softDelete` is strictly restricted to this set at compile-time and runtime.
 */
export const SOFT_DELETABLE_TABLES = [
  'periods',
  'goals',
  'stage_items',
  'actions',
  'logs',
  'goal_completions',
  'day_marks',
  'action_exceptions',
  'goal_links',
  'negative_habits',
  'negative_occurrences',
  'templates',
] as const;

export type SoftDeletableTableName = (typeof SOFT_DELETABLE_TABLES)[number];

const SOFT_DELETABLE_SET: ReadonlySet<string> = new Set<string>(
  SOFT_DELETABLE_TABLES,
);

export function isSoftDeletableTable(
  table: PublicTableName,
): table is SoftDeletableTableName {
  return SOFT_DELETABLE_SET.has(table);
}

export const OUTBOX_OPERATIONS = [
  'upsert',
  'soft_delete',
  'rpc_log_correction',
] as const;

export type OutboxOperation = (typeof OUTBOX_OPERATIONS)[number];

export type OutboxStatus = 'pending' | 'inflight' | 'failed';
