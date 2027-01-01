import {
  dayTotal,
  EPSILON,
  r4,
  toCanonicalUnits,
  toUserUnits,
  type ISODate,
} from '@/lib/calc';
import { parseLocalizedNumber } from '@/lib/data/validators';
import type { ActionRow, LogRow, TimerSessionRow } from '@/lib/supabase/types';

/** Duration threshold (8 hours in seconds) requiring stop/reopen confirmation (§8.2). */
export const TIMER_CONFIRM_SECONDS = 28_800;

/** Duration threshold (3 days in seconds) requiring stale-session review (§8.2). */
export const TIMER_STALE_REVIEW_SECONDS = 259_200;

export type TimerDurationClass =
  | 'normal'
  | 'confirm_over_8h'
  | 'review_over_3d';

export interface ActionDaySessionItemVM {
  id: string;
  session: TimerSessionRow;
  status: TimerSessionRow['status'];
  startedAt: string;
  endedAt: string | null;
  logId: string | null;
  recordedSeconds: number;
  effectiveSeconds: number;
  effectiveUserQty: number;
  isVoided: boolean;
  isCorrected: boolean;
}

export interface ActionDaySessionsVM {
  sessions: ActionDaySessionItemVM[];
  doneSessionsCount: number;
  activeSession: TimerSessionRow | null;
  sessionsTotalCanonical: number;
  sessionsTotalUser: number;
  dayTotalCanonical: number;
  dayTotalUser: number;
  manualDiffCanonical: number;
  manualDiffUser: number;
  hasManualDiff: boolean;
}

/**
 * Only active, non-paused, non-archived duration actions using hours or minutes
 * are eligible for the duration timer (§8.2).
 */
export function isTimerEligibleAction(action: ActionRow): boolean {
  return (
    action.deleted_at === null &&
    !action.is_paused &&
    !action.is_archived &&
    action.measure_type === 'duration' &&
    (action.unit_key === 'u_hour' || action.unit_key === 'u_minute')
  );
}

/**
 * Deterministic wall-clock delta in whole seconds from `started_at` ISO timestamp (§8.2).
 * Never relies on an incrementing UI counter; clamped to `>= 0`.
 */
export function computeElapsedSeconds(
  startedAtIso: string,
  nowMs: number,
): number {
  const startMs = Date.parse(startedAtIso);
  if (!Number.isFinite(startMs) || !Number.isFinite(nowMs)) return 0;
  return Math.max(0, Math.floor((nowMs - startMs) / 1000));
}

/** Classifies a timer duration into normal, > 8h confirm, or > 3d review (§8.2). */
export function classifyTimerDuration(seconds: number): TimerDurationClass {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  if (safe > TIMER_STALE_REVIEW_SECONDS) return 'review_over_3d';
  if (safe > TIMER_CONFIRM_SECONDS) return 'confirm_over_8h';
  return 'normal';
}

