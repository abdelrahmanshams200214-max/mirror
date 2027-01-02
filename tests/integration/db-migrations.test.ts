import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { Client as PgClient } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'supabase/migrations');

const MIGRATION_FILES = [
  '0001_schema.sql',
  '0002_guards.sql',
  '0003_rls.sql',
  '0004_auth_profile_trigger.sql',
  '0005_atomic_sync_and_import_rpcs.sql',
  '0006_rls_initplan_and_fk_indexes.sql',
] as const;

const ALL_23_TABLES = [
  'profiles',
  'periods',
  'goals',
  'stage_items',
  'actions',
  'action_goal_links',
  'action_targets',
  'logs',
  'week_targets',
  'week_snapshots',
  'goal_week_snapshots',
  'goal_completions',
  'day_marks',
  'action_exceptions',
  'goal_links',
  'negative_habits',
  'negative_occurrences',
  'templates',
  'timer_sessions',
  'goal_changes',
  'action_adjustments',
  'export_snapshots',
  'sync_conflicts',
] as const;

function readMigration(name: (typeof MIGRATION_FILES)[number]): string {
  return fs.readFileSync(path.join(MIGRATIONS_DIR, name), 'utf8');
}

interface SqlDriver {
  kind: 'postgres' | 'pglite';
  hasBtreeGist: boolean;
  exec(sql: string): Promise<void>;
  query<T extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: T[] }>;
  close(): Promise<void>;
}

const TEST_AUTH_SHIM_SQL = `
  CREATE SCHEMA IF NOT EXISTS auth;
  CREATE TABLE IF NOT EXISTS auth.users (
    id uuid PRIMARY KEY
  );
  CREATE OR REPLACE FUNCTION auth.uid()
  RETURNS uuid
  LANGUAGE sql
  STABLE
  AS $$
    SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  $$;
  DO $$
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      CREATE ROLE anon NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      CREATE ROLE authenticated NOLOGIN;
    END IF;
  END $$;
  GRANT USAGE ON SCHEMA public TO authenticated;
  GRANT USAGE ON SCHEMA auth TO authenticated;
  GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;
`;

async function createSqlDriver(): Promise<SqlDriver> {
  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl) {
    const client = new PgClient({ connectionString: databaseUrl });
    await client.connect();
    return {
      kind: 'postgres',
      hasBtreeGist: true,
      async exec(sql: string) {
        await client.query(sql);
      },
      async query<T extends Record<string, unknown>>(
        sql: string,
        params?: unknown[],
      ) {
        const res = await client.query<T>(sql, params);
        return { rows: res.rows };
      },
      async close() {
        await client.end();
      },
    };
  }

  const db = new PGlite({
    extensions: {
      btree_gist,
      pgcrypto,
    },
  });
  await db.waitReady;

  return {
    kind: 'pglite',
    hasBtreeGist: true,
    async exec(sql: string) {
      await db.exec(sql);
    },
    async query<T extends Record<string, unknown>>(
      sql: string,
      params?: unknown[],
    ) {
      const res = await db.query<T>(sql, params);
      return { rows: res.rows };
    },
    async close() {
      await db.close();
    },
  };
}

