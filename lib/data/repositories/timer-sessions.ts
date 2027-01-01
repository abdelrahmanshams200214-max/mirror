import type {
  RepoWriteOptions,
  StartTimerSessionInput,
} from '@/lib/data/types';
import { startTimerSessionSchema } from '@/lib/data/validators';
import { enqueueOutboxMutation } from '@/lib/db/outbox';
import type { MirrorDatabase } from '@/lib/db/schema';
import type { TimerSessionRow } from '@/lib/supabase/types';
import {
  generateUuid,
  resolveActiveUserId,
  resolveNowIso,
  upsertRowWithOutbox,
} from './base';

/**
 * `timer_sessions` has NO `deleted_at` column (ADR-16 #2).
 * Abandoned sessions transition to `status = 'discarded'` via `discard()`.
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
};
