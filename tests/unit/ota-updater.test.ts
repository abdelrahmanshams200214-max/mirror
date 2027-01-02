// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ALLOWED_OTA_URL_PREFIX,
  applyPendingOta,
  canApplyOtaNow,
  checkAndDownloadOta,
  compareSemver,
  getOtaBusyFlags,
  isTrustedOtaReleaseUrl,
  isValidSha256Hex,
  notifyOtaAppReady,
  OTA_CHECK_COOLDOWN_MS,
  OTA_FETCH_TIMEOUT_MS,
  OTA_LAST_CHECK_STORAGE_KEY,
  OTA_MANIFEST_URL,
  parseOtaManifest,
  resetOtaBusyFlags,
  setOtaBusyFlag,
  subscribeOtaBusyFlags,
} from '@/lib/native/ota-updater';
import type {
  OtaActiveTaskGuards,
  OtaAppInfoAdapter,
  OtaHttpAdapter,
  OtaManifest,
  OtaStorageLike,
  OtaUpdaterAdapter,
} from '@/lib/native/ota-types';

const VALID_SHA256 =
  'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';
const VALID_BUNDLE_URL = `${ALLOWED_OTA_URL_PREFIX}download/v1.5.0/mirror-ota-v1.5.0.zip`;
const VALID_APK_URL = `${ALLOWED_OTA_URL_PREFIX}download/v1.5.0/mirror-v1.5.0-release.apk`;

function createValidManifest(overrides: Partial<OtaManifest> = {}): OtaManifest {
  return {
    version: '1.5.0',
    minNativeVersion: '1.4.0',
    bundleUrl: VALID_BUNDLE_URL,
    sha256: VALID_SHA256,
    apkUrl: VALID_APK_URL,
    publishedAt: '2027-01-02T12:00:00Z',
    ...overrides,
  };
}

function createMemoryStorage(): OtaStorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

function createMockUpdater(
  overrides: Partial<OtaUpdaterAdapter> = {},
): OtaUpdaterAdapter & {
  notifyAppReady: ReturnType<typeof vi.fn<OtaUpdaterAdapter['notifyAppReady']>>;
  download: ReturnType<typeof vi.fn<OtaUpdaterAdapter['download']>>;
  next: ReturnType<typeof vi.fn<OtaUpdaterAdapter['next']>>;
  set: ReturnType<typeof vi.fn<OtaUpdaterAdapter['set']>>;
  current: ReturnType<typeof vi.fn<NonNullable<OtaUpdaterAdapter['current']>>>;
} {
  return {
    notifyAppReady: vi.fn(async () => undefined),
    download: vi.fn(async () => ({ id: 'bundle-150', version: '1.5.0' })),
    next: vi.fn(async () => undefined),
    set: vi.fn(async () => undefined),
    current: vi.fn(async () => ({ bundle: { id: 'builtin', version: 'builtin' } })),
    ...overrides,
  } as ReturnType<typeof createMockUpdater>;
}

function createMockAppInfo(version = '1.4.0'): OtaAppInfoAdapter {
  return {
    getVersion: vi.fn(async () => version),
  };
}

function createMockHttp(
  data: unknown,
  status = 200,
): OtaHttpAdapter & { get: ReturnType<typeof vi.fn<OtaHttpAdapter['get']>> } {
  return {
    get: vi.fn(async () => ({ status, data })),
  };
}

const CLEAR_GUARDS: OtaActiveTaskGuards = {
  hasActiveTimer: false,
  isSyncing: false,
  isImporting: false,
  isRunningRestoreDrill: false,
};

