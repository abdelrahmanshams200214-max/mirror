import { deriveUnitKey } from '@/lib/calc/units';
import type {
  CreateGoalInput,
  CreateGoalLinkInput,
  RepoWriteOptions,
} from '@/lib/data/types';
import { createGoalLinkSchema, createGoalSchema } from '@/lib/data/validators';
import type { MirrorDatabase } from '@/lib/db/schema';
import type {
  GoalCompletionRow,
  GoalLinkRow,
  GoalRow,
  GoalStatus,
} from '@/lib/supabase/types';
import {
  generateUuid,
  resolveNowIso,
  resolveUserId,
  softDeleteRow,
  upsertRowWithOutbox,
} from './base';

export const goalsRepository = {
  async create(
    db: MirrorDatabase,
    input: CreateGoalInput,
    opts?: RepoWriteOptions,
  ): Promise<GoalRow> {
    const parsed = createGoalSchema.parse(input);
    const nowIso = resolveNowIso(opts);
    const userId = resolveUserId(opts);
    const id = parsed.id ?? generateUuid();

    const row: GoalRow = {
      id,
      user_id: userId,
      period_id: parsed.period_id ?? null,
      parent_goal_id: parsed.parent_goal_id ?? null,
      name: parsed.name,
      note: parsed.note ?? null,
      measure_type: parsed.measure_type,
      unit: parsed.unit,
      total_target: parsed.total_target,
      deadline: parsed.deadline ?? null,
      status: parsed.status,
      paused_from: null,
      paused_until: null,
      deadline_shifted: false,
      is_favorite: parsed.is_favorite,
      unit_key: parsed.unit_key ?? deriveUnitKey(parsed.unit),
      sort_order: parsed.sort_order,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
      server_updated_at: nowIso,
      sync_seq: 0,
    };

    return upsertRowWithOutbox(db, 'goals', row, opts);
  },

  async upsert(
    db: MirrorDatabase,
    row: GoalRow,
    opts?: RepoWriteOptions,
  ): Promise<GoalRow> {
    const nowIso = resolveNowIso(opts);
    return upsertRowWithOutbox(db, 'goals', { ...row, updated_at: nowIso }, opts);
  },

  async updateStatus(
    db: MirrorDatabase,
    goalId: string,
    status: GoalStatus,
    opts?: RepoWriteOptions,
  ): Promise<GoalRow | null> {
    const existing = await db.goals.get(goalId);
    if (!existing) return null;
    return this.upsert(db, { ...existing, status }, opts);
  },

  async listActive(db: MirrorDatabase, userId?: string): Promise<GoalRow[]> {
    const uid = userId ?? resolveUserId();
    const rows = await db.goals.where('user_id').equals(uid).toArray();
    return rows
      .filter((g) => g.deleted_at === null)
      .sort((a, b) => a.sort_order - b.sort_order);
  },

  async softDelete(
    db: MirrorDatabase,
    goalId: string,
    opts?: RepoWriteOptions,
  ): Promise<GoalRow | null> {
    return softDeleteRow(db, 'goals', goalId, opts);
  },

  async addLink(
    db: MirrorDatabase,
    input: CreateGoalLinkInput,
    opts?: RepoWriteOptions,
  ): Promise<GoalLinkRow> {
    const parsed = createGoalLinkSchema.parse(input);
    const nowIso = resolveNowIso(opts);
    const userId = resolveUserId(opts);
    const row: GoalLinkRow = {
      id: parsed.id ?? generateUuid(),
      user_id: userId,
      goal_id: parsed.goal_id,
      label: parsed.label,
      url: parsed.url,
      position: parsed.position,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
      server_updated_at: nowIso,
      sync_seq: 0,
    };
    return upsertRowWithOutbox(db, 'goal_links', row, opts);
  },

  async softDeleteLink(
    db: MirrorDatabase,
    linkId: string,
    opts?: RepoWriteOptions,
  ): Promise<GoalLinkRow | null> {
    return softDeleteRow(db, 'goal_links', linkId, opts);
  },

  async recordCompletion(
    db: MirrorDatabase,
    input: { id?: string; goal_id: string; reached_on: string; percentage: number },
    opts?: RepoWriteOptions,
  ): Promise<GoalCompletionRow> {
    const nowIso = resolveNowIso(opts);
    const userId = resolveUserId(opts);
    const row: GoalCompletionRow = {
      id: input.id ?? generateUuid(),
      user_id: userId,
      goal_id: input.goal_id,
      reached_on: input.reached_on,
      percentage: input.percentage,
      created_at: nowIso,
      deleted_at: null,
      server_updated_at: nowIso,
      sync_seq: 0,
    };
    return upsertRowWithOutbox(db, 'goal_completions', row, opts);
  },

  async softDeleteCompletion(
    db: MirrorDatabase,
    completionId: string,
    opts?: RepoWriteOptions,
  ): Promise<GoalCompletionRow | null> {
    return softDeleteRow(db, 'goal_completions', completionId, opts);
  },
};
