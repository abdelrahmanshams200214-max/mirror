import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { Calc } from '@/lib/calc';
import { ensureClosedWeekSnapshots } from '@/lib/data/frozen-snapshots';
import {
  actionsRepository,
  goalsRepository,
  loadAppState,
  logsRepository,
  negativesRepository,
  snapshotsRepository,
} from '@/lib/data/repositories';
import { createMirrorDatabase, type MirrorDatabase } from '@/lib/db/schema';

const openDbs: MirrorDatabase[] = [];

function createTestDb(): MirrorDatabase {
  const db = createMirrorDatabase(`mirror_frozen_test_${crypto.randomUUID()}`);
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

describe('Automatic Frozen Week Snapshots (§7.6, ADR-05 #2, ADR-15 #1)', () => {
  it('freezes closed past weeks across all 3 snapshot tables, preserves immunity to later edits, leaves open week untouched, and is idempotent', async () => {
    const db = createTestDb();
    const tz = 'Africa/Cairo';
    // Closed past week: Saturday 2026-04-04 .. Friday 2026-04-10
    // Open current week: Saturday 2026-04-11 .. Friday 2026-04-17 (today = Wed 2026-04-15)
    const closedWs = '2026-04-04';
    const openWs = '2026-04-11';
    const today = '2026-04-15';
    const pastNow = new Date('2026-04-04T09:00:00.000Z');
    const todayNow = new Date('2026-04-15T10:00:00.000Z');

    await snapshotsRepository.ensureProfile(
      db,
      { locale: 'ar', timezone: tz, week_start: 6, rest_weekday: 5 },
      { now: pastNow },
    );

    const goal = await goalsRepository.create(
      db,
      {
        name: 'هدف القراءة',
        measure_type: 'count',
        unit: 'صفحة',
        total_target: 300,
      },
      { now: pastNow, timezone: tz },
    );

    const { action } = await actionsRepository.create(
      db,
      {
        name: 'قراءة يومية',
        goal_id: goal.id,
        measure_type: 'count',
        unit: 'صفحة',
        recurrence: 'daily',
        weekly_target: 70,
        points_weight: 2,
        starts_on: closedWs,
      },
      { now: pastNow, timezone: tz },
    );

    // Log 60 pages during closed week (Fri 2026-04-10 is rest day -> 6 available of 7 expected)
    await logsRepository.addEntry(
      db,
      {
        action_id: action.id,
        log_date: '2026-04-05',
        quantity: 60,
      },
      { now: new Date('2026-04-05T10:00:00.000Z'), timezone: tz },
    );

    // Create negative habit & record occurrence in closed week (weight 5)
    const negHabit = await negativesRepository.createHabit(
      db,
      { name: 'تشتّت مسائي', weight: 5 },
      { now: pastNow, timezone: tz },
    );
    await negativesRepository.upsertOccurrence(
      db,
      {
        negative_id: negHabit.id,
        log_date: '2026-04-06',
        occurred: true,
        weight_applied: 5,
        reason: 'fatigue',
      },
      { now: new Date('2026-04-06T10:00:00.000Z'), timezone: tz },
    );

    // Log activity in open week too
    await logsRepository.addEntry(
      db,
      {
        action_id: action.id,
        log_date: today,
        quantity: 10,
      },
      { now: todayNow, timezone: tz },
    );

    // 1. Freeze closed week as of Wednesday 2026-04-15
    const beforeFreeze = await loadAppState(db, {
      now: todayNow,
      todayOverride: today,
    });
    const expectedBeforeScore = Calc.points.score(beforeFreeze.ctx, closedWs);
    const freeze1 = await ensureClosedWeekSnapshots(db, beforeFreeze.ctx, {
      now: todayNow,
      timezone: tz,
    });

    expect(freeze1.frozenWeeks).toEqual([closedWs]);
    expect(freeze1.createdWeekTargets).toBe(1);
    expect(freeze1.createdWeekSnapshots).toBe(1);
    expect(freeze1.createdGoalWeekSnapshots).toBe(1);

    const wtRows = await db.week_targets.toArray();
    const wsRows = await db.week_snapshots.toArray();
    const gwsRows = await db.goal_week_snapshots.toArray();

    expect(wtRows).toHaveLength(1);
    expect(wtRows[0]?.week_start).toBe(closedWs);
    expect(wtRows[0]?.action_id).toBe(action.id);
    expect(wtRows[0]?.expected_days).toBe(7);
    expect(wtRows[0]?.available_days).toBe(6);
    expect(wtRows[0]?.original_target).toBe(70);
    expect(wtRows[0]?.adjusted_target).toBe(60);
    expect(wtRows[0]?.weight_snapshot).toBe(2);
    expect(wtRows[0]?.required_points).toBe(120);

    expect(wsRows).toHaveLength(1);
    expect(wsRows[0]?.week_start).toBe(closedWs);
    expect(wsRows[0]?.reason).toBe('close');
    expect(wsRows[0]?.deduction).toBe(5);
    expect(wsRows[0]?.negatives).toEqual({
      [negHabit.id]: { weight: 5 },
    });

    expect(gwsRows).toHaveLength(1);
    expect(gwsRows[0]?.week_start).toBe(closedWs);
    expect(gwsRows[0]?.goal_id).toBe(goal.id);
    expect(gwsRows[0]?.total_target).toBe(300);

    // Verify open current week is NEVER prematurely frozen
    expect(wsRows.some((r) => r.week_start === openWs)).toBe(false);
    expect(wtRows.some((r) => r.week_start === openWs)).toBe(false);
    expect(gwsRows.some((r) => r.week_start === openWs)).toBe(false);

    // 2. Subsequent edits to action target, weight, and goal total_target MUST NOT alter closed week numbers
    await actionsRepository.upsertTarget(
      db,
      {
        action_id: action.id,
        weekly_target: 140,
        points_weight: 5,
        effective_from: closedWs,
      },
      { now: todayNow, timezone: tz },
    );
    await goalsRepository.updateDetails(
      db,
      goal.id,
      { total_target: 600 },
      { now: todayNow, timezone: tz },
    );

    const afterEdits = await loadAppState(db, {
      now: todayNow,
      todayOverride: today,
    });
    const closedScoreAfter = Calc.points.score(afterEdits.ctx, closedWs);
    const closedPctAfter = Calc.points.pct(afterEdits.ctx, closedWs);
    const closedGoalTotalAfter = Calc.snap.goalTotal(
      afterEdits.ctx,
      afterEdits.ctx.goals.find((g) => g.id === goal.id)!,
      closedWs,
    );

    expect(closedScoreAfter).toEqual(expectedBeforeScore);
    expect(closedScoreAfter.earned).toBe(120);
    expect(closedScoreAfter.deduction).toBe(5);
    expect(closedScoreAfter.net).toBe(115);
    expect(closedScoreAfter.target).toBe(120);
    expect(closedPctAfter).toBe(96);
    expect(closedGoalTotalAfter).toBe(300);

    // Open week reflects the new live target and weight
    expect(Calc.snap.target(afterEdits.ctx, action.id, openWs)).toBe(140);
    expect(Calc.snap.weight(afterEdits.ctx, action.id, openWs)).toBe(5);

    // 3. Re-running ensureClosedWeekSnapshots is 100% idempotent (zero duplicates, zero overwrites)
    const originalWtId = wtRows[0]!.id;
    const originalWsId = wsRows[0]!.id;
    const originalGwsId = gwsRows[0]!.id;

    const freeze2 = await ensureClosedWeekSnapshots(db, afterEdits.ctx, {
      now: new Date('2026-04-16T10:00:00.000Z'),
      timezone: tz,
    });

    expect(freeze2.frozenWeeks).toEqual([]);
    expect(freeze2.createdWeekTargets).toBe(0);
    expect(freeze2.createdWeekSnapshots).toBe(0);
    expect(freeze2.createdGoalWeekSnapshots).toBe(0);

    const wtAfter = await db.week_targets.toArray();
    const wsAfter = await db.week_snapshots.toArray();
    const gwsAfter = await db.goal_week_snapshots.toArray();
    expect(wtAfter).toHaveLength(1);
    expect(wsAfter).toHaveLength(1);
    expect(gwsAfter).toHaveLength(1);
    expect(wtAfter[0]?.id).toBe(originalWtId);
    expect(wtAfter[0]?.original_target).toBe(70);
    expect(wsAfter[0]?.id).toBe(originalWsId);
    expect(gwsAfter[0]?.id).toBe(originalGwsId);
    expect(gwsAfter[0]?.total_target).toBe(300);
  });

  it('does not freeze anything when all data lives inside the open current week', async () => {
    const db = createTestDb();
    const tz = 'Africa/Cairo';
    const today = '2026-04-15';
    const now = new Date('2026-04-15T09:00:00.000Z');

    await snapshotsRepository.ensureProfile(
      db,
      { locale: 'ar', timezone: tz, week_start: 6 },
      { now },
    );
    await actionsRepository.create(
      db,
      {
        name: 'مشي',
        measure_type: 'count',
        unit: 'دقيقة',
        recurrence: 'daily',
        weekly_target: 140,
        points_weight: 1,
        starts_on: '2026-04-12',
      },
      { now, timezone: tz },
    );

    const state = await loadAppState(db, { now, todayOverride: today });
    const res = await ensureClosedWeekSnapshots(db, state.ctx, {
      now,
      timezone: tz,
    });

    expect(res.frozenWeeks).toEqual([]);
    expect(await db.week_targets.count()).toBe(0);
    expect(await db.week_snapshots.count()).toBe(0);
    expect(await db.goal_week_snapshots.count()).toBe(0);
  });
});
