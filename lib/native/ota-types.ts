export const OTA_MANIFEST_URL =
  'https://github.com/abdelrahmanshams200214-max/mirror/releases/latest/download/ota-manifest.json' as const;

export const ALLOWED_OTA_URL_PREFIX =
  'https://github.com/abdelrahmanshams200214-max/mirror/releases/' as const;

export const OTA_FETCH_TIMEOUT_MS = 8000 as const;

export const OTA_CHECK_COOLDOWN_MS = 6 * 60 * 60 * 1000;

export const OTA_LAST_CHECK_STORAGE_KEY = 'mirror_ota_last_check_ms' as const;

export interface OtaManifest {
  version: string;
  minNativeVersion: string;
  bundleUrl: string;
  sha256: string;
  apkUrl: string;
  publishedAt: string;
}

export interface OtaActiveTaskGuards {
  hasActiveTimer: boolean;
  isSyncing: boolean;
  isImporting: boolean;
  isRunningRestoreDrill: boolean;
}

export type OtaBusyFlagKey = 'importing' | 'restore_drill';

export type OtaCheckResult =
  | { status: 'unsupported' }
  | { status: 'offline' }
  | { status: 'cooldown' }
  | { status: 'up_to_date'; currentVersion: string }
  | {
      status: 'native_apk_required';
      version: string;
      minNativeVersion: string;
      apkUrl: string;
    }
  | {
      status: 'ready_to_apply';
      version: string;
      bundleId: string;
    }
  | {
      status: 'error';
      reason:
        | 'timeout'
        | 'http_error'
        | 'invalid_manifest'
        | 'download_failed';
    };

export interface OtaApplyResult {
  applied: boolean;
  reason?:
    | 'active_task'
    | 'unsupported'
    | 'missing_bundle'
    | 'apply_failed';
}

export interface OtaHttpResponse {
  status: number;
  data: unknown;
}

export interface OtaHttpAdapter {
  get: (options: {
    url: string;
    connectTimeout: number;
    readTimeout: number;
  }) => Promise<OtaHttpResponse>;
}

export interface OtaUpdaterAdapter {
  notifyAppReady: () => Promise<void>;
  download: (options: {
    url: string;
    version: string;
    checksum: string;
  }) => Promise<{ id: string; version?: string }>;
  next: (options: { id: string }) => Promise<void>;
  set: (options: { id: string }) => Promise<void>;
  current?: () => Promise<{ bundle?: { id?: string; version?: string } }>;
}

export interface OtaAppInfoAdapter {
  getVersion: () => Promise<string>;
}

export type OtaStorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export interface OtaCheckOptions {
  force?: boolean;
  manifestUrl?: string;
  currentVersion?: string;
  currentNativeVersion?: string;
  nowMs?: number;
  isNative?: boolean;
  isOnline?: boolean;
  http?: OtaHttpAdapter;
  updater?: OtaUpdaterAdapter;
  appInfo?: OtaAppInfoAdapter;
  storage?: OtaStorageLike | null;
  timeoutMs?: number;
}

export type NativeOtaState =
  | { status: 'unsupported' }
  | { status: 'idle'; lastCheckedAtMs: number | null }
  | { status: 'checking'; lastCheckedAtMs: number | null }
  | { status: 'up_to_date'; currentVersion: string; lastCheckedAtMs: number | null }
  | { status: 'offline'; lastCheckedAtMs: number | null }
  | {
      status: 'native_apk_required';
      version: string;
      minNativeVersion: string;
      apkUrl: string;
      lastCheckedAtMs: number | null;
    }
  | {
      status: 'ready_to_apply';
      version: string;
      bundleId: string;
      lastCheckedAtMs: number | null;
    }
  | {
      status: 'error';
      reason:
        | 'timeout'
        | 'http_error'
        | 'invalid_manifest'
        | 'download_failed';
      lastCheckedAtMs: number | null;
    };

export interface NativeOtaContextValue {
  ota: NativeOtaState;
  canApplyNow: boolean;
  activeTaskGuards: OtaActiveTaskGuards;
  checkForUpdates: (force?: boolean) => Promise<void>;
  applyPendingUpdate: () => Promise<OtaApplyResult>;
  setBusyFlag: (flag: OtaBusyFlagKey, active: boolean) => void;
}
