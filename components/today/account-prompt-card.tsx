'use client';

import Link from 'next/link';
import { Sparkles } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { AppLocale } from '@/lib/i18n/routing';

export interface AccountPromptCardProps {
  locale: AppLocale;
  onLater: () => void;
}

/**
 * Non-blocking gentle account card rendered below Today's actions after the first log (§6 Step 5).
 * Two calm actions only: "Create an account" and "Later" (never blocks any feature).
 */
export function AccountPromptCard({
  locale,
  onLater,
}: AccountPromptCardProps) {
  const tAuth = useTranslations('auth');

  return (
    <section data-testid="account-prompt-card">
      <Card className="p-5">
        <div className="flex min-w-0 items-start gap-3">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--acc-soft)] text-[var(--acc-text)]">
            <Sparkles size={18} strokeWidth={1.75} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="min-w-0 break-words text-sm leading-relaxed text-[var(--txt)]">
              {tAuth('postFirstLogBody')}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <Link
                href={`/${locale}/auth`}
                data-testid="account-prompt-create"
                className={buttonVariants({ variant: 'primary', size: 'sm' })}
              >
                {tAuth('createAccountBtn')}
              </Link>
              <Button
                variant="secondary"
                size="sm"
                onClick={onLater}
                data-testid="account-prompt-later"
              >
                {tAuth('laterBtn')}
              </Button>
            </div>
          </div>
        </div>
      </Card>
    </section>
  );
}
