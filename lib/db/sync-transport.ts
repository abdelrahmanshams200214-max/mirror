import type { SupabaseClient } from '@supabase/supabase-js';
import type { SoftDeletableTableName } from '@/lib/data/constants';
import type { TableRowOf } from '@/lib/db/schema';
import type {
  Database,
  Json,
  LogRow,
  LogScope,
  PublicTableName,
} from '@/lib/supabase/types';

export interface LogCorrectionRpcParams {
  p_action_id: string;
  p_log_date: string;
  p_quantity: number;
  p_scope: LogScope;
  p_supersedes: string[];
  p_device_id: string;
  p_note: string | null;
  p_id: string | null;
  p_logged_at: string | null;
  p_client_mutation_id: string | null;
}

/**
 * Exact JSONB payload contract expected by `0005_atomic_sync_and_import_rpcs.sql`:
 * - `profile` (singular object, optional)
 * - 22 array tables matching the exact SQL table names.
 */
export interface SnapshotRpcPayload {
  profile?: Record<string, unknown>;
  periods: Record<string, unknown>[];
  goals: Record<string, unknown>[];
  stage_items: Record<string, unknown>[];
  actions: Record<string, unknown>[];
  action_goal_links: Record<string, unknown>[];
  action_targets: Record<string, unknown>[];
  logs: Record<string, unknown>[];
  week_targets: Record<string, unknown>[];
  week_snapshots: Record<string, unknown>[];
  goal_week_snapshots: Record<string, unknown>[];
  goal_completions: Record<string, unknown>[];
  day_marks: Record<string, unknown>[];
  action_exceptions: Record<string, unknown>[];
  goal_links: Record<string, unknown>[];
  negative_habits: Record<string, unknown>[];
  negative_occurrences: Record<string, unknown>[];
  templates: Record<string, unknown>[];
  timer_sessions: Record<string, unknown>[];
  goal_changes: Record<string, unknown>[];
  action_adjustments: Record<string, unknown>[];
  export_snapshots: Record<string, unknown>[];
  sync_conflicts: Record<string, unknown>[];
}

export interface SyncTransport {
  upsertRow<T extends PublicTableName>(
    table: T,
    row: Record<string, unknown>,
  ): Promise<TableRowOf<T> | null>;
  softDeleteRow<T extends SoftDeletableTableName>(
    table: T,
    rowId: string,
    deletedAt: string,
    updatedAt: string,
  ): Promise<TableRowOf<T> | null>;
  rpcLogCorrection(params: LogCorrectionRpcParams): Promise<LogRow>;
  pullPage<T extends PublicTableName>(
    table: T,
    afterSyncSeq: number,
    limit: number,
  ): Promise<TableRowOf<T>[]>;
  uploadLocalSnapshot(payload: SnapshotRpcPayload): Promise<Json>;
  importUserSnapshot(
    payload: SnapshotRpcPayload,
    mode: 'replace' | 'merge',
  ): Promise<Json>;
  resetUserData(confirmWord: string, exportSnapshotId: string): Promise<Json>;
}

/**
 * Strips server-managed columns (`sync_seq`, `server_updated_at`, and `logs.server_at`)
 * before sending rows to Postgres so triggers assign authoritative timestamps & sequences (ADR-04, ADR-12).
 */
export function stripServerManagedColumns(
  table: PublicTableName,
  row: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (key === 'sync_seq' || key === 'server_updated_at') continue;
    if (table === 'logs' && key === 'server_at') continue;
    out[key] = value;
  }
  return out;
}

interface PostgrestErrorShape {
  message?: string;
  code?: string;
  status?: number;
  details?: string;
}

interface PostgrestResult<T> {
  data: T | null;
  error: PostgrestErrorShape | null;
}

/**
 * Immutable snapshot tables whose Postgres composite UNIQUE constraints
 * must use `ON CONFLICT (...) DO NOTHING` (`ignoreDuplicates: true`) during multi-device sync
 * (matches `0005_atomic_sync_and_import_rpcs.sql`).
 */
export const SNAPSHOT_CONFLICT_TARGETS: Partial<Record<PublicTableName, string>> = {
  week_targets: 'action_id,week_start',
  week_snapshots: 'user_id,week_start',
  goal_week_snapshots: 'goal_id,week_start',
};

interface PostgrestQueryBuilder {
  upsert(
    values: Record<string, unknown>,
    options?: { onConflict?: string; ignoreDuplicates?: boolean },
  ): {
    select(): {
      maybeSingle(): Promise<PostgrestResult<Record<string, unknown>>>;
    };
  };
  update(values: Record<string, unknown>): {
    eq(
      column: string,
      value: string,
    ): {
      eq(
        column: string,
        value: string,
      ): {
        select(): {
          maybeSingle(): Promise<PostgrestResult<Record<string, unknown>>>;
        };
      };
    };
  };
  select(columns: string): {
    eq(
      column: string,
      value: string,
    ): {
      gt(
        column: string,
        value: number,
      ): {
        order(
          column: string,
          options: { ascending: boolean },
        ): {
          limit(
            count: number,
          ): Promise<PostgrestResult<Record<string, unknown>[]>>;
        };
      };
    };
  };
}

