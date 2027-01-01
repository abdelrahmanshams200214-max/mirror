import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { addDays, weekStartOf } from '@/lib/calc';
import {
  buildPeriodHeatmapModel,
  resolveHeatmapSpan,
} from '@/lib/data/heatmap';
import {
  buildObstaclesViewModel,
  resolveObstaclesRange,
} from '@/lib/data/progress-view-models';
import {
  actionsRepository,
  dayMarksRepository,
  loadAppState,
  logsRepository,
  periodsRepository,
  snapshotsRepository,
} from '@/lib/data/repositories';
import { createMirrorDatabase, type MirrorDatabase } from '@/lib/db/schema';

const openDbs: MirrorDatabase[] = [];

function createTestDb(): MirrorDatabase {
  const db = createMirrorDatabase(`mirror_heatmap_test_${crypto.randomUUID()}`);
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

describe('Period Heatmap Model (§5.4 #7, ADR-09)', () => {
  const testWidths: Array<{ weeks: number; expectedStep: 1 | 2 | 3 }> = [
    { weeks: 12, expectedStep: 1 },
    { weeks: 30, expectedStep: 1 },
    { weeks: 32, expectedStep: 2 },
    { weeks: 46, expectedStep: 2 },
    { weeks: 60, expectedStep: 2 },
    { weeks: 64, expectedStep: 3 },
    { weeks: 80, expectedStep: 3 },
  ];

  it.each(testWidths)(
    'produces deterministic step=$expectedStep and strictly non-overlapping monthHeaders for $weeks weeks (AR & EN)',
    async ({ weeks, expectedStep }) => {
      const db = createTestDb();
      const today = '2026-04-15';
      const now = new Date('2026-04-15T10:00:00.000Z');
      await snapshotsRepository.ensureProfile(
        db,
        { locale: 'ar', timezone: 'Africa/Cairo', week_start: 6, rest_weekday: 5 },
        { now },
      );

      const state = await loadAppState(db, { now, todayOverride: today });
      const startWs = '2025-01-04'; // Saturday aligned to week_start=6
      const endDate = addDays(startWs, weeks * 7 - 1);

      for (const locale of ['ar', 'en'] as const) {
        const model = buildPeriodHeatmapModel(state.ctx, startWs, endDate, locale);
        expect(model.weekCount).toBe(weeks);
        expect(model.weeks).toHaveLength(weeks);
        expect(model.monthLabelStep).toBe(expectedStep);
        expect(model.weekdayLabels).toHaveLength(7);
        expect(model.weekdayLabels[0]?.dayIndex).toBe(6); // Saturday first
        expect(model.monthHeaders.length).toBeGreaterThanOrEqual(1);

        // Verify strictly non-overlapping 1-based CSS grid column spans
        let coveredCols = 0;
        for (let i = 0; i < model.monthHeaders.length; i++) {
          const h = model.monthHeaders[i]!;
          expect(h.startCol).toBeGreaterThanOrEqual(1);
          expect(h.spanCols).toBeGreaterThanOrEqual(1);
          expect(h.label.trim().length).toBeGreaterThan(0);
          expect(h.startCol + h.spanCols - 1).toBeLessThanOrEqual(weeks);
          if (i > 0) {
            const prev = model.monthHeaders[i - 1]!;
            expect(prev.startCol + prev.spanCols).toBeLessThanOrEqual(h.startCol);
          }
          coveredCols += h.spanCols;
        }
        expect(coveredCols).toBe(weeks);
        expect(model.monthHeaders[0]?.startCol).toBe(1);

        // Every week column has exactly 7 days
        for (const week of model.weeks) {
          expect(week.cells).toHaveLength(7);
        }
      }
    },
  );

  it('computes today, future, rest, justified, and completion levels 0..4 accurately', async () => {
    const db = createTestDb();
    const tz = 'Africa/Cairo';
    const today = '2026-04-15'; // Wednesday in week 2026-04-11..2026-04-17
    const startNow = new Date('2026-04-04T09:00:00.000Z');
    const todayNow = new Date('2026-04-15T10:00:00.000Z');

    await snapshotsRepository.ensureProfile(
      db,
      { locale: 'ar', timezone: tz, week_start: 6, rest_weekday: 5 }, // Friday = rest
      { now: startNow },
    );

    // 4 daily actions starting 2026-04-11 so met ratios map cleanly to levels 1..4
    // Each week has 6 avail days (Fri rest) => weekly_target 6 => daily quota = 1
    const actionIds: string[] = [];
    for (let i = 0; i < 4; i++) {
      const { action } = await actionsRepository.create(
        db,
        {
          name: `فعل ${i + 1}`,
          measure_type: 'count',
          unit: 'مرة',
          recurrence: 'daily',
          weekly_target: 6,
          points_weight: 1,
          starts_on: '2026-04-11',
        },
        { timezone: tz, now: startNow },
      );
      actionIds.push(action.id);
    }

    // Sat 2026-04-11: 1/4 = 0.25 -> level 1
    await logsRepository.addEntry(
      db,
      { action_id: actionIds[0]!, log_date: '2026-04-11', quantity: 1, source: 'manual' },
      { timezone: tz, now: todayNow },
    );
    // Sun 2026-04-12: 2/4 = 0.50 -> level 2
    for (let i = 0; i < 2; i++) {
      await logsRepository.addEntry(
        db,
        { action_id: actionIds[i]!, log_date: '2026-04-12', quantity: 1, source: 'manual' },
        { timezone: tz, now: todayNow },
      );
    }
    // Mon 2026-04-13: 3/4 = 0.75 -> level 3
    for (let i = 0; i < 3; i++) {
      await logsRepository.addEntry(
        db,
        { action_id: actionIds[i]!, log_date: '2026-04-13', quantity: 1, source: 'manual' },
        { timezone: tz, now: todayNow },
      );
    }
    // Tue 2026-04-14: 4/4 = 1.00 -> level 4
    for (let i = 0; i < 4; i++) {
      await logsRepository.addEntry(
        db,
        { action_id: actionIds[i]!, log_date: '2026-04-14', quantity: 1, source: 'manual' },
        { timezone: tz, now: todayNow },
      );
    }

    // Wed 2026-04-15 (today): justified day (travel) -> level 0, isJustified=true, isToday=true
    await dayMarksRepository.upsertMark(
      db,
      { day_date: '2026-04-15', kind: 'justified', reason: 'travel' },
      { timezone: tz, now: todayNow },
    );

    const state = await loadAppState(db, { now: todayNow, todayOverride: today });
    const model = buildPeriodHeatmapModel(state.ctx, '2026-04-11', '2026-04-17', 'ar');
    expect(model.weekCount).toBe(1);

    const byDate = new Map(model.weeks[0]!.cells.map((c) => [c.date, c]));
    expect(byDate.get('2026-04-11')?.level).toBe(1);
    expect(byDate.get('2026-04-11')?.metCount).toBe(1);
    expect(byDate.get('2026-04-11')?.dueCount).toBe(4);
    expect(byDate.get('2026-04-12')?.level).toBe(2);
    expect(byDate.get('2026-04-13')?.level).toBe(3);
    expect(byDate.get('2026-04-14')?.level).toBe(4);

    const todayCell = byDate.get('2026-04-15')!;
    expect(todayCell.isToday).toBe(true);
    expect(todayCell.isFuture).toBe(false);
    expect(todayCell.isJustified).toBe(true);
    expect(todayCell.justifiedReason).toBe('travel');
    expect(todayCell.level).toBe(0);

    const futureCell = byDate.get('2026-04-16')!;
    expect(futureCell.isFuture).toBe(true);
    expect(futureCell.level).toBe(0);

    const friRestCell = byDate.get('2026-04-17')!;
    expect(friRestCell.isFuture).toBe(true);
    expect(friRestCell.isRest).toBe(true);
  });

  it('assigns level 1 when dueCount === 0 and positive dayPoints were logged on a non-due day', async () => {
    const db = createTestDb();
    const tz = 'Africa/Cairo';
    const today = '2026-04-15';
    const now = new Date('2026-04-15T10:00:00.000Z');

    await snapshotsRepository.ensureProfile(
      db,
      { locale: 'en', timezone: tz, week_start: 6, rest_weekday: 5 }, // Friday = rest
      { now },
    );

    const { action } = await actionsRepository.create(
      db,
      {
        name: 'Reading',
        measure_type: 'count',
        unit: 'page',
        recurrence: 'daily',
        weekly_target: 6,
        points_weight: 1,
        starts_on: '2026-04-04',
      },
      { timezone: tz, now },
    );

    // Log voluntarily on past Friday rest day 2026-04-10
    await logsRepository.addEntry(
      db,
      { action_id: action.id, log_date: '2026-04-10', quantity: 2, source: 'manual' },
      { timezone: tz, now },
    );

    const state = await loadAppState(db, { now, todayOverride: today });
    const model = buildPeriodHeatmapModel(state.ctx, '2026-04-04', '2026-04-10', 'en');
    const restDay = model.weeks[0]!.cells.find((c) => c.date === '2026-04-10')!;
    expect(restDay.isRest).toBe(true);
    expect(restDay.dueCount).toBe(0);
    expect(restDay.dayPoints).toBe(2);
    expect(restDay.level).toBe(1);
  });

  it('resolveHeatmapSpan picks active period, then latest period, else trailing 12 weeks', async () => {
    const db = createTestDb();
    const tz = 'Africa/Cairo';
    const today = '2026-04-15';
    const now = new Date('2026-04-15T10:00:00.000Z');
    await snapshotsRepository.ensureProfile(
      db,
      { locale: 'ar', timezone: tz, week_start: 6, rest_weekday: null },
      { now },
    );

    // 1. No periods -> trailing 12 weeks
    let state = await loadAppState(db, { now, todayOverride: today });
    const trailing = resolveHeatmapSpan(state.ctx);
    const currentWs = weekStartOf(today, 6);
    expect(trailing.source).toBe('trailing_12_weeks');
    expect(trailing.from).toBe(addDays(currentWs, -11 * 7));
    expect(trailing.to).toBe(addDays(currentWs, 6));

    // 2. Past period only -> latest_period
    await periodsRepository.create(
      db,
      { name: 'Q1', starts_on: '2026-01-01', ends_on: '2026-03-31' },
      { timezone: tz, now },
    );
    state = await loadAppState(db, { now, todayOverride: today });
    const latest = resolveHeatmapSpan(state.ctx);
    expect(latest.source).toBe('latest_period');
    expect(latest.periodName).toBe('Q1');
    expect(latest.from).toBe('2026-01-01');
    expect(latest.to).toBe('2026-03-31');

    // 3. Active period covering today -> active_period
    await periodsRepository.create(
      db,
      { name: 'Q2', starts_on: '2026-04-01', ends_on: '2026-06-30' },
      { timezone: tz, now },
    );
    state = await loadAppState(db, { now, todayOverride: today });
    const active = resolveHeatmapSpan(state.ctx);
    expect(active.source).toBe('active_period');
    expect(active.periodName).toBe('Q2');
    expect(active.from).toBe('2026-04-01');
    expect(active.to).toBe('2026-06-30');
  });
});

describe('Obstacles View Model (§5.4 #8, §8.4, ADR-07 #2)', () => {
  it('handles empty range cleanly with all 5 reasons, barPct=0, and zero NaN', async () => {
    const db = createTestDb();
    const today = '2026-04-15';
    const now = new Date('2026-04-15T10:00:00.000Z');
    await snapshotsRepository.ensureProfile(
      db,
      { locale: 'ar', timezone: 'Africa/Cairo', week_start: 6, rest_weekday: 5 },
      { now },
    );

    const state = await loadAppState(db, { now, todayOverride: today });
    const range = resolveObstaclesRange(state.ctx, 'current_period');
    expect(range.fellBackToFourWeeks).toBe(true);
    expect(range.effectiveKey).toBe('last_4_weeks');

    const vm = buildObstaclesViewModel(state.ctx, 'last_4_weeks', 'ar');
    expect(vm.totalJustifiedDays).toBe(0);
    expect(vm.rows).toHaveLength(5);
    expect(vm.topRecordedReasons).toHaveLength(0);
    expect(new Set(vm.rows.map((r) => r.reason))).toEqual(
      new Set(['travel', 'illness', 'busy', 'other', 'none']),
    );
    for (const row of vm.rows) {
      expect(row.days).toBe(0);
      expect(row.sharePct).toBe(0);
      expect(row.barPct).toBe(0);
      expect(row.avgEveryWeeks).toBeNull();
      expect(row.lastDate).toBeNull();
      expect(row.lastDateLabel).toBeNull();
      expect(Number.isNaN(row.barPct)).toBe(false);
    }
  });

  it('returns all 5 reasons sorted descending by days with normalized barPct and all_recorded span', async () => {
    const db = createTestDb();
    const tz = 'Africa/Cairo';
    const today = '2026-04-15';
    const now = new Date('2026-04-15T10:00:00.000Z');
    await snapshotsRepository.ensureProfile(
      db,
      { locale: 'en', timezone: tz, week_start: 6, rest_weekday: null },
      { now },
    );

    // 4 travel days, 2 busy days, 1 other day, 1 none day, 0 illness days
    const marks: Array<{ date: string; reason: 'travel' | 'busy' | 'other' | 'none' }> = [
      { date: '2026-02-01', reason: 'travel' },
      { date: '2026-04-02', reason: 'travel' },
      { date: '2026-04-03', reason: 'travel' },
      { date: '2026-04-04', reason: 'travel' },
      { date: '2026-04-06', reason: 'busy' },
      { date: '2026-04-07', reason: 'busy' },
      { date: '2026-04-09', reason: 'other' },
      { date: '2026-04-11', reason: 'none' },
    ];
    for (const m of marks) {
      await dayMarksRepository.upsertMark(
        db,
        { day_date: m.date, kind: 'justified', reason: m.reason },
        { timezone: tz, now },
      );
    }

    const state = await loadAppState(db, { now, todayOverride: today });
    const vm = buildObstaclesViewModel(state.ctx, 'all_recorded', 'en');

    expect(vm.from).toBe('2026-02-01');
    expect(vm.to).toBe('2026-04-15');
    expect(vm.totalJustifiedDays).toBe(8);
    expect(vm.rows).toHaveLength(5);

    // Descending order by days
    expect(vm.rows.map((r) => [r.reason, r.days])).toEqual([
      ['travel', 4],
      ['busy', 2],
      ['other', 1],
      ['none', 1],
      ['illness', 0],
    ]);

    // Normalized barPct relative to max (4 days)
    expect(vm.rows.map((r) => r.barPct)).toEqual([100, 50, 25, 25, 0]);
    expect(vm.rows[0]?.lastDate).toBe('2026-04-04');
    expect(vm.rows[0]?.lastDateLabel).toBeTruthy();
    expect(vm.noReasonRow.reason).toBe('none');
    expect(vm.noReasonRow.days).toBe(1);
    expect(vm.topRecordedReasons.map((r) => r.reason)).toEqual([
      'travel',
      'busy',
      'other',
    ]);
  });
});
