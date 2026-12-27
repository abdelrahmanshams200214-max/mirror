import type { StageItemRow } from '@/lib/supabase/types';
import type { ISODate } from './date';

export interface StageStats {
  done: number;
  active: number;
  cancelledAfterDone: number;
  cancelledNeverDone: number;
  total: number;
  remaining: number;
  pct: number | null;
  hasCalculableStages: boolean;
}

/**
 * Computes stage goal numerator, denominator, and percentage strictly per ADR-01 & §10.9:
 * - Active stage cancelled without prior completion (`completed_on === null`): excluded from numerator AND denominator.
 * - Previously completed stage then cancelled (`completed_on !== null`): excluded from numerator, REMAINS in denominator.
 * - When denominator `total === 0`: returns `hasCalculableStages: false`, `pct: null` (zero division impossible).
 */
export function stageStats(
  stages: readonly StageItemRow[],
  goalId: string,
  untilDate?: ISODate,
): StageStats {
  let done = 0;
  let active = 0;
  let cancelledAfterDone = 0;
  let cancelledNeverDone = 0;

  for (const s of stages) {
    if (s.goal_id !== goalId || s.deleted_at !== null) continue;

    if (s.status === 'done') {
      if (!untilDate || (s.completed_on !== null && s.completed_on <= untilDate)) {
        done++;
      } else {
        active++;
      }
    } else if (s.status === 'active') {
      active++;
    } else if (s.status === 'cancelled') {
      if (s.completed_on !== null) {
        cancelledAfterDone++;
      } else {
        cancelledNeverDone++;
      }
    }
  }

  const total = active + done + cancelledAfterDone;
  const hasCalculableStages = total > 0;
  const pct = hasCalculableStages ? Math.round((done / total) * 100) : null;
  const remaining = Math.max(0, total - done);

  return {
    done,
    active,
    cancelledAfterDone,
    cancelledNeverDone,
    total,
    remaining,
    pct,
    hasCalculableStages,
  };
}
