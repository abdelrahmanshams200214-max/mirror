'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { ErrorRetryCard, PageSkeleton } from '@/components/ui/skeleton-blocks';
import { deriveUnitKey } from '@/lib/calc/units';
import { DEFAULT_UNIT } from '@/lib/data/constants';
import {
  goalsRepository,
  stageItemsRepository,
  type AppLocalState,
} from '@/lib/data/repositories';
import {
  convertCanonicalToUserDisplay,
  parseUserQuantityToCanonical,
} from '@/lib/data/view-models';
import { formatLatinNumber } from '@/lib/i18n/format';
import type { GoalRow, MeasureType } from '@/lib/supabase/types';

export interface GoalFormProps {
  mode: 'create' | 'edit';
  goalId?: string;
}

export function GoalForm({ mode, goalId }: GoalFormProps) {
  const { state, loading, error, refresh } = useMirrorData();
  const tDetail = useTranslations('goals.detail');

  if (loading) return <PageSkeleton />;
  if (error || !state) {
    return <ErrorRetryCard onRetry={() => void refresh()} />;
  }

  const existingGoal =
    mode === 'edit' && goalId
      ? (state.ctx.goals.find(
          (g) => g.id === goalId && g.deleted_at === null,
        ) ?? null)
      : null;

  if (mode === 'edit' && !existingGoal) {
    return (
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6">
        <p className="text-sm text-[var(--mut)]">{tDetail('notFound')}</p>
      </section>
    );
  }

  return (
    <GoalFormInner
      key={existingGoal?.id ?? 'new'}
      mode={mode}
      existingGoal={existingGoal}
      state={state}
    />
  );
}

/**
 * Full-page Goal Create & Edit form (§5.7 — no modal over modal):
 * - 3 clear parts: Name/Period, Measure/Unit/Target (with 2 calm questions §4.4), Deadline/Parent/Note.
 * - Enforces measure/unit lock with the 3 explicit §10.6 options when editing a locked goal.
 * - Supports `?copyActionsFrom=<goalId>` to copy actions without historical logs (§10.6).
 */
