// @vitest-environment jsdom
import { cleanup, render, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ServiceWorkerRegister } from '@/components/pwa/service-worker-register';
import {
  AuthSessionManager,
  isRateLimitAuthError,
  type AuthClientAdapter,
} from '@/lib/auth/session-manager';
import {
  buildAuthCallbackRedirectUrl,
  parseMirrorAuthDeepLink,
} from '@/lib/platform/deep-link';
import {
  buildLocaleSwitchHref,
  goalDetailHref,
  goalEditHref,
  habitEditHref,
  periodEditHref,
  resolveParentFallbackRoute,
  weekDetailHref,
} from '@/lib/platform/routes';
import {
  getPlatform,
  isCapacitorExportBuild,
  isNativeAndroid,
} from '@/lib/platform/runtime';

const originalBuildTarget = process.env.NEXT_PUBLIC_BUILD_TARGET;
const originalServiceWorkerDescriptor = Object.getOwnPropertyDescriptor(
  navigator,
  'serviceWorker',
);

function setCapacitorMock(value: unknown) {
  (globalThis as { Capacitor?: unknown }).Capacitor = value;
}

function clearCapacitorMock() {
  delete (globalThis as { Capacitor?: unknown }).Capacitor;
}

function setBuildTarget(value: string | undefined) {
  if (value === undefined) {
    delete process.env.NEXT_PUBLIC_BUILD_TARGET;
  } else {
    process.env.NEXT_PUBLIC_BUILD_TARGET = value;
  }
}

function createAuthAdapterMock(
  signInWithOtp: AuthClientAdapter['signInWithOtp'],
): AuthClientAdapter {
  return {
    getSession: vi.fn(async () => ({ data: null, error: null })),
    refreshSession: vi.fn(async () => ({ data: null, error: null })),
    signInWithOtp,
    updateEmail: vi.fn(async () => ({ error: null })),
    signOut: vi.fn(async () => ({ error: null })),
    onAuthStateChange: () => () => undefined,
  };
}

afterEach(() => {
  cleanup();
  clearCapacitorMock();
  setBuildTarget(originalBuildTarget);
  if (originalServiceWorkerDescriptor) {
    Object.defineProperty(
      navigator,
      'serviceWorker',
      originalServiceWorkerDescriptor,
    );
  } else {
    Reflect.deleteProperty(navigator, 'serviceWorker');
  }
  vi.restoreAllMocks();
});

describe('Platform runtime detection (ADR-21 Chunk 1)', () => {
  it('defaults to web and detects native android/ios safely without Capacitor npm package', () => {
    expect(getPlatform()).toBe('web');
    expect(isNativeAndroid()).toBe(false);
    expect(isCapacitorExportBuild()).toBe(false);

    setBuildTarget('capacitor');
    expect(isCapacitorExportBuild()).toBe(true);
    expect(getPlatform()).toBe('web');
    expect(isNativeAndroid()).toBe(false);

    setCapacitorMock({
      isNativePlatform: () => false,
      getPlatform: () => 'android',
    });
    expect(getPlatform()).toBe('web');
    expect(isNativeAndroid()).toBe(false);

    setCapacitorMock({
      isNativePlatform: () => true,
      getPlatform: () => 'android',
    });
    expect(getPlatform()).toBe('android');
    expect(isNativeAndroid()).toBe(true);

    setCapacitorMock({
      isNativePlatform: () => true,
      getPlatform: () => 'ios',
    });
    expect(getPlatform()).toBe('ios');
    expect(isNativeAndroid()).toBe(false);

    setCapacitorMock({
      isNativePlatform: () => {
        throw new Error('bridge unavailable');
      },
      getPlatform: () => 'android',
    });
    expect(getPlatform()).toBe('web');
    expect(isNativeAndroid()).toBe(false);
  });
});

