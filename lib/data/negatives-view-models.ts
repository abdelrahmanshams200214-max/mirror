import {
  Calc,
  addDays,
  type CalcContext,
  type CleanStreakResult,
  type ISODate,
} from '@/lib/calc';
import type { NegativeHabitRow, NegativeReason } from '@/lib/supabase/types';

export interface TodayNegativeOccurrenceVM {
  id: string;
  occurred: boolean;
  weightApplied: number;
  reason: NegativeReason | null;
  note: string | null;
}

export interface TodayNegativeItemVM {
  habit: NegativeHabitRow;
  occurrence: TodayNegativeOccurrenceVM | null;
  displayWeight: number;
  cleanStreak: CleanStreakResult;
}

export interface ManageNegativeHabitVM {
  habit: NegativeHabitRow;
  hasHistory: boolean;
  cleanStreak: CleanStreakResult;
  recentCount: number;
  canMoveUp: boolean;
  canMoveDown: boolean;
}

export interface ManageNegativesViewModel {
  active: ManageNegativeHabitVM[];
  archived: ManageNegativeHabitVM[];
}

function compareNegativeHabits(a: NegativeHabitRow, b: NegativeHabitRow): number {
  if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
  return a.created_at.localeCompare(b.created_at);
}

/**
 * Builds Today's "Negative Habits" section view model (§12.3, §12.4, §12.6).
 * Returns ONLY active non-deleted negative habits sorted by `sort_order`.
 * Completely separate from positive actions, completion counts, and action streaks.
 */
export function buildTodayNegativesViewModel(
  ctx: CalcContext,
  selectedDate: ISODate,
): TodayNegativeItemVM[] {
  const activeHabits = ctx.negativeHabits
    .filter((h) => h.deleted_at === null && h.status === 'active')
    .sort(compareNegativeHabits);

  if (activeHabits.length === 0) return [];

  const occurrenceByHabitId = new Map<string, TodayNegativeOccurrenceVM>();
  for (const occ of ctx.negativeOccurrences) {
    if (occ.deleted_at !== null || occ.log_date !== selectedDate) continue;
    occurrenceByHabitId.set(occ.negative_id, {
      id: occ.id,
      occurred: occ.occurred,
      weightApplied: occ.weight_applied,
      reason: occ.reason,
      note: occ.note,
    });
  }

  return activeHabits.map((habit) => {
    const occurrence = occurrenceByHabitId.get(habit.id) ?? null;
    const displayWeight = occurrence ? occurrence.weightApplied : habit.weight;
    return {
      habit,
      occurrence,
      displayWeight,
      cleanStreak: Calc.negatives.cleanStreak(ctx, habit),
    };
  });
}

/**
 * Builds the Habits screen Negative Habits management view model (§12.6, §12.9, ADR-07 #6).
 * Separates active vs archived habits, computes `hasHistory` for archive-only enforcement,
 * clean streak + explicit recording coverage, and trailing 30-day occurrence count.
 */
export function buildManageNegativesViewModel(
  ctx: CalcContext,
): ManageNegativesViewModel {
  const liveHabits = ctx.negativeHabits
    .filter((h) => h.deleted_at === null)
    .sort(compareNegativeHabits);

  const historySet = new Set<string>();
  const recentCountMap = new Map<string, number>();
  const recentFrom = addDays(ctx.today, -29);

  for (const occ of ctx.negativeOccurrences) {
    if (occ.deleted_at !== null) continue;
    historySet.add(occ.negative_id);
    if (occ.occurred && occ.log_date >= recentFrom && occ.log_date <= ctx.today) {
      recentCountMap.set(
        occ.negative_id,
        (recentCountMap.get(occ.negative_id) ?? 0) + 1,
      );
    }
  }

  const activeHabits = liveHabits.filter((h) => h.status === 'active');
  const archivedHabits = liveHabits.filter((h) => h.status === 'archived');

  const active: ManageNegativeHabitVM[] = activeHabits.map((habit, idx) => ({
    habit,
    hasHistory: historySet.has(habit.id),
    cleanStreak: Calc.negatives.cleanStreak(ctx, habit),
    recentCount: recentCountMap.get(habit.id) ?? 0,
    canMoveUp: idx > 0,
    canMoveDown: idx < activeHabits.length - 1,
  }));

  const archived: ManageNegativeHabitVM[] = archivedHabits.map((habit) => ({
    habit,
    hasHistory: historySet.has(habit.id),
    cleanStreak: Calc.negatives.cleanStreak(ctx, habit),
    recentCount: recentCountMap.get(habit.id) ?? 0,
    canMoveUp: false,
    canMoveDown: false,
  }));

  return { active, archived };
}
