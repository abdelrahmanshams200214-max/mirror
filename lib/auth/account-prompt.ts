import { addDays, type ISODate } from '@/lib/calc/date';

export const ACCOUNT_PROMPT_SNOOZE_COUNT_KEY =
  'account_prompt_snooze_count' as const;
export const ACCOUNT_PROMPT_SNOOZE_UNTIL_KEY =
  'account_prompt_snooze_until' as const;
export const ACCOUNT_PROMPT_SESSION_KEY =
  'mirror-account-prompt-dismissed' as const;

export interface AccountPromptInput {
  isAuthenticated: boolean;
  liveLogCount: number;
  today: ISODate;
  snoozeCount: number;
  snoozeUntil: ISODate | null;
  dismissedThisSession: boolean;
}

export interface NextAccountPromptSnooze {
  nextCount: number;
  nextSnoozeUntil: ISODate | null;
  dismissSession: boolean;
}

/**
 * Pure visibility predicate implementing §6 Step 5:
 * - Only appears when unauthenticated AND user has at least 1 live log.
 * - 1st "Later": hidden for remainder of current session (returns next open).
 * - 2nd+ "Later": silent for 7 days (`snoozeUntil = addDays(today, 7)`), then returns weekly.
 */
export function shouldShowAccountPrompt(input: AccountPromptInput): boolean {
  if (input.isAuthenticated) return false;
  if (input.liveLogCount < 1) return false;
  if (input.dismissedThisSession) return false;

  if (
    input.snoozeCount >= 2 &&
    input.snoozeUntil !== null &&
    input.today < input.snoozeUntil
  ) {
    return false;
  }

  return true;
}

/**
 * Computes the next snooze state when the user clicks "Later" on the account card (§6 Step 5).
 */
export function computeNextAccountPromptSnooze(
  currentCount: number,
  today: ISODate,
): NextAccountPromptSnooze {
  const safeCount =
    Number.isFinite(currentCount) && currentCount > 0
      ? Math.floor(currentCount)
      : 0;
  const nextCount = safeCount + 1;

  if (nextCount === 1) {
    return {
      nextCount: 1,
      nextSnoozeUntil: null,
      dismissSession: true,
    };
  }

  return {
    nextCount,
    nextSnoozeUntil: addDays(today, 7),
    dismissSession: true,
  };
}

const sessionListeners = new Set<() => void>();

export function subscribeAccountPromptSession(
  callback: () => void,
): () => void {
  sessionListeners.add(callback);
  return () => {
    sessionListeners.delete(callback);
  };
}

export function readAccountPromptSessionDismissed(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.sessionStorage.getItem(ACCOUNT_PROMPT_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeAccountPromptSessionDismissed(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(ACCOUNT_PROMPT_SESSION_KEY, '1');
  } catch {
    // Ignore restricted storage contexts
  }
  for (const listener of sessionListeners) {
    listener();
  }
}
