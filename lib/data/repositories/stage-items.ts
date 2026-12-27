import type { ISODate } from '@/lib/calc/date';
import type { CreateStageItemInput, RepoWriteOptions } from '@/lib/data/types';
import { createStageItemSchema, isoDateSchema } from '@/lib/data/validators';
import type { MirrorDatabase } from '@/lib/db/schema';
import type { StageItemRow } from '@/lib/supabase/types';
import {
  generateUuid,
  resolveNowIso,
  resolveUserId,
  softDeleteRow,
  upsertRowWithOutbox,
} from './base';

export const stageItemsRepository = {
  async create(
    db: MirrorDatabase,
    input: CreateStageItemInput,
    opts?: RepoWriteOptions,
  ): Promise<StageItemRow> {
    const parsed = createStageItemSchema.parse(input);
    const nowIso = resolveNowIso(opts);
    const userId = resolveUserId(opts);

    const row: StageItemRow = {
      id: parsed.id ?? generateUuid(),
      user_id: userId,
      goal_id: parsed.goal_id,
      name: parsed.name,
      position: parsed.position,
      due_on: parsed.due_on ?? null,
      status: parsed.status,
      completed_on: parsed.completed_on ?? null,
      cancelled_on: parsed.cancelled_on ?? null,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
      server_updated_at: nowIso,
      sync_seq: 0,
    };

    return upsertRowWithOutbox(db, 'stage_items', row, opts);
  },

  async markDone(
    db: MirrorDatabase,
    stageId: string,
    completedOn: ISODate,
    opts?: RepoWriteOptions,
  ): Promise<StageItemRow | null> {
    isoDateSchema.parse(completedOn);
    const existing = await db.stage_items.get(stageId);
    if (!existing) return null;
    const nowIso = resolveNowIso(opts);
    return upsertRowWithOutbox(
      db,
      'stage_items',
      {
        ...existing,
        status: 'done',
        completed_on: completedOn,
        cancelled_on: null,
        updated_at: nowIso,
      },
      opts,
    );
  },

  async cancel(
    db: MirrorDatabase,
    stageId: string,
    cancelledOn: ISODate,
    opts?: RepoWriteOptions,
  ): Promise<StageItemRow | null> {
    isoDateSchema.parse(cancelledOn);
    const existing = await db.stage_items.get(stageId);
    if (!existing) return null;
    const nowIso = resolveNowIso(opts);
    // Preserves existing completed_on so ADR-01 / §10.9 denominator rule stays exact!
    return upsertRowWithOutbox(
      db,
      'stage_items',
      {
        ...existing,
        status: 'cancelled',
        cancelled_on: cancelledOn,
        updated_at: nowIso,
      },
      opts,
    );
  },

  async listByGoal(
    db: MirrorDatabase,
    goalId: string,
  ): Promise<StageItemRow[]> {
    const rows = await db.stage_items.where('goal_id').equals(goalId).toArray();
    return rows
      .filter((s) => s.deleted_at === null)
      .sort((a, b) => a.position - b.position);
  },

  async softDelete(
    db: MirrorDatabase,
    stageId: string,
    opts?: RepoWriteOptions,
  ): Promise<StageItemRow | null> {
    return softDeleteRow(db, 'stage_items', stageId, opts);
  },
};
