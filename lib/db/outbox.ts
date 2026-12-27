import {
  isSoftDeletableTable,
  type OutboxOperation,
} from '@/lib/data/constants';
import type { PublicTableName } from '@/lib/supabase/types';
import type { MirrorDatabase, OutboxEntry } from './schema';

export interface EnqueueOutboxInput {
  clientMutationId: string;
  table: PublicTableName;
  rowId: string;
  op: OutboxOperation;
  payload: Record<string, unknown>;
  nowIso: string;
}

/**
 * Appends a mutation to `outbox` with auto-incrementing `++seq` and unique `client_mutation_id` (ADR-16 #1).
 * Must be invoked inside the caller's `db.transaction('rw', [..., db.outbox], ...)`.
 */
export async function enqueueOutboxMutation(
  db: MirrorDatabase,
  input: EnqueueOutboxInput,
): Promise<number> {
  if (input.op === 'soft_delete' && !isSoftDeletableTable(input.table)) {
    throw new Error(
      `Outbox soft_delete is forbidden on non-soft-deletable table "${input.table}" (ADR-16 #2)`,
    );
  }

  const entry: OutboxEntry = {
    client_mutation_id: input.clientMutationId,
    table: input.table,
    row_id: input.rowId,
    op: input.op,
    payload: input.payload,
    status: 'pending',
    attempts: 0,
    last_error: null,
    created_at: input.nowIso,
    updated_at: input.nowIso,
  };

  return db.outbox.add(entry);
}

/** Lists pending mutations strictly in ascending causal `seq` order (ADR-16 #1). */
export async function listPendingOutbox(
  db: MirrorDatabase,
  limit = 100,
): Promise<OutboxEntry[]> {
  const rows = await db.outbox.where('status').equals('pending').sortBy('seq');
  return rows.slice(0, Math.max(0, limit));
}

/** Lists all outbox mutations in causal `seq` order. */
export async function listAllOutbox(db: MirrorDatabase): Promise<OutboxEntry[]> {
  return db.outbox.orderBy('seq').toArray();
}

export async function markOutboxInflight(
  db: MirrorDatabase,
  seq: number,
  nowIso: string,
): Promise<void> {
  await db.outbox.update(seq, {
    status: 'inflight',
    updated_at: nowIso,
  });
}

export async function markOutboxFailed(
  db: MirrorDatabase,
  seq: number,
  errorMessage: string,
  nowIso: string,
): Promise<void> {
  const current = await db.outbox.get(seq);
  if (!current) return;
  await db.outbox.update(seq, {
    status: 'failed',
    attempts: current.attempts + 1,
    last_error: errorMessage.slice(0, 500),
    updated_at: nowIso,
  });
}

export async function acknowledgeOutboxMutation(
  db: MirrorDatabase,
  seq: number,
): Promise<void> {
  await db.outbox.delete(seq);
}

/**
 * Empties the local pre-auth outbox after a successful atomic `upload_local_snapshot` in v1.1 (ADR-16 #3).
 */
export async function clearLocalOutbox(db: MirrorDatabase): Promise<void> {
  await db.outbox.clear();
}
