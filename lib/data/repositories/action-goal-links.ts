import type { ISODate } from '@/lib/calc/date';
import { unitsMatch } from '@/lib/calc/units';
import type {
  LinkActionToGoalInput,
  OpenActionGoalLinkInput,
  RepoWriteOptions,
  UnlinkActionFromGoalInput,
} from '@/lib/data/types';
import {
  isoDateSchema,
  openActionGoalLinkSchema,
} from '@/lib/data/validators';
import { enqueueOutboxMutation } from '@/lib/db/outbox';
import type { MirrorDatabase } from '@/lib/db/schema';
import type {
  ActionGoalLinkRow,
  ActionRow,
  GoalChangeRow,
} from '@/lib/supabase/types';
import {
  generateUuid,
  resolveActiveUserId,
  resolveNowIso,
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
    const userId = await resolveActiveUserId(db, opts);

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

  /**
   * Atomically links an action to an active matching goal (§3.3, §7.12, §10.21):
   * - Verifies goal is active, `unitsMatch(action, goal)`, no existing open link,
   *   and `fromDate >= firstLogDate` if the action already has logs.
   * - Updates `actions.goal_id`, inserts `action_goal_links`, and logs `goal_changes` in ONE tx.
   */
  async linkActionToGoal(
    db: MirrorDatabase,
    input: LinkActionToGoalInput,
    opts?: RepoWriteOptions,
  ): Promise<{ action: ActionRow; link: ActionGoalLinkRow }> {
    isoDateSchema.parse(input.fromDate);
    const nowIso = resolveNowIso(opts);
    const userId = await resolveActiveUserId(db, opts);

    let updatedAction: ActionRow | null = null;
    let createdLink: ActionGoalLinkRow | null = null;

    await db.transaction(
      'rw',
      [
        db.actions,
        db.goals,
        db.action_goal_links,
        db.logs,
        db.goal_changes,
        db.outbox,
      ],
      async () => {
        const [action, goal, existingLinks, actionLogs] = await Promise.all([
          db.actions.get(input.actionId),
          db.goals.get(input.goalId),
          db.action_goal_links
            .where('action_id')
            .equals(input.actionId)
            .toArray(),
          db.logs.where('action_id').equals(input.actionId).toArray(),
        ]);

        if (!action || action.deleted_at !== null) {
          throw new Error(`action_not_found:${input.actionId}`);
        }
        if (!goal || goal.deleted_at !== null) {
          throw new Error(`goal_not_found:${input.goalId}`);
        }
        if (goal.status !== 'active') {
          throw new Error(`link_requires_active_goal:${goal.status}`);
        }
        if (!unitsMatch(action, goal)) {
          throw new Error('link_unit_mismatch');
        }
        if (existingLinks.some((l) => l.to_date === null)) {
          throw new Error(`action_already_has_open_link:${input.actionId}`);
        }

        let firstLogDate: ISODate | null = null;
        for (const l of actionLogs) {
          if (l.voided || l.deleted_at !== null) continue;
          if (firstLogDate === null || l.log_date < firstLogDate) {
            firstLogDate = l.log_date;
          }
        }
        if (firstLogDate && input.fromDate < firstLogDate) {
          throw new Error(
            `link_before_first_log:${input.fromDate}<${firstLogDate}`,
          );
        }

        updatedAction = {
          ...action,
          goal_id: goal.id,
          updated_at: nowIso,
        };
        createdLink = {
          id: generateUuid(),
          user_id: userId,
          action_id: action.id,
          goal_id: goal.id,
          from_date: input.fromDate,
          to_date: null,
          created_at: nowIso,
          updated_at: nowIso,
          server_updated_at: nowIso,
          sync_seq: 0,
        };
        const changeRow: GoalChangeRow = {
          id: generateUuid(),
          user_id: userId,
          goal_id: goal.id,
          field: 'action_linked',
          old_value: null,
          new_value: `${action.name} (${input.fromDate})`,
          changed_at: nowIso,
          created_at: nowIso,
          server_updated_at: nowIso,
          sync_seq: 0,
        };

        await db.actions.put(updatedAction);
        await db.action_goal_links.put(createdLink);
        await db.goal_changes.put(changeRow);

        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: opts?.clientMutationId ?? generateUuid(),
            table: 'actions',
            rowId: updatedAction.id,
            op: 'upsert',
            payload: updatedAction as unknown as Record<string, unknown>,
            nowIso,
          });
          await enqueueOutboxMutation(db, {
            clientMutationId: generateUuid(),
            table: 'action_goal_links',
            rowId: createdLink.id,
            op: 'upsert',
            payload: createdLink as unknown as Record<string, unknown>,
            nowIso,
          });
          await enqueueOutboxMutation(db, {
            clientMutationId: generateUuid(),
            table: 'goal_changes',
            rowId: changeRow.id,
            op: 'upsert',
            payload: changeRow as unknown as Record<string, unknown>,
            nowIso,
          });
        }
      },
    );

    if (!updatedAction || !createdLink) {
      throw new Error('link_action_failed');
    }

    return { action: updatedAction, link: createdLink };
  },

  /**
   * Atomically unlinks an action from its current goal (§7.12, §10.22):
   * - Closes open `action_goal_links.to_date = max(toDate, from_date)`.
   * - Clears `actions.goal_id = null` and logs `goal_changes` in ONE tx.
   */
  async unlinkActionFromGoal(
    db: MirrorDatabase,
    input: UnlinkActionFromGoalInput,
    opts?: RepoWriteOptions,
  ): Promise<{ action: ActionRow; closedLink: ActionGoalLinkRow | null } | null> {
    isoDateSchema.parse(input.toDate);
    const nowIso = resolveNowIso(opts);
    const userId = await resolveActiveUserId(db, opts);

    let updatedAction: ActionRow | null = null;
    let closedLink: ActionGoalLinkRow | null = null;

    await db.transaction(
      'rw',
      [db.actions, db.action_goal_links, db.goal_changes, db.outbox],
      async () => {
        const action = await db.actions.get(input.actionId);
        if (!action || action.deleted_at !== null) return;

        const existingLinks = await db.action_goal_links
          .where('action_id')
          .equals(input.actionId)
          .toArray();
        const openLink = existingLinks.find((l) => l.to_date === null) ?? null;

        updatedAction = {
          ...action,
          goal_id: null,
          updated_at: nowIso,
        };
        await db.actions.put(updatedAction);

        if (!opts?.skipOutbox) {
          await enqueueOutboxMutation(db, {
            clientMutationId: opts?.clientMutationId ?? generateUuid(),
            table: 'actions',
            rowId: updatedAction.id,
            op: 'upsert',
            payload: updatedAction as unknown as Record<string, unknown>,
            nowIso,
          });
        }

        if (openLink) {
          const effectiveTo =
            input.toDate >= openLink.from_date
              ? input.toDate
              : openLink.from_date;
          closedLink = {
            ...openLink,
            to_date: effectiveTo,
            updated_at: nowIso,
          };
          await db.action_goal_links.put(closedLink);

          const changeRow: GoalChangeRow = {
            id: generateUuid(),
            user_id: userId,
            goal_id: openLink.goal_id,
            field: 'action_unlinked',
            old_value: `${action.name} (${openLink.from_date})`,
            new_value: effectiveTo,
            changed_at: nowIso,
            created_at: nowIso,
            server_updated_at: nowIso,
            sync_seq: 0,
          };
          await db.goal_changes.put(changeRow);

          if (!opts?.skipOutbox) {
            await enqueueOutboxMutation(db, {
              clientMutationId: generateUuid(),
              table: 'action_goal_links',
              rowId: closedLink.id,
              op: 'upsert',
              payload: closedLink as unknown as Record<string, unknown>,
              nowIso,
            });
            await enqueueOutboxMutation(db, {
              clientMutationId: generateUuid(),
              table: 'goal_changes',
              rowId: changeRow.id,
              op: 'upsert',
              payload: changeRow as unknown as Record<string, unknown>,
              nowIso,
            });
          }
        }
      },
    );

    if (!updatedAction) return null;
    return { action: updatedAction, closedLink };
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
