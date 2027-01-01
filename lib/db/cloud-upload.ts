import {
  ALL_PUBLIC_TABLES,
  LOCAL_USER_ID,
} from '@/lib/data/constants';
import type { BackupTablesPayload } from '@/lib/data/export-import';
import {
  ACTIVE_USER_META_KEY,
  setActiveUserId,
} from '@/lib/data/repositories/base';
import { clearLocalOutbox } from '@/lib/db/outbox';
import {
  getEntityTable,
  type MirrorDatabase,
} from '@/lib/db/schema';
import type { MirrorSyncEngine } from '@/lib/db/sync';
import {
  stripServerManagedColumns,
  type SnapshotRpcPayload,
  type SyncTransport,
} from '@/lib/db/sync-transport';
import type { LogRow, PublicTableName } from '@/lib/supabase/types';

export type CloudUploadStage =
  | 'checking'
  | 'uploading'
  | 'migrating_local'
  | 'pulling'
  | 'done'
  | 'error';

export interface CloudUploadResult {
  ok: boolean;
  uploadedLocal: boolean;
  synced: boolean;
  error?: string;
}

const MEANINGFUL_DATA_TABLES: readonly PublicTableName[] = [
  'periods',
  'goals',
  'stage_items',
  'actions',
  'logs',
  'day_marks',
  'action_exceptions',
  'negative_habits',
  'negative_occurrences',
  'templates',
  'week_snapshots',
  'week_targets',
  'goal_week_snapshots',
  'export_snapshots',
] as const;

