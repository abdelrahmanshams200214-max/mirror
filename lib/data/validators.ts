import { z } from 'zod';
import {
  type ISODate,
  isIsoDate,
  isValidIanaTimezone,
  r2,
  r4,
} from '@/lib/calc/date';
import { DEFAULT_UNIT } from './constants';

const ARABIC_INDIC_ZERO = 0x0660;
const EXTENDED_ARABIC_INDIC_ZERO = 0x06f0;

/**
 * Normalizes Arabic-Indic (`٠-٩`), Extended Persian (`۰-۹`), and Arabic decimal (`٫`)
 * characters into standard Latin digits and `.` (§4.2, Pillar 5).
 */
export function normalizeLocalizedDigits(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code >= ARABIC_INDIC_ZERO && code <= ARABIC_INDIC_ZERO + 9) {
      out += String(code - ARABIC_INDIC_ZERO);
    } else if (
      code >= EXTENDED_ARABIC_INDIC_ZERO &&
      code <= EXTENDED_ARABIC_INDIC_ZERO + 9
    ) {
      out += String(code - EXTENDED_ARABIC_INDIC_ZERO);
    } else if (code === 0x066b) {
      out += '.';
    } else if (code === 0x066c || code === 0x002c) {
      // Strip thousands separators only when followed by 3 digits; otherwise comma as decimal
      const tail = raw.slice(i + 1);
      if (/^[0-9\u0660-\u0669\u06F0-\u06F9]{3}(?:[^0-9\u0660-\u0669\u06F0-\u06F9]|$)/.test(tail)) {
        continue;
      }
      out += '.';
    } else {
      out += raw[i] ?? '';
    }
  }
  return out.trim();
}

/** Parses a number or Arabic/Persian numeric string strictly into a finite number, or NaN on failure. */
export function parseLocalizedNumber(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : Number.NaN;
  }
  if (typeof value === 'string') {
    const normalized = normalizeLocalizedDigits(value);
    if (!normalized || !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(normalized)) {
      return Number.NaN;
    }
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
  }
  return Number.NaN;
}

/**
 * Accepts both standard RFC UUIDs and the nil LOCAL_USER_ID (`00000000-0000-0000-0000-000000000000`).
 */
export const uuidSchema = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    'invalid_uuid',
  );

export const isoDateSchema = z
  .string()
  .refine((v) => isIsoDate(v), { message: 'invalid_iso_date' });

export const timezoneSchema = z
  .string()
  .min(1)
  .refine((v) => isValidIanaTimezone(v), { message: 'invalid_timezone' });

export const localizedNumberSchema = z.preprocess(
  (v) => parseLocalizedNumber(v),
  z.number().finite(),
);

export const unitSchema = z.preprocess(
  (v) => {
    if (v === undefined || v === null) return DEFAULT_UNIT;
    if (typeof v !== 'string') return v;
    const trimmed = v.trim();
    return trimmed.length === 0 ? DEFAULT_UNIT : trimmed;
  },
  z.string().min(1, 'unit_required').max(24, 'unit_max_24'),
);

export const nonNegativeQuantitySchema = localizedNumberSchema
  .refine((n) => n >= 0, { message: 'quantity_non_negative' })
  .transform((n) => r4(n));

export const positiveQuantitySchema = localizedNumberSchema
  .refine((n) => n > 0, { message: 'quantity_positive' })
  .transform((n) => r4(n));

export const pointsWeightSchema = localizedNumberSchema
  .refine((n) => n >= 0 && n <= 100, { message: 'points_weight_range' })
  .transform((n) => r2(n));

export const negativeWeightSchema = localizedNumberSchema
  .refine((n) => n >= 0.5 && n <= 10, { message: 'negative_weight_range' })
  .transform((n) => r2(n));

export const measureTypeSchema = z.enum(['count', 'duration', 'stages']);
export const goalStatusSchema = z.enum([
  'active',
  'paused',
  'archived',
  'abandoned',
]);
export const stageStatusSchema = z.enum(['active', 'done', 'cancelled']);
export const recurrenceTypeSchema = z.enum([
  'daily',
  'weekly_count',
  'specific_days',
  'interval_days',
]);
export const logSourceSchema = z.enum(['manual', 'timer', 'migrated']);
export const logScopeSchema = z.enum(['row', 'day']);
export const dayMarkKindSchema = z.enum(['rest', 'justified']);
export const dayMarkReasonSchema = z.enum([
  'travel',
  'illness',
  'busy',
  'other',
  'none',
]);
export const exceptionReasonSchema = z.enum([
  'travel',
  'illness',
  'busy',
  'other',
]);
export const negativeReasonSchema = z.enum([
  'travel',
  'busy',
  'illness',
  'fatigue',
  'none',
  'other',
]);

