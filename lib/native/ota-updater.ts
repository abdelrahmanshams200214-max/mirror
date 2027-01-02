import { z } from 'zod';
import { APP_VERSION } from '@/lib/data/constants';
import { isNativeAndroid } from '@/lib/platform/runtime';
import {
  ALLOWED_OTA_URL_PREFIX,
  OTA_CHECK_COOLDOWN_MS,
  OTA_FETCH_TIMEOUT_MS,
  OTA_LAST_CHECK_STORAGE_KEY,
  OTA_MANIFEST_URL,
  type OtaActiveTaskGuards,
  type OtaAppInfoAdapter,
  type OtaApplyResult,
  type OtaBusyFlagKey,
  type OtaCheckOptions,
  type OtaCheckResult,
  type OtaHttpAdapter,
  type OtaManifest,
  type OtaStorageLike,
  type OtaUpdaterAdapter,
} from './ota-types';

export {
  ALLOWED_OTA_URL_PREFIX,
  OTA_CHECK_COOLDOWN_MS,
  OTA_FETCH_TIMEOUT_MS,
  OTA_LAST_CHECK_STORAGE_KEY,
  OTA_MANIFEST_URL,
};

const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F]/;
const WHITESPACE_RE = /\s/;
const SHA256_HEX_RE = /^[0-9a-fA-F]{64}$/;
const SEMVER_RE =
  /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;
const ISO_TIMESTAMP_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const NUMERIC_ID_RE = /^\d+$/;

const ALLOWED_PREFIX_PATHNAME = new URL(ALLOWED_OTA_URL_PREFIX).pathname;

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
}

function parseSemver(raw: string): ParsedSemver | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = SEMVER_RE.exec(trimmed);
  if (!match) return null;

  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (
    !Number.isSafeInteger(major) ||
    !Number.isSafeInteger(minor) ||
    !Number.isSafeInteger(patch)
  ) {
    return null;
  }

  const prerelease = match[4] ? match[4].split('.') : [];
  if (prerelease.some((id) => id.length === 0)) {
    return null;
  }

  return { major, minor, patch, prerelease };
}

/**
 * Compares two SemVer strings (`1.4.0`, `v1.4.2`, `1.5.0-beta.1`).
 * Returns `-1` if `a < b`, `0` if `a === b`, `1` if `a > b`.
 * If `a` is invalid and `b` is valid, returns `-1` so native-version gates fail closed.
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const pa = parseSemver(a);
  const pb = parseSemver(b);

  if (!pa && !pb) return 0;
  if (!pa) return -1;
  if (!pb) return 1;

  if (pa.major !== pb.major) return pa.major < pb.major ? -1 : 1;
  if (pa.minor !== pb.minor) return pa.minor < pb.minor ? -1 : 1;
  if (pa.patch !== pb.patch) return pa.patch < pb.patch ? -1 : 1;

  const aPre = pa.prerelease;
  const bPre = pb.prerelease;
  if (aPre.length === 0 && bPre.length === 0) return 0;
  if (aPre.length === 0) return 1;
  if (bPre.length === 0) return -1;

  const len = Math.max(aPre.length, bPre.length);
  for (let i = 0; i < len; i += 1) {
    const idA = aPre[i];
    const idB = bPre[i];
    if (idA === undefined) return -1;
    if (idB === undefined) return 1;
    if (idA === idB) continue;

    const numA = NUMERIC_ID_RE.test(idA);
    const numB = NUMERIC_ID_RE.test(idB);
    if (numA && numB) {
      const valA = Number(idA);
      const valB = Number(idB);
      if (valA !== valB) return valA < valB ? -1 : 1;
      continue;
    }
    if (numA) return -1;
    if (numB) return 1;
    return idA < idB ? -1 : 1;
  }

  return 0;
}

/** Strict 64-character hexadecimal SHA-256 validator. */
export function isValidSha256Hex(value: string): boolean {
  return typeof value === 'string' && SHA256_HEX_RE.test(value);
}

/**
 * Validates that an OTA URL points strictly to HTTPS GitHub Releases for this repository,
 * with zero control characters, zero whitespace, zero embedded credentials, no custom port,
 * and no path-traversal escape after URL normalization.
 */
