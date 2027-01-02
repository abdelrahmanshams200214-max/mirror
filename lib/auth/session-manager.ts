import type { SupabaseClient } from '@supabase/supabase-js';
import type { SingleFlightAuthGuard } from '@/lib/db/sync';
import type { Database } from '@/lib/supabase/types';

export type AuthSessionStatus =
  | 'unconfigured'
  | 'anonymous'
  | 'authenticated'
  | 'expired_reauth_required';

export interface AuthUserInfo {
  id: string;
  email: string | null;
}

export interface AuthSessionData {
  accessToken: string;
  expiresAt: number | null;
  user: AuthUserInfo;
}

export interface AuthSessionSnapshot {
  status: AuthSessionStatus;
  user: AuthUserInfo | null;
  accessToken: string | null;
  expiresAt: number | null;
  reauthReason: string | null;
  isConfigured: boolean;
}

export interface AuthAdapterResult<T> {
  data: T | null;
  error: unknown;
}

export interface AuthClientAdapter {
  getSession(): Promise<AuthAdapterResult<AuthSessionData>>;
  refreshSession(): Promise<AuthAdapterResult<AuthSessionData>>;
  signInWithOtp(
    email: string,
    emailRedirectTo: string,
  ): Promise<{ error: unknown }>;
  updateEmail(
    newEmail: string,
    emailRedirectTo?: string,
  ): Promise<{ error: unknown }>;
  signOut(scope?: 'local' | 'global'): Promise<{ error: unknown }>;
  onAuthStateChange(
    callback: (event: string, session: AuthSessionData | null) => void,
  ): () => void;
}

const REFRESH_LEAD_SECONDS = 60;

const NETWORK_ERROR_RE =
  /failed to fetch|networkerror|network request|fetch failed|load failed|timeout|err_internet_disconnected|offline|aborted/i;
const AUTH_INVALID_RE =
  /refresh_token_not_found|invalid_grant|invalid refresh token|jwt expired|session_not_found|user_not_found|bad_jwt|invalid token/i;
const RATE_LIMIT_RE =
  /over_email_send_rate_limit|rate[_ ]?limit|too many requests/i;

function extractErrorMeta(err: unknown): {
  status: number | null;
  code: string;
  name: string;
  message: string;
} {
  if (!err || typeof err !== 'object') {
    return {
      status: null,
      code: '',
      name: '',
      message: typeof err === 'string' ? err : '',
    };
  }
  const rec = err as Record<string, unknown>;
  const status = typeof rec.status === 'number' ? rec.status : null;
  const code = typeof rec.code === 'string' ? rec.code : '';
  const name = typeof rec.name === 'string' ? rec.name : '';
  const message = typeof rec.message === 'string' ? rec.message : '';
  return { status, code, name, message };
}

/**
 * Classifies whether a failure came from offline state / transport timeout rather than server auth rejection.
 */
export function isNetworkAuthError(err: unknown, isOnline = true): boolean {
  if (!isOnline) return true;
  if (!err) return false;
  const { status, name, message } = extractErrorMeta(err);
  if (status === 401 || status === 403) return false;
  if (name === 'AbortError') return true;
  if (NETWORK_ERROR_RE.test(message)) return true;
  if (err instanceof TypeError && !status) return true;
  return false;
}

/**
 * Classifies whether the server explicitly rejected the session (`401`/`403`/`refresh_token_not_found`/`invalid_grant`).
 */
export function isExplicitAuthRejection(err: unknown): boolean {
  if (!err) return false;
  const { status, code, message } = extractErrorMeta(err);
  if (status === 401 || status === 403) return true;
  if (AUTH_INVALID_RE.test(code) || AUTH_INVALID_RE.test(message)) return true;
  return false;
}

/**
 * Classifies whether the auth endpoint throttled requests (HTTP `429` / `over_email_send_rate_limit`).
 */
export function isRateLimitAuthError(err: unknown): boolean {
  if (!err) return false;
  const { status, code, message } = extractErrorMeta(err);
  if (status === 429) return true;
  if (RATE_LIMIT_RE.test(code) || RATE_LIMIT_RE.test(message)) return true;
  return false;
}

export function createSupabaseAuthAdapter(
  supabase: SupabaseClient<Database>,
): AuthClientAdapter {
  const mapSession = (
    raw: {
      access_token: string;
      expires_at?: number;
      user: { id: string; email?: string | null };
    } | null,
  ): AuthSessionData | null => {
    if (!raw) return null;
    return {
      accessToken: raw.access_token,
      expiresAt: typeof raw.expires_at === 'number' ? raw.expires_at : null,
      user: {
        id: raw.user.id,
        email: raw.user.email ?? null,
      },
    };
  };

  return {
    async getSession() {
      const { data, error } = await supabase.auth.getSession();
      return { data: mapSession(data.session), error };
    },
    async refreshSession() {
      const { data, error } = await supabase.auth.refreshSession();
      return { data: mapSession(data.session), error };
    },
    async signInWithOtp(email, emailRedirectTo) {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { emailRedirectTo },
      });
      return { error };
    },
    async updateEmail(newEmail, emailRedirectTo) {
      const { error } = await supabase.auth.updateUser(
        { email: newEmail },
        emailRedirectTo ? { emailRedirectTo } : undefined,
      );
      return { error };
    },
    async signOut(scope) {
      const { error } = await supabase.auth.signOut(
        scope ? { scope } : undefined,
      );
      return { error };
    },
    onAuthStateChange(callback) {
      const { data } = supabase.auth.onAuthStateChange((event, session) => {
        callback(event, mapSession(session));
      });
      return () => {
        data.subscription.unsubscribe();
      };
    },
  };
}

