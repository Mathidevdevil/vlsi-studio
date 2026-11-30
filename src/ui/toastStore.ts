import { create } from 'zustand';

export type ToastKind = 'info' | 'success' | 'error';

export interface ToastItem {
  readonly id: string;
  readonly kind: ToastKind;
  readonly message: string;
}

interface ToastStore {
  toasts: readonly ToastItem[];
  tutorialOpen: boolean;
  pushToast: (message: string, kind?: ToastKind) => void;
  dismissToast: (id: string) => void;
  setTutorialOpen: (open: boolean) => void;
}

let seq = 0;

export const useToastStore = create<ToastStore>((set) => ({
  toasts: [],
  tutorialOpen: false,
  pushToast: (message, kind = 'info') => {
    const id = `toast_${++seq}`;
    set((state) => ({ toasts: [...state.toasts.slice(-4), { id, kind, message }] }));
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
      }, 4500);
    }
  },
  dismissToast: (id) => {
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
  },
  setTutorialOpen: (open) => {
    set({ tutorialOpen: open });
  },
}));
