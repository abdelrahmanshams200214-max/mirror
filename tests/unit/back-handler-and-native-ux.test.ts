// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  statusBarMocks,
  edgeToEdgeMocks,
  filesystemMocks,
  shareMocks,
  browserMocks,
  hapticsMocks,
  systemNavBarMocks,
} = vi.hoisted(() => ({
  statusBarMocks: {
    setStyle: vi.fn(async () => undefined),
    setBackgroundColor: vi.fn(async () => undefined),
  },
  edgeToEdgeMocks: {
    setBackgroundColor: vi.fn(async () => undefined),
  },
  filesystemMocks: {
    writeFile: vi.fn(async () => ({ uri: 'file:///cache/test.csv' })),
    getUri: vi.fn(async ({ path }: { path: string }) => ({
      uri: `file:///cache/${path}`,
    })),
  },
  shareMocks: {
    share: vi.fn(async () => ({ activityType: 'test' })),
  },
  browserMocks: {
    open: vi.fn(async () => undefined),
  },
  hapticsMocks: {
    impact: vi.fn(async () => undefined),
  },
  systemNavBarMocks: {
    setStyle: vi.fn(async () => undefined),
  },
}));

vi.mock('@capacitor/core', () => ({
  registerPlugin: vi.fn((name: string) => {
    if (name === 'SystemNavBar') return systemNavBarMocks;
    return {};
  }),
}));

vi.mock('@capacitor/status-bar', () => ({
  StatusBar: statusBarMocks,
  Style: { Dark: 'DARK', Light: 'LIGHT', Default: 'DEFAULT' },
}));

vi.mock('@capawesome/capacitor-android-edge-to-edge-support', () => ({
  EdgeToEdge: edgeToEdgeMocks,
}));

vi.mock('@capacitor/filesystem', () => ({
  Filesystem: filesystemMocks,
  Directory: { Cache: 'CACHE' },
  Encoding: { UTF8: 'utf8' },
}));

vi.mock('@capacitor/share', () => ({
  Share: shareMocks,
}));

vi.mock('@capacitor/browser', () => ({
  Browser: browserMocks,
}));

vi.mock('@capacitor/haptics', () => ({
  Haptics: hapticsMocks,
  ImpactStyle: { Heavy: 'HEAVY', Medium: 'MEDIUM', Light: 'LIGHT' },
}));

import capacitorConfig from '@/capacitor.config';
import {
  clearBackOverlays,
  closeTopBackOverlay,
  EXIT_DOUBLE_PRESS_WINDOW_MS,
  registerBackOverlay,
  resolveHardwareBackAction,
} from '@/lib/platform/back-handler';
import { exportTextFile, openExternalUrl } from '@/lib/platform/file-io';
import {
  HAPTICS_STORAGE_KEY,
  isHapticsEnabled,
  setHapticsEnabled,
  triggerLightHaptic,
  triggerMediumHaptic,
} from '@/lib/platform/haptics';
import {
  normalizeCssColorToHex,
  syncSystemBarsFromCss,
} from '@/lib/platform/system-bars';

const originalMatchMedia = window.matchMedia;

function setNativeAndroid(enabled: boolean) {
  if (enabled) {
    (globalThis as { Capacitor?: unknown }).Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
    };
  } else {
    delete (globalThis as { Capacitor?: unknown }).Capacitor;
  }
}