const ARRAY_PAYLOAD_TABLES = [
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

function sortLogsForSnapshot(rows: readonly LogRow[]): LogRow[] {
  return [...rows].sort((a, b) => {
    const kindA = a.kind === 'entry' ? 0 : 1;
    const kindB = b.kind === 'entry' ? 0 : 1;
    if (kindA !== kindB) return kindA - kindB;
    if (a.seq !== b.seq) return a.seq - b.seq;
    return a.logged_at.localeCompare(b.logged_at);
  });
}

/**
 * Projects an in-memory 23-table snapshot into the exact JSONB contract expected by
 * `upload_local_snapshot` and `import_user_snapshot` in `0005_atomic_sync_and_import_rpcs.sql`:
 * singular `profile` + 22 arrays, logs sorted (`entry` before `correction`, then `seq, logged_at`),
 * and server-managed columns stripped.
 */
export function buildSnapshotRpcPayloadFromTables(
  tables: Partial<BackupTablesPayload>,
): SnapshotRpcPayload {
  const payload = {} as Record<string, unknown>;

  const profiles = tables.profiles ?? [];
  if (profiles.length > 0 && profiles[0]) {
    const cleanProfile = stripServerManagedColumns(
      'profiles',
      profiles[0] as unknown as Record<string, unknown>,
    );
    delete cleanProfile.id;
    payload.profile = cleanProfile;
  }

  for (const tableName of ARRAY_PAYLOAD_TABLES) {
    const rawRows = (tables[tableName] ?? []) as unknown as Record<
      string,
      unknown
    >[];
    const orderedRows =
      tableName === 'logs'
        ? (sortLogsForSnapshot(rawRows as unknown as LogRow[]) as unknown as Record<
            string,
            unknown
          >[])
        : rawRows;

    payload[tableName] = orderedRows.map((row) =>
      stripServerManagedColumns(tableName, row),
    );
  }

  return payload as unknown as SnapshotRpcPayload;
}

/**
 * Reads all rows owned by `userId` from Dexie and builds the `0005` RPC payload.
 */
export async function buildSnapshotRpcPayload(
  db: MirrorDatabase,
  userId: string = LOCAL_USER_ID,
): Promise<SnapshotRpcPayload> {
  const tables = {} as Record<PublicTableName, unknown[]>;

  for (const tableName of ALL_PUBLIC_TABLES) {
    if (tableName === 'profiles') {
      const profile = await db.profiles.get(userId);
      tables.profiles = profile ? [profile] : [];
    } else {
      const table = getEntityTable(db, tableName);
      const rows = await table.where('user_id').equals(userId).toArray();
      tables[tableName] = rows;
    }
  }

  return buildSnapshotRpcPayloadFromTables(
    tables as unknown as BackupTablesPayload,
  );
}

/** Checks whether anonymous local storage holds any real user data beyond an empty default profile. */
export async function hasMeaningfulLocalData(
  db: MirrorDatabase,
  localUserId: string = LOCAL_USER_ID,
): Promise<boolean> {
  for (const tableName of MEANINGFUL_DATA_TABLES) {
    const table = getEntityTable(db, tableName);
    const count = await table.where('user_id').equals(localUserId).count();
    if (count > 0) return true;
  }
  return false;
}

/**
 * Atomically rewrites local Dexie ownership from `fromUserId` to `toUserId`,
 * clears the pre-auth outbox (ADR-16 #3), and stores `active_user_id = toUserId` in `db.meta`.
 * Must ONLY be invoked AFTER `upload_local_snapshot` succeeds on the server!
 */
export async function migrateLocalOwnershipToUser(
  db: MirrorDatabase,
  fromUserId: string,
  toUserId: string,
  nowIso: string = new Date().toISOString(),
): Promise<void> {
  const allTables = [
    ...ALL_PUBLIC_TABLES.map((name) => getEntityTable(db, name)),
    db.outbox,
    db.meta,
  ];

  await db.transaction('rw', allTables, async () => {
    const localProfile = await db.profiles.get(fromUserId);
    const existingTargetProfile = await db.profiles.get(toUserId);

    if (localProfile) {
      if (!existingTargetProfile) {
        await db.profiles.put({
          ...localProfile,
          id: toUserId,
          updated_at: nowIso,
        });
      }
      if (fromUserId !== toUserId) {
        await db.profiles.delete(fromUserId);
      }
    }

    if (fromUserId !== toUserId) {
      for (const tableName of ALL_PUBLIC_TABLES) {
        if (tableName === 'profiles') continue;
        const table = getEntityTable(db, tableName);
        const rows = await table.where('user_id').equals(fromUserId).toArray();
        if (rows.length === 0) continue;
        const rewritten = rows.map((row) => ({
          ...(row as unknown as Record<string, unknown>),
          user_id: toUserId,
        }));
        await table.bulkPut(rewritten as never[]);
      }
    }

    await clearLocalOutbox(db);
    await db.meta.put({
      key: ACTIVE_USER_META_KEY,
      value: toUserId,
      updated_at: nowIso,
    });
  });
}

/**
 * Atomic initial local-to-cloud upload (`ADR-06`, `ADR-12`, `ADR-16 #3`):
 * 1. If no meaningful local data under `LOCAL_USER_ID`: switches `active_user_id` and pulls cloud data.
 * 2. If meaningful local data exists: calls `transport.uploadLocalSnapshot(payload)`.
 *    - On failure: leaves ALL `LOCAL_USER_ID` rows and `outbox` untouched!
 *    - On success: rewrites local Dexie ownership in ONE tx, clears pre-auth outbox, then triggers `syncEngine.pullFullFromCloud()` to stamp `sync_seq` and merge any records from other devices.
 */
export async function uploadLocalDataToCloud(
  db: MirrorDatabase,
  transport: SyncTransport,
  authUserId: string,
  options?: {
    syncEngine?: MirrorSyncEngine;
    onProgress?: (stage: CloudUploadStage) => void;
    nowIso?: string;
  },
): Promise<CloudUploadResult> {
  const onProgress = options?.onProgress;
  const nowIso = options?.nowIso ?? new Date().toISOString();

  try {
    onProgress?.('checking');
    const hasLocal = await hasMeaningfulLocalData(db, LOCAL_USER_ID);

    if (!hasLocal) {
      await setActiveUserId(db, authUserId, nowIso);
      await clearLocalOutbox(db);
      if (options?.syncEngine) {
        onProgress?.('pulling');
        await options.syncEngine.pullFullFromCloud();
      }
      onProgress?.('done');
      return { ok: true, uploadedLocal: false, synced: Boolean(options?.syncEngine) };
    }

    onProgress?.('uploading');
    const payload = await buildSnapshotRpcPayload(db, LOCAL_USER_ID);
    await transport.uploadLocalSnapshot(payload);

    onProgress?.('migrating_local');
    await migrateLocalOwnershipToUser(db, LOCAL_USER_ID, authUserId, nowIso);

    if (options?.syncEngine) {
      onProgress?.('pulling');
      await options.syncEngine.pullFullFromCloud();
    }

    onProgress?.('done');
    return { ok: true, uploadedLocal: true, synced: Boolean(options?.syncEngine) };
  } catch (err) {
    onProgress?.('error');
    return {
      ok: false,
      uploadedLocal: false,
      synced: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
