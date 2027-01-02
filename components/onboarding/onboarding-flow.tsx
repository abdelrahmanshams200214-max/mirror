'use client';

import { AlertTriangle, ArrowRight, Globe, Sparkles } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SegmentedPills } from '@/components/ui/segmented-pills';
import { ShineBorder } from '@/components/ui/shine-border';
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
import { cn } from '@/lib/utils';

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

const INPUT_CLS =
  'min-h-12 w-full min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)] transition-colors focus-visible:border-[var(--acc)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]/30';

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
  const [unitTouched, setUnitTouched] = useState(false);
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

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-6 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--dim)]">
        <span className="inline-flex items-center gap-2 font-medium">
          <span
            aria-hidden="true"
            className="size-2 rounded-full bg-[var(--acc)] shadow-[var(--acc-glow)]"
          />
          <span>{tApp('principle')}</span>
        </span>
        <span className="tabular-nums rounded-full bg-[var(--card2)] px-3 py-1 font-medium text-[var(--mut)]">
          {tOnb('stepLabel', { current: step, total: 2 })}
        </span>
      </div>

      {step === 1 ? (
        <section data-testid="onboarding-step-1">
          <Card className="p-6 shadow-[var(--shadow-elevated)] sm:p-8">
            <ShineBorder borderWidth={1.25} duration={16} />
            <div className="relative z-10 min-w-0">
              <div className="mb-5 inline-flex size-12 items-center justify-center rounded-2xl bg-[var(--acc-soft)] text-[var(--acc-text)] ring-1 ring-[var(--acc)]/25">
                <Sparkles size={22} strokeWidth={1.75} aria-hidden="true" />
              </div>

              <h1 className="min-w-0 break-words text-2xl font-bold text-[var(--txt)] sm:text-3xl">
                {tOnb('welcomeTitle')}
              </h1>
              <p className="mt-2.5 min-w-0 break-words text-sm text-[var(--mut)] sm:text-base">
                {tOnb('welcomeSubtitle')}
              </p>

              <div className="mt-7 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleChooseLocale('ar')}
                  data-testid="onboarding-choose-ar"
                  className="group flex min-h-28 min-w-0 flex-col items-start justify-between rounded-2xl border border-[var(--line)] bg-[var(--card2)] p-5 text-start transition-all duration-150 ease-out hover:border-[var(--acc)]/60 hover:bg-[var(--acc-soft)]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)] disabled:opacity-50"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="min-w-0 break-words text-lg font-bold text-[var(--txt)]">
                      {tOnb('chooseArabic')}
                    </span>
                    <ArrowRight
                      size={18}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="shrink-0 text-[var(--dim)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--acc-text)] rtl:rotate-180 rtl:group-hover:-translate-x-0.5"
                    />
                  </div>
                  <span className="mt-2 min-w-0 break-words text-xs text-[var(--mut)]">
                    {tOnb('chooseArabicHint')}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleChooseLocale('en')}
                  data-testid="onboarding-choose-en"
                  className="group flex min-h-28 min-w-0 flex-col items-start justify-between rounded-2xl border border-[var(--line)] bg-[var(--card2)] p-5 text-start transition-all duration-150 ease-out hover:border-[var(--acc)]/60 hover:bg-[var(--acc-soft)]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)] disabled:opacity-50"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="min-w-0 break-words text-lg font-bold text-[var(--txt)]">
                      {tOnb('chooseEnglish')}
                    </span>
                    <ArrowRight
                      size={18}
                      strokeWidth={1.75}
                      aria-hidden="true"
                      className="shrink-0 text-[var(--dim)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--acc-text)] rtl:rotate-180 rtl:group-hover:-translate-x-0.5"
                    />
                  </div>
                  <span className="mt-2 min-w-0 break-words text-xs text-[var(--mut)]">
                    {tOnb('chooseEnglishHint')}
                  </span>
                </button>
              </div>

              <p className="mt-6 flex min-w-0 items-center gap-2 text-xs text-[var(--dim)]">
                <Globe size={14} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
                <span className="min-w-0 break-words">
                  {tOnb('timezoneDetected', { timezone: detectedTz })}
                </span>
              </p>
            </div>
          </Card>
        </section>
      ) : (
        <section data-testid="onboarding-step-2">
          <Card className="p-6 sm:p-8">
            <h1 className="min-w-0 break-words text-xl font-bold text-[var(--txt)] sm:text-2xl">
              {tOnb('firstActionTitle')}
            </h1>
            <p className="mt-2 min-w-0 break-words text-sm text-[var(--mut)]">
              {tOnb('firstActionSubtitle')}
            </p>

            <form
              onSubmit={(e) => void handleSaveFirstAction(e)}
              className="mt-6 space-y-5"
              noValidate
            >
              <label className="flex flex-col gap-1.5 text-xs font-medium text-[var(--mut)]">
                <span>{tHabits('nameLabel')}</span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={tOnb('actionNamePlaceholder')}
                  maxLength={100}
                  data-testid="onboarding-action-name"
                  className={INPUT_CLS}
                />
              </label>

              <div className="flex flex-col gap-1.5 text-xs font-medium text-[var(--mut)]">
                <span id="onboarding-measure-label">
                  {tHabits('measureLabel')}
                </span>
                <SegmentedPills<MeasureType>
                  value={measureType}
                  onValueChange={handleMeasureChange}
                  testId="onboarding-measure-type"
                  ariaLabelledBy="onboarding-measure-label"
                  columns={3}
                  options={[
                    { value: 'count', label: tMeasure('count') },
                    { value: 'duration', label: tMeasure('duration') },
                    { value: 'stages', label: tMeasure('stages') },
                  ]}
                />
              </div>

              <label className="flex flex-col gap-1.5 text-xs font-medium text-[var(--mut)]">
                <span>{tHabits('unitLabel')}</span>
                <input
                  type="text"
                  value={unit}
                  onChange={(e) => {
                    setUnit(e.target.value);
                    setUnitTouched(true);
                  }}
                  placeholder={tOnb('unitPlaceholder')}
                  maxLength={24}
                  data-testid="onboarding-action-unit"
                  className={INPUT_CLS}
                />
              </label>

              <p className="min-w-0 break-words text-xs leading-relaxed text-[var(--dim)]">
                {tMeasure('freeUnitHint')}
              </p>

              {isNonTimeDurationUnit ? (
                <div
                  role="status"
                  data-testid="onboarding-duration-non-time-notice"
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
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setMeasureType('count')}
                    data-testid="onboarding-switch-to-count-btn"
                    className="shrink-0 border-[var(--amber)]/40 bg-[var(--card)] text-[var(--txt)]"
                  >
                    {tMeasure('switchToCountBtn')}
                  </Button>
                </div>
              ) : null}

              <div className="flex flex-col gap-1.5 text-xs font-medium text-[var(--mut)]">
                <span id="onboarding-recurrence-label">
                  {tHabits('recurrenceLabel')}
                </span>
                <SegmentedPills<RecurrenceType>
                  value={recurrence}
                  onValueChange={setRecurrence}
                  testId="onboarding-recurrence"
                  ariaLabelledBy="onboarding-recurrence-label"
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
                <div className="flex flex-wrap gap-2">
                  {WEEKDAYS.map((d) => {
                    const selected = daysOfWeek.includes(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => toggleDay(d)}
                        aria-pressed={selected}
                        className={cn(
                          'inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl px-3 text-xs font-semibold transition-all duration-150',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]',
                          selected
                            ? 'btn-primary-luminous'
                            : 'border border-[var(--line)] bg-[var(--card2)] text-[var(--txt)] hover:border-[var(--mut)]',
                        )}
                      >
                        {tWeekdays(String(d))}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {recurrence === 'weekly_count' ? (
                <label className="flex flex-col gap-1.5 text-xs font-medium text-[var(--mut)]">
                  <span>{tHabits('timesPerWeekLabel')}</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={timesPerWeek}
                    onChange={(e) => setTimesPerWeek(e.target.value)}
                    className={cn('num-iso', INPUT_CLS)}
                  />
                </label>
              ) : null}

              {recurrence === 'interval_days' ? (
                <label className="flex flex-col gap-1.5 text-xs font-medium text-[var(--mut)]">
                  <span>{tHabits('intervalDaysLabel')}</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={intervalDays}
                    onChange={(e) => setIntervalDays(e.target.value)}
                    className={cn('num-iso', INPUT_CLS)}
                  />
                </label>
              ) : null}

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-xs font-medium text-[var(--mut)]">
                  <span>{tHabits('weeklyTargetLabel')}</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={weeklyTarget}
                    onChange={(e) => setWeeklyTarget(e.target.value)}
                    data-testid="onboarding-weekly-target"
                    className={cn('num-iso', INPUT_CLS)}
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-xs font-medium text-[var(--mut)]">
                  <span>{tHabits('weightLabel')}</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={pointsWeight}
                    onChange={(e) => setPointsWeight(e.target.value)}
                    data-testid="onboarding-weight"
                    className={cn('num-iso', INPUT_CLS)}
                  />
                </label>
              </div>

              {formError ? (
                <p
                  role="alert"
                  data-testid="onboarding-error"
                  className="min-w-0 break-words rounded-xl border border-[var(--amber)]/40 bg-[var(--amber-soft)] p-3.5 text-xs font-medium text-[var(--amber)]"
                >
                  {formError}
                </p>
              ) : null}

              <div className="flex flex-col gap-3 pt-2 sm:flex-row">
                <Button
                  type="submit"
                  variant="primary"
                  disabled={busy}
                  data-testid="onboarding-save-btn"
                  className="flex-1"
                >
                  {tOnb('saveAndStart')}
                </Button>

                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void handleSkipToToday()}
                  data-testid="onboarding-skip-btn"
                >
                  {tOnb('skipToToday')}
                </Button>
              </div>
            </form>
          </Card>
        </section>
      )}
    </main>
  );
}