import type {
  CreateNegativeHabitInput,
  RepoWriteOptions,
  UpdateNegativeHabitInput,
  UpsertNegativeOccurrenceInput,
} from '@/lib/data/types';
import {
  assertNotFutureLogDate,
  createNegativeHabitSchema,
  updateNegativeHabitSchema,
  upsertNegativeOccurrenceSchema,
} from '@/lib/data/validators';
import { enqueueOutboxMutation } from '@/lib/db/outbox';
import type { MirrorDatabase } from '@/lib/db/schema';
import type {
  NegativeHabitRow,
  NegativeOccurrenceRow,
} from '@/lib/supabase/types';
import {
  generateUuid,
  resolveActiveUserId,
  resolveLocalToday,
  resolveNowIso,
  softDeleteRow,
  upsertRowWithOutbox,
} from './base';

export const negativesRepository = {
  async createHabit(
    db: MirrorDatabase,
    input: CreateNegativeHabitInput,
    opts?: RepoWriteOptions,
  ): Promise<NegativeHabitRow> {
    const parsed = createNegativeHabitSchema.parse(input);
    const nowIso = resolveNowIso(opts);
    const userId = await resolveActiveUserId(db, opts);

    const row: NegativeHabitRow = {
      id: parsed.id ?? generateUuid(),
      user_id: userId,
      name: parsed.name,
      weight: parsed.weight,
      status: parsed.status,
      sort_order: parsed.sort_order,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
      server_updated_at: nowIso,
      sync_seq: 0,
    };

    return upsertRowWithOutbox(db, 'negative_habits', row, opts);
  },

  /**
   * Updates `negative_habits` fields ONLY (name, weight, status, sort_order).
   * NEVER mutates `weight_applied` on historical `negative_occurrences` (§12.2, §12.9).
   */
  async updateHabit(
    db: MirrorDatabase,
    habitId: string,
    patch: UpdateNegativeHabitInput,
    opts?: RepoWriteOptions,
  ): Promise<NegativeHabitRow | null> {
    const parsed = updateNegativeHabitSchema.parse(patch);
    const existing = await db.negative_habits.get(habitId);
    if (!existing || existing.deleted_at !== null) return null;

    const nowIso = resolveNowIso(opts);
    const updated: NegativeHabitRow = {
      ...existing,
      name: parsed.name ?? existing.name,
      weight: parsed.weight ?? existing.weight,
      status: parsed.status ?? existing.status,
      sort_order: parsed.sort_order ?? existing.sort_order,
      updated_at: nowIso,
    };

    return upsertRowWithOutbox(db, 'negative_habits', updated, opts);
  },

  async archiveHabit(
    db: MirrorDatabase,
    habitId: string,
    opts?: RepoWriteOptions,
  ): Promise<NegativeHabitRow | null> {
    return this.updateHabit(db, habitId, { status: 'archived' }, opts);
  },

  async unarchiveHabit(
    db: MirrorDatabase,
    habitId: string,
    opts?: RepoWriteOptions,
  ): Promise<NegativeHabitRow | null> {
    return this.updateHabit(db, habitId, { status: 'active' }, opts);
  },

  /** Updates `sort_order` across negative habits atomically with causal outbox entries. */
  async reorderHabits(
    db: MirrorDatabase,
    orderedIds: string[],
    opts?: RepoWriteOptions,
  ): Promise<void> {
    const nowIso = resolveNowIso(opts);
    await db.transaction('rw', [db.negative_habits, db.outbox], async () => {
      for (let idx = 0; idx < orderedIds.length; idx++) {
        const id = orderedIds[idx];
        if (!id) continue;
        const existing = await db.negative_habits.get(id);
        if (!existing || existing.deleted_at !== null) continue;
        if (existing.sort_order === idx) continue;

        const updated: NegativeHabitRow = {
          ...existing,
          sort_order: idx,
          updated_at: nowIso,
        };
        await db.negative_habits.put(updated);
        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: generateUuid(),
            table: 'negative_habits',
            rowId: updated.id,
            op: 'upsert',
            payload: updated as unknown as Record<string, unknown>,
            nowIso,
          });
        }
      }
    });
  },

  /** Returns whether any non-deleted `negative_occurrences` exist for `habitId` (§12.9). */
  async hasOccurrences(db: MirrorDatabase, habitId: string): Promise<boolean> {
    const rows = await db.negative_occurrences
      .where('negative_id')
      .equals(habitId)
      .toArray();
    return rows.some((o) => o.deleted_at === null);
  },

  /**
   * Soft-deletes a negative habit ONLY when it has zero non-deleted occurrences (§12.9).
   * Habits with history are archive-only and throw `negative_habit_has_occurrences`.
   */
  async softDeleteHabit(
    db: MirrorDatabase,
    habitId: string,
    opts?: RepoWriteOptions,
  ): Promise<NegativeHabitRow | null> {
    const hasHistory = await this.hasOccurrences(db, habitId);
    if (hasHistory) {
      throw new Error('negative_habit_has_occurrences');
    }
    return softDeleteRow(db, 'negative_habits', habitId, opts);
  },

  async upsertOccurrence(
    db: MirrorDatabase,
    input: UpsertNegativeOccurrenceInput,
    opts?: RepoWriteOptions,
  ): Promise<NegativeOccurrenceRow> {
    const parsed = upsertNegativeOccurrenceSchema.parse(input);
    assertNotFutureLogDate(parsed.log_date, resolveLocalToday(opts));

    const nowIso = resolveNowIso(opts);
    const userId = await resolveActiveUserId(db, opts);

    let targetId = parsed.id;
    let createdAt = nowIso;
    if (targetId) {
      const existingById = await db.negative_occurrences.get(targetId);
      if (existingById) {
        createdAt = existingById.created_at;
      }
    } else {
      const existing = await db.negative_occurrences
        .where('[negative_id+log_date]')
        .equals([parsed.negative_id, parsed.log_date])
        .toArray();
      const live = existing.find((o) => o.deleted_at === null);
      if (live) {
        targetId = live.id;
        createdAt = live.created_at;
      }
    }

    const row: NegativeOccurrenceRow = {
      id: targetId ?? generateUuid(),
      user_id: userId,
      negative_id: parsed.negative_id,
      log_date: parsed.log_date,
      occurred: parsed.occurred,
      weight_applied: parsed.weight_applied,
      reason: parsed.reason ?? null,
      note: parsed.note ?? null,
      created_at: createdAt,
      updated_at: nowIso,
      deleted_at: null,
      server_updated_at: nowIso,
      sync_seq: 0,
    };

    return upsertRowWithOutbox(db, 'negative_occurrences', row, opts);
  },

  async softDeleteOccurrence(
    db: MirrorDatabase,
    occurrenceId: string,
    opts?: RepoWriteOptions,
  ): Promise<NegativeOccurrenceRow | null> {
    return softDeleteRow(db, 'negative_occurrences', occurrenceId, opts);
  },
};
