import { describe, expect, it } from 'vitest';
import {
  addDays,
  dayOfWeek,
  dayTotal,
  deriveUnitKey,
  diffDays,
  hasLiveLogOnDate,
  isActionExcluded,
  isIsoDate,
  isJustifiedDay,
  isRestDay,
  isValidIanaTimezone,
  localDateInTimezone,
  toCanonicalUnits,
  toUserUnits,
  weekDates,
  weekEndOf,
  weekStartOf,
} from '@/lib/calc';
import { makeAction, makeCtx, makeException, makeLog, makeMark } from './fixtures';
import { type RuleQuote, ruleTestName } from './manifest';

export const LEDGER_AND_DATE_QUOTES: readonly RuleQuote[] = [
  {
    section: '3.4',
    quote: 'كل زيادة صف مستقل بمعرّفه ووقته.',
  },
  {
    section: '3.4',
    quote: 'الإلغاء لا يحذف: الصفوف الملغاة تُعلَّم `voided = true` مع وقت الإلغاء وتبقى في الجدول.',
  },
  {
    section: '3.5',
    quote: 'اليوم المبرَّر لا يُحسب ضمن التوقعات ولا يكسر السلسلة',
  },
  {
    section: '3.5',
    quote: 'بلا سبب = `none`، قيمة محفوظة صريحة لا غياب قيمة.',
  },
  {
    section: '4.2',
    quote: 'التخزين في القاعدة: الثواني، و`total_target` بالثواني.',
  },
  {
    section: '7.10',
    quote: '`log_date` تاريخ محلي ثابت: تغيير المنطقة الزمنية لا يعيد كتابة أي يوم سابق.',
  },
  {
    section: '10.25',
    quote: 'استثناء يتقاطع مع يوم راحة أو يوم مبرَّر: يُحسب اليوم مرة واحدة، لا مرتين. لا خصم مزدوج.',
  },
];

