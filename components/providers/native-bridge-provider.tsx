'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import type { AppLocale } from '@/lib/i18n/routing';
import {
  closeTopBackOverlay,
  EXIT_DOUBLE_PRESS_WINDOW_MS,
  resolveHardwareBackAction,
} from '@/lib/platform/back-handler';
import { parseMirrorAuthDeepLink } from '@/lib/platform/deep-link';
import { attachKeyboardListeners } from '@/lib/platform/keyboard';
import { isNativeAndroid } from '@/lib/platform/runtime';

/**
 * Native Android Capacitor bridge mounted once inside `app/[locale]/layout.tsx`.
 * Strict no-op on Web/SSR so browser/PWA behavior and visuals remain untouched.
 */
export function NativeBridgeProvider({ locale }: { locale: AppLocale }) {
  const router = useRouter();
  const pathname = usePathname();
  const tCommon = useTranslations('common');
  const { onAppResume } = useMirrorData();

  const [showExitToast, setShowExitToast] = useState(false);

  const localeRef = useRef<AppLocale>(locale);
  const pathnameRef = useRef<string>(pathname);
  const routerRef = useRef(router);
  const onAppResumeRef = useRef(onAppResume);
  const lastExitPressMsRef = useRef<number | null>(null);
  const exitToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    localeRef.current = locale;
  }, [locale]);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    routerRef.current = router;
  }, [router]);

  useEffect(() => {
    onAppResumeRef.current = onAppResume;
  }, [onAppResume]);

  useEffect(() => {
    if (!isNativeAndroid()) return;

    let disposed = false;
    const removers: Array<() => Promise<void> | void> = [];

    const clearExitPrompt = () => {
      lastExitPressMsRef.current = null;
      if (exitToastTimerRef.current !== null) {
        clearTimeout(exitToastTimerRef.current);
        exitToastTimerRef.current = null;
      }
      setShowExitToast(false);
    };

    async function setupNativeBridge() {
      // Hide splash cleanly once React hydration completes
      void import('@capacitor/splash-screen')
        .then(({ SplashScreen }) => SplashScreen.hide())
        .catch(() => {});

      const detachKeyboard = await attachKeyboardListeners();
      if (disposed) {
        detachKeyboard();
        return;
      }
      removers.push(detachKeyboard);

      try {
        const [{ App }, { Browser }] = await Promise.all([
          import('@capacitor/app'),
          import('@capacitor/browser'),
        ]);
        if (disposed) return;

        const urlHandle = await App.addListener(
          'appUrlOpen',
          async ({ url }) => {
            const parsed = parseMirrorAuthDeepLink(url, localeRef.current);
            if (!parsed.valid || !parsed.code) return;

            await Browser.close().catch(() => {});
            const callbackHref = `/${parsed.locale}/auth/callback?code=${encodeURIComponent(
              parsed.code,
            )}&next=${encodeURIComponent(parsed.safeNext)}`;
            routerRef.current.replace(callbackHref);
          },
        );
        removers.push(() => urlHandle.remove());

        const backHandle = await App.addListener(
          'backButton',
          ({ canGoBack }) => {
            const nowMs = Date.now();
            const result = resolveHardwareBackAction({
              pathname: pathnameRef.current,
              locale: localeRef.current,
              nowMs,
              lastExitPressMs: lastExitPressMsRef.current,
              canGoBack,
            });

            if (result.action === 'close_overlay') {
              clearExitPrompt();
              closeTopBackOverlay();
              return;
            }

            if (result.action === 'navigate_back') {
              clearExitPrompt();
              if (canGoBack) {
                routerRef.current.back();
              } else {
                routerRef.current.replace(result.fallbackRoute);
              }
              return;
            }

            if (result.action === 'navigate_today') {
              clearExitPrompt();
              routerRef.current.replace(result.targetRoute);
              return;
            }

            if (result.action === 'prompt_exit') {
              lastExitPressMsRef.current = result.nextLastExitPressMs;
              setShowExitToast(true);
              if (exitToastTimerRef.current !== null) {
                clearTimeout(exitToastTimerRef.current);
              }
              exitToastTimerRef.current = setTimeout(() => {
                exitToastTimerRef.current = null;
                lastExitPressMsRef.current = null;
                setShowExitToast(false);
              }, EXIT_DOUBLE_PRESS_WINDOW_MS);
              return;
            }

            if (result.action === 'exit_app') {
              clearExitPrompt();
              void App.exitApp();
            }
          },
        );
        removers.push(() => backHandle.remove());

        const stateHandle = await App.addListener(
          'appStateChange',
          ({ isActive }) => {
            if (!isActive) return;
            void onAppResumeRef.current();
          },
        );
        removers.push(() => stateHandle.remove());
      } catch {
        // Ignore gracefully if native plugin bridge is unavailable
      }
    }

    void setupNativeBridge();

    return () => {
      disposed = true;
      clearExitPrompt();
      for (const remove of removers) {
        try {
          void remove();
        } catch {
          // Ignore teardown errors
        }
      }
    };
  }, []);

  if (!showExitToast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="exit-prompt-toast"
      style={{
        bottom: 'calc(max(var(--safe-bottom), 8px) + 72px)',
      }}
      className="pointer-events-none fixed inset-x-4 z-50 mx-auto flex max-w-xs justify-center"
    >
      <div className="card-surface rounded-full border-[var(--line-strong)] bg-[var(--card2)] px-4 py-2 text-center text-xs font-medium text-[var(--txt)] shadow-[var(--shadow-elevated)]">
        {tCommon('pressBackAgainToExit')}
      </div>
    </div>
  );
}
