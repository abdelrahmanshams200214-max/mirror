import type {
  CreateNegativeHabitInput,
  RepoWriteOptions,
  UpsertNegativeOccurrenceInput,
} from '@/lib/data/types';
import {
  assertNotFutureLogDate,
  createNegativeHabitSchema,
  upsertNegativeOccurrenceSchema,
} from '@/lib/data/validators';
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

  async archiveHabit(
    db: MirrorDatabase,
    habitId: string,
    opts?: RepoWriteOptions,
  ): Promise<NegativeHabitRow | null> {
    const existing = await db.negative_habits.get(habitId);
    if (!existing) return null;
    const nowIso = resolveNowIso(opts);
    return upsertRowWithOutbox(
      db,
      'negative_habits',
      { ...existing, status: 'archived', updated_at: nowIso },
      opts,
    );
  },

  async softDeleteHabit(
    db: MirrorDatabase,
    habitId: string,
    opts?: RepoWriteOptions,
  ): Promise<NegativeHabitRow | null> {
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
    if (!targetId) {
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
