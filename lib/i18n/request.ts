import { hasLocale } from 'next-intl';
import { getRequestConfig } from 'next-intl/server';
import arMessages from './ar.json';
import enMessages from './en.json';
import { routing } from './routing';

const MESSAGES = {
  ar: arMessages,
  en: enMessages,
} as const;

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested)
    ? requested
    : routing.defaultLocale;

  return {
    locale,
    messages: MESSAGES[locale],
  };
});
