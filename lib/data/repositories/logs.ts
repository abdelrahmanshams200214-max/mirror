import type { ISODate } from '@/lib/calc/date';
import type {
  CreateLogCorrectionInput,
  CreateLogEntryInput,
  RepoWriteOptions,
} from '@/lib/data/types';
import {
  assertLogDateNotBeforeGoalCreated,
  assertNotFutureLogDate,
  createLogCorrectionSchema,
  createLogEntrySchema,
} from '@/lib/data/validators';
import { enqueueOutboxMutation } from '@/lib/db/outbox';
import type { MirrorDatabase } from '@/lib/db/schema';
import type { LogRow } from '@/lib/supabase/types';
import {
  generateUuid,
  getActiveUserId,
  resolveActiveUserId,
  resolveLocalToday,
  resolveNowIso,
  softDeleteRow,
  upsertRowWithOutbox,
} from './base';

export const logsRepository = {
  /**
   * Appends an immutable ledger entry (`kind: 'entry'`) with unique `client_mutation_id`.
   */
  async addEntry(
    db: MirrorDatabase,
    input: CreateLogEntryInput,
    opts?: RepoWriteOptions,
  ): Promise<LogRow> {
    const parsed = createLogEntrySchema.parse(input);
    const today = resolveLocalToday(opts);
    assertNotFutureLogDate(parsed.log_date, today);
    if (parsed.source === 'manual') {
      assertLogDateNotBeforeGoalCreated(
        parsed.log_date,
        parsed.goalCreatedLocalDate,
      );
    }

    const nowIso = resolveNowIso(opts);
    const userId = await resolveActiveUserId(db, opts);
    const id = parsed.id ?? generateUuid();
    const clientMutationId = opts?.clientMutationId ?? generateUuid();

    const row: LogRow = {
      id,
      user_id: userId,
      action_id: parsed.action_id,
      stage_id: parsed.stage_id ?? null,
      log_date: parsed.log_date,
      logged_at: nowIso,
      server_at: nowIso,
      quantity: parsed.quantity,
      kind: 'entry',
      source: parsed.source,
      scope: null,
      supersedes: [],
      voided: false,
      voided_at: null,
      edited_at: null,
      seq: parsed.seq,
      note: parsed.note ?? null,
      client_mutation_id: clientMutationId,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
      server_updated_at: nowIso,
      sync_seq: 0,
    };

    return upsertRowWithOutbox(db, 'logs', row, {
      ...opts,
      clientMutationId,
      op: 'upsert',
    });
  },

  /**
   * Appends a correction entry (`kind: 'correction'`) routed via `rpc_log_correction` in `outbox` (ADR-16 #1).
   */
  async addCorrection(
    db: MirrorDatabase,
    input: CreateLogCorrectionInput,
    opts?: RepoWriteOptions,
  ): Promise<LogRow> {
    const parsed = createLogCorrectionSchema.parse(input);
    const today = resolveLocalToday(opts);
    assertNotFutureLogDate(parsed.log_date, today);

    const nowIso = resolveNowIso(opts);
    const userId = await resolveActiveUserId(db, opts);
    const id = parsed.id ?? generateUuid();
    const clientMutationId = opts?.clientMutationId ?? generateUuid();

    const row: LogRow = {
      id,
      user_id: userId,
      action_id: parsed.action_id,
      stage_id: null,
      log_date: parsed.log_date,
      logged_at: nowIso,
      server_at: nowIso,
      quantity: parsed.quantity,
      kind: 'correction',
      source: 'manual',
      scope: parsed.scope,
      supersedes: parsed.supersedes,
      voided: false,
      voided_at: null,
      edited_at: null,
      seq: parsed.seq,
      note: parsed.note ?? null,
      client_mutation_id: clientMutationId,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
      server_updated_at: nowIso,
      sync_seq: 0,
    };

    return upsertRowWithOutbox(db, 'logs', row, {
      ...opts,
      clientMutationId,
      op: 'rpc_log_correction',
    });
  },

  /**
   * Marks a ledger entry as voided (`voided = true`, `voided_at = now`) while keeping it in the ledger (§3.4, ADR-16 #2).
   */
  async voidLog(
    db: MirrorDatabase,
    logId: string,
    opts?: RepoWriteOptions,
  ): Promise<LogRow | null> {
    const nowIso = resolveNowIso(opts);
    const clientMutationId = opts?.clientMutationId ?? generateUuid();
    let updated: LogRow | null = null;

    await db.transaction('rw', [db.logs, db.outbox], async () => {
      const existing = await db.logs.get(logId);
      if (!existing) return;

      updated = {
        ...existing,
        voided: true,
        voided_at: nowIso,
        updated_at: nowIso,
      };
      await db.logs.put(updated);

      if (!opts?.skipOutbox) {
        await enqueueOutboxMutation(db, {
          clientMutationId,
          table: 'logs',
          rowId: logId,
          op: 'upsert',
          payload: updated as unknown as Record<string, unknown>,
          nowIso,
        });
      }
    });

    return updated;
  },

  /**
   * Restores a voided log entry (used by the 10-second Undo bar when undoing a void action).
   */
  async restoreVoidedLog(
    db: MirrorDatabase,
    logId: string,
    opts?: RepoWriteOptions,
  ): Promise<LogRow | null> {
    const nowIso = resolveNowIso(opts);
    const clientMutationId = opts?.clientMutationId ?? generateUuid();
    let updated: LogRow | null = null;

    await db.transaction('rw', [db.logs, db.outbox], async () => {
      const existing = await db.logs.get(logId);
      if (!existing) return;

      updated = {
        ...existing,
        voided: false,
        voided_at: null,
        updated_at: nowIso,
      };
      await db.logs.put(updated);

      if (!opts?.skipOutbox) {
        await enqueueOutboxMutation(db, {
          clientMutationId,
          table: 'logs',
          rowId: logId,
          op: 'upsert',
          payload: updated as unknown as Record<string, unknown>,
          nowIso,
        });
      }
    });

    return updated;
  },

  async softDelete(
    db: MirrorDatabase,
    logId: string,
    opts?: RepoWriteOptions,
  ): Promise<LogRow | null> {
    return softDeleteRow(db, 'logs', logId, opts);
  },

  async listByActionAndDate(
    db: MirrorDatabase,
    actionId: string,
    logDate: ISODate,
  ): Promise<LogRow[]> {
    return db.logs
      .where('[action_id+log_date]')
      .equals([actionId, logDate])
      .toArray();
  },

  async listByDateRange(
    db: MirrorDatabase,
    fromDate: ISODate,
    toDate: ISODate,
    userId?: string,
  ): Promise<LogRow[]> {
    const uid = userId ?? (await getActiveUserId(db));
    return db.logs
      .where('[user_id+log_date]')
      .between([uid, fromDate], [uid, toDate], true, true)
      .toArray();
  },
};
