export type StudioThemeId = 'dark-silicon' | 'paper-light' | 'high-contrast' | 'midnight-navy';

export interface StudioThemeSpec {
  readonly id: StudioThemeId;
  readonly name: string;
  readonly isLight: boolean;
  readonly canvasBg: string;
  readonly gridMinor: string;
  readonly gridMajor: string;
  readonly vars: Readonly<Record<string, string>>;
}

export const STUDIO_THEMES: ReadonlyArray<StudioThemeSpec> = [
  {
    id: 'dark-silicon',
    name: 'Dark Silicon',
    isLight: false,
    canvasBg: '#080A0F',
    gridMinor: '#141923',
    gridMajor: '#1F2736',
    vars: {
      '--vlsi-bg': '#080A0F',
      '--vlsi-surface': '#0E1118',
      '--vlsi-panel': '#0E1118',
      '--vlsi-input': '#151A24',
      '--vlsi-border': 'rgba(255, 255, 255, 0.08)',
      '--vlsi-text': '#E2E8F0',
      '--vlsi-text-sec': '#94A3B8',
      '--vlsi-muted': '#64748B',
      '--vlsi-accent': '#38BDF8',
      '--vlsi-accent-bg': 'rgba(56, 189, 248, 0.14)',
      '--vlsi-accent-border': 'rgba(56, 189, 248, 0.45)',
      '--vlsi-canvas': '#080A0F',
    },
  },
  {
    id: 'paper-light',
    name: 'Paper Light',
    isLight: true,
    canvasBg: '#F8FAFC',
    gridMinor: '#E2E8F0',
    gridMajor: '#CBD5E1',
    vars: {
      '--vlsi-bg': '#F8FAFC',
      '--vlsi-surface': '#FFFFFF',
      '--vlsi-panel': '#FFFFFF',
      '--vlsi-input': '#F1F5F9',
      '--vlsi-border': '#E2E8F0',
      '--vlsi-text': '#0F172A',
      '--vlsi-text-sec': '#475569',
      '--vlsi-muted': '#64748B',
      '--vlsi-accent': '#0284C7',
      '--vlsi-accent-bg': 'rgba(2, 132, 199, 0.10)',
      '--vlsi-accent-border': 'rgba(2, 132, 199, 0.35)',
      '--vlsi-canvas': '#F8FAFC',
    },
  },
  {
    id: 'high-contrast',
    name: 'High-Contrast EDA',
    isLight: false,
    canvasBg: '#000000',
    gridMinor: 'rgba(255, 255, 255, 0.09)',
    gridMajor: 'rgba(255, 255, 255, 0.24)',
    vars: {
      '--vlsi-bg': '#000000',
      '--vlsi-surface': '#09090b',
      '--vlsi-panel': '#050507',
      '--vlsi-input': '#18181b',
      '--vlsi-border': '#3f3f46',
      '--vlsi-text': '#ffffff',
      '--vlsi-text-sec': '#e4e4e7',
      '--vlsi-muted': '#a1a1aa',
      '--vlsi-accent': '#38bdf8',
      '--vlsi-accent-bg': 'rgba(56, 189, 248, 0.18)',
      '--vlsi-accent-border': 'rgba(56, 189, 248, 0.55)',
      '--vlsi-canvas': '#000000',
    },
  },
  {
    id: 'midnight-navy',
    name: 'Midnight Navy',
    isLight: false,
    canvasBg: '#071326',
    gridMinor: 'rgba(125, 211, 252, 0.07)',
    gridMajor: 'rgba(125, 211, 252, 0.19)',
    vars: {
      '--vlsi-bg': '#040b18',
      '--vlsi-surface': '#0b1830',
      '--vlsi-panel': '#081326',
      '--vlsi-input': '#102242',
      '--vlsi-border': 'rgba(125, 211, 252, 0.14)',
      '--vlsi-text': '#e0f2fe',
      '--vlsi-text-sec': '#93c5fd',
      '--vlsi-muted': '#60a5fa',
      '--vlsi-accent': '#38bdf8',
      '--vlsi-accent-bg': 'rgba(56, 189, 248, 0.16)',
      '--vlsi-accent-border': 'rgba(56, 189, 248, 0.45)',
      '--vlsi-canvas': '#071326',
    },
  },
];

const STORAGE_KEY = 'vlsi-studio-theme';

export function getStudioTheme(id: StudioThemeId): StudioThemeSpec {
  const fallback = STUDIO_THEMES[0];
  if (!fallback) throw new Error('No themes configured');
  return STUDIO_THEMES.find((t) => t.id === id) ?? fallback;
}

export function loadSavedThemeId(): StudioThemeId {
  if (typeof window === 'undefined') return 'dark-silicon';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw && STUDIO_THEMES.some((t) => t.id === raw)) return raw as StudioThemeId;
  } catch {
    // Ignore storage restriction
  }
  return 'dark-silicon';
}

export function saveThemeId(id: StudioThemeId): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Ignore storage restriction
  }
}
