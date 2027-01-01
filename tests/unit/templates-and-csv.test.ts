import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildMirrorCsvExport,
  exportLocalCsv,
  sanitizeCsvCell,
} from '@/lib/data/csv-export';
import { seedDevDatabase } from '@/lib/data/dev-seed';
import { exportLocalBackup } from '@/lib/data/export-import';
import { shouldShowExportReminder } from '@/lib/data/export-reminder';
import {
  actionsRepository,
  goalsRepository,
  loadAppState,
  negativesRepository,
  snapshotsRepository,
  templatesRepository,
} from '@/lib/data/repositories';
import { runLocalRestoreDrill } from '@/lib/data/restore-drill';
import {
  actionTemplatePayloadSchema,
  applyActionTemplatePayload,
  applyGoalTemplatePayload,
  buildActionTemplatePayload,
  buildGoalTemplatePayload,
  goalTemplatePayloadSchema,
} from '@/lib/data/template-helpers';
import { createMirrorDatabase, type MirrorDatabase } from '@/lib/db/schema';
import type { ProfileRow } from '@/lib/supabase/types';

const openDbs: MirrorDatabase[] = [];

function createTestDb(): MirrorDatabase {
  const db = createMirrorDatabase(`mirror_chunk4_test_${crypto.randomUUID()}`);
  openDbs.push(db);
  return db;
}

afterEach(async () => {
  while (openDbs.length > 0) {
    const db = openDbs.pop();
    if (db) {
      db.close();
      await db.delete();
    }
  }
});