export const createPeriodSchema = z
  .object({
    id: uuidSchema.optional(),
    name: z.string().trim().min(1).max(80),
    starts_on: isoDateSchema,
    ends_on: isoDateSchema,
    sort_order: z.number().int().default(0),
    note: z.string().trim().max(120).nullable().optional(),
    main_goal_id: uuidSchema.nullable().optional(),
    is_archived: z.boolean().default(false),
  })
  .refine((d) => d.ends_on > d.starts_on, {
    message: 'period_dates_ordered',
    path: ['ends_on'],
  });

export const createGoalSchema = z
  .object({
    id: uuidSchema.optional(),
    period_id: uuidSchema.nullable().optional(),
    parent_goal_id: uuidSchema.nullable().optional(),
    name: z.string().trim().min(1).max(120),
    note: z.string().trim().max(500).nullable().optional(),
    measure_type: measureTypeSchema,
    unit: unitSchema,
    total_target: nonNegativeQuantitySchema,
    deadline: isoDateSchema.nullable().optional(),
    status: goalStatusSchema.default('active'),
    is_favorite: z.boolean().default(false),
    unit_key: z.string().trim().max(32).nullable().optional(),
    sort_order: z.number().int().default(0),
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

export const createStageItemSchema = z
  .object({
    id: uuidSchema.optional(),
    goal_id: uuidSchema,
    name: z.string().trim().min(1).max(120),
    position: z.number().int().min(0).default(0),
    due_on: isoDateSchema.nullable().optional(),
    status: stageStatusSchema.default('active'),
    completed_on: isoDateSchema.nullable().optional(),
    cancelled_on: isoDateSchema.nullable().optional(),
  })
  .refine((d) => d.status !== 'done' || Boolean(d.completed_on), {
    message: 'stage_done_dated',
    path: ['completed_on'],
  })
  .refine((d) => d.status !== 'cancelled' || Boolean(d.cancelled_on), {
    message: 'stage_cancelled_dated',
    path: ['cancelled_on'],
  });

export const createActionSchema = z
  .object({
    id: uuidSchema.optional(),
    goal_id: uuidSchema.nullable().optional(),
    measure_type: measureTypeSchema,
    unit: unitSchema,
    name: z.string().trim().min(1).max(100),
    recurrence: recurrenceTypeSchema.default('daily'),
    days_of_week: z
      .array(z.number().int().min(0).max(6))
      .min(1)
      .max(7)
      .nullable()
      .optional(),
    times_per_week: z.number().int().min(1).max(7).nullable().optional(),
    interval_days: z.number().int().min(2).max(365).nullable().optional(),
    interval_anchor: isoDateSchema.nullable().optional(),
    starts_on: isoDateSchema.optional(),
    input_step: positiveQuantitySchema.default(1),
    is_paused: z.boolean().default(false),
    paused_until: isoDateSchema.nullable().optional(),
    sort_order: z.number().int().default(0),
    unit_key: z.string().trim().max(32).nullable().optional(),
    is_archived: z.boolean().default(false),
    weekly_target: positiveQuantitySchema,
    points_weight: pointsWeightSchema.default(1),
    target_id: uuidSchema.optional(),
    link_id: uuidSchema.optional(),
  })
  .superRefine((d, ctx) => {
    if (d.paused_until && !d.is_paused) {
      ctx.addIssue({
        code: 'custom',
        message: 'paused_until_requires_is_paused',
        path: ['paused_until'],
      });
    }
    if (d.recurrence === 'daily') {
      if (
        d.days_of_week != null ||
        d.times_per_week != null ||
        d.interval_days != null ||
        d.interval_anchor != null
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
        d.times_per_week != null ||
        d.interval_days != null ||
        d.interval_anchor != null
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'specific_days_requires_days_of_week',
          path: ['days_of_week'],
        });
      }
    } else if (d.recurrence === 'weekly_count') {
      if (
        d.times_per_week == null ||
        d.days_of_week != null ||
        d.interval_days != null ||
        d.interval_anchor != null
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'weekly_count_requires_times_per_week',
          path: ['times_per_week'],
        });
      }
    } else if (d.recurrence === 'interval_days') {
      if (
        d.interval_days == null ||
        !d.interval_anchor ||
        d.days_of_week != null ||
        d.times_per_week != null
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'interval_days_requires_days_and_anchor',
          path: ['interval_days'],
        });
      }
    }
  });

export const upsertActionTargetSchema = z.object({
  id: uuidSchema.optional(),
  action_id: uuidSchema,
  effective_from: isoDateSchema,
  weekly_target: positiveQuantitySchema,
  points_weight: pointsWeightSchema.default(1),
});

