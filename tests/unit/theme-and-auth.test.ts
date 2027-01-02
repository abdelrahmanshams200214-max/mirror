import { describe, expect, it, vi } from 'vitest';
import {
  computeNextAccountPromptSnooze,
  shouldShowAccountPrompt,
} from '@/lib/auth/account-prompt';
import {
  authEmailSchema,
  extractLocaleFromPath,
  sanitizeAuthRedirect,
} from '@/lib/auth/redirect';
import {
  AuthSessionManager,
  isExplicitAuthRejection,
  isNetworkAuthError,
  type AuthClientAdapter,
  type AuthSessionData,
} from '@/lib/auth/session-manager';
import {
  parseThemePreference,
  resolveTheme,
  THEME_COLORS,
  toggleResolvedTheme,
} from '@/lib/theme/theme';

function createMockAuthAdapter(
  initialSession: AuthSessionData | null = null,
): {
  adapter: AuthClientAdapter;
  refreshMock: ReturnType<typeof vi.fn>;
  signOutMock: ReturnType<typeof vi.fn>;
  signInWithOtpMock: ReturnType<typeof vi.fn>;
  updateEmailMock: ReturnType<typeof vi.fn>;
  emitAuthEvent: (event: string, session: AuthSessionData | null) => void;
} {
  let listener: ((event: string, session: AuthSessionData | null) => void) | null =
    null;

  const refreshMock = vi.fn(async () => ({
    data: initialSession,
    error: null as unknown,
  }));
  const signOutMock = vi.fn(async () => ({ error: null as unknown }));
  const signInWithOtpMock = vi.fn(async () => ({ error: null as unknown }));
  const updateEmailMock = vi.fn(async () => ({ error: null as unknown }));

  const adapter: AuthClientAdapter = {
    getSession: vi.fn(async () => ({ data: initialSession, error: null })),
    refreshSession: refreshMock,
    signInWithOtp: signInWithOtpMock,
    updateEmail: updateEmailMock,
    signOut: signOutMock,
    onAuthStateChange(cb) {
      listener = cb;
      return () => {
        listener = null;
      };
    },
  };

  return {
    adapter,
    refreshMock,
    signOutMock,
    signInWithOtpMock,
    updateEmailMock,
    emitAuthEvent: (event, session) => listener?.(event, session),
  };
}