export function isTrustedOtaReleaseUrl(url: string): boolean {
  if (typeof url !== 'string' || url.length === 0) return false;
  if (CONTROL_CHAR_RE.test(url) || WHITESPACE_RE.test(url)) return false;
  if (!url.startsWith(ALLOWED_OTA_URL_PREFIX)) return false;

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') return false;
  if (parsed.hostname !== 'github.com') return false;
  if (parsed.username || parsed.password || parsed.port) return false;
  if (!parsed.href.startsWith(ALLOWED_OTA_URL_PREFIX)) return false;
  if (parsed.pathname.length <= ALLOWED_PREFIX_PATHNAME.length) return false;

  return true;
}

const otaManifestSchema = z.object({
  version: z
    .string()
    .refine((v) => parseSemver(v) !== null, { message: 'invalid_version' })
    .transform((v) => v.trim().replace(/^v/i, '')),
  minNativeVersion: z
    .string()
    .refine((v) => parseSemver(v) !== null, {
      message: 'invalid_min_native_version',
    })
    .transform((v) => v.trim().replace(/^v/i, '')),
  bundleUrl: z
    .string()
    .refine(isTrustedOtaReleaseUrl, { message: 'untrusted_bundle_url' }),
  sha256: z
    .string()
    .refine(isValidSha256Hex, { message: 'invalid_sha256' })
    .transform((v) => v.toLowerCase()),
  apkUrl: z
    .string()
    .refine(isTrustedOtaReleaseUrl, { message: 'untrusted_apk_url' }),
  publishedAt: z
    .string()
    .refine(
      (v) => ISO_TIMESTAMP_RE.test(v) && !Number.isNaN(Date.parse(v)),
      { message: 'invalid_published_at' },
    ),
});

/** Parses and cryptographically validates an `ota-manifest.json` payload. */
export function parseOtaManifest(raw: unknown): OtaManifest | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const result = otaManifestSchema.safeParse(raw);
  if (!result.success) {
    return null;
  }

  return result.data;
}

/**
 * Active-Task Guard: returns `true` only when no timer, sync, import,
 * or restore drill is currently running.
 */
export function canApplyOtaNow(guards: OtaActiveTaskGuards): boolean {
  return (
    !guards.hasActiveTimer &&
    !guards.isSyncing &&
    !guards.isImporting &&
    !guards.isRunningRestoreDrill
  );
}

// Shared reactive busy flags for non-context tasks (V11 import, restore drill)
const busyFlagState: { importing: boolean; restore_drill: boolean } = {
  importing: false,
  restore_drill: false,
};
const busyFlagListeners = new Set<() => void>();

