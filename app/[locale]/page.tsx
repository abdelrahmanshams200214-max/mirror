import Link from 'next/link';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { formatLatinNumber, formatPercent } from '@/lib/i18n/format';
import { routing, type AppLocale } from '@/lib/i18n/routing';

const NAV_KEYS = ['today', 'goals', 'period', 'habits', 'progress'] as const;

export default async function FoundationHomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  setRequestLocale(locale);
  const tApp = await getTranslations({ locale, namespace: 'app' });
  const tNav = await getTranslations({ locale, namespace: 'nav' });
  const tCommon = await getTranslations({ locale, namespace: 'common' });
  const tFound = await getTranslations({ locale, namespace: 'foundation' });

  const otherLocale: AppLocale = locale === 'ar' ? 'en' : 'ar';
  const samplePercent = formatPercent(100);
  const sampleDecimal = formatLatinNumber(17.14, 2);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[var(--dim)]">
            {tFound('badge')}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--txt)]">
            {tApp('name')}
          </h1>
          <p className="text-sm text-[var(--mut)]">{tApp('tagline')}</p>
        </div>

        <Link
          href={`/${otherLocale}`}
          aria-label={tCommon('switchLanguageLabel')}
          className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl bg-[var(--acc)] px-5 py-3 text-sm font-semibold text-[var(--acc-fg)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--acc)]"
        >
          {tCommon('switchLanguage')}
        </Link>
      </header>

      <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-5">
        <p className="text-xs font-medium text-[var(--amber)]">
          {tApp('principle')}
        </p>
        <h2 className="mt-1 text-lg font-semibold text-[var(--txt)]">
          {tFound('heading')}
        </h2>
        <p className="mt-2 text-sm text-[var(--mut)]">{tFound('summary')}</p>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-[var(--line)] bg-[var(--card2)] p-4">
            <p className="text-xs text-[var(--dim)]">
              {tFound('directionLabel')}
            </p>
            <p className="mt-1 text-sm font-medium text-[var(--txt)]">
              {tFound('directionValue')}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--line)] bg-[var(--card2)] p-4">
            <p className="text-xs text-[var(--dim)]">
              {tFound('storageLabel')}
            </p>
            <p className="mt-1 text-sm font-medium text-[var(--txt)]">
              {tFound('storageValue')}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--line)] bg-[var(--card2)] p-4">
            <p className="text-xs text-[var(--dim)]">
              {tFound('numericsLabel')}
            </p>
            <p className="mt-1 text-sm font-medium text-[var(--txt)]">
              <span className="num-iso">{sampleDecimal}</span>
              {' · '}
              <span className="num-iso">{samplePercent}</span>
            </p>
            <p className="mt-1 text-xs text-[var(--dim)]">
              {tFound('numericsNote')}
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-5">
        <h2 className="text-sm font-semibold text-[var(--txt)]">
          {tFound('tabsTitle')}
        </h2>
        <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {NAV_KEYS.map((key) => (
            <li
              key={key}
              className="flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 py-2 text-center text-sm font-medium text-[var(--txt)]"
            >
              {tNav(key)}
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-[var(--dim)]">{tFound('phaseNote')}</p>
      </section>
    </main>
  );
}
