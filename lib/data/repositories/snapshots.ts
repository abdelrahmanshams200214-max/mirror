import {
  CURRENT_SCHEMA_VERSION,
  DEFAULT_TIMEZONE,
  DEFAULT_WEEK_START,
} from '@/lib/data/constants';
import type { ProfileSettingsInput, RepoWriteOptions } from '@/lib/data/types';
import { timezoneSchema } from '@/lib/data/validators';
import type { MirrorDatabase } from '@/lib/db/schema';
import type {
  GoalWeekSnapshotRow,
  ProfileRow,
  WeekSnapshotRow,
  WeekTargetRow,
} from '@/lib/supabase/types';
import {
  resolveNowIso,
  resolveUserId,
  upsertRowWithOutbox,
} from './base';

/**
 * Snapshot & profile repositories.
 * None of these tables (`profiles`, `week_targets`, `week_snapshots`, `goal_week_snapshots`)
 * have `deleted_at` — frozen snapshots are immutable once closed (ADR-15 #1, ADR-16 #2).
 */
export const snapshotsRepository = {
  async ensureProfile(
    db: MirrorDatabase,
    settings?: ProfileSettingsInput,
    opts?: RepoWriteOptions,
  ): Promise<ProfileRow> {
    const userId = resolveUserId(opts);
    const nowIso = resolveNowIso(opts);
    const existing = await db.profiles.get(userId);
    const tz = settings?.timezone ?? existing?.timezone ?? DEFAULT_TIMEZONE;
    timezoneSchema.parse(tz);

    const row: ProfileRow = {
      id: userId,
      locale: settings?.locale ?? existing?.locale ?? 'ar',
      timezone: tz,
      week_start: settings?.week_start ?? existing?.week_start ?? DEFAULT_WEEK_START,
      rest_weekday:
        settings && 'rest_weekday' in settings
          ? (settings.rest_weekday ?? null)
          : (existing?.rest_weekday ?? null),
      show_rate: settings?.show_rate ?? existing?.show_rate ?? true,
      schema_version: existing?.schema_version ?? CURRENT_SCHEMA_VERSION,
      onboarded_at: existing?.onboarded_at ?? null,
      last_export_at: existing?.last_export_at ?? null,
      export_reminder: settings?.export_reminder ?? existing?.export_reminder ?? true,
      created_at: existing?.created_at ?? nowIso,
      updated_at: nowIso,
      server_updated_at: existing?.server_updated_at ?? nowIso,
      sync_seq: existing?.sync_seq ?? 0,
    };

    return upsertRowWithOutbox(db, 'profiles', row, opts);
  },

  async upsertWeekTarget(
    db: MirrorDatabase,
    row: WeekTargetRow,
    opts?: RepoWriteOptions,
  ): Promise<WeekTargetRow> {
    return upsertRowWithOutbox(db, 'week_targets', row, opts);
  },

  async upsertWeekSnapshot(
    db: MirrorDatabase,
    row: WeekSnapshotRow,
    opts?: RepoWriteOptions,
  ): Promise<WeekSnapshotRow> {
    return upsertRowWithOutbox(db, 'week_snapshots', row, opts);
  },

  async upsertGoalWeekSnapshot(
    db: MirrorDatabase,
    row: GoalWeekSnapshotRow,
    opts?: RepoWriteOptions,
  ): Promise<GoalWeekSnapshotRow> {
    return upsertRowWithOutbox(db, 'goal_week_snapshots', row, opts);
  },
};
