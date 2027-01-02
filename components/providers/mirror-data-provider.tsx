'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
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
import { ensureClosedWeekSnapshots } from '@/lib/data/frozen-snapshots';
import {
  actionsRepository,
  getActiveUserId,
  goalsRepository,
  loadAppState,
  snapshotsRepository,
  timerSessionsRepository,
  type AppLocalState,
} from '@/lib/data/repositories';
import {
  classifyTimerDuration,
  computeElapsedSeconds,
  formatClockDuration,
  isTimerEligibleAction,
  type TimerDurationClass,
} from '@/lib/data/timer-helpers';
import { convertCanonicalToUserDisplay } from '@/lib/data/view-models';
import { formatQuantityWithUnit } from '@/lib/i18n/format';
import type { ActionRow, TimerSessionRow } from '@/lib/supabase/types';
import { detectDeviceTimezone } from '@/lib/data/timezones';
import {
  uploadLocalDataToCloud,
  type CloudUploadStage,
} from '@/lib/db/cloud-upload';
import {
  DISMISSED_CONFLICTS_META_KEY,
  parseDismissedConflictIds,
  serializeDismissedConflictIds,
} from '@/lib/db/conflicts';
import { getMirrorDb, type MirrorDatabase } from '@/lib/db/schema';
import {
  MirrorSyncEngine,
  type SyncStatusSummary,
} from '@/lib/db/sync';
import {
  createSupabaseSyncTransport,
  type SyncTransport,
} from '@/lib/db/sync-transport';
import type { AppLocale } from '@/lib/i18n/routing';
import { triggerMediumHaptic } from '@/lib/platform/haptics';
import { buildLocaleSwitchHref } from '@/lib/platform/routes';
import { isNativeAndroid } from '@/lib/platform/runtime';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

export const FIRST_LOG_NOTICE_META_KEY = 'first_log_notice_shown';
export const UNDO_DURATION_SECONDS = 10;
const SYNC_DEBOUNCE_MS = 2000;
const SYNC_INTERVAL_MS = 300_000;

const INITIAL_LOCAL_SYNC_STATUS: SyncStatusSummary = {
  state: 'local_only',
  pendingCount: 0,
  failedCount: 0,
  lastSyncedAt: null,
  lastError: null,
};

export interface UndoState {
  id: number;
  message: string;
  secondsLeft: number;
  onUndo: () => Promise<void>;
}

export type TimerDialogState =
  | {
      kind: 'switch_confirm';
      currentSession: TimerSessionRow;
      nextAction: ActionRow;
    }
  | {
      kind: 'stop_review';
      session: TimerSessionRow;
      classification: Exclude<TimerDurationClass, 'normal'>;
      elapsedSeconds: number;
      trigger: 'recovery' | 'stop';
      pendingNextAction?: ActionRow;
    };

export interface MirrorAuthActions extends AuthSessionSnapshot {
  sendMagicLink: (
    email: string,
    redirectTo: string,
  ) => Promise<{
    ok: boolean;
    reason: 'sent' | 'unconfigured' | 'offline' | 'rate_limited' | 'error';
  }>;
  updateEmail: (
    newEmail: string,
    emailRedirectTo?: string,
  ) => Promise<{
    ok: boolean;
    reason:
      | 'sent'
      | 'unconfigured'
      | 'offline'
      | 'unauthenticated'
      | 'rate_limited'
      | 'error';
  }>;
  signOut: () => Promise<void>;
}

export interface MirrorSyncActions {
  status: SyncStatusSummary;
  uploadStage: CloudUploadStage | null;
  uploadError: string | null;
  syncNow: () => Promise<void>;
  pullFullFromCloud: () => Promise<void>;
  retryCloudUpload: () => Promise<void>;
  dismissConflict: (conflictId: string) => Promise<void>;
  getTransport: () => SyncTransport | null;
}