function mockReducedMotion(matches: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: vi.fn(() => ({
      matches,
      media: '(prefers-reduced-motion: reduce)',
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

beforeEach(() => {
  clearBackOverlays();
  setNativeAndroid(false);
  window.localStorage.clear();
  mockReducedMotion(false);
  vi.clearAllMocks();
  document.documentElement.style.removeProperty('--bg');
  document.documentElement.style.removeProperty('--card');
});

afterEach(() => {
  clearBackOverlays();
  setNativeAndroid(false);
  window.localStorage.clear();
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: originalMatchMedia,
  });
  vi.restoreAllMocks();
});

describe('5-level hardware Back stack (ADR-21 Chunk 2)', () => {
  it('closes Priority 1 overlays before Priority 2 overlays and obeys LIFO within each priority', () => {
    const events: string[] = [];

    const unregSettings = registerBackOverlay('settings-sheet', 2, () =>
      events.push('settings'),
    );
    const unregDayMark = registerBackOverlay('day-mark-sheet', 2, () =>
      events.push('day-mark'),
    );
    const unregSelect = registerBackOverlay('select-1', 1, () =>
      events.push('select'),
    );
    const unregConfirm = registerBackOverlay('confirm-dialog', 1, () =>
      events.push('confirm'),
    );

    // Level 1: ConfirmDialog (newest P1) closes before Select (older P1)
    expect(
      resolveHardwareBackAction({
        pathname: '/ar/today',
        locale: 'ar',
        nowMs: 1000,
        lastExitPressMs: null,
        canGoBack: true,
      }),
    ).toEqual({
      action: 'close_overlay',
      id: 'confirm-dialog',
      priority: 1,
    });
    expect(closeTopBackOverlay()).toBe(true);
    unregConfirm();

    // Next newest P1: Select
    expect(
      resolveHardwareBackAction({
        pathname: '/ar/today',
        locale: 'ar',
        nowMs: 1100,
        lastExitPressMs: null,
        canGoBack: true,
      }),
    ).toEqual({
      action: 'close_overlay',
      id: 'select-1',
      priority: 1,
    });
    expect(closeTopBackOverlay()).toBe(true);
    unregSelect();

    // Level 2: DayMarkSheet (newest P2) closes before SettingsSheet (older P2)
    expect(
      resolveHardwareBackAction({
        pathname: '/ar/today',
        locale: 'ar',
        nowMs: 1200,
        lastExitPressMs: null,
        canGoBack: true,
      }),
    ).toEqual({
      action: 'close_overlay',
      id: 'day-mark-sheet',
      priority: 2,
    });
    expect(closeTopBackOverlay()).toBe(true);
    unregDayMark();

    // Next P2: SettingsSheet
    expect(
      resolveHardwareBackAction({
        pathname: '/ar/today',
        locale: 'ar',
        nowMs: 1300,
        lastExitPressMs: null,
        canGoBack: true,
      }),
    ).toEqual({
      action: 'close_overlay',
      id: 'settings-sheet',
      priority: 2,
    });
    expect(closeTopBackOverlay()).toBe(true);
    unregSettings();

    expect(events).toEqual(['confirm', 'select', 'day-mark', 'settings']);
    expect(closeTopBackOverlay()).toBe(false);
  });

  it('re-registering an existing overlay ID moves it to the top of its priority without duplicates', () => {
    const events: string[] = [];
    const unregA = registerBackOverlay('sheet-a', 2, () => events.push('a'));
    const unregB = registerBackOverlay('sheet-b', 2, () => events.push('b'));
    const unregA2 = registerBackOverlay('sheet-a', 2, () => events.push('a2'));

    // Stale unregister from first registration must not remove the refreshed registration
    unregA();

    expect(closeTopBackOverlay()).toBe(true);
    unregA2();
    expect(closeTopBackOverlay()).toBe(true);
    unregB();

    expect(events).toEqual(['a2', 'b']);
  });

  it('Level 3 returns navigate_back with accurate parent fallback for sub-screens and forms', () => {
    const cases: Array<[string, 'ar' | 'en', string]> = [
      ['/ar/goals/detail?id=g1', 'ar', '/ar/goals'],
      ['/en/goals/abc/edit', 'en', '/en/goals'],
      ['/ar/goals/new/', 'ar', '/ar/goals'],
      ['/ar/habits/edit?id=h1', 'ar', '/ar/habits'],
      ['/en/periods/edit?id=p1', 'en', '/en/periods'],
      ['/ar/progress/week?start=2026-12-28', 'ar', '/ar/progress'],
      ['/en/progress/obstacles', 'en', '/en/progress'],
      ['/ar/auth', 'ar', '/ar/today'],
      ['/en/import', 'en', '/en/today'],
      ['/ar/onboarding', 'ar', '/ar/today'],
    ];

    for (const [pathname, locale, expectedFallback] of cases) {
      expect(
        resolveHardwareBackAction({
          pathname,
          locale,
          nowMs: 2000,
          lastExitPressMs: null,
          canGoBack: false,
        }),
        `Failed for ${pathname}`,
      ).toEqual({
        action: 'navigate_back',
        fallbackRoute: expectedFallback,
      });
    }
  });

  it('Level 4 navigates back to Today from any non-Today primary tab', () => {
    for (const tab of ['/ar/goals', '/ar/periods/', '/ar/habits', '/ar/progress']) {
      expect(
        resolveHardwareBackAction({
          pathname: tab,
          locale: 'ar',
          nowMs: 3000,
          lastExitPressMs: null,
          canGoBack: true,
        }),
      ).toEqual({
        action: 'navigate_today',
        targetRoute: '/ar/today',
      });
    }

    expect(
      resolveHardwareBackAction({
        pathname: '/en/goals',
        locale: 'en',
        nowMs: 3000,
        lastExitPressMs: null,
        canGoBack: false,
      }),
    ).toEqual({
      action: 'navigate_today',
      targetRoute: '/en/today',
    });
  });

  it('Level 5 prompts exit on first press on Today, exits within 2000ms, and re-prompts after >2000ms', () => {
    const first = resolveHardwareBackAction({
      pathname: '/ar/today',
      locale: 'ar',
      nowMs: 10_000,
      lastExitPressMs: null,
      canGoBack: false,
    });
    expect(first).toEqual({
      action: 'prompt_exit',
      nextLastExitPressMs: 10_000,
    });

    // Exact 2000ms boundary exits
    expect(
      resolveHardwareBackAction({
        pathname: '/ar/today/',
        locale: 'ar',
        nowMs: 10_000 + EXIT_DOUBLE_PRESS_WINDOW_MS,
        lastExitPressMs: 10_000,
        canGoBack: false,
      }),
    ).toEqual({ action: 'exit_app' });

    // >2000ms re-prompts instead of exiting
    expect(
      resolveHardwareBackAction({
        pathname: '/en/today',
        locale: 'en',
        nowMs: 10_000 + EXIT_DOUBLE_PRESS_WINDOW_MS + 1,
        lastExitPressMs: 10_000,
        canGoBack: false,
      }),
    ).toEqual({
      action: 'prompt_exit',
      nextLastExitPressMs: 12_001,
    });
  });
});

describe('file-io unified export & external URL helper', () => {
  it('uses Blob + anchor download on Web without touching native plugins', async () => {
    setNativeAndroid(false);
    const createdUrl = 'blob:http://localhost/mirror-test';
    const createObjectURL = vi.fn(() => createdUrl);
    const revokeObjectURL = vi.fn(() => undefined);
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: createObjectURL,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: revokeObjectURL,
    });

    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    const result = await exportTextFile({
      filename: 'mirror-backup.json',
      content: '{"ok":true}',
      mimeType: 'application/json',
    });

    expect(result).toEqual({ ok: true, mode: 'web_download' });
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith(createdUrl);
    expect(filesystemMocks.writeFile).not.toHaveBeenCalled();
    expect(shareMocks.share).not.toHaveBeenCalled();
  });

  it('writes UTF-8 (preserving CSV BOM) to Directory.Cache and opens Share Sheet on Native Android', async () => {
    setNativeAndroid(true);
    const csvWithBom = '\uFEFFالتاريخ,الفعل\n2027-01-02,قراءة';

    const result = await exportTextFile({
      filename: '../../mirror-log.csv',
      content: csvWithBom,
      mimeType: 'text/csv;charset=utf-8',
      shareTitle: 'Export CSV',
    });

    expect(result).toEqual({ ok: true, mode: 'native_share' });
    expect(filesystemMocks.writeFile).toHaveBeenCalledWith({
      path: 'mirror-log.csv',
      data: csvWithBom,
      directory: 'CACHE',
      encoding: 'utf8',
    });
    expect(filesystemMocks.getUri).toHaveBeenCalledWith({
      path: 'mirror-log.csv',
      directory: 'CACHE',
    });
    expect(shareMocks.share).toHaveBeenCalledWith({
      title: 'Export CSV',
      dialogTitle: 'Export CSV',
      url: 'file:///cache/mirror-log.csv',
    });
  });

  it('validates external URL schemes and uses Capacitor Browser on Native Android', async () => {
    setNativeAndroid(true);
    expect(await openExternalUrl('javascript:alert(1)')).toBe(false);
    expect(await openExternalUrl('data:text/html,hi')).toBe(false);
    expect(browserMocks.open).not.toHaveBeenCalled();

    expect(await openExternalUrl('https://example.com/resource')).toBe(true);
    expect(browserMocks.open).toHaveBeenCalledWith({
      url: 'https://example.com/resource',
    });

    setNativeAndroid(false);
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);
    expect(await openExternalUrl('https://example.com/web')).toBe(true);
    expect(openSpy).toHaveBeenCalledWith(
      'https://example.com/web',
      '_blank',
      'noopener,noreferrer',
    );
  });
});

