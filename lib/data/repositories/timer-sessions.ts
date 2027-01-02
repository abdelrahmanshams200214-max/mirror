import type {
  RepoWriteOptions,
  StartTimerSessionInput,
} from '@/lib/data/types';
import { startTimerSessionSchema } from '@/lib/data/validators';
import { enqueueOutboxMutation } from '@/lib/db/outbox';
import type { MirrorDatabase } from '@/lib/db/schema';
import type { LogRow, TimerSessionRow } from '@/lib/supabase/types';
import {
  generateUuid,
  resolveActiveUserId,
  resolveNowIso,
  upsertRowWithOutbox,
} from './base';

/**
 * `timer_sessions` has NO `deleted_at` column (ADR-16 #2).
 * Abandoned sessions transition to `status = 'discarded'` via `discard()` / `discardWithVoid()`.
 */
export const timerSessionsRepository = {
  async start(
    db: MirrorDatabase,
    input: StartTimerSessionInput,
    opts?: RepoWriteOptions,
  ): Promise<TimerSessionRow> {
    const parsed = startTimerSessionSchema.parse(input);
    const nowIso = resolveNowIso(opts);
    const userId = await resolveActiveUserId(db, opts);

    const row: TimerSessionRow = {
      id: parsed.id ?? generateUuid(),
      user_id: userId,
      action_id: parsed.action_id,
      started_at: parsed.started_at ?? nowIso,
      ended_at: null,
      seconds: null,
      log_date: parsed.log_date,
      status: 'running',
      log_id: null,
      created_at: nowIso,
      updated_at: nowIso,
      server_updated_at: nowIso,
      sync_seq: 0,
    };

    return upsertRowWithOutbox(db, 'timer_sessions', row, opts);
  },

  async complete(
    db: MirrorDatabase,
    sessionId: string,
    params: { endedAt?: string; seconds: number; logId: string | null },
    opts?: RepoWriteOptions,
  ): Promise<TimerSessionRow | null> {
    if (!Number.isInteger(params.seconds) || params.seconds < 0) {
      throw new Error('timer_seconds_non_negative_integer');
    }
    const existing = await db.timer_sessions.get(sessionId);
    if (!existing) return null;
    const nowIso = resolveNowIso(opts);
    return upsertRowWithOutbox(
      db,
      'timer_sessions',
      {
        ...existing,
        ended_at: params.endedAt ?? nowIso,
        seconds: params.seconds,
        status: 'done',
        log_id: params.logId,
        updated_at: nowIso,
      },
      opts,
    );
  },

  /**
   * Atomically completes a running timer session AND creates its canonical-seconds `logs` row
   * inside one Dexie `rw` transaction (§8.2, ADR-16 #1).
   * Causal outbox ordering: `logs` upsert is enqueued FIRST, `timer_sessions` upsert SECOND,
   * so Postgres `assert_same_owner` and `timer_sessions.log_id -> logs.id` FK never fail.
   */
  async completeWithLog(
    db: MirrorDatabase,
    sessionId: string,
    params: { endedAt?: string; seconds: number; note?: string | null },
    opts?: RepoWriteOptions,
  ): Promise<{ session: TimerSessionRow; log: LogRow } | null> {
    if (!Number.isInteger(params.seconds) || params.seconds < 0) {
      throw new Error('timer_seconds_non_negative_integer');
    }

    const nowIso = resolveNowIso(opts);
    const endedAt = params.endedAt ?? nowIso;
    const note =
      typeof params.note === 'string' && params.note.trim().length > 0
        ? params.note.trim().slice(0, 300)
        : null;
    const logId = generateUuid();
    const logMutationId = generateUuid();
    const sessionMutationId = generateUuid();

    let result: { session: TimerSessionRow; log: LogRow } | null = null;

    await db.transaction(
      'rw',
      [db.logs, db.timer_sessions, db.outbox],
      async () => {
        const existing = await db.timer_sessions.get(sessionId);
        if (!existing || existing.status !== 'running') return;

        // 1. Insert canonical-seconds log entry using session start day (`existing.log_date`)
        const logRow: LogRow = {
          id: logId,
          user_id: existing.user_id,
          action_id: existing.action_id,
          stage_id: null,
          log_date: existing.log_date,
          logged_at: endedAt,
          server_at: nowIso,
          quantity: params.seconds,
          kind: 'entry',
          source: 'timer',
          scope: null,
          supersedes: [],
          voided: false,
          voided_at: null,
          edited_at: null,
          seq: 0,
          note,
          client_mutation_id: logMutationId,
          created_at: nowIso,
          updated_at: nowIso,
          deleted_at: null,
          server_updated_at: nowIso,
          sync_seq: 0,
        };
        await db.logs.put(logRow);

        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: logMutationId,
            table: 'logs',
            rowId: logRow.id,
            op: 'upsert',
            payload: logRow as unknown as Record<string, unknown>,
            nowIso,
          });
        }

        // 2. Mark timer session done and link to `logRow.id`
        const updatedSession: TimerSessionRow = {
          ...existing,
          ended_at: endedAt,
          seconds: params.seconds,
          status: 'done',
          log_id: logRow.id,
          updated_at: nowIso,
        };
        await db.timer_sessions.put(updatedSession);

        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: sessionMutationId,
            table: 'timer_sessions',
            rowId: updatedSession.id,
            op: 'upsert',
            payload: updatedSession as unknown as Record<string, unknown>,
            nowIso,
          });
        }

        result = { session: updatedSession, log: logRow };
      },
    );

    return result;
  },

  /**
   * Atomically edits a completed session's duration via a `scope: 'row'` correction on `existing.log_id`
   * (enqueued with `op: 'rpc_log_correction'` for ADR-12 / ADR-15 #5) AND updates `timer_sessions.seconds`.
   */
  async editSessionQuantity(
    db: MirrorDatabase,
    sessionId: string,
    newSeconds: number,
    opts?: RepoWriteOptions,
  ): Promise<{
    session: TimerSessionRow;
    correction: LogRow;
    previousSeconds: number;
  } | null> {
    if (!Number.isInteger(newSeconds) || newSeconds < 0) {
      throw new Error('timer_seconds_non_negative_integer');
    }

    const nowIso = resolveNowIso(opts);
    const correctionId = generateUuid();
    const corrMutationId = generateUuid();
    const sessionMutationId = generateUuid();

    let result: {
      session: TimerSessionRow;
      correction: LogRow;
      previousSeconds: number;
    } | null = null;

    await db.transaction(
      'rw',
      [db.logs, db.timer_sessions, db.outbox],
      async () => {
        const existing = await db.timer_sessions.get(sessionId);
        if (!existing || existing.status !== 'done' || !existing.log_id) {
          return;
        }

        const sameDayLogs = await db.logs
          .where('[action_id+log_date]')
          .equals([existing.action_id, existing.log_date])
          .toArray();
        const nextSeq =
          sameDayLogs.reduce((maxSeq, row) => Math.max(maxSeq, row.seq), 0) + 1;

        const previousSeconds = existing.seconds ?? 0;
        const baseLogId = existing.log_id;
        const priorRowCorrectionIds = sameDayLogs
          .filter(
            (row) =>
              !row.voided &&
              row.deleted_at === null &&
              row.kind === 'correction' &&
              row.scope === 'row' &&
              row.supersedes.includes(baseLogId),
          )
          .map((row) => row.id);
        const supersedes = Array.from(
          new Set([baseLogId, ...priorRowCorrectionIds]),
        );

        // 1. Row-scoped correction routed via rpc_log_correction
        const correctionRow: LogRow = {
          id: correctionId,
          user_id: existing.user_id,
          action_id: existing.action_id,
          stage_id: null,
          log_date: existing.log_date,
          logged_at: nowIso,
          server_at: nowIso,
          quantity: newSeconds,
          kind: 'correction',
          source: 'manual',
          scope: 'row',
          supersedes,
          voided: false,
          voided_at: null,
          edited_at: null,
          seq: nextSeq,
          note: null,
          client_mutation_id: corrMutationId,
          created_at: nowIso,
          updated_at: nowIso,
          deleted_at: null,
          server_updated_at: nowIso,
          sync_seq: 0,
        };
        await db.logs.put(correctionRow);

        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: corrMutationId,
            table: 'logs',
            rowId: correctionRow.id,
            op: 'rpc_log_correction',
            payload: correctionRow as unknown as Record<string, unknown>,
            nowIso,
          });
        }

        // 2. Update cached canonical seconds on timer_sessions row
        const updatedSession: TimerSessionRow = {
          ...existing,
          seconds: newSeconds,
          updated_at: nowIso,
        };
        await db.timer_sessions.put(updatedSession);

        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: sessionMutationId,
            table: 'timer_sessions',
            rowId: updatedSession.id,
            op: 'upsert',
            payload: updatedSession as unknown as Record<string, unknown>,
            nowIso,
          });
        }

        result = {
          session: updatedSession,
          correction: correctionRow,
          previousSeconds,
        };
      },
    );

    return result;
  },

  /**
   * Reverts a session edit atomically (used by the 10-second Undo bar):
   * voids the correction row and restores `timer_sessions.seconds`.
   */
  async revertSessionEdit(
    db: MirrorDatabase,
    sessionId: string,
    correctionLogId: string,
    previousSeconds: number,
    opts?: RepoWriteOptions,
  ): Promise<TimerSessionRow | null> {
    if (!Number.isInteger(previousSeconds) || previousSeconds < 0) {
      throw new Error('timer_seconds_non_negative_integer');
    }

    const nowIso = resolveNowIso(opts);
    const logMutationId = generateUuid();
    const sessionMutationId = generateUuid();
    let updatedSession: TimerSessionRow | null = null;

    await db.transaction(
      'rw',
      [db.logs, db.timer_sessions, db.outbox],
      async () => {
        const corr = await db.logs.get(correctionLogId);
        if (corr && !corr.voided) {
          const voidedCorr: LogRow = {
            ...corr,
            voided: true,
            voided_at: nowIso,
            updated_at: nowIso,
          };
          await db.logs.put(voidedCorr);
          if (!opts?.skipOutbox) {
            await enqueueOutboxMutation(db, {
              clientMutationId: logMutationId,
              table: 'logs',
              rowId: voidedCorr.id,
              op: 'upsert',
              payload: voidedCorr as unknown as Record<string, unknown>,
              nowIso,
            });
          }
        }

        const existing = await db.timer_sessions.get(sessionId);
        if (!existing) return;

        updatedSession = {
          ...existing,
          seconds: previousSeconds,
          updated_at: nowIso,
        };
        await db.timer_sessions.put(updatedSession);
        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: sessionMutationId,
            table: 'timer_sessions',
            rowId: updatedSession.id,
            op: 'upsert',
            payload: updatedSession as unknown as Record<string, unknown>,
            nowIso,
          });
        }
      },
    );

    return updatedSession;
  },

  /** Marks a timer session as discarded without deleting it (ADR-16 #2). */
  async discard(
    db: MirrorDatabase,
    sessionId: string,
    opts?: RepoWriteOptions,
  ): Promise<TimerSessionRow | null> {
    const nowIso = resolveNowIso(opts);
    const clientMutationId = opts?.clientMutationId ?? generateUuid();
    let updated: TimerSessionRow | null = null;

    await db.transaction('rw', [db.timer_sessions, db.outbox], async () => {
      const existing = await db.timer_sessions.get(sessionId);
      if (!existing) return;

      updated = {
        ...existing,
        status: 'discarded',
        ended_at: existing.ended_at ?? nowIso,
        updated_at: nowIso,
      };
      await db.timer_sessions.put(updated);

      if (!opts?.skipOutbox) {
        await enqueueOutboxMutation(db, {
          clientMutationId,
          table: 'timer_sessions',
          rowId: sessionId,
          op: 'upsert',
          payload: updated as unknown as Record<string, unknown>,
          nowIso,
        });
      }
    });

    return updated;
  },

  /**
   * Atomically marks a timer session as `discarded` AND voids its linked `logs` row
   * (`voided: true`, `voided_at: nowIso`) with zero hard deletes (ADR-16 #2).
   */
  async discardWithVoid(
    db: MirrorDatabase,
    sessionId: string,
    opts?: RepoWriteOptions,
  ): Promise<{
    session: TimerSessionRow;
    voidedLog: LogRow | null;
    voidedCorrectionIds: string[];
  } | null> {
    const nowIso = resolveNowIso(opts);
    const sessionMutationId = generateUuid();
    let result: {
      session: TimerSessionRow;
      voidedLog: LogRow | null;
      voidedCorrectionIds: string[];
    } | null = null;

    await db.transaction(
      'rw',
      [db.logs, db.timer_sessions, db.outbox],
      async () => {
        const existing = await db.timer_sessions.get(sessionId);
        if (!existing) return;

        let voidedLog: LogRow | null = null;
        const voidedCorrectionIds: string[] = [];

        if (existing.log_id) {
          const linkedLog = await db.logs.get(existing.log_id);
          if (linkedLog && !linkedLog.voided) {
            voidedLog = {
              ...linkedLog,
              voided: true,
              voided_at: nowIso,
              updated_at: nowIso,
            };
            await db.logs.put(voidedLog);
            if (!opts?.skipOutbox) {
              await enqueueOutboxMutation(db, {
                clientMutationId: generateUuid(),
                table: 'logs',
                rowId: voidedLog.id,
                op: 'upsert',
                payload: voidedLog as unknown as Record<string, unknown>,
                nowIso,
              });
            }
          }

          // Also void live row corrections directly superseding this session's log
          // so deleting an edited session removes its full contribution from dayTotal.
          const sameDayLogs = await db.logs
            .where('[action_id+log_date]')
            .equals([existing.action_id, existing.log_date])
            .toArray();
          for (const candidate of sameDayLogs) {
            if (
              candidate.kind === 'correction' &&
              candidate.scope === 'row' &&
              !candidate.voided &&
              candidate.deleted_at === null &&
              candidate.supersedes.includes(existing.log_id)
            ) {
              const voidedCorr: LogRow = {
                ...candidate,
                voided: true,
                voided_at: nowIso,
                updated_at: nowIso,
              };
              await db.logs.put(voidedCorr);
              voidedCorrectionIds.push(voidedCorr.id);
              if (!opts?.skipOutbox) {
                await enqueueOutboxMutation(db, {
                  clientMutationId: generateUuid(),
                  table: 'logs',
                  rowId: voidedCorr.id,
                  op: 'upsert',
                  payload: voidedCorr as unknown as Record<string, unknown>,
                  nowIso,
                });
              }
            }
          }
        }

        const updatedSession: TimerSessionRow = {
          ...existing,
          status: 'discarded',
          ended_at: existing.ended_at ?? nowIso,
          updated_at: nowIso,
        };
        await db.timer_sessions.put(updatedSession);

        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: sessionMutationId,
            table: 'timer_sessions',
            rowId: updatedSession.id,
            op: 'upsert',
            payload: updatedSession as unknown as Record<string, unknown>,
            nowIso,
          });
        }

        result = { session: updatedSession, voidedLog, voidedCorrectionIds };
      },
    );

    return result;
  },

  /**
   * Atomically reverses `discardWithVoid` (for 10-second Undo):
   * unvoids the linked `logs` row (and any corrections voided with it) FIRST,
   * then restores `timer_sessions.status`.
   */
  async restoreDiscardedSession(
    db: MirrorDatabase,
    sessionId: string,
    opts?: RepoWriteOptions & { voidedCorrectionIds?: readonly string[] },
  ): Promise<{ session: TimerSessionRow; restoredLog: LogRow | null } | null> {
    const nowIso = resolveNowIso(opts);
    const logMutationId = generateUuid();
    const sessionMutationId = generateUuid();
    let result: {
      session: TimerSessionRow;
      restoredLog: LogRow | null;
    } | null = null;

    await db.transaction(
      'rw',
      [db.logs, db.timer_sessions, db.outbox],
      async () => {
        const existing = await db.timer_sessions.get(sessionId);
        if (!existing || existing.status !== 'discarded') return;

        let restoredLog: LogRow | null = null;
        if (existing.log_id) {
          const linkedLog = await db.logs.get(existing.log_id);
          if (linkedLog && linkedLog.voided) {
            restoredLog = {
              ...linkedLog,
              voided: false,
              voided_at: null,
              updated_at: nowIso,
            };
            await db.logs.put(restoredLog);
            if (!opts?.skipOutbox) {
              await enqueueOutboxMutation(db, {
                clientMutationId: logMutationId,
                table: 'logs',
                rowId: restoredLog.id,
                op: 'upsert',
                payload: restoredLog as unknown as Record<string, unknown>,
                nowIso,
              });
            }
          }
        }

        if (opts?.voidedCorrectionIds && opts.voidedCorrectionIds.length > 0) {
          for (const corrId of opts.voidedCorrectionIds) {
            const corr = await db.logs.get(corrId);
            if (corr && corr.voided) {
              const restoredCorr: LogRow = {
                ...corr,
                voided: false,
                voided_at: null,
                updated_at: nowIso,
              };
              await db.logs.put(restoredCorr);
              if (!opts?.skipOutbox) {
                await enqueueOutboxMutation(db, {
                  clientMutationId: generateUuid(),
                  table: 'logs',
                  rowId: restoredCorr.id,
                  op: 'upsert',
                  payload: restoredCorr as unknown as Record<string, unknown>,
                  nowIso,
                });
              }
            }
          }
        }

        const isCompletedSession = Boolean(existing.log_id);
        const restoredSession: TimerSessionRow = {
          ...existing,
          status: isCompletedSession ? 'done' : 'running',
          ended_at: isCompletedSession ? existing.ended_at : null,
          updated_at: nowIso,
        };
        await db.timer_sessions.put(restoredSession);

        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: sessionMutationId,
            table: 'timer_sessions',
            rowId: restoredSession.id,
            op: 'upsert',
            payload: restoredSession as unknown as Record<string, unknown>,
            nowIso,
          });
        }

        result = { session: restoredSession, restoredLog };
      },
    );

    return result;
  },
};
