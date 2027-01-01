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
import {
  AuthSessionManager,
  createSupabaseAuthAdapter,
  type AuthSessionSnapshot,
} from '@/lib/auth/session-manager';
import { Calc } from '@/lib/calc';
import {
  goalsRepository,
  loadAppState,
  snapshotsRepository,
  type AppLocalState,
} from '@/lib/data/repositories';
import { detectDeviceTimezone } from '@/lib/data/timezones';
import { getMirrorDb, type MirrorDatabase } from '@/lib/db/schema';
import type { AppLocale } from '@/lib/i18n/routing';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

export const FIRST_LOG_NOTICE_META_KEY = 'first_log_notice_shown';
export const UNDO_DURATION_SECONDS = 10;

export interface UndoState {
  id: number;
  message: string;
  secondsLeft: number;
  onUndo: () => Promise<void>;
}

export interface MirrorAuthActions extends AuthSessionSnapshot {
  sendMagicLink: (
    email: string,
    redirectTo: string,
  ) => Promise<{
    ok: boolean;
    reason: 'sent' | 'unconfigured' | 'offline' | 'error';
  }>;
  signOut: () => Promise<void>;
}

export interface MirrorDataContextValue {
  db: MirrorDatabase;
  locale: AppLocale;
  state: AppLocalState | null;
  loading: boolean;
  error: boolean;
  isOffline: boolean;
  auth: MirrorAuthActions;
  isSettingsOpen: boolean;
  openSettings: () => void;
  closeSettings: () => void;
  refresh: () => Promise<AppLocalState | null>;
  undoState: UndoState | null;
  showUndo: (message: string, onUndo: () => Promise<void>) => void;
  triggerUndo: () => Promise<void>;
  dismissUndo: () => void;
  autoResumedGoalNames: string[];
  dismissAutoResumed: () => void;
  showFirstLogNotice: boolean;
  notifyFirstLogRecorded: () => Promise<void>;
  dismissFirstLogNotice: () => Promise<void>;
  switchLocale: (nextLocale: AppLocale) => Promise<void>;
  checkGoalCompletions: () => Promise<void>;
}

const MirrorDataContext = createContext<MirrorDataContextValue | null>(null);

