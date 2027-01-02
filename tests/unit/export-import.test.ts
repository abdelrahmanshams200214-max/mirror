import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ALL_PUBLIC_TABLES,
  APP_VERSION,
  CURRENT_SCHEMA_VERSION,
  LOCAL_USER_ID,
  MAX_IMPORT_BYTES,
} from '@/lib/data/constants';
import { seedDevDatabase } from '@/lib/data/dev-seed';
import {
  exportLocalBackup,
  importLocalBackup,
  resetLocalData,
  validateImportBackup,
} from '@/lib/data/export-import';
import {
  getActiveUserId,
  goalsRepository,
  setActiveUserId,
  snapshotsRepository,
} from '@/lib/data/repositories';
import type { SyncTransport } from '@/lib/db/sync-transport';
import {
  createMirrorDatabase,
  getEntityTable,
  type MirrorDatabase,
} from '@/lib/db/schema';

const openDbs: MirrorDatabase[] = [];

function createTestDb(): MirrorDatabase {
  const db = createMirrorDatabase(`mirror_export_test_${crypto.randomUUID()}`);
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

describe('Export / Import JSON with canonical SHA-256, Zod path errors & Reset (§8.1, §10.18, P1-3)', () => {
  it('preserves exact bit-for-bit SHA-256 across export -> wipe -> replace import -> re-export', async () => {
    const db = createTestDb();
    const fixedNow = new Date('2026-04-15T10:00:00.000Z');
    await seedDevDatabase(db, { anchorDate: '2026-04-15' });
    await snapshotsRepository.ensureProfile(
      db,
      { locale: 'ar', timezone: 'Africa/Cairo', onboarded_at: fixedNow.toISOString() },
      { now: fixedNow, skipOutbox: true },
    );

    const exp1 = await exportLocalBackup(db, { now: fixedNow });
    expect(exp1.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(exp1.backup.schema_version).toBe(CURRENT_SCHEMA_VERSION);
    expect(exp1.backup.app_version).toBe(APP_VERSION);
    expect(Object.keys(exp1.backup.tables).sort()).toEqual(
      [...ALL_PUBLIC_TABLES].sort(),
    );
    expect(exp1.snapshot).not.toBeNull();

    // Completely wipe all tables in a brand-new database and restore via replace
    const db2 = createTestDb();
    await importLocalBackup(db2, exp1.jsonText, 'replace', { now: fixedNow });

    const exp2 = await exportLocalBackup(db2, { now: fixedNow });
    expect(exp2.sha256).toBe(exp1.sha256);
    expect(exp2.recordCounts.goals).toBe(exp1.recordCounts.goals);
    expect(exp2.recordCounts.actions).toBe(exp1.recordCounts.actions);
    expect(exp2.recordCounts.logs).toBe(exp1.recordCounts.logs);
  });

  it('rejects SHA-256 tamper, >10MB file, future schema_version, prototype pollution, and reports exact first invalid field path', async () => {
    const db = createTestDb();
    const now = new Date('2026-04-15T10:00:00.000Z');
    await goalsRepository.create(
      db,
      { name: 'هدف أول', measure_type: 'count', unit: 'صفحة', total_target: 100 },
      { now },
    );
    await goalsRepository.create(
      db,
      { name: 'هدف ثانٍ', measure_type: 'count', unit: 'صفحة', total_target: 200 },
      { now },
    );
    const exp = await exportLocalBackup(db, { now });

    // 1. Tamper with a single character without updating sha256 -> sha256_mismatch
    const tampered = JSON.parse(exp.jsonText);
    tampered.tables.goals[0].name = 'هدف معدّل دون تحديث البصمة';
    const resTamper = await validateImportBackup(JSON.stringify(tampered));
    expect(resTamper.ok).toBe(false);
    expect(resTamper.errorCode).toBe('sha256_mismatch');
    expect(resTamper.firstInvalidPath).toBe('sha256');

    // 2. Corrupt goals[1].unit (> 24 chars) -> exact first invalid field path "goals[1].unit"
    const badUnit = JSON.parse(exp.jsonText);
    delete badUnit.sha256;
    badUnit.tables.goals[1].unit = 'وحدة_طويلة_جدًا_تتجاوز_أربعة_وعشرين_حرفًا';
    const resUnit = await validateImportBackup(JSON.stringify(badUnit));
    expect(resUnit.ok).toBe(false);
    expect(resUnit.errorCode).toBe('invalid_schema');
    expect(resUnit.firstInvalidPath).toBe('goals[1].unit');

    // 3. Future schema_version > CURRENT_SCHEMA_VERSION
    const futureObj = JSON.parse(exp.jsonText);
    futureObj.schema_version = CURRENT_SCHEMA_VERSION + 1;
    const resFuture = await validateImportBackup(JSON.stringify(futureObj));
    expect(resFuture.ok).toBe(false);
    expect(resFuture.errorCode).toBe('future_schema_version');
    expect(resFuture.firstInvalidPath).toBe('schema_version');

    // 4. Oversized payload (> 10MB) rejected before JSON.parse
    const huge = 'x'.repeat(MAX_IMPORT_BYTES + 16);
    const resHuge = await validateImportBackup(huge);
    expect(resHuge.ok).toBe(false);
    expect(resHuge.errorCode).toBe('file_too_large');

    // 5. Prototype pollution key rejected
    const protoPayload = '{"schema_version":1,"exported_at":"2026-04-15T00:00:00Z","tables":{"__proto__":{"polluted":true}}}';
    const resProto = await validateImportBackup(protoPayload);
    expect(resProto.ok).toBe(false);
    expect(resProto.errorCode).toBe('unsafe_key');
  });

  it('saves an automatic pre-import snapshot and preserves export_snapshots during replace (P1-3), and supports merge mode', async () => {
    const db = createTestDb();
    const t1 = new Date('2026-04-15T09:00:00.000Z');
    const t2 = new Date('2026-04-15T10:00:00.000Z');

    const g1 = await goalsRepository.create(
      db,
      { name: 'هدف محلي أول', measure_type: 'count', unit: 'صفحة', total_target: 50 },
      { now: t1 },
    );
    const exp1 = await exportLocalBackup(db, { now: t1 });
    expect(await db.export_snapshots.count()).toBe(1);

    // Add a second local goal, then replace with exp1
    const g2 = await goalsRepository.create(
      db,
      { name: 'هدف محلي إضافي', measure_type: 'count', unit: 'صفحة', total_target: 80 },
      { now: t2 },
    );
    expect(await db.goals.count()).toBe(2);

    const replaceRes = await importLocalBackup(db, exp1.jsonText, 'replace', {
      now: t2,
    });
    expect(replaceRes.preImportSnapshot.note).toBe('pre-import-auto');
    expect(await db.goals.count()).toBe(1);
    expect((await db.goals.get(g1.id))?.name).toBe('هدف محلي أول');
    expect(await db.goals.get(g2.id)).toBeUndefined();

    // P1-3: Both the earlier manual snapshot AND the pre-import snapshot MUST survive replace!
    const snaps = await db.export_snapshots.toArray();
    expect(snaps.length).toBeGreaterThanOrEqual(2);
    expect(snaps.some((s) => s.note === 'manual-export')).toBe(true);
    expect(snaps.some((s) => s.note === 'pre-import-auto')).toBe(true);

    // Merge mode keeps existing goal AND imports new goal from another backup
    const dbOther = createTestDb();
    const g3 = await goalsRepository.create(
      dbOther,
      { name: 'هدف مدمج', measure_type: 'count', unit: 'صفحة', total_target: 120 },
      { now: t2 },
    );
    const expOther = await exportLocalBackup(dbOther, { now: t2 });
    await importLocalBackup(db, expOther.jsonText, 'merge', { now: t2 });
    expect(await db.goals.count()).toBe(2);
    expect((await db.goals.get(g1.id))?.name).toBe('هدف محلي أول');
    expect((await db.goals.get(g3.id))?.name).toBe('هدف مدمج');
  });

  it('requires fresh export snapshot and exact locale keyword before resetLocalData wipes tables', async () => {
    const db = createTestDb();
    const now = new Date('2026-04-15T10:00:00.000Z');
    await goalsRepository.create(
      db,
      { name: 'هدف قبل المسح', measure_type: 'count', unit: 'صفحة', total_target: 100 },
      { now },
    );
    const exp = await exportLocalBackup(db, { now });
    expect(exp.snapshot).not.toBeNull();

    await expect(
      resetLocalData(db, {
        confirmWord: 'wrong',
        locale: 'ar',
        exportSnapshotId: exp.snapshot!.id,
      }),
    ).rejects.toThrow(/reset_confirmation_mismatch/);

    await expect(
      resetLocalData(db, {
        confirmWord: 'مسح',
        locale: 'ar',
        exportSnapshotId: crypto.randomUUID(),
      }),
    ).rejects.toThrow(/reset_requires_export_snapshot/);

    await resetLocalData(db, {
      confirmWord: 'مسح',
      locale: 'ar',
      exportSnapshotId: exp.snapshot!.id,
    });

    for (const name of ALL_PUBLIC_TABLES) {
      const tbl = getEntityTable(db, name);
      expect(await tbl.count()).toBe(0);
    }
    expect(await db.outbox.count()).toBe(0);
    expect(await db.profiles.get(LOCAL_USER_ID)).toBeUndefined();
  });

  it('performs cloud-first atomic JSON import (replace & merge), rolls back safely on RPC failure, and prevents split-brain (P1-1)', async () => {
    const authUserId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const db = createTestDb();
    const t1 = new Date('2026-04-15T09:00:00.000Z');
    const t2 = new Date('2026-04-15T10:00:00.000Z');
    await setActiveUserId(db, authUserId, t1.toISOString());
    await snapshotsRepository.ensureProfile(
      db,
      { locale: 'ar', timezone: 'Africa/Cairo' },
      { userId: authUserId, now: t1, skipOutbox: true },
    );

    const existingGoal = await goalsRepository.create(
      db,
      { name: 'هدف قائم على السحابة', measure_type: 'count', unit: 'صفحة', total_target: 100 },
      { userId: authUserId, now: t1 },
    );
    const snapsBefore = await db.export_snapshots.count();

    // Prepare a backup authored under LOCAL_USER_ID to verify normalization to authUserId
    const sourceDb = createTestDb();
    const importedGoal = await goalsRepository.create(
      sourceDb,
      { name: 'هدف من النسخة', measure_type: 'count', unit: 'صفحة', total_target: 250 },
      { userId: LOCAL_USER_ID, now: t2 },
    );
    const backupExp = await exportLocalBackup(sourceDb, {
      userId: LOCAL_USER_ID,
      now: t2,
      recordSnapshot: false,
    });

    // 1. Failing transport -> Dexie MUST remain completely untouched (zero mutation, zero preImportSnapshot)
    const failingTransport: Pick<SyncTransport, 'importUserSnapshot'> = {
      importUserSnapshot: async () => {
        // Verify Dexie has NOT been mutated before the RPC rejects
        expect(await db.goals.count()).toBe(1);
        expect(await db.goals.get(existingGoal.id)).toBeDefined();
        expect(await db.goals.get(importedGoal.id)).toBeUndefined();
        expect(await db.export_snapshots.count()).toBe(snapsBefore);
        throw new Error('rpc_rejected');
      },
    };

    await expect(
      importLocalBackup(db, backupExp.jsonText, 'replace', {
        userId: authUserId,
        now: t2,
        transport: failingTransport as SyncTransport,
      }),
    ).rejects.toThrow(/cloud_import_error:rpc_rejected/);

    expect(await db.goals.count()).toBe(1);
    expect(await db.goals.get(existingGoal.id)).toBeDefined();
    expect(await db.goals.get(importedGoal.id)).toBeUndefined();
    expect(await db.export_snapshots.count()).toBe(snapsBefore);

    // 2. Succeeding transport in 'replace' mode -> cloud called FIRST with normalized authUserId & preImportSnapshot
    const calls: Array<{
      mode: 'replace' | 'merge';
      goalUserIds: unknown[];
      snapshotIds: unknown[];
    }> = [];
    let expectedGoalIdBeforeRpc = existingGoal.id;
    const okTransport: Pick<SyncTransport, 'importUserSnapshot'> = {
      importUserSnapshot: async (payload, mode) => {
        // Must still reflect pre-import Dexie state when RPC fires!
        expect(await db.goals.get(expectedGoalIdBeforeRpc)).toBeDefined();
        calls.push({
          mode,
          goalUserIds: payload.goals.map((g) => g.user_id),
          snapshotIds: payload.export_snapshots.map((s) => s.id),
        });
        return { ok: true };
      },
    };

    const replaceRes = await importLocalBackup(
      db,
      backupExp.jsonText,
      'replace',
      {
        userId: authUserId,
        now: t2,
        transport: okTransport as SyncTransport,
      },
    );
    expect(replaceRes.syncedToCloud).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.mode).toBe('replace');
    expect(calls[0]?.goalUserIds).toEqual([authUserId]);
    expect(calls[0]?.snapshotIds).toContain(replaceRes.preImportSnapshot.id);
    expect(await db.goals.count()).toBe(1);
    expect((await db.goals.get(importedGoal.id))?.user_id).toBe(authUserId);
    expect((await db.export_snapshots.get(replaceRes.preImportSnapshot.id))?.user_id).toBe(
      authUserId,
    );

    // 3. Succeeding transport in 'merge' mode -> preserves existing & adds new normalized to authUserId
    const extraDb = createTestDb();
    const extraGoal = await goalsRepository.create(
      extraDb,
      { name: 'هدف إضافي للدمج', measure_type: 'count', unit: 'صفحة', total_target: 60 },
      { userId: LOCAL_USER_ID, now: t2 },
    );
    const extraExp = await exportLocalBackup(extraDb, {
      userId: LOCAL_USER_ID,
      now: t2,
      recordSnapshot: false,
    });

    expectedGoalIdBeforeRpc = importedGoal.id;
    const mergeRes = await importLocalBackup(db, extraExp.jsonText, 'merge', {
      userId: authUserId,
      now: t2,
      transport: okTransport as SyncTransport,
    });
    expect(mergeRes.syncedToCloud).toBe(true);
    expect(calls).toHaveLength(2);
    expect(calls[1]?.mode).toBe('merge');
    expect(calls[1]?.goalUserIds).toEqual([authUserId]);
    expect(calls[1]?.snapshotIds).toContain(mergeRes.preImportSnapshot.id);
    expect(await db.goals.count()).toBe(2);
    expect((await db.goals.get(importedGoal.id))?.user_id).toBe(authUserId);
    expect((await db.goals.get(extraGoal.id))?.user_id).toBe(authUserId);
  });

  it('preserves active_user_id and export snapshot row during authenticated resetLocalData (P1-2)', async () => {
    const authUserId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const db = createTestDb();
    const now = new Date('2026-04-15T10:00:00.000Z');
    await setActiveUserId(db, authUserId, now.toISOString());
    await goalsRepository.create(
      db,
      { name: 'هدف قبل إعادة التعيين', measure_type: 'count', unit: 'صفحة', total_target: 100 },
      { userId: authUserId, now },
    );
    const exp = await exportLocalBackup(db, { userId: authUserId, now });
    expect(exp.snapshot).not.toBeNull();

    await resetLocalData(db, {
      confirmWord: 'RESET',
      locale: 'en',
      exportSnapshotId: exp.snapshot!.id,
      preserveAuthenticatedUser: {
        userId: authUserId,
        preservedSnapshot: exp.snapshot!,
      },
    });

    expect(await getActiveUserId(db)).toBe(authUserId);
    expect(await db.goals.count()).toBe(0);
    expect(await db.outbox.count()).toBe(0);
    expect(await db.export_snapshots.count()).toBe(1);
    const preserved = await db.export_snapshots.get(exp.snapshot!.id);
    expect(preserved?.id).toBe(exp.snapshot!.id);
    expect(preserved?.user_id).toBe(authUserId);
  });
});
