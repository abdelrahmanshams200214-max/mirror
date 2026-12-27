import { describe, expect, it } from 'vitest';
import {
  adjustedTarget,
  availableDaysInWeek,
  cleanStreak,
  dayPoints,
  goalRatio,
  resolveWeekGoalTotal,
  weekDeduction,
  weekPct,
  weekPoints,
  weekScore,
  weekTargetPoints,
} from '@/lib/calc';
import {
  makeAction,
  makeCtx,
  makeException,
  makeGoal,
  makeGoalWeekSnap,
  makeLink,
  makeLog,
  makeMark,
  makeNegHabit,
  makeNegOcc,
  makeTarget,
  makeWeekSnap,
  makeWeekTarget,
} from './fixtures';
import { type RuleQuote, ruleTestName } from './manifest';

export const POINTS_AND_NEGATIVES_QUOTES: readonly RuleQuote[] = [
  {
    section: '7.6',
    quote: 'نقاط الفعل في الأسبوع = الكمية المحققة في الأسبوع × الوزن. لا سقف عند الحصة، ولا قسمة على الحصة.',
  },
  {
    section: '7.6',
    quote: 'مثال حسابي: فعل حصته المعدّلة 8 ساعات ووزنه 2، وسجّل المستخدم 10 ساعات. نقاطه 20، ونقاطه المطلوبة 16، ويسهم في الأسبوع بـ20 لا بـ16.',
  },
  {
    section: '7.6',
    quote: 'نسبة الأسبوع = النتيجة ÷ هدف الأسبوع. وقد تتجاوز 100%، ويُعرض الرقم كما هو: 118% رقم صحيح.',
  },
  {
    section: '7.6',
    quote: 'تصحيح علامة راحة قديمة لا يعيد كتابة نقاط أسبوع مغلق، لأن لقطته محفوظة.',
  },
  {
    section: '12.5',
    quote: 'النتيجة = `max(0, نقاط الأفعال − الخصم)`.',
  },
  {
    section: '12.5',
    quote: 'الأرضية صفر: النتيجة لا تنزل تحت الصفر.',
  },
  {
    section: '12.6',
    quote: 'السلسلة = عدد الأيام المتتالية النظيفة حتى اليوم.',
  },
  {
    section: '12.6',
    quote: 'الواقعة تكسر السلسلة حتى لو كان لها سبب (سفر أو مرض)، لأن العادة وقعت فعلًا؛ السبب يفسّر ولا يعفي.',
  },
];