describe('Dual route helpers (Web dynamic vs Capacitor static query-param)', () => {
  it('preserves exact dynamic Web paths when not in Capacitor export or Native Android', () => {
    setBuildTarget(undefined);
    clearCapacitorMock();

    expect(goalDetailHref('ar', 'g-1')).toBe('/ar/goals/g-1');
    expect(goalEditHref('ar', 'g-1')).toBe('/ar/goals/g-1/edit');
    expect(habitEditHref('en', 'h-2')).toBe('/en/habits/h-2/edit');
    expect(periodEditHref('ar', 'p-3')).toBe('/ar/periods/p-3/edit');
    expect(weekDetailHref('en', '2026-12-28')).toBe(
      '/en/progress/week/2026-12-28',
    );
  });

  it('switches all 5 routes to encoded static query-param paths in Capacitor build or Native Android', () => {
    setBuildTarget('capacitor');

    expect(goalDetailHref('ar', 'g 1&x')).toBe('/ar/goals/detail?id=g%201%26x');
    expect(goalEditHref('ar', 'g-1')).toBe('/ar/goals/edit?id=g-1');
    expect(habitEditHref('en', 'h-2')).toBe('/en/habits/edit?id=h-2');
    expect(periodEditHref('ar', 'p-3')).toBe('/ar/periods/edit?id=p-3');
    expect(weekDetailHref('en', '2026-12-28')).toBe(
      '/en/progress/week?start=2026-12-28',
    );

    setBuildTarget(undefined);
    setCapacitorMock({
      isNativePlatform: () => true,
      getPlatform: () => 'android',
    });

    expect(goalDetailHref('en', 'g-9')).toBe('/en/goals/detail?id=g-9');
    expect(goalEditHref('en', 'g-9')).toBe('/en/goals/edit?id=g-9');
    expect(habitEditHref('ar', 'h-9')).toBe('/ar/habits/edit?id=h-9');
    expect(periodEditHref('ar', 'p-9')).toBe('/ar/periods/edit?id=p-9');
    expect(weekDetailHref('ar', '2027-01-01')).toBe(
      '/ar/progress/week?start=2027-01-01',
    );
  });

  it('resolves parent fallback routes accurately for both Web and trailing-slash Capacitor paths', () => {
    expect(resolveParentFallbackRoute('/ar/goals/detail/', 'ar')).toBe(
      '/ar/goals',
    );
    expect(resolveParentFallbackRoute('/ar/goals/edit?id=1', 'ar')).toBe(
      '/ar/goals',
    );
    expect(resolveParentFallbackRoute('/en/goals/abc-123/edit', 'en')).toBe(
      '/en/goals',
    );
    expect(resolveParentFallbackRoute('/ar/goals/new/', 'ar')).toBe(
      '/ar/goals',
    );
    expect(resolveParentFallbackRoute('/ar/habits/edit/?id=1', 'ar')).toBe(
      '/ar/habits',
    );
    expect(resolveParentFallbackRoute('/en/habits/abc/edit', 'en')).toBe(
      '/en/habits',
    );
    expect(resolveParentFallbackRoute('/ar/periods/edit/', 'ar')).toBe(
      '/ar/periods',
    );
    expect(resolveParentFallbackRoute('/en/periods/p1/edit', 'en')).toBe(
      '/en/periods',
    );
    expect(
      resolveParentFallbackRoute('/ar/progress/week/?start=2026-12-28', 'ar'),
    ).toBe('/ar/progress');
    expect(resolveParentFallbackRoute('/en/progress/obstacles/', 'en')).toBe(
      '/en/progress',
    );
    expect(resolveParentFallbackRoute('/ar/import/', 'ar')).toBe('/ar/today');
    expect(resolveParentFallbackRoute('/en/goals/', 'en')).toBe('/en/today');
  });

  it('preserves query params when switching locale via buildLocaleSwitchHref (P1-1)', () => {
    expect(buildLocaleSwitchHref('/ar/goals/detail', 'en', '?id=g1')).toBe(
      '/en/goals/detail?id=g1',
    );
    expect(
      buildLocaleSwitchHref('/en/progress/week', 'ar', '?start=2026-12-26'),
    ).toBe('/ar/progress/week?start=2026-12-26');
    expect(buildLocaleSwitchHref('/ar/today', 'en', '?date=2026-12-27')).toBe(
      '/en/today?date=2026-12-27',
    );
    expect(buildLocaleSwitchHref('/ar/today', 'en')).toBe('/en/today');
    expect(buildLocaleSwitchHref('/ar', 'en', '')).toBe('/en/today');
    expect(buildLocaleSwitchHref('/', 'en', '?')).toBe('/en/today');
    expect(buildLocaleSwitchHref('/ar/goals/detail', 'en', 'id=g1')).toBe(
      '/en/goals/detail?id=g1',
    );
    expect(buildLocaleSwitchHref('/ar/goals/detail', 'en', '??id=g1')).toBe(
      '/en/goals/detail?id=g1',
    );
  });
});

