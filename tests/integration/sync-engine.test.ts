import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { Calc } from '@/lib/calc';
import {
  ALL_PUBLIC_TABLES,
  LOCAL_USER_ID,
  SYNC_PAGE_LIMIT,
  type SoftDeletableTableName,
} from '@/lib/data/constants';
import { ensureClosedWeekSnapshots } from '@/lib/data/frozen-snapshots';
import {
  actionsRepository,
  dayMarksRepository,
  getActiveUserId,
  goalsRepository,
  loadCalcContext,
  logsRepository,
  setActiveUserId,
  snapshotsRepository,
} from '@/lib/data/repositories';
import { uploadLocalDataToCloud } from '@/lib/db/cloud-upload';
import {
  createMirrorDatabase,
  type MirrorDatabase,
  type TableRowOf,
} from '@/lib/db/schema';
import { MirrorSyncEngine } from '@/lib/db/sync';
import type {
  LogCorrectionRpcParams,
  SnapshotRpcPayload,
  SyncTransport,
} from '@/lib/db/sync-transport';
import type {
  Json,
  LogRow,
  PublicTableName,
  SyncConflictRow,
} from '@/lib/supabase/types';

const openDbs: MirrorDatabase[] = [];

function createTestDb(label: string): MirrorDatabase {
  const db = createMirrorDatabase(`mirror_sync_${label}_${crypto.randomUUID()}`);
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

/**
 * Authoritative in-memory Postgres/Supabase simulator faithfully implementing:
 * - Global monotonic `sync_seq` across all 23 tables (ADR-04)
 * - Server-assigned `server_updated_at` (with optional frozen clock for equal-timestamp tests)
 * - `log_correction` RPC with `p_client_mutation_id` idempotency + scoped `sync_conflicts` (ADR-12, ADR-15 #5)
 * - `upload_local_snapshot` atomic commit with optional simulated failure (ADR-06)
 * - Bounded `sync_seq > afterSyncSeq ORDER BY sync_seq ASC LIMIT limit` pagination
 */
function getMockSnapshotNaturalKey(
  table: PublicTableName,
  row: Record<string, unknown>,
): string | null {
  if (table === 'week_targets') {
    return `${String(row.action_id)}|${String(row.week_start)}`;
  }
  if (table === 'week_snapshots') {
    return `${String(row.user_id)}|${String(row.week_start)}`;
  }
  if (table === 'goal_week_snapshots') {
    return `${String(row.goal_id)}|${String(row.week_start)}`;
  }
  return null;
}

class InMemoryCloudServer {
  private syncSeq = 0;
  private clockMs = Date.parse('2026-06-01T10:00:00.000Z');
  public frozenTimestamp: string | null = null;
  public failNextUpload = false;
  public ignoredSnapshotConflicts = 0;

  public readonly tables = new Map<
    PublicTableName,
    Map<string, Record<string, unknown>>
  >();

  public readonly upsertCalls: Array<{ table: PublicTableName; rowId: string }> =
    [];
  public readonly softDeleteCalls: Array<{
    table: SoftDeletableTableName;
    rowId: string;
  }> = [];
  public readonly rpcCorrectionCalls: LogCorrectionRpcParams[] = [];
  public readonly pullPageCalls: Array<{
    table: PublicTableName;
    afterSyncSeq: number;
    limit: number;
    returned: number;
  }> = [];

  constructor() {
    for (const tableName of ALL_PUBLIC_TABLES) {
      this.tables.set(tableName, new Map());
    }
  }

  private nextServerStamp(): { sync_seq: number; server_updated_at: string } {
    this.syncSeq += 1;
    if (this.frozenTimestamp) {
      return {
        sync_seq: this.syncSeq,
        server_updated_at: this.frozenTimestamp,
      };
    }
    this.clockMs += 1000;
    return {
      sync_seq: this.syncSeq,
      server_updated_at: new Date(this.clockMs).toISOString(),
    };
  }

  public putServerRow(
    table: PublicTableName,
    row: Record<string, unknown>,
  ): Record<string, unknown> {
    const stamp = this.nextServerStamp();
    const stamped: Record<string, unknown> = {
      ...row,
      sync_seq: stamp.sync_seq,
      server_updated_at: stamp.server_updated_at,
    };
    if (table === 'logs') {
      stamped.server_at = stamp.server_updated_at;
    }
    this.tables.get(table)!.set(String(stamped.id), stamped);
    return stamped;
  }

  public createTransportForUser(userId: string): SyncTransport {
    return {
      upsertRow: async <T extends PublicTableName>(
        table: T,
        row: Record<string, unknown>,
      ): Promise<TableRowOf<T> | null> => {
        this.upsertCalls.push({ table, rowId: String(row.id) });
        const owned: Record<string, unknown> = { ...row };
        if (table === 'profiles') {
          owned.id = userId;
        } else {
          owned.user_id = userId;
        }

        // Enforce Postgres composite UNIQUE constraints with `ignoreDuplicates: true` (ON CONFLICT DO NOTHING)
        const naturalKey = getMockSnapshotNaturalKey(table, owned);
        if (naturalKey !== null) {
          const store = this.tables.get(table)!;
          for (const existing of store.values()) {
            if (getMockSnapshotNaturalKey(table, existing) === naturalKey) {
              this.ignoredSnapshotConflicts += 1;
              return null;
            }
          }
        }

        const saved = this.putServerRow(table, owned);
        return saved as unknown as TableRowOf<T>;
      },

      softDeleteRow: async <T extends SoftDeletableTableName>(
        table: T,
        rowId: string,
        deletedAt: string,
        updatedAt: string,
      ): Promise<TableRowOf<T> | null> => {
        this.softDeleteCalls.push({ table, rowId });
        const store = this.tables.get(table)!;
        const existing = store.get(rowId);
        if (!existing || existing.user_id !== userId) return null;
        const patched: Record<string, unknown> = {
          ...existing,
          deleted_at: deletedAt,
        };
        if (table !== 'goal_completions') {
          patched.updated_at = updatedAt;
        }
        const saved = this.putServerRow(table, patched);
        return saved as unknown as TableRowOf<T>;
      },

      rpcLogCorrection: async (
        params: LogCorrectionRpcParams,
      ): Promise<LogRow> => {
        this.rpcCorrectionCalls.push(params);
        const logStore = this.tables.get('logs')!;

        // 1. Idempotency check by (user_id, p_client_mutation_id) (ADR-12)
        if (params.p_client_mutation_id) {
          for (const existing of logStore.values()) {
            if (
              existing.user_id === userId &&
              existing.client_mutation_id === params.p_client_mutation_id
            ) {
              return existing as unknown as LogRow;
            }
          }
        }

        // 2. Idempotency check by explicit id
        if (params.p_id) {
          const existing = logStore.get(params.p_id);
          if (existing && existing.user_id === userId) {
            return existing as unknown as LogRow;
          }
        }

        const vId = params.p_id ?? crypto.randomUUID();
        const supersedes = params.p_supersedes ?? [];

        // 3. Scoped conflict check matching 0002_guards.sql (ADR-15 #5)
        const candidates = Array.from(logStore.values())
          .filter((r) => {
            if (
              r.user_id !== userId ||
              r.action_id !== params.p_action_id ||
              r.log_date !== params.p_log_date ||
              r.kind !== 'correction' ||
              Boolean(r.voided) ||
              r.id === vId ||
              supersedes.includes(String(r.id))
            ) {
              return false;
            }
            if (params.p_scope === 'day') {
              return r.scope === 'day';
            }
            const rSup = Array.isArray(r.supersedes)
              ? (r.supersedes as string[])
              : [];
            return (
              r.scope === 'row' &&
              rSup.some((sid) => supersedes.includes(sid))
            );
          })
          .sort((a, b) => {
            const ta = String(a.server_updated_at);
            const tb = String(b.server_updated_at);
            if (ta !== tb) return tb.localeCompare(ta);
            return Number(b.sync_seq) - Number(a.sync_seq);
          });

        const vOther = candidates[0] ?? null;
        const loggedAt = params.p_logged_at ?? new Date().toISOString();

        const newRow = this.putServerRow('logs', {
          id: vId,
          user_id: userId,
          action_id: params.p_action_id,
          stage_id: null,
          log_date: params.p_log_date,
          logged_at: loggedAt,
          quantity: params.p_quantity,
          kind: 'correction',
          source: 'manual',
          scope: params.p_scope,
          supersedes,
          voided: false,
          voided_at: null,
          edited_at: null,
          seq: 0,
          note: params.p_note,
          client_mutation_id: params.p_client_mutation_id,
          created_at: loggedAt,
          updated_at: loggedAt,
          deleted_at: null,
        }) as unknown as LogRow;

        if (vOther) {
          const conflictId = crypto.randomUUID();
          const conflictRow: Omit<
            SyncConflictRow,
            'sync_seq' | 'server_updated_at'
          > = {
            id: conflictId,
            user_id: userId,
            table_name: 'logs',
            row_id: newRow.id,
            device_id: params.p_device_id,
            resolution: 'latest_server_wins',
            payload: {
              log_date: params.p_log_date,
              scope: params.p_scope,
              existing_id: String(vOther.id),
              existing_quantity: Number(vOther.quantity),
              existing_server_at: String(vOther.server_updated_at),
              new_quantity: newRow.quantity,
            },
            created_at: newRow.server_updated_at,
          };
          this.putServerRow(
            'sync_conflicts',
            conflictRow as unknown as Record<string, unknown>,
          );
        }

        return newRow;
      },

      pullPage: async <T extends PublicTableName>(
        table: T,
        afterSyncSeq: number,
        limit: number,
      ): Promise<TableRowOf<T>[]> => {
        const store = this.tables.get(table)!;
        const ownerCol = table === 'profiles' ? 'id' : 'user_id';
        const rows = Array.from(store.values())
          .filter(
            (r) =>
              r[ownerCol] === userId &&
              Number(r.sync_seq ?? 0) > afterSyncSeq,
          )
          .sort((a, b) => Number(a.sync_seq) - Number(b.sync_seq))
          .slice(0, limit);

        this.pullPageCalls.push({
          table,
          afterSyncSeq,
          limit,
          returned: rows.length,
        });

        return rows as unknown as TableRowOf<T>[];
      },

      uploadLocalSnapshot: async (payload: SnapshotRpcPayload): Promise<Json> => {
        if (this.failNextUpload) {
          this.failNextUpload = false;
          throw new Error('simulated_server_upload_error');
        }
        if (payload.profile) {
          this.putServerRow('profiles', {
            ...payload.profile,
            id: userId,
          });
        }
        for (const tableName of ALL_PUBLIC_TABLES) {
          if (tableName === 'profiles') continue;
          const rows = payload[tableName] ?? [];
          for (const row of rows) {
            this.putServerRow(tableName, {
              ...row,
              user_id: userId,
            });
          }
        }
        return { ok: true };
      },

      importUserSnapshot: async (
        payload: SnapshotRpcPayload,
        mode: 'replace' | 'merge',
      ): Promise<Json> => {
        if (mode === 'replace') {
          for (const tableName of ALL_PUBLIC_TABLES) {
            if (tableName === 'profiles' || tableName === 'export_snapshots') {
              continue;
            }
            const store = this.tables.get(tableName)!;
            for (const [id, r] of store.entries()) {
              if (r.user_id === userId) store.delete(id);
            }
          }
        }
        if (payload.profile) {
          this.putServerRow('profiles', { ...payload.profile, id: userId });
        }
        for (const tableName of ALL_PUBLIC_TABLES) {
          if (tableName === 'profiles') continue;
          for (const row of payload[tableName] ?? []) {
            this.putServerRow(tableName, { ...row, user_id: userId });
          }
        }
        return { ok: true, mode };
      },

      resetUserData: async (
        _confirmWord: string,
        exportSnapshotId: string,
      ): Promise<Json> => {
        for (const tableName of ALL_PUBLIC_TABLES) {
          if (tableName === 'profiles') continue;
          const store = this.tables.get(tableName)!;
          for (const [id, r] of store.entries()) {
            if (tableName === 'export_snapshots' && id === exportSnapshotId) {
              continue;
            }
            if (r.user_id === userId) store.delete(id);
          }
        }
        return { ok: true };
      },
    };
  }
}

describe('MirrorSyncEngine multi-device integration (ADR-04, ADR-06, ADR-12, ADR-16)', () => {
  it('syncs 10 offline writes from Device A to independent Device B in causal ++seq order without losing any row', async () => {
    const authUserId = '11111111-1111-4111-8111-111111111111';
    const server = new InMemoryCloudServer();
    const deviceA = createTestDb('deviceA');
    const deviceB = createTestDb('deviceB');

    await setActiveUserId(deviceA, authUserId);
    await setActiveUserId(deviceB, authUserId);

    let deviceAOnline = false;
    const engineA = new MirrorSyncEngine({
      db: deviceA,
      transport: server.createTransportForUser(authUserId),
      userId: authUserId,
      isOnline: () => deviceAOnline,
    });
    const engineB = new MirrorSyncEngine({
      db: deviceB,
      transport: server.createTransportForUser(authUserId),
      userId: authUserId,
      isOnline: () => true,
    });

    const fixedNow = new Date('2026-06-01T12:00:00.000Z');
    await snapshotsRepository.ensureProfile(
      deviceA,
      { locale: 'ar', timezone: 'Africa/Cairo' },
      { userId: authUserId, now: fixedNow },
    );
    const goal = await goalsRepository.create(
      deviceA,
      {
        name: 'قراءة 200 صفحة',
        measure_type: 'count',
        unit: 'صفحة',
        total_target: 200,
      },
      { userId: authUserId, now: fixedNow },
    );
    const { action } = await actionsRepository.create(
      deviceA,
      {
        goal_id: goal.id,
        measure_type: 'count',
        unit: 'صفحة',
        name: 'ورد قراءة يومي',
        starts_on: '2026-05-20',
        weekly_target: 70,
        points_weight: 2,
      },
      { userId: authUserId, now: fixedNow },
    );

    // 10 offline log writes on Device A
    for (let i = 1; i <= 10; i++) {
      await logsRepository.addEntry(
        deviceA,
        {
          action_id: action.id,
          log_date: '2026-06-01',
          quantity: 3,
          seq: i,
        },
        { userId: authUserId, now: fixedNow },
      );
    }

    // While offline: status shows offline + >= 10 pending, and syncAll does not burn attempts
    const offlineStatus = await engineA.syncAll();
    expect(offlineStatus.state).toBe('offline');
    expect(offlineStatus.pendingCount).toBeGreaterThanOrEqual(10);
    const queuedBeforeReconnect = await deviceA.outbox.toArray();
    expect(queuedBeforeReconnect.every((e) => e.attempts === 0)).toBe(true);

    // Reconnect Device A -> push in causal order
    deviceAOnline = true;
    const syncedA = await engineA.syncAll();
    expect(syncedA.state).toBe('idle');
    expect(syncedA.pendingCount).toBe(0);
    expect(syncedA.failedCount).toBe(0);

    // Verify causal push order: goal -> action -> action_targets/action_goal_links -> logs
    const pushedTables = server.upsertCalls.map((c) => c.table);
    expect(pushedTables.indexOf('goals')).toBeLessThan(
      pushedTables.indexOf('actions'),
    );
    expect(pushedTables.indexOf('actions')).toBeLessThan(
      pushedTables.indexOf('action_targets'),
    );
    expect(pushedTables.indexOf('actions')).toBeLessThan(
      pushedTables.indexOf('action_goal_links'),
    );
    expect(pushedTables.indexOf('action_goal_links')).toBeLessThan(
      pushedTables.indexOf('logs'),
    );

    // Device B pulls full state and sees identical goal, action, all 10 logs, and exact Calc sums
    const syncedB = await engineB.pullFullFromCloud();
    expect(syncedB.state).toBe('idle');
    expect(await deviceB.goals.count()).toBe(1);
    expect(await deviceB.actions.count()).toBe(1);
    expect(await deviceB.logs.count()).toBe(10);

    const ctxA = await loadCalcContext(deviceA, {
      userId: authUserId,
      todayOverride: '2026-06-01',
    });
    const ctxB = await loadCalcContext(deviceB, {
      userId: authUserId,
      todayOverride: '2026-06-01',
    });
    expect(Calc.dayTotal(ctxA.logs, action.id, '2026-06-01')).toBe(30);
    expect(Calc.dayTotal(ctxB.logs, action.id, '2026-06-01')).toBe(30);
    expect(Calc.ratio.goal(ctxB, (await deviceB.goals.get(goal.id))!)).toBe(15);
  });

  it('pulls 650 equal-timestamp rows across two bounded sync_seq pages (500 + 150) with zero dropped rows (ADR-04)', async () => {
    const authUserId = '22222222-2222-4222-8222-222222222222';
    const server = new InMemoryCloudServer();
    const deviceB = createTestDb('page650');
    await setActiveUserId(deviceB, authUserId);

    const actionId = crypto.randomUUID();
    const frozenTs = '2026-06-01T12:00:00.000Z';
    server.frozenTimestamp = frozenTs;

    server.putServerRow('actions', {
      id: actionId,
      user_id: authUserId,
      goal_id: null,
      measure_type: 'count',
      unit: 'صفحة',
      name: 'فعل ضخمة',
      recurrence: 'daily',
      days_of_week: null,
      times_per_week: null,
      interval_days: null,
      interval_anchor: null,
      starts_on: '2026-05-01',
      input_step: 1,
      is_paused: false,
      paused_until: null,
      sort_order: 0,
      unit_key: 'u_page',
      is_archived: false,
      stalled_ack_on: null,
      created_at: frozenTs,
      updated_at: frozenTs,
      deleted_at: null,
    });

    // Insert 650 log rows carrying the EXACT SAME server_updated_at timestamp!
    for (let i = 1; i <= 650; i++) {
      server.putServerRow('logs', {
        id: crypto.randomUUID(),
        user_id: authUserId,
        action_id: actionId,
        stage_id: null,
        log_date: '2026-06-01',
        logged_at: frozenTs,
        quantity: 1,
        kind: 'entry',
        source: 'manual',
        scope: null,
        supersedes: [],
        voided: false,
        voided_at: null,
        edited_at: null,
        seq: i,
        note: null,
        client_mutation_id: crypto.randomUUID(),
        created_at: frozenTs,
        updated_at: frozenTs,
        deleted_at: null,
      });
    }

    const engineB = new MirrorSyncEngine({
      db: deviceB,
      transport: server.createTransportForUser(authUserId),
      userId: authUserId,
      isOnline: () => true,
    });

    const summary = await engineB.syncAll();
    expect(summary.state).toBe('idle');

    // Verify exact 500 + 150 pagination across sync_seq
    const logPulls = server.pullPageCalls.filter((c) => c.table === 'logs');
    expect(logPulls).toHaveLength(2);
    expect(logPulls[0]!.limit).toBe(SYNC_PAGE_LIMIT);
    expect(logPulls[0]!.returned).toBe(500);
    expect(logPulls[1]!.returned).toBe(150);
    expect(logPulls[1]!.afterSyncSeq).toBeGreaterThan(logPulls[0]!.afterSyncSeq);

    // Every single one of the 650 equal-timestamp rows arrived cleanly
    expect(await deviceB.logs.count()).toBe(650);
    const allPulledLogs = await deviceB.logs.toArray();
    expect(new Set(allPulledLogs.map((l) => l.server_updated_at)).size).toBe(1);
    expect(Calc.dayTotal(allPulledLogs, actionId, '2026-06-01')).toBe(650);
  });

  it('propagates soft_delete tombstones cleanly from Device A to Device B without premature hard deletion', async () => {
    const authUserId = '33333333-3333-4333-8333-333333333333';
    const server = new InMemoryCloudServer();
    const deviceA = createTestDb('tombA');
    const deviceB = createTestDb('tombB');
    await setActiveUserId(deviceA, authUserId);
    await setActiveUserId(deviceB, authUserId);

    const engineA = new MirrorSyncEngine({
      db: deviceA,
      transport: server.createTransportForUser(authUserId),
      userId: authUserId,
      isOnline: () => true,
    });
    const engineB = new MirrorSyncEngine({
      db: deviceB,
      transport: server.createTransportForUser(authUserId),
      userId: authUserId,
      isOnline: () => true,
    });

    const t1 = new Date('2026-06-01T10:00:00.000Z');
    const mark = await dayMarksRepository.upsertMark(
      deviceA,
      { day_date: '2026-06-01', kind: 'rest', reason: null },
      { userId: authUserId, now: t1 },
    );
    await engineA.syncAll();
    await engineB.syncAll();
    expect((await deviceB.day_marks.get(mark.id))?.deleted_at).toBeNull();

    // Soft-delete on Device A -> tombstone synced -> Device B sees deleted_at != null
    const t2 = new Date('2026-06-01T11:00:00.000Z');
    await dayMarksRepository.softDeleteMark(deviceA, mark.id, {
      userId: authUserId,
      now: t2,
    });
    await engineA.syncAll();
    expect(server.softDeleteCalls).toHaveLength(1);
    expect(server.softDeleteCalls[0]).toMatchObject({
      table: 'day_marks',
      rowId: mark.id,
    });

    await engineB.syncAll();
    const tombB = await deviceB.day_marks.get(mark.id);
    expect(tombB).toBeDefined();
    expect(tombB?.deleted_at).not.toBeNull();
  });

  it('routes concurrent day corrections strictly through rpc_log_correction, records sync_conflicts, and enforces p_client_mutation_id idempotency (ADR-12, ADR-15 #5)', async () => {
    const authUserId = '44444444-4444-4444-8444-444444444444';
    const server = new InMemoryCloudServer();
    const deviceA = createTestDb('corrA');
    const deviceB = createTestDb('corrB');
    await setActiveUserId(deviceA, authUserId);
    await setActiveUserId(deviceB, authUserId);

    const transportA = server.createTransportForUser(authUserId);
    const transportB = server.createTransportForUser(authUserId);

    const engineA = new MirrorSyncEngine({
      db: deviceA,
      transport: transportA,
      userId: authUserId,
      isOnline: () => true,
    });
    const engineB = new MirrorSyncEngine({
      db: deviceB,
      transport: transportB,
      userId: authUserId,
      isOnline: () => true,
    });

    const t0 = new Date('2026-06-01T09:00:00.000Z');
    const { action } = await actionsRepository.create(
      deviceA,
      {
        measure_type: 'count',
        unit: 'صفحة',
        name: 'مراجعة',
        starts_on: '2026-06-01',
        weekly_target: 70,
      },
      { userId: authUserId, now: t0 },
    );
    const initialEntry = await logsRepository.addEntry(
      deviceA,
      { action_id: action.id, log_date: '2026-06-01', quantity: 5, seq: 1 },
      { userId: authUserId, now: t0 },
    );
    await engineA.syncAll();
    await engineB.syncAll();

    // Both Device A and Device B independently log day corrections offline
    const t1 = new Date('2026-06-01T10:00:00.000Z');
    const mutIdA = crypto.randomUUID();
    const mutIdB = crypto.randomUUID();
    const corrA = await logsRepository.addCorrection(
      deviceA,
      {
        action_id: action.id,
        log_date: '2026-06-01',
        quantity: 12,
        scope: 'day',
        supersedes: [initialEntry.id],
        seq: 2,
      },
      { userId: authUserId, now: t1, clientMutationId: mutIdA },
    );
    const corrB = await logsRepository.addCorrection(
      deviceB,
      {
        action_id: action.id,
        log_date: '2026-06-01',
        quantity: 18,
        scope: 'day',
        supersedes: [initialEntry.id],
        seq: 2,
      },
      { userId: authUserId, now: t1, clientMutationId: mutIdB },
    );

    const upsertsBefore = server.upsertCalls.length;
    await engineA.syncAll();
    await engineB.syncAll();

    // Corrections MUST NEVER use upsertRow; ONLY rpcLogCorrection!
    const correctionUpserts = server.upsertCalls
      .slice(upsertsBefore)
      .filter((c) => c.rowId === corrA.id || c.rowId === corrB.id);
    expect(correctionUpserts).toHaveLength(0);
    expect(server.rpcCorrectionCalls).toHaveLength(2);
    expect(server.rpcCorrectionCalls.map((c) => c.p_client_mutation_id)).toEqual([
      mutIdA,
      mutIdB,
    ]);

    // Replay Device B's exact p_client_mutation_id -> idempotent (0 duplicate log, 0 extra conflict!)
    const replayed = await transportB.rpcLogCorrection(
      server.rpcCorrectionCalls[1]!,
    );
    expect(replayed.id).toBe(corrB.id);
    expect(server.tables.get('logs')!.size).toBe(3); // initial entry + corrA + corrB
    expect(server.tables.get('sync_conflicts')!.size).toBe(1);

    // Sync Device A to pull Device B's correction & the conflict row
    await engineA.syncAll();
    const conflictsA = await deviceA.sync_conflicts.toArray();
    const conflictsB = await deviceB.sync_conflicts.toArray();
    expect(conflictsA).toHaveLength(1);
    expect(conflictsB).toHaveLength(1);
    expect(conflictsA[0]!.resolution).toBe('latest_server_wins');
    expect(conflictsA[0]!.payload).toMatchObject({
      log_date: '2026-06-01',
      existing_quantity: 12,
      new_quantity: 18,
    });

    // Latest server-timestamped correction wins (18) — NEVER summed (12 + 18 = 30)!
    expect(Calc.dayTotal(await deviceA.logs.toArray(), action.id, '2026-06-01')).toBe(
      18,
    );
    expect(Calc.dayTotal(await deviceB.logs.toArray(), action.id, '2026-06-01')).toBe(
      18,
    );
  });

  it('preserves 100% of LOCAL_USER_ID data and outbox on failed initial upload, then atomically migrates ownership on retry (ADR-06, ADR-16 #3)', async () => {
    const authUserId = '55555555-5555-4555-8555-555555555555';
    const server = new InMemoryCloudServer();
    const db = createTestDb('uploadAtomic');
    const fixedNow = new Date('2026-06-01T10:00:00.000Z');

    // User creates local anonymous data before signing in
    await snapshotsRepository.ensureProfile(
      db,
      { locale: 'ar', timezone: 'Africa/Cairo' },
      { now: fixedNow },
    );
    const goal = await goalsRepository.create(
      db,
      {
        name: 'هدف محلي قبل الحساب',
        measure_type: 'count',
        unit: 'صفحة',
        total_target: 100,
      },
      { now: fixedNow },
    );
    const { action } = await actionsRepository.create(
      db,
      {
        goal_id: goal.id,
        measure_type: 'count',
        unit: 'صفحة',
        name: 'قراءة محلية',
        starts_on: '2026-06-01',
        weekly_target: 35,
      },
      { now: fixedNow },
    );
    await logsRepository.addEntry(
      db,
      { action_id: action.id, log_date: '2026-06-01', quantity: 10, seq: 1 },
      { now: fixedNow },
    );

    const outboxBefore = await db.outbox.count();
    expect(outboxBefore).toBeGreaterThan(0);

    const transport = server.createTransportForUser(authUserId);
    const engine = new MirrorSyncEngine({
      db,
      transport,
      userId: authUserId,
      isOnline: () => true,
    });

    // 1. Simulate server upload failure -> ZERO local data lost, ownership stays LOCAL_USER_ID, outbox untouched!
    server.failNextUpload = true;
    const failedRes = await uploadLocalDataToCloud(db, transport, authUserId, {
      syncEngine: engine,
      nowIso: fixedNow.toISOString(),
    });
    expect(failedRes.ok).toBe(false);
    expect(await getActiveUserId(db)).toBe(LOCAL_USER_ID);
    expect((await db.goals.get(goal.id))?.user_id).toBe(LOCAL_USER_ID);
    expect((await db.logs.toArray())[0]?.user_id).toBe(LOCAL_USER_ID);
    expect(await db.outbox.count()).toBe(outboxBefore);

    // 2. Retry succeeds -> ownership rewritten to authUserId, pre-auth outbox cleared, sync_seq stamped!
    const successRes = await uploadLocalDataToCloud(db, transport, authUserId, {
      syncEngine: engine,
      nowIso: fixedNow.toISOString(),
    });
    expect(successRes.ok).toBe(true);
    expect(successRes.uploadedLocal).toBe(true);
    expect(await getActiveUserId(db)).toBe(authUserId);
    expect(await db.outbox.count()).toBe(0);
    expect((await db.goals.get(goal.id))?.user_id).toBe(authUserId);
    expect((await db.goals.get(goal.id))?.sync_seq).toBeGreaterThan(0);
    expect((await db.logs.toArray())[0]?.user_id).toBe(authUserId);
    expect((await db.logs.toArray())[0]?.sync_seq).toBeGreaterThan(0);
  });

  it('reconciles independent closed-week snapshots from Device A and Device B without duplicates or double-counting (P1-1)', async () => {
    const authUserId = '66666666-6666-4666-8666-666666666666';
    const server = new InMemoryCloudServer();
    const deviceA = createTestDb('snapA');
    const deviceB = createTestDb('snapB');

    await setActiveUserId(deviceA, authUserId);
    await setActiveUserId(deviceB, authUserId);

    const engineA = new MirrorSyncEngine({
      db: deviceA,
      transport: server.createTransportForUser(authUserId),
      userId: authUserId,
      isOnline: () => true,
    });
    const engineB = new MirrorSyncEngine({
      db: deviceB,
      transport: server.createTransportForUser(authUserId),
      userId: authUserId,
      isOnline: () => true,
    });

    // 2026-05-09 is Saturday; week 2026-05-09..2026-05-15 is strictly closed on 2026-05-20
    const createdAt = new Date('2026-05-09T09:00:00.000Z');
    const freezeTime = new Date('2026-05-20T09:00:00.000Z');
    const closedWs = '2026-05-09';

    await snapshotsRepository.ensureProfile(
      deviceA,
      { locale: 'ar', timezone: 'Africa/Cairo', week_start: 6 },
      { userId: authUserId, now: createdAt },
    );
    const goal = await goalsRepository.create(
      deviceA,
      {
        name: 'هدف مغلق الأسبوع',
        measure_type: 'count',
        unit: 'صفحة',
        total_target: 140,
      },
      { userId: authUserId, now: createdAt },
    );
    const { action } = await actionsRepository.create(
      deviceA,
      {
        goal_id: goal.id,
        measure_type: 'count',
        unit: 'صفحة',
        name: 'قراءة يومية',
        starts_on: closedWs,
        weekly_target: 70,
        points_weight: 2,
      },
      { userId: authUserId, now: createdAt },
    );
    await logsRepository.addEntry(
      deviceA,
      {
        action_id: action.id,
        log_date: '2026-05-11',
        quantity: 35,
        seq: 1,
      },
      { userId: authUserId, now: new Date('2026-05-11T10:00:00.000Z') },
    );

    // Sync underlying data so both devices independently observe the same unfrozen closed week
    await engineA.syncAll();
    await engineB.pullFullFromCloud();

    const ctxBeforeA = await loadCalcContext(deviceA, {
      userId: authUserId,
      todayOverride: '2026-05-20',
    });
    const ctxBeforeB = await loadCalcContext(deviceB, {
      userId: authUserId,
      todayOverride: '2026-05-20',
    });

    const freezeA = await ensureClosedWeekSnapshots(deviceA, ctxBeforeA, {
      userId: authUserId,
      timezone: 'Africa/Cairo',
      now: freezeTime,
    });
    const freezeB = await ensureClosedWeekSnapshots(deviceB, ctxBeforeB, {
      userId: authUserId,
      timezone: 'Africa/Cairo',
      now: freezeTime,
    });

    expect(freezeA.frozenWeeks).toEqual([closedWs]);
    expect(freezeB.frozenWeeks).toEqual([closedWs]);

    const localTargetA = (await deviceA.week_targets.toArray())[0]!;
    const localTargetB = (await deviceB.week_targets.toArray())[0]!;
    const localSnapA = (await deviceA.week_snapshots.toArray())[0]!;
    const localSnapB = (await deviceB.week_snapshots.toArray())[0]!;
    const localGoalSnapA = (await deviceA.goal_week_snapshots.toArray())[0]!;
    const localGoalSnapB = (await deviceB.goal_week_snapshots.toArray())[0]!;

    // Confirm both devices genuinely minted distinct UUIDs prior to sync
    expect(localTargetA.id).not.toBe(localTargetB.id);
    expect(localSnapA.id).not.toBe(localSnapB.id);
    expect(localGoalSnapA.id).not.toBe(localGoalSnapB.id);

    // Device A syncs first; Device B syncs second and hits ignoreDuplicates conflicts cleanly
    const syncedA = await engineA.syncAll();
    expect(syncedA.state).toBe('idle');
    expect(syncedA.failedCount).toBe(0);
    expect(syncedA.pendingCount).toBe(0);

    const syncedB = await engineB.syncAll();
    expect(syncedB.state).toBe('idle');
    expect(syncedB.failedCount).toBe(0);
    expect(syncedB.pendingCount).toBe(0);
    expect(server.ignoredSnapshotConflicts).toBe(3);

    // Server retains exactly 1 canonical row per natural key
    expect(server.tables.get('week_targets')!.size).toBe(1);
    expect(server.tables.get('week_snapshots')!.size).toBe(1);
    expect(server.tables.get('goal_week_snapshots')!.size).toBe(1);

    // Both devices contain EXACTLY 1 row per natural key with identical canonical server IDs
    const targetsA = await deviceA.week_targets.toArray();
    const targetsB = await deviceB.week_targets.toArray();
    const snapsA = await deviceA.week_snapshots.toArray();
    const snapsB = await deviceB.week_snapshots.toArray();
    const goalSnapsA = await deviceA.goal_week_snapshots.toArray();
    const goalSnapsB = await deviceB.goal_week_snapshots.toArray();

    expect(targetsA).toHaveLength(1);
    expect(targetsB).toHaveLength(1);
    expect(targetsB[0]!.id).toBe(targetsA[0]!.id);
    expect(targetsB[0]!.id).toBe(localTargetA.id);

    expect(snapsA).toHaveLength(1);
    expect(snapsB).toHaveLength(1);
    expect(snapsB[0]!.id).toBe(snapsA[0]!.id);
    expect(snapsB[0]!.id).toBe(localSnapA.id);

    expect(goalSnapsA).toHaveLength(1);
    expect(goalSnapsB).toHaveLength(1);
    expect(goalSnapsB[0]!.id).toBe(goalSnapsA[0]!.id);
    expect(goalSnapsB[0]!.id).toBe(localGoalSnapA.id);

    // Identical weekly points score with zero double-counting
    const ctxAfterA = await loadCalcContext(deviceA, {
      userId: authUserId,
      todayOverride: '2026-05-20',
    });
    const ctxAfterB = await loadCalcContext(deviceB, {
      userId: authUserId,
      todayOverride: '2026-05-20',
    });
    expect(Calc.points.score(ctxAfterA, closedWs)).toEqual(
      Calc.points.score(ctxAfterB, closedWs),
    );
    expect(Calc.points.score(ctxAfterB, closedWs).target).toBe(140);
    expect(Calc.points.score(ctxAfterB, closedWs).earned).toBe(70);
  });
});
