'use client';

import { Check, Pencil, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  parseUserDurationToIntegerSeconds,
  type ActionDaySessionsVM,
} from '@/lib/data/timer-helpers';
import {
  formatLatinNumber,
  formatLocalTime,
  formatQuantityWithUnit,
} from '@/lib/i18n/format';
import type { AppLocale } from '@/lib/i18n/routing';
import type { ActionRow } from '@/lib/supabase/types';
import { cn } from '@/lib/utils';
import { LiveTimerClock } from './active-timer-bar';

const INPUT_CLS =
  'min-h-12 w-full min-w-0 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3.5 text-sm text-[var(--txt)] placeholder:text-[var(--dim)] transition-colors focus-visible:border-[var(--acc)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]/30';

export interface TimerSessionsPanelProps {
  action: ActionRow;
  sessionsVm: ActionDaySessionsVM;
  locale: AppLocale;
  timezone: string;
  lastEditKind: 'session_edited' | 'day_corrected' | null;
  onEditSession: (sessionId: string, newSeconds: number) => Promise<void>;
  onDeleteSession: (sessionId: string) => Promise<void>;
}

/**
 * Visible sessions manager inside HabitRow for duration actions (§8.2).
 * Allows editing a session's duration (localized digits normalized) or deleting (void + discard with Undo).
 */
export function TimerSessionsPanel({
  action,
  sessionsVm,
  locale,
  timezone,
  lastEditKind,
  onEditSession,
  onDeleteSession,
}: TimerSessionsPanelProps) {
  const tTimer = useTranslations('timer');
  const tCommon = useTranslations('common');
  const tVal = useTranslations('validation');

  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const unit = action.unit;

  async function handleSaveEdit(sessionId: string) {
    setEditError(null);
    const parsedSeconds = parseUserDurationToIntegerSeconds(editValue, action);
    if (parsedSeconds === null || parsedSeconds < 0) {
      setEditError(tVal('nonNegativeNumber'));
      return;
    }
    setBusyId(sessionId);
    try {
      await onEditSession(sessionId, parsedSeconds);
      setEditingSessionId(null);
      setEditValue('');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(sessionId: string) {
    setBusyId(sessionId);
    try {
      await onDeleteSession(sessionId);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div
      data-testid={`habit-sessions-panel-${action.id}`}
      className="mt-4 space-y-3 border-t border-[var(--line)] pt-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-semibold text-[var(--mut)]">
          {tTimer('sessionsTitle')}
        </h4>
        {lastEditKind ? (
          <Badge
            variant="accent"
            data-testid={`habit-edit-kind-notice-${action.id}`}
          >
            {lastEditKind === 'session_edited'
              ? tTimer('sessionEditedNotice')
              : tTimer('dayTotalCorrectedNotice')}
          </Badge>
        ) : null}
      </div>

      {sessionsVm.hasManualDiff ? (
        <p
          data-testid={`habit-sessions-panel-diff-${action.id}`}
          className="tabular-nums min-w-0 break-words rounded-xl border border-[var(--line)] bg-[var(--card2)] px-3 py-2 text-xs text-[var(--mut)]"
        >
          {tTimer('manualDiffNotice', {
            sessions: formatQuantityWithUnit(
              sessionsVm.sessionsTotalUser,
              unit,
              2,
            ),
            day: formatQuantityWithUnit(sessionsVm.dayTotalUser, unit, 2),
            diff: formatQuantityWithUnit(sessionsVm.manualDiffUser, unit, 2),
          })}
        </p>
      ) : null}

      {sessionsVm.sessions.length === 0 ? (
        <p className="text-xs text-[var(--dim)]">{tTimer('sessionsEmpty')}</p>
      ) : (
        <ul className="space-y-2">
          {sessionsVm.sessions.map((item) => {
            const isEditing = editingSessionId === item.id;
            const isBusy = busyId === item.id;
            const startTimeLabel = formatLocalTime(
              item.startedAt,
              locale,
              timezone,
            );

            return (
              <li
                key={item.id}
                data-testid={`timer-session-row-${item.id}`}
                className="min-w-0 rounded-xl border border-[var(--line)]/70 bg-[var(--card2)]/70 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
                    <span className="text-[var(--mut)]">
                      {tTimer('sessionStartedAt')}
                    </span>
                    <span className="num-iso font-medium text-[var(--txt)]">
                      {startTimeLabel}
                    </span>

                    {item.status === 'running' ? (
                      <Badge variant="accent">
                        <span
                          aria-hidden="true"
                          className="size-1.5 rounded-full bg-[var(--acc)] animate-pulse motion-reduce:animate-none"
                        />
                        <span>{tTimer('runningBadge')}</span>
                        <LiveTimerClock
                          key={item.id}
                          startedAtIso={item.startedAt}
                          className="num-iso font-semibold"
                        />
                      </Badge>
                    ) : (
                      <span className="tabular-nums font-semibold text-[var(--txt)]">
                        {formatQuantityWithUnit(item.effectiveUserQty, unit, 2)}
                      </span>
                    )}

                    {item.isCorrected ? (
                      <Badge variant="outline" className="bg-[var(--card)]">
                        {tTimer('sessionCorrectedBadge')}
                      </Badge>
                    ) : null}

                    {item.isVoided ? (
                      <Badge variant="amber">
                        {tTimer('sessionVoidedBadge')}
                      </Badge>
                    ) : null}
                  </div>

                  {item.status === 'done' && !item.isVoided ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => {
                          setEditError(null);
                          setEditingSessionId(isEditing ? null : item.id);
                          setEditValue(
                            formatLatinNumber(item.effectiveUserQty, 2),
                          );
                        }}
                        data-testid={`timer-session-edit-btn-${item.id}`}
                      >
                        <Pencil
                          size={13}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>{tTimer('sessionEditBtn')}</span>
                      </Button>
                      <Button
                        variant="subtle-amber"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => void handleDelete(item.id)}
                        data-testid={`timer-session-delete-btn-${item.id}`}
                      >
                        <Trash2
                          size={13}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>{tTimer('sessionDeleteBtn')}</span>
                      </Button>
                    </div>
                  ) : null}
                </div>

                {isEditing ? (
                  <div className="mt-3 space-y-2">
                    <label className="flex min-w-0 flex-col gap-1 text-xs text-[var(--mut)]">
                      <span>{tTimer('sessionEditInputLabel', { unit })}</span>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          data-testid={`timer-session-edit-input-${item.id}`}
                          className={cn(INPUT_CLS, 'num-iso flex-1')}
                        />
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void handleSaveEdit(item.id)}
                          data-testid={`timer-session-edit-save-${item.id}`}
                        >
                          <Check
                            size={14}
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <span>{tTimer('sessionSaveBtn')}</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => {
                            setEditingSessionId(null);
                            setEditError(null);
                          }}
                        >
                          <X size={14} strokeWidth={1.75} aria-hidden="true" />
                          <span>{tCommon('cancel')}</span>
                        </Button>
                      </div>
                    </label>
                    {editError ? (
                      <p
                        role="alert"
                        className="text-xs font-medium text-[var(--amber)]"
                      >
                        {editError}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