describe('Auth deep-link parser & callback URL builder (mirror://auth/callback)', () => {
  it('accepts valid mirror://auth/callback links with PKCE code and safe next target', () => {
    expect(
      parseMirrorAuthDeepLink(
        'mirror://auth/callback?code=pkce_123&next=%2Fen%2Fgoals',
        'ar',
      ),
    ).toEqual({
      valid: true,
      code: 'pkce_123',
      safeNext: '/en/goals',
      locale: 'en',
    });

    expect(
      parseMirrorAuthDeepLink('mirror://auth/callback/?code=abc', 'ar'),
    ).toEqual({
      valid: true,
      code: 'abc',
      safeNext: '/ar/today',
      locale: 'ar',
    });
  });

  it('rejects invalid schemes, hosts, paths, credentials, missing code, and sanitizes Open Redirects', () => {
    expect(
      parseMirrorAuthDeepLink(
        'mirror://auth/callback?code=pkce_123&next=https%3A%2F%2Fevil.com',
        'ar',
      ),
    ).toEqual({
      valid: true,
      code: 'pkce_123',
      safeNext: '/ar/today',
      locale: 'ar',
    });

    expect(
      parseMirrorAuthDeepLink(
        'mirror://auth/callback?code=pkce_123&next=%2F%2Fevil.com%2Far',
        'en',
      ),
    ).toEqual({
      valid: true,
      code: 'pkce_123',
      safeNext: '/en/today',
      locale: 'en',
    });

    const invalidUrls = [
      'https://auth/callback?code=abc',
      'mirror://evil/callback?code=abc',
      'mirror://auth/other?code=abc',
      'mirror://user@auth/callback?code=abc',
      'mirror://auth:80/callback?code=abc',
      'mirror://auth/callback?next=%2Far%2Ftoday',
      'mirror://auth/callback?code=%20%20',
      'mirror://auth/callback?code=abc\r\n',
      'not-a-url',
      '',
    ];

    for (const raw of invalidUrls) {
      const parsed = parseMirrorAuthDeepLink(raw, 'ar');
      expect(parsed.valid, `Must reject: ${raw}`).toBe(false);
      expect(parsed.code, `Must null code: ${raw}`).toBeNull();
    }
  });

  it('builds mirror:// callback URL on Native Android and origin callback URL on Web', () => {
    clearCapacitorMock();
    expect(buildAuthCallbackRedirectUrl('ar', '/ar/today')).toBe(
      `${window.location.origin}/auth/callback?next=%2Far%2Ftoday`,
    );
    expect(buildAuthCallbackRedirectUrl('en', 'https://evil.com')).toBe(
      `${window.location.origin}/auth/callback?next=%2Fen%2Ftoday`,
    );

    setCapacitorMock({
      isNativePlatform: () => true,
      getPlatform: () => 'android',
    });
    expect(buildAuthCallbackRedirectUrl('ar', '/ar/today')).toBe(
      'mirror://auth/callback?next=%2Far%2Ftoday',
    );
    expect(buildAuthCallbackRedirectUrl('en', '//evil.com')).toBe(
      'mirror://auth/callback?next=%2Fen%2Ftoday',
    );
  });
});

