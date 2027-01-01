import {
  Calc,
  EPSILON,
  addDays,
  weekDates,
  weekEndOf,
  weekStartOf,
  type CalcContext,
  type ISODate,
} from '@/lib/calc';
import { formatLocalDate, formatShortDate } from '@/lib/i18n/format';
import type { AppLocale } from '@/lib/i18n/routing';
import type { DayMarkReason, PeriodRow } from '@/lib/supabase/types';

export type HeatmapLevel = 0 | 1 | 2 | 3 | 4;

export type HeatmapSpanSource =
  | 'active_period'
  | 'latest_period'
  | 'trailing_12_weeks';

export interface HeatmapSpan {
  from: ISODate;
  to: ISODate;
  periodName: string | null;
  source: HeatmapSpanSource;
}

export interface HeatmapCell {
  date: ISODate;
  shortDateLabel: string;
  fullDateLabel: string;
  weekdayIndex: number;
  inRange: boolean;
  isToday: boolean;
  isFuture: boolean;
  isRest: boolean;
  isJustified: boolean;
  justifiedReason: DayMarkReason | null;
  metCount: number;
  dueCount: number;
  level: HeatmapLevel;
  dayPoints: number;
}

export interface HeatmapWeekColumn {
  weekStart: ISODate;
  colIndex: number;
  cells: HeatmapCell[];
}

export interface HeatmapMonthHeader {
  key: string;
  label: string;
  startCol: number;
  spanCols: number;
}

export interface HeatmapWeekdayLabel {
  dayIndex: number;
  label: string;
}

export interface PeriodHeatmapModel {
  from: ISODate;
  to: ISODate;
  gridStart: ISODate;
  gridEnd: ISODate;
  fromLabel: string;
  toLabel: string;
  weekCount: number;
  monthLabelStep: 1 | 2 | 3;
  weekdayLabels: HeatmapWeekdayLabel[];
  weeks: HeatmapWeekColumn[];
  monthHeaders: HeatmapMonthHeader[];
  totalMetDays: number;
  totalRecordedDays: number;
}

interface MonthRun {
  monthKey: string;
  firstCol: number;
  lastCol: number;
}

function formatMonthLabel(
  monthKey: string,
  locale: AppLocale,
  showYear: boolean,
): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const utcDate = new Date(Date.UTC(year, month - 1, 15, 12, 0, 0));
  const intlLocale = locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
  return new Intl.DateTimeFormat(intlLocale, {
    month: 'short',
    ...(showYear ? { year: 'numeric' as const } : {}),
    timeZone: 'UTC',
  }).format(utcDate);
}

function formatWeekdayShort(dayIndex: number, locale: AppLocale): string {
  // 2026-01-04 is a Sunday (UTC day 0)
  const utcDate = new Date(Date.UTC(2026, 0, 4 + dayIndex, 12, 0, 0));
  const intlLocale = locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
  return new Intl.DateTimeFormat(intlLocale, {
    weekday: 'short',
    timeZone: 'UTC',
  }).format(utcDate);
}

function resolveIntensityLevel(
  metCount: number,
  dueCount: number,
  dayPoints: number,
): HeatmapLevel {
  if (dueCount > 0 && metCount > 0) {
    const ratio = metCount / dueCount;
    if (ratio <= 0.25) return 1;
    if (ratio <= 0.5) return 2;
    if (ratio <= 0.75) return 3;
    return 4;
  }
  if (dueCount === 0 && dayPoints > EPSILON) {
    return 1;
  }
  return 0;
}

/**
 * Resolves the default period span for the Progress heatmap (§5.4 #7):
 * 1. Active non-archived period covering `ctx.today`.
 * 2. Else latest non-deleted period (by `ends_on` desc).
 * 3. Else trailing 12 calendar weeks ending with the week containing `ctx.today`.
 */
