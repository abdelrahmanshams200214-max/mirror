// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import LocaleError from '@/app/[locale]/error';
import GlobalError from '@/app/global-error';
import arMessages from '@/lib/i18n/ar.json';
import enMessages from '@/lib/i18n/en.json';

afterEach(() => {
  cleanup();
});

describe('Error boundaries (ADR-13)', () => {
  it('renders GlobalError standalone without NextIntlClientProvider and hides error stack/PII', () => {
    const reset = vi.fn();
    const sensitiveError = new Error('SECRET_DB_STACK_TRACE user@example.com');
    sensitiveError.stack = 'Error: SECRET_DB_STACK_TRACE\n at internal.ts:42';

    render(<GlobalError error={sensitiveError} reset={reset} />, {
      container: document as unknown as HTMLElement,
    });

    expect(screen.getByText('تعذّر عرض التطبيق')).toBeTruthy();
    expect(
      screen.getByText(
        'Unable to display the application. Your local records remain intact.',
      ),
    ).toBeTruthy();
    expect(document.body.textContent).not.toContain('SECRET_DB_STACK_TRACE');
    expect(document.body.textContent).not.toContain('user@example.com');

    const retryBtn = screen.getByRole('button');
    fireEvent.click(retryBtn);
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it('renders LocaleError in Arabic and English without leaking error message or stack', () => {
    const resetAr = vi.fn();
    const secretErr = new Error('INTERNAL_SQL_ERROR_42501');

    render(
      <NextIntlClientProvider locale="ar" messages={arMessages}>
        <LocaleError error={secretErr} reset={resetAr} />
      </NextIntlClientProvider>,
    );

    expect(screen.getByText(arMessages.error.title)).toBeTruthy();
    expect(document.body.textContent).not.toContain('INTERNAL_SQL_ERROR_42501');
    fireEvent.click(screen.getByRole('button', { name: arMessages.common.retry }));
    expect(resetAr).toHaveBeenCalledTimes(1);

    cleanup();
    const resetEn = vi.fn();

    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <LocaleError error={secretErr} reset={resetEn} />
      </NextIntlClientProvider>,
    );

    expect(screen.getByText(enMessages.error.title)).toBeTruthy();
    expect(document.body.textContent).not.toContain('INTERNAL_SQL_ERROR_42501');
    fireEvent.click(screen.getByRole('button', { name: enMessages.common.retry }));
    expect(resetEn).toHaveBeenCalledTimes(1);
  });
});