describe('AuthSessionManager HTTP 429 rate-limit handling', () => {
  it('classifies 429 and over_email_send_rate_limit as rate_limited', async () => {
    expect(isRateLimitAuthError({ status: 429, message: 'Too many' })).toBe(
      true,
    );
    expect(
      isRateLimitAuthError({ code: 'over_email_send_rate_limit' }),
    ).toBe(true);
    expect(isRateLimitAuthError({ status: 500, message: 'Server err' })).toBe(
      false,
    );

    const mgrStatus = new AuthSessionManager({
      adapter: createAuthAdapterMock(async () => ({
        error: { status: 429, message: 'Too many requests' },
      })),
      isOnline: () => true,
    });
    expect(
      await mgrStatus.sendMagicLink(
        'user@example.com',
        'mirror://auth/callback?next=%2Far%2Ftoday',
      ),
    ).toEqual({ ok: false, reason: 'rate_limited' });

    const mgrCode = new AuthSessionManager({
      adapter: createAuthAdapterMock(async () => ({
        error: {
          code: 'over_email_send_rate_limit',
          message: 'email rate limit exceeded',
        },
      })),
      isOnline: () => true,
    });
    expect(
      await mgrCode.sendMagicLink(
        'user@example.com',
        'mirror://auth/callback?next=%2Far%2Ftoday',
      ),
    ).toEqual({ ok: false, reason: 'rate_limited' });

    const mgrThrow = new AuthSessionManager({
      adapter: createAuthAdapterMock(async () => {
        throw { status: 429, code: 'over_email_send_rate_limit' };
      }),
      isOnline: () => true,
    });
    expect(
      await mgrThrow.sendMagicLink(
        'user@example.com',
        'mirror://auth/callback?next=%2Far%2Ftoday',
      ),
    ).toEqual({ ok: false, reason: 'rate_limited' });
  });
});

describe('ServiceWorkerRegister Android WebView guard', () => {
  it('skips registration and unregisters existing workers on Native Android', async () => {
    setCapacitorMock({
      isNativePlatform: () => true,
      getPlatform: () => 'android',
    });

    const unregisterA = vi.fn(async () => true);
    const unregisterB = vi.fn(async () => true);
    const registerMock = vi.fn(async () => ({ active: null }));
    const getRegistrationsMock = vi.fn(async () => [
      { unregister: unregisterA },
      { unregister: unregisterB },
    ]);

    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        register: registerMock,
        getRegistrations: getRegistrationsMock,
        ready: Promise.resolve({ active: null }),
      },
    });

    render(createElement(ServiceWorkerRegister));

    await waitFor(() => {
      expect(getRegistrationsMock).toHaveBeenCalledTimes(1);
      expect(unregisterA).toHaveBeenCalledTimes(1);
      expect(unregisterB).toHaveBeenCalledTimes(1);
    });
    expect(registerMock).not.toHaveBeenCalled();
  });

  it('registers /sw.js normally on Web', async () => {
    clearCapacitorMock();

    const registerMock = vi.fn(async () => ({ active: null }));
    const getRegistrationsMock = vi.fn(async () => []);

    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        register: registerMock,
        getRegistrations: getRegistrationsMock,
        ready: Promise.resolve({ active: null }),
      },
    });

    render(createElement(ServiceWorkerRegister));

    await waitFor(() => {
      expect(registerMock).toHaveBeenCalledWith('/sw.js', { scope: '/' });
    });
    expect(getRegistrationsMock).not.toHaveBeenCalled();
  });
});