export interface SessionManagerOptions {
  adapter: AuthClientAdapter | null;
  isOnline?: () => boolean;
  nowSeconds?: () => number;
}

/**
 * Auth session coordinator implementing:
 * - Single-Flight token refresh mutex (coalesces concurrent refresh requests)
 * - Offline resilience (never signs out user when offline or on fetch/timeout errors)
 * - Zombie session prevention (cleans up cloud session on explicit 401/403/invalid_grant without wiping IndexedDB)
 */
export class AuthSessionManager implements SingleFlightAuthGuard {
  private readonly adapter: AuthClientAdapter | null;
  private readonly isOnlineFn: () => boolean;
  private readonly nowSecondsFn: () => number;
  private snapshot: AuthSessionSnapshot;
  private readonly listeners = new Set<(snap: AuthSessionSnapshot) => void>();
  private refreshInFlight: Promise<string | null> | null = null;
  private unsubscribeAuth: (() => void) | null = null;

  constructor(options: SessionManagerOptions) {
    this.adapter = options.adapter;
    this.isOnlineFn =
      options.isOnline ??
      (() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
    this.nowSecondsFn =
      options.nowSeconds ?? (() => Math.floor(Date.now() / 1000));

    this.snapshot = {
      status: options.adapter ? 'anonymous' : 'unconfigured',
      user: null,
      accessToken: null,
      expiresAt: null,
      reauthReason: null,
      isConfigured: Boolean(options.adapter),
    };
  }

  getSnapshot(): AuthSessionSnapshot {
    return this.snapshot;
  }

  subscribe(listener: (snap: AuthSessionSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(next: AuthSessionSnapshot): void {
    this.snapshot = next;
    for (const listener of this.listeners) {
      listener(next);
    }
  }

  private applySession(session: AuthSessionData | null): void {
    if (!this.adapter) return;
    if (session) {
      this.emit({
        status: 'authenticated',
        user: session.user,
        accessToken: session.accessToken,
        expiresAt: session.expiresAt,
        reauthReason: null,
        isConfigured: true,
      });
    } else if (this.snapshot.status !== 'expired_reauth_required') {
      this.emit({
        status: 'anonymous',
        user: null,
        accessToken: null,
        expiresAt: null,
        reauthReason: null,
        isConfigured: true,
      });
    }
  }

  async start(): Promise<AuthSessionSnapshot> {
    if (!this.adapter) return this.snapshot;

    if (!this.unsubscribeAuth) {
      this.unsubscribeAuth = this.adapter.onAuthStateChange(
        (event, session) => {
          if (event === 'SIGNED_OUT') {
            this.emit({
              status:
                this.snapshot.status === 'expired_reauth_required'
                  ? 'expired_reauth_required'
                  : 'anonymous',
              user: null,
              accessToken: null,
              expiresAt: null,
              reauthReason: this.snapshot.reauthReason,
              isConfigured: true,
            });
            return;
          }
          if (session) {
            this.applySession(session);
          }
        },
      );
    }

    try {
      const { data, error } = await this.adapter.getSession();
      if (error) {
        if (isExplicitAuthRejection(error)) {
          await this.evictZombieSession('session_expired');
        }
        return this.snapshot;
      }
      this.applySession(data);
    } catch (err) {
      if (isExplicitAuthRejection(err)) {
        await this.evictZombieSession('session_expired');
      }
      // Network/storage exceptions never evict existing local data
    }

    return this.snapshot;
  }

  destroy(): void {
    if (this.unsubscribeAuth) {
      this.unsubscribeAuth();
      this.unsubscribeAuth = null;
    }
    this.listeners.clear();
  }

  private async evictZombieSession(reason: string): Promise<void> {
    if (this.adapter) {
      try {
        await this.adapter.signOut('local');
      } catch {
        // Ignore local signOut failure during zombie eviction
      }
    }
    this.emit({
      status: 'expired_reauth_required',
      user: null,
      accessToken: null,
      expiresAt: null,
      reauthReason: reason,
      isConfigured: Boolean(this.adapter),
    });
  }

  async ensureValidAccessToken(forceRefresh = false): Promise<string | null> {
    if (!this.adapter) return null;
    if (
      this.snapshot.status !== 'authenticated' ||
      !this.snapshot.user
    ) {
      return null;
    }

    const nowSec = this.nowSecondsFn();
    const stillFresh =
      !forceRefresh &&
      Boolean(this.snapshot.accessToken) &&
      (this.snapshot.expiresAt === null ||
        this.snapshot.expiresAt - nowSec > REFRESH_LEAD_SECONDS);

    if (stillFresh) {
      return this.snapshot.accessToken;
    }

    // Offline guard: never evict user when offline!
    if (!this.isOnlineFn()) {
      return this.snapshot.accessToken;
    }

    if (this.refreshInFlight) {
      return this.refreshInFlight;
    }

    this.refreshInFlight = this.performRefresh();
    try {
      return await this.refreshInFlight;
    } finally {
      this.refreshInFlight = null;
    }
  }

  private async performRefresh(): Promise<string | null> {
    if (!this.adapter) return null;

    try {
      const { data, error } = await this.adapter.refreshSession();
      if (error) {
        if (isNetworkAuthError(error, this.isOnlineFn())) {
          // Preserve current authenticated state cleanly while offline/unreachable
          return this.snapshot.accessToken;
        }
        if (isExplicitAuthRejection(error)) {
          await this.evictZombieSession('session_expired');
          return null;
        }
        return this.snapshot.accessToken;
      }

      if (data) {
        this.applySession(data);
        return data.accessToken;
      }

      // Server returned empty session while online -> treat as expired cleanly
      if (this.isOnlineFn()) {
        await this.evictZombieSession('session_expired');
        return null;
      }
      return this.snapshot.accessToken;
    } catch (err) {
      if (isNetworkAuthError(err, this.isOnlineFn())) {
        return this.snapshot.accessToken;
      }
      if (isExplicitAuthRejection(err)) {
        await this.evictZombieSession('session_expired');
        return null;
      }
      return this.snapshot.accessToken;
    }
  }

  async handleServerAuthError(err: unknown): Promise<boolean> {
    if (!isExplicitAuthRejection(err)) return false;
    const refreshed = await this.ensureValidAccessToken(true);
    return Boolean(refreshed);
  }

  async sendMagicLink(
    email: string,
    emailRedirectTo: string,
  ): Promise<{
    ok: boolean;
    reason: 'sent' | 'unconfigured' | 'offline' | 'rate_limited' | 'error';
  }> {
    if (!this.adapter) {
      return { ok: false, reason: 'unconfigured' };
    }
    if (!this.isOnlineFn()) {
      return { ok: false, reason: 'offline' };
    }
    try {
      const { error } = await this.adapter.signInWithOtp(
        email,
        emailRedirectTo,
      );
      if (error) {
        if (isRateLimitAuthError(error)) {
          return { ok: false, reason: 'rate_limited' };
        }
        if (isNetworkAuthError(error, this.isOnlineFn())) {
          return { ok: false, reason: 'offline' };
        }
        return { ok: false, reason: 'error' };
      }
      return { ok: true, reason: 'sent' };
    } catch (err) {
      if (isRateLimitAuthError(err)) {
        return { ok: false, reason: 'rate_limited' };
      }
      if (isNetworkAuthError(err, this.isOnlineFn())) {
        return { ok: false, reason: 'offline' };
      }
      return { ok: false, reason: 'error' };
    }
  }

  async updateEmail(
    newEmail: string,
    emailRedirectTo?: string,
  ): Promise<{
    ok: boolean;
    reason:
      | 'sent'
      | 'unconfigured'
      | 'offline'
      | 'unauthenticated'
      | 'rate_limited'
      | 'error';
  }> {
    if (!this.adapter) {
      return { ok: false, reason: 'unconfigured' };
    }
    if (!this.isOnlineFn()) {
      return { ok: false, reason: 'offline' };
    }
    if (this.snapshot.status !== 'authenticated' || !this.snapshot.user) {
      return { ok: false, reason: 'unauthenticated' };
    }
    try {
      const { error } = await this.adapter.updateEmail(
        newEmail,
        emailRedirectTo,
      );
      if (error) {
        if (isRateLimitAuthError(error)) {
          return { ok: false, reason: 'rate_limited' };
        }
        if (isNetworkAuthError(error, this.isOnlineFn())) {
          return { ok: false, reason: 'offline' };
        }
        return { ok: false, reason: 'error' };
      }
      return { ok: true, reason: 'sent' };
    } catch (err) {
      if (isRateLimitAuthError(err)) {
        return { ok: false, reason: 'rate_limited' };
      }
      if (isNetworkAuthError(err, this.isOnlineFn())) {
        return { ok: false, reason: 'offline' };
      }
      return { ok: false, reason: 'error' };
    }
  }

  async signOut(): Promise<void> {
    if (this.adapter) {
      try {
        await this.adapter.signOut('local');
      } catch {
        // Complete local sign-out even when offline
      }
    }
    this.emit({
      status: this.adapter ? 'anonymous' : 'unconfigured',
      user: null,
      accessToken: null,
      expiresAt: null,
      reauthReason: null,
      isConfigured: Boolean(this.adapter),
    });
  }
}
