import { AppState, Platform } from 'react-native';
import { onlineManager } from '@tanstack/react-query';
import { create } from 'zustand';
import { API_URL } from '@/config/env';

type NetworkState = {
  /** false when the device has no internet or cannot reach the API server. */
  isOffline: boolean;
  /** Distinguish pure internet loss vs server temporarily unreachable. */
  reason: 'none' | 'offline' | 'server_unreachable';
  checking: boolean;
  lastCheckedAt: number | null;
  setOffline: (offline: boolean, reason?: 'offline' | 'server_unreachable') => void;
  setOnline: () => void;
  checkConnectivity: () => Promise<boolean>;
};

const HEALTH_URL = `${API_URL.replace(/\/api\/v\d+$/, '')}/health`;
const CHECK_TIMEOUT_MS = 5000;

export const useNetwork = create<NetworkState>((set, get) => ({
  isOffline: false,
  reason: 'none',
  checking: false,
  lastCheckedAt: null,

  setOffline(offline, reason = 'offline') {
    const prev = get();
    if (prev.isOffline === offline && prev.reason === reason) return;
    set({ isOffline: offline, reason: offline ? reason : 'none' });
    onlineManager.setOnline(!offline);
  },

  setOnline() {
    const prev = get();
    if (!prev.isOffline && prev.reason === 'none') return;
    set({ isOffline: false, reason: 'none', lastCheckedAt: Date.now() });
    onlineManager.setOnline(true);
  },

  async checkConnectivity() {
    if (get().checking) return !get().isOffline;
    set({ checking: true });
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.onLine === false) {
        get().setOffline(true, 'offline');
        return false;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
      try {
        const res = await fetch(HEALTH_URL, { method: 'GET', signal: controller.signal });
        if (res.ok || res.status < 500) {
          get().setOnline();
          return true;
        }
        get().setOffline(true, 'server_unreachable');
        return false;
      } finally {
        clearTimeout(timer);
      }
    } catch {
      const browserOffline =
        Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.onLine === false;
      get().setOffline(true, browserOffline ? 'offline' : 'server_unreachable');
      return false;
    } finally {
      set({ checking: false, lastCheckedAt: Date.now() });
    }
  },
}));

let initialized = false;
let retryTimer: ReturnType<typeof setInterval> | null = null;

/**
 * Starts lightweight, zero-dependency connectivity monitoring:
 * - Listens to browser online/offline events on web
 * - Checks API health when returning to foreground
 * - Retries gently every 6s only while offline (zero polling when online)
 */
export function initNetworkMonitor(): () => void {
  if (initialized) return () => undefined;
  initialized = true;

  const syncRetryLoop = (isOffline: boolean) => {
    if (isOffline && !retryTimer) {
      retryTimer = setInterval(() => {
        void useNetwork.getState().checkConnectivity();
      }, 6000);
    } else if (!isOffline && retryTimer) {
      clearInterval(retryTimer);
      retryTimer = null;
    }
  };

  const unsubStore = useNetwork.subscribe((state, prev) => {
    if (state.isOffline !== prev.isOffline) {
      syncRetryLoop(state.isOffline);
    }
  });

  let removeWebListeners: (() => void) | null = null;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const onOffline = () => useNetwork.getState().setOffline(true, 'offline');
    const onOnline = () => void useNetwork.getState().checkConnectivity();
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      onOffline();
    }
    removeWebListeners = () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }

  const appStateSub = AppState.addEventListener('change', (nextState) => {
    if (nextState === 'active' && useNetwork.getState().isOffline) {
      void useNetwork.getState().checkConnectivity();
    }
  });

  return () => {
    initialized = false;
    if (retryTimer) {
      clearInterval(retryTimer);
      retryTimer = null;
    }
    unsubStore();
    removeWebListeners?.();
    appStateSub.remove();
  };
}
