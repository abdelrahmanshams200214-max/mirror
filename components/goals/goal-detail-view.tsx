'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Archive,
  ArrowLeft,
  Bookmark,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  History,
  Link2,
  Pause,
  Pencil,
  Plus,
  RotateCcw,
  Star,
  Trash2,
  Unlink,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { openExternalUrl } from '@/lib/platform/file-io';
import { goalEditHref } from '@/lib/platform/routes';
import { isNativeAndroid } from '@/lib/platform/runtime';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ProgressBar } from '@/components/ui/progress-bar';
import { ErrorRetryCard, PageSkeleton } from '@/components/ui/skeleton-blocks';
import type { ISODate } from '@/lib/calc/date';
import {
  actionGoalLinksRepository,
  goalsRepository,
  stageItemsRepository,
  templatesRepository,
} from '@/lib/data/repositories';
import { buildGoalTemplatePayload } from '@/lib/data/template-helpers';
import {
  buildGoalDetailViewModel,
  type GoalLinkedActionVM,
} from '@/lib/data/view-models';
import {
  formatLatinNumber,
  formatLocalDate,
  formatLocalDateTime,
  formatPercent,
  formatShortDate,
} from '@/lib/i18n/format';
import { cn } from '@/lib/utils';
import { GoalCard } from './goal-card';
import { GoalPauseSheet } from './goal-pause-sheet';
import { LinkActionSheet } from './link-action-sheet';
import { StagesManager } from './stages-manager';

const KNOWN_CHANGE_FIELDS = new Set([
  'total_target',
  'deadline',
  'unit',
  'measure_type',
  'status',
  'paused_from',
  'paused_until',
  'deadline_shifted',
  'action_linked',
  'action_unlinked',
  'stage_added',
  'stage_done',
  'stage_reopened',
  'stage_cancelled',
]);

const INPUT_CLS =
  'min-h-12 w-full min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)] transition-colors focus-visible:border-[var(--acc)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]/30';

