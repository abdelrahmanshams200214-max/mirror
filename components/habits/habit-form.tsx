'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { ErrorRetryCard, PageSkeleton } from '@/components/ui/skeleton-blocks';
import { Calc, weekStartOf } from '@/lib/calc';
import { deriveUnitKey } from '@/lib/calc/units';
import { DEFAULT_UNIT } from '@/lib/data/constants';
import {
  actionsRepository,
  type AppLocalState,
} from '@/lib/data/repositories';
import { parseLocalizedNumber } from '@/lib/data/validators';
import {
  convertCanonicalToUserDisplay,
  parseLocalizedInteger,
  parseUserQuantityToCanonical,
} from '@/lib/data/view-models';
import { formatLatinNumber } from '@/lib/i18n/format';
import type {
  ActionRow,
  MeasureType,
  RecurrenceType,
} from '@/lib/supabase/types';

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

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
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const selectedGoal =
    activeGoals.find((g) => g.id === goalId) ??
    state.ctx.goals.find((g) => g.id === goalId) ??
    null;

  const lockMeasureInputs =
    isMeasureLocked || (mode === 'create' && Boolean(selectedGoal));

  function handleGoalSelectChange(nextGoalId: string) {
    setGoalId(nextGoalId);
    const chosen = activeGoals.find((g) => g.id === nextGoalId);
    if (chosen) {
      setMeasureType(chosen.measure_type);
      setUnit(chosen.unit);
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
        router.push(`/${locale}/goals/${prefilledGoalId}`);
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
    <div className="space-y-5" data-testid="habit-form-page">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold text-[var(--txt)]">
          {mode === 'create' ? tForm('createTitle') : tForm('editTitle')}
        </h1>
        <Link
          href={`/${locale}/habits`}
          className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] px-4 text-xs text-[var(--mut)]"
        >
          {tCommon('cancel')}
        </Link>
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4"
        noValidate
      >
        <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
          <span>{tForm('nameLabel')}</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            placeholder={tForm('namePlaceholder')}
            data-testid="habit-form-name"
            className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)]"
          />
        </label>

        {/* Optional linked goal (works with 0 goals per ADR-07!) */}
        {mode === 'create' ? (
          <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
            <span>{tForm('goalLabel')}</span>
            <select
              value={goalId}
              onChange={(e) => handleGoalSelectChange(e.target.value)}
              data-testid="habit-form-goal"
              className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-sm text-[var(--txt)]"
            >
              <option value="">{tForm('noGoalOption')}</option>
              {activeGoals.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.unit})
                </option>
              ))}
            </select>
          </label>
        ) : null}

        {/* Goal unit badge + open goal link (§5.6) */}
        {selectedGoal ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 py-2.5 text-xs">
            <span className="text-[var(--txt)]">
              {tForm('goalUnitBadge', { unit: selectedGoal.unit })}
            </span>
            <Link
              href={`/${locale}/goals/${selectedGoal.id}`}
              className="inline-flex min-h-10 items-center text-[var(--acc)] underline"
            >
              {tForm('openGoalLink')}
            </Link>
          </div>
        ) : null}

        {/* Measure type & unit */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
            <span>{tForm('measureLabel')}</span>
            <select
              value={measureType}
              disabled={lockMeasureInputs}
              onChange={(e) => {
                const next = e.target.value as MeasureType;
                setMeasureType(next);
                if (next === 'duration') {
                  setUnit(tMeasure('unitSuggestions.minute'));
                } else if (next === 'stages') {
                  setUnit(tMeasure('unitSuggestions.stage'));
                }
              }}
              data-testid="habit-form-measure"
              className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-sm text-[var(--txt)] disabled:opacity-50"
            >
              <option value="count">{tMeasure('count')}</option>
              <option value="duration">{tMeasure('duration')}</option>
              <option value="stages">{tMeasure('stages')}</option>
            </select>
          </label>

          <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
            <span>{tForm('unitLabel')}</span>
            <input
              type="text"
              value={unit}
              disabled={lockMeasureInputs}
              onChange={(e) => setUnit(e.target.value)}
              maxLength={24}
              placeholder={tForm('unitPlaceholder')}
              data-testid="habit-form-unit"
              className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)] disabled:opacity-50"
            />
          </label>
        </div>

        {isMeasureLocked ? (
          <p className="text-xs text-[var(--dim)]">
            {tForm('measureLockedHint')}
          </p>
        ) : null}

        {/* Recurrence (4 types) */}
        <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
          <span>{tForm('recurrenceLabel')}</span>
          <select
            value={recurrence}
            onChange={(e) => setRecurrence(e.target.value as RecurrenceType)}
            data-testid="habit-form-recurrence"
            className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-sm text-[var(--txt)]"
          >
            <option value="daily">{tRec('daily')}</option>
            <option value="specific_days">{tRec('specific_days')}</option>
            <option value="weekly_count">{tRec('weekly_count')}</option>
            <option value="interval_days">{tRec('interval_days')}</option>
          </select>
        </label>

        {recurrence === 'specific_days' ? (
          <div className="space-y-1.5">
            <p className="text-xs text-[var(--mut)]">
              {tForm('daysOfWeekLabel')}
            </p>
            <div className="flex flex-wrap gap-2">
              {WEEKDAYS.map((d) => {
                const active = daysOfWeek.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => toggleDay(d)}
                    data-testid={`habit-form-day-${d}`}
                    className={
                      active
                        ? 'min-h-12 min-w-12 rounded-xl bg-[var(--acc)] px-3 text-xs font-semibold text-[var(--acc-fg)]'
                        : 'min-h-12 min-w-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-xs text-[var(--txt)]'
                    }
                  >
                    {tWeekdays(String(d))}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {recurrence === 'weekly_count' ? (
          <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
            <span>{tForm('timesPerWeekLabel')}</span>
            <input
              type="text"
              inputMode="numeric"
              value={timesPerWeek}
              onChange={(e) => setTimesPerWeek(e.target.value)}
              data-testid="habit-form-times-per-week"
              className="num-iso min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)]"
            />
          </label>
        ) : null}

        {recurrence === 'interval_days' ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
              <span>{tForm('intervalDaysLabel')}</span>
              <input
                type="text"
                inputMode="numeric"
                value={intervalDays}
                onChange={(e) => setIntervalDays(e.target.value)}
                data-testid="habit-form-interval-days"
                className="num-iso min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)]"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
              <span>{tForm('intervalAnchorLabel')}</span>
              <input
                type="date"
                value={intervalAnchor}
                onChange={(e) => setIntervalAnchor(e.target.value)}
                data-testid="habit-form-interval-anchor"
                className="num-iso min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-sm text-[var(--txt)]"
              />
            </label>
          </div>
        ) : null}

        {/* Weekly target, Weight (0..100), Input Step */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
            <span>{tForm('weeklyTargetLabel')}</span>
            <input
              type="text"
              inputMode="decimal"
              value={weeklyTarget}
              onChange={(e) => setWeeklyTarget(e.target.value)}
              data-testid="habit-form-weekly-target"
              className="num-iso min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)]"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
            <span>{tForm('weightLabel')}</span>
            <input
              type="text"
              inputMode="decimal"
              value={pointsWeight}
              onChange={(e) => setPointsWeight(e.target.value)}
              data-testid="habit-form-weight"
              className="num-iso min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)]"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
            <span>{tForm('inputStepLabel')}</span>
            <input
              type="text"
              inputMode="decimal"
              value={inputStep}
              onChange={(e) => setInputStep(e.target.value)}
              data-testid="habit-form-step"
              className="num-iso min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)]"
            />
          </label>
        </div>

        <p className="text-xs text-[var(--dim)]">{tForm('weightZeroHint')}</p>

        {formError ? (
          <p
            role="alert"
            data-testid="habit-form-error"
            className="rounded-xl border border-[var(--amber)] bg-[var(--card2)] p-3 text-xs text-[var(--amber)]"
          >
            {formError}
          </p>
        ) : null}

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={busy}
            data-testid="habit-form-submit"
            className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--acc)] px-6 text-sm font-semibold text-[var(--acc-fg)] disabled:opacity-50"
          >
            {mode === 'create' ? tForm('submitCreate') : tForm('submitSave')}
          </button>
        </div>
      </form>
    </div>
  );
}
