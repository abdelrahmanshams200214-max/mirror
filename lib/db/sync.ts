import {
  isExplicitAuthRejection,
  isNetworkAuthError,
} from '@/lib/auth/session-manager';
import {
  isSoftDeletableTable,
  SYNC_PAGE_LIMIT,
} from '@/lib/data/constants';
import { getOrCreateDeviceId } from '@/lib/data/repositories/base';
import {
  acknowledgeOutboxMutation,
  markOutboxFailed,
  markOutboxInflight,
} from '@/lib/db/outbox';
import {
  getEntityTable,
  type MirrorDatabase,
  type OutboxEntry,
  type TableRowOf,
} from '@/lib/db/schema';
import {
  stripServerManagedColumns,
  type LogCorrectionRpcParams,
  type SyncTransport,
} from '@/lib/db/sync-transport';
import type { LogScope, PublicTableName } from '@/lib/supabase/types';

export type SyncState = 'idle' | 'syncing' | 'offline' | 'error' | 'local_only';

export const LAST_SYNC_AT_META_KEY = 'last_sync_at' as const;
export const SYNC_CURSOR_PREFIX = 'sync_cursor:' as const;
export const MAX_OUTBOX_ATTEMPTS = 5 as const;

/**
 * FK-safe table pull order for delta & full sync across all 23 tables (ADR-04).
 */