export function GoalDetailView({ goalId }: { goalId: string }) {
  const router = useRouter();
  const tGoals = useTranslations('goals');
  const tDetail = useTranslations('goals.detail');
  const tStages = useTranslations('goals.stages');
  const tMeasure = useTranslations('measure');
  const tRec = useTranslations('recurrence');
  const tCommon = useTranslations('common');
  const tVal = useTranslations('validation');

  const { db, locale, state, loading, error, refresh, checkGoalCompletions } =
    useMirrorData();

  const [pauseOpen, setPauseOpen] = useState(false);
  const [linkSheetOpen, setLinkSheetOpen] = useState(false);
  const [unlinkTarget, setUnlinkTarget] = useState<GoalLinkedActionVM | null>(
    null,
  );
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [templateNotice, setTemplateNotice] = useState<{
    name: string;
    duplicate: boolean;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const vm = useMemo(() => {
    if (!state) return null;
    return buildGoalDetailViewModel(state.ctx, goalId, {
      goalChanges: state.goalChanges,
      goalLinks: state.goalLinks,
      goalCompletions: state.goalCompletions,
    });
  }, [state, goalId]);

  if (loading) return <PageSkeleton />;
  if (error || !state) {
    return <ErrorRetryCard onRetry={() => void refresh()} />;
  }
  if (!vm) {
    return (
      <Card className="p-6">
        <p className="text-sm text-[var(--mut)]">{tDetail('notFound')}</p>
        <Link
          href={`/${locale}/goals`}
          className={buttonVariants({ variant: 'primary', className: 'mt-4' })}
        >
          {tCommon('back')}
        </Link>
      </Card>
    );
  }

  const timezone = state.ctx.timezone;
  const today = state.ctx.today;
  const unit = vm.goal.unit;
  const effectiveNote = noteDraft !== null ? noteDraft : (vm.goal.note ?? '');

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

  async function handlePauseConfirm(input: {
    paused_from: ISODate;
    paused_until: ISODate | null;
    shift_deadline: boolean;
  }) {
    await goalsRepository.pause(db, vm!.goal.id, input, { timezone });
    await refresh();
  }

  async function handleArchive() {
    setBusy(true);
    try {
      await goalsRepository.archive(db, vm!.goal.id, { timezone });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleAbandon() {
    setBusy(true);
    try {
      await goalsRepository.abandon(db, vm!.goal.id, { timezone });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleReactivate() {
    setBusy(true);
    try {
      await goalsRepository.reactivate(db, vm!.goal.id, { timezone });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteGoal() {
    setBusy(true);
    try {
      await goalsRepository.softDelete(db, vm!.goal.id, { timezone });
      await refresh();
      router.push(`/${locale}/goals`);
    } finally {
      setBusy(false);
    }
  }

  async function handleLinkFromGoal(actionId: string, fromDate: ISODate) {
    await actionGoalLinksRepository.linkActionToGoal(
      db,
      { actionId, goalId: vm!.goal.id, fromDate },
      { timezone },
    );
    await checkGoalCompletions();
    await refresh();
  }

  async function handleConfirmUnlink() {
    if (!unlinkTarget) return;
    setBusy(true);
    try {
      await actionGoalLinksRepository.unlinkActionFromGoal(
        db,
        { actionId: unlinkTarget.action.id, toDate: today },
        { timezone },
      );
      setUnlinkTarget(null);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveNote(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await goalsRepository.updateNote(db, vm!.goal.id, effectiveNote, {
        timezone,
      });
      setNoteDraft(null);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleAddLink(e: React.FormEvent) {
    e.preventDefault();
    setLinkError(null);
    const trimmedLabel = linkLabel.trim();
    const trimmedUrl = linkUrl.trim();
    if (!trimmedLabel || !trimmedUrl) {
      setLinkError(tVal('required'));
      return;
    }
    if (!/^https?:\/\//i.test(trimmedUrl)) {
      setLinkError(tVal('invalidUrl'));
      return;
    }
    setBusy(true);
    try {
      await goalsRepository.addLink(
        db,
        {
          goal_id: vm!.goal.id,
          label: trimmedLabel,
          url: trimmedUrl,
          position: vm!.links.length,
        },
        { timezone },
      );
      setLinkLabel('');
      setLinkUrl('');
      await refresh();
    } catch {
      setLinkError(tVal('invalidUrl'));
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveLink(linkId: string) {
    await goalsRepository.softDeleteLink(db, linkId, { timezone });
    await refresh();
  }

  async function handleAddStage(name: string, dueOn: ISODate | null) {
    await stageItemsRepository.create(
      db,
      {
        goal_id: vm!.goal.id,
        name,
        due_on: dueOn,
        position: vm!.stages.items.length,
      },
      { timezone },
    );
    await checkGoalCompletions();
    await refresh();
  }

  async function handleMarkStageDone(stageId: string, completedOn: ISODate) {
    await stageItemsRepository.markDone(db, stageId, completedOn, { timezone });
    await checkGoalCompletions();
    await refresh();
  }

  async function handleReopenStage(stageId: string) {
    await stageItemsRepository.reopen(db, stageId, { timezone });
    await refresh();
  }

  async function handleCancelStage(stageId: string, cancelledOn: ISODate) {
    await stageItemsRepository.cancel(db, stageId, cancelledOn, { timezone });
    await checkGoalCompletions();
    await refresh();
  }

  function formatChangeValue(field: string, value: string | null): string {
    if (value === null || value === '') return tCommon('none');
    const trimmed = value.trim();
    if (
      field === 'measure_type' &&
      (trimmed === 'count' ||
        trimmed === 'duration' ||
        trimmed === 'amount' ||
        trimmed === 'stages')
    ) {
      return tMeasure(trimmed);
    }
    switch (trimmed) {
      case 'active':
      case 'open':
        return tGoals('statusPillActive');
      case 'paused':
        return tGoals('statusPillPaused');
      case 'abandoned':
        return tGoals('statusPillAbandoned');
      case 'archived':
        return tGoals('statusPillArchived');
      case 'done':
        return tStages('statusDone');
      case 'cancelled':
        return tStages('statusCancelled');
      default:
        return value;
    }
  }

  async function handleSaveGoalAsTemplate() {
    setBusy(true);
    setTemplateNotice(null);
    try {
      const savedName = vm!.goal.name.trim().slice(0, 80);
      const exists = state!.templates.some(
        (t) =>
          t.deleted_at === null &&
          t.kind === 'goal' &&
          t.name.trim().toLowerCase() === savedName.toLowerCase(),
      );
      if (exists) {
        setTemplateNotice({ name: savedName, duplicate: true });
        return;
      }
      const payload = buildGoalTemplatePayload(
        {
          name: vm!.goal.name,
          measure_type: vm!.goal.measure_type,
          unit: vm!.goal.unit,
          unit_key: vm!.goal.unit_key,
          total_target: vm!.goal.total_target,
          deadline: vm!.goal.deadline,
        },
        today,
      );
      await templatesRepository.create(
        db,
        {
          name: savedName,
          kind: 'goal',
          payload,
        },
        { timezone },
      );
      setTemplateNotice({ name: savedName, duplicate: false });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleReorderStages(orderedIds: string[]) {
    await stageItemsRepository.reorder(db, vm!.goal.id, orderedIds, {
      timezone,
    });
    await refresh();
  }

  const statusPillLabel =
    vm.goal.status === 'active'
      ? tGoals('statusPillActive')
      : vm.goal.status === 'paused'
        ? tGoals('statusPillPaused')
        : vm.goal.status === 'abandoned'
          ? tGoals('statusPillAbandoned')
          : tGoals('statusPillArchived');

  return (
    <div className="space-y-4" data-testid="goal-detail-screen">
      {/* Header: 2 clean rows on mobile so the goal title never squishes */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            href={`/${locale}/goals`}
            className={buttonVariants({
              variant: 'ghost',
              size: 'sm',
              className: 'shrink-0 px-2 text-[var(--mut)]',
            })}
          >
            <ArrowLeft
              size={15}
              strokeWidth={1.75}
              aria-hidden="true"
              className="shrink-0 rtl:rotate-180"
            />
            <span>{tCommon('back')}</span>
          </Link>

          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <Button
              variant="quiet-accent"
              size="sm"
              disabled={busy}
              onClick={() => void handleSaveGoalAsTemplate()}
              data-testid="goal-detail-save-template-btn"
              className="whitespace-nowrap"
            >
              <Bookmark
                size={14}
                strokeWidth={1.75}
                aria-hidden="true"
                className="shrink-0"
              />
              <span>{tDetail('saveAsTemplateBtn')}</span>
            </Button>

            <Button
              variant={vm.goal.is_favorite ? 'subtle-amber' : 'ghost'}
              size="icon"
              onClick={async () => {
                await goalsRepository.toggleFavorite(db, vm.goal.id, {
                  timezone,
                });
                await refresh();
              }}
              aria-label={
                vm.goal.is_favorite
                  ? tGoals('favoriteRemove')
                  : tGoals('favoriteAdd')
              }
              className={
                vm.goal.is_favorite
                  ? ''
                  : 'border border-[var(--line)] text-[var(--dim)] hover:text-[var(--amber)]'
              }
            >
              <Star
                size={16}
                strokeWidth={1.75}
                fill={vm.goal.is_favorite ? 'currentColor' : 'none'}
                aria-hidden="true"
                className={vm.goal.is_favorite ? 'text-[var(--amber)]' : ''}
              />
            </Button>

            <Link
              href={goalEditHref(locale, vm.goal.id)}
              data-testid="goal-detail-edit-btn"
              className={buttonVariants({
                variant: 'ghost',
                size: 'sm',
                className:
                  'whitespace-nowrap border border-[var(--line)] text-[var(--mut)] hover:text-[var(--txt)]',
              })}
            >
              <Pencil
                size={14}
                strokeWidth={1.75}
                aria-hidden="true"
                className="shrink-0"
              />
              <span>{tDetail('editGoalBtn')}</span>
            </Link>
          </div>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <h1
            data-testid="goal-detail-title"
            className="min-w-0 break-words text-xl font-bold text-[var(--txt)]"
          >
            {vm.goal.name}
          </h1>
          <Badge
            variant={
              vm.goal.status === 'active'
                ? 'accent'
                : vm.goal.status === 'paused'
                  ? 'amber'
                  : 'default'
            }
          >
            {statusPillLabel}
          </Badge>
          <Badge variant="outline">
            {tMeasure(vm.goal.measure_type)}
          </Badge>
          {vm.period ? (
            <Badge variant="outline">
              {vm.period.name}
            </Badge>
          ) : null}
          {vm.ratio.isCompleted ? (
            <Badge variant="accent" data-testid="goal-completed-badge">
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
      </div>

      {templateNotice ? (
        <p
          role="status"
          data-testid="goal-detail-template-saved"
          className={cn(
            'min-w-0 break-words rounded-xl border px-4 py-2.5 text-xs font-medium',
            templateNotice.duplicate
              ? 'border-[var(--amber)]/35 bg-[var(--amber-soft)] text-[var(--amber)]'
              : 'border-[var(--acc-border)] bg-[var(--acc-soft)] text-[var(--acc-text)]',
          )}
        >
          {templateNotice.duplicate
            ? tDetail('templateAlreadyExistsNotice', {
                name: templateNotice.name,
              })
            : tDetail('templateSavedNotice', { name: templateNotice.name })}
        </p>
      ) : null}

      {/* §10.1 informational note when deadline extends beyond period end */}
      {vm.periodDeadlineNote.show ? (
        <p className="min-w-0 break-words rounded-xl border border-[var(--line)] bg-[var(--card)] px-4 py-2.5 text-xs leading-relaxed text-[var(--mut)]">
          {tDetail('periodAfterEndNote', {
            duration: renderDurationText(
              vm.periodDeadlineNote.weeksAfterPeriodEnd,
              vm.periodDeadlineNote.remDaysAfterPeriodEnd,
              vm.periodDeadlineNote.daysAfterPeriodEnd,
            ),
          })}
        </p>
      ) : null}

      {/* Quiet 3-cell metrics strip + thin 4px progress bar (§5.3 #2, §7.1–§7.5, ADR-20) */}
      <Card className="space-y-4 p-4 sm:p-5">
        <div
          className={cn(
            'grid gap-2',
            vm.timeRemaining.hasDeadline ? 'grid-cols-3' : 'grid-cols-2',
          )}
        >
          {/* 1. Completed Ratio */}
          <div className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--bg)]/55 px-3 py-2 text-start">
            <p className="text-[11px] leading-tight text-[var(--dim)]">
              {tDetail('metricDone')}
            </p>
            {vm.ratio.status === 'no_united_children' ? (
              <p
                data-testid="goal-detail-ratio-value"
                className="mt-1 min-w-0 break-words text-xs font-semibold text-[var(--mut)]"
              >
                {tGoals('noUnitedChildren')}
              </p>
            ) : vm.ratio.status === 'no_calculable_stages' ? (
              <p
                data-testid="goal-detail-ratio-value"
                className="mt-1 min-w-0 break-words text-xs font-semibold text-[var(--mut)]"
              >
                {tGoals('noCalculableStages')}
              </p>
            ) : (
              <>
                <p
                  data-testid="goal-detail-ratio-value"
                  className={cn(
                    'mt-1 text-start text-xl font-bold leading-tight sm:text-2xl',
                    vm.ratio.isCompleted
                      ? 'text-[var(--acc-text)]'
                      : 'text-[var(--txt)]',
                  )}
                >
                  <span className="num-iso">
                    {formatPercent(vm.ratio.pct ?? 0)}
                  </span>
                </p>
                <p className="tabular-nums mt-0.5 text-[11px] text-[var(--mut)]">
                  <bdi>
                    <span className="num-iso">
                      {formatLatinNumber(vm.ratio.achievedUser, 2)}
                    </span>
                    {' '}
                    <bdi>{unit}</bdi>
                  </bdi>
                  {' / '}
                  <bdi>
                    <span className="num-iso">
                      {formatLatinNumber(vm.ratio.totalUser, 2)}
                    </span>
                    {' '}
                    <bdi>{unit}</bdi>
                  </bdi>
                </p>
              </>
            )}
          </div>

          {/* 2. Remaining / Exceeded */}
          <div className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--bg)]/55 px-3 py-2 text-start">
            <p className="text-[11px] leading-tight text-[var(--dim)]">
              {tDetail('remainingLabel')}
            </p>
            <p
              data-testid="goal-detail-remaining-value"
              className="tabular-nums mt-1 min-w-0 break-words text-sm font-semibold leading-snug text-[var(--txt)]"
            >
              {vm.ratio.exceededByUser > 0
                ? tGoals.rich('exceededText', {
                    amount: formatLatinNumber(vm.ratio.exceededByUser, 2),
                    unit,
                    bdi: (chunks) => <bdi>{chunks}</bdi>,
                  })
                : tGoals.rich('remainingText', {
                    amount: formatLatinNumber(vm.ratio.remainingUser, 2),
                    unit,
                    bdi: (chunks) => <bdi>{chunks}</bdi>,
                  })}
            </p>
          </div>

          {/* 3. Time Remaining (hidden if no deadline per §7.4) */}
          {vm.timeRemaining.hasDeadline ? (
            <div
              data-testid="goal-detail-time-remaining"
              className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--bg)]/55 px-3 py-2 text-start"
            >
              <p className="text-[11px] leading-tight text-[var(--dim)]">
                {tDetail('timeRemainingLabel')}
              </p>
              <p className="tabular-nums mt-1 min-w-0 break-words text-sm font-semibold leading-snug text-[var(--txt)]">
                {vm.timeRemaining.isPast
                  ? tGoals('deadlinePassedDays', {
                      text: renderDurationText(
                        vm.timeRemaining.weeks,
                        vm.timeRemaining.days,
                        vm.timeRemaining.absDays,
                        true,
                      ),
                    })
                  : tGoals('deadlineRemainingDays', {
                      text: renderDurationText(
                        vm.timeRemaining.weeks,
                        vm.timeRemaining.days,
                        vm.timeRemaining.absDays,
                      ),
                    })}
              </p>
              {vm.goal.deadline ? (
                <p className="tabular-nums mt-0.5 flex items-center gap-1 text-[11px] text-[var(--mut)]">
                  <CalendarClock
                    size={12}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0 text-[var(--acc-text)]"
                  />
                  <span className="truncate">
                    {formatLocalDate(vm.goal.deadline, locale)}
                  </span>
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        <ProgressBar
          barWidth={vm.ratio.barWidth}
          isEmpty={vm.ratio.isEmptyProgress}
          emptyLabel={tGoals('goalEmptyBar')}
          size="thin"
          ariaLabel={vm.goal.name}
        />

        {/* 4. Arrival Rate (§7.5 — hidden when disabled in settings, no deadline, no actions, or done) */}
        {vm.rate.shouldDisplay ? (
          <div
            data-testid="goal-detail-rate-box"
            className="min-w-0 border-t border-[var(--line)] pt-3"
          >
            <p className="text-[11px] text-[var(--dim)]">{tDetail('rateLabel')}</p>
            {vm.rate.state === 'nodata' ? (
              <p className="mt-1 text-xs text-[var(--mut)]">
                {tDetail('rateNoData')}
              </p>
            ) : vm.rate.state === 'young' ? (
              <p
                data-testid="goal-rate-young"
                className="mt-1 text-xs text-[var(--mut)]"
              >
                {tDetail('rateYoung', {
                  days: tCommon('daysCount', { count: vm.rate.elapsedDays }),
                })}
              </p>
            ) : vm.rate.state === 'ok' &&
              vm.rate.rateUserUnitsPerDay !== null &&
              vm.rate.etaDate ? (
              <div className="mt-1 space-y-0.5 text-xs text-[var(--txt)]">
                <p
                  data-testid="goal-rate-ok"
                  className="min-w-0 break-words font-medium"
                >
                  {tDetail.rich('rateOk', {
                    rate: formatLatinNumber(vm.rate.rateUserUnitsPerDay, 2),
                    unit,
                    duration: renderDurationText(
                      vm.rate.durationParts.weeks,
                      vm.rate.durationParts.days,
                      vm.rate.durationParts.totalDays,
                    ),
                    eta: formatLocalDate(vm.rate.etaDate, locale),
                    bdi: (chunks) => <bdi>{chunks}</bdi>,
                  })}
                </p>
                {vm.rate.deadlineDate ? (
                  <p className="min-w-0 break-words text-[11px] text-[var(--mut)]">
                    {tDetail('rateCompareDates', {
                      eta: formatLocalDate(vm.rate.etaDate, locale),
                      deadline: formatLocalDate(vm.rate.deadlineDate, locale),
                    })}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </Card>

      {/* Children summary & cards (§7.9) */}
      {vm.childrenCards.length > 0 ? (
        <section data-testid="goal-children-section">
          <Card className="space-y-2 p-4 sm:p-5">
            {vm.childrenSummary.show ? (
              <div className="space-y-0.5 pb-1">
                <p className="min-w-0 break-words text-sm font-semibold text-[var(--txt)]">
                  {tGoals('childrenTargetSummary', {
                    sum: formatLatinNumber(
                      vm.childrenSummary.childrenTargetSumUser,
                      2,
                    ),
                    parent: formatLatinNumber(
                      vm.childrenSummary.parentTargetUser,
                      2,
                    ),
                    unit,
                  })}
                </p>
                {vm.childrenSummary.excludedCount > 0 ? (
                  <p className="text-xs text-[var(--dim)]">
                    {tGoals('excludedChildrenNote', {
                      count: vm.childrenSummary.excludedCount,
                    })}
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
              {vm.childrenCards.map((child) => (
                <GoalCard key={child.goal.id} card={child} locale={locale} flat />
              ))}
            </div>
          </Card>
        </section>
      ) : null}

      {/* Embedded Stages Manager (strictly for measure_type === 'stages' per §4.3, ADR-01) */}
      {vm.goal.measure_type === 'stages' ? (
        <StagesManager
          stages={vm.stages.items}
          today={today}
          locale={locale}
          onAddStage={handleAddStage}
          onMarkDone={handleMarkStageDone}
          onReopen={handleReopenStage}
          onCancelStage={handleCancelStage}
          onReorder={handleReorderStages}
        />
      ) : null}

      {/* Linked Actions (§5.3 #4, hairline-divided) */}
      <section data-testid="goal-linked-actions-section">
        <Card className="p-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--line)] px-4 py-3 sm:px-5">
            <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-[var(--txt)]">
              <Link2
                size={15}
                strokeWidth={1.75}
                aria-hidden="true"
                className="shrink-0 text-[var(--acc-text)]"
              />
              <span className="min-w-0 break-words">
                {tDetail('linkedActionsTitle')}
              </span>
            </h2>

            <div className="flex flex-wrap items-center gap-1.5">
              {vm.goal.status === 'active' ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setLinkSheetOpen(true)}
                  data-testid="goal-detail-link-action-btn"
                  className="border border-[var(--line)] text-[var(--mut)] hover:text-[var(--txt)]"
                >
                  <Link2
                    size={13}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0 text-[var(--acc-text)]"
                  />
                  <span>{tDetail('linkActionBtn')}</span>
                </Button>
              ) : null}

              <Link
                href={`/${locale}/habits/new?goalId=${vm.goal.id}`}
                data-testid="goal-detail-add-action-btn"
                className={buttonVariants({
                  variant: 'quiet-accent',
                  size: 'sm',
                  className: 'border border-[var(--acc-border)] bg-[var(--acc-soft)]',
                })}
              >
                <Plus
                  size={14}
                  strokeWidth={2}
                  aria-hidden="true"
                  className="shrink-0"
                />
                <span>{tDetail('addActionBtn')}</span>
              </Link>
            </div>
          </div>

          {vm.linkedActions.length === 0 ? (
            <p className="px-4 py-4 text-sm text-[var(--mut)] sm:px-5">
              {tDetail('noActionsYet')}
            </p>
          ) : (
            <ul className="divide-y divide-[var(--line)]">
              {vm.linkedActions.map((item) => (
                <li
                  key={item.action.id}
                  data-testid={`goal-linked-action-${item.action.id}`}
                  className="flex min-w-0 flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="min-w-0 break-words text-sm font-semibold text-[var(--txt)]">
                      {item.action.name}
                    </p>
                    <p className="mt-0.5 flex min-w-0 flex-wrap gap-x-2.5 gap-y-0.5 text-xs text-[var(--dim)]">
                      <span className="tabular-nums">
                        {tDetail.rich('weeklyQuotaInfo', {
                          target: formatLatinNumber(item.weeklyTargetUser, 2),
                          unit: item.action.unit,
                          weight: formatLatinNumber(item.weight, 2),
                          bdi: (chunks) => <bdi>{chunks}</bdi>,
                        })}
                      </span>
                      <span>{tRec(item.action.recurrence)}</span>
                      <span className="tabular-nums font-medium text-[var(--txt)]">
                        {tDetail.rich('thisWeekAmount', {
                          amount: formatLatinNumber(item.thisWeekAmountUser, 2),
                          unit: item.action.unit,
                          bdi: (chunks) => <bdi>{chunks}</bdi>,
                        })}
                      </span>
                    </p>
                  </div>

                  <Button
                    variant="subtle-amber"
                    size="sm"
                    onClick={() => setUnlinkTarget(item)}
                    data-testid={`goal-unlink-btn-${item.action.id}`}
                  >
                    <Unlink
                      size={13}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="shrink-0"
                    />
                    <span>{tDetail('unlinkBtn')}</span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

      {/* Last 10 logged days (§5.3 #7) */}
      <section data-testid="goal-recent-days-section">
        <Card className="space-y-3 p-5 sm:p-6">
          <h2 className="text-base font-semibold text-[var(--txt)]">
            {tDetail('recentDaysTitle')}
          </h2>

          {vm.recentDays.length === 0 ? (
            <p className="text-sm text-[var(--mut)]">
              {tDetail('recentDaysEmpty')}
            </p>
          ) : (
            <ul className="divide-y divide-[var(--line)]/70">
              {vm.recentDays.map((day) => (
                <li
                  key={day.date}
                  className="flex min-w-0 items-center justify-between gap-2 py-2.5 text-sm"
                >
                  <span className="min-w-0 break-words text-[var(--mut)]">
                    {formatShortDate(day.date, locale)}
                  </span>
                  <span className="tabular-nums shrink-0 font-semibold text-[var(--txt)]">
                    <bdi>
                      <span className="num-iso">
                        {formatLatinNumber(day.quantityUser, 2)}
                      </span>
                      {' '}
                      <bdi>{unit}</bdi>
                    </bdi>
                  </span>
                </li>
              ))}
            </ul>
          )}

          <p className="border-t border-[var(--line)] pt-3 text-xs text-[var(--mut)]">
            {tDetail('totalLoggedLabel')}{' '}
            <strong className="tabular-nums font-bold text-[var(--txt)]">
              <bdi>
                <span className="num-iso">
                  {formatLatinNumber(vm.totalLoggedUser, 2)}
                </span>
                {' '}
                <bdi>{unit}</bdi>
              </bdi>
            </strong>
          </p>
        </Card>
      </section>

      {/* Status Actions (§3.2, §5.3 #8) */}
      <section data-testid="goal-status-actions">
        <Card className="space-y-3.5 p-5 sm:p-6">
          <h2 className="text-base font-semibold text-[var(--txt)]">
            {tDetail('statusActionsTitle')}
          </h2>

          <div className="flex flex-wrap gap-2.5">
            {vm.goal.status === 'active' ? (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() => setPauseOpen(true)}
                  data-testid="goal-pause-btn"
                >
                  <Pause
                    size={14}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0 text-[var(--amber)]"
                  />
                  <span>{tDetail('pauseBtn')}</span>
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleArchive()}
                  data-testid="goal-archive-btn"
                >
                  <Archive
                    size={14}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                  <span>{tDetail('archiveBtn')}</span>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleAbandon()}
                  data-testid="goal-abandon-btn"
                >
                  <XCircle
                    size={14}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                  <span>{tDetail('abandonBtn')}</span>
                </Button>
              </>
            ) : (
              <Button
                variant="primary"
                size="sm"
                disabled={busy}
                onClick={() => void handleReactivate()}
                data-testid="goal-reactivate-btn"
              >
                <RotateCcw
                  size={14}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="shrink-0"
                />
                <span>{tGoals('reactivateButton')}</span>
              </Button>
            )}

            {!vm.hasProtectedHistory ? (
              <Button
                variant="subtle-amber"
                size="sm"
                disabled={busy}
                onClick={() => setDeleteDialogOpen(true)}
                data-testid="goal-delete-btn"
              >
                <Trash2
                  size={14}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="shrink-0"
                />
                <span>{tDetail('deleteGoalBtn')}</span>
              </Button>
            ) : null}
          </div>

          {vm.hasProtectedHistory ? (
            <p className="min-w-0 break-words text-xs text-[var(--dim)]">
              {tDetail('deleteBlockedHint')}
            </p>
          ) : null}
        </Card>
      </section>

      {/* Notes & Links (§5.3 #9) */}
      <section data-testid="goal-notes-links-section">
        <Card className="space-y-5 p-5 sm:p-6">
          <h2 className="text-base font-semibold text-[var(--txt)]">
            {tDetail('notesLinksTitle')}
          </h2>

          <form onSubmit={(e) => void handleSaveNote(e)} className="space-y-2.5">
            <textarea
              rows={3}
              maxLength={500}
              value={effectiveNote}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder={tDetail('notePlaceholder')}
              data-testid="goal-note-textarea"
              className={cn(INPUT_CLS, 'py-3')}
            />
            <Button
              type="submit"
              variant="secondary"
              size="sm"
              disabled={busy}
              data-testid="goal-note-save-btn"
            >
              {tDetail('saveNote')}
            </Button>
          </form>

          <div className="space-y-3 border-t border-[var(--line)] pt-4">
            <h3 className="text-xs font-semibold text-[var(--mut)]">
              {tDetail('addLinkTitle')}
            </h3>

            {vm.links.length > 0 ? (
              <ul
                className="divide-y divide-[var(--line)] border-y border-[var(--line)]"
                data-testid="goal-links-list"
              >
                {vm.links.map((lnk) => (
                  <li
                    key={lnk.id}
                    className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2"
                  >
                    <a
                      href={lnk.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => {
                        if (isNativeAndroid()) {
                          e.preventDefault();
                          void openExternalUrl(lnk.url);
                        }
                      }}
                      className="inline-flex min-h-10 min-w-0 flex-1 items-center gap-2 text-sm font-medium text-[var(--acc-text)] underline underline-offset-4 hover:opacity-85"
                    >
                      <ExternalLink
                        size={14}
                        strokeWidth={1.75}
                        aria-hidden="true"
                        className="shrink-0 rtl:scale-x-[-1]"
                      />
                      <span className="min-w-0 truncate">{lnk.label}</span>
                    </a>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void handleRemoveLink(lnk.id)}
                      className="hover:text-[var(--amber)]"
                    >
                      <Trash2
                        size={14}
                        strokeWidth={1.75}
                        aria-hidden="true"
                        className="shrink-0"
                      />
                      <span>{tDetail('removeLinkBtn')}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}

            <form
              onSubmit={(e) => void handleAddLink(e)}
              className="flex flex-col gap-2.5 sm:flex-row"
            >
              <input
                type="text"
                value={linkLabel}
                onChange={(e) => setLinkLabel(e.target.value)}
                maxLength={80}
                placeholder={tDetail('linkLabelPlaceholder')}
                aria-label={tDetail('linkLabelPlaceholder')}
                data-testid="goal-link-label-input"
                className={cn(INPUT_CLS, 'flex-1')}
              />
              <input
                type="url"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder={tDetail('linkUrlPlaceholder')}
                aria-label={tDetail('linkUrlPlaceholder')}
                data-testid="goal-link-url-input"
                className={cn(INPUT_CLS, 'num-iso flex-1')}
              />
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={busy}
                data-testid="goal-link-add-btn"
              >
                <Plus
                  size={14}
                  strokeWidth={2}
                  aria-hidden="true"
                  className="shrink-0"
                />
                <span>{tDetail('addLinkBtn')}</span>
              </Button>
            </form>

            {linkError ? (
              <p
                role="alert"
                className="min-w-0 break-words text-xs font-medium text-[var(--amber)]"
              >
                {linkError}
              </p>
            ) : null}
          </div>
        </Card>
      </section>

      {/* Read-only Change History (§5.3 #10) */}
      <section data-testid="goal-changes-section">
        <Card className="space-y-3 p-5 sm:p-6">
          <h2 className="flex min-w-0 items-center gap-2 text-base font-semibold text-[var(--txt)]">
            <History
              size={16}
              strokeWidth={1.75}
              aria-hidden="true"
              className="shrink-0 text-[var(--acc-text)]"
            />
            <span className="min-w-0 break-words">
              {tDetail('changesTitle')}
            </span>
          </h2>

          {vm.changes.length === 0 ? (
            <p className="text-sm text-[var(--mut)]">
              {tDetail('changesEmpty')}
            </p>
          ) : (
            <ul className="divide-y divide-[var(--line)]/70 text-xs">
              {vm.changes.map((ch) => (
                <li
                  key={ch.id}
                  data-testid={`goal-change-row-${ch.field}`}
                  className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <span className="font-semibold text-[var(--txt)]">
                      {KNOWN_CHANGE_FIELDS.has(ch.field)
                        ? tDetail(`changeField.${ch.field}`)
                        : ch.field}
                    </span>
                    <p className="tabular-nums min-w-0 break-words text-[var(--mut)]">
                      {formatChangeValue(ch.field, ch.old_value)}
                      {' → '}
                      {formatChangeValue(ch.field, ch.new_value)}
                    </p>
                  </div>
                  <span className="tabular-nums shrink-0 text-[var(--dim)]">
                    {formatLocalDateTime(ch.changed_at, locale, timezone)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

      {/* Sheets & Confirmations (never nested) */}
      <GoalPauseSheet
        key={`pause-${pauseOpen ? 'open' : 'closed'}`}
        open={pauseOpen}
        goal={vm.goal}
        today={today}
        onConfirm={handlePauseConfirm}
        onClose={() => setPauseOpen(false)}
      />

      <LinkActionSheet
        key={`link-${linkSheetOpen ? 'open' : 'closed'}`}
        mode="from-goal"
        open={linkSheetOpen}
        locale={locale}
        today={today}
        goal={vm.goal}
        eligibleActions={vm.eligibleActionsToLink.map((item) => ({
          action: item.action,
          firstLogDate: item.firstLogDate,
        }))}
        onConfirm={handleLinkFromGoal}
        onClose={() => setLinkSheetOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(unlinkTarget)}
        testId="unlink-confirm-dialog"
        title={tDetail('unlinkConfirmTitle')}
        description={
          unlinkTarget
            ? unlinkTarget.unlinkPreview.willDrop
              ? tDetail('unlinkImpactDrop', {
                  from: formatLatinNumber(
                    unlinkTarget.unlinkPreview.currentPct,
                    0,
                  ),
                  to: formatLatinNumber(
                    unlinkTarget.unlinkPreview.afterUnlinkPct,
                    0,
                  ),
                })
              : tDetail('unlinkImpactKeep', {
                  from: formatLatinNumber(
                    unlinkTarget.unlinkPreview.currentPct,
                    0,
                  ),
                })
            : ''
        }
        confirmLabel={tDetail('unlinkConfirmAction')}
        busy={busy}
        onConfirm={() => void handleConfirmUnlink()}
        onCancel={() => setUnlinkTarget(null)}
      />

      <ConfirmDialog
        open={deleteDialogOpen}
        testId="delete-goal-confirm-dialog"
        title={tDetail('deleteGoalBtn')}
        description={vm.goal.name}
        confirmLabel={tDetail('deleteGoalBtn')}
        busy={busy}
        onConfirm={() => void handleDeleteGoal()}
        onCancel={() => setDeleteDialogOpen(false)}
      />
    </div>
  );
}
