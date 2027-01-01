import type { ISODate } from '@/lib/calc/date';
import { deriveUnitKey } from '@/lib/calc/units';
import type { RepoWriteOptions } from '@/lib/data/types';
import {
  createActionSchema,
  isoDateSchema,
  positiveQuantitySchema,
  uuidSchema,
} from '@/lib/data/validators';
import { enqueueOutboxMutation } from '@/lib/db/outbox';
import type { MirrorDatabase } from '@/lib/db/schema';
import type {
  ActionAdjustmentRow,
  ActionRow,
  ActionTargetRow,
  Json,
  RecurrenceType,
} from '@/lib/supabase/types';
import {
  generateUuid,
  getActiveUserId,
  resolveLocalToday,
  resolveNowIso,
} from './base';

export type StrugglingAdjustmentInput =
  | {
      kind: 'target_down';
      actionId: string;
      newWeeklyTargetCanonical: number;
    }
  | {
      kind: 'pause';
      actionId: string;
      pausedUntil?: ISODate | null;
    }
  | {
      kind: 'move';
      actionId: string;
      recurrence: RecurrenceType;
      daysOfWeek?: number[] | null;
      timesPerWeek?: number | null;
      intervalDays?: number | null;
      intervalAnchor?: ISODate | null;
    }
  | {
      kind: 'dismiss';
      actionId: string;
    };

export interface StrugglingAdjustmentResult {
  action: ActionRow;
  target: ActionTargetRow | null;
  adjustment: ActionAdjustmentRow;
}

function sortAdjustmentsDesc(
  rows: ActionAdjustmentRow[],
): ActionAdjustmentRow[] {
  return rows.sort((a, b) =>
    b.created_at !== a.created_at
      ? b.created_at.localeCompare(a.created_at)
      : b.id.localeCompare(a.id),
  );
}

/**
 * Append-only repository for `action_adjustments` (§8.3 struggling-habit prompt).
 * `action_adjustments` has NO `deleted_at` column (ADR-16 #2).
 */