describe('OTA Updater — pure validation helpers', () => {
  it('compares SemVer strings deterministically including multi-digit and prerelease', () => {
    expect(compareSemver('1.4.0', '1.4.0')).toBe(0);
    expect(compareSemver('v1.4.0', '1.4.0')).toBe(0);
    expect(compareSemver('1.9.0', '1.10.0')).toBe(-1);
    expect(compareSemver('1.10.0', '1.9.0')).toBe(1);
    expect(compareSemver('1.4.0', '2.0.0')).toBe(-1);
    expect(compareSemver('2.0.0', '1.9.9')).toBe(1);
    expect(compareSemver('1.5.0-beta.1', '1.5.0')).toBe(-1);
    expect(compareSemver('1.5.0-beta.2', '1.5.0-beta.10')).toBe(-1);
    expect(compareSemver('1.5.0+build.4', '1.5.0')).toBe(0);
    // Invalid native version fails closed
    expect(compareSemver('unknown', '1.4.0')).toBe(-1);
  });

  it('validates strict 64-character SHA-256 hex strings', () => {
    expect(isValidSha256Hex(VALID_SHA256)).toBe(true);
    expect(isValidSha256Hex(VALID_SHA256.toUpperCase())).toBe(true);
    expect(isValidSha256Hex(VALID_SHA256.slice(0, 63))).toBe(false);
    expect(isValidSha256Hex(`${VALID_SHA256}a`)).toBe(false);
    expect(isValidSha256Hex('z'.repeat(64))).toBe(false);
    expect(isValidSha256Hex(`sha256:${VALID_SHA256}`)).toBe(false);
    expect(isValidSha256Hex('')).toBe(false);
  });

  it('accepts only trusted HTTPS GitHub Releases URLs for this repo', () => {
    expect(isTrustedOtaReleaseUrl(OTA_MANIFEST_URL)).toBe(true);
    expect(isTrustedOtaReleaseUrl(VALID_BUNDLE_URL)).toBe(true);
    expect(isTrustedOtaReleaseUrl(VALID_APK_URL)).toBe(true);

    // Non-HTTPS
    expect(
      isTrustedOtaReleaseUrl(VALID_BUNDLE_URL.replace('https://', 'http://')),
    ).toBe(false);
    // Wrong repo / host
    expect(
      isTrustedOtaReleaseUrl(
        'https://github.com/other-user/mirror/releases/download/v1.5.0/app.zip',
      ),
    ).toBe(false);
    expect(
      isTrustedOtaReleaseUrl(
        'https://github.com.evil.example/abdelrahmanshams200214-max/mirror/releases/download/v1.5.0/app.zip',
      ),
    ).toBe(false);
    // Embedded credentials
    expect(
      isTrustedOtaReleaseUrl(
        `https://${['user:pass', 'github.com/abdelrahmanshams200214-max/mirror/releases/download/v1.5.0/app.zip'].join('@')}`,
      ),
    ).toBe(false);
    // Custom port
    expect(
      isTrustedOtaReleaseUrl(
        'https://github.com:8443/abdelrahmanshams200214-max/mirror/releases/download/v1.5.0/app.zip',
      ),
    ).toBe(false);
    // Path traversal escape
    expect(
      isTrustedOtaReleaseUrl(
        'https://github.com/abdelrahmanshams200214-max/mirror/releases/../../other/repo/releases/download/v1/a.zip',
      ),
    ).toBe(false);
    // Control chars / whitespace / empty suffix
    expect(isTrustedOtaReleaseUrl(`${VALID_BUNDLE_URL}\n`)).toBe(false);
    expect(isTrustedOtaReleaseUrl(`${VALID_BUNDLE_URL} `)).toBe(false);
    expect(isTrustedOtaReleaseUrl(ALLOWED_OTA_URL_PREFIX)).toBe(false);
  });

  it('parses valid manifest and normalizes sha256 to lowercase', () => {
    const parsed = parseOtaManifest(
      createValidManifest({
        version: 'v1.5.0',
        minNativeVersion: 'v1.4.0',
        sha256: VALID_SHA256.toUpperCase(),
      }),
    );

    expect(parsed).toEqual({
      version: '1.5.0',
      minNativeVersion: '1.4.0',
      bundleUrl: VALID_BUNDLE_URL,
      sha256: VALID_SHA256.toLowerCase(),
      apkUrl: VALID_APK_URL,
      publishedAt: '2027-01-02T12:00:00Z',
    });
  });

  it('rejects manifests with untrusted URLs, malformed sha256, or invalid fields', () => {
    expect(parseOtaManifest(null)).toBeNull();
    expect(parseOtaManifest([])).toBeNull();
    expect(
      parseOtaManifest(
        createValidManifest({ bundleUrl: 'https://evil.example/bundle.zip' }),
      ),
    ).toBeNull();
    expect(
      parseOtaManifest(
        createValidManifest({
          apkUrl: 'http://github.com/abdelrahmanshams200214-max/mirror/releases/download/v1.5.0/a.apk',
        }),
      ),
    ).toBeNull();
    expect(
      parseOtaManifest(createValidManifest({ sha256: 'deadbeef' })),
    ).toBeNull();
    expect(
      parseOtaManifest(createValidManifest({ version: 'latest' })),
    ).toBeNull();
    expect(
      parseOtaManifest(createValidManifest({ minNativeVersion: 'invalid' })),
    ).toBeNull();
    expect(
      parseOtaManifest(createValidManifest({ publishedAt: 'not-a-date' })),
    ).toBeNull();
  });
});

