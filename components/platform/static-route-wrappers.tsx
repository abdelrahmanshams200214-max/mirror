'use client';

import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { GoalDetailView } from '@/components/goals/goal-detail-view';
import { GoalForm } from '@/components/goals/goal-form';
import { HabitForm } from '@/components/habits/habit-form';
import { PeriodForm } from '@/components/periods/period-form';
import { WeekDetailView } from '@/components/progress/week-detail-view';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { EmptyState } from '@/components/ui/empty-state';

export function StaticGoalDetailRoute() {
  const searchParams = useSearchParams();
  const id = searchParams.get('id')?.trim() ?? '';
  return <GoalDetailView goalId={id} />;
}

export function StaticGoalEditRoute() {
  const searchParams = useSearchParams();
  const id = searchParams.get('id')?.trim() ?? '';
  const { locale } = useMirrorData();
  const tDetail = useTranslations('goals.detail');
  const tGoals = useTranslations('goals');

  if (!id) {
    return (
      <EmptyState
        message={tDetail('notFound')}
        testId="goal-edit-missing-id"
        primaryAction={{
          label: tGoals('title'),
          href: `/${locale}/goals`,
        }}
      />
    );
  }

  return <GoalForm mode="edit" goalId={id} />;
}

export function StaticHabitEditRoute() {
  const searchParams = useSearchParams();
  const id = searchParams.get('id')?.trim() ?? '';
  const { locale } = useMirrorData();
  const tCommon = useTranslations('common');
  const tHabits = useTranslations('habits');

  if (!id) {
    return (
      <EmptyState
        message={tCommon('noResults')}
        testId="habit-edit-missing-id"
        primaryAction={{
          label: tHabits('title'),
          href: `/${locale}/habits`,
        }}
      />
    );
  }

  return <HabitForm mode="edit" actionId={id} />;
}

export function StaticPeriodEditRoute() {
  const searchParams = useSearchParams();
  const id = searchParams.get('id')?.trim() ?? '';
  const { locale } = useMirrorData();
  const tCommon = useTranslations('common');
  const tPeriods = useTranslations('periods');

  if (!id) {
    return (
      <EmptyState
        message={tCommon('noResults')}
        testId="period-edit-missing-id"
        primaryAction={{
          label: tPeriods('title'),
          href: `/${locale}/periods`,
        }}
      />
    );
  }

  return <PeriodForm mode="edit" periodId={id} />;
}

export function StaticWeekDetailRoute() {
  const searchParams = useSearchParams();
  const start = searchParams.get('start')?.trim() ?? '';
  return <WeekDetailView weekStartParam={start} />;
}
