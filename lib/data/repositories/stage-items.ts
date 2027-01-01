import type { ISODate } from '@/lib/calc/date';
import { stageStats } from '@/lib/calc/stages';
import type {
  CreateStageItemInput,
  RepoWriteOptions,
  UpdateStageItemInput,
} from '@/lib/data/types';
import { createStageItemSchema, isoDateSchema } from '@/lib/data/validators';
import { enqueueOutboxMutation } from '@/lib/db/outbox';
import type { MirrorDatabase } from '@/lib/db/schema';
import type { GoalChangeRow, StageItemRow } from '@/lib/supabase/types';
import {
  generateUuid,
  resolveActiveUserId,
  resolveNowIso,
  softDeleteRow,
} from './base';

async function syncParentStageGoalTarget(
  db: MirrorDatabase,
  goalId: string,
  nowIso: string,
  opts?: RepoWriteOptions,
): Promise<void> {
  const goal = await db.goals.get(goalId);
  if (!goal || goal.deleted_at !== null || goal.measure_type !== 'stages') {
    return;
  }
  const stages = await db.stage_items.where('goal_id').equals(goalId).toArray();
  const stats = stageStats(stages, goalId);
  if (goal.total_target !== stats.total) {
    const updatedGoal = {
      ...goal,
      total_target: stats.total,
      updated_at: nowIso,
    };
    await db.goals.put(updatedGoal);
    if (!opts?.skipOutbox) {
      await enqueueOutboxMutation(db, {
        clientMutationId: generateUuid(),
        table: 'goals',
        rowId: updatedGoal.id,
        op: 'upsert',
        payload: updatedGoal as unknown as Record<string, unknown>,
        nowIso,
      });
    }
  }
}

async function writeStageChange(
  db: MirrorDatabase,
  userId: string,
  goalId: string,
  field: string,
  oldValue: string | null,
  newValue: string | null,
  nowIso: string,
  opts?: RepoWriteOptions,
): Promise<void> {
  const change: GoalChangeRow = {
    id: generateUuid(),
    user_id: userId,
    goal_id: goalId,
    field,
    old_value: oldValue,
    new_value: newValue,
    changed_at: nowIso,
    created_at: nowIso,
    server_updated_at: nowIso,
    sync_seq: 0,
  };
  await db.goal_changes.put(change);
  if (!opts?.skipOutbox) {
    await enqueueOutboxMutation(db, {
      clientMutationId: generateUuid(),
      table: 'goal_changes',
      rowId: change.id,
      op: 'upsert',
      payload: change as unknown as Record<string, unknown>,
      nowIso,
    });
  }
}

