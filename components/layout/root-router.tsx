'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import { PageSkeleton } from '@/components/ui/skeleton-blocks';

/**
 * Smart local root router for `/[locale]`:
 * Routes to `/[locale]/onboarding` when local profile is missing or `onboarded_at === null`,
 * otherwise directly to `/[locale]/today`.
 */
export function RootRouter() {
  const router = useRouter();
  const { locale, state, loading } = useMirrorData();

  useEffect(() => {
    if (loading) return;
    if (!state?.profile?.onboarded_at) {
      router.replace(`/${locale}/onboarding`);
    } else {
      router.replace(`/${locale}/today`);
    }
  }, [loading, locale, router, state?.profile?.onboarded_at]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col justify-center px-4 py-8">
      <PageSkeleton />
    </main>
  );
}
