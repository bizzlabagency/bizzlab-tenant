export type UserTheme = 'default' | 'dark' | 'pro';

const STORAGE_KEY = 'bizzlab-tenant-theme';

export const THEME_OPTIONS: ReadonlyArray<{
  id: UserTheme;
  name: string;
  badge: string;
  description: string;
  proOnly: boolean;
}> = [
  {
    id: 'default',
    name: 'Default Light',
    badge: 'Gratis',
    description: 'Tampilan terang standar yang bersih, ringan, dan fungsional.',
    proOnly: false,
  },
  {
    id: 'dark',
    name: 'Dark Mode',
    badge: 'Pro',
    description: 'Mode gelap kontras tinggi yang nyaman untuk operasional malam.',
    proOnly: true,
  },
  {
    id: 'pro',
    name: 'Pro Studio',
    badge: 'Pro',
    description: 'Visual eksekutif BizzLab dengan elevasi halus dan aksen studio.',
    proOnly: true,
  },
];

export function isValidTheme(v: string | null | undefined): v is UserTheme {
  return v === 'default' || v === 'dark' || v === 'pro';
}

export function readStoredTheme(): UserTheme {
  if (typeof window === 'undefined') return 'default';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return isValidTheme(raw) ? raw : 'default';
  } catch {
    return 'default';
  }
}

export function applyDocumentTheme(theme: UserTheme, persist = true): void {
  if (typeof document !== 'undefined') {
    if (theme === 'default') {
      document.documentElement.removeAttribute('data-theme');
    } else {
      document.documentElement.setAttribute('data-theme', theme);
    }
  }
  if (persist && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Abaikan
    }
  }
}

export function initializeThemeEarly(): void {
  if (typeof window === 'undefined') return;
  if (window.location.pathname.startsWith('/daftar-pribadi')) {
    applyDocumentTheme('default', false);
    return;
  }
  applyDocumentTheme(readStoredTheme(), false);
}
