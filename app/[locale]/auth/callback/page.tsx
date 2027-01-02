import { Suspense } from 'react';
import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { AuthCallbackView } from '@/components/auth/auth-callback-view';
import { PageSkeleton } from '@/components/ui/skeleton-blocks';
import { routing, type AppLocale } from '@/lib/i18n/routing';

export default async function LocaleAuthCallbackPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  setRequestLocale(locale);
  const typedLocale = locale as AppLocale;

  return (
    <Suspense fallback={<PageSkeleton />}>
      <AuthCallbackView locale={typedLocale} />
    </Suspense>
  );
}
