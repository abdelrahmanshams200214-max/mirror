'use client';

import Link from 'next/link';
import {
  Archive,
  BookmarkPlus,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Pencil,
  Star,
  Unlink,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { ProgressBar } from '@/components/ui/progress-bar';
import { SegmentedPills } from '@/components/ui/segmented-pills';
import type { GoalCardLinkedActionVM, GoalCardVM } from '@/lib/data/view-models';
import {
  formatLatinNumber,
  formatLocalDate,
  formatPercent,
} from '@/lib/i18n/format';
import type { AppLocale } from '@/lib/i18n/routing';
import { goalDetailHref, goalEditHref } from '@/lib/platform/routes';
import type { GoalRow, GoalStatus } from '@/lib/supabase/types';
import { cn } from '@/lib/utils';

const GOAL_STATUSES: readonly GoalStatus[] = [
  'active',
  'paused',
  'abandoned',
  'archived',
] as const;

export interface GoalCardProps {
  card: GoalCardVM;
  locale: AppLocale;
  onToggleFavorite?: (goalId: string) => Promise<void>;
  onStatusChange?: (goalId: string, nextStatus: GoalStatus) => Promise<void>;
  onPauseRequest?: (goal: GoalRow) => void;
  onUnlinkAction?: (goal: GoalRow, linked: GoalCardLinkedActionVM) => void;
  onSaveTemplate?: (goal: GoalRow) => Promise<'saved' | 'duplicate'>;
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
  onStatusChange,
  onPauseRequest,
  onUnlinkAction,
  onSaveTemplate,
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
  const [inlineOpen, setInlineOpen] = useState(false);
  const [busyStatus, setBusyStatus] = useState(false);
  const [templateNotice, setTemplateNotice] = useState<
    'saved' | 'duplicate' | null
  >(null);

  const unit = card.goal.unit;
  const celebrateCompleted = card.isCompleted && showProgress;
  const pace = card.paceSummary;

  function renderDurationText(
    weeks: number,
    days: number,
    absDays: number,
    genitive = false,
  ) {
    if (weeks >= 2 && days > 0) {
      return tCommon(genitive ? 'weeksAndDaysGenitive' : 'weeksAndDays', {
        weeks,
        days,
      });
    }
    if (weeks >= 2 && days === 0) {
      return tCommon(genitive ? 'weeksCountGenitive' : 'weeksCount', {
        count: weeks,
      });
    }
    return tCommon(genitive ? 'daysCountGenitive' : 'daysCount', {
      count: absDays,
    });
  }

  function statusLabel(status: GoalStatus): string {
    switch (status) {
      case 'active':
        return tGoals('statusPillActive');
      case 'paused':
        return tGoals('statusPillPaused');
      case 'abandoned':
        return tGoals('statusPillAbandoned');
      case 'archived':
        return tGoals('statusPillArchived');
    }
  }

  const statusPillLabel =
    card.goal.status === 'paused'
      ? tGoals('statusPillPaused')
      : card.goal.status === 'abandoned'
        ? tGoals('statusPillAbandoned')
        : card.goal.status === 'archived'
          ? tGoals('statusPillArchived')
          : null;

  async function handleSelectStatus(nextStatus: GoalStatus) {
    if (nextStatus === card.goal.status) return;
    if (nextStatus === 'paused' && onPauseRequest) {
      onPauseRequest(card.goal);
      return;
    }
    if (!onStatusChange) return;
    setBusyStatus(true);
    try {
      await onStatusChange(card.goal.id, nextStatus);
    } finally {
      setBusyStatus(false);
    }
  }

  async function handleSaveTemplateClick() {
    if (!onSaveTemplate) return;
    setBusyStatus(true);
    setTemplateNotice(null);
    try {
      const outcome = await onSaveTemplate(card.goal);
      setTemplateNotice(outcome);
    } finally {
      setBusyStatus(false);
    }
  }

  const canChangeStatus = Boolean(onStatusChange || onPauseRequest);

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

        <div className="flex shrink-0 items-center gap-1">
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

          <button
            type="button"
            onClick={() => setInlineOpen((v) => !v)}
            aria-expanded={inlineOpen}
            aria-label={tGoals('expandCardAria', { name: card.goal.name })}
            data-testid={`goal-card-expand-${card.goal.id}`}
            className={cn(
              'inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-transparent text-[var(--dim)] transition-colors duration-150 hover:bg-[var(--card2)] hover:text-[var(--txt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]',
              inlineOpen && 'bg-[var(--card2)] text-[var(--acc-text)]',
            )}
          >
            <ChevronDown
              size={16}
              strokeWidth={1.75}
              aria-hidden="true"
              className={cn(
                'transition-transform duration-200',
                inlineOpen ? 'rotate-180' : '',
              )}
            />
          </button>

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
                <p
                  dir={locale === 'ar' ? 'rtl' : 'ltr'}
                  className="tabular-nums mt-0.5 min-w-0 break-words text-xs font-medium leading-snug text-[var(--txt)]"
                >
                  {card.exceededByUser > 0
                    ? tGoals.rich('exceededText', {
                        amount: formatLatinNumber(card.exceededByUser, 2),
                        unit,
                        bdi: (chunks) => <bdi dir="auto">{chunks}</bdi>,
                      })
                    : tGoals.rich('remainingText', {
                        amount: formatLatinNumber(card.remainingUser, 2),
                        unit,
                        bdi: (chunks) => <bdi dir="auto">{chunks}</bdi>,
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
                            true,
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

      {/* Inline recessed preview & calm quick actions panel (ADR-22 — zero red delete button) */}
      {inlineOpen ? (
        <div
          data-testid={`goal-card-inline-panel-${card.goal.id}`}
          className="mt-3.5 space-y-4 rounded-2xl border border-[var(--line)] bg-[var(--card3)] p-3.5 sm:p-4"
        >
          {/* 3-metric inline snapshot */}
          <div
            className={cn(
              'grid gap-2',
              card.timeRemaining.hasDeadline ? 'grid-cols-3' : 'grid-cols-2',
            )}
          >
            <div className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card)]/75 px-3 py-2">
              <p className="text-[11px] text-[var(--dim)]">
                {tDetail('metricDone')}
              </p>
              <p
                dir={locale === 'ar' ? 'rtl' : 'ltr'}
                className="tabular-nums mt-0.5 min-w-0 break-words text-xs font-semibold text-[var(--txt)]"
              >
                <span dir="ltr" className="num-iso inline-block">
                  {formatLatinNumber(card.achievedUser, 2)} /{' '}
                  {formatLatinNumber(card.totalUser, 2)}
                </span>{' '}
                <bdi dir="auto">{unit}</bdi>
              </p>
            </div>
            <div className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card)]/75 px-3 py-2">
              <p className="text-[11px] text-[var(--dim)]">
                {tDetail('remainingLabel')}
              </p>
              <p
                dir={locale === 'ar' ? 'rtl' : 'ltr'}
                className="tabular-nums mt-0.5 min-w-0 break-words text-xs font-semibold text-[var(--txt)]"
              >
                {card.exceededByUser > 0
                  ? tGoals.rich('exceededText', {
                      amount: formatLatinNumber(card.exceededByUser, 2),
                      unit,
                      bdi: (chunks) => <bdi dir="auto">{chunks}</bdi>,
                    })
                  : tGoals.rich('remainingText', {
                      amount: formatLatinNumber(card.remainingUser, 2),
                      unit,
                      bdi: (chunks) => <bdi dir="auto">{chunks}</bdi>,
                    })}
              </p>
            </div>
            {card.timeRemaining.hasDeadline ? (
              <div className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card)]/75 px-3 py-2">
                <p className="text-[11px] text-[var(--dim)]">
                  {tDetail('timeRemainingLabel')}
                </p>
                <p className="tabular-nums mt-0.5 min-w-0 break-words text-xs font-semibold text-[var(--txt)]">
                  {card.timeRemaining.isPast
                    ? tGoals('deadlinePassedDays', {
                        text: renderDurationText(
                          card.timeRemaining.weeks,
                          card.timeRemaining.days,
                          card.timeRemaining.absDays,
                          true,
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

          {/* Arrival pace line from pure ViewModel */}
          {pace.shouldDisplay ? (
            <p className="tabular-nums min-w-0 break-words text-xs leading-relaxed text-[var(--mut)]">
              {pace.state === 'nodata'
                ? tDetail('rateNoData')
                : pace.state === 'young'
                  ? tDetail('rateYoung', {
                      days: tCommon('daysCount', { count: pace.elapsedDays }),
                    })
                  : pace.state === 'ok' &&
                      pace.rateUserUnitsPerDay !== null &&
                      pace.etaDate
                    ? tDetail.rich('rateOk', {
                        rate: formatLatinNumber(pace.rateUserUnitsPerDay, 2),
                        unit,
                        duration: renderDurationText(
                          pace.durationParts.weeks,
                          pace.durationParts.days,
                          pace.durationParts.totalDays,
                        ),
                        eta: formatLocalDate(pace.etaDate, locale),
                        bdi: (chunks) => <bdi>{chunks}</bdi>,
                      })
                    : null}
            </p>
          ) : null}

          {/* 4 status pills */}
          {canChangeStatus ? (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[var(--mut)]">
                {tGoals('statusRowLabel')}
              </p>
              <SegmentedPills<GoalStatus>
                value={card.goal.status}
                disabled={busyStatus}
                onValueChange={(next) => void handleSelectStatus(next)}
                testId={`goal-card-status-${card.goal.id}`}
                ariaLabel={tGoals('statusRowLabel')}
                columns={4}
                pillClassName="text-xs px-2.5"
                options={GOAL_STATUSES.map((st) => ({
                  value: st,
                  label: statusLabel(st),
                }))}
              />
            </div>
          ) : null}

          {/* Quiet save as template button */}
          {onSaveTemplate ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="quiet-accent"
                size="sm"
                disabled={busyStatus}
                onClick={() => void handleSaveTemplateClick()}
                data-testid={`goal-card-save-template-${card.goal.id}`}
                className="min-h-[44px] border border-[var(--line)] bg-[var(--card)]"
              >
                <BookmarkPlus
                  size={14}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="shrink-0"
                />
                <span>{tDetail('saveAsTemplateBtn')}</span>
              </Button>
              {templateNotice ? (
                <span className="min-w-0 break-words text-xs text-[var(--acc-text)]">
                  {templateNotice === 'duplicate'
                    ? tDetail('templateAlreadyExistsNotice', {
                        name: card.goal.name,
                      })
                    : tDetail('templateSavedNotice', { name: card.goal.name })}
                </span>
              ) : null}
            </div>
          ) : null}

          {/* Linked actions preview with quiet emerald unlink */}
          <div className="space-y-2 border-t border-[var(--line)] pt-3">
            <p className="text-xs font-medium text-[var(--mut)]">
              {tGoals('linkedActionsCompact', {
                count: formatLatinNumber(card.linkedActions.length, 0),
              })}
            </p>
            {card.linkedActions.length === 0 ? (
              <p className="text-xs text-[var(--dim)]">
                {tGoals('noLinkedActionsCompact')}
              </p>
            ) : (
              <ul className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--card)]/70">
                {card.linkedActions.map((la) => (
                  <li
                    key={la.id}
                    className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="min-w-0 break-words text-xs font-semibold text-[var(--txt)]">
                        {la.name}
                      </p>
                      <p
                        dir={locale === 'ar' ? 'rtl' : 'ltr'}
                        className="tabular-nums text-[11px] text-[var(--dim)]"
                      >
                        <span dir="ltr" className="num-iso inline-block">
                          {formatLatinNumber(la.totalAmount, 2)}
                        </span>{' '}
                        <bdi dir="auto">{la.unit}</bdi>
                      </p>
                    </div>
                    {onUnlinkAction ? (
                      <Button
                        variant="quiet-accent"
                        size="sm"
                        disabled={busyStatus}
                        onClick={() => onUnlinkAction(card.goal, la)}
                        data-testid={`goal-card-unlink-${la.id}`}
                        className="min-h-[44px] px-2.5 text-xs"
                      >
                        <Unlink
                          size={13}
                          strokeWidth={1.75}
                          aria-hidden="true"
                          className="shrink-0"
                        />
                        <span>{tDetail('unlinkBtn')}</span>
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Bottom actions bar: Edit, Full Details, Quiet Archive (zero delete button) */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={goalEditHref(locale, card.goal.id)}
                data-testid={`goal-card-edit-${card.goal.id}`}
                className={buttonVariants({
                  variant: 'secondary',
                  size: 'sm',
                  className: 'min-h-[44px] bg-[var(--card)] text-xs',
                })}
              >
                <Pencil
                  size={13}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="shrink-0"
                />
                <span>{tGoals('editShortBtn')}</span>
              </Link>

              <Link
                href={goalDetailHref(locale, card.goal.id)}
                data-testid={`goal-card-full-details-${card.goal.id}`}
                className={buttonVariants({
                  variant: 'outline-accent',
                  size: 'sm',
                  className: 'min-h-[44px] text-xs',
                })}
              >
                <ExternalLink
                  size={13}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="shrink-0"
                />
                <span>{tGoals('fullDetailsBtn')}</span>
              </Link>
            </div>

            {onStatusChange && card.goal.status !== 'archived' ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={busyStatus}
                onClick={() => void handleSelectStatus('archived')}
                data-testid={`goal-card-archive-${card.goal.id}`}
                className="min-h-[44px] px-2.5 text-xs text-[var(--mut)] hover:text-[var(--txt)]"
              >
                <Archive
                  size={13}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="shrink-0"
                />
                <span>{tDetail('archiveBtn')}</span>
              </Button>
            ) : null}
          </div>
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
                  onStatusChange={onStatusChange}
                  onPauseRequest={onPauseRequest}
                  onUnlinkAction={onUnlinkAction}
                  onSaveTemplate={onSaveTemplate}
                />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
