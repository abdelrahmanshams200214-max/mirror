import type { AppLocale } from '@/lib/i18n/routing';
import { resolveParentFallbackRoute } from './routes';

export type BackOverlayPriority = 1 | 2;

export const EXIT_DOUBLE_PRESS_WINDOW_MS = 2000;

interface RegisteredOverlay {
  id: string;
  priority: BackOverlayPriority;
  seq: number;
  onClose: () => void;
}

export type BackActionResult =
  | { action: 'close_overlay'; id: string; priority: BackOverlayPriority }
  | { action: 'navigate_back'; fallbackRoute: string }
  | { action: 'navigate_today'; targetRoute: string }
  | { action: 'prompt_exit'; nextLastExitPressMs: number }
  | { action: 'exit_app' };

const PRIMARY_NON_TODAY_TABS = new Set([
  '/goals',
  '/periods',
  '/habits',
  '/progress',
]);

let seqCounter = 0;
const overlayStack: RegisteredOverlay[] = [];

function stripLocaleAndTrailingSlash(rawPathname: string): string {
  const withoutQuery = rawPathname.split(/[?#]/, 1)[0] ?? '/';
  let normalized = withoutQuery.trim() || '/';
  if (!normalized.startsWith('/')) {
    normalized = `/${normalized}`;
  }
  if (normalized.length > 1 && normalized.endsWith('/')) {
    normalized = normalized.slice(0, -1);
  }
  const localeMatch = /^\/(?:ar|en)(\/.*)?$/i.exec(normalized);
  if (localeMatch) {
    normalized = localeMatch[1] || '/';
  }
  if (normalized.length > 1 && normalized.endsWith('/')) {
    normalized = normalized.slice(0, -1);
  }
  return normalized;
}

/**
 * Registers an active overlay in the central hardware Back stack.
 * - Priority 1 (Dialog / Select popover) always dismisses before Priority 2 (Bottom / Side Sheet).
 * - Within the same priority, dismissal is strictly LIFO.
 */
export function registerBackOverlay(
  id: string,
  priority: BackOverlayPriority,
  onClose: () => void,
): () => void {
  const existingIdx = overlayStack.findIndex((entry) => entry.id === id);
  if (existingIdx >= 0) {
    overlayStack.splice(existingIdx, 1);
  }

  seqCounter += 1;
  const entry: RegisteredOverlay = {
    id,
    priority,
    seq: seqCounter,
    onClose,
  };
  overlayStack.push(entry);

  return () => {
    const idx = overlayStack.indexOf(entry);
    if (idx >= 0) {
      overlayStack.splice(idx, 1);
    }
  };
}

/**
 * Returns the highest-priority (lowest numeric priority), most recently opened overlay.
 */
export function getTopBackOverlay(): {
  id: string;
  priority: BackOverlayPriority;
  onClose: () => void;
} | null {
  if (overlayStack.length === 0) return null;

  let winner: RegisteredOverlay | null = null;
  for (const entry of overlayStack) {
    if (!winner) {
      winner = entry;
      continue;
    }
    if (
      entry.priority < winner.priority ||
      (entry.priority === winner.priority && entry.seq > winner.seq)
    ) {
      winner = entry;
    }
  }
  return winner
    ? { id: winner.id, priority: winner.priority, onClose: winner.onClose }
    : null;
}

/** Clears all registered overlays (intended for test isolation). */
export function clearBackOverlays(): void {
  overlayStack.length = 0;
  seqCounter = 0;
}

/**
 * Deterministic 5-level Android hardware Back resolution (ADR-21):
 * 1. Close top Priority 1 overlay (`Select`, `ConfirmDialog`, `TimerReviewDialog`).
 * 2. Close top Priority 2 overlay (`SettingsSheet`, `DayMarkSheet`, `GoalPauseSheet`, `LinkActionSheet`).
 * 3. Sub-screen / form -> `navigate_back` (with safe parent fallback when `!canGoBack`).
 * 4. Non-Today primary tab -> `navigate_today` (`/${locale}/today`).
 * 5. Already on `/${locale}/today` -> 1st press `prompt_exit`, 2nd press within `2000ms` -> `exit_app`.
 */
export function resolveHardwareBackAction(input: {
  pathname: string;
  locale: AppLocale;
  nowMs: number;
  lastExitPressMs: number | null;
  canGoBack: boolean;
}): BackActionResult {
  const topOverlay = getTopBackOverlay();
  if (topOverlay) {
    return {
      action: 'close_overlay',
      id: topOverlay.id,
      priority: topOverlay.priority,
    };
  }

  const normalizedRoute = stripLocaleAndTrailingSlash(input.pathname);

  if (normalizedRoute === '/' || normalizedRoute === '/today') {
    if (
      input.lastExitPressMs !== null &&
      input.nowMs >= input.lastExitPressMs &&
      input.nowMs - input.lastExitPressMs <= EXIT_DOUBLE_PRESS_WINDOW_MS
    ) {
      return { action: 'exit_app' };
    }
    return {
      action: 'prompt_exit',
      nextLastExitPressMs: input.nowMs,
    };
  }

  if (PRIMARY_NON_TODAY_TABS.has(normalizedRoute)) {
    return {
      action: 'navigate_today',
      targetRoute: `/${input.locale}/today`,
    };
  }

  return {
    action: 'navigate_back',
    fallbackRoute: resolveParentFallbackRoute(input.pathname, input.locale),
  };
}

/**
 * Invokes the top registered overlay's `onClose` handler when `resolveHardwareBackAction`
 * resolves to `close_overlay`.
 */
export function closeTopBackOverlay(): boolean {
  const top = getTopBackOverlay();
  if (!top) return false;
  top.onClose();
  return true;
}
