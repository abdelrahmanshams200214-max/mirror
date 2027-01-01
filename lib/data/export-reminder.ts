import {
  diffDays,
  isIsoDate,
  localDateInTimezone,
} from '@/lib/calc/date';
import type { AppLocalState } from '@/lib/data/repositories';

export const EXPORT_REMINDER_SNOOZE_META_KEY =
  'export_reminder_snooze_until' as const;

/**
 * Pure predicate deciding whether the calm in-screen weekly backup reminder banner
 * should be displayed on Today (§8.1, zero push/email/OS notifications per §9).
 */
export function shouldShowExportReminder(
  state: Pick<AppLocalState, 'profile' | 'ctx'> | null,
  dismissedUntilDate: string | null | undefined,
): boolean {
  if (!state || !state.profile || !state.profile.export_reminder) return false;

  const { profile, ctx } = state;

  const hasAnyRealData =
    ctx.goals.some((g) => g.deleted_at === null) ||
    ctx.actions.some((a) => a.deleted_at === null) ||
    ctx.logs.some((l) => !l.voided && l.deleted_at === null);
  if (!hasAnyRealData) return false;

  if (
    dismissedUntilDate &&
    isIsoDate(dismissedUntilDate) &&
    ctx.today < dismissedUntilDate
  ) {
    return false;
  }

  if (!profile.last_export_at) {
    if (!profile.onboarded_at) return false;
    const onboardedDate = localDateInTimezone(
      new Date(profile.onboarded_at),
      ctx.timezone,
    );
    return diffDays(onboardedDate, ctx.today) >= 7;
  }

  const lastExportDate = localDateInTimezone(
    new Date(profile.last_export_at),
    ctx.timezone,
  );
  return diffDays(lastExportDate, ctx.today) >= 7;
}
