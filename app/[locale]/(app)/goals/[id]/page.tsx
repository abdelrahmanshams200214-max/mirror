import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { GoalDetailView } from '@/components/goals/goal-detail-view';
import { routing } from '@/lib/i18n/routing';

export default async function GoalDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  setRequestLocale(locale);
  return <GoalDetailView goalId={id} />;
}
