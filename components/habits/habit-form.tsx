'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, BookmarkPlus, CheckCircle2, ExternalLink, Link2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DatePreviewHint } from '@/components/ui/date-preview-hint';
import { SegmentedPills } from '@/components/ui/segmented-pills';
import { Select } from '@/components/ui/select';
import { ErrorRetryCard, PageSkeleton } from '@/components/ui/skeleton-blocks';
import { Calc, weekStartOf } from '@/lib/calc';
import { deriveUnitKey } from '@/lib/calc/units';
import { DEFAULT_UNIT } from '@/lib/data/constants';
import {
  actionsRepository,
  templatesRepository,
  type AppLocalState,
} from '@/lib/data/repositories';
import {
  applyActionTemplatePayload,
  buildActionTemplatePayload,
  parseActionTemplatePayloadSafe,
  type ActionTemplatePayload,
} from '@/lib/data/template-helpers';
import { parseLocalizedNumber } from '@/lib/data/validators';
import {
  convertCanonicalToUserDisplay,
  parseLocalizedInteger,
  parseUserQuantityToCanonical,
} from '@/lib/data/view-models';
import { formatLatinNumber } from '@/lib/i18n/format';
import type {
  ActionRow,
  Json,
  MeasureType,
  RecurrenceType,
} from '@/lib/supabase/types';
import { goalDetailHref } from '@/lib/platform/routes';
import { cn } from '@/lib/utils';

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

const INPUT_CLS =
  'min-h-12 w-full min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)] transition-colors focus-visible:border-[var(--acc)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]/30 disabled:opacity-50';

export interface HabitFormProps {
  mode: 'create' | 'edit';
  actionId?: string;
}

export function HabitForm({ mode, actionId }: HabitFormProps) {
  const { state, loading, error, refresh } = useMirrorData();

  if (loading) return <PageSkeleton />;
  if (error || !state) {
    return <ErrorRetryCard onRetry={() => void refresh()} />;
  }

  const existingAction =
    mode === 'edit' && actionId
      ? (state.ctx.actions.find(
          (a) => a.id === actionId && a.deleted_at === null,
        ) ?? null)
      : null;

  return (
    <HabitFormInner
      key={existingAction?.id ?? 'new'}
      mode={mode}
      existingAction={existingAction}
      state={state}
    />
  );
}