export const openActionGoalLinkSchema = z.object({
  id: uuidSchema.optional(),
  action_id: uuidSchema,
  goal_id: uuidSchema,
  from_date: isoDateSchema,
});

export const createLogEntrySchema = z
  .object({
    id: uuidSchema.optional(),
    action_id: uuidSchema,
    stage_id: uuidSchema.nullable().optional(),
    log_date: isoDateSchema,
    quantity: nonNegativeQuantitySchema,
    source: logSourceSchema.default('manual'),
    note: z.string().trim().max(300).nullable().optional(),
    seq: z.number().int().min(0).default(0),
    goalCreatedLocalDate: isoDateSchema.nullable().optional(),
  })
  .refine((d) => !d.stage_id || d.quantity === 1, {
    message: 'stage_log_quantity_must_be_one',
    path: ['quantity'],
  });

export const createLogCorrectionSchema = z.object({
  id: uuidSchema.optional(),
  action_id: uuidSchema,
  log_date: isoDateSchema,
  quantity: nonNegativeQuantitySchema,
  scope: logScopeSchema,
  supersedes: z.array(uuidSchema),
  note: z.string().trim().max(300).nullable().optional(),
  seq: z.number().int().min(0).default(0),
});

export const upsertDayMarkSchema = z
  .object({
    id: uuidSchema.optional(),
    day_date: isoDateSchema,
    kind: dayMarkKindSchema,
    reason: dayMarkReasonSchema.nullable().optional(),
    note: z.string().trim().max(200).nullable().optional(),
  })
  .refine(
    (d) =>
      (d.kind === 'rest' && (d.reason === null || d.reason === undefined)) ||
      (d.kind === 'justified' && d.reason !== null && d.reason !== undefined),
    {
      message: 'day_marks_kind_reason_mismatch',
      path: ['reason'],
    },
  );

export const createActionExceptionSchema = z
  .object({
    id: uuidSchema.optional(),
    action_id: uuidSchema,
    from_date: isoDateSchema,
    to_date: isoDateSchema,
    reason: exceptionReasonSchema,
    note: z.string().trim().max(200).nullable().optional(),
  })
  .refine((d) => d.to_date >= d.from_date, {
    message: 'exception_window_ordered',
    path: ['to_date'],
  });

export const createGoalLinkSchema = z.object({
  id: uuidSchema.optional(),
  goal_id: uuidSchema,
  label: z.string().trim().min(1).max(80),
  url: z
    .string()
    .trim()
    .regex(/^https?:\/\//i, 'url_must_be_http_or_https'),
  position: z.number().int().min(0).default(0),
});

export const createNegativeHabitSchema = z.object({
  id: uuidSchema.optional(),
  name: z.string().trim().min(1).max(80),
  weight: negativeWeightSchema.default(1),
  status: z.enum(['active', 'archived']).default('active'),
  sort_order: z.number().int().default(0),
});

export const updateNegativeHabitSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  weight: negativeWeightSchema.optional(),
  status: z.enum(['active', 'archived']).optional(),
  sort_order: z.number().int().optional(),
});

export const upsertNegativeOccurrenceSchema = z.object({
  id: uuidSchema.optional(),
  negative_id: uuidSchema,
  log_date: isoDateSchema,
  occurred: z.boolean(),
  weight_applied: negativeWeightSchema,
  reason: negativeReasonSchema.nullable().optional(),
  note: z.string().trim().max(200).nullable().optional(),
});

export const startTimerSessionSchema = z.object({
  id: uuidSchema.optional(),
  action_id: uuidSchema,
  log_date: isoDateSchema,
  started_at: z.string().datetime().optional(),
});

export const createTemplateSchema = z.object({
  id: uuidSchema.optional(),
  name: z.string().trim().min(1).max(80),
  kind: z.enum(['goal', 'action']),
  payload: z.record(z.string(), z.unknown()),
});

/** Enforces §10.7 / §3.4: local log date cannot be in the future. */
export function assertNotFutureLogDate(
  logDate: ISODate,
  today: ISODate,
): void {
  if (logDate > today) {
    throw new Error(`future_log_not_allowed:${logDate}>${today}`);
  }
}

/**
 * Enforces §10.12 / ADR-14 #6 on manual log creation for linked goals:
 * manual log date cannot precede the linked goal's creation date.
 */
export function assertLogDateNotBeforeGoalCreated(
  logDate: ISODate,
  goalCreatedLocalDate: ISODate | null | undefined,
): void {
  if (goalCreatedLocalDate && logDate < goalCreatedLocalDate) {
    throw new Error(
      `log_before_goal_created:${logDate}<${goalCreatedLocalDate}`,
    );
  }
}