export const PULL_TABLE_ORDER: readonly PublicTableName[] = [
  'profiles',
  'periods',
  'goals',
  'stage_items',
  'actions',
  'action_targets',
  'action_goal_links',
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

export interface SyncCursor {
  table: PublicTableName;
  lastSyncSeq: number;
}

export interface SyncPullRequest {
  table: PublicTableName;
  afterSyncSeq: number;
  limit: number;
}

export interface SyncPullPage<T extends PublicTableName> {
  table: T;
  rows: readonly TableRowOf<T>[];
  nextSyncSeq: number;
  hasMore: boolean;
}

export interface SyncPushResult {
  acknowledgedSeqs: readonly number[];
  failed: ReadonlyArray<{
    seq: number;
    clientMutationId: string;
    reason: string;
    retryable: boolean;
  }>;
  stoppedOffline?: boolean;
  stoppedAuth?: boolean;
}

export interface SyncStatusSummary {
  state: SyncState;
  pendingCount: number;
  failedCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}

/**
 * Single-flight auth refresh guard contract (v1.1):
 * coalesces concurrent 401 refresh calls so parallel sync pages never race token rotation.
 */
export interface SingleFlightAuthGuard {
  ensureValidAccessToken(forceRefresh?: boolean): Promise<string | null>;
}

/**
 * Sync engine contract wired to Supabase in Milestone v1.1 (ADR-04, ADR-12, ADR-16).
 */
export interface SyncEngine {
  pushOutboxBatch(entries: readonly OutboxEntry[]): Promise<SyncPushResult>;
  pullTablePage<T extends PublicTableName>(
    request: SyncPullRequest & { table: T },
  ): Promise<SyncPullPage<T>>;
  syncAll(): Promise<SyncStatusSummary>;
  getStatus(): Promise<SyncStatusSummary>;
}

function getSnapshotNaturalKey(
  table: PublicTableName,
  row: Record<string, unknown>,
): string | null {
  if (table === 'week_targets') {
    return `${String(row.action_id)}|${String(row.week_start)}`;
  }
  if (table === 'week_snapshots') {
    return `${String(row.user_id)}|${String(row.week_start)}`;
  }
  if (table === 'goal_week_snapshots') {
    return `${String(row.goal_id)}|${String(row.week_start)}`;
  }
  return null;
}

function isSnapshotTable(table: PublicTableName): boolean {
  return (
    table === 'week_targets' ||
    table === 'week_snapshots' ||
    table === 'goal_week_snapshots'
  );
}

/**
 * Builds a bounded `sync_seq` pull request enforcing `LIMIT <= 500` and non-negative monotonic cursor (ADR-04).
 */
export function buildSyncPullRequest(
  table: PublicTableName,
  afterSyncSeq: number,
  requestedLimit: number = SYNC_PAGE_LIMIT,
): SyncPullRequest {
  const safeCursor =
    Number.isFinite(afterSyncSeq) && afterSyncSeq > 0
      ? Math.floor(afterSyncSeq)
      : 0;
  const clampedLimit = Math.max(
    1,
    Math.min(SYNC_PAGE_LIMIT, Math.floor(requestedLimit || SYNC_PAGE_LIMIT)),
  );
  return {
    table,
    afterSyncSeq: safeCursor,
    limit: clampedLimit,
  };
}

export function syncCursorMetaKey(table: PublicTableName): string {
  return `${SYNC_CURSOR_PREFIX}${table}`;
}

export interface MirrorSyncEngineOptions {
  db: MirrorDatabase;
  transport: SyncTransport;
  userId: string;
  authGuard?: SingleFlightAuthGuard;
  isOnline?: () => boolean;
  nowIso?: () => string;
  onStatusChange?: (status: SyncStatusSummary) => void;
}

function toCorrectionParams(
  entry: OutboxEntry,
  deviceId: string,
): LogCorrectionRpcParams {
  const p = entry.payload;
  const rawScope = p.scope;
  const scope: LogScope = rawScope === 'day' ? 'day' : 'row';
  const supersedes = Array.isArray(p.supersedes)
    ? p.supersedes.filter((s): s is string => typeof s === 'string')
    : [];

  return {
    p_action_id: String(p.action_id ?? ''),
    p_log_date: String(p.log_date ?? ''),
    p_quantity: Number(p.quantity ?? 0),
    p_scope: scope,
    p_supersedes: supersedes,
    p_device_id: deviceId,
    p_note: typeof p.note === 'string' ? p.note : null,
    p_id: entry.row_id,
    p_logged_at: typeof p.logged_at === 'string' ? p.logged_at : null,
    p_client_mutation_id: entry.client_mutation_id,
  };
}

/**
 * Production offline-first delta sync engine (ADR-04, ADR-12, ADR-16):
 * - Single-flight mutex preventing concurrent overlapping sync runs
 * - Causal `++seq` outbox push routing corrections strictly through `rpc('log_correction')`
 * - Bounded `sync_seq > cursor LIMIT 500` pull across all 23 tables (0 dropped equal-timestamp rows)
 * - Offline resilience (network failures pause cleanly without burning retry attempts)
 */
export class MirrorSyncEngine implements SyncEngine {
  private readonly db: MirrorDatabase;
  private readonly transport: SyncTransport;
  private readonly userId: string;
  private readonly authGuard?: SingleFlightAuthGuard;
  private readonly isOnlineFn: () => boolean;
  private readonly nowIsoFn: () => string;
  private readonly onStatusChange?: (status: SyncStatusSummary) => void;

  private currentState: SyncState = 'idle';
  private lastError: string | null = null;
  private activeSyncPromise: Promise<SyncStatusSummary> | null = null;
  private queuedFollowUp = false;

  constructor(options: MirrorSyncEngineOptions) {
    this.db = options.db;
    this.transport = options.transport;
    this.userId = options.userId;
    this.authGuard = options.authGuard;
    this.isOnlineFn =
      options.isOnline ??
      (() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
    this.nowIsoFn = options.nowIso ?? (() => new Date().toISOString());
    this.onStatusChange = options.onStatusChange;
  }

  private async emitStatus(): Promise<SyncStatusSummary> {
    const summary = await this.getStatus();
    this.onStatusChange?.(summary);
    return summary;
  }

  async getStatus(): Promise<SyncStatusSummary> {
    const [allOutbox, lastSyncedMeta] = await Promise.all([
      this.db.outbox.toArray(),
      this.db.meta.get(LAST_SYNC_AT_META_KEY),
    ]);
    let pendingCount = 0;
    let failedCount = 0;
    for (const entry of allOutbox) {
      if (entry.status === 'failed') failedCount++;
      else pendingCount++;
    }

    const effectiveState: SyncState = !this.isOnlineFn()
      ? 'offline'
      : this.currentState;

    return {
      state: effectiveState,
      pendingCount,
      failedCount,
      lastSyncedAt: lastSyncedMeta?.value ?? null,
      lastError: this.lastError,
    };
  }

  private async recoverStuckInflight(): Promise<void> {
    const stuck = await this.db.outbox
      .where('status')
      .equals('inflight')
      .toArray();
    if (stuck.length === 0) return;
    const nowIso = this.nowIsoFn();
    await this.db.transaction('rw', [this.db.outbox], async () => {
      for (const item of stuck) {
        if (typeof item.seq === 'number') {
          await this.db.outbox.update(item.seq, {
            status: 'pending',
            updated_at: nowIso,
          });
        }
      }
    });
  }

  private async executeOutboxEntry(
    entry: OutboxEntry,
    deviceId: string,
  ): Promise<TableRowOf<PublicTableName> | null> {
    if (entry.op === 'rpc_log_correction') {
      const params = toCorrectionParams(entry, deviceId);
      return this.transport.rpcLogCorrection(params);
    }

    if (entry.op === 'soft_delete') {
      if (!isSoftDeletableTable(entry.table)) {
        throw new Error(`soft_delete_forbidden_table:${entry.table}`);
      }
      const deletedAt =
        typeof entry.payload.deleted_at === 'string'
          ? entry.payload.deleted_at
          : this.nowIsoFn();
      const updatedAt =
        typeof entry.payload.updated_at === 'string'
          ? entry.payload.updated_at
          : deletedAt;
      return this.transport.softDeleteRow(
        entry.table,
        entry.row_id,
        deletedAt,
        updatedAt,
      );
    }

    const clean = stripServerManagedColumns(entry.table, entry.payload);
    if (entry.table === 'profiles') {
      clean.id = this.userId;
    } else {
      clean.user_id = this.userId;
    }
    return this.transport.upsertRow(entry.table, clean);
  }

  private async runWithAuthRetry<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      if (isExplicitAuthRejection(err) && this.authGuard) {
        const refreshed = await this.authGuard.ensureValidAccessToken(true);
        if (refreshed) {
          return await fn();
        }
      }
      throw err;
    }
  }

  async pushOutboxBatch(
    entries: readonly OutboxEntry[],
  ): Promise<SyncPushResult> {
    const acknowledgedSeqs: number[] = [];
    const failed: Array<{
      seq: number;
      clientMutationId: string;
      reason: string;
      retryable: boolean;
    }> = [];

    if (!this.isOnlineFn()) {
      return { acknowledgedSeqs, failed, stoppedOffline: true };
    }

    const ordered = [...entries].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
    const deviceId = await getOrCreateDeviceId(this.db);

    for (const entry of ordered) {
      const seq = entry.seq;
      if (typeof seq !== 'number') continue;

      if (!this.isOnlineFn()) {
        return { acknowledgedSeqs, failed, stoppedOffline: true };
      }

      const nowIso = this.nowIsoFn();
      await markOutboxInflight(this.db, seq, nowIso);

      try {
        const serverRow = await this.runWithAuthRetry(() =>
          this.executeOutboxEntry(entry, deviceId),
        );

        const entityTable = getEntityTable(this.db, entry.table);
        await this.db.transaction('rw', [entityTable, this.db.outbox], async () => {
          await acknowledgeOutboxMutation(this.db, seq);
          if (serverRow) {
            // Only overwrite local row with server-stamped copy if no newer queued mutation targets the same row
            const remainingForRow = await this.db.outbox
              .where('[table+row_id]')
              .equals([entry.table, entry.row_id])
              .count();
            if (remainingForRow === 0) {
              await entityTable.put(serverRow as never);
            }
          }
        });

        acknowledgedSeqs.push(seq);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);

        if (isExplicitAuthRejection(err)) {
          await this.db.outbox.update(seq, {
            status: 'pending',
            updated_at: this.nowIsoFn(),
          });
          return { acknowledgedSeqs, failed, stoppedAuth: true };
        }

        if (isNetworkAuthError(err, this.isOnlineFn())) {
          // Preserve entry as pending without burning retry attempts due to network drop
          await this.db.outbox.update(seq, {
            status: 'pending',
            updated_at: this.nowIsoFn(),
          });
          return { acknowledgedSeqs, failed, stoppedOffline: true };
        }

        await markOutboxFailed(this.db, seq, msg, this.nowIsoFn());
        failed.push({
          seq,
          clientMutationId: entry.client_mutation_id,
          reason: msg,
          retryable: entry.attempts + 1 < MAX_OUTBOX_ATTEMPTS,
        });
      }
    }

    return { acknowledgedSeqs, failed };
  }

  async pullTablePage<T extends PublicTableName>(
    request: SyncPullRequest & { table: T },
  ): Promise<SyncPullPage<T>> {
    const bounded = buildSyncPullRequest(
      request.table,
      request.afterSyncSeq,
      request.limit,
    );

    const rows = await this.runWithAuthRetry(() =>
      this.transport.pullPage(request.table, bounded.afterSyncSeq, bounded.limit),
    );

    let maxSeq = bounded.afterSyncSeq;
    for (const row of rows) {
      const seqVal = Number((row as { sync_seq?: unknown }).sync_seq ?? 0);
      if (Number.isFinite(seqVal) && seqVal > maxSeq) {
        maxSeq = seqVal;
      }
    }

    return {
      table: request.table,
      rows,
      nextSyncSeq: maxSeq,
      hasMore: rows.length >= bounded.limit && maxSeq > bounded.afterSyncSeq,
    };
  }

  private async pullTableAllPages(table: PublicTableName): Promise<number> {
    const cursorKey = syncCursorMetaKey(table);
    const metaRow = await this.db.meta.get(cursorKey);
    let cursor = Number(metaRow?.value ?? '0');
    if (!Number.isFinite(cursor) || cursor < 0) cursor = 0;

    let pulledCount = 0;
    const entityTable = getEntityTable(this.db, table);

    while (true) {
      const page = await this.pullTablePage({
        table,
        afterSyncSeq: cursor,
        limit: SYNC_PAGE_LIMIT,
      });

      if (page.rows.length > 0) {
        // Protect unpushed local edits still waiting in outbox for this table
        const pendingOutboxForTable = await this.db.outbox
          .where('status')
          .anyOf('pending', 'inflight')
          .toArray();
        const protectedRowIds = new Set(
          pendingOutboxForTable
            .filter((e) => e.table === table)
            .map((e) => e.row_id),
        );

        const safeRows = page.rows.filter(
          (r) => !protectedRowIds.has((r as { id: string }).id),
        );

        const nowIso = this.nowIsoFn();
        await this.db.transaction('rw', [entityTable, this.db.meta], async () => {
          if (safeRows.length > 0) {
            if (isSnapshotTable(table)) {
              const incomingByNaturalKey = new Map<string, string>();
              for (const row of safeRows) {
                const rec = row as unknown as Record<string, unknown>;
                const naturalKey = getSnapshotNaturalKey(table, rec);
                if (naturalKey !== null) {
                  incomingByNaturalKey.set(naturalKey, String(rec.id));
                }
              }
              if (incomingByNaturalKey.size > 0) {
                const existingLocalRows = await entityTable.toArray();
                const staleLocalIds: string[] = [];
                for (const localRow of existingLocalRows) {
                  const localRec = localRow as unknown as Record<string, unknown>;
                  if (String(localRec.user_id) !== this.userId) continue;
                  const naturalKey = getSnapshotNaturalKey(table, localRec);
                  if (naturalKey === null) continue;
                  const canonicalId = incomingByNaturalKey.get(naturalKey);
                  const localId = String(localRec.id);
                  if (canonicalId !== undefined && localId !== canonicalId) {
                    staleLocalIds.push(localId);
                  }
                }
                if (staleLocalIds.length > 0) {
                  await entityTable.bulkDelete(staleLocalIds);
                }
              }
            }
            await entityTable.bulkPut(safeRows as never[]);
          }
          await this.db.meta.put({
            key: cursorKey,
            value: String(page.nextSyncSeq),
            updated_at: nowIso,
          });
        });

        pulledCount += page.rows.length;
        cursor = page.nextSyncSeq;
      }

      if (!page.hasMore) break;
    }

    return pulledCount;
  }

  private async runSyncCycle(): Promise<SyncStatusSummary> {
    if (!this.isOnlineFn()) {
      this.currentState = 'offline';
      return this.emitStatus();
    }

    if (this.authGuard) {
      const token = await this.authGuard.ensureValidAccessToken(false);
      if (!token) {
        this.currentState = 'error';
        this.lastError = 'unauthenticated';
        return this.emitStatus();
      }
    }

    this.currentState = 'syncing';
    this.lastError = null;
    await this.emitStatus();

    try {
      await this.recoverStuckInflight();

      // Step 1: Push outbox in strict causal ++seq order
      const allQueued = await this.db.outbox.orderBy('seq').toArray();
      const pushable = allQueued.filter(
        (e) =>
          e.status === 'pending' ||
          (e.status === 'failed' && e.attempts < MAX_OUTBOX_ATTEMPTS),
      );

      if (pushable.length > 0) {
        const pushResult = await this.pushOutboxBatch(pushable);
        if (pushResult.stoppedOffline) {
          this.currentState = 'offline';
          return this.emitStatus();
        }
        if (pushResult.stoppedAuth) {
          this.currentState = 'error';
          this.lastError = 'unauthenticated';
          return this.emitStatus();
        }
        if (pushResult.failed.length > 0) {
          this.lastError = pushResult.failed[0]?.reason ?? 'sync_push_error';
        }
      }

      // Step 2: Pull deltas across all 23 tables using sync_seq > cursor LIMIT 500
      for (const table of PULL_TABLE_ORDER) {
        if (!this.isOnlineFn()) {
          this.currentState = 'offline';
          return this.emitStatus();
        }
        await this.pullTableAllPages(table);
      }

      const nowIso = this.nowIsoFn();
      await this.db.meta.put({
        key: LAST_SYNC_AT_META_KEY,
        value: nowIso,
        updated_at: nowIso,
      });

      this.currentState = this.lastError ? 'error' : 'idle';
      return this.emitStatus();
    } catch (err) {
      if (isNetworkAuthError(err, this.isOnlineFn())) {
        this.currentState = 'offline';
        return this.emitStatus();
      }
      this.currentState = 'error';
      this.lastError = err instanceof Error ? err.message : String(err);
      return this.emitStatus();
    }
  }

  /**
   * Single-flight mutex wrapper: coalesces concurrent calls so two sync cycles never overlap.
   */
  async syncAll(): Promise<SyncStatusSummary> {
    if (this.activeSyncPromise) {
      this.queuedFollowUp = true;
      return this.activeSyncPromise;
    }

    const executeLoop = async (): Promise<SyncStatusSummary> => {
      let lastSummary: SyncStatusSummary;
      do {
        this.queuedFollowUp = false;
        lastSummary = await this.runSyncCycle();
      } while (this.queuedFollowUp && this.isOnlineFn());
      return lastSummary;
    };

    this.activeSyncPromise = executeLoop();
    try {
      return await this.activeSyncPromise;
    } finally {
      this.activeSyncPromise = null;
    }
  }

  /**
   * Resets all `sync_cursor:*` entries to 0 and pulls the complete account snapshot from cloud (new device flow).
   */
  async pullFullFromCloud(): Promise<SyncStatusSummary> {
    const nowIso = this.nowIsoFn();
    await this.db.transaction('rw', [this.db.meta], async () => {
      for (const table of PULL_TABLE_ORDER) {
        await this.db.meta.put({
          key: syncCursorMetaKey(table),
          value: '0',
          updated_at: nowIso,
        });
      }
    });
    return this.syncAll();
  }
}
