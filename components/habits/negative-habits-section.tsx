'use client';

import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import type {
  ManageNegativeHabitVM,
  ManageNegativesViewModel,
} from '@/lib/data/negatives-view-models';
import { negativesRepository } from '@/lib/data/repositories';
import { parseLocalizedNumber } from '@/lib/data/validators';
import { reorderIdList } from '@/lib/data/view-models';
import type { MirrorDatabase } from '@/lib/db/schema';
import { formatLatinNumber } from '@/lib/i18n/format';
import type { NegativeHabitRow } from '@/lib/supabase/types';
import { cn } from '@/lib/utils';

const INPUT_CLS =
  'min-h-12 w-full min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)] transition-colors focus-visible:border-[var(--acc)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]/30 disabled:opacity-50';

type FormMode =
  | null
  | { kind: 'create' }
  | { kind: 'edit'; habit: NegativeHabitRow };

export interface NegativeHabitsSectionProps {
  db: MirrorDatabase;
  timezone: string;
  vm: ManageNegativesViewModel;
  onRefresh: () => Promise<unknown>;
}

/**
 * Habits screen negative-habits management section (§12.2, §12.6, §12.9, ADR-07 #6).
 * - Weight validated 0.5..10 (Arabic numerals normalized; 0 forbidden).
 * - Editing weight never mutates historical `weight_applied`.
 * - Delete available ONLY when `hasHistory === false`; otherwise archive-only.
 * - Displays Clean Streak + explicit Recording Coverage beside it.
 */
