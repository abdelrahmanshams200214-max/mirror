import { type ISODate, localDateInTimezone } from '@/lib/calc/date';
import {
  DEFAULT_TIMEZONE,
  isSoftDeletableTable,
  LOCAL_USER_ID,
  type OutboxOperation,
  type SoftDeletableTableName,
} from '@/lib/data/constants';
import type { RepoWriteOptions } from '@/lib/data/types';
import { enqueueOutboxMutation } from '@/lib/db/outbox';
import {
  getEntityTable,
  type MirrorDatabase,
  type TableRowOf,
} from '@/lib/db/schema';
import type { PublicTableName } from '@/lib/supabase/types';

export function generateUuid(): string {
  return crypto.randomUUID();
}

export function resolveUserId(opts?: RepoWriteOptions): string {
  return opts?.userId ?? LOCAL_USER_ID;
}

export function resolveNowDate(opts?: RepoWriteOptions): Date {
  return opts?.now ?? new Date();
}

export function resolveNowIso(opts?: RepoWriteOptions): string {
  return resolveNowDate(opts).toISOString();
}

export function resolveLocalToday(opts?: RepoWriteOptions): ISODate {
  const tz = opts?.timezone ?? DEFAULT_TIMEZONE;
  return localDateInTimezone(resolveNowDate(opts), tz);
}

/**
 * Runtime + compile-time Poka-Yoke enforcing ADR-16 #2:
 * `softDelete` is strictly restricted to the exact 12 tables with `deleted_at`.
 */
export function assertSoftDeletableTable(
  table: PublicTableName,
): asserts table is SoftDeletableTableName {
  if (!isSoftDeletableTable(table)) {
    throw new Error(
      `softDelete is forbidden on table "${table}" — only the 12 soft-deletable tables support deleted_at (ADR-16 #2)`,
    );
  }
}

export async function upsertRowWithOutbox<T extends PublicTableName>(
  db: MirrorDatabase,
  table: T,
  row: TableRowOf<T>,
  opts?: RepoWriteOptions & { op?: OutboxOperation },
): Promise<TableRowOf<T>> {
  const entityTable = getEntityTable(db, table);
  const nowIso = resolveNowIso(opts);
  const op = opts?.op ?? 'upsert';
  const clientMutationId = opts?.clientMutationId ?? generateUuid();
  const rowId = (row as { id: string }).id;

  await db.transaction('rw', [entityTable, db.outbox], async () => {
    await entityTable.put(row);
    if (!opts?.skipOutbox) {
      await enqueueOutboxMutation(db, {
        clientMutationId,
        table,
        rowId,
        op,
        payload: row as unknown as Record<string, unknown>,
        nowIso,
      });
    }
  });

  return row;
}

export async function softDeleteRow<T extends SoftDeletableTableName>(
  db: MirrorDatabase,
  table: T,
  rowId: string,
  opts?: RepoWriteOptions,
): Promise<TableRowOf<T> | null> {
  assertSoftDeletableTable(table);
  const entityTable = getEntityTable(db, table);
  const nowIso = resolveNowIso(opts);
  const clientMutationId = opts?.clientMutationId ?? generateUuid();
  let updatedRow: TableRowOf<T> | null = null;

  await db.transaction('rw', [entityTable, db.outbox], async () => {
    const existing = await entityTable.get(rowId);
    if (!existing) return;

    const record = existing as unknown as Record<string, unknown>;
    const patched: Record<string, unknown> = {
      ...record,
      deleted_at: nowIso,
    };
    if ('updated_at' in record) {
      patched.updated_at = nowIso;
    }

    updatedRow = patched as unknown as TableRowOf<T>;
    await entityTable.put(updatedRow);

    if (!opts?.skipOutbox) {
      await enqueueOutboxMutation(db, {
        clientMutationId,
        table,
        rowId,
        op: 'soft_delete',
        payload: { id: rowId, deleted_at: nowIso },
        nowIso,
      });
    }
  });

  return updatedRow;
}