describe('Layer 1: Static SQL structural & security assertions (0001..0006)', () => {
  const m1 = readMigration('0001_schema.sql');
  const m2 = readMigration('0002_guards.sql');
  const m3 = readMigration('0003_rls.sql');
  const m4 = readMigration('0004_auth_profile_trigger.sql');
  const m5 = readMigration('0005_atomic_sync_and_import_rpcs.sql');
  const m6 = readMigration('0006_rls_initplan_and_fk_indexes.sql');

  it('defines all 23 tables with server_updated_at, sync_seq, and sync_seq indexes', () => {
    expect(fs.readdirSync(MIGRATIONS_DIR).sort()).toEqual([...MIGRATION_FILES]);
    expect(m1).toContain('CREATE SEQUENCE IF NOT EXISTS public.global_sync_seq');
    for (const table of ALL_23_TABLES) {
      expect(m1).toContain(`CREATE TABLE IF NOT EXISTS public.${table}`);
    }
    expect((m1.match(/server_updated_at\s+timestamptz NOT NULL DEFAULT now\(\)/g) ?? []).length).toBe(23);
    expect((m1.match(/sync_seq\s+bigint NOT NULL DEFAULT nextval\('public\.global_sync_seq'\)/g) ?? []).length).toBe(23);
    expect(m1).toContain('periods_no_overlap');
    expect(m1).toContain('DEFERRABLE INITIALLY DEFERRED');
    expect(m1).toContain('logs_one_per_stage');
    expect(m1).toContain('logs_user_mutation_uidx');
    expect(m1).toContain('day_marks_kind_reason');
    expect((m1.match(/char_length\(unit\) BETWEEN 1 AND 24/g) ?? []).length).toBe(2);
  });

  it('hardens all 0002 guards, SET search_path, freeze_week 3 tables, and log_correction grants', () => {
    expect(m2).toContain('set_server_stamp()');
    expect(m2).toContain('validate_profile_timezone()');
    expect(m2).toContain('pg_timezone_names');
    expect(m2).toContain('assert_same_owner()');
    expect(m2).toContain('check_goal_hierarchy()');
    expect(m2).toContain('lock_measure_type()');
    expect(m2).toContain('check_link()');
    expect(m2).toContain('app.snapshot_restore');
    expect(m2).toContain('reject_future_log()');
    expect(m2).toContain("s.status = 'cancelled' AND s.completed_on IS NOT NULL");
    expect(m2).toContain('BEFORE UPDATE OR DELETE ON public.week_targets');
    expect(m2).toContain('BEFORE UPDATE OR DELETE ON public.week_snapshots');
    expect(m2).toContain('BEFORE UPDATE OR DELETE ON public.goal_week_snapshots');
    expect(m2).toContain('protect_logs_immutable_columns()');
    expect(m2).toContain('p_client_mutation_id uuid DEFAULT NULL');
    expect(m2).toContain('REVOKE ALL ON FUNCTION public.log_correction');
    expect((m2.match(/SET search_path = public/g) ?? []).length).toBeGreaterThanOrEqual(12);
  });

  it('enables RLS on all 23 tables, revokes anon, and hardens 0004 & 0005', () => {
    for (const table of ALL_23_TABLES) {
      expect(m3).toMatch(new RegExp(`ALTER TABLE public\\.${table}\\s+ENABLE ROW LEVEL SECURITY;`));
    }
    expect(m3).toContain('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, PUBLIC;');
    expect(m3).toContain('REVOKE ALL ON SEQUENCE public.global_sync_seq FROM anon, PUBLIC;');

    expect(m4).toContain('SECURITY DEFINER');
    expect(m4).toContain('SET search_path = public');
    expect(m4).toContain('REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;');

    expect(m5).toContain('SECURITY INVOKER');
    expect(m5).toContain('pg_advisory_xact_lock');
    expect(m5).toContain('10485760');
    expect(m5).toContain('50000');
    expect(m5).toContain("set_config('app.allow_account_reset', 'off', true)");
    expect(m5).toContain("set_config('app.snapshot_restore', 'off', true)");
    expect(m5).toContain('p_export_snapshot_id uuid');

    // 0006: initplan RLS policies & 4 FK covering indexes
    expect(m6).toContain('DROP POLICY IF EXISTS profiles_self ON public.profiles');
    expect(m6).toContain('(select auth.uid())');
    expect(m6).toContain('periods_main_goal_idx');
    expect(m6).toContain('timer_sessions_action_idx');
    expect(m6).toContain('timer_sessions_log_idx');
    expect(m6).toContain('action_adjustments_action_idx');
  });
});

