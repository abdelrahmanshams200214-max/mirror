import { addDays, type ISODate } from '@/lib/calc/date';
import {
  DEFAULT_TIMEZONE,
  DEFAULT_WEEK_START,
  LOCAL_USER_ID,
} from '@/lib/data/constants';
import {
  actionsRepository,
  dayMarksRepository,
  goalsRepository,
  logsRepository,
  negativesRepository,
  periodsRepository,
  snapshotsRepository,
  stageItemsRepository,
} from '@/lib/data/repositories';
import type { MirrorDatabase } from '@/lib/db/schema';

const DEV_SEED_META_KEY = 'dev_seed_v1';

export const DEV_SEED_IDS = {
  period: '10000000-0000-4000-8000-000000000001',
  goalCount: '20000000-0000-4000-8000-000000000001',
  goalDuration: '20000000-0000-4000-8000-000000000002',
  goalStages: '20000000-0000-4000-8000-000000000003',
  stage1: '21000000-0000-4000-8000-000000000001',
  stage2: '21000000-0000-4000-8000-000000000002',
  stage3: '21000000-0000-4000-8000-000000000003',
  stage4: '21000000-0000-4000-8000-000000000004',
  actionReadDaily: '30000000-0000-4000-8000-000000000001',
  actionReadWeekend: '30000000-0000-4000-8000-000000000002',
  actionStudyDuration: '30000000-0000-4000-8000-000000000003',
  actionStageWork: '30000000-0000-4000-8000-000000000004',
  actionWeeklyWalk: '30000000-0000-4000-8000-000000000005',
  actionIntervalReview: '30000000-0000-4000-8000-000000000006',
  targetReadDaily: '31000000-0000-4000-8000-000000000001',
  targetReadWeekend: '31000000-0000-4000-8000-000000000002',
  targetStudyDuration: '31000000-0000-4000-8000-000000000003',
  targetStageWork: '31000000-0000-4000-8000-000000000004',
  targetWeeklyWalk: '31000000-0000-4000-8000-000000000005',
  targetIntervalReview: '31000000-0000-4000-8000-000000000006',
  linkReadDaily: '32000000-0000-4000-8000-000000000001',
  linkReadWeekend: '32000000-0000-4000-8000-000000000002',
  linkStudyDuration: '32000000-0000-4000-8000-000000000003',
  linkStageWork: '32000000-0000-4000-8000-000000000004',
  negPhone: '40000000-0000-4000-8000-000000000001',
  negSugar: '40000000-0000-4000-8000-000000000002',
} as const;

export interface DevSeedOptions {
  userId?: string;
  anchorDate?: ISODate;
  force?: boolean;
}

export interface DevSeedSummary {
  seeded: boolean;
  alreadySeeded: boolean;
  anchorDate: ISODate;
  counts: {
    periods: number;
    goals: number;
    stages: number;
    actions: number;
    logs: number;
    dayMarks: number;
    negativeHabits: number;
    negativeOccurrences: number;
  };
}

function deterministicUuid(prefix8: string, index: number): string {
  const hex = index.toString(16).padStart(12, '0');
  return `${prefix8}-0000-4000-8000-${hex}`;
}

/**
 * Idempotent one-call development seed creating:
 * - 1 profile (`LOCAL_USER_ID`, `Africa/Cairo`, `week_start = 6`)
 * - 1 active period
 * - 3 goals covering all 3 measure types (`count`, `duration` stored in seconds, `stages`)
 * - 6 actions covering all 4 recurrence types + standalone & linked actions
 * - 36 days of realistic logs, day marks (all 5 reasons + rest), exceptions, and 2 negative habits.
 */