describe('Ledger (§3.4), Day Marks & Exceptions (§3.5, §10.25), Units (§4.2) & Dates (§7.10)', () => {
  it(ruleTestName('3.4', 'sums separate append-only entry rows without mutating them'), () => {
    const logs = [
      makeLog({ id: 'l1', quantity: 10, seq: 1 }),
      makeLog({ id: 'l2', quantity: 5, seq: 2 }),
      makeLog({ id: 'l3', quantity: 2.25, seq: 3 }),
    ];
    expect(dayTotal(logs, 'a-1', '2026-03-15')).toBe(17.25);
    expect(hasLiveLogOnDate(logs, 'a-1', '2026-03-15')).toBe(true);
    expect(hasLiveLogOnDate(logs, 'a-1', '2026-03-14')).toBe(false);
  });

  it(ruleTestName('3.4', 'excludes voided rows while keeping them in the ledger and handles explicit zero'), () => {
    const logs = [
      makeLog({ id: 'l1', quantity: 10, voided: true, voided_at: '2026-03-15T10:00:00Z' }),
      makeLog({ id: 'l2', quantity: 0 }),
    ];
    expect(dayTotal(logs, 'a-1', '2026-03-15')).toBe(0);
    expect(hasLiveLogOnDate(logs, 'a-1', '2026-03-15')).toBe(true);
    expect(logs).toHaveLength(2);
  });

  it(ruleTestName('3.4', 'applies row-scoped correction by replacing only the superseded row'), () => {
    const logs = [
      makeLog({ id: 'e1', quantity: 10, seq: 1, server_updated_at: '2026-03-15T08:00:00Z' }),
      makeLog({ id: 'e2', quantity: 4, seq: 2, server_updated_at: '2026-03-15T09:00:00Z' }),
      makeLog({
        id: 'c1',
        kind: 'correction',
        scope: 'row',
        supersedes: ['e1'],
        quantity: 7,
        seq: 3,
        server_updated_at: '2026-03-15T10:00:00Z',
      }),
    ];
    expect(dayTotal(logs, 'a-1', '2026-03-15')).toBe(11);
  });

  it(ruleTestName('3.4', 'applies multi-target row-scoped correction superseding [e1, e2] once without double-counting'), () => {
    const baseLogs = [
      makeLog({ id: 'e1', quantity: 4, seq: 1, server_updated_at: '2026-03-15T08:00:00Z' }),
      makeLog({ id: 'e2', quantity: 6, seq: 2, server_updated_at: '2026-03-15T09:00:00Z' }),
      makeLog({
        id: 'c1',
        kind: 'correction',
        scope: 'row',
        supersedes: ['e1', 'e2'],
        quantity: 10,
        seq: 3,
        server_updated_at: '2026-03-15T10:00:00Z',
      }),
    ];
    expect(dayTotal(baseLogs, 'a-1', '2026-03-15')).toBe(10);

    const withUntouched = [
      ...baseLogs,
      makeLog({ id: 'e3', quantity: 3, seq: 4, server_updated_at: '2026-03-15T11:00:00Z' }),
    ];
    expect(dayTotal(withUntouched, 'a-1', '2026-03-15')).toBe(13);
  });

  it(ruleTestName('3.4', 'applies chained row-scoped corrections c2 -> c1 -> e1 transitively'), () => {
    const chainedLogs = [
      makeLog({ id: 'e1', quantity: 4, seq: 1, server_updated_at: '2026-03-15T08:00:00Z' }),
      makeLog({
        id: 'c1',
        kind: 'correction',
        scope: 'row',
        supersedes: ['e1'],
        quantity: 7,
        seq: 2,
        server_updated_at: '2026-03-15T09:00:00Z',
      }),
      makeLog({
        id: 'c2',
        kind: 'correction',
        scope: 'row',
        supersedes: ['c1'],
        quantity: 12,
        seq: 3,
        server_updated_at: '2026-03-15T10:00:00Z',
      }),
    ];
    expect(dayTotal(chainedLogs, 'a-1', '2026-03-15')).toBe(12);

    const withUntouched = [
      ...chainedLogs,
      makeLog({ id: 'e2', quantity: 3, seq: 4, server_updated_at: '2026-03-15T11:00:00Z' }),
    ];
    expect(dayTotal(withUntouched, 'a-1', '2026-03-15')).toBe(15);
  });

  it(ruleTestName('3.4', 'resolves concurrent row-scoped corrections on the same target by latest server_updated_at only'), () => {
    const e1 = makeLog({ id: 'e1', quantity: 4, seq: 1, server_updated_at: '2026-03-15T08:00:00Z' });
    const cOlder = makeLog({
      id: 'c1',
      kind: 'correction',
      scope: 'row',
      supersedes: ['e1'],
      quantity: 7,
      seq: 2,
      server_updated_at: '2026-03-15T09:00:00Z',
    });
    const cNewer = makeLog({
      id: 'c2',
      kind: 'correction',
      scope: 'row',
      supersedes: ['e1'],
      quantity: 9,
      seq: 3,
      server_updated_at: '2026-03-15T10:00:00Z',
    });
    expect(dayTotal([e1, cOlder, cNewer], 'a-1', '2026-03-15')).toBe(9);
    expect(dayTotal([cNewer, cOlder, e1], 'a-1', '2026-03-15')).toBe(9);
  });

  it(ruleTestName('3.4', 'applies latest server_updated_at day-scoped correction without summing with entries'), () => {
    const logs = [
      makeLog({ id: 'e1', quantity: 10, server_updated_at: '2026-03-15T08:00:00Z' }),
      makeLog({
        id: 'cd1',
        kind: 'correction',
        scope: 'day',
        supersedes: ['e1'],
        quantity: 6,
        server_updated_at: '2026-03-15T09:00:00Z',
      }),
      makeLog({
        id: 'cd2',
        kind: 'correction',
        scope: 'day',
        supersedes: ['e1'],
        quantity: 8.5,
        server_updated_at: '2026-03-15T11:00:00Z',
      }),
    ];
    expect(dayTotal(logs, 'a-1', '2026-03-15')).toBe(8.5);
  });

  it(ruleTestName('3.5', 'treats all 5 day_marks reasons (including other and none) as justified'), () => {
    const reasons = ['travel', 'illness', 'busy', 'other', 'none'] as const;
    const marks = reasons.map((reason, idx) =>
      makeMark({
        id: `dm-${idx}`,
        day_date: addDays('2026-03-10', idx),
        kind: 'justified',
        reason,
      }),
    );
    const ctx = makeCtx({ dayMarks: marks, restWeekday: 5 });

    for (let i = 0; i < reasons.length; i++) {
      const d = addDays('2026-03-10', i);
      expect(isJustifiedDay(ctx, d)).toBe(true);
      expect(isRestDay(ctx, d)).toBe(false);
    }
    // Friday (dow=5) without a justified mark is a weekly rest day
    expect(dayOfWeek('2026-03-20')).toBe(5);
    expect(isRestDay(ctx, '2026-03-20')).toBe(true);
    expect(isJustifiedDay(ctx, '2026-03-20')).toBe(false);
  });

  it(ruleTestName('10.25', 'clips action exceptions before starts_on and handles single/range days'), () => {
    const action = makeAction({ id: 'a-1', starts_on: '2026-03-10' });
    const ctx = makeCtx({
      actions: [action],
      actionExceptions: [
        makeException({
          action_id: 'a-1',
          from_date: '2026-03-05',
          to_date: '2026-03-12',
          reason: 'illness',
        }),
      ],
    });
    expect(isActionExcluded(ctx, action, '2026-03-08')).toBe(false);
    expect(isActionExcluded(ctx, action, '2026-03-10')).toBe(true);
    expect(isActionExcluded(ctx, action, '2026-03-12')).toBe(true);
    expect(isActionExcluded(ctx, action, '2026-03-13')).toBe(false);
  });

  it(ruleTestName('4.2', 'converts duration units (hours=3600s, minutes=60s) and derives unit keys'), () => {
    expect(deriveUnitKey('ساعة')).toBe('u_hour');
    expect(deriveUnitKey('دقيقة')).toBe('u_minute');
    expect(deriveUnitKey('تمرين')).toBeNull();
    expect(toCanonicalUnits(8, 'duration', 'u_hour')).toBe(28800);
    expect(toUserUnits(36000, 'duration', 'u_hour')).toBe(10);
    expect(toCanonicalUnits(45, 'duration', 'u_minute')).toBe(2700);
    expect(toUserUnits(2700, 'duration', 'u_minute')).toBe(45);
    expect(toUserUnits(12, 'count', 'u_page')).toBe(12);
  });

  it(ruleTestName('7.10', 'computes local day across midnight and DST boundaries without UTC slicing'), () => {
    // 2026-03-15T22:30:00Z is already 2026-03-16 00:30 in Africa/Cairo (UTC+2)
    // and still 2026-03-15 18:30 in America/New_York (EDT UTC-4 after Mar 8 DST)
    const instant = Date.UTC(2026, 2, 15, 22, 30, 0);
    expect(localDateInTimezone(instant, 'Africa/Cairo')).toBe('2026-03-16');
    expect(localDateInTimezone(instant, 'America/New_York')).toBe('2026-03-15');

    // US Spring-Forward DST day (2026-03-08) & Fall-Back DST day (2026-11-01)
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09');
    expect(diffDays('2026-03-08', '2026-03-09')).toBe(1);
    expect(addDays('2026-11-01', 1)).toBe('2026-11-02');
    expect(diffDays('2026-11-01', '2026-11-02')).toBe(1);

    // Egypt DST transition (last Friday of April: 2026-04-24)
    const egyptDst = Date.UTC(2026, 3, 23, 22, 30, 0);
    expect(localDateInTimezone(egyptDst, 'Africa/Cairo')).toBe('2026-04-24');

    expect(isIsoDate('2026-02-29')).toBe(false);
    expect(isIsoDate('2024-02-29')).toBe(true);
    expect(isValidIanaTimezone('Africa/Cairo')).toBe(true);
    expect(isValidIanaTimezone('Mars/Olympus')).toBe(false);

    // Saturday week start (6): 2026-03-15 (Sunday) belongs to week starting 2026-03-14 (Saturday)
    expect(weekStartOf('2026-03-15', 6)).toBe('2026-03-14');
    expect(weekEndOf('2026-03-14')).toBe('2026-03-20');
    expect(weekDates('2026-03-14')).toHaveLength(7);
  });
});
