import { useSyncExternalStore } from 'react';

export interface ToastItem {
  id: number;
  tone: 'success' | 'error' | 'info';
  message: string;
}

let seq = 0;
let items: ToastItem[] = [];
const listeners = new Set<() => void>();

function emit() {
  for (const fn of listeners) fn();
}

export function pushToast(
  message: string,
  tone: ToastItem['tone'] = 'success',
): void {
  const id = ++seq;
  items = [...items, { id, tone, message }];
  emit();
  setTimeout(() => {
    dismissToast(id);
  }, 4000);
}

export function dismissToast(id: number): void {
  items = items.filter((item) => item.id !== id);
  emit();
}

export function useToasts(): ToastItem[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => items,
  );
}