describe('Theme Preferences (ADR-18) & Auth Security/Resilience (§6 Step 5, §11.3)', () => {
  it('blocks all Open Redirect vectors in sanitizeAuthRedirect and preserves safe localized paths', () => {
    // Malicious / unsafe vectors -> fallback to /ar/today (or /en/today)
    const attacks = [
      '//evil.com',
      '//evil.com/ar/today',
      'https://evil.com',
      'https://evil.com/ar/today',
      'http://evil.com/en/today',
      '/\\evil.com',
      '/ar/..\\..\\evil',
      '/ar/today\r\nSet-Cookie: a=1',
      'javascript:alert(1)',
      '/ar/@evil.com',
      '/outside/path',
      '',
      '   ',
      null,
      undefined,
    ];
    for (const bad of attacks) {
      expect(sanitizeAuthRedirect(bad, 'ar'), `Must reject: ${String(bad)}`).toBe(
        '/ar/today',
      );
      expect(sanitizeAuthRedirect(bad, 'en'), `Must reject: ${String(bad)}`).toBe(
        '/en/today',
      );
    }

    // Safe relative localized paths preserved verbatim
    expect(sanitizeAuthRedirect('/ar/today')).toBe('/ar/today');
    expect(sanitizeAuthRedirect('/en/goals?status=active')).toBe(
      '/en/goals?status=active',
    );
    expect(sanitizeAuthRedirect('/ar/import')).toBe('/ar/import');
    expect(extractLocaleFromPath('/en/habits')).toBe('en');
    expect(extractLocaleFromPath('/ar/today')).toBe('ar');
    expect(extractLocaleFromPath(null)).toBe('ar');

    // Zod email validation
    expect(authEmailSchema.safeParse('user@example.com').success).toBe(true);
    expect(authEmailSchema.safeParse('not-an-email').success).toBe(false);
    expect(authEmailSchema.safeParse('').success).toBe(false);
  });

  it('implements exact §6 Step 5 post-first-log account prompt snooze cadence (session -> 7 days weekly)', () => {
    const today = '2026-06-01';

    // Hidden when already authenticated or 0 live logs
    expect(
      shouldShowAccountPrompt({
        isAuthenticated: true,
        liveLogCount: 5,
        today,
        snoozeCount: 0,
        snoozeUntil: null,
        dismissedThisSession: false,
      }),
    ).toBe(false);

    expect(
      shouldShowAccountPrompt({
        isAuthenticated: false,
        liveLogCount: 0,
        today,
        snoozeCount: 0,
        snoozeUntil: null,
        dismissedThisSession: false,
      }),
    ).toBe(false);

    // Visible after 1st live log
    expect(
      shouldShowAccountPrompt({
        isAuthenticated: false,
        liveLogCount: 1,
        today,
        snoozeCount: 0,
        snoozeUntil: null,
        dismissedThisSession: false,
      }),
    ).toBe(true);

    // 1st "Later": hidden for remainder of current session, returns on next open!
    const snooze1 = computeNextAccountPromptSnooze(0, today);
    expect(snooze1).toEqual({
      nextCount: 1,
      nextSnoozeUntil: null,
      dismissSession: true,
    });
    expect(
      shouldShowAccountPrompt({
        isAuthenticated: false,
        liveLogCount: 1,
        today,
        snoozeCount: snooze1.nextCount,
        snoozeUntil: snooze1.nextSnoozeUntil,
        dismissedThisSession: true,
      }),
    ).toBe(false);
    expect(
      shouldShowAccountPrompt({
        isAuthenticated: false,
        liveLogCount: 1,
        today,
        snoozeCount: snooze1.nextCount,
        snoozeUntil: snooze1.nextSnoozeUntil,
        dismissedThisSession: false,
      }),
    ).toBe(true);

    // 2nd "Later": silent for 7 days (2026-06-01..2026-06-07), returns on 2026-06-08!
    const snooze2 = computeNextAccountPromptSnooze(1, today);
    expect(snooze2).toEqual({
      nextCount: 2,
      nextSnoozeUntil: '2026-06-08',
      dismissSession: true,
    });
    expect(
      shouldShowAccountPrompt({
        isAuthenticated: false,
        liveLogCount: 2,
        today: '2026-06-07',
        snoozeCount: snooze2.nextCount,
        snoozeUntil: snooze2.nextSnoozeUntil,
        dismissedThisSession: false,
      }),
    ).toBe(false);
    expect(
      shouldShowAccountPrompt({
        isAuthenticated: false,
        liveLogCount: 2,
        today: '2026-06-08',
        snoozeCount: snooze2.nextCount,
        snoozeUntil: snooze2.nextSnoozeUntil,
        dismissedThisSession: false,
      }),
    ).toBe(true);
  });

  it('preserves session while offline, coalesces concurrent refreshes (Single-Flight), and evicts Zombie Sessions on 401/403', async () => {
    // 1. Unconfigured local-only mode
    const localMgr = new AuthSessionManager({ adapter: null });
    expect(localMgr.getSnapshot().status).toBe('unconfigured');
    expect(
      await localMgr.sendMagicLink('user@example.com', 'http://localhost/auth/callback'),
    ).toEqual({ ok: false, reason: 'unconfigured' });

    // 2. Offline resilience: never evicts authenticated user when offline or on fetch error
    let online = false;
    const session: AuthSessionData = {
      accessToken: 'tok_initial',
      expiresAt: 1000,
      user: { id: 'u-1', email: 'user@example.com' },
    };
    const mockOffline = createMockAuthAdapter(session);
    const mgrOffline = new AuthSessionManager({
      adapter: mockOffline.adapter,
      isOnline: () => online,
      nowSeconds: () => 999, // near expiry
    });
    await mgrOffline.start();
    expect(mgrOffline.getSnapshot().status).toBe('authenticated');

    const offlineTok = await mgrOffline.ensureValidAccessToken(true);
    expect(offlineTok).toBe('tok_initial');
    expect(mgrOffline.getSnapshot().status).toBe('authenticated');
    expect(mockOffline.signOutMock).not.toHaveBeenCalled();

    // Even if online flips true and refresh throws a network TypeError -> stays authenticated!
    online = true;
    mockOffline.refreshMock.mockRejectedValueOnce(
      new TypeError('Failed to fetch'),
    );
    const netErrTok = await mgrOffline.ensureValidAccessToken(true);
    expect(netErrTok).toBe('tok_initial');
    expect(mgrOffline.getSnapshot().status).toBe('authenticated');
    expect(mockOffline.signOutMock).not.toHaveBeenCalled();

    // 3. Single-Flight Refresh: 5 concurrent forced refreshes invoke adapter.refreshSession() ONCE
    let resolveRefresh!: (val: { data: AuthSessionData | null; error: unknown }) => void;
    mockOffline.refreshMock.mockImplementationOnce(
      () =>
        new Promise((res) => {
          resolveRefresh = res;
        }),
    );
    const concurrentCalls = [
      mgrOffline.ensureValidAccessToken(true),
      mgrOffline.ensureValidAccessToken(true),
      mgrOffline.ensureValidAccessToken(true),
      mgrOffline.ensureValidAccessToken(true),
      mgrOffline.ensureValidAccessToken(true),
    ];
    resolveRefresh({
      data: { ...session, accessToken: 'tok_rotated', expiresAt: 5000 },
      error: null,
    });
    const tokens = await Promise.all(concurrentCalls);
    expect(tokens).toEqual([
      'tok_rotated',
      'tok_rotated',
      'tok_rotated',
      'tok_rotated',
      'tok_rotated',
    ]);
    // 1 earlier rejected call + 1 single-flight call = 2 total
    expect(mockOffline.refreshMock).toHaveBeenCalledTimes(2);

    // 4. Explicit 401 / invalid_grant -> cleanly evicts Zombie Session into expired_reauth_required
    mockOffline.refreshMock.mockResolvedValueOnce({
      data: null,
      error: { status: 401, code: 'refresh_token_not_found', message: 'Invalid Refresh Token' },
    });
    const evictedTok = await mgrOffline.ensureValidAccessToken(true);
    expect(evictedTok).toBeNull();
    expect(mgrOffline.getSnapshot().status).toBe('expired_reauth_required');
    expect(mockOffline.signOutMock).toHaveBeenCalledWith('local');

    // Error classifiers
    expect(isNetworkAuthError(new TypeError('Failed to fetch'), true)).toBe(true);
    expect(isNetworkAuthError({ status: 401 }, true)).toBe(false);
    expect(isExplicitAuthRejection({ status: 401 })).toBe(true);
    expect(isExplicitAuthRejection({ status: 403 })).toBe(true);
    expect(isExplicitAuthRejection({ code: 'invalid_grant' })).toBe(true);
    expect(isExplicitAuthRejection(new TypeError('Failed to fetch'))).toBe(false);
    mgrOffline.destroy();
  });

  it('resolves dark/light/system theme preferences and ADR-20 quiet obsidian theme-color tokens', () => {
    expect(parseThemePreference('dark')).toBe('dark');
    expect(parseThemePreference('light')).toBe('light');
    expect(parseThemePreference('system')).toBe('system');
    expect(parseThemePreference('invalid')).toBe('dark');
    expect(parseThemePreference(null)).toBe('dark');

    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');

    expect(toggleResolvedTheme('dark')).toBe('light');
    expect(toggleResolvedTheme('light')).toBe('dark');

    expect(THEME_COLORS.dark).toBe('#080c10');
    expect(THEME_COLORS.light).toBe('#f8fafc');
  });

  it('guards updateEmail across unconfigured, unauthenticated, offline, sent, and error states (§9.7)', async () => {
    const redirectTo = 'http://localhost/auth/callback?next=%2Far%2Ftoday';

    // 1. unconfigured
    const unconfiguredMgr = new AuthSessionManager({ adapter: null });
    expect(
      await unconfiguredMgr.updateEmail('new@example.com', redirectTo),
    ).toEqual({ ok: false, reason: 'unconfigured' });

    // 2. unauthenticated
    const anonMock = createMockAuthAdapter(null);
    const anonMgr = new AuthSessionManager({
      adapter: anonMock.adapter,
      isOnline: () => true,
    });
    await anonMgr.start();
    expect(await anonMgr.updateEmail('new@example.com', redirectTo)).toEqual({
      ok: false,
      reason: 'unauthenticated',
    });
    expect(anonMock.updateEmailMock).not.toHaveBeenCalled();

    // 3. offline
    let online = false;
    const session: AuthSessionData = {
      accessToken: 'tok_email',
      expiresAt: 9999999999,
      user: { id: 'u-email', email: 'old@example.com' },
    };
    const authMock = createMockAuthAdapter(session);
    const authMgr = new AuthSessionManager({
      adapter: authMock.adapter,
      isOnline: () => online,
    });
    await authMgr.start();
    expect(await authMgr.updateEmail('new@example.com', redirectTo)).toEqual({
      ok: false,
      reason: 'offline',
    });
    expect(authMock.updateEmailMock).not.toHaveBeenCalled();

    // 4. sent
    online = true;
    expect(await authMgr.updateEmail('new@example.com', redirectTo)).toEqual({
      ok: true,
      reason: 'sent',
    });
    expect(authMock.updateEmailMock).toHaveBeenCalledWith(
      'new@example.com',
      redirectTo,
    );

    // 5. server error
    authMock.updateEmailMock.mockResolvedValueOnce({
      error: { status: 422, message: 'email_change_rejected' },
    });
    expect(await authMgr.updateEmail('new@example.com', redirectTo)).toEqual({
      ok: false,
      reason: 'error',
    });

    // 6. HTTP 429 & over_email_send_rate_limit -> rate_limited (P1-5)
    authMock.updateEmailMock.mockResolvedValueOnce({
      error: { status: 429, message: 'Too many requests' },
    });
    expect(await authMgr.updateEmail('new@example.com', redirectTo)).toEqual({
      ok: false,
      reason: 'rate_limited',
    });

    authMock.updateEmailMock.mockResolvedValueOnce({
      error: {
        code: 'over_email_send_rate_limit',
        message: 'email rate limit exceeded',
      },
    });
    expect(await authMgr.updateEmail('new@example.com', redirectTo)).toEqual({
      ok: false,
      reason: 'rate_limited',
    });

    authMock.updateEmailMock.mockRejectedValueOnce({
      status: 429,
      code: 'over_email_send_rate_limit',
    });
    expect(await authMgr.updateEmail('new@example.com', redirectTo)).toEqual({
      ok: false,
      reason: 'rate_limited',
    });

    // 7. network error while online -> classified as offline
    authMock.updateEmailMock.mockRejectedValueOnce(
      new TypeError('Failed to fetch'),
    );
    expect(await authMgr.updateEmail('new@example.com', redirectTo)).toEqual({
      ok: false,
      reason: 'offline',
    });

    anonMgr.destroy();
    authMgr.destroy();
  });
});
