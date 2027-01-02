'use client';

import Link from 'next/link';
import { useCallback, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { CalcContext, ISODate } from '@/lib/calc';
import {
  buildPeriodHeatmapModel,
  resolveHeatmapSpan,
  type HeatmapCell,
  type HeatmapLevel,
} from '@/lib/data/heatmap';
import { formatLatinNumber } from '@/lib/i18n/format';
import type { AppLocale } from '@/lib/i18n/routing';
import { cn } from '@/lib/utils';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

const LEVEL_CLASSES: Record<HeatmapLevel, string> = {
  0: 'border border-[var(--line)] bg-[var(--card2)]',
  1: 'border border-[var(--acc)]/30 bg-[var(--acc)]/25',
  2: 'border border-[var(--acc)]/45 bg-[var(--acc)]/45',
  3: 'border border-[var(--acc)]/70 bg-[var(--acc)]/70',
  4: 'border border-[var(--acc)] bg-[var(--acc)]',
};

export interface PeriodHeatmapProps {
  ctx: CalcContext;
  locale: AppLocale;
  /** Optional explicit span override (used in tests/previews); defaults to `resolveHeatmapSpan(ctx)`. */
  spanOverride?: {
    from: ISODate;
    to: ISODate;
    label?: string | null;
  };
}

/**
 * Period Heatmap (`§5.4 #7`, `ADR-09`, `ADR-19`):
 * - Inherits document direction: RTL flows columns right-to-left in Arabic; LTR flows left-to-right in English.
 * - Deterministic non-overlapping month headers sit in row 1 of the exact same CSS Grid track as the 7 day rows.
 * - Zero permanent preview chrome when idle; hovering/focusing a non-future cell displays a floating readout with zero layout shift.
 * - Clicking any non-future cell navigates directly to `/${locale}/today?date=${cell.date}`.
 */
export function PeriodHeatmap({
  ctx,
  locale,
  spanOverride,
}: PeriodHeatmapProps) {
  const tHeatmap = useTranslations('progress.heatmap');
  const tReasons = useTranslations('reasons');
  const tWeekdaysLetter = useTranslations('weekdaysLetter');

  const [activeCell, setActiveCell] = useState<HeatmapCell | null>(null);

  const span = useMemo(() => {
    if (spanOverride) {
      return {
        from: spanOverride.from,
        to: spanOverride.to,
        periodName: spanOverride.label ?? null,
        source: 'active_period' as const,
      };
    }
    return resolveHeatmapSpan(ctx);
  }, [ctx, spanOverride]);

  const model = useMemo(
    () => buildPeriodHeatmapModel(ctx, span.from, span.to, locale),
    [ctx, span.from, span.to, locale],
  );

  const describeCellStatus = useCallback(
    (cell: HeatmapCell): string => {
      if (cell.isJustified) {
        return tHeatmap('previewJustified', {
          reason: tReasons(cell.justifiedReason ?? 'none'),
        });
      }
      if (cell.isRest) {
        return tHeatmap('previewRest');
      }
      if (cell.dueCount > 0) {
        return tHeatmap('previewMetRatio', {
          met: formatLatinNumber(cell.metCount, 0),
          due: formatLatinNumber(cell.dueCount, 0),
        });
      }
      if (cell.dayPoints > 0) {
        return tHeatmap('previewPoints', {
          points: formatLatinNumber(cell.dayPoints, 2),
        });
      }
      return tHeatmap('previewNoDue');
    },
    [tHeatmap, tReasons],
  );

  const spanLabel =
    span.source === 'active_period' && span.periodName
      ? span.periodName
      : span.source === 'latest_period' && span.periodName
        ? tHeatmap('latestPeriodLabel', { name: span.periodName })
        : tHeatmap('fallbackTrailing12Weeks');

  return (
    <Card
      data-testid="period-heatmap-card"
      className="relative"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && activeCell) {
          setActiveCell(null);
        }
      }}
    >
      <CardHeader className="pb-3">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <CardTitle>{tHeatmap('title')}</CardTitle>
            <CardDescription className="mt-0.5 text-xs">
              {tHeatmap('subtitle')}
            </CardDescription>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-0.5 text-end text-xs text-[var(--dim)]">
            <span className="font-medium text-[var(--mut)]">{spanLabel}</span>
            <span className="inline-flex items-center gap-1">
              <span className="tabular-nums whitespace-nowrap">
                {model.fromLabel}
              </span>
              <span aria-hidden="true">{'–'}</span>
              <span className="tabular-nums whitespace-nowrap">{model.toLabel}</span>
            </span>
          </div>
        </div>
      </CardHeader>

      <CardContent className="relative space-y-3">
        {/* Zero-chrome floating hover/focus preview (renders only while hovering or focusing a cell) */}
        {activeCell ? (
          <div
            role="status"
            aria-live="polite"
            data-testid="heatmap-day-preview"
            className="pointer-events-none absolute -top-2 end-5 z-20 flex max-w-[calc(100%-2.5rem)] flex-wrap items-center gap-x-2 gap-y-0.5 rounded-xl border border-[var(--line-strong)] bg-[var(--card)]/95 px-3 py-1.5 text-xs shadow-[var(--shadow-elevated)] backdrop-blur-sm"
          >
            <span className="font-semibold text-[var(--txt)]">
              {activeCell.fullDateLabel}
            </span>
            <span aria-hidden="true" className="text-[var(--dim)]">
              {'·'}
            </span>
            <span className="text-[var(--mut)]">
              {describeCellStatus(activeCell)}
            </span>
            {activeCell.dayPoints > 0 && activeCell.dueCount > 0 ? (
              <>
                <span aria-hidden="true" className="text-[var(--dim)]">
                  {'·'}
                </span>
                <span className="tabular-nums text-[var(--acc-text)]">
                  {tHeatmap('previewPoints', {
                    points: formatLatinNumber(activeCell.dayPoints, 2),
                  })}
                </span>
              </>
            ) : null}
          </div>
        ) : null}

        {/* Compact weekday letter rail + horizontally scrollable CSS Grid inheriting RTL/LTR */}
        <div className="flex min-w-0 items-start gap-1.5">
          <div
            aria-hidden="true"
            className="grid shrink-0 text-[10px] font-medium leading-none text-[var(--dim)]"
            style={{
              gridTemplateRows: '18px repeat(7, 16px)',
              rowGap: '3px',
            }}
          >
            <div />
            {model.weekdayLabels.map((item) => (
              <div
                key={item.dayIndex}
                className="flex h-[16px] items-center justify-end whitespace-nowrap pe-0.5"
              >
                {tWeekdaysLetter(String(item.dayIndex))}
              </div>
            ))}
          </div>

          <div
            className="min-w-0 flex-1 overflow-x-auto overscroll-x-contain pb-1.5"
            data-testid="heatmap-scroll-container"
            onMouseLeave={() => setActiveCell(null)}
          >
            <div
              className={cn(
                'inline-block align-top',
                (model.monthHeaders[model.monthHeaders.length - 1]?.spanCols ?? 4) < 4
                  ? 'pe-16'
                  : '',
              )}
            >
              <div
                role="group"
                aria-label={tHeatmap('title')}
                data-testid="heatmap-grid"
                data-week-count={model.weekCount}
                data-month-step={model.monthLabelStep}
                className="inline-grid align-top"
                style={{
                  gridTemplateColumns: `repeat(${model.weekCount}, 16px)`,
                  gridTemplateRows: '18px repeat(7, 16px)',
                  gap: '3px',
                }}
              >
                {/* Deterministic non-overlapping month headers sharing the exact same column tracks */}
                {model.monthHeaders.map((header, idx) => {
                  const isLast = idx === model.monthHeaders.length - 1;
                  return (
                    <div
                      key={header.key}
                      data-testid="heatmap-month-header"
                      data-start-col={header.startCol}
                      data-span-cols={header.spanCols}
                      title={header.label}
                      className={cn(
                        'min-w-0 self-end pb-0.5 text-start text-[10px] font-medium leading-none text-[var(--dim)]',
                        isLast ? 'overflow-visible whitespace-nowrap' : 'truncate',
                      )}
                      style={{
                        gridRow: 1,
                        gridColumn: `${header.startCol} / span ${header.spanCols}`,
                      }}
                    >
                      {header.label}
                    </div>
                  );
                })}

              {/* 7-row × W-column day cells */}
              {model.weeks.map((week) =>
                week.cells.map((cell, rowIndex) => {
                  const gridStyle = {
                    gridColumn: week.colIndex + 1,
                    gridRow: rowIndex + 2,
                  };

                  if (cell.isFuture) {
                    return (
                      <div
                        key={cell.date}
                        aria-disabled="true"
                        aria-label={tHeatmap('cellFutureAriaLabel', {
                          date: cell.fullDateLabel,
                        })}
                        data-testid={`heatmap-cell-${cell.date}`}
                        data-level="future"
                        style={gridStyle}
                        className={cn(
                          'flex size-[16px] items-center justify-center rounded-[3px] border border-dashed border-[var(--line-strong)] bg-transparent opacity-50',
                          !cell.inRange ? 'opacity-30' : '',
                        )}
                      />
                    );
                  }

                  const statusText = describeCellStatus(cell);

                  return (
                    <Link
                      key={cell.date}
                      href={`/${locale}/today?date=${cell.date}`}
                      aria-label={tHeatmap('cellAriaLabel', {
                        date: cell.fullDateLabel,
                        status: statusText,
                      })}
                      data-testid={`heatmap-cell-${cell.date}`}
                      data-level={cell.level}
                      data-rest={cell.isRest ? 'true' : undefined}
                      data-today={cell.isToday ? 'true' : undefined}
                      style={gridStyle}
                      onMouseEnter={() => setActiveCell(cell)}
                      onFocus={() => setActiveCell(cell)}
                      onBlur={() =>
                        setActiveCell((curr) =>
                          curr?.date === cell.date ? null : curr,
                        )
                      }
                      className={cn(
                        'relative flex size-[16px] items-center justify-center rounded-[3px] transition-transform duration-100',
                        'hover:scale-110 focus-visible:z-10 focus-visible:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]',
                        LEVEL_CLASSES[cell.level],
                        cell.isJustified && cell.level === 0
                          ? 'border-[var(--amber)]/50 bg-[var(--amber-soft)]/60'
                          : '',
                        cell.isToday
                          ? 'z-10 ring-[1.5px] ring-[var(--txt)] ring-offset-1 ring-offset-[var(--card)]'
                          : '',
                        !cell.inRange ? 'opacity-40' : '',
                      )}
                    >
                      {cell.isRest ? (
                        <span
                          aria-hidden="true"
                          className={cn(
                            'size-1 rounded-full',
                            cell.level >= 3
                              ? 'bg-[var(--acc-fg)]/65'
                              : 'bg-[var(--mut)]/80',
                          )}
                        />
                      ) : null}
                    </Link>
                  );
                }),
              )}
              </div>
            </div>
          </div>
        </div>

        {/* Minimal neutral density bar & legend */}
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-[var(--line)]/60 pt-2.5 text-[11px] text-[var(--dim)]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span>{tHeatmap('lessLabel')}</span>
            {([0, 1, 2, 3, 4] as const).map((lvl) => (
              <span
                key={lvl}
                aria-hidden="true"
                className={cn('inline-block size-2.5 rounded-[2px]', LEVEL_CLASSES[lvl])}
              />
            ))}
            <span>{tHeatmap('moreLabel')}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span
                aria-hidden="true"
                className="inline-flex size-2.5 items-center justify-center rounded-[2px] border border-[var(--line)] bg-[var(--card2)]"
              >
                <span className="size-1 rounded-full bg-[var(--mut)]/80" />
              </span>
              <span>{tHeatmap('legendRest')}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span
                aria-hidden="true"
                className="inline-block size-2.5 rounded-[2px] border border-[var(--amber)]/50 bg-[var(--amber-soft)]/60"
              />
              <span>{tHeatmap('legendJustified')}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span
                aria-hidden="true"
                className="inline-block size-2.5 rounded-[2px] border border-[var(--line)] bg-[var(--card2)] ring-[1.5px] ring-[var(--txt)]"
              />
              <span>{tHeatmap('legendToday')}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span
                aria-hidden="true"
                className="inline-block size-2.5 rounded-[2px] border border-dashed border-[var(--line-strong)] bg-transparent"
              />
              <span>{tHeatmap('legendFuture')}</span>
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
