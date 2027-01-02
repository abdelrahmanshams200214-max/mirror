import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { Calc } from '@/lib/calc';
import {
  actionsRepository,
  loadAppState,
  logsRepository,
  timerSessionsRepository,
} from '@/lib/data/repositories';
import {
  buildActionDaySessionsVM,
  classifyTimerDuration,
  computeElapsedSeconds,
  formatClockDuration,
  isTimerEligibleAction,
  parseUserDurationToIntegerSeconds,
  TIMER_CONFIRM_SECONDS,
  TIMER_STALE_REVIEW_SECONDS,
} from '@/lib/data/timer-helpers';
import { listAllOutbox } from '@/lib/db/outbox';
import { createMirrorDatabase, type MirrorDatabase } from '@/lib/db/schema';
import type { ActionRow } from '@/lib/supabase/types';

const openDbs: MirrorDatabase[] = [];

function createTestDb(): MirrorDatabase {
  const db = createMirrorDatabase(`mirror_timer_test_${crypto.randomUUID()}`);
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

async function seedDurationAction(
  db: MirrorDatabase,
  overrides: Partial<{
    name: string;
    unit: string;
    unit_key: string | null;
    measure_type: ActionRow['measure_type'];
    weekly_target: number;
    is_paused: boolean;
    is_archived: boolean;
  }> = {},
): Promise<ActionRow> {
  const res = await actionsRepository.create(
    db,
    {
      name: overrides.name ?? 'Deep study',
      measure_type: overrides.measure_type ?? 'duration',
      unit: overrides.unit ?? 'ساعة',
      unit_key: overrides.unit_key === undefined ? 'u_hour' : overrides.unit_key,
      weekly_target: overrides.weekly_target ?? 36000,
      points_weight: 2,
      input_step: 1800,
      starts_on: '2026-12-20',
      is_paused: overrides.is_paused ?? false,
      is_archived: overrides.is_archived ?? false,
    },
    { now: new Date('2026-12-30T08:00:00.000Z'), timezone: 'Africa/Cairo' },
  );
  return res.action;
}

describe('Duration timer helpers & eligibility (§8.2)', () => {
  it('marks only active u_hour and u_minute duration actions eligible', async () => {
    const db = createTestDb();
    const hourAction = await seedDurationAction(db, {
      unit: 'ساعة',
      unit_key: 'u_hour',
    });
    const minuteAction = await seedDurationAction(db, {
      unit: 'دقيقة',
      unit_key: 'u_minute',
      weekly_target: 18000,
    });
    const countAction = await seedDurationAction(db, {
      measure_type: 'count',
      unit: 'صفحة',
      unit_key: 'u_page',
      weekly_target: 50,
    });
    const stagesAction = await seedDurationAction(db, {
      measure_type: 'stages',
      unit: 'مرحلة',
      unit_key: 'u_stage',
      weekly_target: 2,
    });
    const customDuration = await seedDurationAction(db, {
      measure_type: 'duration',
      unit: 'حصة مطولة',
      unit_key: null,
      weekly_target: 5,
    });
    const pausedHour = await seedDurationAction(db, {
      unit: 'ساعة',
      unit_key: 'u_hour',
      is_paused: true,
    });
    const archivedMin = await seedDurationAction(db, {
      unit: 'دقيقة',
      unit_key: 'u_minute',
      is_archived: true,
      weekly_target: 600,
    });
    const deletedHour: ActionRow = {
      ...hourAction,
      deleted_at: '2026-12-30T09:00:00.000Z',
    };

    expect(isTimerEligibleAction(hourAction)).toBe(true);
    expect(isTimerEligibleAction(minuteAction)).toBe(true);
    expect(isTimerEligibleAction(countAction)).toBe(false);
    expect(isTimerEligibleAction(stagesAction)).toBe(false);
    expect(isTimerEligibleAction(customDuration)).toBe(false);
    expect(isTimerEligibleAction(pausedHour)).toBe(false);
    expect(isTimerEligibleAction(archivedMin)).toBe(false);
    expect(isTimerEligibleAction(deletedHour)).toBe(false);
  });

  it('computes deterministic wall-clock delta, classifications, HH:MM:SS, and localized parsing', () => {
    const startIso = '2026-12-31T20:00:00.000Z';
    expect(
      computeElapsedSeconds(startIso, Date.parse('2026-12-31T20:05:42.900Z')),
    ).toBe(342);
    expect(
      computeElapsedSeconds(startIso, Date.parse('2026-12-31T19:59:00.000Z')),
    ).toBe(0);
    expect(computeElapsedSeconds('not-a-date', Date.now())).toBe(0);

    expect(classifyTimerDuration(0)).toBe('normal');
    expect(classifyTimerDuration(TIMER_CONFIRM_SECONDS)).toBe('normal');
    expect(classifyTimerDuration(TIMER_CONFIRM_SECONDS + 1)).toBe(
      'confirm_over_8h',
    );
    expect(classifyTimerDuration(TIMER_STALE_REVIEW_SECONDS)).toBe(
      'confirm_over_8h',
    );
    expect(classifyTimerDuration(TIMER_STALE_REVIEW_SECONDS + 1)).toBe(
      'review_over_3d',
    );

    expect(formatClockDuration(0)).toBe('00:00:00');
    expect(formatClockDuration(65)).toBe('00:01:05');
    expect(formatClockDuration(3661)).toBe('01:01:01');
    expect(formatClockDuration(360_000)).toBe('100:00:00');
    expect(formatClockDuration(-12)).toBe('00:00:00');

    expect(
      parseUserDurationToIntegerSeconds('١٫٥', {
        measure_type: 'duration',
        unit_key: 'u_hour',
        unit: 'ساعة',
      }),
    ).toBe(5400);
    expect(
      parseUserDurationToIntegerSeconds('۲۵', {
        measure_type: 'duration',
        unit_key: 'u_minute',
        unit: 'دقيقة',
      }),
    ).toBe(1500);
    expect(
      parseUserDurationToIntegerSeconds('-3', {
        measure_type: 'duration',
        unit_key: 'u_hour',
        unit: 'ساعة',
      }),
    ).toBeNull();
  });
});

describe('timerSessionsRepository atomic transactions & causal outbox ordering', () => {
  it('writes logs BEFORE timer_sessions in outbox, stores canonical seconds, and keeps start day across midnight', async () => {
    const db = createTestDb();
    const action = await seedDurationAction(db, {
      unit: 'ساعة',
      unit_key: 'u_hour',
    });

    const started = await timerSessionsRepository.start(
      db,
      {
        action_id: action.id,
        log_date: '2026-12-31',
        started_at: '2026-12-31T21:45:00.000Z',
      },
      { now: new Date('2026-12-31T21:45:00.000Z'), timezone: 'Africa/Cairo' },
    );

    const completed = await timerSessionsRepository.completeWithLog(
      db,
      started.id,
      {
        endedAt: '2027-01-01T00:15:00.000Z',
        seconds: 1800,
        note: '  Midnight session  ',
      },
      { now: new Date('2027-01-01T00:15:00.000Z'), timezone: 'Africa/Cairo' },
    );

    expect(completed).not.toBeNull();
    expect(completed!.log.quantity).toBe(1800);
    expect(completed!.log.kind).toBe('entry');
    expect(completed!.log.source).toBe('timer');
    expect(completed!.log.log_date).toBe('2026-12-31');
    expect(completed!.log.logged_at).toBe('2027-01-01T00:15:00.000Z');
    expect(completed!.log.note).toBe('Midnight session');
    expect(completed!.log.voided).toBe(false);
    expect(completed!.session.status).toBe('done');
    expect(completed!.session.seconds).toBe(1800);
    expect(completed!.session.log_id).toBe(completed!.log.id);

    // Double-complete guard prevents duplicate logs
    const secondAttempt = await timerSessionsRepository.completeWithLog(
      db,
      started.id,
      { seconds: 1800 },
      { now: new Date('2027-01-01T00:16:00.000Z'), timezone: 'Africa/Cairo' },
    );
    expect(secondAttempt).toBeNull();

    // Verify strict causal outbox sequence: logs upsert BEFORE timer_sessions done upsert
    const outbox = await listAllOutbox(db);
    const logOutbox = outbox.find(
      (e) => e.table === 'logs' && e.row_id === completed!.log.id,
    );
    const doneSessionOutbox = outbox.filter(
      (e) => e.table === 'timer_sessions' && e.row_id === started.id,
    ).at(-1);

    expect(logOutbox).toBeDefined();
    expect(doneSessionOutbox).toBeDefined();
    expect(logOutbox!.op).toBe('upsert');
    expect(doneSessionOutbox!.op).toBe('upsert');
    expect(logOutbox!.seq!).toBeLessThan(doneSessionOutbox!.seq!);
    expect(logOutbox!.client_mutation_id).not.toBe(
      doneSessionOutbox!.client_mutation_id,
    );

    // Verify loadAppState exposes timerSessions for the active user
    const appState = await loadAppState(db, {
      now: new Date('2027-01-01T01:00:00.000Z'),
    });
    expect(appState.timerSessions).toHaveLength(1);
    expect(appState.timerSessions[0]!.id).toBe(started.id);
    expect(Calc.dayTotal(appState.ctx.logs, action.id, '2026-12-31')).toBe(
      1800,
    );
    expect(Calc.dayTotal(appState.ctx.logs, action.id, '2027-01-01')).toBe(0);
  });

  it('edits session via rpc_log_correction (scope row), updates timer_sessions.seconds, and reverts cleanly on Undo', async () => {
    const db = createTestDb();
    const action = await seedDurationAction(db, {
      unit: 'دقيقة',
      unit_key: 'u_minute',
      weekly_target: 18000,
    });

    const started = await timerSessionsRepository.start(
      db,
      { action_id: action.id, log_date: '2026-12-30' },
      { now: new Date('2026-12-30T10:00:00.000Z'), timezone: 'Africa/Cairo' },
    );
    const completed = await timerSessionsRepository.completeWithLog(
      db,
      started.id,
      { seconds: 600 },
      { now: new Date('2026-12-30T10:10:00.000Z'), timezone: 'Africa/Cairo' },
    );

    const edited = await timerSessionsRepository.editSessionQuantity(
      db,
      started.id,
      900,
      { now: new Date('2026-12-30T10:15:00.000Z'), timezone: 'Africa/Cairo' },
    );
    expect(edited).not.toBeNull();
    expect(edited!.previousSeconds).toBe(600);
    expect(edited!.correction.kind).toBe('correction');
    expect(edited!.correction.scope).toBe('row');
    expect(edited!.correction.supersedes).toEqual([completed!.log.id]);
    expect(edited!.correction.quantity).toBe(900);
    expect(edited!.session.seconds).toBe(900);

    const outboxAfterEdit = await listAllOutbox(db);
    const corrOutbox = outboxAfterEdit.find(
      (e) => e.row_id === edited!.correction.id,
    );
    const sessionEditOutbox = outboxAfterEdit
      .filter((e) => e.table === 'timer_sessions' && e.row_id === started.id)
      .at(-1);

    expect(corrOutbox?.op).toBe('rpc_log_correction');
    expect(sessionEditOutbox?.op).toBe('upsert');
    expect(corrOutbox!.seq!).toBeLessThan(sessionEditOutbox!.seq!);

    // Edit a second time at the exact same timestamp -> deterministic seq wins & chains supersedes (P2-1)
    const edited2 = await timerSessionsRepository.editSessionQuantity(
      db,
      started.id,
      1200,
      { now: new Date('2026-12-30T10:15:00.000Z'), timezone: 'Africa/Cairo' },
    );
    expect(edited2!.correction.seq).toBeGreaterThan(edited!.correction.seq);
    expect(edited2!.correction.supersedes).toEqual([
      completed!.log.id,
      edited!.correction.id,
    ]);

    let logs = await db.logs.toArray();
    expect(Calc.dayTotal(logs, action.id, '2026-12-30')).toBe(1200);

    // Revert the second edit (Undo) -> falls back to 900
    await timerSessionsRepository.revertSessionEdit(
      db,
      started.id,
      edited2!.correction.id,
      edited2!.previousSeconds,
      { now: new Date('2026-12-30T10:15:05.000Z'), timezone: 'Africa/Cairo' },
    );
    logs = await db.logs.toArray();
    const sessionAfterRevert = await db.timer_sessions.get(started.id);
    expect(sessionAfterRevert?.seconds).toBe(900);
    expect(Calc.dayTotal(logs, action.id, '2026-12-30')).toBe(900);
  });

  it('discards with void (zero hard delete) including linked row corrections and restores cleanly on Undo', async () => {
    const db = createTestDb();
    const action = await seedDurationAction(db, {
      unit: 'دقيقة',
      unit_key: 'u_minute',
      weekly_target: 18000,
    });

    const started = await timerSessionsRepository.start(
      db,
      { action_id: action.id, log_date: '2026-12-30' },
      { now: new Date('2026-12-30T12:00:00.000Z'), timezone: 'Africa/Cairo' },
    );
    const completed = await timerSessionsRepository.completeWithLog(
      db,
      started.id,
      { seconds: 1200 },
      { now: new Date('2026-12-30T12:20:00.000Z'), timezone: 'Africa/Cairo' },
    );
    const edited = await timerSessionsRepository.editSessionQuantity(
      db,
      started.id,
      1500,
      { now: new Date('2026-12-30T12:25:00.000Z'), timezone: 'Africa/Cairo' },
    );

    const discarded = await timerSessionsRepository.discardWithVoid(
      db,
      started.id,
      { now: new Date('2026-12-30T12:30:00.000Z'), timezone: 'Africa/Cairo' },
    );
    expect(discarded).not.toBeNull();
    expect(discarded!.session.status).toBe('discarded');
    expect(discarded!.voidedLog?.voided).toBe(true);
    expect(discarded!.voidedCorrectionIds).toEqual([edited!.correction.id]);

    // Zero hard deletes: all rows persist in Dexie
    expect(await db.timer_sessions.get(started.id)).toBeDefined();
    expect(await db.logs.get(completed!.log.id)).toBeDefined();
    expect(await db.logs.get(edited!.correction.id)).toBeDefined();
    expect(
      Calc.dayTotal(await db.logs.toArray(), action.id, '2026-12-30'),
    ).toBe(0);

    // Undo restores session, original log, and voided correction
    const restored = await timerSessionsRepository.restoreDiscardedSession(
      db,
      started.id,
      {
        now: new Date('2026-12-30T12:30:05.000Z'),
        timezone: 'Africa/Cairo',
        voidedCorrectionIds: discarded!.voidedCorrectionIds,
      },
    );
    expect(restored!.session.status).toBe('done');
    expect(restored!.restoredLog?.voided).toBe(false);
    expect(
      Calc.dayTotal(await db.logs.toArray(), action.id, '2026-12-30'),
    ).toBe(1500);

    // Running (unlogged) session discard + restore returns to running
    const running = await timerSessionsRepository.start(
      db,
      { action_id: action.id, log_date: '2026-12-30' },
      { now: new Date('2026-12-30T14:00:00.000Z'), timezone: 'Africa/Cairo' },
    );
    const discardedRun = await timerSessionsRepository.discardWithVoid(
      db,
      running.id,
      { now: new Date('2026-12-30T14:05:00.000Z'), timezone: 'Africa/Cairo' },
    );
    expect(discardedRun!.voidedLog).toBeNull();
    expect(discardedRun!.session.status).toBe('discarded');

    const restoredRun = await timerSessionsRepository.restoreDiscardedSession(
      db,
      running.id,
      { now: new Date('2026-12-30T14:05:03.000Z'), timezone: 'Africa/Cairo' },
    );
    expect(restoredRun!.session.status).toBe('running');
    expect(restoredRun!.session.ended_at).toBeNull();
  });

  it('buildActionDaySessionsVM excludes discarded sessions, honors row corrections & voids, and detects manual diffs', async () => {
    const db = createTestDb();
    const action = await seedDurationAction(db, {
      unit: 'دقيقة',
      unit_key: 'u_minute',
      weekly_target: 18000,
    });

    // Session 1: 30 min (1800s) then edited to 20 min (1200s)
    const s1 = await timerSessionsRepository.start(
      db,
      { action_id: action.id, log_date: '2026-12-30' },
      { now: new Date('2026-12-30T08:00:00.000Z'), timezone: 'Africa/Cairo' },
    );
    await timerSessionsRepository.completeWithLog(
      db,
      s1.id,
      { seconds: 1800 },
      { now: new Date('2026-12-30T08:30:00.000Z'), timezone: 'Africa/Cairo' },
    );
    await timerSessionsRepository.editSessionQuantity(db, s1.id, 1200, {
      now: new Date('2026-12-30T08:35:00.000Z'),
      timezone: 'Africa/Cairo',
    });

    // Session 2: 25 min (1500s) kept intact
    const s2 = await timerSessionsRepository.start(
      db,
      { action_id: action.id, log_date: '2026-12-30' },
      { now: new Date('2026-12-30T09:00:00.000Z'), timezone: 'Africa/Cairo' },
    );
    await timerSessionsRepository.completeWithLog(
      db,
      s2.id,
      { seconds: 1500 },
      { now: new Date('2026-12-30T09:25:00.000Z'), timezone: 'Africa/Cairo' },
    );

    // Session 3: discarded (must be excluded from list and sum)
    const s3 = await timerSessionsRepository.start(
      db,
      { action_id: action.id, log_date: '2026-12-30' },
      { now: new Date('2026-12-30T10:00:00.000Z'), timezone: 'Africa/Cairo' },
    );
    await timerSessionsRepository.discardWithVoid(db, s3.id, {
      now: new Date('2026-12-30T10:05:00.000Z'),
      timezone: 'Africa/Cairo',
    });

    // Match check before manual override: 1200 + 1500 = 2700s = 45 min
    let sessions = await db.timer_sessions.toArray();
    let logs = await db.logs.toArray();
    let vm = buildActionDaySessionsVM(action, sessions, logs, '2026-12-30');

    expect(vm.sessions.map((s) => s.id)).toEqual([s1.id, s2.id]);
    expect(vm.doneSessionsCount).toBe(2);
    expect(vm.sessions[0]!.isCorrected).toBe(true);
    expect(vm.sessions[0]!.effectiveSeconds).toBe(1200);
    expect(vm.sessions[0]!.effectiveUserQty).toBe(20);
    expect(vm.sessionsTotalCanonical).toBe(2700);
    expect(vm.sessionsTotalUser).toBe(45);
    expect(vm.hasManualDiff).toBe(false);
    expect(vm.manualDiffUser).toBe(0);

    // Apply direct day override to 60 min (3600s) -> +15 min manual diff
    await logsRepository.addCorrection(
      db,
      {
        action_id: action.id,
        log_date: '2026-12-30',
        quantity: 3600,
        scope: 'day',
        supersedes: [],
      },
      { now: new Date('2026-12-30T11:00:00.000Z'), timezone: 'Africa/Cairo' },
    );

    sessions = await db.timer_sessions.toArray();
    logs = await db.logs.toArray();
    vm = buildActionDaySessionsVM(action, sessions, logs, '2026-12-30');

    expect(vm.sessionsTotalCanonical).toBe(2700);
    expect(vm.dayTotalCanonical).toBe(3600);
    expect(vm.hasManualDiff).toBe(true);
    expect(vm.manualDiffUser).toBe(15);
  });
});
