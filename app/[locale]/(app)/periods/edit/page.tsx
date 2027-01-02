import { Suspense } from 'react';
import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { StaticPeriodEditRoute } from '@/components/platform/static-route-wrappers';
import { PageSkeleton } from '@/components/ui/skeleton-blocks';
import { routing } from '@/lib/i18n/routing';

export default async function StaticPeriodEditPage({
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
      <StaticPeriodEditRoute />
    </Suspense>
  );
}