export function resolveHeatmapSpan(ctx: CalcContext): HeatmapSpan {
  const livePeriods: PeriodRow[] = ctx.periods.filter(
    (p) => p.deleted_at === null,
  );
  const activeCoveringToday = livePeriods
    .filter(
      (p) =>
        !p.is_archived && p.starts_on <= ctx.today && p.ends_on >= ctx.today,
    )
    .sort((a, b) => a.starts_on.localeCompare(b.starts_on));

  if (activeCoveringToday.length > 0) {
    const chosen = activeCoveringToday[0]!;
    return {
      from: chosen.starts_on,
      to: chosen.ends_on,
      periodName: chosen.name,
      source: 'active_period',
    };
  }

  const latestPeriods = livePeriods
    .filter((p) => !p.is_archived)
    .sort(
      (a, b) =>
        b.ends_on.localeCompare(a.ends_on) ||
        b.starts_on.localeCompare(a.starts_on),
    );

  if (latestPeriods.length > 0) {
    const chosen = latestPeriods[0]!;
    return {
      from: chosen.starts_on,
      to: chosen.ends_on,
      periodName: chosen.name,
      source: 'latest_period',
    };
  }

  const currentWs = weekStartOf(ctx.today, ctx.weekStart);
  return {
    from: addDays(currentWs, -11 * 7),
    to: weekEndOf(currentWs),
    periodName: null,
    source: 'trailing_12_weeks',
  };
}

/**
 * Builds deterministic non-overlapping month headers aligned to week columns (§5.4 #7, ADR-09):
 * - W <= 30: step 1 (every month)
 * - 30 < W <= 60: step 2 (every 2 months, each header spans both months' columns)
 * - W > 60: step 3 (every 3 months, each header spans all 3 months' columns)
 */
function buildMonthHeaders(
  weekStarts: readonly ISODate[],
  rangeFrom: ISODate,
  rangeTo: ISODate,
  locale: AppLocale,
): { monthLabelStep: 1 | 2 | 3; monthHeaders: HeatmapMonthHeader[] } {
  const weekCount = weekStarts.length;
  const monthLabelStep: 1 | 2 | 3 =
    weekCount <= 30 ? 1 : weekCount <= 60 ? 2 : 3;

  const runs: MonthRun[] = [];
  for (let col = 0; col < weekCount; col++) {
    const ws = weekStarts[col]!;
    const effectiveDate = ws < rangeFrom ? rangeFrom : ws > rangeTo ? rangeTo : ws;
    const monthKey = effectiveDate.slice(0, 7);
    const prev = runs[runs.length - 1];
    if (prev && prev.monthKey === monthKey) {
      prev.lastCol = col;
    } else {
      runs.push({ monthKey, firstCol: col, lastCol: col });
    }
  }

  const multiYear = rangeFrom.slice(0, 4) !== rangeTo.slice(0, 4);
  const monthHeaders: HeatmapMonthHeader[] = [];
  let lastLabeledYear: string | null = null;

  for (let i = 0; i < runs.length; i += monthLabelStep) {
    const firstRun = runs[i]!;
    const lastIdx = Math.min(i + monthLabelStep - 1, runs.length - 1);
    const lastRun = runs[lastIdx]!;
    const startCol = firstRun.firstCol + 1;
    const spanCols = lastRun.lastCol - firstRun.firstCol + 1;
    const year = firstRun.monthKey.slice(0, 4);
    const showYear =
      multiYear && (lastLabeledYear === null || year !== lastLabeledYear);
    lastLabeledYear = year;

    monthHeaders.push({
      key: `${firstRun.monthKey}_${monthLabelStep}`,
      label: formatMonthLabel(firstRun.monthKey, locale, showYear),
      startCol,
      spanCols,
    });
  }

  return { monthLabelStep, monthHeaders };
}

/**
 * Pure deterministic Period Heatmap builder (§5.4 #7, ADR-09) — zero React/DOM.
 * Produces an aligned 7-row × W-column weekly grid ordered by `ctx.weekStart`
 * with cells calculated strictly through `lib/calc/*`.
 */
