'use client';

import {
  ArrowDown,
  ArrowUp,
  Check,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { ISODate } from '@/lib/calc/date';
import { moveIdInList, reorderIdList } from '@/lib/data/view-models';
import { formatShortDate } from '@/lib/i18n/format';
import type { AppLocale } from '@/lib/i18n/routing';
import type { StageItemRow } from '@/lib/supabase/types';
import { cn } from '@/lib/utils';

const INPUT_CLS =
  'min-h-12 w-full min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)] transition-colors focus-visible:border-[var(--acc)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]/30';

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
    <section data-testid="goal-stages-section">
      <Card className="space-y-4 p-5 sm:p-6">
        <h2 className="text-base font-semibold text-[var(--txt)]">
          {tStages('title')}
        </h2>

        {/* Add stage inline form */}
        <form
          onSubmit={(e) => void handleAdd(e)}
          className="flex flex-col gap-2.5 sm:flex-row"
        >
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            maxLength={120}
            placeholder={tStages('addPlaceholder')}
            aria-label={tStages('addPlaceholder')}
            data-testid="stage-add-name-input"
            className={cn(INPUT_CLS, 'flex-1')}
          />
          <input
            type="date"
            value={newDueOn}
            onChange={(e) => setNewDueOn(e.target.value)}
            aria-label={tStages('duePlaceholder')}
            data-testid="stage-add-due-input"
            className={cn(INPUT_CLS, 'num-iso sm:w-44')}
          />
          <Button
            type="submit"
            variant="outline-accent"
            disabled={busy}
            data-testid="stage-add-btn"
          >
            <Plus
              size={15}
              strokeWidth={2}
              aria-hidden="true"
              className="shrink-0"
            />
            <span>{tStages('addButton')}</span>
          </Button>
        </form>

        {formError ? (
          <p
            role="alert"
            className="min-w-0 break-words text-xs font-medium text-[var(--amber)]"
          >
            {formError}
          </p>
        ) : null}

        {stages.length === 0 ? (
          <p className="text-sm text-[var(--mut)]">{tStages('empty')}</p>
        ) : (
          <ol
            className="divide-y divide-[var(--line)] border-t border-[var(--line)]"
            data-testid="stages-list"
          >
            {stages.map((stage, idx) => {
              const statusLabel =
                stage.status === 'done'
                  ? tStages('statusDone')
                  : stage.status === 'cancelled'
                    ? tStages('statusCancelled')
                    : tStages('statusActive');
              const badgeVariant =
                stage.status === 'done'
                  ? 'accent'
                  : stage.status === 'cancelled'
                    ? 'outline'
                    : 'default';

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
                  className="flex min-w-0 flex-wrap items-center justify-between gap-2.5 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="num-iso shrink-0 text-xs font-medium text-[var(--dim)]">
                        {idx + 1}.
                      </span>
                      <span
                        className={cn(
                          'min-w-0 break-words text-sm',
                          stage.status === 'cancelled'
                            ? 'text-[var(--dim)] line-through'
                            : 'font-medium text-[var(--txt)]',
                        )}
                      >
                        {stage.name}
                      </span>
                      <Badge
                        variant={badgeVariant}
                        className={
                          stage.status === 'done'
                            ? ''
                            : 'bg-[var(--card)]'
                        }
                      >
                        {statusLabel}
                      </Badge>
                    </div>

                    <div className="mt-1.5 flex min-w-0 flex-wrap gap-3 text-xs text-[var(--dim)]">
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
                      <Button
                        variant="outline-accent"
                        size="sm"
                        disabled={busy}
                        onClick={() => void onMarkDone(stage.id, today)}
                        data-testid={`stage-done-btn-${stage.id}`}
                      >
                        <Check
                          size={14}
                          strokeWidth={2}
                          aria-hidden="true"
                          className="shrink-0"
                        />
                        <span>{tStages('markDone')}</span>
                      </Button>
                    ) : null}

                    {stage.status === 'done' ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() => void onReopen(stage.id)}
                        data-testid={`stage-reopen-btn-${stage.id}`}
                        className="border border-[var(--line)] text-[var(--mut)] hover:text-[var(--txt)]"
                      >
                        <RotateCcw
                          size={14}
                          strokeWidth={1.75}
                          aria-hidden="true"
                          className="shrink-0"
                        />
                        <span>{tStages('reopen')}</span>
                      </Button>
                    ) : null}

                    {stage.status !== 'cancelled' ? (
                      <Button
                        variant="subtle-amber"
                        size="sm"
                        disabled={busy}
                        onClick={() => void onCancelStage(stage.id, today)}
                        data-testid={`stage-cancel-btn-${stage.id}`}
                      >
                        <X
                          size={14}
                          strokeWidth={1.75}
                          aria-hidden="true"
                          className="shrink-0"
                        />
                        <span>{tStages('cancelStage')}</span>
                      </Button>
                    ) : null}

                    {/* WCAG 2.5.7 keyboard & touch alternatives for drag-and-drop */}
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={busy || idx === 0}
                        onClick={() => void handleMove(idx, 'up')}
                        aria-label={tCommon('moveUp')}
                        data-testid={`stage-move-up-${stage.id}`}
                        className="text-[var(--dim)] hover:text-[var(--txt)]"
                      >
                        <ArrowUp
                          size={15}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      </Button>

                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={busy || idx === stages.length - 1}
                        onClick={() => void handleMove(idx, 'down')}
                        aria-label={tCommon('moveDown')}
                        data-testid={`stage-move-down-${stage.id}`}
                        className="text-[var(--dim)] hover:text-[var(--txt)]"
                      >
                        <ArrowDown
                          size={15}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      </Button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </Card>
    </section>
  );
}
