import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { Calc, addDays } from '@/lib/calc';
import { ensureClosedWeekSnapshots } from '@/lib/data/frozen-snapshots';
import {
  buildProgressViewModel,
  buildWeekDetailViewModel,
  resolveProgressRange,
} from '@/lib/data/progress-view-models';
import {
  actionsRepository,
  goalsRepository,
  loadAppState,
  logsRepository,
  negativesRepository,
  periodsRepository,
  snapshotsRepository,
  stageItemsRepository,
} from '@/lib/data/repositories';
import { createMirrorDatabase, type MirrorDatabase } from '@/lib/db/schema';

const openDbs: MirrorDatabase[] = [];

function createTestDb(): MirrorDatabase {
  const db = createMirrorDatabase(`mirror_progress_test_${crypto.randomUUID()}`);
  openDbs.push(db);
  return db;
}

afterEach(async () => {
  while (openDbs.length > 0) {
    const db = openDbs.pop();
    if (db) {
      db.close();
      await db.delete();
    }
  }
});

describe('Progress & Week Detail View Models (§5.4, §7.6–§7.8, §12.5)', () => {
  it('handles empty state cleanly (null consistency, zero streaks, period fallback)', async () => {
    const db = createTestDb();
    const tz = 'Africa/Cairo';
    const today = '2026-04-15'; // Wednesday; week_start=6 (Saturday) => 2026-04-11..2026-04-17
    const now = new Date('2026-04-15T10:00:00.000Z');

    await snapshotsRepository.ensureProfile(
      db,
      { locale: 'ar', timezone: tz, week_start: 6, rest_weekday: 5 },
      { now },
    );

    const state = await loadAppState(db, { now, todayOverride: today });
    const range = resolveProgressRange(state.ctx, 'current_period');
    expect(range.hasActivePeriod).toBe(false);
    expect(range.fellBackToThisWeek).toBe(true);
    expect(range.effectiveKey).toBe('this_week');
    expect(range.from).toBe('2026-04-11');

    const vm = buildProgressViewModel(state.ctx, 'current_period', 'ar');
    expect(vm.eightWeeks).toHaveLength(8);
    expect(vm.eightWeeks[0]?.weekStart).toBe('2026-04-11');
    expect(vm.eightWeeks[7]?.weekStart).toBe(addDays('2026-04-11', -49));
    expect(vm.consistency.pct).toBeNull();
    expect(vm.consistency.rows).toHaveLength(0);
    expect(vm.streaks.hasAny).toBe(false);
    expect(vm.streaks.days.hasActions).toBe(false);
    expect(vm.streaks.weeks.hasActions).toBe(false);
    expect(vm.streaks.cycles.hasActions).toBe(false);
    expect(vm.goals).toHaveLength(0);
  });

  it('shows raw action points vs net pct in 8-week table, marks frozen weeks, preserves uncapped >100%, and surfaces excess deduction', async () => {
    const db = createTestDb();
    const tz = 'Africa/Cairo';
    // Closed week: 2026-04-04..2026-04-10 (Fri 2026-04-10 rest => 6 avail of 7 expected)
    // Open week:   2026-04-11..2026-04-17 (today = Wed 2026-04-15)
    const closedWs = '2026-04-04';
    const openWs = '2026-04-11';
    const today = '2026-04-15';
    const startNow = new Date('2026-04-04T09:00:00.000Z');
    const todayNow = new Date('2026-04-15T10:00:00.000Z');

    await snapshotsRepository.ensureProfile(
      db,
      { locale: 'ar', timezone: tz, week_start: 6, rest_weekday: 5 },
      { now: startNow },
    );

    const { action } = await actionsRepository.create(
      db,
      {
        name: 'قراءة',
        measure_type: 'count',
        unit: 'صفحة',
        recurrence: 'daily',
        weekly_target: 70, // 6 avail days => adjusted 60 pages => 60 pts at weight 1
        points_weight: 1,
        starts_on: closedWs,
      },
      { now: startNow, timezone: tz },
    );

    // Closed week: log 60 pages (raw earned = 60, target = 60), deduct 10 => net = 50, netPct = 83%
    await logsRepository.addEntry(
      db,
      { action_id: action.id, log_date: '2026-04-05', quantity: 60 },
      { now: new Date('2026-04-05T10:00:00.000Z'), timezone: tz },
    );
    const neg = await negativesRepository.createHabit(
      db,
      { name: 'تصفح مسائي', weight: 10 },
      { now: startNow, timezone: tz },
    );
    await negativesRepository.upsertOccurrence(
      db,
      {
        negative_id: neg.id,
        log_date: '2026-04-06',
        occurred: true,
        weight_applied: 10,
        reason: 'fatigue',
        note: 'سهر',
      },
      { now: new Date('2026-04-06T10:00:00.000Z'), timezone: tz },
    );

    // Open week: log 150 pages (after target=140 -> adjusted 120, weight=2 => earned=300, target=240, netPct=125% uncapped!)
    await logsRepository.addEntry(
      db,
      { action_id: action.id, log_date: '2026-04-12', quantity: 150 },
      { now: new Date('2026-04-12T10:00:00.000Z'), timezone: tz },
    );

    // Freeze closed week and verify immunity after changing weekly_target/weight
    const preFreeze = await loadAppState(db, { now: todayNow, todayOverride: today });
    await ensureClosedWeekSnapshots(db, preFreeze.ctx, { now: todayNow, timezone: tz });

    // Edit action target & weight going forward (must NOT mutate closed week snapshot!)
    await actionsRepository.upsertTarget(
      db,
      {
        action_id: action.id,
        weekly_target: 140,
        points_weight: 2,
        effective_from: openWs,
      },
      { now: todayNow, timezone: tz },
    );

    const state = await loadAppState(db, { now: todayNow, todayOverride: today });
    const vm = buildProgressViewModel(state.ctx, 'last_week', 'ar');

    // Last week points card is frozen
    expect(vm.points.isClosed).toBe(true);
    expect(vm.points.isFrozen).toBe(true);
    expect(vm.points.earned).toBe(60);
    expect(vm.points.deduction).toBe(10);
    expect(vm.points.net).toBe(50);
    expect(vm.points.target).toBe(60);
    expect(vm.points.pct).toBe(83);

    // 8-week table row 0 = open week (not frozen, 150*2 = 300 earned, adjusted target 120*2 = 240, netPct = 125% uncapped!)
    const rowOpen = vm.eightWeeks[0]!;
    expect(rowOpen.weekStart).toBe(openWs);
    expect(rowOpen.isFrozen).toBe(false);
    expect(rowOpen.earned).toBe(300);
    expect(rowOpen.target).toBe(240);
    expect(rowOpen.netPct).toBe(125);
    expect(rowOpen.completedActionsCount).toBe(1);
    expect(rowOpen.totalActionsCount).toBe(1);

    // 8-week table row 1 = closed frozen week (raw earned 60 BEFORE deduction, netPct 83% AFTER deduction!)
    const rowClosed = vm.eightWeeks[1]!;
    expect(rowClosed.weekStart).toBe(closedWs);
    expect(rowClosed.isClosed).toBe(true);
    expect(rowClosed.isFrozen).toBe(true);
    expect(rowClosed.earned).toBe(60);
    expect(rowClosed.deduction).toBe(10);
    expect(rowClosed.net).toBe(50);
    expect(rowClosed.target).toBe(60);
    expect(rowClosed.netPct).toBe(83);
    expect(rowClosed.completedActionsCount).toBe(1);
    expect(rowClosed.totalActionsCount).toBe(1);

    // Multi-week range (`last_4_weeks`) sums per-week earned/deduction/net/target without Math.min cap
    const vm4w = buildProgressViewModel(state.ctx, 'last_4_weeks', 'ar');
    expect(vm4w.points.isFrozen).toBe(false);
    expect(vm4w.points.earned).toBe(360); // 300 + 60
    expect(vm4w.points.deduction).toBe(10);
    expect(vm4w.points.net).toBe(350); // 300 + 50
    expect(vm4w.points.target).toBe(300); // 240 + 60
    expect(vm4w.points.pct).toBe(117); // uncapped 350/300 = 117%

    // Verify excess deduction floor at 0 on an earlier closed week
    const olderNegDate = '2026-03-30'; // week 2026-03-28..2026-04-03 (0 earned)
    await negativesRepository.upsertOccurrence(
      db,
      {
        negative_id: neg.id,
        log_date: olderNegDate,
        occurred: true,
        weight_applied: 10,
      },
      { now: new Date('2026-03-30T10:00:00.000Z'), timezone: tz },
    );
    const stateWithExcess = await loadAppState(db, { now: todayNow, todayOverride: today });
    const vm4wExcess = buildProgressViewModel(stateWithExcess.ctx, 'last_4_weeks', 'ar');
    expect(vm4wExcess.points.excessDeduction).toBe(10);
    expect(vm4wExcess.points.net).toBe(350); // older week floored at 0 + 50 + 300
  });

  it('separates day/week/cycle streaks with longest historical, computes goal deltas over range (count & stages), and resolves active period', async () => {
    const db = createTestDb();
    const tz = 'Africa/Cairo';
    const startDate = '2026-03-21'; // Saturday
    const today = '2026-04-15'; // Wednesday
    const startNow = new Date('2026-03-21T08:00:00.000Z');
    const todayNow = new Date('2026-04-15T10:00:00.000Z');

    await snapshotsRepository.ensureProfile(
      db,
      { locale: 'en', timezone: tz, week_start: 6, rest_weekday: 5 },
      { now: startNow },
    );

    const period = await periodsRepository.create(
      db,
      { name: 'Q2 2026', starts_on: '2026-04-01', ends_on: '2026-06-30' },
      { now: startNow, timezone: tz },
    );

    const countGoal = await goalsRepository.create(
      db,
      {
        name: 'Read 100 pages',
        period_id: period.id,
        measure_type: 'count',
        unit: 'page',
        total_target: 100,
      },
      { now: startNow, timezone: tz },
    );

    const stagesGoal = await goalsRepository.create(
      db,
      {
        name: 'Launch checklist',
        measure_type: 'stages',
        unit: 'stage',
        total_target: 4,
      },
      { now: startNow, timezone: tz },
    );
    const s1 = await stageItemsRepository.create(
      db,
      { goal_id: stagesGoal.id, name: 'Stage 1', position: 0 },
      { now: startNow, timezone: tz },
    );
    const s2 = await stageItemsRepository.create(
      db,
      { goal_id: stagesGoal.id, name: 'Stage 2', position: 1 },
      { now: startNow, timezone: tz },
    );
    await stageItemsRepository.create(
      db,
      { goal_id: stagesGoal.id, name: 'Stage 3', position: 2 },
      { now: startNow, timezone: tz },
    );
    await stageItemsRepository.create(
      db,
      { goal_id: stagesGoal.id, name: 'Stage 4', position: 3 },
      { now: startNow, timezone: tz },
    );

    // Stage 1 done before this week (2026-04-02), Stage 2 done this week (2026-04-13)
    await stageItemsRepository.markDone(
      db,
      s1.id,
      '2026-04-02',
      { now: new Date('2026-04-02T10:00:00.000Z'), timezone: tz },
    );
    await stageItemsRepository.markDone(
      db,
      s2.id,
      '2026-04-13',
      { now: new Date('2026-04-13T10:00:00.000Z'), timezone: tz },
    );

    // Daily action linked to countGoal
    const { action: dailyAction } = await actionsRepository.create(
      db,
      {
        name: 'Daily reading',
        goal_id: countGoal.id,
        measure_type: 'count',
        unit: 'page',
        recurrence: 'daily',
        weekly_target: 70, // 10/day
        points_weight: 2,
        starts_on: startDate,
      },
      { now: startNow, timezone: tz },
    );

    // Historical 4-day streak (Sat..Tue 2026-04-04..2026-04-07), gap on 2026-04-08, current 2-day streak (2026-04-14..2026-04-15)
    for (const d of ['2026-04-04', '2026-04-05', '2026-04-06', '2026-04-07']) {
      await logsRepository.addEntry(
        db,
        { action_id: dailyAction.id, log_date: d, quantity: 10 },
        { now: new Date(`${d}T10:00:00.000Z`), timezone: tz },
      );
    }
    for (const d of ['2026-04-14', '2026-04-15']) {
      await logsRepository.addEntry(
        db,
        { action_id: dailyAction.id, log_date: d, quantity: 10 },
        { now: new Date(`${d}T10:00:00.000Z`), timezone: tz },
      );
    }

    // Weekly count action
    const { action: weeklyAction } = await actionsRepository.create(
      db,
      {
        name: 'Deep review',
        measure_type: 'count',
        unit: 'session',
        recurrence: 'weekly_count',
        times_per_week: 2,
        weekly_target: 2,
        points_weight: 1,
        starts_on: '2026-04-04',
      },
      { now: new Date('2026-04-04T09:00:00.000Z'), timezone: tz },
    );
    await logsRepository.addEntry(
      db,
      { action_id: weeklyAction.id, log_date: '2026-04-05', quantity: 2 },
      { now: new Date('2026-04-05T10:00:00.000Z'), timezone: tz },
    );

    // Interval days action (every 3 days)
    const { action: cycleAction } = await actionsRepository.create(
      db,
      {
        name: 'Long run',
        measure_type: 'count',
        unit: 'km',
        recurrence: 'interval_days',
        interval_days: 3,
        interval_anchor: '2026-04-04',
        weekly_target: 7,
        points_weight: 1,
        starts_on: '2026-04-04',
      },
      { now: new Date('2026-04-04T09:00:00.000Z'), timezone: tz },
    );
    await logsRepository.addEntry(
      db,
      { action_id: cycleAction.id, log_date: '2026-04-04', quantity: 4 },
      { now: new Date('2026-04-04T10:00:00.000Z'), timezone: tz },
    );

    const state = await loadAppState(db, { now: todayNow, todayOverride: today });
    const vm = buildProgressViewModel(state.ctx, 'this_week', 'en');

    // Consistency matches lib/calc directly
    const calcConsistency = Calc.consistency.detail(state.ctx);
    expect(vm.consistency.pct).toBe(calcConsistency.pct);
    expect(vm.consistency.rows.length).toBe(calcConsistency.rows.length);

    // Three separate streaks with historical longest > current on days
    expect(vm.streaks.hasAny).toBe(true);
    expect(vm.streaks.days.hasActions).toBe(true);
    expect(vm.streaks.days.currentBest).toBe(2);
    expect(vm.streaks.days.longestBest).toBe(4);
    expect(vm.streaks.weeks.hasActions).toBe(true);
    expect(vm.streaks.weeks.currentBest).toBe(1);
    expect(vm.streaks.weeks.longestBest).toBe(1);
    expect(vm.streaks.cycles.hasActions).toBe(true);
    expect(vm.streaks.cycles.items[0]?.elapsed).toBeGreaterThan(0);

    // Goal deltas over `this_week` (cutoff 2026-04-10 vs 2026-04-15)
    const countDelta = vm.goals.find((g) => g.goalId === countGoal.id)!;
    expect(countDelta.startValue).toBe(40);
    expect(countDelta.currentValue).toBe(60);
    expect(countDelta.deltaValue).toBe(20);
    expect(countDelta.startPct).toBe(40);
    expect(countDelta.currentPct).toBe(60);
    expect(countDelta.deltaPct).toBe(20);
    expect(countDelta.deltaPctSign).toBe('pos');
    expect(countDelta.deltaPctLabel).toBe('+20%');

    const stagesDelta = vm.goals.find((g) => g.goalId === stagesGoal.id)!;
    expect(stagesDelta.startValue).toBe(1);
    expect(stagesDelta.currentValue).toBe(2);
    expect(stagesDelta.startPct).toBe(25);
    expect(stagesDelta.currentPct).toBe(50);
    expect(stagesDelta.deltaPct).toBe(25);

    // Active period range resolution
    const periodVm = buildProgressViewModel(state.ctx, 'current_period', 'en');
    expect(periodVm.range.effectiveKey).toBe('current_period');
    expect(periodVm.range.hasActivePeriod).toBe(true);
    expect(periodVm.range.periodName).toBe('Q2 2026');
    const periodCountDelta = periodVm.goals.find((g) => g.goalId === countGoal.id)!;
    expect(periodCountDelta.startValue).toBe(0);
    expect(periodCountDelta.currentValue).toBe(60);
    expect(periodCountDelta.deltaPct).toBe(60);
  });

  it('builds Week Detail with frozen snapshots, negative occurrences, 7-day strip, and rejects invalid dates', async () => {
    const db = createTestDb();
    const tz = 'Africa/Cairo';
    const closedWs = '2026-04-04';
    const today = '2026-04-15';
    const startNow = new Date('2026-04-04T08:00:00.000Z');
    const todayNow = new Date('2026-04-15T10:00:00.000Z');

    await snapshotsRepository.ensureProfile(
      db,
      { locale: 'ar', timezone: tz, week_start: 6, rest_weekday: 5 },
      { now: startNow },
    );

    const { action } = await actionsRepository.create(
      db,
      {
        name: 'تمرين صباحي',
        measure_type: 'count',
        unit: 'دقيقة',
        recurrence: 'daily',
        weekly_target: 70,
        points_weight: 2,
        starts_on: closedWs,
      },
      { now: startNow, timezone: tz },
    );

    await logsRepository.addEntry(
      db,
      { action_id: action.id, log_date: '2026-04-05', quantity: 25 },
      { now: new Date('2026-04-05T09:00:00.000Z'), timezone: tz },
    );

    const neg = await negativesRepository.createHabit(
      db,
      { name: 'تأجيل متكرر', weight: 4 },
      { now: startNow, timezone: tz },
    );
    await negativesRepository.upsertOccurrence(
      db,
      {
        negative_id: neg.id,
        log_date: '2026-04-07',
        occurred: true,
        weight_applied: 4,
        reason: 'busy',
        note: 'اجتماع طويل',
      },
      { now: new Date('2026-04-07T18:00:00.000Z'), timezone: tz },
    );

    const pre = await loadAppState(db, { now: todayNow, todayOverride: today });
    await ensureClosedWeekSnapshots(db, pre.ctx, { now: todayNow, timezone: tz });

    const state = await loadAppState(db, { now: todayNow, todayOverride: today });

    // Invalid date returns null
    expect(buildWeekDetailViewModel(state.ctx, 'not-a-date', 'ar')).toBeNull();

    // Mid-week date normalizes to Saturday 2026-04-04
    const detail = buildWeekDetailViewModel(state.ctx, '2026-04-07', 'ar')!;
    expect(detail).not.toBeNull();
    expect(detail.weekStart).toBe('2026-04-04');
    expect(detail.weekEnd).toBe('2026-04-10');
    expect(detail.isClosed).toBe(true);
    expect(detail.isFrozen).toBe(true);
    expect(detail.canGoNext).toBe(true);
    expect(detail.score.earned).toBe(50); // 25 * 2
    expect(detail.score.deduction).toBe(4);
    expect(detail.score.net).toBe(46);

    expect(detail.actions).toHaveLength(1);
    expect(detail.actions[0]?.loggedAmount).toBe(25);
    expect(detail.actions[0]?.weight).toBe(2);
    expect(detail.actions[0]?.earnedPoints).toBe(50);
    expect(detail.actions[0]?.isAdjusted).toBe(true); // 6 of 7 days due (Friday rest)

    expect(detail.negativeOccurrences).toHaveLength(1);
    expect(detail.negativeOccurrences[0]?.habitName).toBe('تأجيل متكرر');
    expect(detail.negativeOccurrences[0]?.weightApplied).toBe(4);
    expect(detail.negativeOccurrences[0]?.reason).toBe('busy');
    expect(detail.negativeOccurrences[0]?.note).toBe('اجتماع طويل');

    expect(detail.days).toHaveLength(7);
    expect(detail.days[1]?.date).toBe('2026-04-05');
    expect(detail.days[1]?.loggedActionsCount).toBe(1);
    expect(detail.days[1]?.dayPoints).toBe(50);
    expect(detail.days[6]?.date).toBe('2026-04-10');
    expect(detail.days[6]?.isRest).toBe(true);

    // Current open week cannot advance into future
    const openDetail = buildWeekDetailViewModel(state.ctx, today, 'ar')!;
    expect(openDetail.weekStart).toBe('2026-04-11');
    expect(openDetail.isClosed).toBe(false);
    expect(openDetail.isFrozen).toBe(false);
    expect(openDetail.canGoNext).toBe(false);
    expect(openDetail.days.some((d) => d.isToday)).toBe(true);
    expect(openDetail.days.some((d) => d.isFuture)).toBe(true);
  });

  it('computes heroWeekDayBars (7 ordered days, 0..100 heights, today/future flags, empty week) and negativeStreaks', async () => {
    const db = createTestDb();
    const tz = 'Africa/Cairo';
    const openWs = '2026-04-11'; // Saturday
    const today = '2026-04-15'; // Wednesday (index 4 in Saturday-start week)
    const now = new Date('2026-04-15T10:00:00.000Z');

    await snapshotsRepository.ensureProfile(
      db,
      { locale: 'ar', timezone: tz, week_start: 6, rest_weekday: 5 },
      { now },
    );

    // Empty week handling
    const emptyState = await loadAppState(db, { now, todayOverride: today });
    const emptyVm = buildProgressViewModel(emptyState.ctx, 'this_week', 'ar');
    expect(emptyVm.heroWeekStart).toBe(openWs);
    expect(emptyVm.heroWeekDayBars).toHaveLength(7);
    expect(emptyVm.heroWeekDayBars.every((d) => d.barHeightPct === 0)).toBe(true);
    expect(emptyVm.heroWeekDayBars.every((d) => !d.hasActivity)).toBe(true);
    expect(emptyVm.heroWeekDayBars[4]?.date).toBe(today);
    expect(emptyVm.heroWeekDayBars[4]?.isToday).toBe(true);
    expect(emptyVm.heroWeekDayBars[5]?.isFuture).toBe(true);
    expect(emptyVm.heroWeekDayBars[6]?.isFuture).toBe(true);
    expect(emptyVm.negativeStreaks).toHaveLength(0);

    // Populated week with duration habit (hours stored as seconds) + negative habit
    const { action } = await actionsRepository.create(
      db,
      {
        name: 'مذاكرة مركزة',
        measure_type: 'duration',
        unit: 'ساعة',
        unit_key: 'u_hour',
        recurrence: 'daily',
        weekly_target: 7 * 3600,
        points_weight: 2,
        starts_on: openWs,
      },
      { now: new Date('2026-04-11T08:00:00.000Z'), timezone: tz },
    );
    // Saturday: 1 hour (2 pts), Sunday: 2 hours (4 pts -> peak 100%), Wednesday: 0.5h (1 pt -> 25%)
    await logsRepository.addEntry(
      db,
      { action_id: action.id, log_date: '2026-04-11', quantity: 3600 },
      { now: new Date('2026-04-11T10:00:00.000Z'), timezone: tz },
    );
    await logsRepository.addEntry(
      db,
      { action_id: action.id, log_date: '2026-04-12', quantity: 7200 },
      { now: new Date('2026-04-12T10:00:00.000Z'), timezone: tz },
    );
    await logsRepository.addEntry(
      db,
      { action_id: action.id, log_date: '2026-04-15', quantity: 1800 },
      { now: new Date('2026-04-15T09:00:00.000Z'), timezone: tz },
    );

    const neg = await negativesRepository.createHabit(
      db,
      { name: 'سهر', weight: 3 },
      { now: new Date('2026-04-12T08:00:00.000Z'), timezone: tz },
    );
    await negativesRepository.upsertOccurrence(
      db,
      {
        negative_id: neg.id,
        log_date: '2026-04-14',
        occurred: false,
        weight_applied: 3,
      },
      { now: new Date('2026-04-14T20:00:00.000Z'), timezone: tz },
    );

    const state = await loadAppState(db, { now, todayOverride: today });
    const vm = buildProgressViewModel(state.ctx, 'this_week', 'ar');

    expect(vm.heroWeekDayBars).toHaveLength(7);
    expect(vm.heroWeekDayBars[0]?.date).toBe('2026-04-11');
    expect(vm.heroWeekDayBars[0]?.weekdayIndex).toBe(6);
    expect(vm.heroWeekDayBars[0]?.earnedPoints).toBe(2);
    expect(vm.heroWeekDayBars[0]?.barHeightPct).toBe(50);
    expect(vm.heroWeekDayBars[0]?.hasActivity).toBe(true);

    expect(vm.heroWeekDayBars[1]?.date).toBe('2026-04-12');
    expect(vm.heroWeekDayBars[1]?.earnedPoints).toBe(4);
    expect(vm.heroWeekDayBars[1]?.barHeightPct).toBe(100);

    expect(vm.heroWeekDayBars[2]?.earnedPoints).toBe(0);
    expect(vm.heroWeekDayBars[2]?.barHeightPct).toBe(0);
    expect(vm.heroWeekDayBars[2]?.hasActivity).toBe(false);

    expect(vm.heroWeekDayBars[4]?.date).toBe('2026-04-15');
    expect(vm.heroWeekDayBars[4]?.earnedPoints).toBe(1);
    expect(vm.heroWeekDayBars[4]?.barHeightPct).toBe(25);
    expect(vm.heroWeekDayBars[4]?.isToday).toBe(true);

    for (const bar of vm.heroWeekDayBars) {
      expect(bar.barHeightPct).toBeGreaterThanOrEqual(0);
      expect(bar.barHeightPct).toBeLessThanOrEqual(100);
    }

    // Last week has zero future days
    const lastWeekVm = buildProgressViewModel(state.ctx, 'last_week', 'ar');
    expect(lastWeekVm.heroWeekStart).toBe('2026-04-04');
    expect(lastWeekVm.heroWeekDayBars.every((d) => !d.isFuture)).toBe(true);
    expect(lastWeekVm.heroWeekDayBars.every((d) => !d.isToday)).toBe(true);

    // Negative clean streaks surfaced purely via Calc.negatives.cleanStreak
    expect(vm.negativeStreaks).toHaveLength(1);
    expect(vm.negativeStreaks[0]?.habitId).toBe(neg.id);
    expect(vm.negativeStreaks[0]?.name).toBe('سهر');
    expect(vm.negativeStreaks[0]?.recordedDays).toBe(1);
  });
});
