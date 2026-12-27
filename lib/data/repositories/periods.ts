import type { CreatePeriodInput, RepoWriteOptions } from '@/lib/data/types';
import { createPeriodSchema } from '@/lib/data/validators';
import type { MirrorDatabase } from '@/lib/db/schema';
import type { PeriodRow } from '@/lib/supabase/types';
import {
  generateUuid,
  resolveNowIso,
  resolveUserId,
  softDeleteRow,
  upsertRowWithOutbox,
} from './base';

export const periodsRepository = {
  async create(
    db: MirrorDatabase,
    input: CreatePeriodInput,
    opts?: RepoWriteOptions,
  ): Promise<PeriodRow> {
    const parsed = createPeriodSchema.parse(input);
    const nowIso = resolveNowIso(opts);
    const userId = resolveUserId(opts);
    const id = parsed.id ?? generateUuid();

    const row: PeriodRow = {
      id,
      user_id: userId,
      name: parsed.name,
      starts_on: parsed.starts_on,
      ends_on: parsed.ends_on,
      sort_order: parsed.sort_order,
      note: parsed.note ?? null,
      main_goal_id: parsed.main_goal_id ?? null,
      is_archived: parsed.is_archived,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
      server_updated_at: nowIso,
      sync_seq: 0,
    };

    return upsertRowWithOutbox(db, 'periods', row, opts);
  },

  async upsert(
    db: MirrorDatabase,
    row: PeriodRow,
    opts?: RepoWriteOptions,
  ): Promise<PeriodRow> {
    const nowIso = resolveNowIso(opts);
    return upsertRowWithOutbox(
      db,
      'periods',
      { ...row, updated_at: nowIso },
      opts,
    );
  },

  async setMainGoal(
    db: MirrorDatabase,
    periodId: string,
    mainGoalId: string | null,
    opts?: RepoWriteOptions,
  ): Promise<PeriodRow | null> {
    const existing = await db.periods.get(periodId);
    if (!existing) return null;
    return this.upsert(db, { ...existing, main_goal_id: mainGoalId }, opts);
  },

  async listActive(
    db: MirrorDatabase,
    userId?: string,
  ): Promise<PeriodRow[]> {
    const uid = userId ?? resolveUserId();
    const rows = await db.periods.where('user_id').equals(uid).toArray();
    return rows
      .filter((p) => p.deleted_at === null)
      .sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  },

  async softDelete(
    db: MirrorDatabase,
    periodId: string,
    opts?: RepoWriteOptions,
  ): Promise<PeriodRow | null> {
    return softDeleteRow(db, 'periods', periodId, opts);
  },
};