export function NegativeHabitsSection({
  db,
  timezone,
  vm,
  onRefresh,
}: NegativeHabitsSectionProps) {
  const tNeg = useTranslations('negatives');
  const tCommon = useTranslations('common');
  const tVal = useTranslations('validation');

  const [formMode, setFormMode] = useState<FormMode>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [weightDraft, setWeightDraft] = useState('1');
  const [formError, setFormError] = useState<string | null>(null);
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [deletingItem, setDeletingItem] = useState<ManageNegativeHabitVM | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  const activeIds = vm.active.map((item) => item.habit.id);

  function openCreateForm() {
    setFormMode({ kind: 'create' });
    setNameDraft('');
    setWeightDraft('1');
    setFormError(null);
  }

  function openEditForm(habit: NegativeHabitRow) {
    setFormMode({ kind: 'edit', habit });
    setNameDraft(habit.name);
    setWeightDraft(formatLatinNumber(habit.weight, 2));
    setFormError(null);
  }

  function closeForm() {
    setFormMode(null);
    setFormError(null);
  }

  async function handleSubmitForm() {
    if (!formMode) return;
    setFormError(null);

    const trimmedName = nameDraft.trim();
    if (!trimmedName || trimmedName.length > 80) {
      setFormError(tVal('required'));
      return;
    }

    const parsedWeight = parseLocalizedNumber(weightDraft);
    if (Number.isNaN(parsedWeight) || parsedWeight < 0.5 || parsedWeight > 10) {
      setFormError(tVal('negativeWeightRange'));
      return;
    }

    setBusy(true);
    try {
      if (formMode.kind === 'create') {
        await negativesRepository.createHabit(
          db,
          {
            name: trimmedName,
            weight: parsedWeight,
            status: 'active',
            sort_order: vm.active.length,
          },
          { timezone },
        );
      } else {
        await negativesRepository.updateHabit(
          db,
          formMode.habit.id,
          {
            name: trimmedName,
            weight: parsedWeight,
          },
          { timezone },
        );
      }
      setFormMode(null);
      await onRefresh();
    } catch {
      setFormError(tVal('genericError'));
    } finally {
      setBusy(false);
    }
  }

  async function handleReorder(nextIds: string[]) {
    setBusy(true);
    try {
      await negativesRepository.reorderHabits(db, nextIds, { timezone });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleArchive(habitId: string) {
    setBusy(true);
    try {
      await negativesRepository.archiveHabit(db, habitId, { timezone });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleRestore(habitId: string) {
    setBusy(true);
    try {
      await negativesRepository.unarchiveHabit(db, habitId, { timezone });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingItem) return;
    setBusy(true);
    try {
      await negativesRepository.softDeleteHabit(db, deletingItem.habit.id, {
        timezone,
      });
      setDeletingItem(null);
      await onRefresh();
    } catch {
      setDeletingItem(null);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  function renderHabitCard(
    item: ManageNegativeHabitVM,
    idx: number,
    isArchived: boolean,
  ) {
    return (
      <li
        key={item.habit.id}
        data-testid={`negatives-row-${item.habit.id}`}
        data-negative-name={item.habit.name}
        className="min-w-0 px-3.5 py-3 sm:px-4 sm:py-3.5"
      >
        <div className="flex min-w-0 items-start justify-between gap-2.5">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="min-w-0 break-words text-sm font-semibold leading-snug text-[var(--txt)] sm:text-base">
                {item.habit.name}
              </span>
              <Badge variant="amber" className="text-[11px]">
                <span className="tabular-nums">
                  {tNeg('weightCurrentBadge', {
                    weight: formatLatinNumber(item.habit.weight, 2),
                  })}
                </span>
              </Badge>
              {isArchived ? (
                <Badge variant="outline" className="text-[11px]">
                  {tNeg('archivedBadge')}
                </Badge>
              ) : null}
            </div>

            <p
              data-testid={`negatives-streak-${item.habit.id}`}
              className="tabular-nums min-w-0 break-words text-xs font-medium text-[var(--mut)]"
            >
              {tNeg('cleanStreakSummary', {
                streak: item.cleanStreak.streak,
                recorded: item.cleanStreak.recordedDays,
                total: item.cleanStreak.totalDays,
              })}
              {' · '}
              {tNeg('recent30Count', { count: item.recentCount })}
            </p>

            <div className="flex min-w-0 flex-wrap items-center gap-1.5 pt-1">
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => openEditForm(item.habit)}
                data-testid={`negatives-edit-${item.habit.id}`}
                className="px-2.5 text-[var(--mut)] hover:bg-[var(--card2)] hover:text-[var(--txt)]"
              >
                <Pencil
                  size={13}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="shrink-0"
                />
                <span>{tCommon('edit')}</span>
              </Button>

              {isArchived ? (
                <Button
                  variant="quiet-accent"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleRestore(item.habit.id)}
                  data-testid={`negatives-restore-${item.habit.id}`}
                >
                  <ArchiveRestore
                    size={13}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                  <span>{tNeg('restoreBtn')}</span>
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleArchive(item.habit.id)}
                  data-testid={`negatives-archive-${item.habit.id}`}
                  className="px-2.5 text-[var(--mut)] hover:bg-[var(--card2)] hover:text-[var(--txt)]"
                >
                  <Archive
                    size={13}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                  <span>{tNeg('archiveBtn')}</span>
                </Button>
              )}

              {!item.hasHistory ? (
                <Button
                  variant="subtle-amber"
                  size="sm"
                  disabled={busy}
                  onClick={() => setDeletingItem(item)}
                  data-testid={`negatives-delete-${item.habit.id}`}
                >
                  <Trash2
                    size={13}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                  <span>{tNeg('deleteBtn')}</span>
                </Button>
              ) : null}
            </div>

            {item.hasHistory ? (
              <p
                data-testid={`negatives-archive-only-${item.habit.id}`}
                className="min-w-0 break-words text-[11px] text-[var(--dim)]"
              >
                {tNeg('archiveOnlyHint')}
              </p>
            ) : null}
          </div>

          {!isArchived ? (
            <div className="flex shrink-0 items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                disabled={busy || !item.canMoveUp}
                onClick={() =>
                  void handleReorder(reorderIdList(activeIds, idx, 'up'))
                }
                aria-label={tCommon('moveUp')}
                data-testid={`negatives-move-up-${item.habit.id}`}
                className="text-[var(--dim)] hover:text-[var(--txt)]"
              >
                <ArrowUp size={15} strokeWidth={1.75} aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                disabled={busy || !item.canMoveDown}
                onClick={() =>
                  void handleReorder(reorderIdList(activeIds, idx, 'down'))
                }
                aria-label={tCommon('moveDown')}
                data-testid={`negatives-move-down-${item.habit.id}`}
                className="text-[var(--dim)] hover:text-[var(--txt)]"
              >
                <ArrowDown size={15} strokeWidth={1.75} aria-hidden="true" />
              </Button>
            </div>
          ) : null}
        </div>
      </li>
    );
  }

  return (
    <section
      data-testid="habits-negatives-section"
      className="space-y-4 border-t border-[var(--line)] pt-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <h2 className="min-w-0 break-words text-lg font-bold text-[var(--txt)]">
            {tNeg('manageTitle')}
          </h2>
          <p className="min-w-0 break-words text-xs text-[var(--mut)]">
            {tNeg('manageSubtitle')}
          </p>
        </div>

        {!formMode ? (
          <Button
            variant="quiet-accent"
            size="sm"
            onClick={openCreateForm}
            data-testid="negatives-new-btn"
            className="border border-[var(--acc-border)] bg-[var(--acc-soft)] px-3"
          >
            <Plus
              size={15}
              strokeWidth={2}
              aria-hidden="true"
              className="shrink-0"
            />
            <span>{tNeg('newBtn')}</span>
          </Button>
        ) : null}
      </div>

      {/* Add / Edit inline form */}
      {formMode ? (
        <Card data-testid="negatives-form-card" className="space-y-3.5 p-4 sm:p-5">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <h3 className="min-w-0 break-words text-sm font-semibold text-[var(--txt)]">
              {formMode.kind === 'create'
                ? tNeg('formCreateTitle')
                : tNeg('formEditTitle')}
            </h3>
            <Button
              variant="ghost"
              size="icon"
              onClick={closeForm}
              aria-label={tCommon('close')}
            >
              <X size={16} strokeWidth={1.75} aria-hidden="true" />
            </Button>
          </div>

          <form
            className="space-y-3.5"
            onSubmit={(e) => {
              e.preventDefault();
              void handleSubmitForm();
            }}
          >
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)] sm:col-span-2">
                <span className="min-w-0 break-words">{tNeg('nameLabel')}</span>
                <input
                  type="text"
                  maxLength={80}
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  placeholder={tNeg('namePlaceholder')}
                  data-testid="negatives-form-name"
                  className={INPUT_CLS}
                />
              </label>

              <label className="flex min-w-0 flex-col gap-1.5 text-xs text-[var(--mut)]">
                <span className="min-w-0 break-words">{tNeg('weightLabel')}</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={weightDraft}
                  onChange={(e) => setWeightDraft(e.target.value)}
                  data-testid="negatives-form-weight"
                  className={cn(INPUT_CLS, 'num-iso')}
                />
              </label>
            </div>

            <div className="space-y-1 text-xs text-[var(--dim)]">
              <p className="min-w-0 break-words">{tNeg('weightHint')}</p>
              <p className="min-w-0 break-words">
                {tNeg('weightForwardOnlyHint')}
              </p>
            </div>

            {formError ? (
              <p
                role="alert"
                data-testid="negatives-form-error"
                className="min-w-0 break-words rounded-xl border border-[var(--amber)]/35 bg-[var(--amber-soft)] p-3 text-xs font-medium text-[var(--amber)]"
              >
                {formError}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={closeForm}
                disabled={busy}
                data-testid="negatives-form-cancel"
              >
                {tCommon('cancel')}
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={busy}
                data-testid="negatives-form-submit"
              >
                {formMode.kind === 'create'
                  ? tNeg('submitCreate')
                  : tNeg('submitSave')}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      {/* Active negative habits */}
      {vm.active.length === 0 ? (
        !formMode ? (
          <p
            data-testid="negatives-empty-state"
            className="min-w-0 break-words rounded-2xl border border-dashed border-[var(--line)] bg-[var(--card2)]/40 p-4 text-sm text-[var(--mut)]"
          >
            {tNeg('emptyTitle')}
          </p>
        ) : null
      ) : (
        <Card className="p-0 overflow-hidden">
          <ol
            className="divide-y divide-[var(--line)]"
            data-testid="negatives-active-list"
          >
            {vm.active.map((item, idx) => renderHabitCard(item, idx, false))}
          </ol>
        </Card>
      )}

      {/* Collapsible archived negative habits */}
      {vm.archived.length > 0 ? (
        <div
          data-testid="negatives-archived-section"
          className="min-w-0 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--card)]"
        >
          <button
            type="button"
            onClick={() => setArchivedOpen((v) => !v)}
            aria-expanded={archivedOpen}
            data-testid="negatives-archived-toggle"
            className="flex min-h-12 w-full min-w-0 items-center justify-between gap-2 px-4 text-start text-xs font-medium text-[var(--mut)] transition-colors hover:text-[var(--txt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]"
          >
            <span className="min-w-0 break-words">
              {tNeg('archivedToggle', {
                count: formatLatinNumber(vm.archived.length, 0),
              })}
            </span>
            <ChevronDown
              size={16}
              strokeWidth={1.75}
              aria-hidden="true"
              className={cn(
                'shrink-0 text-[var(--dim)] transition-transform duration-200',
                archivedOpen ? 'rotate-180' : '',
              )}
            />
          </button>

          {archivedOpen ? (
            <ol
              className="divide-y divide-[var(--line)] border-t border-[var(--line)]"
              data-testid="negatives-archived-list"
            >
              {vm.archived.map((item, idx) => renderHabitCard(item, idx, true))}
            </ol>
          ) : null}
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(deletingItem)}
        testId="negatives-delete-confirm"
        title={tNeg('deleteConfirmTitle')}
        description={deletingItem?.habit.name ?? ''}
        confirmLabel={tNeg('deleteBtn')}
        busy={busy}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeletingItem(null)}
      />
    </section>
  );
}
