import { SYNC_PAGE_LIMIT } from '@/lib/data/constants';
import type { PublicTableName } from '@/lib/supabase/types';
import type { OutboxEntry, TableRowOf } from './schema';

export type SyncState = 'idle' | 'syncing' | 'offline' | 'error' | 'local_only';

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
  ensureValidAccessToken(): Promise<string | null>;
}

/**
 * Sync engine contract wired to Supabase in Milestone v1.1 (ADR-04, ADR-12, ADR-16).
 * Phase 1 defines pure contracts and deterministic cursor builders without network side effects.
 */
export interface SyncEngine {
  pushOutboxBatch(entries: readonly OutboxEntry[]): Promise<SyncPushResult>;
  pullTablePage<T extends PublicTableName>(
    request: SyncPullRequest & { table: T },
  ): Promise<SyncPullPage<T>>;
  syncAll(): Promise<SyncStatusSummary>;
  getStatus(): Promise<SyncStatusSummary>;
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