describe('system-bars dynamic CSS color sync', () => {
  it('normalizes hex and rgb CSS color tokens safely', () => {
    expect(normalizeCssColorToHex('#080C10', '#000000')).toBe('#080c10');
    expect(normalizeCssColorToHex('#fff', '#000000')).toBe('#ffffff');
    expect(normalizeCssColorToHex('rgb(16, 23, 34)', '#000000')).toBe('#101722');
    expect(normalizeCssColorToHex('rgba(248, 250, 252, 1)', '#000000')).toBe(
      '#f8fafc',
    );
    expect(normalizeCssColorToHex('', '#080c10')).toBe('#080c10');
  });

  it('reads live computed --bg and updates StatusBar, EdgeToEdge & SystemNavBar only on Native Android', async () => {
    document.documentElement.style.setProperty('--bg', '#0b1117');
    await syncSystemBarsFromCss('dark');
    expect(statusBarMocks.setStyle).not.toHaveBeenCalled();
    expect(edgeToEdgeMocks.setBackgroundColor).not.toHaveBeenCalled();
    expect(systemNavBarMocks.setStyle).not.toHaveBeenCalled();

    setNativeAndroid(true);
    await syncSystemBarsFromCss('dark');
    expect(statusBarMocks.setStyle).toHaveBeenLastCalledWith({ style: 'DARK' });
    expect(statusBarMocks.setBackgroundColor).toHaveBeenLastCalledWith({
      color: '#0b1117',
    });
    expect(edgeToEdgeMocks.setBackgroundColor).toHaveBeenLastCalledWith({
      color: '#0b1117',
    });
    expect(systemNavBarMocks.setStyle).toHaveBeenLastCalledWith({
      isLight: false,
      color: '#0b1117',
    });

    document.documentElement.style.setProperty('--bg', 'rgb(248, 250, 252)');
    await syncSystemBarsFromCss('light');
    expect(statusBarMocks.setStyle).toHaveBeenLastCalledWith({ style: 'LIGHT' });
    expect(statusBarMocks.setBackgroundColor).toHaveBeenLastCalledWith({
      color: '#f8fafc',
    });
    expect(edgeToEdgeMocks.setBackgroundColor).toHaveBeenLastCalledWith({
      color: '#f8fafc',
    });
    expect(systemNavBarMocks.setStyle).toHaveBeenLastCalledWith({
      isLight: true,
      color: '#f8fafc',
    });
  });

  it('keeps Capacitor Keyboard & Updater config hardened for EdgeToEdge and APK upgrades (P1-1, P1-3)', () => {
    expect(capacitorConfig.plugins?.Keyboard?.resizeOnFullScreen).toBe(false);
    expect(capacitorConfig.plugins?.CapacitorUpdater?.resetWhenUpdate).toBe(
      true,
    );
    expect(capacitorConfig.plugins?.CapacitorUpdater?.autoUpdate).toBe(false);
    expect(capacitorConfig.plugins?.CapacitorUpdater?.statsUrl).toBe('');
  });
});