export function buildPeriodHeatmapModel(
  ctx: CalcContext,
  fromDate: ISODate,
  toDate: ISODate,
  locale: AppLocale,
): PeriodHeatmapModel {
  const safeFrom = fromDate <= toDate ? fromDate : toDate;
  const safeTo = fromDate <= toDate ? toDate : fromDate;

  const gridStart = weekStartOf(safeFrom, ctx.weekStart);
  const lastWs = weekStartOf(safeTo, ctx.weekStart);
  const gridEnd = weekEndOf(lastWs);

  const weekStarts: ISODate[] = [];
  let cursor = gridStart;
  let guard = 0;
  while (cursor <= lastWs && guard++ < 520) {
    weekStarts.push(cursor);
    cursor = addDays(cursor, 7);
  }

  const weekdayLabels: HeatmapWeekdayLabel[] = [];
  for (let row = 0; row < 7; row++) {
    const dayIndex = (ctx.weekStart + row) % 7;
    weekdayLabels.push({
      dayIndex,
      label: formatWeekdayShort(dayIndex, locale),
    });
  }

  const activeActions = ctx.actions.filter(
    (a) => a.deleted_at === null && !a.is_paused && !a.is_archived,
  );

  let totalMetDays = 0;
  let totalRecordedDays = 0;

  const weeks: HeatmapWeekColumn[] = weekStarts.map((ws, colIndex) => {
    const dates = weekDates(ws);
    const cells: HeatmapCell[] = dates.map((d, rowIdx) => {
      const weekdayIndex = (ctx.weekStart + rowIdx) % 7;
      const inRange = d >= safeFrom && d <= safeTo;
      const isToday = d === ctx.today;
      const isFuture = d > ctx.today;
      const isRest = Calc.expectedDays.isRestDay(ctx, d);
      const isJustified = Calc.expectedDays.isJustifiedDay(ctx, d);
      const mark = isJustified ? Calc.expectedDays.dayMarkOf(ctx, d) : null;
      const justifiedReason = isJustified ? (mark?.reason ?? 'none') : null;

      let metCount = 0;
      let dueCount = 0;
      let dayPts = 0;

      if (!isFuture) {
        dayPts = Calc.points.day(ctx, d, ws);
        if (!isRest && !isJustified) {
          for (const action of activeActions) {
            if (
              Calc.expectedDays.isDueRaw(action, d) &&
              !Calc.expectedDays.isActionExcluded(ctx, action, d)
            ) {
              dueCount += 1;
              if (Calc.consistency.dayStatus(ctx, action, d) === 'met') {
                metCount += 1;
              }
            }
          }
        }
      }

      const level: HeatmapLevel = isFuture
        ? 0
        : resolveIntensityLevel(metCount, dueCount, dayPts);

      if (inRange && !isFuture) {
        if (metCount > 0 || (dueCount === 0 && dayPts > EPSILON)) {
          totalMetDays += 1;
        }
        if (dayPts > EPSILON || isRest || isJustified) {
          totalRecordedDays += 1;
        }
      }

      return {
        date: d,
        shortDateLabel: formatShortDate(d, locale),
        fullDateLabel: formatLocalDate(d, locale, {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }),
        weekdayIndex,
        inRange,
        isToday,
        isFuture,
        isRest,
        isJustified,
        justifiedReason,
        metCount,
        dueCount,
        level,
        dayPoints: dayPts,
      };
    });

    return { weekStart: ws, colIndex, cells };
  });

  const { monthLabelStep, monthHeaders } = buildMonthHeaders(
    weekStarts,
    safeFrom,
    safeTo,
    locale,
  );

  return {
    from: safeFrom,
    to: safeTo,
    gridStart,
    gridEnd,
    fromLabel: formatShortDate(safeFrom, locale),
    toLabel: formatShortDate(safeTo, locale),
    weekCount: weekStarts.length,
    monthLabelStep,
    weekdayLabels,
    weeks,
    monthHeaders,
    totalMetDays,
    totalRecordedDays,
  };
}
