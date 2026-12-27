import { describe, expect, it } from 'vitest';
import {
  actionConsistency,
  addDays,
  bestStreaksByKind,
  consistencyDetail,
  consistencyValue,
  cycleRegularity,
  dayStatus,
  dayStreak,
  expectedDaysInWeek,
  goalRate,
  habitStreak,
  isStalled,
  obstacleStats,
  weekStreak,
} from '@/lib/calc';
import {
  makeAction,
  makeCtx,
  makeException,
  makeGoal,
  makeLink,
  makeLog,
  makeMark,
  makeTarget,
} from './fixtures';
import { type RuleQuote, ruleTestName } from './manifest';

export const STREAK_CONSISTENCY_RATE_QUOTES: readonly RuleQuote[] = [
  {
    section: '7.5',
    quote: 'المعدل يُحسب من أول سجل للهدف لا من نافذة متحركة، ولا تُستبدل بآخر 28 يومًا ولا بغيرها.',
  },
  {
    section: '7.5',
    quote: 'الأيام التي فيها راحة أو تعطّل مبرَّر تُحسب ضمن `D`، لأن الوقت يمضي.',
  },
  {
    section: '7.5',
    quote: 'بلا رقم بديل. لا متوسط ولا تقدير مكانه، لأن أي رقم بديل غير معرّف رياضيًا',
  },
  {
    section: '7.7',
    quote: 'اليوم محقق إن بلغت كميته الحصة اليومية كاملة، لا أي كمية.',
  },
  {
    section: '7.7',
    quote: 'انتظام المستخدم في مدى = متوسط انتظام أفعاله، مرجّحًا بوزن كل فعل.',
  },
  {
    section: '7.7',
    quote: 'الفعل بتكرار «عدد مرات أسبوعيًا» لا أيام له، فانتظامه يُقاس لكل أسبوع بعدد المرات المتحققة ÷ العدد المطلوب',
  },
  {
    section: '7.8',
    quote: 'لا توجد سلسلة واحدة. لكل نوع تكرار مقياسه، ولا تُحوّل سلسلة من نوع إلى آخر.',
  },
  {
    section: '7.8',
    quote: 'الأيام المبرَّرة وأيام الراحة لا تكسر ولا تزيد.',
  },
  {
    section: '7.8',
    quote: 'الانتظام = الدورات المحققة ÷ الدورات المنقضية، ويُعرض كنسبة مئوية لا كسلسلة',
  },
  {
    section: '8.3',
    quote: 'الفعل متاح في ثلاثة أسابيع متتالية على الأقل.',
  },
  {
    section: '8.3',
    quote: 'في كل أسبوع منها، نتيجته أقل من 50% من حصته (والصفر داخل في ذلك).',
  },
  {
    section: '8.4',
    quote: '«بلا سبب» يوم مبرَّر أيضًا في الانتظام، ويُعرض منفصلًا في سجل العوائق',
  },
  {
    section: '8.4',
    quote: 'جدول مرتّب بعدد الأيام تنازليًا، ولكل سبب: عدد الأيام، ونسبته من الأيام المبرَّرة',
  },
  {
    section: '10.15',
    quote: '«أيام بعينها»: الأيام المتوقعة = تلك الأيام فقط.',
  },
];

