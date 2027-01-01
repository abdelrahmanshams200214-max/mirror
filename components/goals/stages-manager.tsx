'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ISODate } from '@/lib/calc/date';
import { moveIdInList, reorderIdList } from '@/lib/data/view-models';
import { formatShortDate } from '@/lib/i18n/format';
import type { AppLocale } from '@/lib/i18n/routing';
import type { StageItemRow } from '@/lib/supabase/types';

export interface StagesManagerProps {
  stages: readonly StageItemRow[];
  today: ISODate;
  locale: AppLocale;
  onAddStage: (name: string, dueOn: ISODate | null) => Promise<void>;
  onMarkDone: (stageId: string, completedOn: ISODate) => Promise<void>;
  onReopen: (stageId: string) => Promise<void>;
  onCancelStage: (stageId: string, cancelledOn: ISODate) => Promise<void>;
  onReorder: (orderedIds: string[]) => Promise<void>;
}

/**
 * Embedded Stages manager strictly inside the Goal Detail page (§4.3, §5.3 #6, ADR-01).
 * Supports drag-and-drop AND accessible Up/Down buttons (WCAG 2.5.7).
 */
export function StagesManager({
  stages,
  today,
  locale,
  onAddStage,
  onMarkDone,
  onReopen,
  onCancelStage,
  onReorder,
}: StagesManagerProps) {
  const tStages = useTranslations('goals.stages');
  const tCommon = useTranslations('common');
  const tVal = useTranslations('validation');

  const [newName, setNewName] = useState('');
  const [newDueOn, setNewDueOn] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const stageIds = stages.map((s) => s.id);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const trimmed = newName.trim();
    if (!trimmed) {
      setFormError(tVal('required'));
      return;
    }
    setBusy(true);
    try {
      await onAddStage(trimmed, newDueOn || null);
      setNewName('');
      setNewDueOn('');
    } finally {
      setBusy(false);
    }
  }

  async function handleMove(index: number, direction: 'up' | 'down') {
    const nextOrder = reorderIdList(stageIds, index, direction);
    setBusy(true);
    try {
      await onReorder(nextOrder);
    } finally {
      setBusy(false);
    }
  }

  async function handleDropOn(targetId: string) {
    if (!draggingId || draggingId === targetId) {
      setDraggingId(null);
      return;
    }
    const nextOrder = moveIdInList(stageIds, draggingId, targetId);
    setDraggingId(null);
    setBusy(true);
    try {
      await onReorder(nextOrder);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      data-testid="goal-stages-section"
      className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 space-y-4"
    >
      <h2 className="text-base font-semibold text-[var(--txt)]">
        {tStages('title')}
      </h2>

      {/* Add stage inline form */}
      <form
        onSubmit={(e) => void handleAdd(e)}
        className="flex flex-col gap-2 sm:flex-row"
      >
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          maxLength={120}
          placeholder={tStages('addPlaceholder')}
          aria-label={tStages('addPlaceholder')}
          data-testid="stage-add-name-input"
          className="min-h-12 flex-1 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)]"
        />
        <input
          type="date"
          value={newDueOn}
          onChange={(e) => setNewDueOn(e.target.value)}
          aria-label={tStages('duePlaceholder')}
          data-testid="stage-add-due-input"
          className="num-iso min-h-12 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 text-sm text-[var(--txt)]"
        />
        <button
          type="submit"
          disabled={busy}
          data-testid="stage-add-btn"
          className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--acc)] px-4 text-sm font-semibold text-[var(--acc-fg)] disabled:opacity-50"
        >
          {tStages('addButton')}
        </button>
      </form>

      {formError ? (
        <p role="alert" className="text-xs text-[var(--amber)]">
          {formError}
        </p>
      ) : null}

      {stages.length === 0 ? (
        <p className="text-sm text-[var(--mut)]">{tStages('empty')}</p>
      ) : (
        <ol className="space-y-2" data-testid="stages-list">
          {stages.map((stage, idx) => {
            const statusLabel =
              stage.status === 'done'
                ? tStages('statusDone')
                : stage.status === 'cancelled'
                  ? tStages('statusCancelled')
                  : tStages('statusActive');
            const badgeClass =
              stage.status === 'done'
                ? 'rounded-lg bg-[var(--acc)] px-2 py-0.5 text-xs font-semibold text-[var(--acc-fg)]'
                : stage.status === 'cancelled'
                  ? 'rounded-lg border border-[var(--line)] bg-[var(--card)] px-2 py-0.5 text-xs text-[var(--dim)]'
                  : 'rounded-lg border border-[var(--line)] bg-[var(--card)] px-2 py-0.5 text-xs text-[var(--mut)]';

            return (
              <li
                key={stage.id}
                draggable
                onDragStart={() => setDraggingId(stage.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => void handleDropOn(stage.id)}
                data-testid={`stage-item-${stage.id}`}
                data-stage-name={stage.name}
                data-stage-status={stage.status}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--card2)] p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="num-iso text-xs text-[var(--dim)]">
                      {idx + 1}.
                    </span>
                    <span
                      className={
                        stage.status === 'cancelled'
                          ? 'text-sm text-[var(--dim)] line-through'
                          : 'text-sm font-medium text-[var(--txt)]'
                      }
                    >
                      {stage.name}
                    </span>
                    <span className={badgeClass}>{statusLabel}</span>
                  </div>

                  <div className="mt-1 flex flex-wrap gap-3 text-xs text-[var(--dim)]">
                    {stage.due_on ? (
                      <span>
                        {tStages('dueOn', {
                          date: formatShortDate(stage.due_on, locale),
                        })}
                      </span>
                    ) : null}
                    {stage.completed_on ? (
                      <span>
                        {tStages('completedOn', {
                          date: formatShortDate(stage.completed_on, locale),
                        })}
                      </span>
                    ) : null}
                    {stage.cancelled_on ? (
                      <span>
                        {tStages('cancelledOn', {
                          date: formatShortDate(stage.cancelled_on, locale),
                        })}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {stage.status === 'active' ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onMarkDone(stage.id, today)}
                      data-testid={`stage-done-btn-${stage.id}`}
                      className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--acc)] px-3 text-xs font-semibold text-[var(--acc-fg)]"
                    >
                      {tStages('markDone')}
                    </button>
                  ) : null}

                  {stage.status === 'done' ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onReopen(stage.id)}
                      data-testid={`stage-reopen-btn-${stage.id}`}
                      className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-xs text-[var(--txt)]"
                    >
                      {tStages('reopen')}
                    </button>
                  ) : null}

                  {stage.status !== 'cancelled' ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onCancelStage(stage.id, today)}
                      data-testid={`stage-cancel-btn-${stage.id}`}
                      className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 text-xs text-[var(--amber)]"
                    >
                      {tStages('cancelStage')}
                    </button>
                  ) : null}

                  {/* WCAG 2.5.7 keyboard & touch alternatives for drag-and-drop */}
                  <button
                    type="button"
                    disabled={busy || idx === 0}
                    onClick={() => void handleMove(idx, 'up')}
                    aria-label={tCommon('moveUp')}
                    data-testid={`stage-move-up-${stage.id}`}
                    className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] text-xs text-[var(--txt)] disabled:opacity-35"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      width="16"
                      height="16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      aria-hidden="true"
                    >
                      <path
                        d="M12 19 V5 M6 11 L12 5 L18 11"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>

                  <button
                    type="button"
                    disabled={busy || idx === stages.length - 1}
                    onClick={() => void handleMove(idx, 'down')}
                    aria-label={tCommon('moveDown')}
                    data-testid={`stage-move-down-${stage.id}`}
                    className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] text-xs text-[var(--txt)] disabled:opacity-35"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      width="16"
                      height="16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      aria-hidden="true"
                    >
                      <path
                        d="M12 5 V19 M6 13 L12 19 L18 13"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
