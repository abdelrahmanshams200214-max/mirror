'use client';

import { Check, Minus, Save } from 'lucide-react';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import type { ISODate } from '@/lib/calc/date';
import type { TodayNegativeItemVM } from '@/lib/data/negatives-view-models';
import { formatLatinNumber } from '@/lib/i18n/format';
import type { NegativeReason } from '@/lib/supabase/types';
import { cn } from '@/lib/utils';

const NEGATIVE_REASONS: readonly NegativeReason[] = [
  'travel',
  'busy',
  'illness',
  'fatigue',
  'none',
  'other',
] as const;

const NOTE_INPUT_CLS =
  'min-h-12 w-full min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)] transition-colors focus-visible:border-[var(--acc)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]/30 disabled:opacity-50';

interface ContextEditorProps {
  habitId: string;
  habitName: string;
  initialReason: NegativeReason | null;
  initialNote: string;
  disabled: boolean;
  onSave: (reason: NegativeReason | null, note: string) => Promise<void>;
}

function NegativeOccurrenceContextEditor({
  habitId,
  habitName,
  initialReason,
  initialNote,
  disabled,
  onSave,
}: ContextEditorProps) {
  const tNeg = useTranslations('negatives');
  const [reasonDraft, setReasonDraft] = useState<string>(initialReason ?? '');
  const [noteDraft, setNoteDraft] = useState<string>(initialNote);

  const reasonOptions = NEGATIVE_REASONS.map((r) => ({
    value: r,
    label: tNeg(`reasons.${r}`),
  }));

  return (
    <div
      data-testid={`today-negative-context-${habitId}`}
      className="mt-3 space-y-2.5 border-t border-[var(--amber)]/25 bg-[var(--amber-soft)]/35 px-3 py-3 rounded-xl"
    >
      <div className="grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="min-w-0 break-words text-xs font-medium text-[var(--mut)]">
            {tNeg('reasonLabel')}
          </span>
          <Select
            size="sm"
            value={reasonDraft}
            onValueChange={setReasonDraft}
            placeholder={tNeg('reasonPlaceholder')}
            ariaLabel={`${tNeg('reasonLabel')} — ${habitName}`}
            disabled={disabled}
            testId={`today-negative-reason-${habitId}`}
            triggerClassName="bg-[var(--card)] text-xs"
            options={reasonOptions}
          />
        </div>

        <label className="flex min-w-0 flex-col gap-1">
          <span className="min-w-0 break-words text-xs font-medium text-[var(--mut)]">
            {tNeg('noteLabel')}
          </span>
          <input
            type="text"
            maxLength={200}
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            placeholder={tNeg('notePlaceholder')}
            disabled={disabled}
            data-testid={`today-negative-note-${habitId}`}
            className={NOTE_INPUT_CLS}
          />
        </label>
      </div>

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 flex-1 break-words text-xs text-[var(--dim)]">
          {tNeg('reasonContextHint')}
        </p>
        <Button
          variant="secondary"
          size="sm"
          disabled={disabled}
          onClick={() => {
            const parsedReason =
              reasonDraft && NEGATIVE_REASONS.includes(reasonDraft as NegativeReason)
                ? (reasonDraft as NegativeReason)
                : null;
            void onSave(parsedReason, noteDraft);
          }}
          data-testid={`today-negative-save-context-${habitId}`}
        >
          <Save size={14} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
          <span>{tNeg('saveContextBtn')}</span>
        </Button>
      </div>
    </div>
  );
}

export interface TodayNegativesSectionProps {
  items: readonly TodayNegativeItemVM[];
  selectedDate: ISODate;
  busyHabitId: string | null;
  onMarkOccurred: (item: TodayNegativeItemVM) => Promise<void>;
  onMarkNotOccurred: (item: TodayNegativeItemVM) => Promise<void>;
  onClear: (item: TodayNegativeItemVM) => Promise<void>;
  onSaveContext: (
    item: TodayNegativeItemVM,
    reason: NegativeReason | null,
    note: string,
  ) => Promise<void>;
}