describe('OTA Updater — runtime engine', () => {
  beforeEach(() => {
    vi.useRealTimers();
    resetOtaBusyFlags();
  });

  afterEach(() => {
    vi.useRealTimers();
    resetOtaBusyFlags();
  });

  it('notifyOtaAppReady calls updater on Native Android and is a no-op on Web', async () => {
    const updater = createMockUpdater();

    const webRes = await notifyOtaAppReady({ isNative: false, updater });
    expect(webRes).toBe(false);
    expect(updater.notifyAppReady).not.toHaveBeenCalled();

    const nativeRes = await notifyOtaAppReady({ isNative: true, updater });
    expect(nativeRes).toBe(true);
    expect(updater.notifyAppReady).toHaveBeenCalledTimes(1);

    const failingUpdater = createMockUpdater({
      notifyAppReady: vi.fn(async () => {
        throw new Error('bridge_unavailable');
      }),
    });
    const safeRes = await notifyOtaAppReady({
      isNative: true,
      updater: failingUpdater,
    });
    expect(safeRes).toBe(false);
  });

  it('skips immediately on Web and when offline without making network calls', async () => {
    const http = createMockHttp(createValidManifest());
    const updater = createMockUpdater();

    const webRes = await checkAndDownloadOta({
      isNative: false,
      isOnline: true,
      http,
      updater,
    });
    expect(webRes).toEqual({ status: 'unsupported' });
    expect(http.get).not.toHaveBeenCalled();

    const offlineRes = await checkAndDownloadOta({
      isNative: true,
      isOnline: false,
      http,
      updater,
    });
    expect(offlineRes).toEqual({ status: 'offline' });
    expect(http.get).not.toHaveBeenCalled();
  });

  it('enforces the 6-hour cooldown and allows force: true to bypass it', async () => {
    const storage = createMemoryStorage();
    const baseMs = 1_800_000_000_000;
    const http = createMockHttp(createValidManifest({ version: '1.4.0' }));
    const updater = createMockUpdater();
    const appInfo = createMockAppInfo('1.4.0');

    const first = await checkAndDownloadOta({
      isNative: true,
      isOnline: true,
      nowMs: baseMs,
      storage,
      http,
      updater,
      appInfo,
    });
    expect(first).toEqual({ status: 'up_to_date', currentVersion: '1.4.0' });
    expect(storage.getItem(OTA_LAST_CHECK_STORAGE_KEY)).toBe(String(baseMs));
    expect(http.get).toHaveBeenCalledTimes(1);

    const withinCooldown = await checkAndDownloadOta({
      isNative: true,
      isOnline: true,
      nowMs: baseMs + OTA_CHECK_COOLDOWN_MS - 1000,
      storage,
      http,
      updater,
      appInfo,
    });
    expect(withinCooldown).toEqual({ status: 'cooldown' });
    expect(http.get).toHaveBeenCalledTimes(1);

    const forced = await checkAndDownloadOta({
      isNative: true,
      isOnline: true,
      force: true,
      nowMs: baseMs + 5000,
      storage,
      http,
      updater,
      appInfo,
    });
    expect(forced).toEqual({ status: 'up_to_date', currentVersion: '1.4.0' });
    expect(http.get).toHaveBeenCalledTimes(2);

    const afterCooldown = await checkAndDownloadOta({
      isNative: true,
      isOnline: true,
      nowMs: baseMs + 5000 + OTA_CHECK_COOLDOWN_MS,
      storage,
      http,
      updater,
      appInfo,
    });
    expect(afterCooldown).toEqual({
      status: 'up_to_date',
      currentVersion: '1.4.0',
    });
    expect(http.get).toHaveBeenCalledTimes(3);
  });

  it('handles 8000ms timeout and network errors gracefully without throwing', async () => {
    vi.useFakeTimers();
    const storage = createMemoryStorage();
    const updater = createMockUpdater();
    const hangingHttp: OtaHttpAdapter = {
      get: vi.fn<OtaHttpAdapter['get']>(
        () =>
          new Promise(() => {
            // Never resolves
          }),
      ),
    };

    const promise = checkAndDownloadOta({
      isNative: true,
      isOnline: true,
      force: true,
      storage,
      http: hangingHttp,
      updater,
      appInfo: createMockAppInfo('1.4.0'),
    });

    await vi.advanceTimersByTimeAsync(OTA_FETCH_TIMEOUT_MS);
    const timeoutRes = await promise;
    expect(timeoutRes).toEqual({ status: 'error', reason: 'timeout' });
    expect(updater.download).not.toHaveBeenCalled();

    vi.useRealTimers();

    const failingHttp: OtaHttpAdapter = {
      get: vi.fn(async () => {
        throw new Error('network_reset');
      }),
    };
    const netErrRes = await checkAndDownloadOta({
      isNative: true,
      isOnline: true,
      force: true,
      storage,
      http: failingHttp,
      updater,
      appInfo: createMockAppInfo('1.4.0'),
    });
    expect(netErrRes).toEqual({ status: 'error', reason: 'http_error' });

    const notFoundHttp = createMockHttp({ message: 'Not Found' }, 404);
    const statusErrRes = await checkAndDownloadOta({
      isNative: true,
      isOnline: true,
      force: true,
      storage,
      http: notFoundHttp,
      updater,
      appInfo: createMockAppInfo('1.4.0'),
    });
    expect(statusErrRes).toEqual({ status: 'error', reason: 'http_error' });
  });

  it('enforces minNativeVersion gate without downloading the zip bundle', async () => {
    const storage = createMemoryStorage();
    const manifest = createValidManifest({
      version: '2.0.0',
      minNativeVersion: '2.0.0',
      apkUrl: `${ALLOWED_OTA_URL_PREFIX}download/v2.0.0/mirror-v2.0.0-release.apk`,
    });
    const http = createMockHttp(manifest);
    const updater = createMockUpdater();

    const res = await checkAndDownloadOta({
      isNative: true,
      isOnline: true,
      storage,
      http,
      updater,
      appInfo: createMockAppInfo('1.4.0'),
    });

    expect(res).toEqual({
      status: 'native_apk_required',
      version: '2.0.0',
      minNativeVersion: '2.0.0',
      apkUrl: `${ALLOWED_OTA_URL_PREFIX}download/v2.0.0/mirror-v2.0.0-release.apk`,
    });
    expect(updater.download).not.toHaveBeenCalled();
    expect(updater.next).not.toHaveBeenCalled();
  });

  it('downloads with sha256 checksum, queues next({ id }), and never forces set() immediately', async () => {
    const storage = createMemoryStorage();
    // Simulate GitHub Releases serving JSON string (application/octet-stream)
    const rawJsonManifest = JSON.stringify(
      createValidManifest({ sha256: VALID_SHA256.toUpperCase() }),
    );
    const http = createMockHttp(rawJsonManifest);
    const updater = createMockUpdater();

    const res = await checkAndDownloadOta({
      isNative: true,
      isOnline: true,
      nowMs: 1_800_000_123_000,
      storage,
      http,
      updater,
      appInfo: createMockAppInfo('1.4.0'),
    });

    expect(http.get).toHaveBeenCalledWith({
      url: OTA_MANIFEST_URL,
      connectTimeout: OTA_FETCH_TIMEOUT_MS,
      readTimeout: OTA_FETCH_TIMEOUT_MS,
    });
    expect(updater.download).toHaveBeenCalledWith({
      url: VALID_BUNDLE_URL,
      version: '1.5.0',
      checksum: VALID_SHA256.toLowerCase(),
    });
    expect(updater.next).toHaveBeenCalledWith({ id: 'bundle-150' });
    expect(updater.set).not.toHaveBeenCalled();
    expect(res).toEqual({
      status: 'ready_to_apply',
      version: '1.5.0',
      bundleId: 'bundle-150',
    });
  });

  it('returns invalid_manifest for untrusted URLs or malformed sha256', async () => {
    const storage = createMemoryStorage();
    const updater = createMockUpdater();

    const untrustedRes = await checkAndDownloadOta({
      isNative: true,
      isOnline: true,
      force: true,
      storage,
      http: createMockHttp(
        createValidManifest({
          bundleUrl: 'https://attacker.example/mirror-ota.zip',
        }),
      ),
      updater,
      appInfo: createMockAppInfo('1.4.0'),
    });
    expect(untrustedRes).toEqual({
      status: 'error',
      reason: 'invalid_manifest',
    });
    expect(updater.download).not.toHaveBeenCalled();

    const badHashRes = await checkAndDownloadOta({
      isNative: true,
      isOnline: true,
      force: true,
      storage,
      http: createMockHttp(createValidManifest({ sha256: '1234' })),
      updater,
      appInfo: createMockAppInfo('1.4.0'),
    });
    expect(badHashRes).toEqual({
      status: 'error',
      reason: 'invalid_manifest',
    });
    expect(updater.download).not.toHaveBeenCalled();
  });

  it('uses active bundle version when valid SemVer so already-applied OTA is up_to_date', async () => {
    const storage = createMemoryStorage();
    const updater = createMockUpdater({
      current: vi.fn(async () => ({
        bundle: { id: 'bundle-150', version: '1.5.0' },
      })),
    });

    const res = await checkAndDownloadOta({
      isNative: true,
      isOnline: true,
      storage,
      http: createMockHttp(createValidManifest({ version: '1.5.0' })),
      updater,
      appInfo: createMockAppInfo('1.4.0'),
    });

    expect(res).toEqual({ status: 'up_to_date', currentVersion: '1.5.0' });
    expect(updater.download).not.toHaveBeenCalled();
  });

  it('prefers newer nativeVersion over a stale older OTA bundle so 1.5.0 APK never re-downloads 1.5.0 (P1-3)', async () => {
    const storage = createMemoryStorage();
    const updater = createMockUpdater({
      current: vi.fn(async () => ({
        bundle: { id: 'bundle-141', version: '1.4.1' },
      })),
    });

    const res = await checkAndDownloadOta({
      isNative: true,
      isOnline: true,
      storage,
      http: createMockHttp(createValidManifest({ version: '1.5.0' })),
      updater,
      appInfo: createMockAppInfo('1.5.0'),
    });

    expect(res).toEqual({ status: 'up_to_date', currentVersion: '1.5.0' });
    expect(updater.download).not.toHaveBeenCalled();
  });

  it('handles download failure gracefully', async () => {
    const storage = createMemoryStorage();
    const updater = createMockUpdater({
      download: vi.fn(async () => {
        throw new Error('checksum_mismatch');
      }),
    });

    const res = await checkAndDownloadOta({
      isNative: true,
      isOnline: true,
      storage,
      http: createMockHttp(createValidManifest()),
      updater,
      appInfo: createMockAppInfo('1.4.0'),
    });

    expect(res).toEqual({ status: 'error', reason: 'download_failed' });
    expect(updater.next).not.toHaveBeenCalled();
  });
});

