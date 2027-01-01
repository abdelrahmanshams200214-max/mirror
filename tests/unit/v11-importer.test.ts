import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { Calc } from '@/lib/calc';
import { createMirrorDatabase, type MirrorDatabase } from '@/lib/db/schema';
import {
  createDeterministicIdGenerator,
  parseV11Json,
} from '@/lib/import/v11-parser';
import {
  executeV11Import,
  runLevel6DeterminismCheck,
  verifyV11Migration,
} from '@/lib/import/v11-verify';

const openDbs: MirrorDatabase[] = [];

function createTestDb(): MirrorDatabase {
  const db = createMirrorDatabase(`mirror_v11_test_${crypto.randomUUID()}`);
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

/** Builds a rich, spec-faithful v11 JSON export covering every migration rule (§11.5, handoff §4). */
function buildFullV11Fixture(overrides: Record<string, unknown> = {}) {
  return {
    v: 11,
    lang: 'ar',
    createdAt: '2026-03-01',
    weekStart: 6, // Saturday
    tz: 'Africa/Cairo',
    restDow: 5,
    periods: [
      {
        id: 'p_q1',
        name: 'الربع الأول 2026',
        nameKey: 'q1',
        title: 'تركيز الأساسيات',
        start: '2026-01-01',
        end: '2026-03-31',
        mainGoalId: 'g_hours',
        archived: false,
      },
    ],
    goals: [
      {
        id: 'g_hours',
        name: 'تعلّم الإنجليزية',
        metric: 'duration',
        unit: 'ساعة',
        unitKey: 'u_hour',
        total: 100, // -> 360,000s
        deadline: '2026-06-30',
        periodId: 'p_q1',
        stages: [],
        parentId: null,
        createdAt: '2026-03-01',
        state: 'active',
        pausedFrom: null,
        pausedUntil: null,
        note: 'ممارسة يومية هادئة',
        links: [
          { label: 'المنهج', url: 'https://example.com/curriculum' },
          { label: 'رابط غير صالح', url: 'javascript:alert(1)' },
        ],
        fav: true,
        hist: [
          {
            at: '2026-03-05',
            type: 'total_target',
            from: 80,
            to: 100,
            extra: 'توسيع الخطة',
          },
        ],
        updatedAt: '2026-03-10T10:00:00Z',
      },
      {
        id: 'g_minutes',
        name: 'مشي يومي',
        metric: 'duration',
        unit: 'دقيقة',
        unitKey: 'u_minute',
        total: 300, // -> 18,000s
        deadline: '',
        periodId: null,
        stages: [],
        parentId: null,
        createdAt: '2026-03-01',
        state: 'active',
        note: '',
        links: [],
        fav: false,
        hist: [],
      },
      {
        id: 'g_pages',
        name: 'قراءة كتب',
        metric: 'count',
        unit: 'صفحة',
        total: 500,
        deadline: '',
        periodId: 'p_q1',
        stages: [],
        parentId: null,
        createdAt: '2026-03-01',
        state: 'active',
      },
      {
        id: 'g_stages',
        name: 'إتمام المسار',
        metric: 'stages',
        unit: '', // Empty unit -> ADR-05 #5 defaults to 'مرحلة' (ar) / 'stage' (en)
        total: 3,
        periodId: 'p_q1',
        stages: [
          { id: 'st_1', name: 'المرحلة الأولى', at: '2026-03-02' },
          { id: 'st_2', name: 'المرحلة الثانية', at: '2026-03-06' },
          { id: 'st_3', name: 'المرحلة الثالثة', at: null },
        ],
        createdAt: '2026-03-01',
        state: 'active',
      },
    ],
    actions: [
      {
        id: 'a_hours',
        name: 'استماع وتدريب',
        goalId: 'g_hours',
        metric: 'duration',
        unit: 'ساعة',
        weekly: 8, // -> 28,800s
        weight: 2, // NOT multiplied!
        step: 0.25, // -> 900s
        goalSince: '2026-03-01',
        repeat: { type: 'daily' },
        order: 0,
        since: '2026-03-01',
        off: false,
        carried: true,
        targetHist: [
          { from: '2026-03-01', weekly: 7 }, // -> 25,200s
          { from: '2026-03-08', weekly: 8 }, // -> 28,800s
        ],
      },
      {
        id: 'a_minutes',
        name: 'مشي صباحي',
        goalId: 'g_minutes',
        metric: 'duration',
        unit: 'دقيقة',
        weekly: 150, // -> 9,000s
        weight: 1.5, // NOT multiplied!
        step: 0.25, // -> 15s
        goalSince: '2026-03-01',
        repeat: { type: 'weekly', n: 5 },
        order: 1,
        since: '2026-03-01',
        off: false,
      },
      {
        id: 'a_pages',
        name: 'ورد القراءة',
        goalId: 'g_pages',
        metric: 'count',
        unit: 'صفحة',
        weekly: 70,
        weight: 3,
        step: 5,
        goalSince: '2026-03-01',
        repeat: { type: 'days', days: [0, 2, 4] },
        order: 2,
        since: '2026-03-01',
        off: false,
      },
      {
        id: 'a_interval',
        name: 'مراجعة أسبوعية',
        goalId: null,
        metric: 'count',
        unit: '', // Empty count unit -> 'مرة'
        weekly: 3,
        weight: 1,
        step: 1,
        repeat: { type: 'interval', every: 3 },
        order: 3,
        since: '2026-03-01',
        off: false,
      },
    ],
    rows: [
      {
        id: 'r_h1',
        n: 1,
        date: '2026-03-07', // Saturday (weekStart 6)
        at: '09:30',
        actionId: 'a_hours',
        qty: 2, // 7200s
        kind: 'entry',
        source: 'manual',
        supersedes: [],
        voided: false,
      },
      {
        id: 'r_h2',
        n: 2,
        date: '2026-03-08',
        at: '18:00',
        actionId: 'a_hours',
        qty: 1.5, // 5400s
        kind: 'entry',
        source: 'timer',
        supersedes: [],
        voided: false,
      },
      {
        id: 'r_h_void',
        n: 3,
        date: '2026-03-08',
        at: '19:00',
        actionId: 'a_hours',
        qty: 5, // voided -> excluded from dayTotal
        kind: 'entry',
        source: 'manual',
        supersedes: [],
        voided: true,
        voidedAt: '2026-03-08T19:05:00Z',
      },
      {
        id: 'r_m1',
        n: 4,
        date: '2026-03-07',
        at: '07:15',
        actionId: 'a_minutes',
        qty: 30, // 1800s
        kind: 'entry',
        source: 'manual',
        supersedes: [],
        voided: false,
      },
      {
        id: 'r_m2',
        n: 5,
        date: '2026-03-08',
        at: '07:30',
        actionId: 'a_minutes',
        qty: 45, // 2700s
        kind: 'entry',
        source: 'manual',
        supersedes: [],
        voided: false,
      },
      {
        id: 'r_p1',
        n: 6,
        date: '2026-03-07',
        actionId: 'a_pages', // missing `at` -> defaults to local 12:00
        qty: 15,
        kind: 'entry',
        source: 'manual',
        supersedes: [],
        voided: false,
      },
      {
        id: 'r_p_corr',
        n: 7,
        date: '2026-03-07',
        at: '21:00',
        actionId: 'a_pages',
        qty: 20, // replaces r_p1 (dayTotal on 2026-03-07 = 20, NOT 35)
        kind: 'correction',
        scope: 'row',
        source: 'manual',
        supersedes: ['r_p1'],
        voided: false,
      },
    ],
    weekSnaps: {
      '2026-03-07': {
        // Saturday matches weekStart = 6; intentionally omits `deduction` & `negatives` to test auto-completion!
        at: '2026-03-13T23:59:00Z',
        why: 'close',
        actions: {
          a_hours: { quota: 8, weight: 2 }, // original/adjusted = 28800, weight = 2, required_points = 16!
          a_minutes: { quota: 150, weight: 1.5 }, // original/adjusted = 9000, weight = 1.5, required_points = 225!
          a_pages: { quota: 70, weight: 3 },
        },
        goals: {
          g_hours: { total: 100 }, // -> 360000
          g_pages: { total: 500 },
        },
      },
    },
    reasons: {
      '2026-03-09': 'other', // ADR-02: `other` WITHOUT note is accepted!
      '2026-03-10': 'travel', // Also in `rest`: justified takes precedence
    },
    notes: {
      '2026-03-10': 'رحلة عمل',
      '2026-03-11': 'ملاحظة يوم يتيمة بدون سبب', // ADR-02: promoted to justified/none!
    },
    rest: {
      '2026-03-10': 1,
      '2026-03-12': 1,
    },
    exc: {
      a_hours: [{ from: '2026-03-10', to: '2026-03-10', reason: 'travel' }],
    },
    negatives: [
      {
        id: 'n_late',
        name: 'سهر طويل',
        weight: 3,
        archived: false,
        since: '2026-03-01',
      },
    ],
    neg: {
      '2026-03-08': {
        n_late: { v: 1, r: 'tired', note: 'إرهاق آخر الأسبوع' }, // tired -> fatigue!
      },
    },
    templates: [
      {
        id: 'tpl_1',
        name: 'قالب دراسة بالمدة',
        metric: 'duration',
        unit: 'ساعة',
        total: 50, // -> 180,000s
        actions: [
          { name: 'جلسة', unit: 'ساعة', weekly: 5, step: 0.25, weight: 2 },
        ],
      },
    ],
    timers: {
      // Stuck timer on a count action ('صفحة') -> flagged in stuckTimers with assumedFactor 3600!
      a_pages: { date: '2026-03-12', startedAt: 1773316800000, accumMs: 90_000 },
    },
    meta: {
      lastExportAt: '2026-03-12T10:00:00Z',
      exportReminder: true,
      showRate: true,
      lastTab: 'today',
      lastDay: '2026-03-12',
      corrupt: false,
      migration: 'from-v10',
      backups: [{ at: '2026-03-05T10:00:00Z', note: 'old-auto' }],
    },
    ...overrides,
  };
}

describe('v10/v11 JSON Importer & 6-Level Verifier (§11.5, ADR-02, ADR-05 #5, ADR-14 #1)', () => {
  it('converts u_hour x3600 & u_minute x60 across all duration fields without multiplying weights/count/stages, and handles ADR-02/ADR-05/tired/weekSnaps/stuckTimers', async () => {
    const rawText = JSON.stringify(buildFullV11Fixture());
    const parsed = await parseV11Json(rawText, {
      idGenerator: createDeterministicIdGenerator('unit-full'),
      nowIso: '2026-03-15T12:00:00.000Z',
    });

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const { tables } = parsed;

    // Duration goals: hour x3600, minute x60
    const gHours = tables.goals.find((g) => g.name === 'تعلّم الإنجليزية')!;
    const gMinutes = tables.goals.find((g) => g.name === 'مشي يومي')!;
    const gPages = tables.goals.find((g) => g.name === 'قراءة كتب')!;
    const gStages = tables.goals.find((g) => g.name === 'إتمام المسار')!;

    expect(gHours.total_target).toBe(360_000);
    expect(gMinutes.total_target).toBe(18_000);
    expect(gPages.total_target).toBe(500); // count untouched
    expect(gStages.unit).toBe('مرحلة'); // ADR-05 #5 empty stage unit
    expect(gStages.unit_key).toBe('u_stage');
    expect(gStages.total_target).toBe(3);

    // Actions & targets: weekly & step converted, weight NOT multiplied!
    const aHours = tables.actions.find((a) => a.name === 'استماع وتدريب')!;
    const aMinutes = tables.actions.find((a) => a.name === 'مشي صباحي')!;
    const aInterval = tables.actions.find((a) => a.name === 'مراجعة أسبوعية')!;
    expect(aHours.input_step).toBe(900); // 0.25h -> 900s
    expect(aMinutes.input_step).toBe(15); // 0.25m -> 15s
    expect(aInterval.unit).toBe('مرة'); // empty count unit
    expect(aInterval.interval_anchor).toBe('2026-03-01');

    const hoursTargets = tables.action_targets
      .filter((t) => t.action_id === aHours.id)
      .sort((a, b) => a.effective_from.localeCompare(b.effective_from));
    expect(hoursTargets.map((t) => t.weekly_target)).toEqual([25_200, 28_800]);
    expect(hoursTargets.every((t) => t.points_weight === 2)).toBe(true); // weight NOT multiplied!

    // Logs converted cleanly: 2h -> 7200s, 1.5h -> 5400s, 30m -> 1800s, 45m -> 2700s
    expect(Calc.dayTotal(tables.logs, aHours.id, '2026-03-07')).toBe(7200);
    expect(Calc.dayTotal(tables.logs, aHours.id, '2026-03-08')).toBe(5400); // voided 5h ignored!
    expect(Calc.dayTotal(tables.logs, aMinutes.id, '2026-03-07')).toBe(1800);
    expect(Calc.dayTotal(tables.logs, aMinutes.id, '2026-03-08')).toBe(2700);

    // Week snapshots: quota converted, weight untouched, required_points in USER units x weight (ADR-14 #1)!
    const wtHours = tables.week_targets.find((w) => w.action_id === aHours.id)!;
    expect(wtHours.original_target).toBe(28_800);
    expect(wtHours.adjusted_target).toBe(28_800);
    expect(wtHours.weight_snapshot).toBe(2);
    expect(wtHours.required_points).toBe(16); // 8 hours * 2 pts/hr = 16!

    const wtMin = tables.week_targets.find((w) => w.action_id === aMinutes.id)!;
    expect(wtMin.original_target).toBe(9000);
    expect(wtMin.weight_snapshot).toBe(1.5);
    expect(wtMin.required_points).toBe(225); // 150 min * 1.5 = 225!

    // Auto-completed week_snapshots deduction & negatives from negative_occurrences!
    expect(parsed.computedSnapshotDeductions).toHaveLength(1);
    expect(parsed.computedSnapshotDeductions[0]).toMatchObject({
      weekStart: '2026-03-07',
      deduction: 3,
      computedDeduction: true,
      filledNegatives: true,
    });
    expect(tables.week_snapshots[0]!.deduction).toBe(3);

    // Negative reason `tired` -> `fatigue`
    expect(tables.negative_occurrences[0]!.reason).toBe('fatigue');

    // ADR-02: `other` without note accepted; orphaned note promoted to justified/none & listed!
    const markOther = tables.day_marks.find((m) => m.day_date === '2026-03-09')!;
    expect(markOther.kind).toBe('justified');
    expect(markOther.reason).toBe('other');
    expect(markOther.note).toBeNull();

    const markPrecedence = tables.day_marks.find(
      (m) => m.day_date === '2026-03-10',
    )!;
    expect(markPrecedence.kind).toBe('justified');
    expect(markPrecedence.reason).toBe('travel');
    expect(markPrecedence.note).toBe('رحلة عمل');

    const markOrphan = tables.day_marks.find((m) => m.day_date === '2026-03-11')!;
    expect(markOrphan.kind).toBe('justified');
    expect(markOrphan.reason).toBe('none');
    expect(markOrphan.note).toBe('ملاحظة يوم يتيمة بدون سبب');
    expect(parsed.orphanedNotesPromoted).toEqual(['2026-03-11']);

    // Templates duration conversion
    const tplPayload = tables.templates[0]!.payload as {
      total: number;
      actions: Array<{ weekly: number; step: number; weight: number }>;
    };
    expect(tplPayload.total).toBe(180_000);
    expect(tplPayload.actions[0]!.weekly).toBe(18_000);
    expect(tplPayload.actions[0]!.step).toBe(900);
    expect(tplPayload.actions[0]!.weight).toBe(2);

    // Skipped invalid link (`javascript:`), carried flag, stuck timer warning
    expect(tables.goal_links).toHaveLength(1);
    expect(tables.goal_links[0]!.url).toBe('https://example.com/curriculum');
    expect(
      parsed.skippedItems.some((s) => s.kind === 'invalid_goal_link'),
    ).toBe(true);
    expect(parsed.carriedActionNames).toEqual(['استماع وتدريب']);
    expect(parsed.stuckTimers).toHaveLength(1);
    expect(parsed.stuckTimers[0]!.assumedFactor).toBe(3600);
    expect(tables.timer_sessions[0]!.seconds).toBe(90);

    // Full 6-level verification passes with 0 diff & 0 NaN
    const report = await verifyV11Migration(parsed, { rawText });
    expect(report.canProceed).toBe(true);
    expect(report.level1Counts.passed).toBe(true);
    expect(report.level2RawTotals.passed).toBe(true);
    expect(report.level2RawTotals.blockingFailures).toHaveLength(0);
    expect(report.level3AuditSample.rows.length).toBeGreaterThan(0);
    expect(report.level4CalcCheck.passed).toBe(true);
    expect(report.level4CalcCheck.hasNaN).toBe(false);
    expect(report.level6Determinism.checked).toBe(true);
    expect(report.level6Determinism.passed).toBe(true);
  });

  it('defaults empty stages unit to "stage" in English exports (ADR-05 #5)', async () => {
    const fixture = buildFullV11Fixture({
      lang: 'en',
      goals: [
        {
          id: 'g_en_stages',
          name: 'Course Milestones',
          metric: 'stages',
          unit: '',
          total: 2,
          stages: [
            { id: 's1', name: 'Module 1', at: '2026-03-01' },
            { id: 's2', name: 'Module 2', at: null },
          ],
          createdAt: '2026-03-01',
          state: 'active',
        },
      ],
      actions: [],
      rows: [],
      weekSnaps: {},
      exc: {},
      timers: {},
      periods: [],
    });
    const parsed = await parseV11Json(JSON.stringify(fixture));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.tables.goals[0]!.unit).toBe('stage');
    expect(parsed.tables.goals[0]!.unit_key).toBe('u_stage');
  });

  it('rejects unknown duration unit without guessing factor, invalid weekSnaps key, overlapping periods, prototype pollution, and missing actionId with exact paths', async () => {
    // 1. Unknown duration unit on goal
    const badDur = buildFullV11Fixture();
    badDur.goals[0]!.unit = 'حصة';
    const r1 = await parseV11Json(JSON.stringify(badDur));
    expect(r1.ok).toBe(false);
    if (!r1.ok) {
      expect(r1.errorCode).toBe('unknown_duration_unit');
      expect(r1.firstInvalidPath).toBe('goals[0].unit');
    }

    // 2. Invalid weekSnaps key (2026-03-08 is Sunday, not Saturday weekStart=6!)
    const badSnap = buildFullV11Fixture({
      weekSnaps: {
        '2026-03-08': { why: 'close', actions: {}, goals: {} },
      },
    });
    const r2 = await parseV11Json(JSON.stringify(badSnap));
    expect(r2.ok).toBe(false);
    if (!r2.ok) {
      expect(r2.errorCode).toBe('invalid_week_snapshot_key');
      expect(r2.firstInvalidPath).toBe('weekSnaps.2026-03-08');
      expect(r2.invalidWeekSnapshotKey).toBe('2026-03-08');
    }

    // 3. Overlapping periods
    const overlap = buildFullV11Fixture({
      periods: [
        { id: 'p1', name: 'فترة أولى', start: '2026-01-01', end: '2026-04-10' },
        { id: 'p2', name: 'فترة ثانية', start: '2026-04-01', end: '2026-06-30' },
      ],
      goals: [],
      actions: [],
      rows: [],
      weekSnaps: {},
      exc: {},
      timers: {},
    });
    const r3 = await parseV11Json(JSON.stringify(overlap));
    expect(r3.ok).toBe(false);
    if (!r3.ok) {
      expect(r3.errorCode).toBe('overlapping_periods');
      expect(r3.overlappingPeriods).toEqual(['فترة أولى', 'فترة ثانية']);
    }

    // 4. Prototype pollution
    const protoText = '{"v":11,"goals":[],"actions":[],"__proto__":{"polluted":true}}';
    const r4 = await parseV11Json(protoText);
    expect(r4.ok).toBe(false);
    if (!r4.ok) {
      expect(r4.errorCode).toBe('unsafe_key');
      expect(r4.firstInvalidPath).toBe('__proto__');
    }

    // 5. Row pointing to non-existent actionId -> exact first invalid field path
    const badRef = buildFullV11Fixture();
    badRef.rows[0]!.actionId = 'a_missing_999';
    const r5 = await parseV11Json(JSON.stringify(badRef));
    expect(r5.ok).toBe(false);
    if (!r5.ok) {
      expect(r5.errorCode).toBe('missing_reference');
      expect(r5.firstInvalidPath).toBe('rows[0].actionId');
    }
  });

  it('enforces Level 2 Raw Totals Zero-Diff Stop Gate when any action total diverges by even 0.0001', async () => {
    const rawText = JSON.stringify(buildFullV11Fixture());
    const parsed = await parseV11Json(rawText);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    // Tamper a single converted log row by 1 second -> Level 2 MUST STOP!
    const tamperedTables = {
      ...parsed.tables,
      logs: parsed.tables.logs.map((l, idx) =>
        idx === 0 ? { ...l, quantity: l.quantity + 1 } : l,
      ),
    };

    const verify = await verifyV11Migration(parsed, {
      overrideTables: tamperedTables,
    });
    expect(verify.level2RawTotals.passed).toBe(false);
    expect(verify.canProceed).toBe(false);
    expect(verify.level2RawTotals.blockingFailures.length).toBe(1);
    expect(verify.level2RawTotals.blockingFailures[0]!.diff).toBe(1);
  });

  it('rejects duplicate import with same fingerprint while allowing v10 -> v11 upgrade', async () => {
    const db = createTestDb();
    const v10Fixture = buildFullV11Fixture({ v: 10 });
    const v10Text = JSON.stringify(v10Fixture);
    const parsedV10 = await parseV11Json(v10Text);
    expect(parsedV10.ok).toBe(true);
    if (!parsedV10.ok) return;

    // 1. First v10 import succeeds
    const res1 = await executeV11Import(db, v10Text, parsedV10, 'replace');
    expect(res1.ok).toBe(true);
    expect(res1.preImportSnapshotId).toBeTruthy();
    expect(res1.importSnapshotId).toBeTruthy();
    expect(res1.reportMarkdown).toContain('Level 2');
    expect(await db.goals.count()).toBe(4);

    // 2. Re-importing exact same v10 file is REJECTED as duplicate
    const resDup = await executeV11Import(db, v10Text, parsedV10, 'replace');
    expect(resDup.ok).toBe(false);
    expect(resDup.errorCode).toBe('duplicate_import');

    // 3. Upgrading v10 -> v11 with same actions & logs IS ALLOWED (fingerprint changes v10 -> v11!)
    const v11Text = JSON.stringify(buildFullV11Fixture({ v: 11 }));
    const parsedV11 = await parseV11Json(v11Text);
    expect(parsedV11.ok).toBe(true);
    if (!parsedV11.ok) return;
    expect(parsedV11.fingerprint).not.toBe(parsedV10.fingerprint);

    const resUpgrade = await executeV11Import(db, v11Text, parsedV11, 'replace');
    expect(resUpgrade.ok).toBe(true);

    // 4. Re-importing same v11 file is now REJECTED
    const resV11Dup = await executeV11Import(db, v11Text, parsedV11, 'replace');
    expect(resV11Dup.ok).toBe(false);
    expect(resV11Dup.errorCode).toBe('duplicate_import');
  });

  it('proves Level 6 Determinism: two independent parses with fixed ID generator produce identical 23-table SHA-256', async () => {
    const rawText = JSON.stringify(buildFullV11Fixture());
    const det = await runLevel6DeterminismCheck(rawText, {
      nowIso: '2026-03-15T12:00:00.000Z',
    });
    expect(det.checked).toBe(true);
    expect(det.passed).toBe(true);
    expect(det.rowDiffCount).toBe(0);
    expect(det.run1Sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(det.run1Sha256).toBe(det.run2Sha256);
  });
});