function HabitFormInner({
  mode,
  existingAction,
  state,
}: {
  mode: 'create' | 'edit';
  existingAction: ActionRow | null;
  state: AppLocalState;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const prefilledGoalId =
    mode === 'create' ? (searchParams.get('goalId') ?? '') : '';

  const tForm = useTranslations('habits.form');
  const tMeasure = useTranslations('measure');
  const tRec = useTranslations('recurrence');
  const tWeekdays = useTranslations('weekdaysShort');
  const tCommon = useTranslations('common');
  const tVal = useTranslations('validation');

  const { db, locale, refresh } = useMirrorData();

  const activeGoals = useMemo(
    () =>
      state.ctx.goals.filter(
        (g) => g.deleted_at === null && g.status === 'active',
      ),
    [state.ctx.goals],
  );

  const initialGoalId = existingAction?.goal_id ?? prefilledGoalId;
  const initialGoal =
    activeGoals.find((g) => g.id === initialGoalId) ??
    state.ctx.goals.find((g) => g.id === initialGoalId) ??
    null;

  const isMeasureLocked = useMemo(() => {
    if (mode !== 'edit' || !existingAction) return false;
    if (existingAction.goal_id !== null) return true;
    const hasLinks = state.ctx.actionGoalLinks.some(
      (l) => l.action_id === existingAction.id,
    );
    const hasLogs = state.ctx.logs.some(
      (l) =>
        l.action_id === existingAction.id &&
        !l.voided &&
        l.deleted_at === null,
    );
    return hasLinks || hasLogs;
  }, [mode, existingAction, state]);

  const currentWs = weekStartOf(state.ctx.today, state.ctx.weekStart);
  const initialTargetCanon = existingAction
    ? Calc.snap.target(state.ctx, existingAction.id, currentWs)
    : null;
  const initialWeight = existingAction
    ? Calc.snap.weight(state.ctx, existingAction.id, currentWs)
    : 1;

  const [name, setName] = useState<string>(() => existingAction?.name ?? '');
  const [goalId, setGoalId] = useState<string>(() => initialGoalId);
  const [measureType, setMeasureType] = useState<MeasureType>(
    () =>
      existingAction?.measure_type ?? initialGoal?.measure_type ?? 'count',
  );
  const [unit, setUnit] = useState<string>(
    () =>
      existingAction?.unit ??
      initialGoal?.unit ??
      (locale === 'ar' ? DEFAULT_UNIT : 'time'),
  );
  const [unitTouched, setUnitTouched] = useState<boolean>(
    mode === 'edit' || Boolean(initialGoal),
  );
  const [recurrence, setRecurrence] = useState<RecurrenceType>(
    () => existingAction?.recurrence ?? 'daily',
  );
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>(
    () => existingAction?.days_of_week ?? [0, 2, 4],
  );
  const [timesPerWeek, setTimesPerWeek] = useState<string>(() =>
    existingAction?.times_per_week ? String(existingAction.times_per_week) : '3',
  );
  const [intervalDays, setIntervalDays] = useState<string>(() =>
    existingAction?.interval_days ? String(existingAction.interval_days) : '2',
  );
  const [intervalAnchor, setIntervalAnchor] = useState<string>(
    () => existingAction?.interval_anchor ?? state.ctx.today,
  );
  const [weeklyTarget, setWeeklyTarget] = useState<string>(() =>
    existingAction && initialTargetCanon !== null
      ? formatLatinNumber(
          convertCanonicalToUserDisplay(
            initialTargetCanon,
            existingAction.measure_type,
            existingAction.unit_key,
            existingAction.unit,
          ),
          4,
        )
      : '7',
  );
  const [pointsWeight, setPointsWeight] = useState<string>(() =>
    formatLatinNumber(initialWeight, 2),
  );
  const [inputStep, setInputStep] = useState<string>(() =>
    existingAction
      ? formatLatinNumber(
          convertCanonicalToUserDisplay(
            existingAction.input_step,
            existingAction.measure_type,
            existingAction.unit_key,
            existingAction.unit,
          ),
          4,
        )
      : '1',
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [templateNotice, setTemplateNotice] = useState<{
    name: string;
    duplicate: boolean;
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const actionTemplates = useMemo(() => {
    const out: Array<{
      id: string;
      name: string;
      payload: ActionTemplatePayload;
    }> = [];
    for (const tmpl of state.templates) {
      if (tmpl.kind !== 'action') continue;
      const parsed = parseActionTemplatePayloadSafe(tmpl.payload);
      if (parsed) {
        out.push({ id: tmpl.id, name: tmpl.name, payload: parsed });
      }
    }
    return out;
  }, [state.templates]);

  function handleSelectTemplate(templateId: string) {
    setSelectedTemplateId(templateId);
    setTemplateNotice(null);
    setFormError(null);
    if (!templateId) return;
    const found = actionTemplates.find((t) => t.id === templateId);
    if (!found) return;
    const applied = applyActionTemplatePayload(found.payload, state.ctx.today);
    setName(applied.name);
    setGoalId('');
    setMeasureType(applied.measure_type);
    setUnit(applied.unit);
    setUnitTouched(true);
    setRecurrence(applied.recurrence);
    setDaysOfWeek(applied.days_of_week);
    if (applied.times_per_week !== null) {
      setTimesPerWeek(String(applied.times_per_week));
    }
    if (applied.interval_days !== null) {
      setIntervalDays(String(applied.interval_days));
    }
    setIntervalAnchor(applied.interval_anchor || state.ctx.today);
    setWeeklyTarget(formatLatinNumber(applied.weekly_target, 4));
    setPointsWeight(formatLatinNumber(applied.points_weight, 2));
    setInputStep(formatLatinNumber(applied.input_step, 4));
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
      isMeasureLocked && existingAction
        ? existingAction.measure_type
        : measureType;
    const effectiveUnit =
      isMeasureLocked && existingAction
        ? existingAction.unit
        : unit.trim() || (locale === 'ar' ? DEFAULT_UNIT : 'time');
    if (effectiveUnit.length > 24) {
      setFormError(tVal('unitLength'));
      return;
    }

    const unitKey = deriveUnitKey(effectiveUnit);

    const weeklyCanon = parseUserQuantityToCanonical(
      weeklyTarget,
      effectiveMeasureType,
      unitKey,
      effectiveUnit,
    );
    if (weeklyCanon === null || weeklyCanon <= 0) {
      setFormError(tVal('positiveNumber'));
      return;
    }

    const weightNum = parseLocalizedNumber(pointsWeight);
    if (Number.isNaN(weightNum) || weightNum < 0 || weightNum > 100) {
      setFormError(tVal('weightRange'));
      return;
    }

    const stepCanon = parseUserQuantityToCanonical(
      inputStep,
      effectiveMeasureType,
      unitKey,
      effectiveUnit,
    );
    if (stepCanon === null || stepCanon <= 0) {
      setFormError(tVal('positiveNumber'));
      return;
    }

    if (recurrence === 'specific_days' && daysOfWeek.length === 0) {
      setFormError(tVal('selectAtLeastOneDay'));
      return;
    }

    const parsedTimes = parseLocalizedInteger(timesPerWeek);
    if (
      recurrence === 'weekly_count' &&
      (parsedTimes === null || parsedTimes < 1 || parsedTimes > 7)
    ) {
      setFormError(tVal('timesPerWeekRange'));
      return;
    }

    const parsedInterval = parseLocalizedInteger(intervalDays);
    if (
      recurrence === 'interval_days' &&
      (parsedInterval === null ||
        parsedInterval < 2 ||
        parsedInterval > 365)
    ) {
      setFormError(tVal('intervalDaysRange'));
      return;
    }

    setBusy(true);
    try {
      const savedName = trimmedName.slice(0, 80);
      const exists = state.templates.some(
        (t) =>
          t.deleted_at === null &&
          t.kind === 'action' &&
          t.name.trim().toLowerCase() === savedName.toLowerCase(),
      );
      if (exists) {
        setTemplateNotice({ name: savedName, duplicate: true });
        return;
      }
      const payload = buildActionTemplatePayload({
        name: trimmedName,
        measure_type: effectiveMeasureType,
        unit: effectiveUnit,
        unit_key: unitKey,
        weekly_target: weeklyCanon,
        points_weight: weightNum,
        recurrence,
        days_of_week: recurrence === 'specific_days' ? daysOfWeek : null,
        times_per_week: recurrence === 'weekly_count' ? parsedTimes : null,
        interval_days: recurrence === 'interval_days' ? parsedInterval : null,
        input_step: stepCanon,
      });
      await templatesRepository.create(
        db,
        {
          name: savedName,
          kind: 'action',
          payload: payload as unknown as Json,
        },
        { timezone: state.ctx.timezone },
      );
      await refresh();
      setTemplateNotice({ name: savedName, duplicate: false });
    } catch {
      setFormError(tVal('genericError'));
    } finally {
      setBusy(false);
    }
  }

  const selectedGoal =
    activeGoals.find((g) => g.id === goalId) ??
    state.ctx.goals.find((g) => g.id === goalId) ??
    null;

  const lockMeasureInputs =
    isMeasureLocked || (mode === 'create' && Boolean(selectedGoal));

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
        setUnit(tMeasure('unitSuggestions.minute'));
      } else if (next === 'stages') {
        setUnit(tMeasure('unitSuggestions.stage'));
      } else {
        setUnit(locale === 'ar' ? DEFAULT_UNIT : 'time');
      }
    }
  }

  function handleGoalSelectChange(nextGoalId: string) {
    setGoalId(nextGoalId);
    const chosen = activeGoals.find((g) => g.id === nextGoalId);
    if (chosen) {
      setMeasureType(chosen.measure_type);
      setUnit(chosen.unit);
      setUnitTouched(true);
    }
  }

  function toggleDay(dayIdx: number) {
    setDaysOfWeek((prev) =>
      prev.includes(dayIdx)
        ? prev.filter((d) => d !== dayIdx)
        : [...prev, dayIdx].sort((a, b) => a - b),
    );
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
      unit.trim() || (locale === 'ar' ? DEFAULT_UNIT : 'time');
    if (effectiveUnit.length > 24) {
      setFormError(tVal('unitLength'));
      return;
    }

    const unitKey = deriveUnitKey(effectiveUnit);

    const weeklyCanon = parseUserQuantityToCanonical(
      weeklyTarget,
      measureType,
      unitKey,
      effectiveUnit,
    );
    if (weeklyCanon === null || weeklyCanon <= 0) {
      setFormError(tVal('positiveNumber'));
      return;
    }

    const weightNum = parseLocalizedNumber(pointsWeight);
    if (Number.isNaN(weightNum) || weightNum < 0 || weightNum > 100) {
      setFormError(tVal('weightRange'));
      return;
    }

    const stepCanon = parseUserQuantityToCanonical(
      inputStep,
      measureType,
      unitKey,
      effectiveUnit,
    );
    if (stepCanon === null || stepCanon <= 0) {
      setFormError(tVal('positiveNumber'));
      return;
    }

    if (recurrence === 'specific_days' && daysOfWeek.length === 0) {
      setFormError(tVal('selectAtLeastOneDay'));
      return;
    }

    const parsedTimes = parseLocalizedInteger(timesPerWeek);
    if (
      recurrence === 'weekly_count' &&
      (parsedTimes === null || parsedTimes < 1 || parsedTimes > 7)
    ) {
      setFormError(tVal('timesPerWeekRange'));
      return;
    }

    const parsedInterval = parseLocalizedInteger(intervalDays);
    if (
      recurrence === 'interval_days' &&
      (parsedInterval === null ||
        parsedInterval < 2 ||
        parsedInterval > 365)
    ) {
      setFormError(tVal('intervalDaysRange'));
      return;
    }

    setBusy(true);
    try {
      const timezone = state.ctx.timezone;
      if (mode === 'create') {
        await actionsRepository.create(
          db,
          {
            goal_id: goalId || null,
            name: trimmedName,
            measure_type: measureType,
            unit: effectiveUnit,
            unit_key: unitKey,
            recurrence,
            days_of_week: recurrence === 'specific_days' ? daysOfWeek : null,
            times_per_week:
              recurrence === 'weekly_count' ? parsedTimes : null,
            interval_days:
              recurrence === 'interval_days' ? parsedInterval : null,
            interval_anchor:
              recurrence === 'interval_days'
                ? intervalAnchor || state.ctx.today
                : null,
            starts_on: state.ctx.today,
            input_step: stepCanon,
            weekly_target: weeklyCanon,
            points_weight: weightNum,
            sort_order: state.ctx.actions.filter((a) => a.deleted_at === null)
              .length,
          },
          { timezone },
        );
      } else if (existingAction) {
        await actionsRepository.updateDetails(
          db,
          existingAction.id,
          {
            name: trimmedName,
            measure_type: isMeasureLocked
              ? existingAction.measure_type
              : measureType,
            unit: isMeasureLocked ? existingAction.unit : effectiveUnit,
            recurrence,
            days_of_week: recurrence === 'specific_days' ? daysOfWeek : null,
            times_per_week:
              recurrence === 'weekly_count' ? parsedTimes : null,
            interval_days:
              recurrence === 'interval_days' ? parsedInterval : null,
            interval_anchor:
              recurrence === 'interval_days'
                ? intervalAnchor || state.ctx.today
                : null,
            input_step: stepCanon,
            weekly_target: weeklyCanon,
            points_weight: weightNum,
          },
          { timezone },
        );
      }
      await refresh();
      if (prefilledGoalId) {
        router.push(goalDetailHref(locale, prefilledGoalId));
      } else {
        router.push(`/${locale}/habits`);
      }
    } catch {
      setFormError(tVal('genericError'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="mx-auto w-full max-w-2xl space-y-5"
      data-testid="habit-form-page"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 break-words text-xl font-bold text-[var(--txt)]">
          {mode === 'create' ? tForm('createTitle') : tForm('editTitle')}
        </h1>
        <Link
          href={`/${locale}/habits`}
          className={buttonVariants({ variant: 'secondary', size: 'sm' })}
        >
          {tCommon('cancel')}
        </Link>
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-5"
        noValidate
      >
        {/* Basic Info & Optional Goal Link */}
        <Card className="space-y-4 p-5 sm:p-6">
          {mode === 'create' && actionTemplates.length > 0 ? (
            <div className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
              <label htmlFor="habit-form-template">
                {tForm('fromTemplateLabel')}
              </label>
              <Select
                id="habit-form-template"
                value={selectedTemplateId}
                onValueChange={handleSelectTemplate}
                testId="habit-form-template"
                ariaLabel={tForm('fromTemplateLabel')}
                options={[
                  { value: '', label: tForm('fromTemplatePlaceholder') },
                  ...actionTemplates.map((tmpl) => ({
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
              maxLength={100}
              placeholder={tForm('namePlaceholder')}
              data-testid="habit-form-name"
              className={INPUT_CLS}
            />
          </label>

          {/* Optional linked goal (works with 0 goals per ADR-07!) */}
          {mode === 'create' ? (
            <div className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
              <label htmlFor="habit-form-goal">{tForm('goalLabel')}</label>
              <Select
                id="habit-form-goal"
                value={goalId}
                onValueChange={handleGoalSelectChange}
                testId="habit-form-goal"
                ariaLabel={tForm('goalLabel')}
                options={[
                  { value: '', label: tForm('noGoalOption') },
                  ...activeGoals.map((g) => ({
                    value: g.id,
                    label: `${g.name} (${g.unit})`,
                  })),
                ]}
              />
            </div>
          ) : null}

          {/* Goal unit badge + open goal link (§5.6) */}
          {selectedGoal ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--acc)]/30 bg-[var(--acc-soft)] px-3.5 py-2.5 text-xs">
              <span className="flex min-w-0 items-center gap-2 font-medium text-[var(--acc-text)]">
                <Link2
                  size={15}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="shrink-0"
                />
                <span className="min-w-0 break-words">
                  {tForm.rich('goalUnitBadge', {
                    unit: selectedGoal.unit,
                    bdi: (chunks) => <bdi>{chunks}</bdi>,
                  })}
                </span>
              </span>
              <Link
                href={goalDetailHref(locale, selectedGoal.id)}
                className="inline-flex min-h-12 items-center gap-1.5 rounded-xl px-2 font-semibold text-[var(--acc-text)] underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]"
              >
                <span>{tForm('openGoalLink')}</span>
                <ExternalLink
                  size={13}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="shrink-0"
                />
              </Link>
            </div>
          ) : null}
        </Card>

        {/* Measure Type, Unit & Recurrence */}
        <Card className="space-y-4 p-5 sm:p-6">
          <div className="space-y-1.5 text-xs text-[var(--mut)]">
            <span id="habit-form-measure-label" className="block">
              {tForm('measureLabel')}
            </span>
            <SegmentedPills<MeasureType>
              value={measureType}
              disabled={lockMeasureInputs}
              onValueChange={handleMeasureChange}
              testId="habit-form-measure"
              ariaLabelledBy="habit-form-measure-label"
              columns={3}
              options={[
                { value: 'count', label: tMeasure('count') },
                { value: 'duration', label: tMeasure('duration') },
                { value: 'stages', label: tMeasure('stages') },
              ]}
            />
          </div>

          <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
            <span>{tForm('unitLabel')}</span>
            <input
              type="text"
              value={unit}
              disabled={lockMeasureInputs}
              onChange={(e) => {
                setUnit(e.target.value);
                setUnitTouched(true);
              }}
              maxLength={24}
              placeholder={tForm('unitPlaceholder')}
              data-testid="habit-form-unit"
              className={INPUT_CLS}
            />
          </label>

          <p className="min-w-0 break-words text-xs leading-relaxed text-[var(--dim)]">
            {tMeasure('freeUnitHint')}
          </p>

          {isNonTimeDurationUnit ? (
            <div
              role="status"
              data-testid="habit-duration-non-time-notice"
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
              {!lockMeasureInputs ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setMeasureType('count')}
                  data-testid="habit-switch-to-count-btn"
                  className="shrink-0 border-[var(--amber)]/40 bg-[var(--card)] text-[var(--txt)]"
                >
                  {tMeasure('switchToCountBtn')}
                </Button>
              ) : null}
            </div>
          ) : null}

          {isMeasureLocked ? (
            <p className="min-w-0 break-words text-xs text-[var(--dim)]">
              {tForm('measureLockedHint')}
            </p>
          ) : null}

          {/* Recurrence (4 types) */}
          <div className="space-y-1.5 text-xs text-[var(--mut)]">
            <span id="habit-form-recurrence-label" className="block">
              {tForm('recurrenceLabel')}
            </span>
            <SegmentedPills<RecurrenceType>
              value={recurrence}
              onValueChange={setRecurrence}
              testId="habit-form-recurrence"
              ariaLabelledBy="habit-form-recurrence-label"
              columns={4}
              options={[
                { value: 'daily', label: tRec('daily') },
                { value: 'specific_days', label: tRec('specific_days') },
                { value: 'weekly_count', label: tRec('weekly_count') },
                { value: 'interval_days', label: tRec('interval_days') },
              ]}
            />
          </div>

          {recurrence === 'specific_days' ? (
            <div className="space-y-2">
              <p className="text-xs text-[var(--mut)]">
                {tForm('daysOfWeekLabel')}
              </p>
              <div className="flex flex-wrap gap-2">
                {WEEKDAYS.map((d) => {
                  const active = daysOfWeek.includes(d);
                  return (
                    <Button
                      key={d}
                      variant={active ? 'primary' : 'secondary'}
                      size="sm"
                      onClick={() => toggleDay(d)}
                      data-testid={`habit-form-day-${d}`}
                      className="min-w-12"
                    >
                      {tWeekdays(String(d))}
                    </Button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {recurrence === 'weekly_count' ? (
            <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
              <span>{tForm('timesPerWeekLabel')}</span>
              <input
                type="text"
                inputMode="numeric"
                value={timesPerWeek}
                onChange={(e) => setTimesPerWeek(e.target.value)}
                data-testid="habit-form-times-per-week"
                className={cn(INPUT_CLS, 'num-iso')}
              />
            </label>
          ) : null}

          {recurrence === 'interval_days' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
                <span>{tForm('intervalDaysLabel')}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={intervalDays}
                  onChange={(e) => setIntervalDays(e.target.value)}
                  data-testid="habit-form-interval-days"
                  className={cn(INPUT_CLS, 'num-iso')}
                />
              </label>
              <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
                <span>{tForm('intervalAnchorLabel')}</span>
                <input
                  type="date"
                  value={intervalAnchor}
                  onChange={(e) => setIntervalAnchor(e.target.value)}
                  data-testid="habit-form-interval-anchor"
                  className={cn(INPUT_CLS, 'num-iso')}
                />
                <DatePreviewHint
                  value={intervalAnchor}
                  locale={locale}
                  testId="habit-form-interval-anchor-preview"
                />
              </label>
            </div>
          ) : null}
        </Card>

        {/* Weekly Target, Weight (0..100), Input Step */}
        <Card className="space-y-4 p-5 sm:p-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
              <span>{tForm('weeklyTargetLabel')}</span>
              <input
                type="text"
                inputMode="decimal"
                value={weeklyTarget}
                onChange={(e) => setWeeklyTarget(e.target.value)}
                data-testid="habit-form-weekly-target"
                className={cn(INPUT_CLS, 'num-iso')}
              />
            </label>

            <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
              <span>{tForm('weightLabel')}</span>
              <input
                type="text"
                inputMode="decimal"
                value={pointsWeight}
                onChange={(e) => setPointsWeight(e.target.value)}
                data-testid="habit-form-weight"
                className={cn(INPUT_CLS, 'num-iso')}
              />
            </label>

            <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
              <span>{tForm('inputStepLabel')}</span>
              <input
                type="text"
                inputMode="decimal"
                value={inputStep}
                onChange={(e) => setInputStep(e.target.value)}
                data-testid="habit-form-step"
                className={cn(INPUT_CLS, 'num-iso')}
              />
            </label>
          </div>

          <p className="min-w-0 break-words text-xs leading-relaxed text-[var(--dim)]">
            {tForm('weightZeroHint')}
          </p>
        </Card>

        {templateNotice ? (
          <p
            role="status"
            data-testid="habit-template-saved-notice"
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
            data-testid="habit-form-error"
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
            data-testid="habit-save-template-btn"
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
            data-testid="habit-form-submit"
          >
            {mode === 'create' ? tForm('submitCreate') : tForm('submitSave')}
          </Button>
        </div>
      </form>
    </div>
  );
}
