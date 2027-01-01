import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { PeriodForm } from '@/components/periods/period-form';
import { routing } from '@/lib/i18n/routing';

export default async function EditPeriodPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  setRequestLocale(locale);
  return <PeriodForm mode="edit" periodId={id} />;
}