describe('Weekly Points (§7.6, ADR-14) & Negative Habits (§12.5–§12.6)', () => {
  it(ruleTestName('7.6', 'ADR-14 #1 critical seconds conversion: 28800s target, 36000s logged, u_hour, weight 2 -> 20/16 = 125%; with deduction 6 -> 14/16 = 88%'), () => {
    const ws = '2026-03-14';
    const action = makeAction({
      id: 'a-dur',
      measure_type: 'duration',
      unit: 'ساعة',
      unit_key: 'u_hour',
      starts_on: '2026-01-01',
    });
    const target = makeTarget({
      action_id: 'a-dur',
      weekly_target: 28800, // 8 hours in seconds
      points_weight: 2, // 2 points per hour (NOT per second!)
    });
    const log = makeLog({
      id: 'l-dur',
      action_id: 'a-dur',
      log_date: '2026-03-15',
      quantity: 36000, // 10 hours in seconds
    });

    const ctxClean = makeCtx({
      today: '2026-03-15',
      actions: [action],
      actionTargets: [target],
      logs: [log],
    });

    expect(weekPoints(ctxClean, ws)).toBe(20);
    expect(weekTargetPoints(ctxClean, ws)).toBe(16);
    expect(weekPct(ctxClean, ws)).toBe(125);
    expect(dayPoints(ctxClean, '2026-03-15', ws)).toBe(20);

    // Now add a negative occurrence with weight 6 -> earned stays 20, net=14, pct=88%
    const neg = makeNegHabit({ id: 'nh1', weight: 6 });
    const occ = makeNegOcc({ id: 'no1', negative_id: 'nh1', log_date: '2026-03-15', occurred: true, weight_applied: 6 });
    const ctxNeg = makeCtx({
      today: '2026-03-15',
      actions: [action],
      actionTargets: [target],
      logs: [log],
      negativeHabits: [neg],
      negativeOccurrences: [occ],
    });

    const score = weekScore(ctxNeg, ws);
    expect(score.earned).toBe(20);
    expect(score.deduction).toBe(6);
    expect(score.net).toBe(14);
    expect(score.target).toBe(16);
    expect(score.pct).toBe(88);
    expect(score.excessDeduction).toBe(0);
  });

  it(ruleTestName('7.6', 'converts minute-based duration actions by ÷60 before multiplying weight (ADR-14 #1)'), () => {
    const ws = '2026-03-14';
    const action = makeAction({
      id: 'a-min',
      measure_type: 'duration',
      unit: 'دقيقة',
      unit_key: 'u_minute',
    });
    const ctx = makeCtx({
      today: '2026-03-15',
      actions: [action],
      actionTargets: [makeTarget({ action_id: 'a-min', weekly_target: 3600, points_weight: 0.5 })], // 60 min
      logs: [makeLog({ action_id: 'a-min', log_date: '2026-03-15', quantity: 5400 })], // 90 min
    });
    expect(weekTargetPoints(ctx, ws)).toBe(30);
    expect(weekPoints(ctx, ws)).toBe(45);
    expect(weekPct(ctx, ws)).toBe(150);
  });

  it(ruleTestName('7.6', 'computes adjusted quota to 2 decimals (12h with 2 rest days -> 8.57h, 17.14 pts) without double deduction'), () => {
    const ws = '2026-03-14';
    const action = makeAction({
      id: 'a-h',
      measure_type: 'duration',
      unit: 'ساعة',
      unit_key: 'u_hour',
    });
    const ctx = makeCtx({
      today: '2026-03-16',
      actions: [action],
      actionTargets: [makeTarget({ action_id: 'a-h', weekly_target: 43200, points_weight: 2 })], // 12 hours
      dayMarks: [
        makeMark({ id: 'm1', day_date: '2026-03-14', kind: 'rest', reason: null }),
        makeMark({ id: 'm2', day_date: '2026-03-15', kind: 'justified', reason: 'other' }),
      ],
      // Exception overlapping rest day 2026-03-14 must NOT double-deduct (§10.25)
      actionExceptions: [
        makeException({ id: 'ex1', action_id: 'a-h', from_date: '2026-03-14', to_date: '2026-03-14', reason: 'travel' }),
      ],
    });
    expect(availableDaysInWeek(ctx, action, ws)).toBe(5);
    expect(adjustedTarget(ctx, action, ws)).toBe(30852); // 8.57 hours in seconds
    expect(weekTargetPoints(ctx, ws)).toBe(17.14);
  });

  it(ruleTestName('7.6', 'shows 118% uncapped, handles weight 0, mid-week creation without pro-rating, and paused exclusion (ADR-14 #5)'), () => {
    const ws = '2026-03-14';
    const aMain = makeAction({ id: 'a1', starts_on: '2026-03-17' }); // Created mid-week!
    const aZero = makeAction({ id: 'a0', goal_id: 'g1' });
    const aPaused = makeAction({ id: 'ap', is_paused: true });
    const aOffDay = makeAction({ id: 'as', recurrence: 'specific_days', days_of_week: [6] }); // Saturday only
    const goal = makeGoal({ id: 'g1', total_target: 100 });

    const ctx = makeCtx({
      today: '2026-03-18',
      goals: [goal],
      actions: [aMain, aZero, aPaused, aOffDay],
      actionGoalLinks: [makeLink({ action_id: 'a0', goal_id: 'g1', from_date: '2026-01-01' })],
      actionTargets: [
        makeTarget({ id: 't1', action_id: 'a1', weekly_target: 50, points_weight: 1 }),
        makeTarget({ id: 't0', action_id: 'a0', weekly_target: 10, points_weight: 0 }),
        makeTarget({ id: 'tp', action_id: 'ap', weekly_target: 20, points_weight: 5 }),
        makeTarget({ id: 'ts', action_id: 'as', weekly_target: 50, points_weight: 1 }),
      ],
      logs: [
        makeLog({ id: 'l1', action_id: 'a1', log_date: '2026-03-17', quantity: 59 }),
        makeLog({ id: 'l0', action_id: 'a0', log_date: '2026-03-15', quantity: 25 }),
        makeLog({ id: 'lp', action_id: 'ap', log_date: '2026-03-15', quantity: 10 }), // Paused -> excluded from open week points
        makeLog({ id: 'ls', action_id: 'as', log_date: '2026-03-16', quantity: 59 }), // Logged on non-due Monday -> counts!
      ],
    });

    // Mid-week a1 target=50 (full, no pro-rating), aOffDay target=50, aZero weight=0, aPaused excluded -> target=100
    expect(weekTargetPoints(ctx, ws)).toBe(100);
    // Earned = 59 (a1) + 59 (aOffDay) = 118 -> 118% uncapped!
    expect(weekPoints(ctx, ws)).toBe(118);
    expect(weekPct(ctx, ws)).toBe(118);
    // Zero-weight action still contributes to its goal ratio
    expect(goalRatio(ctx, goal).pct).toBe(25);
  });

  it(ruleTestName('7.6', 'keeps closed week points, deduction, and goal total immutable via frozen snapshots'), () => {
    const closedWs = '2026-03-07';
    const action = makeAction({ id: 'a1' });
    const goal = makeGoal({ id: 'g1', total_target: 250 }); // Raised later from 200 to 250

    const ctx = makeCtx({
      today: '2026-03-20',
      goals: [goal],
      actions: [action],
      actionTargets: [makeTarget({ action_id: 'a1', weekly_target: 99, points_weight: 9 })], // Changed later
      logs: [makeLog({ id: 'l1', action_id: 'a1', log_date: '2026-03-08', quantity: 10 })],
      // Adding a retroactive rest day in the closed week must NOT change frozen snapshot
      dayMarks: [makeMark({ day_date: '2026-03-09', kind: 'rest', reason: null })],
      weekTargets: [
        makeWeekTarget({
          action_id: 'a1',
          week_start: closedWs,
          original_target: 10,
          adjusted_target: 10,
          weight_snapshot: 2,
          required_points: 20,
        }),
      ],
      weekSnapshots: [makeWeekSnap({ week_start: closedWs, deduction: 3 })],
      goalWeekSnapshots: [makeGoalWeekSnap({ goal_id: 'g1', week_start: closedWs, total_target: 200 })],
      negativeHabits: [makeNegHabit({ id: 'nh1', weight: 99 })], // Changed later
      negativeOccurrences: [makeNegOcc({ negative_id: 'nh1', log_date: '2026-03-08', occurred: true, weight_applied: 99 })],
    });

    expect(weekPoints(ctx, closedWs)).toBe(20);
    expect(weekTargetPoints(ctx, closedWs)).toBe(20);
    expect(weekDeduction(ctx, closedWs)).toBe(3);
    expect(weekScore(ctx, closedWs).net).toBe(17);
    expect(resolveWeekGoalTotal(ctx, goal, closedWs)).toBe(200);
  });

  it(ruleTestName('12.5', 'floors weekly net score at 0 when negative deductions exceed earned points and deducts on rest days'), () => {
    const ws = '2026-03-14';
    const action = makeAction({ id: 'a1' });
    const nh = makeNegHabit({ id: 'nh1', weight: 10 });
    const ctx = makeCtx({
      today: '2026-03-16',
      actions: [action],
      actionTargets: [makeTarget({ action_id: 'a1', weekly_target: 10, points_weight: 1 })],
      logs: [makeLog({ action_id: 'a1', log_date: '2026-03-15', quantity: 6 })],
      dayMarks: [makeMark({ day_date: '2026-03-16', kind: 'rest', reason: null })],
      negativeHabits: [nh],
      negativeOccurrences: [
        makeNegOcc({ id: 'o1', negative_id: 'nh1', log_date: '2026-03-16', occurred: true, weight_applied: 10 }),
      ],
    });

    const sc = weekScore(ctx, ws);
    expect(sc.earned).toBe(6);
    expect(sc.deduction).toBe(10);
    expect(sc.net).toBe(0);
    expect(sc.excessDeduction).toBe(4);
    expect(sc.pct).toBe(0);
  });

  it(ruleTestName('12.6', 'tracks clean streak broken even by reasoned hits and reports recording coverage'), () => {
    const nh = makeNegHabit({ id: 'nh1', created_at: '2026-03-02T08:00:00.000Z' });
    // Span: 2026-03-02 .. 2026-03-15 = 14 days
    // Recorded explicitly on 12 days; hit with reason 'travel' on 2026-03-12 -> 3 clean days (13, 14, 15)
    const occs = [];
    for (let i = 0; i < 12; i++) {
      const d = `2026-03-${String(4 + i).padStart(2, '0')}`;
      occs.push(
        makeNegOcc({
          id: `o-${i}`,
          negative_id: 'nh1',
          log_date: d,
          occurred: d === '2026-03-12',
          reason: d === '2026-03-12' ? 'travel' : null,
        }),
      );
    }
    const ctx = makeCtx({
      today: '2026-03-15',
      negativeHabits: [nh],
      negativeOccurrences: occs,
    });

    const res = cleanStreak(ctx, nh);
    expect(res.streak).toBe(3);
    expect(res.recordedDays).toBe(12);
    expect(res.totalDays).toBe(14);
  });
});
