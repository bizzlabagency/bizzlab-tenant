export type UserTheme =
  | 'default'
  | 'dark'
  | 'executive'
  | 'obsidian_gold'
  | 'aurora';

const STORAGE_KEY = 'bizzlab-tenant-theme';

export interface ThemeOption {
  id: UserTheme;
  name: string;
  tagline: string;
  badge: string;
  description: string;
  proOnly: boolean;
  /** Swatch visual untuk thumbnail mini-preview */
  preview: {
    canvas: string;
    sidebar: string;
    sidebarText: string;
    topbar: string;
    card: string;
    border: string;
    primary: string;
    accent: string;
    text: string;
  };
}

export const THEME_OPTIONS: ReadonlyArray<ThemeOption> = [
  {
    id: 'default',
    name: 'Default Light',
    tagline: 'Standar Bersih',
    badge: 'Gratis',
    description:
      'Tampilan terang flat minimalis yang ringan dan fungsional untuk operasional harian.',
    proOnly: false,
    preview: {
      canvas: '#f7f8fb',
      sidebar: '#ffffff',
      sidebarText: '#5b6478',
      topbar: '#ffffff',
      card: '#ffffff',
      border: '#e4e7ee',
      primary: '#4132cd',
      accent: '#eef0fe',
      text: '#141a2a',
    },
  },
  {
    id: 'dark',
    name: 'Dark Mode',
    tagline: 'Operasional Malam',
    badge: 'Pro',
    description:
      'Mode gelap kontras tinggi yang nyaman di mata untuk pengelolaan kos hingga larut malam.',
    proOnly: true,
    preview: {
      canvas: '#0b0f19',
      sidebar: '#131926',
      sidebarText: '#93a1be',
      topbar: '#131926',
      card: '#131926',
      border: '#253047',
      primary: '#7c74ff',
      accent: '#1f2842',
      text: '#eef2ff',
    },
  },
  {
    id: 'executive',
    name: 'Executive Midnight',
    tagline: 'Hybrid Eksekutif',
    badge: 'Pro',
    description:
      'Sidebar Deep Midnight Navy dengan pill menyala, topbar kaca frosted, dan kartu studio berdimensi.',
    proOnly: true,
    preview: {
      canvas: '#eef2fb',
      sidebar: '#0f162c',
      sidebarText: '#a5b4d4',
      topbar: '#ffffff',
      card: '#ffffff',
      border: '#d6def2',
      primary: '#4f3ee8',
      accent: '#6344f5',
      text: '#0f162c',
    },
  },
  {
    id: 'obsidian_gold',
    name: 'Obsidian Gold',
    tagline: 'Boutique Hospitality',
    badge: 'Pro',
    description:
      'Nuansa hotel bintang lima dengan latar Obsidian gelap dan aksen Champagne Gold mewah.',
    proOnly: true,
    preview: {
      canvas: '#090c15',
      sidebar: '#0e1322',
      sidebarText: '#a89f8d',
      topbar: '#0f1422',
      card: '#131929',
      border: '#342c1d',
      primary: '#e5b85b',
      accent: '#c89b3c',
      text: '#f8f5ee',
    },
  },
  {
    id: 'aurora',
    name: 'Aurora Studio',
    tagline: 'Light Berwarna',
    badge: 'Pro',
    description:
      'Tampilan terang penuh warna dengan sidebar lavender kaca, aura mesh indigo-teal, & tombol gradient.',
    proOnly: true,
    preview: {
      canvas: '#ecf1ff',
      sidebar: '#e4e9ff',
      sidebarText: '#4338ca',
      topbar: '#f7f9ff',
      card: '#ffffff',
      border: '#cfd8f8',
      primary: '#4132cd',
      accent: '#0e9384',
      text: '#111834',
    },
  },
];

export function isDarkSidebarTheme(theme: UserTheme): boolean {
  return theme === 'dark' || theme === 'executive' || theme === 'obsidian_gold';
}

export function isValidTheme(v: string | null | undefined): v is UserTheme {
  return (
    v === 'default' ||
    v === 'dark' ||
    v === 'executive' ||
    v === 'obsidian_gold' ||
    v === 'aurora'
  );
}

export function normalizeTheme(v: string | null | undefined): UserTheme {
  if (v === 'pro') return 'executive';
  return isValidTheme(v) ? v : 'default';
}

export function getThemeOption(theme: UserTheme): ThemeOption {
  return THEME_OPTIONS.find((t) => t.id === theme) ?? THEME_OPTIONS[0]!;
}

export function readStoredTheme(): UserTheme {
  if (typeof window === 'undefined') return 'default';
  try {
    return normalizeTheme(window.localStorage.getItem(STORAGE_KEY));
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