interface PostgrestInvoker {
  from(table: PublicTableName): PostgrestQueryBuilder;
  rpc(
    fn: string,
    args: Record<string, unknown>,
  ): Promise<PostgrestResult<unknown>>;
}

function wrapSupabaseError(
  err: PostgrestErrorShape,
): Error & { code?: string; status?: number } {
  const wrapped = new Error(err.message ?? 'supabase_transport_error') as Error & {
    code?: string;
    status?: number;
  };
  if (typeof err.code === 'string') wrapped.code = err.code;
  if (typeof err.status === 'number') wrapped.status = err.status;
  return wrapped;
}

/**
 * Production Supabase browser transport adhering strictly to `0002_guards.sql` and `0005_atomic_sync_and_import_rpcs.sql`.
 */
export function createSupabaseSyncTransport(
  supabase: SupabaseClient<Database>,
  userId: string,
): SyncTransport {
  const client = supabase as unknown as PostgrestInvoker;

  return {
    async upsertRow<T extends PublicTableName>(
      table: T,
      row: Record<string, unknown>,
    ): Promise<TableRowOf<T> | null> {
      const clean = stripServerManagedColumns(table, row);
      if (table === 'profiles') {
        clean.id = userId;
      } else {
        clean.user_id = userId;
      }

      const conflictTarget = SNAPSHOT_CONFLICT_TARGETS[table];
      const upsertOptions = conflictTarget
        ? { onConflict: conflictTarget, ignoreDuplicates: true }
        : { onConflict: 'id' };

      const { data, error } = await client
        .from(table)
        .upsert(clean, upsertOptions)
        .select()
        .maybeSingle();

      if (error) {
        throw wrapSupabaseError(error);
      }
      return (data as unknown as TableRowOf<T> | null) ?? null;
    },

    async softDeleteRow<T extends SoftDeletableTableName>(
      table: T,
      rowId: string,
      deletedAt: string,
      updatedAt: string,
    ): Promise<TableRowOf<T> | null> {
      // `goal_completions` does not have an `updated_at` column in 0001_schema.sql
      const patch: Record<string, unknown> =
        table === 'goal_completions'
          ? { deleted_at: deletedAt }
          : { deleted_at: deletedAt, updated_at: updatedAt };

      const { data, error } = await client
        .from(table)
        .update(patch)
        .eq('id', rowId)
        .eq('user_id', userId)
        .select()
        .maybeSingle();

      if (error) {
        throw wrapSupabaseError(error);
      }
      return (data as unknown as TableRowOf<T> | null) ?? null;
    },

    async rpcLogCorrection(params: LogCorrectionRpcParams): Promise<LogRow> {
      const { data, error } = await client.rpc('log_correction', {
        p_action_id: params.p_action_id,
        p_log_date: params.p_log_date,
        p_quantity: params.p_quantity,
        p_scope: params.p_scope,
        p_supersedes: params.p_supersedes,
        p_device_id: params.p_device_id,
        p_note: params.p_note,
        p_id: params.p_id,
        p_logged_at: params.p_logged_at,
        p_client_mutation_id: params.p_client_mutation_id,
      });

      if (error) {
        throw wrapSupabaseError(error);
      }
      return data as LogRow;
    },

    async pullPage<T extends PublicTableName>(
      table: T,
      afterSyncSeq: number,
      limit: number,
    ): Promise<TableRowOf<T>[]> {
      const ownerCol = table === 'profiles' ? 'id' : 'user_id';
      const { data, error } = await client
        .from(table)
        .select('*')
        .eq(ownerCol, userId)
        .gt('sync_seq', afterSyncSeq)
        .order('sync_seq', { ascending: true })
        .limit(limit);

      if (error) {
        throw wrapSupabaseError(error);
      }
      return (data as unknown as TableRowOf<T>[] | null) ?? [];
    },

    async uploadLocalSnapshot(payload: SnapshotRpcPayload): Promise<Json> {
      const { data, error } = await client.rpc('upload_local_snapshot', {
        p_payload: payload as unknown as Json,
      });
      if (error) {
        throw wrapSupabaseError(error);
      }
      return data as Json;
    },

    async importUserSnapshot(
      payload: SnapshotRpcPayload,
      mode: 'replace' | 'merge',
    ): Promise<Json> {
      const { data, error } = await client.rpc('import_user_snapshot', {
        p_payload: payload as unknown as Json,
        p_mode: mode,
      });
      if (error) {
        throw wrapSupabaseError(error);
      }
      return data as Json;
    },

    async resetUserData(
      confirmWord: string,
      exportSnapshotId: string,
    ): Promise<Json> {
      const { data, error } = await client.rpc('reset_user_data', {
        p_confirm: confirmWord,
        p_export_snapshot_id: exportSnapshotId,
      });
      if (error) {
        throw wrapSupabaseError(error);
      }
      return data as Json;
    },
  };
}
