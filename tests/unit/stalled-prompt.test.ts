import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { Calc } from '@/lib/calc';
import {
  actionAdjustmentsRepository,
  actionsRepository,
  loadAppState,
  logsRepository,
} from '@/lib/data/repositories';
import { buildTodayViewModel } from '@/lib/data/view-models';
import { listAllOutbox } from '@/lib/db/outbox';
import { createMirrorDatabase, type MirrorDatabase } from '@/lib/db/schema';
import type { ActionRow } from '@/lib/supabase/types';

const openDbs: MirrorDatabase[] = [];

function createTestDb(): MirrorDatabase {
  const db = createMirrorDatabase(`mirror_stalled_test_${crypto.randomUUID()}`);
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

// Sunday 2027-01-03 (DEFAULT_WEEK_START = 6 / Saturday; current week starts 2027-01-02;
// 3 completed weeks are: 2026-12-26, 2026-12-19, 2026-12-12).
const TODAY_ISO = '2027-01-03' as const;
const NOW = new Date('2027-01-03T10:00:00.000Z');
const TZ = 'UTC';

async function seedStalledAction(
  db: MirrorDatabase,
  overrides: Partial<{
    name: string;
    measure_type: ActionRow['measure_type'];
    unit: string;
    unit_key: string | null;
    weekly_target: number;
    points_weight: number;
    input_step: number;
    starts_on: '2026-12-01' | '2026-12-12' | '2026-12-15' | '2027-01-01';
    recurrence: ActionRow['recurrence'];
    days_of_week: number[] | null;
    times_per_week: number | null;
    interval_days: number | null;
    interval_anchor: '2026-12-01' | null;
  }> = {},
): Promise<ActionRow> {
  const res = await actionsRepository.create(
    db,
    {
      name: overrides.name ?? 'Daily Reading',
      measure_type: overrides.measure_type ?? 'count',
      unit: overrides.unit ?? 'صفحة',
      unit_key: overrides.unit_key === undefined ? 'u_page' : overrides.unit_key,
      weekly_target: overrides.weekly_target ?? 70,
      points_weight: overrides.points_weight ?? 2,
      input_step: overrides.input_step ?? 10,
      starts_on: overrides.starts_on ?? '2026-12-01',
      recurrence: overrides.recurrence ?? 'daily',
      days_of_week: overrides.days_of_week ?? null,
      times_per_week: overrides.times_per_week ?? null,
      interval_days: overrides.interval_days ?? null,
      interval_anchor: overrides.interval_anchor ?? null,
    },
    { now: NOW, timezone: TZ },
  );
  return res.action;
}

describe('Struggling habit prompt repository & ViewModel (§8.3)', () => {
  it('handles target_down for count actions, preserves prior target rows, reuses same-day row, and enforces causal outbox order', async () => {
    const db = createTestDb();
    const action = await seedStalledAction(db, { weekly_target: 70, points_weight: 3 });

    // Log < 50% (< 35) in all 3 completed weeks
    await logsRepository.addEntry(
      db,
      { action_id: action.id, log_date: '2026-12-14', quantity: 20 },
      { now: NOW, timezone: TZ },
    );
    await logsRepository.addEntry(
      db,
      { action_id: action.id, log_date: '2026-12-21', quantity: 10 },
      { now: NOW, timezone: TZ },
    );
    await logsRepository.addEntry(
      db,
      { action_id: action.id, log_date: '2026-12-28', quantity: 30 },
      { now: NOW, timezone: TZ },
    );

    const beforeState = await loadAppState(db, { now: NOW, todayOverride: TODAY_ISO });
    expect(Calc.stalled.isStalled(beforeState.ctx, action)).toBe(true);

    const beforeVm = buildTodayViewModel(beforeState.ctx, TODAY_ISO, 'ar');
    const beforeItem = beforeVm.dueActions.find((item) => item.action.id === action.id);
    expect(beforeItem?.stalled.isStalled).toBe(true);
    expect(beforeItem?.suggestedHalfTargetUser).toBe(35);

    const outboxBefore = (await listAllOutbox(db)).length;

    const firstResult = await actionAdjustmentsRepository.applyStrugglingAdjustment(
      db,
      { kind: 'target_down', actionId: action.id, newWeeklyTargetCanonical: 35 },
      { now: NOW, timezone: TZ },
    );

    expect(firstResult.action.stalled_ack_on).toBe(TODAY_ISO);
    expect(firstResult.target).not.toBeNull();
    expect(firstResult.target?.effective_from).toBe(TODAY_ISO);
    expect(firstResult.target?.weekly_target).toBe(35);
    expect(firstResult.target?.points_weight).toBe(3);
    expect(firstResult.adjustment.kind).toBe('target_down');
    expect(firstResult.adjustment.source).toBe('struggling_prompt');
    expect(firstResult.adjustment.old_value).toEqual({ weekly_target: 70 });
    expect(firstResult.adjustment.new_value).toEqual({ weekly_target: 35 });

    // Strict causal outbox order: actions -> action_targets -> action_adjustments
    const outboxAfterFirst = (await listAllOutbox(db)).slice(outboxBefore);
    expect(outboxAfterFirst.map((e) => e.table)).toEqual([
      'actions',
      'action_targets',
      'action_adjustments',
    ]);
    expect(outboxAfterFirst[0]!.seq!).toBeLessThan(outboxAfterFirst[1]!.seq!);
    expect(outboxAfterFirst[1]!.seq!).toBeLessThan(outboxAfterFirst[2]!.seq!);

    // Prior historical target row preserved alongside today's new row
    const allTargets = (
      await db.action_targets.where('action_id').equals(action.id).toArray()
    ).sort((a, b) => a.effective_from.localeCompare(b.effective_from));
    expect(allTargets).toHaveLength(2);
    expect(allTargets[0]?.effective_from).toBe('2026-12-01');
    expect(allTargets[0]?.weekly_target).toBe(70);
    expect(allTargets[1]?.effective_from).toBe(TODAY_ISO);
    expect(allTargets[1]?.weekly_target).toBe(35);

    // Silence permanently via Calc.stalled.isStalled
    const afterState = await loadAppState(db, { now: NOW, todayOverride: TODAY_ISO });
    const reloadedAction = afterState.ctx.actions.find((a) => a.id === action.id)!;
    expect(Calc.stalled.isStalled(afterState.ctx, reloadedAction)).toBe(false);
    expect(afterState.actionAdjustments).toHaveLength(1);
    expect(afterState.actionAdjustments[0]?.id).toBe(firstResult.adjustment.id);

    // Calling target_down again on the same day reuses same-day action_targets row id
    const secondResult = await actionAdjustmentsRepository.applyStrugglingAdjustment(
      db,
      { kind: 'target_down', actionId: action.id, newWeeklyTargetCanonical: 28 },
      { now: new Date('2027-01-03T11:00:00.000Z'), timezone: TZ },
    );
    expect(secondResult.target?.id).toBe(firstResult.target?.id);
    expect(secondResult.adjustment.old_value).toEqual({ weekly_target: 35 });
    expect(secondResult.adjustment.new_value).toEqual({ weekly_target: 28 });

    const targetsAfterReuse = await db.action_targets
      .where('action_id')
      .equals(action.id)
      .toArray();
    expect(targetsAfterReuse).toHaveLength(2);

    const listed = await actionAdjustmentsRepository.listByAction(db, action.id);
    expect(listed).toHaveLength(2);
    expect(listed[0]?.id).toBe(secondResult.adjustment.id);
    expect(await actionAdjustmentsRepository.listAll(db)).toHaveLength(2);
  });

  it('handles target_down and suggestedHalfTargetUser cleanly for duration hours and minutes', async () => {
    const db = createTestDb();
    const hourAction = await seedStalledAction(db, {
      name: 'Study Hours',
      measure_type: 'duration',
      unit: 'ساعة',
      unit_key: 'u_hour',
      weekly_target: 18000, // 5 hours
      input_step: 1800,
    });
    const minAction = await seedStalledAction(db, {
      name: 'Walk Minutes',
      measure_type: 'duration',
      unit: 'دقيقة',
      unit_key: 'u_minute',
      weekly_target: 2100, // 35 minutes
      input_step: 300,
    });
    const tinyAction = await seedStalledAction(db, {
      name: 'Tiny Target',
      measure_type: 'count',
      unit: 'مرة',
      unit_key: 'u_time',
      weekly_target: 0.005,
      input_step: 0.001,
    });

    const state = await loadAppState(db, { now: NOW, todayOverride: TODAY_ISO });
    const vm = buildTodayViewModel(state.ctx, TODAY_ISO, 'en');

    const hourItem = vm.dueActions.find((i) => i.action.id === hourAction.id)!;
    const minItem = vm.dueActions.find((i) => i.action.id === minAction.id)!;
    const tinyItem = vm.dueActions.find((i) => i.action.id === tinyAction.id)!;

    expect(hourItem.stalled.isStalled).toBe(true);
    expect(hourItem.suggestedHalfTargetUser).toBe(2.5);

    expect(minItem.stalled.isStalled).toBe(true);
    expect(minItem.suggestedHalfTargetUser).toBe(17.5);

    expect(tinyItem.stalled.isStalled).toBe(true);
    expect(tinyItem.suggestedHalfTargetUser).toBe(0.01);

    // Save lowered hour target in canonical seconds (2.5h = 9000s)
    const hourAdj = await actionAdjustmentsRepository.applyStrugglingAdjustment(
      db,
      {
        kind: 'target_down',
        actionId: hourAction.id,
        newWeeklyTargetCanonical: 9000,
      },
      { now: NOW, timezone: TZ },
    );
    expect(hourAdj.target?.weekly_target).toBe(9000);
    expect(hourAdj.adjustment.old_value).toEqual({ weekly_target: 18000 });
    expect(hourAdj.adjustment.new_value).toEqual({ weekly_target: 9000 });

    // Save lowered minute target in canonical seconds (17.5m = 1050s)
    const minAdj = await actionAdjustmentsRepository.applyStrugglingAdjustment(
      db,
      {
        kind: 'target_down',
        actionId: minAction.id,
        newWeeklyTargetCanonical: 1050,
      },
      { now: NOW, timezone: TZ },
    );
    expect(minAdj.target?.weekly_target).toBe(1050);

    // Reject zero, negative, and tiny values rounding to 0
    await expect(
      actionAdjustmentsRepository.applyStrugglingAdjustment(
        db,
        { kind: 'target_down', actionId: tinyAction.id, newWeeklyTargetCanonical: 0 },
        { now: NOW, timezone: TZ },
      ),
    ).rejects.toThrow();
    await expect(
      actionAdjustmentsRepository.applyStrugglingAdjustment(
        db,
        { kind: 'target_down', actionId: tinyAction.id, newWeeklyTargetCanonical: -4 },
        { now: NOW, timezone: TZ },
      ),
    ).rejects.toThrow();
    await expect(
      actionAdjustmentsRepository.applyStrugglingAdjustment(
        db,
        { kind: 'target_down', actionId: tinyAction.id, newWeeklyTargetCanonical: 0.00001 },
        { now: NOW, timezone: TZ },
      ),
    ).rejects.toThrow();
  });

  it('handles pause (with future date and indefinite) and rejects past dates', async () => {
    const db = createTestDb();
    const dated = await seedStalledAction(db, { name: 'Pause Dated' });
    const indefinite = await seedStalledAction(db, { name: 'Pause Indefinite' });

    await expect(
      actionAdjustmentsRepository.applyStrugglingAdjustment(
        db,
        { kind: 'pause', actionId: dated.id, pausedUntil: '2027-01-02' },
        { now: NOW, timezone: TZ },
      ),
    ).rejects.toThrow('paused_until_in_past');

    const outboxBefore = (await listAllOutbox(db)).length;
    const datedRes = await actionAdjustmentsRepository.applyStrugglingAdjustment(
      db,
      { kind: 'pause', actionId: dated.id, pausedUntil: '2027-01-20' },
      { now: NOW, timezone: TZ },
    );
    expect(datedRes.action.is_paused).toBe(true);
    expect(datedRes.action.paused_until).toBe('2027-01-20');
    expect(datedRes.action.stalled_ack_on).toBe(TODAY_ISO);
    expect(datedRes.target).toBeNull();
    expect(datedRes.adjustment.old_value).toEqual({
      is_paused: false,
      paused_until: null,
    });
    expect(datedRes.adjustment.new_value).toEqual({
      is_paused: true,
      paused_until: '2027-01-20',
    });
    expect(datedRes.adjustment.source).toBe('struggling_prompt');

    const outboxPause = (await listAllOutbox(db)).slice(outboxBefore);
    expect(outboxPause.map((e) => e.table)).toEqual([
      'actions',
      'action_adjustments',
    ]);
    expect(outboxPause[0]!.seq!).toBeLessThan(outboxPause[1]!.seq!);

    const indefRes = await actionAdjustmentsRepository.applyStrugglingAdjustment(
      db,
      { kind: 'pause', actionId: indefinite.id, pausedUntil: null },
      { now: NOW, timezone: TZ },
    );
    expect(indefRes.action.is_paused).toBe(true);
    expect(indefRes.action.paused_until).toBeNull();
    expect(indefRes.action.stalled_ack_on).toBe(TODAY_ISO);

    const state = await loadAppState(db, { now: NOW, todayOverride: TODAY_ISO });
    for (const id of [dated.id, indefinite.id]) {
      const reloaded = state.ctx.actions.find((a) => a.id === id)!;
      expect(Calc.stalled.isStalled(state.ctx, reloaded)).toBe(false);
    }
  });

  it('handles move across all 4 recurrence types, strictly clearing unused SQL constraint columns', async () => {
    const db = createTestDb();
    const action = await seedStalledAction(db, {
      recurrence: 'daily',
    });

    // Reject invalid recurrence payloads cleanly without mutating action
    await expect(
      actionAdjustmentsRepository.applyStrugglingAdjustment(
        db,
        { kind: 'move', actionId: action.id, recurrence: 'specific_days', daysOfWeek: [] },
        { now: NOW, timezone: TZ },
      ),
    ).rejects.toThrow();
    await expect(
      actionAdjustmentsRepository.applyStrugglingAdjustment(
        db,
        { kind: 'move', actionId: action.id, recurrence: 'weekly_count', timesPerWeek: 8 },
        { now: NOW, timezone: TZ },
      ),
    ).rejects.toThrow();
    await expect(
      actionAdjustmentsRepository.applyStrugglingAdjustment(
        db,
        { kind: 'move', actionId: action.id, recurrence: 'interval_days', intervalDays: 1 },
        { now: NOW, timezone: TZ },
      ),
    ).rejects.toThrow();
    expect((await actionsRepository.getById(db, action.id))?.stalled_ack_on).toBeNull();

    // 1. Move daily -> specific_days (deduplicates & sorts)
    const outboxBefore = (await listAllOutbox(db)).length;
    const specRes = await actionAdjustmentsRepository.applyStrugglingAdjustment(
      db,
      {
        kind: 'move',
        actionId: action.id,
        recurrence: 'specific_days',
        daysOfWeek: [4, 0, 2, 0],
      },
      { now: NOW, timezone: TZ },
    );
    expect(specRes.action.recurrence).toBe('specific_days');
    expect(specRes.action.days_of_week).toEqual([0, 2, 4]);
    expect(specRes.action.times_per_week).toBeNull();
    expect(specRes.action.interval_days).toBeNull();
    expect(specRes.action.interval_anchor).toBeNull();
    expect(specRes.action.stalled_ack_on).toBe(TODAY_ISO);
    expect(specRes.adjustment.old_value).toEqual({
      recurrence: 'daily',
      days_of_week: null,
      times_per_week: null,
      interval_days: null,
      interval_anchor: null,
    });
    expect(specRes.adjustment.new_value).toEqual({
      recurrence: 'specific_days',
      days_of_week: [0, 2, 4],
      times_per_week: null,
      interval_days: null,
      interval_anchor: null,
    });
    const outboxMove = (await listAllOutbox(db)).slice(outboxBefore);
    expect(outboxMove.map((e) => e.table)).toEqual([
      'actions',
      'action_adjustments',
    ]);
    expect(outboxMove[0]!.seq!).toBeLessThan(outboxMove[1]!.seq!);

    // 2. Move specific_days -> weekly_count
    const wcRes = await actionAdjustmentsRepository.applyStrugglingAdjustment(
      db,
      { kind: 'move', actionId: action.id, recurrence: 'weekly_count', timesPerWeek: 3 },
      { now: NOW, timezone: TZ },
    );
    expect(wcRes.action.recurrence).toBe('weekly_count');
    expect(wcRes.action.times_per_week).toBe(3);
    expect(wcRes.action.days_of_week).toBeNull();
    expect(wcRes.action.interval_days).toBeNull();
    expect(wcRes.action.interval_anchor).toBeNull();

    // 3. Move weekly_count -> interval_days (anchor defaults to today)
    const intRes = await actionAdjustmentsRepository.applyStrugglingAdjustment(
      db,
      { kind: 'move', actionId: action.id, recurrence: 'interval_days', intervalDays: 3 },
      { now: NOW, timezone: TZ },
    );
    expect(intRes.action.recurrence).toBe('interval_days');
    expect(intRes.action.interval_days).toBe(3);
    expect(intRes.action.interval_anchor).toBe(TODAY_ISO);
    expect(intRes.action.days_of_week).toBeNull();
    expect(intRes.action.times_per_week).toBeNull();

    // 4. Move interval_days -> daily (clears all params)
    const dailyRes = await actionAdjustmentsRepository.applyStrugglingAdjustment(
      db,
      { kind: 'move', actionId: action.id, recurrence: 'daily' },
      { now: NOW, timezone: TZ },
    );
    expect(dailyRes.action.recurrence).toBe('daily');
    expect(dailyRes.action.days_of_week).toBeNull();
    expect(dailyRes.action.times_per_week).toBeNull();
    expect(dailyRes.action.interval_days).toBeNull();
    expect(dailyRes.action.interval_anchor).toBeNull();

    const state = await loadAppState(db, { now: NOW, todayOverride: TODAY_ISO });
    expect(
      Calc.stalled.isStalled(
        state.ctx,
        state.ctx.actions.find((a) => a.id === action.id)!,
      ),
    ).toBe(false);
  });

  it('handles dismiss permanently and rejects missing or soft-deleted actions', async () => {
    const db = createTestDb();
    const action = await seedStalledAction(db, { name: 'Dismiss Me' });
    const deleted = await seedStalledAction(db, { name: 'Deleted Action' });
    await actionsRepository.softDelete(db, deleted.id, { now: NOW, timezone: TZ });

    const outboxBefore = (await listAllOutbox(db)).length;
    const dismissRes = await actionAdjustmentsRepository.applyStrugglingAdjustment(
      db,
      { kind: 'dismiss', actionId: action.id },
      { now: NOW, timezone: TZ },
    );

    expect(dismissRes.action.stalled_ack_on).toBe(TODAY_ISO);
    expect(dismissRes.target).toBeNull();
    expect(dismissRes.adjustment.kind).toBe('dismiss');
    expect(dismissRes.adjustment.source).toBe('struggling_prompt');
    expect(dismissRes.adjustment.old_value).toEqual({ stalled_ack_on: null });
    expect(dismissRes.adjustment.new_value).toEqual({ stalled_ack_on: TODAY_ISO });

    const outboxDismiss = (await listAllOutbox(db)).slice(outboxBefore);
    expect(outboxDismiss.map((e) => e.table)).toEqual([
      'actions',
      'action_adjustments',
    ]);
    expect(outboxDismiss[0]!.seq!).toBeLessThan(outboxDismiss[1]!.seq!);

    const state = await loadAppState(db, { now: NOW, todayOverride: TODAY_ISO });
    expect(
      Calc.stalled.isStalled(
        state.ctx,
        state.ctx.actions.find((a) => a.id === action.id)!,
      ),
    ).toBe(false);

    // Reject missing and soft-deleted actions
    await expect(
      actionAdjustmentsRepository.applyStrugglingAdjustment(
        db,
        { kind: 'dismiss', actionId: crypto.randomUUID() },
        { now: NOW, timezone: TZ },
      ),
    ).rejects.toThrow('action_not_found');

    await expect(
      actionAdjustmentsRepository.applyStrugglingAdjustment(
        db,
        { kind: 'dismiss', actionId: deleted.id },
        { now: NOW, timezone: TZ },
      ),
    ).rejects.toThrow('action_not_found');
  });

  it('exposes stalled only on today for eligible actions and hides on past dates or new/mid-week actions', async () => {
    const db = createTestDb();
    const eligible = await seedStalledAction(db, {
      name: 'Eligible',
      starts_on: '2026-12-12', // Exact Saturday start of 3rd completed week
      weekly_target: 40,
    });
    const midWeek = await seedStalledAction(db, {
      name: 'Mid Week',
      starts_on: '2026-12-15', // Created mid-week of 3rd completed week
      weekly_target: 40,
    });
    const brandNew = await seedStalledAction(db, {
      name: 'Brand New',
      starts_on: '2027-01-01',
      weekly_target: 40,
    });

    const state = await loadAppState(db, { now: NOW, todayOverride: TODAY_ISO });
    const todayVm = buildTodayViewModel(state.ctx, TODAY_ISO, 'ar');

    expect(
      todayVm.dueActions.find((i) => i.action.id === eligible.id)?.stalled
        .isStalled,
    ).toBe(true);
    expect(
      todayVm.dueActions.find((i) => i.action.id === eligible.id)
        ?.suggestedHalfTargetUser,
    ).toBe(20);
    expect(
      todayVm.dueActions.find((i) => i.action.id === midWeek.id)?.stalled
        .isStalled,
    ).toBe(false);
    expect(
      todayVm.dueActions.find((i) => i.action.id === brandNew.id)?.stalled
        .isStalled,
    ).toBe(false);

    // On past dates, stalled prompt must remain hidden
    const pastVm = buildTodayViewModel(state.ctx, '2027-01-02', 'ar');
    const pastEligible = pastVm.dueActions.find(
      (i) => i.action.id === eligible.id,
    )!;
    expect(pastEligible.stalled.isStalled).toBe(false);
    expect(pastEligible.suggestedHalfTargetUser).toBe(0);
  });
});