function subscribeOnlineStatus(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

function getOfflineSnapshot(): boolean {
  return typeof navigator !== 'undefined' ? !navigator.onLine : false;
}

function getServerOfflineSnapshot(): boolean {
  return false;
}

export function MirrorDataProvider({
  locale,
  children,
}: {
  locale: AppLocale;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const db = useMemo(() => getMirrorDb(), []);
  const sessionManager = useMemo(() => {
    const supabase = getSupabaseBrowserClient();
    const adapter = supabase ? createSupabaseAuthAdapter(supabase) : null;
    return new AuthSessionManager({ adapter });
  }, []);

  const [authSnapshot, setAuthSnapshot] = useState<AuthSessionSnapshot>(() =>
    sessionManager.getSnapshot(),
  );
  const [state, setState] = useState<AppLocalState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const isOffline = useSyncExternalStore(
    subscribeOnlineStatus,
    getOfflineSnapshot,
    getServerOfflineSnapshot,
  );
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [undoState, setUndoState] = useState<UndoState | null>(null);
  const [autoResumedGoalNames, setAutoResumedGoalNames] = useState<string[]>(
    [],
  );
  const [showFirstLogNotice, setShowFirstLogNotice] = useState(false);

  const undoCounterRef = useRef(0);
  const undoTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoResumeCheckedRef = useRef(false);

  const clearUndoTimer = useCallback(() => {
    if (undoTimerRef.current !== null) {
      clearInterval(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  }, []);

  const refresh = useCallback(async (): Promise<AppLocalState | null> => {
    try {
      const next = await loadAppState(db);
      setState(next);
      setError(false);
      setLoading(false);
      return next;
    } catch {
      setError(true);
      setLoading(false);
      return null;
    }
  }, [db]);

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        const loaded = await loadAppState(db);
        if (!active) return;

        if (!autoResumeCheckedRef.current) {
          autoResumeCheckedRef.current = true;
          const resumed = await goalsRepository.autoResumeExpiredPausedGoals(
            db,
            loaded.ctx.today,
            { timezone: loaded.ctx.timezone },
          );
          if (!active) return;
          if (resumed.length > 0) {
            setAutoResumedGoalNames(resumed.map((g) => g.name));
            const reloaded = await loadAppState(db);
            if (!active) return;
            setState(reloaded);
            setError(false);
            setLoading(false);
            return;
          }
        }

        setState(loaded);
        setError(false);
        setLoading(false);
      } catch {
        if (!active) return;
        setError(true);
        setLoading(false);
      }
    }

    void bootstrap();

    return () => {
      active = false;
    };
  }, [db]);

  useEffect(() => {
    const unsubscribe = sessionManager.subscribe((snap) => {
      setAuthSnapshot(snap);
    });
    void sessionManager.start();
    return () => {
      unsubscribe();
      sessionManager.destroy();
    };
  }, [sessionManager]);

  useEffect(() => {
    return () => {
      clearUndoTimer();
    };
  }, [clearUndoTimer]);

  const dismissUndo = useCallback(() => {
    clearUndoTimer();
    setUndoState(null);
  }, [clearUndoTimer]);

  const showUndo = useCallback(
    (message: string, onUndo: () => Promise<void>) => {
      clearUndoTimer();
      undoCounterRef.current += 1;
      const nextId = undoCounterRef.current;

      setUndoState({
        id: nextId,
        message,
        secondsLeft: UNDO_DURATION_SECONDS,
        onUndo,
      });

      undoTimerRef.current = setInterval(() => {
        setUndoState((prev) => {
          if (!prev || prev.id !== nextId) return prev;
          if (prev.secondsLeft <= 1) {
            clearUndoTimer();
            return null;
          }
          return { ...prev, secondsLeft: prev.secondsLeft - 1 };
        });
      }, 1000);
    },
    [clearUndoTimer],
  );

  const triggerUndo = useCallback(async () => {
    const current = undoState;
    if (!current) return;
    clearUndoTimer();
    setUndoState(null);
    await current.onUndo();
    await refresh();
  }, [undoState, clearUndoTimer, refresh]);

  const notifyFirstLogRecorded = useCallback(async () => {
    const alreadyShown = await snapshotsRepository.getMeta(
      db,
      FIRST_LOG_NOTICE_META_KEY,
    );
    if (alreadyShown === '1') return;
    setShowFirstLogNotice(true);
    await snapshotsRepository.setMeta(db, FIRST_LOG_NOTICE_META_KEY, '1');
  }, [db]);

  const dismissFirstLogNotice = useCallback(async () => {
    setShowFirstLogNotice(false);
    await snapshotsRepository.setMeta(db, FIRST_LOG_NOTICE_META_KEY, '1');
  }, [db]);

  const checkGoalCompletions = useCallback(async () => {
    const loaded = await loadAppState(db);
    for (const goal of loaded.ctx.goals) {
      if (goal.deleted_at !== null || goal.status !== 'active') continue;
      const ratio = Calc.ratio.detail(loaded.ctx, goal);
      if (ratio.isCompleted && ratio.pct !== null) {
        await goalsRepository.ensureCompletionRecorded(
          db,
          goal.id,
          loaded.ctx.today,
          ratio.pct,
          { timezone: loaded.ctx.timezone },
        );
      }
    }
  }, [db]);

  const switchLocale = useCallback(
    async (nextLocale: AppLocale) => {
      const tz = state?.profile?.timezone ?? detectDeviceTimezone();
      await snapshotsRepository.ensureProfile(db, {
        locale: nextLocale,
        timezone: tz,
      });
      await refresh();
      const stripped = pathname.replace(/^\/(ar|en)(?=\/|$)/, '');
      const target = `/${nextLocale}${stripped || '/today'}`;
      router.push(target);
    },
    [db, pathname, refresh, router, state?.profile?.timezone],
  );

  const auth = useMemo<MirrorAuthActions>(
    () => ({
      ...authSnapshot,
      sendMagicLink: (email: string, redirectTo: string) =>
        sessionManager.sendMagicLink(email, redirectTo),
      signOut: () => sessionManager.signOut(),
    }),
    [authSnapshot, sessionManager],
  );

  const value = useMemo<MirrorDataContextValue>(
    () => ({
      db,
      locale,
      state,
      loading,
      error,
      isOffline,
      auth,
      isSettingsOpen,
      openSettings: () => setIsSettingsOpen(true),
      closeSettings: () => setIsSettingsOpen(false),
      refresh,
      undoState,
      showUndo,
      triggerUndo,
      dismissUndo,
      autoResumedGoalNames,
      dismissAutoResumed: () => setAutoResumedGoalNames([]),
      showFirstLogNotice,
      notifyFirstLogRecorded,
      dismissFirstLogNotice,
      switchLocale,
      checkGoalCompletions,
    }),
    [
      db,
      locale,
      state,
      loading,
      error,
      isOffline,
      auth,
      isSettingsOpen,
      refresh,
      undoState,
      showUndo,
      triggerUndo,
      dismissUndo,
      autoResumedGoalNames,
      showFirstLogNotice,
      notifyFirstLogRecorded,
      dismissFirstLogNotice,
      switchLocale,
      checkGoalCompletions,
    ],
  );

  return (
    <MirrorDataContext.Provider value={value}>
      {children}
    </MirrorDataContext.Provider>
  );
}

export function useMirrorData(): MirrorDataContextValue {
  const ctx = useContext(MirrorDataContext);
  if (!ctx) {
    throw new Error('useMirrorData must be used inside MirrorDataProvider');
  }
  return ctx;
}
