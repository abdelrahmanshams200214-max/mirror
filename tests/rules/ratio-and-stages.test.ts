import { describe, expect, it } from 'vitest';
import {
  childrenTargetSummary,
  goalPct,
  goalRatio,
  goalRemaining,
  periodProgress,
  stageStats,
  timeRemainingDays,
} from '@/lib/calc';
import {
  makeAction,
  makeCtx,
  makeGoal,
  makeLink,
  makeLog,
  makePeriod,
  makeStage,
} from './fixtures';
import { type RuleQuote, ruleTestName } from './manifest';

export const RATIO_AND_STAGES_QUOTES: readonly RuleQuote[] = [
  {
    section: '4.3',
    quote: 'النسبة: عدد المراحل المكتملة ÷ (عدد المراحل النشطة + عدد المراحل المكتملة).',
  },
  {
    section: '7.2',
    quote: 'النسبة تُعرض كما هي ولو تجاوزت 100%: 112% رقم صحيح ويُعرض. لا سقف.',
  },
  {
    section: '7.2',
    quote: 'هدف بأربع مراحل أُتمت اثنتان، فالنسبة 2 ÷ 4 = 50%، لا 100%.',
  },
  {
    section: '7.2',
    quote: 'الحالة مشتقة لا محفوظة، فإن نزلت النسبة بعد تصحيح عاد مفتوحًا، ويبقى سجل الإكمال في تاريخه.',
  },
  {
    section: '7.3',
    quote: 'المتبقي لا يُعرض سالبًا أبدًا في الشريط، لكن يُذكر التجاوز نصًّا.',
  },
  {
    section: '7.4',
    quote: 'إن انتهى الموعد: «انتهى الموعد منذ 9 أيام». لا كلمة «متأخر».',
  },
  {
    section: '7.9',
    quote: 'أب هدفه 600 صفحة وأبناؤه سجّلوا 63، فالنسبة 63 ÷ 600 = 11%.',
  },
  {
    section: '7.9',
    quote: 'الأب إن كانت له أفعال مباشرة، فنسبته من أفعاله هو، ولا تُجمع مع الأبناء.',
  },
  {
    section: '7.12',
    quote: 'نسبة الهدف = مجموع كميات السجل الواقعة داخل فترات الربط ÷ الهدف الكلي. لا يُحتسب سجل قبل الربط ولا سجل بعد فكّه.',
  },
  {
    section: '7.12',
    quote: 'الفعل المستقل يظهر في شاشة اليوم، ويُحسب في النقاط الأسبوعية والانتظام والسلسلة والخريطة، ولا يدخل في نسبة أي هدف.',
  },
  {
    section: '7.13',
    quote: 'لا يُشتق الانتظام من منجز الهدف، ولا العكس. انتظام 100% مع أهداف 0% حالة مشروعة وتُعرض كما هي (7.12).',
  },
  {
    section: '10.9',
    quote: 'إلغاء مرحلة نشطة: تخرج من المقام ومن البسط معًا، لأنها لم تكن مكتملة أصلًا.',
  },
  {
    section: '10.9',
    quote: 'إلغاء مرحلة مكتملة: يُخصم إكمالها من البسط، وتبقى في المقام، فتنقص النسبة.',
  },
  {
    section: '10.24',
    quote: 'لا يُعرض صفر% مكان النسبة، لأن الصفر يعني «لم يُسجّل شيء» وهذا مختلف عن «لا شيء يُحسب».',
  },
];