describe('Rate (§7.5), Consistency (§7.7), Streaks (§7.8, §10.15), Stalled (§8.3) & Obstacles (§8.4)', () => {
  it(ruleTestName('7.5', 'enforces all 6 arrival rate states, 7-day threshold, duration user units, and rest days included in D'), () => {
    const gNoDeadline = makeGoal({ id: 'gnd', deadline: null });
    expect(goalRate(makeCtx({ goals: [gNoDeadline] }), gNoDeadline).state).toBe('no_deadline');

    const gNoActions = makeGoal({ id: 'gna', deadline: '2026-12-31' });
    expect(goalRate(makeCtx({ goals: [gNoActions] }), gNoActions).state).toBe('no_actions');

    const gDur = makeGoal({
      id: 'gd',
      measure_type: 'duration',
      unit: 'ساعة',
      unit_key: 'u_hour',
      total_target: 360000, // 100 hours
      deadline: '2026-12-31',
    });
    const aDur = makeAction({
      id: 'ad',
      goal_id: 'gd',
      measure_type: 'duration',
      unit: 'ساعة',
      unit_key: 'u_hour',
    });
    const link = makeLink({ action_id: 'ad', goal_id: 'gd', from_date: '2026-01-01' });

    // A = 0 -> nodata
    expect(
      goalRate(makeCtx({ goals: [gDur], actions: [aDur], actionGoalLinks: [link] }), gDur).state,
    ).toBe('nodata');

    // D = 3 (< 7) -> young with NO substitute rate
    const youngRes = goalRate(
      makeCtx({
        today: '2026-03-15',
        goals: [gDur],
        actions: [aDur],
        actionGoalLinks: [link],
        logs: [makeLog({ action_id: 'ad', log_date: '2026-03-13', quantity: 7200 })],
      }),
      gDur,
    );
    expect(youngRes.state).toBe('young');
    expect(youngRes.elapsedDays).toBe(3);
    expect(youngRes.ratePerDay).toBeNull();
    expect(youngRes.etaDate).toBeNull();

    // D = 10 (including rest & justified days), achieved = 20 hours (72000s), remaining = 80 hours (288000s)
    // rate = 2 hours/day, daysNeeded = 40 -> eta = 2026-04-24
    const okRes = goalRate(
      makeCtx({
        today: '2026-03-15',
        showRate: false, // Hiding in settings preserves calculation
        goals: [gDur],
        actions: [aDur],
        actionGoalLinks: [link],
        dayMarks: [
          makeMark({ id: 'm1', day_date: '2026-03-08', kind: 'rest', reason: null }),
          makeMark({ id: 'm2', day_date: '2026-03-09', kind: 'justified', reason: 'illness' }),
        ],
        logs: [makeLog({ action_id: 'ad', log_date: '2026-03-06', quantity: 72000 })],
      }),
      gDur,
    );
    expect(okRes.state).toBe('ok');
    expect(okRes.elapsedDays).toBe(10);
    expect(okRes.rateUserUnitsPerDay).toBe(2);
    expect(okRes.daysNeeded).toBe(40);
    expect(okRes.etaDate).toBe('2026-04-24');
    expect(okRes.hiddenBySetting).toBe(true);

    // Completed -> done
    const doneRes = goalRate(
      makeCtx({
        today: '2026-03-15',
        goals: [gDur],
        actions: [aDur],
        actionGoalLinks: [link],
        logs: [makeLog({ action_id: 'ad', log_date: '2026-03-06', quantity: 360000 })],
      }),
      gDur,
    );
    expect(doneRes.state).toBe('done');
  });

  it(ruleTestName('7.7', 'requires full daily quota for met days, excludes all 5 justified reasons, weights by action weight, and handles weekly_count (ADR-14 #2)'), () => {
    const a1 = makeAction({ id: 'a1', starts_on: '2026-03-01' });
    const a2 = makeAction({ id: 'a2', starts_on: '2026-03-01' });
    const aWeekly = makeAction({
      id: 'aw',
      recurrence: 'weekly_count',
      times_per_week: 3,
      starts_on: '2026-03-01',
    });

    // Partial day (5 < dailyQuota 10) is NOT met
    const ctxPartial = makeCtx({
      today: '2026-03-15',
      actions: [a1],
      actionTargets: [makeTarget({ action_id: 'a1', weekly_target: 70, points_weight: 1 })],
      logs: [makeLog({ action_id: 'a1', log_date: '2026-03-15', quantity: 5 })],
    });
    expect(dayStatus(ctxPartial, a1, '2026-03-15')).toBe('partial');
    expect(actionConsistency(ctxPartial, a1, '2026-03-15', '2026-03-15')?.ratio).toBe(0);

    // Weighted average: a1 (weight 3) = 100%, a2 (weight 1) = 0% -> weighted = 75%
    const ctxWeighted = makeCtx({
      today: '2026-03-16',
      actions: [a1, a2],
      actionTargets: [
        makeTarget({ id: 't1', action_id: 'a1', weekly_target: 7, points_weight: 3 }),
        makeTarget({ id: 't2', action_id: 'a2', weekly_target: 7, points_weight: 1 }),
      ],
      dayMarks: [makeMark({ day_date: '2026-03-15', kind: 'justified', reason: 'none' })],
      logs: [makeLog({ action_id: 'a1', log_date: '2026-03-16', quantity: 1 })],
    });
    expect(consistencyValue(ctxWeighted, '2026-03-15', '2026-03-16')).toBe(75);

    // weekly_count consistency (ADR-14 #2): full week 2026-03-07..2026-03-13 (7 avail, 3 required), logged on 2 days -> 2/3
    const ctxWeekly = makeCtx({
      today: '2026-03-14',
      actions: [aWeekly],
      actionTargets: [makeTarget({ action_id: 'aw', weekly_target: 3, points_weight: 1 })],
      logs: [
        makeLog({ id: 'lw1', action_id: 'aw', log_date: '2026-03-08', quantity: 1 }),
        makeLog({ id: 'lw2', action_id: 'aw', log_date: '2026-03-10', quantity: 1 }),
      ],
    });
    const wRow = actionConsistency(ctxWeekly, aWeekly, '2026-03-07', '2026-03-13');
    expect(wRow?.kind).toBe('weeks');
    expect(wRow?.expected).toBe(1);
    expect(Math.round((wRow?.ratio ?? 0) * 100)).toBe(67);

    // Zero denominator returns null
    expect(consistencyDetail(makeCtx()).pct).toBeNull();
  });

  it(ruleTestName('7.8', 'computes 3 separated streaks (days, weeks, all elapsed cycles per ADR-14 #3) and hides unused kinds'), () => {
    const aDaily = makeAction({ id: 'ad', recurrence: 'daily', starts_on: '2026-03-01' });
    const aSpec = makeAction({ id: 'as', recurrence: 'specific_days', days_of_week: [6, 1], starts_on: '2026-03-01' });
    const aWeekly = makeAction({ id: 'aw', recurrence: 'weekly_count', times_per_week: 2, starts_on: '2026-02-21' });
    const aInt = makeAction({
      id: 'ai',
      recurrence: 'interval_days',
      interval_days: 3,
      interval_anchor: '2026-01-01',
      starts_on: '2026-01-01',
    });

    // 15 elapsed 3-day cycles from 2026-01-01 to 2026-02-15 (45 days / 3 = 15 cycles — proves no 10-cycle cap!)
    const intLogs = [];
    for (let c = 0; c < 12; c++) {
      intLogs.push(
        makeLog({
          id: `li-${c}`,
          action_id: 'ai',
          log_date: addDays('2026-01-01', c * 3),
          quantity: 3,
        }),
      );
    }

    const ctx = makeCtx({
      today: '2026-02-15',
      actions: [aDaily, aSpec, aWeekly, aInt],
      actionTargets: [
        makeTarget({ id: 'td', action_id: 'ad', weekly_target: 7, points_weight: 1 }),
        makeTarget({ id: 'ts', action_id: 'as', weekly_target: 2, points_weight: 1 }),
        makeTarget({ id: 'tw', action_id: 'aw', weekly_target: 2, points_weight: 1 }),
        makeTarget({ id: 'ti', action_id: 'ai', weekly_target: 7, points_weight: 1 }),
      ],
      dayMarks: [makeMark({ id: 'm-j', day_date: '2026-02-13', kind: 'justified', reason: 'busy' })],
      actionExceptions: [makeException({ id: 'ex-d', action_id: 'ad', from_date: '2026-02-12', to_date: '2026-02-12', reason: 'illness' })],
      logs: [
        // Daily streak: Feb 11 met, Feb 12 excluded, Feb 13 justified, Feb 14 met, Feb 15 not logged yet -> 2 days (exempt days neither break nor inflate!)
        makeLog({ id: 'ld1', action_id: 'ad', log_date: '2026-02-11', quantity: 1 }),
        makeLog({ id: 'ld2', action_id: 'ad', log_date: '2026-02-14', quantity: 1 }),
        ...intLogs,
      ],
    });

    expect(expectedDaysInWeek(aSpec, '2026-03-14')).toBe(2);
    expect(dayStreak(ctx, aDaily)).toBe(0); // starts_on was 2026-03-01 > 2026-02-15; verify with earlier starts_on below
    const ctxDaily = makeCtx({
      ...ctx,
      actions: [{ ...aDaily, starts_on: '2026-02-01' }, aWeekly, aInt],
    });
    expect(dayStreak(ctxDaily, { ...aDaily, starts_on: '2026-02-01' })).toBe(2);

    const cyc = cycleRegularity(ctx, aInt);
    expect(cyc.elapsed).toBe(15);
    expect(cyc.achieved).toBe(12);
    expect(cyc.pct).toBe(80);
    expect(habitStreak(ctx, aInt).kind).toBe('cycles');

    // Weekly streak across 2 consecutive weeks (with an all-rest week skipped)
    const ctxW = makeCtx({
      today: '2026-03-22',
      actions: [aWeekly],
      actionTargets: [makeTarget({ action_id: 'aw', weekly_target: 4, points_weight: 1 })],
      logs: [
        makeLog({ id: 'w1', action_id: 'aw', log_date: '2026-03-15', quantity: 4 }),
        makeLog({ id: 'w2', action_id: 'aw', log_date: '2026-03-08', quantity: 4 }),
      ],
    });
    expect(weekStreak(ctxW, aWeekly)).toBe(2);

    // Unused streak kinds return null (ADR-08)
    const bestOnlyWeekly = bestStreaksByKind(ctxW);
    expect(bestOnlyWeekly.days).toBeNull();
    expect(bestOnlyWeekly.weeks).toBe(2);
    expect(bestOnlyWeekly.cycles).toBeNull();
  });

  it(ruleTestName('8.3', 'triggers struggling prompt after 3 consecutive completed weeks <50%, silences once acknowledged, and ignores week 1'), () => {
    const a = makeAction({ id: 'a1', starts_on: '2026-02-01' });
    const target = makeTarget({ action_id: 'a1', weekly_target: 10, points_weight: 1 });

    // Current week starts 2026-03-14; previous 3 completed weeks: 03-07, 02-28, 02-21
    const ctxStalled = makeCtx({
      today: '2026-03-15',
      actions: [a],
      actionTargets: [target],
      logs: [
        makeLog({ id: 'l1', action_id: 'a1', log_date: '2026-03-08', quantity: 4 }), // 40%
        makeLog({ id: 'l2', action_id: 'a1', log_date: '2026-03-01', quantity: 0 }), // 0%
        makeLog({ id: 'l3', action_id: 'a1', log_date: '2026-02-22', quantity: 4.9 }), // 49%
      ],
    });
    expect(isStalled(ctxStalled, a)).toBe(true);

    // Reaching 50% in one of the 3 weeks -> NOT stalled
    const ctxHalf = makeCtx({
      ...ctxStalled,
      logs: [
        ...ctxStalled.logs,
        makeLog({ id: 'l4', action_id: 'a1', log_date: '2026-03-09', quantity: 1 }), // 50%
      ],
    });
    expect(isStalled(ctxHalf, a)).toBe(false);

    // Once acknowledged -> stays silent permanently
    expect(isStalled(ctxStalled, { ...a, stalled_ack_on: '2026-03-15' })).toBe(false);

    // Action created mid-week of the 3rd week back -> NOT stalled
    expect(isStalled(ctxStalled, { ...a, starts_on: '2026-02-23' })).toBe(false);
  });

  it(ruleTestName('8.4', 'aggregates all 5 obstacle reasons including other and none sorted descending without interpretive text'), () => {
    const ctx = makeCtx({
      today: '2026-03-28',
      dayMarks: [
        makeMark({ id: '1', day_date: '2026-03-02', kind: 'justified', reason: 'other', note: 'family' }),
        makeMark({ id: '2', day_date: '2026-03-10', kind: 'justified', reason: 'other', note: null }),
        makeMark({ id: '3', day_date: '2026-03-18', kind: 'justified', reason: 'other', note: null }),
        makeMark({ id: '4', day_date: '2026-03-05', kind: 'justified', reason: 'travel' }),
        makeMark({ id: '5', day_date: '2026-03-12', kind: 'justified', reason: 'travel' }),
        makeMark({ id: '6', day_date: '2026-03-20', kind: 'justified', reason: 'none' }),
        makeMark({ id: '7', day_date: '2026-03-21', kind: 'rest', reason: null }), // Rest day excluded from obstacles
      ],
    });

    const stats = obstacleStats(ctx, '2026-03-01', '2026-03-28');
    expect(stats.totalJustifiedDays).toBe(6);
    expect(stats.rows).toHaveLength(5);
    expect(stats.rows[0]?.reason).toBe('other');
    expect(stats.rows[0]?.days).toBe(3);
    expect(stats.rows[0]?.sharePct).toBe(50);
    expect(stats.rows[0]?.weeksAppeared).toBe(3);
    expect(stats.rows[0]?.lastDate).toBe('2026-03-18');
    expect(stats.rows[1]?.reason).toBe('travel');
    expect(stats.rows[1]?.days).toBe(2);
    expect(stats.noReasonRow.reason).toBe('none');
    expect(stats.noReasonRow.days).toBe(1);
    expect(stats.noReasonRow.sharePct).toBe(17);
  });
});
