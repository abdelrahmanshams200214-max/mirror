'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, BookmarkPlus, CheckCircle2, Lock, Plus, Star, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DatePreviewHint } from '@/components/ui/date-preview-hint';
import { SegmentedPills } from '@/components/ui/segmented-pills';
import { Select } from '@/components/ui/select';
import { ErrorRetryCard, PageSkeleton } from '@/components/ui/skeleton-blocks';
import { deriveUnitKey } from '@/lib/calc/units';
import { DEFAULT_UNIT } from '@/lib/data/constants';
import {
  goalsRepository,
  stageItemsRepository,
  templatesRepository,
  type AppLocalState,
} from '@/lib/data/repositories';
import {
  applyGoalTemplatePayload,
  buildGoalTemplatePayload,
  parseGoalTemplatePayloadSafe,
  type GoalTemplatePayload,
} from '@/lib/data/template-helpers';
import {
  convertCanonicalToUserDisplay,
  parseUserQuantityToCanonical,
} from '@/lib/data/view-models';
import { formatLatinNumber } from '@/lib/i18n/format';
import type { GoalRow, Json, MeasureType } from '@/lib/supabase/types';
import { goalDetailHref } from '@/lib/platform/routes';
import { cn } from '@/lib/utils';

const INPUT_CLS =
  'min-h-12 w-full min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)] transition-colors focus-visible:border-[var(--acc)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]/30 disabled:opacity-50';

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
      <Card className="mx-auto max-w-2xl p-6">
        <p className="text-sm text-[var(--mut)]">{tDetail('notFound')}</p>
      </Card>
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
  const periodIdParam =
    mode === 'create' ? searchParams.get('periodId') : null;
  const validPeriodIdParam =
    periodIdParam &&
    state.ctx.periods.some(
      (p) =>
        p.id === periodIdParam && p.deleted_at === null && !p.is_archived,
    )
      ? periodIdParam
      : '';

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
    () => existingGoal?.period_id ?? validPeriodIdParam,
  );
  const [measureType, setMeasureType] = useState<MeasureType>(
    () => existingGoal?.measure_type ?? 'count',
  );
  const [unit, setUnit] = useState<string>(
    () => existingGoal?.unit ?? (locale === 'ar' ? DEFAULT_UNIT : 'page'),
  );
  const [unitTouched, setUnitTouched] = useState<boolean>(mode === 'edit');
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
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [templateNotice, setTemplateNotice] = useState<{
    name: string;
    duplicate: boolean;
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const goalTemplates = useMemo(() => {
    const out: Array<{ id: string; name: string; payload: GoalTemplatePayload }> =
      [];
    for (const tmpl of state.templates) {
      if (tmpl.kind !== 'goal') continue;
      const parsed = parseGoalTemplatePayloadSafe(tmpl.payload);
      if (parsed) {
        out.push({ id: tmpl.id, name: tmpl.name, payload: parsed });
      }
    }
    return out;
  }, [state.templates]);

  const periods = state.ctx.periods
    .filter((p) => p.deleted_at === null && !p.is_archived)
    .sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  const timezone = state.ctx.timezone;

  function handleSelectTemplate(templateId: string) {
    setSelectedTemplateId(templateId);
    setTemplateNotice(null);
    setFormError(null);
    if (!templateId) return;
    const found = goalTemplates.find((t) => t.id === templateId);
    if (!found) return;
    const applied = applyGoalTemplatePayload(found.payload, state.ctx.today);
    setName(applied.name);
    setMeasureType(applied.measure_type);
    setUnit(applied.unit);
    setUnitTouched(true);
    setTotalTarget(
      applied.measure_type === 'stages'
        ? ''
        : formatLatinNumber(applied.total_target, 4),
    );
    setDeadline(applied.deadline);
  }

  async function handleSaveAsTemplate() {
    setFormError(null);
    setTemplateNotice(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError(tVal('required'));
      return;
    }

    const effectiveMeasureType: MeasureType =
      isMeasureLocked && existingGoal ? existingGoal.measure_type : measureType;
    const effectiveUnit =
      isMeasureLocked && existingGoal
        ? existingGoal.unit
        : unit.trim() ||
          (effectiveMeasureType === 'stages'
            ? tMeasure('unitSuggestions.stage')
            : locale === 'ar'
              ? DEFAULT_UNIT
              : 'time');

    if (effectiveUnit.length > 24) {
      setFormError(tVal('unitLength'));
      return;
    }

    const unitKey = deriveUnitKey(effectiveUnit);
    const cleanStages = initialStages.map((s) => s.trim()).filter(Boolean);

    let canonicalTarget = 0;
    if (effectiveMeasureType === 'stages') {
      canonicalTarget =
        mode === 'create'
          ? cleanStages.length
          : (existingGoal?.total_target ?? 0);
    } else {
      const parsedCanon = parseUserQuantityToCanonical(
        totalTarget,
        effectiveMeasureType,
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
      const savedName = trimmedName.slice(0, 80);
      const exists = state.templates.some(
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
          name: trimmedName,
          measure_type: effectiveMeasureType,
          unit: effectiveUnit,
          unit_key: unitKey,
          total_target: canonicalTarget,
          deadline: deadline || null,
        },
        state.ctx.today,
      );
      await templatesRepository.create(
        db,
        {
          name: savedName,
          kind: 'goal',
          payload: payload as unknown as Json,
        },
        { timezone },
      );
      await refresh();
      setTemplateNotice({ name: savedName, duplicate: false });
    } catch {
      setFormError(tVal('genericError'));
    } finally {
      setBusy(false);
    }
  }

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
        router.push(goalDetailHref(locale, created.id));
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
        router.push(goalDetailHref(locale, existingGoal.id));
      }
    } catch {
      setFormError(tVal('genericError'));
    } finally {
      setBusy(false);
    }
  }

  const trimmedUnit = unit.trim();
  const derivedUnitKey = deriveUnitKey(trimmedUnit);
  const isNonTimeDurationUnit =
    measureType === 'duration' &&
    trimmedUnit.length > 0 &&
    derivedUnitKey !== 'u_hour' &&
    derivedUnitKey !== 'u_minute';

  function handleMeasureChange(next: MeasureType) {
    setMeasureType(next);
    if (!unitTouched || unit.trim() === '') {
      if (next === 'duration') {
        setUnit(tMeasure('unitSuggestions.hour'));
      } else if (next === 'stages') {
        setUnit(tMeasure('unitSuggestions.stage'));
      } else {
        setUnit(locale === 'ar' ? DEFAULT_UNIT : 'page');
      }
    }
  }

  return (
    <div
      className="mx-auto w-full max-w-2xl space-y-5"
      data-testid="goal-form-page"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 break-words text-xl font-bold text-[var(--txt)]">
          {mode === 'create' ? tForm('createTitle') : tForm('editTitle')}
        </h1>
        <Link
          href={
            mode === 'edit' && existingGoal
              ? goalDetailHref(locale, existingGoal.id)
              : `/${locale}/goals`
          }
          className={buttonVariants({ variant: 'secondary', size: 'sm' })}
        >
          {tCommon('cancel')}
        </Link>
      </div>

      {copyActionsFromId ? (
        <p
          data-testid="goal-copy-actions-notice"
          className="min-w-0 break-words rounded-xl border border-[var(--acc)]/30 bg-[var(--acc-soft)] p-3.5 text-xs font-medium text-[var(--acc-text)]"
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
        <Card className="space-y-4 p-5 sm:p-6">
          <h2 className="text-sm font-semibold text-[var(--txt)]">
            {tForm('part1Title')}
          </h2>

          {mode === 'create' && goalTemplates.length > 0 ? (
            <div className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
              <label htmlFor="goal-form-template">
                {tForm('fromTemplateLabel')}
              </label>
              <Select
                id="goal-form-template"
                value={selectedTemplateId}
                onValueChange={handleSelectTemplate}
                testId="goal-form-template"
                ariaLabel={tForm('fromTemplateLabel')}
                options={[
                  { value: '', label: tForm('fromTemplatePlaceholder') },
                  ...goalTemplates.map((tmpl) => ({
                    value: tmpl.id,
                    label: tmpl.name,
                  })),
                ]}
              />
            </div>
          ) : null}

          <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
            <span>{tForm('nameLabel')}</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              placeholder={tForm('namePlaceholder')}
              data-testid="goal-form-name"
              className={INPUT_CLS}
            />
          </label>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
            <div className="flex min-w-0 flex-1 flex-col gap-1.5 text-xs text-[var(--mut)]">
              <label htmlFor="goal-form-period">{tForm('periodLabel')}</label>
              <Select
                id="goal-form-period"
                value={periodId}
                onValueChange={setPeriodId}
                testId="goal-form-period"
                ariaLabel={tForm('periodLabel')}
                options={[
                  { value: '', label: tForm('noPeriodOption') },
                  ...periods.map((p) => ({ value: p.id, label: p.name })),
                ]}
              />
            </div>

            <Link
              href={`/${locale}/periods/new`}
              className={buttonVariants({
                variant: 'outline-accent',
                size: 'sm',
              })}
            >
              <Plus
                size={14}
                strokeWidth={2}
                aria-hidden="true"
                className="shrink-0"
              />
              <span>{tForm('createPeriodLink')}</span>
            </Link>
          </div>
        </Card>

        {/* Part 2: Measure type, unit & total target (§4.4, §4.5, §10.6) */}
        <Card className="space-y-4 p-5 sm:p-6">
          <h2 className="text-sm font-semibold text-[var(--txt)]">
            {tForm('part2Title')}
          </h2>

          {/* Two calm measure selection questions (§4.4) */}
          <div className="space-y-1 rounded-xl bg-[var(--card2)]/75 p-3.5 text-xs leading-relaxed text-[var(--mut)]">
            <p className="min-w-0 break-words">{tMeasure('question1')}</p>
            <p className="min-w-0 break-words">{tMeasure('question2')}</p>
          </div>

          {/* Measure locked card with the 3 explicit §10.6 options */}
          {isMeasureLocked ? (
            <div
              data-testid="goal-measure-locked-card"
              className="space-y-3 rounded-xl border border-[var(--amber)]/35 border-s-2 border-s-[var(--amber)] bg-[var(--amber-soft)] p-4"
            >
              <p className="flex items-center gap-2 text-sm font-semibold text-[var(--amber)]">
                <Lock
                  size={16}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="shrink-0"
                />
                <span className="min-w-0 break-words">
                  {tForm('lockedTitle')}
                </span>
              </p>
              <p className="min-w-0 break-words text-xs leading-relaxed text-[var(--mut)]">
                {tForm('lockedDescription')}
              </p>
              <div className="flex flex-col gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleArchiveAndCopyNew()}
                  data-testid="goal-lock-opt-archive-copy"
                  className="w-full"
                >
                  {tForm('lockedOptionArchiveCopy')}
                </Button>
                <Link
                  href={`/${locale}/goals/new`}
                  data-testid="goal-lock-opt-alongside"
                  className={buttonVariants({
                    variant: 'secondary',
                    size: 'sm',
                    className: 'w-full bg-[var(--card)]',
                  })}
                >
                  {tForm('lockedOptionCreateAlongside')}
                </Link>
                <Link
                  href={
                    existingGoal
                      ? goalDetailHref(locale, existingGoal.id)
                      : `/${locale}/goals`
                  }
                  data-testid="goal-lock-opt-stay"
                  className={buttonVariants({
                    variant: 'ghost',
                    size: 'sm',
                    className: 'w-full',
                  })}
                >
                  {tForm('lockedOptionStay')}
                </Link>
              </div>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <SegmentedPills<MeasureType>
              value={measureType}
              disabled={isMeasureLocked}
              onValueChange={handleMeasureChange}
              testId="goal-measure-group"
              optionTestIdPrefix="goal-measure"
              ariaLabel={tForm('measureLabel')}
              columns={3}
              className="grid-cols-3"
              pillClassName="px-2.5 text-xs sm:px-3.5 sm:text-sm"
              options={(['count', 'duration', 'stages'] as const).map(
                (mType) => ({
                  value: mType,
                  label: tMeasure(mType),
                }),
              )}
            />
            <p
              data-testid="goal-measure-selected-hint"
              className="min-w-0 break-words text-xs leading-relaxed text-[var(--dim)]"
            >
              {tMeasure(`${measureType}Hint`)}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
              <span>{tForm('unitLabel')}</span>
              <input
                type="text"
                value={unit}
                disabled={isMeasureLocked}
                onChange={(e) => {
                  setUnit(e.target.value);
                  setUnitTouched(true);
                }}
                maxLength={24}
                placeholder={tForm('unitPlaceholder')}
                data-testid="goal-form-unit"
                className={INPUT_CLS}
              />
            </label>

            {measureType !== 'stages' ? (
              <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
                <span>{tForm('totalTargetLabel')}</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={totalTarget}
                  onChange={(e) => setTotalTarget(e.target.value)}
                  placeholder={tForm('totalTargetPlaceholder')}
                  data-testid="goal-form-total-target"
                  className={cn(INPUT_CLS, 'num-iso')}
                />
              </label>
            ) : null}
          </div>

          <p className="min-w-0 break-words text-xs leading-relaxed text-[var(--dim)]">
            {tMeasure('freeUnitHint')}
          </p>

          {isNonTimeDurationUnit ? (
            <div
              role="status"
              data-testid="goal-duration-non-time-notice"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--amber)]/35 bg-[var(--amber-soft)] p-3.5 text-xs text-[var(--amber)]"
            >
              <span className="flex min-w-0 flex-1 items-start gap-2 leading-relaxed">
                <AlertTriangle
                  size={15}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="mt-0.5 shrink-0"
                />
                <span className="min-w-0 break-words">
                  {tMeasure.rich('nonTimeDurationNotice', {
                    unit: trimmedUnit,
                    bdi: (chunks) => <bdi>{chunks}</bdi>,
                  })}
                </span>
              </span>
              {!isMeasureLocked ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setMeasureType('count')}
                  data-testid="goal-switch-to-count-btn"
                  className="shrink-0 border-[var(--amber)]/40 bg-[var(--card)] text-[var(--txt)]"
                >
                  {tMeasure('switchToCountBtn')}
                </Button>
              ) : null}
            </div>
          ) : measureType === 'duration' ? (
            <p className="min-w-0 break-words text-xs text-[var(--dim)]">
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
                <div key={idx} className="flex min-w-0 items-center gap-2">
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
                    className={cn(INPUT_CLS, 'flex-1')}
                  />
                  {initialStages.length > 1 ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        setInitialStages((prev) =>
                          prev.filter((_, i) => i !== idx),
                        )
                      }
                    >
                      <X
                        size={14}
                        strokeWidth={1.75}
                        aria-hidden="true"
                        className="shrink-0"
                      />
                      <span>{tForm('removeInitialStage')}</span>
                    </Button>
                  ) : null}
                </div>
              ))}
              <Button
                variant="outline-accent"
                size="sm"
                onClick={() => setInitialStages((prev) => [...prev, ''])}
                data-testid="goal-add-initial-stage-btn"
              >
                <Plus
                  size={14}
                  strokeWidth={2}
                  aria-hidden="true"
                  className="shrink-0"
                />
                <span>{tForm('addInitialStage')}</span>
              </Button>
            </div>
          ) : null}
        </Card>

        {/* Part 3: Deadline, Parent Goal, Note & Favorite */}
        <Card className="space-y-4 p-5 sm:p-6">
          <h2 className="text-sm font-semibold text-[var(--txt)]">
            {tForm('part3Title')}
          </h2>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
              <span>{tForm('deadlineLabel')}</span>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                data-testid="goal-form-deadline"
                className={cn(INPUT_CLS, 'num-iso')}
              />
              <DatePreviewHint
                value={deadline}
                locale={locale}
                testId="goal-form-deadline-preview"
              />
            </label>

            <div className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
              <label htmlFor="goal-form-parent">{tForm('parentGoalLabel')}</label>
              <Select
                id="goal-form-parent"
                value={parentGoalId}
                onValueChange={setParentGoalId}
                testId="goal-form-parent"
                ariaLabel={tForm('parentGoalLabel')}
                options={[
                  { value: '', label: tForm('noParentOption') },
                  ...eligibleParents.map((pg) => ({
                    value: pg.id,
                    label: pg.name,
                  })),
                ]}
              />
            </div>
          </div>

          <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
            <span>{tForm('noteLabel')}</span>
            <textarea
              rows={3}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              data-testid="goal-form-note"
              className={cn(INPUT_CLS, 'py-3')}
            />
          </label>

          <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl bg-[var(--card2)]/70 px-3.5 text-sm text-[var(--txt)]">
            <input
              type="checkbox"
              checked={isFavorite}
              onChange={(e) => setIsFavorite(e.target.checked)}
              data-testid="goal-form-favorite"
              className="size-5 shrink-0 accent-[var(--amber)]"
            />
            <Star
              size={16}
              strokeWidth={1.75}
              fill={isFavorite ? 'currentColor' : 'none'}
              aria-hidden="true"
              className="shrink-0 text-[var(--amber)]"
            />
            <span className="min-w-0 break-words">{tForm('favoriteLabel')}</span>
          </label>
        </Card>

        {templateNotice ? (
          <p
            role="status"
            data-testid="goal-template-saved-notice"
            className={cn(
              'flex min-w-0 items-center gap-2 rounded-xl border p-3.5 text-xs font-medium',
              templateNotice.duplicate
                ? 'border-[var(--amber)]/35 bg-[var(--amber-soft)] text-[var(--amber)]'
                : 'border-[var(--acc)]/30 bg-[var(--acc-soft)] text-[var(--acc-text)]',
            )}
          >
            <CheckCircle2
              size={16}
              strokeWidth={1.75}
              aria-hidden="true"
              className="shrink-0"
            />
            <span className="min-w-0 break-words">
              {templateNotice.duplicate
                ? tForm('templateAlreadyExistsNotice', {
                    name: templateNotice.name,
                  })
                : tForm('templateSavedNotice', { name: templateNotice.name })}
            </span>
          </p>
        ) : null}

        {formError ? (
          <p
            role="alert"
            data-testid="goal-form-error"
            className="min-w-0 break-words rounded-xl border border-[var(--amber)]/35 bg-[var(--amber-soft)] p-3.5 text-xs font-medium text-[var(--amber)]"
          >
            {formError}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-end gap-3">
          <Button
            variant="secondary"
            size="lg"
            disabled={busy}
            onClick={() => void handleSaveAsTemplate()}
            data-testid="goal-save-template-btn"
          >
            <BookmarkPlus
              size={17}
              strokeWidth={1.75}
              aria-hidden="true"
              className="shrink-0"
            />
            <span>{tForm('saveAsTemplateBtn')}</span>
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="lg"
            disabled={busy}
            data-testid="goal-form-submit"
          >
            {mode === 'create' ? tForm('submitCreate') : tForm('submitSave')}
          </Button>
        </div>
      </form>
    </div>
  );
}
