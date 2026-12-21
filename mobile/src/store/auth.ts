import { create } from 'zustand';
import { authApi, usersApi } from '@/services/api';
import { ApiError, setAuthHandlers } from '@/services/http';
import { tokenStorage } from '@/services/token-storage';
import type { User } from '@/types/api';

export type AuthStatus = 'loading' | 'anonymous' | 'authenticated';

type AuthState = {
  status: AuthStatus;
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  hydrate: () => Promise<void>;
  applySession: (payload: { user: User; accessToken: string; refreshToken: string }) => Promise<void>;
  setUser: (user: User) => void;
  signOut: () => Promise<void>;
};

let refreshInFlight: Promise<string | null> | null = null;

export const useAuth = create<AuthState>((set, get) => ({
  status: 'loading',
  user: null,
  accessToken: null,
  refreshToken: null,

  async hydrate() {
    try {
      const accessToken = await tokenStorage.getAccessToken();
      const refreshToken = await tokenStorage.getRefreshToken();
      if (!accessToken && !refreshToken) {
        set({ status: 'anonymous', user: null, accessToken: null, refreshToken: null });
        return;
      }
      if (accessToken) {
        try {
          const { user } = await usersApi.me();
          set({ status: 'authenticated', user, accessToken, refreshToken });
          return;
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 401) {
            // Network error: keep the session tokens and still enter the app.
            set({ status: 'authenticated', user: null, accessToken, refreshToken });
            return;
          }
        }
      }
      if (refreshToken) {
        try {
          const tokens = await authApi.refresh(refreshToken);
          await tokenStorage.setTokens(tokens.accessToken, tokens.refreshToken);
          set({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken });
          const { user } = await usersApi.me();
          set({ status: 'authenticated', user });
          return;
        } catch {
          // fallthrough: session expired
        }
      }
      await tokenStorage.clear();
      set({ status: 'anonymous', user: null, accessToken: null, refreshToken: null });
    } catch {
      set({ status: 'anonymous', user: null, accessToken: null, refreshToken: null });
    }
  },

  async applySession(payload) {
    await tokenStorage.setTokens(payload.accessToken, payload.refreshToken);
    set({
      status: 'authenticated',
      user: payload.user,
      accessToken: payload.accessToken,
      refreshToken: payload.refreshToken,
    });
  },

  setUser(user) {
    set({ user });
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
    set({ status: 'anonymous', user: null, accessToken: null, refreshToken: null });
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
          } catch {
            await signOut();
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
