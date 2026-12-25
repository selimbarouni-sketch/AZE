/**
 * Thèmes de l'interface (Classique, Institutionnel, Océan, Tricolore, Djerba, Émeraude, Sable, Nuit, Contraste)
 * et couleur d'accent. Appliqués par variables CSS sur le conteneur de l'application :
 * les nuances « indigo » de Tailwind (couleur d'accent de tous les écrans) sont redéfinies
 * à partir de l'accent choisi, et les fonds / textes / bordures suivent le thème.
 * Les documents imprimés (PDF) ne sont pas concernés.
 */
import type { CSSProperties } from 'react';

export type ThemeId = 'classique' | 'institutionnel' | 'ocean' | 'tricolore' | 'djerba' | 'emeraude' | 'sable' | 'lagon' | 'graphite' | 'eduka' | 'nuit' | 'contraste';

export interface ThemeDef {
  id: ThemeId;
  label: string;
  accent: string;
  /** Bandeau (menu latéral) */
  side: string;
  sideDark: boolean;
  bg: string;
  surface: string;
  surface2: string;
  text: string;
  muted: string;
  border: string;
  dark: boolean;
}

export const THEMES: ThemeDef[] = [
  { id: 'classique', label: 'Classique', accent: '#315b8a', side: '#ffffff', sideDark: false, bg: '#f5f7fa', surface: '#ffffff', surface2: '#edf1f6', text: '#202b38', muted: '#687789', border: '#dce3eb', dark: false },
  { id: 'institutionnel', label: 'Institutionnel', accent: '#174a73', side: '#102f4a', sideDark: true, bg: '#f2f5f8', surface: '#ffffff', surface2: '#e9eff4', text: '#1b2d3d', muted: '#66798a', border: '#d5e0e8', dark: false },
  { id: 'ocean', label: 'Océan', accent: '#087f8c', side: '#123b4a', sideDark: true, bg: '#f0f7f8', surface: '#ffffff', surface2: '#e4f0f2', text: '#18343b', muted: '#617a80', border: '#d1e2e5', dark: false },
  { id: 'tricolore', label: 'Tricolore', accent: '#d62839', side: '#25168c', sideDark: true, bg: '#f5f6fb', surface: '#ffffff', surface2: '#f1f2f9', text: '#1d1b3a', muted: '#646482', border: '#e2e3ef', dark: false },
  { id: 'djerba', label: 'Djerba', accent: '#2a8c94', side: '#1d535c', sideDark: true, bg: '#f5f0e6', surface: '#fffdf8', surface2: '#f3ede1', text: '#23332f', muted: '#6c7570', border: '#e6dfcf', dark: false },
  { id: 'emeraude', label: 'Émeraude', accent: '#0f9a6b', side: '#1f2a36', sideDark: true, bg: '#f2f6f4', surface: '#ffffff', surface2: '#eef4f1', text: '#1b2a24', muted: '#647069', border: '#dde7e2', dark: false },
  { id: 'sable', label: 'Sable', accent: '#e8682a', side: '#1c1a17', sideDark: true, bg: '#f6f3ec', surface: '#fffdf8', surface2: '#f3efe6', text: '#2b2620', muted: '#7a7166', border: '#e7e0d2', dark: false },
  { id: 'lagon', label: 'Lagon', accent: '#087e8b', side: '#073b4c', sideDark: true, bg: '#eaf6f6', surface: '#ffffff', surface2: '#dff0ef', text: '#12343a', muted: '#58777b', border: '#c9e1e0', dark: false },
  { id: 'graphite', label: 'Graphite', accent: '#8b9bb4', side: '#202936', sideDark: true, bg: '#eef1f5', surface: '#ffffff', surface2: '#e3e8ef', text: '#202a38', muted: '#667386', border: '#d4dce6', dark: false },
  { id: 'eduka', label: 'Eduka', accent: '#20b8b0', side: '#10243a', sideDark: true, bg: '#f3f6fa', surface: '#ffffff', surface2: '#eaf0f6', text: '#172b40', muted: '#687b8e', border: '#dce5ee', dark: false },
  { id: 'nuit', label: 'Nuit', accent: '#4f9be3', side: '#070a1c', sideDark: true, bg: '#0b0e22', surface: '#141a33', surface2: '#1b2242', text: '#e7eaf6', muted: '#9aa3c2', border: '#2a3358', dark: true },
  { id: 'contraste', label: 'Contraste', accent: '#facc15', side: '#000000', sideDark: true, bg: '#000000', surface: '#0a0a0a', surface2: '#161616', text: '#ffffff', muted: '#d4d4d4', border: '#7a7a7a', dark: true },
];

