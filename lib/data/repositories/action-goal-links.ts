import type { ISODate } from '@/lib/calc/date';
import type {
  OpenActionGoalLinkInput,
  RepoWriteOptions,
} from '@/lib/data/types';
import {
  isoDateSchema,
  openActionGoalLinkSchema,
} from '@/lib/data/validators';
import { enqueueOutboxMutation } from '@/lib/db/outbox';
import type { MirrorDatabase } from '@/lib/db/schema';
import type { ActionGoalLinkRow } from '@/lib/supabase/types';
import {
  generateUuid,
  resolveNowIso,
  resolveUserId,
  upsertRowWithOutbox,
} from './base';

/**
 * `action_goal_links` has NO `deleted_at` column (ADR-16 #2).
 * Unlinking closes the window via `closeLink(toDate)` rather than deleting history.
 */
export const actionGoalLinksRepository = {
  async openLink(
    db: MirrorDatabase,
    input: OpenActionGoalLinkInput,
    opts?: RepoWriteOptions,
  ): Promise<ActionGoalLinkRow> {
    const parsed = openActionGoalLinkSchema.parse(input);
    const nowIso = resolveNowIso(opts);
    const userId = resolveUserId(opts);

    const existingLinks = await db.action_goal_links
      .where('action_id')
      .equals(parsed.action_id)
      .toArray();
    const openExisting = existingLinks.find(
      (l) => l.to_date === null && l.id !== parsed.id,
    );
    if (openExisting) {
      throw new Error(
        `action_already_has_open_link:${parsed.action_id}:${openExisting.id}`,
      );
    }

    const row: ActionGoalLinkRow = {
      id: parsed.id ?? generateUuid(),
      user_id: userId,
      action_id: parsed.action_id,
      goal_id: parsed.goal_id,
      from_date: parsed.from_date,
      to_date: null,
      created_at: nowIso,
      updated_at: nowIso,
      server_updated_at: nowIso,
      sync_seq: 0,
    };

    return upsertRowWithOutbox(db, 'action_goal_links', row, opts);
  },

  /** Closes an active action-goal link window by setting `to_date >= from_date` (ADR-05 #1, ADR-16 #2). */
  async closeLink(
    db: MirrorDatabase,
    linkId: string,
    toDate: ISODate,
    opts?: RepoWriteOptions,
  ): Promise<ActionGoalLinkRow | null> {
    isoDateSchema.parse(toDate);
    const nowIso = resolveNowIso(opts);
    const clientMutationId = opts?.clientMutationId ?? generateUuid();
    let updated: ActionGoalLinkRow | null = null;

    await db.transaction('rw', [db.action_goal_links, db.outbox], async () => {
      const existing = await db.action_goal_links.get(linkId);
      if (!existing) return;
      if (toDate < existing.from_date) {
        throw new Error(
          `link_window_ordered:${toDate}<${existing.from_date}`,
        );
      }

      updated = {
        ...existing,
        to_date: toDate,
        updated_at: nowIso,
      };
      await db.action_goal_links.put(updated);

      if (!opts?.skipOutbox) {
        await enqueueOutboxMutation(db, {
          clientMutationId,
          table: 'action_goal_links',
          rowId: linkId,
          op: 'upsert',
          payload: updated as unknown as Record<string, unknown>,
          nowIso,
        });
      }
    });

    return updated;
  },

  async listByAction(
    db: MirrorDatabase,
    actionId: string,
  ): Promise<ActionGoalLinkRow[]> {
    const rows = await db.action_goal_links
      .where('action_id')
      .equals(actionId)
      .toArray();
    return rows.sort((a, b) => a.from_date.localeCompare(b.from_date));
  },

  async listByGoal(
    db: MirrorDatabase,
    goalId: string,
  ): Promise<ActionGoalLinkRow[]> {
    const rows = await db.action_goal_links
      .where('goal_id')
      .equals(goalId)
      .toArray();
    return rows.sort((a, b) => a.from_date.localeCompare(b.from_date));
  },
};
