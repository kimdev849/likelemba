import { create } from 'zustand';

export type ToastTone = 'default' | 'success' | 'error';

type ToastState = {
  message: string | null;
  tone: ToastTone;
  id: number;
  show: (message: string, tone?: ToastTone, durationMs?: number) => void;
  hide: () => void;
};

let hideTimer: ReturnType<typeof setTimeout> | null = null;

export const useToast = create<ToastState>((set) => ({
  message: null,
  tone: 'default',
  id: 0,
  show(message, tone = 'default', durationMs = 2800) {
    if (hideTimer) clearTimeout(hideTimer);
    set((s) => ({ message, tone, id: s.id + 1 }));
    hideTimer = setTimeout(() => {
      set({ message: null });
      hideTimer = null;
    }, durationMs);
  },
  hide() {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    set({ message: null });
  },
}));

export const toast = {
  info: (message: string) => useToast.getState().show(message, 'default'),
  success: (message: string) => useToast.getState().show(message, 'success'),
  error: (message: string) => useToast.getState().show(message, 'error', 3600),
};
