import { deriveUnitKey } from '@/lib/calc/units';
import type {
  CreateActionInput,
  RepoWriteOptions,
  UpsertActionTargetInput,
} from '@/lib/data/types';
import {
  createActionSchema,
  upsertActionTargetSchema,
} from '@/lib/data/validators';
import { enqueueOutboxMutation } from '@/lib/db/outbox';
import type { MirrorDatabase } from '@/lib/db/schema';
import type {
  ActionGoalLinkRow,
  ActionRow,
  ActionTargetRow,
} from '@/lib/supabase/types';
import {
  generateUuid,
  resolveLocalToday,
  resolveNowIso,
  resolveUserId,
  softDeleteRow,
  upsertRowWithOutbox,
} from './base';

export interface CreateActionResult {
  action: ActionRow;
  target: ActionTargetRow;
  link: ActionGoalLinkRow | null;
}

export const actionsRepository = {
  /**
   * Atomically creates the `actions` row, its initial `action_targets` row,
   * and (if `goal_id` is set) its open `action_goal_links` row inside ONE Dexie rw transaction,
   * emitting outbox entries in strict causal `++seq` order (ADR-16 #1 & #2).
   */
  async create(
    db: MirrorDatabase,
    input: CreateActionInput,
    opts?: RepoWriteOptions,
  ): Promise<CreateActionResult> {
    const parsed = createActionSchema.parse(input);
    const nowIso = resolveNowIso(opts);
    const userId = resolveUserId(opts);
    const startsOn = parsed.starts_on ?? resolveLocalToday(opts);

    const actionId = parsed.id ?? generateUuid();
    const targetId = parsed.target_id ?? generateUuid();
    const linkId = parsed.link_id ?? generateUuid();

    const action: ActionRow = {
      id: actionId,
      user_id: userId,
      goal_id: parsed.goal_id ?? null,
      measure_type: parsed.measure_type,
      unit: parsed.unit,
      name: parsed.name,
      recurrence: parsed.recurrence,
      days_of_week: parsed.days_of_week ?? null,
      times_per_week: parsed.times_per_week ?? null,
      interval_days: parsed.interval_days ?? null,
      interval_anchor: parsed.interval_anchor ?? null,
      starts_on: startsOn,
      input_step: parsed.input_step,
      is_paused: parsed.is_paused,
      paused_until: parsed.paused_until ?? null,
      sort_order: parsed.sort_order,
      unit_key: parsed.unit_key ?? deriveUnitKey(parsed.unit),
      is_archived: parsed.is_archived,
      stalled_ack_on: null,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
      server_updated_at: nowIso,
      sync_seq: 0,
    };

    const target: ActionTargetRow = {
      id: targetId,
      user_id: userId,
      action_id: actionId,
      effective_from: startsOn,
      weekly_target: parsed.weekly_target,
      points_weight: parsed.points_weight,
      created_at: nowIso,
      updated_at: nowIso,
      server_updated_at: nowIso,
      sync_seq: 0,
    };

    const link: ActionGoalLinkRow | null = action.goal_id
      ? {
          id: linkId,
          user_id: userId,
          action_id: actionId,
          goal_id: action.goal_id,
          from_date: startsOn,
          to_date: null,
          created_at: nowIso,
          updated_at: nowIso,
          server_updated_at: nowIso,
          sync_seq: 0,
        }
      : null;

    await db.transaction(
      'rw',
      [db.actions, db.action_targets, db.action_goal_links, db.outbox],
      async () => {
        await db.actions.put(action);
        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: opts?.clientMutationId ?? generateUuid(),
            table: 'actions',
            rowId: action.id,
            op: 'upsert',
            payload: action as unknown as Record<string, unknown>,
            nowIso,
          });
        }

        await db.action_targets.put(target);
        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: generateUuid(),
            table: 'action_targets',
            rowId: target.id,
            op: 'upsert',
            payload: target as unknown as Record<string, unknown>,
            nowIso,
          });
        }

        if (link) {
          await db.action_goal_links.put(link);
          if (!opts?.skipOutbox) {
            await enqueueOutboxMutation(db, {
              clientMutationId: generateUuid(),
              table: 'action_goal_links',
              rowId: link.id,
              op: 'upsert',
              payload: link as unknown as Record<string, unknown>,
              nowIso,
            });
          }
        }
      },
    );

    return { action, target, link };
  },

  async upsert(
    db: MirrorDatabase,
    row: ActionRow,
    opts?: RepoWriteOptions,
  ): Promise<ActionRow> {
    const nowIso = resolveNowIso(opts);
    return upsertRowWithOutbox(
      db,
      'actions',
      { ...row, updated_at: nowIso },
      opts,
    );
  },

  async upsertTarget(
    db: MirrorDatabase,
    input: UpsertActionTargetInput,
    opts?: RepoWriteOptions,
  ): Promise<ActionTargetRow> {
    const parsed = upsertActionTargetSchema.parse(input);
    const nowIso = resolveNowIso(opts);
    const userId = resolveUserId(opts);
    const row: ActionTargetRow = {
      id: parsed.id ?? generateUuid(),
      user_id: userId,
      action_id: parsed.action_id,
      effective_from: parsed.effective_from,
      weekly_target: parsed.weekly_target,
      points_weight: parsed.points_weight,
      created_at: nowIso,
      updated_at: nowIso,
      server_updated_at: nowIso,
      sync_seq: 0,
    };
    return upsertRowWithOutbox(db, 'action_targets', row, opts);
  },

  async setPaused(
    db: MirrorDatabase,
    actionId: string,
    isPaused: boolean,
    pausedUntil: string | null = null,
    opts?: RepoWriteOptions,
  ): Promise<ActionRow | null> {
    const existing = await db.actions.get(actionId);
    if (!existing) return null;
    return this.upsert(
      db,
      {
        ...existing,
        is_paused: isPaused,
        paused_until: isPaused ? pausedUntil : null,
      },
      opts,
    );
  },

  async listActive(db: MirrorDatabase, userId?: string): Promise<ActionRow[]> {
    const uid = userId ?? resolveUserId();
    const rows = await db.actions.where('user_id').equals(uid).toArray();
    return rows
      .filter((a) => a.deleted_at === null)
      .sort((a, b) => a.sort_order - b.sort_order);
  },

  async softDelete(
    db: MirrorDatabase,
    actionId: string,
    opts?: RepoWriteOptions,
  ): Promise<ActionRow | null> {
    return softDeleteRow(db, 'actions', actionId, opts);
  },
};