export const stageItemsRepository = {
  async create(
    db: MirrorDatabase,
    input: CreateStageItemInput,
    opts?: RepoWriteOptions,
  ): Promise<StageItemRow> {
    const parsed = createStageItemSchema.parse(input);
    const nowIso = resolveNowIso(opts);
    const userId = await resolveActiveUserId(db, opts);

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

    await db.transaction(
      'rw',
      [db.stage_items, db.goals, db.goal_changes, db.outbox],
      async () => {
        await db.stage_items.put(row);
        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: opts?.clientMutationId ?? generateUuid(),
            table: 'stage_items',
            rowId: row.id,
            op: 'upsert',
            payload: row as unknown as Record<string, unknown>,
            nowIso,
          });
        }
        await syncParentStageGoalTarget(db, row.goal_id, nowIso, opts);
        await writeStageChange(
          db,
          userId,
          row.goal_id,
          'stage_added',
          null,
          row.name,
          nowIso,
          opts,
        );
      },
    );

    return row;
  },

  async updateStage(
    db: MirrorDatabase,
    stageId: string,
    input: UpdateStageItemInput,
    opts?: RepoWriteOptions,
  ): Promise<StageItemRow | null> {
    const existing = await db.stage_items.get(stageId);
    if (!existing || existing.deleted_at !== null) return null;
    if (input.due_on) {
      isoDateSchema.parse(input.due_on);
    }
    const nowIso = resolveNowIso(opts);
    const nextName =
      input.name !== undefined ? input.name.trim() || existing.name : existing.name;
    const updated: StageItemRow = {
      ...existing,
      name: nextName.slice(0, 120),
      due_on: 'due_on' in input ? (input.due_on ?? null) : existing.due_on,
      updated_at: nowIso,
    };

    await db.transaction('rw', [db.stage_items, db.outbox], async () => {
      await db.stage_items.put(updated);
      if (!opts?.skipOutbox) {
        await enqueueOutboxMutation(db, {
          clientMutationId: opts?.clientMutationId ?? generateUuid(),
          table: 'stage_items',
          rowId: updated.id,
          op: 'upsert',
          payload: updated as unknown as Record<string, unknown>,
          nowIso,
        });
      }
    });

    return updated;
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
    const updated: StageItemRow = {
      ...existing,
      status: 'done',
      completed_on: completedOn,
      cancelled_on: null,
      updated_at: nowIso,
    };

    await db.transaction(
      'rw',
      [db.stage_items, db.goals, db.goal_changes, db.outbox],
      async () => {
        await db.stage_items.put(updated);
        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: opts?.clientMutationId ?? generateUuid(),
            table: 'stage_items',
            rowId: updated.id,
            op: 'upsert',
            payload: updated as unknown as Record<string, unknown>,
            nowIso,
          });
        }
        await syncParentStageGoalTarget(db, updated.goal_id, nowIso, opts);
        await writeStageChange(
          db,
          updated.user_id,
          updated.goal_id,
          'stage_done',
          existing.status,
          `${updated.name} (${completedOn})`,
          nowIso,
          opts,
        );
      },
    );

    return updated;
  },

  async reopen(
    db: MirrorDatabase,
    stageId: string,
    opts?: RepoWriteOptions,
  ): Promise<StageItemRow | null> {
    const existing = await db.stage_items.get(stageId);
    if (!existing) return null;
    const nowIso = resolveNowIso(opts);
    const updated: StageItemRow = {
      ...existing,
      status: 'active',
      completed_on: null,
      cancelled_on: null,
      updated_at: nowIso,
    };

    await db.transaction(
      'rw',
      [db.stage_items, db.goals, db.goal_changes, db.outbox],
      async () => {
        await db.stage_items.put(updated);
        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: opts?.clientMutationId ?? generateUuid(),
            table: 'stage_items',
            rowId: updated.id,
            op: 'upsert',
            payload: updated as unknown as Record<string, unknown>,
            nowIso,
          });
        }
        await syncParentStageGoalTarget(db, updated.goal_id, nowIso, opts);
        await writeStageChange(
          db,
          updated.user_id,
          updated.goal_id,
          'stage_reopened',
          existing.status,
          updated.name,
          nowIso,
          opts,
        );
      },
    );

    return updated;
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
    const updated: StageItemRow = {
      ...existing,
      status: 'cancelled',
      cancelled_on: cancelledOn,
      updated_at: nowIso,
    };

    await db.transaction(
      'rw',
      [db.stage_items, db.goals, db.goal_changes, db.outbox],
      async () => {
        await db.stage_items.put(updated);
        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: opts?.clientMutationId ?? generateUuid(),
            table: 'stage_items',
            rowId: updated.id,
            op: 'upsert',
            payload: updated as unknown as Record<string, unknown>,
            nowIso,
          });
        }
        await syncParentStageGoalTarget(db, updated.goal_id, nowIso, opts);
        await writeStageChange(
          db,
          updated.user_id,
          updated.goal_id,
          'stage_cancelled',
          existing.status,
          `${updated.name} (${cancelledOn})`,
          nowIso,
          opts,
        );
      },
    );

    return updated;
  },

  async reorder(
    db: MirrorDatabase,
    goalId: string,
    orderedStageIds: string[],
    opts?: RepoWriteOptions,
  ): Promise<void> {
    const nowIso = resolveNowIso(opts);
    await db.transaction('rw', [db.stage_items, db.outbox], async () => {
      for (let idx = 0; idx < orderedStageIds.length; idx++) {
        const id = orderedStageIds[idx];
        if (!id) continue;
        const existing = await db.stage_items.get(id);
        if (!existing || existing.goal_id !== goalId || existing.deleted_at !== null) {
          continue;
        }
        if (existing.position === idx) continue;
        const updated: StageItemRow = {
          ...existing,
          position: idx,
          updated_at: nowIso,
        };
        await db.stage_items.put(updated);
        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: generateUuid(),
            table: 'stage_items',
            rowId: updated.id,
            op: 'upsert',
            payload: updated as unknown as Record<string, unknown>,
            nowIso,
          });
        }
      }
    });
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
