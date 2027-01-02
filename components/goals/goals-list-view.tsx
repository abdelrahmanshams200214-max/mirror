'use client';

import Link from 'next/link';
import {
  Archive,
  Bookmark,
  ChevronDown,
  Link2,
  Pause,
  Plus,
  Search,
  Star,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Select } from '@/components/ui/select';
import { ErrorRetryCard, PageSkeleton } from '@/components/ui/skeleton-blocks';
import type { ISODate } from '@/lib/calc/date';
import {
  actionGoalLinksRepository,
  goalsRepository,
} from '@/lib/data/repositories';
import {
  buildGoalsListViewModel,
  type GoalsListFilters,
  type GoalsSortBy,
  type GoalsViewMode,
  type StandaloneActionVM,
} from '@/lib/data/view-models';
import {
  formatLatinNumber,
  formatLocalDate,
  formatPercent,
  formatQuantityWithUnit,
} from '@/lib/i18n/format';
import { cn } from '@/lib/utils';
import { GoalCard } from './goal-card';
import { LinkActionSheet } from './link-action-sheet';

const INPUT_CLS =
  'min-h-12 w-full min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)] transition-colors focus-visible:border-[var(--acc)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]/30';

export function GoalsListView() {
  const tGoals = useTranslations('goals');
  const tCommon = useTranslations('common');
  const tRec = useTranslations('recurrence');
  const tToday = useTranslations('today');

  const { db, locale, state, loading, error, refresh } = useMirrorData();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] =
    useState<GoalsListFilters['statusFilter']>('all');
  const [periodFilter, setPeriodFilter] = useState<string>('all');
  const [unitFilter, setUnitFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<GoalsSortBy>('manual');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [viewMode, setViewMode] = useState<GoalsViewMode>('by_period');

  const [pausedOpen, setPausedOpen] = useState(false);
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [abandonedOpen, setAbandonedOpen] = useState(false);
  const [linkingAction, setLinkingAction] =
    useState<StandaloneActionVM | null>(null);

  const vm = useMemo(() => {
    if (!state) return null;
    return buildGoalsListViewModel(state.ctx, {
      search,
      statusFilter,
      periodFilter,
      unitFilter,
      sortBy,
      favoritesOnly,
      viewMode,
    });
  }, [
    state,
    search,
    statusFilter,
    periodFilter,
    unitFilter,
    sortBy,
    favoritesOnly,
    viewMode,
  ]);

  if (loading) return <PageSkeleton />;
  if (error || !state || !vm) {
    return <ErrorRetryCard onRetry={() => void refresh()} />;
  }

  const timezone = state.ctx.timezone;
  const today = state.ctx.today;

  async function handleToggleFavorite(goalId: string) {
    await goalsRepository.toggleFavorite(db, goalId, { timezone });
    await refresh();
  }

  async function handleResumeGoal(goalId: string) {
    await goalsRepository.resume(db, goalId, { timezone });
    await refresh();
  }

  async function handleLinkStandalone(goalId: string, fromDate: ISODate) {
    if (!linkingAction) return;
    await actionGoalLinksRepository.linkActionToGoal(
      db,
      {
        actionId: linkingAction.action.id,
        goalId,
        fromDate,
      },
      { timezone },
    );
    await refresh();
  }

  const showActiveSection = statusFilter === 'all' || statusFilter === 'active';
  const showPausedSection =
    (statusFilter === 'all' || statusFilter === 'paused') &&
    vm.pausedGoals.length > 0;
  const showArchivedSection =
    (statusFilter === 'all' || statusFilter === 'archived') &&
    vm.archivedGoals.length > 0;
  const showAbandonedSection =
    (statusFilter === 'all' || statusFilter === 'abandoned') &&
    vm.abandonedGoals.length > 0;

  const hasGoalTemplates = state.templates.some(
    (tmpl) => tmpl.kind === 'goal' && tmpl.deleted_at === null,
  );

  return (
    <div className="space-y-4" data-testid="goals-screen">
      {/* Header + quiet emerald actions (ADR-20: reserve solid primary for forms) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="min-w-0 break-words text-xl font-bold text-[var(--txt)]">
          {tGoals('title')}
        </h1>
        <div className="flex flex-wrap items-center gap-1.5">
          {hasGoalTemplates ? (
            <Link
              href={`/${locale}/goals/new`}
              data-testid="goals-from-template-btn"
              className={buttonVariants({
                variant: 'quiet-accent',
                size: 'sm',
                className: 'px-3 text-xs sm:text-sm',
              })}
            >
              <Bookmark
                size={15}
                strokeWidth={1.75}
                aria-hidden="true"
                className="shrink-0"
              />
              <span>{tGoals('fromTemplateBtn')}</span>
            </Link>
          ) : null}
          <Link
            href={`/${locale}/goals/new`}
            data-testid="goals-new-btn"
            className={buttonVariants({
              variant: 'quiet-accent',
              size: 'sm',
              className: 'border border-[var(--acc-border)] bg-[var(--acc-soft)] px-3 text-xs sm:text-sm',
            })}
          >
            <Plus size={15} strokeWidth={2} aria-hidden="true" className="shrink-0" />
            <span>{tGoals('newGoal')}</span>
          </Link>
        </div>
      </div>

      {/* Compact search + single-row custom <Select> filters (§5.2 #1–#2, ADR-20) */}
      <div className="space-y-2.5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search
              size={16}
              strokeWidth={1.75}
              aria-hidden="true"
              className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--dim)]"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tGoals('searchPlaceholder')}
              aria-label={tGoals('searchLabel')}
              data-testid="goals-search-input"
              className={cn(INPUT_CLS, 'bg-[var(--card)] ps-10')}
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant={viewMode === 'by_period' ? 'outline-accent' : 'ghost'}
              size="sm"
              onClick={() => setViewMode('by_period')}
              data-testid="goals-view-by-period"
              className={cn(
                'flex-1 whitespace-nowrap px-3 text-xs sm:flex-initial',
                viewMode === 'by_period'
                  ? ''
                  : 'border border-[var(--line)] bg-[var(--card)] text-[var(--mut)] hover:text-[var(--txt)]',
              )}
            >
              {tGoals('viewByPeriod')}
            </Button>
            <Button
              variant={viewMode === 'all' ? 'outline-accent' : 'ghost'}
              size="sm"
              onClick={() => setViewMode('all')}
              data-testid="goals-view-all"
              className={cn(
                'flex-1 whitespace-nowrap px-3 text-xs sm:flex-initial',
                viewMode === 'all'
                  ? ''
                  : 'border border-[var(--line)] bg-[var(--card)] text-[var(--mut)] hover:text-[var(--txt)]',
              )}
            >
              {tGoals('viewAll')}
            </Button>
          </div>
        </div>

        <div className="grid min-w-0 grid-cols-1 gap-2 lg:grid-cols-[3fr_2fr] lg:items-end">
          <div className="grid min-w-0 grid-cols-3 gap-1.5 sm:gap-2">
            <div className="flex min-w-0 flex-col gap-1">
              <label
                htmlFor="goals-filter-status"
                className="min-w-0 break-words px-0.5 text-[11px] font-medium text-[var(--dim)]"
              >
                {tGoals('filterStatus')}
              </label>
              <Select
                id="goals-filter-status"
                size="sm"
                value={statusFilter}
                onValueChange={(next) =>
                  setStatusFilter(next as GoalsListFilters['statusFilter'])
                }
                ariaLabel={tGoals('filterStatus')}
                testId="goals-filter-status"
                triggerClassName="bg-[var(--card)] px-2 text-xs sm:px-3"
                options={[
                  { value: 'all', label: tCommon('all') },
                  { value: 'active', label: tGoals('filterActive') },
                  {
                    value: 'paused',
                    label: tGoals('pausedSectionTitle', {
                      count: vm.pausedGoals.length,
                    }),
                  },
                  {
                    value: 'archived',
                    label: tGoals('archivedSectionTitle', {
                      count: vm.archivedGoals.length,
                    }),
                  },
                  {
                    value: 'abandoned',
                    label: tGoals('abandonedSectionTitle', {
                      count: vm.abandonedGoals.length,
                    }),
                  },
                ]}
              />
            </div>

            <div className="flex min-w-0 flex-col gap-1">
              <label
                htmlFor="goals-filter-period"
                className="min-w-0 break-words px-0.5 text-[11px] font-medium text-[var(--dim)]"
              >
                {tGoals('filterPeriod')}
              </label>
              <Select
                id="goals-filter-period"
                size="sm"
                value={periodFilter}
                onValueChange={setPeriodFilter}
                ariaLabel={tGoals('filterPeriod')}
                testId="goals-filter-period"
                triggerClassName="bg-[var(--card)] px-2 text-xs sm:px-3"
                options={[
                  { value: 'all', label: tCommon('all') },
                  {
                    value: 'none',
                    label: tGoals('withoutPeriodSection'),
                  },
                  ...vm.availablePeriods.map((p) => ({
                    value: p.id,
                    label: p.name,
                  })),
                ]}
              />
            </div>

            <div className="flex min-w-0 flex-col gap-1">
              <label
                htmlFor="goals-filter-unit"
                className="min-w-0 break-words px-0.5 text-[11px] font-medium text-[var(--dim)]"
              >
                {tGoals('filterUnit')}
              </label>
              <Select
                id="goals-filter-unit"
                size="sm"
                value={unitFilter}
                onValueChange={setUnitFilter}
                ariaLabel={tGoals('filterUnit')}
                testId="goals-filter-unit"
                triggerClassName="bg-[var(--card)] px-2 text-xs sm:px-3"
                options={[
                  { value: 'all', label: tCommon('all') },
                  ...vm.availableUnits.map((u) => ({
                    value: u,
                    label: u,
                  })),
                ]}
              />
            </div>
          </div>

          <div className="grid min-w-0 grid-cols-2 items-end gap-1.5 sm:gap-2">
            <div className="flex min-w-0 flex-col gap-1">
              <label
                htmlFor="goals-sort-select"
                className="min-w-0 break-words px-0.5 text-[11px] font-medium text-[var(--dim)]"
              >
                {tGoals('sortBy')}
              </label>
              <Select
                id="goals-sort-select"
                size="sm"
                value={sortBy}
                onValueChange={(next) => setSortBy(next as GoalsSortBy)}
                ariaLabel={tGoals('sortBy')}
                testId="goals-sort-select"
                triggerClassName="bg-[var(--card)] px-2 text-xs sm:px-3"
                options={[
                  { value: 'manual', label: tGoals('sortManual') },
                  { value: 'deadline', label: tGoals('sortDeadline') },
                  { value: 'pct', label: tGoals('sortPct') },
                  { value: 'updated', label: tGoals('sortUpdated') },
                ]}
              />
            </div>

            <Button
              variant={favoritesOnly ? 'subtle-amber' : 'ghost'}
              size="sm"
              onClick={() => setFavoritesOnly((v) => !v)}
              aria-pressed={favoritesOnly}
              data-testid="goals-favorites-only-btn"
              className={cn(
                'w-full whitespace-nowrap no-underline text-xs',
                favoritesOnly
                  ? ''
                  : 'border border-[var(--line)] bg-[var(--card)] text-[var(--mut)] hover:text-[var(--txt)]',
              )}
            >
              <Star
                size={14}
                strokeWidth={1.75}
                fill={favoritesOnly ? 'currentColor' : 'none'}
                aria-hidden="true"
                className={cn(
                  'shrink-0',
                  favoritesOnly ? '' : 'text-[var(--amber)]',
                )}
              />
              <span>{tGoals('favoritesOnly')}</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Active Goals (By Period or All) */}
      {showActiveSection ? (
        vm.allFilteredActiveGoals.length === 0 &&
        vm.periodGroups.length === 0 ? (
          <EmptyState
            testId="goals-empty-state"
            message={tGoals('emptyTitle')}
            primaryAction={{
              label: tGoals('emptyAction'),
              href: `/${locale}/goals/new`,
              testId: 'goals-empty-create-btn',
            }}
          />
        ) : viewMode === 'all' ? (
          <section className="space-y-3" data-testid="goals-all-list">
            {vm.allFilteredActiveGoals.map((card) => (
              <GoalCard
                key={card.goal.id}
                card={card}
                locale={locale}
                onToggleFavorite={handleToggleFavorite}
                subtitle={card.periodName ?? undefined}
              />
            ))}
          </section>
        ) : (
          <div className="space-y-4" data-testid="goals-by-period-list">
            {vm.periodGroups.map((group) => (
              <section
                key={group.period.id}
                data-testid={`period-group-${group.period.id}`}
                className="min-w-0 space-y-3 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <h2 className="min-w-0 break-words text-base font-semibold text-[var(--txt)]">
                        {group.period.name}
                      </h2>
                      {group.isEnded ? (
                        <Badge variant="outline">
                          {tGoals('periodEndedBadge')}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="tabular-nums mt-0.5 text-xs text-[var(--dim)]">
                      {formatLocalDate(group.period.starts_on, locale)}
                      {' — '}
                      {formatLocalDate(group.period.ends_on, locale)}
                    </p>
                  </div>

                  {group.progress.showUnifiedBar &&
                  group.progress.pct !== null ? (
                    <span
                      data-testid={`period-bar-pct-${group.period.id}`}
                      className={cn(
                        'num-iso text-sm font-bold',
                        group.progress.pct > 0
                          ? 'text-[var(--acc-text)]'
                          : 'text-[var(--txt)]',
                      )}
                    >
                      {formatPercent(group.progress.pct)}
                    </span>
                  ) : null}
                </div>

                {/* Unified period bar ONLY when active goals share one unit (§5.2 #4) */}
                {group.progress.showUnifiedBar ? (
                  <ProgressBar
                    testId={`period-unified-bar-${group.period.id}`}
                    barWidth={group.progress.barWidth}
                    isEmpty={group.progress.isEmptyProgress}
                    emptyLabel={tGoals('periodEmptyBar')}
                    size="thin"
                    ariaLabel={group.period.name}
                  />
                ) : group.progress.mixedUnits ? (
                  <p
                    data-testid={`period-mixed-units-${group.period.id}`}
                    className="min-w-0 break-words text-xs text-[var(--dim)]"
                  >
                    {tGoals('periodMixedUnitsHint')}
                  </p>
                ) : null}

                <div className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
                  {group.goals.map((card) => (
                    <GoalCard
                      key={card.goal.id}
                      card={card}
                      locale={locale}
                      flat
                      onToggleFavorite={handleToggleFavorite}
                    />
                  ))}
                </div>
              </section>
            ))}

            {vm.unassignedGoals.length > 0 ? (
              <section
                data-testid="goals-without-period"
                className="space-y-3"
              >
                <h2 className="text-sm font-semibold text-[var(--mut)]">
                  {tGoals('withoutPeriodSection')}
                </h2>
                {vm.unassignedGoals.map((card) => (
                  <GoalCard
                    key={card.goal.id}
                    card={card}
                    locale={locale}
                    onToggleFavorite={handleToggleFavorite}
                  />
                ))}
              </section>
            ) : null}
          </div>
        )
      ) : null}

      {/* Always-visible "Actions without a goal" section (§5.2 #7) */}
      {vm.standaloneActions.length > 0 ? (
        <section data-testid="standalone-actions-section">
          <Card className="p-0 overflow-hidden">
            <h2 className="border-b border-[var(--line)] px-4 py-3 text-sm font-semibold text-[var(--txt)]">
              {tGoals('standaloneSectionTitle', {
                count: formatLatinNumber(vm.standaloneActions.length, 0),
              })}
            </h2>

            <ul className="divide-y divide-[var(--line)]">
              {vm.standaloneActions.map((item) => (
                <li
                  key={item.action.id}
                  data-testid={`standalone-action-${item.action.id}`}
                  className="flex min-w-0 flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="min-w-0 break-words text-sm font-semibold text-[var(--txt)]">
                      {item.action.name}
                    </p>
                    <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[var(--dim)]">
                      <span className="tabular-nums">
                        {formatQuantityWithUnit(
                          item.weeklyTargetUser,
                          item.action.unit,
                          2,
                        )}
                      </span>
                      <span className="num-iso">
                        {tToday('weightBadge', {
                          weight: formatLatinNumber(item.weight, 2),
                        })}
                      </span>
                      <span>{tRec(item.action.recurrence)}</span>
                    </p>
                  </div>

                  <Button
                    variant="quiet-accent"
                    size="sm"
                    onClick={() => setLinkingAction(item)}
                    data-testid={`standalone-link-btn-${item.action.id}`}
                  >
                    <Link2
                      size={14}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="shrink-0"
                    />
                    <span>{tGoals('linkToGoalButton')}</span>
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      ) : null}

      {/* Separate collapsed sections: Paused, Archived, Abandoned (§5.2 #8) */}
      {showPausedSection ? (
        <section
          data-testid="goals-paused-section"
          className="min-w-0 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)]"
        >
          <button
            type="button"
            onClick={() => setPausedOpen((v) => !v)}
            aria-expanded={pausedOpen}
            data-testid="goals-paused-toggle"
            className="flex min-h-12 w-full min-w-0 items-center justify-between gap-2 px-4 text-start text-xs font-medium text-[var(--mut)] transition-colors hover:text-[var(--txt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]"
          >
            <span className="flex min-w-0 items-center gap-2">
              <Pause
                size={14}
                strokeWidth={1.75}
                aria-hidden="true"
                className="shrink-0 text-[var(--amber)]"
              />
              <span className="min-w-0 break-words">
                {tGoals('pausedSectionTitle', {
                  count: formatLatinNumber(vm.pausedGoals.length, 0),
                })}
              </span>
            </span>
            <ChevronDown
              size={15}
              strokeWidth={1.75}
              aria-hidden="true"
              className={cn(
                'shrink-0 text-[var(--dim)] transition-transform duration-200',
                pausedOpen || statusFilter === 'paused' ? 'rotate-180' : '',
              )}
            />
          </button>

          {pausedOpen || statusFilter === 'paused' ? (
            <div className="divide-y divide-[var(--line)] border-t border-[var(--line)] px-4">
              {vm.pausedGoals.map((pg) => (
                <GoalCard
                  key={pg.goal.id}
                  card={pg}
                  locale={locale}
                  flat
                  showProgress={false}
                  subtitle={`${tGoals('pausedFromLabel', {
                    date: formatLocalDate(pg.pausedFrom, locale),
                  })} · ${
                    pg.pausedUntil
                      ? tGoals('pausedUntilLabel', {
                          date: formatLocalDate(pg.pausedUntil, locale),
                        })
                      : tGoals('pausedIndefinite')
                  } · ${tGoals('pausedDaysCount', {
                    text: tCommon('daysCount', { count: pg.pausedDays }),
                  })}`}
                  extraAction={{
                    label: tGoals('resumeButton'),
                    onClick: () => void handleResumeGoal(pg.goal.id),
                    testId: `goal-resume-btn-${pg.goal.id}`,
                  }}
                />
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {showArchivedSection ? (
        <section
          data-testid="goals-archived-section"
          className="min-w-0 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)]"
        >
          <button
            type="button"
            onClick={() => setArchivedOpen((v) => !v)}
            aria-expanded={archivedOpen}
            data-testid="goals-archived-toggle"
            className="flex min-h-12 w-full min-w-0 items-center justify-between gap-2 px-4 text-start text-xs font-medium text-[var(--mut)] transition-colors hover:text-[var(--txt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]"
          >
            <span className="flex min-w-0 items-center gap-2">
              <Archive
                size={14}
                strokeWidth={1.75}
                aria-hidden="true"
                className="shrink-0 text-[var(--dim)]"
              />
              <span className="min-w-0 break-words">
                {tGoals('archivedSectionTitle', {
                  count: formatLatinNumber(vm.archivedGoals.length, 0),
                })}
              </span>
            </span>
            <ChevronDown
              size={15}
              strokeWidth={1.75}
              aria-hidden="true"
              className={cn(
                'shrink-0 text-[var(--dim)] transition-transform duration-200',
                archivedOpen || statusFilter === 'archived' ? 'rotate-180' : '',
              )}
            />
          </button>

          {archivedOpen || statusFilter === 'archived' ? (
            <div className="divide-y divide-[var(--line)] border-t border-[var(--line)] px-4">
              {vm.archivedGoals.map((ag) => (
                <GoalCard
                  key={ag.goal.id}
                  card={ag}
                  locale={locale}
                  flat
                  showProgress={true}
                  extraAction={{
                    label: tGoals('reactivateButton'),
                    onClick: () => void handleResumeGoal(ag.goal.id),
                    testId: `goal-reactivate-archived-${ag.goal.id}`,
                  }}
                />
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {showAbandonedSection ? (
        <section
          data-testid="goals-abandoned-section"
          className="min-w-0 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)]"
        >
          <button
            type="button"
            onClick={() => setAbandonedOpen((v) => !v)}
            aria-expanded={abandonedOpen}
            data-testid="goals-abandoned-toggle"
            className="flex min-h-12 w-full min-w-0 items-center justify-between gap-2 px-4 text-start text-xs font-medium text-[var(--mut)] transition-colors hover:text-[var(--txt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]"
          >
            <span className="flex min-w-0 items-center gap-2">
              <XCircle
                size={14}
                strokeWidth={1.75}
                aria-hidden="true"
                className="shrink-0 text-[var(--dim)]"
              />
              <span className="min-w-0 break-words">
                {tGoals('abandonedSectionTitle', {
                  count: formatLatinNumber(vm.abandonedGoals.length, 0),
                })}
              </span>
            </span>
            <ChevronDown
              size={15}
              strokeWidth={1.75}
              aria-hidden="true"
              className={cn(
                'shrink-0 text-[var(--dim)] transition-transform duration-200',
                abandonedOpen || statusFilter === 'abandoned'
                  ? 'rotate-180'
                  : '',
              )}
            />
          </button>

          {abandonedOpen || statusFilter === 'abandoned' ? (
            <div className="divide-y divide-[var(--line)] border-t border-[var(--line)] px-4">
              {vm.abandonedGoals.map((ab) => (
                <GoalCard
                  key={ab.goal.id}
                  card={ab}
                  locale={locale}
                  flat
                  showProgress={false}
                  extraAction={{
                    label: tGoals('reactivateButton'),
                    onClick: () => void handleResumeGoal(ab.goal.id),
                    testId: `goal-reactivate-abandoned-${ab.goal.id}`,
                  }}
                />
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {linkingAction ? (
        <LinkActionSheet
          key={linkingAction.action.id}
          mode="from-action"
          open={true}
          locale={locale}
          today={today}
          action={linkingAction.action}
          firstLogDate={linkingAction.firstLogDate}
          eligibleGoals={linkingAction.eligibleGoals}
          onConfirm={handleLinkStandalone}
          onClose={() => setLinkingAction(null)}
        />
      ) : null}
    </div>
  );
}
