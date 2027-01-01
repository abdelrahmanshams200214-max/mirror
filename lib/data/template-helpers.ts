import { z } from 'zod';
import {
  addDays,
  diffDays,
  isIsoDate,
  r2,
  r4,
  type ISODate,
} from '@/lib/calc/date';
import { deriveUnitKey, toUserUnits } from '@/lib/calc/units';
import {
  measureTypeSchema,
  nonNegativeQuantitySchema,
  pointsWeightSchema,
  positiveQuantitySchema,
  recurrenceTypeSchema,
  unitSchema,
} from '@/lib/data/validators';
import type { MeasureType, RecurrenceType } from '@/lib/supabase/types';

/**
 * Strictly sanitized personal goal template payload (§5.10).
 * Never stores `period_id`, `parent_goal_id`, `links`, `note`, `status`,
 * `is_favorite`, or a fixed calendar deadline date.
 * Duration `total_target` is stored in canonical seconds.
 */
export const goalTemplatePayloadSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    measure_type: measureTypeSchema,
    unit: unitSchema,
    unit_key: z.string().trim().max(32).nullable().default(null),
    total_target: nonNegativeQuantitySchema,
    deadline_offset_days: z.number().int().positive().nullable().default(null),
  })
  .refine(
    (d) =>
      (d.measure_type === 'stages' && d.total_target >= 0) ||
      (d.measure_type !== 'stages' && d.total_target > 0),
    {
      message: 'goal_total_target_positive',
      path: ['total_target'],
    },
  );

export type GoalTemplatePayload = z.infer<typeof goalTemplatePayloadSchema>;

/**
 * Strictly sanitized personal action template payload (§5.10).
 * Never stores `goal_id`, `interval_anchor`, `starts_on`, `is_paused`, or `is_archived`.
 * Duration `weekly_target` and `input_step` are stored in canonical seconds.
 */
export const actionTemplatePayloadSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    measure_type: measureTypeSchema,
    unit: unitSchema,
    unit_key: z.string().trim().max(32).nullable().default(null),
    weekly_target: positiveQuantitySchema,
    points_weight: pointsWeightSchema.default(1),
    recurrence: recurrenceTypeSchema.default('daily'),
    days_of_week: z
      .array(z.number().int().min(0).max(6))
      .min(1)
      .max(7)
      .nullable()
      .default(null),
    times_per_week: z.number().int().min(1).max(7).nullable().default(null),
    interval_days: z.number().int().min(2).max(365).nullable().default(null),
    input_step: positiveQuantitySchema.default(1),
  })
  .superRefine((d, ctx) => {
    if (d.recurrence === 'daily') {
      if (
        d.days_of_week !== null ||
        d.times_per_week !== null ||
        d.interval_days !== null
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'daily_forbids_recurrence_params',
          path: ['recurrence'],
        });
      }
    } else if (d.recurrence === 'specific_days') {
      if (
        !d.days_of_week ||
        d.days_of_week.length === 0 ||
        d.times_per_week !== null ||
        d.interval_days !== null
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'specific_days_requires_days_of_week',
          path: ['days_of_week'],
        });
      }
    } else if (d.recurrence === 'weekly_count') {
      if (
        d.times_per_week === null ||
        d.days_of_week !== null ||
        d.interval_days !== null
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'weekly_count_requires_times_per_week',
          path: ['times_per_week'],
        });
      }
    } else if (d.recurrence === 'interval_days') {
      if (
        d.interval_days === null ||
        d.days_of_week !== null ||
        d.times_per_week !== null
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'interval_days_requires_days_and_anchor',
          path: ['interval_days'],
        });
      }
    }
  });

export type ActionTemplatePayload = z.infer<typeof actionTemplatePayloadSchema>;

export interface BuildGoalTemplateInput {
  name: string;
  measure_type: MeasureType;
  unit: string;
  unit_key?: string | null;
  /** Canonical units (seconds for duration). */
  total_target: number;
  deadline?: ISODate | null;
  /** Extra forbidden fields are explicitly ignored when constructing payload. */
  [key: string]: unknown;
}

export interface AppliedGoalTemplateFormValues {
  name: string;
  measure_type: MeasureType;
  unit: string;
  unit_key: string | null;
  /** User display units converted via `toUserUnits`. */
  total_target: number;
  deadline: ISODate | '';
}

export interface BuildActionTemplateInput {
  name: string;
  measure_type: MeasureType;
  unit: string;
  unit_key?: string | null;
  /** Canonical units (seconds for duration). */
  weekly_target: number;
  points_weight?: number;
  recurrence: RecurrenceType;
  days_of_week?: number[] | null;
  times_per_week?: number | null;
  interval_days?: number | null;
  /** Canonical units (seconds for duration). */
  input_step: number;
  /** Extra forbidden fields are explicitly ignored when constructing payload. */
  [key: string]: unknown;
}

export interface AppliedActionTemplateFormValues {
  name: string;
  goal_id: '';
  measure_type: MeasureType;
  unit: string;
  unit_key: string | null;
  /** User display units converted via `toUserUnits`. */
  weekly_target: number;
  points_weight: number;
  recurrence: RecurrenceType;
  days_of_week: number[];
  times_per_week: number | null;
  interval_days: number | null;
  interval_anchor: ISODate | '';
  /** User display units converted via `toUserUnits`. */
  input_step: number;
}

