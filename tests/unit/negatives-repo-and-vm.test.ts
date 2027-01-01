import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { Calc } from '@/lib/calc';
import {
  buildManageNegativesViewModel,
  buildTodayNegativesViewModel,
} from '@/lib/data/negatives-view-models';
import {
  actionsRepository,
  goalsRepository,
  loadCalcContext,
  logsRepository,
  negativesRepository,
} from '@/lib/data/repositories';
import { listPendingOutbox } from '@/lib/db/outbox';
import { createMirrorDatabase, type MirrorDatabase } from '@/lib/db/schema';
import type { NegativeReason } from '@/lib/supabase/types';

const openDbs: MirrorDatabase[] = [];

function createTestDb(): MirrorDatabase {
  const db = createMirrorDatabase(`mirror_neg_test_${crypto.randomUUID()}`);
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

describe('Negatives repository & view models (§12, ADR-07 #6)', () => {
  const tz = 'Africa/Cairo';
  const day1 = new Date('2026-04-06T10:00:00.000Z'); // Monday
  const day2 = new Date('2026-04-13T10:00:00.000Z'); // Next Monday (+7 days)
  const day3 = new Date('2026-04-14T10:00:00.000Z'); // Next Tuesday

  it('normalizes Arabic numerals on weight, rejects 0 / >10 / empty name', async () => {
    const db = createTestDb();

    const habit = await negativesRepository.createHabit(
      db,
      { name: 'تصفح متكرر', weight: '٢٫٥', sort_order: 0 },
      { now: day1, timezone: tz },
    );
    expect(habit.weight).toBe(2.5);
    expect(habit.status).toBe('active');

    await expect(
      negativesRepository.createHabit(
        db,
        { name: 'وزن صفر', weight: 0 },
        { now: day1, timezone: tz },
      ),
    ).rejects.toThrow();

    await expect(
      negativesRepository.createHabit(
        db,
        { name: 'وزن مفرط', weight: 10.5 },
        { now: day1, timezone: tz },
      ),
    ).rejects.toThrow();

    await expect(
      negativesRepository.createHabit(
        db,
        { name: '   ', weight: 1 },
        { now: day1, timezone: tz },
      ),
    ).rejects.toThrow();
  });

  it('updateHabit NEVER mutates historical weight_applied on past negative_occurrences (§12.2, §12.9)', async () => {
    const db = createTestDb();

    const habit = await negativesRepository.createHabit(
      db,
      { name: 'إلغاء جلسة', weight: 2 },
      { now: day1, timezone: tz },
    );

    const occPast = await negativesRepository.upsertOccurrence(
      db,
      {
        negative_id: habit.id,
        log_date: '2026-04-06',
        occurred: true,
        weight_applied: 2,
        reason: 'busy',
        note: 'ملاحظة قديمة',
      },
      { now: day1, timezone: tz },
    );

    // Update habit weight to 5 on day2
    const updated = await negativesRepository.updateHabit(
      db,
      habit.id,
      { name: 'إلغاء جلسة دراسية', weight: '٥' },
      { now: day2, timezone: tz },
    );
    expect(updated?.name).toBe('إلغاء جلسة دراسية');
    expect(updated?.weight).toBe(5);

    // Historical occurrence MUST keep weight_applied = 2
    const reloadedPast = await db.negative_occurrences.get(occPast.id);
    expect(reloadedPast?.weight_applied).toBe(2);
    expect(reloadedPast?.reason).toBe('busy');
    expect(reloadedPast?.note).toBe('ملاحظة قديمة');

    // New occurrence uses new weight 5
    await negativesRepository.upsertOccurrence(
      db,
      {
        negative_id: habit.id,
        log_date: '2026-04-13',
        occurred: true,
        weight_applied: 5,
        reason: 'fatigue',
      },
      { now: day2, timezone: tz },
    );

    const ctx = await loadCalcContext(db, { now: day3, timezone: tz } as never);
    // Week containing 2026-04-06 (week start Saturday 2026-04-04) has deduction 2
    expect(Calc.negatives.weekDeduction(ctx, '2026-04-04')).toBe(2);
    // Week containing 2026-04-13 (week start Saturday 2026-04-11) has deduction 5
    expect(Calc.negatives.weekDeduction(ctx, '2026-04-11')).toBe(5);
  });

  it('enforces archive-only guard when history exists and allows delete when 0 live occurrences (§12.9)', async () => {
    const db = createTestDb();

    const habitNoHistory = await negativesRepository.createHabit(
      db,
      { name: 'عادة بلا سجل', weight: 1 },
      { now: day1, timezone: tz },
    );
    expect(await negativesRepository.hasOccurrences(db, habitNoHistory.id)).toBe(false);

    const deleted = await negativesRepository.softDeleteHabit(
      db,
      habitNoHistory.id,
      { now: day1, timezone: tz },
    );
    expect(deleted?.deleted_at).not.toBeNull();

    const habitWithHistory = await negativesRepository.createHabit(
      db,
      { name: 'عادة لها سجل', weight: 1.5 },
      { now: day1, timezone: tz },
    );
    const occ = await negativesRepository.upsertOccurrence(
      db,
      {
        negative_id: habitWithHistory.id,
        log_date: '2026-04-06',
        occurred: false,
        weight_applied: 1.5,
      },
      { now: day1, timezone: tz },
    );

    expect(await negativesRepository.hasOccurrences(db, habitWithHistory.id)).toBe(true);
    await expect(
      negativesRepository.softDeleteHabit(db, habitWithHistory.id, {
        now: day1,
        timezone: tz,
      }),
    ).rejects.toThrow('negative_habit_has_occurrences');

    // Archive and unarchive both work cleanly
    const archived = await negativesRepository.archiveHabit(db, habitWithHistory.id, {
      now: day2,
      timezone: tz,
    });
    expect(archived?.status).toBe('archived');
    const restored = await negativesRepository.unarchiveHabit(db, habitWithHistory.id, {
      now: day3,
      timezone: tz,
    });
    expect(restored?.status).toBe('active');

    // Soft-deleting the only occurrence restores hasOccurrences -> false
    await negativesRepository.softDeleteOccurrence(db, occ.id, {
      now: day3,
      timezone: tz,
    });
    expect(await negativesRepository.hasOccurrences(db, habitWithHistory.id)).toBe(false);
    const deletedAfterUndo = await negativesRepository.softDeleteHabit(
      db,
      habitWithHistory.id,
      { now: day3, timezone: tz },
    );
    expect(deletedAfterUndo?.deleted_at).not.toBeNull();
  });

  it('reorders negative habits atomically and emits outbox rows', async () => {
    const db = createTestDb();
    const h1 = await negativesRepository.createHabit(
      db,
      { name: 'الأولى', weight: 1, sort_order: 0 },
      { now: day1, timezone: tz },
    );
    const h2 = await negativesRepository.createHabit(
      db,
      { name: 'الثانية', weight: 1, sort_order: 1 },
      { now: day1, timezone: tz },
    );
    const h3 = await negativesRepository.createHabit(
      db,
      { name: 'الثالثة', weight: 1, sort_order: 2 },
      { now: day1, timezone: tz },
    );

    const beforeCount = (await listPendingOutbox(db)).length;
    await negativesRepository.reorderHabits(db, [h3.id, h1.id, h2.id], {
      now: day2,
      timezone: tz,
    });
    const afterCount = (await listPendingOutbox(db)).length;
    expect(afterCount - beforeCount).toBe(3);

    expect((await db.negative_habits.get(h3.id))?.sort_order).toBe(0);
    expect((await db.negative_habits.get(h1.id))?.sort_order).toBe(1);
    expect((await db.negative_habits.get(h2.id))?.sort_order).toBe(2);
  });

  it('accepts all 6 NegativeReason values, rejects future dates & >200-char notes, and supports exact undo restore', async () => {
    const db = createTestDb();
    const habit = await negativesRepository.createHabit(
      db,
      { name: 'اختبار الأسباب', weight: 2 },
      { now: day2, timezone: tz },
    );

    const reasons: NegativeReason[] = [
      'travel',
      'busy',
      'illness',
      'fatigue',
      'none',
      'other',
    ];
    for (let i = 0; i < reasons.length; i++) {
      const dateStr = `2026-04-${String(6 + i).padStart(2, '0')}`;
      const occ = await negativesRepository.upsertOccurrence(
        db,
        {
          negative_id: habit.id,
          log_date: dateStr,
          occurred: true,
          weight_applied: 2,
          reason: reasons[i]!,
          note: `ملاحظة ${reasons[i]}`,
        },
        { now: day2, timezone: tz },
      );
      expect(occ.reason).toBe(reasons[i]);
    }

    // Future date rejected
    await expect(
      negativesRepository.upsertOccurrence(
        db,
        {
          negative_id: habit.id,
          log_date: '2026-04-20',
          occurred: true,
          weight_applied: 2,
        },
        { now: day2, timezone: tz },
      ),
    ).rejects.toThrow(/future_log_not_allowed/);

    // Note > 200 chars rejected
    await expect(
      negativesRepository.upsertOccurrence(
        db,
        {
          negative_id: habit.id,
          log_date: '2026-04-13',
          occurred: true,
          weight_applied: 2,
          note: 'أ'.repeat(201),
        },
        { now: day2, timezone: tz },
      ),
    ).rejects.toThrow();

    // Exact undo restore preserves id, created_at, occurred, weight_applied, reason, note
    const original = await negativesRepository.upsertOccurrence(
      db,
      {
        negative_id: habit.id,
        log_date: '2026-04-13',
        occurred: true,
        weight_applied: 2,
        reason: 'illness',
        note: 'سياق دقيق',
      },
      { now: day2, timezone: tz },
    );
    await negativesRepository.softDeleteOccurrence(db, original.id, {
      now: day3,
      timezone: tz,
    });
    const restored = await negativesRepository.upsertOccurrence(
      db,
      {
        id: original.id,
        negative_id: original.negative_id,
        log_date: original.log_date,
        occurred: original.occurred,
        weight_applied: original.weight_applied,
        reason: original.reason,
        note: original.note,
      },
      { now: day3, timezone: tz },
    );
    expect(restored.id).toBe(original.id);
    expect(restored.created_at).toBe(original.created_at);
    expect(restored.deleted_at).toBeNull();
    expect(restored.occurred).toBe(true);
    expect(restored.weight_applied).toBe(2);
    expect(restored.reason).toBe('illness');
    expect(restored.note).toBe('سياق دقيق');
  });

  it('builds Today & Manage view models with clean streak + recording coverage and keeps goal ratio untouched (§12.6, §12.7)', async () => {
    const db = createTestDb();

    // Positive goal + action
    const goal = await goalsRepository.create(
      db,
      {
        name: 'هدف قراءة',
        measure_type: 'count',
        unit: 'صفحة',
        total_target: 100,
      },
      { now: day1, timezone: tz },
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
        points_weight: 0.1,
        starts_on: '2026-04-06',
      },
      { now: day1, timezone: tz },
    );
    await logsRepository.addEntry(
      db,
      {
        action_id: action.id,
        log_date: '2026-04-13',
        quantity: 20,
        source: 'manual',
      },
      { now: day2, timezone: tz },
    );

    const ctxBefore = await loadCalcContext(db, { now: day3, todayOverride: '2026-04-14' });
    expect(buildTodayNegativesViewModel(ctxBefore, '2026-04-14')).toEqual([]);
    const goalRatioBefore = Calc.ratio.goal(ctxBefore, goal);

    // Add 2 negative habits (1 active, 1 archived)
    const activeNeg = await negativesRepository.createHabit(
      db,
      { name: 'سهر', weight: 5, sort_order: 0 },
      { now: day1, timezone: tz },
    );
    await negativesRepository.createHabit(
      db,
      { name: 'عادة مؤرشفة', weight: 1, status: 'archived', sort_order: 1 },
      { now: day1, timezone: tz },
    );

    // Record occurred on 2026-04-12 and clean on 2026-04-13 and 2026-04-14
    await negativesRepository.upsertOccurrence(
      db,
      {
        negative_id: activeNeg.id,
        log_date: '2026-04-12',
        occurred: true,
        weight_applied: 5,
        reason: 'other',
        note: 'سياق',
      },
      { now: day2, timezone: tz },
    );
    await negativesRepository.upsertOccurrence(
      db,
      {
        negative_id: activeNeg.id,
        log_date: '2026-04-13',
        occurred: false,
        weight_applied: 5,
      },
      { now: day2, timezone: tz },
    );
    await negativesRepository.upsertOccurrence(
      db,
      {
        negative_id: activeNeg.id,
        log_date: '2026-04-14',
        occurred: false,
        weight_applied: 5,
      },
      { now: day3, timezone: tz },
    );

    const ctxAfter = await loadCalcContext(db, { now: day3, todayOverride: '2026-04-14' });

    // Today VM excludes archived habit and exposes exact occurrence + clean streak
    const todayNegs = buildTodayNegativesViewModel(ctxAfter, '2026-04-14');
    expect(todayNegs).toHaveLength(1);
    expect(todayNegs[0]!.habit.id).toBe(activeNeg.id);
    expect(todayNegs[0]!.occurrence?.occurred).toBe(false);
    expect(todayNegs[0]!.cleanStreak.streak).toBe(2); // Apr 13 & Apr 14 clean after Apr 12 occurrence
    expect(todayNegs[0]!.cleanStreak.recordedDays).toBe(3); // Apr 12, 13, 14
    expect(todayNegs[0]!.cleanStreak.totalDays).toBe(9); // Apr 6..Apr 14 inclusive

    // Manage VM separates active vs archived, computes hasHistory & recentCount
    const manageVm = buildManageNegativesViewModel(ctxAfter);
    expect(manageVm.active).toHaveLength(1);
    expect(manageVm.archived).toHaveLength(1);
    expect(manageVm.active[0]!.hasHistory).toBe(true);
    expect(manageVm.active[0]!.recentCount).toBe(1);
    expect(manageVm.active[0]!.canMoveUp).toBe(false);
    expect(manageVm.active[0]!.canMoveDown).toBe(false);
    expect(manageVm.archived[0]!.hasHistory).toBe(false);

    // Deduction floored week score at 0 (earned 2 - deduction 5 => net 0, excess 3), goal ratio UNCHANGED!
    const score = Calc.points.score(ctxAfter, '2026-04-11');
    expect(score.earned).toBe(2);
    expect(score.deduction).toBe(5);
    expect(score.net).toBe(0);
    expect(score.excessDeduction).toBe(3);

    const goalRatioAfter = Calc.ratio.goal(ctxAfter, goal);
    expect(goalRatioAfter).toBe(goalRatioBefore);
    expect(goalRatioAfter).toBe(20);
  });
});