export interface MirrorDataContextValue {
  db: MirrorDatabase;
  locale: AppLocale;
  state: AppLocalState | null;
  loading: boolean;
  error: boolean;
  isOffline: boolean;
  auth: MirrorAuthActions;
  sync: MirrorSyncActions;
  isSettingsOpen: boolean;
  openSettings: () => void;
  closeSettings: () => void;
  refresh: () => Promise<AppLocalState | null>;
  onAppResume: () => Promise<void>;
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
  activeTimer: TimerSessionRow | null;
  activeTimerAction: ActionRow | null;
  timerDialogState: TimerDialogState | null;
  startTimer: (action: ActionRow) => Promise<void>;
  stopTimer: (sessionId?: string) => Promise<void>;
  confirmStopTimer: (
    sessionId: string,
    seconds: number,
    note?: string | null,
  ) => Promise<void>;
  confirmSwitchTimer: () => Promise<void>;
  discardTimer: (sessionId: string) => Promise<void>;
  dismissTimerDialog: () => void;
  editTimerSession: (
    sessionId: string,
    newSeconds: number,
    action: ActionRow,
  ) => Promise<void>;
  deleteTimerSession: (sessionId: string) => Promise<void>;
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
  const tUndo = useTranslations('undo');
  const db = useMemo(() => getMirrorDb(), []);
  const sessionManager = useMemo(() => {
    const supabase = getSupabaseBrowserClient();
    const adapter = supabase ? createSupabaseAuthAdapter(supabase) : null;
    return new AuthSessionManager({ adapter });
  }, []);

