import { useSyncExternalStore } from 'react';

import { pushToast } from '@/components/ui/toast-store';
import { getThemeOption, type UserTheme } from '@/lib/theme';

export interface ThemePreviewState {
  theme: UserTheme | null;
  secondsLeft: number;
}

let state: ThemePreviewState = { theme: null, secondsLeft: 0 };
let timerId: number | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const fn of listeners) fn();
}

function clearTimer() {
  if (timerId !== null && typeof window !== 'undefined') {
    window.clearInterval(timerId);
    timerId = null;
  }
}

export function stopThemePreview(): void {
  clearTimer();
  if (state.theme !== null) {
    state = { theme: null, secondsLeft: 0 };
    emit();
  }
}

export function startThemePreview(theme: UserTheme, seconds = 15): void {
  clearTimer();
  const opt = getThemeOption(theme);
  state = { theme, secondsLeft: seconds };
  emit();
  pushToast(
    `Mode preview "${opt.name}" aktif selama ${seconds} detik — jelajahi halaman untuk merasakan tampilannya!`,
    'info',
  );

  if (typeof window !== 'undefined') {
    timerId = window.setInterval(() => {
      if (state.secondsLeft <= 1) {
        clearTimer();
        state = { theme: null, secondsLeft: 0 };
        emit();
        pushToast(
          `Preview "${opt.name}" selesai. Upgrade ke Pro Plan untuk memakai tema ini selamanya!`,
          'info',
        );
      } else {
        state = { ...state, secondsLeft: state.secondsLeft - 1 };
        emit();
      }
    }, 1000);
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ThemePreviewState {
  return state;
}

export function useThemePreview(): ThemePreviewState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
