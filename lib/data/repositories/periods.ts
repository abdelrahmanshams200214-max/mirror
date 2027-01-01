import type { ISODate } from '@/lib/calc/date';
import type {
  CreatePeriodInput,
  PeriodDeleteStrategy,
  RepoWriteOptions,
  UpdatePeriodInput,
} from '@/lib/data/types';
import { createPeriodSchema } from '@/lib/data/validators';
import { enqueueOutboxMutation } from '@/lib/db/outbox';
import type { MirrorDatabase } from '@/lib/db/schema';
import type { AppLocaleCode, PeriodRow } from '@/lib/supabase/types';
import {
  generateUuid,
  getActiveUserId,
  resolveActiveUserId,
  resolveNowIso,
  softDeleteRow,
  upsertRowWithOutbox,
} from './base';

function rangesOverlap(
  aStart: ISODate,
  aEnd: ISODate,
  bStart: ISODate,
  bEnd: ISODate,
): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

export const periodsRepository = {
  /**
   * Mirrors `periods_no_overlap` (`daterange(starts_on, ends_on, '[]') WHERE deleted_at IS NULL`)
   * from `0001_schema.sql` locally before writing to Dexie.
   */
  async assertNoOverlap(
    db: MirrorDatabase,
    startsOn: ISODate,
    endsOn: ISODate,
    userId?: string,
    excludePeriodId?: string,
  ): Promise<void> {
    const uid = userId ?? (await getActiveUserId(db));
    const existing = await db.periods.where('user_id').equals(uid).toArray();
    for (const p of existing) {
      if (p.deleted_at !== null) continue;
      if (excludePeriodId && p.id === excludePeriodId) continue;
      if (rangesOverlap(startsOn, endsOn, p.starts_on, p.ends_on)) {
        throw new Error(`period_dates_overlap:${p.id}:${p.starts_on}..${p.ends_on}`);
      }
    }
  },

  async getById(db: MirrorDatabase, periodId: string): Promise<PeriodRow | null> {
    const row = await db.periods.get(periodId);
    if (!row || row.deleted_at !== null) return null;
    return row;
  },

  async create(
    db: MirrorDatabase,
    input: CreatePeriodInput,
    opts?: RepoWriteOptions,
  ): Promise<PeriodRow> {
    const parsed = createPeriodSchema.parse(input);
    const nowIso = resolveNowIso(opts);
    const userId = await resolveActiveUserId(db, opts);
    const id = parsed.id ?? generateUuid();

    await this.assertNoOverlap(db, parsed.starts_on, parsed.ends_on, userId, id);

    const row: PeriodRow = {
      id,
      user_id: userId,
      name: parsed.name,
      starts_on: parsed.starts_on,
      ends_on: parsed.ends_on,
      sort_order: parsed.sort_order,
      note: parsed.note ?? null,
      main_goal_id: parsed.main_goal_id ?? null,
      is_archived: parsed.is_archived,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
      server_updated_at: nowIso,
      sync_seq: 0,
    };

    return upsertRowWithOutbox(db, 'periods', row, opts);
  },

  async update(
    db: MirrorDatabase,
    periodId: string,
    input: UpdatePeriodInput,
    opts?: RepoWriteOptions,
  ): Promise<PeriodRow | null> {
    const existing = await db.periods.get(periodId);
    if (!existing || existing.deleted_at !== null) return null;

    const merged = createPeriodSchema.parse({
      id: existing.id,
      name: input.name ?? existing.name,
      starts_on: input.starts_on ?? existing.starts_on,
      ends_on: input.ends_on ?? existing.ends_on,
      sort_order: input.sort_order ?? existing.sort_order,
      note: 'note' in input ? (input.note ?? null) : existing.note,
      main_goal_id:
        'main_goal_id' in input
          ? (input.main_goal_id ?? null)
          : existing.main_goal_id,
      is_archived: input.is_archived ?? existing.is_archived,
    });

    await this.assertNoOverlap(
      db,
      merged.starts_on,
      merged.ends_on,
      existing.user_id,
      existing.id,
    );

    const nowIso = resolveNowIso(opts);
    const updated: PeriodRow = {
      ...existing,
      name: merged.name,
      starts_on: merged.starts_on,
      ends_on: merged.ends_on,
      sort_order: merged.sort_order,
      note: merged.note ?? null,
      main_goal_id: merged.main_goal_id ?? null,
      is_archived: merged.is_archived,
      updated_at: nowIso,
    };

    return upsertRowWithOutbox(db, 'periods', updated, opts);
  },

  async upsert(
    db: MirrorDatabase,
    row: PeriodRow,
    opts?: RepoWriteOptions,
  ): Promise<PeriodRow> {
    const nowIso = resolveNowIso(opts);
    return upsertRowWithOutbox(
      db,
      'periods',
      { ...row, updated_at: nowIso },
      opts,
    );
  },

  async setMainGoal(
    db: MirrorDatabase,
    periodId: string,
    mainGoalId: string | null,
    opts?: RepoWriteOptions,
  ): Promise<PeriodRow | null> {
    const existing = await db.periods.get(periodId);
    if (!existing) return null;
    return this.upsert(db, { ...existing, main_goal_id: mainGoalId }, opts);
  },

  async createYearQuarters(
    db: MirrorDatabase,
    year: number,
    locale: AppLocaleCode,
    opts?: RepoWriteOptions,
  ): Promise<PeriodRow[]> {
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      throw new Error(`invalid_quarter_year:${year}`);
    }
    const userId = await resolveActiveUserId(db, opts);
    const nowIso = resolveNowIso(opts);
    const y = String(year);

    const defs: Array<{ name: string; starts_on: ISODate; ends_on: ISODate; sort_order: number }> = [
      {
        name: locale === 'ar' ? `الربع الأول ${y}` : `Q1 ${y}`,
        starts_on: `${y}-01-01`,
        ends_on: `${y}-03-31`,
        sort_order: 0,
      },
      {
        name: locale === 'ar' ? `الربع الثاني ${y}` : `Q2 ${y}`,
        starts_on: `${y}-04-01`,
        ends_on: `${y}-06-30`,
        sort_order: 1,
      },
      {
        name: locale === 'ar' ? `الربع الثالث ${y}` : `Q3 ${y}`,
        starts_on: `${y}-07-01`,
        ends_on: `${y}-09-30`,
        sort_order: 2,
      },
      {
        name: locale === 'ar' ? `الربع الرابع ${y}` : `Q4 ${y}`,
        starts_on: `${y}-10-01`,
        ends_on: `${y}-12-31`,
        sort_order: 3,
      },
    ];

    // Check overlap with all existing periods before writing anything
    for (const def of defs) {
      await this.assertNoOverlap(db, def.starts_on, def.ends_on, userId);
    }

    const rows: PeriodRow[] = defs.map((def) => ({
      id: generateUuid(),
      user_id: userId,
      name: def.name,
      starts_on: def.starts_on,
      ends_on: def.ends_on,
      sort_order: def.sort_order,
      note: null,
      main_goal_id: null,
      is_archived: false,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
      server_updated_at: nowIso,
      sync_seq: 0,
    }));

    await db.transaction('rw', [db.periods, db.outbox], async () => {
      for (const row of rows) {
        await db.periods.put(row);
        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: generateUuid(),
            table: 'periods',
            rowId: row.id,
            op: 'upsert',
            payload: row as unknown as Record<string, unknown>,
            nowIso,
          });
        }
      }
    });

    return rows;
  },

  /**
   * 3-option period deletion flow (§5.8):
   * - `move`: moves all goals of the period to `targetPeriodId`, then soft-deletes the period.
   * - `detach`: sets `period_id = null` on all goals of the period, then soft-deletes the period.
   * - `archive`: marks `is_archived = true` on the period without touching its goals.
   */
  async deleteWithStrategy(
    db: MirrorDatabase,
    periodId: string,
    strategy: PeriodDeleteStrategy,
    opts?: RepoWriteOptions,
  ): Promise<PeriodRow | null> {
    const existing = await db.periods.get(periodId);
    if (!existing || existing.deleted_at !== null) return null;

    const nowIso = resolveNowIso(opts);

    if (strategy.kind === 'archive') {
      return this.upsert(db, { ...existing, is_archived: true }, opts);
    }

    if (strategy.kind === 'move') {
      if (strategy.targetPeriodId === periodId) {
        throw new Error('period_move_same_target');
      }
      const target = await db.periods.get(strategy.targetPeriodId);
      if (!target || target.deleted_at !== null) {
        throw new Error(`period_move_target_not_found:${strategy.targetPeriodId}`);
      }
    }

    let deletedPeriod: PeriodRow | null = null;
    await db.transaction('rw', [db.periods, db.goals, db.outbox], async () => {
      const periodGoals = (
        await db.goals.where('period_id').equals(periodId).toArray()
      ).filter((g) => g.deleted_at === null);

      const nextPeriodId =
        strategy.kind === 'move' ? strategy.targetPeriodId : null;

      for (const goal of periodGoals) {
        const updatedGoal = {
          ...goal,
          period_id: nextPeriodId,
          updated_at: nowIso,
        };
        await db.goals.put(updatedGoal);
        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: generateUuid(),
            table: 'goals',
            rowId: goal.id,
            op: 'upsert',
            payload: updatedGoal as unknown as Record<string, unknown>,
            nowIso,
          });
        }
      }

      deletedPeriod = {
        ...existing,
        main_goal_id: null,
        deleted_at: nowIso,
        updated_at: nowIso,
      };
      await db.periods.put(deletedPeriod);

      if (!opts?.skipOutbox) {
        await enqueueOutboxMutation(db, {
          clientMutationId: opts?.clientMutationId ?? generateUuid(),
          table: 'periods',
          rowId: periodId,
          op: 'soft_delete',
          payload: { id: periodId, deleted_at: nowIso },
          nowIso,
        });
      }
    });

    return deletedPeriod;
  },

  async listActive(
    db: MirrorDatabase,
    userId?: string,
  ): Promise<PeriodRow[]> {
    const uid = userId ?? (await getActiveUserId(db));
    const rows = await db.periods.where('user_id').equals(uid).toArray();
    return rows
      .filter((p) => p.deleted_at === null)
      .sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  },

  async softDelete(
    db: MirrorDatabase,
    periodId: string,
    opts?: RepoWriteOptions,
  ): Promise<PeriodRow | null> {
    return softDeleteRow(db, 'periods', periodId, opts);
  },
};