export async function seedDevDatabase(
  db: MirrorDatabase,
  options?: DevSeedOptions,
): Promise<DevSeedSummary> {
  const userId = options?.userId ?? LOCAL_USER_ID;
  const anchorDate: ISODate = options?.anchorDate ?? '2026-04-15';
  const anchorNow = new Date(`${anchorDate}T12:00:00Z`);
  const startDate = addDays(anchorDate, -35);

  const marker = await db.meta.get(DEV_SEED_META_KEY);
  if (marker && !options?.force) {
    return {
      seeded: false,
      alreadySeeded: true,
      anchorDate,
      counts: {
        periods: await db.periods.count(),
        goals: await db.goals.count(),
        stages: await db.stage_items.count(),
        actions: await db.actions.count(),
        logs: await db.logs.count(),
        dayMarks: await db.day_marks.count(),
        negativeHabits: await db.negative_habits.count(),
        negativeOccurrences: await db.negative_occurrences.count(),
      },
    };
  }

  const writeOpts = {
    userId,
    now: anchorNow,
    timezone: DEFAULT_TIMEZONE,
    skipOutbox: true,
  };

  await snapshotsRepository.ensureProfile(
    db,
    {
      locale: 'ar',
      timezone: DEFAULT_TIMEZONE,
      week_start: DEFAULT_WEEK_START,
      rest_weekday: 5,
      show_rate: true,
    },
    writeOpts,
  );

  await periodsRepository.create(
    db,
    {
      id: DEV_SEED_IDS.period,
      name: 'فترة الربيع التأسيسية',
      starts_on: addDays(startDate, -10),
      ends_on: addDays(anchorDate, 60),
      sort_order: 0,
    },
    writeOpts,
  );

  await goalsRepository.create(
    db,
    {
      id: DEV_SEED_IDS.goalCount,
      period_id: DEV_SEED_IDS.period,
      name: 'قراءة كتابين في المنهج',
      measure_type: 'count',
      unit: 'صفحة',
      unit_key: 'u_page',
      total_target: 600,
      deadline: addDays(anchorDate, 55),
      is_favorite: true,
      sort_order: 0,
    },
    writeOpts,
  );

  await goalsRepository.create(
    db,
    {
      id: DEV_SEED_IDS.goalDuration,
      period_id: DEV_SEED_IDS.period,
      name: 'تعميق البرمجة العملية',
      measure_type: 'duration',
      unit: 'ساعة',
      unit_key: 'u_hour',
      total_target: 120 * 3600, // Stored in seconds (ADR-14 #1)
      deadline: addDays(anchorDate, 55),
      sort_order: 1,
    },
    writeOpts,
  );

  await goalsRepository.create(
    db,
    {
      id: DEV_SEED_IDS.goalStages,
      period_id: DEV_SEED_IDS.period,
      name: 'بناء المشروع التطبيقي',
      measure_type: 'stages',
      unit: 'مرحلة',
      unit_key: 'u_stage',
      total_target: 3,
      deadline: addDays(anchorDate, 45),
      sort_order: 2,
    },
    writeOpts,
  );

  await periodsRepository.setMainGoal(
    db,
    DEV_SEED_IDS.period,
    DEV_SEED_IDS.goalCount,
    writeOpts,
  );

  await stageItemsRepository.create(
    db,
    {
      id: DEV_SEED_IDS.stage1,
      goal_id: DEV_SEED_IDS.goalStages,
      name: 'المخطط الأساسي',
      position: 0,
      status: 'done',
      completed_on: addDays(startDate, 5),
    },
    writeOpts,
  );
  await stageItemsRepository.create(
    db,
    {
      id: DEV_SEED_IDS.stage2,
      goal_id: DEV_SEED_IDS.goalStages,
      name: 'النموذج الأولي',
      position: 1,
      status: 'done',
      completed_on: addDays(startDate, 18),
    },
    writeOpts,
  );
  await stageItemsRepository.create(
    db,
    {
      id: DEV_SEED_IDS.stage3,
      goal_id: DEV_SEED_IDS.goalStages,
      name: 'الاختبار الشامل',
      position: 2,
      status: 'active',
    },
    writeOpts,
  );
  await stageItemsRepository.create(
    db,
    {
      id: DEV_SEED_IDS.stage4,
      goal_id: DEV_SEED_IDS.goalStages,
      name: 'مرحلة ملغاة قبل الإكمال',
      position: 3,
      status: 'cancelled',
      cancelled_on: addDays(startDate, 20),
    },
    writeOpts,
  );

  // 6 actions covering all 4 recurrence types + standalone & linked
  await actionsRepository.create(
    db,
    {
      id: DEV_SEED_IDS.actionReadDaily,
      target_id: DEV_SEED_IDS.targetReadDaily,
      link_id: DEV_SEED_IDS.linkReadDaily,
      goal_id: DEV_SEED_IDS.goalCount,
      measure_type: 'count',
      unit: 'صفحة',
      unit_key: 'u_page',
      name: 'قراءة يومية',
      recurrence: 'daily',
      starts_on: startDate,
      input_step: 5,
      weekly_target: 70,
      points_weight: 0.2,
      sort_order: 0,
    },
    writeOpts,
  );

  await actionsRepository.create(
    db,
    {
      id: DEV_SEED_IDS.actionReadWeekend,
      target_id: DEV_SEED_IDS.targetReadWeekend,
      link_id: DEV_SEED_IDS.linkReadWeekend,
      goal_id: DEV_SEED_IDS.goalCount,
      measure_type: 'count',
      unit: 'صفحة',
      unit_key: 'u_page',
      name: 'جلسة تلخيص',
      recurrence: 'specific_days',
      days_of_week: [6, 1, 3],
      starts_on: startDate,
      input_step: 5,
      weekly_target: 30,
      points_weight: 0.3,
      sort_order: 1,
    },
    writeOpts,
  );

  await actionsRepository.create(
    db,
    {
      id: DEV_SEED_IDS.actionStudyDuration,
      target_id: DEV_SEED_IDS.targetStudyDuration,
      link_id: DEV_SEED_IDS.linkStudyDuration,
      goal_id: DEV_SEED_IDS.goalDuration,
      measure_type: 'duration',
      unit: 'ساعة',
      unit_key: 'u_hour',
      name: 'تدريب عملي',
      recurrence: 'daily',
      starts_on: startDate,
      input_step: 1800, // 30 minutes in seconds
      weekly_target: 8 * 3600, // 28800s (8h)
      points_weight: 2, // 2 points per hour (ADR-14 #1)
      sort_order: 2,
    },
    writeOpts,
  );

  await actionsRepository.create(
    db,
    {
      id: DEV_SEED_IDS.actionStageWork,
      target_id: DEV_SEED_IDS.targetStageWork,
      link_id: DEV_SEED_IDS.linkStageWork,
      goal_id: DEV_SEED_IDS.goalStages,
      measure_type: 'stages',
      unit: 'مرحلة',
      unit_key: 'u_stage',
      name: 'إنجاز مرحلة',
      recurrence: 'weekly_count',
      times_per_week: 1,
      starts_on: startDate,
      input_step: 1,
      weekly_target: 1,
      points_weight: 5,
      sort_order: 3,
    },
    writeOpts,
  );

  await actionsRepository.create(
    db,
    {
      id: DEV_SEED_IDS.actionWeeklyWalk,
      target_id: DEV_SEED_IDS.targetWeeklyWalk,
      goal_id: null,
      measure_type: 'count',
      unit: 'جلسة',
      unit_key: 'u_session',
      name: 'مشي منتظم',
      recurrence: 'weekly_count',
      times_per_week: 3,
      starts_on: startDate,
      input_step: 1,
      weekly_target: 3,
      points_weight: 3,
      sort_order: 4,
    },
    writeOpts,
  );

  await actionsRepository.create(
    db,
    {
      id: DEV_SEED_IDS.actionIntervalReview,
      target_id: DEV_SEED_IDS.targetIntervalReview,
      goal_id: null,
      measure_type: 'count',
      unit: 'مرة',
      unit_key: 'u_time',
      name: 'مراجعة أسبوعية قصيرة',
      recurrence: 'interval_days',
      interval_days: 3,
      interval_anchor: startDate,
      starts_on: startDate,
      input_step: 1,
      weekly_target: 2.3333,
      points_weight: 2,
      sort_order: 5,
    },
    writeOpts,
  );

  // Day marks covering rest + all 5 justified reasons
  const markPlans: ReadonlyArray<{
    offset: number;
    kind: 'rest' | 'justified';
    reason: 'travel' | 'illness' | 'busy' | 'other' | 'none' | null;
  }> = [
    { offset: 3, kind: 'rest', reason: null },
    { offset: 8, kind: 'justified', reason: 'travel' },
    { offset: 14, kind: 'justified', reason: 'illness' },
    { offset: 21, kind: 'justified', reason: 'busy' },
    { offset: 27, kind: 'justified', reason: 'other' },
    { offset: 31, kind: 'justified', reason: 'none' },
  ];

  for (let i = 0; i < markPlans.length; i++) {
    const plan = markPlans[i];
    if (!plan) continue;
    await dayMarksRepository.upsertMark(
      db,
      {
        id: deterministicUuid('50000000', i + 1),
        day_date: addDays(startDate, plan.offset),
        kind: plan.kind,
        reason: plan.reason,
      },
      writeOpts,
    );
  }

  await dayMarksRepository.createException(
    db,
    {
      id: deterministicUuid('51000000', 1),
      action_id: DEV_SEED_IDS.actionStudyDuration,
      from_date: addDays(startDate, 10),
      to_date: addDays(startDate, 11),
      reason: 'travel',
    },
    writeOpts,
  );

  // 36 days of realistic logs
  let logSeq = 1;
  for (let offset = 0; offset < 36; offset++) {
    const day = addDays(startDate, offset);
    if (offset % 7 === 3) continue; // Skip periodic rest days

    await logsRepository.addEntry(
      db,
      {
        id: deterministicUuid('60000000', logSeq),
        action_id: DEV_SEED_IDS.actionReadDaily,
        log_date: day,
        quantity: offset % 5 === 0 ? 15 : 10,
        seq: logSeq,
      },
      writeOpts,
    );
    logSeq++;

    if (offset % 2 === 0) {
      await logsRepository.addEntry(
        db,
        {
          id: deterministicUuid('60000000', logSeq),
          action_id: DEV_SEED_IDS.actionStudyDuration,
          log_date: day,
          quantity: 5400, // 1.5 hours in seconds
          seq: logSeq,
        },
        writeOpts,
      );
      logSeq++;
    }

    if (offset % 3 === 0) {
      await logsRepository.addEntry(
        db,
        {
          id: deterministicUuid('60000000', logSeq),
          action_id: DEV_SEED_IDS.actionWeeklyWalk,
          log_date: day,
          quantity: 1,
          seq: logSeq,
        },
        writeOpts,
      );
      logSeq++;

      await logsRepository.addEntry(
        db,
        {
          id: deterministicUuid('60000000', logSeq),
          action_id: DEV_SEED_IDS.actionIntervalReview,
          log_date: day,
          quantity: 1,
          seq: logSeq,
        },
        writeOpts,
      );
      logSeq++;
    }
  }

  // Stage completion entries
  await logsRepository.addEntry(
    db,
    {
      id: deterministicUuid('60000000', logSeq++),
      action_id: DEV_SEED_IDS.actionStageWork,
      stage_id: DEV_SEED_IDS.stage1,
      log_date: addDays(startDate, 5),
      quantity: 1,
      seq: logSeq,
    },
    writeOpts,
  );
  await logsRepository.addEntry(
    db,
    {
      id: deterministicUuid('60000000', logSeq++),
      action_id: DEV_SEED_IDS.actionStageWork,
      stage_id: DEV_SEED_IDS.stage2,
      log_date: addDays(startDate, 18),
      quantity: 1,
      seq: logSeq,
    },
    writeOpts,
  );

  // 2 negative habits + occurrences
  await negativesRepository.createHabit(
    db,
    {
      id: DEV_SEED_IDS.negPhone,
      name: 'تصفح مسائي ممتد',
      weight: 3,
      sort_order: 0,
    },
    writeOpts,
  );
  await negativesRepository.createHabit(
    db,
    {
      id: DEV_SEED_IDS.negSugar,
      name: 'مشروبات محلاة',
      weight: 1.5,
      sort_order: 1,
    },
    writeOpts,
  );

  for (let offset = 28; offset < 36; offset++) {
    const day = addDays(startDate, offset);
    await negativesRepository.upsertOccurrence(
      db,
      {
        id: deterministicUuid('70000000', offset),
        negative_id: DEV_SEED_IDS.negPhone,
        log_date: day,
        occurred: offset === 30,
        weight_applied: 3,
        reason: offset === 30 ? 'fatigue' : null,
      },
      writeOpts,
    );
  }

  await db.meta.put({
    key: DEV_SEED_META_KEY,
    value: anchorDate,
    updated_at: anchorNow.toISOString(),
  });

  return {
    seeded: true,
    alreadySeeded: false,
    anchorDate,
    counts: {
      periods: await db.periods.count(),
      goals: await db.goals.count(),
      stages: await db.stage_items.count(),
      actions: await db.actions.count(),
      logs: await db.logs.count(),
      dayMarks: await db.day_marks.count(),
      negativeHabits: await db.negative_habits.count(),
      negativeOccurrences: await db.negative_occurrences.count(),
    },
  };
}
