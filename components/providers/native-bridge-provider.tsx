'use client';

import { usePathname, useRouter } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useTranslations } from 'next-intl';
import { useMirrorData } from '@/components/providers/mirror-data-provider';
import type { AppLocale } from '@/lib/i18n/routing';
import type {
  NativeOtaContextValue,
  NativeOtaState,
  OtaActiveTaskGuards,
  OtaApplyResult,
} from '@/lib/native/ota-types';
import {
  applyPendingOta,
  canApplyOtaNow,
  checkAndDownloadOta,
  getOtaBusyFlags,
  notifyOtaAppReady,
  readLastOtaCheckMs,
  setOtaBusyFlag,
  subscribeOtaBusyFlags,
} from '@/lib/native/ota-updater';
import {
  closeTopBackOverlay,
  EXIT_DOUBLE_PRESS_WINDOW_MS,
  resolveHardwareBackAction,
} from '@/lib/platform/back-handler';
import { parseMirrorAuthDeepLink } from '@/lib/platform/deep-link';
import { attachKeyboardListeners } from '@/lib/platform/keyboard';
import { isNativeAndroid } from '@/lib/platform/runtime';

export { setOtaBusyFlag };

const NOOP_SUBSCRIBE = () => () => {};
const SERVER_FALSE = () => false;

const INERT_GUARDS: OtaActiveTaskGuards = {
  hasActiveTimer: false,
  isSyncing: false,
  isImporting: false,
  isRunningRestoreDrill: false,
};

const UNSUPPORTED_OTA_CONTEXT: NativeOtaContextValue = {
  ota: { status: 'unsupported' },
  canApplyNow: false,
  activeTaskGuards: INERT_GUARDS,
  checkForUpdates: async () => undefined,
  applyPendingUpdate: async () => ({ applied: false, reason: 'unsupported' }),
  setBusyFlag: () => undefined,
};

const NativeOtaContext = createContext<NativeOtaContextValue>(
  UNSUPPORTED_OTA_CONTEXT,
);

/**
 * Exposes self-hosted OTA state & controls.
 * On Web/SSR it returns an inert `{ status: 'unsupported' }` value with zero network calls.
 */
export function useNativeOta(): NativeOtaContextValue {
  return useContext(NativeOtaContext);
}

/**
 * Native Android Capacitor bridge wrapping locale children inside `app/[locale]/layout.tsx`.
 * Strict no-op on Web/SSR so browser/PWA behavior and visuals remain untouched.
 */
