'use client';

import Link from 'next/link';
import { CheckCircle2, ChevronDown, Star } from 'lucide-react';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ProgressBar } from '@/components/ui/progress-bar';
import type { GoalCardVM } from '@/lib/data/view-models';
import {
  formatLatinNumber,
  formatPercent,
} from '@/lib/i18n/format';
import type { AppLocale } from '@/lib/i18n/routing';
import { goalDetailHref } from '@/lib/platform/routes';
import { cn } from '@/lib/utils';

export interface GoalCardProps {
  card: GoalCardVM;
  locale: AppLocale;
  onToggleFavorite?: (goalId: string) => Promise<void>;
  showProgress?: boolean;
  flat?: boolean;
  extraAction?: {
    label: string;
    onClick: () => void;
    testId?: string;
  };
  subtitle?: string;
}

export function GoalCard({
  card,
  locale,
  onToggleFavorite,
  showProgress = true,
  flat = false,
  extraAction,
  subtitle,
}: GoalCardProps) {
  const tGoals = useTranslations('goals');
  const tDetail = useTranslations('goals.detail');
  const tMeasure = useTranslations('measure');
  const tCommon = useTranslations('common');
  const [childrenOpen, setChildrenOpen] = useState(false);

  const unit = card.goal.unit;
  const celebrateCompleted = card.isCompleted && showProgress;

  function renderDurationText(weeks: number, days: number, absDays: number) {
    if (weeks >= 2 && days > 0) {
      return tCommon('weeksAndDays', { weeks, days });
    }
    if (weeks >= 2 && days === 0) {
      return tCommon('weeksCount', { count: weeks });
    }
    return tCommon('daysCount', { count: absDays });
  }

  const statusPillLabel =
    card.goal.status === 'paused'
      ? tGoals('statusPillPaused')
      : card.goal.status === 'abandoned'
        ? tGoals('statusPillAbandoned')
        : card.goal.status === 'archived'
          ? tGoals('statusPillArchived')
          : null;

  return (
    <article
      data-testid={`goal-card-${card.goal.id}`}
      data-goal-name={card.goal.name}
      className={cn(
        'relative min-w-0',
        flat
          ? 'py-3.5'
          : 'card-surface overflow-hidden rounded-2xl p-4 sm:p-5',
      )}
    >
      <div className="relative flex min-w-0 items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <Link
              href={goalDetailHref(locale, card.goal.id)}
              data-testid={`goal-card-link-${card.goal.id}`}
              className="min-w-0 break-words text-sm font-semibold leading-snug text-[var(--txt)] transition-colors hover:text-[var(--acc-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)] sm:text-base"
            >
              {card.goal.name}
            </Link>
            <Badge variant="outline" className="text-[11px]">
              {tMeasure(card.goal.measure_type)}
            </Badge>
            {statusPillLabel ? (
              <Badge
                variant={card.goal.status === 'paused' ? 'amber' : 'default'}
                className="text-[11px]"
              >
                {statusPillLabel}
              </Badge>
            ) : null}
            {celebrateCompleted ? (
              <Badge variant="accent" className="text-[11px]">
                <CheckCircle2
                  size={12}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="shrink-0"
                />
                <span>{tGoals('completedBadge')}</span>
              </Badge>
            ) : null}
          </div>

          {subtitle ? (
            <p className="mt-1 min-w-0 break-words text-xs text-[var(--dim)]">
              {subtitle}
            </p>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {onToggleFavorite ? (
            <Button
              variant={card.goal.is_favorite ? 'subtle-amber' : 'ghost'}
              size="icon"
              onClick={() => void onToggleFavorite(card.goal.id)}
              aria-label={
                card.goal.is_favorite
                  ? tGoals('favoriteRemove')
                  : tGoals('favoriteAdd')
              }
              aria-pressed={card.goal.is_favorite}
              data-testid={`goal-fav-btn-${card.goal.id}`}
              className={
                card.goal.is_favorite
                  ? ''
                  : 'text-[var(--dim)] hover:text-[var(--amber)]'
              }
            >
              <Star
                size={16}
                strokeWidth={1.75}
                fill={card.goal.is_favorite ? 'currentColor' : 'none'}
                aria-hidden="true"
                className={card.goal.is_favorite ? 'text-[var(--amber)]' : ''}
              />
            </Button>
          ) : null}

          {extraAction ? (
            <Button
              variant="quiet-accent"
              size="sm"
              onClick={extraAction.onClick}
              data-testid={extraAction.testId}
            >
              {extraAction.label}
            </Button>
          ) : null}
        </div>
      </div>

      {showProgress ? (
        <div className="relative mt-2.5 space-y-2.5">
          <ProgressBar
            barWidth={card.barWidth}
            isEmpty={card.isEmptyProgress}
            emptyLabel={tGoals('goalEmptyBar')}
            size="thin"
            ariaLabel={card.goal.name}
          />

          {card.ratioStatus === 'no_united_children' ? (
            <p className="min-w-0 break-words text-xs text-[var(--mut)]">
              {tGoals('noUnitedChildren')}
            </p>
          ) : card.ratioStatus === 'no_calculable_stages' ? (
            <p className="min-w-0 break-words text-xs text-[var(--mut)]">
              {tGoals('noCalculableStages')}
            </p>
          ) : (
            <div
              className={cn(
                'grid gap-2',
                card.timeRemaining.hasDeadline ? 'grid-cols-3' : 'grid-cols-2',
              )}
            >
              <div className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--bg)]/55 px-3 py-2 text-start">
                <p className="text-[11px] leading-tight text-[var(--dim)]">
                  {tDetail('metricDone')}
                </p>
                <p
                  data-testid={`goal-card-pct-${card.goal.id}`}
                  className={cn(
                    'mt-0.5 text-start text-sm font-bold leading-snug',
                    celebrateCompleted
                      ? 'text-[var(--acc-text)]'
                      : 'text-[var(--txt)]',
                  )}
                >
                  <span className="num-iso">
                    {formatPercent(card.pct ?? 0)}
                  </span>
                </p>
              </div>

              <div className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--bg)]/55 px-3 py-2 text-start">
                <p className="text-[11px] leading-tight text-[var(--dim)]">
                  {tDetail('remainingLabel')}
                </p>
                <p className="tabular-nums mt-0.5 min-w-0 break-words text-xs font-medium leading-snug text-[var(--txt)]">
                  {card.exceededByUser > 0
                    ? tGoals.rich('exceededText', {
                        amount: formatLatinNumber(card.exceededByUser, 2),
                        unit,
                        bdi: (chunks) => <bdi>{chunks}</bdi>,
                      })
                    : tGoals.rich('remainingText', {
                        amount: formatLatinNumber(card.remainingUser, 2),
                        unit,
                        bdi: (chunks) => <bdi>{chunks}</bdi>,
                      })}
                </p>
              </div>

              {card.timeRemaining.hasDeadline ? (
                <div className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--bg)]/55 px-3 py-2 text-start">
                  <p className="text-[11px] leading-tight text-[var(--dim)]">
                    {tDetail('timeRemainingLabel')}
                  </p>
                  <p className="tabular-nums mt-0.5 min-w-0 break-words text-xs font-medium leading-snug text-[var(--txt)]">
                    {card.timeRemaining.isPast
                      ? tGoals('deadlinePassedDays', {
                          text: renderDurationText(
                            card.timeRemaining.weeks,
                            card.timeRemaining.days,
                            card.timeRemaining.absDays,
                          ),
                        })
                      : tGoals('deadlineRemainingDays', {
                          text: renderDurationText(
                            card.timeRemaining.weeks,
                            card.timeRemaining.days,
                            card.timeRemaining.absDays,
                          ),
                        })}
                  </p>
                </div>
              ) : null}
            </div>
          )}
        </div>
      ) : null}

      {/* Collapsible nested child goals (§5.2 #5) */}
      {card.childrenCards.length > 0 ? (
        <div className="relative mt-3 border-t border-[var(--line)] pt-2">
          <button
            type="button"
            onClick={() => setChildrenOpen((v) => !v)}
            aria-expanded={childrenOpen}
            className="inline-flex min-h-12 max-w-full min-w-0 items-center gap-2 rounded-xl px-1 text-start text-xs font-medium text-[var(--mut)] transition-colors hover:text-[var(--txt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]"
          >
            <ChevronDown
              size={14}
              strokeWidth={1.75}
              aria-hidden="true"
              className={cn(
                'shrink-0 transition-transform duration-200',
                childrenOpen ? 'rotate-180' : '',
              )}
            />
            <span className="min-w-0 break-words">
              {tGoals('childrenSectionToggle', {
                count: formatLatinNumber(card.childrenCards.length, 0),
              })}
            </span>
          </button>

          {childrenOpen ? (
            <div className="mt-1 divide-y divide-[var(--line)] border-s border-[var(--line-strong)] ps-3">
              {card.childrenCards.map((child) => (
                <GoalCard
                  key={child.goal.id}
                  card={child}
                  locale={locale}
                  flat
                  onToggleFavorite={onToggleFavorite}
                />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
