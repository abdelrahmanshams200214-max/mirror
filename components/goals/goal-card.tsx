'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ProgressBar } from '@/components/ui/progress-bar';
import type { GoalCardVM } from '@/lib/data/view-models';
import {
  formatLatinNumber,
  formatPercent,
} from '@/lib/i18n/format';
import type { AppLocale } from '@/lib/i18n/routing';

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
      className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/${locale}/goals/${card.goal.id}`}
              data-testid={`goal-card-link-${card.goal.id}`}
              className="text-base font-semibold text-[var(--txt)] hover:text-[var(--acc)]"
            >
              {card.goal.name}
            </Link>
            <span className="rounded-lg border border-[var(--line)] bg-[var(--card2)] px-2 py-0.5 text-xs text-[var(--mut)]">
              {tMeasure(card.goal.measure_type)}
            </span>
            {card.isCompleted && showProgress ? (
              <span className="rounded-lg bg-[var(--acc)] px-2 py-0.5 text-xs font-semibold text-[var(--acc-fg)]">
                {tGoals('completedBadge')}
              </span>
            ) : null}
          </div>

          {subtitle ? (
            <p className="mt-1 text-xs text-[var(--dim)]">{subtitle}</p>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {onToggleFavorite ? (
            <button
              type="button"
              onClick={() => void onToggleFavorite(card.goal.id)}
              aria-label={
                card.goal.is_favorite
                  ? tGoals('favoriteRemove')
                  : tGoals('favoriteAdd')
              }
              aria-pressed={card.goal.is_favorite}
              data-testid={`goal-fav-btn-${card.goal.id}`}
              className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] text-[var(--amber)] hover:border-[var(--amber)]"
            >
              <svg
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill={card.goal.is_favorite ? 'currentColor' : 'none'}
                stroke="currentColor"
                strokeWidth="1.8"
                aria-hidden="true"
              >
                <path
                  d="M12 3.5 L14.7 9 L20.8 9.9 L16.4 14.2 L17.4 20.2 L12 17.4 L6.6 20.2 L7.6 14.2 L3.2 9.9 L9.3 9 Z"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          ) : null}

          {extraAction ? (
            <button
              type="button"
              onClick={extraAction.onClick}
              data-testid={extraAction.testId}
              className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-xs font-medium text-[var(--txt)] hover:border-[var(--acc)]"
            >
              {extraAction.label}
            </button>
          ) : null}
        </div>
      </div>

      {showProgress ? (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
            {card.ratioStatus === 'no_united_children' ? (
              <span className="text-[var(--mut)]">
                {tGoals('noUnitedChildren')}
              </span>
            ) : card.ratioStatus === 'no_calculable_stages' ? (
              <span className="text-[var(--mut)]">
                {tGoals('noCalculableStages')}
              </span>
            ) : (
              <>
                <span
                  data-testid={`goal-card-pct-${card.goal.id}`}
                  className="num-iso text-sm font-semibold text-[var(--txt)]"
                >
                  {formatPercent(card.pct ?? 0)}
                </span>
                <span className="text-[var(--mut)]">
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
            <p className="text-xs text-[var(--dim)]">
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
        <div className="mt-3 border-t border-[var(--line)] pt-3">
          <button
            type="button"
            onClick={() => setChildrenOpen((v) => !v)}
            aria-expanded={childrenOpen}
            className="inline-flex min-h-12 items-center gap-2 text-xs font-medium text-[var(--mut)] hover:text-[var(--txt)]"
          >
            <span>
              {tGoals('childrenSectionToggle', {
                count: formatLatinNumber(card.childrenCards.length, 0),
              })}
            </span>
          </button>

          {childrenOpen ? (
            <div className="mt-2 space-y-2 border-s-2 border-[var(--line)] ps-3">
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
