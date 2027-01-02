import { isNativeAndroid } from './runtime';

export const HAPTICS_STORAGE_KEY = 'mirror_haptics_enabled';

function prefersReducedMotion(): boolean {
  if (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function'
  ) {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** Reads whether subtle native haptics are enabled (defaults to `true` when unset). */
export function isHapticsEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(HAPTICS_STORAGE_KEY);
    if (raw === 'false' || raw === '0') return false;
    return true;
  } catch {
    return true;
  }
}

/** Persists the user's haptics toggle preference safely. */
export function setHapticsEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HAPTICS_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore restricted storage environments
  }
}

async function triggerImpact(kind: 'light' | 'medium'): Promise<void> {
  if (!isNativeAndroid()) return;
  if (!isHapticsEnabled()) return;
  if (prefersReducedMotion()) return;

  try {
    const { Haptics, ImpactStyle } = await import('@capacitor/haptics');
    await Haptics.impact({
      style: kind === 'light' ? ImpactStyle.Light : ImpactStyle.Medium,
    });
  } catch {
    // Gracefully ignore devices without haptic actuators
  }
}

export async function triggerLightHaptic(): Promise<void> {
  await triggerImpact('light');
}

export async function triggerMediumHaptic(): Promise<void> {
  await triggerImpact('medium');
}