describe('Personal Templates (§5.10) — Zod sanitization, offset round-trip, duration seconds & soft-delete', () => {
  it('strips forbidden goal fields, converts deadline to relative offset days, and round-trips duration seconds', () => {
    const today = '2026-04-01';
    const rawGoalPayload = buildGoalTemplatePayload(
      {
        name: '  دراسة متعمقة  ',
        measure_type: 'duration',
        unit: 'ساعة',
        total_target: 36_000, // 10 hours in canonical seconds
        deadline: '2026-05-01',
        // Forbidden fields that MUST be stripped (§5.10)
        period_id: '11111111-1111-4111-8111-111111111111',
        parent_goal_id: '22222222-2222-4222-8222-222222222222',
        links: [{ label: 'مرجع', url: 'https://example.com' }],
        note: 'ملاحظة خاصة لا تُحفظ',
        status: 'paused',
        is_favorite: true,
      },
      today,
    );

    expect(rawGoalPayload).toEqual({
      name: 'دراسة متعمقة',
      measure_type: 'duration',
      unit: 'ساعة',
      unit_key: 'u_hour',
      total_target: 36_000,
      deadline_offset_days: 30,
    });
    expect('period_id' in rawGoalPayload).toBe(false);
    expect('parent_goal_id' in rawGoalPayload).toBe(false);
    expect('links' in rawGoalPayload).toBe(false);
    expect('note' in rawGoalPayload).toBe(false);
    expect('status' in rawGoalPayload).toBe(false);
    expect('is_favorite' in rawGoalPayload).toBe(false);

    // Apply on a different date -> deadline shifts cleanly relative to new today
    const applied = applyGoalTemplatePayload(rawGoalPayload, '2026-06-10');
    expect(applied).toEqual({
      name: 'دراسة متعمقة',
      measure_type: 'duration',
      unit: 'ساعة',
      unit_key: 'u_hour',
      total_target: 10,
      deadline: '2026-07-10',
    });

    // Past or equal deadline becomes null (never negative or 0 offset)
    const equalDeadline = buildGoalTemplatePayload(
      {
        name: 'قراءة',
        measure_type: 'count',
        unit: 'صفحة',
        total_target: 100,
        deadline: today,
      },
      today,
    );
    expect(equalDeadline.deadline_offset_days).toBeNull();
    expect(applyGoalTemplatePayload(equalDeadline, '2026-06-10').deadline).toBe(
      '',
    );

    const pastDeadline = buildGoalTemplatePayload(
      {
        name: 'قراءة',
        measure_type: 'count',
        unit: 'صفحة',
        total_target: 100,
        deadline: '2026-03-10',
      },
      today,
    );
    expect(pastDeadline.deadline_offset_days).toBeNull();

    // Schema strictly rejects non-positive or non-integer deadline_offset_days
    expect(
      goalTemplatePayloadSchema.safeParse({
        ...equalDeadline,
        deadline_offset_days: 0,
      }).success,
    ).toBe(false);
    expect(
      goalTemplatePayloadSchema.safeParse({
        ...equalDeadline,
        deadline_offset_days: -7,
      }).success,
    ).toBe(false);
    expect(
      goalTemplatePayloadSchema.safeParse({
        ...equalDeadline,
        deadline_offset_days: 2.5,
      }).success,
    ).toBe(false);
    expect(
      goalTemplatePayloadSchema.safeParse({
        ...equalDeadline,
        deadline_offset_days: '2026-05-01',
      }).success,
    ).toBe(false);
  });

  it('strips forbidden action fields, preserves duration seconds, and sets interval_anchor = today on apply', () => {
    const payload = buildActionTemplatePayload({
      name: 'مراجعة دورية',
      measure_type: 'duration',
      unit: 'دقيقة',
      weekly_target: 18_000, // 300 min in seconds
      points_weight: 2.5,
      recurrence: 'interval_days',
      interval_days: 3,
      input_step: 900, // 15 min in seconds
      // Forbidden fields that MUST be stripped (§5.10)
      goal_id: '33333333-3333-4333-8333-333333333333',
      interval_anchor: '2026-01-01',
      starts_on: '2026-01-01',
      is_paused: true,
      is_archived: true,
    });

    expect(payload).toEqual({
      name: 'مراجعة دورية',
      measure_type: 'duration',
      unit: 'دقيقة',
      unit_key: 'u_minute',
      weekly_target: 18_000,
      points_weight: 2.5,
      recurrence: 'interval_days',
      days_of_week: null,
      times_per_week: null,
      interval_days: 3,
      input_step: 900,
    });
    expect('goal_id' in payload).toBe(false);
    expect('interval_anchor' in payload).toBe(false);
    expect('starts_on' in payload).toBe(false);
    expect('is_paused' in payload).toBe(false);
    expect('is_archived' in payload).toBe(false);

    const applied = applyActionTemplatePayload(payload, '2026-04-20');
    expect(applied.goal_id).toBe('');
    expect(applied.weekly_target).toBe(300);
    expect(applied.input_step).toBe(15);
    expect(applied.points_weight).toBe(2.5);
    expect(applied.interval_days).toBe(3);
    expect(applied.interval_anchor).toBe('2026-04-20');

    // Direct schema parse also strips unknown keys
    const stripped = actionTemplatePayloadSchema.parse({
      ...payload,
      goal_id: '33333333-3333-4333-8333-333333333333',
      is_paused: true,
    });
    expect('goal_id' in stripped).toBe(false);
    expect('is_paused' in stripped).toBe(false);
  });

  it('validates payloads in templatesRepository.create, loads sorted active templates in loadAppState, and soft-deletes cleanly', async () => {
    const db = createTestDb();
    const t1 = new Date('2026-04-01T10:00:00.000Z');
    const t2 = new Date('2026-04-02T10:00:00.000Z');

    // Invalid payload rejected
    await expect(
      templatesRepository.create(
        db,
        { name: 'غير صالح', kind: 'action', payload: { unit: 'صفحة' } },
        { now: t1 },
      ),
    ).rejects.toThrow();

    const first = await templatesRepository.create(
      db,
      {
        name: 'هدف أقدم',
        kind: 'goal',
        payload: {
          name: 'هدف أقدم',
          measure_type: 'count',
          unit: 'صفحة',
          unit_key: 'u_page',
          total_target: 100,
          deadline_offset_days: 14,
          note: 'stripped',
          period_id: '11111111-1111-4111-8111-111111111111',
        },
      },
      { now: t1 },
    );
    expect(
      'note' in (first.payload as Record<string, unknown>),
    ).toBe(false);
    expect(
      'period_id' in (first.payload as Record<string, unknown>),
    ).toBe(false);

    const second = await templatesRepository.create(
      db,
      {
        name: 'فعل أحدث',
        kind: 'action',
        payload: {
          name: 'مشي صباحي',
          measure_type: 'duration',
          unit: 'دقيقة',
          unit_key: 'u_minute',
          weekly_target: 12_600,
          points_weight: 1,
          recurrence: 'specific_days',
          days_of_week: [0, 2, 4],
          times_per_week: null,
          interval_days: null,
          input_step: 600,
          goal_id: '99999999-9999-4999-8999-999999999999',
        },
      },
      { now: t2 },
    );
    expect(
      'goal_id' in (second.payload as Record<string, unknown>),
    ).toBe(false);

    const state = await loadAppState(db, { now: t2 });
    expect(state.templates.map((t) => t.id)).toEqual([second.id, first.id]);

    // Soft-delete preserves row in Dexie while hiding from listActive & loadAppState
    const deleted = await templatesRepository.softDelete(db, first.id, {
      now: t2,
    });
    expect(deleted?.deleted_at).toBeTruthy();
    expect(await db.templates.get(first.id)).toBeDefined();

    const stateAfter = await loadAppState(db, { now: t2 });
    expect(stateAfter.templates.map((t) => t.id)).toEqual([second.id]);
  });
});

