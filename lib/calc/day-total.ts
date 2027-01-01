import type { LogRow } from '@/lib/supabase/types';
import { type ISODate, r4 } from './date';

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
 * Derives a single day's total quantity for an action from the append-only ledger (§3.4, §7.2).
 * - Voided and soft-deleted rows are ignored.
 * - If any live `correction` with `scope = 'day'` exists, the latest one by `server_updated_at`
 *   is the day total (never summed with superseded entries).
 * - Otherwise applies live `scope = 'row'` corrections in descending recency order so each
 *   active correction contributes its quantity once, chained corrections supersede their
 *   transitive targets, and concurrent corrections targeting the same row let only the latest win;
 *   then adds all live `entry` rows not superseded.
 */
export function dayTotal(
  logs: readonly LogRow[],
  actionId: string,
  date: ISODate,
): number {
  const live = logs.filter(
    (l) =>
      l.action_id === actionId &&
      l.log_date === date &&
      !l.voided &&
      l.deleted_at === null,
  );
  if (live.length === 0) return 0;

  let latestDayCorrection: LogRow | null = null;
  for (const row of live) {
    if (row.kind === 'correction' && row.scope === 'day') {
      if (
        latestDayCorrection === null ||
        compareLogRecency(latestDayCorrection, row) < 0
      ) {
        latestDayCorrection = row;
      }
    }
  }
  if (latestDayCorrection !== null) {
    return r4(latestDayCorrection.quantity);
  }

  const rowCorrections = live
    .filter((row) => row.kind === 'correction' && row.scope === 'row')
    .sort((a, b) => compareLogRecency(b, a));

  const correctionsById = new Map<string, LogRow>();
  for (const corr of rowCorrections) {
    correctionsById.set(corr.id, corr);
  }

  const collectTransitiveTargets = (root: LogRow): string[] => {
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
    return Array.from(collected);
  };

  const supersededIds = new Set<string>();
  const claimedTargets = new Set<string>();
  let sum = 0;

  for (const corr of rowCorrections) {
    if (supersededIds.has(corr.id)) continue;
    const targets = collectTransitiveTargets(corr);
    if (targets.some((targetId) => claimedTargets.has(targetId))) continue;

    sum += corr.quantity;
    for (const targetId of targets) {
      supersededIds.add(targetId);
      claimedTargets.add(targetId);
    }
  }

  for (const row of live) {
    if (row.kind !== 'entry') continue;
    if (supersededIds.has(row.id)) continue;
    sum += row.quantity;
  }

  return r4(sum);
}

/**
 * Returns true if the action has at least one live (non-voided, non-deleted) log row on `date` (§3.4).
 * Distinguishes an explicit quantity=0 log ("did nothing today") from no record at all.
 */
export function hasLiveLogOnDate(
  logs: readonly LogRow[],
  actionId: string,
  date: ISODate,
): boolean {
  return logs.some(
    (l) =>
      l.action_id === actionId &&
      l.log_date === date &&
      !l.voided &&
      l.deleted_at === null,
  );
}

/** Returns distinct dates with live logs for `actionId` within an optional inclusive window (§3.4, §7.12). */
export function distinctLogDates(
  logs: readonly LogRow[],
  actionId: string,
  fromDate?: ISODate,
  toDate?: ISODate,
): ISODate[] {
  const seen = new Set<ISODate>();
  for (const l of logs) {
    if (l.action_id !== actionId || l.voided || l.deleted_at !== null) continue;
    if (fromDate && l.log_date < fromDate) continue;
    if (toDate && l.log_date > toDate) continue;
    seen.add(l.log_date);
  }
  return Array.from(seen).sort();
}
