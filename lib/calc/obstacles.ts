import type { DayMarkReason } from '@/lib/supabase/types';
import {
  type CalcContext,
  type ISODate,
  diffDays,
  r2,
  weekStartOf,
} from './date';

export const ALL_OBSTACLE_REASONS: readonly DayMarkReason[] = [
  'travel',
  'illness',
  'busy',
  'other',
  'none',
] as const;

export interface ObstacleReasonStat {
  reason: DayMarkReason;
  days: number;
  sharePct: number;
  weeksAppeared: number;
  avgEveryWeeks: number | null;
  lastDate: ISODate | null;
}

export interface ObstacleStatsResult {
  from: ISODate;
  to: ISODate;
  totalWeeksInRange: number;
  totalJustifiedDays: number;
  /** All 5 reasons sorted descending by days (includes `other` — ADR-07 #2, §8.4). */
  rows: ObstacleReasonStat[];
  /** Explicit separate row for `none` ("أيام بلا سبب" — §8.4). */
  noReasonRow: ObstacleReasonStat;
}

/**
 * Aggregates recorded interruption reasons across `[fromDate, toDate]` strictly as neutral statistics (§8.4, ADR-07 #2).
 * Includes all 5 reasons (`travel`, `illness`, `busy`, `other`, `none`), sorted descending by day count.
 * Zero interpretive text or advice.
 */
export function obstacleStats(
  ctx: CalcContext,
  fromDate: ISODate,
  toDate: ISODate,
): ObstacleStatsResult {
  const spanDays = fromDate <= toDate ? diffDays(fromDate, toDate) + 1 : 0;
  const totalWeeksInRange = Math.max(1, Math.ceil(spanDays / 7));

  const dayCounts = new Map<DayMarkReason, number>();
  const weeksByReason = new Map<DayMarkReason, Set<ISODate>>();
  const lastDateByReason = new Map<DayMarkReason, ISODate>();

  for (const reason of ALL_OBSTACLE_REASONS) {
    dayCounts.set(reason, 0);
    weeksByReason.set(reason, new Set());
  }

  let totalJustifiedDays = 0;

  for (const mark of ctx.dayMarks) {
    if (mark.deleted_at !== null || mark.kind !== 'justified') continue;
    if (mark.day_date < fromDate || mark.day_date > toDate) continue;
    const reason: DayMarkReason = mark.reason ?? 'none';
    totalJustifiedDays++;
    dayCounts.set(reason, (dayCounts.get(reason) ?? 0) + 1);
    weeksByReason.get(reason)?.add(weekStartOf(mark.day_date, ctx.weekStart));
    const prevLast = lastDateByReason.get(reason);
    if (!prevLast || mark.day_date > prevLast) {
      lastDateByReason.set(reason, mark.day_date);
    }
  }

  const allStats: ObstacleReasonStat[] = ALL_OBSTACLE_REASONS.map((reason) => {
    const days = dayCounts.get(reason) ?? 0;
    const weeksAppeared = weeksByReason.get(reason)?.size ?? 0;
    return {
      reason,
      days,
      sharePct:
        totalJustifiedDays > 0
          ? Math.round((days / totalJustifiedDays) * 100)
          : 0,
      weeksAppeared,
      avgEveryWeeks:
        weeksAppeared > 0 ? r2(totalWeeksInRange / weeksAppeared) : null,
      lastDate: lastDateByReason.get(reason) ?? null,
    };
  });

  const rows = allStats.slice().sort((a, b) => b.days - a.days);
  const noReasonRow =
    allStats.find((s) => s.reason === 'none') ?? {
      reason: 'none',
      days: 0,
      sharePct: 0,
      weeksAppeared: 0,
      avgEveryWeeks: null,
      lastDate: null,
    };

  return {
    from: fromDate,
    to: toDate,
    totalWeeksInRange,
    totalJustifiedDays,
    rows,
    noReasonRow,
  };
}
