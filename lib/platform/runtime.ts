export type MirrorPlatform = 'web' | 'android' | 'ios';

interface CapacitorGlobalShape {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
}

function readCapacitorGlobal(): CapacitorGlobalShape | null {
  if (typeof globalThis === 'undefined') return null;
  const candidate = (globalThis as { Capacitor?: unknown }).Capacitor;
  if (!candidate || typeof candidate !== 'object') return null;
  return candidate as CapacitorGlobalShape;
}

/**
 * Returns true only when compiled with NEXT_PUBLIC_BUILD_TARGET=capacitor.
 * Keeps Web/Vercel URLs completely unchanged while switching Capacitor export builds
 * to static query-param routes.
 */
export function isCapacitorExportBuild(): boolean {
  return process.env.NEXT_PUBLIC_BUILD_TARGET === 'capacitor';
}

/**
 * Detects the active runtime platform safely without importing @capacitor/core.
 */
export function getPlatform(): MirrorPlatform {
  const cap = readCapacitorGlobal();
  if (!cap) return 'web';

  try {
    const isNative =
      typeof cap.isNativePlatform === 'function'
        ? cap.isNativePlatform()
        : false;
    if (!isNative) return 'web';

    const platform =
      typeof cap.getPlatform === 'function' ? cap.getPlatform() : '';
    if (platform === 'android') return 'android';
    if (platform === 'ios') return 'ios';
    return 'web';
  } catch {
    return 'web';
  }
}

export function isNativeAndroid(): boolean {
  return getPlatform() === 'android';
}