/** Formats whole seconds strictly as Latin-digit `HH:MM:SS` (zero arithmetic in UI components). */
export function formatClockDuration(seconds: number): string {
  const safe = Math.max(
    0,
    Math.floor(Number.isFinite(seconds) ? seconds : 0),
  );
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(
    2,
    '0',
  )}:${String(secs).padStart(2, '0')}`;
}

/**
 * Parses a localized user-unit duration input (`٠-٩`, `۰-۹`, `٫`) into non-negative
 * integer seconds suitable for `timer_sessions.seconds` and `logs.quantity`.
 */
export function parseUserDurationToIntegerSeconds(
  rawInput: string | number,
  action: Pick<ActionRow, 'measure_type' | 'unit_key' | 'unit'>,
): number | null {
  const parsed = parseLocalizedNumber(rawInput);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  const canonical = toCanonicalUnits(
    parsed,
    action.measure_type,
    action.unit_key,
    action.unit,
  );
  if (!Number.isFinite(canonical) || canonical < 0) return null;
  return Math.round(canonical);
}

function compareLogRecency(a: LogRow, b: LogRow): number {
  if (a.server_updated_at !== b.server_updated_at) {
    return a.server_updated_at < b.server_updated_at ? -1 : 1;
  }
  if (a.sync_seq !== b.sync_seq) {
    return a.sync_seq - b.sync_seq;
  }
  if (a.seq !== b.seq) {
    return a.seq - b.seq;
  }
  if (a.logged_at !== b.logged_at) {
    return a.logged_at < b.logged_at ? -1 : 1;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Projects an action's non-discarded timer sessions for a single local day alongside
 * their effective quantities (respecting `scope: 'row'` corrections on `session.log_id`
 * and excluding voided/deleted logs) and any manual diff against `dayTotal` (§8.2).
 */
export function buildActionDaySessionsVM(
  action: ActionRow,
  sessions: readonly TimerSessionRow[],
  logs: readonly LogRow[],
  selectedDate: ISODate,
): ActionDaySessionsVM {
  const dayLogs = logs.filter(
    (l) => l.action_id === action.id && l.log_date === selectedDate,
  );
  const logsById = new Map<string, LogRow>();
  for (const log of dayLogs) {
    logsById.set(log.id, log);
  }

  const rowCorrections = dayLogs
    .filter(
      (l) =>
        l.kind === 'correction' &&
        l.scope === 'row' &&
        !l.voided &&
        l.deleted_at === null,
    )
    .sort((a, b) => compareLogRecency(b, a));

  const correctionsById = new Map<string, LogRow>();
  for (const corr of rowCorrections) {
    correctionsById.set(corr.id, corr);
  }

  const collectTransitiveTargets = (root: LogRow): Set<string> => {
    const collected = new Set<string>();
    const queue = [...root.supersedes];
    while (queue.length > 0) {
      const targetId = queue.shift()!;
      if (collected.has(targetId)) continue;
      collected.add(targetId);
      const targetCorr = correctionsById.get(targetId);
      if (targetCorr) {
        for (const nestedId of targetCorr.supersedes) {
          if (!collected.has(nestedId)) {
            queue.push(nestedId);
          }
        }
      }
    }
    return collected;
  };

  // Map each superseded log id to its most recent live row correction
  const latestCorrectionForLogId = new Map<string, LogRow>();
  for (const corr of rowCorrections) {
    const targets = collectTransitiveTargets(corr);
    for (const targetId of targets) {
      if (!latestCorrectionForLogId.has(targetId)) {
        latestCorrectionForLogId.set(targetId, corr);
      }
    }
  }

  const relevantSessions = sessions
    .filter(
      (s) =>
        s.action_id === action.id &&
        s.log_date === selectedDate &&
        s.status !== 'discarded',
    )
    .sort((a, b) =>
      a.started_at !== b.started_at
        ? a.started_at.localeCompare(b.started_at)
        : a.id.localeCompare(b.id),
    );

  let sessionsTotalCanonical = 0;
  let doneSessionsCount = 0;
  let activeSession: TimerSessionRow | null = null;

  const items: ActionDaySessionItemVM[] = relevantSessions.map((session) => {
    const recordedSeconds = session.seconds ?? 0;

    if (session.status === 'running') {
      activeSession = session;
      return {
        id: session.id,
        session,
        status: session.status,
        startedAt: session.started_at,
        endedAt: session.ended_at,
        logId: session.log_id,
        recordedSeconds,
        effectiveSeconds: 0,
        effectiveUserQty: 0,
        isVoided: false,
        isCorrected: false,
      };
    }

    const linkedLog = session.log_id ? logsById.get(session.log_id) : undefined;
    const isVoided = Boolean(
      linkedLog && (linkedLog.voided || linkedLog.deleted_at !== null),
    );

    if (isVoided) {
      return {
        id: session.id,
        session,
        status: session.status,
        startedAt: session.started_at,
        endedAt: session.ended_at,
        logId: session.log_id,
        recordedSeconds,
        effectiveSeconds: 0,
        effectiveUserQty: 0,
        isVoided: true,
        isCorrected: false,
      };
    }

    const rowCorr = session.log_id
      ? latestCorrectionForLogId.get(session.log_id)
      : undefined;
    const effectiveSeconds = rowCorr
      ? r4(rowCorr.quantity)
      : linkedLog
        ? r4(linkedLog.quantity)
        : r4(recordedSeconds);

    sessionsTotalCanonical += effectiveSeconds;
    doneSessionsCount += 1;

    return {
      id: session.id,
      session,
      status: session.status,
      startedAt: session.started_at,
      endedAt: session.ended_at,
      logId: session.log_id,
      recordedSeconds,
      effectiveSeconds,
      effectiveUserQty: r4(
        toUserUnits(
          effectiveSeconds,
          action.measure_type,
          action.unit_key,
          action.unit,
        ),
      ),
      isVoided: false,
      isCorrected: Boolean(rowCorr),
    };
  });

  sessionsTotalCanonical = r4(sessionsTotalCanonical);
  const sessionsTotalUser = r4(
    toUserUnits(
      sessionsTotalCanonical,
      action.measure_type,
      action.unit_key,
      action.unit,
    ),
  );
  const dayTotalCanonical = r4(dayTotal(logs, action.id, selectedDate));
  const dayTotalUser = r4(
    toUserUnits(
      dayTotalCanonical,
      action.measure_type,
      action.unit_key,
      action.unit,
    ),
  );
  const manualDiffCanonical = r4(dayTotalCanonical - sessionsTotalCanonical);
  const manualDiffUser = r4(
    toUserUnits(
      manualDiffCanonical,
      action.measure_type,
      action.unit_key,
      action.unit,
    ),
  );
  const hasManualDiff = Math.abs(manualDiffCanonical) > EPSILON;

  return {
    sessions: items,
    doneSessionsCount,
    activeSession,
    sessionsTotalCanonical,
    sessionsTotalUser,
    dayTotalCanonical,
    dayTotalUser,
    manualDiffCanonical,
    manualDiffUser,
    hasManualDiff,
  };
}