describe('OTA Updater — Active-Task Guard & applyPendingOta', () => {
  beforeEach(() => {
    resetOtaBusyFlags();
  });

  afterEach(() => {
    resetOtaBusyFlags();
  });

  it('blocks applyPendingOta whenever any of the 4 active-task guards is true', async () => {
    const cases: Array<{ label: string; guards: OtaActiveTaskGuards }> = [
      { label: 'hasActiveTimer', guards: { ...CLEAR_GUARDS, hasActiveTimer: true } },
      { label: 'isSyncing', guards: { ...CLEAR_GUARDS, isSyncing: true } },
      { label: 'isImporting', guards: { ...CLEAR_GUARDS, isImporting: true } },
      {
        label: 'isRunningRestoreDrill',
        guards: { ...CLEAR_GUARDS, isRunningRestoreDrill: true },
      },
    ];

    for (const c of cases) {
      expect(canApplyOtaNow(c.guards)).toBe(false);
      const updater = createMockUpdater();
      const res = await applyPendingOta('bundle-150', c.guards, {
        isNative: true,
        updater,
      });
      expect(res, c.label).toEqual({ applied: false, reason: 'active_task' });
      expect(updater.set, c.label).not.toHaveBeenCalled();
    }
  });

  it('applies bundle cleanly when all guards are clear on Native Android', async () => {
    expect(canApplyOtaNow(CLEAR_GUARDS)).toBe(true);
    const updater = createMockUpdater();

    const webRes = await applyPendingOta('bundle-150', CLEAR_GUARDS, {
      isNative: false,
      updater,
    });
    expect(webRes).toEqual({ applied: false, reason: 'unsupported' });
    expect(updater.set).not.toHaveBeenCalled();

    const missingRes = await applyPendingOta('  ', CLEAR_GUARDS, {
      isNative: true,
      updater,
    });
    expect(missingRes).toEqual({ applied: false, reason: 'missing_bundle' });
    expect(updater.set).not.toHaveBeenCalled();

    const okRes = await applyPendingOta('bundle-150', CLEAR_GUARDS, {
      isNative: true,
      updater,
    });
    expect(okRes).toEqual({ applied: true });
    expect(updater.set).toHaveBeenCalledWith({ id: 'bundle-150' });
  });

  it('notifies subscribers when importing or restore_drill busy flags change', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeOtaBusyFlags(listener);

    expect(getOtaBusyFlags()).toEqual({
      isImporting: false,
      isRunningRestoreDrill: false,
    });

    setOtaBusyFlag('importing', true);
    expect(getOtaBusyFlags().isImporting).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);

    setOtaBusyFlag('importing', true);
    expect(listener).toHaveBeenCalledTimes(1);

    setOtaBusyFlag('restore_drill', true);
    expect(getOtaBusyFlags().isRunningRestoreDrill).toBe(true);
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    setOtaBusyFlag('importing', false);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(getOtaBusyFlags()).toEqual({
      isImporting: false,
      isRunningRestoreDrill: true,
    });
  });
});
