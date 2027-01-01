import { addDays, diffDays, type ISODate } from '@/lib/calc/date';
import { deriveUnitKey } from '@/lib/calc/units';
import type {
  CreateGoalInput,
  CreateGoalLinkInput,
  PauseGoalInput,
  RepoWriteOptions,
  UpdateGoalInput,
} from '@/lib/data/types';
import {
  createGoalLinkSchema,
  createGoalSchema,
  isoDateSchema,
} from '@/lib/data/validators';
import { enqueueOutboxMutation } from '@/lib/db/outbox';
import type { MirrorDatabase } from '@/lib/db/schema';
import type {
  ActionGoalLinkRow,
  ActionRow,
  ActionTargetRow,
  GoalChangeRow,
  GoalCompletionRow,
  GoalLinkRow,
  GoalRow,
  GoalStatus,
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

function buildGoalChangeRow(
  userId: string,
  goalId: string,
  field: string,
  oldValue: string | null,
  newValue: string | null,
  nowIso: string,
): GoalChangeRow {
  return {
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
}

export const goalsRepository = {
  async getById(db: MirrorDatabase, goalId: string): Promise<GoalRow | null> {
    const row = await db.goals.get(goalId);
    if (!row || row.deleted_at !== null) return null;
    return row;
  },

  /**
   * Mirrors `lock_measure_type()` (`§4.5`, `§10.6`, `§10.10`, `ADR-15`, `P1-1`):
   * Once a goal has any linked action (current or historical in `action_goal_links`),
   * any non-deleted child goal, any non-voided log, or any completed stage,
   * `measure_type` and `unit` cannot be mutated in place.
   */
  async isMeasureLocked(db: MirrorDatabase, goalId: string): Promise<boolean> {
    const [directActions, links, children, stages] = await Promise.all([
      db.actions.where('goal_id').equals(goalId).toArray(),
      db.action_goal_links.where('goal_id').equals(goalId).toArray(),
      db.goals.where('parent_goal_id').equals(goalId).toArray(),
      db.stage_items.where('goal_id').equals(goalId).toArray(),
    ]);

    if (directActions.some((a) => a.deleted_at === null)) return true;
    if (links.length > 0) return true;
    if (children.some((c) => c.deleted_at === null)) return true;
    if (stages.some((s) => s.deleted_at === null && s.completed_on !== null)) {
      return true;
    }

    const actionIds = new Set<string>([
      ...directActions.map((a) => a.id),
      ...links.map((l) => l.action_id),
    ]);
    for (const actionId of actionIds) {
      const logs = await db.logs.where('action_id').equals(actionId).toArray();
      if (logs.some((l) => !l.voided && l.deleted_at === null)) return true;
    }
    return false;
  },

  /**
   * Mirrors `prevent_hard_delete()` (`§10.8`, `§10.10`, `ADR-05 #3`):
   * True when goal has actions, links, children, stages, or logs and must be archived/abandoned instead of deleted.
   */
  async hasProtectedHistory(
    db: MirrorDatabase,
    goalId: string,
  ): Promise<boolean> {
    const locked = await this.isMeasureLocked(db, goalId);
    if (locked) return true;
    const stages = await db.stage_items.where('goal_id').equals(goalId).toArray();
    return stages.some((s) => s.deleted_at === null);
  },

  /**
   * Mirrors `check_goal_hierarchy()` (`§3.2`, `ADR-15 #3`):
   * Enforces max depth 2 (parent -> child, no grandchildren) in both directions and forbids self-parenting.
   */
  async assertValidParentGoal(
    db: MirrorDatabase,
    goalId: string,
    parentGoalId: string | null,
  ): Promise<GoalRow | null> {
    if (!parentGoalId) return null;
    if (parentGoalId === goalId) {
      throw new Error('goal_self_parent_forbidden');
    }
    const parent = await db.goals.get(parentGoalId);
    if (!parent || parent.deleted_at !== null) {
      throw new Error(`parent_goal_not_found:${parentGoalId}`);
    }
    if (parent.parent_goal_id !== null) {
      throw new Error('goal_hierarchy_max_depth_2');
    }
    const ownChildren = await db.goals
      .where('parent_goal_id')
      .equals(goalId)
      .toArray();
    if (ownChildren.some((c) => c.deleted_at === null)) {
      throw new Error('goal_with_children_cannot_have_parent');
    }
    return parent;
  },

  async create(
    db: MirrorDatabase,
    input: CreateGoalInput,
    opts?: RepoWriteOptions,
  ): Promise<GoalRow> {
    const parsed = createGoalSchema.parse(input);
    const nowIso = resolveNowIso(opts);
    const userId = await resolveActiveUserId(db, opts);
    const id = parsed.id ?? generateUuid();

    let effectivePeriodId = parsed.period_id ?? null;
    if (parsed.parent_goal_id) {
      const parent = await this.assertValidParentGoal(
        db,
        id,
        parsed.parent_goal_id,
      );
      if (parent && effectivePeriodId === null) {
        effectivePeriodId = parent.period_id;
      }
    }

    const row: GoalRow = {
      id,
      user_id: userId,
      period_id: effectivePeriodId,
      parent_goal_id: parsed.parent_goal_id ?? null,
      name: parsed.name,
      note: parsed.note ?? null,
      measure_type: parsed.measure_type,
      unit: parsed.unit,
      total_target: parsed.total_target,
      deadline: parsed.deadline ?? null,
      status: parsed.status,
      paused_from: null,
      paused_until: null,
      deadline_shifted: false,
      is_favorite: parsed.is_favorite,
      unit_key: parsed.unit_key ?? deriveUnitKey(parsed.unit),
      sort_order: parsed.sort_order,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
      server_updated_at: nowIso,
      sync_seq: 0,
    };

    return upsertRowWithOutbox(db, 'goals', row, opts);
  },

  async updateDetails(
    db: MirrorDatabase,
    goalId: string,
    input: UpdateGoalInput,
    opts?: RepoWriteOptions,
  ): Promise<GoalRow | null> {
    const existing = await db.goals.get(goalId);
    if (!existing || existing.deleted_at !== null) return null;

    const nextMeasure = input.measure_type ?? existing.measure_type;
    const nextUnit =
      input.unit !== undefined ? input.unit.trim() || existing.unit : existing.unit;

    if (
      nextMeasure !== existing.measure_type ||
      nextUnit !== existing.unit
    ) {
      const locked = await this.isMeasureLocked(db, goalId);
      if (locked) {
        throw new Error('goal_measure_locked');
      }
    }

    const nextParentId =
      'parent_goal_id' in input
        ? (input.parent_goal_id ?? null)
        : existing.parent_goal_id;

    let nextPeriodId =
      'period_id' in input ? (input.period_id ?? null) : existing.period_id;

    if (nextParentId !== existing.parent_goal_id) {
      const parent = await this.assertValidParentGoal(db, goalId, nextParentId);
      if (parent && !('period_id' in input)) {
        nextPeriodId = parent.period_id;
      }
    }

    const parsed = createGoalSchema.parse({
      id: existing.id,
      period_id: nextPeriodId,
      parent_goal_id: nextParentId,
      name: input.name ?? existing.name,
      note: 'note' in input ? (input.note ?? null) : existing.note,
      measure_type: nextMeasure,
      unit: nextUnit,
      total_target:
        input.total_target !== undefined
          ? input.total_target
          : existing.total_target,
      deadline: 'deadline' in input ? (input.deadline ?? null) : existing.deadline,
      status: existing.status,
      is_favorite: input.is_favorite ?? existing.is_favorite,
      unit_key:
        input.unit_key !== undefined
          ? input.unit_key
          : deriveUnitKey(nextUnit),
      sort_order: input.sort_order ?? existing.sort_order,
    });

    const nowIso = resolveNowIso(opts);
    const updated: GoalRow = {
      ...existing,
      period_id: parsed.period_id ?? null,
      parent_goal_id: parsed.parent_goal_id ?? null,
      name: parsed.name,
      note: parsed.note ?? null,
      measure_type: parsed.measure_type,
      unit: parsed.unit,
      unit_key: parsed.unit_key ?? deriveUnitKey(parsed.unit),
      total_target: parsed.total_target,
      deadline: parsed.deadline ?? null,
      is_favorite: parsed.is_favorite,
      sort_order: parsed.sort_order,
      updated_at: nowIso,
    };

    const changes: GoalChangeRow[] = [];
    const pushChange = (
      field: string,
      oldVal: string | null,
      newVal: string | null,
    ) => {
      if (oldVal !== newVal) {
        changes.push(
          buildGoalChangeRow(
            existing.user_id,
            existing.id,
            field,
            oldVal,
            newVal,
            nowIso,
          ),
        );
      }
    };

    pushChange(
      'total_target',
      String(existing.total_target),
      String(updated.total_target),
    );
    pushChange('deadline', existing.deadline, updated.deadline);
    pushChange('unit', existing.unit, updated.unit);
    pushChange('measure_type', existing.measure_type, updated.measure_type);

    await db.transaction(
      'rw',
      [db.goals, db.goal_changes, db.outbox],
      async () => {
        await db.goals.put(updated);
        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: opts?.clientMutationId ?? generateUuid(),
            table: 'goals',
            rowId: updated.id,
            op: 'upsert',
            payload: updated as unknown as Record<string, unknown>,
            nowIso,
          });
        }
        for (const ch of changes) {
          await db.goal_changes.put(ch);
          if (!opts?.skipOutbox) {
            await enqueueOutboxMutation(db, {
              clientMutationId: generateUuid(),
              table: 'goal_changes',
              rowId: ch.id,
              op: 'upsert',
              payload: ch as unknown as Record<string, unknown>,
              nowIso,
            });
          }
        }
      },
    );

    return updated;
  },

  async upsert(
    db: MirrorDatabase,
    row: GoalRow,
    opts?: RepoWriteOptions,
  ): Promise<GoalRow> {
    const nowIso = resolveNowIso(opts);
    return upsertRowWithOutbox(db, 'goals', { ...row, updated_at: nowIso }, opts);
  },

  /**
   * Pauses a goal (`§3.2`, `§10.26`):
   * - Requires `paused_from`, optional `paused_until >= paused_from`.
   * - If `shift_deadline` is true and goal has a deadline:
   *   - When `paused_until` is given, shifts `deadline` immediately by `diffDays(paused_from, paused_until) + 1`.
   *   - When `paused_until` is null (open-ended), marks `deadline_shifted = true` and shifts on resume.
   * - Writes full audit entries in `goal_changes` inside the same atomic transaction.
   * - Never touches goal's actions (actions remain independent per `§10.26`).
   */
  async pause(
    db: MirrorDatabase,
    goalId: string,
    input: PauseGoalInput,
    opts?: RepoWriteOptions,
  ): Promise<GoalRow | null> {
    isoDateSchema.parse(input.paused_from);
    if (input.paused_until) {
      isoDateSchema.parse(input.paused_until);
      if (input.paused_until < input.paused_from) {
        throw new Error('pause_window_ordered');
      }
    }

    const existing = await db.goals.get(goalId);
    if (!existing || existing.deleted_at !== null) return null;

    const nowIso = resolveNowIso(opts);
    const wantShift = Boolean(input.shift_deadline && existing.deadline);
    let nextDeadline = existing.deadline;
    if (wantShift && existing.deadline && input.paused_until) {
      const pauseDays = Math.max(1, diffDays(input.paused_from, input.paused_until) + 1);
      nextDeadline = addDays(existing.deadline, pauseDays);
    }

    const updated: GoalRow = {
      ...existing,
      status: 'paused',
      paused_from: input.paused_from,
      paused_until: input.paused_until ?? null,
      deadline: nextDeadline,
      deadline_shifted: wantShift,
      updated_at: nowIso,
    };

    const changes: GoalChangeRow[] = [
      buildGoalChangeRow(
        existing.user_id,
        existing.id,
        'status',
        existing.status,
        'paused',
        nowIso,
      ),
      buildGoalChangeRow(
        existing.user_id,
        existing.id,
        'paused_from',
        existing.paused_from,
        updated.paused_from,
        nowIso,
      ),
    ];
    if (updated.paused_until !== existing.paused_until) {
      changes.push(
        buildGoalChangeRow(
          existing.user_id,
          existing.id,
          'paused_until',
          existing.paused_until,
          updated.paused_until,
          nowIso,
        ),
      );
    }
    if (existing.deadline) {
      changes.push(
        buildGoalChangeRow(
          existing.user_id,
          existing.id,
          'deadline_shifted',
          String(existing.deadline_shifted),
          String(wantShift),
          nowIso,
        ),
      );
    }
    if (nextDeadline !== existing.deadline) {
      changes.push(
        buildGoalChangeRow(
          existing.user_id,
          existing.id,
          'deadline',
          existing.deadline,
          nextDeadline,
          nowIso,
        ),
      );
    }

    await db.transaction(
      'rw',
      [db.goals, db.goal_changes, db.outbox],
      async () => {
        await db.goals.put(updated);
        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: opts?.clientMutationId ?? generateUuid(),
            table: 'goals',
            rowId: updated.id,
            op: 'upsert',
            payload: updated as unknown as Record<string, unknown>,
            nowIso,
          });
        }
        for (const ch of changes) {
          await db.goal_changes.put(ch);
          if (!opts?.skipOutbox) {
            await enqueueOutboxMutation(db, {
              clientMutationId: generateUuid(),
              table: 'goal_changes',
              rowId: ch.id,
              op: 'upsert',
              payload: ch as unknown as Record<string, unknown>,
              nowIso,
            });
          }
        }
      },
    );

    return updated;
  },

  async resume(
    db: MirrorDatabase,
    goalId: string,
    opts?: RepoWriteOptions,
  ): Promise<GoalRow | null> {
    const existing = await db.goals.get(goalId);
    if (!existing || existing.deleted_at !== null) return null;

    const nowIso = resolveNowIso(opts);
    const today = resolveLocalToday(opts);

    let nextDeadline = existing.deadline;
    if (
      existing.status === 'paused' &&
      existing.deadline_shifted &&
      existing.paused_until === null &&
      existing.paused_from &&
      existing.deadline
    ) {
      const elapsed = Math.max(1, diffDays(existing.paused_from, today));
      nextDeadline = addDays(existing.deadline, elapsed);
    }

    const updated: GoalRow = {
      ...existing,
      status: 'active',
      paused_from: null,
      paused_until: null,
      deadline_shifted: false,
      deadline: nextDeadline,
      updated_at: nowIso,
    };

    const changes: GoalChangeRow[] = [
      buildGoalChangeRow(
        existing.user_id,
        existing.id,
        'status',
        existing.status,
        'active',
        nowIso,
      ),
    ];
    if (nextDeadline !== existing.deadline) {
      changes.push(
        buildGoalChangeRow(
          existing.user_id,
          existing.id,
          'deadline',
          existing.deadline,
          nextDeadline,
          nowIso,
        ),
      );
    }

    await db.transaction(
      'rw',
      [db.goals, db.goal_changes, db.outbox],
      async () => {
        await db.goals.put(updated);
        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: opts?.clientMutationId ?? generateUuid(),
            table: 'goals',
            rowId: updated.id,
            op: 'upsert',
            payload: updated as unknown as Record<string, unknown>,
            nowIso,
          });
        }
        for (const ch of changes) {
          await db.goal_changes.put(ch);
          if (!opts?.skipOutbox) {
            await enqueueOutboxMutation(db, {
              clientMutationId: generateUuid(),
              table: 'goal_changes',
              rowId: ch.id,
              op: 'upsert',
              payload: ch as unknown as Record<string, unknown>,
              nowIso,
            });
          }
        }
      },
    );

    return updated;
  },

  /**
   * Auto-resumes any paused goal whose `paused_until < today` (`§3.2 #5`).
   * Returns the list of goals resumed so the app shell can display a calm in-app notice.
   */
  async autoResumeExpiredPausedGoals(
    db: MirrorDatabase,
    today: ISODate,
    opts?: RepoWriteOptions,
  ): Promise<GoalRow[]> {
    const uid = await resolveActiveUserId(db, opts);
    const all = await db.goals.where('user_id').equals(uid).toArray();
    const expired = all.filter(
      (g) =>
        g.deleted_at === null &&
        g.status === 'paused' &&
        g.paused_until !== null &&
        g.paused_until < today,
    );
    const resumed: GoalRow[] = [];
    for (const goal of expired) {
      const next = await this.resume(db, goal.id, opts);
      if (next) resumed.push(next);
    }
    return resumed;
  },

  async updateStatus(
    db: MirrorDatabase,
    goalId: string,
    status: GoalStatus,
    opts?: RepoWriteOptions,
  ): Promise<GoalRow | null> {
    const existing = await db.goals.get(goalId);
    if (!existing || existing.deleted_at !== null) return null;
    const nowIso = resolveNowIso(opts);
    const updated: GoalRow = {
      ...existing,
      status,
      paused_from: status === 'paused' ? existing.paused_from : null,
      paused_until: status === 'paused' ? existing.paused_until : null,
      deadline_shifted: status === 'paused' ? existing.deadline_shifted : false,
      updated_at: nowIso,
    };

    const change = buildGoalChangeRow(
      existing.user_id,
      existing.id,
      'status',
      existing.status,
      status,
      nowIso,
    );

    await db.transaction(
      'rw',
      [db.goals, db.goal_changes, db.outbox],
      async () => {
        await db.goals.put(updated);
        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: opts?.clientMutationId ?? generateUuid(),
            table: 'goals',
            rowId: updated.id,
            op: 'upsert',
            payload: updated as unknown as Record<string, unknown>,
            nowIso,
          });
        }
        if (existing.status !== status) {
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
      },
    );

    return updated;
  },

  async archive(
    db: MirrorDatabase,
    goalId: string,
    opts?: RepoWriteOptions,
  ): Promise<GoalRow | null> {
    return this.updateStatus(db, goalId, 'archived', opts);
  },

  async abandon(
    db: MirrorDatabase,
    goalId: string,
    opts?: RepoWriteOptions,
  ): Promise<GoalRow | null> {
    return this.updateStatus(db, goalId, 'abandoned', opts);
  },

  async reactivate(
    db: MirrorDatabase,
    goalId: string,
    opts?: RepoWriteOptions,
  ): Promise<GoalRow | null> {
    return this.resume(db, goalId, opts);
  },

  async toggleFavorite(
    db: MirrorDatabase,
    goalId: string,
    opts?: RepoWriteOptions,
  ): Promise<GoalRow | null> {
    const existing = await db.goals.get(goalId);
    if (!existing || existing.deleted_at !== null) return null;
    return this.upsert(
      db,
      { ...existing, is_favorite: !existing.is_favorite },
      opts,
    );
  },

  async updateNote(
    db: MirrorDatabase,
    goalId: string,
    note: string | null,
    opts?: RepoWriteOptions,
  ): Promise<GoalRow | null> {
    const existing = await db.goals.get(goalId);
    if (!existing || existing.deleted_at !== null) return null;
    const trimmed = note ? note.trim().slice(0, 500) : null;
    return this.upsert(db, { ...existing, note: trimmed || null }, opts);
  },

  /**
   * Copies actions from an archived goal to a newly created goal with zero logs (`§4.5`, `§10.6`).
   * New actions adopt the target goal's `measure_type` and `unit` while preserving name, recurrence, weight, and step.
   */
  async copyActionsFromGoal(
    db: MirrorDatabase,
    sourceGoalId: string,
    targetGoal: GoalRow,
    opts?: RepoWriteOptions,
  ): Promise<ActionRow[]> {
    const nowIso = resolveNowIso(opts);
    const today = resolveLocalToday(opts);
    const userId = await resolveActiveUserId(db, opts);

    const sourceActions = (
      await db.actions.where('goal_id').equals(sourceGoalId).toArray()
    ).filter((a) => a.deleted_at === null);

    if (sourceActions.length === 0) return [];

    const allTargets = await db.action_targets
      .where('user_id')
      .equals(userId)
      .toArray();

    const createdActions: ActionRow[] = [];
    const createdTargets: ActionTargetRow[] = [];
    const createdLinks: ActionGoalLinkRow[] = [];

    for (const src of sourceActions) {
      const targetsForAction = allTargets
        .filter((t) => t.action_id === src.id)
        .sort((a, b) => a.effective_from.localeCompare(b.effective_from));
      const latestTarget = targetsForAction[targetsForAction.length - 1];
      const newActionId = generateUuid();
      const sameUnit =
        src.measure_type === targetGoal.measure_type &&
        src.unit.trim() === targetGoal.unit.trim();

      const nextAction: ActionRow = {
        id: newActionId,
        user_id: userId,
        goal_id: targetGoal.id,
        measure_type: targetGoal.measure_type,
        unit: targetGoal.unit,
        unit_key: targetGoal.unit_key ?? deriveUnitKey(targetGoal.unit),
        name: src.name,
        recurrence: src.recurrence,
        days_of_week: src.days_of_week ? [...src.days_of_week] : null,
        times_per_week: src.times_per_week,
        interval_days: src.interval_days,
        interval_anchor: src.recurrence === 'interval_days' ? today : null,
        starts_on: today,
        input_step: sameUnit ? src.input_step : 1,
        is_paused: false,
        paused_until: null,
        sort_order: src.sort_order,
        is_archived: false,
        stalled_ack_on: null,
        created_at: nowIso,
        updated_at: nowIso,
        deleted_at: null,
        server_updated_at: nowIso,
        sync_seq: 0,
      };

      const nextTarget: ActionTargetRow = {
        id: generateUuid(),
        user_id: userId,
        action_id: newActionId,
        effective_from: today,
        weekly_target:
          sameUnit && latestTarget ? latestTarget.weekly_target : 7,
        points_weight: latestTarget ? latestTarget.points_weight : 1,
        created_at: nowIso,
        updated_at: nowIso,
        server_updated_at: nowIso,
        sync_seq: 0,
      };

      const nextLink: ActionGoalLinkRow = {
        id: generateUuid(),
        user_id: userId,
        action_id: newActionId,
        goal_id: targetGoal.id,
        from_date: today,
        to_date: null,
        created_at: nowIso,
        updated_at: nowIso,
        server_updated_at: nowIso,
        sync_seq: 0,
      };

      createdActions.push(nextAction);
      createdTargets.push(nextTarget);
      createdLinks.push(nextLink);
    }

    await db.transaction(
      'rw',
      [db.actions, db.action_targets, db.action_goal_links, db.outbox],
      async () => {
        for (let i = 0; i < createdActions.length; i++) {
          const act = createdActions[i]!;
          const tgt = createdTargets[i]!;
          const lnk = createdLinks[i]!;
          await db.actions.put(act);
          await db.action_targets.put(tgt);
          await db.action_goal_links.put(lnk);
          if (!opts?.skipOutbox) {
            await enqueueOutboxMutation(db, {
              clientMutationId: generateUuid(),
              table: 'actions',
              rowId: act.id,
              op: 'upsert',
              payload: act as unknown as Record<string, unknown>,
              nowIso,
            });
            await enqueueOutboxMutation(db, {
              clientMutationId: generateUuid(),
              table: 'action_targets',
              rowId: tgt.id,
              op: 'upsert',
              payload: tgt as unknown as Record<string, unknown>,
              nowIso,
            });
            await enqueueOutboxMutation(db, {
              clientMutationId: generateUuid(),
              table: 'action_goal_links',
              rowId: lnk.id,
              op: 'upsert',
              payload: lnk as unknown as Record<string, unknown>,
              nowIso,
            });
          }
        }
      },
    );

    return createdActions;
  },

  async recordChange(
    db: MirrorDatabase,
    goalId: string,
    field: string,
    oldValue: string | null,
    newValue: string | null,
    opts?: RepoWriteOptions,
  ): Promise<GoalChangeRow> {
    const nowIso = resolveNowIso(opts);
    const userId = await resolveActiveUserId(db, opts);
    const row = buildGoalChangeRow(
      userId,
      goalId,
      field,
      oldValue,
      newValue,
      nowIso,
    );
    return upsertRowWithOutbox(db, 'goal_changes', row, opts);
  },

  async listChanges(
    db: MirrorDatabase,
    goalId: string,
  ): Promise<GoalChangeRow[]> {
    const rows = await db.goal_changes.where('goal_id').equals(goalId).toArray();
    return rows.sort((a, b) => b.changed_at.localeCompare(a.changed_at));
  },

  async listLinks(db: MirrorDatabase, goalId: string): Promise<GoalLinkRow[]> {
    const rows = await db.goal_links.where('goal_id').equals(goalId).toArray();
    return rows
      .filter((l) => l.deleted_at === null)
      .sort((a, b) => a.position - b.position);
  },

  async listActive(db: MirrorDatabase, userId?: string): Promise<GoalRow[]> {
    const uid = userId ?? (await getActiveUserId(db));
    const rows = await db.goals.where('user_id').equals(uid).toArray();
    return rows
      .filter((g) => g.deleted_at === null)
      .sort((a, b) => a.sort_order - b.sort_order);
  },

  async softDelete(
    db: MirrorDatabase,
    goalId: string,
    opts?: RepoWriteOptions,
  ): Promise<GoalRow | null> {
    return softDeleteRow(db, 'goals', goalId, opts);
  },

  async addLink(
    db: MirrorDatabase,
    input: CreateGoalLinkInput,
    opts?: RepoWriteOptions,
  ): Promise<GoalLinkRow> {
    const parsed = createGoalLinkSchema.parse(input);
    const nowIso = resolveNowIso(opts);
    const userId = await resolveActiveUserId(db, opts);
    const row: GoalLinkRow = {
      id: parsed.id ?? generateUuid(),
      user_id: userId,
      goal_id: parsed.goal_id,
      label: parsed.label,
      url: parsed.url,
      position: parsed.position,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
      server_updated_at: nowIso,
      sync_seq: 0,
    };
    return upsertRowWithOutbox(db, 'goal_links', row, opts);
  },

  async softDeleteLink(
    db: MirrorDatabase,
    linkId: string,
    opts?: RepoWriteOptions,
  ): Promise<GoalLinkRow | null> {
    return softDeleteRow(db, 'goal_links', linkId, opts);
  },

  async recordCompletion(
    db: MirrorDatabase,
    input: {
      id?: string;
      goal_id: string;
      reached_on: string;
      percentage: number;
    },
    opts?: RepoWriteOptions,
  ): Promise<GoalCompletionRow> {
    const nowIso = resolveNowIso(opts);
    const userId = await resolveActiveUserId(db, opts);
    const row: GoalCompletionRow = {
      id: input.id ?? generateUuid(),
      user_id: userId,
      goal_id: input.goal_id,
      reached_on: input.reached_on,
      percentage: input.percentage,
      created_at: nowIso,
      deleted_at: null,
      server_updated_at: nowIso,
      sync_seq: 0,
    };
    return upsertRowWithOutbox(db, 'goal_completions', row, opts);
  },

  /**
   * Records a goal's first reach of >=100% on `reachedOn` once per day if not already recorded (`§7.2`).
   */
  async ensureCompletionRecorded(
    db: MirrorDatabase,
    goalId: string,
    reachedOn: ISODate,
    percentage: number,
    opts?: RepoWriteOptions,
  ): Promise<GoalCompletionRow | null> {
    const existing = (
      await db.goal_completions.where('goal_id').equals(goalId).toArray()
    ).filter((c) => c.deleted_at === null);
    if (existing.some((c) => c.reached_on === reachedOn)) {
      return null;
    }
    return this.recordCompletion(
      db,
      { goal_id: goalId, reached_on: reachedOn, percentage },
      opts,
    );
  },

  async softDeleteCompletion(
    db: MirrorDatabase,
    completionId: string,
    opts?: RepoWriteOptions,
  ): Promise<GoalCompletionRow | null> {
    return softDeleteRow(db, 'goal_completions', completionId, opts);
  },
};