describe('Layer 2: Live PostgreSQL execution (PGlite locally / postgres:16 in CI)', () => {
  let db: SqlDriver;
  const USER_A = '11111111-1111-4111-8111-111111111111';
  const USER_B = '22222222-2222-4222-8222-222222222222';
  const PERIOD_A = '33333333-3333-4333-8333-333333333331';
  const GOAL_PARENT = '44444444-4444-4444-8444-444444444441';
  const GOAL_CHILD = '44444444-4444-4444-8444-444444444442';
  const GOAL_STAGES = '44444444-4444-4444-8444-444444444443';
  const ACTION_A = '55555555-5555-4555-8555-555555555551';
  const LINK_A = '66666666-6666-4666-8666-666666666661';

  async function asRole<T>(
    role: 'authenticated' | 'anon',
    userId: string | null,
    fn: () => Promise<T>,
  ): Promise<T> {
    await db.exec('BEGIN');
    try {
      await db.exec(`SET LOCAL ROLE ${role}`);
      if (userId) {
        await db.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [
          userId,
        ]);
      } else {
        await db.query("SELECT set_config('request.jwt.claim.sub', '', true)");
      }
      const res = await fn();
      await db.exec('COMMIT');
      return res;
    } catch (err) {
      await db.exec('ROLLBACK');
      throw err;
    }
  }

  beforeAll(async () => {
    db = await createSqlDriver();
    await db.exec(TEST_AUTH_SHIM_SQL);

    await db.exec(readMigration('0001_schema.sql'));
    await db.exec(readMigration('0002_guards.sql'));
    await db.exec(readMigration('0003_rls.sql'));
    await db.exec(readMigration('0004_auth_profile_trigger.sql'));
    await db.exec(readMigration('0005_atomic_sync_and_import_rpcs.sql'));
    await db.exec(readMigration('0006_rls_initplan_and_fk_indexes.sql'));
    // Execute 0006 a second time to verify idempotency
    await db.exec(readMigration('0006_rls_initplan_and_fk_indexes.sql'));

    // Seed two auth users (triggers 0004 handle_new_user -> public.profiles)
    await db.query('INSERT INTO auth.users (id) VALUES ($1), ($2) ON CONFLICT DO NOTHING', [
      USER_A,
      USER_B,
    ]);
  });

  afterAll(async () => {
    await db.close();
  });

  it('0004 creates profiles automatically and 0002 validates IANA timezones', async () => {
    const res = await db.query<{ id: string; timezone: string }>(
      'SELECT id, timezone FROM public.profiles ORDER BY id',
    );
    expect(res.rows.map((r) => r.id)).toEqual([USER_A, USER_B]);
    expect(res.rows[0]?.timezone).toBe('Africa/Cairo');

    await expect(
      asRole('authenticated', USER_A, () =>
        db.query("UPDATE public.profiles SET timezone = 'Invalid/Timezone' WHERE id = $1", [
          USER_A,
        ]),
      ),
    ).rejects.toThrow(/invalid_timezone/);
  });

  it('enforces period overlap exclusion when btree_gist is available', async () => {
    await asRole('authenticated', USER_A, async () => {
      await db.query(
        `INSERT INTO public.periods (id, user_id, name, starts_on, ends_on)
         VALUES ($1, $2, 'Q1', '2026-01-01', '2026-03-31')`,
        [PERIOD_A, USER_A],
      );
    });

    if (db.hasBtreeGist) {
      await expect(
        asRole('authenticated', USER_A, () =>
          db.query(
            `INSERT INTO public.periods (user_id, name, starts_on, ends_on)
             VALUES ($1, 'Overlap', '2026-03-15', '2026-06-30')`,
            [USER_A],
          ),
        ),
      ).rejects.toThrow();
    } else {
      // Documented explicitly per ADR-17 when running in WASM PGlite without btree_gist
      expect(db.kind).toBe('pglite');
    }
  });

  it('enforces bidirectional goal hierarchy (ADR-15 #3) and lock_measure_type after link/log (ADR-15 #4)', async () => {
    await asRole('authenticated', USER_A, async () => {
      await db.query(
        `INSERT INTO public.goals (id, user_id, period_id, name, measure_type, unit, total_target)
         VALUES ($1, $2, $3, 'Parent Goal', 'count', 'صفحة', 600)`,
        [GOAL_PARENT, USER_A, PERIOD_A],
      );
      await db.query(
        `INSERT INTO public.goals (id, user_id, period_id, parent_goal_id, name, measure_type, unit, total_target)
         VALUES ($1, $2, $3, $4, 'Child Goal', 'count', 'صفحة', 200)`,
        [GOAL_CHILD, USER_A, PERIOD_A, GOAL_PARENT],
      );
    });

    // Top-down depth-3 rejected
    await expect(
      asRole('authenticated', USER_A, () =>
        db.query(
          `INSERT INTO public.goals (user_id, parent_goal_id, name, measure_type, unit, total_target)
           VALUES ($1, $2, 'Grandchild', 'count', 'صفحة', 50)`,
          [USER_A, GOAL_CHILD],
        ),
      ),
    ).rejects.toThrow(/goal_depth_exceeded/);

    // Bottom-up depth-3 rejected (re-parenting a parent that already has children)
    const root2 = '44444444-4444-4444-8444-444444444499';
    await asRole('authenticated', USER_A, () =>
      db.query(
        `INSERT INTO public.goals (id, user_id, name, measure_type, unit, total_target)
         VALUES ($1, $2, 'Another Root', 'count', 'صفحة', 1000)`,
        [root2, USER_A],
      ),
    );
    await expect(
      asRole('authenticated', USER_A, () =>
        db.query('UPDATE public.goals SET parent_goal_id = $1 WHERE id = $2', [
          root2,
          GOAL_PARENT,
        ]),
      ),
    ).rejects.toThrow(/goal_depth_exceeded/);

    // Action unit editable before link/log, locked after link
    await asRole('authenticated', USER_A, async () => {
      await db.query(
        `INSERT INTO public.actions (id, user_id, measure_type, unit, name, starts_on)
         VALUES ($1, $2, 'count', 'مرة', 'Daily Reading', '2026-01-01')`,
        [ACTION_A, USER_A],
      );
      await db.query("UPDATE public.actions SET unit = 'صفحة' WHERE id = $1", [
        ACTION_A,
      ]);
      await db.query(
        `INSERT INTO public.action_goal_links (id, user_id, action_id, goal_id, from_date)
         VALUES ($1, $2, $3, $4, '2026-01-01')`,
        [LINK_A, USER_A, ACTION_A, GOAL_CHILD],
      );
    });

    await expect(
      asRole('authenticated', USER_A, () =>
        db.query("UPDATE public.actions SET unit = 'آية' WHERE id = $1", [
          ACTION_A,
        ]),
      ),
    ).rejects.toThrow(/measure_locked_after_link/);

    // Goal measure_type/unit locked after an action is linked via action_goal_links (even before first log)
    await expect(
      asRole('authenticated', USER_A, () =>
        db.query(
          "UPDATE public.goals SET measure_type = 'duration', unit = 'ساعة' WHERE id = $1",
          [GOAL_CHILD],
        ),
      ),
    ).rejects.toThrow(/measure_locked_after_link/);

    // Goal measure_type/unit editable before link, then locked once linked directly via actions.goal_id (before first log)
    const goalDirect = '44444444-4444-4444-8444-444444444488';
    const actionDirect = '55555555-5555-4555-8555-555555555588';
    await asRole('authenticated', USER_A, async () => {
      await db.query(
        `INSERT INTO public.goals (id, user_id, name, measure_type, unit, total_target)
         VALUES ($1, $2, 'Direct Link Goal', 'count', 'صفحة', 100)`,
        [goalDirect, USER_A],
      );
      await db.query("UPDATE public.goals SET unit = 'فصل' WHERE id = $1", [
        goalDirect,
      ]);
      await db.query(
        `INSERT INTO public.actions (id, user_id, goal_id, measure_type, unit, name, starts_on)
         VALUES ($1, $2, $3, 'count', 'فصل', 'Direct Action', '2026-01-01')`,
        [actionDirect, USER_A, goalDirect],
      );
    });

    await expect(
      asRole('authenticated', USER_A, () =>
        db.query(
          "UPDATE public.goals SET measure_type = 'duration', unit = 'ساعة' WHERE id = $1",
          [goalDirect],
        ),
      ),
    ).rejects.toThrow(/measure_locked_after_link/);
  });

  it('allows unlinking an archived goal (ADR-05 #1) while blocking re-opening (ADR-15 #5)', async () => {
    await asRole('authenticated', USER_A, async () => {
      await db.query("UPDATE public.goals SET status = 'archived' WHERE id = $1", [
        GOAL_CHILD,
      ]);
      await db.query(
        "UPDATE public.action_goal_links SET to_date = '2026-01-10' WHERE id = $1",
        [LINK_A],
      );
    });

    await expect(
      asRole('authenticated', USER_A, () =>
        db.query('UPDATE public.action_goal_links SET to_date = NULL WHERE id = $1', [
          LINK_A,
        ]),
      ),
    ).rejects.toThrow(/link_goal_not_linkable/);

    // Restore active status for subsequent tests
    await asRole('authenticated', USER_A, () =>
      db.query("UPDATE public.goals SET status = 'active' WHERE id = $1", [
        GOAL_CHILD,
      ]),
    );
  });

  it('computes stage goal denominator strictly per ADR-01 / §10.9', async () => {
    const s1 = '77777777-7777-4777-8777-777777777701';
    const s2 = '77777777-7777-4777-8777-777777777702';
    const s3 = '77777777-7777-4777-8777-777777777703';
    const s4 = '77777777-7777-4777-8777-777777777704';

    await asRole('authenticated', USER_A, async () => {
      await db.query(
        `INSERT INTO public.goals (id, user_id, name, measure_type, unit, total_target)
         VALUES ($1, $2, 'Book Chapters', 'stages', 'مرحلة', 0)`,
        [GOAL_STAGES, USER_A],
      );
      await db.query(
        `INSERT INTO public.stage_items (id, user_id, goal_id, name, position, status, completed_on, cancelled_on) VALUES
          ($1, $5, $6, 'S1', 1, 'done', '2026-01-05', NULL),
          ($2, $5, $6, 'S2', 2, 'cancelled', '2026-01-06', '2026-01-07'),
          ($3, $5, $6, 'S3', 3, 'active', NULL, NULL),
          ($4, $5, $6, 'S4', 4, 'cancelled', NULL, '2026-01-08')`,
        [s1, s2, s3, s4, USER_A, GOAL_STAGES],
      );
    });

    const total = await asRole('authenticated', USER_A, () =>
      db.query<{ total_target: string }>(
        'SELECT total_target::text FROM public.goals WHERE id = $1',
        [GOAL_STAGES],
      ),
    );
    // S1 (done) + S2 (cancelled after completion) + S3 (active) = 3; S4 (never completed & cancelled) excluded
    expect(Number(total.rows[0]?.total_target)).toBe(3);
  });

  it('enforces freeze_week UPDATE OR DELETE on all 3 snapshot tables, day_marks check, and append-only logs', async () => {
    const pastWeek = '2020-01-04';
    const wtId = '88888888-8888-4888-8888-888888888801';
    const wsId = '88888888-8888-4888-8888-888888888802';
    const gwsId = '88888888-8888-4888-8888-888888888803';

    await asRole('authenticated', USER_A, async () => {
      await db.query(
        `INSERT INTO public.week_targets (id, user_id, action_id, week_start, original_target, adjusted_target)
         VALUES ($1, $2, $3, $4, 10, 10)`,
        [wtId, USER_A, ACTION_A, pastWeek],
      );
      await db.query(
        `INSERT INTO public.week_snapshots (id, user_id, week_start, reason, deduction)
         VALUES ($1, $2, $3, 'close', 2)`,
        [wsId, USER_A, pastWeek],
      );
      await db.query(
        `INSERT INTO public.goal_week_snapshots (id, user_id, goal_id, week_start, total_target)
         VALUES ($1, $2, $3, $4, 600)`,
        [gwsId, USER_A, GOAL_PARENT, pastWeek],
      );
    });

    // Identical outbox retry succeeds silently
    await asRole('authenticated', USER_A, async () => {
      await db.query(
        'UPDATE public.week_targets SET adjusted_target = 10 WHERE id = $1',
        [wtId],
      );
      await db.query(
        'UPDATE public.goal_week_snapshots SET total_target = 600 WHERE id = $1',
        [gwsId],
      );
    });

    // Mutating UPDATE & DELETE blocked on all 3 tables
    await expect(
      asRole('authenticated', USER_A, () =>
        db.query('UPDATE public.week_targets SET adjusted_target = 9 WHERE id = $1', [wtId]),
      ),
    ).rejects.toThrow(/week_already_frozen/);
    await expect(
      asRole('authenticated', USER_A, () =>
        db.query('DELETE FROM public.week_targets WHERE id = $1', [wtId]),
      ),
    ).rejects.toThrow(/week_already_frozen/);
    await expect(
      asRole('authenticated', USER_A, () =>
        db.query('DELETE FROM public.week_snapshots WHERE id = $1', [wsId]),
      ),
    ).rejects.toThrow(/week_already_frozen/);
    await expect(
      asRole('authenticated', USER_A, () =>
        db.query('UPDATE public.goal_week_snapshots SET total_target = 500 WHERE id = $1', [gwsId]),
      ),
    ).rejects.toThrow(/week_already_frozen/);
    await expect(
      asRole('authenticated', USER_A, () =>
        db.query('DELETE FROM public.goal_week_snapshots WHERE id = $1', [gwsId]),
      ),
    ).rejects.toThrow(/week_already_frozen/);

    // day_marks constraint (ADR-15 #5)
    await expect(
      asRole('authenticated', USER_A, () =>
        db.query(
          `INSERT INTO public.day_marks (user_id, day_date, kind, reason)
           VALUES ($1, '2026-01-02', 'rest', 'travel')`,
          [USER_A],
        ),
      ),
    ).rejects.toThrow(/day_marks_kind_reason/);
    await expect(
      asRole('authenticated', USER_A, () =>
        db.query(
          `INSERT INTO public.day_marks (user_id, day_date, kind, reason)
           VALUES ($1, '2026-01-02', 'justified', NULL)`,
          [USER_A],
        ),
      ),
    ).rejects.toThrow(/day_marks_kind_reason/);
    await asRole('authenticated', USER_A, () =>
      db.query(
        `INSERT INTO public.day_marks (user_id, day_date, kind, reason, note)
         VALUES ($1, '2026-01-02', 'justified', 'other', NULL)`,
        [USER_A],
      ),
    );

    // Append-only logs: direct DELETE forbidden, immutable column UPDATE forbidden, future log rejected
    const log1 = '99999999-9999-4999-8999-999999999901';
    const log2 = '99999999-9999-4999-8999-999999999902';
    await asRole('authenticated', USER_A, async () => {
      await db.query(
        `INSERT INTO public.logs (id, user_id, action_id, log_date, logged_at, quantity, kind, source)
         VALUES ($1, $3, $4, '2026-01-05', '2026-01-05T08:00:00Z', 5, 'entry', 'timer'),
                ($2, $3, $4, '2026-01-05', '2026-01-05T10:00:00Z', 3, 'entry', 'timer')`,
        [log1, log2, USER_A, ACTION_A],
      );
    });

    await expect(
      asRole('authenticated', USER_A, () =>
        db.query('DELETE FROM public.logs WHERE id = $1', [log1]),
      ),
    ).rejects.toThrow(/direct_delete_forbidden/);
    await expect(
      asRole('authenticated', USER_A, () =>
        db.query('DELETE FROM public.profiles WHERE id = $1', [USER_A]),
      ),
    ).rejects.toThrow(/direct_delete_forbidden/);
    await expect(
      asRole('authenticated', USER_A, () =>
        db.query("UPDATE public.logs SET source = 'manual' WHERE id = $1", [log1]),
      ),
    ).rejects.toThrow(/log_immutable_column_update_forbidden/);
    await expect(
      asRole('authenticated', USER_A, () =>
        db.query(
          `INSERT INTO public.logs (id, user_id, action_id, log_date, logged_at, quantity, kind)
           VALUES (gen_random_uuid(), $1, $2, '2099-01-01', now(), 1, 'entry')`,
          [USER_A, ACTION_A],
        ),
      ),
    ).rejects.toThrow(/future_log_not_allowed/);

    // log_correction: idempotency by client_mutation_id + scoped row conflict (no false conflict for 2 distinct timer entries)
    const mutId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
    await asRole('authenticated', USER_A, async () => {
      const c1 = await db.query<{ id: string }>(
        `SELECT id FROM public.log_correction($1, '2026-01-05', 6, 'row', ARRAY[$2::uuid], 'dev-1', NULL, NULL, NULL, $3)`,
        [ACTION_A, log1, mutId],
      );
      const c1Replay = await db.query<{ id: string }>(
        `SELECT id FROM public.log_correction($1, '2026-01-05', 6, 'row', ARRAY[$2::uuid], 'dev-1', NULL, NULL, NULL, $3)`,
        [ACTION_A, log1, mutId],
      );
      expect(c1Replay.rows[0]?.id).toBe(c1.rows[0]?.id);

      // Separate row correction on log2 (different timer session) must NOT create a conflict
      await db.query(
        `SELECT id FROM public.log_correction($1, '2026-01-05', 4, 'row', ARRAY[$2::uuid], 'dev-1')`,
        [ACTION_A, log2],
      );

      const conflictsAfterDistinctRows = await db.query<{ c: string }>(
        'SELECT count(*)::text AS c FROM public.sync_conflicts',
      );
      expect(Number(conflictsAfterDistinctRows.rows[0]?.c)).toBe(0);

      // Two concurrent day-level corrections DO record a conflict
      await db.query(
        `SELECT id FROM public.log_correction($1, '2026-01-05', 11, 'day', ARRAY[$2::uuid], 'dev-1')`,
        [ACTION_A, log1],
      );
      await db.query(
        `SELECT id FROM public.log_correction($1, '2026-01-05', 12, 'day', ARRAY[$2::uuid], 'dev-2')`,
        [ACTION_A, log2],
      );
      const conflictsAfterDay = await db.query<{ c: string }>(
        'SELECT count(*)::text AS c FROM public.sync_conflicts',
      );
      expect(Number(conflictsAfterDay.rows[0]?.c)).toBe(1);
    });
  });

  it('chains consecutive row corrections on the same completed session with 0 new sync_conflicts (P2-1)', async () => {
    const baseTimerLogId = 'dddddddd-dddd-4ddd-8ddd-dddddddddd01';
    const corr1MutId = 'dddddddd-dddd-4ddd-8ddd-dddddddddd11';
    const corr2MutId = 'dddddddd-dddd-4ddd-8ddd-dddddddddd12';

    await asRole('authenticated', USER_A, async () => {
      const before = await db.query<{ c: string }>(
        'SELECT count(*)::text AS c FROM public.sync_conflicts',
      );
      const beforeCount = Number(before.rows[0]?.c ?? 0);

      await db.query(
        `INSERT INTO public.logs (id, user_id, action_id, log_date, logged_at, quantity, kind, source, seq)
         VALUES ($1, $2, $3, '2026-01-06', '2026-01-06T09:00:00Z', 1800, 'entry', 'timer', 1)`,
        [baseTimerLogId, USER_A, ACTION_A],
      );

      // Edit #1 on completed timer session: supersedes [baseTimerLogId]
      const corr1 = await db.query<{ id: string }>(
        `SELECT id FROM public.log_correction($1, '2026-01-06', 2400, 'row', ARRAY[$2::uuid], 'dev-1', NULL, NULL, NULL, $3)`,
        [ACTION_A, baseTimerLogId, corr1MutId],
      );
      const corr1Id = corr1.rows[0]!.id;

      // Edit #2 on the same completed timer session: chains supersedes [baseTimerLogId, corr1Id]
      const corr2 = await db.query<{ id: string; quantity: string }>(
        `SELECT id, quantity::text FROM public.log_correction($1, '2026-01-06', 3000, 'row', ARRAY[$2::uuid, $3::uuid], 'dev-1', NULL, NULL, NULL, $4)`,
        [ACTION_A, baseTimerLogId, corr1Id, corr2MutId],
      );

      const after = await db.query<{ c: string }>(
        'SELECT count(*)::text AS c FROM public.sync_conflicts',
      );
      expect(Number(after.rows[0]?.c ?? 0)).toBe(beforeCount);
      expect(Number(corr2.rows[0]?.quantity)).toBe(3000);
    });
  });

  it('enforces strict 2-user RLS isolation across all 23 tables, blocks anon, and blocks cross-user references', async () => {
    // anon cannot read any table
    await expect(
      asRole('anon', null, () => db.query('SELECT * FROM public.goals')),
    ).rejects.toThrow(/permission denied/i);

    // User B sees 0 rows in all 22 user_id tables and only own profile in profiles
    await asRole('authenticated', USER_B, async () => {
      const profs = await db.query<{ id: string }>('SELECT id FROM public.profiles');
      expect(profs.rows.map((r) => r.id)).toEqual([USER_B]);

      for (const table of ALL_23_TABLES) {
        if (table === 'profiles') continue;
        const res = await db.query<{ c: string }>(
          `SELECT count(*)::text AS c FROM public.${table}`,
        );
        expect(Number(res.rows[0]?.c), `Table ${table} leaked rows to User B`).toBe(0);
      }
    });

    // Cross-user foreign reference blocked by assert_same_owner (42501)
    await expect(
      asRole('authenticated', USER_B, () =>
        db.query(
          `INSERT INTO public.logs (id, user_id, action_id, log_date, logged_at, quantity, kind)
           VALUES (gen_random_uuid(), $1, $2, '2026-01-05', now(), 1, 'entry')`,
          [USER_B, ACTION_A],
        ),
      ),
    ).rejects.toThrow(/cross_user_reference/);
  });

  it('verifies 0005 atomic RPCs: unauthenticated rejection, circular FK, 600-row sync_seq pagination, and reset_user_data', async () => {
    // Unauthenticated call rejected
    await expect(
      asRole('authenticated', null, () =>
        db.query("SELECT public.import_user_snapshot('{}'::jsonb, 'merge')"),
      ),
    ).rejects.toThrow(/unauthenticated/);

    const pB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01';
    const gB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb02';
    const aB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb03';
    const lB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb04';
    const expB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb05';

    const bulkLogs = Array.from({ length: 600 }, (_, i) => ({
      id: `cccccccc-cccc-4ccc-8ccc-${String(i + 1).padStart(12, '0')}`,
      user_id: USER_A, // Deliberately spoofed! Must be ignored & stamped with USER_B
      action_id: aB,
      log_date: '2026-01-05',
      logged_at: '2026-01-05T09:00:00Z',
      quantity: 1,
      kind: 'entry',
      source: 'migrated',
      seq: i + 1,
      sync_seq: 999999999, // Deliberately spoofed!
    }));

    const payload = {
      periods: [
        {
          id: pB,
          user_id: USER_A,
          name: 'Q1 B',
          starts_on: '2026-01-01',
          ends_on: '2026-03-31',
          main_goal_id: gB, // Circular FK!
        },
      ],
      goals: [
        {
          id: gB,
          user_id: USER_A,
          period_id: pB,
          name: 'Archived Imported Goal',
          measure_type: 'count',
          unit: 'صفحة',
          total_target: 100,
          status: 'archived', // Archived before link insert -> tests app.snapshot_restore
        },
      ],
      actions: [
        {
          id: aB,
          user_id: USER_A,
          goal_id: gB,
          measure_type: 'count',
          unit: 'صفحة',
          name: 'Imported Habit',
          starts_on: '2026-01-01',
        },
      ],
      action_goal_links: [
        {
          id: lB,
          user_id: USER_A,
          action_id: aB,
          goal_id: gB,
          from_date: '2026-01-01',
          to_date: '2026-01-15',
        },
      ],
      logs: bulkLogs,
      export_snapshots: [
        {
          id: expB,
          schema_version: 1,
          record_counts: { logs: 600 },
        },
      ],
    };

    await asRole('authenticated', USER_B, async () => {
      await db.query('SELECT public.upload_local_snapshot($1::jsonb)', [
        JSON.stringify(payload),
      ]);

      // Verify spoofed user_id was overridden with USER_B & circular main_goal_id restored
      const periodRes = await db.query<{ user_id: string; main_goal_id: string }>(
        'SELECT user_id, main_goal_id FROM public.periods WHERE id = $1',
        [pB],
      );
      expect(periodRes.rows[0]?.user_id).toBe(USER_B);
      expect(periodRes.rows[0]?.main_goal_id).toBe(gB);

      // Verify 600-row paginated delta pull by sync_seq drops ZERO rows (ADR-04)
      const page1 = await db.query<{ id: string; sync_seq_text: string }>(
        'SELECT id, sync_seq::text AS sync_seq_text FROM public.logs WHERE sync_seq > 0 ORDER BY public.logs.sync_seq ASC LIMIT 500',
      );
      expect(page1.rows).toHaveLength(500);
      const cursor = Number(page1.rows[499]?.sync_seq_text);
      const page2 = await db.query<{ id: string; sync_seq_text: string }>(
        'SELECT id, sync_seq::text AS sync_seq_text FROM public.logs WHERE sync_seq > $1::bigint ORDER BY public.logs.sync_seq ASC LIMIT 500',
        [cursor],
      );
      expect(page2.rows).toHaveLength(100);
      const allIds = new Set([...page1.rows, ...page2.rows].map((r) => r.id));
      expect(allIds.size).toBe(600);
      expect(Number(page2.rows[0]?.sync_seq_text)).toBeGreaterThan(cursor);

      // Verify import_user_snapshot(..., 'replace') preserves pre-existing export_snapshots (§8.1, §10.18, §11.5)
      const preReplaceExpB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb06';
      const postReplaceExpB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb07';
      const aB2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb08';
      const logB2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb09';

      await db.query(
        `INSERT INTO public.export_snapshots (id, user_id, schema_version, record_counts, note)
         VALUES ($1, $2, 1, '{"logs":600}'::jsonb, 'pre-replace-backup')`,
        [preReplaceExpB, USER_B],
      );

      const replacePayload = {
        actions: [
          {
            id: aB2,
            measure_type: 'count',
            unit: 'صفحة',
            name: 'Replaced Habit',
            starts_on: '2026-01-01',
          },
        ],
        logs: [
          {
            id: logB2,
            action_id: aB2,
            log_date: '2026-01-06',
            logged_at: '2026-01-06T09:00:00Z',
            quantity: 3,
            kind: 'entry',
            source: 'migrated',
            seq: 1,
          },
        ],
        export_snapshots: [
          {
            id: postReplaceExpB,
            schema_version: 1,
            record_counts: { logs: 1 },
            note: 'imported-backup-record',
          },
        ],
      };

      await db.query("SELECT public.import_user_snapshot($1::jsonb, 'replace')", [
        JSON.stringify(replacePayload),
      ]);

      const remainingLogs = await db.query<{ c: string }>(
        'SELECT count(*)::text AS c FROM public.logs',
      );
      expect(Number(remainingLogs.rows[0]?.c)).toBe(1);

      const preservedSnapshots = await db.query<{ id: string }>(
        'SELECT id FROM public.export_snapshots ORDER BY id',
      );
      const snapshotIds = preservedSnapshots.rows.map((r) => r.id);
      expect(snapshotIds).toContain(expB);
      expect(snapshotIds).toContain(preReplaceExpB);
      expect(snapshotIds).toContain(postReplaceExpB);
    });

    // reset_user_data requires valid owned export_snapshot_id
    await expect(
      asRole('authenticated', USER_B, () =>
        db.query("SELECT public.reset_user_data('RESET', gen_random_uuid())"),
      ),
    ).rejects.toThrow(/export_snapshot_required/);

    // reset_user_data deletes all User B data cleanly (despite ON DELETE RESTRICT) without touching User A
    await asRole('authenticated', USER_B, async () => {
      await db.query("SELECT public.reset_user_data('RESET', $1)", [expB]);
      const leftLogs = await db.query<{ c: string }>(
        'SELECT count(*)::text AS c FROM public.logs',
      );
      expect(Number(leftLogs.rows[0]?.c)).toBe(0);
    });

    const userALogs = await asRole('authenticated', USER_A, () =>
      db.query<{ c: string }>('SELECT count(*)::text AS c FROM public.logs'),
    );
    expect(Number(userALogs.rows[0]?.c)).toBeGreaterThan(0);
  });

  it('verifies 0006 FK covering indexes, initplan RLS policies, and anon 42501 denial across all 23 tables', async () => {
    const idxRes = await db.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes
       WHERE schemaname = 'public'
         AND indexname = ANY($1::text[])
       ORDER BY indexname`,
      [
        [
          'action_adjustments_action_idx',
          'periods_main_goal_idx',
          'timer_sessions_action_idx',
          'timer_sessions_log_idx',
        ],
      ],
    );
    expect(idxRes.rows.map((r) => r.indexname)).toEqual([
      'action_adjustments_action_idx',
      'periods_main_goal_idx',
      'timer_sessions_action_idx',
      'timer_sessions_log_idx',
    ]);

    const polRes = await db.query<{
      tablename: string;
      policyname: string;
      qual: string | null;
      with_check: string | null;
    }>(
      `SELECT tablename, policyname, qual, with_check
       FROM pg_policies
       WHERE schemaname = 'public'`,
    );
    expect(polRes.rows).toHaveLength(ALL_23_TABLES.length);
    for (const pol of polRes.rows) {
      expect(
        (pol.qual ?? '').toLowerCase(),
        `Policy ${pol.policyname} qual missing initplan select auth.uid()`,
      ).toContain('select auth.uid()');
      expect(
        (pol.with_check ?? '').toLowerCase(),
        `Policy ${pol.policyname} with_check missing initplan select auth.uid()`,
      ).toContain('select auth.uid()');
    }

    for (const table of ALL_23_TABLES) {
      let caughtCode: string | undefined;
      let caughtMsg = '';
      try {
        await asRole('anon', null, () =>
          db.query(`SELECT 1 FROM public.${table} LIMIT 1`),
        );
      } catch (err) {
        caughtCode =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code)
            : undefined;
        caughtMsg = err instanceof Error ? err.message : String(err);
      }
      expect(
        caughtCode,
        `Table ${table} must deny anon with SQLSTATE 42501 (got ${caughtMsg})`,
      ).toBe('42501');
    }
  });
});
