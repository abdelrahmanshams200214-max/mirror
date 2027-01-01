import {
  CURRENT_SCHEMA_VERSION,
  DEFAULT_TIMEZONE,
  DEFAULT_WEEK_START,
} from '@/lib/data/constants';
import type {
  ProfileSettingsInput,
  RecordExportSnapshotInput,
  RepoWriteOptions,
} from '@/lib/data/types';
import { timezoneSchema } from '@/lib/data/validators';
import type { MirrorDatabase } from '@/lib/db/schema';
import type {
  ExportSnapshotRow,
  GoalWeekSnapshotRow,
  ProfileRow,
  WeekSnapshotRow,
  WeekTargetRow,
} from '@/lib/supabase/types';
import {
  generateUuid,
  getActiveUserId,
  resolveActiveUserId,
  resolveNowIso,
  upsertRowWithOutbox,
} from './base';

/**
 * Snapshot & profile repositories.
 * None of these tables (`profiles`, `week_targets`, `week_snapshots`, `goal_week_snapshots`, `export_snapshots`)
 * have `deleted_at` — frozen snapshots are immutable once closed (ADR-15 #1, ADR-16 #2).
 */
export const snapshotsRepository = {
  async ensureProfile(
    db: MirrorDatabase,
    settings?: ProfileSettingsInput,
    opts?: RepoWriteOptions,
  ): Promise<ProfileRow> {
    const userId = await resolveActiveUserId(db, opts);
    const nowIso = resolveNowIso(opts);
    const existing = await db.profiles.get(userId);
    const tz = settings?.timezone ?? existing?.timezone ?? DEFAULT_TIMEZONE;
    timezoneSchema.parse(tz);

    const row: ProfileRow = {
      id: userId,
      locale: settings?.locale ?? existing?.locale ?? 'ar',
      timezone: tz,
      week_start:
        settings?.week_start ?? existing?.week_start ?? DEFAULT_WEEK_START,
      rest_weekday:
        settings && 'rest_weekday' in settings
          ? (settings.rest_weekday ?? null)
          : (existing?.rest_weekday ?? null),
      show_rate: settings?.show_rate ?? existing?.show_rate ?? true,
      schema_version: existing?.schema_version ?? CURRENT_SCHEMA_VERSION,
      onboarded_at:
        settings && 'onboarded_at' in settings
          ? (settings.onboarded_at ?? null)
          : (existing?.onboarded_at ?? null),
      last_export_at:
        settings && 'last_export_at' in settings
          ? (settings.last_export_at ?? null)
          : (existing?.last_export_at ?? null),
      export_reminder:
        settings?.export_reminder ?? existing?.export_reminder ?? true,
      created_at: existing?.created_at ?? nowIso,
      updated_at: nowIso,
      server_updated_at: existing?.server_updated_at ?? nowIso,
      sync_seq: existing?.sync_seq ?? 0,
    };

    return upsertRowWithOutbox(db, 'profiles', row, opts);
  },

  async markOnboarded(
    db: MirrorDatabase,
    settings?: ProfileSettingsInput,
    opts?: RepoWriteOptions,
  ): Promise<ProfileRow> {
    const nowIso = resolveNowIso(opts);
    return this.ensureProfile(
      db,
      { ...settings, onboarded_at: nowIso },
      opts,
    );
  },

  async markExported(
    db: MirrorDatabase,
    opts?: RepoWriteOptions,
  ): Promise<ProfileRow> {
    const nowIso = resolveNowIso(opts);
    return this.ensureProfile(db, { last_export_at: nowIso }, opts);
  },

  async recordExportSnapshot(
    db: MirrorDatabase,
    input: RecordExportSnapshotInput,
    opts?: RepoWriteOptions,
  ): Promise<ExportSnapshotRow> {
    const userId = await resolveActiveUserId(db, opts);
    const nowIso = resolveNowIso(opts);
    const row: ExportSnapshotRow = {
      id: input.id ?? generateUuid(),
      user_id: userId,
      schema_version: input.schema_version ?? CURRENT_SCHEMA_VERSION,
      record_counts: input.record_counts,
      byte_size: input.byte_size,
      restore_tested_at: input.restore_tested_at ?? null,
      restore_ok: input.restore_ok ?? null,
      note: input.note ?? null,
      created_at: nowIso,
      server_updated_at: nowIso,
      sync_seq: 0,
    };
    return upsertRowWithOutbox(db, 'export_snapshots', row, opts);
  },

  async listExportSnapshots(
    db: MirrorDatabase,
    userId?: string,
  ): Promise<ExportSnapshotRow[]> {
    const uid = userId ?? (await getActiveUserId(db));
    const rows = await db.export_snapshots
      .where('user_id')
      .equals(uid)
      .toArray();
    return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
  },

  async getMeta(db: MirrorDatabase, key: string): Promise<string | null> {
    const row = await db.meta.get(key);
    return row ? row.value : null;
  },

  async setMeta(
    db: MirrorDatabase,
    key: string,
    value: string,
    opts?: RepoWriteOptions,
  ): Promise<void> {
    const nowIso = resolveNowIso(opts);
    await db.meta.put({ key, value, updated_at: nowIso });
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
