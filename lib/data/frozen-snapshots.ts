import {
  addDays,
  type CalcContext,
  type ISODate,
  localDateInTimezone,
  r2,
  r4,
  weekEndOf,
  weekStartOf,
} from '@/lib/calc/date';
import {
  adjustedTarget,
  availableDaysInWeek,
  expectedDaysInWeek,
} from '@/lib/calc/expected-days';
import { weekDeduction } from '@/lib/calc/negatives';
import {
  resolveActionTargetLive,
  resolveWeekWeight,
} from '@/lib/calc/snap';
import { toUserUnits } from '@/lib/calc/units';
import {
  generateUuid,
  resolveActiveUserId,
  resolveNowIso,
} from '@/lib/data/repositories/base';
import { enqueueOutboxMutation } from '@/lib/db/outbox';
import type { MirrorDatabase } from '@/lib/db/schema';
import type {
  GoalWeekSnapshotRow,
  Json,
  WeekSnapshotRow,
  WeekTargetRow,
} from '@/lib/supabase/types';

/** Upper bound on historical closed weeks frozen in one bootstrap sweep (§7.6). */
export const MAX_SNAPSHOT_LOOKBACK_WEEKS = 104 as const;

export interface FreezeClosedWeeksOptions {
  userId?: string;
  now?: Date;
  timezone?: string;
  skipOutbox?: boolean;
  maxLookbackWeeks?: number;
}

export interface FreezeClosedWeeksResult {
  frozenWeeks: ISODate[];
  createdWeekTargets: number;
  createdWeekSnapshots: number;
  createdGoalWeekSnapshots: number;
}

function findEarliestDataDate(ctx: CalcContext): ISODate | null {
  let earliest: ISODate | null = null;
  const consider = (candidate: ISODate | null | undefined) => {
    if (!candidate || candidate > ctx.today) return;
    if (earliest === null || candidate < earliest) {
      earliest = candidate;
    }
  };

  for (const action of ctx.actions) {
    if (action.deleted_at !== null) continue;
    consider(action.starts_on);
  }
  for (const log of ctx.logs) {
    if (log.deleted_at !== null || log.voided) continue;
    consider(log.log_date);
  }
  for (const occ of ctx.negativeOccurrences) {
    if (occ.deleted_at !== null) continue;
    consider(occ.log_date);
  }
  for (const goal of ctx.goals) {
    if (goal.deleted_at !== null) continue;
    const createdLocal = localDateInTimezone(
      new Date(goal.created_at),
      ctx.timezone,
    );
    consider(createdLocal);
  }

  return earliest;
}

/**
 * Automatically freezes past closed weeks (`weekEndOf(ws) < ctx.today`) into
 * `week_targets`, `week_snapshots`, and `goal_week_snapshots` (§7.6, ADR-05 #2, ADR-15 #1).
 *
 * Guarantees:
 * - Strict immutability: existing snapshot rows are NEVER overwritten or mutated.
 * - Open current week is NEVER prematurely frozen.
 * - Fully atomic & idempotent inside a single Dexie `rw` transaction.
 */