export const actionAdjustmentsRepository = {
  async listByAction(
    db: MirrorDatabase,
    actionId: string,
  ): Promise<ActionAdjustmentRow[]> {
    const rows = await db.action_adjustments
      .where('action_id')
      .equals(actionId)
      .toArray();
    return sortAdjustmentsDesc(rows);
  },

  async listAll(
    db: MirrorDatabase,
    userId?: string,
  ): Promise<ActionAdjustmentRow[]> {
    const uid = userId ?? (await getActiveUserId(db));
    const rows = await db.action_adjustments
      .where('user_id')
      .equals(uid)
      .toArray();
    return sortAdjustmentsDesc(rows);
  },

  /**
   * Atomically applies one of the 4 struggling-habit prompt actions (§8.3)
   * inside ONE Dexie `rw` transaction and emits outbox entries in strict causal `++seq` order:
   * 1. `actions` upsert (always sets `stalled_ack_on = today` for once-per-action silence)
   * 2. `action_targets` upsert (only for `target_down`, preserving prior dated rows)
   * 3. `action_adjustments` upsert (`source: 'struggling_prompt'`)
   */
  async applyStrugglingAdjustment(
    db: MirrorDatabase,
    input: StrugglingAdjustmentInput,
    opts?: RepoWriteOptions,
  ): Promise<StrugglingAdjustmentResult> {
    const actionId = uuidSchema.parse(input.actionId);
    const nowIso = resolveNowIso(opts);
    const today = resolveLocalToday(opts);

    let result: StrugglingAdjustmentResult | null = null;

    await db.transaction(
      'rw',
      [db.actions, db.action_targets, db.action_adjustments, db.outbox],
      async () => {
        const action = await db.actions.get(actionId);
        if (!action || action.deleted_at !== null) {
          throw new Error('action_not_found');
        }

        const existingTargets = (
          await db.action_targets.where('action_id').equals(action.id).toArray()
        ).sort((a, b) => a.effective_from.localeCompare(b.effective_from));
        const effectiveTargets = existingTargets.filter(
          (t) => t.effective_from <= today,
        );
        const currentTarget =
          effectiveTargets[effectiveTargets.length - 1] ??
          existingTargets[existingTargets.length - 1] ??
          null;

        let updatedAction: ActionRow = {
          ...action,
          stalled_ack_on: today,
          updated_at: nowIso,
        };
        let writtenTarget: ActionTargetRow | null = null;
        let oldValue: Json;
        let newValue: Json;

        if (input.kind === 'target_down') {
          const validatedTarget = positiveQuantitySchema.parse(
            input.newWeeklyTargetCanonical,
          );
          if (validatedTarget <= 0) {
            throw new Error('quantity_positive');
          }

          oldValue = { weekly_target: currentTarget?.weekly_target ?? 0 };
          newValue = { weekly_target: validatedTarget };

          const sameDayRow = existingTargets.find(
            (t) => t.effective_from === today,
          );
          writtenTarget = {
            id: sameDayRow?.id ?? generateUuid(),
            user_id: action.user_id,
            action_id: action.id,
            effective_from: today,
            weekly_target: validatedTarget,
            points_weight: currentTarget?.points_weight ?? 1,
            created_at: sameDayRow?.created_at ?? nowIso,
            updated_at: nowIso,
            server_updated_at: nowIso,
            sync_seq: sameDayRow?.sync_seq ?? 0,
          };
        } else if (input.kind === 'pause') {
          const rawUntil =
            typeof input.pausedUntil === 'string' &&
            input.pausedUntil.trim().length > 0
              ? input.pausedUntil.trim()
              : null;
          const pausedUntil =
            rawUntil !== null ? isoDateSchema.parse(rawUntil) : null;
          if (pausedUntil !== null && pausedUntil < today) {
            throw new Error('paused_until_in_past');
          }

          oldValue = {
            is_paused: action.is_paused,
            paused_until: action.paused_until,
          };
          newValue = {
            is_paused: true,
            paused_until: pausedUntil,
          };
          updatedAction = {
            ...updatedAction,
            is_paused: true,
            paused_until: pausedUntil,
          };
        } else if (input.kind === 'move') {
          let nextDaysOfWeek: number[] | null = null;
          let nextTimesPerWeek: number | null = null;
          let nextIntervalDays: number | null = null;
          let nextIntervalAnchor: ISODate | null = null;

          if (input.recurrence === 'specific_days') {
            nextDaysOfWeek = Array.isArray(input.daysOfWeek)
              ? Array.from(new Set(input.daysOfWeek)).sort((a, b) => a - b)
              : null;
          } else if (input.recurrence === 'weekly_count') {
            nextTimesPerWeek = input.timesPerWeek ?? null;
          } else if (input.recurrence === 'interval_days') {
            nextIntervalDays = input.intervalDays ?? null;
            const rawAnchor =
              typeof input.intervalAnchor === 'string' &&
              input.intervalAnchor.trim().length > 0
                ? input.intervalAnchor.trim()
                : today;
            nextIntervalAnchor = isoDateSchema.parse(rawAnchor);
          }

          const parsed = createActionSchema.parse({
            id: action.id,
            goal_id: action.goal_id,
            measure_type: action.measure_type,
            unit: action.unit,
            unit_key: action.unit_key ?? deriveUnitKey(action.unit),
            name: action.name,
            recurrence: input.recurrence,
            days_of_week: nextDaysOfWeek,
            times_per_week: nextTimesPerWeek,
            interval_days: nextIntervalDays,
            interval_anchor: nextIntervalAnchor,
            starts_on: action.starts_on,
            input_step: action.input_step,
            is_paused: action.is_paused,
            paused_until: action.is_paused ? action.paused_until : null,
            sort_order: action.sort_order,
            is_archived: action.is_archived,
            weekly_target: currentTarget?.weekly_target ?? 1,
            points_weight: currentTarget?.points_weight ?? 1,
          });

          oldValue = {
            recurrence: action.recurrence,
            days_of_week: action.days_of_week,
            times_per_week: action.times_per_week,
            interval_days: action.interval_days,
            interval_anchor: action.interval_anchor,
          };
          newValue = {
            recurrence: parsed.recurrence,
            days_of_week: parsed.days_of_week ?? null,
            times_per_week: parsed.times_per_week ?? null,
            interval_days: parsed.interval_days ?? null,
            interval_anchor: parsed.interval_anchor ?? null,
          };
          updatedAction = {
            ...updatedAction,
            recurrence: parsed.recurrence,
            days_of_week: parsed.days_of_week ?? null,
            times_per_week: parsed.times_per_week ?? null,
            interval_days: parsed.interval_days ?? null,
            interval_anchor: parsed.interval_anchor ?? null,
          };
        } else {
          oldValue = { stalled_ack_on: action.stalled_ack_on };
          newValue = { stalled_ack_on: today };
        }

        // 1. Causal outbox order FIRST: actions upsert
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

        // 2. Causal outbox order SECOND: action_targets upsert (when lowering target)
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

        // 3. Causal outbox order LAST: action_adjustments audit row
        const adjustment: ActionAdjustmentRow = {
          id: generateUuid(),
          user_id: action.user_id,
          action_id: action.id,
          kind: input.kind,
          old_value: oldValue,
          new_value: newValue,
          source: 'struggling_prompt',
          created_at: nowIso,
          server_updated_at: nowIso,
          sync_seq: 0,
        };
        await db.action_adjustments.put(adjustment);
        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: generateUuid(),
            table: 'action_adjustments',
            rowId: adjustment.id,
            op: 'upsert',
            payload: adjustment as unknown as Record<string, unknown>,
            nowIso,
          });
        }

        result = {
          action: updatedAction,
          target: writtenTarget,
          adjustment,
        };
      },
    );

    if (!result) {
      throw new Error('action_not_found');
    }
    return result;
  },
};
