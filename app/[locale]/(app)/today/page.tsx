import { Suspense } from 'react';
import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { TodayView } from '@/components/today/today-view';
import { PageSkeleton } from '@/components/ui/skeleton-blocks';
import { routing } from '@/lib/i18n/routing';

export default async function TodayPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  setRequestLocale(locale);
  return (
    <Suspense fallback={<PageSkeleton />}>
      <TodayView />
    </Suspense>
  );
}