export async function ensureClosedWeekSnapshots(
  db: MirrorDatabase,
  ctx: CalcContext,
  opts?: FreezeClosedWeeksOptions,
): Promise<FreezeClosedWeeksResult> {
  const earliestDate = findEarliestDataDate(ctx);
  if (!earliestDate) {
    return {
      frozenWeeks: [],
      createdWeekTargets: 0,
      createdWeekSnapshots: 0,
      createdGoalWeekSnapshots: 0,
    };
  }

  const maxLookbackWeeks =
    opts?.maxLookbackWeeks ?? MAX_SNAPSHOT_LOOKBACK_WEEKS;
  const currentWeekStart = weekStartOf(ctx.today, ctx.weekStart);
  const earliestWeekStart = weekStartOf(earliestDate, ctx.weekStart);
  const floorWeekStart = addDays(currentWeekStart, -(7 * maxLookbackWeeks));
  const startWeek =
    earliestWeekStart < floorWeekStart ? floorWeekStart : earliestWeekStart;

  const closedWeeks: ISODate[] = [];
  let cursor = startWeek;
  while (weekEndOf(cursor) < ctx.today) {
    closedWeeks.push(cursor);
    cursor = addDays(cursor, 7);
  }

  if (closedWeeks.length === 0) {
    return {
      frozenWeeks: [],
      createdWeekTargets: 0,
      createdWeekSnapshots: 0,
      createdGoalWeekSnapshots: 0,
    };
  }

  const userId = await resolveActiveUserId(db, opts);
  const nowIso = resolveNowIso(opts);

  const frozenWeeks: ISODate[] = [];
  let createdWeekTargets = 0;
  let createdWeekSnapshots = 0;
  let createdGoalWeekSnapshots = 0;

  await db.transaction(
    'rw',
    [
      db.week_targets,
      db.week_snapshots,
      db.goal_week_snapshots,
      db.outbox,
    ],
    async () => {
      const [existingTargets, existingSnaps, existingGoalSnaps] =
        await Promise.all([
          db.week_targets.where('user_id').equals(userId).toArray(),
          db.week_snapshots.where('user_id').equals(userId).toArray(),
          db.goal_week_snapshots.where('user_id').equals(userId).toArray(),
        ]);

      const existingSnapWeeks = new Set(existingSnaps.map((s) => s.week_start));
      const existingTargetKeys = new Set(
        existingTargets.map((t) => `${t.action_id}|${t.week_start}`),
      );
      const existingGoalSnapKeys = new Set(
        existingGoalSnaps.map((g) => `${g.goal_id}|${g.week_start}`),
      );

      for (const ws of closedWeeks) {
        // Strict immutability guard (ADR-05 #2, ADR-15 #1)
        if (existingSnapWeeks.has(ws)) continue;

        const weekEnd = weekEndOf(ws);

        // 1. Freeze week_targets for active actions present in this closed week
        for (const action of ctx.actions) {
          if (
            action.deleted_at !== null ||
            action.is_paused ||
            action.is_archived ||
            action.starts_on > weekEnd
          ) {
            continue;
          }
          const targetKey = `${action.id}|${ws}`;
          if (existingTargetKeys.has(targetKey)) continue;

          const expected = expectedDaysInWeek(action, ws);
          const available = availableDaysInWeek(ctx, action, ws);
          const liveRow = resolveActionTargetLive(ctx, action.id, ws);
          const originalTarget = liveRow?.weekly_target ?? 0;
          const adjTarget = adjustedTarget(ctx, action, ws);
          const weight = resolveWeekWeight(ctx, action.id, ws);
          const adjUser = toUserUnits(
            adjTarget,
            action.measure_type,
            action.unit_key,
            action.unit,
          );
          const requiredPoints = r4(adjUser * weight);

          const targetRow: WeekTargetRow = {
            id: generateUuid(),
            user_id: userId,
            action_id: action.id,
            week_start: ws,
            expected_days: expected,
            available_days: available,
            original_target: originalTarget,
            adjusted_target: adjTarget,
            weight_snapshot: weight,
            required_points: requiredPoints,
            snapshot_at: nowIso,
            frozen_at: nowIso,
            created_at: nowIso,
            updated_at: nowIso,
            server_updated_at: nowIso,
            sync_seq: 0,
          };

          await db.week_targets.put(targetRow);
          existingTargetKeys.add(targetKey);
          createdWeekTargets += 1;

          if (!opts?.skipOutbox) {
            await enqueueOutboxMutation(db, {
              clientMutationId: generateUuid(),
              table: 'week_targets',
              rowId: targetRow.id,
              op: 'upsert',
              payload: targetRow as unknown as Record<string, unknown>,
              nowIso,
            });
          }
        }

        // 2. Freeze goal_week_snapshots for active goals existing in this closed week
        for (const goal of ctx.goals) {
          if (goal.deleted_at !== null || goal.status !== 'active') continue;
          const createdLocal = localDateInTimezone(
            new Date(goal.created_at),
            ctx.timezone,
          );
          if (createdLocal > weekEnd) continue;

          const goalKey = `${goal.id}|${ws}`;
          if (existingGoalSnapKeys.has(goalKey)) continue;

          const goalSnapRow: GoalWeekSnapshotRow = {
            id: generateUuid(),
            user_id: userId,
            goal_id: goal.id,
            week_start: ws,
            total_target: goal.total_target,
            created_at: nowIso,
            updated_at: nowIso,
            server_updated_at: nowIso,
            sync_seq: 0,
          };

          await db.goal_week_snapshots.put(goalSnapRow);
          existingGoalSnapKeys.add(goalKey);
          createdGoalWeekSnapshots += 1;

          if (!opts?.skipOutbox) {
            await enqueueOutboxMutation(db, {
              clientMutationId: generateUuid(),
              table: 'goal_week_snapshots',
              rowId: goalSnapRow.id,
              op: 'upsert',
              payload: goalSnapRow as unknown as Record<string, unknown>,
              nowIso,
            });
          }
        }

        // 3. Freeze week_snapshots row (negative deduction & active weights snapshot)
        const deduction = r2(weekDeduction(ctx, ws));
        const negativesMap: Record<string, Json> = {};
        const occurringNegIds = new Set(
          ctx.negativeOccurrences
            .filter(
              (occ) =>
                occ.deleted_at === null &&
                occ.log_date >= ws &&
                occ.log_date <= weekEnd,
            )
            .map((occ) => occ.negative_id),
        );
        for (const nh of ctx.negativeHabits) {
          if (nh.deleted_at !== null) continue;
          const nhCreatedLocal = localDateInTimezone(
            new Date(nh.created_at),
            ctx.timezone,
          );
          if (
            (nh.status === 'active' && nhCreatedLocal <= weekEnd) ||
            occurringNegIds.has(nh.id)
          ) {
            negativesMap[nh.id] = { weight: nh.weight };
          }
        }

        const weekSnapRow: WeekSnapshotRow = {
          id: generateUuid(),
          user_id: userId,
          week_start: ws,
          snapshot_at: nowIso,
          reason: 'close',
          deduction,
          negatives: negativesMap,
          created_at: nowIso,
          updated_at: nowIso,
          server_updated_at: nowIso,
          sync_seq: 0,
        };

        await db.week_snapshots.put(weekSnapRow);
        existingSnapWeeks.add(ws);
        createdWeekSnapshots += 1;
        frozenWeeks.push(ws);

        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: generateUuid(),
            table: 'week_snapshots',
            rowId: weekSnapRow.id,
            op: 'upsert',
            payload: weekSnapRow as unknown as Record<string, unknown>,
            nowIso,
          });
        }
      }
    },
  );

  return {
    frozenWeeks,
    createdWeekTargets,
    createdWeekSnapshots,
    createdGoalWeekSnapshots,
  };
}
