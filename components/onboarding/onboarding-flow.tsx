'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { deriveUnitKey } from '@/lib/calc/units';
import { DEFAULT_UNIT } from '@/lib/data/constants';
import {
  actionsRepository,
  snapshotsRepository,
} from '@/lib/data/repositories';
import { detectDeviceTimezone } from '@/lib/data/timezones';
import { parseLocalizedNumber } from '@/lib/data/validators';
import {
  parseLocalizedInteger,
  parseUserQuantityToCanonical,
} from '@/lib/data/view-models';
import type { AppLocale } from '@/lib/i18n/routing';
import type { MeasureType, RecurrenceType } from '@/lib/supabase/types';

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

export function OnboardingFlow() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tOnb = useTranslations('onboarding');
  const tApp = useTranslations('app');
  const tMeasure = useTranslations('measure');
  const tRec = useTranslations('recurrence');
  const tHabits = useTranslations('habits.form');
  const tWeekdays = useTranslations('weekdaysShort');
  const tVal = useTranslations('validation');

  const { db, locale, state, refresh } = useMirrorData();

  const initialStep = searchParams.get('step') === '2' ? 2 : 1;
  const [step, setStep] = useState<1 | 2>(initialStep);
  const [detectedTz] = useState<string>(() => detectDeviceTimezone());

  const [name, setName] = useState('');
  const [measureType, setMeasureType] = useState<MeasureType>('count');
  const [unit, setUnit] = useState<string>(() =>
    locale === 'ar' ? DEFAULT_UNIT : 'time',
  );
  const [recurrence, setRecurrence] = useState<RecurrenceType>('daily');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([0, 2, 4]);
  const [timesPerWeek, setTimesPerWeek] = useState('3');
  const [intervalDays, setIntervalDays] = useState('2');
  const [weeklyTarget, setWeeklyTarget] = useState('7');
  const [pointsWeight, setPointsWeight] = useState('1');
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleChooseLocale(chosen: AppLocale) {
    setBusy(true);
    try {
      await snapshotsRepository.ensureProfile(db, {
        locale: chosen,
        timezone: detectedTz,
      });
      await refresh();
      if (chosen !== locale) {
        router.push(`/${chosen}/onboarding?step=2`);
      } else {
        setStep(2);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSkipToToday() {
    setBusy(true);
    try {
      await snapshotsRepository.markOnboarded(db, {
        locale,
        timezone: state?.profile?.timezone ?? detectedTz,
      });
      await refresh();
      router.push(`/${locale}/today`);
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveFirstAction(e: React.FormEvent) {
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

    const stepCanon =
      parseUserQuantityToCanonical(1, measureType, unitKey, effectiveUnit) ?? 1;

    setBusy(true);
    try {
      const tz = state?.profile?.timezone ?? detectedTz;
      await snapshotsRepository.markOnboarded(db, {
        locale,
        timezone: tz,
      });

      const refreshed = await refresh();
      const today = refreshed?.ctx.today ?? state?.ctx.today;

      await actionsRepository.create(
        db,
        {
          goal_id: null,
          name: trimmedName,
          measure_type: measureType,
          unit: effectiveUnit,
          unit_key: unitKey,
          recurrence,
          days_of_week: recurrence === 'specific_days' ? daysOfWeek : null,
          times_per_week: recurrence === 'weekly_count' ? parsedTimes : null,
          interval_days:
            recurrence === 'interval_days' ? parsedInterval : null,
          interval_anchor:
            recurrence === 'interval_days' ? (today ?? null) : null,
          starts_on: today,
          input_step: stepCanon,
          weekly_target: weeklyCanon,
          points_weight: weightNum,
        },
        { timezone: tz },
      );

      await refresh();
      router.push(`/${locale}/today`);
    } catch {
      setFormError(tVal('genericError'));
    } finally {
      setBusy(false);
    }
  }

  function toggleDay(dayIdx: number) {
    setDaysOfWeek((prev) =>
      prev.includes(dayIdx)
        ? prev.filter((d) => d !== dayIdx)
        : [...prev, dayIdx].sort((a, b) => a - b),
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-6 px-4 py-8 sm:px-6">
      <div className="flex items-center justify-between text-xs text-[var(--dim)]">
        <span>{tApp('principle')}</span>
        <span className="tabular-nums">
          {tOnb('stepLabel', { current: step, total: 2 })}
        </span>
      </div>

      {step === 1 ? (
        <section
          data-testid="onboarding-step-1"
          className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6"
        >
          <h1 className="text-2xl font-semibold text-[var(--txt)]">
            {tOnb('welcomeTitle')}
          </h1>
          <p className="mt-2 text-sm text-[var(--mut)]">
            {tOnb('welcomeSubtitle')}
          </p>

          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleChooseLocale('ar')}
              data-testid="onboarding-choose-ar"
              className="flex min-h-24 flex-col items-start justify-center rounded-2xl border border-[var(--line)] bg-[var(--card2)] p-5 text-start transition-colors hover:border-[var(--acc)] focus-visible:outline-2 focus-visible:outline-[var(--acc)]"
            >
              <span className="text-lg font-semibold text-[var(--txt)]">
                {tOnb('chooseArabic')}
              </span>
              <span className="mt-1 text-xs text-[var(--mut)]">
                {tOnb('chooseArabicHint')}
              </span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleChooseLocale('en')}
              data-testid="onboarding-choose-en"
              className="flex min-h-24 flex-col items-start justify-center rounded-2xl border border-[var(--line)] bg-[var(--card2)] p-5 text-start transition-colors hover:border-[var(--acc)] focus-visible:outline-2 focus-visible:outline-[var(--acc)]"
            >
              <span className="text-lg font-semibold text-[var(--txt)]">
                {tOnb('chooseEnglish')}
              </span>
              <span className="mt-1 text-xs text-[var(--mut)]">
                {tOnb('chooseEnglishHint')}
              </span>
            </button>
          </div>

          <p className="mt-5 text-xs text-[var(--dim)]">
            {tOnb('timezoneDetected', { timezone: detectedTz })}
          </p>
        </section>
      ) : (
        <section
          data-testid="onboarding-step-2"
          className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6"
        >
          <h1 className="text-xl font-semibold text-[var(--txt)]">
            {tOnb('firstActionTitle')}
          </h1>
          <p className="mt-1.5 text-sm text-[var(--mut)]">
            {tOnb('firstActionSubtitle')}
          </p>

          <form
            onSubmit={(e) => void handleSaveFirstAction(e)}
            className="mt-5 space-y-4"
            noValidate
          >
            <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
              <span>{tHabits('nameLabel')}</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={tOnb('actionNamePlaceholder')}
                maxLength={100}
                data-testid="onboarding-action-name"
                className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)]"
              />
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
                <span>{tHabits('measureLabel')}</span>
                <select
                  value={measureType}
                  onChange={(e) => {
                    const next = e.target.value as MeasureType;
                    setMeasureType(next);
                    if (next === 'duration') {
                      setUnit(tMeasure('unitSuggestions.minute'));
                    } else if (next === 'stages') {
                      setUnit(tMeasure('unitSuggestions.stage'));
                    }
                  }}
                  data-testid="onboarding-measure-type"
                  className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-sm text-[var(--txt)]"
                >
                  <option value="count">{tMeasure('count')}</option>
                  <option value="duration">{tMeasure('duration')}</option>
                  <option value="stages">{tMeasure('stages')}</option>
                </select>
              </label>

              <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
                <span>{tHabits('unitLabel')}</span>
                <input
                  type="text"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder={tOnb('unitPlaceholder')}
                  maxLength={24}
                  data-testid="onboarding-action-unit"
                  className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)]"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              {(
                [
                  'page',
                  'minute',
                  'hour',
                  'time',
                  'exercise',
                ] as const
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

            <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
              <span>{tHabits('recurrenceLabel')}</span>
              <select
                value={recurrence}
                onChange={(e) =>
                  setRecurrence(e.target.value as RecurrenceType)
                }
                data-testid="onboarding-recurrence"
                className="min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-sm text-[var(--txt)]"
              >
                <option value="daily">{tRec('daily')}</option>
                <option value="specific_days">{tRec('specific_days')}</option>
                <option value="weekly_count">{tRec('weekly_count')}</option>
                <option value="interval_days">{tRec('interval_days')}</option>
              </select>
            </label>

            {recurrence === 'specific_days' ? (
              <div className="flex flex-wrap gap-2">
                {WEEKDAYS.map((d) => {
                  const selected = daysOfWeek.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => toggleDay(d)}
                      className={
                        selected
                          ? 'min-h-12 min-w-12 rounded-xl bg-[var(--acc)] px-3 text-xs font-semibold text-[var(--acc-fg)]'
                          : 'min-h-12 min-w-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-xs text-[var(--txt)]'
                      }
                    >
                      {tWeekdays(String(d))}
                    </button>
                  );
                })}
              </div>
            ) : null}

            {recurrence === 'weekly_count' ? (
              <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
                <span>{tHabits('timesPerWeekLabel')}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={timesPerWeek}
                  onChange={(e) => setTimesPerWeek(e.target.value)}
                  className="num-iso min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)]"
                />
              </label>
            ) : null}

            {recurrence === 'interval_days' ? (
              <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
                <span>{tHabits('intervalDaysLabel')}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={intervalDays}
                  onChange={(e) => setIntervalDays(e.target.value)}
                  className="num-iso min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)]"
                />
              </label>
            ) : null}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
                <span>{tHabits('weeklyTargetLabel')}</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={weeklyTarget}
                  onChange={(e) => setWeeklyTarget(e.target.value)}
                  data-testid="onboarding-weekly-target"
                  className="num-iso min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)]"
                />
              </label>

              <label className="flex flex-col gap-1.5 text-xs text-[var(--mut)]">
                <span>{tHabits('weightLabel')}</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={pointsWeight}
                  onChange={(e) => setPointsWeight(e.target.value)}
                  data-testid="onboarding-weight"
                  className="num-iso min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)]"
                />
              </label>
            </div>

            {formError ? (
              <p
                role="alert"
                data-testid="onboarding-error"
                className="rounded-xl border border-[var(--amber)] bg-[var(--card2)] p-3 text-xs text-[var(--amber)]"
              >
                {formError}
              </p>
            ) : null}

            <div className="flex flex-col gap-3 pt-2 sm:flex-row">
              <button
                type="submit"
                disabled={busy}
                data-testid="onboarding-save-btn"
                className="inline-flex min-h-12 flex-1 items-center justify-center rounded-xl bg-[var(--acc)] px-5 py-3 text-sm font-semibold text-[var(--acc-fg)] hover:opacity-90 disabled:opacity-50"
              >
                {tOnb('saveAndStart')}
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSkipToToday()}
                data-testid="onboarding-skip-btn"
                className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-5 py-3 text-sm font-medium text-[var(--txt)] hover:border-[var(--mut)]"
              >
                {tOnb('skipToToday')}
              </button>
            </div>
          </form>
        </section>
      )}
    </main>
  );
}
