/**
 * Quatre thèmes d'interface : W3Schools, Eduka, Canva et Sombre.
 * Les documents imprimés (PDF) ne sont pas concernés.
 */
import type { CSSProperties } from 'react';

export type ThemeId = 'w3schools' | 'eduka' | 'canva' | 'nuit';

export interface ThemeDef {
  id: ThemeId;
  label: string;
  accent: string;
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
  { id: 'w3schools', label: 'W3Schools', accent: '#04AA6D', side: '#ffffff', sideDark: false, bg: '#f4f7f6', surface: '#ffffff', surface2: '#eaf3ef', text: '#202b26', muted: '#66756e', border: '#d8e5de', dark: false },
  { id: 'eduka', label: 'Eduka', accent: '#20b8b0', side: '#10243a', sideDark: true, bg: '#f3f6fa', surface: '#ffffff', surface2: '#eaf0f6', text: '#172b40', muted: '#687b8e', border: '#dce5ee', dark: false },
  { id: 'canva', label: 'Canva', accent: '#7657e8', side: '#242044', sideDark: true, bg: '#f5f3ff', surface: '#ffffff', surface2: '#eeeaff', text: '#282342', muted: '#77718f', border: '#ded9f4', dark: false },
  { id: 'nuit', label: 'Sombre', accent: '#62a8f5', side: '#080d1b', sideDark: true, bg: '#0b1020', surface: '#151d31', surface2: '#202b43', text: '#edf2ff', muted: '#a5b1ca', border: '#34415c', dark: true },
];

/** Couleurs d'accent proposées (en plus de « du thème » et d'une couleur libre). */
export const ACCENTS = ['#04AA6D', '#20b8b0', '#7657e8', '#4389e8', '#e8682a', '#e0334f', '#c99a22'];

/** Conversion des anciennes préférences vers les quatre thèmes conservés. */
const LEGACY: Record<string, ThemeId> = {
  classique: 'w3schools', institutionnel: 'eduka', ocean: 'eduka', tricolore: 'canva',
  djerba: 'w3schools', emeraude: 'w3schools', sable: 'canva', lagon: 'eduka',
  graphite: 'nuit', contraste: 'nuit', midnight: 'nuit', sepia: 'canva',
  olive: 'w3schools', organic: 'w3schools', soft: 'w3schools', menthe: 'w3schools',
  azure: 'eduka', nordic: 'w3schools', neige: 'w3schools', slate: 'nuit',
};

export function themeOf(id?: string): ThemeDef {
  const key: ThemeId = THEMES.some(t => t.id === id)
    ? id as ThemeId
    : LEGACY[id || ''] || 'w3schools';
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
  if (t.dark) {
    vars['--color-indigo-700'] = scale[300];
    vars['--color-indigo-800'] = scale[200];
    vars['--color-indigo-50'] = mix(hex(a), hex(t.surface), 0.82);
  }
  return vars as CSSProperties;
}
