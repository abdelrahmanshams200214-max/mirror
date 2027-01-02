import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  actionGoalLinksRepository,
  actionsRepository,
  dayMarksRepository,
  goalsRepository,
  loadAppState,
  logsRepository,
  periodsRepository,
  snapshotsRepository,
  stageItemsRepository,
} from '@/lib/data/repositories';
import {
  buildGoalDetailViewModel,
  buildGoalsListViewModel,
  buildHabitsListViewModel,
  buildPeriodsViewModel,
  buildTodayViewModel,
  computeUnlinkImpactPreview,
  computeWeeklyPointsPreview,
} from '@/lib/data/view-models';
import { createMirrorDatabase, type MirrorDatabase } from '@/lib/db/schema';

const openDbs: MirrorDatabase[] = [];

function createTestDb(): MirrorDatabase {
  const db = createMirrorDatabase(`mirror_vm_test_${crypto.randomUUID()}`);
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

describe('v1.0 View-Models & Repository Rules (Today, Goals, Stages ADR-01, Pause, Unlink, Periods)', () => {
  it('orders Today due actions by sort_order, hides null streak slots, converts duration seconds to user units, and forbids future dates', async () => {
    const db = createTestDb();
    const now = new Date('2026-04-15T10:00:00.000Z');
    await snapshotsRepository.ensureProfile(
      db,
      { locale: 'ar', timezone: 'Africa/Cairo', week_start: 6 },
      { now },
    );

    // Create 2 daily actions ONLY (no weekly_count, no interval_days -> weeks & cycles streaks must be null!)
    const { action: second } = await actionsRepository.create(
      db,
      {
        name: 'جلسة مذاكرة',
        measure_type: 'duration',
        unit: 'ساعة',
        unit_key: 'u_hour',
        recurrence: 'daily',
        starts_on: '2026-04-10',
        weekly_target: 7 * 3600, // 7 hours in seconds -> 1 hour/day
        input_step: 1800, // 0.5 hour
        points_weight: 2,
        sort_order: 2,
      },
      { now },
    );
    const { action: first } = await actionsRepository.create(
      db,
      {
        name: 'ورد قراءة',
        measure_type: 'count',
        unit: 'صفحة',
        recurrence: 'daily',
        starts_on: '2026-04-10',
        weekly_target: 70, // 10 pages/day
        input_step: 5,
        points_weight: 1,
        sort_order: 1,
      },
      { now },
    );

    // Log 1.5 hours (5400s) on duration action
    await logsRepository.addEntry(
      db,
      { action_id: second.id, log_date: '2026-04-15', quantity: 5400 },
      { now },
    );

    const appState = await loadAppState(db, { todayOverride: '2026-04-15' });
    // Even if caller passes a future date, Today VM clamps to ctx.today
    const vm = buildTodayViewModel(appState.ctx, '2026-04-20', 'ar');

    expect(vm.selectedDate).toBe('2026-04-15');
    expect(vm.canGoNext).toBe(false);
    expect(vm.streaks.days).not.toBeNull();
    expect(vm.streaks.weeks).toBeNull();
    expect(vm.streaks.cycles).toBeNull();

    // Strict sort_order ordering
    expect(vm.dueActions.map((a) => a.action.id)).toEqual([first.id, second.id]);

    // Duration converted from canonical seconds -> user hours (1.5h logged vs 1h/day quota, 0.5h step)
    const durItem = vm.dueActions[1]!;
    expect(durItem.dailyQuotaUser).toBe(1);
    expect(durItem.dayTotalUser).toBe(1.5);
    expect(durItem.inputStepUser).toBe(0.5);
    expect(durItem.status).toBe('done');

    // Points use toUserUnits (1.5h * 2 weight = 3 pts, target = 7h*2 + 70*1 = 84)
    expect(vm.weekScore.earned).toBe(3);
    expect(vm.weekScore.target).toBe(84);
  });

  it('shows unified period bar for same-unit goals and hides it when a period contains mixed units (§5.2 #4)', async () => {
    const db = createTestDb();
    const now = new Date('2026-04-15T10:00:00.000Z');
    const pSame = await periodsRepository.create(
      db,
      { name: 'فترة موحدة', starts_on: '2026-01-01', ends_on: '2026-03-31' },
      { now },
    );
    const pMixed = await periodsRepository.create(
      db,
      { name: 'فترة مختلفة', starts_on: '2026-04-01', ends_on: '2026-06-30' },
      { now },
    );

    const g1 = await goalsRepository.create(
      db,
      {
        period_id: pSame.id,
        name: 'هدف ١',
        measure_type: 'count',
        unit: 'صفحة',
        total_target: 100,
      },
      { now },
    );
    await goalsRepository.create(
      db,
      {
        period_id: pSame.id,
        name: 'هدف ٢',
        measure_type: 'count',
        unit: 'صفحة',
        total_target: 100,
      },
      { now },
    );
    const { action: a1 } = await actionsRepository.create(
      db,
      {
        goal_id: g1.id,
        name: 'فعل ١',
        measure_type: 'count',
        unit: 'صفحة',
        starts_on: '2026-04-10',
        weekly_target: 70,
      },
      { now },
    );
    await logsRepository.addEntry(
      db,
      { action_id: a1.id, log_date: '2026-04-15', quantity: 50 },
      { now },
    );

    // Mixed period: 1 count (صفحة) + 1 duration (ساعة)
    await goalsRepository.create(
      db,
      {
        period_id: pMixed.id,
        name: 'هدف عدد',
        measure_type: 'count',
        unit: 'صفحة',
        total_target: 100,
      },
      { now },
    );
    await goalsRepository.create(
      db,
      {
        period_id: pMixed.id,
        name: 'هدف مدة',
        measure_type: 'duration',
        unit: 'ساعة',
        unit_key: 'u_hour',
        total_target: 36000,
      },
      { now },
    );

    const appState = await loadAppState(db, { todayOverride: '2026-04-15' });
    const listVm = buildGoalsListViewModel(appState.ctx, {
      search: '',
      statusFilter: 'all',
      periodFilter: 'all',
      unitFilter: 'all',
      sortBy: 'manual',
      favoritesOnly: false,
      viewMode: 'by_period',
    });

    const sameGroup = listVm.periodGroups.find((g) => g.period.id === pSame.id)!;
    const mixedGroup = listVm.periodGroups.find(
      (g) => g.period.id === pMixed.id,
    )!;

    expect(sameGroup.progress.showUnifiedBar).toBe(true);
    expect(sameGroup.progress.mixedUnits).toBe(false);
    expect(sameGroup.progress.pct).toBe(25); // 50 / (100+100)

    expect(mixedGroup.progress.showUnifiedBar).toBe(false);
    expect(mixedGroup.progress.mixedUnits).toBe(true);
    expect(mixedGroup.progress.pct).toBeNull();
  });

  it('computes exact unlink impact preview via Calc.ratio.goal (§10.22: 62% -> 40%)', async () => {
    const db = createTestDb();
    const now = new Date('2026-04-15T10:00:00.000Z');
    const goal = await goalsRepository.create(
      db,
      { name: 'قراءة 100', measure_type: 'count', unit: 'صفحة', total_target: 100 },
      { now },
    );
    const { action: a1 } = await actionsRepository.create(
      db,
      {
        goal_id: goal.id,
        name: 'صباح',
        measure_type: 'count',
        unit: 'صفحة',
        starts_on: '2026-04-01',
        weekly_target: 70,
      },
      { now },
    );
    const { action: a2 } = await actionsRepository.create(
      db,
      {
        goal_id: goal.id,
        name: 'مساء',
        measure_type: 'count',
        unit: 'صفحة',
        starts_on: '2026-04-01',
        weekly_target: 70,
      },
      { now },
    );
    await logsRepository.addEntry(
      db,
      { action_id: a1.id, log_date: '2026-04-10', quantity: 40 },
      { now },
    );
    await logsRepository.addEntry(
      db,
      { action_id: a2.id, log_date: '2026-04-10', quantity: 22 },
      { now },
    );

    const appState = await loadAppState(db, { todayOverride: '2026-04-15' });
    const preview = computeUnlinkImpactPreview(appState.ctx, goal, a2.id);
    expect(preview.currentPct).toBe(62);
    expect(preview.afterUnlinkPct).toBe(40);
    expect(preview.willDrop).toBe(true);

    const detail = buildGoalDetailViewModel(appState.ctx, goal.id, {
      goalChanges: appState.goalChanges,
      goalLinks: appState.goalLinks,
      goalCompletions: appState.goalCompletions,
    })!;
    const linkedA2 = detail.linkedActions.find((x) => x.action.id === a2.id)!;
    expect(linkedA2.unlinkPreview).toEqual(preview);

    // Actual unlink closes link window & logs goal_changes
    await actionGoalLinksRepository.unlinkActionFromGoal(
      db,
      { actionId: a2.id, toDate: '2026-04-15' },
      { now },
    );
    const updatedAction = await db.actions.get(a2.id);
    expect(updatedAction?.goal_id).toBeNull();
    const changes = await goalsRepository.listChanges(db, goal.id);
    expect(changes.some((c) => c.field === 'action_unlinked')).toBe(true);
  });

  it('applies ADR-01 stage cancellation verbatim (33% for active-cancelled vs 25% for done-cancelled)', async () => {
    const db = createTestDb();
    const now = new Date('2026-04-15T10:00:00.000Z');

    // Goal A: 4 stages -> 1 done, 1 ACTIVE cancelled -> 1 / 3 = 33%
    const gActiveCancel = await goalsRepository.create(
      db,
      { name: 'مراحل أ', measure_type: 'stages', unit: 'مرحلة', total_target: 4 },
      { now },
    );
    const aS1 = await stageItemsRepository.create(db, { goal_id: gActiveCancel.id, name: 'م1', position: 0 }, { now });
    const aS2 = await stageItemsRepository.create(db, { goal_id: gActiveCancel.id, name: 'م2', position: 1 }, { now });
    await stageItemsRepository.create(db, { goal_id: gActiveCancel.id, name: 'م3', position: 2 }, { now });
    await stageItemsRepository.create(db, { goal_id: gActiveCancel.id, name: 'م4', position: 3 }, { now });

    await stageItemsRepository.markDone(db, aS1.id, '2026-04-12', { now });
    await stageItemsRepository.cancel(db, aS2.id, '2026-04-15', { now });

    // Goal B: 4 stages -> 2 done, then 1 DONE cancelled (preserving completed_on!) -> 1 / 4 = 25%
    const gDoneCancel = await goalsRepository.create(
      db,
      { name: 'مراحل ب', measure_type: 'stages', unit: 'مرحلة', total_target: 4 },
      { now },
    );
    const bS1 = await stageItemsRepository.create(db, { goal_id: gDoneCancel.id, name: 'م1', position: 0 }, { now });
    const bS2 = await stageItemsRepository.create(db, { goal_id: gDoneCancel.id, name: 'م2', position: 1 }, { now });
    await stageItemsRepository.create(db, { goal_id: gDoneCancel.id, name: 'م3', position: 2 }, { now });
    await stageItemsRepository.create(db, { goal_id: gDoneCancel.id, name: 'م4', position: 3 }, { now });

    await stageItemsRepository.markDone(db, bS1.id, '2026-04-11', { now });
    await stageItemsRepository.markDone(db, bS2.id, '2026-04-12', { now });
    await stageItemsRepository.cancel(db, bS2.id, '2026-04-15', { now });

    const appState = await loadAppState(db, { todayOverride: '2026-04-15' });
    const vmA = buildGoalDetailViewModel(appState.ctx, gActiveCancel.id, {
      goalChanges: appState.goalChanges,
      goalLinks: appState.goalLinks,
      goalCompletions: appState.goalCompletions,
    })!;
    const vmB = buildGoalDetailViewModel(appState.ctx, gDoneCancel.id, {
      goalChanges: appState.goalChanges,
      goalLinks: appState.goalLinks,
      goalCompletions: appState.goalCompletions,
    })!;

    expect(vmA.ratio.pct).toBe(33);
    expect(vmA.ratio.totalUser).toBe(3);

    expect(vmB.ratio.pct).toBe(25);
    expect(vmB.ratio.totalUser).toBe(4);
    expect((await db.stage_items.get(bS2.id))?.completed_on).toBe('2026-04-12');
  });

  it('handles pause deadline shifting, goal_changes audit, and auto-resuming expired paused goals (§3.2)', async () => {
    const db = createTestDb();
    const now = new Date('2026-04-15T10:00:00.000Z');
    const goal = await goalsRepository.create(
      db,
      {
        name: 'هدف مع موعد',
        measure_type: 'count',
        unit: 'صفحة',
        total_target: 100,
        deadline: '2026-05-01',
      },
      { now },
    );

    // Pause for 5 inclusive days (Apr 1..Apr 5) with shift_deadline = true -> deadline shifts +5 days to May 6
    const paused = await goalsRepository.pause(
      db,
      goal.id,
      {
        paused_from: '2026-04-01',
        paused_until: '2026-04-05',
        shift_deadline: true,
      },
      { now },
    );
    expect(paused?.status).toBe('paused');
    expect(paused?.deadline).toBe('2026-05-06');
    expect(paused?.deadline_shifted).toBe(true);

    const changesBefore = await goalsRepository.listChanges(db, goal.id);
    expect(changesBefore.some((c) => c.field === 'deadline' && c.new_value === '2026-05-06')).toBe(true);

    // Auto-resume when today ('2026-04-15') > paused_until ('2026-04-05')
    const resumed = await goalsRepository.autoResumeExpiredPausedGoals(
      db,
      '2026-04-15',
      { now },
    );
    expect(resumed).toHaveLength(1);
    expect(resumed[0]?.id).toBe(goal.id);
    expect(resumed[0]?.status).toBe('active');
    expect(resumed[0]?.paused_until).toBeNull();
  });

  it('enforces period non-overlap, 4-quarter creation, 3-option deletion, and dated action_targets updates', async () => {
    const db = createTestDb();
    const now = new Date('2026-04-15T10:00:00.000Z');
    const quarters = await periodsRepository.createYearQuarters(db, 2027, 'ar', {
      now,
    });
    expect(quarters).toHaveLength(4);

    // Reject overlapping period
    await expect(
      periodsRepository.create(
        db,
        { name: 'تداخل', starts_on: '2027-02-01', ends_on: '2027-04-15' },
        { now },
      ),
    ).rejects.toThrow(/period_dates_overlap/);

    // Place a goal in Q1, delete Q1 with strategy 'move' to Q2
    const g = await goalsRepository.create(
      db,
      {
        period_id: quarters[0]!.id,
        name: 'هدف الربع الأول',
        measure_type: 'count',
        unit: 'صفحة',
        total_target: 100,
      },
      { now },
    );
    await periodsRepository.deleteWithStrategy(
      db,
      quarters[0]!.id,
      { kind: 'move', targetPeriodId: quarters[1]!.id },
      { now },
    );
    expect((await db.goals.get(g.id))?.period_id).toBe(quarters[1]!.id);
    expect((await db.periods.get(quarters[0]!.id))?.deleted_at).not.toBeNull();

    // Action target update creates a NEW effective_from row without modifying past target row
    const { action } = await actionsRepository.create(
      db,
      {
        name: 'عادة اختبار',
        measure_type: 'count',
        unit: 'صفحة',
        starts_on: '2026-04-01',
        weekly_target: 70,
        points_weight: 1,
      },
      { now: new Date('2026-04-01T10:00:00.000Z') },
    );
    await actionsRepository.updateDetails(
      db,
      action.id,
      { weekly_target: 105, points_weight: 2 },
      { now },
    );
    const targets = (
      await db.action_targets.where('action_id').equals(action.id).toArray()
    ).sort((a, b) => a.effective_from.localeCompare(b.effective_from));
    expect(targets).toHaveLength(2);
    expect(targets[0]?.weekly_target).toBe(70);
    expect(targets[1]?.weekly_target).toBe(105);
    expect(targets[1]?.effective_from).toBe('2026-04-15');

    // Day mark + exception creation check
    await dayMarksRepository.upsertMark(
      db,
      { day_date: '2026-04-15', kind: 'justified', reason: 'travel', note: 'رحلة' },
      { now },
    );
    const mark = await dayMarksRepository.getMarkByDate(db, '2026-04-15');
    expect(mark?.reason).toBe('travel');
  });

  it('builds 7-day weekStripDays ordered by weekStart with selection, future, hasLogs (excluding zeroed days), isMarked, and summary counts', async () => {
    const db = createTestDb();
    const tz = 'Africa/Cairo';
    // 2026-04-15 is Wednesday; week_start=6 (Saturday) => 2026-04-11..2026-04-17
    const today = '2026-04-15';
    const now = new Date('2026-04-15T10:00:00.000Z');

    await snapshotsRepository.ensureProfile(
      db,
      { locale: 'ar', timezone: tz, week_start: 6 },
      { now },
    );

    const { action: a1 } = await actionsRepository.create(
      db,
      {
        name: 'قراءة',
        measure_type: 'count',
        unit: 'صفحة',
        recurrence: 'daily',
        starts_on: '2026-04-10',
        weekly_target: 70,
        input_step: 5,
        points_weight: 1,
        sort_order: 0,
      },
      { now, timezone: tz },
    );
    const { action: a2 } = await actionsRepository.create(
      db,
      {
        name: 'تمرين',
        measure_type: 'count',
        unit: 'مرة',
        recurrence: 'daily',
        starts_on: '2026-04-10',
        weekly_target: 7,
        input_step: 1,
        points_weight: 2,
        sort_order: 1,
      },
      { now, timezone: tz },
    );

    // Log positive on Saturday (2026-04-11) and today (2026-04-15) only for a1
    await logsRepository.addEntry(
      db,
      { action_id: a1.id, log_date: '2026-04-11', quantity: 10 },
      { now, timezone: tz },
    );
    await logsRepository.addEntry(
      db,
      { action_id: a1.id, log_date: '2026-04-15', quantity: 5 },
      { now, timezone: tz },
    );
    // Log on Sunday (2026-04-12) then correct to 0 -> hasLogs MUST be false
    const sunEntry = await logsRepository.addEntry(
      db,
      { action_id: a2.id, log_date: '2026-04-12', quantity: 1 },
      { now, timezone: tz },
    );
    await logsRepository.addCorrection(
      db,
      {
        action_id: a2.id,
        log_date: '2026-04-12',
        quantity: 0,
        scope: 'day',
        supersedes: [sunEntry.id],
      },
      { now, timezone: tz },
    );
    // Mark Monday (2026-04-13) as rest
    await dayMarksRepository.upsertMark(
      db,
      { day_date: '2026-04-13', kind: 'rest', reason: null },
      { now, timezone: tz },
    );

    const state = await loadAppState(db, { now, todayOverride: today });
    const vm = buildTodayViewModel(state.ctx, '2026-04-15', 'ar');

    expect(vm.weekStripDays).toHaveLength(7);
    expect(vm.weekStripDays.map((d) => d.date)).toEqual([
      '2026-04-11',
      '2026-04-12',
      '2026-04-13',
      '2026-04-14',
      '2026-04-15',
      '2026-04-16',
      '2026-04-17',
    ]);
    expect(vm.weekStripDays.map((d) => d.weekdayIndex)).toEqual([6, 0, 1, 2, 3, 4, 5]);
    expect(vm.weekStripDays.map((d) => d.dayNumber)).toEqual([11, 12, 13, 14, 15, 16, 17]);

    // Logged / zero-corrected / marked flags
    expect(vm.weekStripDays[0]?.hasLogs).toBe(true); // 2026-04-11
    expect(vm.weekStripDays[1]?.hasLogs).toBe(false); // 2026-04-12 corrected to 0
    expect(vm.weekStripDays[2]?.isMarked).toBe(true); // 2026-04-13 rest mark
    expect(vm.weekStripDays[3]?.hasLogs).toBe(false);
    expect(vm.weekStripDays[4]?.isSelected).toBe(true);
    expect(vm.weekStripDays[4]?.isToday).toBe(true);
    expect(vm.weekStripDays[4]?.hasLogs).toBe(true);
    expect(vm.weekStripDays[5]?.isFuture).toBe(true);
    expect(vm.weekStripDays[6]?.isFuture).toBe(true);

    // Summary counts: a1 has 5/10 logged (partial), a2 has 0/1 -> logged=1, done=0, due=2
    expect(vm.todayLoggedCount).toBe(1);
    expect(vm.todayDueCount).toBe(2);
    expect(vm.doneCount).toBe(0);
    expect(vm.availableCount).toBe(2);
    expect(vm.weekEndsOnDate).toBe('2026-04-17');
    expect(vm.weekRangeLabel).toContain(vm.weekRangeStartLabel);
    expect(vm.weekRangeLabel).toContain(vm.weekRangeEndLabel);
    expect(vm.overallConsistencyPct).not.toBeNull();

    // Selecting a past day inside the same week highlights it cleanly while preserving isToday on today
    const pastVm = buildTodayViewModel(state.ctx, '2026-04-11', 'ar');
    expect(pastVm.weekStripDays[0]?.isSelected).toBe(true);
    expect(pastVm.weekStripDays[0]?.isToday).toBe(false);
    expect(pastVm.weekStripDays[4]?.isSelected).toBe(false);
    expect(pastVm.weekStripDays[4]?.isToday).toBe(true);
  });

  it('computes pure Chunk 2 view-models: computeWeeklyPointsPreview, groupedHabits, servingActions, GoalCard linkedActions & paceSummary, Today thisWeekAmountUser (ADR-22)', async () => {
    expect(computeWeeklyPointsPreview(7, 2)).toBe(14);
    expect(computeWeeklyPointsPreview(10, 1.5)).toBe(15);
    expect(computeWeeklyPointsPreview(100, 3)).toBe(300); // uncapped
    expect(computeWeeklyPointsPreview(14, 0)).toBe(0);
    expect(computeWeeklyPointsPreview(-5, 2)).toBe(0);
    expect(computeWeeklyPointsPreview(Number.NaN, 2)).toBe(0);

    const db = createTestDb();
    const tz = 'Africa/Cairo';
    const now = new Date('2026-04-15T10:00:00.000Z');
    const today = '2026-04-15';

    const period = await periodsRepository.create(
      db,
      {
        name: 'فترة الربيع',
        starts_on: '2026-04-01',
        ends_on: '2026-06-30',
      },
      { now, timezone: tz },
    );
    const mainGoal = await goalsRepository.create(
      db,
      {
        name: 'ختم كتاب التفسير',
        period_id: period.id,
        measure_type: 'count',
        unit: 'جزء',
        total_target: 30,
        deadline: '2026-06-30',
      },
      { now, timezone: tz },
    );
    const subGoal = await goalsRepository.create(
      db,
      {
        name: 'حفظ أبيات',
        period_id: period.id,
        measure_type: 'count',
        unit: 'بيت',
        total_target: 100,
      },
      { now, timezone: tz },
    );
    await periodsRepository.setMainGoal(db, period.id, mainGoal.id, {
      now,
      timezone: tz,
    });

    const { action: linkedA } = await actionsRepository.create(
      db,
      {
        goal_id: mainGoal.id,
        name: 'ورد التفسير',
        measure_type: 'count',
        unit: 'جزء',
        recurrence: 'daily',
        starts_on: '2026-04-11',
        weekly_target: 7,
        points_weight: 2,
        input_step: 1,
        sort_order: 0,
      },
      { now, timezone: tz },
    );
    const { action: linkedB } = await actionsRepository.create(
      db,
      {
        goal_id: subGoal.id,
        name: 'حفظ يومي',
        measure_type: 'count',
        unit: 'بيت',
        recurrence: 'daily',
        starts_on: '2026-04-11',
        weekly_target: 14,
        points_weight: 1.5,
        input_step: 2,
        sort_order: 1,
      },
      { now, timezone: tz },
    );
    await actionsRepository.create(
      db,
      {
        goal_id: null,
        name: 'عادة مستقلة',
        measure_type: 'count',
        unit: 'مرة',
        recurrence: 'daily',
        starts_on: '2026-04-11',
        weekly_target: 7,
        points_weight: 1,
        input_step: 1,
        sort_order: 2,
      },
      { now, timezone: tz },
    );

    await logsRepository.addEntry(
      db,
      { action_id: linkedA.id, log_date: '2026-04-12', quantity: 2 },
      { now, timezone: tz },
    );
    await logsRepository.addEntry(
      db,
      { action_id: linkedA.id, log_date: today, quantity: 1 },
      { now, timezone: tz },
    );
    await logsRepository.addEntry(
      db,
      { action_id: linkedB.id, log_date: today, quantity: 4 },
      { now, timezone: tz },
    );

    const state = await loadAppState(db, { now, todayOverride: today });

    // 1. GoalCardVM.linkedActions & paceSummary
    const goalsVm = buildGoalsListViewModel(state.ctx, {
      search: '',
      statusFilter: 'all',
      periodFilter: 'all',
      unitFilter: 'all',
      sortBy: 'manual',
      favoritesOnly: false,
      viewMode: 'all',
    });
    const mainCard = goalsVm.allFilteredActiveGoals.find(
      (c) => c.goal.id === mainGoal.id,
    )!;
    expect(mainCard.linkedActions).toHaveLength(1);
    expect(mainCard.linkedActions[0]).toMatchObject({
      id: linkedA.id,
      name: 'ورد التفسير',
      totalAmount: 3,
      unit: 'جزء',
      measureType: 'count',
    });
    expect(mainCard.linkedActions[0]!.unlinkPreview.currentPct).toBe(10);
    expect(mainCard.linkedActions[0]!.unlinkPreview.afterUnlinkPct).toBe(0);
    expect(mainCard.paceSummary.state).toBe('young');
    expect(mainCard.paceSummary.shouldDisplay).toBe(true);

    // 2. TodayActionVM.thisWeekAmountUser
    const todayVm = buildTodayViewModel(state.ctx, today, 'ar');
    const todayLinkedA = todayVm.dueActions.find(
      (a) => a.action.id === linkedA.id,
    )!;
    expect(todayLinkedA.thisWeekAmountUser).toBe(3);

    // 3. Habits groupedHabits & weeklyPointsPreview
    const habitsVm = buildHabitsListViewModel(state.ctx, {
      search: '',
      filter: 'all',
    });
    expect(habitsVm.groupedHabits.linkedGroups).toHaveLength(2);
    const mainGroup = habitsVm.groupedHabits.linkedGroups.find(
      (g) => g.goalId === mainGoal.id,
    )!;
    expect(mainGroup.goalName).toBe('ختم كتاب التفسير');
    expect(mainGroup.goalPct).toBe(10);
    expect(mainGroup.items.map((i) => i.action.id)).toEqual([linkedA.id]);
    expect(mainGroup.items[0]!.weeklyPointsPreview).toBe(14);
    expect(habitsVm.groupedHabits.standaloneItems).toHaveLength(1);
    expect(habitsVm.groupedHabits.standaloneItems[0]!.action.name).toBe(
      'عادة مستقلة',
    );

    // 4. PeriodDetailVM.servingActions, mainGoalCard & subGoals
    const periodsVm = buildPeriodsViewModel(state.ctx, period.id);
    const sel = periodsVm.selectedPeriod!;
    expect(sel.mainGoalCard?.goal.id).toBe(mainGoal.id);
    expect(sel.subGoals.map((c) => c.goal.id)).toEqual([subGoal.id]);
    expect(sel.servingActions).toHaveLength(2);
    expect(sel.servingActions.map((s) => s.id)).toEqual([linkedA.id, linkedB.id]);
    expect(sel.servingActions[0]).toMatchObject({
      goalId: mainGoal.id,
      goalName: 'ختم كتاب التفسير',
      unit: 'جزء',
      weeklyTargetUser: 7,
      thisWeekAmountUser: 3,
    });
    expect(sel.servingActions[1]).toMatchObject({
      goalId: subGoal.id,
      goalName: 'حفظ أبيات',
      unit: 'بيت',
      weeklyTargetUser: 14,
      thisWeekAmountUser: 4,
    });
  });
});
