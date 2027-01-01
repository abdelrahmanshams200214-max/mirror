'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { EmptyState } from '@/components/ui/empty-state';
import { ProgressBar } from '@/components/ui/progress-bar';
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
import { GoalCard } from './goal-card';
import { LinkActionSheet } from './link-action-sheet';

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

  return (
    <div className="space-y-5" data-testid="goals-screen">
      {/* Header + fixed New Goal button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold text-[var(--txt)]">
          {tGoals('title')}
        </h1>
        <Link
          href={`/${locale}/goals/new`}
          data-testid="goals-new-btn"
          className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--acc)] px-5 text-sm font-semibold text-[var(--acc-fg)] hover:opacity-90"
        >
          {tGoals('newGoal')}
        </Link>
      </div>

      {/* Single toolbar: search, filter, sort, favorites toggle, view mode (§5.2 #1–#2) */}
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-3.5 space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tGoals('searchPlaceholder')}
            aria-label={tGoals('searchLabel')}
            data-testid="goals-search-input"
            className="min-h-12 flex-1 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)]"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode('by_period')}
              data-testid="goals-view-by-period"
              className={
                viewMode === 'by_period'
                  ? 'min-h-12 rounded-xl bg-[var(--acc)] px-3.5 text-xs font-semibold text-[var(--acc-fg)]'
                  : 'min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-xs text-[var(--txt)]'
              }
            >
              {tGoals('viewByPeriod')}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('all')}
              data-testid="goals-view-all"
              className={
                viewMode === 'all'
                  ? 'min-h-12 rounded-xl bg-[var(--acc)] px-3.5 text-xs font-semibold text-[var(--acc-fg)]'
                  : 'min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-xs text-[var(--txt)]'
              }
            >
              {tGoals('viewAll')}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(
                e.target.value as GoalsListFilters['statusFilter'],
              )
            }
            aria-label={tGoals('filterStatus')}
            data-testid="goals-filter-status"
            className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-xs text-[var(--txt)]"
          >
            <option value="all">{tCommon('all')}</option>
            <option value="active">{tGoals('title')}</option>
            <option value="paused">
              {tGoals('pausedSectionTitle', { count: vm.pausedGoals.length })}
            </option>
            <option value="archived">
              {tGoals('archivedSectionTitle', {
                count: vm.archivedGoals.length,
              })}
            </option>
            <option value="abandoned">
              {tGoals('abandonedSectionTitle', {
                count: vm.abandonedGoals.length,
              })}
            </option>
          </select>

          <select
            value={periodFilter}
            onChange={(e) => setPeriodFilter(e.target.value)}
            aria-label={tGoals('filterPeriod')}
            data-testid="goals-filter-period"
            className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-xs text-[var(--txt)]"
          >
            <option value="all">{tCommon('all')}</option>
            <option value="none">{tGoals('withoutPeriodSection')}</option>
            {vm.availablePeriods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            value={unitFilter}
            onChange={(e) => setUnitFilter(e.target.value)}
            aria-label={tGoals('filterUnit')}
            data-testid="goals-filter-unit"
            className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-xs text-[var(--txt)]"
          >
            <option value="all">{tCommon('all')}</option>
            {vm.availableUnits.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as GoalsSortBy)}
            aria-label={tGoals('sortBy')}
            data-testid="goals-sort-select"
            className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-xs text-[var(--txt)]"
          >
            <option value="manual">{tGoals('sortManual')}</option>
            <option value="deadline">{tGoals('sortDeadline')}</option>
            <option value="pct">{tGoals('sortPct')}</option>
            <option value="updated">{tGoals('sortUpdated')}</option>
          </select>

          <button
            type="button"
            onClick={() => setFavoritesOnly((v) => !v)}
            aria-pressed={favoritesOnly}
            data-testid="goals-favorites-only-btn"
            className={
              favoritesOnly
                ? 'min-h-12 rounded-xl bg-[var(--amber)] px-3 text-xs font-semibold text-[var(--amber-fg)]'
                : 'min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-xs text-[var(--txt)]'
            }
          >
            {tGoals('favoritesOnly')}
          </button>
        </div>
      </section>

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
          <div className="space-y-5" data-testid="goals-by-period-list">
            {vm.periodGroups.map((group) => (
              <section
                key={group.period.id}
                data-testid={`period-group-${group.period.id}`}
                className="space-y-3 rounded-2xl border border-[var(--line)] bg-[var(--card2)] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-[var(--txt)]">
                        {group.period.name}
                      </h2>
                      {group.isEnded ? (
                        <span className="rounded-lg border border-[var(--line)] bg-[var(--card)] px-2 py-0.5 text-xs text-[var(--dim)]">
                          {tGoals('periodEndedBadge')}
                        </span>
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
                      className="num-iso text-sm font-semibold text-[var(--txt)]"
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
                    ariaLabel={group.period.name}
                  />
                ) : group.progress.mixedUnits ? (
                  <p
                    data-testid={`period-mixed-units-${group.period.id}`}
                    className="text-xs text-[var(--dim)]"
                  >
                    {tGoals('periodMixedUnitsHint')}
                  </p>
                ) : null}

                <div className="space-y-3 pt-1">
                  {group.goals.map((card) => (
                    <GoalCard
                      key={card.goal.id}
                      card={card}
                      locale={locale}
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
        <section
          data-testid="standalone-actions-section"
          className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 space-y-3"
        >
          <h2 className="text-base font-semibold text-[var(--txt)]">
            {tGoals('standaloneSectionTitle', {
              count: formatLatinNumber(vm.standaloneActions.length, 0),
            })}
          </h2>

          <ul className="space-y-2.5">
            {vm.standaloneActions.map((item) => (
              <li
                key={item.action.id}
                data-testid={`standalone-action-${item.action.id}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[var(--txt)]">
                    {item.action.name}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--mut)]">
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

                <button
                  type="button"
                  onClick={() => setLinkingAction(item)}
                  data-testid={`standalone-link-btn-${item.action.id}`}
                  className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] px-4 text-xs font-medium text-[var(--txt)] hover:border-[var(--acc)]"
                >
                  {tGoals('linkToGoalButton')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Separate collapsed sections: Paused, Archived, Abandoned (§5.2 #8) */}
      {showPausedSection ? (
        <section
          data-testid="goals-paused-section"
          className="rounded-2xl border border-[var(--line)] bg-[var(--card2)] p-3"
        >
          <button
            type="button"
            onClick={() => setPausedOpen((v) => !v)}
            aria-expanded={pausedOpen}
            data-testid="goals-paused-toggle"
            className="flex min-h-12 w-full items-center justify-between px-2 text-sm font-medium text-[var(--mut)] hover:text-[var(--txt)]"
          >
            <span>
              {tGoals('pausedSectionTitle', {
                count: formatLatinNumber(vm.pausedGoals.length, 0),
              })}
            </span>
          </button>

          {pausedOpen || statusFilter === 'paused' ? (
            <div className="mt-3 space-y-3">
              {vm.pausedGoals.map((pg) => (
                <GoalCard
                  key={pg.goal.id}
                  card={pg}
                  locale={locale}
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
          className="rounded-2xl border border-[var(--line)] bg-[var(--card2)] p-3"
        >
          <button
            type="button"
            onClick={() => setArchivedOpen((v) => !v)}
            aria-expanded={archivedOpen}
            data-testid="goals-archived-toggle"
            className="flex min-h-12 w-full items-center justify-between px-2 text-sm font-medium text-[var(--mut)] hover:text-[var(--txt)]"
          >
            <span>
              {tGoals('archivedSectionTitle', {
                count: formatLatinNumber(vm.archivedGoals.length, 0),
              })}
            </span>
          </button>

          {archivedOpen || statusFilter === 'archived' ? (
            <div className="mt-3 space-y-3">
              {vm.archivedGoals.map((ag) => (
                <GoalCard
                  key={ag.goal.id}
                  card={ag}
                  locale={locale}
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
          className="rounded-2xl border border-[var(--line)] bg-[var(--card2)] p-3"
        >
          <button
            type="button"
            onClick={() => setAbandonedOpen((v) => !v)}
            aria-expanded={abandonedOpen}
            data-testid="goals-abandoned-toggle"
            className="flex min-h-12 w-full items-center justify-between px-2 text-sm font-medium text-[var(--mut)] hover:text-[var(--txt)]"
          >
            <span>
              {tGoals('abandonedSectionTitle', {
                count: formatLatinNumber(vm.abandonedGoals.length, 0),
              })}
            </span>
          </button>

          {abandonedOpen || statusFilter === 'abandoned' ? (
            <div className="mt-3 space-y-3">
              {vm.abandonedGoals.map((ab) => (
                <GoalCard
                  key={ab.goal.id}
                  card={ab}
                  locale={locale}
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