function GoalFormInner({
  mode,
  existingGoal,
  state,
}: {
  mode: 'create' | 'edit';
  existingGoal: GoalRow | null;
  state: AppLocalState;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const copyActionsFromId =
    mode === 'create' ? searchParams.get('copyActionsFrom') : null;

  const tForm = useTranslations('goals.form');
  const tMeasure = useTranslations('measure');
  const tCommon = useTranslations('common');
  const tVal = useTranslations('validation');

  const { db, locale, refresh } = useMirrorData();

  const isMeasureLocked = useMemo(() => {
    if (mode !== 'edit' || !existingGoal) return false;
    const hasDirect = state.ctx.actions.some(
      (a) => a.goal_id === existingGoal.id && a.deleted_at === null,
    );
    const hasLinks = state.ctx.actionGoalLinks.some(
      (l) => l.goal_id === existingGoal.id,
    );
    const hasChildren = state.ctx.goals.some(
      (g) => g.parent_goal_id === existingGoal.id && g.deleted_at === null,
    );
    const hasDoneStage = state.ctx.stages.some(
      (s) =>
        s.goal_id === existingGoal.id &&
        s.deleted_at === null &&
        s.completed_on !== null,
    );
    return hasDirect || hasLinks || hasChildren || hasDoneStage;
  }, [mode, existingGoal, state]);

  const eligibleParents = useMemo(() => {
    const ownHasChildren =
      existingGoal &&
      state.ctx.goals.some(
        (g) => g.parent_goal_id === existingGoal.id && g.deleted_at === null,
      );
    if (ownHasChildren) return [];
    return state.ctx.goals.filter(
      (g) =>
        g.deleted_at === null &&
        g.status === 'active' &&
        g.parent_goal_id === null &&
        g.id !== existingGoal?.id,
    );
  }, [state, existingGoal]);

  const [name, setName] = useState<string>(() => existingGoal?.name ?? '');
  const [periodId, setPeriodId] = useState<string>(
    () => existingGoal?.period_id ?? '',
  );
  const [measureType, setMeasureType] = useState<MeasureType>(
    () => existingGoal?.measure_type ?? 'count',
  );
  const [unit, setUnit] = useState<string>(
    () => existingGoal?.unit ?? (locale === 'ar' ? DEFAULT_UNIT : 'page'),
  );
  const [totalTarget, setTotalTarget] = useState<string>(() =>
    existingGoal
      ? formatLatinNumber(
          convertCanonicalToUserDisplay(
            existingGoal.total_target,
            existingGoal.measure_type,
            existingGoal.unit_key,
            existingGoal.unit,
          ),
          4,
        )
      : '',
  );
  const [initialStages, setInitialStages] = useState<string[]>(['']);
  const [deadline, setDeadline] = useState<string>(
    () => existingGoal?.deadline ?? '',
  );
  const [parentGoalId, setParentGoalId] = useState<string>(
    () => existingGoal?.parent_goal_id ?? '',
  );
  const [note, setNote] = useState<string>(() => existingGoal?.note ?? '');
  const [isFavorite, setIsFavorite] = useState<boolean>(
    () => existingGoal?.is_favorite ?? false,
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const periods = state.ctx.periods
    .filter((p) => p.deleted_at === null && !p.is_archived)
    .sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  const timezone = state.ctx.timezone;

  async function handleArchiveAndCopyNew() {
    if (!existingGoal) return;
    setBusy(true);
    try {
      await goalsRepository.archive(db, existingGoal.id, { timezone });
      await refresh();
      router.push(`/${locale}/goals/new?copyActionsFrom=${existingGoal.id}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError(tVal('required'));
      return;
    }

    const effectiveUnit =
      unit.trim() ||
      (measureType === 'stages'
        ? tMeasure('unitSuggestions.stage')
        : locale === 'ar'
          ? DEFAULT_UNIT
          : 'time');

    if (effectiveUnit.length > 24) {
      setFormError(tVal('unitLength'));
      return;
    }

    const unitKey = deriveUnitKey(effectiveUnit);

    let canonicalTarget = 0;
    const cleanStages = initialStages.map((s) => s.trim()).filter(Boolean);

    if (measureType === 'stages') {
      if (mode === 'create' && cleanStages.length === 0) {
        setFormError(tVal('addAtLeastOneStage'));
        return;
      }
      canonicalTarget =
        mode === 'create'
          ? cleanStages.length
          : (existingGoal?.total_target ?? 0);
    } else {
      const parsedCanon = parseUserQuantityToCanonical(
        totalTarget,
        measureType,
        unitKey,
        effectiveUnit,
      );
      if (parsedCanon === null || parsedCanon <= 0) {
        setFormError(tVal('positiveNumber'));
        return;
      }
      canonicalTarget = parsedCanon;
    }

    setBusy(true);
    try {
      if (mode === 'create') {
        const created = await goalsRepository.create(
          db,
          {
            name: trimmedName,
            period_id: periodId || null,
            parent_goal_id: parentGoalId || null,
            measure_type: measureType,
            unit: effectiveUnit,
            unit_key: unitKey,
            total_target: canonicalTarget,
            deadline: deadline || null,
            note: note.trim() || null,
            is_favorite: isFavorite,
            sort_order: state.ctx.goals.filter((g) => g.deleted_at === null)
              .length,
          },
          { timezone },
        );

        if (measureType === 'stages') {
          for (let i = 0; i < cleanStages.length; i++) {
            const stName = cleanStages[i];
            if (!stName) continue;
            await stageItemsRepository.create(
              db,
              {
                goal_id: created.id,
                name: stName,
                position: i,
              },
              { timezone },
            );
          }
        }

        if (copyActionsFromId) {
          await goalsRepository.copyActionsFromGoal(
            db,
            copyActionsFromId,
            created,
            { timezone },
          );
        }

        await refresh();
        router.push(`/${locale}/goals/${created.id}`);
      } else if (existingGoal) {
        await goalsRepository.updateDetails(
          db,
          existingGoal.id,
          {
            name: trimmedName,
            period_id: periodId || null,
            parent_goal_id: parentGoalId || null,
            measure_type: isMeasureLocked
              ? existingGoal.measure_type
              : measureType,
            unit: isMeasureLocked ? existingGoal.unit : effectiveUnit,
            total_target:
              measureType === 'stages'
                ? existingGoal.total_target
                : canonicalTarget,
            deadline: deadline || null,
            note: note.trim() || null,
            is_favorite: isFavorite,
            sort_order: state.ctx.goals.filter((g) => g.deleted_at === null)
              .length,
          },
          { timezone },
        );
        await refresh();
        router.push(`/${locale}/goals/${existingGoal.id}`);
      }
    } catch {
      setFormError(tVal('genericError'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5" data-testid="goal-form-page">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold text-[var(--txt)]">
          {mode === 'create' ? tForm('createTitle') : tForm('editTitle')}
        </h1>
        <Link
          href={
            mode === 'edit' && existingGoal
              ? `/${locale}/goals/${existingGoal.id}`
              : `/${locale}/goals`
          }
          className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] px-4 text-xs text-[var(--mut)]"
        >
          {tCommon('cancel')}
        </Link>
      </div>

      {copyActionsFromId ? (
        <p
          data-testid="goal-copy-actions-notice"
          className="rounded-xl border border-[var(--acc)] bg-[var(--card)] p-3 text-xs text-[var(--acc)]"
        >
          {tForm('copyActionsNotice')}
        </p>
      ) : null}

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-5"
        noValidate
      >
        {/* Part 1: Name & Period */}
        <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 space-y-4">
          <h2 className="text-sm font-semibold text-[var(--txt)]">
            {tForm('part1Title')}
          </h2>

          <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
            <span>{tForm('nameLabel')}</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              placeholder={tForm('namePlaceholder')}
              data-testid="goal-form-name"
              className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)]"
            />
          </label>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <label className="flex flex-1 flex-col gap-1.5 text-xs text-[var(--mut)]">
              <span>{tForm('periodLabel')}</span>
              <select
                value={periodId}
                onChange={(e) => setPeriodId(e.target.value)}
                data-testid="goal-form-period"
                className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-sm text-[var(--txt)]"
              >
                <option value="">{tForm('noPeriodOption')}</option>
                {periods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>

            <Link
              href={`/${locale}/periods/new`}
              className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 text-xs text-[var(--acc)]"
            >
              {tForm('createPeriodLink')}
            </Link>
          </div>
        </section>

        {/* Part 2: Measure type, unit & total target (§4.4, §4.5, §10.6) */}
        <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 space-y-4">
          <h2 className="text-sm font-semibold text-[var(--txt)]">
            {tForm('part2Title')}
          </h2>

          {/* Two calm measure selection questions (§4.4) */}
          <div className="rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3 text-xs text-[var(--mut)] space-y-1">
            <p>{tMeasure('question1')}</p>
            <p>{tMeasure('question2')}</p>
          </div>

          {/* Measure locked card with the 3 explicit §10.6 options */}
          {isMeasureLocked ? (
            <div
              data-testid="goal-measure-locked-card"
              className="rounded-xl border border-[var(--amber)] bg-[var(--card2)] p-4 space-y-3"
            >
              <p className="text-sm font-semibold text-[var(--amber)]">
                {tForm('lockedTitle')}
              </p>
              <p className="text-xs text-[var(--mut)]">
                {tForm('lockedDescription')}
              </p>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleArchiveAndCopyNew()}
                  data-testid="goal-lock-opt-archive-copy"
                  className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--acc)] px-4 py-2 text-xs font-semibold text-[var(--acc-fg)]"
                >
                  {tForm('lockedOptionArchiveCopy')}
                </button>
                <Link
                  href={`/${locale}/goals/new`}
                  data-testid="goal-lock-opt-alongside"
                  className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] px-4 py-2 text-xs font-medium text-[var(--txt)]"
                >
                  {tForm('lockedOptionCreateAlongside')}
                </Link>
                <Link
                  href={`/${locale}/goals/${existingGoal?.id ?? ''}`}
                  data-testid="goal-lock-opt-stay"
                  className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] px-4 py-2 text-xs text-[var(--mut)]"
                >
                  {tForm('lockedOptionStay')}
                </Link>
              </div>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {(['count', 'duration', 'stages'] as const).map((mType) => (
              <button
                key={mType}
                type="button"
                disabled={isMeasureLocked}
                onClick={() => {
                  setMeasureType(mType);
                  if (mType === 'duration') {
                    setUnit(tMeasure('unitSuggestions.hour'));
                  } else if (mType === 'stages') {
                    setUnit(tMeasure('unitSuggestions.stage'));
                  }
                }}
                data-testid={`goal-measure-${mType}`}
                className={
                  measureType === mType
                    ? 'flex min-h-16 flex-col items-start justify-center rounded-xl border border-[var(--acc)] bg-[var(--card2)] p-3 text-start disabled:opacity-60'
                    : 'flex min-h-16 flex-col items-start justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3 text-start disabled:opacity-45'
                }
              >
                <span className="text-sm font-semibold text-[var(--txt)]">
                  {tMeasure(mType)}
                </span>
                <span className="mt-0.5 text-xs text-[var(--dim)]">
                  {tMeasure(`${mType}Hint`)}
                </span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
              <span>{tForm('unitLabel')}</span>
              <input
                type="text"
                value={unit}
                disabled={isMeasureLocked}
                onChange={(e) => setUnit(e.target.value)}
                maxLength={24}
                placeholder={tForm('unitPlaceholder')}
                data-testid="goal-form-unit"
                className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)] disabled:opacity-50"
              />
            </label>

            {measureType !== 'stages' ? (
              <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
                <span>{tForm('totalTargetLabel')}</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={totalTarget}
                  onChange={(e) => setTotalTarget(e.target.value)}
                  placeholder={tForm('totalTargetPlaceholder')}
                  data-testid="goal-form-total-target"
                  className="num-iso min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)]"
                />
              </label>
            ) : null}
          </div>

          {!isMeasureLocked ? (
            <div className="flex flex-wrap gap-2">
              {(measureType === 'duration'
                ? (['hour', 'minute'] as const)
                : measureType === 'stages'
                  ? (['stage', 'chapter'] as const)
                  : (['page', 'verse', 'time', 'exercise'] as const)
              ).map((sug) => {
                const label = tMeasure(`unitSuggestions.${sug}`);
                return (
                  <button
                    key={sug}
                    type="button"
                    onClick={() => setUnit(label)}
                    className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-xs text-[var(--mut)] hover:border-[var(--acc)] hover:text-[var(--txt)]"
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          ) : null}

          {measureType === 'duration' ? (
            <p className="text-xs text-[var(--dim)]">
              {tMeasure('durationUnitNote')}
            </p>
          ) : null}

          {/* Initial stages when creating a stages goal (§4.5: >=1 required) */}
          {measureType === 'stages' && mode === 'create' ? (
            <div className="space-y-2.5" data-testid="goal-initial-stages">
              <p className="text-xs font-medium text-[var(--mut)]">
                {tForm('initialStagesLabel')}
              </p>
              {initialStages.map((st, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={st}
                    onChange={(e) => {
                      const next = [...initialStages];
                      next[idx] = e.target.value;
                      setInitialStages(next);
                    }}
                    placeholder={tForm('stageInputPlaceholder')}
                    data-testid={`goal-initial-stage-input-${idx}`}
                    className="min-h-12 flex-1 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)]"
                  />
                  {initialStages.length > 1 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setInitialStages((prev) =>
                          prev.filter((_, i) => i !== idx),
                        )
                      }
                      className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-xs text-[var(--mut)]"
                    >
                      {tForm('removeInitialStage')}
                    </button>
                  ) : null}
                </div>
              ))}
              <button
                type="button"
                onClick={() => setInitialStages((prev) => [...prev, ''])}
                data-testid="goal-add-initial-stage-btn"
                className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-4 text-xs text-[var(--acc)]"
              >
                {tForm('addInitialStage')}
              </button>
            </div>
          ) : null}
        </section>

        {/* Part 3: Deadline, Parent Goal, Note & Favorite */}
        <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 space-y-4">
          <h2 className="text-sm font-semibold text-[var(--txt)]">
            {tForm('part3Title')}
          </h2>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
              <span>{tForm('deadlineLabel')}</span>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                data-testid="goal-form-deadline"
                className="num-iso min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-sm text-[var(--txt)]"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
              <span>{tForm('parentGoalLabel')}</span>
              <select
                value={parentGoalId}
                onChange={(e) => setParentGoalId(e.target.value)}
                data-testid="goal-form-parent"
                className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-sm text-[var(--txt)]"
              >
                <option value="">{tForm('noParentOption')}</option>
                {eligibleParents.map((pg) => (
                  <option key={pg.id} value={pg.id}>
                    {pg.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
            <span>{tForm('noteLabel')}</span>
            <textarea
              rows={3}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              data-testid="goal-form-note"
              className="rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3 text-sm text-[var(--txt)]"
            />
          </label>

          <label className="flex min-h-12 cursor-pointer items-center gap-3 text-sm text-[var(--txt)]">
            <input
              type="checkbox"
              checked={isFavorite}
              onChange={(e) => setIsFavorite(e.target.checked)}
              data-testid="goal-form-favorite"
              className="h-5 w-5 accent-[var(--amber)]"
            />
            <span>{tForm('favoriteLabel')}</span>
          </label>
        </section>

        {formError ? (
          <p
            role="alert"
            data-testid="goal-form-error"
            className="rounded-xl border border-[var(--amber)] bg-[var(--card)] p-3 text-xs text-[var(--amber)]"
          >
            {formError}
          </p>
        ) : null}

        <div className="flex justify-end gap-3">
          <button
            type="submit"
            disabled={busy}
            data-testid="goal-form-submit"
            className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--acc)] px-6 text-sm font-semibold text-[var(--acc-fg)] disabled:opacity-50"
          >
            {mode === 'create' ? tForm('submitCreate') : tForm('submitSave')}
          </button>
        </div>
      </form>
    </div>
  );
}
