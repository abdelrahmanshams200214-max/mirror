import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { WeekDetailView } from '@/components/progress/week-detail-view';
import { routing } from '@/lib/i18n/routing';

export default async function WeekDetailPage({
  params,
}: {
  params: Promise<{ locale: string; start: string }>;
}) {
  const { locale, start } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  setRequestLocale(locale);
  return <WeekDetailView weekStartParam={start} />;
}