/** Couleurs d'accent proposées (en plus de « du thème » et d'une couleur libre). */
export const ACCENTS = ['#6d16e0', '#2a8c9b', '#0f9a6b', '#e8682a', '#e0334f', '#a10fe6', '#c99a22'];

/** Anciens thèmes → nouveaux (les préférences existantes sont reprises). */
const LEGACY: Record<string, ThemeId> = { midnight: 'nuit', sepia: 'sable', olive: 'sable', organic: 'sable', soft: 'emeraude', menthe: 'emeraude', azure: 'tricolore', nordic: 'classique', neige: 'classique', slate: 'classique' };

export function themeOf(id?: string): ThemeDef {
  const key = (THEMES.some(t => t.id === id) ? id : LEGACY[id || '']) || 'classique';
  return THEMES.find(t => t.id === key)!;
}

const hex = (c: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(c.trim());
  const v = m ? parseInt(m[1], 16) : 0x6d28d9;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
};
const mix = (a: number[], b: number[], t: number) => `#${a.map((x, i) => Math.round(x + (b[i] - x) * t).toString(16).padStart(2, '0')).join('')}`;

/** Nuances 50 → 950 d'une couleur d'accent (600 = la couleur choisie). */
export function accentScale(color: string): Record<string, string> {
  const c = hex(color), w = [255, 255, 255], k = [0, 0, 0];
  return {
    50: mix(c, w, 0.93), 100: mix(c, w, 0.86), 200: mix(c, w, 0.7), 300: mix(c, w, 0.5), 400: mix(c, w, 0.3),
    500: mix(c, w, 0.12), 600: mix(c, w, 0), 700: mix(c, k, 0.15), 800: mix(c, k, 0.3), 900: mix(c, k, 0.45), 950: mix(c, k, 0.6),
  };
}

/** Texte lisible sur la couleur d'accent (boutons pleins). */
export const onAccent = (color: string) => {
  const [r, g, b] = hex(color);
  return 0.299 * r + 0.587 * g + 0.114 * b > 165 ? '#111111' : '#ffffff';
};

/** Variables CSS à poser sur le conteneur de l'application. */
export function themeStyle(themeId?: string, accent?: string): CSSProperties {
  const t = themeOf(themeId);
  const a = accent || t.accent;
  const scale = accentScale(a);
  const vars: Record<string, string> = {
    '--t-bg': t.bg, '--t-surface': t.surface, '--t-surface2': t.surface2, '--t-text': t.text, '--t-muted': t.muted,
    '--t-border': t.border, '--t-side': t.side, '--t-accent': a, '--t-on-accent': onAccent(a),
  };
  Object.entries(scale).forEach(([k, v]) => { vars[`--color-indigo-${k}`] = v; });
  // Sur fond sombre, les textes « accent » foncés deviennent illisibles : on éclaircit ces nuances
  if (t.dark) { vars['--color-indigo-700'] = scale[300]; vars['--color-indigo-800'] = scale[200]; vars['--color-indigo-50'] = mix(hex(a), hex(t.surface), 0.82); }
  return vars as CSSProperties;
}