describe('haptics preference & reduced-motion guards', () => {
  it('stays a strict no-op on Web and respects toggle + prefers-reduced-motion on Android', async () => {
    expect(isHapticsEnabled()).toBe(true);
    await triggerLightHaptic();
    await triggerMediumHaptic();
    expect(hapticsMocks.impact).not.toHaveBeenCalled();

    setNativeAndroid(true);
    await triggerLightHaptic();
    expect(hapticsMocks.impact).toHaveBeenLastCalledWith({ style: 'LIGHT' });

    await triggerMediumHaptic();
    expect(hapticsMocks.impact).toHaveBeenLastCalledWith({ style: 'MEDIUM' });

    // Toggle off
    setHapticsEnabled(false);
    expect(window.localStorage.getItem(HAPTICS_STORAGE_KEY)).toBe('false');
    expect(isHapticsEnabled()).toBe(false);
    hapticsMocks.impact.mockClear();
    await triggerLightHaptic();
    await triggerMediumHaptic();
    expect(hapticsMocks.impact).not.toHaveBeenCalled();

    // Toggle back on, but reduced motion is enabled
    setHapticsEnabled(true);
    mockReducedMotion(true);
    await triggerLightHaptic();
    await triggerMediumHaptic();
    expect(hapticsMocks.impact).not.toHaveBeenCalled();
  });
});