  const [authSnapshot, setAuthSnapshot] = useState<AuthSessionSnapshot>(() =>
    sessionManager.getSnapshot(),
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatusSummary>(
    INITIAL_LOCAL_SYNC_STATUS,
  );
  const [uploadStage, setUploadStage] = useState<CloudUploadStage | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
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
  const [timerDialogState, setTimerDialogState] =
    useState<TimerDialogState | null>(null);

  const undoCounterRef = useRef(0);
  const undoTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoResumeCheckedRef = useRef(false);
  const checkedRecoveryIdsRef = useRef<Set<string>>(new Set());
  const frozenWeeksCheckedForRef = useRef<string | null>(null);
  const sessionStartRef = useRef<Promise<AuthSessionSnapshot> | null>(null);
  const syncEngineRef = useRef<MirrorSyncEngine | null>(null);
  const transportRef = useRef<SyncTransport | null>(null);
  const debounceSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  const clearUndoTimer = useCallback(() => {
    if (undoTimerRef.current !== null) {
      clearInterval(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  }, []);

  const maybeOpenRecoveryDialog = useCallback((loaded: AppLocalState) => {
    const running = [...loaded.timerSessions]
      .filter((s) => s.status === 'running')
      .sort((a, b) => b.started_at.localeCompare(a.started_at))[0];
    if (!running) return;
    if (checkedRecoveryIdsRef.current.has(running.id)) return;
    const elapsed = computeElapsedSeconds(running.started_at, Date.now());
    const classification = classifyTimerDuration(elapsed);
    if (classification === 'normal') return;
    checkedRecoveryIdsRef.current.add(running.id);
    setTimerDialogState({
      kind: 'stop_review',
      session: running,
      classification,
      elapsedSeconds: elapsed,
      trigger: 'recovery',
    });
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
    const unsubscribe = sessionManager.subscribe((snap) => {
      setAuthSnapshot(snap);
    });
    sessionStartRef.current = sessionManager.start();
    return () => {
      unsubscribe();
      sessionManager.destroy();
    };
  }, [sessionManager]);

  const freezeClosedWeeksForToday = useCallback(
    async (
      target: AppLocalState,
      userId: string = target.activeUserId,
    ): Promise<boolean> => {
      const todayLocal = Calc.date.localDateInTimezone(
        new Date(),
        target.ctx.timezone,
      );
      const key = `${userId}:${todayLocal}`;
      if (frozenWeeksCheckedForRef.current === key) {
        return false;
      }
      const prevKey = frozenWeeksCheckedForRef.current;
      frozenWeeksCheckedForRef.current = key;
      try {
        const freezeResult = await ensureClosedWeekSnapshots(db, target.ctx, {
          userId,
          timezone: target.ctx.timezone,
        });
        return freezeResult.frozenWeeks.length > 0;
      } catch (err) {
        if (frozenWeeksCheckedForRef.current === key) {
          frozenWeeksCheckedForRef.current = prevKey;
        }
        throw err;
      }
    },
    [db],
  );

  useEffect(() => {
    let active = true;

    async function freezeClosedWeeksIfNeeded(target: AppLocalState) {
      const didFreeze = await freezeClosedWeeksForToday(target);
      if (!active) return target;
      if (didFreeze) {
        return loadAppState(db);
      }
      return target;
    }

    async function bootstrap() {
      try {
        const loaded = await loadAppState(db);
        if (!active) return;

        let current = loaded;
        let shouldReload = false;

        if (!autoResumeCheckedRef.current) {
          autoResumeCheckedRef.current = true;
          const resumed = await goalsRepository.autoResumeExpiredPausedGoals(
            db,
            current.ctx.today,
            { timezone: current.ctx.timezone },
          );
          if (!active) return;
          if (resumed.length > 0) {
            setAutoResumedGoalNames(resumed.map((g) => g.name));
            shouldReload = true;
          }
          const resumedActions =
            await actionsRepository.autoResumeExpiredPausedActions(
              db,
              current.ctx.today,
              { timezone: current.ctx.timezone },
            );
          if (!active) return;
          if (resumedActions.length > 0) {
            shouldReload = true;
          }
        }

        if (shouldReload) {
          current = await loadAppState(db);
          if (!active) return;
        }

        // Avoid racing local snapshot freezing ahead of initial cloud sync for authenticated online users
        const initialAuth = sessionManager.getSnapshot();
        const isOnlineNow =
          typeof navigator === 'undefined' ? true : navigator.onLine;

        if (!initialAuth.isConfigured || !isOnlineNow) {
          current = await freezeClosedWeeksIfNeeded(current);
          if (!active) return;
          setState(current);
          maybeOpenRecoveryDialog(current);
          setError(false);
          setLoading(false);
          return;
        }

        setState(current);
        maybeOpenRecoveryDialog(current);
        setError(false);
        setLoading(false);

        const resolvedAuth = sessionStartRef.current
          ? await sessionStartRef.current
          : sessionManager.getSnapshot();
        if (!active) return;
        if (resolvedAuth.status === 'anonymous') {
          const updated = await freezeClosedWeeksIfNeeded(current);
          if (!active) return;
          if (updated !== current) {
            setState(updated);
          }
        }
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
  }, [db, freezeClosedWeeksForToday, maybeOpenRecoveryDialog, sessionManager]);

  const authenticatedUserId =
    authSnapshot.status === 'authenticated' && authSnapshot.user
      ? authSnapshot.user.id
      : null;

  useEffect(() => {
    if (!authenticatedUserId) {
      syncEngineRef.current = null;
      transportRef.current = null;
      return;
    }

    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    let active = true;
    const transport = createSupabaseSyncTransport(supabase, authenticatedUserId);
    const engine = new MirrorSyncEngine({
      db,
      transport,
      userId: authenticatedUserId,
      authGuard: sessionManager,
      onStatusChange: (nextStatus) => {
        if (active) setSyncStatus(nextStatus);
      },
    });

    transportRef.current = transport;
    syncEngineRef.current = engine;

    const runSyncAndRefresh = async () => {
      if (!active) return;
      await engine.syncAll();
      if (active) {
        const refreshed = await refresh();
        if (refreshed) maybeOpenRecoveryDialog(refreshed);
      }
    };

    const scheduleDebouncedSync = () => {
      if (!active) return;
      if (debounceSyncTimerRef.current !== null) {
        clearTimeout(debounceSyncTimerRef.current);
      }
      debounceSyncTimerRef.current = setTimeout(() => {
        debounceSyncTimerRef.current = null;
        void runSyncAndRefresh();
      }, SYNC_DEBOUNCE_MS);
    };

    const onVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        void runSyncAndRefresh();
      }
    };

    const onOnline = () => {
      void runSyncAndRefresh();
    };

    const onOutboxCreating = () => {
      scheduleDebouncedSync();
    };

    // Trigger 1: initial open / initial atomic cloud upload on first sign-in
    const runPostSyncFrozenSnapshotCheck = async () => {
      if (!active) return;
      const fresh = await loadAppState(db);
      if (!active) return;
      const didFreeze = await freezeClosedWeeksForToday(
        fresh,
        authenticatedUserId,
      );
      if (!active) return;
      if (didFreeze) {
        await refresh();
      }
    };

    const initializeCloudSession = async () => {
      try {
        const currentActive = await getActiveUserId(db);
        if (!active) return;
        if (currentActive !== authenticatedUserId) {
          setUploadError(null);
          const result = await uploadLocalDataToCloud(
            db,
            transport,
            authenticatedUserId,
            {
              syncEngine: engine,
              onProgress: (stage) => {
                if (active) setUploadStage(stage);
              },
            },
          );
          if (!active) return;
          if (!result.ok) {
            setUploadError(result.error ?? 'upload_error');
          } else {
            setUploadStage(null);
            await refresh();
            await runPostSyncFrozenSnapshotCheck();
          }
        } else {
          await runSyncAndRefresh();
          await runPostSyncFrozenSnapshotCheck();
        }
      } catch {
        if (active) {
          setUploadError('upload_error');
        }
      }
    };

    void initializeCloudSession();

    // Trigger 2: visibilitychange (Web/PWA only — Native Android resumes via Capacitor appStateChange)
    const useDomVisibilitySync = !isNativeAndroid();
    if (useDomVisibilitySync) {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    // Trigger 3: online
    window.addEventListener('online', onOnline);
    // Trigger 4: 2-second debounced sync on local outbox writes
    db.outbox.hook('creating', onOutboxCreating);
    // Trigger 5: 5-minute periodic sync while tab stays visible
    const intervalId = setInterval(() => {
      if (
        document.visibilityState === 'visible' &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        void runSyncAndRefresh();
      }
    }, SYNC_INTERVAL_MS);

    return () => {
      active = false;
      if (debounceSyncTimerRef.current !== null) {
        clearTimeout(debounceSyncTimerRef.current);
        debounceSyncTimerRef.current = null;
      }
      if (useDomVisibilitySync) {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      window.removeEventListener('online', onOnline);
      db.outbox.hook('creating').unsubscribe(onOutboxCreating);
      clearInterval(intervalId);
      syncEngineRef.current = null;
      transportRef.current = null;
    };
  }, [
    authenticatedUserId,
    db,
    freezeClosedWeeksForToday,
    maybeOpenRecoveryDialog,
    refresh,
    sessionManager,
  ]);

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
      const target = buildLocaleSwitchHref(
        pathname,
        nextLocale,
        typeof window !== 'undefined' ? window.location.search : '',
      );
      router.push(target);
    },
    [db, pathname, refresh, router, state?.profile?.timezone],
  );

  const syncNow = useCallback(async () => {
    const engine = syncEngineRef.current;
    if (!engine) return;
    await engine.syncAll();
    await refresh();
  }, [refresh]);

  const pullFullFromCloud = useCallback(async () => {
    const engine = syncEngineRef.current;
    if (!engine) return;
    await engine.pullFullFromCloud();
    await refresh();
  }, [refresh]);

  const onAppResume = useCallback(async () => {
    try {
      let current = await loadAppState(db);
      const resumedGoals = await goalsRepository.autoResumeExpiredPausedGoals(
        db,
        current.ctx.today,
        { timezone: current.ctx.timezone },
      );
      const resumedActions =
        await actionsRepository.autoResumeExpiredPausedActions(
          db,
          current.ctx.today,
          { timezone: current.ctx.timezone },
        );
      if (resumedGoals.length > 0) {
        setAutoResumedGoalNames(resumedGoals.map((g) => g.name));
      }
      if (resumedGoals.length > 0 || resumedActions.length > 0) {
        current = await loadAppState(db);
      }

      setState(current);
      setError(false);
      setLoading(false);
      maybeOpenRecoveryDialog(current);

      const isOnlineNow =
        typeof navigator === 'undefined' ? true : navigator.onLine;
      const engine = syncEngineRef.current;

      if (isOnlineNow) {
        const snap = sessionManager.getSnapshot();
        if (snap.status === 'authenticated') {
          await sessionManager.ensureValidAccessToken();
        } else if (snap.isConfigured) {
          await sessionManager.start();
        }
        if (engine) {
          await engine.syncAll();
          const syncedState = await refresh();
          if (syncedState) {
            current = syncedState;
            maybeOpenRecoveryDialog(syncedState);
          }
        }
      }

      // Freeze newly closed weeks if the local day rolled past midnight while app stayed alive
      const shouldFreezeOnResume =
        !isOnlineNow ||
        !sessionManager.getSnapshot().isConfigured ||
        sessionManager.getSnapshot().status === 'anonymous' ||
        Boolean(engine);
      if (shouldFreezeOnResume) {
        try {
          const didFreeze = await freezeClosedWeeksForToday(current);
          if (didFreeze) {
            const postFreezeState = await refresh();
            if (postFreezeState) maybeOpenRecoveryDialog(postFreezeState);
          }
        } catch {
          // Do not block resume on transient snapshot freeze failures
        }
      }
    } catch {
      // Keep existing local state intact on transient resume errors
    }
  }, [
    db,
    freezeClosedWeeksForToday,
    maybeOpenRecoveryDialog,
    refresh,
    sessionManager,
  ]);

  const retryCloudUpload = useCallback(async () => {
    const transport = transportRef.current;
    const engine = syncEngineRef.current;
    if (!transport || !authenticatedUserId) return;
    setUploadError(null);
    const result = await uploadLocalDataToCloud(
      db,
      transport,
      authenticatedUserId,
      {
        syncEngine: engine ?? undefined,
        onProgress: (stage) => setUploadStage(stage),
      },
    );
    if (!result.ok) {
      setUploadError(result.error ?? 'upload_error');
    } else {
      setUploadStage(null);
      await refresh();
    }
  }, [authenticatedUserId, db, refresh]);

  const dismissConflict = useCallback(
    async (conflictId: string) => {
      const raw = await snapshotsRepository.getMeta(
        db,
        DISMISSED_CONFLICTS_META_KEY,
      );
      const ids = parseDismissedConflictIds(raw ?? undefined);
      ids.add(conflictId);
      await snapshotsRepository.setMeta(
        db,
        DISMISSED_CONFLICTS_META_KEY,
        serializeDismissedConflictIds(ids),
      );
      await refresh();
    },
    [db, refresh],
  );

  const effectiveSyncStatus = useMemo<SyncStatusSummary>(() => {
    if (!authenticatedUserId) {
      return {
        ...INITIAL_LOCAL_SYNC_STATUS,
        pendingCount: state?.pendingOutboxCount ?? 0,
      };
    }
    return syncStatus;
  }, [authenticatedUserId, state?.pendingOutboxCount, syncStatus]);

  const sync = useMemo<MirrorSyncActions>(
    () => ({
      status: effectiveSyncStatus,
      uploadStage,
      uploadError,
      syncNow,
      pullFullFromCloud,
      retryCloudUpload,
      dismissConflict,
      getTransport: () => transportRef.current,
    }),
    [
      effectiveSyncStatus,
      uploadStage,
      uploadError,
      syncNow,
      pullFullFromCloud,
      retryCloudUpload,
      dismissConflict,
    ],
  );

  const auth = useMemo<MirrorAuthActions>(
    () => ({
      ...authSnapshot,
      sendMagicLink: (email: string, redirectTo: string) =>
        sessionManager.sendMagicLink(email, redirectTo),
      updateEmail: (newEmail: string, emailRedirectTo?: string) =>
        sessionManager.updateEmail(newEmail, emailRedirectTo),
      signOut: async () => {
        await sessionManager.signOut();
        setUploadStage(null);
        setUploadError(null);
        setSyncStatus(INITIAL_LOCAL_SYNC_STATUS);
      },
    }),
    [authSnapshot, sessionManager],
  );

  const activeTimer = useMemo<TimerSessionRow | null>(() => {
    const sessions = state?.timerSessions;
    if (!sessions || sessions.length === 0) return null;
    const running = sessions
      .filter((s) => s.status === 'running')
      .sort((a, b) => b.started_at.localeCompare(a.started_at));
    return running[0] ?? null;
  }, [state?.timerSessions]);

  const activeTimerAction = useMemo<ActionRow | null>(() => {
    if (!activeTimer || !state) return null;
    return (
      state.ctx.actions.find((a) => a.id === activeTimer.action_id) ?? null
    );
  }, [activeTimer, state]);

  const startTimer = useCallback(
    async (action: ActionRow) => {
      if (!state || !isTimerEligibleAction(action)) return;
      if (activeTimer) {
        if (activeTimer.action_id === action.id) return;
        setTimerDialogState({
          kind: 'switch_confirm',
          currentSession: activeTimer,
          nextAction: action,
        });
        return;
      }
      await timerSessionsRepository.start(
        db,
        { action_id: action.id, log_date: state.ctx.today },
        { timezone: state.ctx.timezone },
      );
      void triggerMediumHaptic();
      await refresh();
    },
    [activeTimer, db, refresh, state],
  );

  const finalizeTimerStop = useCallback(
    async (
      session: TimerSessionRow,
      seconds: number,
      note?: string | null,
      nextAction?: ActionRow,
    ) => {
      const tz = state?.ctx.timezone ?? detectDeviceTimezone();
      const completed = await timerSessionsRepository.completeWithLog(
        db,
        session.id,
        { seconds, note },
        { timezone: tz },
      );
      setTimerDialogState(null);

      if (completed) {
        await notifyFirstLogRecorded();
        await checkGoalCompletions();
      }

      if (nextAction && state && isTimerEligibleAction(nextAction)) {
        await timerSessionsRepository.start(
          db,
          { action_id: nextAction.id, log_date: state.ctx.today },
          { timezone: tz },
        );
      }

      await refresh();

      if (completed) {
        showUndo(
          tUndo('sessionSaved', { duration: formatClockDuration(seconds) }),
          async () => {
            await timerSessionsRepository.discardWithVoid(
              db,
              completed.session.id,
              { timezone: tz },
            );
          },
        );
      }
    },
    [
      checkGoalCompletions,
      db,
      notifyFirstLogRecorded,
      refresh,
      showUndo,
      state,
      tUndo,
    ],
  );

  const stopTimer = useCallback(
    async (sessionId?: string) => {
      const target = sessionId
        ? (state?.timerSessions.find((s) => s.id === sessionId) ?? null)
        : activeTimer;
      if (!target || target.status !== 'running') return;
      void triggerMediumHaptic();
      const elapsed = computeElapsedSeconds(target.started_at, Date.now());
      const classification = classifyTimerDuration(elapsed);
      if (classification !== 'normal') {
        setTimerDialogState({
          kind: 'stop_review',
          session: target,
          classification,
          elapsedSeconds: elapsed,
          trigger: 'stop',
        });
        return;
      }
      await finalizeTimerStop(target, elapsed);
    },
    [activeTimer, finalizeTimerStop, state?.timerSessions],
  );

  const confirmStopTimer = useCallback(
    async (sessionId: string, seconds: number, note?: string | null) => {
      const currentDialog = timerDialogState;
      const session =
        (currentDialog?.kind === 'stop_review' &&
        currentDialog.session.id === sessionId
          ? currentDialog.session
          : state?.timerSessions.find((s) => s.id === sessionId)) ?? null;
      if (!session) {
        setTimerDialogState(null);
        return;
      }
      const nextAction =
        currentDialog?.kind === 'stop_review'
          ? currentDialog.pendingNextAction
          : undefined;
      await finalizeTimerStop(session, seconds, note, nextAction);
    },
    [finalizeTimerStop, state?.timerSessions, timerDialogState],
  );

  const confirmSwitchTimer = useCallback(async () => {
    if (!timerDialogState || timerDialogState.kind !== 'switch_confirm') return;
    const { currentSession, nextAction } = timerDialogState;
    const elapsed = computeElapsedSeconds(currentSession.started_at, Date.now());
    const classification = classifyTimerDuration(elapsed);
    if (classification !== 'normal') {
      setTimerDialogState({
        kind: 'stop_review',
        session: currentSession,
        classification,
        elapsedSeconds: elapsed,
        trigger: 'stop',
        pendingNextAction: nextAction,
      });
      return;
    }
    await finalizeTimerStop(currentSession, elapsed, null, nextAction);
  }, [finalizeTimerStop, timerDialogState]);

  const discardTimer = useCallback(
    async (sessionId: string) => {
      const tz = state?.ctx.timezone ?? detectDeviceTimezone();
      const pendingNext =
        timerDialogState?.kind === 'stop_review' &&
        timerDialogState.session.id === sessionId
          ? timerDialogState.pendingNextAction
          : undefined;

      const discarded = await timerSessionsRepository.discardWithVoid(
        db,
        sessionId,
        { timezone: tz },
      );
      setTimerDialogState(null);

      if (pendingNext && state && isTimerEligibleAction(pendingNext)) {
        await timerSessionsRepository.start(
          db,
          { action_id: pendingNext.id, log_date: state.ctx.today },
          { timezone: tz },
        );
      }

      await refresh();

      if (discarded) {
        showUndo(tUndo('sessionDiscarded'), async () => {
          await timerSessionsRepository.restoreDiscardedSession(db, sessionId, {
            timezone: tz,
            voidedCorrectionIds: discarded.voidedCorrectionIds,
          });
        });
      }
    },
    [db, refresh, showUndo, state, tUndo, timerDialogState],
  );

  const dismissTimerDialog = useCallback(() => {
    setTimerDialogState(null);
  }, []);

  const editTimerSession = useCallback(
    async (sessionId: string, newSeconds: number, action: ActionRow) => {
      const tz = state?.ctx.timezone ?? detectDeviceTimezone();
      const edited = await timerSessionsRepository.editSessionQuantity(
        db,
        sessionId,
        newSeconds,
        { timezone: tz },
      );
      if (!edited) return;
      await checkGoalCompletions();
      await refresh();

      const displayAmount = convertCanonicalToUserDisplay(
        newSeconds,
        action.measure_type,
        action.unit_key,
        action.unit,
      );
      showUndo(
        tUndo('sessionEdited', {
          amount: formatQuantityWithUnit(displayAmount, action.unit, 2),
        }),
        async () => {
          await timerSessionsRepository.revertSessionEdit(
            db,
            sessionId,
            edited.correction.id,
            edited.previousSeconds,
            { timezone: tz },
          );
        },
      );
    },
    [checkGoalCompletions, db, refresh, showUndo, state?.ctx.timezone, tUndo],
  );

  const deleteTimerSession = useCallback(
    async (sessionId: string) => {
      const tz = state?.ctx.timezone ?? detectDeviceTimezone();
      const discarded = await timerSessionsRepository.discardWithVoid(
        db,
        sessionId,
        { timezone: tz },
      );
      if (!discarded) return;
      await refresh();
      showUndo(tUndo('sessionDiscarded'), async () => {
        await timerSessionsRepository.restoreDiscardedSession(db, sessionId, {
          timezone: tz,
          voidedCorrectionIds: discarded.voidedCorrectionIds,
        });
      });
    },
    [db, refresh, showUndo, state?.ctx.timezone, tUndo],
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
      sync,
      isSettingsOpen,
      openSettings: () => setIsSettingsOpen(true),
      closeSettings: () => setIsSettingsOpen(false),
      refresh,
      onAppResume,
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
      activeTimer,
      activeTimerAction,
      timerDialogState,
      startTimer,
      stopTimer,
      confirmStopTimer,
      confirmSwitchTimer,
      discardTimer,
      dismissTimerDialog,
      editTimerSession,
      deleteTimerSession,
    }),
    [
      db,
      locale,
      state,
      loading,
      error,
      isOffline,
      auth,
      sync,
      isSettingsOpen,
      refresh,
      onAppResume,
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
      activeTimer,
      activeTimerAction,
      timerDialogState,
      startTimer,
      stopTimer,
      confirmStopTimer,
      confirmSwitchTimer,
      discardTimer,
      dismissTimerDialog,
      editTimerSession,
      deleteTimerSession,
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
