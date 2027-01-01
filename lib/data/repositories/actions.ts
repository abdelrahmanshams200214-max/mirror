import type { ISODate } from '@/lib/calc/date';
import { deriveUnitKey } from '@/lib/calc/units';
import type {
  CreateActionInput,
  RepoWriteOptions,
  UpdateActionDetailsInput,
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
  getActiveUserId,
  resolveActiveUserId,
  resolveLocalToday,
  resolveNowIso,
  softDeleteRow,
  upsertRowWithOutbox,
} from './base';

export interface CreateActionResult {
  action: ActionRow;
  target: ActionTargetRow;
  link: ActionGoalLinkRow | null;
}

export const actionsRepository = {
  async getById(
    db: MirrorDatabase,
    actionId: string,
  ): Promise<ActionRow | null> {
    const row = await db.actions.get(actionId);
    if (!row || row.deleted_at !== null) return null;
    return row;
  },

  /** Returns earliest non-voided, non-deleted log date for `actionId`, or null if none. */
  async getFirstLogDate(
    db: MirrorDatabase,
    actionId: string,
  ): Promise<ISODate | null> {
    const logs = await db.logs.where('action_id').equals(actionId).toArray();
    let earliest: ISODate | null = null;
    for (const log of logs) {
      if (log.voided || log.deleted_at !== null) continue;
      if (earliest === null || log.log_date < earliest) {
        earliest = log.log_date;
      }
    }
    return earliest;
  },

  /**
   * Mirrors `lock_measure_type()` on `actions` (`§3.3`, `§10.6`, `ADR-15 #4`):
   * Locked when the action has any non-voided log, any row in `action_goal_links`, or `goal_id !== null`.
   */
  async isMeasureLocked(
    db: MirrorDatabase,
    actionId: string,
  ): Promise<boolean> {
    const [action, links, logs] = await Promise.all([
      db.actions.get(actionId),
      db.action_goal_links.where('action_id').equals(actionId).toArray(),
      db.logs.where('action_id').equals(actionId).toArray(),
    ]);
    if (!action) return false;
    if (action.goal_id !== null) return true;
    if (links.length > 0) return true;
    return logs.some((l) => !l.voided && l.deleted_at === null);
  },

  async hasAnyLogs(db: MirrorDatabase, actionId: string): Promise<boolean> {
    const logs = await db.logs.where('action_id').equals(actionId).toArray();
    return logs.some((l) => l.deleted_at === null);
  },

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
    const userId = await resolveActiveUserId(db, opts);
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

  /**
   * Updates action metadata and (if weekly_target or points_weight changed) writes a dated
   * `action_targets` row for `effective_from = today` without touching prior historical rows (§3.3, §5.9).
   */
  async updateDetails(
    db: MirrorDatabase,
    actionId: string,
    input: UpdateActionDetailsInput,
    opts?: RepoWriteOptions,
  ): Promise<{ action: ActionRow; target: ActionTargetRow | null } | null> {
    const existing = await db.actions.get(actionId);
    if (!existing || existing.deleted_at !== null) return null;

    const nextMeasure = input.measure_type ?? existing.measure_type;
    const nextUnit =
      input.unit !== undefined
        ? input.unit.trim() || existing.unit
        : existing.unit;

    if (nextMeasure !== existing.measure_type || nextUnit !== existing.unit) {
      const locked = await this.isMeasureLocked(db, actionId);
      if (locked) {
        throw new Error('action_measure_locked');
      }
    }

    const existingTargets = (
      await db.action_targets.where('action_id').equals(actionId).toArray()
    ).sort((a, b) => a.effective_from.localeCompare(b.effective_from));
    const latestTarget = existingTargets[existingTargets.length - 1];

    const nextRecurrence = input.recurrence ?? existing.recurrence;
    let nextDaysOfWeek =
      'days_of_week' in input ? input.days_of_week : existing.days_of_week;
    let nextTimesPerWeek =
      'times_per_week' in input ? input.times_per_week : existing.times_per_week;
    let nextIntervalDays =
      'interval_days' in input ? input.interval_days : existing.interval_days;
    let nextIntervalAnchor =
      'interval_anchor' in input
        ? input.interval_anchor
        : existing.interval_anchor;

    if (nextRecurrence === 'daily') {
      nextDaysOfWeek = null;
      nextTimesPerWeek = null;
      nextIntervalDays = null;
      nextIntervalAnchor = null;
    } else if (nextRecurrence === 'specific_days') {
      nextTimesPerWeek = null;
      nextIntervalDays = null;
      nextIntervalAnchor = null;
    } else if (nextRecurrence === 'weekly_count') {
      nextDaysOfWeek = null;
      nextIntervalDays = null;
      nextIntervalAnchor = null;
    } else if (nextRecurrence === 'interval_days') {
      nextDaysOfWeek = null;
      nextTimesPerWeek = null;
    }

    const nextIsPaused = input.is_paused ?? existing.is_paused;
    const nextPausedUntil = nextIsPaused
      ? 'paused_until' in input
        ? (input.paused_until ?? null)
        : existing.paused_until
      : null;

    const parsed = createActionSchema.parse({
      id: existing.id,
      goal_id: existing.goal_id,
      measure_type: nextMeasure,
      unit: nextUnit,
      unit_key:
        input.unit_key !== undefined
          ? input.unit_key
          : deriveUnitKey(nextUnit),
      name: input.name ?? existing.name,
      recurrence: nextRecurrence,
      days_of_week: nextDaysOfWeek,
      times_per_week: nextTimesPerWeek,
      interval_days: nextIntervalDays,
      interval_anchor: nextIntervalAnchor,
      starts_on: existing.starts_on,
      input_step:
        input.input_step !== undefined ? input.input_step : existing.input_step,
      is_paused: nextIsPaused,
      paused_until: nextPausedUntil,
      sort_order: input.sort_order ?? existing.sort_order,
      is_archived: input.is_archived ?? existing.is_archived,
      weekly_target:
        input.weekly_target !== undefined
          ? input.weekly_target
          : (latestTarget?.weekly_target ?? 1),
      points_weight:
        input.points_weight !== undefined
          ? input.points_weight
          : (latestTarget?.points_weight ?? 1),
    });

    const nowIso = resolveNowIso(opts);
    const today = resolveLocalToday(opts);

    const updatedAction: ActionRow = {
      ...existing,
      measure_type: parsed.measure_type,
      unit: parsed.unit,
      unit_key: parsed.unit_key ?? deriveUnitKey(parsed.unit),
      name: parsed.name,
      recurrence: parsed.recurrence,
      days_of_week: parsed.days_of_week ?? null,
      times_per_week: parsed.times_per_week ?? null,
      interval_days: parsed.interval_days ?? null,
      interval_anchor: parsed.interval_anchor ?? null,
      input_step: parsed.input_step,
      is_paused: parsed.is_paused,
      paused_until: parsed.paused_until ?? null,
      sort_order: parsed.sort_order,
      is_archived: parsed.is_archived,
      updated_at: nowIso,
    };

    const targetChanged =
      !latestTarget ||
      latestTarget.weekly_target !== parsed.weekly_target ||
      latestTarget.points_weight !== parsed.points_weight;

    let writtenTarget: ActionTargetRow | null = null;
    if (targetChanged) {
      const sameDayRow = existingTargets.find((t) => t.effective_from === today);
      writtenTarget = {
        id: sameDayRow?.id ?? generateUuid(),
        user_id: existing.user_id,
        action_id: existing.id,
        effective_from: today,
        weekly_target: parsed.weekly_target,
        points_weight: parsed.points_weight,
        created_at: sameDayRow?.created_at ?? nowIso,
        updated_at: nowIso,
        server_updated_at: nowIso,
        sync_seq: sameDayRow?.sync_seq ?? 0,
      };
    }

    await db.transaction(
      'rw',
      [db.actions, db.action_targets, db.outbox],
      async () => {
        await db.actions.put(updatedAction);
        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: opts?.clientMutationId ?? generateUuid(),
            table: 'actions',
            rowId: updatedAction.id,
            op: 'upsert',
            payload: updatedAction as unknown as Record<string, unknown>,
            nowIso,
          });
        }
        if (writtenTarget) {
          await db.action_targets.put(writtenTarget);
          if (!opts?.skipOutbox) {
            await enqueueOutboxMutation(db, {
              clientMutationId: generateUuid(),
              table: 'action_targets',
              rowId: writtenTarget.id,
              op: 'upsert',
              payload: writtenTarget as unknown as Record<string, unknown>,
              nowIso,
            });
          }
        }
      },
    );

    return { action: updatedAction, target: writtenTarget };
  },

  async updateOrder(
    db: MirrorDatabase,
    orderedActionIds: string[],
    opts?: RepoWriteOptions,
  ): Promise<void> {
    const nowIso = resolveNowIso(opts);
    await db.transaction('rw', [db.actions, db.outbox], async () => {
      for (let idx = 0; idx < orderedActionIds.length; idx++) {
        const id = orderedActionIds[idx];
        if (!id) continue;
        const existing = await db.actions.get(id);
        if (!existing || existing.deleted_at !== null) continue;
        if (existing.sort_order === idx) continue;
        const updated: ActionRow = {
          ...existing,
          sort_order: idx,
          updated_at: nowIso,
        };
        await db.actions.put(updated);
        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: generateUuid(),
            table: 'actions',
            rowId: updated.id,
            op: 'upsert',
            payload: updated as unknown as Record<string, unknown>,
            nowIso,
          });
        }
      }
    });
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
    const userId = await resolveActiveUserId(db, opts);

    let targetId = parsed.id;
    let createdAt = nowIso;
    if (!targetId) {
      const existing = await db.action_targets
        .where('[action_id+effective_from]')
        .equals([parsed.action_id, parsed.effective_from])
        .first();
      if (existing) {
        targetId = existing.id;
        createdAt = existing.created_at;
      }
    }

    const row: ActionTargetRow = {
      id: targetId ?? generateUuid(),
      user_id: userId,
      action_id: parsed.action_id,
      effective_from: parsed.effective_from,
      weekly_target: parsed.weekly_target,
      points_weight: parsed.points_weight,
      created_at: createdAt,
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

  /**
   * Auto-resumes any paused action whose `paused_until < today` (§3.3).
   * Clears `is_paused = false, paused_until = null` and emits causal `outbox` upserts.
   */
  async autoResumeExpiredPausedActions(
    db: MirrorDatabase,
    today: ISODate,
    opts?: RepoWriteOptions,
  ): Promise<ActionRow[]> {
    const uid = await resolveActiveUserId(db, opts);
    const all = await db.actions.where('user_id').equals(uid).toArray();
    const expired = all.filter(
      (a) =>
        a.deleted_at === null &&
        a.is_paused &&
        a.paused_until !== null &&
        a.paused_until < today,
    );
    const resumed: ActionRow[] = [];
    for (const action of expired) {
      const next = await this.setPaused(db, action.id, false, null, opts);
      if (next) resumed.push(next);
    }
    return resumed;
  },

  async setArchived(
    db: MirrorDatabase,
    actionId: string,
    isArchived: boolean,
    opts?: RepoWriteOptions,
  ): Promise<ActionRow | null> {
    const existing = await db.actions.get(actionId);
    if (!existing) return null;
    return this.upsert(db, { ...existing, is_archived: isArchived }, opts);
  },

  async listActive(db: MirrorDatabase, userId?: string): Promise<ActionRow[]> {
    const uid = userId ?? (await getActiveUserId(db));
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
