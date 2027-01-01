'use client';

import Link from 'next/link';
import { CheckCircle2, ChevronDown, Star } from 'lucide-react';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ProgressBar } from '@/components/ui/progress-bar';
import { ShineBorder } from '@/components/ui/shine-border';
import type { GoalCardVM } from '@/lib/data/view-models';
import {
  formatLatinNumber,
  formatPercent,
} from '@/lib/i18n/format';
import type { AppLocale } from '@/lib/i18n/routing';
import { cn } from '@/lib/utils';

export interface GoalCardProps {
  card: GoalCardVM;
  locale: AppLocale;
  onToggleFavorite?: (goalId: string) => Promise<void>;
  showProgress?: boolean;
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
  extraAction,
  subtitle,
}: GoalCardProps) {
  const tGoals = useTranslations('goals');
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

  return (
    <article
      data-testid={`goal-card-${card.goal.id}`}
      data-goal-name={card.goal.name}
      className="card-surface relative min-w-0 overflow-hidden rounded-2xl p-4 sm:p-5"
    >
      {celebrateCompleted ? (
        <ShineBorder
          borderWidth={1.5}
          duration={14}
          shineColor={['#10b981', '#34d399']}
        />
      ) : null}

      <div className="relative flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Link
              href={`/${locale}/goals/${card.goal.id}`}
              data-testid={`goal-card-link-${card.goal.id}`}
              className="min-w-0 break-words text-base font-bold leading-snug text-[var(--txt)] transition-colors hover:text-[var(--acc-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]"
            >
              {card.goal.name}
            </Link>
            <Badge variant="default">
              {tMeasure(card.goal.measure_type)}
            </Badge>
            {celebrateCompleted ? (
              <Badge variant="accent">
                <CheckCircle2
                  size={13}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="shrink-0"
                />
                <span>{tGoals('completedBadge')}</span>
              </Badge>
            ) : null}
          </div>

          {subtitle ? (
            <p className="mt-1.5 min-w-0 break-words text-xs text-[var(--dim)]">
              {subtitle}
            </p>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {onToggleFavorite ? (
            <Button
              variant={card.goal.is_favorite ? 'subtle-amber' : 'secondary'}
              size="icon"
              onClick={() => void onToggleFavorite(card.goal.id)}
              aria-label={
                card.goal.is_favorite
                  ? tGoals('favoriteRemove')
                  : tGoals('favoriteAdd')
              }
              aria-pressed={card.goal.is_favorite}
              data-testid={`goal-fav-btn-${card.goal.id}`}
            >
              <Star
                size={18}
                strokeWidth={1.75}
                fill={card.goal.is_favorite ? 'currentColor' : 'none'}
                aria-hidden="true"
                className="text-[var(--amber)]"
              />
            </Button>
          ) : null}

          {extraAction ? (
            <Button
              variant="secondary"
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
        <div className="relative mt-3.5 space-y-2.5">
          <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2 text-xs">
            {card.ratioStatus === 'no_united_children' ? (
              <span className="min-w-0 break-words text-[var(--mut)]">
                {tGoals('noUnitedChildren')}
              </span>
            ) : card.ratioStatus === 'no_calculable_stages' ? (
              <span className="min-w-0 break-words text-[var(--mut)]">
                {tGoals('noCalculableStages')}
              </span>
            ) : (
              <>
                <span
                  data-testid={`goal-card-pct-${card.goal.id}`}
                  className={cn(
                    'num-iso text-base font-bold',
                    celebrateCompleted
                      ? 'text-[var(--acc-text)]'
                      : 'text-[var(--txt)]',
                  )}
                >
                  {formatPercent(card.pct ?? 0)}
                </span>
                <span className="min-w-0 break-words text-[var(--mut)]">
                  {card.exceededByUser > 0
                    ? tGoals('exceededText', {
                        amount: formatLatinNumber(card.exceededByUser, 2),
                        unit,
                      })
                    : tGoals('remainingText', {
                        amount: formatLatinNumber(card.remainingUser, 2),
                        unit,
                      })}
                </span>
              </>
            )}
          </div>

          <ProgressBar
            barWidth={card.barWidth}
            isEmpty={card.isEmptyProgress}
            emptyLabel={tGoals('goalEmptyBar')}
            ariaLabel={card.goal.name}
          />

          {card.timeRemaining.hasDeadline ? (
            <p className="min-w-0 break-words text-xs text-[var(--dim)]">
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
          ) : null}
        </div>
      ) : null}

      {/* Collapsible nested child goals (§5.2 #5) */}
      {card.childrenCards.length > 0 ? (
        <div className="relative mt-3.5 border-t border-[var(--line)] pt-3">
          <button
            type="button"
            onClick={() => setChildrenOpen((v) => !v)}
            aria-expanded={childrenOpen}
            className="inline-flex min-h-12 max-w-full min-w-0 items-center gap-2 rounded-xl px-1 text-start text-xs font-medium text-[var(--mut)] transition-colors hover:text-[var(--txt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]"
          >
            <ChevronDown
              size={15}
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
            <div className="mt-2.5 space-y-2.5 border-s-2 border-[var(--acc)]/25 ps-3">
              {card.childrenCards.map((child) => (
                <GoalCard
                  key={child.goal.id}
                  card={child}
                  locale={locale}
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
