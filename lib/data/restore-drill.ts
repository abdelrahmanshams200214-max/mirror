import { ALL_PUBLIC_TABLES } from '@/lib/data/constants';
import {
  createMirrorDatabase,
  type MirrorDatabase,
} from '@/lib/db/schema';
import type { PublicTableName } from '@/lib/supabase/types';
import {
  exportLocalBackup,
  importLocalBackup,
  validateImportBackup,
} from './export-import';
import {
  resolveActiveUserId,
  resolveNowDate,
  upsertRowWithOutbox,
} from './repositories/base';

export interface RestoreDrillTableDiff {
  table: PublicTableName;
  sourceCount: number;
  restoredCount: number;
}

export interface RestoreDrillResult {
  ok: boolean;
  snapshotId: string | null;
  sha256Matched: boolean;
  totalRowsChecked: number;
  tableDiffs: RestoreDrillTableDiff[];
  testedAt: string;
}

/**
 * Runs an isolated local restore drill (§8.1, §9.8):
 * 1. Exports live user data with a recorded `export_snapshots` row (`note: 'restore-drill'`).
 * 2. Restores into a completely isolated ephemeral Dexie database inside `try / finally`.
 * 3. Verifies SHA-256 parity and per-table row counts across all 22 non-`export_snapshots` tables.
 * 4. Deletes the ephemeral database cleanly regardless of outcome.
 * 5. Updates the live `export_snapshots` row (`restore_tested_at`, `restore_ok`) via outbox-preserving upsert.
 */
export async function runLocalRestoreDrill(
  db: MirrorDatabase,
  opts?: { userId?: string; now?: Date; timezone?: string },
): Promise<RestoreDrillResult> {
  const userId = await resolveActiveUserId(db, opts);
  const nowDate = resolveNowDate(opts);
  const nowIso = nowDate.toISOString();

  const exported = await exportLocalBackup(db, {
    userId,
    now: nowDate,
    timezone: opts?.timezone,
    note: 'restore-drill',
    recordSnapshot: true,
  });

  const nonSnapshotTables = ALL_PUBLIC_TABLES.filter(
    (name) => name !== 'export_snapshots',
  );

  let sha256Matched = false;
  let totalRowsChecked = 0;
  const tableDiffs: RestoreDrillTableDiff[] = [];

  for (const table of nonSnapshotTables) {
    totalRowsChecked += exported.recordCounts[table] ?? 0;
  }

  const tempDb = createMirrorDatabase(
    `mirror_restore_drill_${crypto.randomUUID()}`,
  );

  try {
    const validation = await validateImportBackup(exported.jsonText);
    if (validation.ok) {
      await importLocalBackup(tempDb, exported.jsonText, 'replace', {
        userId,
        now: nowDate,
      });
      const reexported = await exportLocalBackup(tempDb, {
        userId,
        now: nowDate,
        timezone: opts?.timezone,
        recordSnapshot: false,
      });

      sha256Matched = reexported.sha256 === exported.sha256;

      for (const table of nonSnapshotTables) {
        const sourceCount = exported.recordCounts[table] ?? 0;
        const restoredCount = reexported.recordCounts[table] ?? 0;
        if (sourceCount !== restoredCount) {
          tableDiffs.push({ table, sourceCount, restoredCount });
        }
      }
    }
  } catch {
    sha256Matched = false;
  } finally {
    tempDb.close();
    await tempDb.delete();
  }

  const ok = sha256Matched && tableDiffs.length === 0;

  if (exported.snapshot) {
    await upsertRowWithOutbox(
      db,
      'export_snapshots',
      {
        ...exported.snapshot,
        restore_tested_at: nowIso,
        restore_ok: ok,
      },
      { userId, now: nowDate },
    );
  }

  return {
    ok,
    snapshotId: exported.snapshot?.id ?? null,
    sha256Matched,
    totalRowsChecked,
    tableDiffs,
    testedAt: nowIso,
  };
}
