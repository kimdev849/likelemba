import { create } from 'zustand';
import { authApi, usersApi } from '@/services/api';
import { ApiError, setAuthHandlers } from '@/services/http';
import { tokenStorage } from '@/services/token-storage';
import type { User } from '@/types/api';

export type AuthStatus = 'loading' | 'anonymous' | 'authenticated';

/** Signup data kept in memory between the phone screen and the OTP screen. */
export type PendingSignup = {
  phone: string;
  firstName: string;
  lastName: string;
  password: string;
};

type AuthState = {
  status: AuthStatus;
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  pendingSignup: PendingSignup | null;
  hydrate: () => Promise<void>;
  applySession: (payload: { user: User; accessToken: string; refreshToken: string }) => Promise<void>;
  setUser: (user: User) => void;
  setPendingSignup: (pending: PendingSignup | null) => void;
  signOut: () => Promise<void>;
};

let refreshInFlight: Promise<string | null> | null = null;
let hydrateInFlight: Promise<void> | null = null;

/** Network, server or rate-limit failure: the session may still be valid. */
function isTransientError(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status === 0 || error.status >= 500 || error.status === 429;
}

export const useAuth = create<AuthState>((set, get) => ({
  status: 'loading',
  user: null,
  accessToken: null,
  refreshToken: null,
  pendingSignup: null,

  hydrate() {
    // Only one hydration at a time (React can mount twice in development).
    if (hydrateInFlight) return hydrateInFlight;
    hydrateInFlight = (async () => {
      try {
        const accessToken = await tokenStorage.getAccessToken();
        const refreshToken = await tokenStorage.getRefreshToken();
        if (!accessToken && !refreshToken) {
          set({ status: 'anonymous', user: null, accessToken: null, refreshToken: null });
          return;
        }
        // The tokens must be in the store BEFORE the first protected call so
        // apiRequest() can add the Authorization header.
        set({ accessToken, refreshToken });

        if (accessToken) {
          try {
            const { user } = await usersApi.me();
            set({ status: 'authenticated', user });
            return;
          } catch (error) {
            if (!(error instanceof ApiError) || error.status !== 401) {
              // Network or server problem: keep the stored session.
              set({ status: 'authenticated', user: null });
              return;
            }
            // A 401 already triggered one transparent refresh + retry in the
            // HTTP layer. No token left means the server refused the refresh.
            if (!get().accessToken) {
              set({ status: 'anonymous', user: null, accessToken: null, refreshToken: null });
              return;
            }
            // Refresh failed for a transient reason: enter the app, the next
            // request will retry the refresh.
            set({ status: 'authenticated', user: null });
            return;
          }
        }

        // No access token stored, but a refresh token is: exchange it now.
        if (refreshToken) {
          try {
            const tokens = await authApi.refresh(refreshToken);
            await tokenStorage.setTokens(tokens.accessToken, tokens.refreshToken);
            set({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken });
            const { user } = await usersApi.me();
            set({ status: 'authenticated', user });
            return;
          } catch (error) {
            if (isTransientError(error)) {
              set({ status: 'authenticated', user: null });
              return;
            }
          }
        }

        await tokenStorage.clear();
        set({ status: 'anonymous', user: null, accessToken: null, refreshToken: null });
      } catch {
        set({ status: 'anonymous', user: null, accessToken: null, refreshToken: null });
      }
    })().finally(() => {
      hydrateInFlight = null;
    });
    return hydrateInFlight;
  },

  async applySession(payload) {
    await tokenStorage.setTokens(payload.accessToken, payload.refreshToken);
    set({
      status: 'authenticated',
      user: payload.user,
      accessToken: payload.accessToken,
      refreshToken: payload.refreshToken,
    });
    // Confirm the session with the server. A 401 is renewed transparently by
    // the HTTP layer; a network failure must not cancel a valid login.
    try {
      const { user } = await usersApi.me();
      set({ user });
    } catch {
      // Keep the local session: the next request will retry the refresh.
    }
  },

  setUser(user) {
    set({ user });
  },

  setPendingSignup(pending) {
    set({ pendingSignup: pending });
  },

  async signOut() {
    const { refreshToken } = get();
    if (refreshToken) {
      try {
        await authApi.logout(refreshToken);
      } catch {
        // The local session is cleared even if the server is unreachable.
      }
    }
    await tokenStorage.clear();
    set({ status: 'anonymous', user: null, accessToken: null, refreshToken: null, pendingSignup: null });
  },
}));

/**
 * Wire HTTP auth to the store: injects the access token and refreshes the
 * session once on 401 (single-flight, shared by concurrent requests).
 */
export function initAuthBridge() {
  setAuthHandlers({
    getAccessToken: () => useAuth.getState().accessToken,
    async onUnauthorized() {
      const { refreshToken, signOut } = useAuth.getState();
      if (!refreshToken) {
        await signOut();
        return null;
      }
      if (!refreshInFlight) {
        refreshInFlight = (async () => {
          try {
            const tokens = await authApi.refresh(refreshToken);
            await tokenStorage.setTokens(tokens.accessToken, tokens.refreshToken);
            useAuth.setState({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken });
            return tokens.accessToken;
          } catch (error) {
            // Sign out only when the server refuses the refresh token.
            const refused =
              error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 429;
            if (refused) await signOut();
            return null;
          } finally {
            refreshInFlight = null;
          }
        })();
      }
      return refreshInFlight;
    },
  });
}