describe('Goal Ratios (§7.2–§7.4, §7.9, §7.12, §10.24) & Stages (§4.3, §10.9, ADR-01)', () => {
  it(ruleTestName('7.2', 'displays uncapped 112% ratio, zero remaining, and derived completion reverting on correction'), () => {
    const goal = makeGoal({ id: 'g1', total_target: 100 });
    const action = makeAction({ id: 'a1', goal_id: 'g1' });
    const link = makeLink({ action_id: 'a1', goal_id: 'g1', from_date: '2026-01-01' });

    const ctxOver = makeCtx({
      goals: [goal],
      actions: [action],
      actionGoalLinks: [link],
      logs: [makeLog({ id: 'l1', action_id: 'a1', log_date: '2026-03-10', quantity: 112 })],
    });
    const resOver = goalRatio(ctxOver, goal);
    expect(resOver.pct).toBe(112);
    expect(resOver.remaining).toBe(0);
    expect(resOver.exceededBy).toBe(12);
    expect(resOver.isCompleted).toBe(true);
    expect(goalRemaining(ctxOver, goal)).toBe(0);

    // Day-scoped correction lowers ratio to 80% -> derived completion reverts to false
    const ctxCorrected = makeCtx({
      goals: [goal],
      actions: [action],
      actionGoalLinks: [link],
      logs: [
        makeLog({ id: 'l1', action_id: 'a1', log_date: '2026-03-10', quantity: 112, server_updated_at: '2026-03-10T08:00:00Z' }),
        makeLog({
          id: 'c1',
          action_id: 'a1',
          log_date: '2026-03-10',
          quantity: 80,
          kind: 'correction',
          scope: 'day',
          supersedes: ['l1'],
          server_updated_at: '2026-03-10T10:00:00Z',
        }),
      ],
    });
    const resCorr = goalRatio(ctxCorrected, goal);
    expect(resCorr.pct).toBe(80);
    expect(resCorr.remaining).toBe(20);
    expect(resCorr.isCompleted).toBe(false);
  });

  it(ruleTestName('7.4', 'computes signed days remaining to deadline (positive, negative, null)'), () => {
    expect(timeRemainingDays('2026-05-16', '2026-03-15')).toBe(62);
    expect(timeRemainingDays('2026-03-06', '2026-03-15')).toBe(-9);
    expect(timeRemainingDays(null, '2026-03-15')).toBeNull();
  });

  it(ruleTestName('7.9', 'computes literal parent example: parent 600, united children logged 63 -> 11% (not 35%), target summary 180 of 600'), () => {
    const parent = makeGoal({ id: 'gp', total_target: 600, unit: 'صفحة' });
    const c1 = makeGoal({ id: 'gc1', parent_goal_id: 'gp', total_target: 100, unit: 'صفحة' });
    const c2 = makeGoal({ id: 'gc2', parent_goal_id: 'gp', total_target: 80, unit: 'صفحة' });
    const cDiff = makeGoal({ id: 'gc3', parent_goal_id: 'gp', total_target: 10, unit: 'دورة' });
    const a1 = makeAction({ id: 'a1', goal_id: 'gc1', unit: 'صفحة' });
    const a2 = makeAction({ id: 'a2', goal_id: 'gc2', unit: 'صفحة' });
    const a3 = makeAction({ id: 'a3', goal_id: 'gc3', unit: 'دورة' });

    const ctx = makeCtx({
      goals: [parent, c1, c2, cDiff],
      actions: [a1, a2, a3],
      actionGoalLinks: [
        makeLink({ id: 'l1', action_id: 'a1', goal_id: 'gc1', from_date: '2026-01-01' }),
        makeLink({ id: 'l2', action_id: 'a2', goal_id: 'gc2', from_date: '2026-01-01' }),
        makeLink({ id: 'l3', action_id: 'a3', goal_id: 'gc3', from_date: '2026-01-01' }),
      ],
      logs: [
        makeLog({ id: 'lg1', action_id: 'a1', log_date: '2026-03-10', quantity: 40 }),
        makeLog({ id: 'lg2', action_id: 'a2', log_date: '2026-03-10', quantity: 23 }),
        makeLog({ id: 'lg3', action_id: 'a3', log_date: '2026-03-10', quantity: 5 }),
      ],
    });

    expect(goalPct(ctx, parent)).toBe(11);
    expect(goalRemaining(ctx, parent)).toBe(537);
    const summary = childrenTargetSummary(ctx, parent);
    expect(summary.childrenTargetSum).toBe(180);
    expect(summary.parentTarget).toBe(600);
    expect(summary.unitedCount).toBe(2);
    expect(summary.excludedCount).toBe(1);
  });

  it(ruleTestName('7.9', 'uses only own actions when parent has direct actions (never sums with children)'), () => {
    const parent = makeGoal({ id: 'gp', total_target: 600 });
    const child = makeGoal({ id: 'gc', parent_goal_id: 'gp', total_target: 200 });
    const ap = makeAction({ id: 'ap', goal_id: 'gp' });
    const ac = makeAction({ id: 'ac', goal_id: 'gc' });

    const ctx = makeCtx({
      goals: [parent, child],
      actions: [ap, ac],
      actionGoalLinks: [
        makeLink({ id: 'l1', action_id: 'ap', goal_id: 'gp', from_date: '2026-01-01' }),
        makeLink({ id: 'l2', action_id: 'ac', goal_id: 'gc', from_date: '2026-01-01' }),
      ],
      logs: [
        makeLog({ id: 'lg1', action_id: 'ap', log_date: '2026-03-10', quantity: 60 }),
        makeLog({ id: 'lg2', action_id: 'ac', log_date: '2026-03-10', quantity: 63 }),
      ],
    });

    expect(goalPct(ctx, parent)).toBe(10);
    expect(goalRemaining(ctx, parent)).toBe(540);
  });

  it(ruleTestName('10.24', 'returns no_united_children (pct: null, not 0%) when parent has only non-matching children'), () => {
    const parent = makeGoal({ id: 'gp', total_target: 600, unit: 'صفحة' });
    const c1 = makeGoal({ id: 'gc1', parent_goal_id: 'gp', total_target: 20, unit: 'دورة' });
    const c2 = makeGoal({ id: 'gc2', parent_goal_id: 'gp', total_target: 10, unit: 'كتاب' });

    const ctx = makeCtx({ goals: [parent, c1, c2] });
    const res = goalRatio(ctx, parent);
    expect(res.status).toBe('no_united_children');
    expect(res.pct).toBeNull();
    expect(res.excludedChildrenCount).toBe(2);
  });

  it(ruleTestName('7.12', 'respects action_goal_links windows strictly and NEVER clips by period dates (ADR-07 #3)'), () => {
    const period = makePeriod({ id: 'p1', starts_on: '2026-02-01', ends_on: '2026-02-28' });
    const goal = makeGoal({ id: 'g1', period_id: 'p1', total_target: 100 });
    const linked = makeAction({ id: 'a1', goal_id: 'g1', is_paused: true });
    const standalone = makeAction({ id: 'a2', goal_id: null });

    const ctx = makeCtx({
      today: '2026-03-20',
      periods: [period],
      goals: [goal],
      actions: [linked, standalone],
      actionGoalLinks: [
        makeLink({ id: 'w1', action_id: 'a1', goal_id: 'g1', from_date: '2026-01-10', to_date: '2026-01-20' }),
        makeLink({ id: 'w2', action_id: 'a1', goal_id: 'g1', from_date: '2026-03-05', to_date: null }),
      ],
      logs: [
        makeLog({ id: 'l-before', action_id: 'a1', log_date: '2026-01-05', quantity: 50 }), // Before link
        makeLog({ id: 'l-w1', action_id: 'a1', log_date: '2026-01-15', quantity: 15 }), // In window 1 (outside period!)
        makeLog({ id: 'l-gap', action_id: 'a1', log_date: '2026-02-10', quantity: 40 }), // In gap between windows
        makeLog({ id: 'l-w2', action_id: 'a1', log_date: '2026-03-10', quantity: 25 }), // In window 2 (paused action still counts)
        makeLog({ id: 'l-std', action_id: 'a2', log_date: '2026-03-10', quantity: 90 }), // Standalone action
      ],
    });

    // Only l-w1 (15) + l-w2 (25) = 40 -> 40%
    expect(goalPct(ctx, goal)).toBe(40);
    expect(goalRemaining(ctx, goal)).toBe(60);
  });

  it(ruleTestName('4.3', 'computes 2 of 4 stages as 50% (not 100%) and applies ADR-01 / §10.9 cancellation rules'), () => {
    const g = makeGoal({ id: 'gs', measure_type: 'stages', unit: 'مرحلة', total_target: 4 });

    // Literal §7.2 example: 2 done of 4 -> 50%
    const sHalf = [
      makeStage({ id: 's1', goal_id: 'gs', status: 'done', completed_on: '2026-03-01' }),
      makeStage({ id: 's2', goal_id: 'gs', status: 'done', completed_on: '2026-03-02' }),
      makeStage({ id: 's3', goal_id: 'gs', status: 'active' }),
      makeStage({ id: 's4', goal_id: 'gs', status: 'active' }),
    ];
    expect(goalPct(makeCtx({ goals: [g], stages: sHalf }), g)).toBe(50);

    // ADR-01 / §10.9: cancelling a COMPLETED stage keeps it in denominator (1 / 4 = 25%)
    const sCancelDone = [
      makeStage({ id: 's1', goal_id: 'gs', status: 'done', completed_on: '2026-03-01' }),
      makeStage({ id: 's2', goal_id: 'gs', status: 'cancelled', completed_on: '2026-03-02', cancelled_on: '2026-03-05' }),
      makeStage({ id: 's3', goal_id: 'gs', status: 'active' }),
      makeStage({ id: 's4', goal_id: 'gs', status: 'active' }),
    ];
    const stDoneCancel = stageStats(sCancelDone, 'gs');
    expect(stDoneCancel.done).toBe(1);
    expect(stDoneCancel.total).toBe(4);
    expect(stDoneCancel.pct).toBe(25);

    // ADR-01 / §10.9: cancelling an ACTIVE never-completed stage removes it from numerator & denominator (1 / 3 = 33%)
    const sCancelActive = [
      makeStage({ id: 's1', goal_id: 'gs', status: 'done', completed_on: '2026-03-01' }),
      makeStage({ id: 's2', goal_id: 'gs', status: 'cancelled', completed_on: null, cancelled_on: '2026-03-05' }),
      makeStage({ id: 's3', goal_id: 'gs', status: 'active' }),
      makeStage({ id: 's4', goal_id: 'gs', status: 'active' }),
    ];
    const stActiveCancel = stageStats(sCancelActive, 'gs');
    expect(stActiveCancel.done).toBe(1);
    expect(stActiveCancel.total).toBe(3);
    expect(stActiveCancel.pct).toBe(33);

    // All stages cancelled without completion -> T=0, no division by zero
    const sAllCancelled = [
      makeStage({ id: 's1', goal_id: 'gs', status: 'cancelled', completed_on: null, cancelled_on: '2026-03-05' }),
    ];
    const rZero = goalRatio(makeCtx({ goals: [g], stages: sAllCancelled }), g);
    expect(rZero.status).toBe('no_calculable_stages');
    expect(rZero.pct).toBeNull();
    expect(Number.isNaN(rZero.exactRatio)).toBe(false);
  });

  it(ruleTestName('7.13', 'computes period progress as sum(achieved)/sum(total) for same unit and null for mixed units'), () => {
    const period = makePeriod({ id: 'p1' });
    const g1 = makeGoal({ id: 'g1', period_id: 'p1', total_target: 100, unit: 'صفحة' });
    const g2 = makeGoal({ id: 'g2', period_id: 'p1', total_target: 300, unit: 'صفحة' });
    const a1 = makeAction({ id: 'a1', goal_id: 'g1', unit: 'صفحة' });
    const a2 = makeAction({ id: 'a2', goal_id: 'g2', unit: 'صفحة' });

    const ctxSame = makeCtx({
      periods: [period],
      goals: [g1, g2],
      actions: [a1, a2],
      actionGoalLinks: [
        makeLink({ id: 'l1', action_id: 'a1', goal_id: 'g1', from_date: '2026-01-01' }),
        makeLink({ id: 'l2', action_id: 'a2', goal_id: 'g2', from_date: '2026-01-01' }),
      ],
      logs: [
        makeLog({ id: 'lg1', action_id: 'a1', log_date: '2026-03-10', quantity: 100 }),
        makeLog({ id: 'lg2', action_id: 'a2', log_date: '2026-03-10', quantity: 0 }),
      ],
    });
    // Weighted sum: (100+0)/(100+300) = 25%, NOT average of (100% + 0%)/2 = 50%
    const sameRes = periodProgress(ctxSame, period);
    expect(sameRes.mixedUnits).toBe(false);
    expect(sameRes.pct).toBe(25);

    // Mixed units -> no unified period bar
    const gMixed = makeGoal({ id: 'g3', period_id: 'p1', measure_type: 'duration', unit: 'ساعة', unit_key: 'u_hour', total_target: 36000 });
    const mixedRes = periodProgress(makeCtx({ periods: [period], goals: [g1, gMixed] }), period);
    expect(mixedRes.mixedUnits).toBe(true);
    expect(mixedRes.pct).toBeNull();
  });
});