describe('UTF-8 BOM Safe CSV Export (§8.1, §9.5, CWE-1236)', () => {
  it('neutralizes formula injection payloads and applies RFC 4180 quoting accurately', () => {
    expect(sanitizeCsvCell(null)).toBe('');
    expect(sanitizeCsvCell(undefined)).toBe('');
    expect(sanitizeCsvCell(42.5)).toBe('42.5');
    expect(sanitizeCsvCell(-10)).toBe('-10');
    expect(sanitizeCsvCell(Number.NaN)).toBe('');
    expect(sanitizeCsvCell(true)).toBe('true');
    expect(sanitizeCsvCell(false)).toBe('false');

    // CWE-1236 formula neutralization
    expect(sanitizeCsvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(sanitizeCsvCell('+cmd')).toBe("'+cmd");
    expect(sanitizeCsvCell('-1+1')).toBe("'-1+1");
    expect(sanitizeCsvCell('@user')).toBe("'@user");
    expect(sanitizeCsvCell('\t=1')).toBe("'\t=1");
    expect(sanitizeCsvCell('\r+1')).toBe('"\'\r+1"');
    expect(sanitizeCsvCell('   =HYPERLINK("x")')).toBe(
      '"\'   =HYPERLINK(""x"")"',
    );

    // RFC 4180 quoting for commas, quotes, and newlines
    expect(sanitizeCsvCell('a,b')).toBe('"a,b"');
    expect(sanitizeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(sanitizeCsvCell('line1\nline2')).toBe('"line1\nline2"');
  });

  it('emits UTF-8 BOM and covers goals, actions, logs (with unit), snapshots, negatives, day marks, and exceptions', async () => {
    const db = createTestDb();
    const now = new Date('2026-04-15T10:00:00.000Z');
    const nowIso = now.toISOString();
    await seedDevDatabase(db, { anchorDate: '2026-04-15' });
    const actions = await db.actions.toArray();
    const goals = await db.goals.toArray();
    const userId = actions[0]!.user_id;

    // Seed frozen snapshot rows explicitly so CSV covers all 10 record types
    await snapshotsRepository.upsertWeekTarget(
      db,
      {
        id: '80000000-0000-4000-8000-000000000001',
        user_id: userId,
        action_id: actions[0]!.id,
        week_start: '2026-04-04',
        expected_days: 7,
        available_days: 6,
        original_target: 70,
        adjusted_target: 60,
        weight_snapshot: 1,
        required_points: 1,
        snapshot_at: nowIso,
        frozen_at: nowIso,
        created_at: nowIso,
        updated_at: nowIso,
        server_updated_at: nowIso,
        sync_seq: 0,
      },
      { now },
    );
    await snapshotsRepository.upsertWeekSnapshot(
      db,
      {
        id: '80000000-0000-4000-8000-000000000002',
        user_id: userId,
        week_start: '2026-04-04',
        snapshot_at: nowIso,
        reason: 'close',
        deduction: 1.5,
        negatives: [{ habit: 'سهر', weight: 1.5 }],
        created_at: nowIso,
        updated_at: nowIso,
        server_updated_at: nowIso,
        sync_seq: 0,
      },
      { now },
    );
    await snapshotsRepository.upsertGoalWeekSnapshot(
      db,
      {
        id: '80000000-0000-4000-8000-000000000003',
        user_id: userId,
        goal_id: goals[0]!.id,
        week_start: '2026-04-04',
        total_target: goals[0]!.total_target,
        created_at: nowIso,
        updated_at: nowIso,
        server_updated_at: nowIso,
        sync_seq: 0,
      },
      { now },
    );

    await negativesRepository.createHabit(
      db,
      { name: '=MALICIOUS', weight: 1.5 },
      { now },
    );
    const negs = await db.negative_habits.toArray();
    await negativesRepository.upsertOccurrence(
      db,
      {
        negative_id: negs[0]!.id,
        log_date: '2026-04-15',
        occurred: true,
        weight_applied: 1.5,
        reason: 'busy',
        note: '+note, "quoted"',
      },
      { now },
    );

    const exported = await exportLocalBackup(db, {
      now,
      recordSnapshot: false,
    });
    const csv = buildMirrorCsvExport(exported.backup.tables, '2026-04-15');

    expect(csv.csvText.startsWith('\uFEFF')).toBe(true);
    expect(csv.filename).toBe('mirror-export-2026-04-15.csv');
    expect(csv.rowCount).toBeGreaterThan(0);
    expect(csv.byteSize).toBeGreaterThan(0);

    // Verify all 10 key record_type sections exist
    expect(csv.csvText).toContain('\r\ngoals,');
    expect(csv.csvText).toContain('\r\nactions,');
    expect(csv.csvText).toContain('\r\nlogs,');
    expect(csv.csvText).toContain(',duration,ساعة,5400,1.5,');
    expect(csv.csvText).toContain('\r\nweek_targets,');
    expect(csv.csvText).toContain('\r\nweek_snapshots,');
    expect(csv.csvText).toContain('\r\ngoal_week_snapshots,');
    expect(csv.csvText).toContain('\r\nnegative_habits,');
    expect(csv.csvText).toContain('\r\nnegative_occurrences,');
    expect(csv.csvText).toContain('\r\nday_marks,');
    expect(csv.csvText).toContain('\r\naction_exceptions,');

    // Formula injection neutralized in exported CSV
    expect(csv.csvText).toContain("'=MALICIOUS");
    expect(csv.csvText).toContain('"\'+note, ""quoted"""');

    // exportLocalCsv does NOT create an export_snapshots record or update last_export_at
    const snapshotsBefore = await db.export_snapshots.count();
    const csvViaDb = await exportLocalCsv(db, {
      now,
      timezone: 'Africa/Cairo',
    });
    expect(csvViaDb.csvText.startsWith('\uFEFF')).toBe(true);
    expect(await db.export_snapshots.count()).toBe(snapshotsBefore);
  });
});

describe('Isolated Restore Drill (§8.1, §9.8)', () => {
  it('restores into an ephemeral Dexie DB, verifies SHA-256 & 22-table counts, records restore_ok, leaves live DB intact, and cleans up temp DB', async () => {
    const db = createTestDb();
    const now = new Date('2026-04-15T10:00:00.000Z');
    await seedDevDatabase(db, { anchorDate: '2026-04-15' });
    await snapshotsRepository.ensureProfile(
      db,
      { locale: 'ar', timezone: 'Africa/Cairo', onboarded_at: now.toISOString() },
      { now, skipOutbox: true },
    );

    const goalsBefore = await db.goals.count();
    const actionsBefore = await db.actions.count();
    const logsBefore = await db.logs.count();
    const outboxBefore = await db.outbox.count();

    const result = await runLocalRestoreDrill(db, {
      now,
      timezone: 'Africa/Cairo',
    });

    expect(result.ok).toBe(true);
    expect(result.sha256Matched).toBe(true);
    expect(result.tableDiffs).toEqual([]);
    expect(result.totalRowsChecked).toBeGreaterThan(0);
    expect(result.snapshotId).not.toBeNull();
    expect(result.testedAt).toBe(now.toISOString());

    // Live export_snapshots row updated with restore_ok = true & restore_tested_at
    const snap = await db.export_snapshots.get(result.snapshotId!);
    expect(snap).toBeDefined();
    expect(snap?.note).toBe('restore-drill');
    expect(snap?.restore_ok).toBe(true);
    expect(snap?.restore_tested_at).toBe(now.toISOString());

    // Outbox recorded the snapshot update for causal sync
    const outboxAfter = await db.outbox.count();
    expect(outboxAfter).toBeGreaterThan(outboxBefore);

    // Live user data untouched
    expect(await db.goals.count()).toBe(goalsBefore);
    expect(await db.actions.count()).toBe(actionsBefore);
    expect(await db.logs.count()).toBe(logsBefore);

    // Ephemeral restore-drill database deleted cleanly
    const dbNames = await Dexie.getDatabaseNames();
    const leaked = dbNames.filter((name) =>
      name.startsWith('mirror_restore_drill_'),
    );
    expect(leaked).toEqual([]);
  });
});

describe('In-Screen Weekly Export Reminder (§8.1)', () => {
  function makeProfile(overrides: Partial<ProfileRow>): ProfileRow {
    const iso = '2026-04-01T10:00:00.000Z';
    return {
      id: '00000000-0000-0000-0000-000000000000',
      locale: 'ar',
      timezone: 'Africa/Cairo',
      week_start: 6,
      rest_weekday: null,
      show_rate: true,
      schema_version: 1,
      onboarded_at: iso,
      last_export_at: null,
      export_reminder: true,
      created_at: iso,
      updated_at: iso,
      server_updated_at: iso,
      sync_seq: 0,
      ...overrides,
    };
  }

  it('handles disabled flag, empty data, snooze boundaries, onboarding >= 7d, last_export_at >= 7d, and timezone boundaries', async () => {
    const db = createTestDb();
    const baseNow = new Date('2026-04-15T10:00:00.000Z');

    // Empty database -> always false even if onboarded 14 days ago
    const emptyState = await loadAppState(db, {
      now: baseNow,
      todayOverride: '2026-04-15',
    });
    expect(
      shouldShowExportReminder(
        {
          ...emptyState,
          profile: makeProfile({ onboarded_at: '2026-04-01T08:00:00.000Z' }),
        },
        null,
      ),
    ).toBe(false);

    // Add 1 goal -> counts as real data even with 0 logs
    await goalsRepository.create(
      db,
      { name: 'هدف', measure_type: 'count', unit: 'صفحة', total_target: 50 },
      { now: baseNow },
    );
    const withGoal = await loadAppState(db, {
      now: baseNow,
      todayOverride: '2026-04-15',
    });

    // Disabled preference -> false
    expect(
      shouldShowExportReminder(
        {
          ...withGoal,
          profile: makeProfile({
            export_reminder: false,
            onboarded_at: '2026-04-01T08:00:00.000Z',
          }),
        },
        null,
      ),
    ).toBe(false);

    // Never exported: onboarded 6 days ago -> false; 7 days ago -> true
    expect(
      shouldShowExportReminder(
        {
          ...withGoal,
          profile: makeProfile({
            onboarded_at: '2026-04-09T08:00:00.000Z',
            last_export_at: null,
          }),
        },
        null,
      ),
    ).toBe(false);
    expect(
      shouldShowExportReminder(
        {
          ...withGoal,
          profile: makeProfile({
            onboarded_at: '2026-04-08T08:00:00.000Z',
            last_export_at: null,
          }),
        },
        null,
      ),
    ).toBe(true);

    // Never exported & null onboarded_at -> false
    expect(
      shouldShowExportReminder(
        {
          ...withGoal,
          profile: makeProfile({ onboarded_at: null, last_export_at: null }),
        },
        null,
      ),
    ).toBe(false);

    // Snooze covering today hides banner; expired snooze shows it again
    expect(
      shouldShowExportReminder(
        {
          ...withGoal,
          profile: makeProfile({
            last_export_at: '2026-04-01T08:00:00.000Z',
          }),
        },
        '2026-04-16',
      ),
    ).toBe(false);
    expect(
      shouldShowExportReminder(
        {
          ...withGoal,
          profile: makeProfile({
            last_export_at: '2026-04-01T08:00:00.000Z',
          }),
        },
        '2026-04-15',
      ),
    ).toBe(true);

    // Timezone check: 2026-04-08T22:30:00Z is 2026-04-09 in Africa/Cairo (UTC+2) -> 6 days ago on 2026-04-15
    expect(
      shouldShowExportReminder(
        {
          ...withGoal,
          profile: makeProfile({
            timezone: 'Africa/Cairo',
            last_export_at: '2026-04-08T22:30:00.000Z',
          }),
        },
        null,
      ),
    ).toBe(false);

    // Also works when user has only 1 action (0 goals, 0 logs)
    const dbAction = createTestDb();
    await actionsRepository.create(
      dbAction,
      {
        name: 'فعل مستقل',
        measure_type: 'count',
        unit: 'مرة',
        weekly_target: 7,
      },
      { now: baseNow },
    );
    const withAction = await loadAppState(dbAction, {
      now: baseNow,
      todayOverride: '2026-04-15',
    });
    expect(
      shouldShowExportReminder(
        {
          ...withAction,
          profile: makeProfile({
            last_export_at: '2026-04-08T08:00:00.000Z',
          }),
        },
        null,
      ),
    ).toBe(true);
  });
});