export function setOtaBusyFlag(flag: OtaBusyFlagKey, active: boolean): void {
  if (busyFlagState[flag] === active) return;
  busyFlagState[flag] = active;
  for (const listener of busyFlagListeners) {
    try {
      listener();
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function getOtaBusyFlags(): {
  isImporting: boolean;
  isRunningRestoreDrill: boolean;
} {
  return {
    isImporting: busyFlagState.importing,
    isRunningRestoreDrill: busyFlagState.restore_drill,
  };
}

export function subscribeOtaBusyFlags(listener: () => void): () => void {
  busyFlagListeners.add(listener);
  return () => {
    busyFlagListeners.delete(listener);
  };
}

export function resetOtaBusyFlags(): void {
  busyFlagState.importing = false;
  busyFlagState.restore_drill = false;
  for (const listener of busyFlagListeners) {
    try {
      listener();
    } catch {
      // Ignore subscriber errors
    }
  }
}

class OtaTimeoutError extends Error {
  constructor() {
    super('ota_timeout');
    this.name = 'OtaTimeoutError';
  }
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  // Attach noop rejection handler so a late rejection after timeout never goes unhandled
  promise.catch(() => {});

  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new OtaTimeoutError()), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}

function getDefaultStorage(): OtaStorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readLastOtaCheckMs(storage?: OtaStorageLike | null): number | null {
  const store = storage === undefined ? getDefaultStorage() : storage;
  if (!store) return null;
  try {
    const raw = store.getItem(OTA_LAST_CHECK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeLastOtaCheckMs(
  nowMs: number,
  storage?: OtaStorageLike | null,
): void {
  const store = storage === undefined ? getDefaultStorage() : storage;
  if (!store) return;
  try {
    store.setItem(OTA_LAST_CHECK_STORAGE_KEY, String(nowMs));
  } catch {
    // Ignore storage quota or security errors
  }
}

function readOnlineState(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine;
}

async function loadDefaultHttpAdapter(): Promise<OtaHttpAdapter> {
  const { CapacitorHttp } = await import('@capacitor/core');
  return {
    get: async (options) => {
      const response = await CapacitorHttp.get({
        url: options.url,
        connectTimeout: options.connectTimeout,
        readTimeout: options.readTimeout,
        headers: {
          Accept: 'application/json',
        },
      });
      return {
        status: response.status,
        data: response.data,
      };
    },
  };
}

async function loadDefaultUpdaterAdapter(): Promise<OtaUpdaterAdapter> {
  const { CapacitorUpdater } = await import('@capgo/capacitor-updater');
  return {
    notifyAppReady: async () => {
      await CapacitorUpdater.notifyAppReady();
    },
    download: async (options) => {
      const info = await CapacitorUpdater.download({
        url: options.url,
        version: options.version,
        checksum: options.checksum,
      });
      return { id: info.id, version: info.version };
    },
    next: async (options) => {
      await CapacitorUpdater.next({ id: options.id });
    },
    set: async (options) => {
      await CapacitorUpdater.set({ id: options.id });
    },
    current: async () => {
      return await CapacitorUpdater.current();
    },
  };
}

async function loadDefaultAppInfoAdapter(): Promise<OtaAppInfoAdapter> {
  const { App } = await import('@capacitor/app');
  return {
    getVersion: async () => {
      const info = await App.getInfo();
      return info.version;
    },
  };
}

async function resolveNativeVersion(options: OtaCheckOptions): Promise<string> {
  if (options.currentNativeVersion) {
    return options.currentNativeVersion;
  }
  try {
    const adapter = options.appInfo ?? (await loadDefaultAppInfoAdapter());
    const version = await adapter.getVersion();
    if (typeof version === 'string' && version.trim().length > 0) {
      return version.trim();
    }
  } catch {
    // Fall back to compiled app version below
  }
  return APP_VERSION;
}

async function resolveCurrentBundleVersion(
  options: OtaCheckOptions,
  nativeVersion: string,
  updater: OtaUpdaterAdapter | null,
): Promise<string> {
  if (options.currentVersion) {
    return options.currentVersion;
  }
  if (updater?.current) {
    try {
      const curr = await updater.current();
      const bundleVersion = curr?.bundle?.version?.trim() ?? '';
      if (
        bundleVersion &&
        parseSemver(bundleVersion) !== null &&
        compareSemver(bundleVersion, nativeVersion) >= 0
      ) {
        return bundleVersion;
      }
    } catch {
      // Ignore and use nativeVersion
    }
  }
  return nativeVersion;
}

/**
 * Signals healthy startup to `@capgo/capacitor-updater` so automatic
 * Auto-Rollback stays armed if any future OTA bundle fails to boot.
 * Strict no-op on Web/SSR.
 */
export async function notifyOtaAppReady(options?: {
  isNative?: boolean;
  updater?: Pick<OtaUpdaterAdapter, 'notifyAppReady'>;
}): Promise<boolean> {
  const isNative = options?.isNative ?? isNativeAndroid();
  if (!isNative) return false;

  try {
    const updater = options?.updater ?? (await loadDefaultUpdaterAdapter());
    await updater.notifyAppReady();
    return true;
  } catch {
    return false;
  }
}

/**
 * Non-blocking self-hosted OTA check & background download engine:
 * - Skips on Web and when offline.
 * - Honors the 6-hour cooldown unless `force: true`.
 * - Uses `CapacitorHttp.get` (8s timeout) to bypass GitHub Releases CORS.
 * - Strictly validates manifest URLs & 64-hex SHA-256.
 * - Enforces `minNativeVersion` gate before downloading any zip.
 * - Downloads with cryptographic checksum and queues `next({ id })` without forcing reload.
 */
export async function checkAndDownloadOta(
  options: OtaCheckOptions = {},
): Promise<OtaCheckResult> {
  const isNative = options.isNative ?? isNativeAndroid();
  if (!isNative) {
    return { status: 'unsupported' };
  }

  const isOnline = options.isOnline ?? readOnlineState();
  if (!isOnline) {
    return { status: 'offline' };
  }

  const nowMs = options.nowMs ?? Date.now();
  const storage = options.storage;
  if (!options.force) {
    const lastCheckMs = readLastOtaCheckMs(storage);
    if (
      lastCheckMs !== null &&
      nowMs >= lastCheckMs &&
      nowMs - lastCheckMs < OTA_CHECK_COOLDOWN_MS
    ) {
      return { status: 'cooldown' };
    }
  }

  const manifestUrl = options.manifestUrl ?? OTA_MANIFEST_URL;
  if (!isTrustedOtaReleaseUrl(manifestUrl)) {
    return { status: 'error', reason: 'invalid_manifest' };
  }

  const timeoutMs = options.timeoutMs ?? OTA_FETCH_TIMEOUT_MS;

  let rawResponseData: unknown;
  try {
    const http = options.http ?? (await loadDefaultHttpAdapter());
    const response = await withTimeout(
      http.get({
        url: manifestUrl,
        connectTimeout: timeoutMs,
        readTimeout: timeoutMs,
      }),
      timeoutMs,
    );

    if (response.status < 200 || response.status >= 300) {
      return { status: 'error', reason: 'http_error' };
    }
    rawResponseData = response.data;
  } catch (err) {
    if (err instanceof OtaTimeoutError) {
      return { status: 'error', reason: 'timeout' };
    }
    return { status: 'error', reason: 'http_error' };
  }

  let parsedPayload: unknown = rawResponseData;
  if (typeof rawResponseData === 'string') {
    try {
      parsedPayload = JSON.parse(rawResponseData);
    } catch {
      return { status: 'error', reason: 'invalid_manifest' };
    }
  }

  const manifest = parseOtaManifest(parsedPayload);
  if (!manifest) {
    return { status: 'error', reason: 'invalid_manifest' };
  }

  writeLastOtaCheckMs(nowMs, storage);

  const nativeVersion = await resolveNativeVersion(options);

  let updater: OtaUpdaterAdapter | null = options.updater ?? null;
  if (!updater && !options.currentVersion) {
    try {
      updater = await loadDefaultUpdaterAdapter();
    } catch {
      updater = null;
    }
  }

  const currentVersion = await resolveCurrentBundleVersion(
    options,
    nativeVersion,
    updater,
  );

  if (compareSemver(manifest.version, currentVersion) <= 0) {
    return { status: 'up_to_date', currentVersion };
  }

  if (compareSemver(nativeVersion, manifest.minNativeVersion) < 0) {
    return {
      status: 'native_apk_required',
      version: manifest.version,
      minNativeVersion: manifest.minNativeVersion,
      apkUrl: manifest.apkUrl,
    };
  }

  try {
    const activeUpdater = updater ?? (await loadDefaultUpdaterAdapter());
    const bundle = await activeUpdater.download({
      url: manifest.bundleUrl,
      version: manifest.version,
      checksum: manifest.sha256,
    });

    if (!bundle?.id || bundle.id.trim().length === 0) {
      return { status: 'error', reason: 'download_failed' };
    }

    await activeUpdater.next({ id: bundle.id });

    return {
      status: 'ready_to_apply',
      version: manifest.version,
      bundleId: bundle.id,
    };
  } catch {
    return { status: 'error', reason: 'download_failed' };
  }
}

/**
 * Applies a previously downloaded OTA bundle only when all active-task guards are clear.
 */
export async function applyPendingOta(
  bundleId: string,
  guards: OtaActiveTaskGuards,
  options?: {
    isNative?: boolean;
    updater?: Pick<OtaUpdaterAdapter, 'set'>;
  },
): Promise<OtaApplyResult> {
  const isNative = options?.isNative ?? isNativeAndroid();
  if (!isNative) {
    return { applied: false, reason: 'unsupported' };
  }

  if (!bundleId || bundleId.trim().length === 0) {
    return { applied: false, reason: 'missing_bundle' };
  }

  if (!canApplyOtaNow(guards)) {
    return { applied: false, reason: 'active_task' };
  }

  try {
    const updater = options?.updater ?? (await loadDefaultUpdaterAdapter());
    await updater.set({ id: bundleId.trim() });
    return { applied: true };
  } catch {
    return { applied: false, reason: 'apply_failed' };
  }
}