/**
 * Today screen «سلبيات اليوم» section (§12.3, §12.4).
 * - Renders NOTHING when `items.length === 0`.
 * - Uses calm `--amber` / `--amber-soft` / `--amber-fg` for "Occurred" (ZERO red warning colors).
 * - Never affects Today's positive action completion count or action streaks.
 */
export function TodayNegativesSection({
  items,
  selectedDate,
  busyHabitId,
  onMarkOccurred,
  onMarkNotOccurred,
  onClear,
  onSaveContext,
}: TodayNegativesSectionProps) {
  const tNeg = useTranslations('negatives');

  if (items.length === 0) return null;

  return (
    <Card data-testid="today-negatives-section" className="p-0 overflow-hidden">
      <CardHeader className="border-b border-[var(--line)] p-4">
        <CardTitle className="text-sm font-semibold">{tNeg('todayTitle')}</CardTitle>
        <CardDescription className="text-xs">{tNeg('todaySubtitle')}</CardDescription>
      </CardHeader>
      <CardContent className="divide-y divide-[var(--line)] p-0">
        {items.map((item) => {
          const occurred = item.occurrence?.occurred === true;
          const clean = item.occurrence?.occurred === false;
          const isBusy = busyHabitId === item.habit.id;

          return (
            <div
              key={`${item.habit.id}-${selectedDate}`}
              data-testid={`today-negative-row-${item.habit.id}`}
              data-negative-name={item.habit.name}
              className={cn(
                'min-w-0 px-4 py-3 transition-colors',
                occurred ? 'bg-[var(--amber-soft)]/25' : '',
              )}
            >
              <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="min-w-0 break-words text-sm font-semibold leading-snug text-[var(--txt)] sm:text-base">
                    {item.habit.name}
                  </span>
                  <Badge variant={occurred ? 'amber' : 'outline'}>
                    <span className="num-iso">
                      {tNeg('weightBadge', {
                        weight: formatLatinNumber(item.displayWeight, 2),
                      })}
                    </span>
                  </Badge>
                </div>

                <div className="grid min-w-0 grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:items-center">
                  <Button
                    variant={occurred ? 'amber' : 'secondary'}
                    size="sm"
                    disabled={isBusy}
                    aria-pressed={occurred}
                    onClick={() => {
                      if (occurred) {
                        void onClear(item);
                      } else {
                        void onMarkOccurred(item);
                      }
                    }}
                    data-testid={`today-negative-occurred-${item.habit.id}`}
                    className="min-h-12 px-3.5"
                  >
                    <Minus
                      size={15}
                      strokeWidth={2}
                      aria-hidden="true"
                      className="shrink-0"
                    />
                    <span>{tNeg('occurredBtn')}</span>
                  </Button>

                  <Button
                    variant={clean ? 'outline-accent' : 'secondary'}
                    size="sm"
                    disabled={isBusy}
                    aria-pressed={clean}
                    onClick={() => {
                      if (clean) {
                        void onClear(item);
                      } else {
                        void onMarkNotOccurred(item);
                      }
                    }}
                    data-testid={`today-negative-clean-${item.habit.id}`}
                    className="min-h-12 px-3.5"
                  >
                    <Check
                      size={15}
                      strokeWidth={2}
                      aria-hidden="true"
                      className="shrink-0"
                    />
                    <span>{tNeg('notOccurredBtn')}</span>
                  </Button>
                </div>
              </div>

              {occurred && item.occurrence ? (
                <NegativeOccurrenceContextEditor
                  key={`${item.occurrence.id}-${item.occurrence.reason ?? ''}-${item.occurrence.note ?? ''}`}
                  habitId={item.habit.id}
                  habitName={item.habit.name}
                  initialReason={item.occurrence.reason}
                  initialNote={item.occurrence.note ?? ''}
                  disabled={isBusy}
                  onSave={(reason, note) => onSaveContext(item, reason, note)}
                />
              ) : null}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
