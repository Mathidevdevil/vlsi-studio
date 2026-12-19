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
    canvasBg: '#121418',
    gridMinor: '#1A1D24',
    gridMajor: '#2B303B',
    vars: {
      '--vlsi-bg': '#121418',
      '--vlsi-surface': '#1A1D24',
      '--vlsi-surface-2': '#1F232C',
      '--vlsi-panel': '#161920',
      '--vlsi-input': '#121418',
      '--vlsi-hover': '#232833',
      '--vlsi-border': '#2B303B',
      '--vlsi-border-strong': '#3A4150',
      '--vlsi-text': '#E5EAF0',
      '--vlsi-text-sec': '#9BA6B8',
      '--vlsi-muted': '#6D7788',
      '--vlsi-accent': '#38BDF8',
      '--vlsi-accent-bg': 'rgba(56, 189, 248, 0.14)',
      '--vlsi-accent-border': '#38BDF8',
      '--vlsi-canvas': '#121418',
      '--vlsi-code-bg': '#101216',
      '--vlsi-shadow': 'none',
      '--vlsi-glow': 'none',
    },
  },
  {
    id: 'paper-light',
    name: 'Paper Light',
    isLight: true,
    canvasBg: '#F4F7FB',
    gridMinor: '#E2E8F0',
    gridMajor: '#CBD5E1',
    vars: {
      '--vlsi-bg': '#EEF2F7',
      '--vlsi-surface': '#FFFFFF',
      '--vlsi-surface-2': '#F8FAFC',
      '--vlsi-panel': '#FAFBFD',
      '--vlsi-input': '#F1F5F9',
      '--vlsi-hover': 'rgba(15, 23, 42, 0.045)',
      '--vlsi-border': 'rgba(15, 23, 42, 0.10)',
      '--vlsi-border-strong': 'rgba(15, 23, 42, 0.18)',
      '--vlsi-text': '#0F172A',
      '--vlsi-text-sec': '#475569',
      '--vlsi-muted': '#64748B',
      '--vlsi-accent': '#0284C7',
      '--vlsi-accent-bg': 'rgba(2, 132, 199, 0.10)',
      '--vlsi-accent-border': 'rgba(2, 132, 199, 0.36)',
      '--vlsi-canvas': '#F4F7FB',
      '--vlsi-code-bg': '#F8FAFC',
      '--vlsi-shadow': 'none',
      '--vlsi-glow': 'none',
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
      '--vlsi-surface': '#09090B',
      '--vlsi-surface-2': '#111114',
      '--vlsi-panel': '#050507',
      '--vlsi-input': '#18181B',
      '--vlsi-hover': 'rgba(255, 255, 255, 0.09)',
      '--vlsi-border': '#3F3F46',
      '--vlsi-border-strong': '#71717A',
      '--vlsi-text': '#FFFFFF',
      '--vlsi-text-sec': '#E4E4E7',
      '--vlsi-muted': '#A1A1AA',
      '--vlsi-accent': '#22D3EE',
      '--vlsi-accent-bg': 'rgba(34, 211, 238, 0.18)',
      '--vlsi-accent-border': 'rgba(34, 211, 238, 0.65)',
      '--vlsi-canvas': '#000000',
      '--vlsi-code-bg': '#030304',
      '--vlsi-shadow': 'none',
      '--vlsi-glow': 'none',
    },
  },
  {
    id: 'midnight-navy',
    name: 'Midnight Navy',
    isLight: false,
    canvasBg: '#061224',
    gridMinor: 'rgba(125, 211, 252, 0.07)',
    gridMajor: 'rgba(125, 211, 252, 0.19)',
    vars: {
      '--vlsi-bg': '#040B18',
      '--vlsi-surface': '#0B172E',
      '--vlsi-surface-2': '#10203E',
      '--vlsi-panel': '#081326',
      '--vlsi-input': '#122548',
      '--vlsi-hover': 'rgba(125, 211, 252, 0.08)',
      '--vlsi-border': 'rgba(125, 211, 252, 0.15)',
      '--vlsi-border-strong': 'rgba(125, 211, 252, 0.28)',
      '--vlsi-text': '#E0F2FE',
      '--vlsi-text-sec': '#93C5FD',
      '--vlsi-muted': '#60A5FA',
      '--vlsi-accent': '#38BDF8',
      '--vlsi-accent-bg': 'rgba(56, 189, 248, 0.17)',
      '--vlsi-accent-border': 'rgba(56, 189, 248, 0.48)',
      '--vlsi-canvas': '#061224',
      '--vlsi-code-bg': '#040D1B',
      '--vlsi-shadow': 'none',
      '--vlsi-glow': 'none',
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
