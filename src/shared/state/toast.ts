import { newId } from '../utils/id';
import { createStore } from './createStore';

export type ToastTone = 'default' | 'info' | 'success' | 'attention' | 'progress';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastInput {
  message: string;
  title?: string;
  tone?: ToastTone;
  action?: ToastAction;
  durationMs?: number;
}

export interface ToastItem extends ToastInput {
  id: string;
}

interface ToastState {
  toasts: ToastItem[];
}

const store = createStore<ToastState>({ toasts: [] });
const timers = new Map<string, ReturnType<typeof setTimeout>>();

function clearTimer(id: string): void {
  const timer = timers.get(id);
  if (timer) {
    clearTimeout(timer);
    timers.delete(id);
  }
}

export function dismissToast(id: string): void {
  clearTimer(id);
  store.setState((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) }));
}

export function toast(input: ToastInput): string {
  const id = newId('toast');
  const item: ToastItem = {
    id,
    tone: 'default',
    durationMs: 4000,
    ...input,
  };
  store.setState((state) => ({ toasts: [...state.toasts, item].slice(-4) }));
  const duration = item.durationMs ?? 4000;
  if (duration > 0) {
    const timer = setTimeout(() => dismissToast(id), duration);
    timers.set(id, timer);
  }
  return id;
}

export function useToast() {
  const state = store.useStore();
  return {
    toasts: state.toasts,
    toast,
    dismiss: dismissToast,
  };
}

export function getToastSnapshot(): ToastState {
  return store.getState();
}
