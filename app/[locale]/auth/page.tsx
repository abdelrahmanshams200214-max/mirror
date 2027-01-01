import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { AuthView } from '@/components/auth/auth-view';
import { routing } from '@/lib/i18n/routing';

export default async function AuthPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ status?: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  setRequestLocale(locale);
  const resolvedSearch = await searchParams;
  const statusParam =
    resolvedSearch.status === 'invalid_link' ||
    resolvedSearch.status === 'unconfigured'
      ? resolvedSearch.status
      : null;

  return <AuthView initialStatus={statusParam} />;
}
