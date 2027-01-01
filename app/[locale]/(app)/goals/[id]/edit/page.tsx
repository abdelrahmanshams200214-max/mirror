import { Suspense } from 'react';
import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { GoalForm } from '@/components/goals/goal-form';
import { PageSkeleton } from '@/components/ui/skeleton-blocks';
import { routing } from '@/lib/i18n/routing';

export default async function EditGoalPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  setRequestLocale(locale);
  return (
    <Suspense fallback={<PageSkeleton />}>
      <GoalForm mode="edit" goalId={id} />
    </Suspense>
  );
}
