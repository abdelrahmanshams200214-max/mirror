import type { ISODate } from '@/lib/calc/date';
import type {
  CreateActionExceptionInput,
  RepoWriteOptions,
  UpsertDayMarkInput,
} from '@/lib/data/types';
import {
  createActionExceptionSchema,
  upsertDayMarkSchema,
} from '@/lib/data/validators';
import type { MirrorDatabase } from '@/lib/db/schema';
import type { ActionExceptionRow, DayMarkRow } from '@/lib/supabase/types';
import {
  generateUuid,
  getActiveUserId,
  resolveActiveUserId,
  resolveNowIso,
  softDeleteRow,
  upsertRowWithOutbox,
} from './base';

export const dayMarksRepository = {
  async getMarkByDate(
    db: MirrorDatabase,
    dayDate: ISODate,
    userId?: string,
  ): Promise<DayMarkRow | null> {
    const uid = userId ?? (await getActiveUserId(db));
    const existing = await db.day_marks
      .where('[user_id+day_date]')
      .equals([uid, dayDate])
      .toArray();
    return existing.find((m) => m.deleted_at === null) ?? null;
  },

  async upsertMark(
    db: MirrorDatabase,
    input: UpsertDayMarkInput,
    opts?: RepoWriteOptions,
  ): Promise<DayMarkRow> {
    const parsed = upsertDayMarkSchema.parse(input);
    const nowIso = resolveNowIso(opts);
    const userId = await resolveActiveUserId(db, opts);

    // Reuse existing live mark id for the same (user_id, day_date) if caller did not pass id
    let targetId = parsed.id;
    let createdAt = nowIso;
    if (!targetId) {
      const existing = await db.day_marks
        .where('[user_id+day_date]')
        .equals([userId, parsed.day_date])
        .toArray();
      const live = existing.find((m) => m.deleted_at === null);
      if (live) {
        targetId = live.id;
        createdAt = live.created_at;
      }
    }

    const row: DayMarkRow = {
      id: targetId ?? generateUuid(),
      user_id: userId,
      day_date: parsed.day_date,
      kind: parsed.kind,
      reason: parsed.kind === 'rest' ? null : (parsed.reason ?? 'none'),
      note: parsed.note ?? null,
      created_at: createdAt,
      updated_at: nowIso,
      deleted_at: null,
      server_updated_at: nowIso,
      sync_seq: 0,
    };

    return upsertRowWithOutbox(db, 'day_marks', row, opts);
  },

  async softDeleteMark(
    db: MirrorDatabase,
    markId: string,
    opts?: RepoWriteOptions,
  ): Promise<DayMarkRow | null> {
    return softDeleteRow(db, 'day_marks', markId, opts);
  },

  async deleteMarkByDate(
    db: MirrorDatabase,
    dayDate: ISODate,
    opts?: RepoWriteOptions,
  ): Promise<DayMarkRow | null> {
    const userId = await resolveActiveUserId(db, opts);
    const live = await this.getMarkByDate(db, dayDate, userId);
    if (!live) return null;
    return this.softDeleteMark(db, live.id, opts);
  },

  async createException(
    db: MirrorDatabase,
    input: CreateActionExceptionInput,
    opts?: RepoWriteOptions,
  ): Promise<ActionExceptionRow> {
    const parsed = createActionExceptionSchema.parse(input);
    const nowIso = resolveNowIso(opts);
    const userId = await resolveActiveUserId(db, opts);

    const row: ActionExceptionRow = {
      id: parsed.id ?? generateUuid(),
      user_id: userId,
      action_id: parsed.action_id,
      from_date: parsed.from_date,
      to_date: parsed.to_date,
      reason: parsed.reason,
      note: parsed.note ?? null,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
      server_updated_at: nowIso,
      sync_seq: 0,
    };

    return upsertRowWithOutbox(db, 'action_exceptions', row, opts);
  },

  async listExceptionsByAction(
    db: MirrorDatabase,
    actionId: string,
  ): Promise<ActionExceptionRow[]> {
    const rows = await db.action_exceptions
      .where('action_id')
      .equals(actionId)
      .toArray();
    return rows
      .filter((e) => e.deleted_at === null)
      .sort((a, b) => b.from_date.localeCompare(a.from_date));
  },

  async softDeleteException(
    db: MirrorDatabase,
    exceptionId: string,
    opts?: RepoWriteOptions,
  ): Promise<ActionExceptionRow | null> {
    return softDeleteRow(db, 'action_exceptions', exceptionId, opts);
  },
};
