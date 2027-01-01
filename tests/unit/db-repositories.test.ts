import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { Calc, weekStartOf } from '@/lib/calc';
import {
  ALL_PUBLIC_TABLES,
  DEFAULT_UNIT,
  isSoftDeletableTable,
  LOCAL_USER_ID,
  SOFT_DELETABLE_TABLES,
  SYNC_PAGE_LIMIT,
  type SoftDeletableTableName,
} from '@/lib/data/constants';
import { DEV_SEED_IDS, seedDevDatabase } from '@/lib/data/dev-seed';
import {
  actionGoalLinksRepository,
  actionsRepository,
  assertSoftDeletableTable,
  dayMarksRepository,
  goalsRepository,
  loadCalcContext,
  logsRepository,
  negativesRepository,
  periodsRepository,
  snapshotsRepository,
  softDeleteRow,
  stageItemsRepository,
  templatesRepository,
  timerSessionsRepository,
} from '@/lib/data/repositories';
import {
  createActionSchema,
  createGoalSchema,
  createLogEntrySchema,
  createNegativeHabitSchema,
  normalizeLocalizedDigits,
  parseLocalizedNumber,
  unitSchema,
  upsertDayMarkSchema,
  uuidSchema,
} from '@/lib/data/validators';
import {
  clearLocalOutbox,
  enqueueOutboxMutation,
  listAllOutbox,
  listPendingOutbox,
} from '@/lib/db/outbox';
import { createMirrorDatabase, type MirrorDatabase } from '@/lib/db/schema';
import { buildSyncPullRequest } from '@/lib/db/sync';
import type { PublicTableName } from '@/lib/supabase/types';

const openDbs: MirrorDatabase[] = [];

function createTestDb(): MirrorDatabase {
  const db = createMirrorDatabase(`mirror_test_${crypto.randomUUID()}`);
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

function assertNoNaNOrInfinity(value: unknown, path = 'root'): void {
  if (typeof value === 'number') {
    expect(Number.isFinite(value), `${path} must be finite, got ${value}`).toBe(
      true,
    );
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, idx) =>
      assertNoNaNOrInfinity(item, `${path}[${idx}]`),
    );
    return;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      assertNoNaNOrInfinity(v, `${path}.${k}`);
    }
  }
}

