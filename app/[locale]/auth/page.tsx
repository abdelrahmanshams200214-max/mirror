import { Suspense } from 'react';
import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { AuthView } from '@/components/auth/auth-view';
import { PageSkeleton } from '@/components/ui/skeleton-blocks';
import { routing } from '@/lib/i18n/routing';

export default async function AuthPage({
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
      <AuthView />
    </Suspense>
  );
}