/**
 * Builds a clean, Zod-validated goal template payload (§5.10).
 * Converts a future `deadline` into relative `deadline_offset_days` using `diffDays`;
 * past/equal/empty deadlines become `null`. Strips all non-template fields.
 */
export function buildGoalTemplatePayload(
  input: BuildGoalTemplateInput,
  today: ISODate,
): GoalTemplatePayload {
  const effectiveUnit = input.unit.trim();
  const effectiveUnitKey =
    input.unit_key !== undefined
      ? input.unit_key
      : deriveUnitKey(effectiveUnit);

  const deadlineOffsetDays =
    input.deadline && isIsoDate(input.deadline) && input.deadline > today
      ? diffDays(today, input.deadline)
      : null;

  return goalTemplatePayloadSchema.parse({
    name: input.name,
    measure_type: input.measure_type,
    unit: effectiveUnit,
    unit_key: effectiveUnitKey,
    total_target: input.total_target,
    deadline_offset_days: deadlineOffsetDays,
  });
}

/**
 * Hydrates goal form values from a personal goal template relative to `today` (§5.10).
 * Restores `deadline = addDays(today, offset)` and converts `total_target` to user units.
 */
export function applyGoalTemplatePayload(
  payload: GoalTemplatePayload,
  today: ISODate,
): AppliedGoalTemplateFormValues {
  const parsed = goalTemplatePayloadSchema.parse(payload);
  const unitKey = parsed.unit_key ?? deriveUnitKey(parsed.unit);
  const userTarget = r4(
    toUserUnits(parsed.total_target, parsed.measure_type, unitKey, parsed.unit),
  );
  return {
    name: parsed.name,
    measure_type: parsed.measure_type,
    unit: parsed.unit,
    unit_key: unitKey,
    total_target: userTarget,
    deadline:
      parsed.deadline_offset_days !== null
        ? addDays(today, parsed.deadline_offset_days)
        : '',
  };
}

/**
 * Builds a clean, Zod-validated action template payload (§5.10).
 * Strips `goal_id`, `interval_anchor`, `starts_on`, `is_paused`, and `is_archived`.
 */
export function buildActionTemplatePayload(
  input: BuildActionTemplateInput,
): ActionTemplatePayload {
  const effectiveUnit = input.unit.trim();
  const effectiveUnitKey =
    input.unit_key !== undefined
      ? input.unit_key
      : deriveUnitKey(effectiveUnit);

  const cleanDays =
    input.recurrence === 'specific_days' && Array.isArray(input.days_of_week)
      ? Array.from(new Set(input.days_of_week)).sort((a, b) => a - b)
      : null;

  return actionTemplatePayloadSchema.parse({
    name: input.name,
    measure_type: input.measure_type,
    unit: effectiveUnit,
    unit_key: effectiveUnitKey,
    weekly_target: input.weekly_target,
    points_weight: input.points_weight ?? 1,
    recurrence: input.recurrence,
    days_of_week: cleanDays,
    times_per_week:
      input.recurrence === 'weekly_count'
        ? (input.times_per_week ?? null)
        : null,
    interval_days:
      input.recurrence === 'interval_days'
        ? (input.interval_days ?? null)
        : null,
    input_step: input.input_step,
  });
}

/**
 * Hydrates action form values from a personal action template relative to `today` (§5.10).
 * Always leaves `goal_id` empty, converts duration targets/steps to user units,
 * and sets `interval_anchor = today` for `interval_days`.
 */
export function applyActionTemplatePayload(
  payload: ActionTemplatePayload,
  today: ISODate,
): AppliedActionTemplateFormValues {
  const parsed = actionTemplatePayloadSchema.parse(payload);
  const unitKey = parsed.unit_key ?? deriveUnitKey(parsed.unit);
  return {
    name: parsed.name,
    goal_id: '',
    measure_type: parsed.measure_type,
    unit: parsed.unit,
    unit_key: unitKey,
    weekly_target: r4(
      toUserUnits(
        parsed.weekly_target,
        parsed.measure_type,
        unitKey,
        parsed.unit,
      ),
    ),
    points_weight: r2(parsed.points_weight),
    recurrence: parsed.recurrence,
    days_of_week:
      parsed.recurrence === 'specific_days' && parsed.days_of_week
        ? [...parsed.days_of_week]
        : [0, 2, 4],
    times_per_week: parsed.times_per_week,
    interval_days: parsed.interval_days,
    interval_anchor: parsed.recurrence === 'interval_days' ? today : '',
    input_step: r4(
      toUserUnits(parsed.input_step, parsed.measure_type, unitKey, parsed.unit),
    ),
  };
}

/** Safely validates a raw `templates.payload` row for goal creation UI. */
export function parseGoalTemplatePayloadSafe(
  raw: unknown,
): GoalTemplatePayload | null {
  const res = goalTemplatePayloadSchema.safeParse(raw);
  return res.success ? res.data : null;
}

/** Safely validates a raw `templates.payload` row for action creation UI. */
export function parseActionTemplatePayloadSafe(
  raw: unknown,
): ActionTemplatePayload | null {
  const res = actionTemplatePayloadSchema.safeParse(raw);
  return res.success ? res.data : null;
}