export function NativeBridgeProvider({
  locale,
  children,
}: {
  locale: AppLocale;
  children?: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const tCommon = useTranslations('common');
  const { onAppResume, activeTimer, sync } = useMirrorData();

  const isNative = useSyncExternalStore(
    NOOP_SUBSCRIBE,
    isNativeAndroid,
    SERVER_FALSE,
  );
  const isImporting = useSyncExternalStore(
    subscribeOtaBusyFlags,
    () => getOtaBusyFlags().isImporting,
    SERVER_FALSE,
  );
  const isRunningRestoreDrill = useSyncExternalStore(
    subscribeOtaBusyFlags,
    () => getOtaBusyFlags().isRunningRestoreDrill,
    SERVER_FALSE,
  );

  const [showExitToast, setShowExitToast] = useState(false);
  const [otaState, setOtaState] = useState<NativeOtaState | null>(null);

  const localeRef = useRef<AppLocale>(locale);
  const pathnameRef = useRef<string>(pathname);
  const routerRef = useRef(router);
  const onAppResumeRef = useRef(onAppResume);
  const lastExitPressMsRef = useRef<number | null>(null);
  const exitToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const otaCheckInFlightRef = useRef(false);
  const otaStateRef = useRef<NativeOtaState | null>(null);

  const activeTaskGuards: OtaActiveTaskGuards = useMemo(
    () => ({
      hasActiveTimer: activeTimer !== null,
      isSyncing: sync.status.state === 'syncing',
      isImporting,
      isRunningRestoreDrill,
    }),
    [activeTimer, sync.status.state, isImporting, isRunningRestoreDrill],
  );
  const activeTaskGuardsRef = useRef<OtaActiveTaskGuards>(activeTaskGuards);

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
    activeTaskGuardsRef.current = activeTaskGuards;
  }, [activeTaskGuards]);

  useEffect(() => {
    otaStateRef.current = otaState;
  }, [otaState]);

  const checkForUpdates = useCallback(async (force = false) => {
    if (!isNativeAndroid()) return;
    if (otaCheckInFlightRef.current) return;

    otaCheckInFlightRef.current = true;
    const prevState = otaStateRef.current;
    const hadReadyBundle = prevState?.status === 'ready_to_apply';

    if (force) {
      setOtaState({
        status: 'checking',
        lastCheckedAtMs: readLastOtaCheckMs(),
      });
    }

    try {
      const result = await checkAndDownloadOta({ force });
      const lastCheckedAtMs = readLastOtaCheckMs();

      if (result.status === 'unsupported') {
        return;
      }

      if (result.status === 'cooldown') {
        if (force && prevState) {
          setOtaState(prevState);
        }
        return;
      }

      if (result.status === 'ready_to_apply') {
        setOtaState({
          status: 'ready_to_apply',
          version: result.version,
          bundleId: result.bundleId,
          lastCheckedAtMs,
        });
        return;
      }

      if (result.status === 'native_apk_required') {
        setOtaState({
          status: 'native_apk_required',
          version: result.version,
          minNativeVersion: result.minNativeVersion,
          apkUrl: result.apkUrl,
          lastCheckedAtMs,
        });
        return;
      }

      if (result.status === 'up_to_date') {
        setOtaState({
          status: 'up_to_date',
          currentVersion: result.currentVersion,
          lastCheckedAtMs,
        });
        return;
      }

      if (result.status === 'offline') {
        if (hadReadyBundle && prevState) {
          setOtaState(prevState);
          return;
        }
        setOtaState({
          status: 'offline',
          lastCheckedAtMs,
        });
        return;
      }

      if (hadReadyBundle && prevState) {
        setOtaState(prevState);
        return;
      }
      setOtaState({
        status: 'error',
        reason: result.reason,
        lastCheckedAtMs,
      });
    } finally {
      otaCheckInFlightRef.current = false;
    }
  }, []);

  const checkForUpdatesRef = useRef(checkForUpdates);
  useEffect(() => {
    checkForUpdatesRef.current = checkForUpdates;
  }, [checkForUpdates]);

  const applyPendingUpdate = useCallback(async (): Promise<OtaApplyResult> => {
    const current = otaStateRef.current;
    if (!current || current.status !== 'ready_to_apply') {
      return { applied: false, reason: 'missing_bundle' };
    }
    return applyPendingOta(current.bundleId, activeTaskGuardsRef.current);
  }, []);

  useEffect(() => {
    if (!isNative) return;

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
      // Immediately signal healthy boot so CapacitorUpdater Auto-Rollback stays armed
      void notifyOtaAppReady();

      // Hide splash cleanly once React hydration completes
      void import('@capacitor/splash-screen')
        .then(({ SplashScreen }) => SplashScreen.hide())
        .catch(() => {});

      // Non-blocking background OTA check honoring the 6-hour cooldown & offline skip
      void checkForUpdatesRef.current(false);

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
        if (disposed) {
          void urlHandle.remove();
          return;
        }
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
        if (disposed) {
          void backHandle.remove();
          return;
        }
        removers.push(() => backHandle.remove());

        const stateHandle = await App.addListener(
          'appStateChange',
          ({ isActive }) => {
            if (!isActive) return;
            void onAppResumeRef.current();
            void checkForUpdatesRef.current(false);
          },
        );
        if (disposed) {
          void stateHandle.remove();
          return;
        }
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
  }, [isNative]);

  const effectiveOta: NativeOtaState = useMemo(() => {
    if (!isNative) return { status: 'unsupported' };
    return otaState ?? { status: 'idle', lastCheckedAtMs: null };
  }, [isNative, otaState]);

  const canApplyNow = canApplyOtaNow(activeTaskGuards);

  const contextValue = useMemo<NativeOtaContextValue>(
    () =>
      isNative
        ? {
            ota: effectiveOta,
            canApplyNow,
            activeTaskGuards,
            checkForUpdates,
            applyPendingUpdate,
            setBusyFlag: setOtaBusyFlag,
          }
        : UNSUPPORTED_OTA_CONTEXT,
    [
      isNative,
      effectiveOta,
      canApplyNow,
      activeTaskGuards,
      checkForUpdates,
      applyPendingUpdate,
    ],
  );

  return (
    <NativeOtaContext.Provider value={contextValue}>
      {children}
      {showExitToast ? (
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
      ) : null}
    </NativeOtaContext.Provider>
  );
}