describe('Dexie v1 schema, Outbox causal ++seq, Repositories & Dev Seed (Task 1.4, ADR-16)', () => {
  it('registers all 23 Supabase tables plus outbox (++seq, &client_mutation_id) and meta', async () => {
    const db = createTestDb();
    await db.open();
    const tableNames = db.tables.map((t) => t.name).sort();
    for (const expected of ALL_PUBLIC_TABLES) {
      expect(tableNames).toContain(expected);
    }
    expect(tableNames).toContain('outbox');
    expect(tableNames).toContain('meta');
    expect(ALL_PUBLIC_TABLES).toHaveLength(23);
    expect(SOFT_DELETABLE_TABLES).toHaveLength(12);
    expect(db.outbox.schema.primKey.auto).toBe(true);
    expect(db.outbox.schema.primKey.name).toBe('seq');
    expect(
      db.outbox.schema.indexes.some(
        (idx) => idx.name === 'client_mutation_id' && idx.unique,
      ),
    ).toBe(true);
  });

  it('atomically creates action + action_targets + action_goal_links with causal ++seq in the exact same millisecond', async () => {
    const db = createTestDb();
    const fixedNow = new Date('2026-03-15T10:00:00.000Z');

    const goal = await goalsRepository.create(
      db,
      {
        name: 'قراءة منهجية',
        measure_type: 'count',
        unit: 'صفحة',
        total_target: 300,
      },
      { now: fixedNow },
    );

    const { action, target, link } = await actionsRepository.create(
      db,
      {
        goal_id: goal.id,
        measure_type: 'count',
        unit: 'صفحة',
        name: 'ورد قراءة يومي',
        starts_on: '2026-03-15',
        weekly_target: 70,
        points_weight: 2,
      },
      { now: fixedNow },
    );

    expect(action.user_id).toBe(LOCAL_USER_ID);
    expect(target.action_id).toBe(action.id);
    expect(target.weekly_target).toBe(70);
    expect(link).not.toBeNull();
    expect(link?.action_id).toBe(action.id);
    expect(link?.goal_id).toBe(goal.id);

    const outbox = await listPendingOutbox(db);
    expect(outbox).toHaveLength(4);
    expect(outbox.map((e) => e.table)).toEqual([
      'goals',
      'actions',
      'action_targets',
      'action_goal_links',
    ]);
    // Exact same millisecond timestamp, yet strictly ascending causal ++seq!
    expect(new Set(outbox.map((e) => e.created_at)).size).toBe(1);
    const seqs = outbox.map((e) => e.seq ?? 0);
    expect(seqs[0]).toBeLessThan(seqs[1]!);
    expect(seqs[1]).toBeLessThan(seqs[2]!);
    expect(seqs[2]).toBeLessThan(seqs[3]!);

    // Unique &client_mutation_id prevents duplicate outbox enqueue
    const existingMutId = outbox[0]!.client_mutation_id;
    await expect(
      enqueueOutboxMutation(db, {
        clientMutationId: existingMutId,
        table: 'goals',
        rowId: goal.id,
        op: 'upsert',
        payload: {},
        nowIso: fixedNow.toISOString(),
      }),
    ).rejects.toThrow();
  });

  it('rolls back entire atomic transaction when a mid-transaction failure occurs (0 partial rows in entity or outbox)', async () => {
    const db = createTestDb();
    const fixedNow = new Date('2026-03-15T10:00:00.000Z');
    const duplicateMutationId = crypto.randomUUID();

    // Seed one outbox row occupying duplicateMutationId
    await goalsRepository.create(
      db,
      {
        name: 'هدف قائم',
        measure_type: 'count',
        unit: 'صفحة',
        total_target: 100,
      },
      { now: fixedNow, clientMutationId: duplicateMutationId },
    );

    // Trigger unique constraint failure on outbox INSIDE actionsRepository.create
    await expect(
      actionsRepository.create(
        db,
        {
          measure_type: 'count',
          unit: 'صفحة',
          name: 'فعل يجب أن يتراجع ذرّيًا',
          weekly_target: 14,
        },
        { now: fixedNow, clientMutationId: duplicateMutationId },
      ),
    ).rejects.toThrow();

    // Zero partial rows in actions, action_targets, action_goal_links, and outbox still has only the initial 1 row
    expect(await db.actions.count()).toBe(0);
    expect(await db.action_targets.count()).toBe(0);
    expect(await db.action_goal_links.count()).toBe(0);
    expect(await db.outbox.count()).toBe(1);

    // Also test explicit thrown error mid-transaction after inserting action + target
    await expect(
      db.transaction(
        'rw',
        [db.actions, db.action_targets, db.outbox],
        async () => {
          const aid = crypto.randomUUID();
          await db.actions.put({
            id: aid,
            user_id: LOCAL_USER_ID,
            goal_id: null,
            measure_type: 'count',
            unit: 'مرة',
            name: 'تراجع صريح',
            recurrence: 'daily',
            days_of_week: null,
            times_per_week: null,
            interval_days: null,
            interval_anchor: null,
            starts_on: '2026-03-15',
            input_step: 1,
            is_paused: false,
            paused_until: null,
            sort_order: 0,
            unit_key: 'u_time',
            is_archived: false,
            stalled_ack_on: null,
            created_at: fixedNow.toISOString(),
            updated_at: fixedNow.toISOString(),
            deleted_at: null,
            server_updated_at: fixedNow.toISOString(),
            sync_seq: 0,
          });
          await enqueueOutboxMutation(db, {
            clientMutationId: crypto.randomUUID(),
            table: 'actions',
            rowId: aid,
            op: 'upsert',
            payload: { id: aid },
            nowIso: fixedNow.toISOString(),
          });
          throw new Error('simulated_mid_tx_crash');
        },
      ),
    ).rejects.toThrow('simulated_mid_tx_crash');

    expect(await db.actions.count()).toBe(0);
    expect(await db.outbox.count()).toBe(1);
  });

  it('restricts softDelete strictly to the 12 soft-deletable tables and provides voidLog, rpc_log_correction, closeLink & discard (ADR-16 #2)', async () => {
    const db = createTestDb();
    const now = new Date('2026-03-15T12:00:00Z');

    // Verify exact 12 soft-deletable vs 11 non-soft-deletable tables
    const nonSoftDeletable = ALL_PUBLIC_TABLES.filter(
      (t) => !isSoftDeletableTable(t),
    );
    expect(nonSoftDeletable).toEqual([
      'profiles',
      'action_goal_links',
      'action_targets',
      'week_targets',
      'week_snapshots',
      'goal_week_snapshots',
      'timer_sessions',
      'goal_changes',
      'action_adjustments',
      'export_snapshots',
      'sync_conflicts',
    ]);

    for (const forbiddenTable of nonSoftDeletable) {
      expect(() => assertSoftDeletableTable(forbiddenTable)).toThrow(
        /softDelete is forbidden/,
      );
      await expect(
        softDeleteRow(
          db,
          forbiddenTable as unknown as SoftDeletableTableName,
          crypto.randomUUID(),
          { now },
        ),
      ).rejects.toThrow(/softDelete is forbidden/);
      await expect(
        enqueueOutboxMutation(db, {
          clientMutationId: crypto.randomUUID(),
          table: forbiddenTable as PublicTableName,
          rowId: crypto.randomUUID(),
          op: 'soft_delete',
          payload: {},
          nowIso: now.toISOString(),
        }),
      ).rejects.toThrow(/soft_delete is forbidden/);
    }

    // Exercise softDelete on soft-deletable entities + specialized operations on non-soft-deletable ones
    const period = await periodsRepository.create(
      db,
      { name: 'فترة أولى', starts_on: '2026-01-01', ends_on: '2026-06-30' },
      { now },
    );
    const goal = await goalsRepository.create(
      db,
      {
        period_id: period.id,
        name: 'هدف اختبار',
        measure_type: 'count',
        unit: 'صفحة',
        total_target: 100,
      },
      { now },
    );
    const stage = await stageItemsRepository.create(
      db,
      { goal_id: goal.id, name: 'مرحلة ١' },
      { now },
    );
    const { action, link } = await actionsRepository.create(
      db,
      {
        goal_id: goal.id,
        measure_type: 'count',
        unit: 'صفحة',
        name: 'فعل مرتبط',
        starts_on: '2026-03-01',
        weekly_target: 14,
      },
      { now },
    );

    // Logs: entry -> voidLog (keeps row & enqueues full-row upsert payload for Supabase NOT NULL columns!) + correction (routes via rpc_log_correction!)
    const log1 = await logsRepository.addEntry(
      db,
      { action_id: action.id, log_date: '2026-03-15', quantity: 5 },
      { now },
    );
    const voidMutationId = crypto.randomUUID();
    const voided = await logsRepository.voidLog(db, log1.id, {
      now,
      clientMutationId: voidMutationId,
    });
    expect(voided?.voided).toBe(true);
    expect(voided?.voided_at).toBeTruthy();
    expect(voided?.deleted_at).toBeNull();
    expect(await db.logs.get(log1.id)).toMatchObject({ voided: true });

    const voidOutboxEntry = (await listAllOutbox(db)).find(
      (entry) => entry.client_mutation_id === voidMutationId,
    );
    expect(voidOutboxEntry).toBeDefined();
    expect(voidOutboxEntry?.op).toBe('upsert');
    expect(voidOutboxEntry?.table).toBe('logs');
    expect(voidOutboxEntry?.payload).toEqual(voided);
    for (const requiredCol of [
      'id',
      'user_id',
      'action_id',
      'log_date',
      'logged_at',
      'server_at',
      'quantity',
      'kind',
      'source',
      'supersedes',
      'voided',
      'voided_at',
      'seq',
      'created_at',
      'updated_at',
      'server_updated_at',
      'sync_seq',
    ] as const) {
      expect(
        voidOutboxEntry?.payload[requiredCol],
        `voidLog outbox payload missing NOT NULL column "${requiredCol}"`,
      ).not.toBeUndefined();
      expect(
        voidOutboxEntry?.payload[requiredCol],
        `voidLog outbox payload has null for NOT NULL column "${requiredCol}"`,
      ).not.toBeNull();
    }

    const corr = await logsRepository.addCorrection(
      db,
      {
        action_id: action.id,
        log_date: '2026-03-15',
        quantity: 8,
        scope: 'row',
        supersedes: [log1.id],
      },
      { now },
    );
    expect(corr.kind).toBe('correction');

    // action_goal_links: closeLink rejects to_date < from_date, succeeds for >= from_date
    await expect(
      actionGoalLinksRepository.closeLink(db, link!.id, '2026-02-28', { now }),
    ).rejects.toThrow(/link_window_ordered/);
    const closed = await actionGoalLinksRepository.closeLink(
      db,
      link!.id,
      '2026-03-15',
      { now },
    );
    expect(closed?.to_date).toBe('2026-03-15');

    // timer_sessions: discard sets status='discarded' without deletion
    const session = await timerSessionsRepository.start(
      db,
      { action_id: action.id, log_date: '2026-03-15' },
      { now },
    );
    const discarded = await timerSessionsRepository.discard(db, session.id, {
      now,
    });
    expect(discarded?.status).toBe('discarded');
    expect(await db.timer_sessions.get(session.id)).toMatchObject({
      status: 'discarded',
    });

    // Soft-delete templates, stages, day marks, periods -> deleted_at set, row preserved
    const tmpl = await templatesRepository.create(
      db,
      {
        name: 'قالب شخصي',
        kind: 'action',
        payload: {
          name: 'قراءة يومية',
          measure_type: 'count',
          unit: 'صفحة',
          unit_key: 'u_page',
          weekly_target: 70,
          points_weight: 1,
          recurrence: 'daily',
          days_of_week: null,
          times_per_week: null,
          interval_days: null,
          input_step: 5,
        },
      },
      { now },
    );
    const deletedTmpl = await templatesRepository.softDelete(db, tmpl.id, {
      now,
    });
    expect(deletedTmpl?.deleted_at).toBeTruthy();
    expect(await templatesRepository.listActive(db)).toHaveLength(0);

    const deletedStage = await stageItemsRepository.softDelete(db, stage.id, {
      now,
    });
    expect(deletedStage?.deleted_at).toBeTruthy();

    // Exercise dayMarksRepository & negativesRepository upsert + softDelete
    const mark = await dayMarksRepository.upsertMark(
      db,
      { day_date: '2026-03-14', kind: 'justified', reason: 'none' },
      { now },
    );
    const updatedMark = await dayMarksRepository.upsertMark(
      db,
      { day_date: '2026-03-14', kind: 'rest', reason: null },
      { now },
    );
    expect(updatedMark.id).toBe(mark.id);
    expect((await dayMarksRepository.softDeleteMark(db, mark.id, { now }))?.deleted_at).toBeTruthy();

    const nh = await negativesRepository.createHabit(
      db,
      { name: 'سهر غير مخطط', weight: '٢٫٥' },
      { now },
    );
    expect(nh.weight).toBe(2.5);
    const occ = await negativesRepository.upsertOccurrence(
      db,
      { negative_id: nh.id, log_date: '2026-03-15', occurred: true, weight_applied: 2.5 },
      { now },
    );
    expect(occ.occurred).toBe(true);
    expect((await negativesRepository.softDeleteOccurrence(db, occ.id, { now }))?.deleted_at).toBeTruthy();
    expect((await negativesRepository.softDeleteHabit(db, nh.id, { now }))?.deleted_at).toBeTruthy();

    const outbox = await listAllOutbox(db);
    expect(outbox.some((e) => e.op === 'rpc_log_correction')).toBe(true);
    expect(outbox.some((e) => e.op === 'soft_delete')).toBe(true);

    // Clear pre-auth outbox helper (ADR-16 #3)
    await clearLocalOutbox(db);
    expect(await db.outbox.count()).toBe(0);
  });

  it('performs idempotent upsert on the same id without duplicating rows', async () => {
    const db = createTestDb();
    const fixedId = crypto.randomUUID();
    const now = new Date('2026-03-15T12:00:00Z');

    const g1 = await goalsRepository.create(
      db,
      {
        id: fixedId,
        name: 'الاسم الأول',
        measure_type: 'count',
        unit: 'صفحة',
        total_target: 100,
      },
      { now },
    );
    const g2 = await goalsRepository.upsert(
      db,
      { ...g1, name: 'الاسم المحدّث' },
      { now },
    );

    expect(g2.id).toBe(fixedId);
    expect(await db.goals.count()).toBe(1);
    expect((await db.goals.get(fixedId))?.name).toBe('الاسم المحدّث');
  });

  it('normalizes Arabic/Persian digits (٠-٩, ۰-۹, ٫), validates LOCAL_USER_ID, and enforces all schema bounds', async () => {
    expect(normalizeLocalizedDigits('١٢٫٥')).toBe('12.5');
    expect(normalizeLocalizedDigits('۱۲٫۵')).toBe('12.5');
    expect(normalizeLocalizedDigits('١٬٢٥٠٫٢٥')).toBe('1250.25');
    expect(parseLocalizedNumber('١٢٫٥')).toBe(12.5);
    expect(parseLocalizedNumber('۱۲٫۵')).toBe(12.5);
    expect(Number.isNaN(parseLocalizedNumber('abc'))).toBe(true);

    // LOCAL_USER_ID must pass UUID validation (ADR-16 #3)
    expect(uuidSchema.parse(LOCAL_USER_ID)).toBe(LOCAL_USER_ID);

    // Empty unit defaults to 'مرة'; > 24 chars fails
    expect(unitSchema.parse('')).toBe(DEFAULT_UNIT);
    expect(unitSchema.parse('   ')).toBe(DEFAULT_UNIT);
    expect(unitSchema.safeParse('أ'.repeat(25)).success).toBe(false);

    // Arabic digits accepted in Zod schemas for quantities & weights
    const parsedAction = createActionSchema.parse({
      measure_type: 'count',
      unit: 'صفحة',
      name: 'قراءة',
      weekly_target: '١٢٫٥',
      points_weight: '٢٫٥',
      input_step: '۰٫۵',
    });
    expect(parsedAction.weekly_target).toBe(12.5);
    expect(parsedAction.points_weight).toBe(2.5);
    expect(parsedAction.input_step).toBe(0.5);

    // Negative quantity, weight > 100, negative habit weight outside [0.5, 10] rejected
    expect(
      createLogEntrySchema.safeParse({
        action_id: crypto.randomUUID(),
        log_date: '2026-03-15',
        quantity: '-1',
      }).success,
    ).toBe(false);
    expect(
      createActionSchema.safeParse({
        measure_type: 'count',
        unit: 'صفحة',
        name: 'وزن مرفوض',
        weekly_target: 10,
        points_weight: 101,
      }).success,
    ).toBe(false);
    expect(
      createNegativeHabitSchema.safeParse({ name: 'عادة سلبية', weight: 0.4 })
        .success,
    ).toBe(false);
    expect(
      createNegativeHabitSchema.safeParse({ name: 'عادة سلبية', weight: 10.5 })
        .success,
    ).toBe(false);
    expect(
      createGoalSchema.safeParse({
        name: 'هدف وحدة طويلة',
        measure_type: 'count',
        unit: 'وحدة_طويلة_جدًا_تتجاوز_الحد_الأقصى',
        total_target: 10,
      }).success,
    ).toBe(false);

    // day_marks constraint: rest must have reason=null; justified must have reason!=null
    expect(
      upsertDayMarkSchema.safeParse({
        day_date: '2026-03-15',
        kind: 'rest',
        reason: 'travel',
      }).success,
    ).toBe(false);
    expect(
      upsertDayMarkSchema.safeParse({
        day_date: '2026-03-15',
        kind: 'justified',
        reason: null,
      }).success,
    ).toBe(false);
    expect(
      upsertDayMarkSchema.safeParse({
        day_date: '2026-03-15',
        kind: 'justified',
        reason: 'none',
      }).success,
    ).toBe(true);

    // Repository-level date guards: future log & log before linked goal creation (§10.12)
    const db = createTestDb();
    const now = new Date('2026-03-15T12:00:00Z');
    const { action } = await actionsRepository.create(
      db,
      {
        measure_type: 'count',
        unit: 'مرة',
        name: 'فعل اختبار',
        weekly_target: 7,
      },
      { now },
    );

    await expect(
      logsRepository.addEntry(
        db,
        { action_id: action.id, log_date: '2026-03-16', quantity: 1 },
        { now },
      ),
    ).rejects.toThrow(/future_log_not_allowed/);

    await expect(
      logsRepository.addEntry(
        db,
        {
          action_id: action.id,
          log_date: '2026-03-10',
          quantity: 1,
          goalCreatedLocalDate: '2026-03-12',
        },
        { now },
      ),
    ).rejects.toThrow(/log_before_goal_created/);

    // Sync cursor builder bounds
    expect(buildSyncPullRequest('logs', -5, 9999)).toEqual({
      table: 'logs',
      afterSyncSeq: 0,
      limit: SYNC_PAGE_LIMIT,
    });
  });

  it('runs dev-seed.ts idempotently and passes every seeded entity through lib/calc with 0 NaN and 0 Infinity', async () => {
    const db = createTestDb();
    const anchorDate = '2026-04-15';

    const first = await seedDevDatabase(db, { anchorDate });
    expect(first.seeded).toBe(true);
    expect(first.counts.periods).toBe(1);
    expect(first.counts.goals).toBe(3);
    expect(first.counts.actions).toBe(6);
    expect(first.counts.logs).toBeGreaterThanOrEqual(36);
    expect(first.counts.negativeHabits).toBe(2);

    // Idempotent second call must not duplicate rows
    const second = await seedDevDatabase(db, { anchorDate });
    expect(second.seeded).toBe(false);
    expect(second.alreadySeeded).toBe(true);
    expect(second.counts).toEqual(first.counts);

    // Ensure profile exists with valid IANA timezone
    const profile = await snapshotsRepository.ensureProfile(db, undefined, {
      skipOutbox: true,
    });
    expect(profile.timezone).toBe('Africa/Cairo');

    // Load CalcContext and run every calculation module -> 0 NaN / 0 Infinity
    const ctx = await loadCalcContext(db, { todayOverride: anchorDate });
    const currentWs = weekStartOf(anchorDate, ctx.weekStart);

    const score = Calc.points.score(ctx, currentWs);
    assertNoNaNOrInfinity(score, 'weekScore');
    expect(score.target).toBeGreaterThan(0);
    expect(score.earned).toBeGreaterThan(0);

    for (const goal of ctx.goals) {
      const ratio = Calc.ratio.detail(ctx, goal);
      const rate = Calc.rate.of(ctx, goal);
      assertNoNaNOrInfinity(ratio, `goalRatio(${goal.id})`);
      assertNoNaNOrInfinity(rate, `goalRate(${goal.id})`);
      expect(ratio.pct).not.toBeNull();
    }

    // Verify stages goal reflects 2 done / 3 active+done (cancelled-active excluded per §10.9) = 67%
    const stageGoal = ctx.goals.find((g) => g.id === DEV_SEED_IDS.goalStages)!;
    expect(Calc.ratio.goal(ctx, stageGoal)).toBe(67);

    // Verify period progress, consistency, streaks, stalled, obstacles, negative clean streak
    const period = ctx.periods[0]!;
    assertNoNaNOrInfinity(Calc.ratio.period(ctx, period), 'periodProgress');
    const consistency = Calc.consistency.detail(ctx, '2026-03-11', anchorDate);
    assertNoNaNOrInfinity(consistency, 'consistencyDetail');
    expect(consistency.pct).not.toBeNull();

    const bestStreaks = Calc.streak.bestByKind(ctx);
    assertNoNaNOrInfinity(bestStreaks, 'bestStreaks');
    expect(bestStreaks.days).not.toBeNull();
    expect(bestStreaks.weeks).not.toBeNull();
    expect(bestStreaks.cycles).not.toBeNull();

    const stalled = Calc.stalled.stalledActions(ctx);
    assertNoNaNOrInfinity(stalled, 'stalledActions');

    const obstacles = Calc.obstacles(ctx, '2026-03-11', anchorDate);
    assertNoNaNOrInfinity(obstacles, 'obstacleStats');
    expect(obstacles.totalJustifiedDays).toBe(5);

    for (const nh of ctx.negativeHabits) {
      const cs = Calc.negatives.cleanStreak(ctx, nh);
      assertNoNaNOrInfinity(cs, `cleanStreak(${nh.id})`);
    }
  });

  it('auto-resumes only expired paused actions (paused_until < today) and emits outbox upserts (P2-1)', async () => {
    const db = createTestDb();
    const today = '2026-04-15';
    const now = new Date('2026-04-15T09:00:00.000Z');

    const { action: expired } = await actionsRepository.create(
      db,
      {
        name: 'فعل منتهي الإيقاف',
        measure_type: 'count',
        unit: 'مرة',
        weekly_target: 7,
        is_paused: true,
        paused_until: '2026-04-14',
      },
      { now },
    );
    const { action: pausedUntilToday } = await actionsRepository.create(
      db,
      {
        name: 'فعل موقوف حتى اليوم',
        measure_type: 'count',
        unit: 'مرة',
        weekly_target: 7,
        is_paused: true,
        paused_until: '2026-04-15',
      },
      { now },
    );
    const { action: pausedFuture } = await actionsRepository.create(
      db,
      {
        name: 'فعل موقوف لموعد قادم',
        measure_type: 'count',
        unit: 'مرة',
        weekly_target: 7,
        is_paused: true,
        paused_until: '2026-04-20',
      },
      { now },
    );
    const { action: pausedIndefinite } = await actionsRepository.create(
      db,
      {
        name: 'فعل موقوف بلا نهاية',
        measure_type: 'count',
        unit: 'مرة',
        weekly_target: 7,
        is_paused: true,
        paused_until: null,
      },
      { now },
    );
    const { action: deletedExpired } = await actionsRepository.create(
      db,
      {
        name: 'فعل محذوف منتهي الإيقاف',
        measure_type: 'count',
        unit: 'مرة',
        weekly_target: 7,
        is_paused: true,
        paused_until: '2026-04-10',
      },
      { now },
    );
    await actionsRepository.softDelete(db, deletedExpired.id, { now });

    await clearLocalOutbox(db);

    const resumed = await actionsRepository.autoResumeExpiredPausedActions(
      db,
      today,
      { now },
    );

    expect(resumed.map((a) => a.id)).toEqual([expired.id]);
    expect(await db.actions.get(expired.id)).toMatchObject({
      is_paused: false,
      paused_until: null,
    });
    expect(await db.actions.get(pausedUntilToday.id)).toMatchObject({
      is_paused: true,
      paused_until: '2026-04-15',
    });
    expect(await db.actions.get(pausedFuture.id)).toMatchObject({
      is_paused: true,
      paused_until: '2026-04-20',
    });
    expect(await db.actions.get(pausedIndefinite.id)).toMatchObject({
      is_paused: true,
      paused_until: null,
    });
    expect(await db.actions.get(deletedExpired.id)).toMatchObject({
      is_paused: true,
      paused_until: '2026-04-10',
    });

    const outbox = await listPendingOutbox(db);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({
      table: 'actions',
      row_id: expired.id,
      op: 'upsert',
      payload: {
        id: expired.id,
        is_paused: false,
        paused_until: null,
      },
    });
  });
});
